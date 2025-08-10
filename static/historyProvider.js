import config from './config.js'

const STORAGE_KEY = 'history_items'
class ProviderBase {
  constructor(info) {
    Object.assign(this, info)
    this.id = 'history'
    this.searchPriority = -1
    const maxCount = config.maxHistoryCount ?? 7
    info.shell.addEventListener('open', async (item) => {
      await this.load()
      item = item.saveItem()
      this.items = this.items.filter(
        (i) =>
          i.provider !== item.provider || i.relativePath !== item.relativePath,
      )
      this.items.unshift(item)
      this.items = this.items.slice(0, maxCount)
      this.save()
      this.onchange?.()
    })
    info.shell.addEventListener('openfailed', async (item) => {
      await this.load()
      item = item.saveItem()
      const existed = this.items.length
      this.items = this.items.filter(
        (i) =>
          i.provider !== item.provider || i.relativePath !== item.relativePath,
      )
      if (this.items.length === existed) {
        return
      }
      this.save()
      this.onchange?.()
    })
    this.actions = [
      {
        name: '🧹',
        onclick: async () => {
          this.items = []
          await this.save()
          window.localStorage.clear()
          this.onchange?.()
        },
      },
    ]
  }

  async load() {
    if (!this.loading) {
      this.loading = new Promise((resolve) => {
        try {
          const str = window.localStorage.getItem(STORAGE_KEY)
          const items = JSON.parse(str)
          this.items = items instanceof Array ? items : []
        } catch (error) {
          console.log(error)
          this.items = []
        }
        resolve()
      })
    }
    await this.loading
  }

  async save() {
    if (this.items.length) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.items))
    } else {
      window.localStorage.clear(STORAGE_KEY)
    }
  }

  async get() {
    await this.load()
    return this.items
      .map((i) => {
        const provider = this.shell.getProvider(i.provider)
        if (!provider?.loadItem) {
          return
        }
        return provider.loadItem(i)
      })
      .filter((i) => i)
  }
}

export default ProviderBase
