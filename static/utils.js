const loadTasks = {}
const styles = {}
const utils = {
  timestamp: () => {
    const now = new Date()

    const year = now.getFullYear()
    const month = (now.getMonth() + 1).toString().padStart(2, '0') // Month is 0-indexed
    const day = now.getDate().toString().padStart(2, '0')
    const hours = now.getHours().toString().padStart(2, '0')
    const minutes = now.getMinutes().toString().padStart(2, '0')
    const seconds = now.getSeconds().toString().padStart(2, '0')
    const milliseconds = now.getMilliseconds().toString().padStart(3, '0')

    return `${year}${month}${day}_${hours}${minutes}${seconds}_${milliseconds}`
  },
  useNodeImportmap: (() => {
    const loadImportmap = async (node_modules) => {
      const getSubdir = async (dir) => {
        const res = await (await fetch(dir)).json()
        return res.filter((i) => i.type === 'directory').map((i) => i.name)
      }
      const dirs = await getSubdir(node_modules)
      const imports = {}
      const addImport = async (dir) => {
        if (dir.includes('.')) {
          return
        }
        let pkg
        try {
          pkg = await (
            await fetch(`${node_modules}/${dir}/package.json`)
          ).json()
        } catch (error) {
          return
        }
        const getModuleExportPath = (relative) =>
          `${node_modules}/${dir}/${relative.replace(/^\.\//, '')}`
        if (pkg.exports) {
          if (pkg.exports.import) {
            if (typeof pkg.exports.import === 'string') {
              imports[dir] = getModuleExportPath(pkg.exports.import)
            }
            return
          }
          for (const p in pkg.exports) {
            if (p === '.') {
              if (typeof pkg.exports[p]?.import?.default === 'string') {
                imports[dir] = getModuleExportPath(
                  pkg.exports[p].import.default,
                )
              }
              return
            }

            let ipt
            if (typeof pkg.exports[p] === 'string') {
              ipt = pkg.exports[p]
            } else if (typeof pkg.exports[p]?.import === 'string') {
              ipt = pkg.exports[p].import
            }
            if (!ipt) {
              continue
            }
            const exportsPair = []
            if (p.includes('*')) {
              // hard code
              const endings = '/*.js'
              if (ipt.endsWith(endings)) {
                const folder = ipt
                  .slice(0, -endings.length)
                  .replace(/^\.\//, '')
                const folderPath = getModuleExportPath(folder)
                const files = (await (await fetch(folderPath)).json())
                  .filter((i) => i.type === 'file' && i.name.endsWith('.js'))
                  .map((i) => i.name)
                files.forEach((f) => {
                  imports[`${dir}/${folder}/${f.slice(0, -'.js'.length)}`] =
                    `${folderPath}/${f}`
                })
              }
            } else {
              imports[`${dir}/${p.replace(/^\.\//, '')}`] =
                getModuleExportPath(ipt)
            }
          }
          //pkg.exports?.import ??
        } else {
          imports[dir] = getModuleExportPath(
            pkg.module ?? pkg.main ?? 'index.js',
          )
        }
      }
      for (const dir of [...dirs]) {
        if (dir.startsWith('@')) {
          const subdirs = await await getSubdir(node_modules + '/' + dir)
          for (const subdir of subdirs) {
            await addImport(dir + '/' + subdir)
          }
        } else {
          await addImport(dir)
        }
      }
      return {
        imports: Object.assign({}, imports, utils.importsMapConfig),
      }
    }

    let task = undefined
    let node_modules = undefined

    const useNodeImportmap = async (node_modules_url, opts) => {
      const { thenLoad, delay } = opts ?? {}
      node_modules = node_modules ?? node_modules_url
      if (delay) {
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
      if (task) {
        return task
      }
      task = Promise.resolve(
        (async () => {
          if (document.getElementById('importmap')) {
            return
          }
          const CACHE_KEY = `importmap`
          let importmap = globalThis.localStorage?.getItem?.(CACHE_KEY)
          if (!importmap) {
            importmap = await loadImportmap(node_modules)
            importmap = JSON.stringify(importmap, null, 2)
            globalThis.localStorage?.setItem?.(CACHE_KEY, importmap)
            if (navigator.userAgent.toLowerCase().includes('firefox')) {
              window.location.reload()
              return
            }
          }

          const importMapScript = document.createElement('script')
          importMapScript.type = 'importmap'
          importMapScript.id = 'importmap'
          importMapScript.textContent = importmap
          document.head.appendChild(importMapScript)
          if (thenLoad) {
            await import(thenLoad)
          }
        })(),
      )
      return task
    }
    return useNodeImportmap
  })(),
  getMimeType: async (url) => {
    mimeTypes = mimeTypes ?? (await import('./mimeTypes.js')).default
    const ext = url.split('.').pop().toLowerCase()
    /**@type {string} */
    const mimeType = mimeTypes[ext]
    return mimeType
  },
  wrapChangableObject: (obj, ...props) => {
    const ps = props.length ? new Set(props) : undefined
    const eventHandlers = []
    const addEventListener = (prop, handler) => {
      eventHandlers.push([prop, handler])
    }
    let raise = true
    const assignFrom = (n, clear) => {
      transact(() => {
        if (clear) {
          for (let p in obj) {
            delete obj[p]
          }
        }
        Object.assign(obj, n)
      })
    }
    const transact = (f) => {
      raise = false
      f()
      raise = true
      obj.onchange?.(undefined, undefined)
      ;(async () => {
        for (const [p, h] of eventHandlers) {
          // if (p === undefined) {
          await h(undefined, undefined)
          // }
        }
      })()
    }
    return new Proxy(obj, {
      get(obj, prop) {
        switch (prop) {
          case 'getData':
            return () => obj
          case 'addEventListener':
            return addEventListener
          case 'assignFrom':
            return assignFrom
          case 'transact':
            return transact
          default:
            return obj[prop]
        }
      },
      set(obj, prop, value) {
        obj[prop] = value
        if (!raise) {
          return true
        }
        if (ps && !ps.has(prop)) {
          return true
        }
        obj.onchange?.(prop, value)
        ;(async () => {
          for (const [p, h] of eventHandlers) {
            if (p === undefined || p === prop) {
              await h(prop, value)
            }
          }
        })()
        return true
      },
    })
  },
  loadStyle: (url) => {
    if (styles[url]) {
      return
    }
    styles[url] = true
    const style = document.createElement('link')
    style.rel = 'stylesheet'
    style.href = url
    document.head.appendChild(style)
  },
  resolveModule: (url) => {
    if (url.startsWith('/') || url.startsWith('.')) {
      return url
    }
    const modules = utils.modulesConfig ?? {}
    const moduleName = url.split('/').shift()
    if (!modules[moduleName]) {
      throw `no such module ${moduleName}`
    }
    return modules[moduleName] + url.slice(moduleName.length)
  },
  import: (url) => import(utils.resolveModule(url)),
  loadLibrary: async (name, url, callback) => {
    if (!url) {
      url = name
    }
    url = utils.resolveModule(url)
    if (!loadTasks[name]) {
      // !(mermaid instanceof HTMLElement)
      let existed = window[name]
      if (
        existed &&
        !(existed instanceof HTMLElement || existed instanceof HTMLCollection)
      ) {
        loadTasks[name] = existed
      } else {
        window[name] = undefined
        const script = document.createElement('script')
        script.src = url
        loadTasks[name] = new Promise((resolve, reject) => {
          script.onload = () => resolve()
          script.onerror = () => reject()
        })
        document.head.appendChild(script)
        await loadTasks[name]
        await new Promise((resolve) => setTimeout(resolve, 0))
        loadTasks[name] = window[name]
        callback?.(loadTasks[name])
        if (existed) {
          window[name] = existed
        }
      }
    }
    return loadTasks[name]
  },
  loadSed: async () => {
    return await utils.loadLibrary('fn_gnu_sed', 'sed')
  },
}

export default utils
