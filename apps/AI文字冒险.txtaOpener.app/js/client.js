import { t, loadLocaleData, setLocale } from './i18n/i18n.js'
import { libraries } from './libraries/index.js'

const DEFAULT_GAME_DESCRIPTION_KEY = 'defaultGameDescription'
const SYSTEM_PROMPT_KEY = 'systemPrompt'

function stringToSeed(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash |= 0 // Convert to 32bit integer
  }
  return hash
}

function seededRandom(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class TextAdventureClient {
  constructor(root) {
    this.root = root
    // DOM Elements
    this.gameTextEl = document.getElementById('game-text-display')
    this.actionsEl = document.getElementById('game-actions')
    this.logEl = document.getElementById('game-log')
    this.topHeaderTitle = document.getElementById('topHeaderTitle')
    this.themeStyleLink = document.getElementById('theme-style')
    this.minimapCanvas = document.getElementById('minimap-canvas')
    this.minimapCtx = this.minimapCanvas.getContext('2d')

    // Templates
    this.buttonTemplate = document.getElementById('action-button-template')

    // State
    this.conversationHistory = []
    this.isLoading = false
    this.actionTree = []
    this.menuBreadcrumbs = [] // e.g., [{text, actions}]

    // Minimap State
    this.mapData = {
      nodes: new Map(), // Map<string, {id, name}>
      links: new Set(), // Set<string> 'id1--id2'
    }
    this.locationPositions = new Map() // Map<string, {x, y}>
    this.currentLocationId = null
    this.layoutSeed = 0

    this.init()
  }

  async init() {
    // Load library for theme and locales
    if (libraries.length > 0) {
      const libraryInfo = libraries[0] // Use the first one
      const libraryModule = await libraryInfo.module()
      const libraryData = libraryModule.libraryData

      // Set theme
      if (libraryData.theme) {
        this.themeStyleLink.href = libraryData.theme
      }

      // Load locales and translate UI
      loadLocaleData(libraryData.locales)
      const availableLocales = Object.keys(libraryData.locales)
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

    this.actionsEl.addEventListener('click', this.handleActionClick.bind(this))
    window.addEventListener('resize', this.resizeMinimap.bind(this))

    await this.startGame()
  }

  async startGame() {
    this.setLoading(true)
    let gameDescription = ''
    let fileName = ''

    // Try to load game description from file
    if (typeof $file !== 'undefined' && $file.read) {
      try {
        const buffer = await $file.read()
        if (buffer && buffer.byteLength > 0) {
          gameDescription = new TextDecoder().decode(buffer)
        }
        const filePath = await $file.path()
        fileName = filePath.split('/').pop().split('.')[0]
        this.topHeaderTitle.innerText = ` - ${fileName}`
      } catch (e) {
        console.warn('Could not read game file.', e)
      }
    }
    this.layoutSeed = stringToSeed(fileName || 'default-adventure')

    // Use default if file is empty
    if (!gameDescription.trim()) {
      gameDescription = t(
        DEFAULT_GAME_DESCRIPTION_KEY,
        'Default game description.',
      )
    }

    // Prepare conversation for LLM
    this.conversationHistory = [
      {
        role: 'system',
        content: t(
          SYSTEM_PROMPT_KEY,
          'You are a text adventure game master...',
        ),
      },
      {
        role: 'user',
        content: gameDescription,
      },
    ]

    this.logEntry(
      t('gameResponse', 'Game: {0}', gameDescription),
      'game-response',
    )
    this.resizeMinimap()
    await this.getNextStep()
  }

  async handleActionClick(event) {
    if (this.isLoading) return

    const button = event.target.closest('.action-button')
    const breadcrumbLink = event.target.closest('.breadcrumb-link')

    if (breadcrumbLink) {
      const level = parseInt(breadcrumbLink.dataset.level, 10)
      // Go back to the selected breadcrumb level
      this.menuBreadcrumbs.splice(level + 1)
      this.renderCurrentMenu()
      return
    }

    if (!button) return

    // Find the action from the current menu level
    const currentMenu = this.menuBreadcrumbs[this.menuBreadcrumbs.length - 1]
    const actionIndex = parseInt(button.dataset.actionIndex, 10)
    const action = currentMenu.actions[actionIndex]

    if (!action) return

    // If the action has a submenu, navigate into it
    if (action.actionMenus && action.actionMenus.length > 0) {
      this.menuBreadcrumbs.push({
        text: action.text,
        actions: action.actionMenus,
      })
      this.renderCurrentMenu()
    } else {
      // Otherwise, execute the action by sending to AI
      this.setLoading(true)
      this.conversationHistory.push({ role: 'user', content: action.id })
      this.logEntry(
        t('playerAction', 'Player: {0}', action.text),
        'player-action',
      )
      await this.getNextStep()
    }
  }

  async getNextStep() {
    try {
      if (typeof $ai === 'undefined' || typeof $ai.chat !== 'function') {
        throw new Error('$ai.chat is not available.')
      }

      const responseFormat = {
        type: 'json_schema',
        json_schema: {
          name: 'response_format',
          strict: 'true',
          schema: {
            type: 'object',
            properties: {
              gameText: {
                type: 'string',
                description:
                  'The descriptive text of the current game scene, telling the player what is happening.',
              },
              currentLocation: {
                type: 'string',
                description: 'The current location the player character',
              },
              actionMenus: {
                type: 'array',
                description: 'A list of all actions the player can take.',
                items: {
                  type: 'object',
                  properties: {
                    id: {
                      type: 'string',
                      description:
                        "A unique identifier for the action, like 'go_north' or 'take_sword'.",
                    },
                    path: {
                      type: 'array',
                      items: {
                        type: 'string',
                      },
                      description: 'The path of the action in the menu.',
                    },
                  },
                  required: ['id', 'path'],
                },
              },
            },
            required: ['gameText', 'actionMenus', 'currentLocation'],
          },
        },
      }

      let response, responseData
      const tryChat = async () => {
        response = await $ai.chat({
          messages: this.conversationHistory.slice(-1),
          response_format: responseFormat,
        })

        // Parse and process response
        responseData = JSON.parse(response)
      }
      try {
        await tryChat()
      } catch (error) {
        console.error('Error during AI chat:', error, 'Try a second time.')
        const errorText = `Error: ${error.message}. Try a second time.`
        this.logEntry(errorText, 'error')
        await tryChat()
      }

      this.conversationHistory.push({ role: 'assistant', content: response })

      if (responseData.currentLocation) {
        this.updateMapState(responseData.currentLocation)
      }

      this.updateUI(responseData.gameText, responseData.actionMenus)
      this.logEntry(
        t('gameResponse', 'Game: {0}', responseData.gameText),
        'game-response',
      )
    } catch (error) {
      console.error('Error during AI chat:', error)
      const errorText = `Error: ${error.message}. Please check your setup.`
      this.updateUI(errorText, [])
      this.logEntry(errorText, 'error')
    } finally {
      this.setLoading(false)
    }
  }

  buildActionTree(flatActions) {
    const root = []

    for (const action of flatActions) {
      if (!action.path || action.path.length === 0) continue

      let currentLevel = root

      for (let i = 0; i < action.path.length; i++) {
        const pathPart = action.path[i]
        let node = currentLevel.find((n) => n.text === pathPart)

        if (!node) {
          node = {
            text: pathPart,
            actionMenus: [],
          }
          currentLevel.push(node)
        }

        if (i === action.path.length - 1) {
          node.id = action.id
        }

        currentLevel = node.actionMenus
      }
    }
    return root
  }

  updateUI(gameText, actions) {
    // Update main game text display
    this.gameTextEl.innerHTML = gameText.replace(/\n/g, '<br>')

    // Convert flat action list to a nested tree structure
    this.actionTree = this.buildActionTree(actions || [])
    this.menuBreadcrumbs = [
      { text: t('actionsTitle', 'Actions'), actions: this.actionTree },
    ]
    this.renderCurrentMenu()
  }

  renderCurrentMenu() {
    this.actionsEl.innerHTML = ''
    if (this.menuBreadcrumbs.length === 0) return

    const groupDiv = document.createElement('div')
    groupDiv.className = 'action-group'

    // Render Breadcrumbs
    const breadcrumbsDiv = document.createElement('div')
    breadcrumbsDiv.className = 'action-group-breadcrumbs'
    this.menuBreadcrumbs.forEach((crumb, index) => {
      const itemSpan = document.createElement('span')
      itemSpan.className = 'breadcrumb-item'

      const link = document.createElement('a')
      link.href = '#'
      link.className = 'breadcrumb-link'
      link.textContent = crumb.text
      link.dataset.level = index
      itemSpan.appendChild(link)

      if (index < this.menuBreadcrumbs.length - 1) {
        const separator = document.createElement('span')
        separator.className = 'breadcrumb-separator'
        separator.textContent = ' / '
        itemSpan.appendChild(separator)
      }
      breadcrumbsDiv.appendChild(itemSpan)
    })
    groupDiv.appendChild(breadcrumbsDiv)

    // Render Buttons
    const buttonsDiv = document.createElement('div')
    buttonsDiv.className = 'action-group-buttons'

    const currentMenu = this.menuBreadcrumbs[this.menuBreadcrumbs.length - 1]
    if (currentMenu.actions && currentMenu.actions.length > 0) {
      currentMenu.actions.forEach((action, index) => {
        const buttonClone = this.buttonTemplate.content.cloneNode(true)
        const button = buttonClone.querySelector('button')
        let buttonText = action.text
        if (action.actionMenus && action.actionMenus.length > 0) {
          buttonText += '...'
        }
        button.textContent = buttonText
        button.dataset.actionIndex = index // Use index to find it later
        buttonsDiv.appendChild(buttonClone)
      })
    }

    groupDiv.appendChild(buttonsDiv)
    this.actionsEl.appendChild(groupDiv)
  }

  logEntry(text, className) {
    const entry = document.createElement('div')
    entry.className = `timeline-entry ${className || ''}`
    entry.innerHTML = text.replace(/\n/g, '<br>')
    this.logEl.prepend(entry)
  }

  setLoading(isLoading) {
    this.isLoading = isLoading
    this.root.style.cursor = isLoading ? 'wait' : 'default'
    this.actionsEl.querySelectorAll('.action-button').forEach((button) => {
      button.disabled = isLoading
    })
  }

  // --- Minimap Methods ---
  updateMapState(newLocationName) {
    const previousLocationId = this.currentLocationId
    let needsLayoutUpdate = false

    if (newLocationName && !this.mapData.nodes.has(newLocationName)) {
      this.mapData.nodes.set(newLocationName, {
        id: newLocationName,
        name: newLocationName,
      })
      needsLayoutUpdate = true
    }
    this.currentLocationId = newLocationName

    if (previousLocationId && previousLocationId !== this.currentLocationId) {
      const linkIds = [previousLocationId, this.currentLocationId].sort()
      const linkKey = linkIds.join('--')
      if (!this.mapData.links.has(linkKey)) {
        this.mapData.links.add(linkKey)
        needsLayoutUpdate = true
      }
    }

    if (needsLayoutUpdate) {
      this.locationPositions.clear() // Force recalculation
    }

    this.drawMinimap()
  }

  resizeMinimap() {
    const canvas = this.minimapCanvas
    const dpr = window.devicePixelRatio || 1
    const parent = canvas.parentElement

    const cssWidth = parent.clientWidth
    const cssHeight = parent.clientHeight

    canvas.style.width = `${cssWidth}px`
    canvas.style.height = `${cssHeight}px`

    const newWidth = Math.round(cssWidth * dpr)
    const newHeight = Math.round(cssHeight * dpr)

    if (canvas.width !== newWidth || canvas.height !== newHeight) {
      canvas.width = newWidth
      canvas.height = newHeight
      this.locationPositions.clear() // Force recalculation on resize
    }
    this.drawMinimap()
  }

  calculateMinimapLayout() {
    if (this.mapData.nodes.size === 0) return

    this.locationPositions.clear()
    const random = seededRandom(this.layoutSeed)

    const nodeMap = new Map()
    const simNodes = []
    for (const node of this.mapData.nodes.values()) {
      const simNode = {
        ...node,
        neighbors: [],
        x: random() * 1000 - 500,
        y: random() * 1000 - 500,
        vx: 0,
        vy: 0,
      }
      nodeMap.set(node.id, simNode)
      simNodes.push(simNode)
    }

    for (const link of this.mapData.links) {
      const [id1, id2] = link.split('--')
      const node1 = nodeMap.get(id1)
      const node2 = nodeMap.get(id2)
      if (node1 && node2) {
        node1.neighbors.push(node2)
        node2.neighbors.push(node1) // For attraction force calculation
      }
    }

    const iterations = 300, kRepel = 250000, kAttract = 0.05, idealDist = 250, damping = 0.85;

    for (let i = 0; i < iterations; i++) {
      simNodes.forEach(n => { n.fx = 0; n.fy = 0; });

      for (let j = 0; j < simNodes.length; j++) {
        for (let k = j + 1; k < simNodes.length; k++) {
          const nA = simNodes[j], nB = simNodes[k];
          const dx = nA.x - nB.x, dy = nA.y - nB.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 1) distSq = 1;
          const dist = Math.sqrt(distSq);
          const force = kRepel / distSq, fx = (dx / dist) * force, fy = (dy / dist) * force;
          nA.fx += fx; nA.fy += fy; nB.fx -= fx; nB.fy -= fy;
        }
      }

      for (const nA of simNodes) {
        for (const nB of nA.neighbors) {
          const dx = nB.x - nA.x, dy = nB.y - nA.y;
          const dist = Math.sqrt(dx*dx + dy*dy) || 1;
          const force = kAttract * (dist - idealDist), fx = (dx / dist) * force, fy = (dy / dist) * force;
          nA.fx += fx; nA.fy += fy;
        }
      }

      for (const node of simNodes) {
        node.vx = (node.vx + node.fx) * damping;
        node.vy = (node.vy + node.fy) * damping;
        node.x += node.vx;
        node.y += node.vy;
      }
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    simNodes.forEach(node => {
      minX = Math.min(minX, node.x); maxX = Math.max(maxX, node.x);
      minY = Math.min(minY, node.y); maxY = Math.max(maxY, node.y);
    });
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;

    simNodes.forEach(node => {
      this.locationPositions.set(node.id, { x: node.x - centerX, y: node.y - centerY });
    });
  }

  drawMinimap() {
    const canvas = this.minimapCanvas
    const ctx = this.minimapCtx
    if (!canvas || !ctx || this.mapData.nodes.size === 0) {
        if(ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        return
    }

    if (this.locationPositions.size === 0) {
      this.calculateMinimapLayout()
    }

    const dpr = window.devicePixelRatio || 1
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const computedStyle = getComputedStyle(this.root)
    const goldColor = computedStyle.getPropertyValue('--tft-gold').trim() || '#ffd700'
    const textLightColor = computedStyle.getPropertyValue('--tft-text-light').trim() || '#f0e8d0'
    const connectionColor = computedStyle.getPropertyValue('--tft-minimap-connection-color').trim() || 'rgba(112, 160, 255, 0.3)'
    const shadowColor = computedStyle.getPropertyValue('--tft-minimap-shadow-color').trim() || 'rgba(0, 0, 0, 0.9)'

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for(const pos of this.locationPositions.values()) {
        minX = Math.min(minX, pos.x); maxX = Math.max(maxX, pos.x);
        minY = Math.min(minY, pos.y); maxY = Math.max(maxY, pos.y);
    }

    const layoutWidth = (maxX - minX) || 1, layoutHeight = (maxY - minY) || 1;
    const PADDING = 40;
    const scale = Math.min((width - PADDING*2) / layoutWidth, (height - PADDING*2) / layoutHeight);
    const translateX = width/2 - ((minX + maxX)/2) * scale;
    const translateY = height/2 - ((minY + maxY)/2) * scale;
    
    ctx.translate(translateX, translateY)
    ctx.scale(scale, scale)

    // Draw connections
    ctx.strokeStyle = connectionColor;
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    for (const link of this.mapData.links) {
      const [id1, id2] = link.split('--');
      const pos1 = this.locationPositions.get(id1);
      const pos2 = this.locationPositions.get(id2);
      if (pos1 && pos2) {
        ctx.moveTo(pos1.x, pos1.y);
        ctx.lineTo(pos2.x, pos2.y);
      }
    }
    ctx.stroke();

    // Draw nodes
    const fontSize = 14 / scale
    ctx.font = `bold ${fontSize}px sans-serif`
    ctx.textAlign = 'center'

    for (const node of this.mapData.nodes.values()) {
      const pos = this.locationPositions.get(node.id)
      if (!pos) continue

      const isCurrent = node.id === this.currentLocationId;
      const nodeRadius = 8 / scale

      ctx.beginPath()
      ctx.arc(pos.x, pos.y, nodeRadius, 0, Math.PI * 2)
      ctx.fillStyle = isCurrent ? goldColor : textLightColor;
      ctx.fill()

      ctx.shadowColor = shadowColor
      ctx.shadowBlur = 6 / scale
      ctx.fillStyle = isCurrent ? goldColor : textLightColor;
      ctx.fillText(node.name, pos.x, pos.y - (nodeRadius + 12 / scale))
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0
    }
  }
}
