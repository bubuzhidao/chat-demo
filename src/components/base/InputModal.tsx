import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { Button } from './Button.js'
import { Modal } from './Modal.js'
import styles from './InputModal.module.css'

/**
 * 通用单行输入弹窗：新建/重命名这类「输入一个名字再确认」的场景统一走这里，
 * 视觉与删除确认弹窗一致（同一 Modal + Button）。
 */
export const InputModal = ({
  title,
  placeholder,
  initialValue = '',
  confirmLabel,
  onSubmit,
  onClose,
}: {
  title: string
  placeholder?: string
  initialValue?: string
  /** 为空时使用「确定」 */
  confirmLabel?: string
  onSubmit: (value: string) => void
  onClose: () => void
}) => {
  const t = useTranslate()
  const [value, setValue] = useState(initialValue)
  const trimmed = value.trim()

  const submit = () => {
    if (trimmed) {
      onSubmit(trimmed)
    }
  }

  return (
    <Modal
      title={title}
      closable
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button disabled={!trimmed} onClick={submit}>
            {confirmLabel ?? t('confirm')}
          </Button>
        </>
      }
    >
      <input
        className={styles.input}
        autoFocus
        value={value}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            submit()
          }
        }}
      />
    </Modal>
  )
}
