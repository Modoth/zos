import { t } from './i18n/i18n.js'
import { libraries } from './libraries/index.js'
import { GameEngine } from './game/GameEngine.js'
import { AsyncController } from './game/controllers/AsyncController.js'
import { loadLocaleData, setLocale } from './i18n/i18n.js'

/**
 * A simple hashing function to convert a string into a number for the seed.
 * @param {string} str The string to hash.
 * @returns {number} A 32-bit integer hash.
 */
function stringToSeed(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash |= 0 // Convert to 32bit integer
  }
  return hash
}

/**
 * Creates a seeded pseudo-random number generator (PRNG).
 * We use the mulberry32 algorithm, which is simple and effective for this purpose.
 * @param {number} seed The initial seed.
 * @returns {function(): number} A function that returns a random number between 0 and 1, just like Math.random().
 */
function seededRandom(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class App {
  constructor(root) {
    this.root = root
    // DOM Elements
    this.appContainer = document.querySelector('.app-container')
    this.librarySelectionOverlay = document.getElementById(
      'library-selection-overlay',
    )
    this.libraryListEl = document.getElementById('library-list')
    this.outputEl = document.getElementById('game-output')
    this.actionsEl = document.getElementById('game-actions')
    this.minimapCanvas = document.getElementById('minimapCanvas')
    this.minimapCtx = this.minimapCanvas.getContext('2d')
    this.minimapSubtitle = document.getElementById('minimapSubtitle')
    this.characterInfoContainer = document.getElementById(
      'character-info-container',
    )
    this.topHeader = document.getElementById('topHeader')
    this.topHeaderTitle = document.getElementById('topHeaderTitle')
    this.themeStyleLink = document.getElementById('theme-style')

    // Input Overlays
    this.bookReaderOverlay = document.getElementById('book-reader-overlay')
    this.bookReaderTitle = document.getElementById('book-reader-title')
    this.bookReaderIframe = document.getElementById('book-reader-iframe')
    this.bookReaderCloseBtn = document.getElementById('book-reader-close')

    this.textInputOverlay = document.getElementById('text-input-overlay')
    this.textInputTitle = document.getElementById('text-input-title')
    this.textInputField = document.getElementById('text-input-field')
    this.textInputCancelBtn = document.getElementById('text-input-cancel')
    this.textInputSubmitBtn = document.getElementById('text-input-submit')

    this.tableInputOverlay = document.getElementById('table-input-overlay')
    this.tableInputTitle = document.getElementById('table-input-title')
    this.tableInputContent = document.getElementById('table-input-content')
    this.tableInputAddRowBtn = document.getElementById('table-input-add-row')
    this.tableInputCancelBtn = document.getElementById('table-input-cancel')
    this.tableInputSubmitBtn = document.getElementById('table-input-submit')

    this.sliderInputOverlay = document.getElementById('slider-input-overlay')
    this.sliderInputTitle = document.getElementById('slider-input-title')
    this.sliderInputField = document.getElementById('slider-input-field')
    this.sliderInputValueLabel = document.getElementById(
      'slider-input-value-label',
    )
    this.sliderInputCancelBtn = document.getElementById('slider-input-cancel')
    this.sliderInputSubmitBtn = document.getElementById('slider-input-submit')

    // Templates
    this.templates = {
      characterContent: document.getElementById('character-content-template'),
      propertyGroup: document.getElementById('property-group-template'),
      infoItem: document.getElementById('info-item-template'),
      actionButton: document.getElementById('action-button-template'),
    }

    // State
    this.subtitleTimeout = null
    this.locationPositions = new Map()
    this.minimapClickableAreas = []
    this.activeCharacterId = null
    this._librarySelectionHandler = null
    this.layoutSeed = 0

    // Minimap animation state
    this.lastPlayerLocationId = null
    this.minimapAnimation = {
      startTime: 0,
      duration: 400, // ms
      isActive: false,
      from: { scale: 1, translateX: 0, translateY: 0 },
      to: { scale: 1, translateX: 0, translateY: 0 },
      fadingInLocs: new Set(),
      fadingOutLocs: new Set(),
    }
    this.playerMoveAnimation = {
      startTime: 0,
      duration: 400, // Sync with camera animation
      isActive: false,
      fromPos: { x: 0, y: 0 },
      toPos: { x: 0, y: 0 },
    }
    this.currentMinimapTransform = { scale: 1, translateX: 0, translateY: 0 }
    this.pulseAnimation = {
      startTime: 0,
      duration: 1500, // 1.5s for a full pulse
    }
    this.currentPulseValue = 0

    // Core Components
    this.engine = null
    this.playerController = null

    this.addEventListeners()
    this.init()
  }

  setupStaticUI(libraryData) {
    const locales = libraryData.locales
    loadLocaleData(locales)

    const availableLocales = Object.keys(locales)
    if (availableLocales.includes('zh-CN')) {
      setLocale('zh-CN')
    } else if (availableLocales.length > 0) {
      setLocale(availableLocales[0])
    }

    document.querySelectorAll('[data-lang-key]').forEach((element) => {
      const key = element.dataset.langKey
      const fallback = element.textContent
      element.textContent = t(key, fallback)
    })
    this.topHeaderTitle.innerText = libraryData.title
      ? ` - ${libraryData.title}`
      : ''
  }

  addEventListeners() {
    this.minimapCanvas.addEventListener(
      'click',
      this.handleMinimapClick.bind(this),
    )
    window.addEventListener('resize', this.resizeMinimap.bind(this))
    this.topHeader.addEventListener('click', () => {
      // If a game is in progress, show library selection for changing themes.
      if (this.engine) {
        this.showLibrarySelection(true)
      }
    })
  }

  async init() {
    // Setup menus first, they might rely on base translations loaded from the first library
    if (libraries.length > 0) {
      try {
        const firstLibraryInfo = libraries[0]
        if (firstLibraryInfo) {
          const libraryModule = await firstLibraryInfo.module()
          if (libraryModule.libraryData.theme) {
            this.themeStyleLink.href = libraryModule.libraryData.theme
          }
          this.setupStaticUI(libraryModule.libraryData)
        }
      } catch (e) {
        console.error('Failed to load first library for initial UI:', e)
      }
    }

    if (typeof $window !== 'undefined' && $window.registerMenus) {
      $window.registerMenus(
        globalThis.$file?.write
          ? {
              id: 'save-game',
              key: 'M-S',
              name: t('saveGame', 'Save Game'),
              execute: async ({ menu }) => {
                if (
                  typeof $file === 'undefined' ||
                  !$file.write ||
                  !this.engine
                )
                  return
                menu.enabled = true
                try {
                  await this.saveGame()
                } finally {
                  menu.enabled = false
                }
              },
            }
          : undefined,
      )
    }
    await this.loadAndStartGame()

    this.pulseAnimation.startTime = performance.now()
    requestAnimationFrame(this.animatePulse.bind(this))
  }

  async loadAndStartGame() {
    let loadedData = null
    if (typeof $file !== 'undefined' && $file.read) {
      try {
        const buffer = await $file.read()
        if (buffer && buffer.byteLength > 0) {
          const json = new TextDecoder().decode(buffer)
          loadedData = JSON.parse(json)
        }
        const filePath = await $file.path()
        loadedData.fileName = filePath.split('/').pop().split('.')[0]
      } catch (e) {
        console.warn('Could not read or parse game data file.', e)
      }
    }

    // If we have loaded data with an engineState, we use it.
    // Otherwise, we start a new game by showing the library selection.
    if (
      loadedData &&
      loadedData.engineState &&
      loadedData.libraryId &&
      loadedData.world &&
      loadedData.items &&
      loadedData.characters
    ) {
      if (!libraries.some((l) => l.id === loadedData.libraryId)) {
        console.warn(
          `Saved libraryId "${loadedData.libraryId}" not found. Starting new game.`,
        )
        this.newGame()
      } else {
        await this._initializeGameWithData(loadedData)
      }
    } else {
      this.newGame()
    }
  }

  newGame() {
    // Stop the current engine if it exists, to ensure a clean start
    if (this.engine) {
      this.engine.isRunning = false
      this.engine = null
    }
    this.showLibrarySelection(false)
  }

  showLibrarySelection(isChangingTheme = false) {
    this.appContainer.classList.add('hidden')
    this.librarySelectionOverlay.classList.remove('hidden')
    this.libraryListEl.innerHTML = ''

    libraries.forEach((library) => {
      const libraryItem = document.createElement('div')
      libraryItem.className = 'library-item'
      libraryItem.textContent = library.name
      libraryItem.dataset.libraryId = library.id
      this.libraryListEl.appendChild(libraryItem)
    })

    // Make sure to remove old listener to avoid memory leaks and multiple triggers
    if (this._librarySelectionHandler) {
      this.libraryListEl.removeEventListener(
        'click',
        this._librarySelectionHandler,
      )
    }

    this._librarySelectionHandler = async (e) => {
      const libraryId = e.target.dataset.libraryId
      if (!libraryId) return

      if (isChangingTheme && this.engine) {
        // Changing theme of an existing game. Save with new libraryId and reload.
        this.engine.isRunning = false // Stop game loop

        const engineState = this.engine.serialize()
        engineState.ui = {
          activeCharacterId: this.activeCharacterId || this.engine.player.id,
        }

        const characterDefinitions = this.engine.characters.map((char) => {
          return {
            id: char.id,
            name: char.name,
            type: char.type,
            agents: Array.from(char.agents.keys()),
            locationId: char.getAgent('geo')?.location.id,
            items: char.getAgent('item')?.backpack.map((i) => i.id) || [],
          }
        })

        const gameData = {
          libraryId: libraryId, // Use the NEW library ID
          world: this.engine.systems.get('geo').serialize().world,
          items: this.engine.systems.get('item').serialize().itemDefinitions,
          characters: characterDefinitions,
          engineState: engineState,
        }

        if (typeof $file !== 'undefined' && $file.write) {
          const jsonState = JSON.stringify(gameData, null, 2)
          await $file.write(new TextEncoder().encode(jsonState).buffer)
          window.location.reload()
        } else {
          console.error('File writing is not available. Cannot change library.')
          // Hide overlay and resume game if save is not possible.
          this.librarySelectionOverlay.classList.add('hidden')
          this.appContainer.classList.remove('hidden')
          this.engine.isRunning = true
        }
      } else {
        // Starting a new game from scratch.
        const libraryInfo = libraries.find((s) => s.id === libraryId)
        const libraryModule = await libraryInfo.module()
        const libLibraryData = libraryModule.libraryData

        const gameData = {
          libraryId: libLibraryData.id,
          world: libLibraryData.template.world,
          items: libLibraryData.template.items,
          characters: libLibraryData.template.characters,
          engineState: null, // No engine state for a new game
        }
        await this._initializeGameWithData(gameData)
      }
    }

    this.libraryListEl.addEventListener('click', this._librarySelectionHandler)
  }

  async loadLibrary(libraryId) {
    const libraryInfo = libraries.find((s) => s.id === libraryId)
    if (!libraryInfo) throw new Error(`Library not found: ${libraryId}`)
    const libraryModule = await libraryInfo.module()
    return libraryModule.libraryData
  }

  async _initializeGameWithData(data) {
    const loadedLibraryData = await this.loadLibrary(data.libraryId)

    if (loadedLibraryData.theme) {
      this.themeStyleLink.href = loadedLibraryData.theme
    }

    // libraryData now gets its core definitions from `data`, which is either
    // from a save file or constructed for a new/changed game.
    const libraryData = {
      id: data.libraryId,
      name: loadedLibraryData.name,
      title: data.fileName,
      readerConfig: loadedLibraryData.reader,
      locales: loadedLibraryData.locales,
      time: loadedLibraryData.time,
      world: data.world,
      items: data.items,
      characters: data.characters,
    }

    await this._initializeGame(libraryData, data.engineState)
  }

  _commonGameSetup() {
    this.outputEl.innerHTML = ''
    this.actionsEl.innerHTML = ''
    this.characterInfoContainer.innerHTML = ''
    this.activeCharacterId = null
    this.locationPositions.clear()

    const contentEl = this.templates.characterContent.content.cloneNode(true)
    this.characterInfoContainer.appendChild(contentEl)

    const updateUICallback = () => {
      if (!this.engine) return
      this.drawMinimap()
      this.updateCharacterInfoPanel()
    }

    this.playerController = new AsyncController(
      this.outputEl,
      this.actionsEl,
      this.showSubtitle.bind(this),
      updateUICallback,
      this.showCharacterInfo.bind(this),
      this.showBookReader.bind(this),
      this.recalculateMinimapLayout.bind(this),
      this.promptForText.bind(this),
      this.promptForTable.bind(this),
      this.promptForSlider.bind(this),
      this.templates.actionButton,
    )
  }

  async _initializeGame(libraryData, engineState = null) {
    if (typeof $file?.path === 'function') {
      try {
        const path = await $file.path()
        this.layoutSeed = stringToSeed(path)
      } catch (e) {
        console.warn(
          'Could not get file path for seed, falling back to library ID.',
          e,
        )
        this.layoutSeed = stringToSeed(libraryData.id)
      }
    } else {
      this.layoutSeed = stringToSeed(libraryData.id)
    }

    this.librarySelectionOverlay.classList.add('hidden')
    this.appContainer.classList.remove('hidden')

    this.readerConfig = libraryData.readerConfig
    this.setupStaticUI(libraryData)
    this._commonGameSetup()

    this.engine = new GameEngine(libraryData)
    if (engineState) {
      this.engine.deserialize(engineState, this.playerController)
    } else {
      this.engine.start(this.playerController)
    }
    this._finishGameSetup(engineState)
  }

  _finishGameSetup(engineState = null) {
    const initialCharId =
      engineState?.ui?.activeCharacterId || this.engine.player.id
    const initialChar =
      this.engine.characters.find((c) => c.id === initialCharId) ||
      this.engine.player
    this.showCharacterInfo(initialChar)
    this.playerController.updateUI()
    this.resizeMinimap() // Set initial size
  }

  async saveGame() {
    if (!this.engine || typeof $file === 'undefined' || !$file.write) return

    const engineState = this.engine.serialize()
    engineState.ui = {
      activeCharacterId: this.activeCharacterId || this.engine.player.id,
    }

    // Create character definitions from the live character objects
    const characterDefinitions = this.engine.characters.map((char) => {
      return {
        id: char.id,
        name: char.name,
        type: char.type,
        agents: Array.from(char.agents.keys()),
        locationId: char.getAgent('geo')?.location.id,
        items: char.getAgent('item')?.backpack.map((i) => i.id) || [],
      }
    })

    const dataToSave = {
      libraryId: this.engine.libraryData.id,
      world: this.engine.systems.get('geo').serialize().world,
      items: this.engine.systems.get('item').serialize().itemDefinitions,
      characters: characterDefinitions,
      engineState: engineState,
    }

    const jsonState = JSON.stringify(dataToSave, null, 2)
    await $file.write(new TextEncoder().encode(jsonState).buffer)
  }

  showSubtitle(html) {
    clearTimeout(this.subtitleTimeout)
    this.minimapSubtitle.innerHTML = html
    this.minimapSubtitle.classList.add('visible')
    this.subtitleTimeout = setTimeout(() => {
      this.minimapSubtitle.classList.remove('visible')
    }, 4000)
  }

  async showBookReader(book, onComplete) {
    this.bookReaderTitle.textContent = book.name
    this.bookReaderOverlay.classList.remove('hidden')

    // Reset iframe
    this.bookReaderIframe.src = 'about:blank'
    delete this.bookReaderIframe.srcdoc

    if (book.meta.id) {
      let id = book.meta.id
      if (this.readerConfig?.themes) {
        try {
          const ids = JSON.parse(id)
          if (typeof ids[ids.length - 1] !== 'object') {
            ids.push({})
          }
          const cfg = ids[ids.length - 1]
          cfg.args = cfg.args ?? {}
          cfg.args.themes = this.readerConfig.themes
          id = JSON.stringify(ids)
        } catch (error) {}
        this.bookReaderIframe.src = `/static/entry.html?embedui#${id}`
      }
    } else if (book.meta && book.meta.url) {
      this.bookReaderIframe.src = book.meta.url
    } else if (book.meta.content) {
      this.bookReaderIframe.srcdoc = `<pre style="white-space: pre-wrap; word-break: break-word;">${book.meta.content}</pre>`
    } else {
      this.bookReaderIframe.srcdoc = '(Empty Book)'
    }

    const closeHandler = () => {
      cleanup()
      if (onComplete) {
        onComplete()
      }
    }

    const cleanup = () => {
      this.bookReaderOverlay.classList.add('hidden')
      this.bookReaderIframe.src = 'about:blank'
      delete this.bookReaderIframe.srcdoc
      this.bookReaderCloseBtn.removeEventListener('click', closeHandler)
    }

    this.bookReaderCloseBtn.addEventListener('click', closeHandler)
  }

  async promptForText(title, defaultValue = '') {
    return new Promise((resolve) => {
      this.textInputTitle.textContent = title
      this.textInputField.value = defaultValue
      this.textInputOverlay.classList.remove('hidden')
      this.textInputField.focus()
      this.textInputField.select()

      const cleanup = () => {
        this.textInputOverlay.classList.add('hidden')
        this.textInputSubmitBtn.removeEventListener('click', submitHandler)
        this.textInputCancelBtn.removeEventListener('click', cancelHandler)
        this.textInputField.removeEventListener('keydown', keydownHandler)
      }

      const submitHandler = () => {
        cleanup()
        resolve(this.textInputField.value)
      }

      const cancelHandler = () => {
        cleanup()
        resolve(null)
      }

      const keydownHandler = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          submitHandler()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          cancelHandler()
        }
      }

      this.textInputSubmitBtn.addEventListener('click', submitHandler)
      this.textInputCancelBtn.addEventListener('click', cancelHandler)
      this.textInputField.addEventListener('keydown', keydownHandler)
    })
  }

  async promptForTable(title, defaultValue = []) {
    return new Promise((resolve) => {
      this.tableInputTitle.textContent = title
      this.tableInputOverlay.classList.remove('hidden')

      let currentData = JSON.parse(JSON.stringify(defaultValue)) // Deep copy

      const renderTable = () => {
        let tableHTML =
          '<table><thead><tr><th>Key</th><th>Value</th><th></th></tr></thead><tbody>'
        currentData.forEach((row, index) => {
          tableHTML += `
                    <tr>
                        <td><input type="text" class="table-key-input" data-index="${index}" value="${row.key || ''}"></td>
                        <td><input type="text" class="table-value-input" data-index="${index}" value="${row.value || ''}"></td>
                        <td><button class="delete-row-button" data-index="${index}">&times;</button></td>
                    </tr>
                `
        })
        tableHTML += '</tbody></table>'
        this.tableInputContent.innerHTML = tableHTML
      }

      renderTable()

      const addRowHandler = () => {
        currentData.push({ key: '', value: '' })
        renderTable()
      }

      const contentClickHandler = (e) => {
        if (e.target.matches('.delete-row-button')) {
          const index = parseInt(e.target.dataset.index, 10)
          currentData.splice(index, 1)
          renderTable()
        }
      }

      const submitHandler = () => {
        const result = []
        const rows = this.tableInputContent.querySelectorAll('tbody tr')
        rows.forEach((row) => {
          const keyInput = row.querySelector('.table-key-input')
          const valueInput = row.querySelector('.table-value-input')
          if (keyInput && valueInput && keyInput.value.trim() !== '') {
            result.push({ key: keyInput.value.trim(), value: valueInput.value })
          }
        })
        cleanup()
        resolve(result)
      }

      const cancelHandler = () => {
        cleanup()
        resolve(null)
      }

      const cleanup = () => {
        this.tableInputOverlay.classList.add('hidden')
        this.tableInputSubmitBtn.removeEventListener('click', submitHandler)
        this.tableInputCancelBtn.removeEventListener('click', cancelHandler)
        this.tableInputAddRowBtn.removeEventListener('click', addRowHandler)
        this.tableInputContent.removeEventListener('click', contentClickHandler)
      }

      this.tableInputSubmitBtn.addEventListener('click', submitHandler)
      this.tableInputCancelBtn.addEventListener('click', cancelHandler)
      this.tableInputAddRowBtn.addEventListener('click', addRowHandler)
      this.tableInputContent.addEventListener('click', contentClickHandler)
    })
  }

  async promptForSlider(title, defaultValue = 50) {
    return new Promise((resolve) => {
      this.sliderInputTitle.textContent = title
      this.sliderInputField.value = defaultValue
      this.sliderInputValueLabel.textContent = `${defaultValue}%`
      this.sliderInputOverlay.classList.remove('hidden')
      this.sliderInputField.focus()

      const updateLabel = () => {
        this.sliderInputValueLabel.textContent = `${this.sliderInputField.value}%`
      }

      const cleanup = () => {
        this.sliderInputOverlay.classList.add('hidden')
        this.sliderInputSubmitBtn.removeEventListener('click', submitHandler)
        this.sliderInputCancelBtn.removeEventListener('click', cancelHandler)
        this.sliderInputField.removeEventListener('input', updateLabel)
      }

      const submitHandler = () => {
        cleanup()
        resolve(parseInt(this.sliderInputField.value, 10))
      }

      const cancelHandler = () => {
        cleanup()
        resolve(null)
      }

      this.sliderInputField.addEventListener('input', updateLabel)
      this.sliderInputSubmitBtn.addEventListener('click', submitHandler)
      this.sliderInputCancelBtn.addEventListener('click', cancelHandler)
    })
  }

  recalculateMinimapLayout() {
    this.locationPositions.clear()
  }

  resizeMinimap() {
    const { minimapCanvas: canvas } = this
    const dpr = window.devicePixelRatio || 1

    const cssWidth = canvas.parentElement.clientWidth
    const cssHeight = (cssWidth * 3) / 4

    canvas.style.width = `${cssWidth}px`
    canvas.style.height = `${cssHeight}px`

    const newWidth = Math.round(cssWidth * dpr)
    const newHeight = Math.round(cssHeight * dpr)

    if (canvas.width !== newWidth || canvas.height !== newHeight) {
      canvas.width = newWidth
      canvas.height = newHeight
      this.locationPositions.clear() // Force recalculation
    }
    this.drawMinimap()
  }

  calculateMinimapLayout() {
    if (!this.engine || !this.engine.systems.get('geo')) return

    const random = seededRandom(this.layoutSeed)

    const { world } = this.engine.systems.get('geo')
    if (world.length === 0) return

    this.locationPositions.clear()

    const nodes = world.map((loc) => ({
      id: loc.id,
      loc: loc,
      x: random() * 1000 - 500, // Use the seeded random function
      y: random() * 1000 - 500, // Use the seeded random function
      vx: 0,
      vy: 0,
    }))
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))

    // --- Simulation Constants ---
    const iterations = 300
    const kRepel = 250000 // Repulsion strength
    const kAttract = 0.05 // Attraction strength (spring constant)
    const idealDist = 250 // Ideal distance for springs
    const damping = 0.85 // Slows down movement over time

    // --- Simulation Loop ---
    for (let i = 0; i < iterations; i++) {
      nodes.forEach((n) => {
        n.fx = 0
        n.fy = 0
      })

      // 1. Calculate Repulsive Forces (Coulomb's Law)
      for (let j = 0; j < nodes.length; j++) {
        for (let k = j + 1; k < nodes.length; k++) {
          const nodeA = nodes[j]
          const nodeB = nodes[k]
          const dx = nodeA.x - nodeB.x
          const dy = nodeA.y - nodeB.y
          let distSq = dx * dx + dy * dy
          if (distSq < 1) distSq = 1
          const dist = Math.sqrt(distSq)

          const force = kRepel / distSq
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force

          nodeA.fx += fx
          nodeA.fy += fy
          nodeB.fx -= fx
          nodeB.fy -= fy
        }
      }

      // 2. Calculate Attractive Forces (Hooke's Law)
      for (const nodeA of nodes) {
        ;(nodeA.loc.neighbors || []).forEach((neighborLoc) => {
          const nodeB = nodeMap.get(neighborLoc.id)
          if (!nodeB) return

          const dx = nodeB.x - nodeA.x
          const dy = nodeB.y - nodeA.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1

          const force = kAttract * (dist - idealDist)
          const fx = (dx / dist) * force
          const fy = (dy / dist) * force

          nodeA.fx += fx
          nodeA.fy += fy
        })
      }

      // 3. Update Positions
      for (const node of nodes) {
        node.vx = (node.vx + node.fx) * damping
        node.vy = (node.vy + node.fy) * damping
        node.x += node.vx
        node.y += node.vy
      }
    }

    // --- Center the graph --- //
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    nodes.forEach((node) => {
      minX = Math.min(minX, node.x)
      maxX = Math.max(maxX, node.x)
      minY = Math.min(minY, node.y)
      maxY = Math.max(maxY, node.y)
    })

    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2

    nodes.forEach((node) => {
      this.locationPositions.set(node.id, {
        x: node.x - centerX,
        y: node.y - centerY,
      })
    })
  }

  animatePulse(timestamp) {
    if (!this.engine) {
      requestAnimationFrame(this.animatePulse.bind(this))
      return
    }
    const elapsed = timestamp - this.pulseAnimation.startTime
    const progress =
      (elapsed % this.pulseAnimation.duration) / this.pulseAnimation.duration
    // Linear triangle wave for 0 -> 1 -> 0
    this.currentPulseValue = progress < 0.5 ? 2 * progress : 2 * (1 - progress)

    // If a move animation isn't active, we need to manually trigger a redraw for the pulse
    if (!this.minimapAnimation.isActive) {
      this.renderMinimapScene(this.currentMinimapTransform, 1)
    }
    requestAnimationFrame(this.animatePulse.bind(this))
  }

  _calculateVisibleLocations(location, geoSystem) {
    if (!location) return new Set()
    const getConnections = (loc) => (loc ? loc.neighbors || [] : [])

    const visible = new Set()
    visible.add(location)
    getConnections(location).forEach((l) => visible.add(l))
    return visible
  }

  drawMinimap() {
    if (!this.engine || this.minimapAnimation.isActive) {
      return
    }

    const { player } = this.engine
    const geoSystem = this.engine.systems.get('geo')
    if (!geoSystem) return

    const playerLoc = player.getAgent('geo')?.location
    if (!playerLoc) return

    if (this.locationPositions.size === 0) {
      this.calculateMinimapLayout()
      if (this.locationPositions.size === 0) return
    }

    const locationChanged =
      this.lastPlayerLocationId && this.lastPlayerLocationId !== playerLoc.id

    if (locationChanged) {
      const oldPlayerLoc = geoSystem.locationMap.get(this.lastPlayerLocationId)
      const oldVisible = this._calculateVisibleLocations(
        oldPlayerLoc,
        geoSystem,
      )
      const newVisible = this._calculateVisibleLocations(playerLoc, geoSystem)

      this.minimapAnimation.fadingInLocs = new Set(
        [...newVisible].filter((x) => !oldVisible.has(x)).map((l) => l.id),
      )
      this.minimapAnimation.fadingOutLocs = new Set(
        [...oldVisible].filter((x) => !newVisible.has(x)).map((l) => l.id),
      )

      const animStartTime = performance.now()

      const fromPos = this.locationPositions.get(oldPlayerLoc.id)
      const toPos = this.locationPositions.get(playerLoc.id)
      if (fromPos && toPos) {
        this.playerMoveAnimation.fromPos = fromPos
        this.playerMoveAnimation.toPos = toPos
        this.playerMoveAnimation.startTime = animStartTime
        this.playerMoveAnimation.duration = this.minimapAnimation.duration
        this.playerMoveAnimation.isActive = true
      }

      this.minimapAnimation.from = this.currentMinimapTransform
      this.minimapAnimation.to = this.calculateMinimapTransform(playerLoc)
      this.minimapAnimation.startTime = animStartTime
      this.minimapAnimation.isActive = true

      requestAnimationFrame(this.animateMinimap.bind(this))
    } else {
      const newTransform = this.calculateMinimapTransform(playerLoc)
      this.renderMinimapScene(newTransform, 1)
      this.currentMinimapTransform = newTransform
    }

    this.lastPlayerLocationId = playerLoc.id
  }

  animateMinimap(timestamp) {
    if (!this.minimapAnimation.isActive) return

    const elapsed = timestamp - this.minimapAnimation.startTime
    const progress = Math.min(elapsed / this.minimapAnimation.duration, 1)

    const interpolatedTransform = {
      scale:
        this.minimapAnimation.from.scale +
        (this.minimapAnimation.to.scale - this.minimapAnimation.from.scale) *
          progress,
      translateX:
        this.minimapAnimation.from.translateX +
        (this.minimapAnimation.to.translateX -
          this.minimapAnimation.from.translateX) *
          progress,
      translateY:
        this.minimapAnimation.from.translateY +
        (this.minimapAnimation.to.translateY -
          this.minimapAnimation.from.translateY) *
          progress,
    }

    this.renderMinimapScene(interpolatedTransform, progress)
    this.currentMinimapTransform = interpolatedTransform

    if (progress < 1) {
      requestAnimationFrame(this.animateMinimap.bind(this))
    } else {
      this.minimapAnimation.isActive = false
      this.playerMoveAnimation.isActive = false
      this.minimapAnimation.fadingInLocs.clear()
      this.minimapAnimation.fadingOutLocs.clear()
      // Final draw with the exact "to" transform to ensure precision.
      this.renderMinimapScene(this.minimapAnimation.to, 1)
      this.currentMinimapTransform = this.minimapAnimation.to
    }
  }

  calculateMinimapTransform(centerLoc) {
    const { systems } = this.engine
    const geoSystem = systems.get('geo')
    if (!geoSystem || !centerLoc)
      return { scale: 1, translateX: 0, translateY: 0 }

    const { minimapCanvas: canvas } = this
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width === 0 || height === 0)
      return { scale: 1, translateX: 0, translateY: 0 }

    const visibleLocations = this._calculateVisibleLocations(
      centerLoc,
      geoSystem,
    )

    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    let visiblePositionsFound = false
    visibleLocations.forEach((loc) => {
      const pos = this.locationPositions.get(loc.id)
      if (pos) {
        minX = Math.min(minX, pos.x)
        maxX = Math.max(maxX, pos.x)
        minY = Math.min(minY, pos.y)
        maxY = Math.max(maxY, pos.y)
        visiblePositionsFound = true
      }
    })

    if (!visiblePositionsFound)
      return { scale: 1, translateX: 0, translateY: 0 }

    const layoutWidth = maxX - minX || 1
    const layoutHeight = maxY - minY || 1
    const PADDING = 40
    const scale = Math.min(
      Math.max(1, width - PADDING * 2) / layoutWidth,
      Math.max(1, height - PADDING * 2) / layoutHeight,
      1.5,
    )

    const visibleCenterX = (minX + maxX) / 2
    const visibleCenterY = (minY + maxY) / 2
    const translateX = width / 2 - visibleCenterX * scale
    const translateY = height / 2 - visibleCenterY * scale

    return { scale, translateX, translateY }
  }

  renderMinimapScene(transform, animationProgress = 1) {
    if (!this.engine) return
    const { systems, characters, player } = this.engine
    const geoSystem = systems.get('geo')
    if (!geoSystem) return

    this.minimapClickableAreas = []
    const { minimapCanvas: canvas, minimapCtx: ctx } = this
    const dpr = window.devicePixelRatio || 1

    const width = canvas.clientWidth
    const height = canvas.clientHeight

    if (width === 0 || height === 0) return

    const { scale, translateX, translateY } = transform

    const playerLoc = player.getAgent('geo')?.location
    if (!playerLoc) return

    const finalVisibleSet = this._calculateVisibleLocations(
      playerLoc,
      geoSystem,
    )
    const easeInOutProgress = -(Math.cos(Math.PI * animationProgress) - 1) / 2

    const getOpacity = (locId) => {
      if (!this.minimapAnimation.isActive) return 1.0

      if (this.minimapAnimation.fadingInLocs.has(locId)) {
        return easeInOutProgress
      }
      if (this.minimapAnimation.fadingOutLocs.has(locId)) {
        return 1 - easeInOutProgress
      }
      if (finalVisibleSet.has(geoSystem.locationMap.get(locId))) {
        return 1.0
      }
      return 0.0
    }

    const locationsToDraw = new Set()
    finalVisibleSet.forEach((loc) => locationsToDraw.add(loc))
    this.minimapAnimation.fadingOutLocs.forEach((locId) => {
      const loc = geoSystem.locationMap.get(locId)
      if (loc) locationsToDraw.add(loc)
    })

    const computedStyle = getComputedStyle(this.root)
    const goldColor =
      computedStyle.getPropertyValue('--tft-gold').trim() || '#ffd700'
    const textLightColor =
      computedStyle.getPropertyValue('--tft-text-light').trim() || '#f0e8d0'
    const connectionColor =
      computedStyle.getPropertyValue('--tft-minimap-connection-color').trim() ||
      'rgba(112, 160, 255, 0.3)'
    const playerColor =
      computedStyle.getPropertyValue('--tft-player-color').trim() || goldColor
    const npcFallbackColor =
      computedStyle.getPropertyValue('--tft-npc-color').trim() || '#e74c3c'
    const npcAiColor =
      computedStyle.getPropertyValue('--tft-npc-ai-color').trim() ||
      npcFallbackColor
    const npcStaticColor =
      computedStyle.getPropertyValue('--tft-npc-static-color').trim() ||
      npcFallbackColor
    const shadowColor =
      computedStyle.getPropertyValue('--tft-minimap-shadow-color').trim() ||
      'rgba(0, 0, 0, 0.9)'
    const progressBgColor =
      computedStyle.getPropertyValue('--tft-progress-bg').trim() ||
      'rgba(128, 128, 128, 0.3)'
    const progressFgColor =
      computedStyle.getPropertyValue('--tft-progress-fg').trim() ||
      'rgba(255, 255, 255, 0.8)'

    // --- Draw Scene ---
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.translate(translateX, translateY)
    ctx.scale(scale, scale)

    const baseNodeRadius = 6 / scale

    // Draw connections
    const drawnPairs = new Set()
    locationsToDraw.forEach((loc) => {
      const pos = this.locationPositions.get(loc.id)
      if (!pos) return
      ;(loc.neighbors || []).forEach((neighbor) => {
        if (!locationsToDraw.has(neighbor)) return

        const pairKey = [loc.id, neighbor.id].sort().join('--')
        if (drawnPairs.has(pairKey)) return
        drawnPairs.add(pairKey)

        const opacity1 = getOpacity(loc.id)
        const opacity2 = getOpacity(neighbor.id)
        const connOpacity = Math.min(opacity1, opacity2)
        if (connOpacity < 0.01) return

        const connectionCount1 = loc.neighbors ? loc.neighbors.length : 0
        const nodeRadius1 = baseNodeRadius * (1 + 0.125 * connectionCount1)
        const connectionCount2 = neighbor.neighbors
          ? neighbor.neighbors.length
          : 0
        const nodeRadius2 = baseNodeRadius * (1 + 0.125 * connectionCount2)
        ctx.lineWidth = Math.min(nodeRadius1, nodeRadius2) / 3

        ctx.globalAlpha = connOpacity
        ctx.strokeStyle = connectionColor
        ctx.beginPath()
        ctx.moveTo(pos.x, pos.y)
        ctx.lineTo(
          this.locationPositions.get(neighbor.id).x,
          this.locationPositions.get(neighbor.id).y,
        )
        ctx.stroke()
      })
    })
    ctx.globalAlpha = 1.0

    // Draw location nodes and text
    const fontSize = 14 / scale
    ctx.font = `bold ${fontSize}px sans-serif`
    ctx.textAlign = 'center'

    locationsToDraw.forEach((loc) => {
      const pos = this.locationPositions.get(loc.id)
      if (!pos) return

      const opacity = getOpacity(loc.id)
      if (opacity < 0.01) return

      ctx.globalAlpha = opacity

      // Calculate node radius based on connections
      const connectionCount = loc.neighbors ? loc.neighbors.length : 0
      const nodeRadius = baseNodeRadius * (1 + 0.125 * connectionCount)

      ctx.fillStyle = textLightColor
      ctx.beginPath()
      ctx.arc(pos.x, pos.y, nodeRadius, 0, Math.PI * 2)
      ctx.fill()

      ctx.shadowColor = shadowColor
      ctx.shadowBlur = 6 / scale
      ctx.fillStyle = textLightColor
      ctx.fillText(loc.name, pos.x, pos.y - (nodeRadius + 12 / scale))
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0

      ctx.globalAlpha = 1.0

      const screenX = pos.x * scale + translateX
      const screenY = pos.y * scale + translateY
      this.minimapClickableAreas.push({
        type: 'location',
        data: loc,
        x: screenX,
        y: screenY,
        radius: nodeRadius * scale * 2.5,
      })
    })

    const charDotRadius = 5 / scale

    // This function will now ONLY be used for non-player characters.
    const drawNpcAt = (char, drawX, drawY, locIdForOpacity) => {
      const locOpacity = getOpacity(locIdForOpacity)
      if (locOpacity < 0.01) return

      ctx.globalAlpha = locOpacity

      // Draw progress pie if applicable
      if (typeof char.averageItemProgress === 'number') {
        const progress = char.averageItemProgress / 100
        const pieRadius = charDotRadius * 1.5
        const startAngle = -Math.PI / 2 // Start at 12 o'clock
        const endAngle = startAngle + progress * Math.PI * 2

        // Background of pie
        ctx.fillStyle = progressBgColor
        ctx.beginPath()
        ctx.arc(drawX, drawY, pieRadius, 0, Math.PI * 2)
        ctx.fill()

        // Foreground arc of pie
        if (progress > 0) {
          ctx.fillStyle = progressFgColor
          ctx.beginPath()
          ctx.moveTo(drawX, drawY)
          ctx.arc(drawX, drawY, pieRadius, startAngle, endAngle)
          ctx.closePath()
          ctx.fill()
        }
      }

      let color = npcFallbackColor
      const controllerKey = Array.from(char.agents.keys()).find((key) =>
        key.startsWith('controller.'),
      )

      if (controllerKey === 'controller.ai') {
        color = npcAiColor
      } else if (controllerKey === 'controller.static') {
        color = npcStaticColor
      }

      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(drawX, drawY, charDotRadius, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1.0

      const screenX = drawX * scale + translateX
      const screenY = drawY * scale + translateY
      this.minimapClickableAreas.push({
        type: 'character',
        data: char,
        x: screenX,
        y: screenY,
        radius: 10,
      })
    }

    // Group and draw NON-PLAYER characters
    const charactersByLocation = new Map()
    characters.forEach((char) => {
      if (char === player) return // Skip the player
      const charLoc = char.getAgent('geo')?.location
      if (charLoc && locationsToDraw.has(charLoc)) {
        const locId = charLoc.id
        if (!charactersByLocation.has(locId))
          charactersByLocation.set(locId, [])
        charactersByLocation.get(locId).push(char)
      }
    })

    charactersByLocation.forEach((charsInLoc, locId) => {
      const layoutPos = this.locationPositions.get(locId)
      if (!layoutPos) return

      const loc = geoSystem.locationMap.get(locId)
      const connectionCount = loc
        ? loc.neighbors
          ? loc.neighbors.length
          : 0
        : 0
      const nodeRadius = baseNodeRadius * (1 + 0.125 * connectionCount)
      const baseOffset = nodeRadius + charDotRadius + 4 / scale

      const angleStep = (Math.PI * 2) / charsInLoc.length
      charsInLoc.forEach((char, i) => {
        const angle = Math.PI / 4 + i * angleStep
        const drawX = layoutPos.x + Math.cos(angle) * baseOffset
        const drawY = layoutPos.y + Math.sin(angle) * baseOffset
        drawNpcAt(char, drawX, drawY, locId)
      })
    })

    // Draw the PLAYER character separately as the 'current location' marker
    let playerDrawPos
    if (this.playerMoveAnimation.isActive) {
      const moveProgress = Math.min(
        (performance.now() - this.playerMoveAnimation.startTime) /
          this.playerMoveAnimation.duration,
        1,
      )
      const from = this.playerMoveAnimation.fromPos
      const to = this.playerMoveAnimation.toPos
      playerDrawPos = {
        x: from.x + (to.x - from.x) * moveProgress,
        y: from.y + (to.y - from.y) * moveProgress,
      }
    } else {
      // Player is always at the center of their current location node.
      playerDrawPos = this.locationPositions.get(playerLoc.id)
    }

    if (playerDrawPos) {
      const opacity = getOpacity(playerLoc.id)
      if (opacity > 0.01) {
        ctx.globalAlpha = opacity

        // Get the radius of the player's location node to match its size.
        const connectionCount = playerLoc.neighbors
          ? playerLoc.neighbors.length
          : 0
        const playerNodeRadius = baseNodeRadius * (1 + 0.125 * connectionCount)

        // Draw progress pie or solid dot
        if (typeof player.averageItemProgress === 'number') {
          const progress = player.averageItemProgress / 100
          const startAngle = -Math.PI / 2
          const endAngle = startAngle + progress * Math.PI * 2

          // Pulsing glow first
          if (!this.playerMoveAnimation.isActive) {
            const pulseRadius =
              playerNodeRadius + (8 / scale) * this.currentPulseValue
            ctx.save()
            ctx.fillStyle = playerColor
            ctx.globalAlpha = opacity * 0.4 * (1 - this.currentPulseValue)
            ctx.beginPath()
            ctx.arc(playerDrawPos.x, playerDrawPos.y, pulseRadius, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
            ctx.globalAlpha = opacity // Restore opacity
          }

          // Background of pie
          ctx.fillStyle = progressBgColor
          ctx.beginPath()
          ctx.arc(
            playerDrawPos.x,
            playerDrawPos.y,
            playerNodeRadius,
            0,
            Math.PI * 2,
          )
          ctx.fill()

          // Foreground arc of pie
          if (progress > 0) {
            ctx.fillStyle = progressFgColor
            ctx.beginPath()
            ctx.moveTo(playerDrawPos.x, playerDrawPos.y)
            ctx.arc(
              playerDrawPos.x,
              playerDrawPos.y,
              playerNodeRadius,
              startAngle,
              endAngle,
            )
            ctx.closePath()
            ctx.fill()
          }

          // Add a border to make it distinct as the player
          ctx.strokeStyle = playerColor
          ctx.lineWidth = 2 / scale
          ctx.beginPath()
          ctx.arc(
            playerDrawPos.x,
            playerDrawPos.y,
            playerNodeRadius,
            0,
            Math.PI * 2,
          )
          ctx.stroke()
        } else {
          // Original drawing logic for player without progress

          // Player dot pulsing glow
          if (!this.playerMoveAnimation.isActive) {
            const pulseRadius =
              playerNodeRadius + (8 / scale) * this.currentPulseValue
            ctx.save()
            ctx.fillStyle = playerColor
            ctx.globalAlpha = opacity * 0.4 * (1 - this.currentPulseValue)
            ctx.beginPath()
            ctx.arc(playerDrawPos.x, playerDrawPos.y, pulseRadius, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
            ctx.globalAlpha = opacity // Restore opacity
          }

          // Draw the main player dot
          ctx.fillStyle = playerColor
          ctx.beginPath()
          ctx.arc(
            playerDrawPos.x,
            playerDrawPos.y,
            playerNodeRadius,
            0,
            Math.PI * 2,
          )
          ctx.fill()
        }

        // Add clickable area for the player
        const screenX = playerDrawPos.x * scale + translateX
        const screenY = playerDrawPos.y * scale + translateY
        this.minimapClickableAreas.push({
          type: 'character',
          data: player,
          x: screenX,
          y: screenY,
          radius: playerNodeRadius * scale * 2.5,
        })

        ctx.globalAlpha = 1.0
      }
    }
  }

  handleMinimapClick(event) {
    if (!this.engine || !this.playerController) return

    const rect = this.minimapCanvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    let clickedArea = null

    // Find the topmost clickable area. Iterate backwards as characters are added last.
    for (const area of this.minimapClickableAreas.slice().reverse()) {
      const distanceSq = Math.pow(x - area.x, 2) + Math.pow(y - area.y, 2)
      if (distanceSq < Math.pow(area.radius, 2)) {
        clickedArea = area
        break
      }
    }

    if (!clickedArea) return

    if (clickedArea.type === 'character') {
      this.showCharacterInfo(clickedArea.data)
      return
    }

    if (clickedArea.type === 'location') {
      const playerGeoAgent = this.engine.player.getAgent('geo')
      const currentLoc = playerGeoAgent.location
      const targetLoc = clickedArea.data

      if (currentLoc.id === targetLoc.id) return // Already there

      // Check for direct connection
      const connectedLocations = currentLoc.neighbors || []
      const isConnected = connectedLocations.some(
        (loc) => loc.id === targetLoc.id,
      )

      if (isConnected) {
        // A path of length 2 (current, target) will result in a single move.
        this.playerController.startAutopilot([currentLoc, targetLoc])
      }
      // If not connected, do nothing as per requirement.
    }
  }

  showCharacterInfo(character) {
    if (!character) return
    this.activeCharacterId = character.id
    this.updateCharacterInfoPanel()
  }

  updateCharacterInfoPanel() {
    if (!this.activeCharacterId) return
    const character = this.engine.characters.find(
      (c) => c.id === this.activeCharacterId,
    )
    if (!character) {
      // If the active character is gone (e.g., removed by build action), default to player
      this.showCharacterInfo(this.engine.player)
      return
    }

    const contentPane = this.characterInfoContainer.querySelector('.content-pane')
    if (!contentPane) return

    let charName = character.name
    if (typeof character.averageItemProgress === 'number') {
      charName += ` (${character.averageItemProgress}%)`
    }
    contentPane.querySelector('.char-info-name').textContent = charName

    const propertiesContainer = contentPane.querySelector(
      '.char-property-groups',
    )
    propertiesContainer.innerHTML = ''

    const groups = new Map()
    for (const agent of character.agents.values()) {
      // The time system name is hardcoded here for translation simplicity.
      const agentProps = agent.getDisplayProperties()
      if (!agentProps) continue
      for (const groupData of agentProps) {
        if (!groups.has(groupData.systemName))
          groups.set(groupData.systemName, [])
        groups.get(groupData.systemName).push(...groupData.properties)
      }
    }

    for (const [systemName, properties] of groups.entries()) {
      if (properties.length === 0) continue
      const groupEl =
        this.templates.propertyGroup.content.cloneNode(true).firstElementChild
      groupEl.querySelector('.property-group-title').textContent = systemName
      const groupContent = groupEl.querySelector('.property-group-content')
      for (const prop of properties) {
        const itemEl =
          this.templates.infoItem.content.cloneNode(true).firstElementChild
        itemEl.querySelector('.key').textContent = prop.key
        itemEl.querySelector('.value').textContent = prop.value
        groupContent.appendChild(itemEl)
      }
      propertiesContainer.appendChild(groupEl)
    }
  }
}
