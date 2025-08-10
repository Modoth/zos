let cryptoImporting
const ITEM_WROTEN_CHANNEL = 'item_channel'
const importAes = () => {
  if (!cryptoImporting) {
    cryptoImporting = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = './thirds/crypto-js.min.js'
      script.onload = () => resolve()
      script.onerror = () => reject()
      document.head.appendChild(script)
    })
  }
  return cryptoImporting
}

const encryptData = async (key, data) => {
  await importAes()
  const encrypted = CryptoJS.AES.encrypt(new TextDecoder().decode(data), key)
  return new TextEncoder().encode(encrypted.toString())
}

const decryptData = async (pwd, data) => {
  await importAes()
  const decrypted = CryptoJS.AES.decrypt(new TextDecoder().decode(data), pwd)
  return new TextEncoder().encode(decrypted.toString(CryptoJS.enc.Utf8))
}

class ProviderBase {
  constructor(info) {
    Object.assign(this, info)
    if (this.opener) {
      this.opener = this.shell.getProgram(this.opener)
    }
    if (this.editor) {
      this.editor = this.shell.getProgram(this.editor)
    }
    const getItemPath = async (item, args) => {
      const subtype = args?.subtype?.trim()
      if (subtype) {
        const path = await import('./thirds/path.js')
        if ((item.display = 'index')) {
          const ppath = path.dirname(item.path)
          const p = path.normalize(path.join(ppath, subtype))
          if (!p.startsWith(ppath)) {
            throw 'Invalid subtype'
          }
          return p
        } else {
          const p = path.normalize(item.path + '.' + subtype)
          if (!p.startsWith(item.path)) {
            throw 'Invalid subtype'
          }
          return p
        }
      }
      return item.path
    }
    this.existsItem = async (item, args) => {
      const path = await getItemPath(item, args)
      const dataType = await this.fs.exists(path, args?.nocache)
      if (!dataType) {
        return
      }
      if (!args?.subtype) {
        item.dataType = dataType
      }
      return path
    }
    const boradcasrItemWroten = (item, { source }) => {
      this.itemChannel =
        this.itemChannel ?? new BroadcastChannel(ITEM_WROTEN_CHANNEL)
      this.itemChannel.postMessage({ path: item.path, source })
    }

    if (this.encrypted) {
      let pwd
      const getPwd = () => {
        if (!pwd) {
          pwd = new Promise((resolve, reject) => {
            const p = prompt('密码')?.trim()
            if (!p) {
              reject()
            }
            resolve(p)
          })
        }
        return pwd
      }
      this.readItem = async (item, args) => {
        const pwd = await getPwd()
        let data = await (
          await this.fs.read(await getItemPath(item, args), args?.nocache)
        ).arrayBuffer()
        data = await decryptData(pwd, data)
        return data
      }
      this.writeItem = async (item, data, args) => {
        const pwd = await getPwd()
        if (data instanceof ArrayBuffer) {
        } else {
          if (typeof data !== 'string') {
            data = JSON.stringify(data)
          }
          data = new TextEncoder().encode(data)
        }
        data = await encryptData(pwd, data)
        const res = await this.fs.write(await getItemPath(item, args), data)
        boradcasrItemWroten(item, { source: args?.saveFrom })
        return res
      }
    } else {
      this.readItem = async (item, args) =>
        (
          await this.fs.read(await getItemPath(item, args), args?.nocache)
        ).arrayBuffer()
      this.writeItem = async (item, data, args) => {
        const res = await this.fs.write(await getItemPath(item, args), data)
        boradcasrItemWroten(item, { source: args?.saveFrom })
        return res
      }
    }
  }

  loadItem(f) {
    const pathseps = f.relativePath.split('/')
    const filename = pathseps.pop()
    let name = filename
    const relativeFolder = pathseps.join('/')
    let dataType = f.type
    let type
    const nameseps = filename.split('.').filter(Boolean)
    if (f.type === 'file' && nameseps.length > 1) {
      dataType = nameseps.pop().toLowerCase()
    }
    if (nameseps.length > 1) {
      type = nameseps.pop().toLowerCase()
    }
    // name = nameseps.join('.')
    name = nameseps[0]
    if (!type) {
      type = dataType
    }
    const item = {
      filename,
      encrypted: this.encrypted,
      name,
      displayName: filename,
      root: this.root,
      provider: this.name,
      apis: this.apis,
      external: this.external,
      fullscreen: f.fullscreen ?? this.fullscreen,
      path: this.root + f.relativePath,
      relativePath: f.relativePath,
      relativeFolder,
      type,
      dataType,
      relative: (path, type = 'file') =>
        this.loadItem({
          relativePath: f.relativePath + path,
          provider: this.name,
          type,
        }),
      find: async (rpath, type = 'file') => {
        let nPath
        if (rpath.startsWith('/')) {
          nPath = rpath
        } else {
          const path = await import('./thirds/path.js')
          if (item.dataType === 'directory') {
            nPath = path.normalize(path.join(f.relativePath, rpath))
          } else {
            nPath = path.normalize(
              path.join(path.dirname(f.relativePath), rpath),
            )
          }
        }

        return this.loadItem({
          relativePath: nPath,
          provider: this.name,
          type,
        })
      },
      saveItem: () => ({
        relativePath: f.relativePath,
        provider: this.name,
        type: f.type,
      }),
    }
    item.id = [this.name, item.relativePath]
    if (this.modifyItem) {
      this.modifyItem(item)
    }
    if (this.docType && item.dataType === this.docType) {
      item.docType = true
      item.opener = this.opener
      item.editor = this.editor
    }
    if (!item.opener) {
      item.opener = this.shell.getOpener(item)
      if (!item.opener) {
        item.type = item.dataType
        item.opener = this.shell.getOpener(item)
      }
    }
    if (!item.editor) {
      item.editor = this.shell.getEditor(item)
    }
    item.editable =
      this.editable && (item.editor || item.dataType === 'directory')
    item.read = (args) => this.readItem(item, args)
    item.exists = (args) => this.existsItem(item, args)
    item.write = (data, args) => this.writeItem(item, data, args)
    item.commit = async (versionName) => {
      if (!versionName || versionName.includes('/')) {
        throw `Invalid versionName: ${versionName}`
      }
      const relativePath = this.config.commitPath(
        item.relativePath,
        versionName,
      )
      const target = `${this.root}${relativePath}`
      await this.fs.move(item.path, target, { copy: true, moveOverride: true })
    }
    item.versions = async (name) => {
      const path = this.config.commitPath(item.relativePath)
      return await this.get(path).catch(() => [])
    }
    item.watch = (onWroten) => {
      const channel = new BroadcastChannel(ITEM_WROTEN_CHANNEL)
      channel.onmessage = (event) => {
        const { path, source } = event.data
        if (path === item.path) {
          onWroten({ source })
        }
      }
      return () => {
        channel.close()
      }
    }
    return item
  }

  async get(relativePath, options) {
    const path = this.root + relativePath
    const filter = options?.filter
    const recursive = !!options?.recursive
    const ignoreDirectory = options?.ignoreDirectory
    const fetchopt = { headers: {}, signal: options?.signal }
    if (filter) {
      fetchopt.headers['path-includes'] = filter
    }
    if (recursive) {
      fetchopt.headers['path-includes-recursive'] = true
    }
    let items
    try {
      items = await (await fetch(path, fetchopt)).json()
    } catch {
      items = [{ type: 'error', name: '加载失败' }]
    }
    if (ignoreDirectory) {
      items = items.filter((i) => i.type !== 'directory')
    }
    if (this.filterItems) {
      items = items.filter((i) => i.type === 'error' || this.filterItems(i))
    }
    items = items.map((f) =>
      this.loadItem({
        type: f.type,
        relativePath: relativePath.replace(/\/+$/, '') + '/' + f.name,
      }),
    )
    return items
  }
}

export default ProviderBase
