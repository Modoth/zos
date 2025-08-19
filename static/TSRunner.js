/**
 * TSRunner v4.4 (Full Sourcemap, TSX & Bare Import Support)
 * A robust framework for in-browser TypeScript/TSX that provides a full debugging experience.
 * It only loads esbuild when needed, generates inline sourcemaps, and ignores bare module imports.
 */
class TSRunner {
  constructor(options = {}) {
    this.config = {
      selector: 'script[type="text/typescript"], script[type="text/tsx"]',
      esbuildScriptUrl: '/cdn/unpkg.com/esbuild-wasm@0.25.9/lib/browser.min.js',
      esbuildWasmUrl: '/cdn/unpkg.com/esbuild-wasm@0.25.9/esbuild.wasm',
      sourcemap: true,
      ...options,
    }
    this.fetchCache = new Map()
    this._esbuildInitPromise = null
  }

  _initializeEsbuild() {
    if (this._esbuildInitPromise) return this._esbuildInitPromise
    this._esbuildInitPromise = (async () => {
      console.log(
        'TSRunner: esbuild required, starting download and initialization...',
      )
      if (!window.esbuild) await this._loadScript(this.config.esbuildScriptUrl)
      await window.esbuild.initialize({ wasmURL: this.config.esbuildWasmUrl })
      console.log('TSRunner: esbuild-wasm initialized successfully.')
    })()
    return this._esbuildInitPromise
  }

  _loadScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = url
      script.onload = () => resolve()
      script.onerror = () => reject(new Error(`Failed to load script: ${url}`))
      document.head.appendChild(script)
    })
  }

  async run() {
    console.log(`TSRunner: Scanning for TypeScript/TSX scripts...`)
    const scripts = document.querySelectorAll(this.config.selector)
    if (scripts.length === 0) {
      console.log(
        'TSRunner: No TypeScript/TSX scripts found. Framework is idle.',
      )
      return
    }
    console.log(
      `TSRunner: Found ${scripts.length} script(s). Initializing esbuild...`,
    )
    try {
      await this._initializeEsbuild()
    } catch (err) {
      this._displayError(err)
      return
    }
    for (const script of scripts) {
      try {
        const source = script.textContent || ''
        const isTsx = script.type.includes('tsx')
        const defaultEntryPath = isTsx
          ? 'inline-script.tsx'
          : 'inline-script.ts'
        const entryPath = script.src || defaultEntryPath

        const bundledCode = await this._bundle(entryPath, source)
        this._executeModule(bundledCode)
      } catch (error) {
        this._displayError(error)
      }
    }
  }

  async _bundle(entryPath, source = '') {
    const self = this
    try {
      const getLoaderForPath = (path) => (path.endsWith('.tsx') ? 'tsx' : 'ts')

      const buildOptions = {
        entryPoints: [entryPath],
        bundle: true,
        write: false,
        format: 'esm',
        target: 'esnext',
        loader: { '.ts': 'ts', '.tsx': 'tsx' },
        plugins: [
          {
            name: 'fetch-plugin',
            setup(build) {
              // Handle the virtual entry point for the inline script
              build.onResolve(
                { filter: /^inline-script\.(ts|tsx)$/ },
                (args) => ({ path: args.path, namespace: 'inline-script' }),
              )

              // --- MODIFIED: IGNORE BARE IMPORTS ---
              // This resolver handles bare module specifiers (e.g., 'react', 'lit', '@scope/pkg').
              // It marks them as 'external' so esbuild doesn't try to bundle them.
              // The browser can then resolve them using an import map.
              // The filter matches any import path that does NOT start with '.', '/', or 'http'.
              build.onResolve(
                { filter: /^[^./]|^\.[^./]|^\.\.[^/]/ },
                (args) => {
                  console.log(
                    `TSRunner: Ignoring bare import '${args.path}', marking as external.`,
                  )
                  if (args.kind === 'entry-point') {
                    return {
                      path: new URL(
                        args.path,
                        args.importer || window.location.href,
                      ).href,
                      namespace: 'http-url',
                    }
                  }
                  return { path: args.path, external: true }
                },
              )

              // Handle relative paths and full URLs that need to be fetched
              build.onResolve({ filter: /.(ts|tsx)$/ }, async (args) => ({
                path: new URL(args.path, args.importer || window.location.href)
                  .href,
                namespace: 'http-url',
              }))

              // Loader for the inline script content
              build.onLoad(
                { filter: /.*/, namespace: 'inline-script' },
                (args) => ({
                  contents: source,
                  loader: getLoaderForPath(args.path),
                }),
              )

              // Loader for fetched URL content
              build.onLoad(
                { filter: /.*/, namespace: 'http-url' },
                async (args) => {
                  const loader = getLoaderForPath(args.path)
                  if (self.fetchCache.has(args.path)) {
                    return { contents: self.fetchCache.get(args.path), loader }
                  }
                  const res = await fetch(args.path)
                  if (!res.ok)
                    throw new Error(
                      `Could not fetch ${args.path}: ${res.status}`,
                    )
                  const contents = await res.text()
                  self.fetchCache.set(args.path, contents)
                  return { contents, loader }
                },
              )
            },
          },
        ],
      }

      if (this.config.sourcemap) {
        buildOptions.sourcemap = 'inline'
      }

      const result = await window.esbuild.build(buildOptions)
      return result.outputFiles[0].text
    } catch (error) {
      throw error
    }
  }

  _executeModule(code) {
    const blob = new Blob([code], { type: 'application/javascript' })
    const url = URL.createObjectURL(blob)
    const script = document.createElement('script')
    script.type = 'module'
    script.src = url
    document.head.appendChild(script)
    script.onload = () => URL.revokeObjectURL(url)
  }

  _displayError(error, context = {}) {
    const message =
      `TSRunner Error: ${error.message}\n` +
      (context.source ? `Source: ${context.source}\n` : '')
    console.error(message, error)
    let errorBox = document.getElementById('ts-runner-error-box')
    if (!errorBox) {
      errorBox = document.createElement('div')
      errorBox.id = 'ts-runner-error-box'
      errorBox.style.cssText = `position: fixed; top: 0; left: 0; right: 0; background: #ffcccc; border-bottom: 2px solid #cc0000; color: #333; padding: 15px 20px; font-family: monospace; font-size: 14px; z-index: 99999; max-height: 50vh; overflow: auto;`
      document.body.appendChild(errorBox)
    }
    const errorContent = document.createElement('pre')
    errorContent.style.cssText = 'margin: 0; white-space: pre-wrap;'
    errorContent.textContent = message
    errorBox.appendChild(errorContent)
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new TSRunner().run()
})
