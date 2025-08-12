import { t, loadLocaleData, setLocale } from './i18n/i18n.js'
import { libraries } from './libraries/index.js'

const DEFAULT_GAME_DESCRIPTION_KEY = 'defaultGameDescription'
const SYSTEM_PROMPT_KEY = 'systemPrompt'

export class TextAdventureClient {
  constructor(root) {
    this.root = root
    // DOM Elements
    this.gameTextEl = document.getElementById('game-text-display')
    this.actionsEl = document.getElementById('game-actions')
    this.logEl = document.getElementById('game-log')
    this.topHeaderTitle = document.getElementById('topHeaderTitle')
    this.themeStyleLink = document.getElementById('theme-style')

    // Templates
    this.buttonTemplate = document.getElementById('action-button-template')

    // State
    this.conversationHistory = []
    this.isLoading = false
    this.actionTree = []
    this.menuBreadcrumbs = [] // e.g., [{text, actions}]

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
      this.conversationHistory.push({ role: 'user', content: action.text })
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
          strict: true,
          schema: {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'object',
            properties: {
              gameText: {
                type: 'string',
                description:
                  'The descriptive text of the current game scene, telling the player what is happening.',
              },
              actionMenus: {
                type: 'array',
                description: 'A list of actions the player can take.',
                items: { $ref: '#/definitions/action' },
              },
            },
            required: ['gameText', 'actionMenus'],
            definitions: {
              action: {
                type: 'object',
                properties: {
                  text: {
                    type: 'string',
                    description: 'The display text for the action or menu.',
                  },
                  id: {
                    type: 'string',
                    description:
                      "A unique identifier for the action, like 'go_north' or 'take_sword'.",
                  },
                  actionMenus: {
                    type: 'array',
                    description: 'A nested list of actions for submenus.',
                    items: { $ref: '#/definitions/action' },
                  },
                },
                required: ['text', 'id'],
              },
            },
          },
        },
      }

      // Call LLM
      const response = await $ai.chat({
        messages: this.conversationHistory,
        response_format: responseFormat,
      })

      // Parse and process response
      const responseData = JSON.parse(response)
      this.conversationHistory.push({ role: 'assistant', content: response })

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

  updateUI(gameText, actions) {
    // Update main game text display
    this.gameTextEl.innerHTML = gameText.replace(/\n/g, '<br>')

    // Reset the action tree and breadcrumbs to the new top-level menu
    this.actionTree = actions || []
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
}
