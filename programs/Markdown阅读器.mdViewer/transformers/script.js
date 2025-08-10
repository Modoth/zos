const supportLangs = new Map(
  ['mathematica', 'rust'].filter((i) => i).map((i) => [i]),
)
const alias = new Map(
  [
    ['rust', 'rs'],
    ['mathematica', 'wl', 'wolfram'],
  ].flatMap(([l, ...alias]) => alias.map((a) => [a, l])),
)

class DefaultExecuter {
  async execute(code, context) {
    return { err: 'Not implemented.', output: undefined, stdout: [] }
  }
}

const getExecutor = async (lang) => {
  if (supportLangs.get(lang) === undefined) {
    try {
      supportLangs.set(lang, (await import(`./langs/${lang}.js`)).default)
    } catch (e) {
      console.log(e)
      supportLangs.set(lang, null)
    }
  }
  return supportLangs.get(lang)
}

const getScriptId = (script) => {
  return [
    script.length,
    script.slice(0, 3),
    script.slice(script.length / 2, script.length / 2 + 3).slice(0, 3),
    script.slice(-4, -1),
  ].join('_')
}

const getCachedXPath = (element) => {
  if (!element.__xpath) {
    element.__xpath = getXPath(element)
  }
  // console.log(element.__xpath)
  return element.__xpath
}

const getXPath = (element) => {
  if (element.id) {
    return `//*[@id='${element.id}']`
  }

  let xpath = ''
  let currentElement = element

  while (currentElement !== document.documentElement) {
    let tagName = currentElement.tagName.toLowerCase()
    let index = 1
    let siblings = currentElement.parentNode.children

    for (let sibling of siblings) {
      if (sibling === currentElement) {
        break
      }
      if (sibling.tagName.toLowerCase() === tagName) {
        index++
      }
    }

    xpath = `/${tagName}[${index}]${xpath}`
    currentElement = currentElement.parentNode
  }

  return xpath
}

class ScriptTransformer {
  constructor(context) {
    this.context = context
    this.css = true
  }
  async transform({ block }) {
    let lang = block.className
      .match(/(?<=(\s|^))lang:(?<lang>.*?)(?=(\s|$))/)
      ?.groups?.lang?.toLowerCase()
    if (!lang) {
      lang = block.className
        .split(' ')
        .filter((i) => i)
        .shift()
      if (lang === 'script') {
        return
      }
    }

    const pre = document.createElement('pre')
    if (block.classList.contains('keep-code')) {
      pre.classList.add('keep-code')
    }
    const code = document.createElement('code')
    code.classList.add(lang)

    code.innerHTML = block.innerHTML
    code.contentEditable = true
    pre.appendChild(code)
    const Executer = await getExecutor(lang)
    if (!Executer) {
      return pre
    }
    const executer = new Executer()
    pre.classList.add('terminal-btn-container')
    const runBtn = document.createElement('div')
    runBtn.classList.add('terminal-btn-run')
    const runRes = document.createElement('code')
    runRes.classList.add('terminal-btn-result')
    runRes.classList.add('txt')
    pre.appendChild(runBtn)
    pre.appendChild(runRes)
    const executingSession = this.context.docPath
    const cacheFile = `'/.cache${this.context.docPath}/${getCachedXPath(block).replaceAll('/', '_')}`

    let script = code.innerText
    let scriptId = getScriptId(script)
    const updateResult = (res) => {
      if (executer.render) {
        runRes.appendChild(executer.render(res))
      } else {
        runRes.innerText = res
      }
      pre.classList.add('executed')
    }
    const loadResultFromCache = async () => {
      try {
        const buffer = await this.context.fs.read(cacheFile)
        const cache = JSON.parse(new TextDecoder().decode(buffer))
        if (cache.scriptId === scriptId) {
          updateResult(cache.res)
        }
      } catch (error) {}
    }
    const execute = async () => {
      if (runBtn.classList.contains('executing')) {
        return
      }
      try {
        code.contentEditable = false
        runBtn.classList.add('executing')
        runRes.innerHTML = ''
        script = code.innerText
        scriptId = getScriptId(script)
        const res = await executer.execute(script, {
          executingSession,
          utils: this.context.utils,
          env: this.context.env,
        })
        updateResult(res)
        await this.context.fs.write(
          cacheFile,
          JSON.stringify({ scriptId, res }),
        )
      } catch (e) {
        console.log(e)
      }
      runBtn.classList.remove('executing')
      code.contentEditable = true
    }
    runBtn.onclick = execute
    pre.addEventListener('keydown', (ev) => {
      if (ev.shiftKey && ev.key === 'Enter') {
        ev.stopPropagation()
        ev.preventDefault()
        execute()
      }
    })
    loadResultFromCache()
    return pre
  }

  async end() {
    const KEEP_CODE_KEY = 'mdViewer::keep-code'
    const enabled = localStorage?.getItem(KEEP_CODE_KEY) === 'true'
    if (enabled) {
      document.body.classList.add('keep-code')
    }
    return {
      menus: {
        toggleScript: {
          name: '源码',
          enabled,
          execute: ({ menu }) => {
            document.body.classList.toggle('keep-code')
            menu.enabled = document.body.classList.contains('keep-code')
            if (menu.enabled) {
              localStorage?.setItem?.(KEEP_CODE_KEY, 'true')
            } else {
              localStorage?.removeItem?.(KEEP_CODE_KEY)
            }
          },
        },
      },
    }
  }
}

export default ScriptTransformer
