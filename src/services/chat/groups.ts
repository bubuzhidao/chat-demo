import { create } from 'zustand'
import { createId } from '../../utils/id.js'

/** 用户自定义的会话分组；会话通过 Session.groupId 关联 */
export type SessionGroup = {
  id: string
  name: string
  /** 父分组 id；缺省（或父分组不存在）时为一级分组 */
  parentId?: string
}

const STORAGE_KEY = 'chat-demo:session-groups'

const isGroup = (value: unknown): value is SessionGroup =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as SessionGroup).id === 'string' &&
  typeof (value as SessionGroup).name === 'string'

/** 读取分组列表；缺失、损坏或旧格式一律降级为空列表，不影响会话加载 */
const readGroups = (): SessionGroup[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    const groups = parsed.filter(isGroup)
    const ids = new Set(groups.map((group) => group.id))
    // 孤立 parentId（父分组缺失）清除后按一级分组处理，避免整组从界面消失
    return groups.map((group) =>
      group.parentId && !ids.has(group.parentId)
        ? { ...group, parentId: undefined }
        : group
    )
  } catch {
    return []
  }
}

type GroupsState = {
  groups: SessionGroup[]
  /** 折叠的分组 id；缺省视为展开，新建分组因此自动展开 */
  collapsed: string[]
}

export const useGroups = create<GroupsState>(() => ({ groups: readGroups(), collapsed: [] }))

const commit = (groups: SessionGroup[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(groups))
  } catch {
    // 隐私模式等写入失败时仍更新内存，刷新后退回上一次成功保存的结果
  }
  useGroups.setState({ groups })
}

export const addGroup = (name: string, parentId?: string): SessionGroup | null => {
  const trimmed = name.trim()
  if (!trimmed) {
    return null
  }
  const state = useGroups.getState()
  // 父分组必须已存在，否则按一级分组创建，防止产生孤儿
  const parent = parentId ? state.groups.find((group) => group.id === parentId) : undefined
  const group: SessionGroup = {
    id: createId(),
    name: trimmed,
    ...(parent ? { parentId: parent.id } : {}),
  }
  commit([...state.groups, group])
  return group
}

export const renameGroup = (id: string, name: string) => {
  const trimmed = name.trim()
  if (!trimmed) {
    return
  }
  commit(
    useGroups.getState().groups.map((group) =>
      group.id === id ? { ...group, name: trimmed } : group
    )
  )
}

export const removeGroup = (id: string) => {
  // 删除时把其子分组升级为一级，避免 parentId 悬空造成数据孤儿；组内会话由调用方释放
  commit(
    useGroups
      .getState()
      .groups.filter((group) => group.id !== id)
      .map((group) => (group.parentId === id ? { ...group, parentId: undefined } : group))
  )
  useGroups.setState((state) => ({ collapsed: state.collapsed.filter((item) => item !== id) }))
}

export const toggleGroupCollapsed = (id: string) => {
  useGroups.setState((state) => ({
    collapsed: state.collapsed.includes(id)
      ? state.collapsed.filter((item) => item !== id)
      : [...state.collapsed, id],
  }))
}

/** 新建分组后确保它是展开的 */
export const expandGroup = (id: string) => {
  useGroups.setState((state) => ({
    collapsed: state.collapsed.filter((item) => item !== id),
  }))
}
