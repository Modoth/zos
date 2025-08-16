document.addEventListener('DOMContentLoaded', () => {
  // These might be provided by the environment running the game.
  const $file = window.$file || null
  const $window = window.$window || null
  const $ai = window.$ai || null

  // Main state for the game
  let gameState = {
    terminal: null,
    stats: null,
    history: [],
  }
  let commandInput = ''

  // DOM Elements
  const targetContentEl = document.getElementById('target-content')
  const runButton = document.getElementById('run-button')
  const logContentEl = document.getElementById('log-content')
  const terminalContainer = document.getElementById('terminal-container')

  // Xterm.js instance
  const term = new Terminal({
    cursorBlink: true,
    convertEol: true,
    fontFamily: '"Courier New", Courier, monospace',
  })
  term.open(terminalContainer)

  function writePrompt() {
    commandInput = ''
    term.write('\r\n> ')
  }

  term.onKey(({ key, domEvent }) => {
    const printable = !domEvent.altKey && !domEvent.ctrlKey && !domEvent.metaKey

    if (domEvent.keyCode === 13) {
      // Enter
      handleRunCommand()
    } else if (domEvent.keyCode === 8) {
      // Backspace
      if (commandInput.length > 0) {
        term.write('\b \b')
        commandInput = commandInput.slice(0, -1)
      }
    } else if (printable) {
      commandInput += key
      term.write(key)
    }
  })

  /**
   * Updates the UI with the latest game state.
   */
  function renderGame(data) {
    const root = document.documentElement

    if (data.terminal) {
      gameState.terminal = data.terminal
      const { screen, colors } = gameState.terminal

      if (colors) {
        term.options.theme = {
          background: colors['background-color'],
          foreground: colors['text-color'],
        }
        for (const [key, value] of Object.entries(colors)) {
          root.style.setProperty(`--${key}`, value)
        }
        root.style.setProperty('--terminal-bg', colors['background-color'])
      }
      if (screen) {
        term.resize(screen.cols, screen.rows)
      }
    }

    if (data.stats) {
      gameState.stats = data.stats
      targetContentEl.textContent = gameState.stats.target || ''
      term.clear()
      term.write(gameState.stats.content || '')

      const logEntry = `\n--- NEW STATE ---\n${gameState.stats.content}`
      logContentEl.textContent += logEntry
      logContentEl.scrollTop = logContentEl.scrollHeight
    }

    runButton.disabled = false
    term.focus()
    writePrompt()
  }

  async function handleRunCommand() {
    const command = commandInput.trim()
    if (!command) {
      writePrompt()
      return
    }

    runButton.disabled = true

    gameState.history.push({ role: 'user', content: command })
    logContentEl.textContent += `\n> ${command}\n`

    try {
      const responseString = await $ai.chat({
        messages: gameState.history,
        response_format: {
          name: 'response_format',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              stats: {
                type: 'object',
                properties: {
                  target: {
                    type: 'string',
                    description: 'A short, clear objective for the player.',
                  },
                  content: {
                    type: 'string',
                    description:
                      'The ASCII content to display on the terminal screen',
                  },
                },
                required: ['target', 'content'],
              },
            },
            required: ['terminal', 'stats'],
          },
        },
      })

      const responseData = JSON.parse(responseString)
      gameState.history.push({ role: 'assistant', content: responseString })

      if (responseData.stats) {
        renderGame({ stats: responseData.stats })
      } else {
        throw new Error("AI response did not contain 'stats' object.")
      }
    } catch (error) {
      console.error('Error processing command:', error)
      term.write(`\n\n[System Error: ${error.message}]`)
    } finally {
      runButton.disabled = false
    }
  }

  async function initGame() {
    if (!$ai) {
      document.body.innerHTML = `<p style="color: red;">Error: $ai object not found. Game cannot start.</p>`
      return
    }

    let loadedData = null
    if ($file && $file.read) {
      try {
        const arrayBuffer = await $file.read()
        if (arrayBuffer && arrayBuffer.byteLength > 0) {
          const jsonString = new TextDecoder().decode(arrayBuffer)
          loadedData = JSON.parse(jsonString)
          console.log('Game loaded from file.')
        }
      } catch (error) {
        console.warn('Could not read save file, creating a new game.', error)
      }
    }

    if (loadedData) {
      gameState = loadedData
      renderGame(gameState)
    } else {
      try {
        const initialPrompt = {
          role: 'user',
          content: `创建一个终端解谜游戏，游戏需要计算机专家的知识。通过终端与系统交互，解决谜题。`,
        }
        const responseString = await $ai.chat({
          messages: [initialPrompt],
          response_format: {
            name: 'response_format',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                terminal: {
                  type: 'object',
                  properties: {
                    screen: {
                      type: 'object',
                      properties: {
                        cols: {
                          type: 'integer',
                          description: 'Terminal width in characters',
                        },
                        rows: {
                          type: 'integer',
                          description: 'Terminal height in characters',
                        },
                      },
                      required: ['cols', 'rows'],
                    },
                    colors: {
                      type: 'object',
                      properties: {
                        'background-color': {
                          type: 'string',
                          format: 'color',
                        },
                        'text-color': {
                          type: 'string',
                          format: 'color',
                        },
                        'accent-color': {
                          type: 'string',
                          format: 'color',
                        },
                        'button-bg': {
                          type: 'string',
                          format: 'color',
                        },
                        'button-text': {
                          type: 'string',
                          format: 'color',
                        },
                      },
                      required: [
                        'background-color',
                        'text-color',
                        'accent-color',
                      ],
                    },
                    keyboards: {
                      type: 'array',
                      items: {
                        type: 'string',
                      },
                    },
                  },
                  required: ['screen', 'colors'],
                },
                stats: {
                  type: 'object',
                  properties: {
                    target: {
                      type: 'string',
                      description: 'A short, clear objective for the player.',
                    },
                    content: {
                      type: 'string',
                      description:
                        'The initial ASCII content to display on the terminal screen, including any welcome messages or directory listings.',
                    },
                  },
                  required: ['target', 'content'],
                },
              },
              required: ['terminal', 'stats'],
            },
          },
        })

        const initialGameData = JSON.parse(responseString)
        gameState.history.push(initialPrompt, {
          role: 'assistant',
          content: responseString,
        })
        renderGame(initialGameData)
      } catch (error) {
        console.error('Failed to create a new game:', error)
        document.body.innerHTML = `<div style="color: red; padding: 20px;"><h2>Error Creating Game</h2><p>Could not connect to the game server.</p><pre>${error.message}</pre></div>`
      }
    }

    if ($file && $file.save && $window && $window.registerMenus) {
      $window.registerMenus([
        {
          title: 'Game',
          items: [
            {
              title: 'Save Game',
              action: async () => {
                try {
                  const jsonString = JSON.stringify(gameState)
                  const arrayBuffer = new TextEncoder().encode(
                    jsonString,
                  ).buffer
                  await $file.save(arrayBuffer)
                  alert('Game saved!')
                } catch (err) {
                  console.error('Failed to save game:', err)
                  alert('Error: Could not save game.')
                }
              },
            },
          ],
        },
      ])
      console.log('Save menu registered.')
    }

    runButton.addEventListener('click', handleRunCommand)
  }

  initGame()
})
