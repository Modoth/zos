if (typeof window.$file === 'undefined') {
  console.warn('Running in a standard browser. Using mock environment APIs.')
  window.$file = {
    _content: null,
    path: async () => {
      const i = document.createElement('input')
      i.type = 'file'
      i.accept = '.w3g'
      return new Promise((r) => {
        i.onchange = (e) => {
          const f = e.target.files[0]
          if (f) {
            const rd = new FileReader()
            rd.onload = (e) => {
              this._content = e.target.result
              r(f.name)
            }
            rd.readAsArrayBuffer(f)
          } else {
            r(null)
          }
        }
        i.click()
      })
    },
    read: async () => {
      if (!this._content) await this.path()
      return this._content
    },
    write: async (b) => alert('File saving not supported.'),
  }
  window.$registerMenus = (...m) =>
    console.log('Mock $registerMenus called with:', m)
}

import {
  COST_DATA,
  GOLD_PER_SECOND_PER_WORKER,
  WOOD_PER_SECOND_PER_WORKER,
} from './gamedata.js'

import LANG_STRINGS from './lang_strings.js'

import ID_DATA from './id_data.js'

const AppViewModel = {
  state: {
    language: 'zh',
    isLoading: false,
    error: null,
    replayData: null,
    filePath: null,
    isPlaying: false,
    currentTimeMs: 0,
    playbackInterval: null,
    playbackSpeed: 1,
    speedLevels: [1, 10, 60],
    lastTimelineIndex: -1,
    masterEventLog: [],
    chartDataLog: [],
    simulatedGameState: { players: {} },
    playerStartLocations: {},
    subtitleTimeout: null,
    chartInstance: null,
  },
  elements: {},

  init() {
    this.elements = {
      topHeader: document.getElementById('topHeader'),
      infoPanel: document.getElementById('infoPanel'),
      infoPlaceholder: document.getElementById('infoPlaceholder'),
      replayViewer: document.getElementById('replayViewer'),
      replayCanvas: document.getElementById('replayCanvas'),
      timelineLog: document.getElementById('timelineLog'),
      loadingOverlay: document.getElementById('loadingOverlay'),
      errorOverlay: document.getElementById('errorOverlay'),
      errorMessage: document.getElementById('errorMessage'),
      playPauseButton: document.getElementById('playPauseButton'),
      timeScrubber: document.getElementById('timeScrubber'),
      timeDisplay: document.getElementById('timeDisplay'),
      minimapSubtitle: document.getElementById('minimapSubtitle'),
      speedButton: document.getElementById('speedButton'),
      resourceOverlay: document.getElementById('resourceOverlay'),
      statsChartCanvas: document.getElementById('statsChartCanvas'),
    }
    this.elements.playPauseButton.onclick = () => this.togglePlay()
    this.elements.timeScrubber.oninput = (e) =>
      this.scrubTo(parseInt(e.target.value, 10))
    this.elements.speedButton.onclick = () => this.cycleSpeed()

    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && this.state.replayData) {
        e.preventDefault()
        this.togglePlay()
      }
    })

    this.registerMenus()
    this.updateView()
    this.openFile()
  },

  updateView() {
    const lang = this.state.language
    document.querySelectorAll('[data-lang-key]').forEach((el) => {
      el.textContent =
        LANG_STRINGS[lang][el.dataset.langKey] || el.dataset.langKey
    })
    document.title = LANG_STRINGS[lang].title
    this.elements.loadingOverlay.classList.toggle(
      'hidden',
      !this.state.isLoading,
    )
    this.elements.errorOverlay.classList.toggle('hidden', !this.state.error)
    if (this.state.error)
      this.elements.errorMessage.textContent = this.state.error

    const hasReplay = !!this.state.replayData
    if (hasReplay) {
      this.updateGameState()
      this.renderInfoPanel()
      this.updateResourceDisplay()
      this.updateChart()

      this.elements.topHeader.innerText = this.state.replayData.gamename
      this.elements.timeScrubber.max = this.state.replayData.duration
      this.elements.timeScrubber.value = this.state.currentTimeMs
      const total = this.formatTime(this.state.replayData.duration)
      const current = this.formatTime(this.state.currentTimeMs)
      this.elements.timeDisplay.textContent = `${current} / ${total}`
    } else {
      this.elements.timeDisplay.textContent = '00:00:00 / 00:00:00'
      this.elements.resourceOverlay.innerHTML = ''
      this.elements.infoPanel.innerHTML = ''
      this.elements.infoPanel.appendChild(this.elements.infoPlaceholder)
      this.elements.infoPlaceholder.classList.remove('hidden')
    }

    this.elements.playPauseButton.disabled = !hasReplay
    this.elements.speedButton.disabled = !hasReplay
    this.elements.playPauseButton.textContent = this.state.isPlaying
      ? '❚❚'
      : '▶'
    this.elements.timeScrubber.disabled = !hasReplay

    this.drawFrame()
  },

  renderInfoPanel() {
    if (!this.state.replayData) return

    this.elements.infoPlaceholder.classList.add('hidden')
    const data = this.state.replayData
    const i18n = LANG_STRINGS[this.state.language]

    // Store open states before clearing
    const openDetails = {}
    this.elements.infoPanel.querySelectorAll('details').forEach((d) => {
      if (d.open) openDetails[d.id] = true
    })

    const fragment = document.createDocumentFragment()

    const createSection = (k) => {
      const s = document.createElement('div')
      s.className = 'info-section'
      const h = document.createElement('h3')
      h.dataset.langKey = k
      h.textContent = i18n[k] || k
      s.appendChild(h)
      return s
    }
    const createInfoItem = (k, v) => {
      const i = document.createElement('div')
      i.className = 'info-item'
      const s1 = document.createElement('span')
      s1.className = 'key'
      s1.dataset.langKey = k
      s1.textContent = i18n[k] || k
      const s2 = document.createElement('span')
      s2.textContent = v
      i.appendChild(s1)
      i.appendChild(s2)
      return i
    }

    const replaySect = createSection('replay_info')
    replaySect.appendChild(createInfoItem('game_name', data.gamename))
    replaySect.appendChild(createInfoItem('type', data.type))
    replaySect.appendChild(createInfoItem('matchup', data.matchup))
    replaySect.appendChild(
      createInfoItem('duration', this.formatTime(data.duration)),
    )
    fragment.appendChild(replaySect)

    const playersSect = createSection('players')
    data.players.forEach((p) => {
      const playerElement = this.createPlayerElement(p, data.winningTeamId)
      // Restore open state
      if (openDetails[playerElement.id]) {
        playerElement.open = true
      }
      playersSect.appendChild(playerElement)
    })
    fragment.appendChild(playersSect)

    this.elements.infoPanel.innerHTML = ''
    this.elements.infoPanel.appendChild(fragment)
  },

  createPlayerElement(player, winningTeamId) {
    const i18n = LANG_STRINGS[this.state.language]
    const d = document.createElement('details')
    d.id = `player-details-toggle-${player.id}` // Assign ID for state tracking
    const s = document.createElement('summary')
    const w = winningTeamId === player.teamid
    s.innerHTML = `<div class="player-color-dot" style="background-color: ${player.color};"></div><div class="player-details"><span class="player-name">${player.name}${w ? ' 🏆' : ''}</span><span class="player-sub-details">${i18n.race}: ${player.raceDetected || 'N/A'} | ${i18n.apm}: ${player.apm}</span></div>`
    const c = document.createElement('div')
    c.className = 'player-item-details'

    const playerState = this.state.simulatedGameState.players[player.id]

    const createList = (titleKey, summaryData) => {
      if (!summaryData) return ''
      const items = Object.entries(summaryData)
        .map(([id, count]) =>
          count > 0 ? `<li>${this.getNameFromId(id)}: ${count}</li>` : '',
        )
        .filter(Boolean)
        .join('')
      return items
        ? `<h4 data-lang-key="${titleKey}">${i18n[titleKey]}</h4><ul>${items}</ul>`
        : ''
    }

    if (playerState && playerState.summaries) {
      c.innerHTML =
        createList('units', playerState.summaries.units) +
        createList('buildings', playerState.summaries.buildings) +
        createList('upgrades', playerState.summaries.upgrades) +
        createList('items', playerState.summaries.items)
    }

    d.appendChild(s)
    d.appendChild(c)
    return d
  },

  // MODIFIED: Subtitle logic to use rich text
  showSubtitle(text) {
    if (!this.elements.minimapSubtitle) return
    clearTimeout(this.state.subtitleTimeout)
    this.elements.minimapSubtitle.innerHTML = text
    this.elements.minimapSubtitle.classList.add('visible')
    this.state.subtitleTimeout = setTimeout(() => {
      this.elements.minimapSubtitle.classList.remove('visible')
    }, 4000)
  },

  updateResourceDisplay() {
    if (
      !this.state.replayData ||
      !this.elements.resourceOverlay ||
      !this.state.simulatedGameState.players
    )
      return

    this.state.replayData.players.forEach((player) => {
      const playerState = this.state.simulatedGameState.players[player.id]
      if (!playerState || !playerState.resources) return

      let panel = this.elements.resourceOverlay.querySelector(
        `#res-panel-${player.id}`,
      )
      if (!panel) {
        panel = document.createElement('div')
        panel.id = `res-panel-${player.id}`
        panel.className = 'player-resource-panel'
        this.elements.resourceOverlay.appendChild(panel)
      }

      const { gold, wood } = playerState.resources
      const { gold: goldWorkers, wood: woodWorkers } = playerState.workers
      const supply = playerState.supply
      const totalWorkers = goldWorkers + woodWorkers

      panel.innerHTML = `
                    <div class="player-color-dot" style="background-color: ${player.color};"></div>
                    <div class="resource-display">
                        <svg class="resource-icon" viewBox="0 0 24 24"><path fill="var(--gold-color)" d="M12,2C12,2,11,6,8,6S4,2,4,2H2V11A10,10,0,0,0,12,21,10,10,0,0,0,22,11V2H20C20,2,16,6,12,6Z"></path></svg>
                        <span class="resource-value gold-value">${Math.floor(gold)}</span>
                    </div>
                    <div class="resource-display">
                        <svg class="resource-icon" viewBox="0 0 24 24"><path fill="var(--wood-color)" d="M11.3,16.7L13.1,14.9L14.9,13.1L11.3,9.5L7.7,13.1L9.5,14.9L7.7,16.7L4.8,13.8L4.1,14.5L5.5,15.9L4.1,17.3L3.4,16.6L2,18.1L2.7,18.8L1.3,20.2L2,20.9L3.4,19.5L4.8,20.9L5.5,20.2L6.9,21.6L7.6,20.9L11.3,17.1C11.1,16.9 11.2,16.8 11.3,16.7M12.7,2.8L14.9,5.1L12.7,7.2L10.6,5.1L12.7,2.8M18.3,7.7L16.6,6L14.4,8.1L12.7,6.5L11.1,8.1L8.8,5.8L7.1,7.5L8.8,9.2L7.1,10.9L8.8,12.6L10.6,10.9L12.2,12.5L10.6,14.2L12,15.6L17.6,10L18.3,9.2C18.3,9.2 18.3,7.7 18.3,7.7Z"></path></svg>
                        <span class="resource-value wood-value">${Math.floor(wood)}</span>
                    </div>
                     <div class="resource-display"><span class="resource-value">S: ${supply}</span></div>
                     <div class="resource-display"><span class="resource-value">W: ${totalWorkers}</span></div>
                `
    })
  },

  drawFrame() {
    if (
      !this.elements.replayCanvas ||
      !this.elements.replayViewer ||
      !this.state.replayData
    )
      return

    const canvas = this.elements.replayCanvas
    const ctx = canvas.getContext('2d')
    const { map } = this.state.replayData

    const effectiveHeight = canvas.clientHeight * 0.7 // Draw on top 70% to not overlap chart

    canvas.width = this.elements.replayViewer.clientWidth
    canvas.height = this.elements.replayViewer.clientHeight

    ctx.clearRect(0, 0, canvas.width, canvas.height) // Clear entire canvas

    if (!map.width || !map.height) {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, canvas.width, effectiveHeight)
      ctx.fillStyle = 'white'
      ctx.textAlign = 'center'
      ctx.fillText(
        'Map data for simulation missing from replay.',
        canvas.width / 2,
        effectiveHeight / 2,
      )
      return
    }

    const scale = Math.min(
      canvas.width / map.width,
      effectiveHeight / map.height,
    )
    const drawWidth = map.width * scale
    const drawHeight = map.height * scale
    const offsetX = (canvas.width - drawWidth) / 2
    const offsetY = (effectiveHeight - drawHeight) / 2

    ctx.fillStyle = '#000' // Black background for the map area
    ctx.fillRect(offsetX, offsetY, drawWidth, drawHeight)

    const gameState = this.state.simulatedGameState
    if (!gameState.players) return

    for (const playerId in gameState.players) {
      const playerState = gameState.players[playerId]
      const playerInfo = this.state.replayData.players.find(
        (p) => p.id === parseInt(playerId),
      )
      if (!playerInfo) continue

      ctx.fillStyle = playerInfo.color

      playerState.buildings.forEach((building) => {
        const x = offsetX + (building.x - map.left) * scale
        const y = offsetY + (map.height - (building.y - map.bottom)) * scale
        ctx.fillRect(x - 4, y - 4, 8, 8)
      })
      playerState.units.forEach((unit) => {
        const x =
          offsetX + (unit.x - map.left + (Math.random() - 0.5) * 20) * scale
        const y =
          offsetY +
          (map.height - (unit.y - map.bottom) + (Math.random() - 0.5) * 20) *
            scale
        ctx.beginPath()
        ctx.arc(x, y, 3, 0, 2 * Math.PI)
        ctx.fill()
      })
    }
  },

  renderTimeline(isScrubbing = false) {
    if (!this.elements.timelineLog) return
    if (isScrubbing) {
      this.elements.timelineLog.innerHTML = ''
      this.state.lastTimelineIndex = -1
    }
    const currentTime = this.state.currentTimeMs
    let newItems = false
    for (
      let i = this.state.lastTimelineIndex + 1;
      i < this.state.masterEventLog.length;
      i++
    ) {
      const event = this.state.masterEventLog[i]
      if (event.time <= currentTime) {
        const entry = document.createElement('div')
        // MODIFIED: Removed specific type classes to unify timeline style
        entry.className = `timeline-entry`
        entry.innerHTML = `<span class="time">${this.formatTime(event.time)}</span> ${event.text}`
        this.elements.timelineLog.appendChild(entry)
        this.state.lastTimelineIndex = i
        newItems = true
        // MODIFIED: Pass rich text to subtitle
        if (event.type !== 'chat') this.showSubtitle(event.text)
      } else {
        break
      }
    }
    if (newItems && !isScrubbing)
      this.elements.timelineLog.scrollTop =
        this.elements.timelineLog.scrollHeight
  },

  _processReplayForSimulation(data) {
    const events = []
    const allSimEvents = []
    const i18n = LANG_STRINGS[this.state.language]
    this.state.playerStartLocations = {}

    if (data.map.startLocations)
      data.players.forEach((p, i) => {
        if (data.map.startLocations[i])
          this.state.playerStartLocations[p.id] = data.map.startLocations[i]
      })

    const addSimEvent = (e) => {
      const cost = COST_DATA[e.id] || { gold: 0, wood: 0, supply: 0 }
      allSimEvents.push({
        time: e.ms,
        type: 'spend',
        playerId: e.playerId,
        id: e.id,
        gold: cost.gold,
        wood: cost.wood,
        supply: cost.supply || 0,
      })
    }

    data.players.forEach((player) => {
      const playerName = `<strong style="color:${player.color};">${player.name}</strong>`
      const startLoc = this.state.playerStartLocations[player.id] || {
        x: 0,
        y: 0,
      }
      const createEvent = (type, item) => {
        const base = {
          time: item.ms,
          type,
          playerId: player.id,
          id: item.id,
          x: startLoc.x,
          y: startLoc.y,
        }
        let text = ''
        if (type === 'building')
          text = i18n.timeline_building_event
            .replace('{PLAYER_NAME}', playerName)
            .replace('{BUILDING_NAME}', this.getNameFromId(item.id))
        else if (type === 'unit')
          text = i18n.timeline_unit_event
            .replace('{PLAYER_NAME}', playerName)
            .replace('{UNIT_NAME}', this.getNameFromId(item.id))
        else if (type === 'item')
          text = i18n.timeline_item_event
            .replace('{PLAYER_NAME}', playerName)
            .replace('{ITEM_NAME}', this.getNameFromId(item.id))
        else if (type === 'upgrade')
          text = i18n.timeline_upgrade_event
            .replace('{PLAYER_NAME}', playerName)
            .replace('{UPGRADE_NAME}', this.getNameFromId(item.id))
        events.push({ ...base, text })
        if (type !== 'hero') addSimEvent({ ...item, playerId: player.id })
      }

      player.buildings?.order.forEach((b) => createEvent('building', b))
      player.units?.order.forEach((u) => createEvent('unit', u))
      player.items?.order.forEach((i) => createEvent('item', i))
      player.upgrades?.order.forEach((up) => createEvent('upgrade', up))

      player.heroes?.forEach((h) =>
        h.abilityOrder?.forEach((a) => {
          events.push({
            time: a.time,
            type: 'hero',
            playerId: player.id,
            id: h.id,
            text: i18n.timeline_hero_event
              .replace('{PLAYER_NAME}', playerName)
              .replace('{HERO_NAME}', this.getNameFromId(h.id))
              .replace('{ABILITY_NAME}', this.getNameFromId(a.value)),
          })
        }),
      )
    })
    data.chat?.forEach((c) =>
      events.push({
        time: c.timeMS,
        type: 'chat',
        text: `<strong>${c.playerName}</strong>: ${c.message}`,
      }),
    )

    events.sort((a, b) => a.time - b.time)
    allSimEvents.sort((a, b) => a.time - b.time)
    this.state.masterEventLog = events

    const chartDataLog = []
    const playerStates = {}
    data.players.forEach((p) => {
      playerStates[p.id] = {
        resources: { gold: 500, wood: 150 },
        workers: { gold: 5, wood: 0 },
        supply: 0,
        armyValue: 0,
      }
    })

    let lastTime = 0
    chartDataLog.push({
      time: 0,
      players: JSON.parse(JSON.stringify(playerStates)),
    })

    allSimEvents.forEach((event) => {
      const deltaTime = (event.time - lastTime) / 1000
      if (deltaTime > 0.01) {
        for (const pid in playerStates) {
          const pState = playerStates[pid]
          pState.resources.gold +=
            pState.workers.gold * GOLD_PER_SECOND_PER_WORKER * deltaTime
          pState.resources.wood +=
            pState.workers.wood * WOOD_PER_SECOND_PER_WORKER * deltaTime
        }
      }

      const pState = playerStates[event.playerId]
      if (pState) {
        pState.resources.gold -= event.gold
        pState.resources.wood -= event.wood
        pState.supply += event.supply
        pState.armyValue += event.gold + event.wood

        const workerId = event.id
        if (['hpea', 'opeo', 'ewsp', 'uaco', 'ugho'].includes(workerId)) {
          if (workerId === 'uaco') pState.workers.gold++
          else if (workerId === 'ugho') pState.workers.wood++
          else {
            if (pState.workers.gold < 5) pState.workers.gold++
            else pState.workers.wood++
          }
        }
      }

      chartDataLog.push({
        time: event.time,
        players: JSON.parse(JSON.stringify(playerStates)),
      })
      lastTime = event.time
    })
    this.state.chartDataLog = chartDataLog
  },

  updateGameState() {
    if (!this.state.replayData) return
    const currentTime = this.state.currentTimeMs

    let currentIndex = this.state.chartDataLog.findIndex(
      (log) => log.time > currentTime,
    )
    if (currentIndex === -1) currentIndex = this.state.chartDataLog.length
    if (currentIndex < 1) currentIndex = 1

    const baseStateLog = this.state.chartDataLog[currentIndex - 1]
    const finalState = JSON.parse(JSON.stringify(baseStateLog.players))
    const deltaTime = (currentTime - baseStateLog.time) / 1000
    if (deltaTime > 0) {
      for (const playerId in finalState) {
        const player = finalState[playerId]
        player.resources.gold +=
          player.workers.gold * GOLD_PER_SECOND_PER_WORKER * deltaTime
        player.resources.wood +=
          player.workers.wood * WOOD_PER_SECOND_PER_WORKER * deltaTime
      }
    }
    this.state.simulatedGameState = { players: finalState }

    for (const playerId in this.state.simulatedGameState.players) {
      const playerState = this.state.simulatedGameState.players[playerId]
      playerState.units = []
      playerState.buildings = []
      playerState.summaries = {
        units: {},
        buildings: {},
        upgrades: {},
        items: {},
      }
    }

    for (const event of this.state.masterEventLog) {
      if (event.time > currentTime) break
      const playerState = this.state.simulatedGameState.players[event.playerId]
      if (!playerState) continue

      const summaryMap = {
        unit: 'units',
        building: 'buildings',
        upgrade: 'upgrades',
        item: 'items',
      }
      const summaryType = summaryMap[event.type]
      if (summaryType && event.id) {
        const summary = playerState.summaries[summaryType]
        summary[event.id] = (summary[event.id] || 0) + 1
      }

      if (event.x !== undefined && event.y !== undefined) {
        if (event.type === 'building')
          playerState.buildings.push({ id: event.id, x: event.x, y: event.y })
        else if (event.type === 'unit')
          playerState.units.push({ id: event.id, x: event.x, y: event.y })
      }
    }
  },

  async openFile() {
    this.state.isLoading = true
    this.state.error = null
    this.state.replayData = null
    this.resetPlayback()
    this.updateView()

    try {
      const path = await $file.path()
      if (!path) {
        this.state.isLoading = false
        this.updateView()
        return
      }
      this.state.filePath = path
      const fileContent = await $file.read()
      const response = await fetch('/api/w3gparse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: fileContent,
      })
      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(
          `Server responded with ${response.status}: ${errorText}`,
        )
      }

      this.state.replayData = await response.json()
      this._processReplayForSimulation(this.state.replayData)
      this.resetPlayback() // Reset time to 0
      this.initChart()
      this.updateView()
      this.renderTimeline(true)
    } catch (err) {
      console.error('File or Parsing Error:', err)
      this.state.error =
        err.message || 'Could not read or parse the selected file.'
    } finally {
      this.state.isLoading = false
      this.updateView()
    }
  },

  initChart() {
    if (this.state.chartInstance) this.state.chartInstance.destroy()
    const ctx = this.elements.statsChartCanvas.getContext('2d')
    this.state.chartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: this.state.replayData.players.map((p) => ({
          label: p.name,
          data: [],
          borderColor: p.color,
          backgroundColor: `${p.color}33`,
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0.1,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          title: {
            display: true,
            text: 'Army Value',
            color: 'var(--tft-text-light)',
            font: { size: 12 },
          },
          legend: {
            labels: {
              color: 'var(--tft-text-light)',
              font: { size: 10 },
              boxWidth: 10,
              padding: 10,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: 'var(--tft-text-dim)', font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.1)' },
          },
          y: {
            beginAtZero: true,
            ticks: { color: 'var(--tft-text-dim)', font: { size: 10 } },
            grid: { color: 'rgba(255, 255, 255, 0.15)' },
          },
        },
      },
    })
  },

  updateChart() {
    if (!this.state.chartInstance || !this.state.replayData) return

    const upToTime = this.state.currentTimeMs
    const dataSlice = this.state.chartDataLog.filter((d) => d.time <= upToTime)

    const maxPoints = 200
    let dataToShow = dataSlice
    if (dataSlice.length > maxPoints) {
      dataToShow = []
      const step = Math.ceil(dataSlice.length / maxPoints)
      for (let i = 0; i < dataSlice.length; i += step)
        dataToShow.push(dataSlice[i])
      if (dataToShow[dataToShow.length - 1] !== dataSlice[dataSlice.length - 1])
        dataToShow.push(dataSlice[dataSlice.length - 1])
    }

    this.state.chartInstance.data.labels = dataToShow.map((d) =>
      this.formatTime(d.time),
    )
    this.state.replayData.players.forEach((player, index) => {
      this.state.chartInstance.data.datasets[index].data = dataToShow.map(
        (d) => d.players[player.id]?.armyValue || 0,
      )
    })
    this.state.chartInstance.update('none')
  },

  togglePlay() {
    if (!this.state.replayData) return
    if (this.state.isPlaying) this.pause()
    else this.play()
  },
  play() {
    if (this.state.currentTimeMs >= this.state.replayData.duration)
      this.scrubTo(0)
    this.state.isPlaying = true
    const intervalDelay = 100 / this.state.playbackSpeed
    this.state.playbackInterval = setInterval(() => {
      this.state.currentTimeMs += 100
      if (this.state.currentTimeMs >= this.state.replayData.duration) {
        this.state.currentTimeMs = this.state.replayData.duration
        this.pause()
      }
      this.updateView()
      this.renderTimeline()
    }, intervalDelay)
    this.updateView()
  },
  pause() {
    this.state.isPlaying = false
    if (this.state.playbackInterval) clearInterval(this.state.playbackInterval)
    this.updateView()
  },
  scrubTo(timeMs) {
    if (!this.state.replayData) return
    this.state.currentTimeMs = timeMs
    const wasPlaying = this.state.isPlaying
    if (wasPlaying) this.pause()
    this.updateView()
    this.renderTimeline(true)
    if (wasPlaying) this.play()
  },
  resetPlayback() {
    this.pause()
    this.state.currentTimeMs = 0
    this.state.lastTimelineIndex = -1
    this.state.simulatedGameState = { players: {} }
    if (this.elements.timelineLog) this.elements.timelineLog.innerHTML = ''
    if (this.elements.resourceOverlay)
      this.elements.resourceOverlay.innerHTML = ''
    if (this.state.chartInstance) {
      debugger
      this.state.chartInstance.destroy()
      this.state.chartInstance = null
    }
  },
  cycleSpeed() {
    if (!this.state.replayData) return
    const currentIndex = this.state.speedLevels.indexOf(
      this.state.playbackSpeed,
    )
    this.state.playbackSpeed =
      this.state.speedLevels[(currentIndex + 1) % this.state.speedLevels.length]
    this.elements.speedButton.textContent = `${this.state.playbackSpeed}x`
    if (this.state.isPlaying) {
      this.pause()
      this.play()
    }
  },
  formatTime(ms) {
    if (typeof ms !== 'number' || isNaN(ms)) return '00:00:00'
    const s = Math.floor(ms / 1000)
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
      .map((v) => v.toString().padStart(2, '0'))
      .join(':')
  },
  setLanguage(lang) {
    this.state.language = lang
    if (this.state.replayData) {
      this._processReplayForSimulation(this.state.replayData)
      const wasPlaying = this.state.isPlaying
      if (wasPlaying) this.pause()
      this.renderTimeline(true)
      if (wasPlaying) this.play()
    }
    this.updateView()
    this.registerMenus()
  },
  registerMenus() {
    const i18n = LANG_STRINGS[this.state.language]
    $registerMenus(
      {
        id: 'lang-en',
        name: i18n.menu_switch_to_en,
        execute: () => this.setLanguage('en'),
      },
      {
        id: 'lang-zh',
        name: i18n.menu_switch_to_zh,
        execute: () => this.setLanguage('zh'),
      },
    )
  },
  getNameFromId(id) {
    if (typeof id !== 'string' || !id) return id
    return (ID_DATA[this.state.language] || ID_DATA.en)[id] || id
  },
}
document.addEventListener('DOMContentLoaded', () => {
  // $window?.toggleFullscreen?.({bg:`#121218 url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1MCIgaGVpZ2h0PSI1MCI+CjxyZWN0IHdpZHRoPSI1MCIgaGVpZ2h0PSI1MCIgZmlsbD0iIzEyMTIxOCI+PC9yZWN0Pgo8Y2lyY2xlIGN4PSIxMCIgY3k9IjEwIiByPSIxIiBmaWxsPSJyZ2JhKDAsMCwwLDAuMSkiPjwvY2lyY2xlPgo8Y2lyY2xlIGN4PSIyNSIgY3k9IjI1IiByPSIxIiBmaWxsPSJyZ2JhKDAsMCwwLDAuMDUpIj48L2NpcmNsZT4KPGNpcmNsZSBjeD0iNDAiIGN5PSI0MCIgcj0iMSIgZmlsbD0icmdiYSgwLDAsMCwwLjA4KSI+PC9jaXJjbGU+Cjwvc3ZnPg==)`})
  AppViewModel.init()
})
