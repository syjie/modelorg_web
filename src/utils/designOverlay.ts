const OVERLAY_SELECTORS = [
  '.ant-modal-wrap',
  '.ant-drawer-open',
  '.ant-popover',
  '.ant-dropdown',
  '.ant-select-dropdown',
  '.ant-picker-dropdown',
].join(',')

const HIDDEN_OVERLAY_CLASSES = [
  'ant-modal-wrap-hidden',
  'ant-popover-hidden',
  'ant-dropdown-hidden',
  'ant-select-dropdown-hidden',
  'ant-picker-dropdown-hidden',
]

/** 判断页面上是否仍有可见的 antd 浮层，避免全局快捷键作用到被遮挡的设计器。 */
export function hasVisibleDesignOverlay() {
  return Array.from(document.querySelectorAll<HTMLElement>(OVERLAY_SELECTORS)).some(
    (element) => {
      if (
        HIDDEN_OVERLAY_CLASSES.some((className) =>
          element.classList.contains(className),
        )
      ) {
        return false
      }
      if (element.getAttribute('aria-hidden') === 'true') return false
      if (element.hidden) return false
      const style = window.getComputedStyle(element)
      return style.display !== 'none' && style.visibility !== 'hidden'
    },
  )
}
