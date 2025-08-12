import { t, setLocale } from './i18n/i18n.js'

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
    this.actionsEl = document.getElementById('game-actions')
    this.logEl = document.getElementById('game-log')
    this.topHeaderTitle = document.getElementById('topHeaderTitle')
    this.themeStyleLink = document.getElementById('theme-style')
    this.minimapCanvas = document.getElementById('minimap-canvas')
    this.minimapCtx = this.minimapCanvas.getContext('2d')
    this.playerStatsOverlay = document.getElementById('player-stats-overlay')
    this.sceneSubtitleContainer = document.getElementById(
      'scene-subtitle-container',
    )

    // Input Overlays
    this.textInputOverlay = document.getElementById('text-input-overlay')
    this.textInputTitle = document.getElementById('text-input-title')
    this.textInputField = document.getElementById('text-input-field')
    this.textInputCancelBtn = document.getElementById('text-input-cancel')
    this.textInputSubmitBtn = document.getElementById('text-input-submit')

    this.descriptionEditorOverlay = document.getElementById(
      'description-editor-overlay',
    )
    this.descriptionEditorField = document.getElementById(
      'description-editor-field',
    )
    this.descriptionEditorCancelBtn = document.getElementById(
      'description-editor-cancel',
    )
    this.descriptionEditorApplyBtn = document.getElementById(
      'description-editor-apply',
    )

    // Templates
    this.buttonTemplate = document.getElementById('action-button-template')
    this.statItemTemplate = document.getElementById('player-stat-item-template')

    // State
    this.conversationHistory = []
    this.isLoading = false
    this.actionTree = []
    this.menuBreadcrumbs = [] // e.g., [{text, actions}]
    this.playerStats = []
    this.playerInventory = []
    this.maxSubtitles = 4
    this.subtitleQueue = []
    this.subtitleTimer = null
    this.subtitleInterval = 500 // Time in ms between new subtitles
    this.subtitleHideTimer = null
    this.subtitleHideDelay = 2500 // Time to wait before hiding container
    this.contextMenuEl = null
    this.hideDisplayTimeout = null

    // Minimap State
    this.mapData = {
      nodes: new Map(), // Map<string, {id, name, neighbors: Location[]}>
      links: new Set(), // Set<string> 'id1--id2'
    }
    this.locationPositions = new Map() // Map<string, {x, y}>
    this.currentLocationId = null
    this.layoutSeed = 0

    // Additions for advanced minimap
    this.lastPlayerLocationId = null
    this.minimapClickableAreas = []

    // Minimap animation state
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

    this.init()
  }

  async init() {
    // Locales are now hardcoded in i18n.js. Set the default.
    setLocale('zh-CN')

    // Translate initial UI elements
    document.querySelectorAll('[data-lang-key]').forEach((element) => {
      const key = element.dataset.langKey
      const fallback = element.textContent
      element.textContent = t(key, fallback)
    })

    this.addEventListeners()
    await this.startGame()

    this.pulseAnimation.startTime = performance.now()
    requestAnimationFrame(this.animatePulse.bind(this))
  }

  addEventListeners() {
    this.actionsEl.addEventListener('click', this.handleActionClick.bind(this))
    window.addEventListener('resize', this.resizeMinimap.bind(this))
    this.minimapCanvas.addEventListener(
      'click',
      this.handleMinimapClick.bind(this),
    )
    this.topHeaderTitle.addEventListener(
      'click',
      this.showDescriptionEditor.bind(this),
    )
    document.addEventListener('click', this.handleDocumentClick.bind(this))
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
          gameDescription = new TextDecoder().decode(buffer).trim()
        }
        const filePath = await $file.path()
        this.fileName = filePath.split('/').pop().split('.')[0]
        if (!gameDescription) {
          gameDescription = this.fileName
        }
      } catch (e) {
        console.warn('Could not read game file.', e)
      }
    } else {
      this.fileName = t('libraryName')
    }
    this.topHeaderTitle.innerText = this.fileName
    this.layoutSeed = stringToSeed(fileName || 'default-adventure')

    // Use default if file is empty
    if (!gameDescription.trim()) {
      gameDescription = t(
        DEFAULT_GAME_DESCRIPTION_KEY,
        'Default game description.',
      )
    }

    gameDescription = t('gameDescriptionPrefix') + gameDescription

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
    this.renderPlayerStats()
    await this.getNextStep()
  }

  async handleManualInputAction() {
    if (this.isLoading) return
    const text = await this.promptForText(
      t('manualInputPrompt', 'Enter action:'),
    )
    if (text && text.trim()) {
      this.setLoading(true)
      this.conversationHistory.push({ role: 'user', content: text })
      this.logEntry(t('playerAction', 'Player: {0}', text), 'player-action')
      await this.getNextStep()
    }
  }

  async handleActionClick(event) {
    if (this.isLoading) return

    // Prioritize breadcrumb clicks
    const breadcrumbLink = event.target.closest('.breadcrumb-link')
    if (breadcrumbLink) {
      const level = parseInt(breadcrumbLink.dataset.level, 10)

      // The CSS should prevent clicks on the last item, but this is a safeguard.
      if (level >= this.menuBreadcrumbs.length - 1) {
        return
      }

      // Go back to the selected breadcrumb level
      this.menuBreadcrumbs.splice(level + 1)
      this.renderCurrentMenu()
      return // Stop further processing
    }

    // Handle action button clicks
    const button = event.target.closest('.action-button')
    if (button) {
      // Check for our special manual input button first
      if (button.dataset.action === 'manual-input') {
        this.handleManualInputAction()
        return
      }

      // Find the action from the current menu level
      const currentMenu = this.menuBreadcrumbs[this.menuBreadcrumbs.length - 1]
      if (!currentMenu || !currentMenu.actions) return

      const actionIndex = parseInt(button.dataset.actionIndex, 10)
      const action = currentMenu.actions[actionIndex]

      if (!action) return

      // If the action has a submenu, navigate into it
      if (action.actions && action.actions.length > 0) {
        this.menuBreadcrumbs.push({
          text: action.text,
          actions: action.actions,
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
              game: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                  },
                  scene: {
                    type: 'string',
                    description:
                      'The descriptive text of the current game scene, telling the player what is happening.',
                  },
                },
                required: ['name', 'scene'],
              },

              player: {
                type: 'object',
                properties: {
                  role: {
                    type: 'string',
                  },
                  stats: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: {
                          type: 'string',
                        },
                        value: {
                          type: 'string',
                        },
                      },
                      required: ['name', 'value'],
                    },
                  },
                  inventory: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: {
                          type: 'string',
                        },
                        description: {
                          type: 'string',
                        },
                        count: {
                          type: 'string',
                        },
                      },
                      required: ['name', 'count', 'description'],
                    },
                  },
                  location: {
                    type: 'object',
                    properties: {
                      id: {
                        type: 'string',
                      },
                      name: {
                        type: 'string',
                      },
                    },
                    description:
                      'The game location where the player is current in.',
                    required: ['id', 'name'],
                  },
                },
                required: ['role', 'location', 'stats', 'inventory'],
              },
              actions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: {
                      type: 'string',
                    },
                    path: {
                      type: 'array',
                      items: {
                        type: 'string',
                      },
                      description: 'The path of the action in the menu.',
                    },
                    description: {
                      type: 'string',
                    },
                  },
                  required: ['id', 'path', 'description'],
                },
              },
            },
            required: ['game', 'player', 'actions'],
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

      if (responseData.player.location) {
        this.updateMapState(responseData.player.location)
      }

      if (responseData.player.stats) {
        this.playerStats = responseData.player.stats
      } else {
        this.playerStats = []
      }
      if (responseData.player.inventory) {
        this.playerInventory = responseData.player.inventory
      } else {
        this.playerInventory = []
      }
      this.logEntry(
        t('gameResponse', 'Game: {0}', responseData.game.scene),
        'game-response',
      )
      this.showSceneSubtitle(responseData.game.scene)
      this.updateUI(responseData.game, responseData.actions)
    } catch (error) {
      console.error('Error during AI chat:', error)
      const errorText = `Error: ${error.message}. Please check your setup.`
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
            actions: [],
            description: '',
          }
          currentLevel.push(node)
        }

        if (i === action.path.length - 1) {
          node.id = action.id
          node.description = action.description
        }

        currentLevel = node.actions
      }
    }
    return root
  }

  updateUI({ name, scene }, actions) {
    this.topHeaderTitle.innerText = this.fileName + ' - ' + name

    // Store the old path to try and restore it
    const oldPath = this.menuBreadcrumbs.slice(1).map((crumb) => crumb.text)

    // Build the new action tree from the flat list
    this.actionTree = this.buildActionTree(actions || [])

    // Restore the breadcrumb path if it still exists in the new tree
    const newBreadcrumbs = [
      { text: t('actionsTitle', 'Actions'), actions: this.actionTree },
    ]
    let currentLevelActions = this.actionTree

    for (const pathPart of oldPath) {
      const nextNode = currentLevelActions.find(
        (action) =>
          action.text === pathPart &&
          action.actions &&
          action.actions.length > 0,
      )

      if (nextNode) {
        newBreadcrumbs.push({ text: nextNode.text, actions: nextNode.actions })
        currentLevelActions = nextNode.actions
      } else {
        // The old path is no longer valid from this point, so we stop.
        break
      }
    }

    this.menuBreadcrumbs = newBreadcrumbs
    this.renderCurrentMenu()
    this.renderPlayerStats()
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
        if (action.actions && action.actions.length > 0) {
          buttonText += '...'
        }
        button.textContent = buttonText
        button.dataset.actionIndex = index // Use index to find it later
        button.dataset.tooltip = action.description || ''
        buttonsDiv.appendChild(buttonClone)
      })
    }

    const manualInputButtonClone = this.buttonTemplate.content.cloneNode(true)
    const manualInputButton = manualInputButtonClone.querySelector('button')
    manualInputButton.textContent = t('manualInputAction', 'Input')
    manualInputButton.dataset.action = 'manual-input'
    manualInputButton.dataset.tooltip = t(
      'manualInputTooltip',
      'Enter a custom action',
    )
    buttonsDiv.appendChild(manualInputButtonClone)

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

  showSceneSubtitle(text) {
    if (!this.sceneSubtitleContainer) return

    // Cancel any ongoing hide process
    clearTimeout(this.subtitleTimer)
    clearTimeout(this.subtitleHideTimer)
    if (this.hideDisplayTimeout) {
      clearTimeout(this.hideDisplayTimeout)
      this.hideDisplayTimeout = null
    }

    // Make container visible before calculating line splits
    this.sceneSubtitleContainer.style.display = 'flex'
    this.sceneSubtitleContainer.classList.remove('hiding')
    this.sceneSubtitleContainer.innerHTML = ''

    const splitIntoLinesByWidth = (textToSplit) => {
      const containerWidth = this.sceneSubtitleContainer.clientWidth
      if (containerWidth === 0 || !textToSplit || !textToSplit.trim()) {
        return []
      }

      // Create a temporary element to measure text width
      const tempEl = document.createElement('p')
      tempEl.className = 'scene-subtitle-line'
      // Apply styles that affect width calculation
      tempEl.style.position = 'absolute'
      tempEl.style.visibility = 'hidden'
      tempEl.style.height = 'auto'
      tempEl.style.width = 'auto'
      tempEl.style.whiteSpace = 'nowrap'
      this.sceneSubtitleContainer.appendChild(tempEl)

      const hasChinese = /[\u4e00-\u9fa5]/.test(textToSplit)
      const words = hasChinese
        ? textToSplit.trim().split('')
        : textToSplit.trim().split(/\s+/)
      const separator = hasChinese ? '' : ' '

      const lines = []
      let currentLine = ''

      for (const word of words) {
        const testLine = currentLine
          ? `${currentLine}${separator}${word}`
          : word
        tempEl.textContent = testLine

        if (tempEl.clientWidth > containerWidth && currentLine) {
          lines.push(currentLine)
          currentLine = word
        } else {
          currentLine = testLine
        }
      }

      if (currentLine) {
        lines.push(currentLine)
      }

      this.sceneSubtitleContainer.removeChild(tempEl)
      return lines
    }

    const lines = splitIntoLinesByWidth(text)
    if (lines.length === 0) {
      // If no lines, just hide container immediately
      this.sceneSubtitleContainer.style.display = 'none'
      return
    }

    this.subtitleQueue = lines
    this._showNextSubtitle()
  }

  _showNextSubtitle() {
    // The hide sequence logic, to be called when the queue is empty.
    const scheduleHide = () => {
      this.subtitleTimer = null
      this.subtitleHideTimer = setTimeout(() => {
        this.sceneSubtitleContainer.classList.add('hiding')
        // After transition, set display to none to ensure it's truly gone
        this.hideDisplayTimeout = setTimeout(() => {
          if (this.sceneSubtitleContainer.classList.contains('hiding')) {
            this.sceneSubtitleContainer.style.display = 'none'
          }
        }, 1000) // Match CSS transition duration
      }, this.subtitleHideDelay)
    }

    if (this.subtitleQueue.length === 0) {
      scheduleHide()
      return
    }

    const lineText = this.subtitleQueue.shift()

    // Only add element if there's text
    if (lineText && lineText.trim()) {
      const lineEl = document.createElement('p')
      lineEl.className = 'scene-subtitle-line'
      lineEl.textContent = lineText
      this.sceneSubtitleContainer.appendChild(lineEl)

      // Manage max lines
      const children = Array.from(this.sceneSubtitleContainer.children)
      const numToRemove = children.length - this.maxSubtitles

      if (numToRemove > 0) {
        for (let i = 0; i < numToRemove; i++) {
          const oldLine = children[i]
          oldLine.style.animation = 'subtitle-fade-out 0.5s ease-out forwards'
          setTimeout(() => oldLine.remove(), 500) // Remove after animation
        }
      }
    }

    // Decide what to do next: show another line or start the hide timer
    if (this.subtitleQueue.length > 0) {
      this.subtitleTimer = setTimeout(
        () => this._showNextSubtitle(),
        this.subtitleInterval,
      )
    } else {
      scheduleHide()
    }
  }

  async showDescriptionEditor(event) {
    event.stopPropagation()
    let originalDescription = ''
    if (typeof $file !== 'undefined' && $file.read) {
      try {
        const buffer = await $file.read()
        if (buffer && buffer.byteLength > 0) {
          originalDescription = new TextDecoder().decode(buffer)
        }
      } catch (e) {
        console.warn('Could not read description file.', e)
        originalDescription = t(
          DEFAULT_GAME_DESCRIPTION_KEY,
          'Default game description.',
        )
      }
    }

    this.descriptionEditorField.value = originalDescription
    this.descriptionEditorOverlay.classList.remove('hidden')
    this.descriptionEditorField.focus()

    const closeEditor = () => {
      this.descriptionEditorOverlay.classList.add('hidden')
      this.descriptionEditorApplyBtn.removeEventListener('click', applyHandler)
      this.descriptionEditorCancelBtn.removeEventListener('click', closeEditor)
    }

    const applyHandler = async () => {
      const newDescription = this.descriptionEditorField.value

      if (typeof $file !== 'undefined' && $file.write) {
        try {
          await $file.write(new TextEncoder().encode(newDescription).buffer)
        } catch (e) {
          console.error('Failed to save description', e)
        }
      }

      // Restart game by reloading the page
      window.location.reload()
    }

    this.descriptionEditorApplyBtn.addEventListener('click', applyHandler)
    this.descriptionEditorCancelBtn.addEventListener('click', closeEditor)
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

  renderPlayerStats() {
    if (!this.playerStatsOverlay) return
    const statsList = this.playerStatsOverlay.querySelector('.stats-list')
    if (!statsList) return

    statsList.innerHTML = ''

    const stats = this.playerStats || []
    const inventory = this.playerInventory || []

    if (stats.length === 0 && inventory.length === 0) {
      this.playerStatsOverlay.classList.add('hidden')
      return
    }

    this.playerStatsOverlay.classList.remove('hidden')

    stats.forEach((stat) => {
      const statItemClone = this.statItemTemplate.content.cloneNode(true)
      const statItem = statItemClone.querySelector('.player-stat-item')
      statItem.querySelector('.stat-name').textContent = stat.name
      statItem.querySelector('.stat-value').textContent = stat.value
      statsList.appendChild(statItemClone)
    })

    inventory.forEach((item) => {
      const statItemClone = this.statItemTemplate.content.cloneNode(true)
      const statItem = statItemClone.querySelector('.player-stat-item')
      statItem.classList.add('inventory-item')
      statItem.dataset.tooltip =
        item.description || t('noDescription', 'No description available.')

      statItem.querySelector('.stat-name').textContent = item.name
      statItem.querySelector('.stat-value').textContent = item.count

      statItem.addEventListener('click', (event) => {
        this.showContextMenu(event, item)
      })

      statsList.appendChild(statItemClone)
    })
  }

  // --- Context Menu Methods ---
  handleDocumentClick(event) {
    // If a context menu exists and the click is outside of it, close it.
    if (this.contextMenuEl && !this.contextMenuEl.contains(event.target)) {
      this.closeContextMenu()
    }
  }

  closeContextMenu() {
    if (this.contextMenuEl) {
      this.contextMenuEl.remove()
      this.contextMenuEl = null
    }
  }

  showContextMenu(event, item) {
    event.preventDefault()
    event.stopPropagation()

    this.closeContextMenu() // Close any existing menu

    const menu = document.createElement('div')
    menu.className = 'context-menu'

    const actions = [
      { key: 'useItemAction', command: 'useItemAction' },
      { key: 'dropItemAction', command: 'dropItemAction' },
    ]

    actions.forEach((action) => {
      const menuItem = document.createElement('div')
      menuItem.className = 'context-menu-item'
      menuItem.textContent = t(action.key)
      menuItem.addEventListener('click', (e) => {
        e.stopPropagation()
        this.closeContextMenu()
        this.performItemAction(action.command, item.name)
      })
      menu.appendChild(menuItem)
    })

    this.root.appendChild(menu)
    this.contextMenuEl = menu

    // Position the menu
    const menuWidth = menu.offsetWidth
    const menuHeight = menu.offsetHeight
    const rootWidth = this.root.clientWidth
    const rootHeight = this.root.clientHeight

    let x = event.clientX
    let y = event.clientY

    if (x + menuWidth > rootWidth) {
      x = rootWidth - menuWidth - 5
    }
    if (y + menuHeight > rootHeight) {
      y = rootHeight - menuHeight - 5
    }

    menu.style.left = `${x}px`
    menu.style.top = `${y}px`
  }

  async performItemAction(action, itemName) {
    if (this.isLoading) return

    const text = `${t(action)} ${itemName}`
    this.setLoading(true)
    this.conversationHistory.push({ role: 'user', content: text })
    this.logEntry(t('playerAction', 'Player: {0}', text), 'player-action')
    await this.getNextStep()
  }

  // --- Minimap Methods ---
  updateMapState(location) {
    if (!location) {
      return
    }
    const newLocationId = location.id
    const newLocationName = location.name
    let needsLayoutUpdate = false

    // Add new node if it doesn't exist
    if (newLocationName && !this.mapData.nodes.has(newLocationId)) {
      this.mapData.nodes.set(newLocationId, {
        id: newLocationId,
        name: newLocationName,
        neighbors: [], // Initialize neighbors
      })
      needsLayoutUpdate = true
    }

    const oldLocationId = this.currentLocationId
    this.currentLocationId = newLocationId

    // Add new link if we moved
    if (oldLocationId && oldLocationId !== this.currentLocationId) {
      const linkIds = [oldLocationId, this.currentLocationId].sort()
      const linkKey = linkIds.join('--')
      if (!this.mapData.links.has(linkKey)) {
        this.mapData.links.add(linkKey)
        needsLayoutUpdate = true
      }
    }

    // If there was a structural change, rebuild all neighbor lists and layout
    if (needsLayoutUpdate) {
      for (const node of this.mapData.nodes.values()) {
        node.neighbors = []
      }
      for (const linkKey of this.mapData.links) {
        const [id1, id2] = linkKey.split('--')
        const node1 = this.mapData.nodes.get(id1)
        const node2 = this.mapData.nodes.get(id2)
        if (node1 && node2) {
          node1.neighbors.push(node2)
          node2.neighbors.push(node1)
        }
      }
      this.locationPositions.clear()
    }

    this.drawMinimap()
  }

  animatePulse(timestamp) {
    const elapsed = timestamp - this.pulseAnimation.startTime
    const progress =
      (elapsed % this.pulseAnimation.duration) / this.pulseAnimation.duration
    this.currentPulseValue = progress < 0.5 ? 2 * progress : 2 * (1 - progress)

    if (!this.minimapAnimation.isActive) {
      this.renderMinimapScene(this.currentMinimapTransform, 1)
    }
    requestAnimationFrame(this.animatePulse.bind(this))
  }

  _calculateVisibleLocations(startNode) {
    if (!startNode) return new Set()

    const visible = new Set()
    const queue = [{ node: startNode, distance: 0 }]
    const visited = new Set([startNode.id])

    visible.add(startNode)

    while (queue.length > 0) {
      const { node, distance } = queue.shift()

      if (distance >= 2) continue // distance <= 2 (no more than 1 middle node)

      const neighbors = node.neighbors || []
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor.id)) {
          visited.add(neighbor.id)
          visible.add(neighbor)
          queue.push({ node: neighbor, distance: distance + 1 })
        }
      }
    }

    return visible
  }

  drawMinimap() {
    if (this.minimapAnimation.isActive) {
      return
    }

    const playerLoc = this.mapData.nodes.get(this.currentLocationId)
    if (!playerLoc) return

    if (this.locationPositions.size === 0 && this.mapData.nodes.size > 0) {
      this.calculateMinimapLayout()
      if (this.locationPositions.size === 0) return
    }

    const locationChanged =
      this.lastPlayerLocationId && this.lastPlayerLocationId !== playerLoc.id

    if (locationChanged) {
      const oldPlayerLoc = this.mapData.nodes.get(this.lastPlayerLocationId)
      const oldVisible = this._calculateVisibleLocations(oldPlayerLoc)
      const newVisible = this._calculateVisibleLocations(playerLoc)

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
    } else if (this.mapData.nodes.size > 0) {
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
      this.renderMinimapScene(this.minimapAnimation.to, 1)
      this.currentMinimapTransform = this.minimapAnimation.to
    }
  }

  calculateMinimapTransform(centerLoc) {
    if (!centerLoc) return { scale: 1, translateX: 0, translateY: 0 }

    const { minimapCanvas: canvas } = this
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width === 0 || height === 0)
      return { scale: 1, translateX: 0, translateY: 0 }

    const visibleLocations = this._calculateVisibleLocations(centerLoc)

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
      Math.max(0.1, width - PADDING * 2) / layoutWidth,
      Math.max(0.1, height - PADDING * 2) / layoutHeight,
      1.5,
    )

    const visibleCenterX = (minX + maxX) / 2
    const visibleCenterY = (minY + maxY) / 2
    const translateX = width / 2 - visibleCenterX * scale
    const translateY = height / 2 - visibleCenterY * scale

    return { scale, translateX, translateY }
  }

  renderMinimapScene(transform, animationProgress = 1) {
    const { minimapCanvas: canvas, minimapCtx: ctx } = this
    this.minimapClickableAreas = []
    const dpr = window.devicePixelRatio || 1
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (width === 0 || height === 0) return

    const { scale, translateX, translateY } = transform
    const playerLoc = this.mapData.nodes.get(this.currentLocationId)
    if (!playerLoc) return

    const finalVisibleSet = this._calculateVisibleLocations(playerLoc)
    const easeInOutProgress = -(Math.cos(Math.PI * animationProgress) - 1) / 2

    const getOpacity = (locId) => {
      if (!this.minimapAnimation.isActive) return 1.0
      const loc = this.mapData.nodes.get(locId)
      if (!loc) return 0.0

      if (this.minimapAnimation.fadingInLocs.has(locId))
        return easeInOutProgress
      if (this.minimapAnimation.fadingOutLocs.has(locId))
        return 1 - easeInOutProgress
      if (finalVisibleSet.has(loc)) return 1.0
      return 0.0
    }

    const locationsToDraw = new Set()
    finalVisibleSet.forEach((loc) => locationsToDraw.add(loc))
    this.minimapAnimation.fadingOutLocs.forEach((locId) => {
      const loc = this.mapData.nodes.get(locId)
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
    const shadowColor =
      computedStyle.getPropertyValue('--tft-minimap-shadow-color').trim() ||
      'rgba(0, 0, 0, 0.9)'

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.translate(translateX, translateY)
    ctx.scale(scale, scale)

    const baseNodeRadius = 8 / scale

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

        const opacity = Math.min(getOpacity(loc.id), getOpacity(neighbor.id))
        if (opacity < 0.01) return

        ctx.globalAlpha = opacity
        ctx.strokeStyle = connectionColor
        ctx.lineWidth = 2 / scale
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
      if (opacity < 0.01 || loc.id === this.currentLocationId) return

      ctx.globalAlpha = opacity
      ctx.fillStyle = textLightColor
      ctx.beginPath()
      ctx.arc(pos.x, pos.y, baseNodeRadius, 0, Math.PI * 2)
      ctx.fill()

      ctx.shadowColor = shadowColor
      ctx.shadowBlur = 6 / scale
      ctx.fillStyle = textLightColor
      ctx.fillText(loc.name, pos.x, pos.y - (baseNodeRadius + 12 / scale))
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1.0

      this.minimapClickableAreas.push({
        type: 'location',
        data: loc,
        x: pos.x * scale + translateX,
        y: pos.y * scale + translateY,
        radius: baseNodeRadius * scale * 1.5, // Click radius
      })
    })

    // Draw player dot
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
      playerDrawPos = this.locationPositions.get(playerLoc.id)
    }

    if (playerDrawPos) {
      const opacity = getOpacity(playerLoc.id)
      ctx.globalAlpha = opacity

      // Pulsing glow
      if (!this.playerMoveAnimation.isActive) {
        const pulseRadius =
          baseNodeRadius + (8 / scale) * this.currentPulseValue
        ctx.save()
        ctx.fillStyle = playerColor
        ctx.globalAlpha = opacity * 0.4 * (1 - this.currentPulseValue)
        ctx.beginPath()
        ctx.arc(playerDrawPos.x, playerDrawPos.y, pulseRadius, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
        ctx.globalAlpha = opacity
      }

      // Main dot
      ctx.fillStyle = playerColor
      ctx.beginPath()
      ctx.arc(playerDrawPos.x, playerDrawPos.y, baseNodeRadius, 0, Math.PI * 2)
      ctx.fill()

      // Name
      ctx.shadowColor = shadowColor
      ctx.shadowBlur = 6 / scale
      ctx.fillStyle = playerColor
      ctx.fillText(
        playerLoc.name,
        playerDrawPos.x,
        playerDrawPos.y - (baseNodeRadius + 12 / scale),
      )
      ctx.shadowColor = 'transparent'
      ctx.shadowBlur = 0

      this.minimapClickableAreas.push({
        type: 'location', // Treat as location click
        data: playerLoc,
        x: playerDrawPos.x * scale + translateX,
        y: playerDrawPos.y * scale + translateY,
        radius: baseNodeRadius * scale * 1.5, // Click radius
      })

      ctx.globalAlpha = 1.0
    }
  }

  handleMinimapClick(event) {
    if (this.isLoading) return

    const rect = this.minimapCanvas.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    let clickedArea = null
    for (const area of this.minimapClickableAreas.slice().reverse()) {
      const distanceSq = Math.pow(x - area.x, 2) + Math.pow(y - area.y, 2)
      if (distanceSq < Math.pow(area.radius, 2)) {
        clickedArea = area
        break
      }
    }

    if (!clickedArea || clickedArea.type !== 'location') return

    const targetLoc = clickedArea.data
    console.log('Clicked location:', targetLoc.name)
    // In this version, clicking does not trigger an action.
    // This could be extended to find and trigger a matching move action.
  }

  resizeMinimap() {
    const { minimapCanvas: canvas } = this
    const dpr = window.devicePixelRatio || 1
    const parent = canvas.parentElement

    const cssWidth = parent.clientWidth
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
    if (this.mapData.nodes.size === 0) return

    this.locationPositions.clear()
    const random = seededRandom(this.layoutSeed)

    const nodeMap = new Map()
    const simNodes = []
    for (const node of this.mapData.nodes.values()) {
      const simNode = {
        ...node,
        // neighbors are already on the node object from updateMapState
        x: random() * 1000 - 500,
        y: random() * 1000 - 500,
        vx: 0,
        vy: 0,
      }
      nodeMap.set(node.id, simNode)
      simNodes.push(simNode)
    }

    const iterations = 300,
      kRepel = 250000,
      kAttract = 0.05,
      idealDist = 250,
      damping = 0.85

    for (let i = 0; i < iterations; i++) {
      simNodes.forEach((n) => {
        n.fx = 0
        n.fy = 0
      })

      for (let j = 0; j < simNodes.length; j++) {
        for (let k = j + 1; k < simNodes.length; k++) {
          const nA = simNodes[j],
            nB = simNodes[k]
          const dx = nA.x - nB.x,
            dy = nA.y - nB.y
          let distSq = dx * dx + dy * dy
          if (distSq < 1) distSq = 1
          const dist = Math.sqrt(distSq)
          const force = kRepel / distSq,
            fx = (dx / dist) * force,
            fy = (dy / dist) * force
          nA.fx += fx
          nA.fy += fy
          nB.fx -= fx
          nB.fy -= fy
        }
      }

      for (const nA of simNodes) {
        for (const nB of nA.neighbors) {
          const neighborSimNode = nodeMap.get(nB.id)
          if (!neighborSimNode) continue
          const dx = neighborSimNode.x - nA.x,
            dy = neighborSimNode.y - nA.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const force = kAttract * (dist - idealDist),
            fx = (dx / dist) * force,
            fy = (dy / dist) * force
          nA.fx += fx
          nA.fy += fy
        }
      }

      for (const node of simNodes) {
        node.vx = (node.vx + node.fx) * damping
        node.vy = (node.vy + node.fy) * damping
        node.x += node.vx
        node.y += node.vy
      }
    }

    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    simNodes.forEach((node) => {
      minX = Math.min(minX, node.x)
      maxX = Math.max(maxX, node.x)
      minY = Math.min(minY, node.y)
      maxY = Math.max(maxY, node.y)
    })
    const centerX = (minX + maxX) / 2,
      centerY = (minY + maxY) / 2

    simNodes.forEach((node) => {
      this.locationPositions.set(node.id, {
        x: node.x - centerX,
        y: node.y - centerY,
      })
    })
  }
}
