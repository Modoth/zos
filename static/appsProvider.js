import ProviderBase from "./ProviderBase.js"

class Provider extends ProviderBase {
  constructor(info) {
    super(info)
    this.filterItems = (f) =>
      (f.type === 'directory' && !f.name.endsWith('.files')) ||
      (f.type === 'file' && f.name.endsWith('.html'))
    this.modifyItem = (item) => {
      item.displayName = item.name
    }
  }
}

export default Provider
