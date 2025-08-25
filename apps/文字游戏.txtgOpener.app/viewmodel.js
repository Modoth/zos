import { GameState } from './model.js'
import { t } from './i18n.js'

const INITIAL_SCHEMA = {
  type: 'object',
  properties: {
    game: {
      type: 'object',
      properties: {
        description: {
          type: 'string',
          description:
            "A brief, evocative overview of the game's theme and setting, in Markdown.",
        },
        name: {
          type: 'string',
        },
        scene: {
          type: 'string',
          description:
            'The opening scene of the game in Markdown, presenting the first set of choices.',
        },
        themeColors: {
          type: 'object',
          properties: {
            background: {
              type: 'string',
              description: 'Hex color code, e.g., #0A0A0A',
            },
            text: {
              type: 'string',
              description: 'Hex color code, e.g., #EAEAEA',
            },
            primary: {
              type: 'string',
              description: 'Hex color code, e.g., #5E97F6',
            },
            accent: {
              type: 'string',
              description: 'Hex color code, e.g., #2A2A2A',
            },
            warn: {
              type: 'string',
              description: 'Hex color code for warnings, e.g., #F9A825',
            },
          },
          required: ['background', 'text', 'primary', 'accent', 'warn'],
        },
      },
      required: ['description', 'scene', 'name', 'themeColors'],
    },
    player: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'A suitable name for the player character.',
        },
      },
      required: ['name'],
    },
  },
  required: ['game', 'player'],
}

export class GameViewModel {
  constructor() {
    this.state = new GameState()
    this.onStateChange = () => {}
    this.onStreamStart = () => {}
    this.onStreamUpdate = (chunk, think) => {}
    this.onStreamEnd = () => {}
  }

  setState(updater) {
    updater(this.state)
    this.onStateChange(this.state)
  }

  resetState() {
    this.state.history = []
    this.state.playerName = ''
    this.state.gameName = ''
    this.state.description = ''
    this.state.rawDescription = ''
    this.state.scene = ''
    this.state.themeColors = {}
  }

  async startGame() {
    this.resetState()
    this.setState((s) => (s.isLoading = true))
    try {
      let initialPrompt = t('gameInstruction')
      if (globalThis.$file?.read) {
        const buffer = await globalThis.$file.read()
        const fileContent = new TextDecoder().decode(buffer).trim()
        this.setState((s) => (s.rawDescription = fileContent))
        if (fileContent) initialPrompt += fileContent
      } else {
        initialPrompt += t('defaultGameDescription')
      }
      initialPrompt += t('choiceInstruction')

      this.state.history.push({ role: 'user', content: initialPrompt })

      const response = await globalThis.$ai.chat({
        messages: this.state.history,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'response_format',
            strict: 'true',
            schema: INITIAL_SCHEMA,
          },
        },
      })
      const data = JSON.parse(response)

      this.state.history.push({
        role: 'assistant',
        content: JSON.stringify(data, null, 2),
      })

      this.setState((s) => {
        s.playerName = data.player.name
        s.gameName = data.game.name
        s.description = data.game.description
        s.scene = data.game.scene
        s.themeColors = data.game.themeColors
      })
    } catch (error) {
      console.error('Failed to start game:', error)
      this.setState(
        (s) => (s.scene = `**Error starting game:** ${error.message}`),
      )
    } finally {
      this.setState((s) => (s.isLoading = false))
    }
  }

  async sendAction(actionText) {
    this.setState((s) => (s.isLoading = true))
    try {
      if (this.state.history.length > 2) {
        this.state.history.push({ role: 'user', content: actionText })
      } else {
        this.state.history.push({
          role: 'user',
          content: t('noStructuredData') + '\n' + actionText,
        })
      }

      const stream = await globalThis.$ai.chat({
        messages: this.state.history,
        stream: true,
      })

      this.onStreamStart()

      let fullContent = ''
      for await (let chunk of stream) {
        if (chunk.cdata) {
          const cdata = chunk.cdata.data ?? chunk.cdata
          if (!fullContent) {
            this.onStreamUpdate(cdata)
          }
          fullContent = cdata
          continue
        }
        if (chunk.think) {
          console.log(chunk.think)
          this.onStreamUpdate(chunk.think, true)
          chunk = chunk.data
        }
        if (!chunk) {
          continue
        }
        fullContent += chunk
        this.onStreamUpdate(chunk)
      }

      this.onStreamEnd()
      this.state.history.push({ role: 'assistant', content: fullContent })
    } catch (error) {
      console.error('Action failed:', error)
      this.onStreamEnd() // Ensure stream state is reset on error
      this.setState((s) => (s.scene += `\n\n**Error:** ${error.message}`))
    } finally {
      this.setState((s) => (s.isLoading = false))
    }
  }

  async updateGameDescription(newDescription) {
    if (!globalThis.$file?.write) return

    try {
      this.setState((s) => (s.isLoading = true))
      const encoder = new TextEncoder()
      const data = encoder.encode(newDescription)
      await globalThis.$file.write(data.buffer)
      // Reload the game with the new description
      await this.startGame()
    } catch (error) {
      console.error('Failed to save game description:', error)
      this.setState((s) => {
        s.scene += `\n\n**Error saving description:** ${error.message}`
        s.isLoading = false
      })
    }
  }
}
