import { translate, type TranslationMessage } from '../../i18n/index.js'
import { DEFAULT_OPENAI_BASE, useSettings } from '../settings.js'
import { resizeUploadImage } from '../../utils/resizeUploadImage.js'
import { readMessageEvent } from './parseEvent.js'
import { readServerSentEvents } from './sse.js'
import type {
  ApiErrorBody,
  CreateMessageRequest,
  FileObject,
  FilePurpose,
  MessageResponse,
  MessageStreamEvent,
} from './types.js'

/** 引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 */
const FILES_BETA = 'files-api-2025-04-14'
/**
 * 默认 max_tokens（官方 DeepSeek 有隐式默认，但第三方端点如国家超算
 * 必须显式带 max_tokens 字段，缺失时会返回不带 CORS headers 的错误响应 →
 * 浏览器侧表现为 Failed to fetch）。
 */
const DEFAULT_MAX_TOKENS = 4096

/** 确保 body 里有 max_tokens，第三方端点兼容性 */
const ensureMaxTokens = (body: CreateMessageRequest): CreateMessageRequest =>
  body.max_tokens ? body : { ...body, max_tokens: DEFAULT_MAX_TOKENS }

/**
 * 规范化 OpenAI 兼容 API 基址：
 * - 输入为 `https://api.deepseek.com` → 补 /v1 → `https://api.deepseek.com/v1`
 * - 输入已带 /v1 → 原样返回
 * - 输入为 null/空 → 返回 DEFAULT_OPENAI_BASE
 */
const normalizeOpenaiBase = (input: string | null | undefined): string => {
  if (!input) {
    return DEFAULT_OPENAI_BASE
  }
  const trimmed = input.trim().replace(/\/+$/, '')
  return /\/v1$/i.test(trimmed) ? trimmed : `${trimmed}/v1`
}

/** 当前生效的 OpenAI 兼容 API 基址（到 /v1 层级）；外部模块（语音、TTS）也走这里 */
export const currentOpenaiBase = (): string => {
  return normalizeOpenaiBase(useSettings.getState().apiOrigin)
}

/**
 * 根据 OpenAI 基址推导 Anthropic 协议端点：把末尾 /v1 换成 /anthropic/v1。
 * - 官方：https://api.deepseek.com/v1 → https://api.deepseek.com/anthropic/v1
 * - 超算 scnet：https://api.scnet.cn/api/llm/v1 → https://api.scnet.cn/api/llm/anthropic/v1
 * - 任何其他 OpenAI 兼容端点规则一致
 */
const anthropicBaseFrom = (openaiBase: string): string => {
  return openaiBase.replace(/\/v1$/i, '/anthropic/v1')
}

export type ApiErrorKind =
  /** 非 2xx 响应 */
  | 'http'
  /** 流中返回的错误帧（如等待生成超时），随后连接关闭 */
  | 'stream'
  /** 请求没有到达服务端（断网、跨域被拦截等） */
  | 'network'
  /** 流在 message_stop 之前结束 */
  | 'interrupted'
  /** 响应不符合协议（如非 SSE 响应） */
  | 'protocol'

export class ApiError extends Error {
  readonly localMessage?: TranslationMessage

  constructor(
    readonly kind: ApiErrorKind,
    message: string | TranslationMessage,
    readonly status?: number
  ) {
    super(typeof message === 'string' ? message : translate(message.key, message.params))
    this.name = 'ApiError'
    this.localMessage = typeof message === 'string' ? undefined : message
  }
}

const isErrorBody = (value: unknown): value is ApiErrorBody =>
  typeof value === 'object' &&
  value !== null &&
  'error' in value &&
  typeof (value as ApiErrorBody).error?.message === 'string'

const readErrorResponse = async (
  response: Response,
  kind: 'http' | 'protocol' = 'http',
  fallback = response.statusText
): Promise<ApiError> => {
  const text = await response.text().catch(() => '')
  let message = text || fallback
  try {
    const body: unknown = JSON.parse(text)
    if (isErrorBody(body)) {
      message = body.error.message
    }
  } catch {
    // 非 JSON 响应体直接展示原文
  }
  return new ApiError(kind, message, response.status)
}

export const request = async (url: string, init: RequestInit): Promise<Response> => {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (init.signal?.aborted) {
      throw error
    }
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) {
    throw await readErrorResponse(response)
  }
  return response
}

const anthropicHeaders = (apiKey: string, beta: boolean): Record<string, string> => ({
  // 官方同时接受 x-api-key 和 Authorization: Bearer；统一用 Bearer 以兼容国家超算、
  // 代理等自定义端点（它们的 CORS allow-headers 通常不包含 x-api-key）。
  Authorization: `Bearer ${apiKey}`,
  // Files API 和通过 file_id 引用图片时必传；纯文本聊天无需携带。
  ...(beta ? { 'anthropic-beta': FILES_BETA } : {}),
})

/** 用 GET /models 校验 API Key（不产生费用），走用户配置的 API 基址 */
export const verifyApiKey = async (apiKey: string, signal?: AbortSignal): Promise<void> => {
  await request(`${currentOpenaiBase()}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  })
}

/**
 * POST /anthropic/v1/files 上传附件（不设过期时间，会话里的历史附件一直可用）。
 * purpose 为 null 时不传该字段（图片）；purpose 必须排在 file 之前。
 */
export const uploadFile = async (
  apiKey: string,
  file: File,
  purpose: FilePurpose | null,
  signal?: AbortSignal
): Promise<FileObject> => {
  const openaiBase = currentOpenaiBase()
  const form = new FormData()
  if (purpose) {
    form.append('purpose', purpose)
  }
  form.append('file', purpose === null ? await resizeUploadImage(file, signal) : file)
  const response = await request(`${anthropicBaseFrom(openaiBase)}/files`, {
    method: 'POST',
    headers: anthropicHeaders(apiKey, true),
    body: form,
    signal,
  })
  return (await response.json()) as FileObject
}

/** DELETE /anthropic/v1/files/{file_id} */
export const deleteFile = async (apiKey: string, fileId: string): Promise<void> => {
  await request(`${anthropicBaseFrom(currentOpenaiBase())}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: anthropicHeaders(apiKey, true),
  })
}

const hasFile = (body: CreateMessageRequest) =>
  body.messages.some(
    (message) =>
      typeof message.content !== 'string' &&
      message.content.some((block) => block.type === 'image' || block.type === 'document')
  )

/**
 * POST /anthropic/v1/messages（stream: false），返回所有 text 块拼接后的正文。
 * 用于上下文摘要这类不需要流式渲染的轻量请求。
 */
export const completeMessage = async (
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal
): Promise<string> => {
  const response = await request(`${anthropicBaseFrom(currentOpenaiBase())}/messages`, {
    method: 'POST',
    headers: {
      ...anthropicHeaders(apiKey, hasFile(body)),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ...ensureMaxTokens(body), stream: false }),
    signal,
  })
  const data = (await response.json()) as MessageResponse
  return data.content
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text ?? '')
    .join('')
}

/**
 * POST /anthropic/v1/messages（stream: true），逐个产出流式事件，收到 message_stop 时结束。
 * ping、保活注释与无法解析的内容不产出；中止请求时抛出 signal 的 AbortError。
 */
export async function* streamMessage(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const response = await request(`${anthropicBaseFrom(currentOpenaiBase())}/messages`, {
    method: 'POST',
    headers: {
      ...anthropicHeaders(apiKey, hasFile(body)),
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...ensureMaxTokens(body), stream: true }),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      if (eventName !== 'error') {
        continue
      }
    }
    if (isErrorBody(payload)) {
      throw new ApiError('stream', payload.error.message)
    }
    if (eventName === 'error') {
      throw new ApiError('stream', data)
    }
    const event = readMessageEvent(payload)
    if (!event) {
      continue
    }
    yield event
    if (event.type === 'message_stop') {
      return
    }
  }
  // 服务端没有提供错误内容时保持为空，不推测断流原因。
  throw new ApiError('interrupted', '')
}
