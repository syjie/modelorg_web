const backupLifetime = 7 * 24 * 60 * 60 * 1000

/** 只序列化设计配置，排除临时凭证、附件内容和试跑上下文。 */
export function serializeDesignBackup(backup: unknown): string {
  return JSON.stringify(backup, (key, value: unknown) => {
    const normalized = key.toLowerCase().replace(/[_\s-]/g, '')
    if (/credential|password|passwd|secret|token|authorization|apikey/.test(normalized)) return undefined
    if (['requestbody', 'responsebody', 'rawbody', 'headers', 'formdata', 'previewdata',
      'simulationresult', 'filelist', 'attachmentdata'].includes(normalized)) return undefined
    if (value instanceof Blob) return undefined
    return value
  })
}

/** 将已过滤敏感字段的设计副本下载为 JSON 文件，供基线变化后另存。 */
export function downloadDesignBackup(filename: string, backup: unknown) {
  const blob = new Blob([serializeDesignBackup(backup)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** 退出时清除所有设计副本，进入设计器时仅删除过期或损坏的副本。 */
export function clearDesignBackups(all = false) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!/^modelorg:(flow-design|entity-layout|entity-field):/.test(key)) continue
      if (!all) {
        try {
          const backup: unknown = JSON.parse(localStorage.getItem(key) || 'null')
          if (backup && typeof backup === 'object' && 'savedAt' in backup) {
            const savedAt = Date.parse(String(backup.savedAt))
            if (savedAt >= Date.now() - backupLifetime && savedAt <= Date.now()) continue
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error
          console.warn('设计副本格式错误，已过期处理')
        }
      }
      localStorage.removeItem(key)
    }
  } catch (error) {
    console.warn('清理设计副本失败', error)
  }
}
