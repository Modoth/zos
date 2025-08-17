const appendSpace = (container) => {
  const space = document.createElement('div')
  space.classList.add('space')
  container.appendChild(space)
  return space
}

const FILE_NOT_FOUND = 'file not found'
const FILE_OP_FAILED = 'file op failed'

const additionalMimeTypes = {
  cast: 'application/asciinema',
  ipynb: 'application/vnd.jupyter',
  ts: 'text/typescript',
  tsx: 'text/tsx',
  jsx: 'text/jsx',
  py: 'text/python3',
}
let mimeTypes
const popupId = (id) => {
  const { origin, pathname } = window.location
  const url = `${origin}${pathname}#${id}`
  window.open(url)
}
const main = async () => {
  const embedui = window.location.search.includes('embedui')
  if (window.nodelab) {
    document.body.classList.add('nodelab')
  }
  const { default: config, setEnv, env } = await import('./config.js')
  const utils = (await import('./utils.js')).default
  utils.useNodeImportmap('/data/npm/zos/node_modules', {
    delay: 3000,
  })
  utils.modulesConfig = config.modules
  utils.importsMapConfig = config.importsMap
  const ExternalApp = (await import('./externalApp.js')).default
  const shell = (() => {
    const shell = {
      windows: new Map(),
      utils,
    }
    const eventHandlers = {}
    shell.addEventListener = (type, handler) => {
      if (!eventHandlers[type]) {
        eventHandlers[type] = []
      }
      eventHandlers[type].push(handler)
    }
    shell.removeEventListener = (type, handler) => {
      if (!eventHandlers[type]) {
        return
      }
      eventHandlers[type] = eventHandlers[type].filter((h) => h !== handler)
    }
    shell.fireEvent = async (type, event) => {
      if (!eventHandlers[type]) {
        return
      }
      for (const handler of eventHandlers[type]) {
        await handler(event)
      }
    }
    return shell
  })()
  if (!embedui) {
    const CommandPalette = (await import('./CommandPalette.js')).default
    const { OpenAI } = await utils.import('openai/+esm')
    const aiClient = new OpenAI({
      baseURL: config.ai.server,
      apiKey: config.ai.apiKey ?? 'lm-studio',
      dangerouslyAllowBrowser: true,
    })
    aiClient.authHeaders = () => {
      return {
        'x-proxy-authorization': `Bearer ${config.ai.apiKey ?? 'lm-studio'}`,
      }
    }
    shell.ai = {
      client: aiClient,
      config: config.ai,
    }
    shell.createAIClient = async (id) => {
      const config = shell.ai.config
      if (config.domain) {
        const { default: FriendAIClient } = await import(
          './ai/FriendAIClient.js'
        )
        return new FriendAIClient(config.domain, {
          utils: shell.utils,
          shell,
          config,
          id,
        })
      } else {
        const openAIClient = shell.ai.client
        const { default: OpenAIClient } = await import('./ai/OpenAIClient.js')
        return new OpenAIClient(openAIClient, { config })
      }
    }
    shell.palette = new CommandPalette({
      config: config.palette,
      ai: shell.ai,
      utils: shell.utils,
      avtiveItem: () => shell.currentWindow?.fileItem,
      shell,
    })
  }

  const base = window.location.pathname.split('/').slice(0, -1).join('/')
  const fs = {
    write: async (file, content) => {
      return await fetch(file, {
        body: content,
        method: 'post',
      })
    },
    rm: async (file) => {
      return await fetch(file, {
        method: 'delete',
      })
    },
    mkdir: async (file) => {
      return await fetch(file, {
        method: 'put',
      })
    },
    exist: async (file) => {
      const res = await fetch(file, { method: 'head' })
      if (!res?.ok) {
        return false
      }
      return res.headers.get('Content-Type') === 'application/jsondir+json'
        ? 'directory'
        : 'file'
    },
    move: async (source, target, opt) => {
      const headers = { 'Move-From': encodeURI(source) }
      if (opt?.copy) {
        headers['Copy-File'] = true
      }
      if (opt?.moveOverride) {
        headers['move-override'] = true
      }
      const res = await fetch(target, {
        method: 'put',
        headers,
      })
      if (!res?.ok) {
        throw FILE_OP_FAILED
      }
    },
    read: async (file, ignoreCache) => {
      const res = await fetch(
        file,
        ignoreCache ? { cache: 'reload' } : undefined,
      )
      if (res.status === 404) {
        throw FILE_NOT_FOUND
      }
      return res
    },
    readDir: async (dir, opt) => {
      const fetchopt = { cache: 'reload', headers: {} }
      if (opt.recursive) {
        fetchopt.headers['path-includes-recursive'] = true
      }
      return await (await fetch(dir, fetchopt)).json()
    },
    create: async (file) => {
      const res = await fetch(file, { method: 'head' })
      if (res?.ok) {
        return
      }
      return await fetch(file, {
        method: 'post',
      })
    },
  }
  fs.exists = fs.exist
  shell.getProvider = (name) => providers[name]
  const programs = {}
  const appsInfo = await (await fetch('./builtinApps')).json()
  const files = new Set(appsInfo.map((i) => i.name))
  for (const info of appsInfo) {
    if (info.type === 'file' && info.name.endsWith('.js')) {
      const App = (await import(`./builtinApps/${info.name}`)).default
      const css = info.name.replace(/\.js$/, '.css')
      const app = new App({
        css: files.has(css) ? `/static/builtinApps/${css}` : undefined,
        ...info,
        shell,
        fs,
        programs,
        utils,
        config,
      })
      programs[app.id] = app
    }
  }
  if (config.externalApps?.length) {
    for (const info of config.externalApps) {
      const app = new ExternalApp({
        ...info,
        shell,
        fs,
        programs,
        utils,
        config,
      })
      programs[app.id] = app
    }
  }
  const openTypes = {}
  const editTypes = {}
  shell.canOpen = (item) => {
    return !!shell.getOpener(item)
  }
  shell.canEdit = (item) => {
    return !!shell.getEditor(item)
  }
  shell.getProgram = (name) => programs[name]
  shell.getOpener = (item) => openTypes[item.type]?.[0]
  shell.getEditor = (item) => editTypes[item.dataType]?.[0]
  shell.getApps = (item, editable) =>
    Array.from(
      new Set([
        ...(openTypes[item.type] ?? []),
        ...(editable ? (editTypes[item.dataType] ?? []) : []),
        ...(openTypes['*'] ?? []),
        ...(editable ? (editTypes['*'] ?? []) : []),
      ]),
    )
  for (const id in programs) {
    const app = programs[id]
    for (const type of app.openTypes ?? []) {
      openTypes[type] = openTypes[type] ?? []
      openTypes[type].push(app)
    }
    for (const type of app.editTypes ?? []) {
      editTypes[type] = editTypes[type] ?? []
      editTypes[type].push(app)
    }
  }
  const updateOpenerOrder = () => {
    for (const type in openTypes) {
      if (openTypes[type]?.length > 1) {
        openTypes[type].sort((i, j) => (i.opriority ?? 0) - (j.opriority ?? 0))
      }
    }
    for (const type in editTypes) {
      if (editTypes[type]?.length > 1) {
        editTypes[type].sort((i, j) => (i.epriority ?? 0) - (j.epriority ?? 0))
      }
    }
  }
  updateOpenerOrder()
  const wrapAlert =
    (f, msg, success) =>
    (...args) =>
      shell.alert(() => f(...args), msg, success)
  Function.prototype.alert = function (msg, success) {
    return (...args) => shell.alert(() => this(...args), msg, success)
  }
  const openApp = async (app, args) => {
    const { embeded, item, readonly, newWindow } = args
    const backgroundTab = args.backgroundTab
    delete args.backgroundTab
    const fullscreen = args.fullscreen
    delete args.fullscreen
    const reload = args.reload
    delete args.reload
    if (!app.inited) {
      app.inited = new Promise(async (resolve) => {
        await app.init?.()
        const css = app.css
        if (css) {
          const style = document.createElement('link')
          style.rel = 'stylesheet'
          // style.id = (app.name ?? '').replaceAll(' ', '-')
          style.href = app.css
          document.head.appendChild(style)
          // try {
          //     style.innerText = await (await fetch(app.css)).text()
          //     document.head.appendChild(style)
          // } catch (e) {
          //     console.log(e)
          // }
        }
        if (app.useNodeImportmap) {
          await utils.useNodeImportmap()
        }
        resolve(true)
      })
    }
    await app.inited
    if (embeded) {
      try {
        return await app.open(args)
      } catch (e) {
        console.log(e)
      }
    }
    const idArgs = Object.fromEntries(
      Object.entries({ embeded, readonly }).filter((i) => i[1]),
    )

    const id =
      item.window?.wid ??
      JSON.stringify([
        ...(app.id instanceof Array ? app.id : [app.id]),
        ...(item.id ?? []),
        idArgs,
      ])
    if (newWindow) {
      popupId(id)
      return
    }
    if (shell.windows.get(id)) {
      shell.openWindow(shell.windows.get(id), { backgroundTab, reload })
      return
    }
    try {
      if (!(await item.exists())) {
        throw 'No such file'
      }
      const { v4 } = await import('./thirds/uuid.js')
      const writeSource = v4()
      const res = await app.open({ ...args, writeSource })
      if (args.item.virtualOpen) {
        return
      }
      if (fullscreen) {
        res.fullscreen = fullscreen
      }
      res.wid = id
      res.fileItem = item

      const reloadWindowMenu = shell.utils.wrapChangableObject({
        id: 'reload',
        name: '重载',
        // key: 'M-S-F',
        action: async () => {
          reloadWindowMenu.notified = undefined
          if (res.menus?.['reload']) {
            res.menus['reload'].action()
            return
          }
          if (res.apis?.reload && !(await res.apis.reload())) {
            return
          }
          await shell.closeWindow(res)
          await openApp(app, args)
        },
      })
      const screenshotMenu = shell.utils.wrapChangableObject({
        id: 'screenshot',
        name: '截屏',
        classes: 'compact',
        action: async () => {
          screenshotMenu.enabled = true
          try {
            const html2canvas = await utils.loadLibrary(
              'html2canvas',
              '/cdn/html2canvas.hertzen.com/dist/html2canvas.min.js',
            )
            const canvas = await html2canvas(
              res.apis?.getScreenshotBody?.() ?? res,
            )
            const imageData = canvas.toDataURL('image/png')
            const screenshotFile = await item.find(
              item.filename + '.screenshot.png',
            )
            const buffer = await new Promise((resolve) => {
              canvas.toBlob((blob) => {
                // 3. Read the Blob as an ArrayBuffer
                const reader = new FileReader()
                reader.onload = function () {
                  resolve(reader.result) // Resolve the promise with the ArrayBuffer
                }
                reader.readAsArrayBuffer(blob)
              }, 'image/png')
            })
            await screenshotFile.write(buffer)
          } catch (error) {
            console.log(error)
          } finally {
            screenshotMenu.enabled = undefined
          }
        },
      })
      res.shellmenus = {
        [reloadWindowMenu.id]: reloadWindowMenu,
        [screenshotMenu.id]: screenshotMenu,
      }
      res.onclosebyshell = await item.watch(async (arg) => {
        if (arg?.source === writeSource) {
          reloadWindowMenu.notified = undefined
          return
        }
        if (await res.apis?.tryReload?.()) {
          reloadWindowMenu.notified = undefined
          return
        }
        reloadWindowMenu.notified = true
      })
      const reloadMenu = res.shellmenus?.['reload']
      const saveMenu = res.menus?.['save doc']
      if (!reloadMenu?.addEventListener && !saveMenu?.addEventListener) {
        return obj
      }
      const updateDisplayName = () => {
        res.displayName =
          (reloadMenu?.notified ? '⚠' : '') +
          res.title +
          (saveMenu?.notified ? '~' : '')
        res.dispatchEvent?.(new CustomEvent('displayName', {}))
      }
      reloadMenu?.addEventListener?.('notified', () => {
        updateDisplayName()
      })
      saveMenu?.addEventListener?.('notified', () => {
        updateDisplayName()
      })
      updateDisplayName()
      const getRelativeItem = async (relativePath) => {
        if (!relativePath || relativePath.includes('..')) {
          throw `Invalid relativePath ${relativePath}`
        }
        return await item.find(relativePath)
      }
      const source =
        item.dataType === 'directory' ? item : await item.find('../')
      const target = `${source.filename}_${utils.timestamp()}`
      res.aiAgent = Object.assign({}, res.aiAgent, {
        backupProject: async (copy) => {
          const path = await import('./thirds/path.js')
          const root =
            item.dataType === 'directory' ? item.path : path.dirname(item.path)
          const target = `${root}_AIAGENT_AUTO_BACKUP`
          await fs.move(root, target, { moveOverride: true, copy })
        },
        fs: {
          write: async (relativePath, content, isDiff) => {
            const ritem = await getRelativeItem(relativePath)
            if (isDiff) {
              const { default: mergeDiff } = await import(
                './builtinApps/utils/mergeDiff.js'
              )
              const original = new TextDecoder().decode(await ritem.read())
              const mContent = mergeDiff(original, content)
              content = mContent
              throw 'unstable'
            }
            if (await ritem.exists()) {
              await ritem.commit('AIAGENT_AUTO_BACKUP')
            }
            await ritem.write(content)
          },
          read: async (relativePath) => {
            const ritem = await getRelativeItem(relativePath)
            return new TextDecoder().decode(await ritem.read())
          },
          readDir: async (opt) => {
            let folder =
              item.root +
              (item.dataType === 'directory'
                ? item.relativePath
                : item.relativeFolder)
            if (opt.dir) {
              if (opt.dir.includes('..')) {
                throw 'Invalid dir'
              }
              folder = folder + '/' + opt.dir
            }
            let files = await fs.readDir(folder, {
              recursive: opt?.recursive,
            })
            files = files.filter((f) => f.type === 'file').map((f) => f.name)
            if (opt.dir) {
              files = files.map((f) => opt.dir + '/' + f)
            }
            return files
          },
        },
        getName: () => item.filename,
      })
      shell.openWindow(res, { backgroundTab })
    } catch (error) {
      if (error === FILE_NOT_FOUND) {
        alert('文件不存在')
        shell.fireEvent('openfailed', args.item)
      }
      return
    }

    shell.fireEvent('open', args.item)
  }
  shell.openApp = wrapAlert(openApp, '打开失败！')
  const openOrEditItem = (item) => {
    const app = shell.getOpener(item) ?? shell.getEditor(item)
    if (app) {
      shell.openApp(app, {
        item,
      })
    }
  }
  shell.alertMessage = (msg) => alert(msg)
  shell.alert = async (f, msg, success) => {
    try {
      const res = await f()
      if (res instanceof Response && !res.ok) {
        throw 'Fetch Failed.'
      }
      if (success) {
        console.log(success)
        shell.alertMessage(success)
      }
      return res
    } catch (error) {
      console.log(error)
      console.log(msg)
      shell.alertMessage(msg)
      throw error
    }
  }

  const windowsProvider = new (await import(`./windowsProvider.js`)).default({
    shell,
  })
  const providers = {}
  providers[windowsProvider.name] = windowsProvider
  for (const info of config.providers ?? []) {
    try {
      const m = (await import(`./${info.url}`)).default
      const provider = new m({ ...info, base, shell, fs, config })
      if (provider.loadItem) {
        const root = await provider.loadItem({ relativePath: '/' })
        if (!(await root.exists())) {
          continue
        }
      }
      providers[info.name] = provider
    } catch {
      console.log(`Provider inited falied: ${name}`)
    }
  }

  for (const provider of Object.values(providers)) {
    if (!provider.programsProvider) {
      continue
    }
    const items = await provider.get('/')
    for (let item of items) {
      const match = item.filename.match(
        /(?:(?<priority>-?\d+)\.)?(?:(?<name>.+)\.)?(?:(?:(?<viewer>.*)Viewer)|(?:(?<editor>.*)Editor)|(?:(?<opener>.*)Opener))/,
      )
      if (!match?.groups) {
        continue
      }
      let name = item.name
      if (item.dataType === 'directory') {
        item = item.relative('/index.html')
      }
      let app
      const types = {
        viewer: [openTypes],
        editor: [editTypes],
        opener: [openTypes, editTypes],
      }
      if (match.groups.name) {
        name = match.groups.name
      }
      let priority = match.groups.priority
      if (priority) {
        priority = parseInt(priority)
      }
      delete match.groups.name
      delete match.groups.priority
      for (const t in match.groups) {
        if (match.groups[t] && types[t]) {
          const ss = match.groups[t]
            .split('-')
            .map((i) => i.trim())
            .filter((i) => i)
          if (!ss.length) {
            ss.push('*')
          }
          for (const s of ss) {
            for (const r of types[t]) {
              r[s] = r[s] ?? []
              app =
                app ??
                new ExternalApp({
                  name: name ?? item.name,
                  item,
                  fullscreen: provider.fullscreen,
                  shell,
                  fs,
                  programs,
                  utils,
                  config,
                  opriority: priority,
                  epriority: priority,
                })
              programs[JSON.stringify(app.id)] = app
              r[s].push(app)
            }
          }
        }
      }
    }
    // for (const info of config.externalApps) {
    //   const app = new ExternalApp({
    //     ...info,
    //     shell,
    //     fs,
    //     programs,
    //     utils,
    //     config,
    //   })
    //   programs[app.id] = app
    // }
  }
  updateOpenerOrder()
  const menu = document.createElement('div')
  menu.classList.add('ui-menu')
  document.body.appendChild(menu)
  const fullscreenMenu = document.createElement('div')
  fullscreenMenu.classList.add('ui-menu-fullscreen')
  if (!embedui) {
    document.body.appendChild(fullscreenMenu)
  }
  const menuPanel = document.createElement('div')
  menuPanel.classList.add('ui-menu-panel')
  menu.appendChild(menuPanel)
  const logui = document.createElement('div')
  logui.classList.add('logui')
  document.body.appendChild(logui)
  const logoutput = document.createElement('div')
  logoutput.classList.add('logoutput')
  logui.appendChild(logoutput)
  const loginput = document.createElement('div')
  loginput.classList.add('loginput')
  logui.appendChild(loginput)
  const logtxt = document.createElement('span')
  logtxt.classList.add('logtxt')
  logtxt.contentEditable = 'true'
  loginput.appendChild(logtxt)
  const logok = document.createElement('div')
  logok.classList.add('logok')
  loginput.appendChild(logok)
  logok.innerText = '⏎'
  logok.onclick = async () => {
    const code = logtxt.innerText.trim()
    if (code === '') {
      return
    }
    logtxt.innerText = ''
    try {
      const AsyncFunction = async function () {}.constructor
      const res = await new AsyncFunction(
        `with (this) { return (${code}); }`,
      ).call({})
      shell.log(res)
    } catch (error) {
      shell.error(error)
    }
  }
  const logbk = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    debug: console.debug.bind(console),
    error: console.error.bind(console),
  }
  const slog = (type, ...args) => {
    logbk[type](...args)
    for (let arg of args) {
      const item = document.createElement('div')
      item.classList.add(type)
      item.innerText = typeof arg === 'object' ? JSON.stringify(arg) : arg
      logoutput.appendChild(item)
    }
  }
  const flog =
    (type) =>
    (...args) =>
      slog(type, ...args)
  shell.log = flog('log')
  shell.info = flog('info')
  shell.warn = flog('warn')
  shell.debug = flog('debug')
  shell.error = flog('error')
  shell.clearLog = () => {
    logoutput.innerHTML = ''
  }
  let logging
  const logBtn = utils.wrapChangableObject({
    name: '日志',
    enabled: false,
    action: () => {
      logging = !logging
      logBtn.enabled = logging
      if (logging) {
        document.body.classList.add('logging')
        console.log = shell.log
        console.info = shell.info
        console.warn = shell.warn
        console.debug = shell.debug
        console.error = shell.error
      } else {
        document.body.classList.remove('logging')
        console.log = logbk.log
        console.info = logbk.info
        console.warn = logbk.warn
        console.debug = logbk.debug
        console.error = logbk.error
      }
    },
    classes: 'log-btn',
  })
  const clearLogBtn = {
    name: '清空',
    action: () => {
      shell.clearLog()
    },
    classes: 'clear-log-btn',
  }
  const clearCacheBtn = {
    name: '强制刷新',
    action: () => {
      nodelab.clearCache(true, () => {
        window.location.reload()
      })
    },
    classes: 'clear-log-btn',
  }
  const ui = document.createElement('div')
  ui.classList.add('ui')
  document.body.appendChild(ui)
  let desktop
  const setFullscreen = (f, w) => {
    const fsc = f && f.fullscreen !== false
    if (w && w.classList.contains('popup-window')) {
      if (fsc) {
        w.classList.add('fullscreen')
        if (f.noBorder) {
          w.classList.add('fullscreen-no-border')
        }
      } else {
        w.classList.remove('fullscreen')
        w.classList.remove('fullscreen-no-border')
      }
      return
    }
    if (!embedui) {
      if (fsc) {
        document.body.requestFullscreen()
      } else {
        if (document.fullscreenElement) {
          document.exitFullscreen()
        }
      }
    }

    document.body.style.backgroundColor = ''
    if (fsc) {
      document.body.classList.add('fullscreen')
    } else {
      document.body.classList.remove('fullscreen')
    }
    if (f?.bg) {
      document.body.style.setProperty('--fs-bg', f.bg)
    } else {
      document.body.style.removeProperty('--fs-bg')
    }
  }
  const createMenuItem = (m, f) => {
    if (!f) {
      return
    }
    const menuItem = document.createElement('div')
    menuItem.classList.add('ui-menu-item')
    if (typeof f === 'object') {
      if (f.name == undefined) {
        f.name = m
      }
      menuItem.innerText = f.name
      if (f.classes) {
        menuItem.classList.add(f.classes)
      }
      if (f.hidden) {
        menuItem.classList.add('hidden')
      }
      menuItem.onclick = () => f.action()
      f.addEventListener?.('name', () => (menuItem.innerText = f.name))
      const updateHidden = () => {
        if (!f.enabled && !f.notified && f.hidden) {
          menuItem.classList.add('hidden')
        } else {
          menuItem.classList.remove('hidden')
        }
      }
      const updateEnabled = () => {
        if (f.enabled) {
          menuItem.classList.add('highlight')
        } else {
          menuItem.classList.remove('highlight')
        }
        updateHidden()
      }
      const updateNotified = () => {
        if (f.notified) {
          menuItem.classList.add('notified')
        } else {
          menuItem.classList.remove('notified')
        }
        updateHidden()
      }
      f.addEventListener?.('enabled', () => {
        updateEnabled()
      })
      f.addEventListener?.('notified', () => {
        updateNotified()
      })
      f.addEventListener?.('hidden', () => {
        updateHidden()
      })
      updateEnabled()
      updateNotified()
    } else {
      menuItem.innerText = m
      menuItem.onclick = () => f()
    }
    return menuItem
  }
  const MENU_ITEM_GROUP = '菜单'
  const unregisterAllMenuItemsToPalette = () =>
    shell.palette?.unregisterGroup(MENU_ITEM_GROUP)
  const unregisterMenuItemToPalette = (id) =>
    shell.palette?.unregister(id, MENU_ITEM_GROUP)
  const registerMenuItemToPalette = (m, f) => {
    if (!f?.id || !f.action) {
      return
    }
    f.group = MENU_ITEM_GROUP
    shell.palette?.register(f)
  }
  for (const [m, f] of Object.entries(
    Object.assign({
      '྾': () => {
        if (shell.currentWindow && shell.currentWindow !== desktop) {
          shell.closeWindow(shell.currentWindow)
        }
      },
    }),
  )) {
    const menuItem = createMenuItem(m, f)
    registerMenuItemToPalette(m, f)
    if (!menuItem) {
      continue
    }
    fullscreenMenu.appendChild(menuItem)
  }

  shell.closeWindow = (w) => {
    w.apis?.onclose?.()
    w.onclosebyshell?.() // so many apis
    for (const i in w.apis ?? {}) {
      delete w.apis[i]
    }
    w.remove()
    shell.windows.delete(w.wid)
    if (shell.currentWindow !== w) {
      windowsProvider.refresh()
      return
    }
    const preWindow = [...shell.windows.values()][shell.windows.size - 1]
    if (window.lastWindow === w) {
      window.lastWindow = undefined
    }
    if (preWindow) {
      shell.openWindow(preWindow)
    }
  }
  const promptui = document.createElement('div')
  promptui.classList.add('propmtui')
  document.body.appendChild(promptui)
  shell.promptInput = async (message, defaultValue = '') => {
    return (
      await shell.promptSelection(message, [
        {
          value: defaultValue,
          input: true,
        },
      ])
    )?.[0]
  }
  shell.promptConfirm = async (message) => {
    return shell.promptSelection(message, [], {
      showOk: true,
      showCancle: true,
    })
  }
  shell.promptSelection = (title, items, opts) => {
    opts = opts ?? {}
    if (items instanceof Array) {
    } else {
      items = Object.entries(items).map(([name, value]) => ({
        name,
        value,
      }))
    }
    const getResults = []
    let getRes = undefined
    opts.getResF = () => {
      if (!getResults.length) {
        return false
      }
      getRes =
        getRes ??
        (async () => {
          const res = []
          for (const f of getResults) {
            res.push(await f())
          }
          return res
        })

      return getRes
    }
    return shell.promptView((resolve) => {
      const wraper = document.createElement('div')
      wraper.classList.add('prompt-item-menu')
      if (title) {
        const titleView = document.createElement('div')
        titleView.classList.add('prompt-title')
        titleView.innerText = title
        wraper.appendChild(titleView)
      }
      const view = document.createElement('div')
      view.classList.add('prompt-item-list')
      wraper.appendChild(view)
      let firstInput
      let lastInput
      for (const item of items) {
        const name = item.name ?? item[0] ?? item
        const value =
          item.onclick ??
          (item.value !== undefined
            ? item.value
            : item[1] !== undefined
              ? item[1]
              : item)
        const itemView = document.createElement('div')
        if (item instanceof Function) {
          itemView.appendChild(item(resolve))
          itemView.classList.add('prompt-item')
          itemView.onclick = () => resolve()
        } else if (item.devider) {
          itemView.classList.add('prompt-item-devider')
          if (item.name) {
            itemView.innerText = item.name
          }
        } else if (item.input) {
          itemView.classList.add('prompt-item-input')
          const ipt = document.createElement('input')
          ipt.value = item.value
          getResults.push(() => ipt.value)
          itemView.append(ipt)
          firstInput = firstInput ?? ipt
          lastInput = ipt
        } else {
          itemView.classList.add('prompt-item')
          itemView.innerText = name
          if (value instanceof Function) {
            itemView.onclick = () => resolve(value())
          } else {
            itemView.onclick = () => resolve(value)
          }
        }
        if (item.classes) {
          for (let c of item.classes.split(' ').map((i) => i)) {
            itemView.classList.add(c)
          }
        }
        view.appendChild(itemView)
      }
      if (firstInput) {
        setTimeout(() => {
          try {
            firstInput.select()
            firstInput.focus()
          } catch (error) {}
        }, 0)
      }
      if (lastInput) {
        lastInput.addEventListener('keydown', async (event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            resolve(await getRes?.())
          }
        })
      }
      return wraper
    }, opts)
  }
  shell.promptView = (
    makeView,
    { showOk, getRes, getResF, showCancle, at, getOk } = {},
  ) =>
    new Promise((resolve, reject) => {
      const lastfocusedElement = null // document.activeElement
      const wraper = document.createElement('div')
      wraper.classList.add('prompt-wraper')
      let panel
      if (!window.matchMedia('(max-width: 780px)')?.matches) {
        at = undefined
      }
      const removeElement = () => {
        if (at) {
          at.classList.remove('prompt-panel-container')
        }
        panel?.remove()
        wraper.remove()
      }
      const ok = (value) => {
        removeElement()
        lastfocusedElement?.focus?.()
        resolve(value)
      }
      const cancle = (value) => {
        removeElement()
        lastfocusedElement?.focus?.()
        resolve(value)
      }
      wraper.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          cancle()
        }
      })
      wraper.onclick = () => cancle()
      panel = document.createElement('div')
      panel.classList.add('prompt-panel')
      panel.onclick = (e) => e.stopPropagation()
      const view = makeView?.(ok, cancle)
      if (!getRes && getResF instanceof Function) {
        try {
          getRes = getResF()
        } catch (error) {
          getRes = () => undefined
        }
      }
      if (showCancle instanceof Function) {
        try {
          showCancle = showCancle()
        } catch (error) {
          showCancle = false
        }
      }
      if (view) {
        panel.appendChild(view)
      }
      if (showOk || showCancle) {
        const menu = document.createElement('div')
        menu.classList.add('prompt-menu')
        panel.appendChild(menu)
        if (showCancle) {
          const cancleBtn = document.createElement('div')
          cancleBtn.innerText = '取消'
          cancleBtn.onclick = () => cancle()
          menu.appendChild(cancleBtn)
        }
        if (showOk) {
          const okBtn = document.createElement('div')
          okBtn.innerText = '确定'
          okBtn.onclick = async () => {
            let res = true
            if (getRes instanceof Function) {
              try {
                res = await getRes()
              } catch {}
            }
            return ok(res)
          }
          menu.appendChild(okBtn)
        }
      }
      if (at) {
        at.classList.add('prompt-panel-container')
        panel.classList.add('prompt-panel-at')
        at.appendChild(panel)
        setTimeout(() => {
          const rect = panel.getBoundingClientRect()
          if (rect.bottom > window.outerHeight - /* padding */ 60) {
            panel.classList.add('relative-to-bottom')
          }
        }, 0)
      } else {
        wraper.appendChild(panel)
      }
      promptui.appendChild(wraper)
    })
  const DEFAULT_POPUP_KEY = 'main::default_popup_window'
  const { withDragMove, withResize } = await import('./views/withDragMove.js')
  shell.openWindow = (w, options) => {
    w.popup = () => {
      const TOP_POPUP = 'top-popup-window'
      const START_POPUP_INDEX = 10
      const END_POPUP_ZINDEX = 100

      const popTop = (resize) => {
        if (w.classList.contains(TOP_POPUP)) {
          return
        }
        let topZindex = START_POPUP_INDEX
        const lastTop = document.querySelector('.' + TOP_POPUP)
        if (lastTop) {
          lastTop.classList.remove(TOP_POPUP)
          topZindex = lastTop.style.zIndex
            ? lastTop.style.zIndex * 1 + 1
            : topZindex
          if (resize && lastTop !== desktop && lastTop.style) {
            w.style.width = lastTop.style.width
            w.style.maxHeight = lastTop.style.maxHeight
            w.style.setProperty('--max-height', lastTop.style.maxHeight)
            w.style.left = parseInt(lastTop.style.left) + 20 + 'px'
            w.style.top = parseInt(lastTop.style.top) + 20 + 'px'
          }
        }
        w.classList.add(TOP_POPUP)
        w.style.zIndex = topZindex
        if (topZindex >= END_POPUP_ZINDEX) {
          const popups = Array.from(
            document.querySelectorAll('.popup-window'),
          ).sort((i, j) => i.style.zIndex - j.style.zIndex)
          let zindex = START_POPUP_INDEX
          for (const popup of popups) {
            w.style.zIndex = topZindex
            zindex++
          }
        }
      }
      if (w.classList.contains('popup-window')) {
        popTop()
        return
      }
      w.classList.add('popup-window')
      const menu = document.createElement('div')
      menu.classList.add('popup-window-menu')
      const title = document.createElement('span')
      title.classList.add('popup-window-title')
      const updateTitle = () => {
        title.innerText = w.displayName ?? w.title
      }
      w.addEventListener('displayName', updateTitle)
      updateTitle()
      if (w.fileItem) {
        const locatebtn = document.createElement('span')
        locatebtn.innerText = '⊹'

        locatebtn.onclick = () => {
          desktop.goto(w.fileItem.provider, w.fileItem.relativePath)
          shell.openWindow(desktop)
        }
        menu.appendChild(locatebtn)
      }

      menu.appendChild(title)
      const minimizeBtn = document.createElement('span')
      minimizeBtn.innerText = '-'
      minimizeBtn.classList.add('minimize-btn')
      menu.appendChild(minimizeBtn)
      const btnMax = document.createElement('span')
      btnMax.innerText = '☐'
      menu.appendChild(btnMax)

      const btnPutback = document.createElement('span')
      btnPutback.innerText = '◳'
      menu.appendChild(btnPutback)

      const btnClose = document.createElement('span')
      btnClose.innerText = 'x'
      menu.appendChild(btnClose)

      const cancleDragMove = withDragMove(w, title)
      const cancleResize = withResize(w)

      const trySetCurrent = () => {
        popTop()
        if (w === shell.currentWindow) {
          return
        }
        if (shell.currentWindow?.classList.contains('popup-window')) {
          shell.openWindow(w)
        }
      }
      title.addEventListener('mousedown', trySetCurrent)
      w.addEventListener('focusin', trySetCurrent)

      const putBack = () => {
        if (w === desktop) {
          localStorage.removeItem(DEFAULT_POPUP_KEY, true)
        }
        w.classList.remove('popup-window')
        title.removeEventListener('mousedown', trySetCurrent)
        w.removeEventListener('focusin', trySetCurrent)
        w.removeEventListener('displayName', updateTitle)

        menu.remove()
        cancleDragMove?.()
        cancleResize?.()
      }
      if (w === desktop) {
        localStorage.setItem(DEFAULT_POPUP_KEY, true)
      }
      btnMax.onclick = () => {
        if (w === desktop) {
          w.removeAttribute('style')
          return
        }
        w.style.left = 'calc(320px + 2rem)'
        w.style.top = '3rem'
        w.style.width = 'calc(100vw - 2*(320px + 2rem))'
        w.style.maxHeight = 'calc(-4rem + 100vh)'
      }
      btnPutback.onclick = () => {
        putBack()
        if (w !== shell.currentWindow) {
          shell.openWindow(w)
        }
      }

      minimizeBtn.onclick = () => {
        putBack()
      }
      btnClose.onclick = () => {
        shell.closeWindow(w)
      }
      w.prepend(menu)
      popTop(true)
    }
    const replaceCurrent = !options?.backgroundTab
    if (shell.currentWindow === w) {
      return
    }
    const origin =
      !shell.currentWindow?.classList.contains('popup-window') &&
      shell.currentWindow?.wid
    if (w.apis) {
      w.apis.close = () => shell.closeWindow(w)
      w.apis.updateFullscreen = () => {
        if (w !== shell.currentWindow) {
          return
        }
        setFullscreen(w.fullscreen, w)
      }
    }
    if (replaceCurrent) {
      if (shell.currentWindow) {
        shell.currentWindow.savedScrollTop = ui.scrollTop
        shell.currentWindow.classList.remove('current')
        shell.currentWindow.apis?.onhide?.()
      }
    }

    if (!shell.windows.has(w.wid)) {
      shell.windows.set(w.wid, w)
      ui.appendChild(w)
      w.classList.add('window')
      if (w === desktop) {
        if (localStorage.getItem(DEFAULT_POPUP_KEY)) {
          w.popup()
        }
      } else if (shell.currentWindow?.classList.contains('popup-window')) {
        w.popup()
      }
      if (!replaceCurrent) {
        shell.windows.delete(shell.currentWindow.wid)
        shell.windows.set(shell.currentWindow.wid, shell.currentWindow)
      }
    } else if (replaceCurrent) {
      w.update?.()
      if (options?.reload) {
        w.apis?.reload?.()
      }
      shell.windows.delete(w.wid)
      shell.windows.set(w.wid, w)
      if (w.classList.contains('popup-window')) {
        w.popup()
      }
    }
    if (replaceCurrent) {
      shell.lastWindow = shell.currentWindow
      shell.currentWindow = w
      shell.currentWindow.classList.add('current')
      setFullscreen(shell.currentWindow.fullscreen, shell.currentWindow)
      ui.scrollTo(0, shell.currentWindow.savedScrollTop ?? 0)
      window.document.location.hash = shell.currentWindow.wid
    }

    menuPanel.innerHTML = ''
    unregisterAllMenuItemsToPalette()
    const titleElement = document.createElement('select')
    titleElement.classList.add('ui-title')
    const windows = Array.from(shell.windows.values()).reverse()
    for (let i = 0; i < windows.length; i++) {
      const wi = windows[i]
      wi.dataset.worder = i
      const opt = document.createElement('option')
      opt.value = i
      opt.innerText = windows[i].title ?? ''
      titleElement.appendChild(opt)
      if (wi === shell.currentWindow) {
        titleElement.value = i
      }
      const item = document.createElement('div')
      item.innerText = windows[i].title ?? ''
      if (wi === shell.currentWindow) {
        item.classList.add('current-window-item')
      } else {
        item.onclick = () => shell.openWindow(wi)
      }
    }
    titleElement.onchange = (e) => {
      const nw = windows[titleElement.value]
      if (!nw || nw === shell.currentWindow) {
        return
      }
      shell.openWindow(nw)
    }
    menuPanel.appendChild(titleElement)
    windowsProvider.refresh()

    const space = appendSpace(menuPanel)
    if (shell.currentWindow.menus) {
      const idMenus = {}
      const updateMenus = () => {
        for (let [m, f] of Object.entries(
          shell.currentWindow.menus,
        ).reverse()) {
          let id = undefined
          if (f?.api) {
            continue
          }
          if (f && typeof f === 'object') {
            id = f.id
          }
          if (id && !f.action) {
            idMenus[id]?.remove()
            unregisterMenuItemToPalette(id)
            delete idMenus[id]
            continue
          }
          const insertBefore = (item) => {
            if (!item) {
              return
            }
            if (space.nextSibling) {
              menuPanel.insertBefore(item, space.nextSibling)
            } else {
              menuPanel.appendChild(item)
            }
          }
          if (!id) {
            insertBefore(createMenuItem(m, f))
            continue
          }
          if (!idMenus[id]) {
            idMenus[id] = createMenuItem(m, f)
            registerMenuItemToPalette(m, f)
            if (idMenus[id]) {
              insertBefore(idMenus[id])
            }
          } else {
            idMenus[id].innerText = f.name ?? m
          }
        }
      }
      updateMenus()
      if (shell.currentWindow.apis) {
        shell.currentWindow.apis.updateMenus = () => {
          if (w !== shell.currentWindow) {
            return
          }
          updateMenus()
        }
      }
    }
    for (const [m, f] of Object.entries(
      Object.assign(
        {},
        {
          clearCacheBtn: window.nodelab ? clearCacheBtn : undefined,
          clearLogBtn: clearLogBtn,
          logBtn: shell.currentWindow === desktop ? logBtn : undefined,
        },
        w.shellmenus ?? {},
        !embedui &&
          desktop !== shell.currentWindow &&
          document.body?.requestFullscreen
          ? {
              全屏: {
                id: 'fullscreen',
                key: 'M-S-F',
                classes: 'compact',
                action: () => {
                  if (w.menus?.['fullscreen']) {
                    w.menus['fullscreen'].action()
                    return
                  }
                  w.requestFullscreen?.()
                },
              },
            }
          : undefined,
        !w.popup || embedui
          ? undefined
          : {
              弹出: {
                id: 'popup window',
                classes: 'compact',
                action: () => {
                  w.popup?.()
                },
              },
            },
        desktop === shell.currentWindow || embedui
          ? undefined
          : {
              新窗口: {
                id: 'open in new window',
                classes: 'compact',
                action: () => {
                  popupId(w.wid)
                  shell.closeWindow(w)
                },
              },
            },
        desktop === shell.currentWindow || embedui
          ? undefined
          : {
              关闭: {
                id: 'close doc',
                key: 'M-S-C',
                action: () => {
                  shell.closeWindow(w)
                },
              },
            },
        !shell.lastWindow || embedui
          ? undefined
          : {
              切换: {
                id: 'switch to previous doc',
                // key: 'M-0',
                action: () => {
                  shell.openWindow(shell.lastWindow)
                },
              },
            },
        desktop === shell.currentWindow
          ? undefined
          : {
              桌面: {
                id: 'desktop',
                hidden: true,
                key: 'M-0',
                action: () => {
                  shell.openWindow(desktop)
                },
              },
            },
        Object.fromEntries(
          Array.from(windows.slice(1, 9), (w, i) => {
            const id = `window${i + 2}`
            return [
              id,
              {
                id,
                name: `${w.title ?? ''}`,
                hidden: true,
                key: `M-${i + 2}`,
                action: () => {
                  shell.openWindow(w)
                },
              },
            ]
          }),
        ),
      ),
    )) {
      const menuItem = createMenuItem(m, f)
      registerMenuItemToPalette(m, f)
      if (!menuItem) {
        continue
      }
      menuPanel.appendChild(menuItem)
    }
    if (shell.currentWindow === desktop && origin) {
      try {
        const [pname, rpath] = JSON.parse(origin).slice(-3, -1)
        if (pname && rpath) {
          desktop.goto(pname, rpath)
        }
      } catch (error) {}
    }
    shell.currentWindow.apis?.onshow?.()
  }
  {
    desktop = document.createElement('div')
    desktop.wid = JSON.stringify(['desktop'])
    desktop.title = '桌面'
    const fileIpt = document.createElement('input')
    fileIpt.type = 'file'
    fileIpt.setAttribute('multiple', true)
    fileIpt.display = 'none'
    const updates = []
    desktop.update = async () => {
      for (const u of updates) {
        await u()
      }
    }
    desktop.menus = {}
    if (window.nodelab) {
      let keepAwake = false
      const setKeepAwake = (a) => {
        keepAwake = a
        keepAwakeItem.enabled = keepAwake
        nodelab.keepAwake(keepAwake)
      }
      const keepAwakeItem = utils.wrapChangableObject({
        name: '常亮',
        enabled: false,
        action: () => {
          setKeepAwake(!keepAwake)
        },
      })
      let brightness = 0.5
      let lockbrightness = 0.01
      let locked = false
      nodelab.listen('brightness', function (val) {
        if (!locked && val && val !== lockbrightness) {
          brightness = val
        }
      })
      const lockui = document.createElement('div')
      lockui.classList.add('lockui')
      document.body.appendChild(lockui)
      lockui.onclick = () => {
        setKeepAwake(false)
        locked = false
        nodelab.brightness(brightness)
        document.body.classList.remove('locked')
      }
      desktop.menus['锁定'] = {
        id: 'wakelock',
        action: () => {
          locked = true
          nodelab.brightness(lockbrightness)
          setKeepAwake(true)
          document.body.classList.add('locked')
        },
      }
      // desktop.menus.keepAwake = keepAwakeItem
    } else if (false) {
      desktop.menus['重启'] = {
        // id: 'restart',
        action: () => fetch('/api/restart'),
      }
    }
    const envKeys = Object.keys(env)
    if (envKeys.length) {
      desktop.menus['环境'] = async () => {
        const selected = await shell.promptSelection(
          '选择环境',
          [
            { name: '默认', value: null },
            ...envKeys.map((name) => ({
              name,
              value: name,
            })),
          ].map((i) => ({
            ...i,
            classes: i.value === config.envName ? 'current' : '',
          })),
        )
        if (selected === undefined) {
          return
        }

        if (selected === config.envName) {
          return
        }
        shell.alert(() => setEnv(selected), '设置失败')
      }
    }

    // desktop.menus['刷新'] = () => window.location.reload()
    desktop.menus['退出'] = window.nodelab
      ? () => window.nodelab.exit()
      : undefined
    desktop.classList.add('desktop')
    if (config.walls?.length) {
      const wallPanel = document.createElement('div')
      // wallPanel.classList.add('provider-panel')
      wallPanel.classList.add(`wall-panel`)
      desktop.appendChild(wallPanel)
      for (let { provider, relativePath } of config.walls) {
        const wallView = document.createElement('div')
        wallView.classList.add(`wall-view`)
        wallPanel.appendChild(wallView)

        setTimeout(async () => {
          provider = providers[provider]
          if (!provider?.loadItem) {
            return
          }
          const item = await provider.loadItem({ type: 'file', relativePath })
          const app = openTypes[item.type]?.[0]
          if (!app) {
            return
          }

          const view = await openApp(app, { item, embeded: true })
          if (view instanceof HTMLElement) {
            wallView.appendChild(view)
          }
        }, 0)
      }
    }
    const gotos = {}
    let highlightingItem = undefined
    desktop.goto = (pname, relativePath) => {
      gotos[pname]?.(relativePath)
    }
    const setHighlightingItem = (itemView, highlightOnly = false) => {
      if (highlightingItem) {
        highlightingItem.classList.remove('highlight-item')
      }
      highlightingItem = itemView
      highlightingItem.classList.add('highlight-item')
      if (highlightOnly) {
        return
      }
      if (highlightingItem.scrollIntoViewIfNeeded) {
        highlightingItem.scrollIntoViewIfNeeded(true)
      } else {
        highlightingItem.scrollIntoView({ block: 'center' })
      }
    }
    const getSibling = (item, offset, ignoreElement) => {
      if (offset > 0) {
        const sib =
          item.nextElementSibling ?? item.parentElement.firstElementChild
        const ignore = ignoreElement?.(sib)
        if (!ignore) {
          offset = offset - 1
        }
        return getSibling(sib, offset)
      } else if (offset < 0) {
        const sib =
          item.previousElementSibling ?? item.parentElement.lastElementChild
        const ignore = ignoreElement?.(sib)
        if (!ignore) {
          offset = offset + 1
        }
        return getSibling(sib, offset)
      }
      return item
    }
    const moveHighlightingItem = (offset) => {
      if (!validHighlightingItem()) {
        return
      }
      setHighlightingItem(getSibling(highlightingItem, offset))
    }
    const validHighlightingItem = () => {
      if (!highlightingItem) {
        return
      }
      if (!highlightingItem.parentElement) {
        highlightingItem = undefined
        return
      }
      return true
    }
    const moveHighlightingItemProvider = (offset) => {
      if (!validHighlightingItem()) {
        return
      }
      const providerPanel = getSibling(
        highlightingItem.parentElement.parentElement,
        offset,
        (e) => !e.classList.contains('provider-panel'),
      )
      providerPanel.setFold(false)
      if (providerPanel.lastElementChild.firstElementChild) {
        setHighlightingItem(providerPanel.lastElementChild.firstElementChild)
      }
    }
    desktop.menus['高亮上一组'] = {
      id: 'highlightingItemProviderMoveUp',
      hidden: true,
      bindingOnly: true,
      key: 'M-S-ARROWUP',
      action: () => moveHighlightingItemProvider(-1),
    }
    desktop.menus['高亮下一组'] = {
      id: 'highlightingItemProviderMoveDown',
      hidden: true,
      bindingOnly: true,
      key: 'M-S-ARROWDOWN',
      action: () => moveHighlightingItemProvider(1),
    }
    desktop.menus['高亮上一个'] = {
      id: 'highlightingItemMoveUp',
      hidden: true,
      bindingOnly: true,
      key: 'M-ARROWUP',
      action: () => moveHighlightingItem(-1),
    }
    desktop.menus['高亮下一个'] = {
      id: 'highlightingItemMoveDown',
      hidden: true,
      bindingOnly: true,
      key: 'M-ARROWDOWN',
      action: () => moveHighlightingItem(1),
    }
    desktop.menus['打开高亮项'] = {
      id: 'openHighlightingItem',
      hidden: true,
      bindingOnly: true,
      key: 'M-ENTER',
      action: () => {
        if (validHighlightingItem()) {
          if (highlightingItem.onclick) {
            highlightingItem.onclick({})
          } else {
            highlightingItem.click()
          }
        }
      },
    }
    desktop.menus['编辑高亮项'] = {
      id: 'editHighlightingItem',
      hidden: true,
      bindingOnly: true,
      key: 'M-S-ENTER',
      action: () => {
        if (validHighlightingItem()) {
          if (highlightingItem.onclick) {
            highlightingItem.onclick({ shift: true })
          } else {
            highlightingItem.click()
          }
        }
      },
    }
    for (const pname in providers) {
      const provider = providers[pname]
      if (embedui && provider.id === 'windows') {
        continue
      }
      const providerPanel = document.createElement('div')
      providerPanel.classList.add('provider-panel')
      providerPanel.classList.add(`provider-panel-${pname}`)
      if (provider.id) {
        providerPanel.classList.add(`provider-panel-${provider.id}`)
      }
      const providerMenu = document.createElement('div')
      providerMenu.classList.add('provider-menu')
      providerPanel.appendChild(providerMenu)
      const providerTitle = document.createElement('div')
      providerTitle.classList.add('provider-title')
      providerTitle.innerText = provider.name
      providerMenu.appendChild(providerTitle)
      const space = document.createElement('div')
      space.classList.add('space')
      providerMenu.appendChild(space)
      const providerActions = document.createElement('div')
      providerActions.classList.add('provider-actions')
      providerMenu.appendChild(providerActions)
      const actions = provider.actions ?? []
      let folded
      const toggleFold = () => {
        setFold(!folded)
      }
      const setFold = (f) => {
        folded = f
        if (folded) {
          providerPanel.classList.add('folded')
        } else {
          providerPanel.classList.remove('folded')
        }
      }
      setFold(provider.folded)
      providerPanel.setFold = setFold
      space.onclick = () => toggleFold()
      providerTitle.onclick = () => {
        if (folded) {
          toggleFold()
        }
        updateCurrentPath('/')
      }
      if (provider.searchable) {
        actions.push({
          name: '🔍',
          onclick: async () => {
            const filter = (
              await shell.promptInput(`搜索${currentPath}`, currentFilter)
            )?.trim()
            if (!filter) {
              return
            }
            updateCurrentPath(
              currentPath,
              undefined,
              undefined,
              undefined,
              filter,
            )
          },
        })
      }
      if (provider.editable) {
        let deleting = false
        const deletingAction = utils.wrapChangableObject({
          name: '➖',
          onclick: () => {
            deleting = !deleting
            if (deleting) {
              deletingAction.name = '✔️'
              providerPanel.classList.add('deleting')
            } else {
              deletingAction.name = '➖'
              providerPanel.classList.remove('deleting')
            }
          },
          classes: 'delete-btn',
        })
        actions.push(
          // deletingAction,
          {
            name: '➕',
            onclick: async () => {
              let name = (await shell.promptInput('新建文件(夹/)'))?.trim()
              if (!name) {
                return
              }
              const isDir = name.endsWith('/')
              const path = await import('./thirds/path.js')
              name = path.normalize(path.resolve(currentPath, name))
              const dir = path.dirname(name)
              const filePath = path.join(provider.root, name)
              if (isDir) {
                await shell.alert(() => fs.mkdir(filePath))
              } else {
                await shell.alert(() => fs.create(filePath))
              }
              updateCurrentPath(dir, undefined, name)
            },
          },
          {
            name: '📤',
            onclick: provider.encrypted
              ? undefined
              : () => {
                  fileIpt.value = ''
                  fileIpt.onchange = async () => {
                    if (!fileIpt.files?.length) {
                      return
                    }
                    for (let file of fileIpt.files) {
                      const name = file.name
                      const buffer = await file.arrayBuffer()
                      const filePath =
                        provider.root +
                        currentPath.replace(/\/+$/, '') +
                        '/' +
                        name
                      await shell.alert(() => fs.write(filePath, buffer))
                    }
                    fileIpt.value = ''
                    updateCurrentPath(currentPath)
                  }
                  fileIpt.click()
                },
          },
        )
      }
      for (const action of actions) {
        const { name, onclick, addEventListener, classes } = action
        if (!onclick) {
          continue
        }
        const item = document.createElement('div')
        item.classList.add('provider-action-item')
        if (classes) {
          item.classList.add(classes)
        }
        item.innerText = name
        item.onclick = onclick
        addEventListener?.('name', () => (item.innerText = action.name))
        providerActions.appendChild(item)
      }
      const itemList = document.createElement('div')
      itemList.classList.add('item-list')
      if (provider.grid) {
        itemList.classList.add('grid')
      }
      providerPanel.appendChild(itemList)
      if (provider === windowsProvider) {
        ;(async () => {
          const { withDragMove, withResize } = await import(
            './views/withDragMove.js'
          )
          document.body.appendChild(providerPanel)
          withDragMove(providerPanel, providerTitle)
          withResize(providerPanel)
        })()
      } else {
        desktop.appendChild(providerPanel)
      }
      let currentPath
      let currentFilter
      const updateCurrentPath = async (
        nextPath,
        preventAutoJump,
        highlightItem,
        firstUpdate,
        nextFilter,
      ) => {
        currentPath = nextPath
        currentFilter = nextFilter
        if (!currentPath) {
          currentPath = '/'
        }
        const isRoot = currentPath === '/'
        let items = await shell.alert(
          () =>
            provider.get(currentPath, {
              filter: currentFilter,
              recursive: !!currentFilter,
            }),
          '网络错误！',
        )
        if (
          !preventAutoJump &&
          items.length === 1 &&
          items[0].type === 'directory'
        ) {
          await updateCurrentPath(
            items[0].relativePath,
            false,
            undefined,
            firstUpdate,
          )
          return
        }
        providerTitle.innerHTML = ''
        const prividerNameView = document.createElement('span')
        prividerNameView.innerText =
          provider.name +
          `${currentFilter ? `[🔍 ${currentFilter}]` : ''}[${items.length}]`
        providerTitle.appendChild(prividerNameView)
        if (!isRoot) {
          const p = ['']
          const ps = currentPath
            .split('/')
            .filter((i) => i)
            .map((n, i) => {
              p.push(n)
              const cp = p.join('/')
              return [i, n, cp]
            })
          for (const [i, n, cp] of ps) {
            const pv = document.createElement('span')
            pv.innerText = '/' + n

            pv.onclick = (e) => {
              e.stopPropagation()
              updateCurrentPath(cp, true, ps[i + 1]?.[2])
            }
            providerTitle.appendChild(pv)
          }
          prividerNameView.onclick = (e) => {
            e.stopPropagation()
            updateCurrentPath('/', true, ps[0]?.[2])
          }
        }
        providerPanel.dataset.count = items.length
        if (!provider.keepOrder) {
          const folders = [],
            docs = [],
            others = []
          for (const i of items) {
            if (i.type === 'directory') {
              folders.push(i)
              continue
            }
            if (i.docType) {
              docs.push(i)
              continue
            }
            others.push(i)
          }
          items = [...folders, ...docs, ...others]
        }
        itemList.innerHTML = ''

        if (!isRoot) {
          const itemView = document.createElement('div')
          itemView.classList.add('item')
          const itemIcon = document.createElement('span')
          itemIcon.classList.add('icon')
          itemIcon.classList.add('directory')
          itemView.appendChild(itemIcon)
          const itemName = document.createElement('div')
          itemName.classList.add('item-name')
          itemView.appendChild(itemName)
          itemName.innerText = '..'
          itemView.onclick = () =>
            updateCurrentPath(
              currentPath.replace(/\/+$/, '').split('/').slice(0, -1).join('/'),
              true,
              currentPath,
            )
          itemList.appendChild(itemView)
        }
        const getOpenOrEdit = (item) =>
          (item.opener ?? item.editor)
            ? ({ shift, backgroundTab }) => {
                if (!(shift && item.editable)) {
                  shell.openApp(item.opener ?? item.editor, {
                    item,
                    backgroundTab,
                    readonly: true,
                  })
                } else if (item.editor) {
                  shell.openApp(item.editor, { item, backgroundTab })
                } else {
                  shell.openApp(item.opener, { item, backgroundTab })
                }
              }
            : undefined
        getProvidedItem = (item) => {
          if (!item) {
            return {}
          }
          if (item.window) {
            return getProvidedItem(item.window.fileItem)
          }
          const id = item.id.join('')
          return {
            id,
            title: item.displayName,
            desc:
              (pname !== item.provider ? `[${pname}]` : '') + item.id.join(''),
            action: getOpenOrEdit(item),
          }
        }
        const providedItems = []
        // shell.promptView
        for (const item of items) {
          const { name, relativePath, type, docType, highlight } = item
          const itemView = document.createElement('div')
          itemView.classList.add('item')
          const itemIcon = document.createElement('span')
          itemIcon.classList.add('icon')
          itemIcon.classList.add(type)
          if (item.relativePath === config.gbin) {
            itemIcon.classList.add('gbin')
          }
          if (true || item.type !== 'directory') {
            itemIcon.onclick = (e) => {
              const newWindow = e.shiftKey
              const backgroundTab = !newWindow && e.metaKey
              const itemEditable =
                item.provider === provider.name
                  ? provider.editable
                  : shell.getProvider(item.provider)?.editable
              let openTypeName = '打开'
              if (newWindow) {
                openTypeName = '新窗口打开'
              }
              if (backgroundTab) {
                openTypeName = '后台标签打开'
              }
              const apps = shell
                .getApps(item, itemEditable)
                .map((app) => [
                  app.name ?? app.id,
                  { app, newWindow, backgroundTab },
                ])
              // if (!apps.length) {
              //   return
              // }
              const getMoveAction = (copy, target, actionName) => {
                actionName = actionName ?? (copy ? '复制' : '移动')
                const stayFolder = !!target
                return {
                  name: actionName,
                  onclick: async (e) => {
                    if (target instanceof Function) {
                      target = await target()
                      if (!target) {
                        return
                      }
                    }
                    target =
                      target ??
                      (
                        await shell.promptInput(actionName, item.filename)
                      )?.trim()
                    if (!target || target === item.filename) {
                      return
                    }
                    const toFolder = target.endsWith('/')
                    const path = await import('./thirds/path.js')
                    if (target.startsWith('/')) {
                      target = path.resolve(path.join(provider.root, target))
                    } else {
                      target = path.resolve(path.dirname(item.path), target)
                    }
                    if (toFolder) {
                      target = path.join(target, item.filename)
                    }
                    if (target === item.path) {
                      return
                    }
                    await shell.alert(
                      () => fs.move(item.path, target, { copy }),
                      `${actionName}失败`,
                    )
                    if (stayFolder) {
                      updateCurrentPath(
                        currentPath,
                        undefined,
                        copy ? item.relativePath : undefined,
                      )
                    } else {
                      const name = target.slice(provider.root.length)
                      const dir = path.dirname(name)
                      updateCurrentPath(dir, undefined, name)
                    }
                  },
                }
              }
              const gbinWithSlash = `${config.gbin}/`
              const actions = [
                !provider.editable ? undefined : getMoveAction(),
                !provider.editable ? undefined : getMoveAction(true),
                !provider.editable
                  ? undefined
                  : getMoveAction(
                      true,
                      () => `${item.filename}_${utils.timestamp()}`,
                      '备份',
                    ),
                item.dataType === 'directory'
                  ? undefined
                  : () => {
                      const a = document.createElement('a')
                      a.href = item.path
                      a.innerText = '下载'
                      a.download = item.filename
                      return a
                    },
                !(
                  provider.editable &&
                  config.gbin &&
                  item.relativePath !== config.gbin &&
                  !item.relativePath.startsWith(gbinWithSlash)
                )
                  ? undefined
                  : getMoveAction(
                      false,
                      () =>
                        `${config.gbin}/${item.filename}_${utils.timestamp()}`,
                      '回收',
                    ),
                !provider.editable
                  ? undefined
                  : {
                      name: '删除',
                      onclick: async (e) => {
                        await shell.alert(() => fs.rm(item.path), '删除失败')
                        itemView.remove()
                      },
                      classes: 'danger',
                    },
              ].filter((m) => m)
              if (actions.length) {
                actions.unshift({ name: '操作', devider: true })
              }
              const menus = [
                item.dataType === 'directory' || apps.length
                  ? { name: openTypeName, devider: true }
                  : undefined,
                item.dataType !== 'directory'
                  ? undefined
                  : {
                      name: '目录',
                      onclick: async () => {
                        updateCurrentPath(relativePath)
                      },
                    },
                ...apps,
                ...actions,
              ].filter((m) => m)
              if (item.provider !== pname) {
                menus.unshift({
                  name: '在目录中打开',
                  onclick: async () => {
                    desktop.goto(item.provider, item.relativePath)
                    shell.openWindow(desktop)
                  },
                })
              }
              e.stopPropagation()
              shell
                .promptSelection(item.filename, menus, { at: itemIcon })
                .then((selected) => {
                  if (!selected?.app) {
                    return
                  }
                  const { app, newWindow, backgroundTab } = selected
                  shell.openApp(app, {
                    item,
                    readonly: !itemEditable,
                    newWindow,
                    backgroundTab,
                  })
                })
            }
          }

          itemView.appendChild(itemIcon)
          if (docType) {
            itemView.classList.add('doc-type')
          }
          if (highlight) {
            itemView.classList.add('highlight')
          }
          const itemName = document.createElement('div')
          itemName.classList.add('item-name')
          itemName.innerText = item.displayName
          if (item?.addEventListener) {
            item.addEventListener('displayName', () => {
              itemName.innerText = item.displayName
            })
          }

          const itemProvider = document.createElement('div')
          itemProvider.classList.add('item-provider')
          itemProvider.innerText = item.provider + item.relativeFolder
          const itemActions = document.createElement('div')
          itemActions.classList.add('item-actions')
          itemActions.onclick = (e) => e.stopPropagation()
          itemView.appendChild(itemName)
          appendSpace(itemView)
          itemView.appendChild(itemProvider)
          itemView.appendChild(itemActions)
          const actions = [
            // {
            //   name: '❌',
            //   onclick: async (e) => {
            //     e.stopPropagation()
            //     await shell.alert(() => fs.rm(item.path), '删除失败')
            //     itemView.remove()
            //   },
            //   classes: 'delete-btn',
            // },
            !item.editable || item.type === 'directory'
              ? {}
              : {
                  name: '✍️',
                  onclick: () => {
                    if (item.dataType === 'directory') {
                      updateCurrentPath(item.relativePath)
                    } else {
                      shell.openApp(item.editor, { item })
                    }
                  },
                },
          ]
          for (const { name, onclick, classes } of actions) {
            if (!onclick) {
              continue
            }
            const item = document.createElement('div')
            item.classList.add('item-action-item')
            if (classes) {
              item.classList.add(classes)
            }
            item.innerText = name
            item.onclick = onclick
            itemActions.appendChild(item)
          }
          if (type === 'directory') {
            itemView.onclick = () => updateCurrentPath(relativePath)
          } else {
            itemView.onclick = (ev) => {
              const shift = ev.shift ?? ev.shiftKey
              const backgroundTab = ev.metaKey
              getOpenOrEdit(item)?.({ shift, backgroundTab })
            }
            if (itemView.onclick) {
              providedItems.push(getProvidedItem(item))
            }
          }
          itemList.appendChild(itemView)
          if (highlightItem) {
            if (item.relativePath === highlightItem) {
              if (folded) {
                toggleFold()
              }
              setHighlightingItem(itemView)
            }
          } else if (!firstUpdate && itemList.firstElementChild) {
            setHighlightingItem(itemList.firstElementChild, true)
          }
        }
        shell.palette?.registerProvider({
          id: pname,
          priority: provider.searchPriority,
          get: () => providedItems,
        })
        if (provider.searchable) {
          shell.palette?.registerLazyProvider({
            id: pname,
            priority: provider.searchPriority,
            get: async (filter, opts) => {
              const items = await provider.get('/', {
                recursive: true,
                ignoreDirectory: true,
                ...opts,
                filter,
              })
              return items.map(getProvidedItem)
            },
          })
        }
      }
      await updateCurrentPath('/', undefined, undefined, true)
      const update = () => updateCurrentPath(currentPath)
      if (provider.update) {
        updates.push(update)
      }
      provider.onchange = update
      gotos[pname] = (relativePath) => {
        const folder = relativePath.split('/').slice(0, -1).join('/')
        updateCurrentPath(folder, true, relativePath)
      }
    }
    const tryOpenByUrl = () => {
      let ids
      try {
        ids = JSON.parse(
          decodeURIComponent(window.document.location.hash.slice(1)),
        )
      } catch (error) {
        console.log('invalid hash')
        return
      }
      if (!ids?.length) {
        return
      }
      const appid = ids.shift()
      if (appid === 'desktop') {
        return
      }
      let app = programs[appid]
      if (!app) {
        const mixAppId = [appid, ids.shift(), ids.shift()]
        app = programs[JSON.stringify(mixAppId)]
        if (!app) {
          return
        }
      }

      const provider = providers[ids.shift()]
      if (!provider?.loadItem) {
        return
      }
      const relativePath = ids.shift()
      if (!relativePath) {
        return
      }
      const item = provider.loadItem({ type: 'file', relativePath })
      if (!item) {
        return
      }
      const args = ids.shift() ?? {}
      shell.openApp(app, { item, ...args })
    }
    if (!(await tryOpenByUrl())) {
      if (!embedui) {
        shell.openWindow(desktop)
      }
    }
    shell.palette?.init()
  }
}

window.onload = async () => {
  try {
    await main()
  } catch (error) {
    window.nodelab?.clearCache(true)
    alert(error)
    window.nodelab?.exit()
  }
}
