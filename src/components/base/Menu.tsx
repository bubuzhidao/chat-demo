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
  /** 子菜单：鼠标悬停本项时在右侧展开；支持继续嵌套（多级级联） */
  submenu?: MenuOption[]
}

/** 悬停展开、移出延迟收起，避免指针经过间隙时来回闪烁 */
const OPEN_DELAY = 120
const CLOSE_DELAY = 150
/** 子菜单与父项的间距 */
const SUBMENU_GAP = 4

type SubmenuPosition = { top: number; left: number; maxHeight: number }

const MenuRow = ({ option, onClose }: { option: MenuOption; onClose: () => void }) => {
  const [submenuOpen, setSubmenuOpen] = useState(false)
  const [position, setPosition] = useState<SubmenuPosition | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const submenuRef = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  /*
   * 子菜单挂到 body 上用 fixed 定位：父级菜单有滚动容器，绝对定位的第三级会被裁剪。
   * 打开后、绘制前完成测量：右侧放不下翻到左侧，纵向超出视口时上移并限制高度。
   */
  useLayoutEffect(() => {
    if (!submenuOpen) {
      setPosition(null)
      return
    }
    const row = rowRef.current
    const submenu = submenuRef.current
    if (!row || !submenu) {
      return
    }
    const measure = () => {
      const rect = row.getBoundingClientRect()
      const width = submenu.offsetWidth
      const height = submenu.scrollHeight
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      const spaceRight = vw - rect.right - SUBMENU_GAP - VIEWPORT_PADDING
      const spaceLeft = rect.left - SUBMENU_GAP - VIEWPORT_PADDING
      const left =
        spaceRight >= width || spaceLeft <= spaceRight
          ? Math.max(VIEWPORT_PADDING, rect.right + SUBMENU_GAP)
          : Math.max(VIEWPORT_PADDING, rect.left - SUBMENU_GAP - width)
      const top = Math.max(
        VIEWPORT_PADDING,
        Math.min(
          rect.top - 4,
          vh - VIEWPORT_PADDING - Math.min(height, vh - 2 * VIEWPORT_PADDING)
        )
      )
      const maxHeight = Math.max(80, Math.min(height, vh - top - VIEWPORT_PADDING))
      setPosition({ top, left, maxHeight })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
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
        onClick={(event) => {
          // 子菜单挂在 body 上，仍属于本行的 React 子树；不阻断会回冒泡触发父项操作
          event.stopPropagation()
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
      ref={rowRef}
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={submenuOpen}
      className={clsx(styles.option, option.danger && styles.danger)}
      onMouseEnter={() => schedule(true, OPEN_DELAY)}
      onMouseLeave={() => schedule(false, CLOSE_DELAY)}
      onClick={(event) => {
        // 同上：阻断 React 树的回冒泡，避免点击子项时又触发父项
        event.stopPropagation()
        // 带自身操作的含子菜单项（如一级分组）：点击直接执行，悬停才展开子项
        if (option.onSelect) {
          onClose()
          option.onSelect()
          return
        }
        // 触屏没有悬停，点击时直接切换子菜单
        schedule(!submenuOpen, 0)
      }}
    >
      {option.icon ? <span className={styles.icon}>{option.icon}</span> : null}
      {option.label}
      <IconChevronRightOutline14 />
      {submenuOpen
        ? createPortal(
            <div
              ref={submenuRef}
              role="menu"
              className={styles.menu}
              style={{
                top: position?.top ?? 0,
                left: position?.left ?? 0,
                maxHeight: position?.maxHeight,
                minWidth: 140,
                visibility: position ? 'visible' : 'hidden',
              }}
              // 子菜单挂到 body 后已不在父菜单 DOM 内，阻止冒泡避免被「点击外部」逻辑提前关闭
              onPointerDown={(event) => event.stopPropagation()}
              onMouseEnter={() => schedule(true, 0)}
              onMouseLeave={() => schedule(false, CLOSE_DELAY)}
            >
              {option.submenu.map((item) => (
                <MenuRow key={item.key} option={item} onClose={onClose} />
              ))}
            </div>,
            document.body
          )
        : null}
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
