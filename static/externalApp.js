class ExternalApp {
  constructor(info) {
    Object.assign(this, info)
    if (this.item) {
      this.id = [
        'externalapp',
        ...(this.item.id instanceof Array ? this.item.id : [this.item.id]),
      ]
    } else if (this.provider && this.relativePath) {
      const relativePath =
        this.relativePath +
        (this.relativePath.endsWith('/') ? 'index.html' : '')
      this.id = ['externalapp', this.provider, relativePath]
    }
  }

  init() {
    if (this.item === undefined) {
      const provider = this.shell.getProvider(this.provider)
      if (!provider?.loadItem) {
        this.item = null
        return
      }
      this.item = provider.loadItem({
        relativePath:
          this.relativePath +
          (this.relativePath.endsWith('/') ? 'index.html' : ''),
        type: 'file',
      })
    }
    this.id = [
      'externalapp',
      ...(this.item.id instanceof Array ? this.item.id : [this.item.id]),
    ]
  }

  async open(args) {
    const externalOpener = this.shell.getProgram('externalappopener')
    if (!externalOpener) {
      return document.createElement('div')
    }
    return await externalOpener.open({
      fullscreen: this.fullscreen,
      ...args,
      item: this.item,
      fileItem: args.item,
    })
  }
}

export default ExternalApp
