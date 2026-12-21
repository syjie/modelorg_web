export const MESSAGE_CHANGED_EVENT = 'modelorg:messages-changed'

// notifyMessageChanged 通知布局层刷新站内消息未读徽标。
export function notifyMessageChanged() {
  window.dispatchEvent(new Event(MESSAGE_CHANGED_EVENT))
}
