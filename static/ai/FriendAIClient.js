export default class FriendAIClient {
  constructor(domain, { utils, shell, config, id }) {
    this.domain = domain
    this.utils = utils
    this.shell = shell
    this.config = config
    this.id = id
  }

  async initFriend() {
    this.friendScript =
      this.friendScript ??
      (await (await fetch(`./ai/friendScripts/${this.domain}.js`)).text())
    await this.executeRemote(this.friendScript)
  }

  init() {
    if (!this.initTask) {
      this.initTask = new Promise(async (resolve) => {
        const socketScript = await (
          await fetch('/cdn/cdn.socket.io/4.8.1/socket.io.min.js')
        ).text()
        let friendScript = await (await fetch('./ai/friendScript.js')).text()

        const io = await this.utils.loadLibrary('io', 'socket.io')
        const { v4 } = await import('../thirds/uuid.js')
        const CHANNEL_ID_KEY = `friendai::${this.domain}::channelid`
        const channelId =
          this.id ?? sessionStorage.getItem(CHANNEL_ID_KEY) ?? v4()
        if (!this.id) {
          sessionStorage.setItem(CHANNEL_ID_KEY, channelId)
        }
        const socketUrl = window.location.origin
        friendScript = `${socketScript}\n(${friendScript})({channelId:'${channelId}', socketUrl:'${socketUrl}'})`
        const s = new io()
        const tasks = {}
        this.executeRemote = (code) => {
          const id = v4()
          return new Promise((resolve, reject) => {
            s.emit('message', { id, code, type: 'execute' })
            tasks[id] = { resolve, reject }
          })
        }
        window.test = (code) => this.executeRemote(code)
        s.on('disconnect', () => {
          this.initTask = undefined
        })
        s.on('message', (msg) => {
          if (!msg?.id) {
            return
          }
          const { id, result, generator, done, error } = msg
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
        s.on('join', async () => {
          const r = resolve
          resolve = undefined
          await this.initFriend()
          r?.()
        })

        // s.on('unconnected', () => {
        //   // this.initTask = undefined
        // })

        s.emit('msgchannel', {
          channelId,
          allowedOrigins: `https://${this.domain}`,
        })
        this.shell.promptView((ok, cancle) => {
          const r = resolve
          resolve = () => {
            ok()
            r()
          }
          const div = document.createElement('div')
          div.innerHTML = `<span>
等待<a href="https://${this.domain}">${this.domain}</a>
</span>`
          const cpJs = document.createElement('span')
          cpJs.classList.add('button')
          cpJs.innerText = '[拷贝代码]'
          cpJs.onclick = () => {
            navigator.clipboard.writeText(friendScript)
            cpJs.innerText = '[已拷贝]'
          }
          div.appendChild(cpJs)
          return div
        })
      })
    }
    return this.initTask
  }

  async chat(args) {
    await this.init()
    args.messages = args.messages.slice(-1)
    const data = await this.executeRemote(`this.chat(${JSON.stringify(args)})`)
    return {
      data,
      controller: {
        abort: () => {
          this.executeRemote(`this.abort()`)
        },
      },
    }
  }
}
