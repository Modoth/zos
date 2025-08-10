import { TILE_TYPE, DIRECTION, DIRECTION_VECTORS } from './constants.js'

import Tank from './Tank.js'
import Bomb from './Bomb.js'

import GameEngine from './GameEngine.js'
import GameState from './GameState.js'

import GameRenderer from './GameRenderer.js'

import LocaleService from './LocaleService.js'
import ThemeService from './ThemeService.js'
import Logger from './Logger.js'

const DEFAULT_GRID_SIZE = 30

class AppManager {
  constructor() {
    this.localeService = new LocaleService()
    this.themeService = new ThemeService()
    this.logger = new Logger(
      document.getElementById('log-output-overlay'),
      document.getElementById('log-output-editor'),
    )
    const gridSize = DEFAULT_GRID_SIZE
    this.gameState = new GameState({ gridSize })
    this.gameEngine = new GameEngine(
      this.gameState,
      this.localeService,
      this.logger,
      this,
    )
    this.gameRenderer = new GameRenderer(
      document.getElementById('game-canvas'),
      this.gameState,
      this.localeService,
      this,
    )
    this.teamSelect = document.getElementById('team-select')
    this.tankScriptEditor = document.getElementById('tank-script-editor')
    this.runInfoOverlay = document.getElementById('run-info-overlay')
    this.parameterInfoEditor = document.getElementById('parameter-info-editor')
    this.parameterEditorContainer = document.getElementById(
      'parameter-editor-container',
    )
    this.tankInfoEditorContainer = document.getElementById('settings-display')
    this.tankInfoOverlayContainer = document.getElementById(
      'game-status-display-overlay',
    )
    this.touchControls = document.getElementById('touch-controls')

    // Initialize inner structure for status display containers once
    this.tankInfoOverlayContainer.innerHTML = `<h4>${this.localeService.get('game_info_title')}</h4><div class="common-status-wrapper"></div><div class="tank-info-tables-wrapper"></div>`
    this.tankInfoEditorContainer.innerHTML = `<h4>${this.localeService.get('current_settings_title')}</h4><div class="common-status-wrapper"></div><div class="tank-info-tables-wrapper"></div>`

    this.currentMode = 'edit'
    this.activeTeamName = null

    this.userControlledTankId = null
    this.cameraTankId = null
    this.userTankActions = []
    this.heldKeys = new Set()
    // Use two separate maps for each wrapper element's team sections to ensure independent state
    this.editorTeamSections = new Map()
    this.overlayTeamSections = new Map()

    this.bindUIEvents()
    this.checkAndRegisterMenus()
    this.loadInitialState()
    this.updateUIForMode()
    this.updateSettingsDisplay()
    this.updateTouchControlsVisibility()
  }
  bindUIEvents() {
    document
      .getElementById('edit-mode-btn')
      .addEventListener('click', () => this.setMode('edit'))
    document
      .getElementById('run-mode-btn')
      .addEventListener('click', () => this.setMode('run'))
    document
      .getElementById('edit-mode-btn-run')
      .addEventListener('click', () => this.setMode('edit'))
    document
      .getElementById('run-mode-btn-run')
      .addEventListener('click', () => this.setMode('run'))
    document
      .getElementById('save-settings-btn')
      .addEventListener('click', () => this.saveSettings())
    document
      .getElementById('load-settings-btn')
      .addEventListener('click', () => this.loadSettings())
    document
      .getElementById('reset-settings-btn')
      .addEventListener('click', () => this.resetSettings())
    document
      .getElementById('start-game-btn')
      .addEventListener('click', () => this.startGame())
    document
      .getElementById('stop-game-btn')
      .addEventListener('click', () => this.stopGame())
    document
      .getElementById('toggle-info-overlay-btn')
      .addEventListener('click', () => this.toggleInfoOverlay())
    document
      .getElementById('close-info-overlay-btn')
      .addEventListener('click', () => this.hideInfoOverlay())
    this.teamSelect.addEventListener('change', () =>
      this.handleTeamSelectionChange(),
    )
    document
      .getElementById('add-team-btn')
      .addEventListener('click', () => this.addTeam())
    document
      .getElementById('remove-team-btn')
      .addEventListener('click', () => this.removeTeam())
    this.parameterInfoEditor.addEventListener('input', () =>
      this.saveParameterInfo(),
    )
    document.addEventListener('keydown', this.handleKeyDown.bind(this))
    document.addEventListener('keyup', this.handleKeyUp.bind(this))

    // Touch control events
    if (this.touchControls) {
      this.touchControls.querySelectorAll('button').forEach((button) => {
        const virtualKey = button.getAttribute('data-key')
        if (virtualKey) {
          const handleTouchStart = (e) => {
            e.preventDefault() // Prevent scrolling on touch
            this.heldKeys.add(virtualKey)
            this.processUserInput()
          }
          const handleTouchEnd = (e) => {
            e.preventDefault()
            this.heldKeys.delete(virtualKey)
            this.processUserInput()
          }
          button.addEventListener('touchstart', handleTouchStart)
          button.addEventListener('touchend', handleTouchEnd)
          button.addEventListener('touchcancel', handleTouchEnd) // Handle cases where touch is interrupted
          // Also bind mouse events for testing on desktop with touch controls visible
          button.addEventListener('mousedown', handleTouchStart)
          button.addEventListener('mouseup', handleTouchEnd)
          button.addEventListener('mouseleave', handleTouchEnd) // In case mouse leaves button while pressed
        }
      })
    }
  }
  checkAndRegisterMenus() {
    if (
      typeof window.$window !== 'undefined' &&
      typeof window.$window.registerMenus === 'function' &&
      typeof window.$file !== 'undefined' &&
      typeof window.$file.write === 'function'
    ) {
      window.$window
        .registerMenus({
          id: 'saveGame',
          name: this.localeService.get('menu_save_game'),
          execute: async ({ menu }) => {
            if (menu.enabled) {
              return
            }
            menu.enabled = true
            await this.saveGameStateToFile()
            menu.enabled = undefined
          },
        })
        .then(([saveMenu]) => (this.saveMenu = saveMenu))
      document.getElementById('save-settings-btn').disabled = false
      document.getElementById('load-settings-btn').disabled = false
    } else {
      this.logger.log(
        'File APIs ($file.read, $file.write) or $window.registerMenus not available. Save/Load functions via menu/buttons disabled.',
      )
      document.getElementById('save-settings-btn').disabled = true
      document.getElementById('load-settings-btn').disabled = true
    }
  }
  async loadInitialState() {
    if (
      typeof window.$file !== 'undefined' &&
      typeof window.$file.read === 'function'
    ) {
      try {
        const buffer = await window.$file.read()
        const decoder = new TextDecoder('utf-8')
        const jsonString = decoder.decode(buffer)
        const loadedState = JSON.parse(jsonString)
        this.gameState = GameState.fromJson(loadedState)
        this.gameEngine.gameState = this.gameState
        this.gameRenderer.gameState = this.gameState
        this.logger.log('Game state loaded from file.')
      } catch (e) {
        this.logger.error(
          this.localeService.get('error_load_failed') +
            e.message +
            ' Initializing default game state.',
        )
        this.gameState.generateDefault()
      }
    } else {
      this.logger.log(
        'File read API not available. Initializing default game state.',
      )
      this.gameState.generateDefault()
    }
    this.populateTeamSelect()
    this.setActiveTeam(Object.keys(this.gameState.teams)[0])
    this.updateEditorScriptsAndParameters()
    this.updateSettingsDisplay()
  }
  populateTeamSelect() {
    this.teamSelect.innerHTML = ''
    const teamNames = Object.keys(this.gameState.teams)
    if (teamNames.length === 0) {
      this.gameState.addTeam('Red')
      this.gameState.addTanks([{ name: 'Read', numTanks: 5 }])
      teamNames.push('Red')
    }
    for (const teamName of teamNames) {
      const option = document.createElement('option')
      option.value = teamName
      option.textContent = teamName
      this.teamSelect.appendChild(option)
    }
    document.getElementById('remove-team-btn').disabled = teamNames.length <= 1
  }
  setActiveTeam(teamName) {
    if (this.activeTeamName && this.gameState.teams[this.activeTeamName]) {
      this.gameState.teams[this.activeTeamName].script =
        this.tankScriptEditor.value
      this.saveParameterInfo()
    }
    this.activeTeamName = teamName
    this.teamSelect.value = teamName
    this.updateEditorScriptsAndParameters()
  }
  handleTeamSelectionChange() {
    const selectedTeam = this.teamSelect.value
    this.setActiveTeam(selectedTeam)
  }
  addTeam() {
    const newTeamName = prompt(this.localeService.get('new_team_name_prompt'))
    if (
      newTeamName &&
      newTeamName.trim() !== '' &&
      !this.gameState.teams[newTeamName]
    ) {
      this.gameState.addTeam(newTeamName)
      this.gameState.addTanks([{ name: newTeamName, numTanks: 5 }])
      this.populateTeamSelect()
      this.setActiveTeam(newTeamName)
      this.logger.log(`Team '${newTeamName}' added.`)
      this.updateSettingsDisplay()
    } else if (newTeamName) {
      alert(`Team '${newTeamName}' already exists or is invalid.`)
    }
  }
  removeTeam() {
    if (!this.activeTeamName) return
    if (Object.keys(this.gameState.teams).length <= 1) {
      alert('Cannot remove the last team.')
      return
    }
    const confirmRemove = confirm(
      this.localeService.get('confirm_remove_team', {
        teamName: this.activeTeamName,
      }),
    )
    if (confirmRemove) {
      this.gameState.removeTeam(this.activeTeamName)
      this.populateTeamSelect()
      const remainingTeams = Object.keys(this.gameState.teams)
      this.setActiveTeam(remainingTeams.length > 0 ? remainingTeams[0] : null)
      this.logger.log(`Team '${this.activeTeamName}' removed.`)
      this.updateSettingsDisplay()
    }
  }
  updateEditorScriptsAndParameters() {
    if (this.activeTeamName && this.gameState.teams[this.activeTeamName]) {
      const team = this.gameState.teams[this.activeTeamName]
      this.tankScriptEditor.value = team.script
      this.parameterInfoEditor.value = JSON.stringify(
        team.parameterInfo,
        null,
        2,
      )
      this.renderParameterEditor(team.parameterInfo, team.parameter)
    } else {
      this.tankScriptEditor.value =
        '// No team selected or no teams exist. Write your tank control script here!'
      this.parameterInfoEditor.value = '{}'
      this.renderParameterEditor({}, {})
    }
  }
  saveParameterInfo() {
    if (!this.activeTeamName || !this.gameState.teams[this.activeTeamName])
      return
    try {
      const newParameterInfo = JSON.parse(this.parameterInfoEditor.value)
      this.gameState.teams[this.activeTeamName].parameterInfo = newParameterInfo
      this.renderParameterEditor(
        newParameterInfo,
        this.gameState.teams[this.activeTeamName].parameter,
      )
    } catch (e) {
      this.logger.error(
        this.localeService.get('log_parameter_info_error', {
          error: e.message,
        }),
      )
    }
  }
  renderParameterEditor(schema, currentParams) {
    this.parameterEditorContainer.innerHTML = ''
    const team = this.gameState.teams[this.activeTeamName]
    if (!schema || Object.keys(schema).length === 0) {
      this.parameterEditorContainer.textContent =
        'No parameters defined in Parameter Info. Edit the JSON above.'
      return
    }
    for (const key in schema) {
      const prop = schema[key]
      const wrapperDiv = document.createElement('div')
      wrapperDiv.className = 'controls-group'
      const label = document.createElement('label')
      label.textContent = key
      wrapperDiv.appendChild(label)
      let inputElement
      switch (prop.type) {
        case 'number':
          inputElement = document.createElement('input')
          inputElement.type = 'number'
          inputElement.value =
            currentParams[key] !== undefined
              ? currentParams[key]
              : prop.default !== undefined
                ? prop.default
                : ''
          if (prop.min !== undefined) inputElement.min = prop.min
          if (prop.max !== undefined) inputElement.max = prop.max
          if (prop.step !== undefined) inputElement.step = prop.step
          inputElement.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value)
            if (this.activeTeamName && !isNaN(value)) {
              team.parameter[key] = value
            }
          })
          break
        case 'boolean':
          inputElement = document.createElement('input')
          inputElement.type = 'checkbox'
          inputElement.checked =
            currentParams[key] !== undefined
              ? currentParams[key]
              : prop.default !== undefined
                ? prop.default
                : false
          inputElement.addEventListener('change', (e) => {
            if (this.activeTeamName) {
              team.parameter[key] = e.target.checked
            }
          })
          label.appendChild(inputElement)
          break
        case 'string':
        default:
          inputElement = document.createElement('input')
          inputElement.type = 'text'
          inputElement.value =
            currentParams[key] !== undefined
              ? currentParams[key]
              : prop.default !== undefined
                ? prop.default
                : ''
          inputElement.addEventListener('input', (e) => {
            if (this.activeTeamName) {
              team.parameter[key] = e.target.value
            }
          })
          break
      }
      if (prop.type !== 'boolean') {
        wrapperDiv.appendChild(inputElement)
      }
      this.parameterEditorContainer.appendChild(wrapperDiv)
      if (currentParams[key] === undefined && prop.default !== undefined) {
        team.parameter[key] = prop.default
      }
    }
  }
  saveSettings() {
    if (this.activeTeamName && this.gameState.teams[this.activeTeamName]) {
      this.gameState.teams[this.activeTeamName].script =
        this.tankScriptEditor.value
      this.saveParameterInfo()
      this.logger.log(
        `Script and parameters for team ${this.activeTeamName} saved to game state.`,
      )
    }
    this.updateSettingsDisplay()
    this.saveGameStateToFile()
  }
  async saveGameStateToFile() {
    if (
      typeof window.$file !== 'undefined' &&
      typeof window.$file.write === 'function'
    ) {
      try {
        const jsonString = JSON.stringify(this.gameState.toJson(), null, 2)
        const encoder = new TextEncoder()
        const buffer = encoder.encode(jsonString)
        await window.$file.write(buffer)
        this.logger.log(
          this.localeService.get('menu_save_game') + ' successful.',
        )
      } catch (e) {
        this.logger.error(
          this.localeService.get('error_save_failed') + e.message,
        )
      }
    } else {
      this.logger.log('File write API not available. Cannot save to file.')
    }
  }
  async loadSettings() {
    await this.loadInitialState()
  }
  resetSettings() {
    this.gameState.generateDefault()
    this.gameEngine.gameState = this.gameState
    this.gameRenderer.gameState = this.gameState
    this.populateTeamSelect()
    this.setActiveTeam(Object.keys(this.gameState.teams)[0])
    this.logger.log('Game state reset to default.')
    this.updateSettingsDisplay()
  }

  handleKeyDown(e) {
    if (
      this.currentMode !== 'run' ||
      !this.userControlledTankId ||
      this.gameState.isGameOver
    ) {
      return
    }

    const preventScrollKeys = [
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ControlLeft',
      'ControlRight',
    ]
    if (preventScrollKeys.includes(e.code)) {
      e.preventDefault() // Prevent page scrolling with arrow keys/space
    }

    if (!this.heldKeys.has(e.code)) {
      this.heldKeys.add(e.code)
      this.processUserInput()
    }
  }

  handleKeyUp(e) {
    if (
      this.currentMode !== 'run' ||
      !this.userControlledTankId ||
      this.gameState.isGameOver
    ) {
      return
    }
    const preventScrollKeys = [
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ControlLeft',
      'ControlRight',
    ]
    if (preventScrollKeys.includes(e.code)) {
      e.preventDefault() // Prevent page scrolling with arrow keys/space
    }
    this.heldKeys.delete(e.code)
    this.processUserInput()
  }

  processUserInput() {
    this.userTankActions = []
    const tank = this.gameState.tanks.find(
      (t) => t.id === this.userControlledTankId,
    )
    if (!tank || !tank.isAlive) {
      this.releaseUserControl()
      return
    }

    // Prioritize actions: movement/stop, then turning, then shooting
    let actionAssigned = false

    // Movement/Stop
    if (this.heldKeys.has('ArrowUp') || this.heldKeys.has('KeyW')) {
      this.userTankActions.push({
        type: 'ACTION',
        tankId: tank.id,
        action: 'MOVE_FORWARD',
      })
      actionAssigned = true
    } else if (this.heldKeys.has('Space') || this.heldKeys.has('KeyS')) {
      // Added 'KeyS' for stop/reverse if applicable, otherwise just stop
      this.userTankActions.push({
        type: 'ACTION',
        tankId: tank.id,
        action: 'STOP',
      })
      actionAssigned = true
    }

    // Turning (can happen concurrently with movement/stop, but might be one action per tick)
    // If multiple turning keys are pressed, prioritize one or handle based on game logic
    let newDirection = tank.direction
    if (this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD')) {
      newDirection = (tank.direction + 45) % 360
      if (!actionAssigned) {
        // Only add turn if no movement/stop action was assigned, or if game allows multiple actions
        this.userTankActions.push({
          type: 'ACTION',
          tankId: tank.id,
          action: 'TURN',
          value: newDirection,
        })
        actionAssigned = true
      }
    } else if (this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA')) {
      newDirection = (tank.direction - 45 + 360) % 360
      if (!actionAssigned) {
        // Only add turn if no movement/stop action was assigned
        this.userTankActions.push({
          type: 'ACTION',
          tankId: tank.id,
          action: 'TURN',
          value: newDirection,
        })
        actionAssigned = true
      }
    }

    // Shooting (can also happen concurrently)
    if (this.heldKeys.has('ControlLeft') || this.heldKeys.has('ControlRight')) {
      this.userTankActions.push({
        type: 'ACTION',
        tankId: tank.id,
        action: 'SHOOT',
      })
      // Shooting can be combined with other actions, so don't set actionAssigned to true if you want to allow chained actions.
      // For simplicity, current logic sends only one action to gameEngine.processTankActions per tick from user.
    }
  }

  toggleUserControl(tankId) {
    if (this.userControlledTankId === tankId) {
      this.releaseUserControl()
    } else {
      if (this.userControlledTankId !== null) {
        this.releaseUserControl()
      }
      this.userControlledTankId = tankId
      this.heldKeys.clear()
      this.userTankActions = []
      this.logger.log(
        `User now controlling Tank ${tankId}. Use WASD/Arrows to move, Ctrl to shoot.`,
      )
    }
    this.updateSettingsDisplay()
    this.updateTouchControlsVisibility()
  }

  releaseUserControl() {
    if (this.userControlledTankId !== null) {
      this.logger.log(
        `User released control of Tank ${this.userControlledTankId}.`,
      )
      this.userControlledTankId = null
      this.heldKeys.clear()
      this.userTankActions = []
    }
    this.updateSettingsDisplay()
    this.updateTouchControlsVisibility()
  }

  updateTouchControlsVisibility() {
    // Check for coarse pointer (typical for touch screens) or small screen size
    const isTouchDeviceOrSmallScreen =
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      window.innerWidth <= 779

    if (this.touchControls) {
      if (this.userControlledTankId !== null && isTouchDeviceOrSmallScreen) {
        this.touchControls.classList.remove('hidden')
      } else {
        this.touchControls.classList.add('hidden')
      }
    }
  }

  switchCameraView(tankId) {
    if (this.cameraTankId === tankId) {
      this.cameraTankId = null
      this.logger.log(`Camera view reset.`)
    } else {
      this.cameraTankId = tankId
      this.logger.log(`Camera view focused on Tank ${tankId}.`)
    }
    this.updateSettingsDisplay()
  }

  updateSettingsDisplay() {
    this._updateCommonStatus(
      this.tankInfoEditorContainer.querySelector('.common-status-wrapper'),
    )
    this._updateTankInfoTablesInternal(
      this.tankInfoEditorContainer.querySelector('.tank-info-tables-wrapper'),
      true,
      this.editorTeamSections,
    )

    this._updateCommonStatus(
      this.tankInfoOverlayContainer.querySelector('.common-status-wrapper'),
    )
    this._updateTankInfoTablesInternal(
      this.tankInfoOverlayContainer.querySelector('.tank-info-tables-wrapper'),
      false,
      this.overlayTeamSections,
    )
  }

  _updateCommonStatus(wrapperElement) {
    let statusParagraph = wrapperElement.querySelector(
      '.common-status-paragraph',
    )
    if (!statusParagraph) {
      statusParagraph = document.createElement('p')
      statusParagraph.className = 'common-status-paragraph'
      wrapperElement.appendChild(statusParagraph)
    }
    let commonStatusText = `<strong>${this.localeService.get('status_game_over')}:</strong> ${this.gameState.isGameOver ? 'Yes' : 'No'}`
    if (this.gameState.isGameOver && this.gameState.winnerTeam) {
      commonStatusText += `<br><strong>${this.localeService.get('status_winner_team')}:</strong> ${this.gameState.winnerTeam}`
    }
    statusParagraph.innerHTML = commonStatusText
  }

  _updateTankInfoTablesInternal(
    wrapperElement,
    isEditorPanel,
    teamSectionsMap,
  ) {
    const sortedTeamNames = Object.keys(this.gameState.teams).sort()
    const processedTeamNames = new Set()

    for (const teamName of sortedTeamNames) {
      processedTeamNames.add(teamName)
      let teamSection = teamSectionsMap.get(teamName)
      let teamTanks = this.gameState.tanks
        .filter((t) => t.teamName === teamName)
        .sort((a, b) => a.id - b.id)

      if (teamTanks.length === 0) {
        if (teamSection) {
          teamSection.h3.remove()
          teamSection.table.remove()
          teamSectionsMap.delete(teamName)
        }
        continue
      }

      if (!teamSection) {
        const h3 = document.createElement('h3')
        h3.textContent = `${this.localeService.get('status_team')}: ${teamName}`

        const table = document.createElement('table')
        table.className = 'tank-info-table'
        table.innerHTML = `
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>${this.localeService.get('status_health')}</th>
                        <th>${this.localeService.get('status_oil')}</th>
                        <th>${this.localeService.get('status_bombs')}</th>
                        <th>${this.localeService.get('status_position')}</th>
                        <th>${this.localeService.get('status_direction')}</th>
                        ${isEditorPanel ? '' : `<th>${this.localeService.get('status_actions')}</th>`}
                    </tr>
                </thead>
                <tbody></tbody>
            `
        wrapperElement.appendChild(h3)
        wrapperElement.appendChild(table)

        teamSection = {
          h3,
          table,
          tbody: table.querySelector('tbody'),
          rows: new Map(), // Map<tankId, trElement>
        }
        teamSectionsMap.set(teamName, teamSection)

        // Attach event listeners using delegation for buttons in run mode
        if (!isEditorPanel) {
          teamSection.tbody.addEventListener('click', (event) => {
            const target = event.target
            if (target.classList.contains('take-control-btn')) {
              const tankId = parseInt(target.getAttribute('data-tank-id'))
              this.toggleUserControl(tankId)
            } else if (target.classList.contains('switch-view-btn')) {
              const tankId = parseInt(target.getAttribute('data-tank-id'))
              this.switchCameraView(tankId)
            }
          })
        }
      }

      const processedTankIdsForTeam = new Set()
      for (const tank of teamTanks) {
        processedTankIdsForTeam.add(tank.id)
        let row = teamSection.rows.get(tank.id)
        const dirText = this.localeService.get(
          `direction_${Object.keys(DIRECTION).find((key) => DIRECTION[key] === tank.direction)}`,
          { default: this.localeService.get('status_unknown_direction') },
        )
        if (row) {
          row.children[1].textContent = tank.health
          row.children[2].textContent = tank.oil
          row.children[3].textContent = tank.bombs
          row.children[4].textContent = `(${tank.x}, ${tank.y})`
          row.children[5].textContent = dirText
        } else {
          row = document.createElement('tr')
          row.setAttribute('data-tank-id', tank.id)
          teamSection.tbody.appendChild(row)
          teamSection.rows.set(tank.id, row)
          let actionsCellHtml = ''
          if (!isEditorPanel) {
            const takeControlText =
              this.userControlledTankId === tank.id
                ? this.localeService.get('release_control')
                : this.localeService.get('take_control')
            const switchViewText =
              this.cameraTankId === tank.id
                ? this.localeService.get('unview_tank')
                : this.localeService.get('view_tank')
            const takeControlDisabled =
              !tank.isAlive ||
              (this.userControlledTankId !== null &&
                this.userControlledTankId !== tank.id) ||
              !this.gameEngine.running
            const switchViewDisabled = !tank.isAlive || !this.gameEngine.running

            actionsCellHtml = `
                    <td class="tank-actions">
                        <button class="take-control-btn" data-tank-id="${tank.id}" ${takeControlDisabled ? 'disabled' : ''}>${takeControlText}</button>
                        <button class="switch-view-btn" data-tank-id="${tank.id}" ${switchViewDisabled ? 'disabled' : ''}>${switchViewText}</button>
                    </td>
                `
          }

          row.innerHTML = `
                <td>${tank.id}</td>
                <td>${tank.health}</td>
                <td>${tank.oil}</td>
                <td>${tank.bombs}</td>
                <td>(${tank.x}, ${tank.y})</td>
                <td>${dirText}</td>
                ${actionsCellHtml}
            `
        }

        const statusClass = tank.isAlive ? '' : 'destroyed'
        row.className = statusClass

        if (
          this.userControlledTankId === tank.id ||
          this.cameraTankId === tank.id
        ) {
          row.style.backgroundColor = 'rgba(255, 255, 0, 0.1)'
        } else {
          row.style.backgroundColor = ''
        }
      }

      // Remove rows for tanks that no longer exist for this team
      Array.from(teamSection.rows.keys()).forEach((tankId) => {
        if (!processedTankIdsForTeam.has(tankId)) {
          teamSection.rows.get(tankId).remove()
          teamSection.rows.delete(tankId)
        }
      })
    }

    // Remove entire team sections (h3 and table) for teams that no longer exist
    Array.from(teamSectionsMap.keys()).forEach((teamName) => {
      if (!processedTeamNames.has(teamName)) {
        const teamSection = teamSectionsMap.get(teamName)
        teamSection.h3.remove()
        teamSection.table.remove()
        teamSectionsMap.delete(teamName)
      }
    })
  }

  setMode(mode) {
    if (this.gameEngine.running && mode === 'edit') {
      this.stopGame()
    }
    this.currentMode = mode
    this.updateUIForMode()
  }
  updateUIForMode() {
    const editorPanel = document.getElementById('editor-mode-panel')
    const runPanel = document.getElementById('run-mode-panel')
    const editBtn = document.getElementById('edit-mode-btn')
    const runBtn = document.getElementById('run-mode-btn')
    const editBtnRun = document.getElementById('edit-mode-btn-run')
    const runBtnRun = document.getElementById('run-mode-btn-run')
    if (this.currentMode === 'edit') {
      editorPanel.classList.remove('hidden')
      runPanel.classList.add('hidden')
      editBtn.classList.add('active')
      runBtn.classList.remove('active')
      editBtnRun.classList.remove('active')
      runBtnRun.classList.remove('active')
      this.gameRenderer.stopRendering()
      this.hideInfoOverlay()
      this.updateSettingsDisplay()
      this.updateTouchControlsVisibility()
    } else {
      editorPanel.classList.add('hidden')
      runPanel.classList.remove('hidden')
      editBtn.classList.remove('active')
      runBtn.classList.remove('active')
      editBtnRun.classList.remove('active')
      runBtnRun.classList.add('active')
      this.gameRenderer.startRendering()
      this.showInfoOverlay()
      this.updateSettingsDisplay()
      this.updateTouchControlsVisibility()
    }
  }
  toggleInfoOverlay() {
    this.setInfoOverlay(!this.runInfoOverlay.classList.contains('visible'))
  }
  showInfoOverlay() {
    this.setInfoOverlay(true)
  }
  hideInfoOverlay() {
    this.setInfoOverlay(false)
  }
  setInfoOverlay(visible) {
    if (visible) {
      document.getElementById('toggle-info-overlay-btn').classList.add('active')
      this.runInfoOverlay.classList.add('visible')
    } else {
      document
        .getElementById('toggle-info-overlay-btn')
        .classList.remove('active')
      this.runInfoOverlay.classList.remove('visible')
    }
  }
  startGame() {
    if (this.activeTeamName && this.gameState.teams[this.activeTeamName]) {
      this.gameState.teams[this.activeTeamName].script =
        this.tankScriptEditor.value
      this.saveParameterInfo()
    }
    this.gameEngine.start()
    document.getElementById('start-game-btn').disabled = true
    document.getElementById('stop-game-btn').disabled = false
    this.logger.log(this.localeService.get('status_game_running'))
    // this.hideInfoOverlay()
    this.updateTouchControlsVisibility()
  }
  stopGame() {
    this.gameEngine.stop()
    document.getElementById('start-game-btn').disabled = false
    document.getElementById('stop-game-btn').disabled = true
    // this.showInfoOverlay()
    this.releaseUserControl()
    this.updateTouchControlsVisibility()
  }
}
window.appManager = null
document.addEventListener('DOMContentLoaded', () => {
  const logOutputEditor = document.getElementById('log-output-editor')
  const logOutputTitleEditor = document.getElementById(
    'log-output-title-editor',
  )
  if (logOutputEditor && logOutputTitleEditor) {
    logOutputTitleEditor.textContent = '初始化日志...'
  }
  window.appManager = new AppManager()
  setInterval(() => {
    if (window.appManager && window.appManager.currentMode === 'run') {
      window.appManager.updateSettingsDisplay()
    }
  }, 500)
  window.appManager.localeService.updateElements()
})
