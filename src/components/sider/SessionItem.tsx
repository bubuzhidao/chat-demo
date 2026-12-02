import clsx from 'clsx'
import { memo, useMemo, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconEditOutline16,
  IconEllipsisOutline16,
  IconFolderOutline16,
  IconPlusOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { moveSessionToGroup, renameSession, selectSession } from '../../services/chat/store.js'
import { addGroup, expandGroup, useGroups } from '../../services/chat/groups.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { IconButton } from '../base/IconButton.js'
import { InputModal } from '../base/InputModal.js'
import { Menu, type MenuOption } from '../base/Menu.js'
import { closeMobileSider } from './mobileSiderState.js'
import styles from './SessionItem.module.css'

export const SessionItem = memo(function SessionItem({
  session,
  active,
  onDelete,
}: {
  session: SessionSummary
  active: boolean
  onDelete: () => void
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [creatingGroup, setCreatingGroup] = useState(false)
  const groups = useGroups((state) => state.groups)
  /*
   * 「移动到分组」子菜单按层级嵌套：一级分组为第一层；有子分组时展开第二层。
   * 点击一级分组本身直接移入，悬停才展开其子分组。
   */
  const moveGroupOptions = useMemo<MenuOption[]>(() => {
    const ids = new Set(groups.map((group) => group.id))
    const moveTo = (groupId: string) => () => moveSessionToGroup(session.id, groupId)
    return groups
      .filter((group) => !group.parentId || !ids.has(group.parentId))
      .map((group) => {
        const children = groups.filter((child) => child.parentId === group.id)
        return {
          key: group.id,
          label: group.name,
          onSelect: moveTo(group.id),
          submenu: children.length
            ? children.map((child) => ({
                key: child.id,
                label: child.name,
                onSelect: moveTo(child.id),
              }))
            : undefined,
        }
      })
  }, [groups, session.id])
  const displayTitle = session.title || t('untitledChat')
  // 防止拖拽松手瞬间误触发点击：onDragStart 置 true，onDragEnd 复位
  const dragRef = useRef(false)
  // 用 state 让半透明样式参与渲染，避免拖拽中的重渲染把命令式加的类冲掉
  const [dragging, setDragging] = useState(false)

  if (editing) {
    const finish = (title: string) => {
      setEditing(false)
      if (title.trim() && title.trim() !== displayTitle) {
        renameSession(session.id, title.trim())
      }
    }
    return (
      <input
        className={styles.renameInput}
        defaultValue={displayTitle}
        autoFocus
        onFocus={(event) => event.target.select()}
        onBlur={(event) => finish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            finish(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            setEditing(false)
          }
        }}
      />
    )
  }

  return (
    <>
      <div
        className={clsx(styles.item, active && styles.active, dragging && styles.dragging)}
        draggable
        onClick={() => {
          if (dragRef.current) { return }
          selectSession(session.id)
          closeMobileSider()
        }}
        onDragStart={(e) => {
          dragRef.current = true
          setDragging(true)
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', session.id)
        }}
        onDragEnd={() => {
          dragRef.current = false
          setDragging(false)
        }}
        data-session-id={session.id}
      >
        <div className={styles.title}>{displayTitle}</div>
        <div className={styles.action} onClick={(event) => event.stopPropagation()}>
          <Menu
            options={[
              {
                key: 'rename',
                label: t('sessionItemMenuRenameOption'),
                icon: <IconEditOutline16 />,
                onSelect: () => setEditing(true),
              },
              {
                key: 'move',
                label: t('sessionItemMenuMoveToGroup'),
                icon: <IconFolderOutline16 />,
                // 悬停展开级联子菜单：一级分组 → 其子分组；（已分组时）移出 + 新建分组保持在最底部
                submenu: [
                  ...moveGroupOptions,
                  ...(session.groupId
                    ? [
                        {
                          key: 'ungroup',
                          label: t('sessionGroupRemove'),
                          onSelect: () => moveSessionToGroup(session.id, null),
                        },
                      ]
                    : []),
                  {
                    key: 'create',
                    label: t('sessionGroupCreateAndMove'),
                    icon: <IconPlusOutline16 />,
                    onSelect: () => setCreatingGroup(true),
                  },
                ],
              },
              {
                key: 'delete',
                label: t('delete'),
                icon: <IconTrashOutline16 />,
                danger: true,
                onSelect: onDelete,
              },
            ]}
          >
            {({ toggle }) => (
              <IconButton icon={<IconEllipsisOutline16 />} aria-label={t('more')} onClick={toggle} />
            )}
          </Menu>
        </div>
      </div>
      {creatingGroup ? (
        <InputModal
          title={t('sessionGroupCreateTitle')}
          placeholder={t('sessionGroupNamePlaceholder')}
          onSubmit={(name) => {
            const group = addGroup(name)
            setCreatingGroup(false)
            if (group) {
              expandGroup(group.id)
              moveSessionToGroup(session.id, group.id)
            }
          }}
          onClose={() => setCreatingGroup(false)}
        />
      ) : null}
    </>
  )
})
