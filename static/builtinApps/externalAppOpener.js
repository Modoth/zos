import { v4 } from '../thirds/uuid.js'
import config from '../config.js'
import path from '../thirds/path.js'
const FILE_NOT_FOUND = 'file not found'

const builders = {}
const buildItem =
  (info) =>
  async (fileItem, { target }) => {
    if (builders[target] === undefined) {
      try {
        const ItemBuilder = (await import('../itembuilders/ItemBuilder.js'))
          .default
        const config = (await import(`../itembuilders/${target}Config.js`))
          .default

        builders[target] = new ItemBuilder({
          ...config,
          plugins: config.plugins.map((Plugin) => new Plugin(info)),
        })
      } catch {
        builders[target] = false
      }
    }
    if (!builders[target]) {
      throw `target ${target} not supported`
    }
    return await builders[target].build(fileItem)
  }

const generateContext = (apiInfos, { wrapChangableObject }) => {
  const taskTypes = {
    heartBeat: v4(),
    rpc: v4(),
  }
  const handlers = {}
  const hasMenuApi = !!apiInfos['$window']
  if (hasMenuApi) {
    taskTypes.menuExecution = v4()
  }
  const hasWatchApi = !!apiInfos['$file']?.watch
  const context = {}
  const apis = Object.entries(apiInfos)
    .filter(([_, api]) => api)
    .map(([name, api]) => ({
      name,
      methods: Object.entries(api)
        .filter(([_, handler]) => handler)
        .map(([name, handler]) => {
          const token = v4()
          if (name.startsWith('on')) {
            handlers[token] = (id) => {
              handler((...args) => context.executeRpc(id, ...args))
            }
          } else {
            handlers[token] = handler
          }
          return {
            name,
            token,
            argsStr: Array.from(
              { length: handler.length },
              (_, i) => `x${i}`,
            ).join(', '),
          }
        }),
    }))
  const token = Math.random().toString().slice(2, 34)
  Object.assign(context, {
    taskTypes,
    token,
    apiInfos: {
      apis,
      handlers,
    },
  })
  const jsContent = `(async (window)=>{
        const wrapChangableObject = ${wrapChangableObject.toString()}
        const tasks = {}
        ${
          !hasMenuApi
            ? ''
            : `
        const menuExecutions = {}
        window.$registerMenus = async (...menus) => {
          const ms = []
          for (let menu of menus.reverse()) {
            if (!menu) {
              ms.push(undefined)
              continue
            }
            menu = wrapChangableObject(menu)
            ms.push(menu)
            const update = async () => {
              const { id, remove, execute } = menu
              const menuI = {...menu}
              delete menuI.execute
              await window.$window.registerMenu(menuI)
              if (remove) {
                delete menuExecutions[id]
              } else {
                menuExecutions[id] = async (...args) => {
                  if(menu.enabled){
                    return
                  }
                  try {
                    menu.enabled = true
                    await execute({ menu }, ...args)
                  }catch(error){
                    throw error
                  } finally{
                    menu.enabled = undefined
                  }
                }
              }
            }
            menu.addEventListener(undefined, update)
            await update()
          }
          return ms.reverse()
        }
        `
        }
        const rpcs = {}
        window.$registerRpc = async ({id, execute}) => {
          if(!id){
            return
          }
          if(!execute){
            delete rpcs[id]
          }
          rpcs[id] = execute
        }
        window.addEventListener('message', async (e)=>{
          const {data} = e
          if(!data || data.token !== "${token}"){
            return
          }
          e.stopPropagation()
          ${
            !hasMenuApi
              ? ''
              : `
          if(data.taskId === "${taskTypes.menuExecution}"){
            const [id, ...args] = data.taskResult
            menuExecutions[id]?.(...args)
            return
          }
          `
          }
          if(data.taskId === "${taskTypes.rpc}"){
            const [id, rpcId, ...args] = data.taskResult
            let result
            try {
              result = await rpcs[id]?.(...args)
            }catch(e){
              console.log(e)
            }
            window.parent.postMessage({
              token: '${token}',
              taskType: "${taskTypes.rpc}",
              taskData: [rpcId, result]
            }, '${window.location.origin}')
            return
          }
          const { taskId:id, taskResult: result, taskGenerator:generator, taskDone:done, taskError:error } = data
          const { resolve, reject } = tasks[id]
          if (tasks[id].generator) {
            tasks[id].generator.push({ result, done, error })
            delete tasks[id].resolve
            delete tasks[id].reject
            resolve?.()
            return
          }

          if (!generator) {
            delete tasks[id]
            if (error !== undefined) {
              reject(error)
            } else {
              resolve(result)
            }
            return
          }
          tasks[id].generator = []
          resolve(
            (async function* () {
              while (true) {
                tasks[id].generator.length ||
                  (await new Promise((resolve, reject) => {
                    tasks[id].resolve = resolve
                    tasks[id].reject = reject
                  }))
                const { result, done, error } = tasks[id].generator.shift()
                if (error !== undefined) {
                  throw error
                }
                if (done) {
                  delete tasks[id]
                  return
                }
                yield result
              }
            })(),
          )
        })
        const postMessageAsync = (type, data) => new Promise((resolve, reject)=>{
          const taskId = Math.random().toString().slice(2, 34);
          if(tasks[taskId]){
            reject('Busy')
            return
          }
          window.parent.postMessage({
            token: '${token}',
            taskId: taskId,
            taskType: type,
            taskData:data
          }, '${window.location.origin}')
          tasks[taskId] = {resolve, reject}
        })${apis
          .map(
            (i) => `
        window.${i.name} = {${i.methods
          .map(
            (m) => `
          ${m.name}: ${
            m.name.startsWith('on')
              ? `async (callback)=>{
              const id = '${i.name}::${m.name}'
              await window.$registerRpc({id, execute: callback})
              postMessageAsync("${m.token}", [id])
              }`
              : `(${m.argsStr}) => postMessageAsync("${m.token}", [${m.argsStr}])`
          }`,
          )
          .join(', ')}
        }`,
          )
          .join('')}
        window.$window.registerMenus = window.$registerMenus
        await postMessageAsync("${taskTypes.heartBeat}")
        if(window.$window?.raiseKeyDown){
          const blackList = new Set(['z', 'x', 'c', 'v', 'a'])
          document.addEventListener('keydown', ev =>{
             if (!ev.composed || !ev.metaKey) return
             
             if(!blackList.has(ev.key)){
               ev.preventDefault()
               ev.stopPropagation()
               ev.stopImmediatePropagation()
             }
            
             const { altKey, metaKey, shiftKey, ctrlKey, key, composed } = ev
             console.log( { altKey, metaKey, shiftKey, ctrlKey, key, composed })
             window.$window.raiseKeyDown( { altKey, metaKey, shiftKey, ctrlKey, key, composed })
          }, {
            capture: true,
          })
        }
      })(window)`
  return [context, jsContent]
}

class ExternalAppOpener {
  constructor(info) {
    Object.assign(this, info)
    this.name = 'App启动器'
    this.id = 'externalappopener'
    this.openTypes = ['app', 'html', 'pdesc']
    this.buildItem = buildItem(info)
  }
  register(context, closes) {
    const { token, taskTypes } = context
    const rpcTasks = {}

    let lastHeartBeatTime = Date.now()
    let clientWindow
    const generatorStrings = new Set([
      '[object AsyncGenerator]',
      '[object Generator]',
    ])
    const isGenerator = (obj) =>
      obj && generatorStrings.has(Object.prototype.toString.call(obj))
    const listener = async (ev) => {
      if (!ev.data || ev.data.token !== token) {
        return
      }
      ev.stopPropagation()
      const w = ev.source
      const reply = (data = {}) =>
        w.postMessage(
          {
            token,
            taskId: ev.data.taskId,
            ...data,
          },
          '*',
        )
      if (ev.data.taskType === taskTypes.heartBeat) {
        lastHeartBeatTime = Date.now()
        clientWindow = w
        reply()
        return
      }
      if (ev.data.taskType === taskTypes.rpc) {
        const [rpcId, result] = ev.data.taskData
        const task = rpcTasks[rpcId]
        delete rpcTasks[rpcId]
        task?.resolve(result)
        return
      }
      const handler = context.apiInfos.handlers[ev.data.taskType]
      if (handler) {
        let taskResult, taskError
        try {
          taskResult = await handler(...ev.data.taskData)
        } catch (error) {
          taskError = String(error)
        }
        if (isGenerator(taskResult)) {
          reply({ taskGenerator: true })
          for await (const i of taskResult) {
            reply({ taskResult: i })
          }
          reply({ taskDone: true })
        } else {
          reply({ taskResult, taskError })
        }
      } else {
        reply()
      }
    }
    window.addEventListener('message', listener)
    closes.push(() => {
      window.removeEventListener('message', listener)
    })

    context.executeRpc = (id, ...args) => {
      if (!clientWindow) {
        return
      }
      const rpcId = v4()
      return new Promise((resolve) => {
        rpcTasks[rpcId] = { resolve }
        clientWindow.postMessage(
          {
            token,
            taskId: context.taskTypes.rpc,
            taskResult: [id, rpcId, ...args],
          },
          '*',
        )
      })
    }
    const clientApis = {
      executeMenu: !context.taskTypes.menuExecution
        ? undefined
        : (id, ...args) => {
            if (!clientWindow) {
              return
            }
            clientWindow.postMessage(
              {
                token,
                taskId: context.taskTypes.menuExecution,
                taskResult: [id, ...args],
              },
              '*',
            )
          },
    }
    return clientApis
  }

  async open({
    item,
    close,
    fileItem,
    fullscreen,
    readonly,
    fitContents,
    noimportmap,
    writeSource,
    args,
  }) {
    if (item.type === 'pdesc') {
      item = await item.find('./index.html')
    }
    const subPath = item.dataType === 'directory' ? '/index.html' : ''
    const itemPath = item.path + subPath
    if (!fileItem && item.external) {
      window.location.href = itemPath
      return
    }
    if (fileItem?.dataType === 'directory') {
      let indexItem = fileItem.relative(`/index.${fileItem.type}`)
      if (await indexItem.exists()) {
        fileItem = indexItem
      }
    }
    const view = document.createElement('div')
    view.classList.add('externalappview')
    view.title = `${fileItem?.name ?? item.name}`
    const viewer = document.createElement('iframe')
    viewer.classList.add('viewer')
    fullscreen = fullscreen ?? item.fullscreen
    view.fullscreen = fullscreen
    viewer.style.border = 'none'
    viewer.style.width = '100%'
    viewer.style.height = '100%'
    viewer.style.flex = '1'
    view.appendChild(viewer)
    const closes = []
    if (false && !fileItem && item.type === 'html') {
      viewer.src = itemPath
    } else {
      const apis = {
        reload: () => {
          view.menus['reload']?.action?.()
          return !view.menus['reload']?.action
        },
        onclose: () => {
          for (let close of closes) {
            try {
              close()
            } catch (error) {}
          }
        },
      }
      view.apis = apis
      const menus = {}
      view.menus = {}
      const content = new TextDecoder().decode(
        await (subPath ? item.relative(subPath).read() : item.read()),
      )
      const base = `<base href="${itemPath}" />\n`
      const appDataPath = (config.appDataPath ?? '/data/appdata') + item.path
      const absPath = (p) => appDataPath + '/' + path.relative('/', p)
      let storage
      const storagePath = absPath('localstorage.json')
      let loadStorage = () => {
        if (!storage) {
          storage = (async () => {
            if (!(await this.fs.exist(storagePath))) {
              return {}
            }
            return await (await this.fs.read(storagePath)).json()
          })()
        }
        return storage
      }
      const saveStorage = async () => {
        const storage = await loadStorage()
        await this.fs.write(storagePath, JSON.stringify(storage))
        return
      }
      let closeWatch
      const [context, jsContent] = generateContext(
        {
          $ai: {
            chat: async (prompt, shareClient) => {
              let clientName = shareClient ? 'sharedAIClient' : 'aiClient'
              if (!view[clientName]) {
                view.aiClient = true
                const aiClient = await this.shell.createAIClient(
                  shareClient ? undefined : view.wid,
                )
                await aiClient.init?.()
                view[clientName] = aiClient
              }
              const res = await view[clientName].chat(prompt)
              if (prompt.stream) {
                return res.data
              }
              let dataSb = []
              for await (let delta of res.data) {
                if (delta === undefined || delta === null) {
                  continue
                }
                if (delta.cdata) {
                  return delta.cdata.data ?? delta.cdata
                }
                dataSb.push(delta.data ?? delta)
              }
              return dataSb.join('')
            },
          },
          $app: {
            args: () => args ?? {},
          },
          $config: { envName: () => this.config.envName },
          $window: {
            raiseKeyDown: (ev) => {
              this.shell.palette.keyHandler(ev)
            },
            onGetSelection: async (callback) => {
              view.aiAgent.getSelection = callback
            },
            fitContents: () => {
              const resizeIframe = () => {
                const body = viewer.contentWindow.document.body
                const html = body.parentElement
                try {
                  const height = Math.max(
                    body.scrollHeight,
                    body.offsetHeight,
                    html?.clientHeight,
                    html?.scrollHeight,
                    html?.offsetHeight,
                  )
                  viewer.style.height = height + 'px'
                } catch (e) {}
              }
              resizeIframe()
              const observer = new viewer.contentWindow.MutationObserver(
                resizeIframe,
              )
              observer.observe(viewer.contentWindow.document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                characterData: true,
              })
            },
            toggleFullscreen: (fullscreen) => {
              view.fullscreen = fullscreen ?? !view.fullscreen
              apis.updateFullscreen?.()
            },
            registerMenu: (menu) => {
              const { id, remove } = menu
              if (remove) {
                delete view.menus[id]
              } else {
                if (view.menus[id]) {
                  view.menus[id].assignFrom(menu)
                } else {
                  view.menus[id] = this.utils.wrapChangableObject({
                    ...menu,
                    action: (...args) => {
                      clientApis.executeMenu(id, ...args)
                    },
                  })
                }
              }
              apis.updateMenus?.()
            },
            close: () => {
              apis?.close()
            },
          },
          $fs: {
            write: async (file, content) => {
              await this.fs.write(absPath(file), content)
            },
            rm: async (file) => {
              await this.fs.rm(absPath(file))
            },
            mkdir: async (file) => {
              await this.fs.mkdir(absPath(file))
            },
            exist: async (file) => {
              return await this.fs.exist(absPath(file))
            },
            read: async (file, ignoreCache) => {
              return await (
                await this.fs.read(absPath(file), ignoreCache)
              ).arrayBuffer()
            },
            readDir: async (dir) => {
              return await this.fs.readDir(absPath(dir))
            },
            create: async (file) => {
              await this.fs.create(absPath(file))
            },
          },
          $localStorage: {
            getItem: async (keyName) => {
              const storage = await loadStorage()
              return storage[keyName]
            },
            setItem: async (keyName, keyValue) => {
              const storage = await loadStorage()
              storage[keyName] = keyValue
              await saveStorage()
            },
            removeItem: async (keyName) => {
              const storage = await loadStorage()
              delete storage[keyName]
              await saveStorage()
            },
            clear: async () => {
              await this.fs.rm(storagePath)
              storage = {}
            },
          },
          $file: !fileItem
            ? undefined
            : {
                path: () => {
                  return fileItem.path
                },
                exists: async (args) => {
                  return await fileItem.exists(args)
                },
                read: async (args) => {
                  return await fileItem.read(args)
                },
                readDir: async (dir, args) => {
                  let folder =
                    fileItem.root +
                    (fileItem.dataType === 'directory'
                      ? fileItem.relativePath
                      : fileItem.relativeFolder)
                  if (dir) {
                    if (dir.includes('..')) {
                      throw 'Invalid dir'
                    }
                    folder = folder + '/' + dir
                  }
                  let files = await this.fs.readDir(folder, {
                    recursive: args?.recursive,
                  })
                  if (dir) {
                    files.forEach((f) => (f.name = dir + '/' + f.name))
                  }
                  return files
                },
                onchange: async (callback) => {
                  const res = await fileItem.watch(callback)
                  closes.push(res)
                },
                text: async (args) => {
                  const buffer = await fileItem.read(args)
                  return new TextDecoder().decode(buffer)
                },
                json: async (args) => {
                  const buffer = await fileItem.read(args)
                  return new Function(
                    `return eval(${new TextDecoder().decode(buffer)})`,
                  )()
                },
                build: async (args) => {
                  return await this.buildItem(fileItem, args)
                },
                write: readonly
                  ? undefined
                  : async (data, args) => {
                      await fileItem.write(
                        data,
                        Object.assign({}, { saveFrom: writeSource }, args),
                      )
                    },
                writeText: readonly
                  ? undefined
                  : async (data, args) => {
                      await fileItem.write(new TextEncoder().encode(data), args)
                    },
              },
        },
        this.utils,
      )
      const clientApis = this.register(context, closes)
      let importmap
      if (!noimportmap) {
        importmap = document.getElementById('importmap')?.outerHTML
      }
      const srcdoc =
        '<!DOCTYPE html>\n' +
        base +
        `${importmap ?? ''}\n<script src="/static/TSRunner.js"></script><script>\n${jsContent}\n</script>` +
        content
      // viewer.srcdoc = srcdoc
      viewer.src = './iframe/entry.html'
      viewer.onload = () => {
        viewer.contentWindow.postMessage({ documentContent: srcdoc })
      }
      view.apis.getScreenshotBody = () => viewer.contentWindow.document.body
    }
    return view
  }
}

export default ExternalAppOpener
