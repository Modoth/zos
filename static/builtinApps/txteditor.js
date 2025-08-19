const getLangExtensions = async (
  lang,
  { arg, autocomplete, auto, autoAllowDot, utils } = {},
) => {
  try {
    lang = lang.toLocaleLowerCase()
    const langMap = {
      ac: 'cpp',
      sh: 'shell',
      python3: 'python',
      cassandra: ['sql'],
      mariasql: ['sql'],
      mssql: ['sql'],
      mysql: ['sql'],
      plsql: ['sql'],
      postgresql: ['sql'],
      standardsql: ['sql'],
      sqlite: ['sql'],
      tsx: ['javascript', { jsx: true, typescript: true }],
      typescript: ['javascript', { typescript: true }],
      jsx: ['javascript', { jsx: true }],
    }
    // m => m.sql({ dialect: m[dialectName] })
    lang = lang.replace(/^x-/, '').split(/\+|\-/).pop()
    lang = langMap[lang] ?? lang
    if (lang instanceof Array) {
      arg = arg ?? lang[1] ?? lang[0]
      lang = lang[0]
    }
    if (!arg && new Set(['html', 'markdown']).has(lang)) {
      const { languages } = await import('@codemirror/language-data')
      arg = { codeLanguages: languages }
    }
    let m = await import(`@codemirror/lang-${lang}`).catch((_) => undefined)
    if (!m) {
      m = await import(`@codemirror/legacy-modes/mode/${lang}`).catch(
        (_) => undefined,
      )
    }
    if (!m) {
      return []
    }
    let ext = m[lang]
    if (ext === undefined) {
      const p = Object.getOwnPropertyNames(m).find(
        (n) => n.toLocaleLowerCase() === lang,
      )
      if (!p) {
        return []
      }
      ext = m[p]
    }
    let language
    if (typeof ext === 'function') {
      language = arg === undefined ? ext() : ext(arg)
    } else if (ext) {
      const { LanguageDescription, LanguageSupport, StreamLanguage } =
        await import('@codemirror/language')
      language = new LanguageSupport(StreamLanguage.define(ext))
    }
    if (!language) {
      return []
    }
    if (!autocomplete && !auto) {
      return [language]
    }
    if (!autocomplete && auto) {
      let completions = []
      const [beforeMatch, validFor] = autoAllowDot
        ? [/(?:\.|\w)+/, /^(?:\.|\w)*$/]
        : [/\w+/, /^\w*$/]
      autocomplete = (context) => {
        const before = context.matchBefore(beforeMatch)
        if (before) {
          completions = auto(
            before.text,
            context.state.doc.toString(),
            context.pos,
          )
        }
        if (!context.explicit && !before) return null
        return {
          from: before ? before.from : context.pos,
          options: completions,
          validFor,
        }
      }
    }
    const extensions = [
      language,
      language.language.data.of({
        autocomplete,
      }),
    ]
    return extensions
  } catch (e) {
    console.log(e)
  }
  return []
}
const lspPorts = {}
const getLsp = async (
  filepath,
  lang,
  group,
  { utils, shell, item, config } = {},
) => {
  const socketArgs = config?.socketArgs?.(lang)
  if (!socketArgs?.length) {
    return []
  }
  let lspFile
  const getFileUrl = (filepath) => `file:///tmp/sandbox${encodeURI(filepath)}`
  switch (lang) {
    case 'javascript':
    case 'typescript':
    case 'python':
    case 'python3':
      lspFile = filepath
      break
    default:
      break
  }
  if (!lspFile) {
    return []
  }
  lspFile = getFileUrl(lspFile)
  const { Transport, LSPClient, languageServerSupport } = await import(
    '@codemirror/lsp-client'
  )
  const m = await import('@codemirror/lsp-client')
  const keymaps = Object.entries(m)
    .filter(([i]) => i.endsWith('Keymap'))
    .flatMap((i) => i[1])

  const getPort = async () => {
    if (!lspPorts[group]) {
      lspPorts[group] = {}
    }
    if (!lspPorts[group][lang]) {
      let handlers = []
      let clientSocket
      let requestId = 1
      let documentVersion = 1

      class LSPMessageParser {
        constructor() {
          this.buffer = new Uint8Array(0)
          this.messages = []
          this.state = 'headers'
          this.contentLength = 0
          this.headerBuffer = new Uint8Array(0)
        }

        append(newData) {
          const newBuffer = new Uint8Array(this.buffer.length + newData.length)
          newBuffer.set(this.buffer, 0)
          newBuffer.set(newData, this.buffer.length)
          this.buffer = newBuffer

          this.parseBuffer()
        }

        parseBuffer() {
          const CR_LF_CR_LF = new Uint8Array([13, 10, 13, 10])
          const decoder = new TextDecoder('utf-8')

          while (true) {
            if (this.state === 'headers') {
              const headerEndIndex = this.findSequence(this.buffer, CR_LF_CR_LF)
              if (headerEndIndex === -1) {
                break
              }

              this.headerBuffer = this.buffer.slice(0, headerEndIndex)
              this.buffer = this.buffer.slice(
                headerEndIndex + CR_LF_CR_LF.length,
              )

              const headerString = decoder.decode(this.headerBuffer)
              const contentLengthMatch = headerString.match(
                /Content-Length:\s*(\d+)/i,
              )
              const contentTypeMatch =
                headerString.match(/Content-Type:\s*(.+)/i)

              if (contentLengthMatch && contentLengthMatch[1]) {
                this.contentLength = parseInt(contentLengthMatch[1], 10)
                if (isNaN(this.contentLength)) {
                  console.error(
                    'LSP Parser: Invalid Content-Length header value:',
                    contentLengthMatch[1],
                    '\nHeaders:',
                    headerString,
                  )
                  this.reset()
                  continue
                }
                this.state = 'body'
              } else {
                console.error(
                  'LSP Parser: Missing or invalid Content-Length in headers:\n',
                  headerString,
                )
                this.reset()
                continue
              }
            }

            if (this.state === 'body') {
              if (this.buffer.length >= this.contentLength) {
                const jsonBuffer = this.buffer.slice(0, this.contentLength)
                this.buffer = this.buffer.slice(this.contentLength)

                try {
                  const jsonString = decoder.decode(jsonBuffer)
                  const message = jsonString
                  this.messages.push(message)
                } catch (e) {
                  console.error(
                    'LSP Parser: Failed to parse JSON message body:',
                    e.message,
                    '\nBody Bytes:',
                    jsonBuffer,
                    '\nDecoded Body:',
                    decoder.decode(jsonBuffer),
                  )
                }

                this.reset()
              } else {
                break
              }
            }
          }
        }

        reset() {
          this.state = 'headers'
          this.contentLength = 0
          this.headerBuffer = new Uint8Array(0)
        }

        getMessages() {
          const result = this.messages
          this.messages = []
          return result
        }

        findSequence(source, sequence) {
          if (sequence.length === 0) return 0
          if (sequence.length > source.length) return -1

          for (let i = 0; i <= source.length - sequence.length; i++) {
            let found = true
            for (let j = 0; j < sequence.length; j++) {
              if (source[i + j] !== sequence[j]) {
                found = false
                break
              }
            }
            if (found) return i
          }
          return -1
        }
      }

      function formatLSPMessage(jsonRpcMessage) {
        const jsonString =
          typeof jsonRpcMessage === 'string'
            ? jsonRpcMessage
            : JSON.stringify(jsonRpcMessage)
        const contentLength = new TextEncoder().encode(jsonString).byteLength
        return `Content-Length: ${contentLength}\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n${jsonString}`
      }

      const createSocket = async (ondisconnect) => {
        const io = await utils.loadLibrary('io', 'socket.io')
        const socket = new io()
        const lspParser = new LSPMessageParser()
        socket.on('stdout', (data) => {
          lspParser.append(new Uint8Array(data))
          const messages = lspParser.getMessages()
          for (let message of messages) {
            try {
              const obj = JSON.parse(message)
              const response = obj.result
              if (
                response &&
                !response.changes &&
                response.documentChanges?.length
              ) {
                response.changes = Object.fromEntries(
                  response.documentChanges.map((c) => {
                    const change =
                      c.edits?.map((e) => ({
                        range: e.range,
                        newText: e.newText,
                      })) ?? []
                    return [c.textDocument.uri, change]
                  }),
                )
                message = JSON.stringify(obj)
              }
            } catch {}
            for (let h of handlers) {
              h(message)
            }
          }
        })
        return new Promise((resolve) => {
          socket.on('disconnect', () => {
            ondisconnect()
          })
          socket.on('connect', () => {
            socket.emit(...socketArgs)
            resolve(socket)
          })
        })
      }
      const getSocket = async () => {
        if (!clientSocket) {
          try {
            clientSocket = await createSocket(() => (clientSocket = undefined))
          } catch (error) {}
        }
        return clientSocket
      }
      const port = {
        send(message) {
          getSocket().then((socket) => {
            socket?.emit('stdin', formatLSPMessage(message))
          })
        },
        subscribe(handler) {
          handlers.push(handler)
        },
        unsubscribe(handler) {
          handlers = handlers.filter((h) => h != handler)
        },
      }
      lspPorts[group][lang] = port
    }
    return lspPorts[group][lang]
  }

  try {
    const existed = !!lspPorts?.[group]?.[lang]
    const client = new LSPClient({}) // .connect(await getPort())
    return [
      languageServerSupport(client, lspFile),
      keymaps,
      async () => {
        try {
          client.connect(await getPort())
        } catch {}
      },
      () => {
        try {
          client.didClose(lspFile)
          client.disconnect()
        } catch {}
      },
    ]
  } catch (error) {
    return []
  }
}
const defaultPrettierConfig = {
  semi: false,
  singleQuote: true,
}
const embeddedLangs = {
  html: ['javascript', 'css'],
  markdown: ['javascript'],
}
const getPrettierFormatter = async (lang) => {
  const prettier = await import('../thirds/prettier/prettier.js')
  const estree = await import('../thirds/prettier/estree.js')
  const getPlugin = async (lang) => {
    const langParser = prettierParsers[lang] ?? lang
    const parserPlugin = prettierPlugins[langParser]
    let plugin
    try {
      plugin = await import(`../thirds/prettier/${parserPlugin}.js`)
    } catch {}
    if (!plugin?.parsers) {
      return []
    }
    const parser = [parserPlugin, langParser].find(
      (name) => plugin.parsers[name],
    )
    if (!parser) {
      return []
    }
    return [parser, plugin]
  }
  const [parser, plugin] = await getPlugin(lang)
  if (!plugin) {
    return
  }
  const embeddedPlugins = (
    await Promise.all((embeddedLangs[lang] ?? []).map((l) => getPlugin(l)))
  )
    .map((i) => i?.[1])
    .filter((p) => p)
  return async (content, cursor) => {
    const { formatted, cursorOffset } = await prettier.formatWithCursor(
      content,
      Object.assign({}, defaultPrettierConfig, {
        parser,
        cursorOffset: cursor,
        plugins: Array.from(new Set([estree, plugin, ...embeddedPlugins])),
      }),
    )
    return [formatted, cursorOffset]
  }
}
const getFileFormatter = {
  javascript: getPrettierFormatter,
  jsx: getPrettierFormatter,
  tsx: getPrettierFormatter,
  typescript: getPrettierFormatter,
  css: getPrettierFormatter,
  less: getPrettierFormatter,
  scss: getPrettierFormatter,
  html: getPrettierFormatter,
  json: getPrettierFormatter,
  markdown: getPrettierFormatter,
  yaml: getPrettierFormatter,
}
const prettierPlugins = {
  acorn: 'acorn',
  espree: 'acorn',
  babel: 'babel',
  'babel-flow': 'babel',
  'babel-ts': 'babel',
  __js_expression: 'babel',
  __ts_expression: 'babel',
  __vue_expression: 'babel',
  __vue_ts_expression: 'babel',
  __vue_event_binding: 'babel',
  __vue_ts_event_binding: 'babel',
  __babel_estree: 'babel',
  json: 'babel',
  json5: 'babel',
  jsonc: 'babel',
  'json-stringify': 'babel',
  flow: 'flow',
  graphql: 'graphql',
  markdown: 'markdown',
  mdx: 'markdown',
  remark: 'markdown',
  css: 'postcss',
  less: 'postcss',
  scss: 'postcss',
  typescript: 'typescript',
  __ng_action: 'angular',
  __ng_binding: 'angular',
  __ng_directive: 'angular',
  __ng_interpolation: 'angular',
  glimmer: 'glimmer',
  angular: 'html',
  html: 'html',
  lwc: 'html',
  vue: 'html',
  meriyah: 'meriyah',
  yaml: 'yaml',
}
const prettierParsers = { javascript: 'babel', tsx: 'typescript' }

class TxtEditor {
  constructor(info) {
    Object.assign(this, info)
    this.id = 'txt-editor'
    this.name = '文本编辑器'
    this.editTypes = [...this.config.txtTypes, '*']
    this.epriority = -1
    this.useNodeImportmap = true
  }

  async open({ item, readonly, writeSource }) {
    const view = document.createElement('div')
    view.title = `${item.displayName}`
    let saveMenu
    let lastSavedContent
    const save = async () => {
      if (readonly) {
        return
      }
      if (saveMenu.enabled) {
        return
      }
      try {
        saveMenu.enabled = true
        const content = editor.state.doc.toString()
        const res = await this.shell.alert(
          () => item.write(content, { saveFrom: writeSource }),
          '保存失败！',
        )
        lastSavedContent = content

        saveMenu.notified = false
        editor.focus()
      } catch (error) {}
      saveMenu.enabled = false
    }
    saveMenu = this.utils.wrapChangableObject({
      id: 'save doc',
      name: '保存',
      action: save,
      key: 'M-S',
    })
    const closeMergeView = () => {
      view.classList.remove('double-wide-window')
      updateMenuForDiff(false)
      mergeView?.destroy?.()
      mergeView = undefined
    }
    const acceptMenu = this.utils.wrapChangableObject({
      id: 'accept diff doc',
      name: '采取',
      action: async () => {
        if (!mergeView) {
          return
        }
        const content = mergeView.b.state.sliceDoc()
        closeMergeView()
        setEditorContent(content, false)
      },
      hidden: true,
      bindingOnly: true,
      diffing: true,
    })
    const discardMenu = this.utils.wrapChangableObject({
      id: 'discard diff doc',
      name: '舍弃',
      action: async () => {
        if (!mergeView) {
          return
        }
        closeMergeView()
      },
      hidden: true,
      bindingOnly: true,
      diffing: true,
    })
    let savedMenus
    const updateMenuForDiff = (diffing) => {
      if (diffing) {
        savedMenus = {}
      }
      for (const id in view.menus) {
        const m = view.menus[id]
        if (!m) {
          continue
        }
        if (m.diffing === false) {
          continue
        }
        if (m.diffing) {
          m.hidden = !diffing
          continue
        }
        if (diffing) {
          savedMenus[id] = m.hidden
          m.hidden = true
        } else {
          m.hidden = savedMenus[id]
        }
      }
    }
    const diffMenu = this.utils.wrapChangableObject({
      id: 'diff doc',
      name: '比较',
      action: async () => {
        if (mergeView) {
          return
        }
        const content = getEditorContent(false)
        diffDocs(lastSavedContent, content)
      },
    })
    let commitMenu, checkoutMenu
    if (!readonly) {
      const commit = async () => {
        // if (saveMenu.enabled) {
        //   return
        // }
        // await save()
        if (commitMenu.enabled) {
          return
        }
        try {
          commitMenu.enabled = true
          const versionName = await this.shell.promptInput(
            '提交',
            this.utils.timestamp(),
          )
          if (!versionName) {
            return
          }
          await item.commit(versionName)
        } catch (error) {
        } finally {
          commitMenu.enabled = undefined
        }
      }
      commitMenu = this.utils.wrapChangableObject({
        id: 'commit doc',
        name: '提交',
        action: commit,
        classes: 'compact',
      })

      const checkout = (async () => {
        if (checkoutMenu.enabled) {
          return
        }
        try {
          checkoutMenu.enabled = true
          const versions = await item.versions()
          const selected = await this.shell.promptSelection(
            '选择版本',
            versions.map((value) => (resolve) => {
              const div = document.createElement('div')
              div.classList.add('checkout-item')
              const name = document.createElement('span')
              name.innerText = value.filename
              // { name: value.filename, value }
              div.onclick = (ev) => {
                ev.stopPropagation()
                resolve(value)
              }

              const del = document.createElement('span')
              del.innerText = '删除'
              del.onclick = async (ev) => {
                div.onclick = undefined
                del.onclick = undefined
                ev.stopPropagation()
                await this.shell.alert(() => this.fs.rm(value.path), '删除失败')
                del.innerText = '[已删除]'
              }
              const diff = document.createElement('span')
              diff.innerText = '比较'
              diff.onclick = async (ev) => {
                ev.stopPropagation()
                await this.shell.alert(async () => {
                  const text = new TextDecoder().decode(await value.read())
                  diffDocs(getEditorContent(false), text)
                }, '获取失败')
                resolve()
              }
              div.appendChild(name)
              div.appendChild(diff)
              div.appendChild(del)
              return div
            }),
          )
          if (!selected) {
            return
          }
          const text = new TextDecoder().decode(await selected.read())
          setEditorContent(text, false)
        } catch (error) {
          throw error
        } finally {
          checkoutMenu.enabled = undefined
        }
      }).alert('检出失败')
      checkoutMenu = this.utils.wrapChangableObject({
        id: 'checkout doc',
        name: '检出',
        action: checkout,
        classes: 'compact',
      })
    }
    const newDoc = async () => {
      if (readonly) {
        return
      }
      const provider = this.shell.getProvider(item.provider)
      if (!provider) {
        return
      }
      let name = (await this.shell.promptInput('新建文件'))?.trim()
      if (!name) {
        return
      }
      const isDir = name.endsWith('/')
      if (isDir) {
        return
      }
      const path = await import('../thirds/path.js')
      name = path.normalize(path.resolve(path.dirname(item.relativePath), name))
      const filePath = path.join(provider.root, name)
      await this.shell.alert(() => this.fs.create(filePath))
      const newItem = await provider.loadItem({
        relativePath: name,
        type: 'file',
      })
      this.shell.openApp(newItem.editor, { item: newItem })
    }
    const existedEditorSelection = () =>
      editor.state.selection.main.from !== editor.state.selection.main.to
    const getEditorContent = (useSelected) => {
      if (useSelected === undefined) {
        useSelected = existedEditorSelection()
      }
      return useSelected
        ? editor.state.sliceDoc(
            editor.state.selection.main.from,
            editor.state.selection.main.to,
          )
        : editor.state.sliceDoc()
    }
    const setEditorContent = (code, useSelected) => {
      if (useSelected === undefined) {
        useSelected = existedEditorSelection()
      }
      if (useSelected) {
        editor.dispatch({
          changes: {
            from: editor.state.selection.main.from,
            to: editor.state.selection.main.to,
            insert: code,
          },
          selection: EditorSelection.cursor(
            editor.state.selection.main.from + code.length,
          ),
          scrollIntoView: true,
        })
      } else {
        editor.dispatch({
          changes: {
            from: 0,
            to: editor.state.doc.length,
            insert: code,
          },
          scrollIntoView: true,
        })
      }
      editor.focus()
    }
    let lastSedCode
    const executeSed = async () => {
      if (readonly) {
        return
      }
      let sed = (
        await this.shell.promptInput('SED', lastSedCode ?? '-n p')
      )?.trim()
      if (!sed) {
        return
      }
      lastSedCode = sed
      let fn_gnu_sed = await this.shell.utils.loadSed()
      const selected = existedEditorSelection()
      const content = getEditorContent(selected)
      const editedContent = fn_gnu_sed(content, sed).replace(/\n$/, '')
      setEditorContent(editedContent, selected)
    }
    const canOpen = !!item.opener
    let format, editor, formatMenu
    view.menus = {
      新建:
        !readonly && item.path && item.provider
          ? { id: 'new doc', action: newDoc, key: 'M-C-N', diffing: false }
          : undefined,
      SED:
        !readonly && item.path && item.provider
          ? {
              id: 'execute sed',
              action: executeSed,
              hidden: true,
              key: 'M-C-;',
            }
          : undefined,
      'save doc': readonly ? undefined : saveMenu,
      [acceptMenu.id]: acceptMenu,
      [discardMenu.id]: discardMenu,
      [diffMenu.id]: diffMenu,
      预览:
        !readonly && canOpen
          ? {
              id: 'preview doc',
              key: 'M-S-O',
              action: async () => {
                if (!readonly) {
                  await save()
                }
                this.shell.openApp(item.opener, {
                  item,
                  readonly,
                  reload: true,
                })
              },
            }
          : undefined,
    }
    view.classList.add('txt-editor')
    if (readonly) {
      view.classList.add('readonly')
    }
    const mimeType = await this.utils.getMimeType(item.relativePath)
    const fileLang = mimeType ? mimeType.split('/').pop() : 'txt'
    const {
      EditorView,
      lineNumbers,
      highlightActiveLineGutter,
      highlightSpecialChars,
      drawSelection,
      dropCursor,
      rectangularSelection,
      crosshairCursor,
      highlightActiveLine,
      keymap,
    } = await import('@codemirror/view')
    const { EditorSelection, EditorState, Compartment } = await import(
      '@codemirror/state'
    )
    const {
      openSearchPanel,
      closeSearchPanel,
      highlightSelectionMatches,
      searchKeymap,
    } = await import('@codemirror/search')
    const { history, defaultKeymap, historyKeymap } = await import(
      '@codemirror/commands'
    )
    const {
      foldGutter,
      indentOnInput,
      syntaxHighlighting,
      defaultHighlightStyle,
      bracketMatching,
      foldKeymap,
    } = await import('@codemirror/language')
    const {
      closeBrackets,
      autocompletion,
      closeBracketsKeymap,
      completionKeymap,
    } = await import('@codemirror/autocomplete')

    let extensions = await getLangExtensions(fileLang, { utils: this.utils })
    let [lsp, lspkeymaps, openLspClient, closeLspClient] = await getLsp(
      item.path,
      fileLang,
      item.provider,
      {
        utils: this.utils,
        shell: this.shell,
        item,
        config: this.config.txtEditor,
      },
    )
    const addKeymap = []

    if (!readonly && getFileFormatter[fileLang]) {
      const formatCode = await getFileFormatter[fileLang](fileLang)
      format = async () => {
        if (formatMenu.enabled) {
          return
        }
        formatMenu.enabled = true
        await new Promise((r) => setTimeout(r, 0))
        const txt = editor.state.doc.toString()
        const pos = editor.state.selection.main.from
        let ntxt, npos
        try {
          ;[ntxt, npos] = await formatCode(txt, pos)
        } catch (e) {
          if (e.constructor?.name === 'SyntaxError') {
            console.log(e.message)
            this.shell.alertMessage(e.message)
          }
          formatMenu.enabled = false
          return
        }
        editor.dispatch({
          changes: {
            from: 0,
            to: editor.state.doc.length,
            insert: ntxt,
          },
          selection: {
            anchor: npos,
          },
          scrollIntoView: true,
        })
        setTimeout(() => {
          editor.dispatch({
            selection: {
              anchor: npos,
            },
          })
          editor.focus()
          formatMenu.enabled = false
        }, 0)
      }
      addKeymap.push([{ key: 'Shift-Mod-f', run: format }])
      formatMenu = this.utils.wrapChangableObject({
        id: 'format doc',
        action: format,
        key: 'M-S-F',
      })
    }
    let formattedPasteMenu
    const formattedPaste = !(globalThis.navigator?.clipboard && !readonly)
      ? undefined
      : (async () => {
          try {
            if (formattedPasteMenu.enabled) {
              return
            }
            formattedPasteMenu.enabled = true
            let text = await navigator.clipboard.readText()
            if (text.startsWith('{')) {
              const obj = JSON.parse(text)

              if (obj.modifiedFiles ?? obj.files) {
                const isProjectPromptFile = async () => {
                  const filename = await view.aiAgent.getName()
                  return (
                    filename.endsWith('.pdesc') || filename.includes('.pdesc.')
                  )
                }
                if (
                  (obj.modifiedFiles ?? obj.files)?.length > 0 &&
                  (await isProjectPromptFile())
                ) {
                  await view.aiAgent.backupProject?.(true)
                }
                for (const {
                  relativePath,
                  content,
                  contentOrDiff,
                  isDiff,
                } of obj.modifiedFiles ?? obj.files ?? []) {
                  await view.aiAgent.fs.write(
                    relativePath,
                    contentOrDiff ?? content,
                    isDiff,
                  )
                }
                return
              }
              text =
                obj.fileContent ??
                obj.sourceCode ??
                obj.html?.content ??
                obj.html ??
                text
              return setEditorContent(text, existedEditorSelection())
            }
          } catch (error) {
            throw error
          } finally {
            formattedPasteMenu.enabled = undefined
          }
        }).alert('粘贴失败')
    if (formattedPaste) {
      formattedPasteMenu = this.utils.wrapChangableObject({
        id: 'smart paste doc',
        name: '智能粘贴',
        action: formattedPaste,
        hidden: true,
        classes: 'compact',
      })
    }
    let extractHtmlMenu
    const extractHtmlContent =
      item.dataType !== 'html'
        ? undefined
        : (async () => {
            try {
              if (extractHtmlMenu.enabled) {
                return
              }
              extractHtmlMenu.enabled = true
              let text = getEditorContent()

              const { htmlExtract } = await import('./utils/htmlExtract.js')
              const styleFile = await item.find(`${item.name}.css`)
              const scriptFile = await item.find(`${item.name}.js`)
              const { html, style, script } = htmlExtract(text, {
                styleFile: `./${styleFile.filename}`,
                scriptFile: `./${scriptFile.filename}`,
              })
              for (const [file, content] of [
                [styleFile, style],
                [scriptFile, script],
              ]) {
                if (!content) {
                  continue
                }
                await file.write(content)
              }
              return setEditorContent(html, false)
            } catch (error) {
              throw error
            } finally {
              extractHtmlMenu.enabled = undefined
            }
          }).alert('分离失败')
    if (extractHtmlContent) {
      extractHtmlMenu = this.utils.wrapChangableObject({
        id: 'extract html content of doc',
        name: 'HTML分离',
        action: extractHtmlContent,
        classes: 'compact',
      })
    }
    let smartCopyMenu
    let smartCopy
    if (item.dataType === 'html') {
      smartCopy = (async () => {
        try {
          if (smartCopyMenu.enabled) {
            return
          }
          smartCopyMenu.enabled = true
          let text = getEditorContent()
          const { htmlRollup } = await import('./utils/htmlRollup.js')
          text = await htmlRollup(text, async (url) => {
            if (url && url.match(/^(\.)/)) {
              const resourceFile = await item.find(url)
              if (await resourceFile.exists()) {
                return new TextDecoder().decode(await resourceFile.read())
              }
            }
          })
          navigator.clipboard.writeText(text)
        } catch (error) {
          throw error
        } finally {
          smartCopyMenu.enabled = undefined
        }
      }).alert('拷贝失败')
    }
    if (smartCopy) {
      smartCopyMenu = this.utils.wrapChangableObject({
        id: 'smart copy',
        name: '智能拷贝',
        action: smartCopy,
        classes: 'compact',
      })
    }
    const toggleSearch = (opts) => {
      if (!editor) {
        return
      }
      const forceToggle = opts?.trigger !== 'key'
      searchItem.notified = forceToggle
        ? !searchItem.notified
        : !editor.dom
            .querySelector('.cm-search')
            ?.contains(document.activeElement)
      if (searchItem.notified) {
        openSearchPanel(editor)
      } else {
        closeSearchPanel(editor)
      }
    }
    addKeymap.push([{ key: 'Mod-f', run: toggleSearch }])
    if (!readonly) {
      addKeymap.push([
        {
          key: 'Shift-Mod-s',
          run: save,
        },
      ])
    }
    const nonop = () => true
    const disabledKeymaps = [
      {
        key: 'Mod-f',
        run: nonop,
      },
      // {
      //   key: 'Mod-/',
      //   run: nonop,
      // },
    ]

    const editorView = document.createElement('div')
    const content = new TextDecoder().decode(await item.read({ nocache: true }))
    lastSavedContent = content
    const basicKeymaps = [
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
    ]
    const keymaps = [
      ...disabledKeymaps,
      ...basicKeymaps,
      // ...lintKeymap,
      ...addKeymap,
    ]
    const getFilePathExtensions = async (fileLang) => {
      let parseFilePathFromLink
      switch (fileLang) {
        case 'javascript':
        case 'typescript':
        case 'html':
          try {
            parseFilePathFromLink = (link) => Function(`return (${link})`)()
          } catch {}
          break
        default:
          break
      }
      if (!parseFilePathFromLink) {
        return []
      }
      const openFileLink = async (link) => {
        let name
        try {
          name = parseFilePathFromLink(link, fileLang)
        } catch (error) {
          return
        }
        const provider = this.shell.getProvider(item.provider)
        const path = await import('../thirds/path.js')
        name = path.normalize(
          path.resolve(path.dirname(item.relativePath), name),
        )
        const filePath = path.join(provider.root, name)

        let newItem = await provider.loadItem({
          relativePath: name,
          type: 'file',
        })
        if (!(await newItem.exists())) {
          const res = await this.shell.promptConfirm(
            `创建 ${newItem.relativePath} [${newItem.provider}]?`,
          )
          if (!res) {
            return
          }
          await newItem.write([])
        }

        this.shell.openApp(newItem.editor, {
          item: newItem,
          readonly: this.readonly,
        })
      }
      const { filePathHighlight } = await import(
        './txteditor/filePathHighlight.js'
      )
      return filePathHighlight(openFileLink)
    }

    const filepathExtensions = await getFilePathExtensions(fileLang)
    const almostAllExts = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      bracketMatching(),
      closeBrackets(),
      autocompletion(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      EditorView.lineWrapping,
      ...extensions,
      filepathExtensions,
    ].filter((i) => i)
    const allexts = [
      ...almostAllExts,
      keymap.of(keymaps),
      lsp,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) {
          return
        }
        for (let tr of update.transactions) {
          if (tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
            saveMenu.notified = update.state.doc.toString() !== lastSavedContent
            return
          }
        }
        if (!saveMenu.notified) {
          saveMenu.notified = true
        }
      }),
    ].filter((i) => i)
    setTimeout(() => {
      editor = new EditorView({
        doc: content,
        extensions: allexts,
        parent: editorView,
      })
      editor.focus()
    }, 0)
    let mergeView
    const basicExts = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      bracketMatching(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
    ]
    const diffDocs = async (docA, docB) => {
      updateMenuForDiff(true)
      view.classList.add('double-wide-window')
      const { MergeView } = await import('@codemirror/merge')
      const extensions = [...almostAllExts, keymap.of(basicKeymaps)]
      mergeView = new MergeView({
        a: {
          doc: docA,
          extensions,
        },
        b: {
          doc: docB,
          extensions,
        },
        parent: editorView,
      })
      acceptMenu.hidden = undefined
      discardMenu.hidden = undefined
    }

    if (commitMenu) {
      view.menus[commitMenu.id] = commitMenu
    }
    if (checkoutMenu) {
      view.menus[checkoutMenu.id] = checkoutMenu
    }
    if (formatMenu) {
      view.menus['格式化'] = formatMenu
    }
    if (formattedPasteMenu) {
      view.menus[formattedPasteMenu.id] = formattedPasteMenu
    }
    if (extractHtmlMenu) {
      view.menus[extractHtmlMenu.id] = extractHtmlMenu
    }
    if (smartCopyMenu) {
      view.menus[smartCopyMenu.id] = smartCopyMenu
    }
    const searchItem = this.utils.wrapChangableObject({
      id: 'search in doc',
      name: '查找',
      key: 'M-F',
      notified: false,
      action: toggleSearch,
    })
    view.menus['查找'] = searchItem
    view.appendChild(editorView)
    editorView.classList.add('editor')
    if (fileLang === 'javascript') {
      const logEditorView = document.createElement('div')
      logEditorView.classList.add('log-editor')
      logEditorView.classList.add('hidden')
      view.appendChild(logEditorView)
      const logEditor = new EditorView({
        doc: '',
        extensions: [
          ...basicExts,
          new Compartment().of(EditorState.readOnly.of(true)),
        ],
        parent: logEditorView,
      })
      const clearContent = () => {
        const docLength = logEditor.state.doc.length
        logEditor.dispatch({
          changes: {
            from: 0,
            to: docLength,
            insert: '',
          },
          selection: { anchor: 0 },
        })
      }
      const writeLine = (line) => {
        const docLength = logEditor.state.doc.length
        const textToInsert = (docLength > 0 ? '\n' : '') + line
        logEditor.dispatch({
          changes: {
            from: docLength,
            insert: textToInsert,
          },
          selection: { anchor: docLength + textToInsert.length },
          scrollIntoView: true,
        })
      }
      const executionItem = this.utils.wrapChangableObject({
        id: 'execute js selection/file',
        name: '执行',
        // key: 'M-S-ENTER',
        notified: false,
        action: async () => {
          if (executionItem.enabled) {
            try {
              executionItem.enabled.abort()
            } catch (error) {}
            executionItem.enabled = undefined
            return
          }
          try {
            clearContent()
            logEditorView.classList.remove('hidden')
            executionItem.enabled = new AbortController()
            const { executeJs } = await import('./txteditor/executeJs.js')
            const content = getEditorContent()
            await executeJs(content, writeLine, executionItem.enabled.signal)
          } catch (error) {
          } finally {
            executionItem.enabled = undefined
          }
        },
      })
      view.menus[executionItem.id] = executionItem
    }

    const CMD_GROUP = this.id

    const cmds = [...keymaps, ...(lspkeymaps ?? [])]
      .filter((m) => m.run?.name && m.run?.name != 'nonop')
      .map((m) => ({
        id: m.run.name,
        action: () => m.run(editor),
        group: CMD_GROUP,
        desc: `${m.key ? `[${m.key}]` : ''}${this.name ?? this.id}`,
      }))
    view.apis = {
      focus: () => {
        editor?.focus()
      },
      tryReload: async () => {
        if (lastSavedContent !== editor.state.doc.toString()) {
          return
        }
        await view.apis.reload()
        return true
      },
      reload: async () => {
        const content = new TextDecoder().decode(
          await item.read({ nocache: true }),
        )
        lastSavedContent = content
        setEditorContent(content, false)
        saveMenu.notified = false
      },
      onhide: () => {
        this.shell.palette?.unregisterGroup(CMD_GROUP)
        closeLspClient?.()
      },
      onshow: () => {
        for (const cmd of cmds) {
          this.shell.palette?.register(cmd)
        }
        openLspClient?.()
      },
      onclose: () => {
        editor.destroy()
        closeLspClient?.()
      },
    }
    view.aiAgent = {
      getAll: () => getEditorContent(false),
      getSelection: () => getEditorContent(true),
      setAll: (content) => setEditorContent(content, false),
      setSelection: (content) => setEditorContent(content, true),
    }
    return view
  }
}

export default TxtEditor
