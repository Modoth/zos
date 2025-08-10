import i18n from './i18n.js'
import Parser from './interpreter/Parser.js'
import ACInterpreter from './interpreter/interpreter.js'
document.addEventListener('DOMContentLoaded', () => {
  // Language definition for highlighting and autocomplete
  const acLanguage = {
    keywords: [
      'struct',
      'int',
      'void',
      'if',
      'else',
      'for',
      'while',
      'return',
      'break',
      'continue',
      'sizeof',
      'typedef',
    ],
    builtins: ['malloc', 'free', 'getInt', 'putInt', 'sleep', 'exit'],
    tokenRegex: new RegExp(
      [
        String.raw`(\/\*[\s\S]*?\*\/)`, // 1: multi-line comment
        String.raw`(//[^\n]*\n?)`, // 2: single-line comment
        String.raw`\b(${['struct', 'int', 'void', 'if', 'else', 'for', 'while', 'return', 'break', 'continue', 'sizeof', 'typedef'].join('|')})\b`, // 3: keywords
        String.raw`\b(${['malloc', 'free', 'getInt', 'putInt', 'sleep', 'exit'].join('|')})\b`, // 4: built-ins
        String.raw`\b([a-zA-Z_]\w*)\b`, // 5: identifiers
        String.raw`\b\d+\b`, // 6: numbers
        String.raw`(->|<<|>>|\+\+|--|==|!=|<=|>=|&&|\|\||[=+\-\*\/%&|^~<>(){}\[\];.,!])`, // 7: operators and punctuation
        String.raw`(\s+)`, // 8: whitespace
      ].join('|'),
      'g',
    ),
  }

  const App = {
    elements: {
      ideLayout: document.getElementById('ide-layout'),
      sidebar: document.getElementById('sidebar'),
      editorPanel: document.getElementById('editor-panel'),
      sourceEditor: document.getElementById('source-editor'),
      highlightingArea: document.getElementById('highlighting-area'),
      highlightingContent: document.getElementById('highlighting-content'),
      autocompletePopup: document.getElementById('autocomplete-popup'),
      editorGutter: document.getElementById('editor-gutter'),
      dataEditor: document.getElementById('data-editor'),
      expectEditor: document.getElementById('expect-editor'),
      outputConsole: document.getElementById('output-console'),
      variableView: document.getElementById('variable-view'),
      statisticsPanel: document.getElementById('statistics-panel'),
      memorySizeInput: document.getElementById('memory-size'),
      stackSizeInput: document.getElementById('stack-size'),
      userMemoryViewsContainer: document.getElementById(
        'user-memory-views-container',
      ),
      memoryViewsArea: document.getElementById('memory-views-area'),
      pauseResumeBtn: document.getElementById('pause-resume-btn'),
      stopBtn: document.getElementById('stop-btn'),
      stepOverBtn: document.getElementById('step-over-btn'),
      stepIntoBtn: document.getElementById('step-into-btn'),
      stepOutBtn: document.getElementById('step-out-btn'),
      addViewBtn: document.getElementById('add-view-btn'),
      addViewModal: document.getElementById('add-view-modal'),
      closeModalBtn: document.querySelector('#add-view-modal .close-button'),
      addViewForm: document.getElementById('add-view-form'),
    },

    state: {
      filePath: '',
      isDirty: false,
      isRunning: false,
      isPaused: false,
      isDebuggerPaused: false,
      shouldStop: false,
      interpreter: null,
      views: [],
      nextViewId: 0,
      breakpoints: new Set(),
      activeLine: null,
      debuggerPromise: null,
      debuggerResolve: null,
      debuggerPanel: null,
      ast: null,
      isBuilt: false,
      autocomplete: {
        active: false,
        index: 0,
        options: [],
        word: '',
        position: { top: 0, left: 0 },
      },
    },

    init() {
      i18n.translatePage()
      this.state.debuggerPanel = new DebuggerPanel(
        this,
        this.elements.sidebar,
        this.elements.variableView,
      )
      this.setupDefaultView()
      this.loadInitialFile().then(() => {
        this.updateGutter()
        this.updateHighlighting()
      })
      this.registerMenus()
      this.addEventListeners()
      this.initTabs()
      this.initResizers()
    },

    addEventListeners() {
      this.elements.sourceEditor.addEventListener('input', () => {
        this.state.isDirty = true
        this.state.isBuilt = false // Mark as not built on change
        this.updateGutter()
        this.updateHighlighting()
        this.handleAutocomplete()
      })
      this.elements.sourceEditor.addEventListener('scroll', () => {
        this.syncGutterScroll()
        this.syncHighlightingScroll()
      })
      this.elements.sourceEditor.addEventListener('keydown', (e) =>
        this.handleAutocompleteKeydown(e),
      )
      this.elements.sourceEditor.addEventListener('blur', () =>
        this.hideAutocomplete(),
      )
      this.elements.autocompletePopup.addEventListener('mousedown', (e) =>
        this.handleAutocompleteClick(e),
      )

      this.elements.editorGutter.addEventListener('click', (e) =>
        this.toggleBreakpoint(e),
      )

      this.elements.dataEditor.addEventListener(
        'input',
        () => (this.state.isDirty = true),
      )
      this.elements.expectEditor.addEventListener(
        'input',
        () => (this.state.isDirty = true),
      )
      this.elements.pauseResumeBtn.addEventListener('click', () =>
        this.handlePauseResume(),
      )
      this.elements.stopBtn.addEventListener('click', () =>
        this.stopExecution(),
      )
      this.elements.addViewBtn.addEventListener('click', () =>
        this.showAddViewModal(true),
      )
      this.elements.closeModalBtn.addEventListener('click', () =>
        this.showAddViewModal(false),
      )
      this.elements.addViewForm.addEventListener('submit', (e) =>
        this.addNewView(e),
      )

      this.elements.addViewForm
        .querySelector('select[name="type"]')
        .addEventListener('change', (e) =>
          this.updateAddViewModalForm(e.target.value, this.state.ast),
        )

      this.elements.stepOverBtn.addEventListener('click', () =>
        this.resumeDebugger('step_over'),
      )
      this.elements.stepIntoBtn.addEventListener('click', () =>
        this.resumeDebugger('step_into'),
      )
      this.elements.stepOutBtn.addEventListener('click', () =>
        this.resumeDebugger('step_out'),
      )

      this.elements.memoryViewsArea.addEventListener('click', (e) => {
        const header = e.target.closest('.view-header')
        if (header && !e.target.closest('.view-controls')) {
          const panel = header.closest('.view-panel')
          if (panel) {
            panel.classList.toggle('folded')
            const foldBtn = panel.querySelector('.fold-view-btn')
            if (foldBtn) {
              foldBtn.textContent = panel.classList.contains('folded')
                ? '+'
                : '–'
            }
          }
        }
      })
    },

    initTabs() {
      document.querySelectorAll('.tabs-container').forEach((tabContainer) => {
        const parent = tabContainer.parentElement
        let wrapper = parent.classList.contains('editor-header')
          ? parent.nextElementSibling
          : tabContainer.nextElementSibling

        if (!wrapper || !wrapper.classList.contains('tab-content-wrapper')) {
          console.error('Could not find tab content wrapper for', tabContainer)
          return
        }

        tabContainer.addEventListener('click', (e) => {
          const tabButton = e.target.closest('.tab')
          if (!tabButton) return
          const tabName = tabButton.dataset.tab

          const activeTab = tabContainer.querySelector('.tab.active')
          if (activeTab) activeTab.classList.remove('active')
          tabButton.classList.add('active')

          const activeContent = wrapper.querySelector('.tab-content.active')
          if (activeContent) activeContent.classList.remove('active')

          const newContent = wrapper.querySelector(
            `.tab-content[data-tab-content="${tabName}"]`,
          )
          if (newContent) newContent.classList.add('active')
        })
      })
    },

    initResizers() {
      const verticalResizer = document.getElementById('sidebar-resizer')
      const horizontalResizer = document.getElementById('panel-resizer')
      const sidebar = this.elements.sidebar
      const editorPanel = this.elements.editorPanel

      verticalResizer.addEventListener('mousedown', (e) => {
        e.preventDefault()
        const startX = e.clientX
        const startWidth = sidebar.offsetWidth

        const doDrag = (moveEvent) => {
          const newWidth = startWidth + moveEvent.clientX - startX
          if (newWidth > 150 && newWidth < 800) {
            sidebar.style.flexBasis = `${newWidth}px`
          }
        }

        const stopDrag = () => {
          document.removeEventListener('mousemove', doDrag)
          document.removeEventListener('mouseup', stopDrag)
        }

        document.addEventListener('mousemove', doDrag)
        document.addEventListener('mouseup', stopDrag)
      })

      horizontalResizer.addEventListener('mousedown', (e) => {
        e.preventDefault()
        const startY = e.clientY
        const startHeight = editorPanel.offsetHeight

        const doDrag = (moveEvent) => {
          const mainPanelHeight = editorPanel.parentElement.offsetHeight
          const newHeight = startHeight + moveEvent.clientY - startY
          if (newHeight > 50 && newHeight < mainPanelHeight - 50) {
            const percentage = (newHeight / mainPanelHeight) * 100
            editorPanel.style.flexBasis = `${percentage}%`
          }
        }

        const stopDrag = () => {
          document.removeEventListener('mousemove', doDrag)
          document.removeEventListener('mouseup', stopDrag)
        }

        document.addEventListener('mousemove', doDrag)
        document.addEventListener('mouseup', stopDrag)
      })
    },

    updateGutter() {
      const lineCount = this.elements.sourceEditor.value.split('\n').length
      const gutterContent = document.createElement('div')

      for (let i = 1; i <= lineCount; i++) {
        const lineNumberDiv = document.createElement('div')
        lineNumberDiv.className = 'line-number'
        lineNumberDiv.dataset.line = i
        lineNumberDiv.textContent = i
        if (this.state.breakpoints.has(i)) {
          lineNumberDiv.classList.add('breakpoint')
        }
        if (this.state.activeLine === i) {
          lineNumberDiv.classList.add('current-line')
        }
        gutterContent.appendChild(lineNumberDiv)
      }
      this.elements.editorGutter.innerHTML = ''
      this.elements.editorGutter.appendChild(gutterContent)
      this.syncGutterScroll()
    },

    syncGutterScroll() {
      const gutterContent = this.elements.editorGutter.firstChild
      if (gutterContent) {
        gutterContent.style.transform = `translateY(-${this.elements.sourceEditor.scrollTop}px)`
      }
    },

    updateHighlighting() {
      const text = this.elements.sourceEditor.value
      acLanguage.tokenRegex.lastIndex = 0
      let match
      let html = ''
      let lastIndex = 0
      let isAfterStructKeyword = false

      while ((match = acLanguage.tokenRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
          html += this.escapeHtml(text.substring(lastIndex, match.index))
        }

        const token = match[0]
        const escapedToken = this.escapeHtml(token)
        let className = 'token-error'

        if (match[1] || match[2]) {
          className = 'token-comment'
        } else if (match[3]) {
          className = 'token-keyword'
          isAfterStructKeyword = token === 'struct'
        } else if (match[4]) {
          className = 'token-builtin'
          isAfterStructKeyword = false
        } else if (match[5]) {
          className = isAfterStructKeyword ? 'token-type' : 'token-identifier'
          isAfterStructKeyword = false
        } else if (match[6]) {
          className = 'token-number'
          isAfterStructKeyword = false
        } else if (match[7]) {
          className = 'token-operator'
          isAfterStructKeyword = false
        } else if (match[8]) {
          className = 'token-whitespace'
          isAfterStructKeyword = isAfterStructKeyword && !/\S/.test(token)
        }

        html +=
          className === 'token-whitespace'
            ? token
            : `<span class="${className}">${escapedToken}</span>`
        lastIndex = match.index + token.length
      }

      if (lastIndex < text.length) {
        html += this.escapeHtml(text.substring(lastIndex))
      }

      this.elements.highlightingContent.innerHTML =
        html + (text.endsWith('\n') ? '\n' : '')
    },

    escapeHtml(str) {
      return str.replace(/&/g, '&').replace(/</g, '<')
    },

    syncHighlightingScroll() {
      this.elements.highlightingArea.scrollTop =
        this.elements.sourceEditor.scrollTop
      this.elements.highlightingArea.scrollLeft =
        this.elements.sourceEditor.scrollLeft
    },

    handleAutocomplete() {
      const { selectionStart, value } = this.elements.sourceEditor
      const textBeforeCursor = value.substring(0, selectionStart)
      const match = textBeforeCursor.match(/\w*$/)
      const currentWord = match ? match[0] : ''

      if (currentWord.length === 0) {
        this.hideAutocomplete()
        return
      }

      const suggestions = this.getSuggestionsFor(currentWord)
      if (suggestions.length > 0) {
        const coords = this.getCharacterCoordinates(
          this.elements.sourceEditor,
          selectionStart,
        )
        this.showAutocomplete(suggestions, currentWord, coords)
      } else {
        this.hideAutocomplete()
      }
    },

    getSuggestionsFor(word) {
      const allIdentifiers = new Set([
        ...acLanguage.keywords,
        ...acLanguage.builtins,
        ...(this.elements.sourceEditor.value.match(/\b[a-zA-Z_]\w*\b/g) || []),
      ])

      return [...allIdentifiers]
        .filter(
          (item) =>
            item.toLowerCase().startsWith(word.toLowerCase()) && item !== word,
        )
        .slice(0, 10)
    },

    showAutocomplete(options, word, position) {
      this.state.autocomplete = {
        active: true,
        index: 0,
        options,
        word,
        position,
      }
      const popup = this.elements.autocompletePopup
      popup.innerHTML = options
        .map(
          (opt, i) => `<div class="${i === 0 ? 'selected' : ''}">${opt}</div>`,
        )
        .join('')
      popup.style.display = 'block'
      popup.style.left = `${this.elements.sourceEditor.offsetLeft + position.left - this.elements.sourceEditor.scrollLeft}px`
      popup.style.top = `${this.elements.sourceEditor.offsetTop + position.top + 20 - this.elements.sourceEditor.scrollTop}px`
    },

    hideAutocomplete() {
      this.state.autocomplete.active = false
      this.elements.autocompletePopup.style.display = 'none'
    },

    handleAutocompleteKeydown(e) {
      if (!this.state.autocomplete.active) return
      const { autocomplete } = this.state

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        autocomplete.index =
          (autocomplete.index + 1) % autocomplete.options.length
        this.updateAutocompleteSelection()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        autocomplete.index =
          (autocomplete.index - 1 + autocomplete.options.length) %
          autocomplete.options.length
        this.updateAutocompleteSelection()
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        this.applyAutocomplete()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        this.hideAutocomplete()
      }
    },

    handleAutocompleteClick(e) {
      const target = e.target.closest('div')
      if (!target) return
      const selectedOption = target.textContent
      this.applyAutocomplete(selectedOption)
    },

    applyAutocomplete(option) {
      const { autocomplete } = this.state
      const selected = option || autocomplete.options[autocomplete.index]
      if (!selected) return

      const editor = this.elements.sourceEditor
      const { selectionStart, value } = editor
      const textBefore = value.substring(
        0,
        selectionStart - autocomplete.word.length,
      )
      const textAfter = value.substring(selectionStart)

      editor.value = textBefore + selected + textAfter
      editor.selectionStart = editor.selectionEnd =
        textBefore.length + selected.length

      this.hideAutocomplete()
      editor.focus()
      editor.dispatchEvent(new Event('input', { bubbles: true }))
    },

    updateAutocompleteSelection() {
      const { autocomplete } = this.state
      const popup = this.elements.autocompletePopup
      popup.querySelectorAll('div').forEach((div, i) => {
        div.classList.toggle('selected', i === autocomplete.index)
        if (i === autocomplete.index) {
          div.scrollIntoView({ block: 'nearest' })
        }
      })
    },

    getCharacterCoordinates(element, position) {
      const div = document.createElement('div')
      div.style.position = 'absolute'
      div.style.visibility = 'hidden'
      div.style.height = 'auto'
      div.style.width = 'auto'
      div.style.whiteSpace = 'pre-wrap'
      div.style.font = window.getComputedStyle(element).font
      div.style.padding = window.getComputedStyle(element).padding
      div.textContent = element.value.slice(0, position)
      document.body.appendChild(div)

      const span = document.createElement('span')
      span.textContent = element.value.slice(position) || '.'
      div.appendChild(span)

      const coords = { top: span.offsetTop, left: span.offsetLeft }
      document.body.removeChild(div)
      return coords
    },

    toggleBreakpoint(e) {
      const lineNumberDiv = e.target.closest('.line-number')
      if (!lineNumberDiv) return

      const line = parseInt(lineNumberDiv.dataset.line, 10)
      if (this.state.breakpoints.has(line)) {
        this.state.breakpoints.delete(line)
      } else {
        this.state.breakpoints.add(line)
      }
      this.updateGutter()
    },

    highlightLine(line) {
      this.state.activeLine = line
      const lineHeight = 21 // From CSS
      const editorHeight = this.elements.sourceEditor.clientHeight
      this.elements.sourceEditor.scrollTop = Math.max(
        0,
        line * lineHeight - lineHeight / 2 - editorHeight / 2,
      )
      this.updateGutter()
    },

    clearActiveLineHighlight() {
      this.state.activeLine = null
      this.updateGutter()
    },

    setupDefaultView() {
      const autoViewPanel = document.querySelector('.view-panel.auto-view')
      const defaultView = new AutoGridView(this, autoViewPanel)
      this.state.views.push(defaultView)
    },

    async loadInitialFile() {
      if (globalThis.$file) {
        try {
          this.state.filePath = await $file.path()
          const buffer = await $file.read()
          const content = new TextDecoder().decode(buffer)

          if (content.trim() === '') {
            this.elements.sourceEditor.value = i18n.get('empty-file-template')
            this.elements.dataEditor.value =
              '99 123  1 2 3 4 5  1 2 3 4 5 6 7 999  50 20 90 10 30 70 40'
          } else {
            this.parseFileContent(content)
          }
          this.state.isDirty = false
          return
        } catch (e) {
          this.logError('Failed to load file: ' + e.message)
        }
      }
      this.elements.sourceEditor.value = i18n.get('empty-file-template')
      this.elements.dataEditor.value =
        '99 123  1 2 3 4 5  1 2 3 4 5 6 7 999  50 20 90 10 30 70 40'
    },

    parseFileContent(content) {
      const lines = content.split('\n')
      const dataCommentLines = []
      const dataComment = '//!'
      let i
      for (i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim()
        if (!line) {
          continue
        }
        if (line.startsWith(dataComment)) {
          dataCommentLines.unshift(line.slice(dataComment.length))
          continue
        }
        break
      }
      let loadedData = {}
      try {
        loadedData = JSON.parse(dataCommentLines.join(''))
      } catch (e) {
        this.logError('Failed to parse project config: ' + e.message)
      }
      loadedData.sourceCode = lines.slice(0, i + 1).join('\n')

      this.elements.sourceEditor.value = loadedData.sourceCode
      this.elements.dataEditor.value = loadedData.input || ''
      this.elements.expectEditor.value = loadedData.expect || ''
      this.elements.memorySizeInput.value = loadedData.memorySize || '65536'
      this.elements.stackSizeInput.value = loadedData.stackSize || '8192'
      this.state.breakpoints = new Set(loadedData.breakpoints || [])

      // Clear and recreate user views
      ;[...this.state.views].forEach((view) => {
        if (!view.isDefault) {
          this.removeView(view.id)
        }
      })

      if (loadedData.views && Array.isArray(loadedData.views)) {
        loadedData.views.forEach((viewOptions) => {
          this.createViewFromOptions(viewOptions)
        })
      }
    },

    async registerMenus() {
      await $window.registerMenus(
        ...[
          {
            id: 'build.ac',
            name: i18n.get('build'),
            execute: () => this.buildCode(),
          },
          {
            id: 'interpret.ac',
            name: i18n.get('interpret'),
            execute: () => this.runInterpreter(),
          },
          {
            id: 'run.ac-js',
            name: i18n.get('run-js'),
            execute: () => this.runInterpreter('js'),
          },
          {
            id: 'run.ac-wasm',
            name: i18n.get('run-wasm'),
            execute: () => this.runInterpreter('wasm'),
          },
          globalThis.$file?.write
            ? {
                id: 'save.ac',
                name: i18n.get('save'),
                execute: () => this.saveFile(),
              }
            : undefined,
        ].filter(Boolean),
      )
    },

    resetViews() {
      this.state.views.forEach((view) => view.reset())
    },

    async onMemoryAccess(op) {
      const promises = this.state.views.map((view) => view.onMemoryAccess(op))
      await Promise.all(promises)
    },

    async buildCode() {
      this.log(i18n.get('building-code'))
      this.state.ast = null
      this.state.isBuilt = false
      try {
        const parser = new Parser(this.elements.sourceEditor.value)
        this.state.ast = parser.parse()
        this.state.isBuilt = true
        this.logSuccess(i18n.get('build-success'))
        return true
      } catch (e) {
        this.logError(`${i18n.get('build-failed')} ${e.message}`)
        console.error('Build Error:', e)
        return false
      }
    },

    printToConsole(value) {
      const textNode = document.createTextNode(value + ' ')
      this.elements.outputConsole.appendChild(textNode)
      this.elements.outputConsole.scrollTop =
        this.elements.outputConsole.scrollHeight
    },

    async runInterpreter(interpret) {
      if (this.state.isRunning) return
      const startTime = performance.now()

      this.state.isRunning = true
      this.state.isPaused = false
      this.state.isDebuggerPaused = false
      this.state.shouldStop = false
      this.clearActiveLineHighlight()
      this.updateGlobalControls()

      this.clearConsole()
      this.resetViews()
      this.clearStatistics()

      if (!this.state.isBuilt || this.state.isDirty) {
        const buildSuccess = await this.buildCode()
        if (!buildSuccess) {
          this.state.isRunning = false
          this.updateGlobalControls()
          return
        }
      }

      const dataText = this.elements.dataEditor.value
      const inputStream = dataText
        .trim()
        .split(/\s+/)
        .filter((s) => s.length > 0)
        .map((s) => parseInt(s, 10))
        .filter((n) => !isNaN(n))

      const expectText = this.elements.expectEditor.value.trim()
      let expectedOutput = []
      if (expectText) {
        expectedOutput = expectText
          .split(/\s+/)
          .filter((s) => s.length > 0)
          .map((s) => parseInt(s, 10))
          .filter((n) => !isNaN(n))
      }

      const control = {
        shouldPause: () => this.state.isPaused && !this.state.isDebuggerPaused,
        shouldStop: () => this.state.shouldStop,
        onMemoryAccess: this.onMemoryAccess.bind(this),
        onPutInt: this.printToConsole.bind(this),
        isVisualizationActive: () => {
          return this.state.views.some((view) => {
            if (view.config.delay > 0) return true
            if (view.config.breakOnAccess) return true
            if (view.config.watchRead) return true
            if (view.config.watchWrite) return true
            return false
          })
        },
        onDebuggerPause: async (line, env) => {
          this.state.isPaused = true
          this.state.isDebuggerPaused = true
          this.highlightLine(line)
          await this.state.debuggerPanel.update(env)
          this.state.debuggerPanel.show()
          this.updateGlobalControls()
          this.state.debuggerPromise = new Promise((resolve) => {
            this.state.debuggerResolve = resolve
          })
          return this.state.debuggerPromise
        },
      }

      this.log(`${i18n.get('run-output')}:\n`, 'info')
      let result = null
      try {
        const interpreter = new ACInterpreter({
          interpret,
          control,
          memorySize: Number(this.elements.memorySizeInput.value),
          stackSize: Number(this.elements.stackSizeInput.value),
        })
        this.state.interpreter = interpreter
        result = await interpreter.run(
          this.state.ast,
          inputStream,
          this.state.breakpoints,
        )
        if (result.stats) {
          this.displayStatistics(result.stats)
        }
        if (result.success) {
          // The output is now streamed, so we don't print it all at the end.
          this.log(`\n`) // Newline after output
          this.logSuccess(i18n.get('run-result'))
          if (expectedOutput.length > 0) {
            this.compareResults(expectedOutput, result.output)
          }
        } else {
          this.logError(result.error)
        }
      } catch (e) {
        this.logError(e.message)
      } finally {
        this.state.isRunning = false
        this.state.isPaused = false
        this.state.isDebuggerPaused = false
        this.clearActiveLineHighlight()
        this.state.debuggerPanel.hide()
        this.state.debuggerPanel.clear()
        this.updateGlobalControls()
        const endTime = performance.now()
        this.logSuccess(
          i18n.get('execution-time', (endTime - startTime).toFixed(2)),
        )
      }
    },

    compareResults(expected, actual) {
      const isMatch =
        expected.length === actual.length &&
        expected.every((val, index) => val === actual[index])

      if (isMatch) {
        this.logSuccess(i18n.get('result-match'))
      } else {
        this.logError(i18n.get('result-mismatch'))

        const formatArray = (arr, otherArr) => {
          if (arr.length === 0) return '[]'
          let content = '['
          for (let i = 0; i < arr.length; i++) {
            const val = arr[i]
            if (i >= otherArr.length || val !== otherArr[i]) {
              content += `<span class="diff-highlight">${val}</span>`
            } else {
              content += val
            }
            if (i < arr.length - 1) {
              content += ', '
            }
          }
          content += ']'
          return content
        }

        const logHtmlLine = (html, type) => {
          const span = document.createElement('span')
          span.className = type
          span.innerHTML = html
          this.elements.outputConsole.appendChild(span)
          this.elements.outputConsole.appendChild(document.createElement('br'))
        }

        const expectedLine = `${i18n.get('result-expected')}: ${formatArray(expected, actual)}`
        const actualLine = `${i18n.get('result-actual')}: ${formatArray(actual, expected)}`

        logHtmlLine(expectedLine, 'info')
        logHtmlLine(actualLine, 'info')

        if (expected.length !== actual.length) {
          this.log(
            i18n.get('result-length-mismatch', expected.length, actual.length),
            'info',
          )
        }
      }
    },

    updateGlobalControls() {
      const { isRunning, isPaused, isDebuggerPaused } = this.state

      this.elements.stopBtn.disabled = !isRunning

      this.elements.stepOverBtn.disabled = !isDebuggerPaused
      this.elements.stepIntoBtn.disabled = !isDebuggerPaused
      this.elements.stepOutBtn.disabled = !isDebuggerPaused

      this.elements.pauseResumeBtn.disabled = !isRunning
      if (isDebuggerPaused) {
        this.elements.pauseResumeBtn.textContent = i18n.get('continue')
      } else if (isPaused) {
        this.elements.pauseResumeBtn.textContent = i18n.get('resume')
      } else {
        this.elements.pauseResumeBtn.textContent = i18n.get('pause')
      }

      if (isPaused) {
        this.elements.memoryViewsArea.classList.add('app-paused')
      } else {
        this.elements.memoryViewsArea.classList.remove('app-paused')
      }
    },

    handlePauseResume() {
      if (!this.state.isRunning) return
      if (this.state.isDebuggerPaused) {
        this.resumeDebugger('resume')
      } else {
        this.state.isPaused = !this.state.isPaused
      }
      this.updateGlobalControls()
    },

    resumeDebugger(command) {
      if (this.state.debuggerResolve) {
        this.state.isPaused = false
        this.state.isDebuggerPaused = false
        this.clearActiveLineHighlight()
        this.state.debuggerPanel.hide()
        this.updateGlobalControls()
        this.state.debuggerResolve(command)
        this.state.debuggerPromise = null
        this.state.debuggerResolve = null
      }
    },

    stopExecution() {
      this.state.shouldStop = true
      if (this.state.isDebuggerPaused && this.state.debuggerResolve) {
        this.resumeDebugger('resume')
      }
    },

    modifyMemory(address, value) {
      if (!this.state.interpreter) {
        this.logError(i18n.get('err-no-interpreter-for-mem'))
        return false
      }

      try {
        this.state.interpreter.poke(address, value)
        this.onMemoryAccess({
          type: 'write',
          address: address,
          value: value,
        })
        return true
      } catch (e) {
        this.logError(i18n.get('err-mem-modify-failed', e.message))
        return false
      }
    },

    async showAddViewModal(show) {
      if (show && !this.state.isBuilt) {
        const success = await this.buildCode()
        if (!success) return // Don't show modal if build fails
      }
      this.elements.addViewModal.style.display = show ? 'flex' : 'none'
      if (show) {
        const type = this.elements.addViewForm.querySelector(
          'select[name="type"]',
        ).value
        this.updateAddViewModalForm(type, this.state.ast)
      }
    },

    updateAddViewModalForm(type, ast) {
      const form = this.elements.addViewForm
      const sizeInput = form.querySelector('input[name="size"]')
      const structTypeSelect = form.querySelector('select[name="structType"]')
      const startAddrInput = form.querySelector('input[name="startAddress"]')
      const widthInput = form.querySelector('input[name="width"]')
      const heightInput = form.querySelector('input[name="height"]')

      const sizeLabel = sizeInput.closest('label')
      const structTypeLabel = structTypeSelect.closest('label')
      const startAddrLabelSpan = startAddrInput
        .closest('label')
        .querySelector('span')
      const widthLabel = widthInput?.closest('label')
      const heightLabel = heightInput?.closest('label')

      // Hide all optional controls first
      sizeLabel.style.display = 'none'
      structTypeLabel.style.display = 'none'
      if (widthLabel) widthLabel.style.display = 'none'
      if (heightLabel) heightLabel.style.display = 'none'

      if (type === 'bitmap') {
        if (widthLabel) widthLabel.style.display = 'flex'
        if (heightLabel) heightLabel.style.display = 'flex'
      } else if (type === 'structure' || type === 'heap') {
        structTypeLabel.style.display = 'flex'
        if (type === 'heap') {
          sizeLabel.style.display = 'flex'
        }
      } else {
        sizeLabel.style.display = 'flex'
      }

      if (
        (type === 'structure' || type === 'heap') &&
        ast &&
        structTypeSelect
      ) {
        structTypeSelect.innerHTML = ''
        if (type === 'heap') {
          const intOption = document.createElement('option')
          intOption.value = 'int'
          intOption.textContent = 'int'
          structTypeSelect.appendChild(intOption)
        }
        const definedTypes = [
          ...new Set([
            ...Object.keys(ast.structs),
            ...Object.keys(ast.typeAliases),
          ]),
        ].filter((k) => ast.structs[k] && ast.structs[k].members)
        definedTypes.forEach((typeName) => {
          if (typeName === 'int') return
          const option = document.createElement('option')
          option.value = typeName
          option.textContent = typeName
          structTypeSelect.appendChild(option)
        })
      }

      if (type === 'structure') {
        startAddrLabelSpan.setAttribute('data-i18n', 'add-view-pointer-addr')
      } else {
        startAddrLabelSpan.setAttribute('data-i18n', 'add-view-start-addr')
      }
      i18n.translatePage()
    },

    createViewFromOptions(options) {
      const { type, startAddress, size, config } = options

      if (
        type === undefined ||
        startAddress === undefined ||
        (size === undefined && !['structure', 'heap', 'bitmap'].includes(type))
      ) {
        this.logError(
          i18n.get('err-incomplete-view-opts', JSON.stringify(options)),
        )
        return
      }

      const viewId = this.state.nextViewId++
      const viewOptions = { id: viewId, startAddress, size, type, config }
      let view

      switch (type) {
        case 'grid':
          view = new GridView(viewOptions, this)
          break
        case 'pie':
          view = new PieChartView(viewOptions, this)
          break
        case 'bar':
          view = new BarChartView(viewOptions, this)
          break
        case 'histogram':
          view = new HistogramView(viewOptions, this)
          break
        case 'list':
          view = new ListView(viewOptions, this)
          break
        case 'listplot':
          view = new ListPlotView(viewOptions, this)
          break
        case 'structure':
          view = new StructureView(viewOptions, this)
          break
        case 'heap':
          view = new HeapView(viewOptions, this)
          break
        case 'bitmap':
          view = new BitmapView(viewOptions, this)
          break
        default:
          this.logError(i18n.get('err-unknown-view-type', type))
          return
      }

      if (config && view.config) {
        Object.assign(view.config, config)
        const delayInput = view.element.querySelector('.delay-input')
        if (delayInput) delayInput.value = view.config.delay
        const readCb = view.element.querySelector('.watch-read-cb')
        if (readCb) readCb.checked = view.config.watchRead
        const writeCb = view.element.querySelector('.watch-write-cb')
        if (writeCb) writeCb.checked = view.config.watchWrite
        const breakCb = view.element.querySelector('.break-cb')
        if (breakCb) breakCb.checked = view.config.breakOnAccess
      }

      this.state.views.push(view)
      this.elements.userMemoryViewsContainer.appendChild(view.getElement())
    },

    addNewView(event) {
      event.preventDefault()
      const formData = new FormData(event.target)
      const startAddress = parseInt(formData.get('startAddress'), 16)
      const size = parseInt(formData.get('size'), 10)
      const type = formData.get('type')
      const structType = formData.get('structType')
      const width = parseInt(formData.get('width'), 10)
      const height = parseInt(formData.get('height'), 10)

      if (isNaN(startAddress)) {
        this.logError(i18n.get('err-invalid-view-addr-size'))
        return
      }

      if (
        type === 'bitmap' &&
        (isNaN(width) || width <= 0 || isNaN(height) || height <= 0)
      ) {
        this.logError(i18n.get('err-invalid-bitmap-dims'))
        return
      }

      if (
        !['structure', 'heap', 'bitmap'].includes(type) &&
        (isNaN(size) || size <= 0)
      ) {
        this.logError(i18n.get('err-invalid-view-addr-size'))
        return
      }

      const options = {
        type,
        startAddress,
        size:
          type === 'bitmap'
            ? width * height * 4
            : type === 'structure'
              ? 4
              : size,
        config: {
          structType: ['structure', 'heap'].includes(type)
            ? structType
            : undefined,
          width: type === 'bitmap' ? width : undefined,
          height: type === 'bitmap' ? height : undefined,
        },
      }

      this.createViewFromOptions(options)

      this.showAddViewModal(false)
      event.target.reset()
    },

    removeView(viewId) {
      const viewIndex = this.state.views.findIndex((v) => v.id === viewId)
      if (viewIndex > -1) {
        const view = this.state.views[viewIndex]
        if (view.isDefault) return
        if (typeof view.destroy === 'function') {
          view.destroy()
        }
        view.getElement().remove()
        this.state.views.splice(viewIndex, 1)
      }
    },

    async saveFile() {
      if (!$file.write) {
        this.logError(i18n.get('err-fs-readonly'))
        return
      }

      const source = this.elements.sourceEditor.value.trimEnd()

      const saveData = {
        input: this.elements.dataEditor.value,
        expect: this.elements.expectEditor.value,
        breakpoints: Array.from(this.state.breakpoints),
        views: this.state.views
          .filter((v) => !v.isDefault)
          .map((v) => ({
            type: v.type,
            startAddress: v.startAddress,
            size: v.size,
            config: v.config,
          })),
        memorySize: this.elements.memorySizeInput.value,
        stackSize: this.elements.stackSizeInput.value,
      }

      const jsonString = JSON.stringify(saveData)
      const configComment = jsonString
        .split('\n')
        .map((i) => '//!' + i)
        .join('\n')

      let content = source
      if (source) {
        content += '\n\n'
      }
      content += configComment

      try {
        await $file.write(new TextEncoder().encode(content))
        this.state.isDirty = false
        this.logSuccess(i18n.get('saved-success'))
      } catch (e) {
        this.logError('Failed to save file: ' + e.message)
      }
    },

    clearConsole() {
      this.elements.outputConsole.innerHTML = ''
    },

    log(message, type) {
      const span = document.createElement('span')
      span.className = type
      span.textContent = message
      this.elements.outputConsole.appendChild(span)
      this.elements.outputConsole.appendChild(document.createElement('br'))
    },

    logError(message) {
      this.log(`${i18n.get('error-prefix')}${message}`, 'error')
    },

    logSuccess(message) {
      this.log(`${i18n.get('success-prefix')}${message}`, 'success')
    },

    clearStatistics() {
      this.elements.statisticsPanel.innerHTML = ''
    },

    displayStatistics(stats) {
      const panel = this.elements.statisticsPanel
      panel.innerHTML = ''

      let allStats = [
        ['stats-mem-total', stats.memReads + stats.memWrites],
        ['stats-mem-reads', stats.memReads],
        ['stats-mem-writes', stats.memWrites],
        ['stats-max-stack', stats.maxStackUsed],
        ['stats-max-heap', stats.maxHeapUsed],
        ['stats-loop-iterations', stats.loopIterations],
        ['stats-basic-ops-total', stats.basicOps],
        ['stats-total-calls', stats.functionCalls],
        ...Object.entries(stats.builtinCalls),
      ].filter(
        (item) =>
          item[1] > 0 ||
          !['stats-max-heap', 'stats-total-calls'].includes(item[0]),
      )

      if (allStats.length === 0) return

      const wrapper = document.createElement('div')
      wrapper.className = 'stats-table-wrapper'

      const table = document.createElement('table')
      const thead = table.createTHead()
      const tbody = table.createTBody()
      const headerRow = thead.insertRow()
      const valueRow = tbody.insertRow()

      allStats.forEach(([key, value]) => {
        const th = document.createElement('th')
        th.textContent = i18n.get(key) === key ? key : i18n.get(key)
        headerRow.appendChild(th)

        const td = document.createElement('td')
        td.textContent = value
        valueRow.appendChild(td)
      })

      wrapper.appendChild(table)
      panel.appendChild(wrapper)
    },
  }

  class DebuggerPanel {
    constructor(app, panelElement, viewElement) {
      this.app = app
      this.panelElement = panelElement
      this.viewElement = viewElement

      this.viewElement.addEventListener('click', (e) => {
        if (e.target.classList.contains('struct-toggle')) {
          this.toggleStruct(e.target)
        }
      })
    }

    show() {
      this.app.elements.ideLayout.classList.add('debugging')
    }
    hide() {
      this.app.elements.ideLayout.classList.remove('debugging')
    }
    clear() {
      this.viewElement.innerHTML = ''
    }

    async update(env) {
      this.clear()
      let currentEnv = env
      let scopeCount = 0

      while (currentEnv) {
        const scopeHeader = document.createElement('div')
        scopeHeader.className = 'scope-header'
        scopeHeader.textContent =
          scopeCount === 0
            ? i18n.get('dbg-local-scope')
            : i18n.get('dbg-outer-scope', scopeCount)

        const varsInScope = Object.keys(currentEnv.vars).filter(
          (name) =>
            !currentEnv.vars[name].builtin && !currentEnv.vars[name].isAsync,
        )

        if (varsInScope.length > 0) {
          this.viewElement.appendChild(scopeHeader)
        }

        const ul = document.createElement('ul')
        for (const name of varsInScope) {
          const varInfo = currentEnv.vars[name]
          const li = await this.createVariableElement(name, varInfo)
          ul.appendChild(li)
        }
        this.viewElement.appendChild(ul)

        currentEnv = currentEnv.parent
        scopeCount++
      }
    }

    async createVariableElement(name, varInfo) {
      const interpreter = this.app.state.interpreter
      if (!interpreter) return document.createElement('li')

      const li = document.createElement('li')
      li.className = 'variable-item'

      const typeName = varInfo.type.name
      const baseTypeName = typeName.replace(/\*$/, '')
      const typeInfo = interpreter.types[baseTypeName]

      const isPointer = varInfo.type.isPointer
      const isFunctionPointer = varInfo.type.isFunctionPointer
      const isStruct = !isPointer && typeInfo && typeInfo.members
      const pointsToStruct = isPointer && typeInfo && typeInfo.members

      let value = await interpreter.readMem(varInfo.address, true)

      const contentDiv = document.createElement('div')
      let html = ''

      if (isStruct || (pointsToStruct && value !== 0)) {
        html += `<span class="struct-toggle">▶</span>`
        li.dataset.address = isStruct ? varInfo.address : value
        li.dataset.typeName = baseTypeName
        li.dataset.isPointer = pointsToStruct
      }

      html += `<span class="variable-name">${name}</span><span class="variable-type">(${typeName})</span>`

      if (isFunctionPointer) {
        const funcName =
          interpreter.functionMap[value] || i18n.get('dbg-unknown-func')
        html += `<span class="variable-value address">${funcName}</span>`
      } else if (isStruct) {
        html += `<span class="variable-value address">@0x${varInfo.address.toString(16)}</span>`
      } else if (isPointer || varInfo.isArray) {
        html += `<span class="variable-value address">0x${value.toString(16)}</span>`
      } else {
        html += `<span class="variable-value">${value}</span>`
      }

      contentDiv.innerHTML = html
      li.appendChild(contentDiv)
      return li
    }

    async toggleStruct(toggleElement) {
      const parentLi = toggleElement.closest('li')
      if (!parentLi) return

      const wasExpanded = parentLi.classList.contains('expanded')
      parentLi.classList.toggle('expanded')
      toggleElement.textContent = wasExpanded ? '▶' : '▼'

      let membersUl = parentLi.querySelector('ul')
      if (!membersUl) {
        membersUl = document.createElement('ul')
        parentLi.appendChild(membersUl)

        const { address, typeName, isPointer } = parentLi.dataset
        const interpreter = this.app.state.interpreter
        const typeInfo = interpreter.types[typeName]

        if (parseInt(address, 10) === 0 && isPointer === 'true') {
          membersUl.innerHTML = `<li><span class="variable-value">${i18n.get('dbg-null-value')}</span></li>`
          return
        }

        for (const memberName in typeInfo.members) {
          const memberInfo = typeInfo.members[memberName]
          const memberAddress = parseInt(address, 10) + memberInfo.offset

          const memberVarInfo = {
            address: memberAddress,
            type: memberInfo.type,
          }

          const memberLi = await this.createVariableElement(
            memberName,
            memberVarInfo,
          )
          membersUl.appendChild(memberLi)
        }
      }
      membersUl.style.display = wasExpanded ? 'none' : 'block'
    }
  }

  class MemoryView {
    constructor(id, options, app) {
      this.id = id
      this.startAddress = options.startAddress || 0
      this.size = options.size || 0
      this.type = options.type || 'unknown'
      this.app = app
      this.isDefault = false

      this.config = {
        delay: 0,
        watchRead: true,
        watchWrite: true,
        breakOnAccess: false,
        displayFormat: 10,
      }

      this.memoryData = new Map()
      this.element = this.createViewElement()
      this.contentElement = this.element.querySelector('.view-content')
      this.isUpdatePending = false
      this.pendingOps = []
    }

    getElement() {
      return this.element
    }

    formatValue(value) {
      if (value === undefined) return '?'
      if (value === 2147483647) return 'MAX'
      if (value === -2147483648) return 'MIN'

      switch (parseInt(this.config.displayFormat, 10)) {
        case 16:
          return '0x' + (value >>> 0).toString(16).toUpperCase()
        case 2:
          return '0b' + (value >>> 0).toString(2).padStart(32, '0')
        case 10:
        default:
          return String(value)
      }
    }

    createViewElement() {
      const panel = document.createElement('div')
      panel.className = 'view-panel'
      panel.dataset.viewId = this.id

      panel.innerHTML = `
        <div class="view-header">
            <span>${this.type.toUpperCase()}: 0x${this.startAddress.toString(16)} - 0x${(this.startAddress + this.size - 1).toString(16)}</span>
            <div class="view-controls">
                <button class="fold-view-btn">–</button>
                <button class="close-view-btn">×</button>
            </div>
        </div>
        <div class="view-config">
            <label><span>${i18n.get('view-config-delay')}</span><input type="number" class="delay-input" value="0"></label>
            <label><input type="checkbox" class="watch-read-cb" checked> <span>${i18n.get('view-config-watch-read')}</span></label>
            <label><input type="checkbox" class="watch-write-cb" checked> <span>${i18n.get('view-config-watch-write')}</span></label>
            <label><input type="checkbox" class="break-cb"> <span>${i18n.get('view-config-break')}</span></label>
        </div>
        <div class="view-content"></div>
    `

      // Add format selector for grid-like views
      if (['grid', 'list', 'auto-grid'].includes(this.type)) {
        const configDiv = panel.querySelector('.view-config')
        const formatSelectorHTML = `
            <label class="format-selector-label"><span>${i18n.get('view-config-format')}</span>
                <select class="format-select">
                    <option value="10" selected>Dec</option>
                    <option value="16">Hex</option>
                    <option value="2">Bin</option>
                </select>
            </label>
        `
        configDiv.insertAdjacentHTML('beforeend', formatSelectorHTML)

        panel
          .querySelector('.format-select')
          .addEventListener('change', (e) => {
            this.config.displayFormat = parseInt(e.target.value, 10) || 10
            this.render()
          })
      }

      panel.querySelector('.close-view-btn').addEventListener('click', (e) => {
        e.stopPropagation() // Prevent header click from folding
        this.app.removeView(this.id)
      })

      panel
        .querySelector('.delay-input')
        .addEventListener(
          'change',
          (e) => (this.config.delay = parseInt(e.target.value, 10) || 0),
        )
      panel
        .querySelector('.watch-read-cb')
        .addEventListener(
          'change',
          (e) => (this.config.watchRead = e.target.checked),
        )
      panel
        .querySelector('.watch-write-cb')
        .addEventListener(
          'change',
          (e) => (this.config.watchWrite = e.target.checked),
        )
      panel
        .querySelector('.break-cb')
        .addEventListener(
          'change',
          (e) => (this.config.breakOnAccess = e.target.checked),
        )

      return panel
    }

    reset() {
      this.memoryData.clear()
      this.render()
    }

    render() {
      // This method is intended to be overridden by subclasses
    }

    async onMemoryAccess(op) {
      const isInRange =
        op.address >= this.startAddress &&
        op.address < this.startAddress + this.size
      if (this.type === 'auto-grid') {
        // Handled by AutoGridView's custom logic
      } else {
        if (!isInRange) return
      }

      if (
        (op.type === 'read' && !this.config.watchRead) ||
        (op.type === 'write' && !this.config.watchWrite)
      ) {
        return
      }

      this.memoryData.set(op.address, op.value)
      this.pendingOps.push(op) // Queue for blinking

      if (this.config.delay === 0) {
        if (!this.isUpdatePending) {
          this.isUpdatePending = true
          requestAnimationFrame(() => {
            this.render() // For simple views, a single render() is efficient enough
            this.pendingOps.forEach((p) => this.blink(p.address, p.type))
            this.pendingOps = []
            this.isUpdatePending = false
          })
        }
      } else {
        await this.update(op) // Update cell-by-cell for slow updates
        this.pendingOps = [] // Clear queue
        await new Promise((resolve) => setTimeout(resolve, this.config.delay))
      }

      if (this.config.breakOnAccess && this.app.state.interpreter) {
        this.app.state.interpreter.debuggerState = 'step_into' // Force break on next statement
      }
    }

    async update(op) {
      this.render()
    }

    blink(address, type) {
      const cellId = `mem-${this.id}-${address}`
      const cell = this.element.querySelector(`#${cellId}`)
      if (cell) {
        const className = type === 'read' ? 'blink-read' : 'blink-write'
        cell.classList.add(className)
        setTimeout(() => cell.classList.remove(className), 500)
      }
    }
  }

  class AutoGridView extends MemoryView {
    constructor(app, panelElement) {
      // We call MemoryView constructor with a custom type to handle config creation
      super('auto_view', { type: 'auto-grid' }, app)
      this.isDefault = true
      this.element = panelElement
      this.contentElement = this.element.querySelector('.view-content')

      // Manually find and setup controls in the static HTML
      this.delayInput = document.getElementById('auto-view-delay')
      this.watchReadCb = document.getElementById('auto-watch-read-cb')
      this.watchWriteCb = document.getElementById('auto-watch-write-cb')
      this.formatSelect = document.getElementById('auto-format-select')

      // Sync initial config state
      this.config.delay = parseInt(this.delayInput.value, 10) || 0
      this.config.watchRead = this.watchReadCb.checked
      this.config.watchWrite = this.watchWriteCb.checked
      this.config.displayFormat = parseInt(this.formatSelect.value, 10) || 10

      this.delayInput.addEventListener(
        'change',
        (e) => (this.config.delay = parseInt(e.target.value, 10) || 0),
      )
      this.watchReadCb.addEventListener(
        'change',
        (e) => (this.config.watchRead = e.target.checked),
      )
      this.watchWriteCb.addEventListener(
        'change',
        (e) => (this.config.watchWrite = e.target.checked),
      )
      this.formatSelect.addEventListener('change', (e) => {
        this.config.displayFormat = parseInt(e.target.value, 10)
        this.render()
      })

      this.slices = []
      this.contentElement.addEventListener('dblclick', (e) =>
        this.handleCellDoubleClick(e),
      )
    }

    // Override onMemoryAccess to implement custom logic for auto-slicing
    async onMemoryAccess(op) {
      if (
        (op.type === 'read' && !this.config.watchRead) ||
        (op.type === 'write' && !this.config.watchWrite)
      ) {
        return
      }

      this.memoryData.set(op.address, op.value)
      this.pendingOps.push(op)

      const updateLogic = (currentOp) => {
        let targetSlice = this.slices.find(
          (s) =>
            currentOp.address >= s.start &&
            currentOp.address < s.start + s.size,
        )

        if (targetSlice) {
          this.updateCell(targetSlice, currentOp.address, currentOp.value)
        } else {
          const MERGE_GAP = 15 // Gap is < 16 bytes (15 or less)
          const ALIGNMENT = 16
          let newSlice = { start: currentOp.address, size: 4 }
          let changed = true
          while (changed) {
            changed = false
            for (let i = this.slices.length - 1; i >= 0; i--) {
              const s = this.slices[i]
              const sEnd = s.start + s.size
              const newEnd = newSlice.start + newSlice.size
              const shouldMerge =
                newSlice.start <= sEnd + MERGE_GAP &&
                s.start <= newEnd + MERGE_GAP
              if (shouldMerge) {
                const combinedStart = Math.min(s.start, newSlice.start)
                const combinedEnd = Math.max(sEnd, newEnd)
                newSlice.start = combinedStart
                newSlice.size = combinedEnd - combinedStart
                this.slices.splice(i, 1)
                changed = true
              }
            }
          }
          const alignedStart =
            Math.floor(newSlice.start / ALIGNMENT) * ALIGNMENT
          const endAddress = newSlice.start + newSlice.size
          const alignedEnd = Math.ceil(endAddress / ALIGNMENT) * ALIGNMENT
          const finalSize = alignedEnd - alignedStart
          const finalSlice = {
            start: alignedStart,
            size: Math.max(finalSize, ALIGNMENT),
          }
          this.slices.push(finalSlice)
          this.slices.sort((a, b) => a.start - b.start)
          this.render()
        }
      }

      if (this.config.delay === 0) {
        if (!this.isUpdatePending) {
          this.isUpdatePending = true
          requestAnimationFrame(() => {
            this.pendingOps.forEach(updateLogic)
            this.pendingOps.forEach((p) => this.blink(p.address, p.type))
            this.pendingOps = []
            this.isUpdatePending = false
          })
        }
      } else {
        await updateLogic(op)
        this.blink(op.address, op.type)
        await new Promise((resolve) => setTimeout(resolve, this.config.delay))
        this.pendingOps = []
      }
    }

    handleCellDoubleClick(e) {
      if (!this.app.state.isPaused) return
      const cell = e.target.closest('.memory-cell')
      if (!cell) return

      const originalText = cell.childNodes[0].nodeValue
      cell.contentEditable = true
      cell.focus()
      document.execCommand('selectAll', false, null)

      const address = parseInt(cell.id.split('-').pop(), 10)

      const cleanup = () => {
        cell.contentEditable = false
        cell.removeEventListener('blur', onBlur)
        cell.removeEventListener('keydown', onKeydown)
      }

      const onBlur = () => {
        const newValueStr = cell.textContent.trim()
        // Note: parsing based on current format might be complex. Defaulting to base 10 for now.
        const newValue = parseInt(newValueStr, 10)

        if (!isNaN(newValue)) {
          const success = this.app.modifyMemory(address, newValue)
          if (!success) {
            cell.childNodes[0].nodeValue = originalText
          } else {
            // Refresh this cell's display after successful modification
            const textValue = this.formatValue(newValue)
            cell.classList.remove(
              'unknown-value',
              'max-value',
              'min-value',
              'zero-value',
            )
            let styleClass = ''
            switch (textValue) {
              case '?':
                styleClass = 'unknown-value'
                break
              case 'MAX':
                styleClass = 'max-value'
                break
              case 'MIN':
                styleClass = 'min-value'
                break
              case '0':
                styleClass = 'zero-value'
                break
            }
            if (styleClass) {
              cell.classList.add(styleClass)
            }
            cell.childNodes[0].nodeValue = textValue
          }
        } else {
          cell.childNodes[0].nodeValue = originalText
        }
        cleanup()
      }

      const onKeydown = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault()
          cell.blur()
        } else if (ev.key === 'Escape') {
          cell.childNodes[0].nodeValue = originalText
          cleanup()
        }
      }

      cell.addEventListener('blur', onBlur)
      cell.addEventListener('keydown', onKeydown)
    }

    reset() {
      this.slices = []
      this.memoryData.clear()
      this.contentElement.innerHTML = ''
    }

    render() {
      this.contentElement.innerHTML = ''
      this.slices.forEach((slice) => {
        const sliceDiv = document.createElement('div')
        sliceDiv.className = 'memory-slice'
        sliceDiv.innerHTML = `<div class="memory-slice-header">0x${slice.start.toString(16)} - 0x${(slice.start + slice.size - 1).toString(16)}</div>`
        const gridDiv = document.createElement('div')
        gridDiv.className = 'memory-grid'
        slice.element = gridDiv

        for (
          let addr = slice.start;
          addr < slice.start + slice.size;
          addr += 4
        ) {
          const cell = this.createCell(addr, this.memoryData.get(addr))
          gridDiv.appendChild(cell)
        }
        sliceDiv.appendChild(gridDiv)
        this.contentElement.appendChild(sliceDiv)
      })
    }

    createCell(address, value) {
      const cell = document.createElement('div')
      const textValue = this.formatValue(value)
      let styleClass = ''
      switch (textValue) {
        case '?':
          styleClass = 'unknown-value'
          break
        case 'MAX':
          styleClass = 'max-value'
          break
        case 'MIN':
          styleClass = 'min-value'
          break
        case '0':
          styleClass = 'zero-value'
          break
      }
      cell.className = `memory-cell ${styleClass}`.trim()
      cell.id = `mem-${this.id}-${address}`
      cell.textContent = textValue
      const addrSpan = document.createElement('span')
      addrSpan.className = 'addr'
      addrSpan.textContent = `0x${address.toString(16)}`
      cell.appendChild(addrSpan)
      return cell
    }

    updateCell(slice, address, value) {
      const cellId = `#mem-${this.id}-${address}`
      const cell = this.element.querySelector(cellId)
      if (cell) {
        const textValue = this.formatValue(value)
        cell.classList.remove(
          'unknown-value',
          'max-value',
          'min-value',
          'zero-value',
        )
        let styleClass = ''
        switch (textValue) {
          case '?':
            styleClass = 'unknown-value'
            break
          case 'MAX':
            styleClass = 'max-value'
            break
          case 'MIN':
            styleClass = 'min-value'
            break
          case '0':
            styleClass = 'zero-value'
            break
        }
        if (styleClass) {
          cell.classList.add(styleClass)
        }
        cell.childNodes[0].nodeValue = textValue
      }
    }
  }

  class GridView extends MemoryView {
    constructor(options, app) {
      super(options.id, options, app)
      this.render()
      this.contentElement.addEventListener('dblclick', (e) =>
        this.handleCellDoubleClick(e),
      )
    }

    handleCellDoubleClick(e) {
      if (!this.app.state.isPaused) return
      const cell = e.target.closest('.memory-cell')
      if (!cell) return

      const originalText = cell.childNodes[0].nodeValue
      cell.contentEditable = true
      cell.focus()
      document.execCommand('selectAll', false, null)

      const address = parseInt(cell.id.split('-').pop(), 10)

      const cleanup = () => {
        cell.contentEditable = false
        cell.removeEventListener('blur', onBlur)
        cell.removeEventListener('keydown', onKeydown)
      }

      const onBlur = () => {
        const newValueStr = cell.textContent.trim()
        const newValue = parseInt(newValueStr, 10)

        if (!isNaN(newValue)) {
          const success = this.app.modifyMemory(address, newValue)
          if (!success) {
            cell.childNodes[0].nodeValue = originalText
          }
        } else {
          cell.childNodes[0].nodeValue = originalText
        }
        cleanup()
      }

      const onKeydown = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault()
          cell.blur()
        } else if (ev.key === 'Escape') {
          cell.childNodes[0].nodeValue = originalText
          cleanup()
        }
      }

      cell.addEventListener('blur', onBlur)
      cell.addEventListener('keydown', onKeydown)
    }

    render() {
      this.contentElement.innerHTML = ''
      const gridDiv = document.createElement('div')
      gridDiv.className = 'memory-grid'

      for (let i = 0; i < this.size; i += 4) {
        const address = this.startAddress + i
        const value = this.memoryData.get(address)
        const cell = document.createElement('div')
        const textValue = this.formatValue(value)
        let styleClass = ''
        switch (textValue) {
          case '?':
            styleClass = 'unknown-value'
            break
          case 'MAX':
            styleClass = 'max-value'
            break
          case 'MIN':
            styleClass = 'min-value'
            break
          case '0':
            styleClass = 'zero-value'
            break
        }
        cell.className = `memory-cell ${styleClass}`.trim()
        cell.id = `mem-${this.id}-${address}`
        cell.textContent = textValue
        const addrSpan = document.createElement('span')
        addrSpan.className = 'addr'
        addrSpan.textContent = `0x${address.toString(16)}`
        cell.appendChild(addrSpan)
        gridDiv.appendChild(cell)
      }
      this.contentElement.appendChild(gridDiv)
    }

    async update(op) {
      const cell = this.element.querySelector(`#mem-${this.id}-${op.address}`)
      if (cell) {
        const textValue = this.formatValue(op.value)
        cell.classList.remove(
          'unknown-value',
          'max-value',
          'min-value',
          'zero-value',
        )
        let styleClass = ''
        switch (textValue) {
          case '?':
            styleClass = 'unknown-value'
            break
          case 'MAX':
            styleClass = 'max-value'
            break
          case 'MIN':
            styleClass = 'min-value'
            break
          case '0':
            styleClass = 'zero-value'
            break
        }
        if (styleClass) {
          cell.classList.add(styleClass)
        }
        cell.childNodes[0].nodeValue = textValue
        this.blink(op.address, op.type)
      }
    }
  }

  class CanvasView extends MemoryView {
    constructor(id, options, app) {
      super(id, options, app)
      this.createCanvas()
      this.ctx = this.canvas.getContext('2d')

      this.logicalHeight = 150
      this.logicalWidth = 10 // Small initial default

      this.resizeObserver = new ResizeObserver((entries) => {
        window.requestAnimationFrame(() => {
          if (!Array.isArray(entries) || !entries.length) return
          const entry = entries[0]
          const { width } = entry.contentRect
          if (width > 0 && this.logicalWidth !== width) {
            this.logicalWidth = width
            this.setupCanvas()
            this.render()
          }
        })
      })

      this.resizeObserver.observe(this.contentElement)
    }

    createCanvas() {
      this.contentElement.innerHTML = `<canvas></canvas>`
      this.canvas = this.contentElement.querySelector('canvas')
    }

    destroy() {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect()
      }
    }

    setupCanvas() {
      const dpr = window.devicePixelRatio || 1

      this.canvas.width = Math.round(this.logicalWidth * dpr)
      this.canvas.height = Math.round(this.logicalHeight * dpr)

      this.canvas.style.width = `${this.logicalWidth}px`
      this.canvas.style.height = `${this.logicalHeight}px`

      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    createViewElement() {
      const panel = super.createViewElement()
      // Remove format selector for canvas views
      const formatSelector = panel.querySelector('.format-selector-label')
      if (formatSelector) formatSelector.remove()
      return panel
    }

    reset() {
      super.reset()
      for (let i = 0; i < this.size; i += 4) {
        this.memoryData.set(this.startAddress + i, 0)
      }
      if (this.contentElement.clientWidth > 0) {
        this.render()
      }
    }

    async update(op) {
      this.render()
    }
  }

  class PieChartView extends CanvasView {
    constructor(options, app) {
      super(options.id, options, app)
    }
    render() {
      const { ctx, memoryData, logicalWidth, logicalHeight } = this
      ctx.clearRect(0, 0, logicalWidth, logicalHeight)
      const values = Array.from(memoryData.values()).map((v) => Math.abs(v))
      const total = values.reduce((sum, v) => sum + v, 0)

      if (total === 0) {
        ctx.fillStyle = '#aaa'
        ctx.beginPath()
        ctx.arc(
          logicalWidth / 2,
          logicalHeight / 2,
          logicalHeight / 2 - 10,
          0,
          2 * Math.PI,
        )
        ctx.fill()
        return
      }

      let currentAngle = -Math.PI / 2
      const centerX = logicalWidth / 2
      const centerY = logicalHeight / 2
      const radius = Math.min(centerX, centerY) - 10

      for (let i = 0; i < values.length; i++) {
        const sliceAngle = (values[i] / total) * 2 * Math.PI
        ctx.fillStyle = `hsl(${(i * 360) / values.length}, 70%, 60%)`
        ctx.beginPath()
        ctx.moveTo(centerX, centerY)
        ctx.arc(
          centerX,
          centerY,
          radius,
          currentAngle,
          currentAngle + sliceAngle,
        )
        ctx.closePath()
        ctx.fill()
        currentAngle += sliceAngle
      }
    }
  }

  class BarChartView extends CanvasView {
    constructor(options, app) {
      super(options.id, options, app)
    }
    render() {
      const { ctx, memoryData, logicalWidth, logicalHeight, startAddress } =
        this
      ctx.clearRect(0, 0, logicalWidth, logicalHeight)
      const values = Array.from(memoryData.values())
      if (values.length === 0) return

      const barWidth = logicalWidth / values.length
      const maxAbsVal = Math.max(1, ...values.map(Math.abs))
      const yAxisPosition = logicalHeight / 2
      const availableHeight = yAxisPosition - 20

      ctx.strokeStyle = '#ccc'
      ctx.beginPath()
      ctx.moveTo(0, yAxisPosition)
      ctx.lineTo(logicalWidth, yAxisPosition)
      ctx.stroke()

      ctx.font = '9px monospace'
      ctx.textAlign = 'center'

      values.forEach((value, i) => {
        const barHeight = (Math.abs(value) / maxAbsVal) * availableHeight
        const x = i * barWidth
        ctx.fillStyle =
          value >= 0 ? 'rgba(70, 130, 180, 0.8)' : 'rgba(220, 20, 60, 0.8)'

        if (value >= 0) {
          ctx.fillRect(
            x + 1,
            yAxisPosition - barHeight,
            barWidth - 2,
            barHeight,
          )
          ctx.fillStyle = '#000'
          ctx.fillText(value, x + barWidth / 2, yAxisPosition - barHeight - 3)
        } else {
          ctx.fillRect(x + 1, yAxisPosition, barWidth - 2, barHeight)
          ctx.fillStyle = '#000'
          ctx.fillText(value, x + barWidth / 2, yAxisPosition + barHeight + 10)
        }

        const address = startAddress + i * 4
        ctx.fillText(
          `0x${address.toString(16)}`,
          x + barWidth / 2,
          logicalHeight - 5,
        )
      })
    }
  }

  class HistogramView extends CanvasView {
    constructor(options, app) {
      super(options.id, options, app)
    }
    render() {
      const { ctx, memoryData, logicalWidth, logicalHeight } = this
      ctx.clearRect(0, 0, logicalWidth, logicalHeight)
      const values = Array.from(memoryData.values())
      if (values.length === 0) return

      const min = Math.min(...values)
      const max = Math.max(...values)
      const numBins = 10
      const range = max - min
      const binSize = range > 0 ? range / numBins : 1
      const bins = new Array(numBins).fill(0)

      for (const value of values) {
        let binIndex = range > 0 ? Math.floor((value - min) / binSize) : 0
        if (binIndex >= numBins) binIndex = numBins - 1
        bins[binIndex]++
      }

      const maxFreq = Math.max(1, ...bins)
      const barWidth = logicalWidth / numBins
      const textMargin = 20
      const labelMargin = 20
      const availableHeight = logicalHeight - textMargin - labelMargin

      bins.forEach((freq, i) => {
        const barHeight = (freq / maxFreq) * availableHeight
        const x = i * barWidth
        const y = logicalHeight - barHeight - labelMargin
        ctx.fillStyle = 'rgba(100, 149, 237, 0.8)'
        ctx.fillRect(x + 1, y, barWidth - 2, barHeight)

        ctx.fillStyle = '#000'
        ctx.font = '10px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(freq, x + barWidth / 2, y - 5)

        const label = (min + i * binSize).toFixed(0)
        ctx.fillText(label, x + barWidth / 2, logicalHeight - 5)
      })
    }
  }

  class ListPlotView extends CanvasView {
    constructor(options, app) {
      super(options.id, options, app)
      this.tooltip = null
      this.plottedPoints = []
      this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e))
      this.canvas.addEventListener('mouseout', () => {
        if (this.tooltip) {
          this.tooltip = null
          this.render()
        }
      })
    }

    handleMouseMove(e) {
      const rect = this.canvas.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      let closestPoint = null
      let minDistance = 10

      for (const point of this.plottedPoints) {
        const distance = Math.sqrt(
          Math.pow(mouseX - point.x, 2) + Math.pow(mouseY - point.y, 2),
        )
        if (distance < minDistance) {
          minDistance = distance
          closestPoint = point
        }
      }

      const needsRender = this.tooltip !== closestPoint
      this.tooltip = closestPoint
      if (needsRender) {
        this.render()
      }
    }

    render() {
      const {
        ctx,
        memoryData,
        startAddress,
        size,
        logicalWidth,
        logicalHeight,
      } = this
      ctx.clearRect(0, 0, logicalWidth, logicalHeight)
      this.plottedPoints = []

      const values = Array.from(memoryData.values())
      if (values.length === 0) return

      const minVal = Math.min(0, ...values)
      const maxVal = Math.max(0, ...values)
      const valRange = maxVal - minVal === 0 ? 1 : maxVal - minVal
      const addrRange = size

      const padding = { top: 20, bottom: 30, left: 40, right: 20 }
      const plotWidth = logicalWidth - padding.left - padding.right
      const plotHeight = logicalHeight - padding.top - padding.bottom

      ctx.strokeStyle = '#ccc'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(padding.left, padding.top)
      ctx.lineTo(padding.left, padding.top + plotHeight)
      ctx.lineTo(padding.left + plotWidth, padding.top + plotHeight)
      ctx.stroke()

      ctx.fillStyle = '#333'
      ctx.font = '10px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(
        i18n.get('lplot-x-axis'),
        padding.left + plotWidth / 2,
        logicalHeight - 5,
      )
      ctx.save()
      ctx.translate(15, padding.top + plotHeight / 2)
      ctx.rotate(-Math.PI / 2)
      ctx.fillText(i18n.get('lplot-y-axis'), 0, 0)
      ctx.restore()

      ctx.fillStyle = 'rgba(70, 130, 180, 0.8)'
      memoryData.forEach((value, address) => {
        const x =
          padding.left + ((address - startAddress) / addrRange) * plotWidth
        const y =
          padding.top + plotHeight - ((value - minVal) / valRange) * plotHeight
        this.plottedPoints.push({ address, value, x, y })
        ctx.beginPath()
        ctx.arc(x, y, 2.5, 0, 2 * Math.PI)
        ctx.fill()
      })

      if (this.tooltip) {
        const { x, y, address, value } = this.tooltip
        const text = i18n.get(
          'lplot-tooltip',
          `0x${address.toString(16)}`,
          value,
        )
        ctx.font = '11px sans-serif'
        const textMetrics = ctx.measureText(text)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'
        ctx.fillRect(x + 5, y - 20, textMetrics.width + 10, 18)
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'left'
        ctx.fillText(text, x + 10, y - 7)
      }
    }
  }

  class ListView extends MemoryView {
    constructor(options, app) {
      super(options.id, options, app)
      this.render()
    }

    render() {
      this.contentElement.innerHTML = ''
      const list = document.createElement('div')
      for (let i = 0; i < this.size; i += 4) {
        const address = this.startAddress + i
        const value = this.memoryData.get(address)
        const item = document.createElement('div')
        item.className = 'list-view-item'
        item.id = `mem-${this.id}-${address}`
        item.textContent = `0x${address.toString(16).padStart(4, '0')}: ${this.formatValue(value)}`
        list.appendChild(item)
      }
      this.contentElement.appendChild(list)
    }

    async update(op) {
      const item = this.element.querySelector(`#mem-${this.id}-${op.address}`)
      if (item) {
        item.textContent = `0x${op.address.toString(16).padStart(4, '0')}: ${this.formatValue(op.value)}`
      }
    }
  }

  class PanZoomCanvasView extends MemoryView {
    constructor(id, options, app) {
      super(id, options, app)
      this.createCanvas()
      this.ctx = this.canvas.getContext('2d')

      this.scale = options.config?.scale || 1.0
      this.viewX = options.config?.viewX || 10
      this.viewY = options.config?.viewY || 10
      this.isDragging = false
      this.lastDragX = 0
      this.lastDragY = 0
      this.minZoom = 0.2
      this.maxZoom = 3.0

      this.resizeObserver = new ResizeObserver((entries) => {
        window.requestAnimationFrame(() => {
          if (!Array.isArray(entries) || !entries.length) return
          const entry = entries[0]
          const { width, height } = entry.contentRect

          if (width > 0 && height > 0) {
            this.setupCanvas(width, height)
            this.render()
          }
        })
      })
      // Subclass will call observe()

      this.canvas.addEventListener('mousedown', this.onMouseDown.bind(this))
      this.canvas.addEventListener('mousemove', this.onMouseMove.bind(this))
      this.canvas.addEventListener('mouseup', this.onMouseUp.bind(this))
      this.canvas.addEventListener('mouseleave', this.onMouseUp.bind(this))
      this.canvas.addEventListener('wheel', this.onWheel.bind(this), {
        passive: false,
      })
    }

    createCanvas() {
      this.contentElement.innerHTML = ''
      this.canvas = document.createElement('canvas')
      // Subclass must append it
    }

    setupCanvas(width, height) {
      const dpr = window.devicePixelRatio || 1
      this.logicalWidth = width
      this.logicalHeight = height

      this.canvas.width = Math.round(width * dpr)
      this.canvas.height = Math.round(height * dpr)
      this.canvas.style.width = `${width}px`
      this.canvas.style.height = `${height}px`
      this.canvas.style.cursor = 'grab'

      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    onMouseDown(e) {
      e.preventDefault()
      this.isDragging = true
      this.lastDragX = e.clientX
      this.lastDragY = e.clientY
      this.canvas.style.cursor = 'grabbing'
    }

    onMouseMove(e) {
      if (!this.isDragging) return
      e.preventDefault()
      const deltaX = e.clientX - this.lastDragX
      const deltaY = e.clientY - this.lastDragY
      this.lastDragX = e.clientX
      this.lastDragY = e.clientY

      this.viewX += deltaX
      this.viewY += deltaY

      requestAnimationFrame(() => this.render())
    }

    onMouseUp() {
      this.isDragging = false
      this.canvas.style.cursor = 'grab'
      this.config.viewX = this.viewX
      this.config.viewY = this.viewY
    }

    onWheel(e) {
      e.preventDefault()
      const rect = this.canvas.getBoundingClientRect()
      const mouseX = e.clientX - rect.left
      const mouseY = e.clientY - rect.top
      const worldX = (mouseX - this.viewX) / this.scale
      const worldY = (mouseY - this.viewY) / this.scale
      const zoomFactor = 1.1

      if (e.deltaY < 0) {
        this.scale *= zoomFactor
      } else {
        this.scale /= zoomFactor
      }
      this.scale = Math.max(this.minZoom, Math.min(this.maxZoom, this.scale))

      this.viewX = mouseX - worldX * this.scale
      this.viewY = mouseY - worldY * this.scale

      this.config.scale = this.scale
      this.config.viewX = this.viewX
      this.config.viewY = this.viewY

      requestAnimationFrame(() => this.render())
    }

    destroy() {
      if (this.resizeObserver) {
        this.resizeObserver.disconnect()
      }
    }
  }

  class StructureView extends PanZoomCanvasView {
    constructor(options, app) {
      super(options.id, { ...options, size: 4 }, app)

      this.config.structType = options.config?.structType || ''
      this.config.traversalOrder = options.config?.traversalOrder || 'in-order'
      this.dependentAddresses = new Set()
      this.recentUpdates = new Set()
      this.layoutNodes = new Map()
      this.highlightedAddress = null

      this.element.classList.add('structure-view-panel')
      this.createCustomLayout()
      this.resizeObserver.observe(this.canvasContainer) // Now observe
      this.render()
    }

    createCustomLayout() {
      this.contentElement.classList.add('structure-view-wrapper')

      this.listElement = document.createElement('div')
      this.listElement.className = 'structure-list'
      this.contentElement.appendChild(this.listElement)
      this.listElement.addEventListener('click', this.onListClick.bind(this))

      this.canvasContainer = document.createElement('div')
      this.canvasContainer.className = 'canvas-container'
      this.canvasContainer.appendChild(this.canvas) // Append the canvas created by superclass
      this.contentElement.appendChild(this.canvasContainer)

      const configDiv = this.element.querySelector('.view-config')
      const traversalSelectorHTML = `
          <label class="traversal-selector-label" style="display:none;">
              <span>${i18n.get('struct-view-traversal')}</span>
              <select class="traversal-select">
                  <option value="in-order">${i18n.get('struct-view-in-order')}</option>
                  <option value="pre-order">${i18n.get('struct-view-pre-order')}</option>
                  <option value="post-order">${i18n.get('struct-view-post-order')}</option>
              </select>
          </label>
      `
      configDiv.insertAdjacentHTML('beforeend', traversalSelectorHTML)

      const traversalSelect = configDiv.querySelector('.traversal-select')
      traversalSelect.value = this.config.traversalOrder
      traversalSelect.addEventListener('change', (e) => {
        this.config.traversalOrder = e.target.value
        this.render()
      })

      const formatSelector = this.element.querySelector(
        '.format-selector-label',
      )
      if (formatSelector) formatSelector.remove()
    }

    onListClick(e) {
      const item = e.target.closest('.structure-list-item')
      if (!item) return

      const addr = parseInt(item.dataset.address, 10)
      this.highlightedAddress = addr

      const node = this.layoutNodes.get(addr)
      if (node) {
        const nodeCenterX = node.x + node.width / 2
        const nodeCenterY = node.y + node.height / 2

        const containerWidth = this.canvas.clientWidth
        const containerHeight = this.canvas.clientHeight

        this.viewX = containerWidth / 2 - nodeCenterX * this.scale
        this.viewY = containerHeight / 2 - nodeCenterY * this.scale

        this.config.viewX = this.viewX
        this.config.viewY = this.viewY
      }

      this.render()
      setTimeout(() => {
        this.highlightedAddress = null
        if (this.element.isConnected) this.render()
      }, 1000)
    }

    reset() {
      // Retain zoom and pan, but clear data
      if (!this.dependentAddresses) {
        return
      }
      this.dependentAddresses.clear()
      this.recentUpdates.clear()
      this.render()
    }

    async onMemoryAccess(op) {
      if (!this.dependentAddresses.has(op.address)) return

      if (
        (op.type === 'read' && !this.config.watchRead) ||
        (op.type === 'write' && !this.config.watchWrite)
      ) {
        return
      }

      this.recentUpdates.add(op)

      const renderAndUpdate = async () => {
        if (this.element.isConnected) {
          await this.render()
        }

        setTimeout(() => {
          this.recentUpdates.delete(op)
          if (this.element.isConnected) {
            requestAnimationFrame(() => this.render())
          }
        }, 500)
      }

      if (this.config.delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.config.delay))
      }

      await renderAndUpdate()

      if (this.config.breakOnAccess && this.app.state.interpreter) {
        this.app.state.interpreter.debuggerState = 'step_into'
      }
    }

    async render() {
      if (!this.ctx || !this.logicalWidth || !this.logicalHeight) return
      const { ctx, logicalWidth, logicalHeight } = this

      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0) // Reset transform
      const dpr = window.devicePixelRatio || 1
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.scale(dpr, dpr) // Re-apply dpr scaling

      ctx.translate(this.viewX, this.viewY)
      ctx.scale(this.scale, this.scale)

      this.dependentAddresses.clear()
      const interpreter = this.app.state.interpreter
      if (!interpreter) {
        this.drawText(i18n.get('struct-view-not-active'))
        ctx.restore()
        return
      }

      const typeInfo = interpreter.types?.[this.config.structType]
      if (!typeInfo) {
        this.drawText(
          i18n.get('struct-view-type-not-found', this.config.structType),
        )
        ctx.restore()
        return
      }

      this.dependentAddresses.add(this.startAddress)

      try {
        const layout = await this.layoutStructure(
          this.startAddress,
          typeInfo,
          interpreter,
        )
        this.layoutNodes = layout.nodes
        this.updateStructureList(layout, typeInfo, this.startAddress)
        this.drawStructure(layout, this.recentUpdates)
      } catch (e) {
        this.drawText(i18n.get('struct-view-render-error', e.message))
        console.error('StructureView render error:', e)
      }
      ctx.restore()
    }

    drawText(text) {
      const { ctx } = this
      ctx.fillStyle = '#333'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'left'
      ctx.fillText(text, 10, 20)
    }

    getRecursivePointers(node) {
      if (!node || !node.data) return []
      return Object.entries(node.data)
        .filter(([, member]) => member.isRecursivePointer)
        .map(([name, member]) => ({ name, value: member.value }))
        .sort((a, b) => a.name.localeCompare(b.name))
    }

    traverse(order, rootAddress, nodes) {
      const orderedNodes = []
      const visited = new Set()

      const _traverse = (addr) => {
        if (!addr || visited.has(addr)) return
        visited.add(addr)

        const node = nodes.get(addr)
        if (!node) return

        const pointers = this.getRecursivePointers(node)
        const left = pointers[0]?.value
        const right = pointers[1]?.value

        if (order === 'pre-order') orderedNodes.push(addr)
        if (left) _traverse(left)
        if (order === 'in-order') orderedNodes.push(addr)
        if (right) _traverse(right)
        if (order === 'post-order') orderedNodes.push(addr)
      }

      _traverse(rootAddress)
      return orderedNodes
    }

    updateStructureList(layout, typeInfo, rootAddress) {
      if (!this.listElement) return
      this.listElement.innerHTML = ''

      const recursivePointers = Object.keys(typeInfo.members).filter(
        (m) =>
          typeInfo.members[m].type.isPointer &&
          typeInfo.members[m].type.name === `${this.config.structType}*`,
      )

      const selectorLabel = this.element.querySelector(
        '.traversal-selector-label',
      )
      let orderedAddresses

      if (recursivePointers.length > 1) {
        selectorLabel.style.display = 'inline-flex'
        orderedAddresses = this.traverse(
          this.config.traversalOrder,
          rootAddress,
          layout.nodes,
        )
      } else {
        selectorLabel.style.display = 'none'
        orderedAddresses = []
        let current = rootAddress
        const visited = new Set()
        while (current && !visited.has(current)) {
          orderedAddresses.push(current)
          visited.add(current)
          const node = layout.nodes.get(current)
          if (node) {
            const pointer = this.getRecursivePointers(node)[0]
            current = pointer ? pointer.value : 0
          } else {
            break
          }
        }
      }

      orderedAddresses.forEach((addr) => {
        const node = layout.nodes.get(addr)
        if (!node) return

        const item = document.createElement('div')
        item.className = 'structure-list-item'
        item.dataset.address = addr

        const dataField = Object.entries(node.data).find(
          ([, member]) => !member.isRecursivePointer && !member.type.isPointer,
        )
        const displayValue = dataField ? dataField[1].value : `...`

        item.textContent = `${this.config.structType} @ 0x${addr.toString(16)} ${i18n.get('struct-list-item-val', displayValue)}`
        this.listElement.appendChild(item)
      })
    }

    async layoutStructure(rootAddress, typeInfo, interpreter) {
      const nodes = new Map()
      const edges = []
      const visited = new Map()

      const BOX_HEADER_HEIGHT = 22
      const BOX_MEMBER_HEIGHT = 16
      const HORIZONTAL_GAP = 80
      const VERTICAL_GAP = 40
      const PADDING_TOP = 10
      const PADDING_LEFT = 10

      const layoutRecursive = async (address, x, y) => {
        if (address === 0) return { totalHeight: 0 }
        if (visited.has(address)) return visited.get(address)

        this.dependentAddresses.add(address)

        const allMembers = {}
        let nonPointerMemberCount = 0
        this.ctx.font = 'bold 11px sans-serif'
        let maxHeaderWidth = this.ctx.measureText(
          `${this.config.structType} @ 0x${address.toString(16)}`,
        ).width

        for (const memberName in typeInfo.members) {
          const memberInfo = typeInfo.members[memberName]
          const memberAddress = address + memberInfo.offset
          this.dependentAddresses.add(memberAddress)
          const value = await interpreter.readMem(memberAddress, true)
          const isRecursivePointer =
            memberInfo.type.isPointer &&
            memberInfo.type.name === `${this.config.structType}*`

          allMembers[memberName] = {
            value,
            type: memberInfo.type,
            offset: memberInfo.offset,
            isRecursivePointer,
          }

          if (isRecursivePointer) {
            edges.push({ from: address, to: value, fromMember: memberName })
          } else {
            nonPointerMemberCount++
          }
        }

        const nodeWidth = maxHeaderWidth + 20
        const nodeHeight =
          BOX_HEADER_HEIGHT + nonPointerMemberCount * BOX_MEMBER_HEIGHT + 5

        const nodeInfo = {
          data: allMembers,
          height: nodeHeight,
          width: nodeWidth,
          x,
          y,
        }
        nodes.set(address, nodeInfo)
        visited.set(address, { totalHeight: nodeHeight })

        const childrenToLayout = edges
          .filter((e) => e.from === address && e.to !== 0 && !visited.has(e.to))
          .sort((a, b) => a.fromMember.localeCompare(b.fromMember))

        let currentChildY = y
        let childrenBlockHeight = 0
        for (const edge of childrenToLayout) {
          const result = await layoutRecursive(
            edge.to,
            x + nodeWidth + HORIZONTAL_GAP,
            currentChildY,
          )
          currentChildY += result.totalHeight + VERTICAL_GAP
          childrenBlockHeight += result.totalHeight + VERTICAL_GAP
        }
        if (childrenBlockHeight > 0) childrenBlockHeight -= VERTICAL_GAP

        const selfTotalHeight = Math.max(nodeHeight, childrenBlockHeight)
        if (childrenBlockHeight > nodeHeight) {
          nodeInfo.y = y + (childrenBlockHeight - nodeHeight) / 2
        }

        visited.set(address, { totalHeight: selfTotalHeight })
        return { totalHeight: selfTotalHeight }
      }

      if (rootAddress !== 0) {
        await layoutRecursive(rootAddress, PADDING_LEFT, PADDING_TOP)
      }
      return { nodes, edges }
    }

    drawStructure(layout, recentUpdates) {
      const { ctx } = this
      const { nodes, edges } = layout

      nodes.forEach((node, address) => {
        ctx.strokeStyle =
          address === this.highlightedAddress ? 'var(--vscode-accent)' : '#bbb'
        ctx.lineWidth = address === this.highlightedAddress ? 2 : 1
        ctx.fillStyle = '#fdfdfd'

        ctx.beginPath()
        ctx.rect(node.x, node.y, node.width, node.height)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#eee'
        ctx.fillRect(node.x, node.y, node.width, 22)
        ctx.strokeStyle = '#bbb'
        ctx.lineWidth = 1
        ctx.strokeRect(node.x, node.y, node.width, 22)
        ctx.fillStyle = '#333'
        ctx.font = 'bold 11px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(
          `${this.config.structType} @ 0x${address.toString(16)}`,
          node.x + node.width / 2,
          node.y + 15,
        )

        ctx.font = '11px var(--font-mono)'
        ctx.textAlign = 'left'
        let yOffset = node.y + 40
        for (const memberName in node.data) {
          const member = node.data[memberName]
          if (member.isRecursivePointer) continue

          const memberAddress = address + member.offset
          const updateOp = Array.from(recentUpdates).find(
            (op) => op.address === memberAddress,
          )
          if (updateOp) {
            const blinkColor =
              updateOp.type === 'read'
                ? 'rgba(0, 122, 204, 0.3)'
                : 'rgba(215, 58, 73, 0.3)'
            ctx.fillStyle = blinkColor
            ctx.fillRect(node.x + 2, yOffset - 12, node.width - 4, 15)
          }

          ctx.fillStyle = '#981a1a'
          ctx.fillText(`${memberName}:`, node.x + 10, yOffset)

          if (!member.type.isPointer) {
            ctx.fillStyle = '#0451a5'
            ctx.fillText(String(member.value), node.x + 80, yOffset)
          } else {
            ctx.fillStyle = '#555'
            if (member.value === 0) {
              ctx.fillText('NULL', node.x + 80, yOffset)
            }
          }
          yOffset += 16
        }
      })

      const forwardEdgesBySource = new Map()
      const reverseTopEdgesBySource = new Map()
      const reverseBottomEdgesBySource = new Map()

      edges.forEach((edge) => {
        const fromNode = nodes.get(edge.from)
        const toNode = nodes.get(edge.to)
        if (fromNode && toNode) {
          if (fromNode.x > toNode.x) {
            // Reverse
            if (fromNode.y + fromNode.height / 2 > toNode.y + toNode.height) {
              // Source is visually below target
              if (!reverseBottomEdgesBySource.has(edge.from))
                reverseBottomEdgesBySource.set(edge.from, [])
              reverseBottomEdgesBySource.get(edge.from).push(edge)
            } else {
              // Source is visually above or level with target
              if (!reverseTopEdgesBySource.has(edge.from))
                reverseTopEdgesBySource.set(edge.from, [])
              reverseTopEdgesBySource.get(edge.from).push(edge)
            }
          } else {
            // Forward
            if (!forwardEdgesBySource.has(edge.from))
              forwardEdgesBySource.set(edge.from, [])
            forwardEdgesBySource.get(edge.from).push(edge)
          }
        }
      })

      forwardEdgesBySource.forEach((edgesFromNode, fromAddr) => {
        const fromNode = nodes.get(fromAddr)
        const numEdges = edgesFromNode.length
        const startY = fromNode.y + 22 + 10 // Start below header
        const availableHeight = fromNode.height - 22 - 20
        const step =
          numEdges > 1 ? availableHeight / (numEdges - 1) : availableHeight / 2

        edgesFromNode.forEach((edge, i) => {
          const toNode = nodes.get(edge.to)
          const fromX = fromNode.x + fromNode.width
          const fromY =
            numEdges === 1
              ? fromNode.y + fromNode.height / 2
              : startY + i * step
          const toX = toNode.x
          const toY = toNode.y + toNode.height / 2
          this.drawRightAngleArrow(fromX, fromY, toX, toY, edge.fromMember)
        })
      })

      reverseTopEdgesBySource.forEach((edgesFromNode, fromAddr) => {
        edgesFromNode.forEach((edge, i) => {
          const fromNode = nodes.get(fromAddr)
          const toNode = nodes.get(edge.to)
          this.drawReverseArrow(fromNode, toNode, edge.fromMember, i)
        })
      })

      reverseBottomEdgesBySource.forEach((edgesFromNode, fromAddr) => {
        edgesFromNode.forEach((edge, i) => {
          const fromNode = nodes.get(fromAddr)
          const toNode = nodes.get(edge.to)
          this.drawReverseBottomArrow(fromNode, toNode, edge.fromMember, i)
        })
      })

      if (nodes.size === 0 && this.app.state.interpreter) {
        this.drawText(i18n.get('dbg-null-value'))
      }
    }

    drawReverseBottomArrow(fromNode, toNode, label, index) {
      const { ctx } = this
      ctx.save()
      ctx.strokeStyle = '#555'
      ctx.lineWidth = 1.5
      ctx.fillStyle = ctx.strokeStyle

      const headlen = 8
      const downwardOffset = 20 + index * 12

      const fromX = fromNode.x + fromNode.width / 2
      const fromY = fromNode.y + fromNode.height
      const toX = toNode.x + toNode.width / 2
      const toY = toNode.y + toNode.height

      const p1 = { x: fromX, y: fromY }
      const p2 = { x: fromX, y: fromY + downwardOffset }
      const p3 = { x: toX, y: fromY + downwardOffset }
      const p4 = { x: toX, y: toY }

      ctx.beginPath()
      ctx.moveTo(p1.x, p1.y)
      ctx.lineTo(p2.x, p2.y)
      ctx.lineTo(p3.x, p3.y)
      ctx.lineTo(p4.x, p4.y)
      ctx.stroke()

      const angle = -Math.PI / 2 // Arrow pointing up
      ctx.beginPath()
      ctx.moveTo(p4.x, p4.y)
      ctx.lineTo(
        p4.x - headlen * Math.cos(angle - Math.PI / 6),
        p4.y - headlen * Math.sin(angle - Math.PI / 6),
      )
      ctx.lineTo(
        p4.x - headlen * Math.cos(angle + Math.PI / 6),
        p4.y - headlen * Math.sin(angle + Math.PI / 6),
      )
      ctx.closePath()
      ctx.fill()

      if (label) {
        ctx.fillStyle = '#333'
        ctx.font = '10px sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'top'
        ctx.fillText(label, p1.x + 5, p1.y + 2)
      }
      ctx.restore()
    }

    drawReverseArrow(fromNode, toNode, label, index) {
      const { ctx } = this
      ctx.save()
      ctx.strokeStyle = '#555'
      ctx.lineWidth = 1.5
      ctx.fillStyle = ctx.strokeStyle

      const headlen = 8
      const upwardOffset = 20 + index * 12

      const fromX = fromNode.x + fromNode.width / 2
      const fromY = fromNode.y
      const toX = toNode.x + toNode.width / 2
      const toY = toNode.y

      const p1 = { x: fromX, y: fromY }
      const p2 = { x: fromX, y: fromY - upwardOffset }
      const p3 = { x: toX, y: fromY - upwardOffset }
      const p4 = { x: toX, y: toY }

      ctx.beginPath()
      ctx.moveTo(p1.x, p1.y)
      ctx.lineTo(p2.x, p2.y)
      ctx.lineTo(p3.x, p3.y)
      ctx.lineTo(p4.x, p4.y)
      ctx.stroke()

      const angle = Math.PI / 2
      ctx.beginPath()
      ctx.moveTo(p4.x, p4.y)
      ctx.lineTo(
        p4.x - headlen * Math.cos(angle - Math.PI / 6),
        p4.y - headlen * Math.sin(angle - Math.PI / 6),
      )
      ctx.lineTo(
        p4.x - headlen * Math.cos(angle + Math.PI / 6),
        p4.y - headlen * Math.sin(angle + Math.PI / 6),
      )
      ctx.closePath()
      ctx.fill()

      if (label) {
        ctx.fillStyle = '#333'
        ctx.font = '10px sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(label, p1.x + 5, p1.y - 2)
      }
      ctx.restore()
    }

    drawRightAngleArrow(fromX, fromY, toX, toY, label) {
      const { ctx } = this
      ctx.save()
      ctx.strokeStyle = '#555'
      ctx.lineWidth = 1.5
      ctx.fillStyle = ctx.strokeStyle

      const headlen = 8
      const midX = fromX + (toX - fromX) / 2

      ctx.beginPath()
      ctx.moveTo(fromX, fromY)
      ctx.lineTo(midX, fromY)
      ctx.lineTo(midX, toY)
      ctx.lineTo(toX, toY)
      ctx.stroke()

      const angle = Math.atan2(0, toX - midX)
      ctx.beginPath()
      ctx.moveTo(toX, toY)
      ctx.lineTo(
        toX - headlen * Math.cos(angle - Math.PI / 6),
        toY - headlen * Math.sin(angle - Math.PI / 6),
      )
      ctx.lineTo(
        toX - headlen * Math.cos(angle + Math.PI / 6),
        toY - headlen * Math.sin(angle + Math.PI / 6),
      )
      ctx.closePath()
      ctx.fill()

      if (label) {
        ctx.fillStyle = '#333'
        ctx.font = '10px sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        ctx.fillText(label, fromX + 5, fromY - 4)
      }

      ctx.restore()
    }
  }

  class HeapView extends PanZoomCanvasView {
    constructor(options, app) {
      super(options.id, options, app)

      this.config.structType = options.config?.structType || 'int'
      this.tooltip = null
      this.layoutNodes = [] // Store calculated node positions and info
      this.recentUpdates = new Set()

      this.contentElement.appendChild(this.canvas)
      this.resizeObserver.observe(this.contentElement)

      this.canvas.addEventListener('mousemove', this.onMouseMove.bind(this))
      this.canvas.addEventListener('mouseout', () => {
        if (this.tooltip) {
          this.tooltip = null
          this.render()
        }
      })

      this.render()
    }

    _getElementInfo(interpreter) {
      if (!interpreter)
        return { elementSize: 4, typeInfo: null, displayMember: null }

      const typeName = this.config.structType
      if (typeName === 'int') {
        return { elementSize: 4, typeInfo: null, displayMember: null }
      }

      const typeInfo = interpreter.types[typeName]
      if (!typeInfo) {
        throw new Error(`Unknown struct type for HeapView: ${typeName}`)
      }

      const displayMember =
        Object.keys(typeInfo.members).find((m) => {
          const member = typeInfo.members[m]
          return member.type.name === 'int' && !member.type.isPointer
        }) || Object.keys(typeInfo.members)[0]

      return { elementSize: typeInfo.size, typeInfo, displayMember }
    }

    onMouseMove(e) {
      if (this.layoutNodes.length === 0) return
      const rect = this.canvas.getBoundingClientRect()

      const mouseX = (e.clientX - rect.left - this.viewX) / this.scale
      const mouseY = (e.clientY - rect.top - this.viewY) / this.scale

      let closestNode = null
      let minDistance = 18 // Node radius

      for (const node of this.layoutNodes) {
        const distance = Math.sqrt(
          Math.pow(mouseX - node.x, 2) + Math.pow(mouseY - node.y, 2),
        )
        if (distance < minDistance) {
          minDistance = distance
          closestNode = node
        }
      }

      const needsRender = this.tooltip !== closestNode
      this.tooltip = closestNode
      if (needsRender) {
        this.render()
      }
    }

    reset() {
      this.layoutNodes = []
      this.recentUpdates.clear()
      super.reset()
    }

    async onMemoryAccess(op) {
      const interpreter = this.app.state.interpreter
      if (!interpreter) return

      const { elementSize } = this._getElementInfo(interpreter)
      if (elementSize === 0) return

      const endAddress = this.startAddress + this.size
      if (op.address < this.startAddress || op.address >= endAddress) {
        return
      }

      if (
        (op.type === 'read' && !this.config.watchRead) ||
        (op.type === 'write' && !this.config.watchWrite)
      ) {
        return
      }

      const index = Math.floor((op.address - this.startAddress) / elementSize)
      const elementAddress = this.startAddress + index * elementSize

      this.recentUpdates.add(elementAddress)

      const renderAndUpdate = () => {
        if (this.element.isConnected) {
          this.render()
        }
        setTimeout(() => {
          this.recentUpdates.delete(elementAddress)
          if (this.element.isConnected) {
            requestAnimationFrame(() => this.render())
          }
        }, 500)
      }

      if (this.config.delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.config.delay))
      }

      renderAndUpdate()

      if (this.config.breakOnAccess) {
        interpreter.debuggerState = 'step_into'
      }
    }

    async render() {
      if (!this.ctx || !this.logicalWidth) return

      const { ctx } = this

      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      const dpr = window.devicePixelRatio || 1
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
      ctx.scale(dpr, dpr)

      ctx.translate(this.viewX, this.viewY)
      ctx.scale(this.scale, this.scale)

      const interpreter = this.app.state.interpreter
      if (!interpreter || this.size === 0) {
        ctx.fillStyle = '#888'
        ctx.font = '12px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        const centerX = (this.logicalWidth / 2 - this.viewX) / this.scale
        const centerY = (this.logicalHeight / 2 - this.viewY) / this.scale
        ctx.fillText('Heap view inactive or size is 0', centerX, centerY)
        ctx.restore()
        return
      }

      try {
        const { elementSize, typeInfo, displayMember } =
          this._getElementInfo(interpreter)
        if (elementSize > 0) {
          await this.layoutAndDrawHeap(
            interpreter,
            elementSize,
            typeInfo,
            displayMember,
          )
        }
      } catch (e) {
        ctx.fillStyle = 'red'
        ctx.font = '12px sans-serif'
        ctx.textAlign = 'center'
        const centerX = (this.logicalWidth / 2 - this.viewX) / this.scale
        const centerY = (this.logicalHeight / 2 - this.viewY) / this.scale
        ctx.fillText(`Error: ${e.message}`, centerX, centerY)
        console.error('HeapView Error:', e)
      }

      ctx.restore()
    }

    async layoutAndDrawHeap(interpreter, elementSize, typeInfo, displayMember) {
      const NODE_RADIUS = 18
      const HORIZONTAL_SPACING = 50
      const VERTICAL_SPACING = 60

      this.layoutNodes = []

      const numElements = Math.floor(this.size / elementSize)

      for (let i = 0; i < numElements; i++) {
        const level = Math.floor(Math.log2(i + 1))
        const posInLevel = i - (Math.pow(2, level) - 1)
        const nodesInLevel = Math.pow(2, level)
        const levelWidth = (nodesInLevel - 1) * HORIZONTAL_SPACING

        const x = posInLevel * HORIZONTAL_SPACING - levelWidth / 2
        const y = level * VERTICAL_SPACING

        const address = this.startAddress + i * elementSize
        let value

        if (typeInfo) {
          const memberInfo = typeInfo.members[displayMember]
          if (!memberInfo) {
            value = 'N/A'
          } else {
            const valueAddress = address + memberInfo.offset
            value = await interpreter.readMem(valueAddress, true)
          }
        } else {
          value = await interpreter.readMem(address, true)
        }

        this.layoutNodes.push({ x, y, value, index: i, address })
      }

      const { ctx } = this

      ctx.strokeStyle = '#aaa'
      ctx.lineWidth = 1.5
      this.layoutNodes.forEach((node, i) => {
        if (i === 0) return
        const parentIndex = Math.floor((i - 1) / 2)
        const parentNode = this.layoutNodes[parentIndex]
        if (parentNode) {
          ctx.beginPath()
          ctx.moveTo(parentNode.x, parentNode.y)
          ctx.lineTo(node.x, node.y)
          ctx.stroke()
        }
      })

      this.layoutNodes.forEach((node) => {
        ctx.beginPath()
        ctx.arc(node.x, node.y, NODE_RADIUS, 0, 2 * Math.PI)

        const isBlinking = this.recentUpdates.has(node.address)
        if (isBlinking) {
          ctx.fillStyle = 'rgba(215, 58, 73, 0.3)'
        } else {
          ctx.fillStyle = '#fff'
        }

        ctx.fill()
        ctx.strokeStyle =
          this.tooltip === node ? 'var(--vscode-accent)' : '#555'
        ctx.lineWidth = this.tooltip === node ? 2.5 : 1.5
        ctx.stroke()

        ctx.fillStyle = '#333'
        ctx.font = 'bold 12px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(node.value), node.x, node.y)
      })

      if (this.tooltip) {
        const { x, y, value, index, address } = this.tooltip
        const text = `Idx: ${index}, Addr: 0x${address.toString(16)}, Val: ${value}`

        ctx.font = '11px sans-serif'
        const textMetrics = ctx.measureText(text)
        const rectX = x - (textMetrics.width + 10) / 2
        const rectY = y - NODE_RADIUS - 22

        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'
        ctx.fillRect(rectX, rectY, textMetrics.width + 10, 18)
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.fillText(text, x, y - NODE_RADIUS - 13)
      }
    }
  }

  class BitmapView extends CanvasView {
    constructor(options, app) {
      super(options.id, options, app)
      this.config.width = options.config?.width || 32
      this.config.height = options.config?.height || 32

      // Override CanvasView's default logical dimensions
      this.logicalWidth = this.config.width
      this.logicalHeight = this.config.height
      this.setupCanvas() // Initial setup
    }

    // Override setupCanvas to use bitmap dimensions
    setupCanvas() {
      const dpr = window.devicePixelRatio || 1
      const containerWidth = this.contentElement.clientWidth
      if (containerWidth === 0) return // Don't render if not visible

      const aspectRatio = this.config.width / this.config.height
      this.logicalWidth = containerWidth
      this.logicalHeight = containerWidth / aspectRatio

      this.canvas.width = Math.round(this.logicalWidth * dpr)
      this.canvas.height = Math.round(this.logicalHeight * dpr)

      this.canvas.style.width = `${this.logicalWidth}px`
      this.canvas.style.height = `${this.logicalHeight}px`

      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    render() {
      if (!this.ctx || this.config.width <= 0 || this.config.height <= 0) return

      const { ctx } = this
      const { width, height } = this.config

      // Use an offscreen canvas for better performance when drawing pixel-by-pixel
      const offscreenCanvas = document.createElement('canvas')
      offscreenCanvas.width = width
      offscreenCanvas.height = height
      const offscreenCtx = offscreenCanvas.getContext('2d')

      const imageData = offscreenCtx.createImageData(width, height)
      const data = imageData.data

      const numPixels = width * height
      for (let i = 0; i < numPixels; i++) {
        const address = this.startAddress + i * 4
        const val = this.memoryData.get(address) || 0 // Default to black if no data

        // Interpret integer as RGBA (AABBGGRR format)
        const r = (val >> 0) & 0xff
        const g = (val >> 8) & 0xff
        const b = (val >> 16) & 0xff
        const a = (val >> 24) & 0xff

        const pixelIndex = i * 4
        data[pixelIndex + 0] = r
        data[pixelIndex + 1] = g
        data[pixelIndex + 2] = b
        data[pixelIndex + 3] = a
      }

      offscreenCtx.putImageData(imageData, 0, 0)

      // Draw the offscreen canvas to the visible one, scaling it up
      ctx.imageSmoothingEnabled = false // Keep pixels sharp
      ctx.clearRect(0, 0, this.logicalWidth, this.logicalHeight)
      ctx.drawImage(
        offscreenCanvas,
        0,
        0,
        this.logicalWidth,
        this.logicalHeight,
      )
    }
  }

  App.init()
})
