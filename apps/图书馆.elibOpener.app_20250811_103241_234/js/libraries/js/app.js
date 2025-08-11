import { t } from './i18n/i18n.js';
import { libraries } from './libraries/index.js';
import { GameEngine } from './game/GameEngine.js';
import { AsyncController } from './game/controllers/AsyncController.js';
import { loadLocaleData, setLocale } from './i18n/i18n.js';

export class App {
  constructor(root) {
    this.root = root;
    // DOM Elements
    this.appContainer = document.querySelector('.app-container');
    this.librarySelectionOverlay = document.getElementById('library-selection-overlay');
    this.libraryListEl = document.getElementById('library-list');
    this.outputEl = document.getElementById('game-output');
    this.actionsEl = document.getElementById('game-actions');
    this.minimapCanvas = document.getElementById('minimapCanvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.minimapSubtitle = document.getElementById('minimapSubtitle');
    this.characterTabs = document.getElementById('character-tabs');
    this.characterTabContent = document.getElementById('character-tab-content');
    
    // Input Overlays
    this.bookReaderOverlay = document.getElementById('book-reader-overlay');
    this.bookReaderTitle = document.getElementById('book-reader-title');
    this.bookReaderIframe = document.getElementById('book-reader-iframe');
    this.bookReaderCloseBtn = document.getElementById('book-reader-close');

    this.textInputOverlay = document.getElementById('text-input-overlay');
    this.textInputTitle = document.getElementById('text-input-title');
    this.textInputField = document.getElementById('text-input-field');
    this.textInputCancelBtn = document.getElementById('text-input-cancel');
    this.textInputSubmitBtn = document.getElementById('text-input-submit');

    this.tableInputOverlay = document.getElementById('table-input-overlay');
    this.tableInputTitle = document.getElementById('table-input-title');
    this.tableInputContent = document.getElementById('table-input-content');
    this.tableInputAddRowBtn = document.getElementById('table-input-add-row');
    this.tableInputCancelBtn = document.getElementById('table-input-cancel');
    this.tableInputSubmitBtn = document.getElementById('table-input-submit');

    // Templates
    this.templates = {
        characterTab: document.getElementById('character-tab-template'),
        characterContent: document.getElementById('character-content-template'),
        propertyGroup: document.getElementById('property-group-template'),
        infoItem: document.getElementById('info-item-template'),
        actionButton: document.getElementById('action-button-template'),
    };

    // State
    this.subtitleTimeout = null;
    this.locationPositions = new Map();
    this.minimapClickableAreas = [];
    this.activeCharacterTabs = new Set();
    this.currentGameData = null; // Holds the persistent game data (world, items, characters)

    // Core Components
    this.engine = null;
    this.playerController = null;

    this.addEventListeners();
    this.init();
  }

  setupStaticUI(storyData) {
    const locales = storyData.locales;
    loadLocaleData(locales);

    const availableLocales = Object.keys(locales);
    if (availableLocales.includes('zh-CN')) {
        setLocale('zh-CN');
    } else if (availableLocales.length > 0) {
        setLocale(availableLocales[0]);
    }

    document.querySelectorAll('[data-lang-key]').forEach(element => {
        const key = element.dataset.langKey;
        const fallback = element.textContent;
        element.textContent = t(key, fallback);
    });
  }

  addEventListeners() {
      this.minimapCanvas.addEventListener('click', this.handleMinimapClick.bind(this));
      this.characterTabs.addEventListener('click', this.handleTabClick.bind(this));
      window.addEventListener('resize', this.resizeMinimap.bind(this));
  }

  async init() {
    if (typeof $window !== 'undefined' && $window.registerMenus) {
        $window.registerMenus(
          { id: 'new-game', name: t('newGame', 'New Game'), execute: () => this.newGame() },
          { id: 'save-game', name: t('saveGame', 'Save Game'), execute: async ({ boundMenu }) => {
              if (typeof $file === 'undefined' || !$file.write || !this.engine) return;
              boundMenu.enabled = true;
              try { await this.saveGame(); } finally { boundMenu.enabled = false; }
          }}
        );
    }
    await this.loadAndStartGame();
  }

  async loadAndStartGame() {
      let loadedData = null;
      if (typeof $file !== 'undefined' && $file.read) {
          try {
              const buffer = await $file.read();
              if (buffer && buffer.byteLength > 0) {
                  const json = new TextDecoder().decode(buffer);
                  loadedData = JSON.parse(json);
              }
          } catch (e) {
              console.warn("Could not read or parse game data file, starting new game.", e);
          }
      }

      if (!loadedData) {
          this.showLibrarySelection();
          return;
      }
      
      this.sanitizeGameData(loadedData);
      await this._initializeGameWithData(loadedData);
  }

  sanitizeGameData(data) {
      if (!data.libraryId || !libraries.some(l => l.id === data.libraryId)) {
          data.libraryId = libraries[0]?.id;
      }
      if (!data.world || !data.world.locations || data.world.locations.length === 0) {
          data.world = { locations: [{ id: 'start', name: 'Start' }], connections: [] };
      }
      if (!data.characters) {
          data.characters = [];
      }
      const hasPlayer = data.characters.some(c => c.agents && c.agents.includes('controller.player'));
      if (!hasPlayer) {
          data.characters.push({
              id: "player",
              name: "Player",
              type: "player",
              agents: ["controller.player", "geo", "item", "time", "build"],
              locationId: data.world.locations[0].id,
              items: []
          });
      }
      return data;
  }

  newGame() {
    this.showLibrarySelection();
  }

  showLibrarySelection() {
    this.appContainer.classList.add('hidden');
    this.librarySelectionOverlay.classList.remove('hidden');
    this.libraryListEl.innerHTML = '';

    libraries.forEach(library => {
        const libraryItem = document.createElement('div');
        libraryItem.className = 'library-item';
        libraryItem.textContent = library.name;
        libraryItem.dataset.libraryId = library.id;
        this.libraryListEl.appendChild(libraryItem);
    });

    this.libraryListEl.onclick = async (e) => {
        const libraryId = e.target.dataset.libraryId;
        if (libraryId) {
            const libraryInfo = libraries.find(s => s.id === libraryId);
            const libraryModule = await libraryInfo.module();
            const libStoryData = libraryModule.storyData;

            // Create a default game data object from the library
            const newGameData = {
                libraryId: libStoryData.id,
                name: libStoryData.name,
                world: libStoryData.world,
                items: libStoryData.items,
                characters: libStoryData.characters,
                engineState: null // No engine state for a new game
            };
            await this._initializeGameWithData(newGameData);
        }
    };
  }

  async loadLibrary(libraryId) {
      const libraryInfo = libraries.find(s => s.id === libraryId);
      if (!libraryInfo) throw new Error(`Library not found: ${libraryId}`);
      const libraryModule = await libraryInfo.module();
      return libraryModule.storyData;
  }

  async _initializeGameWithData(data) {
      this.currentGameData = data;
      const libraryData = await this.loadLibrary(data.libraryId);

      // Construct the storyData object the engine will use
      const storyData = {
          id: data.libraryId,
          name: data.name || libraryData.name,
          locales: libraryData.locales,
          world: data.world,
          items: data.items,
          characters: data.characters
      };

      this._initializeGame(storyData, data.engineState);
  }

  _commonGameSetup() {
    this.outputEl.innerHTML = '';
    this.actionsEl.innerHTML = '';
    this.characterTabs.innerHTML = '';
    this.characterTabContent.innerHTML = '';
    this.activeCharacterTabs.clear();
    this.locationPositions.clear();

    const updateUICallback = () => {
        if (!this.engine) return;
        this.drawMinimap();
        this.updateAllCharacterTabs();
    };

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
        this.templates.actionButton
    );
  }

  _initializeGame(storyData, engineState = null) {
      this.librarySelectionOverlay.classList.add('hidden');
      this.appContainer.classList.remove('hidden');

      this.setupStaticUI(storyData);
      this._commonGameSetup();

      this.engine = new GameEngine(storyData);
      if (engineState) {
          this.engine.deserialize(engineState, this.playerController);
      } else {
          this.engine.start(this.playerController);
      }
      this._finishGameSetup(engineState);
  }

  _finishGameSetup(engineState = null) {
      if (engineState && engineState.ui && engineState.ui.activeTabs) {
          engineState.ui.activeTabs.forEach(charId => {
              const char = this.engine.characters.find(c => c.id === charId);
              if (char) this.openCharacterTab(char);
          });
      }
      this.openCharacterTab(this.engine.player, false);
      this.playerController.updateUI();
      if (engineState && engineState.ui && engineState.ui.activeTabId) {
         this.switchTab(engineState.ui.activeTabId);
      } else {
         this.switchTab(this.engine.player.id);
      }
      this.resizeMinimap(); // Set initial size
  }

  async saveGame() {
    if (!this.engine || !this.currentGameData || typeof $file === 'undefined' || !$file.write) return;
    
    const engineState = this.engine.serialize();
    // Add UI state to the engine state part of the save
    engineState.ui = {
        activeTabs: Array.from(this.activeCharacterTabs),
        activeTabId: this.characterTabs.querySelector('.active')?.dataset.characterId || this.engine.player.id
    };

    // The engine's serialized state is dynamic. We store it in our persistent data object.
    this.currentGameData.engineState = engineState;
    
    const jsonState = JSON.stringify(this.currentGameData, null, 2);
    await $file.write(new TextEncoder().encode(jsonState).buffer);
  }
  
  showSubtitle(html) {
      clearTimeout(this.subtitleTimeout);
      this.minimapSubtitle.innerHTML = html;
      this.minimapSubtitle.classList.add('visible');
      this.subtitleTimeout = setTimeout(() => { this.minimapSubtitle.classList.remove('visible'); }, 4000);
  }

  async showBookReader(book) {
    return new Promise(async (resolve) => {
        this.bookReaderTitle.textContent = book.name;
        this.bookReaderOverlay.classList.remove('hidden');

        // Reset iframe
        this.bookReaderIframe.src = 'about:blank';
        this.bookReaderIframe.srcdoc = '';

        if (book.meta && book.meta.url) {
            this.bookReaderIframe.src = book.meta.url;
        } else if (book.content) {
            this.bookReaderIframe.srcdoc = `<pre style="white-space: pre-wrap; word-break: break-word;">${book.content}</pre>`;
        } else {
            this.bookReaderIframe.srcdoc = '(Empty Book)';
        }

        const closeHandler = () => {
            cleanup();
            resolve();
        };

        const cleanup = () => {
            this.bookReaderOverlay.classList.add('hidden');
            // Reset iframe to stop any loading/scripts
            this.bookReaderIframe.src = 'about:blank';
            this.bookReaderIframe.srcdoc = '';
            this.bookReaderCloseBtn.removeEventListener('click', closeHandler);
        };

        this.bookReaderCloseBtn.addEventListener('click', closeHandler);
    });
  }

  async promptForText(title, defaultValue = '') {
    return new Promise((resolve) => {
        this.textInputTitle.textContent = title;
        this.textInputField.value = defaultValue;
        this.textInputOverlay.classList.remove('hidden');
        this.textInputField.focus();
        this.textInputField.select();

        const cleanup = () => {
            this.textInputOverlay.classList.add('hidden');
            this.textInputSubmitBtn.removeEventListener('click', submitHandler);
            this.textInputCancelBtn.removeEventListener('click', cancelHandler);
            this.textInputField.removeEventListener('keydown', keydownHandler);
        };

        const submitHandler = () => {
            cleanup();
            resolve(this.textInputField.value);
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

        this.textInputSubmitBtn.addEventListener('click', submitHandler);
        this.textInputCancelBtn.addEventListener('click', cancelHandler);
        this.textInputField.addEventListener('keydown', keydownHandler);
    });
  }

  async promptForTable(title, defaultValue = []) {
    return new Promise((resolve) => {
        this.tableInputTitle.textContent = title;
        this.tableInputOverlay.classList.remove('hidden');

        let currentData = JSON.parse(JSON.stringify(defaultValue)); // Deep copy

        const renderTable = () => {
            let tableHTML = '<table><thead><tr><th>Key</th><th>Value</th><th></th></tr></thead><tbody>';
            currentData.forEach((row, index) => {
                tableHTML += `
                    <tr>
                        <td><input type="text" class="table-key-input" data-index="${index}" value="${row.key || ''}"></td>
                        <td><input type="text" class="table-value-input" data-index="${index}" value="${row.value || ''}"></td>
                        <td><button class="delete-row-button" data-index="${index}">&times;</button></td>
                    </tr>
                `;
            });
            tableHTML += '</tbody></table>';
            this.tableInputContent.innerHTML = tableHTML;
        };

        renderTable();

        const addRowHandler = () => {
            currentData.push({ key: '', value: '' });
            renderTable();
        };

        const contentClickHandler = (e) => {
            if (e.target.matches('.delete-row-button')) {
                const index = parseInt(e.target.dataset.index, 10);
                currentData.splice(index, 1);
                renderTable();
            }
        };

        const submitHandler = () => {
            const result = [];
            const rows = this.tableInputContent.querySelectorAll('tbody tr');
            rows.forEach(row => {
                const keyInput = row.querySelector('.table-key-input');
                const valueInput = row.querySelector('.table-value-input');
                if (keyInput && valueInput && keyInput.value.trim() !== '') {
                    result.push({ key: keyInput.value.trim(), value: valueInput.value });
                }
            });
            cleanup();
            resolve(result);
        };

        const cancelHandler = () => {
            cleanup();
            resolve(null);
        };

        const cleanup = () => {
            this.tableInputOverlay.classList.add('hidden');
            this.tableInputSubmitBtn.removeEventListener('click', submitHandler);
            this.tableInputCancelBtn.removeEventListener('click', cancelHandler);
            this.tableInputAddRowBtn.removeEventListener('click', addRowHandler);
            this.tableInputContent.removeEventListener('click', contentClickHandler);
        };

        this.tableInputSubmitBtn.addEventListener('click', submitHandler);
        this.tableInputCancelBtn.addEventListener('click', cancelHandler);
        this.tableInputAddRowBtn.addEventListener('click', addRowHandler);
        this.tableInputContent.addEventListener('click', contentClickHandler);
    });
  }

  recalculateMinimapLayout() {
    this.locationPositions.clear();
  }

  resizeMinimap() {
    const { minimapCanvas: canvas } = this;
    const dpr = window.devicePixelRatio || 1;

    const cssWidth = canvas.parentElement.clientWidth;
    const cssHeight = cssWidth * 9 / 16;

    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    const newWidth = Math.round(cssWidth * dpr);
    const newHeight = Math.round(cssHeight * dpr);

    if (canvas.width !== newWidth || canvas.height !== newHeight) {
        canvas.width = newWidth;
        canvas.height = newHeight;
        this.locationPositions.clear(); // Force recalculation
    }
    this.drawMinimap();
  }

  calculateMinimapLayout() {
    if (!this.engine || !this.engine.systems.get('geo')) return;
    const { world } = this.engine.systems.get('geo');
    if (world.length === 0) return;

    this.locationPositions.clear();

    // Phase 1: Establish levels using BFS to handle complex graphs
    const nodes = world.map(loc => ({
        id: loc.id,
        loc,
        neighbors: [], // A list of neighbor node objects
        level: -1,
    }));
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    // Build neighbor graph
    nodes.forEach(node => {
        const loc = node.loc;
        const connectedLocs = [loc.parent, ...(loc.children || [])].filter(Boolean);
        for(const connectedLoc of connectedLocs){
            if(nodeMap.has(connectedLoc.id)){
                node.neighbors.push(nodeMap.get(connectedLoc.id));
            }
        }
    });

    const roots = nodes.filter(n => n.loc.parent === null);
    if (roots.length === 0 && nodes.length > 0) {
        roots.push(nodes[0]); // Fallback for fully cyclical graph
    }

    const visited = new Set();
    let queue = [];
    let maxLevel = 0;

    let unvisitedNodes = [...nodes];
    while (unvisitedNodes.length > 0) {
        let currentRoot = unvisitedNodes[0];
        currentRoot.level = 0;
        queue = [currentRoot];
        visited.add(currentRoot.id);

        let head = 0;
        while (head < queue.length) {
            const current = queue[head++];
            maxLevel = Math.max(maxLevel, current.level);
            for (const neighbor of current.neighbors) {
                if (!visited.has(neighbor.id)) {
                    visited.add(neighbor.id);
                    neighbor.level = current.level + 1;
                    queue.push(neighbor);
                }
            }
        }
        unvisitedNodes = unvisitedNodes.filter(n => !visited.has(n.id));
    }
    
    // Phase 2: Position nodes in a large virtual grid
    const levelCounts = new Array(maxLevel + 1).fill(0);
    nodes.forEach(node => { if(node.level >= 0) levelCounts[node.level]++; });

    const levelPlaced = new Array(maxLevel + 1).fill(0);
    const VIRTUAL_WIDTH_PER_NODE = 250;
    const VIRTUAL_HEIGHT_PER_LEVEL = 200;

    nodes.forEach(node => {
        if(node.level < 0) return;
        const level = node.level;
        const totalInLevel = levelCounts[level];
        const indexInLevel = levelPlaced[level];

        const levelWidth = (totalInLevel - 1) * VIRTUAL_WIDTH_PER_NODE;
        const startX = -levelWidth / 2;

        const x = startX + indexInLevel * VIRTUAL_WIDTH_PER_NODE;
        const y = level * VIRTUAL_HEIGHT_PER_LEVEL;

        levelPlaced[level]++;
        this.locationPositions.set(node.id, { 
            x: x + (Math.random() - 0.5) * 100, 
            y: y + (Math.random() - 0.5) * 50
        });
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
    
    // --- Determine visible locations (player loc, neighbors, and neighbors of neighbors) --- //
    const playerLoc = player.getAgent('geo')?.location;
    if (!playerLoc) return;

    const getConnections = (loc) => {
        if (!loc) return [];
        const connectedLocs = [loc.parent, ...(loc.children || [])].filter(Boolean);
        const allConnected = [...new Set(connectedLocs.map(l => l.id))]
            .map(id => geoSystem.world.find(l => l.id === id));
        return allConnected.filter(Boolean);
    };

    const visibleLocations = new Set();
    visibleLocations.add(playerLoc);
    const level1 = getConnections(playerLoc);
    level1.forEach(loc => visibleLocations.add(loc));
    level1.forEach(locL1 => {
        const level2 = getConnections(locL1);
        level2.forEach(locL2 => visibleLocations.add(locL2));
    });

    // Get computed styles
    const computedStyle = getComputedStyle(this.root);
    const goldColor = computedStyle.getPropertyValue('--tft-gold').trim();
    const textLightColor = computedStyle.getPropertyValue('--tft-text-light').trim();
    const blueGlowColor = computedStyle.getPropertyValue('--tft-blue-glow').trim();

    // --- Phase 1: Calculate Bounding Box and Transform for VISIBLE area --- //
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let visiblePositionsFound = false;
    visibleLocations.forEach(loc => {
        const pos = this.locationPositions.get(loc.id);
        if (pos) {
            minX = Math.min(minX, pos.x);
            maxX = Math.max(maxX, pos.x);
            minY = Math.min(minY, pos.y);
            maxY = Math.max(maxY, pos.y);
            visiblePositionsFound = true;
        }
    });

    if (!visiblePositionsFound) return;
    
    const layoutWidth = (maxX - minX) || 1;
    const layoutHeight = (maxY - minY) || 1;
    
    const PADDING = 40; // Pixel padding around the map
    const scaleX = (width - PADDING * 2) / layoutWidth;
    const scaleY = (height - PADDING * 2) / layoutHeight;
    const scale = Math.min(scaleX, scaleY);

    // Calculate translation to center the scaled map
    const totalOffsetX = (width - layoutWidth * scale) / 2;
    const totalOffsetY = (height - layoutHeight * scale) / 2;
    const translateX = totalOffsetX - (minX * scale);
    const translateY = totalOffsetY - (minY * scale);

    // --- Phase 2: Draw Scene --- //
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Apply the final calculated transform
    ctx.translate(translateX, translateY);
    ctx.scale(scale, scale);

    // Draw connection lines for ALL locations
    ctx.strokeStyle = 'rgba(112, 160, 255, 0.3)';
    ctx.lineWidth = 1.5 / scale; // Keep line width consistent after scaling
    world.forEach(loc => {
        const connections = [loc.parent, ...loc.children].filter(Boolean);
        const uniqueConnections = [...new Set(connections.map(c => c.id))];
        
        uniqueConnections.forEach(connId => {
            const pos = this.locationPositions.get(loc.id);
            const connPos = this.locationPositions.get(connId);
            if (pos && connPos) {
                ctx.beginPath();
                ctx.moveTo(pos.x, pos.y);
                ctx.lineTo(connPos.x, connPos.y);
                ctx.stroke();
            }
        });
    });

    // Draw ALL location nodes and create clickable areas for them
    const nodeRadius = 5 / scale;
    const fontSize = 12 / scale;
    ctx.font = `${fontSize}px Georgia`;
    ctx.textAlign = 'center';

    world.forEach(loc => {
        const pos = this.locationPositions.get(loc.id);
        if (!pos) return;
        const isPlayerHere = playerLoc.id === loc.id;
        const isVisible = visibleLocations.has(loc);
        
        ctx.globalAlpha = isVisible ? 1.0 : 0.3;
        ctx.fillStyle = isPlayerHere ? goldColor : textLightColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, nodeRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        ctx.shadowBlur = 5 / scale;
        ctx.shadowOffsetY = 2 / scale;
        ctx.fillStyle = textLightColor;
        ctx.fillText(loc.name, pos.x, pos.y - (15 / scale));
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Add clickable area for location
        const screenX = (pos.x * scale) + translateX;
        const screenY = (pos.y * scale) + translateY;
        this.minimapClickableAreas.push({ type: 'location', data: loc, x: screenX, y: screenY, radius: nodeRadius * 3 });
    });
    ctx.globalAlpha = 1.0; // Reset alpha

    // Group characters by location
    const charactersByLocation = new Map();
    characters.forEach(char => {
        const charLocation = char.getAgent('geo')?.location;
        if (charLocation && this.locationPositions.has(charLocation.id)) {
            const locId = charLocation.id;
            if (!charactersByLocation.has(locId)) charactersByLocation.set(locId, []);
            charactersByLocation.get(locId).push(char);
        }
    });

    // Draw characters and create clickable areas
    for (const [locId, charsInLoc] of charactersByLocation.entries()) {
        const layoutPos = this.locationPositions.get(locId);
        if (!layoutPos) continue;
        if (!visibleLocations.has(charsInLoc[0].getAgent('geo').location)) continue;

        const drawCharAt = (char, drawX, drawY) => {
            ctx.fillStyle = char === player ? blueGlowColor : '#e74c3c';
            ctx.beginPath();
            ctx.arc(drawX, drawY, nodeRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#121218';
            ctx.lineWidth = 2 / scale;
            ctx.stroke();

            // Clickable areas need screen coordinates. Transform the point.
            const screenX = (drawX * scale) + translateX;
            const screenY = (drawY * scale) + translateY;
            // Push character clickable areas *after* locations, so they are checked first
            this.minimapClickableAreas.push({ type: 'character', data: char, x: screenX, y: screenY, radius: 6 });
        };
        
        if (charsInLoc.length === 1) {
            // Draw single character slightly offset from the center so the location dot is visible
            const offset = 7 / scale;
            drawCharAt(charsInLoc[0], layoutPos.x + offset, layoutPos.y);
        } else {
            const clusterRadius = 10 / scale;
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
    if (!this.engine || !this.playerController) return;

    const rect = this.minimapCanvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    let clickedArea = null;

    // Find the topmost clickable area. Iterate backwards as characters are added last.
    for (const area of this.minimapClickableAreas.slice().reverse()) {
        const distanceSq = Math.pow(x - area.x, 2) + Math.pow(y - area.y, 2);
        if (distanceSq < Math.pow(area.radius, 2)) {
            clickedArea = area;
            break;
        }
    }

    if (!clickedArea) return;

    if (clickedArea.type === 'character') {
        this.openCharacterTab(clickedArea.data);
        return;
    }

    if (clickedArea.type === 'location') {
        const playerGeoAgent = this.engine.player.getAgent('geo');
        const currentLoc = playerGeoAgent.location;
        const targetLoc = clickedArea.data;

        if (currentLoc.id === targetLoc.id) return; // Already there

        // Check for direct connection
        const connectedLocations = [currentLoc.parent, ...currentLoc.children].filter(Boolean);
        const isConnected = connectedLocations.some(loc => loc.id === targetLoc.id);

        if (isConnected) {
            // A path of length 2 (current, target) will result in a single move.
            this.playerController.startAutopilot([currentLoc, targetLoc]);
        }
        // If not connected, do nothing as per requirement.
    }
  }

  handleTabClick(event) {
    const tab = event.target.closest('.character-tab');
    if (!tab) return;
    const characterId = tab.dataset.characterId;
    if (event.target.matches('.close-tab-button')) this.closeCharacterTab(characterId); else this.switchTab(characterId);
  }

  openCharacterTab(character, isClosable = true) {
    if (character.id === this.engine.player.id) {
        isClosable = false;
    }

    if (this.activeCharacterTabs.has(character.id)) {
        this.switchTab(character.id);
        return;
    }

    // Limit non-player tabs to 2
    if (character.id !== this.engine.player.id) {
        const npcTabs = Array.from(this.activeCharacterTabs).filter(id => id !== this.engine.player.id);
        if (npcTabs.length >= 2) {
            const oldestNpcTabId = npcTabs[0];
            this.closeCharacterTab(oldestNpcTabId);
        }
    }

    this.activeCharacterTabs.add(character.id);

    const tabEl = this.templates.characterTab.content.cloneNode(true).firstElementChild;
    tabEl.dataset.characterId = character.id;
    tabEl.querySelector('.tab-name').textContent = character.name;
    if (!isClosable) tabEl.querySelector('.close-tab-button').remove();
    this.characterTabs.appendChild(tabEl);

    const contentEl = this.templates.characterContent.content.cloneNode(true).firstElementChild;
    contentEl.dataset.characterId = character.id;
    this.characterTabContent.appendChild(contentEl);

    this.updateCharacterInfoPanel(character);
    this.switchTab(character.id);
  }

  closeCharacterTab(characterId) {
    this.activeCharacterTabs.delete(characterId);
    const tab = this.characterTabs.querySelector(`[data-character-id="${characterId}"]`);
    const content = this.characterTabContent.querySelector(`[data-character-id="${characterId}"]`);
    const wasActive = tab && tab.classList.contains('active');
    if (tab) tab.remove();
    if (content) content.remove();
    if (wasActive && this.activeCharacterTabs.size > 0) this.switchTab(this.engine.player.id);
  }

  switchTab(characterId) {
    this.characterTabs.querySelectorAll('.character-tab').forEach(t => t.classList.toggle('active', t.dataset.characterId === characterId));
    this.characterTabContent.querySelectorAll('.content-pane').forEach(p => p.classList.toggle('active', p.dataset.characterId === characterId));
  }

  updateCharacterInfoPanel(character) {
    const contentPane = this.characterTabContent.querySelector(`.content-pane[data-character-id="${character.id}"]`);
    if (!contentPane) return;
    contentPane.querySelector('.char-info-name').textContent = character.name;
    const propertiesContainer = contentPane.querySelector('.char-property-groups');
    propertiesContainer.innerHTML = '';

    const groups = new Map();
    for (const agent of character.agents.values()) {
        // The time system name is hardcoded here for translation simplicity.
        const agentProps = agent.getDisplayProperties();
        if (!agentProps) continue;
        for (const groupData of agentProps) {
            if (!groups.has(groupData.systemName)) groups.set(groupData.systemName, []);
            groups.get(groupData.systemName).push(...groupData.properties);
        }
    }

    for (const [systemName, properties] of groups.entries()) {
        if (properties.length === 0) continue;
        const groupEl = this.templates.propertyGroup.content.cloneNode(true).firstElementChild;
        groupEl.querySelector('.property-group-title').textContent = systemName;
        const groupContent = groupEl.querySelector('.property-group-content');
        for (const prop of properties) {
            const itemEl = this.templates.infoItem.content.cloneNode(true).firstElementChild;
            itemEl.querySelector('.key').textContent = prop.key;
            itemEl.querySelector('.value').textContent = prop.value;
            groupContent.appendChild(itemEl);
        }
        propertiesContainer.appendChild(groupEl);
    }
  }

  updateAllCharacterTabs() {
    this.activeCharacterTabs.forEach(charId => {
        const character = this.engine.characters.find(c => c.id === charId);
        if (character) this.updateCharacterInfoPanel(character);
    });
  }
}