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
    this.characterTabs = document.getElementById('character-tabs')
    this.characterTabContent = document.getElementById('character-tab-content')
    this.topHeader = document.getElementById('topHeader')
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

    // Templates
    this.templates = {
      characterTab: document.getElementById('character-tab-template'),
      characterContent: document.getElementById('character-content-template'),
      propertyGroup: document.getElementById('property-group-template'),
      infoItem: document.getElementById('info-item-template'),
      actionButton: document.getElementById('action-button-template'),
    }

    // State
    this.subtitleTimeout = null
    this.locationPositions = new Map()
    this.minimapClickableAreas = []
    this.activeCharacterTabs = new Set()
    this._librarySelectionHandler = null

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
  }

  addEventListeners() {
    this.minimapCanvas.addEventListener(
      'click',
      this.handleMinimapClick.bind(this),
    )
    this.characterTabs.addEventListener('click', this.handleTabClick.bind(this))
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
          activeTabs: Array.from(this.activeCharacterTabs),
          activeTabId:
            this.characterTabs.querySelector('.active')?.dataset.characterId ||
            this.engine.player.id,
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
      locales: loadedLibraryData.locales,
      reader: loadedLibraryData.reader,
      world: data.world,
      items: data.items,
      characters: data.characters,
    }

    this._initializeGame(libraryData, data.engineState)
  }

  _commonGameSetup() {
    this.outputEl.innerHTML = ''
    this.actionsEl.innerHTML = ''
    this.characterTabs.innerHTML = ''
    this.characterTabContent.innerHTML = ''
    this.activeCharacterTabs.clear()
    this.locationPositions.clear()

    const updateUICallback = () => {
      if (!this.engine) return
      this.drawMinimap()
      this.updateAllCharacterTabs()
    }

    this.playerController = new AsyncController(
      this.outputEl,
      this.actionsEl,
      this.showSubtitle.bind(this),
      updateUICallback,
      this.openCharacterTab.bind(this),
      this.showBookReader.bind(this),
      this.recalculateMinimapLayout.bind(this),
      this.promptForText.bind(this),
      this.promptForTable.bind(this),
      this.templates.actionButton,
    )
  }

  _initializeGame(libraryData, engineState = null) {
    this.librarySelectionOverlay.classList.add('hidden')
    this.appContainer.classList.remove('hidden')

    this.setupStaticUI(libraryData)
    this.readerConfig = libraryData.reader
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
    if (engineState && engineState.ui && engineState.ui.activeTabs) {
      engineState.ui.activeTabs.forEach((charId) => {
        const char = this.engine.characters.find((c) => c.id === charId)
        if (char) this.openCharacterTab(char)
      })
    }
    this.openCharacterTab(this.engine.player, false)
    this.playerController.updateUI()
    if (engineState && engineState.ui && engineState.ui.activeTabId) {
      this.switchTab(engineState.ui.activeTabId)
    } else {
      this.switchTab(this.engine.player.id)
    }
    this.resizeMinimap() // Set initial size
  }

  async saveGame() {
    if (!this.engine || typeof $file === 'undefined' || !$file.write) return

    const engineState = this.engine.serialize()
    engineState.ui = {
      activeTabs: Array.from(this.activeCharacterTabs),
      activeTabId:
        this.characterTabs.querySelector('.active')?.dataset.characterId ||
        this.engine.player.id,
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
        if (this.readerConfig) {
          try {
            const ids = JSON.parse(id)
            if (typeof ids[ids.length - 1] !== 'object') {
              ids.push({})
            }
            const cfg = ids[ids.length - 1]
            cfg.args = cfg.args ?? {}
            cfg.args.themes = this.readerConfig.themes
            id = JSON.stringify(ids)
          } catch {}
        }
        this.bookReaderIframe.src = `/static/entry.html?embedui#${id}`
      } else if (book.meta && book.meta.url) {
        this.bookReaderIframe.src = book.meta.url
      } else if (book.meta.content) {
        this.bookReaderIframe.srcdoc = `<pre style="white-space: pre-wrap; word-break: break-word;">${book.meta.content}</pre>`
      } else {
        this.bookReaderIframe.srcdoc = '(Empty Book)'
      }

      const closeHandler = () => {
        cleanup()
        resolve()
      }

      const cleanup = () => {
        this.bookReaderOverlay.classList.add('hidden')
        // Reset iframe to stop any loading/scripts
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

  recalculateMinimapLayout() {
    this.locationPositions.clear()
  }

  resizeMinimap() {
    const { minimapCanvas: canvas } = this
    const dpr = window.devicePixelRatio || 1

    const cssWidth = canvas.parentElement.clientWidth
    const cssHeight = (cssWidth * 9) / 16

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
    if (!this.engine || !this.engine.systems.get('geo')) return;
    const { world } = this.engine.systems.get('geo');
    if (world.length === 0) return;

    this.locationPositions.clear();

    // 1. Graph Representation
    const nodes = world.map((loc) => ({
      id: loc.id,
      loc,
      neighbors: [],
    }));
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));

    nodes.forEach((node) => {
        const neighborIds = (node.loc.neighbors || []).map(n => n.id);
        neighborIds.forEach(neighborId => {
            if (nodeMap.has(neighborId)) {
                node.neighbors.push(nodeMap.get(neighborId));
            }
        });
    });

    if (nodes.length === 0) return;

    // 2. Find Main Road (Spine)
    const mainRoad = [];
    const mainRoadIds = new Set();

    let startNode = nodes.reduce((maxNode, curNode) => 
        curNode.neighbors.length > (maxNode ? maxNode.neighbors.length : -1) ? curNode : maxNode, 
        null
    );

    if (!startNode) {
        if (nodes.length > 0) {
            this.locationPositions.set(nodes[0].id, { x: 0, y: 0 });
        }
        return;
    }

    mainRoad.push(startNode);
    mainRoadIds.add(startNode.id);

    let currentNode = startNode;
    while (true) {
      const unvisitedNeighbors = currentNode.neighbors.filter(n => !mainRoadIds.has(n.id));
      if (unvisitedNeighbors.length === 0) break;

      let nextNode = unvisitedNeighbors.reduce((maxNode, curNode) => 
          curNode.neighbors.length > (maxNode ? maxNode.neighbors.length : -1) ? curNode : maxNode,
          null
      );
      
      if (!nextNode) break;

      mainRoad.push(nextNode);
      mainRoadIds.add(nextNode.id);
      currentNode = nextNode;
    }
    
    const visited = new Set(mainRoadIds);

    // 3. Position Spine Nodes (horizontally)
    const SPACING_X = 250;
    mainRoad.forEach((node, i) => {
      this.locationPositions.set(node.id, { x: i * SPACING_X, y: 0 });
    });

    // 4. Position Branch Nodes (Bones at 45-degree angles)
    const BONE_STEP = 150;
    let boneSide = 1; // 1 for down-right, -1 for up-left

    mainRoad.forEach((mainNode) => {
      const mainNodePos = this.locationPositions.get(mainNode.id);
      const branchRoots = mainNode.neighbors.filter(n => !mainRoadIds.has(n.id));

      branchRoots.forEach((branchRoot) => {
        if (visited.has(branchRoot.id)) return;

        const boneNodes = [];
        const queue = [branchRoot];
        visited.add(branchRoot.id);

        let head = 0;
        while(head < queue.length) {
            const current = queue[head++];
            boneNodes.push(current);
            current.neighbors.forEach(neighbor => {
                if (!visited.has(neighbor.id)) {
                    visited.add(neighbor.id);
                    queue.push(neighbor);
                }
            });
        }
        
        let lastBonePos = mainNodePos;
        boneNodes.forEach(boneNode => {
            const x = lastBonePos.x + (BONE_STEP * boneSide * 0.707); 
            const y = lastBonePos.y + (BONE_STEP * boneSide * 0.707); 
            this.locationPositions.set(boneNode.id, { x, y });
            lastBonePos = {x, y};
        });
      });
      
      boneSide *= -1;
    });
  }

  drawMinimap() {
    if (!this.engine) return;
    const { systems, characters, player } = this.engine;
    const geoSystem = systems.get('geo');
    if (!geoSystem) return;

    if (this.locationPositions.size === 0) {
        this.calculateMinimapLayout();
        if (this.locationPositions.size === 0) return;
    }

    this.minimapClickableAreas = [];
    const { world } = geoSystem;
    const { minimapCanvas: canvas, minimapCtx: ctx } = this;
    const dpr = window.devicePixelRatio || 1;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (width === 0 || height === 0) return;

    const playerLoc = player.getAgent('geo')?.location;
    if (!playerLoc) return;

    const getConnections = (loc) => {
        if (!loc) return [];
        return loc.neighbors || [];
    };

    const visibleLocations = new Set();
    visibleLocations.add(playerLoc); // Distance 0
    const level1 = getConnections(playerLoc);
    level1.forEach(loc => visibleLocations.add(loc)); // Distance 1
    level1.forEach(locL1 => {
        const level2 = getConnections(locL1);
        level2.forEach(locL2 => visibleLocations.add(locL2)); // Distance 2
    });

    const computedStyle = getComputedStyle(this.root);
    const goldColor = computedStyle.getPropertyValue('--tft-gold').trim();
    const textLightColor = computedStyle.getPropertyValue('--tft-text-light').trim();
    const blueGlowColor = computedStyle.getPropertyValue('--tft-blue-glow').trim();

    const allPositions = Array.from(this.locationPositions.values());
    if (allPositions.length === 0) return;
    const minX = Math.min(...allPositions.map(p => p.x));
    const maxX = Math.max(...allPositions.map(p => p.x));
    const minY = Math.min(...allPositions.map(p => p.y));
    const maxY = Math.max(...allPositions.map(p => p.y));

    const layoutWidth = maxX - minX || 1;
    const layoutHeight = maxY - minY || 1;

    const PADDING = 40;
    const scaleX = (width - PADDING * 2) / layoutWidth;
    const scaleY = (height - PADDING * 2) / layoutHeight;
    const scale = Math.min(scaleX, scaleY, 1.5);

    const finalPlayerPos = this.locationPositions.get(playerLoc.id);
    if (!finalPlayerPos) return;
    const translateX = width / 2 - finalPlayerPos.x * scale;
    const translateY = height / 2 - finalPlayerPos.y * scale;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(translateX, translateY);
    ctx.scale(scale, scale);

    ctx.strokeStyle = 'rgba(112, 160, 255, 0.3)';
    ctx.lineWidth = 1.5 / scale;
    const drawnPairs = new Set();
    world.forEach(loc => {
        if (!visibleLocations.has(loc)) return;

        const pos = this.locationPositions.get(loc.id);
        if (!pos) return;
        (loc.neighbors || []).forEach(neighbor => {
            if (!visibleLocations.has(neighbor)) return;

            const neighborPos = this.locationPositions.get(neighbor.id);
            if (!neighborPos) return;

            const pairKey = [loc.id, neighbor.id].sort().join('--');
            if (drawnPairs.has(pairKey)) return;
            drawnPairs.add(pairKey);

            ctx.beginPath();
            ctx.moveTo(pos.x, pos.y);
            ctx.lineTo(neighborPos.x, neighborPos.y);
            ctx.stroke();
        });
    });

    const fontSize = 12 / scale;
    ctx.font = `${fontSize}px Georgia`;
    ctx.textAlign = 'center';

    const baseRadius = 3 / scale;
    const radiusPerConnection = 1.5 / scale;
    const maxRadius = 12 / scale;

    world.forEach(loc => {
        if (!visibleLocations.has(loc)) return;

        const pos = this.locationPositions.get(loc.id);
        if (!pos) return;

        const isPlayerHere = playerLoc.id === loc.id;
        const numConnections = loc.neighbors ? loc.neighbors.length : 0;
        const nodeRadius = Math.min(maxRadius, baseRadius + numConnections * radiusPerConnection);

        ctx.globalAlpha = 1.0;
        ctx.fillStyle = isPlayerHere ? goldColor : textLightColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, nodeRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 5 / scale;
        ctx.shadowOffsetY = 2 / scale;
        ctx.fillStyle = textLightColor;
        ctx.fillText(loc.name, pos.x, pos.y - (nodeRadius + 10 / scale));
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        const screenX = pos.x * scale + translateX;
        const screenY = pos.y * scale + translateY;
        this.minimapClickableAreas.push({
            type: 'location',
            data: loc,
            x: screenX,
            y: screenY,
            radius: nodeRadius * scale * 3,
        });
    });

    const charactersByLocation = new Map();
    characters.forEach(char => {
        const charLocation = char.getAgent('geo')?.location;
        if (charLocation && this.locationPositions.has(charLocation.id)) {
            if (visibleLocations.has(charLocation)) {
                const locId = charLocation.id;
                if (!charactersByLocation.has(locId)) charactersByLocation.set(locId, []);
                charactersByLocation.get(locId).push(char);
            }
        }
    });

    const characterDotRadius = 4 / scale;
    for (const [locId, charsInLoc] of charactersByLocation.entries()) {
        const layoutPos = this.locationPositions.get(locId);
        if (!layoutPos) continue;

        const locationForChars = charsInLoc[0].getAgent('geo').location;
        const numConnections = locationForChars.neighbors ? locationForChars.neighbors.length : 0;
        const locationNodeRadius = Math.min(maxRadius, baseRadius + numConnections * radiusPerConnection);

        const drawCharAt = (char, drawX, drawY) => {
            ctx.fillStyle = char === player ? blueGlowColor : '#e74c3c';
            ctx.beginPath();
            ctx.arc(drawX, drawY, characterDotRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#121218';
            ctx.lineWidth = 1.5 / scale;
            ctx.stroke();

            const screenX = drawX * scale + translateX;
            const screenY = drawY * scale + translateY;
            this.minimapClickableAreas.push({
                type: 'character',
                data: char,
                x: screenX,
                y: screenY,
                radius: 8,
            });
        };

        const baseOffset = locationNodeRadius + characterDotRadius + 2 / scale;

        if (charsInLoc.length === 1) {
            drawCharAt(charsInLoc[0], layoutPos.x + baseOffset, layoutPos.y);
        } else {
            const clusterRadius = baseOffset;
            const angleStep = (Math.PI * 2) / charsInLoc.length;
            charsInLoc.forEach((char, i) => {
                const angle = i * angleStep;
                const drawX = layoutPos.x + Math.cos(angle) * clusterRadius;
                const drawY = layoutPos.y + Math.sin(angle) * clusterRadius;
                drawCharAt(char, drawX, drawY);
            });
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
      this.openCharacterTab(clickedArea.data)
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

  handleTabClick(event) {
    const tab = event.target.closest('.character-tab')
    if (!tab) return
    const characterId = tab.dataset.characterId
    if (event.target.matches('.close-tab-button'))
      this.closeCharacterTab(characterId)
    else this.switchTab(characterId)
  }

  openCharacterTab(character, isClosable = true) {
    if (character.id === this.engine.player.id) {
      isClosable = false
    }

    if (this.activeCharacterTabs.has(character.id)) {
      this.switchTab(character.id)
      return
    }

    // Limit non-player tabs to 2
    if (character.id !== this.engine.player.id) {
      const npcTabs = Array.from(this.activeCharacterTabs).filter(
        (id) => id !== this.engine.player.id,
      )
      if (npcTabs.length >= 2) {
        const oldestNpcTabId = npcTabs[0]
        this.closeCharacterTab(oldestNpcTabId)
      }
    }

    this.activeCharacterTabs.add(character.id)

    const tabEl =
      this.templates.characterTab.content.cloneNode(true).firstElementChild
    tabEl.dataset.characterId = character.id
    tabEl.querySelector('.tab-name').textContent = character.name
    if (!isClosable) tabEl.querySelector('.close-tab-button').remove()
    this.characterTabs.appendChild(tabEl)

    const contentEl =
      this.templates.characterContent.content.cloneNode(true).firstElementChild
    contentEl.dataset.characterId = character.id
    this.characterTabContent.appendChild(contentEl)

    this.updateCharacterInfoPanel(character)
    this.switchTab(character.id)
  }

  closeCharacterTab(characterId) {
    this.activeCharacterTabs.delete(characterId)
    const tab = this.characterTabs.querySelector(
      `[data-character-id="${characterId}"]`,
    )
    const content = this.characterTabContent.querySelector(
      `[data-character-id="${characterId}"]`,
    )
    const wasActive = tab && tab.classList.contains('active')
    if (tab) tab.remove()
    if (content) content.remove()
    if (wasActive && this.activeCharacterTabs.size > 0)
      this.switchTab(this.engine.player.id)
  }

  switchTab(characterId) {
    this.characterTabs
      .querySelectorAll('.character-tab')
      .forEach((t) =>
        t.classList.toggle('active', t.dataset.characterId === characterId),
      )
    this.characterTabContent
      .querySelectorAll('.content-pane')
      .forEach((p) =>
        p.classList.toggle('active', p.dataset.characterId === characterId),
      )
  }

  updateCharacterInfoPanel(character) {
    const contentPane = this.characterTabContent.querySelector(
      `.content-pane[data-character-id="${character.id}"]`,
    )
    if (!contentPane) return
    contentPane.querySelector('.char-info-name').textContent = character.name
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

  updateAllCharacterTabs() {
    this.activeCharacterTabs.forEach((charId) => {
      const character = this.engine.characters.find((c) => c.id === charId)
      if (character) this.updateCharacterInfoPanel(character)
    })
  }
}
