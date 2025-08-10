class WindowsProvider {
  constructor(info) {
    Object.assign(this, info)
    this.name = '已打开'
    this.id = 'windows'
    this.opener = {
      open: (args, { item }) => {
        this.shell.openWindow(item.window)
      },
    }
    this.searchPriority = -2
  }

  refresh() {
    this.onchange?.()
  }

  async get() {
    return Array.from(this.shell.windows.values(), (w) => {
      const obj = {
        type: 'window',
        virtualOpen: true,
        window: w,
        highlight: w === this.shell.currentWindow,
        opener: this.opener,
      }
      const item = this.shell.utils.wrapChangableObject(obj, 'displayName')
      const updateDisplayName = () => {
        item.displayName = w.displayName ?? w.title
      }
      w.addEventListener?.('displayName', () => {
        updateDisplayName()
      })
      updateDisplayName()
      return item
    }).reverse()
  }
}

export default WindowsProvider
