import clsx from 'clsx'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconChevronRightOutline14 } from './icons.js'
import { VIEWPORT_PADDING, useAnchoredPosition, useDismiss } from './anchored.js'
import styles from './Menu.module.css'

export type MenuOption = {
  key: string
  label: string
  icon?: ReactNode
  danger?: boolean
  onSelect?: () => void
  /** 子菜单：鼠标悬停本项时在右侧展开 */
  submenu?: MenuOption[]
}

/** 悬停展开、移出延迟收起，避免指针经过间隙时来回闪烁 */
const OPEN_DELAY = 120
const CLOSE_DELAY = 150

const MenuRow = ({ option, onClose }: { option: MenuOption; onClose: () => void }) => {
  const [submenuOpen, setSubmenuOpen] = useState(false)
  // 右侧空间不足时翻到左侧展开
  const [flip, setFlip] = useState(false)
  const submenuRef = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useLayoutEffect(() => {
    if (!submenuOpen) {
      return
    }
    const submenu = submenuRef.current
    const parent = submenu?.parentElement
    if (!submenu || !parent) {
      return
    }
    const parentRect = parent.getBoundingClientRect()
    setFlip(
      parentRect.right + 4 + submenu.offsetWidth >
        document.documentElement.clientWidth - VIEWPORT_PADDING
    )
  }, [submenuOpen])

  const schedule = (next: boolean, delay: number) => {
    window.clearTimeout(timer.current)
    if (delay <= 0) {
      setSubmenuOpen(next)
      return
    }
    timer.current = window.setTimeout(() => setSubmenuOpen(next), delay)
  }

  if (!option.submenu) {
    return (
      <div
        role="menuitem"
        className={clsx(styles.option, option.danger && styles.danger)}
        onClick={() => {
          onClose()
          option.onSelect?.()
        }}
      >
        {option.icon ? <span className={styles.icon}>{option.icon}</span> : null}
        {option.label}
      </div>
    )
  }

  return (
    <div
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={submenuOpen}
      className={clsx(styles.option, option.danger && styles.danger)}
      onMouseEnter={() => schedule(true, OPEN_DELAY)}
      onMouseLeave={() => schedule(false, CLOSE_DELAY)}
      // 触屏没有悬停，点击时直接切换子菜单
      onClick={() => schedule(!submenuOpen, 0)}
    >
      {option.icon ? <span className={styles.icon}>{option.icon}</span> : null}
      {option.label}
      <IconChevronRightOutline14 />
      {submenuOpen ? (
        <div
          ref={submenuRef}
          role="menu"
          data-flip={flip || undefined}
          className={styles.menu}
          onMouseEnter={() => schedule(true, 0)}
          onMouseLeave={() => schedule(false, CLOSE_DELAY)}
        >
          {option.submenu.map((item) => (
            <MenuRow key={item.key} option={item} onClose={onClose} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** 点击触发，向下展开；点外部或 Esc 关闭；带 submenu 的项悬停展开右侧子菜单 */
export const Menu = ({
  options,
  children,
}: {
  options: MenuOption[]
  children: (props: { open: boolean; toggle: () => void }) => ReactNode
}) => {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  // 左侧对齐并再左移 5px，让菜单文字与触发元素图标对齐
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { align: 'start', alignOffset: -5, offset: 4 }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  return (
    <>
      <span ref={anchorRef} className={styles.anchor}>
        {children({ open, toggle: () => setOpen((value) => !value) })}
      </span>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.menu}
              style={position ?? undefined}
              role="menu"
            >
              {options.map((option) => (
                <MenuRow key={option.key} option={option} onClose={close} />
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
