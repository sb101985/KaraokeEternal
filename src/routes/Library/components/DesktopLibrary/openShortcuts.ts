export const SHORTCUTS_EVENT = 'bl-shortcuts'
export const openShortcuts = () => window.dispatchEvent(new CustomEvent(SHORTCUTS_EVENT))
