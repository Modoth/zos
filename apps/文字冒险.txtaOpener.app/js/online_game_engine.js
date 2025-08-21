import { GameEngine } from './game_engine.js'
import { t } from './i18n/i18n.js'

const SYSTEM_PROMPT_KEY = 'systemPrompt'

export class OnlineGameEngine extends GameEngine {
  constructor(client, saveState) {
    super(client, saveState)
    this.conversationHistory = []
  }

  async initialize() {
    this.client.logEntry(t('gameStart'), 'game-response')
    const continueGame = this.saveState.mode === 'online-continue'
    this.saveState.mode = 'online'
    if (continueGame) {
      this.conversationHistory = [
        {
          role: 'user',
          content: t('returnLastResponse'),
        },
      ]
      this.client.logEntry(t('resumingGame'), 'game-response')
      await this.getNextStep()
      return
    }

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

    if (this.saveState.lastSuccessAIResponse) {
      // If save state exists, load it
      try {
        const responseData = JSON.parse(this.saveState.lastSuccessAIResponse)
        this.client.updateGameState(responseData)
        const gameStartContent =
          t('resumeGame') +
          t('gameDescriptionPrefix') +
          this.saveState.gameDescription +
          '\n' +
          t(
            'gameSummaryContext',
            'This is a summary of the story so far:\n{0}',
            this.saveState.gameSummary,
          ) +
          '\n' +
          t(
            'lastSuccessAIResponse',
            'The following is the last game stats:\n{0}',
            this.saveState.lastSuccessAIResponse,
          )
        this.conversationHistory.push({
          role: 'user',
          content: gameStartContent,
        })
        this.client.logEntry(t('resumingGame'), 'game-response')
        await this.getNextStep()
      } catch (error) {
        console.error('Error parsing saved AI response:', error)
        this.client.logEntry(`Load Error: ${error.message}`, 'error')
        this.saveState.lastSuccessAIResponse = null
        this.saveState.gameSummary = null
        // Re-run with cleared state
        await this.initialize()
      }
    } else {
      // No save state, start a new game from description
      const gameStartContent =
        t('gameDescriptionPrefix') + this.saveState.gameDescription
      this.conversationHistory.push({
        role: 'user',
        content: gameStartContent,
      })
      await this.getNextStep()
    }
  }

  async takeAction(actionId, actionDesc) {
    this.client.setLoading(true)
    this.conversationHistory.push({
      role: 'user',
      content: actionDesc ?? actionId,
    })
    await this.getNextStep()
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
        responseData = JSON.parse(response)
      }

      try {
        await tryChat()
      } catch (error) {
        console.error('Error during AI chat:', error, 'Retrying once.')
        this.client.logEntry(`Error: ${error.message}. Retrying...`, 'error')
        await tryChat()
      }

      this.saveState.lastSuccessAIResponse = response
      this.conversationHistory.push({ role: 'assistant', content: response })
      this.client.updateGameState(responseData)
    } catch (error) {
      console.error('Error during AI chat:', error)
      const errorText = `Error: ${error.message}. Please check your setup.`
      this.client.logEntry(errorText, 'error')
    } finally {
      this.client.setLoading(false)
    }
  }

  async getSaveData() {
    const summaryPrompt = t('summaryPrompt')
    const summarySchema = {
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

    try {
      const summaryMessages = [
        ...this.conversationHistory,
        { role: 'user', content: summaryPrompt },
      ]
      const summaryResponse = await $ai.chat({
        messages: summaryMessages,
        response_format: summarySchema,
      })
      const summaryData = JSON.parse(summaryResponse)
      if (summaryData.summary) {
        this.saveState.gameSummary = summaryData.summary
      }
    } catch (e) {
      console.error('Failed to generate summary for save:', e)
      // Don't block saving if summary fails
    }

    return this.saveState
  }

  getResponseFormat() {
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
                              name: {
                                type: 'string',
                              },
                              description: {
                                type: 'string',
                              },
                            },
                            required: ['id', 'name', 'description'],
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
                                id: {
                                  type: 'string',
                                },
                                name: {
                                  type: 'string',
                                },
                                description: {
                                  type: 'string',
                                },
                              },
                              required: ['name', 'id', 'description'],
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
                      id: {
                        type: 'string',
                      },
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
                    required: ['name', 'id', 'path', 'description'],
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
                            name: {
                              type: 'string',
                            },
                            description: {
                              type: 'string',
                            },
                            id: {
                              type: 'string',
                            },
                          },
                          required: ['id', 'name', 'description'],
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
}
