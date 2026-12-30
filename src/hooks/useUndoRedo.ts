import { useCallback, useEffect, useRef, useState } from 'react'

/** useUndoRedo 的配置。 */
export interface UndoRedoOptions {
  /** 最多保留的历史步数，默认 50。 */
  maxSteps?: number
  /** 连续编辑合并窗口，默认 350ms。 */
  coalesceMs?: number
  /** 改变时重建基线，例如切换到另一份设计或完成保存。 */
  resetKey?: string
}

/** useUndoRedo 返回的编辑历史操作。 */
export interface UndoRedoController<T> {
  canUndo: boolean
  canRedo: boolean
  undo: () => boolean
  redo: () => boolean
  reset: (next?: T) => void
  seed: (entries: T[], index: number) => void
  /** 为下一次状态提交标记手势合并键；同一键的连续提交只保留一个历史步骤。 */
  coalesceNext: (key: string | null) => void
}

interface HistoryState<T> {
  entries: T[]
  index: number
  lastSerialized: string
  coalesceKey: string | null
}

const cloneValue = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

// 仅合并同一字符串属性的连续输入。结构变化、批量赋值和跨步骤修改各自入栈。
function editedTextPath(before: unknown, after: unknown): string | undefined {
  let path: string | undefined
  const visit = (a: unknown, b: unknown, keys: string[]): boolean => {
    if (a === b) return true
    if (typeof a === 'string' && typeof b === 'string' && path === undefined) {
      path = JSON.stringify(keys)
      return true
    }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)) return false
    const names = Object.keys(a)
    return names.length === Object.keys(b).length && names.every((key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      visit(Reflect.get(a, key), Reflect.get(b, key), [...keys, key]))
  }
  return visit(before, after, []) ? path : undefined
}

/**
 * useUndoRedo 在不修改业务状态结构的前提下，为跨面板的 JSON 配置提供撤销、重做和基线重建。
 * 只应用于设计元数据，禁止把试填值、附件或业务记录放入历史栈。
 */
export function useUndoRedo<T>(
  value: T,
  onRestore: (value: T) => void,
  options: UndoRedoOptions = {},
): UndoRedoController<T> {
  const { maxSteps = 50, coalesceMs = 350, resetKey = '' } = options
  const valueRef = useRef(value)
  const onRestoreRef = useRef(onRestore)
  const inputRef = useRef<{ path: string; time: number } | null>(null)
  const pendingCoalesceKeysRef = useRef<Array<string | null>>([])
  const [, setRevision] = useState(0)
  valueRef.current = value
  onRestoreRef.current = onRestore

  const historyRef = useRef<HistoryState<T>>({
    entries: [cloneValue(value)],
    index: 0,
    lastSerialized: JSON.stringify(value),
    coalesceKey: null,
  })

  const notify = () => setRevision((revision) => revision + 1)

  const seedHistory = useCallback(
    (entries: T[], index: number) => {
      if (entries.length === 0) return
      inputRef.current = null
      pendingCoalesceKeysRef.current = []
      const retained = entries.map((entry) => cloneValue(entry)).slice(-maxSteps)
      const normalizedIndex = Math.max(0, Math.min(index, retained.length - 1))
      historyRef.current = {
        entries: retained,
        index: normalizedIndex,
        lastSerialized: JSON.stringify(retained[normalizedIndex]),
        coalesceKey: null,
      }
      notify()
    },
    [maxSteps],
  )

  const resetHistory = useCallback(
    (next?: T) => seedHistory([next ?? valueRef.current], 0),
    [seedHistory],
  )

  useEffect(() => {
    resetHistory()
  }, [resetKey, resetHistory])

  useEffect(() => {
    const history = historyRef.current
    const serialized = JSON.stringify(value)
    if (serialized === history.lastSerialized) return
    const next = cloneValue(value)
    const path = editedTextPath(history.entries[history.index], next)
    const now = Date.now()
    const previous = inputRef.current
    const pendingCoalesceKeys = pendingCoalesceKeysRef.current
    const coalesceKey = pendingCoalesceKeys[pendingCoalesceKeys.length - 1] ?? null
    pendingCoalesceKeysRef.current = []
    const mergeGesture = Boolean(
      coalesceKey && history.coalesceKey === coalesceKey,
    )
    const mergeText = Boolean(
      !coalesceKey && previous && previous.path === path && now - previous.time < coalesceMs,
    )
    const merge = mergeGesture || mergeText
    const entries = history.entries.slice(0, history.index + (merge ? 0 : 1))
    if (!merge || JSON.stringify(entries[entries.length - 1]) !== serialized) entries.push(next)
    if (entries.length > maxSteps) entries.shift()
    historyRef.current = {
      entries,
      index: entries.length - 1,
      lastSerialized: serialized,
      coalesceKey,
    }
    inputRef.current =
      !coalesceKey && path && entries.length > 1 && entries[entries.length - 1] === next
        ? { path, time: now }
        : null
    notify()
  }, [value, coalesceMs, maxSteps])

  const restoreAt = useCallback((index: number): boolean => {
    const history = historyRef.current
    if (index < 0 || index >= history.entries.length || index === history.index) return false
    inputRef.current = null
    pendingCoalesceKeysRef.current = []
    const next = cloneValue(history.entries[index])
    history.index = index
    history.lastSerialized = JSON.stringify(next)
    history.coalesceKey = null
    onRestoreRef.current(next)
    notify()
    return true
  }, [])

  const undo = useCallback(() => restoreAt(historyRef.current.index - 1), [restoreAt])
  const redo = useCallback(() => restoreAt(historyRef.current.index + 1), [restoreAt])
  const coalesceNext = useCallback((key: string | null) => {
    pendingCoalesceKeysRef.current.push(key)
  }, [])

  const pending = JSON.stringify(value) !== historyRef.current.lastSerialized

  return {
    canUndo: historyRef.current.index > 0 || pending,
    canRedo: !pending && historyRef.current.index < historyRef.current.entries.length - 1,
    undo,
    redo,
    reset: resetHistory,
    seed: seedHistory,
    coalesceNext,
  }
}
