/**
 * Global toast dispatcher.
 * 
 * This uses a custom DOM event so the axios interceptor (which runs outside
 * React) can trigger toasts that any mounted React component listens for.
 */

export function showGlobalToast(message, type = 'error') {
  window.dispatchEvent(
    new CustomEvent('global-toast', {
      detail: { message, type },
    })
  )
}
