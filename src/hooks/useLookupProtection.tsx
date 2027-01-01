import { useEffect, useRef } from 'react'
import { App } from 'antd'
import type { EntityFieldDTO } from '../api/entity'

export type LookupChangeHandler = (id: number | undefined, source: Record<string, unknown> | undefined, commit: () => void) => void

/** The baseline only contains values copied during the current editing session. */
export default function useLookupProtection(resetKey: string | number) {
  const { modal, message } = App.useApp()
  const baseline = useRef<Record<string, Record<string, unknown>>>({})
  useEffect(() => { baseline.current = {} }, [resetKey])

  return (scope: string, mapping: Record<string, unknown> | undefined, fields: EntityFieldDTO[],
    readValues: () => Record<string, unknown>, writeValues: (patch: Record<string, unknown>) => void): LookupChangeHandler | undefined => {
    const protectedEntries = Object.entries(mapping || {}).flatMap(([target, item]) => {
      const config = item as Record<string, unknown> | null
      return config?.protect_manual === true && typeof config.source === 'string' ? [{ target, source: config.source }] : []
    })
    if (!protectedEntries.length) return undefined
    return (id, source, commit) => {
      if (id !== undefined && (!source || protectedEntries.some(entry => !(entry.source in source)))) {
        message.warning('部分来源字段不可读取，请重新选择或联系管理员。')
        return
      }
      const values = readValues()
      const previous = baseline.current[scope] || {}
      const automatic: Record<string, unknown> = {}
      const conflicts: Record<string, unknown> = {}
      for (const entry of protectedEntries) {
        const current = values[entry.target]
        const incoming = id === undefined ? null : source?.[entry.source] ?? null
        const unchanged = entry.target in previous && JSON.stringify(current) === JSON.stringify(previous[entry.target])
        if (current == null || current === '' || unchanged || JSON.stringify(current) === JSON.stringify(incoming)) automatic[entry.target] = incoming
        else conflicts[entry.target] = incoming
      }
      const apply = (replace: boolean) => {
        const patch = replace ? { ...automatic, ...conflicts } : automatic
        baseline.current[scope] = { ...patch }
        writeValues(patch)
        commit()
      }
      if (!Object.keys(conflicts).length) { apply(true); return }
      const labels = Object.keys(conflicts).map(code => fields.find(field => field.field === code)?.label || code)
      const dialog = modal.confirm({
        title: id === undefined ? '清空关联记录' : '更换关联记录',
        content: '以下字段包含手工填写的值：' + labels.join('、'),
        okText: id === undefined ? '清空这些值' : '更新这些值',
        cancelText: '取消',
        onOk: () => apply(true),
        footer: (_, { OkBtn, CancelBtn }) => <>
          <CancelBtn />
          <button type="button" className="ant-btn ant-btn-default" onClick={() => { dialog.destroy(); apply(false) }}>保留手工值</button>
          <OkBtn />
        </>,
      })
    }
  }
}
