class ItemLoader {
  async load({ item }) {
    if (!item?.type || !item.read) {
      return
    }
    try {
      return new TextDecoder().decode(await item.read())
    } catch {
      return null
    }
  }
}

export default ItemLoader
