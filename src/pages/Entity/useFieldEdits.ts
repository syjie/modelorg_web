import { useCallback, useRef, useState } from 'react'
import type { FormInstance } from 'antd'
import { useUndoRedo } from '../../hooks/useUndoRedo'
import {
  clearDesignBackups,
  downloadDesignBackup,
  serializeDesignBackup,
} from '../../utils/process/designBackup'

type FieldValues = Record<string, unknown>
interface Copy {
  savedAt: string
  baseline: string
  values: FieldValues
}

/** 仅记录当前字段编辑弹窗里的配置，保存后清除本地副本。 */
export function useFieldEdits(form: FormInstance, key: string, onRestore?: () => void) {
  const [values, setValues] = useState<FieldValues>({})
  const [copy, setCopy] = useState<Copy>()
  const [staleCopy, setStaleCopy] = useState<Copy>()
  const [warning, setWarning] = useState('')
  const baseline = useRef('')
  const discard = useCallback(() => {
    setCopy(undefined)
    setStaleCopy(undefined)
    if (!key) return
    try {
      localStorage.removeItem(key)
    } catch {
      setWarning('浏览器存储不可用，无法清除字段副本')
    }
  }, [key])

  const record = useCallback(() => {
    const next = structuredClone(form.getFieldsValue(true)) as FieldValues
    setValues(next)
    setStaleCopy(undefined)
    if (!key) return
    if (serializeDesignBackup(next) === baseline.current) {
      discard()
      return
    }
    try {
      localStorage.setItem(key, serializeDesignBackup({
        savedAt: new Date().toISOString(), baseline: baseline.current, values: next,
      }))
      setCopy(undefined)
    } catch {
      setWarning('浏览器存储不可用，刷新会丢失未保存的字段修改')
    }
  }, [discard, form, key])

  const apply = useCallback((next: FieldValues) => {
    onRestore?.()
    form.resetFields()
    form.setFieldsValue(next)
    record()
  }, [form, onRestore, record])
  const history = useUndoRedo(values, apply, { resetKey: key })
  const initialize = useCallback(() => {
    const initial = structuredClone(form.getFieldsValue(true)) as FieldValues
    setValues(initial)
    history.reset(initial)
    baseline.current = serializeDesignBackup(initial)
    if (!key) return
    try {
      clearDesignBackups()
      const raw = localStorage.getItem(key)
      if (!raw) return
      const saved = JSON.parse(raw) as Copy
      if (saved.baseline === baseline.current && saved.values && typeof saved.values === 'object') {
        setCopy(saved)
      } else {
        setStaleCopy(saved)
        setWarning('字段基线已变化，旧副本仅可比较或下载另存')
      }
    } catch {
      setWarning('无法读取字段副本，刷新前请保存修改')
    }
  }, [form, history.reset, key])
  return {
    history, initialize, record, discard, warning, copy, staleCopy, values,
    recover: () => { if (copy) apply(copy.values) },
    downloadStale: () => {
      if (staleCopy) {
        downloadDesignBackup(
          `field-${staleCopy.baseline.slice(0, 12)}-${staleCopy.savedAt.replace(/[:.]/g, '-')}.json`,
          staleCopy,
        )
      }
    },
  }
}
