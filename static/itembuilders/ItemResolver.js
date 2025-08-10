class ItemResolver {
  constructor({ fs, shell }) {
    this.fs = fs
    this.shell = shell
  }
  async findRelativeFile({ relativePath, root }, fileName) {
    const parents = relativePath.split('/').slice(0, -1)
    const match = fileName.match(/^(?<dots>\.*)(?<fileName>\/.*)$/)
    if (match) {
      if (!match.groups.dots.length) {
        return fileName
      }
      if (match.groups.dots.length === 1) {
        return parents.join('/') + match.groups.fileName
      }
      return (
        parents.slice(0, -(match.groups.dots.length - 1)).join('/') +
        match.groups.fileName
      )
    }
    while (parents.length) {
      try {
        const folder = parents.join('/')
        const items = await this.fs.readDir(root + folder)
        if (items.find((i) => i.name === fileName)) {
          return folder + '/' + fileName
        }
        parents.pop()
      } catch {
        return
      }
    }
    return
  }
  async resolve({ source, item }) {
    if (!item?.root || !item?.relativePath) {
      return
    }
    const refFile = await this.findRelativeFile(item, source)
    if (!refFile) {
      return
    }
    const provider = this.shell.getProvider(item.provider)
    if (!provider?.loadItem) {
      return
    }
    const refFileItem = provider.loadItem({
      relativePath: refFile,
      type: 'file',
    })
    return refFileItem
  }
}

export default ItemResolver
