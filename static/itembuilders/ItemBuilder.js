class ItemBuilder {
  constructor(info) {
    Object.assign(this, info)
    this.doContext = {
      doAsync: this.do.bind(this),
      doSync: this.doSync.bind(this),
    }
  }

  async do(func, ...args) {
    for (const p of this.plugins) {
      if (!p[func]) {
        continue
      }
      try {
        const res = await p[func](...args)
        if (res === undefined) {
          continue
        }
        return res
      } catch {
        continue
      }
    }
  }

  doSync(func, ...args) {
    for (const p of this.plugins) {
      if (!p[func]) {
        continue
      }
      try {
        const res = p[func](...args)
        if (res === undefined) {
          continue
        }
        return res
      } catch {
        continue
      }
    }
  }

  async loadItem({ item }, ctx) {
    let content = await this.loadOriginalItem({ item }, ctx)
    let transformedContent = await this.do('transform', { content }, ctx)
    if (transformedContent === undefined) {
      transformedContent = content
    }
    return transformedContent
  }

  async loadOriginalItem({ item }, ctx) {
    const content = await this.do('load', { item }, ctx)
    if (!content) {
      return content
    }
    const reg = /(^|(?<=\n))[ \t]*#import\s+(?<ref>.*?)\s*?(?=\n|$)/g
    return await this.replaceAllAsync(content, reg, async (m, { ref }) => {
      const resolved = await this.do('resolve', { source: ref, item }, ctx)
      if (!resolved) {
        return m
      }
      const res = await this.loadItem({ item: resolved }, ctx)
      if (res === undefined || res === null) {
        return m
      }
      return res
    })
  }

  async build(item) {
    const ctx = { ...this.doContext, root: item }
    const content = await this.loadItem({ item }, ctx)
    return await this.do('generate', { content }, ctx)
  }

  async replaceAllAsync(str, reg, f) {
    const matchs = []
    str.replaceAll(reg, (...args) => {
      matchs.push([args[0], args.pop()])
      return ''
    })
    if (!matchs?.length) {
      return str.toString()
    }
    const contents = await Promise.all(matchs.map((m) => f(...m)))
    return str
      .replaceAll(reg, () => {
        return contents.shift()
      })
      .toString()
  }
}

export default ItemBuilder
