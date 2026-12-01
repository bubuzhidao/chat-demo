import { create } from 'zustand'
import { createId } from '../../utils/id.js'

/** 用户自定义的会话分组；会话通过 Session.groupId 关联 */
export type SessionGroup = {
  id: string
  name: string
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
    return Array.isArray(parsed) ? parsed.filter(isGroup) : []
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

export const addGroup = (name: string): SessionGroup | null => {
  const trimmed = name.trim()
  if (!trimmed) {
    return null
  }
  const group: SessionGroup = { id: createId(), name: trimmed }
  commit([...useGroups.getState().groups, group])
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
  commit(useGroups.getState().groups.filter((group) => group.id !== id))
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
