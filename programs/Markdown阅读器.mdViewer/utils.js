const loadTasks = {}
const styles = {}
const utils = {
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
          if (p === undefined) {
            await h(undefined, undefined)
          }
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
  loadLibrary: async (name, url, callback) => {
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
        loadTasks[name] = window[name]
        callback?.(loadTasks[name])
        if (existed) {
          window[name] = existed
        }
      }
    }
    return loadTasks[name]
  },
}

export default utils
