import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconChevronDownOutline14,
  IconChevronRightOutline14,
  IconEditOutline16,
  IconEllipsisOutline16,
  IconFolderOutline16,
  IconPanelLeftOutline16,
  IconPlusOutline16,
  IconSettingsOutline16,
  IconTrashOutline16,
  NewChatIcon,
} from '../base/icons.js'
import { setSiderCollapsed } from '../../services/settings.js'
import { groupSessions } from '../../services/chat/sessionGroups.js'
import {
  addGroup,
  expandGroup,
  removeGroup,
  renameGroup,
  toggleGroupCollapsed,
  useGroups,
} from '../../services/chat/groups.js'
import {
  clearGroupSessions,
  newChat,
  removeSession,
  useChatStore,
} from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { InputModal } from '../base/InputModal.js'
import { Menu } from '../base/Menu.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { closeMobileSider, useMobileSider } from './mobileSiderState.js'
import { SessionItem } from './SessionItem.js'
import styles from './Sider.module.css'

/** 展开的侧边栏：名称与收起按钮、开启新对话、自定义分组、按时间分组的会话列表、底部设置 */
export const Sider = ({ mobile = false }: { mobile?: boolean }) => {
  const t = useTranslate()
  const sessions = useChatStore((state) => state.sessions)
  const activeId = useChatStore((state) => state.activeId)
  const customGroups = useGroups((state) => state.groups)
  const collapsed = useGroups((state) => state.collapsed)
  const [now, setNow] = useState(Date.now)
  // 已分组的会话只在分组里展示，其余仍按时间线排列
  const timeline = useMemo(
    () => groupSessions(sessions.filter((session) => !session.groupId), now, t),
    [sessions, now, t]
  )
  const [deleting, setDeleting] = useState<SessionSummary | null>(null)
  const [deletePending, setDeletePending] = useState(false)
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [renamingGroup, setRenamingGroup] = useState<{ id: string; name: string } | null>(null)
  const [deletingGroup, setDeletingGroup] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const midnight = new Date(time).setHours(24, 0, 0, 0)
      timer = setTimeout(refresh, midnight - time)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return (
    <div className={clsx(styles.sider, mobile && styles.mobile)}>
      <div className={styles.top}>
        <div className={styles.appName}>{t('appName')}</div>
        <IconButton
          size="m"
          icon={<IconPanelLeftOutline16 />}
          tooltip={t('collapseSiderbarButton')}
          tooltipPlacement="bottom"
          onClick={() => (mobile ? closeMobileSider() : setSiderCollapsed(true))}
        />
      </div>
      <button
        type="button"
        className={styles.newChat}
        onClick={() => {
          newChat()
          closeMobileSider()
        }}
      >
        <span className={styles.newChatIcon}>
          <NewChatIcon />
        </span>
        {t('newChat')}
      </button>
      <div className={styles.listWrap}>
        <div className={styles.list}>
          {/* 一级：自定义分组。标题与下方时间线分区共用 .sectionHeader，保持同一视觉层级 */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <span>{t('sessionGroupsTitle')}</span>
              <button
                type="button"
                className={styles.groupCreateButton}
                aria-label={t('sessionGroupCreateTitle')}
                title={t('sessionGroupCreateTitle')}
                onClick={() => setCreatingGroup(true)}
              >
                <IconPlusOutline16 />
              </button>
            </div>
            {customGroups.length === 0 ? (
              <div className={styles.groupEmpty}>{t('sessionGroupEmpty')}</div>
            ) : (
              customGroups.map((group) => {
                const items = sessions.filter((session) => session.groupId === group.id)
                const expanded = !collapsed.includes(group.id)
                return (
                  <div key={group.id} className={styles.group}>
                    <div className={styles.groupHeader}>
                      <button
                        type="button"
                        className={styles.groupToggle}
                        aria-expanded={expanded}
                        onClick={() => toggleGroupCollapsed(group.id)}
                      >
                        <span className={styles.groupArrow}>
                          {expanded ? <IconChevronDownOutline14 /> : <IconChevronRightOutline14 />}
                        </span>
                        <span className={styles.groupIcon}>
                          <IconFolderOutline16 />
                        </span>
                        <span className={styles.groupName}>{group.name}</span>
                        <span className={styles.groupCount}>{items.length}</span>
                      </button>
                      <div
                        className={styles.groupAction}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Menu
                          options={[
                            {
                              key: 'rename',
                              label: t('sessionItemMenuRenameOption'),
                              icon: <IconEditOutline16 />,
                              onSelect: () => setRenamingGroup(group),
                            },
                            {
                              key: 'delete',
                              label: t('sessionGroupDeleteTitle'),
                              icon: <IconTrashOutline16 />,
                              danger: true,
                              onSelect: () => setDeletingGroup(group),
                            },
                          ]}
                        >
                          {({ toggle }) => (
                            <IconButton
                              icon={<IconEllipsisOutline16 />}
                              aria-label={t('more')}
                              onClick={toggle}
                            />
                          )}
                        </Menu>
                      </div>
                    </div>
                    {expanded ? (
                      <div className={styles.groupItems}>
                        {items.map((session) => (
                          <SessionItem
                            key={session.id}
                            session={session}
                            active={session.id === activeId}
                            onDelete={() => setDeleting(session)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })
            )}
          </div>
          {timeline.map((group) => (
            <div key={group.key} className={styles.section}>
              <div className={styles.sectionHeader}>{group.label}</div>
              {group.sessions.map((session) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  active={session.id === activeId}
                  onDelete={() => setDeleting(session)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.bottom}>
        <button type="button" className={styles.settings} onClick={() => openSettings('general')}>
          <span className={styles.settingsIcon}>
            <IconSettingsOutline16 />
          </span>
          <span className={styles.settingsLabel}>{t('settings')}</span>
        </button>
      </div>
      {deleting ? (
        <Modal
          title={t('deleteSessionModalContentTitle')}
          onClose={() => {
            if (!deletePending) {
              setDeleting(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={deletePending} onClick={() => setDeleting(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={deletePending}
                onClick={async () => {
                  setDeletePending(true)
                  try {
                    if (await removeSession(deleting.id)) {
                      setDeleting(null)
                    } else {
                      showToast({ key: 'sessionDeleteFailed', type: 'error' })
                    }
                  } finally {
                    setDeletePending(false)
                  }
                }}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('deleteSessionWithFilesDescription')}
        </Modal>
      ) : null}
      {creatingGroup ? (
        <InputModal
          title={t('sessionGroupCreateTitle')}
          placeholder={t('sessionGroupNamePlaceholder')}
          onSubmit={(name) => {
            const group = addGroup(name)
            setCreatingGroup(false)
            if (group) {
              expandGroup(group.id)
            }
          }}
          onClose={() => setCreatingGroup(false)}
        />
      ) : null}
      {renamingGroup ? (
        <InputModal
          title={t('sessionGroupRenameTitle')}
          placeholder={t('sessionGroupNamePlaceholder')}
          initialValue={renamingGroup.name}
          onSubmit={(name) => {
            renameGroup(renamingGroup.id, name)
            setRenamingGroup(null)
          }}
          onClose={() => setRenamingGroup(null)}
        />
      ) : null}
      {deletingGroup ? (
        <Modal
          title={t('sessionGroupDeleteTitle')}
          onClose={() => setDeletingGroup(null)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setDeletingGroup(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  // 先释放组内会话，再移除分组，保证对话回到时间线而不丢失
                  clearGroupSessions(deletingGroup.id)
                  removeGroup(deletingGroup.id)
                  setDeletingGroup(null)
                }}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('sessionGroupDeleteDescription')}
        </Modal>
      ) : null}
    </div>
  )
}

/** 移动端抽屉：浮在页面上方，点空白区域关闭。 */
export const MobileSider = () => {
  const open = useMobileSider((state) => state.open)
  if (!open) {
    return null
  }
  return (
    <>
      <div className={styles.drawerMask} onClick={closeMobileSider} />
      <div className={styles.drawer}>
        <Sider mobile />
      </div>
    </>
  )
}
