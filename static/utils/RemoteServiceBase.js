import { withDragMove, withResize } from '../views/withDragMove.js'
import { parseCliString } from '../utils/parseCliString.js'

export class RemoteServiceBase {
  constructor({ config, utils, shell }, AICommands) {
    this.config = config
    this.shell = shell
    this.utils = utils
    const commands = Object.entries(AICommands).map(([n, C]) => {
      let cmd
      switch (typeof C) {
        case 'function':
          cmd = C.prototype ? new C() : { buildPrompt: C }
          break
        case 'string':
          cmd = { buildPrompt: (sb) => sb.push(C) }
          break
        case 'object':
          if (C instanceof Array) {
            cmd = {
              buildPrompt: (sb, { count }) =>
                sb.push(...C.slice(0, count ?? 1)),
            }
          } else {
            cmd = C
          }

          break
        default:
          throw 'Not supported'
      }
      if (!cmd.buildPrompt && (cmd.prePrompt || cmd.prompt)) {
        cmd.buildPrompt = (sb) => {
          sb.unshift(cmd.prePrompt)
          sb.push(cmd.prompt)
        }
      }
      cmd.fullname ??= n
      cmd.shortname ??= cmd.fullname[0]

      return cmd
    })
    this.commandAlias = Object.fromEntries(
      commands.map((c) => [c.shortname, c.fullname]).filter((i) => i[0]),
    )

    this.commands = Object.fromEntries(
      commands.map((c) => [c.fullname, c]).filter((i) => i[0]),
    )
  }

  async buildPrompt(prompt, { agent }) {
    const result = parseCliString(prompt, this.commandAlias)
    const sb = [result.data]
    const ctx = {}
    const pre = await this.preBuildPrompt?.(result.params, { agent, ctx })
    const dataHandlers = []
    for (const p in result.params) {
      const command = this.commands[p]
      if (!command) {
        continue
      }
      const param = result.params[p]
      if (command.buildPrompt) {
        await command.buildPrompt(sb, result.params[p], { agent, ctx })
      }
      if (command.handleData) {
        dataHandlers.push((data) =>
          command.handleData(data, result.params[p], { agent }),
        )
      }
    }
    const post = await this.postBuildPrompt?.(result.params, { agent, ctx })
    return Object.assign(
      {},
      pre,
      {
        prompt: sb.filter((i) => i).join('\n'),
        dataHandlers,
      },
      post,
    )
  }

  async chat(prompt, { agent }) {
    if (this.view) {
      return
    }

    this.minimizePreview?.()

    const p = await this.buildPrompt(prompt, { agent })
    const originalPrompt = prompt
    prompt = p.prompt
    console.log(prompt, p.dataHandlers, p.response_format)
    if (!prompt && !p.manualResponse) {
      return
    }
    let stopBtn, thinkView, dataView, thinkViewWraper, panel, view
    const stopToClose = () => {
      stopBtn.action = () => {
        this.minimizePreview = undefined
        view.remove()
      }
      stopBtn.name = '྾'
      stopBtn.classes = 'error'
    }
    const createView = () => {
      if (!this.viewPanel) {
        this.viewPanel = document.createElement('div')
        this.viewPanel.classList.add('ai-ui')
        document.body.appendChild(this.viewPanel)
      }
      view = document.createElement('div')
      this.view = view
      view.classList.add('ai-view')
      this.viewPanel.appendChild(this.view)
      this.minimizePreview = () => {
        view.classList.add('minimize')
      }
      const menu = document.createElement('div')
      menu.classList.add('ai-menu')
      const dragHandle = document.createElement('div')
      dragHandle.classList.add('putback-btn')
      dragHandle.innerText = '◳'
      menu.appendChild(dragHandle)
      const minimizeBtn = this.utils.wrapChangableObject({
        name: '-',
        action: () => {
          view.classList.toggle('minimize')
          minimizeBtn.name = view.classList.contains('minimize') ? '☐' : '-'
        },
      })
      stopBtn = this.utils.wrapChangableObject({
        name: '●',
        classes: 'blinker',
      })
      for (const menuItem of [minimizeBtn, stopBtn]) {
        const v = document.createElement('div')
        const update = () => {
          v.innerText = menuItem.name
          v.onclick = () => menuItem.action?.()
          if (menuItem.classes) {
            v.className = menuItem.classes
          } else {
            v.removeAttribute('class')
          }
        }
        menuItem.addEventListener(undefined, update)
        update()
        menu.appendChild(v)
      }

      panel = document.createElement('div')
      panel.classList.add('ai-view-panel')

      view.appendChild(panel)

      const promptView = document.createElement('div')
      promptView.classList.add('prompt-view')
      promptView.appendChild(menu)
      const promptContent = document.createElement('span')
      promptContent.innerText = originalPrompt
      promptView.appendChild(promptContent)
      panel.appendChild(promptView)

      thinkViewWraper = document.createElement('div')
      thinkViewWraper.classList.add('think-view-wraper')
      thinkViewWraper.classList.add('hidden')
      panel.appendChild(thinkViewWraper)
      thinkView = document.createElement('div')
      thinkViewWraper.appendChild(thinkView)
      dataView = document.createElement('div')
      dataView.classList.add('data-view')
      panel.appendChild(dataView)

      withDragMove(view, promptView)
      withResize(view)
      dragHandle.onclick = () => {
        view.removeAttribute('style')
      }
    }

    createView()

    try {
      const { data, controller, format } = await this.chatRemote(p)
      stopBtn.action = () => {
        stopToClose()
        try {
          controller.abort()
        } catch (error) {}
        if (this.view) {
          this.preView = this.view
          this.view = undefined
        }
      }

      const renderResult = async () => {
        const handleData = p.dataHandlers?.length > 0
        const markdown = format === 'markdown'
        const smd =
          markdown &&
          (await this.utils.import(
            '/cdn/cdn.jsdelivr.net/npm/streaming-markdown/smd.min.js',
          ))
        let parser, thinkParser
        const clear = () => {
          dataView.innerHTML = ''
          if (!markdown) {
            return
          }
          if (parser) {
            smd?.parser_end(parser)
          }
          parser = smd.parser(smd.default_renderer(dataView))
        }
        const clearThink = () => {
          thinkView.innerHTML = ''
          if (!markdown) {
            return
          }
          if (thinkParser) {
            smd?.parser_end(thinkParser)
          }
          thinkParser = smd.parser(smd.default_renderer(thinkView))
        }
        clear()
        clearThink()
        const write = markdown
          ? (data) => {
              smd.parser_write(parser, data)
            }
          : (data) => {
              dataView.innerText += data
            }
        const writeThink = markdown
          ? (data) => {
              smd.parser_write(thinkParser, data)
            }
          : (data) => {
              thinkView.innerText += data
            }
        let completeData
        const getScroll = () => {
          const needScroll =
            Math.abs(
              panel.scrollHeight - panel.scrollTop - panel.clientHeight,
            ) < 10
          if (needScroll) {
            return () => (panel.scrollTop = panel.scrollHeight)
          }
        }
        for await (let delta of data) {
          if (delta === undefined || delta === null) {
            continue
          }
          const scroll = getScroll()
          if (delta.cdata) {
            clear()
            clearThink()
            if (handleData) {
              completeData = delta.cdata.data
              delta = { think: delta.cdata.think }
            } else {
              delta = delta.cdata
            }
          }
          if (delta.think) {
            thinkViewWraper.classList.remove('hidden')
            writeThink(delta.think)
          }
          if (handleData) {
            clear()
          }
          if (delta.data) {
            delta = delta.data
          }
          if (typeof delta === 'string') {
            write(delta)
          }
          scroll?.()
        }

        if (completeData) {
          try {
            const obj = JSON.parse(completeData)
            for (const h of p.dataHandlers) {
              const res = await h(obj)
              if (typeof res === 'string') {
                const scroll = getScroll()
                write(res)
                scroll?.()
              }
            }
          } catch (error) {}
        }

        if (parser) {
          smd?.parser_end(parser)
        }
        if (thinkParser) {
          smd?.parser_end(thinkParser)
        }
      }

      await renderResult()
    } catch (error) {}
    if (!this.view) {
      return
    }
    this.preView = this.view
    this.view = undefined
    stopToClose()
    stopBtn.classes = undefined
  }
}
