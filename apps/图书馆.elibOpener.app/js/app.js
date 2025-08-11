import { t } from './i18n/i18n.js'
import { libraries } from './libraries/index.js'
import { GameEngine } from './game/GameEngine.js'
import { AsyncController } from './game/controllers/AsyncController.js'
import { loadLocaleData, setLocale } from './i18n/i18n.js'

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
    this.characterInfoDisplay = document.getElementById('character-info-display')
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

    this.rangeInputOverlay = document.getElementById('range-input-overlay');
    this.rangeInputTitle = document.getElementById('range-input-title');
    this.rangeInputField = document.getElementById('range-input-field');
    this.rangeValueDisplay = document.getElementById('range-value-display');
    this.rangeInputCancelBtn = document.getElementById('range-input-cancel');
    this.rangeInputSubmitBtn = document.getElementById('range-input-submit');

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
    this.displayedCharacterId = null
    this._librarySelectionHandler = null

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
          displayedCharacterId: this.displayedCharacterId || this.engine.player.id,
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
          name: libLibraryData.name,
          title: libLibraryData.title,
          readerConfig: libLibraryData.reader,
          locales: libLibraryData.locales,
          world: libLibraryData.template.world,
          items: libLibraryData.template.items,
          characters: libLibraryData.template.characters,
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
      title: data.fileName || loadedLibraryData.title, // Use loaded fileName if available, else library's title
      readerConfig: loadedLibraryData.reader, // Always from loadedLibraryData
      locales: loadedLibraryData.locales, // Always from loadedLibraryData
      world: data.world,
      items: data.items,
      characters: data.characters,
      timeFormatter: loadedLibraryData.timeFormatter // Pass timeFormatter from library data
    }

    this._initializeGame(libraryData, data.engineState)
  }

  _commonGameSetup() {
    this.outputEl.innerHTML = ''
    this.actionsEl.innerHTML = ''
    this.characterInfoDisplay.innerHTML = '' // Clear existing info display
    this.locationPositions.clear()

    const updateUICallback = () => {
      if (!this.engine) return
      this.drawMinimap()
      // Always display player character when UI updates (e.g., location changes)
      this.displayCharacterInfo(this.engine.player)
    }

    this.playerController = new AsyncController(
      this.outputEl,
      this.actionsEl,
      this.showSubtitle.bind(this),
      updateUICallback,
      this.displayCharacterInfo.bind(this),
      this.showBookReader.bind(this),
      this.recalculateMinimapLayout.bind(this),
      this.promptForText.bind(this),
      this.promptForTable.bind(this),
      this.promptForRange.bind(this), // Add promptForRange
      this.templates.actionButton,
    )
  }

  _initializeGame(libraryData, engineState = null) {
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
    // Display initial character, defaulting to player
    const initialCharId = engineState?.ui?.displayedCharacterId || this.engine.player.id;
    const initialChar = this.engine.characters.find(c => c.id === initialCharId) || this.engine.player;
    this.displayCharacterInfo(initialChar);
    this.playerController.updateUI() // This will call displayCharacterInfo again, ensuring player is default on new game
    this.resizeMinimap() // Set initial size
  }

  async saveGame() {
    if (!this.engine || typeof $file === 'undefined' || !$file.write) return

    const engineState = this.engine.serialize()
    engineState.ui = {
      displayedCharacterId: this.displayedCharacterId || this.engine.player.id,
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

  async showBookReader(book) {
    return new Promise(async (resolve) => {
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

      const closeHandler = async () => {
        // Prompt for reading progress when closing the book
        const currentProgress = parseFloat(book.meta.progress) || 0;
        const progress = await this.promptForRange(
            t('enterReadingProgress', 'Enter current reading progress (%):'),
            0,   // min
            100, // max
            1,   // step
            currentProgress // default value
        );
        if (progress !== null) {
            book.meta.progress = progress;
            // Update the global item definition for persistence
            this.engine.systems.get('item').updateItemDefinitionMeta(book.id, book.meta);
        }

        cleanup()
        resolve()
      }

      const cleanup = () => {
        this.bookReaderOverlay.classList.add('hidden')
        this.bookReaderIframe.src = 'about:blank'
        delete this.bookReaderIframe.srcdoc
        this.bookReaderCloseBtn.removeEventListener('click', closeHandler)
      }

      this.bookReaderCloseBtn.addEventListener('click', closeHandler)
    })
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

  async promptForRange(title, min = 0, max = 100, step = 1, defaultValue = 0) {
    return new Promise((resolve) => {
      this.rangeInputTitle.textContent = title;
      this.rangeInputField.min = min;
      this.rangeInputField.max = max;
      this.rangeInputField.step = step;
      this.rangeInputField.value = defaultValue;
      this.rangeValueDisplay.textContent = `${defaultValue}%`; // Initial display

      this.rangeInputOverlay.classList.remove('hidden');

      const updateDisplay = () => {
        this.rangeValueDisplay.textContent = `${this.rangeInputField.value}%`;
      };

      const cleanup = () => {
        this.rangeInputOverlay.classList.add('hidden');
        this.rangeInputSubmitBtn.removeEventListener('click', submitHandler);
        this.rangeInputCancelBtn.removeEventListener('click', cancelHandler);
        this.rangeInputField.removeEventListener('input', updateDisplay);
        this.rangeInputField.removeEventListener('keydown', keydownHandler);
      };

      const submitHandler = () => {
        cleanup();
        resolve(parseFloat(this.rangeInputField.value));
      };

      const cancelHandler = () => {
        cleanup();
        resolve(null);
      };

      const keydownHandler = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitHandler();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelHandler();
        }
      };

      this.rangeInputField.addEventListener('input', updateDisplay);
      this.rangeInputSubmitBtn.addEventListener('click', submitHandler);
      this.rangeInputCancelBtn.addEventListener('click', cancelHandler);
      this.rangeInputField.addEventListener('keydown', keydownHandler);
    });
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
    const { world } = this.engine.systems.get('geo')
    if (world.length === 0) return

    this.locationPositions.clear()

    const nodes = world.map((loc) => ({
      id: loc.id,
      loc: loc,
      x: Math.random() * 1000 - 500, // Random initial positions
      y: Math.random() * 1000 - 500,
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
    if (!this.engine || !this.engine.player || this.minimapAnimation.isActive) {
      return;
    }

    const { player } = this.engine;
    const geoSystem = this.engine.systems.get('geo');
    if (!geoSystem) return;

    const playerLoc = player.getAgent('geo')?.location;
    if (!playerLoc) return;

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
    if (!this.minimapAnimation.isActive) return;

    // Ensure engine and player are available before proceeding.
    if (!this.engine || !this.engine.player) {
        requestAnimationFrame(this.animateMinimap.bind(this)); // Keep trying
        return;
    }

    const elapsed = timestamp - this.minimapAnimation.startTime;
    const progress = Math.min(elapsed / this.minimapAnimation.duration, 1);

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
    }
    else if (this.engine.player.getAgent('geo')?.location.id !== this.lastPlayerLocationId) {
      // Player location changed during the animation, trigger re-draw to default to player
      this.displayCharacterInfo(this.engine.player);
      this.minimapAnimation.isActive = false;
      this.playerMoveAnimation.isActive = false;
      this.minimapAnimation.fadingInLocs.clear();
      this.minimapAnimation.fadingOutLocs.clear();
      this.drawMinimap(); // Re-trigger draw with new location as base
    }
    else {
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
    if (!this.engine || !this.engine.player) return; // Ensure engine and player are present

    const { systems, characters, player } = this.engine;
    const geoSystem = systems.get('geo');
    if (!geoSystem) return;

    this.minimapClickableAreas = []
    const { minimapCanvas: canvas, minimapCtx: ctx } = this
    const dpr = window.devicePixelRatio || 1

    const width = canvas.clientWidth
    const height = canvas.clientHeight

    if (width === 0 || height === 0) return

    const { scale, translateX, translateY } = transform

    const playerLoc = player.getAgent('geo')?.location;
    if (!playerLoc) return;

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

    const charDotRadius = 5 / scale;
    const pieChartRadius = charDotRadius * 1.8; // Slightly larger than charDotRadius
    const pieChartInnerRadius = charDotRadius * 1.1; // To make it a ring around the dot

    // This function will draw characters including player
    const drawCharacterWithProgress = (char, drawX, drawY, locIdForOpacity) => {
      const locOpacity = getOpacity(locIdForOpacity);
      if (locOpacity < 0.01) return;

      ctx.globalAlpha = locOpacity;

      let charColor = char === player ? playerColor : npcFallbackColor;
      const controllerKey = Array.from(char.agents.keys()).find((key) =>
        key.startsWith('controller.'),
      );

      if (char !== player) { // Only change NPC colors based on controller type
        if (controllerKey === 'controller.ai') {
          charColor = npcAiColor;
        } else if (controllerKey === 'controller.static') {
          charColor = npcStaticColor;
        }
      }

      const itemAgent = char.getAgent('item');
      const readingProgress = itemAgent ? itemAgent.progress : 0; // ItemAgent.progress will be 0 if no books

      // Draw the progress pie chart background (full circle for 0% progress)
      if (itemAgent) { // Only draw if character has an item agent
        ctx.fillStyle = charColor; // Use character's base color for the background of the ring
        ctx.beginPath();
        ctx.arc(drawX, drawY, pieChartRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw the progress arc if there's progress
      if (readingProgress > 0 && itemAgent) {
        ctx.fillStyle = playerColor; // Always use player's color for the progress part
        const startAngle = -Math.PI / 2; // Start from top (12 o'clock)
        const endAngle = startAngle + (2 * Math.PI * (readingProgress / 100));

        ctx.beginPath();
        ctx.moveTo(drawX, drawY); // Move to center for a pie slice
        ctx.arc(drawX, drawY, pieChartRadius, startAngle, endAngle);
        ctx.lineTo(drawX, drawY); // Close the pie slice
        ctx.fill();

        // Optionally, draw an inner circle to make it a ring
        ctx.fillStyle = charColor; // Or transparent black, etc. - Use charColor to keep the inner dot consistent
        ctx.beginPath();
        ctx.arc(drawX, drawY, pieChartInnerRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw the main character dot (this will be on top of the pie chart base)
      ctx.fillStyle = charColor;
      ctx.beginPath();
      ctx.arc(drawX, drawY, charDotRadius, 0, Math.PI * 2);
      ctx.fill();
      
      // If it's the player and not moving, draw the pulse effect
      if (char === player && !this.playerMoveAnimation.isActive) {
        const pulseRadius =
          charDotRadius + (8 / scale) * this.currentPulseValue;
        ctx.save();
        ctx.fillStyle = playerColor;
        ctx.globalAlpha = locOpacity * 0.4 * (1 - this.currentPulseValue); // Apply locOpacity here
        ctx.beginPath();
        ctx.arc(drawX, drawY, pulseRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.globalAlpha = 1.0;

      const screenX = drawX * scale + translateX;
      const screenY = drawY * scale + translateY;
      this.minimapClickableAreas.push({
        type: 'character',
        data: char,
        x: screenX,
        y: screenY,
        radius: Math.max(charDotRadius, pieChartRadius) * scale, // Make clickable area larger if pie chart is bigger
      });
    };


    // Group all characters (including player for unified drawing)
    const allCharactersGroupedByLocation = new Map();
    characters.forEach((char) => {
      const charLoc = char.getAgent('geo')?.location;
      if (charLoc && locationsToDraw.has(charLoc)) {
        const locId = charLoc.id;
        if (!allCharactersGroupedByLocation.has(locId))
          allCharactersGroupedByLocation.set(locId, []);
        allCharactersGroupedByLocation.get(locId).push(char);
      }
    });

    allCharactersGroupedByLocation.forEach((charsInLoc, locId) => {
      const layoutPos = this.locationPositions.get(locId);
      if (!layoutPos) return;

      const loc = geoSystem.locationMap.get(locId);
      const connectionCount = loc
        ? loc.neighbors
          ? loc.neighbors.length
          : 0
        : 0;
      const nodeRadius = baseNodeRadius * (1 + 0.125 * connectionCount);
      const baseOffset = nodeRadius + pieChartRadius + 4 / scale; // Adjust offset for larger pie chart

      // Sort characters to put player first, then others for consistent drawing order
      charsInLoc.sort((a, b) => (a === player ? -1 : b === player ? 1 : 0));

      if (charsInLoc.length === 1) {
        // If only one character, draw at the center of the node
        drawCharacterWithProgress(charsInLoc[0], layoutPos.x, layoutPos.y, locId);
      } else {
        // If multiple characters, arrange them around the location node
        const angleStep = (Math.PI * 2) / charsInLoc.length;
        charsInLoc.forEach((char, i) => {
          const angle = Math.PI / 4 + i * angleStep; // Offset to start from top-right
          const drawX = layoutPos.x + Math.cos(angle) * baseOffset;
          const drawY = layoutPos.y + Math.sin(angle) * baseOffset;
          drawCharacterWithProgress(char, drawX, drawY, locId);
        });
      }
    });
  }
}