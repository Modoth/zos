import { t, setLocale } from './i18n/i18n.js'
import { marked } from '/static/thirds/marked.js'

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
    this.subtitleDisplayEl = document.getElementById('subtitle-display')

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

    this.manualPasteOverlay = document.getElementById('manual-paste-overlay')
    this.manualPasteField = document.getElementById('manual-paste-field')
    this.manualPasteCancelBtn = document.getElementById('manual-paste-cancel')
    this.manualPasteSubmitBtn = document.getElementById('manual-paste-submit')

    // Templates
    this.buttonTemplate = document.getElementById('action-button-template')
    this.statItemTemplate = document.getElementById('player-stat-item-template')

    //
    this.summaryPrompt = t('summaryPrompt')
    this.summarySchema = {
      type: 'json_schema',
      json_schema: {
        name: 'response_format',
        strict: 'true',
        schema: {
          type: 'object',
          properties: {
            summary: {
              type: 'string',
            },
          },
        },
      },
    }

    // State
    this.gameDescription = ''
    this.gameSummary = null
    this.lastSuccessAIResponse = null
    this.conversationHistory = []
    this.isLoading = false
    this.actionTree = []
    this.readActions = new Set()
    this.menuBreadcrumbs = [] // e.g., [{text, actions}]
    this.playerStats = []
    this.playerInventory = []
    this.sceneObjects = []
    this.contextMenuEl = null
    this.hideDisplayTimeout = null
    this.tooltipEl = null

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
    this.registerMenus()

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

  registerMenus() {
    if (!window.$window) {
      return
    }

    const menus = [
      {
        id: 'manual-input',
        name: t('manualInputAction', 'Input'),
        execute: this.handleManualInputAction.bind(this),
      },
      {
        id: 'paste-debug',
        name: t('pasteDebugAction', 'Paste'),
        execute: this.handlePasteDebugAction.bind(this),
      },
    ]

    if (typeof $file !== 'undefined' && $file.write) {
      menus.push(
        {
          id: 'new-game',
          name: t('newGame', 'New Game'),
          execute: this.handleNewGame.bind(this),
        },
        {
          id: 'save-game',
          name: t('saveGame', 'Save Game'),
          execute: this.handleSaveGame.bind(this),
        },
      )
    }

    $window.registerMenus(...menus)
  }

  addEventListeners() {
    this.actionsEl.addEventListener('click', this.handleActionClick.bind(this))
    this.actionsEl.addEventListener(
      'mouseover',
      this.handleActionMouseOver.bind(this),
    )
    this.actionsEl.addEventListener(
      'mouseout',
      this.handleActionMouseOut.bind(this),
    )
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
    let saveState = {}
    let fileName = ''

    // Try to load game description from file
    if (typeof $file !== 'undefined' && $file.read) {
      try {
        const buffer = await $file.read()
        if (buffer && buffer.byteLength > 0) {
          const fileContent = new TextDecoder().decode(buffer).trim()
          if (fileContent) {
            try {
              saveState = JSON.parse(fileContent)
              this.gameDescription = saveState.gameDescription || fileContent
              this.gameSummary = saveState.gameSummary
              this.lastSuccessAIResponse = saveState.lastSuccessAIResponse
            } catch (e) {
              // Not a JSON file, treat as old format
              this.gameDescription = fileContent
              saveState = { gameDescription: fileContent }
            }
          }
        }
        const filePath = await $file.path()
        this.fileName = filePath.split('/').pop().split('.')[0]
      } catch (e) {
        console.warn('Could not read game file.', e)
      }
    }

    if (!this.fileName) {
      this.fileName = t('libraryName')
    }

    this.topHeaderTitle.innerText = this.fileName
    this.layoutSeed = stringToSeed(this.fileName || 'default-adventure')

    // Use default if file is empty
    if (!this.gameDescription.trim()) {
      this.gameDescription = t(
        DEFAULT_GAME_DESCRIPTION_KEY,
        'Default game description.',
      )
    }

    this.resizeMinimap()
    this.renderPlayerStats()

    // Build base conversation history
    this.conversationHistory = [
      {
        role: 'system',
        content: t(
          SYSTEM_PROMPT_KEY,
          'You are a text adventure game master...',
        ),
      },
    ]

    if (this.lastSuccessAIResponse) {
      // If save state exists, load it
      try {
        const responseData = JSON.parse(this.lastSuccessAIResponse)
        this.processAIResponse(responseData, this.lastSuccessAIResponse)
        const gameStartContent =
          t('resumeGame') +
          t('gameDescriptionPrefix') +
          this.gameDescription +
          '\n' +
          t(
            'gameSummaryContext',
            'This is a summary of the story so far:\n{0}',
            this.gameSummary,
          ) +
          '\n' +
          t(
            'lastSuccessAIResponse',
            'The following is the last game stats:\n{0}',
            this.lastSuccessAIResponse,
          )
        this.conversationHistory.push({
          role: 'user',
          content: gameStartContent,
        })
        this.logEntry(t('resumingGame'), 'game-response')
        await this.getNextStep()
      } catch (error) {
        console.error('Error parsing saved AI response:', error)
        this.logEntry(`Load Error: ${error.message}`, 'error')
        this.lastSuccessAIResponse = null
        this.gameSummary = null
        // Re-run with cleared state
        await this.startGame()
        return
      } finally {
        this.setLoading(false)
      }
    } else {
      this.logEntry(t('gameStart'), 'game-response')
      // No save state, start a new game from description
      const gameStartContent = t('gameDescriptionPrefix') + this.gameDescription
      this.conversationHistory.push({
        role: 'user',
        content: gameStartContent,
      })
      await this.getNextStep()
    }
  }

  async handleNewGame() {
    if (this.isLoading) return
    this.gameSummary = null
    this.lastSuccessAIResponse = null
    await this.saveGameFile()
    window.location.reload()
  }

  async handleSaveGame() {
    if (this.isLoading) return
    if (!this.lastSuccessAIResponse) {
      console.log('Nothing to save.')
      return
    }

    this.setLoading(true)
    try {
      const summaryMessages = [
        ...this.conversationHistory,
        { role: 'user', content: this.summaryPrompt },
      ]
      const summaryResponse = await $ai.chat({
        messages: summaryMessages,
        response_format: this.summarySchema,
      })
      const summaryData = JSON.parse(summaryResponse)
      if (summaryData.summary) {
        this.gameSummary = summaryData.summary
      }

      await this.saveGameFile()
      this.logEntry(t('gameSaved', 'Game saved successfully.'), 'game-response')
    } catch (e) {
      console.error('Failed to save game:', e)
      this.logEntry(`Save Error: ${e.message}`, 'error')
    } finally {
      this.setLoading(false)
    }
  }

  async saveGameFile() {
    if (typeof $file === 'undefined' || !$file.write) {
      return
    }

    const saveState = {
      gameDescription: this.gameDescription,
      gameSummary: this.gameSummary,
      lastSuccessAIResponse: this.lastSuccessAIResponse,
    }

    try {
      const jsonString = JSON.stringify(saveState, null, 2) // pretty print
      await $file.write(new TextEncoder().encode(jsonString).buffer)
    } catch (e) {
      console.error('Failed to save game state', e)
      this.logEntry(`Save Error: ${e.message}`, 'error')
    }
  }

  async handleManualInputAction() {
    if (this.isLoading) return
    const text = await this.promptForText(
      t('manualInputPrompt', 'Enter action:'),
    )
    if (text && text.trim()) {
      this.setLoading(true)
      this.conversationHistory.push({ role: 'user', content: text })
      this.logEntry(text, 'player-action')
      await this.getNextStep()
    }
  }

  async handlePasteDebugAction() {
    let text = null
    try {
      if (!navigator.clipboard?.readText) {
        throw new Error('Clipboard API not available')
      }
      text = await navigator.clipboard.readText()
    } catch (err) {
      console.warn('Clipboard access failed, showing manual input dialog.', err)
      this.logEntry(
        t(
          'clipboardError',
          'Clipboard API not available. Please paste manually.',
        ),
        'error',
      )
      text = await this.promptForManualPaste()
    }

    if (!text || text.trim().length === 0) {
      // User cancelled the dialog or pasted empty content.
      return
    }

    try {
      this.setLoading(true)
      const responseData = JSON.parse(text)
      this.processAIResponse(responseData, text)
      this.logEntry(
        'Successfully updated UI from pasted data.',
        'game-response',
      )
    } catch (error) {
      console.error('Error pasting debug data:', error)
      this.logEntry(`Paste Error: ${error.message}`, 'error')
    } finally {
      this.setLoading(false)
    }
  }

  async handleActionClick(event) {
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
    if (!button) {
      return
    }

    // Find the action from the current menu level
    const currentMenu = this.menuBreadcrumbs[this.menuBreadcrumbs.length - 1]
    if (!currentMenu || !currentMenu.actions) return

    const actionIndex = parseInt(button.dataset.actionIndex, 10)
    const action = currentMenu.actions[actionIndex]

    if (!action) return

    if (action.isClientAction && typeof action.handler === 'function') {
      if (!this.isLoading) {
        action.handler()
      }
      return
    }

    // If the action has a submenu, navigate into it
    if (action.actions && action.actions.length > 0) {
      this.menuBreadcrumbs.push({
        text: action.text,
        actions: action.actions,
      })
      this.renderCurrentMenu()
      return
    }

    if (!this.isLoading && action.playerAction) {
      delete action.hasUnread
      button.classList.remove('has-unread')
      this.readActions.add(action.id)
      this.setLoading(true)
      this.conversationHistory.push({ role: 'user', content: action.id })
      this.logEntry(
        { title: action.id, text: action.description ?? '' },
        'player-action',
      )
      await this.getNextStep()
    }
  }

  getResponseFormat() {
    const colors = {
      type: 'object',
      description: 'Best colors in format "#XXXXXX" to describe the scene',
      properties: {
        sky: {
          type: 'string',
        },
        'far-ground': {
          type: 'string',
        },
        foreground: {
          type: 'string',
        },
        player: {
          type: 'string',
        },
        characters: {
          type: 'string',
        },
        objects: {
          type: 'string',
        },
      },
      required: [
        'sky',
        'far-ground',
        'foreground',
        'player',
        'characters',
        'objects',
      ],
    }
    return {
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
                worldMap: {
                  type: 'object',
                  properties: {
                    updated: {
                      type: 'object',
                      properties: {
                        locations: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              id: {
                                type: 'string',
                              },
                              text: {
                                type: 'string',
                              },
                              description: {
                                type: 'string',
                              },
                            },
                            required: ['id', 'text', 'description'],
                          },
                        },
                        connections: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              fromId: {
                                type: 'string',
                              },
                              toId: {
                                type: 'string',
                              },
                              distance: {
                                type: 'string',
                              },
                            },
                            required: ['fromId', 'toId', 'distance'],
                          },
                        },
                      },
                      required: ['locations', 'connections'],
                    },
                  },
                  required: ['updated'],
                },
                scene: {
                  type: 'object',
                  properties: {
                    markdownDescription: {
                      type: 'string',
                      description:
                        'The descriptive markdown text of the current game scene, telling the player what is happening.',
                    },
                    attachments: {
                      type: 'object',
                      properties: {
                        updated: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              filename: {
                                type: 'string',
                              },
                              content: {
                                type: 'string',
                              },
                            },
                            required: ['filename', 'content'],
                          },
                        },
                      },
                      required: ['updated'],
                      description:
                        'The data files that contain the detail data in the current game scene.',
                    },
                    objectsAndCharacters: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: {
                            type: 'string',
                          },
                          path: {
                            type: 'array',
                            items: {
                              type: 'string',
                            },
                            description:
                              'Classification Hierarchy Path of an Object or Character.',
                          },
                          description: {
                            type: 'string',
                          },
                          actions: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                text: {
                                  type: 'string',
                                },
                                description: {
                                  type: 'string',
                                },
                              },
                              required: ['text', 'description'],
                            },
                            description:
                              'actions that can take on this object/character.',
                          },
                        },
                        required: ['name', 'path', 'actions'],
                      },
                    },
                  },
                  required: ['markdownDescription', 'objectsAndCharacters'],
                },
              },
              required: ['name', 'worldMap', 'scene'],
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
                      description: {
                        type: 'string',
                      },
                    },
                    required: ['name', 'value', 'description'],
                  },
                },
                actions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: {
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
                    required: ['name', 'path', 'description'],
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
                      operations: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            text: {
                              type: 'string',
                            },
                            description: {
                              type: 'string',
                            },
                          },
                          required: ['text', 'description'],
                        },
                        description: 'operations that can use on this item.',
                      },
                    },
                    required: ['name', 'count', 'operations'],
                  },
                },
                locationId: {
                  type: 'string',
                },
              },
              required: ['role', 'locationId', 'stats', 'inventory', 'actions'],
            },
          },
          required: ['game', 'player'],
        },
      },
    }
  }

  processAIResponse(responseData, rawResponseString) {
    if (rawResponseString) {
      this.conversationHistory.push({
        role: 'assistant',
        content: rawResponseString,
      })
    }

    // --- NEW MAP LOGIC ---
    let needsLayoutUpdate = false
    if (responseData.game?.worldMap?.updated) {
      needsLayoutUpdate = this.updateMapData(responseData.game.worldMap.updated)
    }

    if (responseData.player?.locationId) {
      this.currentLocationId = responseData.player.locationId
    }

    if (needsLayoutUpdate) {
      this.locationPositions.clear() // Force layout recalculation
    }
    this.drawMinimap()
    // --- END NEW MAP LOGIC ---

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
    this.logEntry(responseData.game.scene.markdownDescription, 'game-response')

    if (
      responseData.game.scene.attachments?.updated &&
      responseData.game.scene.attachments.updated.length > 0
    ) {
      responseData.game.scene.attachments.updated.forEach((attachment) => {
        this.logAttachment(attachment)
      })
    }

    this.updateUI(responseData.game, responseData.player.actions)
  }

  async getNextStep() {
    try {
      if (typeof $ai === 'undefined' || typeof $ai.chat !== 'function') {
        throw new Error('$ai.chat is not available.')
      }

      const responseFormat = this.getResponseFormat()

      let response, responseData
      const tryChat = async () => {
        response = await $ai.chat({
          messages: this.conversationHistory,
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
      this.lastSuccessAIResponse = response
      this.processAIResponse(responseData, response)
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
          if (action.playerAction) {
            node.playerAction = true
          }
          if (action.isClientAction) {
            node.isClientAction = true
            node.handler = action.handler
          }
        }

        currentLevel = node.actions
      }
    }
    return root
  }

  applyTheme(colors) {
    if (!colors) return
    const rootStyle = document.documentElement.style

    const colorMap = {
      '--sky-color': colors.sky,
      '--tft-bg-dark': colors.foreground,
      '--tft-bg-stone': colors['far-ground'],
      '--tft-gold': colors.player,
      '--tft-player-color': colors.player,
      '--tft-npc-color': colors.characters,
      '--primary-color': colors.objects,
    }

    for (const [key, value] of Object.entries(colors)) {
      if (value) {
        rootStyle.setProperty('--scene-' + key, value)
      }
    }
  }

  updateUI(game, actions) {
    const { name, scene } = game
    const { markdownDescription, colors } = scene

    this.sceneObjects = scene.objectsAndCharacters || []
    this.topHeaderTitle.innerText = this.fileName + ' - ' + name
    this.applyTheme(colors)

    if (this.subtitleDisplayEl) {
      if (this.hideDisplayTimeout) {
        clearTimeout(this.hideDisplayTimeout)
      }

      const oldWrapper = this.subtitleDisplayEl.querySelector('div')
      if (oldWrapper) {
        oldWrapper.classList.remove('scrolling')
      }
      this.subtitleDisplayEl.innerHTML = ''

      if (markdownDescription && markdownDescription.trim() !== '') {
        const textWrapper = document.createElement('div')
        if (typeof marked !== 'undefined') {
          textWrapper.innerHTML = marked.parse(markdownDescription)
        } else {
          textWrapper.textContent = markdownDescription
        }
        this.subtitleDisplayEl.appendChild(textWrapper)

        setTimeout(() => {
          const containerHeight = this.subtitleDisplayEl.clientHeight
          const textHeight = textWrapper.scrollHeight

          if (textHeight > containerHeight) {
            const startY = containerHeight
            const endY = -textHeight
            const scrollDistance = startY - endY
            const animationDuration = (scrollDistance / 25) * 1000 // ~25px/s speed

            let styleEl = document.getElementById('subtitle-animation-style')
            if (!styleEl) {
              styleEl = document.createElement('style')
              styleEl.id = 'subtitle-animation-style'
              document.head.appendChild(styleEl)
            }
            styleEl.innerHTML = `@keyframes scroll-subtitle { from { transform: translateY(${startY}px); } to { transform: translateY(${endY}px); } }`

            textWrapper.style.animationDuration = `${animationDuration}ms`
            textWrapper.classList.add('scrolling')
          } else {
            textWrapper.style.transform = `translateY(${
              (containerHeight - textHeight) / 2
            }px)`
          }
        }, 10) // Small delay to allow render for height calculation
      }
    }

    // Store the old path to try and restore it
    const oldPath = this.menuBreadcrumbs.slice(1).map((crumb) => crumb.text)

    // Start with the flat list of global actions
    const allFlatActions = (actions || []).map((a) => ({
      ...a,
      path: [...a.path, a.name],
      id: a.name,
      playerAction: true,
    }))

    // Convert object/character actions into the same flat action format, using their path
    this.sceneObjects.forEach((obj) => {
      if (
        obj.path &&
        obj.path.length > 0 &&
        obj.actions &&
        obj.actions.length > 0
      ) {
        obj.actions.forEach((action) => {
          allFlatActions.push({
            path: [...obj.path, obj.name, action.text], // The menu path is the object's path plus the action text
            id: `${action.text} ${obj.name}`, // The command sent to the LLM
            description: action.description || '',
            playerAction: true,
          })
        })
      }
    })

    // Build a single, unified action tree from all flat actions
    this.actionTree = this.buildActionTree(allFlatActions)

    // --- Start of Unread Badge logic (Stateful) ---
    const markUnreadStatus = (nodes, newReadActions) => {
      let hasUnreadStatus = false
      for (const node of nodes) {
        node.hasUnread = false // Reset

        if (node.actions && node.actions.length > 0) {
          // Directory: its status is true if any child is unread
          if (markUnreadStatus(node.actions, newReadActions)) {
            node.hasUnread = true
            hasUnreadStatus = true
          }
        } else if (node.playerAction) {
          // Leaf Action: its status is true if it hasn't been read
          if (!this.readActions.has(node.id)) {
            node.hasUnread = true
            hasUnreadStatus = true
          } else {
            newReadActions.add(node.id)
          }
        }
      }
      return hasUnreadStatus
    }
    const newReadActions = new Set()
    markUnreadStatus(this.actionTree, newReadActions)
    this.readActions = newReadActions
    // --- End of Unread Badge logic ---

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
      const hasUnreadStatus = (node) => {
        if (node.playerAction) {
          if (!this.readActions.has(node.id)) {
            return true
          }
        }
        for (const child of node.actions ?? []) {
          if (hasUnreadStatus(child)) {
            return true
          }
        }
      }
      currentMenu.actions.forEach((action, index) => {
        action.hasUnread = hasUnreadStatus(action)
        const buttonClone = this.buttonTemplate.content.cloneNode(true)
        const button = buttonClone.querySelector('button')
        let buttonText = action.text

        if (action.actions && action.actions.length > 0) {
          buttonText += '...'
        }

        if (action.hasUnread) {
          button.classList.add('has-unread')
        }

        button.textContent = buttonText
        button.dataset.actionIndex = index // Use index to find it later
        button.dataset.tooltip = action.description || ''
        if (!action.actions?.length && !action.playerAction) {
          button.disabled = true
        }
        if (action.playerAction) {
          button.classList.add('player-action')
        }
        buttonsDiv.appendChild(buttonClone)
      })
    }

    groupDiv.appendChild(buttonsDiv)
    this.actionsEl.appendChild(groupDiv)
  }

  logEntry(data, className) {
    let title = data?.title
    let text = data?.text ?? data

    const entry = document.createElement('div')
    entry.className = `timeline-entry ${className || ''}`
    if (className === 'game-response') {
      const content =
        typeof marked !== 'undefined'
          ? marked.parse(text)
          : text.replace(/\n/g, '<br>')
      entry.innerHTML = content
    } else {
      entry.innerHTML = text.replace(/\n/g, '<br>')
    }
    if (title) {
      const titleEle = document.createElement('div')
      titleEle.classList.add('timeline-entry-title')
      titleEle.innerText = title
      entry.prepend(titleEle)
    }
    this.logEl.append(entry)
    if ('player-action' === className) {
      setTimeout(() => {
        entry.scrollIntoView()
      }, 0)
    }
  }

  logAttachment(attachment) {
    const { filename, content } = attachment
    if (!content) return

    const entry = document.createElement('div')
    entry.className = 'timeline-entry game-response attachment-container'

    const header = document.createElement('div')
    header.classList.add('timeline-entry-title', 'attachment-header')
    header.textContent = t('attachmentFile', 'Attachment: {0}', filename)
    entry.appendChild(header)

    const contentWrapper = document.createElement('div')
    contentWrapper.className = 'attachment-content-wrapper'

    const fileExt = filename.split('.').pop().toLowerCase()

    let contentElement

    switch (fileExt) {
      case 'csv': {
        const table = document.createElement('table')
        table.classList.add('attachment-table')
        const lines = content.split('\n').filter((line) => line.trim() !== '')

        if (lines.length > 0) {
          const thead = document.createElement('thead')
          const headerRow = document.createElement('tr')
          const headers = lines[0].split(',')
          headers.forEach((headerText) => {
            const th = document.createElement('th')
            th.textContent = headerText.trim()
            headerRow.appendChild(th)
          })
          thead.appendChild(headerRow)
          table.appendChild(thead)

          const tbody = document.createElement('tbody')
          for (let i = 1; i < lines.length; i++) {
            const row = document.createElement('tr')
            const cells = lines[i].split(',')
            cells.forEach((cellText) => {
              const td = document.createElement('td')
              td.textContent = cellText.trim()
              row.appendChild(td)
            })
            tbody.appendChild(row)
          }
          table.appendChild(tbody)
        }
        contentElement = table
        break
      }
      case 'md':
      case 'markdown': {
        const div = document.createElement('div')
        div.innerHTML = marked.parse(content)
        contentElement = div
        break
      }
      default: {
        const pre = document.createElement('pre')
        const code = document.createElement('code')
        code.textContent = content
        pre.appendChild(code)
        contentElement = pre
      }
    }

    contentWrapper.appendChild(contentElement)
    entry.appendChild(contentWrapper)

    header.addEventListener('click', () => {
      entry.classList.toggle('unfolded')
    })

    this.logEl.appendChild(entry)
  }

  setLoading(isLoading) {
    this.isLoading = isLoading
    this.root.style.cursor = isLoading ? 'wait' : 'default'
    if (isLoading) {
      this.root.classList.add('loading')
    } else {
      this.root.classList.remove('loading')
    }
  }

  // --- Tooltip Methods ---
  handleActionMouseOver(event) {
    const button = event.target.closest('.action-button[data-tooltip]')
    if (button) {
      // Find the action from the current menu level to mark it as read
      const currentMenu = this.menuBreadcrumbs[this.menuBreadcrumbs.length - 1]
      if (currentMenu && currentMenu.actions) {
        const actionIndex = parseInt(button.dataset.actionIndex, 10)
        if (!isNaN(actionIndex)) {
          const action = currentMenu.actions[actionIndex]
          // If it's a leaf node (no sub-actions), mark it as read on hover.
          if (
            action &&
            (!action.actions || action.actions.length === 0) &&
            action.playerAction
          ) {
            if (!this.readActions.has(action.id)) {
              delete action.hasUnread
              this.readActions.add(action.id)
              button.classList.remove('has-unread')
              // Parent directory unread status will be correctly recalculated on navigation.
            }
          }
        }
      }

      // Show the tooltip
      const tooltipText = button.dataset.tooltip
      if (tooltipText && tooltipText.trim() !== '') {
        this.showTooltip(button, tooltipText)
      }
    }
  }

  handleActionMouseOut(event) {
    const button = event.target.closest('.action-button[data-tooltip]')
    if (button) {
      this.hideTooltip()
    }
  }

  showTooltip(targetEl, text) {
    this.hideTooltip() // Hide any existing tooltip

    const tooltip = document.createElement('div')
    tooltip.className = 'tooltip-popup'
    tooltip.textContent = text
    this.root.appendChild(tooltip)
    this.tooltipEl = tooltip

    const targetRect = targetEl.getBoundingClientRect()
    const tooltipRect = tooltip.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const margin = 8

    // Position above the button by default
    let top = targetRect.top - tooltipRect.height - margin
    let left = targetRect.left + targetRect.width / 2 - tooltipRect.width / 2

    // Adjust horizontal position
    if (left < margin) {
      left = margin
    } else if (left + tooltipRect.width > viewportWidth - margin) {
      left = viewportWidth - tooltipRect.width - margin
    }

    // Adjust vertical position (if it overflows top, show below)
    if (top < margin) {
      top = targetRect.bottom + margin
    }

    // Final check to ensure it's not off the bottom of the screen
    if (top + tooltipRect.height > viewportHeight - margin) {
      top = viewportHeight - tooltipRect.height - margin
    }

    tooltip.style.left = `${left}px`
    tooltip.style.top = `${top}px`

    // Use a timeout to allow the transition to work
    setTimeout(() => {
      if (this.tooltipEl) {
        this.tooltipEl.classList.add('visible')
      }
    }, 10)
  }

  hideTooltip() {
    if (this.tooltipEl) {
      this.tooltipEl.remove()
      this.tooltipEl = null
    }
  }

  async showDescriptionEditor(event) {
    event.stopPropagation()

    this.descriptionEditorField.value = this.gameDescription
    this.descriptionEditorOverlay.classList.remove('hidden')
    this.descriptionEditorField.focus()

    const closeEditor = () => {
      this.descriptionEditorOverlay.classList.add('hidden')
      this.descriptionEditorApplyBtn.removeEventListener('click', applyHandler)
      this.descriptionEditorCancelBtn.removeEventListener('click', closeEditor)
    }

    const applyHandler = async () => {
      this.gameDescription = this.descriptionEditorField.value
      await this.saveGameFile()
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

  async promptForManualPaste() {
    return new Promise((resolve) => {
      this.manualPasteOverlay.classList.remove('hidden')
      this.manualPasteField.value = ''
      this.manualPasteField.focus()

      const cleanup = () => {
        this.manualPasteOverlay.classList.add('hidden')
        this.manualPasteSubmitBtn.removeEventListener('click', submitHandler)
        this.manualPasteCancelBtn.removeEventListener('click', cancelHandler)
      }

      const submitHandler = () => {
        cleanup()
        resolve(this.manualPasteField.value)
      }

      const cancelHandler = () => {
        cleanup()
        resolve(null)
      }

      this.manualPasteSubmitBtn.addEventListener('click', submitHandler)
      this.manualPasteCancelBtn.addEventListener('click', cancelHandler)
    })
  }

  renderPlayerStats() {
    if (!this.playerStatsOverlay) return
    const statsList = this.playerStatsOverlay.querySelector('.stats-list')
    if (!statsList) return

    statsList.innerHTML = ''

    const stats = this.playerStats || []
    const inventory = this.playerInventory || []
    const sceneObjects = this.sceneObjects || []

    if (
      stats.length === 0 &&
      inventory.length === 0 &&
      sceneObjects.length === 0
    ) {
      this.playerStatsOverlay.classList.add('hidden')
      return
    }

    this.playerStatsOverlay.classList.remove('hidden')

    stats.forEach((stat) => {
      const statItemClone = this.statItemTemplate.content.cloneNode(true)
      const statItem = statItemClone.querySelector('.player-stat-item')
      statItem.querySelector('.stat-name').textContent = stat.name
      statItem.querySelector('.stat-value').textContent = stat.value

      if (stat.description && stat.description.trim()) {
        statItem.dataset.tooltip = stat.description
        statItem.addEventListener('mouseover', (event) => {
          const target = event.currentTarget
          const tooltipText = target.dataset.tooltip
          if (tooltipText && tooltipText.trim()) {
            this.showTooltip(target, tooltipText)
          }
        })
        statItem.addEventListener('mouseout', () => {
          this.hideTooltip()
        })
      }

      statsList.appendChild(statItemClone)
    })
    ;[...inventory, ...sceneObjects].forEach((item) => {
      const statItemClone = this.statItemTemplate.content.cloneNode(true)
      const statItem = statItemClone.querySelector('.player-stat-item')
      statItem.classList.add('inventory-item')
      statItem.dataset.tooltip =
        item.description || t('noDescription', 'No description available.')

      statItem.querySelector('.stat-name').textContent = item.name
      statItem.querySelector('.stat-value').textContent =
        item.count && item.count != '1' ? item.count : ''

      statItem.addEventListener('click', (event) => {
        this.showContextMenu(event, item)
      })

      statItem.addEventListener('mouseover', (event) => {
        const target = event.currentTarget
        const tooltipText = target.dataset.tooltip
        if (tooltipText && tooltipText.trim()) {
          this.showTooltip(target, tooltipText)
        }
      })
      statItem.addEventListener('mouseout', () => {
        this.hideTooltip()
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

    const operations = item.operations ?? item.actions

    if (!operations?.length) {
      return // No operations for this item
    }

    const menu = document.createElement('div')
    menu.className = 'context-menu'

    operations.forEach((operation) => {
      const menuItem = document.createElement('div')
      menuItem.className = 'context-menu-item'
      menuItem.textContent = operation.text
      if (operation.description) {
        menuItem.title = operation.description
      }
      menuItem.addEventListener('click', (e) => {
        e.stopPropagation()
        this.closeContextMenu()
        this.performItemAction(
          operation.text + ' ' + item.name,
          operation.description ?? '',
        ) // Use the operation text directly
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

  async performItemAction(actionText, description) {
    if (this.isLoading) return

    this.setLoading(true)
    this.conversationHistory.push({ role: 'user', content: actionText })
    this.logEntry(
      { title: actionText, text: description ?? '' },
      'player-action',
    )
    await this.getNextStep()
  }

  // --- Minimap Methods ---
  updateMapData(updatedMapData) {
    let needsStructuralUpdate = false

    // Update locations (nodes)
    if (updatedMapData.locations) {
      updatedMapData.locations.forEach((loc) => {
        if (!this.mapData.nodes.has(loc.id)) {
          this.mapData.nodes.set(loc.id, {
            id: loc.id,
            name: loc.text, // Use text as name
            description: loc.description,
            neighbors: [],
          })
          needsStructuralUpdate = true
        } else {
          // Update existing node data if needed
          const existingNode = this.mapData.nodes.get(loc.id)
          if (
            existingNode.name !== loc.text ||
            existingNode.description !== loc.description
          ) {
            existingNode.name = loc.text
            existingNode.description = loc.description
          }
        }
      })
    }

    // Update connections (links)
    if (updatedMapData.connections) {
      updatedMapData.connections.forEach((conn) => {
        const linkIds = [conn.fromId, conn.toId].sort()
        const linkKey = linkIds.join('--')
        if (!this.mapData.links.has(linkKey)) {
          this.mapData.links.add(linkKey)
          needsStructuralUpdate = true
        }
      })
    }

    // If there was a structural change, rebuild all neighbor lists
    if (needsStructuralUpdate) {
      // Reset all neighbors first
      for (const node of this.mapData.nodes.values()) {
        node.neighbors = []
      }
      // Rebuild from links
      for (const linkKey of this.mapData.links) {
        const [id1, id2] = linkKey.split('--')
        const node1 = this.mapData.nodes.get(id1)
        const node2 = this.mapData.nodes.get(id2)
        if (node1 && node2) {
          // Check to avoid duplicates if logic is run multiple times
          if (!node1.neighbors.find((n) => n.id === node2.id)) {
            node1.neighbors.push(node2)
          }
          if (!node2.neighbors.find((n) => n.id === node1.id)) {
            node2.neighbors.push(node1)
          }
        }
      }
    }

    return needsStructuralUpdate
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
