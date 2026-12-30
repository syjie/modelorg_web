import { afterEach, describe, expect, it } from 'vitest'

import { hasVisibleDesignOverlay } from './designOverlay'

describe('designOverlay', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('识别真实弹窗、确认框和抽屉，并忽略隐藏浮层', () => {
    const modal = document.createElement('div')
    modal.className = 'ant-modal-wrap'
    document.body.appendChild(modal)
    expect(hasVisibleDesignOverlay()).toBe(true)

    modal.style.display = 'none'
    expect(hasVisibleDesignOverlay()).toBe(false)
    modal.remove()

    const popover = document.createElement('div')
    popover.className = 'ant-popover'
    document.body.appendChild(popover)
    expect(hasVisibleDesignOverlay()).toBe(true)

    popover.classList.add('ant-popover-hidden')
    expect(hasVisibleDesignOverlay()).toBe(false)

    const drawer = document.createElement('div')
    drawer.className = 'ant-drawer-open'
    document.body.appendChild(drawer)
    expect(hasVisibleDesignOverlay()).toBe(true)
  })
})
