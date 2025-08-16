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
  let isBusy = false

  // DOM Elements
  const targetContentEl = document.getElementById('target-content')
  const runButton = document.getElementById('run-button')
  const logContentEl = document.getElementById('log-content')
  const terminalContainer = document.getElementById('terminal-container')
  const helpIconEl = document.getElementById('help-icon')
  const sceneDescriptionEl = document.getElementById('scene-description')

  const fitAddon = new FitAddon.FitAddon()

  // Xterm.js instance
  const term = new Terminal({
    cursorBlink: true,
    convertEol: true,
    fontFamily: '"Courier New", Courier, monospace',
  })
  term.loadAddon(fitAddon)
  term.open(terminalContainer)

  function writePrompt() {
    commandInput = ''
  }

  term.onKey(({ key, domEvent }) => {
    if (isBusy) {
      return
    }

    const printable = !domEvent.altKey && !domEvent.ctrlKey && !domEvent.metaKey

    if (domEvent.keyCode === 13) {
      // Enter
      if (domEvent.shiftKey) {
        handleRunCommand()
      } else {
        commandInput += '\n'
        term.write('\r\n')
      }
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
      const { screen } = gameState.terminal
      if (screen) {
        const { cols, rows, colors } = screen
        if (colors) {
          term.options.theme = { ...colors }
          for (const [key, value] of Object.entries(colors)) {
            root.style.setProperty(`--${key}`, value)
          }
        }
        if (cols && rows) term.resize(cols, rows)
        // Use a timeout to ensure the container is rendered before fitting
        // setTimeout(() => fitAddon.fit(), 0)
      }
    }

    if (data.game) {
      gameState.game = data.game
      targetContentEl.textContent = gameState.game.target || ''
      sceneDescriptionEl.textContent = gameState.game.sceneDescription || ''

      if (gameState.game.cheat) {
        helpIconEl.title = gameState.game.cheat
        helpIconEl.style.display = 'inline-block'
      } else {
        helpIconEl.style.display = 'none'
      }

      let terminalContent = gameState.game.terminalContent || ''
      // The AI might be double-escaping the escape character.
      terminalContent = terminalContent.replace(/\\u001b/g, '\u001b')
      term.write('\x1b[2J\x1b[H' + terminalContent)

      const logEntry = `\n--- NEW STATE ---\n${gameState.game.terminalContent}`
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

    isBusy = true
    term.options.cursorStyle = 'underline'
    term.options.cursorBlink = false
    runButton.disabled = true

    gameState.history.push({ role: 'user', content: command })
    const logEntry = `\n--- NEW COMMAND ---\n$${command}\n`
    logContentEl.textContent += logEntry

    try {
      const responseString = await $ai.chat({
        messages: gameState.history,
        response_format: {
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
                    target: {
                      type: 'string',
                      description: 'A short, clear objective for the player.',
                    },
                    cheat: {
                      type: 'string',
                      description:
                        'The recommend best command that to execute for the player.',
                    },
                    sceneDescription: {
                      type: 'string',
                      description: 'The description of the current game scene',
                    },
                    terminalContent: {
                      type: 'string',
                      description:
                        'The content to display on the terminal screen.',
                    },
                  },
                  required: [
                    'target',
                    'cheat',
                    'sceneDescription',
                    'terminalContent',
                  ],
                },
              },
              required: ['game'],
            },
          },
        },
      })

      const responseData = JSON.parse(responseString)
      gameState.history.push({ role: 'assistant', content: responseString })

      if (responseData.game) {
        renderGame({ game: responseData.game }) // Changed 'stats' to 'game'
      } else {
        throw new Error("AI response did not contain 'game' object.")
      }
    } catch (error) {
      console.error('Error processing command:', error)
      const logEntry = `\n--- SYSTEM ERROR ---\n$${error.message}\n`
      logContentEl.textContent += logEntry
    } finally {
      isBusy = false
      term.options.cursorStyle = 'block'
      term.options.cursorBlink = true
      runButton.disabled = false
      writePrompt() // Ensure prompt is always rewritten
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
          content: `创建一个文字解谜游戏，游戏需要计算机专家的知识。玩家通过终端与系统交互，解决谜题。现在，你的电脑被恶意软件入侵，重要文件被加密。`,
        }
        const responseString = await $ai.chat({
          messages: [initialPrompt],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'response_format',
              strict: 'true',
              schema: {
                type: 'object',
                properties: {
                  terminal: {
                    description:
                      'The physical terminal device that player use inside this game',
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
                          colors: {
                            type: 'object',
                            description:
                              "The terminal screen's colors, including ANSI colors, in '#XXXXXX' format.",
                            properties: {
                              background: { type: 'string' },
                              foreground: { type: 'string' },
                              cursor: { type: 'string' },
                              selectionBackground: { type: 'string' },
                              red: { type: 'string' },
                              green: { type: 'string' },
                              yellow: { type: 'string' },
                              blue: { type: 'string' },
                              magenta: { type: 'string' },
                              cyan: { type: 'string' },
                              white: { type: 'string' },
                              brightBlack: { type: 'string' },
                              brightRed: { type: 'string' },
                              brightGreen: { type: 'string' },
                              brightYellow: { type: 'string' },
                              brightBlue: { type: 'string' },
                              brightMagenta: { type: 'string' },
                              brightCyan: { type: 'string' },
                              brightWhite: { type: 'string' },
                            },
                            required: [
                              'background',
                              'foreground',
                              'cursor',
                              'selectionBackground',
                              'red',
                              'green',
                              'yellow',
                              'blue',
                              'magenta',
                              'cyan',
                              'white',
                              'brightBlack',
                              'brightRed',
                              'brightGreen',
                              'brightYellow',
                              'brightBlue',
                              'brightMagenta',
                              'brightCyan',
                              'brightWhite',
                            ],
                          },
                        },
                        required: ['cols', 'rows', 'colors'],
                      },
                    },
                    required: ['screen'],
                  },
                  game: {
                    type: 'object',
                    properties: {
                      target: {
                        type: 'string',
                        description: 'A short, clear objective for the player.',
                      },
                      terminalContent: {
                        type: 'string',
                        description:
                          'The content to display on the terminal screen.',
                      },
                      sceneDescription: {
                        type: 'string',
                        description:
                          'The description of the current game scene',
                      },
                      cheat: {
                        type: 'string',
                        description:
                          'The recommend best command that to execute for the player.',
                      },
                    },
                    required: [
                      'target',
                      'cheat',
                      'sceneDescription',
                      'terminalContent',
                    ],
                  },
                },
                required: ['terminal', 'game'],
              },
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

    // window.addEventListener('resize', () => {
    //   fitAddon.fit()
    // })
    runButton.addEventListener('click', handleRunCommand)
  }

  initGame()
})
