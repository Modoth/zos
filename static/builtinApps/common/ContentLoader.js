String.prototype.replaceAllAsync = async function (reg, f) {
  const str = this
  const matchs = []
  str.replaceAll(reg, (...args) => {
    matchs.push(args.pop())
    return ''
  })
  if (!matchs?.length) {
    return str.toString()
  }
  const contents = await Promise.all(matchs.map(f))
  return str
    .replaceAll(reg, () => {
      return contents.shift()
    })
    .toString()
}

class ContentLoader {
  constructor(info) {
    Object.assign(this, info)
  }

  async findRelativeFile({ relativePath }, fileName) {
    const parents = relativePath.split('/').slice(0, -1)
    const match = fileName.match(/^(?<dots>\.*)(?<fileName>\/.*)$/)
    if (match) {
      if (!match.groups.dots.length) {
        return fileName
      }
      return (
        parents.slice(0, -(match.groups.dots.length - 1)).join('/') +
        match.groups.fileName
      )
    }
    while (parents.length) {
      try {
        const folder = parents.join('/')
        const items = await this.fs.readDir(this.root + folder)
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

  async load(item) {
    const fileContent = new TextDecoder().decode(await item.read())
    let provider
    const reg =
      /(^|(?<=\n))(?<ref>\S+\.(?:md|markdown))(?:\s+(?<args>[^\n]*))??(?=\n|$)/g
    return await fileContent.replaceAllAsync(reg, async ({ ref, args }) => {
      const refFile = await this.findRelativeFile(item, ref)
      if (!refFile) {
        return ref
      }
      provider = provider ?? this.shell.getProvider(item.provider)
      if (!provider?.loadItem) {
        return ref
      }
      const refFileItem = provider.loadItem({
        relativePath: refFile,
        type: 'file',
      })
      return await this.load(refFileItem)
    })
  }
}

export default ContentLoader
