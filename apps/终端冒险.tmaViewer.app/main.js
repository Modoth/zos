document.addEventListener('DOMContentLoaded', async () => {
  await window.$window?.toggleFullscreen?.({ noBorder: true })
  // --- I18N START ---
  const translations = {
    zh: {
      title: '终端解谜',
      loading: '加载游戏中...',
      run: '▶︎',
      errorAiNotFound: '错误: 未找到 $ai 对象。游戏无法启动。',
      errorNoGameObject: "AI响应中未包含 'game' 对象。",
      warnReadSaveFailed: '无法读取存档文件，正在创建新游戏。',
      errorCreateGameFailed: '创建新游戏失败:',
      errorCreatingGameTitle: '创建游戏时出错',
      errorConnectServer: '无法连接到游戏服务器。',
      logNewState: '--- 新状态 ---',
      logNewCommand: '--- 新命令 ---',
      logSystemError: '--- 系统错误 ---',
      initialGameDescription:
        '这是一个精心设计的解密游戏，需要玩家具备数十年的网络安全工作经验，一招不慎将导致满盘皆输。你的电脑被恶意软件入侵，重要文件被加密。',
      initialAiPrompt:
        '创建一个文字冒险游戏，玩家通过与终端交互进行游戏。游戏内容使用中文。\n',
    },
  }

  const savedLang = localStorage.getItem('terminalPuzzleLang')
  const browserLang = 'zh'
  const currentLang = savedLang || browserLang
  const currentTranslations = translations[currentLang]

  function applyStaticTranslations() {
    document.documentElement.lang = currentLang
    document.title = currentTranslations.title
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n
      if (currentTranslations[key]) {
        el.textContent = currentTranslations[key]
      }
    })
  }

  applyStaticTranslations()
  // --- I18N END ---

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
  let cursorPos = 0
  let isBusy = false

  // DOM Elements
  const targetContentEl = document.getElementById('target-content')
  const runButton = document.getElementById('run-button')
  const logContentEl = document.getElementById('log-content')
  const terminalContainer = document.getElementById('terminal-container')
  const helpIconEl = document.getElementById('help-icon')
  const gameNameEl = document.getElementById('game-name')
  const sceneDescriptionEl = document.getElementById('scene-description')

  // Xterm.js instance
  const term = new Terminal({
    cursorBlink: true,
    convertEol: true,
    fontFamily: '"Courier New", Courier, monospace',
  })
  term.open(terminalContainer)

  function writePrompt() {
    commandInput = ''
    cursorPos = 0
  }

  term.onKey(({ key, domEvent }) => {
    if (isBusy) {
      return
    }

    const printable = !domEvent.altKey && !domEvent.ctrlKey && !domEvent.metaKey

    // Prevent default browser behavior for keys we are handling manually.
    if (
      ['Enter', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Delete'].includes(
        domEvent.key,
      )
    ) {
      domEvent.preventDefault()
    }

    switch (domEvent.key) {
      case 'Enter':
        if (domEvent.shiftKey) {
          handleRunCommand()
        } else {
          const right = commandInput.slice(cursorPos)
          commandInput = commandInput.slice(0, cursorPos) + '\n' + right
          cursorPos++
          term.write('\r\n' + right)
          if (right.length > 0) {
            term.write(`\x1b[${right.length}D`) // Move cursor back
          }
        }
        break

      case 'Backspace':
        if (cursorPos > 0) {
          const charToDelete = commandInput[cursorPos - 1]
          const left = commandInput.slice(0, cursorPos - 1)
          const right = commandInput.slice(cursorPos)
          commandInput = left + right
          cursorPos--

          if (charToDelete === '\n') {
            const prevLine = left.split('\n').pop() || ''
            // Move up, then to the end of the previous line
            term.write(`\x1b[A\x1b[${prevLine.length}C`)
            // Clear from cursor down and rewrite the rest
            term.write('\x1b[J' + right)
            // Move cursor back to its new position
            if (right.length > 0) {
              term.write(`\x1b[${right.length}D`)
            }
          } else {
            // Standard backspace in middle of line: move back, write over, leave a space to clear, then move back again.
            term.write('\b' + right + ' ' + `\x1b[${right.length + 1}D`)
          }
        }
        break

      case 'ArrowLeft':
        if (cursorPos > 0) {
          const charToLeft = commandInput[cursorPos - 1]
          if (charToLeft === '\n') {
            const prevLine =
              commandInput
                .slice(0, cursorPos - 1)
                .split('\n')
                .pop() || ''
            term.write(`\x1b[A\x1b[${prevLine.length}C`) // Move up and to the end of the line
          } else {
            term.write(key) // Use the ANSI sequence from the key event ('\x1b[D')
          }
          cursorPos--
        }
        break

      case 'ArrowRight':
        if (cursorPos < commandInput.length) {
          const charToRight = commandInput[cursorPos]
          if (charToRight === '\n') {
            term.write(`\x1b[B\r`) // Move down one line and to the beginning
          } else {
            term.write(key) // Use the ANSI sequence from the key event ('\x1b[C')
          }
          cursorPos++
        }
        break

      default:
        if (printable && !domEvent.ctrlKey && !domEvent.altKey) {
          const right = commandInput.slice(cursorPos)
          commandInput =
            commandInput.slice(0, cursorPos) +
            key +
            commandInput.slice(cursorPos)
          cursorPos++
          term.write(key + right)
          if (right.length > 0) {
            term.write(`\x1b[${right.length}D`) // Move cursor back
          }
        }
        break
    }
  })

  term.textarea.addEventListener('paste', (event) => {
    if (isBusy) {
      return
    }
    event.preventDefault()
    const pastedText = (event.clipboardData || window.clipboardData).getData(
      'text',
    )

    const right = commandInput.slice(cursorPos)
    commandInput = commandInput.slice(0, cursorPos) + pastedText + right
    cursorPos += pastedText.length

    // Write the new text to the terminal, handling newlines correctly
    const textToWrite = pastedText + right
    term.write(textToWrite.replace(/\n/g, '\r\n'))

    // After writing, the cursor is at the end. We need to move it back
    // over the 'right' part of the string, accounting for newlines.
    if (right.length > 0) {
      let tempLogicalCursor = commandInput.length
      for (let i = 0; i < right.length; i++) {
        const charToLeft = commandInput[tempLogicalCursor - 1]
        if (charToLeft === '\n') {
          const prevLine =
            commandInput
              .slice(0, tempLogicalCursor - 1)
              .split('\n')
              .pop() || ''
          // Move up one line and to the end of that line
          term.write(`\x1b[A\x1b[${prevLine.length}C`)
        } else {
          term.write('\x1b[D') // Move left one character
        }
        tempLogicalCursor--
      }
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
      }
    }

    if (data.game) {
      gameState.game = data.game
      if (gameState.game.name) {
        gameNameEl.textContent = gameState.game.name
        gameNameEl.style.display = 'block'
      } else {
        gameNameEl.style.display = 'none'
      }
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

      const logEntry = `\n${currentTranslations.logNewState}\n${gameState.game.terminalContent}`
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
    document.body.classList.add('busy')
    term.options.cursorStyle = 'underline'
    term.options.cursorBlink = false
    runButton.disabled = true

    gameState.history.push({ role: 'user', content: command })
    const logEntry = `\n${currentTranslations.logNewCommand}\n$${command}\n`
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
                    name: {
                      type: 'string',
                    },
                    target: {
                      type: 'string',
                      description:
                        'A short, clear objective for the player in this game.',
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
        throw new Error(currentTranslations.errorNoGameObject)
      }
    } catch (error) {
      console.error('Error processing command:', error)
      const logEntry = `\n${currentTranslations.logSystemError}\n$${error.message}\n`
      logContentEl.textContent += logEntry
    } finally {
      isBusy = false
      document.body.classList.remove('busy')
      term.options.cursorStyle = 'block'
      term.options.cursorBlink = true
      runButton.disabled = false
      writePrompt() // Ensure prompt is always rewritten
    }
  }

  async function initGame() {
    if (!$ai) {
      document.body.innerHTML = `<p style="color: red;">${currentTranslations.errorAiNotFound}</p>`
      return
    }

    let gameDescription = null
    if ($file && $file.read) {
      try {
        const arrayBuffer = await $file.read()
        if (arrayBuffer && arrayBuffer.byteLength > 0) {
          gameDescription = new TextDecoder().decode(arrayBuffer)
        }
      } catch (error) {
        console.warn(currentTranslations.warnReadSaveFailed, error)
      }
    }

    if (!gameDescription) {
      gameDescription = currentTranslations.initialGameDescription
    }

    try {
      const initialPrompt = {
        role: 'user',
        content: currentTranslations.initialAiPrompt + gameDescription,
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
                    name: {
                      type: 'string',
                    },
                    target: {
                      type: 'string',
                      description:
                        'A short, clear objective for the player in this game.',
                    },
                    terminalContent: {
                      type: 'string',
                      description:
                        'The content to display on the terminal screen.',
                    },
                    sceneDescription: {
                      type: 'string',
                      description: 'The description of the current game scene',
                    },
                    cheat: {
                      type: 'string',
                      description:
                        'The recommend best command that to execute for the player.',
                    },
                  },
                  required: [
                    'name',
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
      console.error(currentTranslations.errorCreateGameFailed, error)
      document.body.innerHTML = `<div style="color: red; padding: 20px;"><h2>${currentTranslations.errorCreatingGameTitle}</h2><p>${currentTranslations.errorConnectServer}</p><pre>${error.message}</pre></div>`
    }
    runButton.addEventListener('click', handleRunCommand)
  }

  initGame()
})
