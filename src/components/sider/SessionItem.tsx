import clsx from 'clsx'
import { memo, useState } from 'react'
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
import { Menu } from '../base/Menu.js'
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
  const displayTitle = session.title || t('untitledChat')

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
        className={clsx(styles.item, active && styles.active)}
        onClick={() => {
          selectSession(session.id)
          closeMobileSider()
        }}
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
                // 悬停展开子菜单：现有分组 +（已分组时）移出 + 新建分组
                submenu: [
                  ...groups.map((group) => ({
                    key: group.id,
                    label: group.name,
                    onSelect: () => moveSessionToGroup(session.id, group.id),
                  })),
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
