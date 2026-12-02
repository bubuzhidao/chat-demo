import clsx from 'clsx'
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement } from 'react'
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
  type SessionGroup,
} from '../../services/chat/groups.js'
import {
  clearGroupSessions,
  moveSessionToGroup,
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
  // 新建分组的入口：顶部 +（一级）或分组菜单「新建子分组」（parentId 指向父分组）
  const [creatingGroup, setCreatingGroup] = useState<{ parentId: string | null } | null>(null)
  const [renamingGroup, setRenamingGroup] = useState<{ id: string; name: string } | null>(null)
  const [deletingGroup, setDeletingGroup] = useState<{ id: string; name: string } | null>(null)

  // 顶层渲染分组：无 parentId，或父分组已不存在的孤立数据也按一级渲染，避免整组从界面消失
  const topGroups = useMemo(() => {
    const ids = new Set(customGroups.map((group) => group.id))
    return customGroups.filter((group) => !group.parentId || !ids.has(group.parentId))
  }, [customGroups])

  // ---- 拖拽状态 ----
  // 必须用 state 而不是 ref：高亮依赖重渲染，ref 变化不会触发渲染
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [timelineOver, setTimelineOver] = useState(false)
  const autoExpandTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearAutoExpand = () => {
    if (autoExpandTimer.current) {
      clearTimeout(autoExpandTimer.current)
      autoExpandTimer.current = null
    }
  }

  // body.is-dragging：拖拽中禁止侧边栏 item 响应点击（防止松手后误触发打开对话）
  useEffect(() => {
    const onStart = () => document.body.classList.add('is-dragging')
    const onEnd = () => {
      document.body.classList.remove('is-dragging')
      // 拖拽结束兜底清理高亮，避免拖到界面外松手后残留
      setDropTargetId(null)
      setTimelineOver(false)
      clearAutoExpand()
    }
    document.addEventListener('dragstart', onStart)
    document.addEventListener('dragend', onEnd)
    return () => {
      document.removeEventListener('dragstart', onStart)
      document.removeEventListener('dragend', onEnd)
    }
  }, [])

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

  // 树形递归：子分组渲染在父分组展开区内，父分组折叠时一并隐藏；depth > 0 缩进 16px
  const renderGroup = (group: SessionGroup, depth: number): ReactElement => {
    const items = sessions.filter((session) => session.groupId === group.id)
    const children = customGroups.filter((child) => child.parentId === group.id)
    const expanded = !collapsed.includes(group.id)
    return (
      <div
        key={group.id}
        className={clsx(
          styles.group,
          depth > 0 && styles.groupSub,
          dropTargetId === group.id && styles.groupDropTarget
        )}
        data-group-id={group.id}
        onDragOver={(e) => {
          // 必须 preventDefault，否则无法 drop；stopPropagation 防止父级分组同时高亮
          e.preventDefault()
          e.stopPropagation()
          if (dropTargetId !== group.id) { setDropTargetId(group.id) }
        }}
        onDrop={(e) => handleGroupDrop(group.id, e)}
        onDragEnter={(e) => handleGroupDragEnter(group.id, e)}
        onDragLeave={(e) => handleGroupDragLeave(group.id, e)}
      >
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
          <div className={styles.groupAction} onClick={(event) => event.stopPropagation()}>
            <Menu
              options={[
                {
                  key: 'rename',
                  label: t('sessionItemMenuRenameOption'),
                  icon: <IconEditOutline16 />,
                  onSelect: () => setRenamingGroup(group),
                },
                // 只有二级分组支持再建子分组；三层以上暂不做，控制复杂度
                ...(depth === 0
                  ? [
                      {
                        key: 'newSubgroup',
                        label: t('sessionGroupCreateSubgroup'),
                        icon: <IconPlusOutline16 />,
                        onSelect: () => setCreatingGroup({ parentId: group.id }),
                      },
                    ]
                  : []),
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
          <>
            {items.length > 0 ? (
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
            {children.map((child) => renderGroup(child, depth + 1))}
          </>
        ) : null}
      </div>
    )
  }

  // ---- 拖拽相关 helpers ----

  /** 分组标题行的 onDragEnter：标记目标并开始自动展开计时 */
  const handleGroupDragEnter = (groupId: string, e: DragEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setDropTargetId(groupId)
    setTimelineOver(false)
    const isCollapsed = collapsed.includes(groupId)
    clearAutoExpand()
    if (isCollapsed) {
      // 折叠分组：悬停 800ms 后自动展开
      autoExpandTimer.current = setTimeout(() => {
        expandGroup(groupId)
        autoExpandTimer.current = null
      }, 800)
    }
  }

  /** 分组标题行的 onDragLeave：确实移出容器时才清除高亮与计时 */
  const handleGroupDragLeave = (groupId: string, e: DragEvent) => {
    const related = e.relatedTarget as Node | null
    const container = e.currentTarget as HTMLElement
    // relatedTarget 仍在当前分组内（含其展开区里的会话/子分组），不视为离开
    if (related && container.contains(related)) { return }
    clearAutoExpand()
    setDropTargetId((current) => (current === groupId ? null : current))
  }

  /** 分组标题行的 onDrop */
  const handleGroupDrop = (groupId: string, e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    clearAutoExpand()
    setDropTargetId(null)
    setTimelineOver(false)
    const sessionId = e.dataTransfer.getData('text/plain')
    if (sessionId) { moveSessionToGroup(sessionId, groupId) }
  }

  /** 时间线区域的 onDrop：会话移出分组回到时间线 */
  const handleTimelineDrop = (e: DragEvent) => {
    e.preventDefault()
    clearAutoExpand()
    setTimelineOver(false)
    setDropTargetId(null)
    const sessionId = e.dataTransfer.getData('text/plain')
    if (sessionId) { moveSessionToGroup(sessionId, null) }
  }

  /** 时间线区域离开：relatedTarget 仍在容器内则忽略，避免子元素间移动时闪烁 */
  const handleTimelineDragLeave = (e: DragEvent) => {
    const related = e.relatedTarget as Node | null
    const container = e.currentTarget as HTMLElement
    if (related && container.contains(related)) { return }
    setTimelineOver(false)
  }

  return (
    <div data-sider className={clsx(styles.sider, mobile && styles.mobile)}>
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
                onClick={() => setCreatingGroup({ parentId: null })}
              >
                <IconPlusOutline16 />
              </button>
            </div>
            {topGroups.length === 0 ? (
              <div className={styles.groupEmpty}>{t('sessionGroupEmpty')}</div>
            ) : (
              topGroups.map((group) => renderGroup(group, 0))
            )}
          </div>
          <div
            className={clsx(timelineOver && styles.timelineDropTarget)}
            onDragOver={(e) => {
              e.preventDefault()
              e.stopPropagation()
              if (!timelineOver) { setTimelineOver(true) }
            }}
            onDragEnter={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setDropTargetId(null)
              setTimelineOver(true)
            }}
            onDragLeave={handleTimelineDragLeave}
            onDrop={handleTimelineDrop}
          >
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
            const group = addGroup(name, creatingGroup.parentId ?? undefined)
            setCreatingGroup(null)
            if (group) {
              expandGroup(group.id)
              // 新建子分组时展开父分组，保证立刻可见
              if (creatingGroup.parentId) {
                expandGroup(creatingGroup.parentId)
              }
            }
          }}
          onClose={() => setCreatingGroup(null)}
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
          {customGroups.some((group) => group.parentId === deletingGroup.id) ? (
            <div className={styles.groupDeleteNote}>
              {t('sessionGroupDeleteSubgroupsNote')}
            </div>
          ) : null}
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
