import utils from './utils.js'
const transformers = [
  { name: 'mermaid', selector: '.mermaid' },
  { name: 'script', selector: '.script' },
]
const getTransformer = (block) =>
  transformers.find(({ selector }) => block.matches(selector))
const transformBlocks = async ({ reload }) => {
  const blocks = document.querySelectorAll('body.uninit > pre> code')
  const state = utils.wrapChangableObject({})
  const context = {
    utils,
    state,
    docPath: await $file.path(),
    fs: $fs,
    env: await $config.envName(),
  }
  const ends = []
  const tasks = []
  for (const block of blocks) {
    const transformer = getTransformer(block)
    if (!transformer) {
      continue
    }
    if (transformer.instance === undefined) {
      try {
        const Transformer = (
          await import(`./transformers/${transformer.name}.js`)
        ).default
        transformer.instance = new Transformer(context)
        if (transformer.instance.css) {
          let css = document.createElement('link')
          css.rel = 'stylesheet'
          css.href = `./transformers/${transformer.name}.css`
          document.head.appendChild(css)
        }
        if (transformer.instance.begin) {
          await transformer.instance.begin()
        }
        if (transformer.instance.end) {
          ends.push(transformer.instance)
        }
      } catch (error) {
        transformer.instance = false
      }
    }
    if (!transformer.instance) {
      continue
    }
    tasks.push([block, transformer.instance])
  }
  await new Promise((resolve) => setTimeout(resolve, 0))
  for (const [block, transformer] of tasks) {
    try {
      const view = await transformer.transform({ block })
      if (view) {
        block.parentElement.after(view)
        block.parentElement.classList.add('hidden')
      }
    } catch (error) {}
  }
  await new Promise((resolve) => setTimeout(resolve, 0))
  const AUTO_RELOAD_KEY = 'mdViewer::autoreload'
  let autoReload = localStorage.getItem(AUTO_RELOAD_KEY) === 'true'
  const [autoReloadMenu, reloadMenu] = await $registerMenus(
    {
      id: 'auto_reload',
      name: '自动',
      enabled: autoReload,
      execute: () => {
        autoReload = !autoReload
        autoReloadMenu.enabled = autoReload
        if (autoReload) {
          localStorage.setItem(AUTO_RELOAD_KEY, 'true')
        } else {
          localStorage.removeItem(AUTO_RELOAD_KEY)
        }
      },
    },
    {
      id: 'reload',
      name: '刷新',
      api: true,
      execute: reload,
    },
  )

  window.$file.onchange(() => {
    if (autoReload) {
      reload()
      return
    }
    reloadMenu.enabled = true
  })
  const menuObjs = []
  for (const transformer of ends) {
    try {
      menuObjs.push((await transformer.end())?.menus)
    } catch (error) {}
  }
  const menuObj = Object.assign({}, ...menuObjs)
  const menus = Object.entries(menuObj).map(([id, obj]) => {
    obj.id = obj.id ?? id
    obj.name = obj.name ?? obj.id
    return obj
  })
  if (menus.length) {
    $registerMenus(...menus)
  }
  document.body.classList.remove('uninit')
  const hljsSelector = 'pre:not(.hidden) code:not(.hidden, .txt)'
  if (document.querySelector(hljsSelector)) {
    const hljs = await utils.loadLibrary(
      'hljs',
      '/cdn/cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/highlight.min.js',
      (hljs) => {
        hljs.configure({ cssSelector: hljsSelector })
        hljs.highlightAll()
      },
    )
    utils.loadStyle(
      '/cdn/cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/styles/base16/github.min.css',
    )
  }
  {
    const katex = await utils.loadLibrary(
      'katex',
      '/cdn/cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js',
    )
    const renderMathInElement = await utils.loadLibrary(
      'renderMathInElement',
      '/cdn/cdn.jsdelivr.net/npm/katex@0.16.22/dist/contrib/auto-render.min.js',
    )
    renderMathInElement(document.body, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true },
      ],
      throwOnError: false,
      ignoredTags: [
        'script',
        'noscript',
        'style',
        'textarea',
        'pre',
        'code',
        'option',
        'del',
      ],
    })
    utils.loadStyle(
      '/cdn/cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css',
    )
  }
}

export { transformBlocks }
