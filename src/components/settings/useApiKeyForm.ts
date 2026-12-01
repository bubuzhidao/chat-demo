import { useState } from 'react'
import { verifyApiKey } from '../../services/api/client.js'
import { setApiKey } from '../../services/settings.js'
import { useTranslate } from '../../i18n/index.js'

/** 把 API 错误转成人可读的文本；warning 和 error 共用 */
const humanizeError = (
  cause: unknown,
  _unauth: () => string,
  _network: () => string,
  generic: (msg: string) => string
): string => {
  const message =
    cause instanceof Error
      ? cause.message
      : String(cause)
  return generic(message)
}

/**
 * 输入 API Key 后先用 GET /models 校验；
 * 校验失败不再阻塞保存（兼容超算、代理等自定义端点不暴露 /models 的情况），
 * 而是展示黄色警告，让用户自行决定是否继续使用。
 */
export const useApiKeyForm = (onSaved?: () => void) => {
  const t = useTranslate()
  const [value, setValue] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)

  const submit = async () => {
    const apiKey = value.trim()
    if (!apiKey || verifying) {
      return
    }
    setVerifying(true)
    setWarning(null)
    try {
      await verifyApiKey(apiKey)
      setApiKey(apiKey)
      setValue('')
      onSaved?.()
    } catch (e) {
      // 校验失败不再阻塞保存：直接写入，只给警告。
      // 代理/中转平台可能不暴露 /models，但实际聊天正常。
      const text = humanizeError(
        e,
        () => t('apiKeyVerificationFailed', { message: '认证未通过，Key 可能无效' }),
        () => t('apiKeyVerificationFailed', { message: '网络异常，无法访问接口' }),
        (msg) => t('apiKeyVerificationFailed', { message: msg })
      )
      setWarning(text)
      setApiKey(apiKey)
      setValue('')
      onSaved?.()
    } finally {
      setVerifying(false)
    }
  }

  return { value, setValue, verifying, error: null, warning, submit }
}
