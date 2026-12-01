import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** DeepSeek 官方 OpenAI 兼容端点（v1）；自定义 API 基址为空时使用该默认值 */
export const DEFAULT_OPENAI_BASE = 'https://api.deepseek.com/v1'
/** 默认模型名（DeepSeek 官方 deepseek-flash）；自定义模型名为空时使用 */
export const DEFAULT_MODEL = 'deepseek-flash'

/** 本机设置，存 localStorage：API Key、自定义端点/模型、语言、主题、位置、朗读音色、深度思考与智能搜索开关、上下文压缩、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  /** 自定义 API 基址（OpenAI 兼容端点，到 /v1 层级）；为空时使用官方默认 */
  apiOrigin: string | null
  /** 自定义模型名；为空时使用官方默认 deepseek-flash */
  modelName: string | null
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  thinking: boolean
  search: boolean
  /** 智能压缩上下文：压缩早期纯文本历史，附件保持原样 */
  compressContext: boolean
  siderCollapsed: boolean
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  apiOrigin: 'chat-demo:api-origin',
  modelName: 'chat-demo:model-name',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  compressContext: 'chat-demo:compress-context',
  siderCollapsed: 'chat-demo:sider-collapsed',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

const initialApiOrigin = (): string | null => {
  const raw = read(KEYS.apiOrigin)
  const trimmed = raw?.trim() ?? ''
  return trimmed ? trimmed : null
}

const initialModelName = (): string | null => {
  const raw = read(KEYS.modelName)
  const trimmed = raw?.trim() ?? ''
  return trimmed && trimmed !== DEFAULT_MODEL ? trimmed : null
}

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  apiOrigin: initialApiOrigin(),
  modelName: initialModelName(),
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  compressContext: read(KEYS.compressContext) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

export const setApiOrigin = (apiOrigin: string | null) => {
  const trimmed = apiOrigin?.trim() ?? ''
  const value = trimmed ? trimmed : null
  write(KEYS.apiOrigin, value)
  useSettings.setState({ apiOrigin: value })
}

export const setModelName = (modelName: string | null) => {
  const trimmed = modelName?.trim() ?? ''
  const value = trimmed && trimmed !== DEFAULT_MODEL ? trimmed : null
  write(KEYS.modelName, value)
  useSettings.setState({ modelName: value })
}

/** 当前生效的模型名：自定义（如超算）或官方默认 deepseek-flash */
export const currentModel = (): string => {
  return useSettings.getState().modelName ?? DEFAULT_MODEL
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setCompressContext = (compressContext: boolean) => {
  write(KEYS.compressContext, String(compressContext))
  useSettings.setState({ compressContext })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}
