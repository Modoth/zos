import Tank from './Tank.js'
import Bomb from './Bomb.js'
import { TILE_TYPE, DIRECTION, DIRECTION_VECTORS } from './constants.js'
import BattlefieldGenerator from './BattlefieldGenerator.js'

import defaultTeam from './defaultTeam.js'

export default class GameState {
  constructor(opt) {
    this.gridSize = opt?.gridSize
    this.battlefield = []
    this.fogs = []
    this.tanks = []
    this.bombs = []
    this.teams = {}
    this.nextTankId = 1
    this.nextBombId = 1
    this.tick = 0
    this.isGameOver = false
    this.winnerTeam = null
  }
  generateDefault() {
    this.battlefield = BattlefieldGenerator.generateRandomBattlefield(
      this.gridSize,
    )
    this.fogs = BattlefieldGenerator.generateRandomFogs(
      this.gridSize,
      this.battlefield,
    )

    const teamConfigs = [
      { name: 'Red', numTanks: 3 }, // Example: Red team has 3 tanks
      { name: 'Blue', numTanks: 2 }, // Example: Blue team has 2 tanks
    ]

    for (const { name } of teamConfigs) {
      this.addTeam(name)
    }

    this.addTanks(teamConfigs)
  }

  addTanks(teamConfigs) {
    const availableSpawnPoints = []
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        if (
          this.battlefield[r][c] === TILE_TYPE.LAND ||
          this.battlefield[r][c] === TILE_TYPE.FOREST
        ) {
          availableSpawnPoints.push({ x: r, y: c })
        }
      }
    }

    const getRandomDirection = () => {
      const directions = Object.values(DIRECTION)
      return directions[Math.floor(Math.random() * directions.length)]
    }

    for (const teamConfig of teamConfigs) {
      for (let i = 0; i < teamConfig.numTanks; i++) {
        if (availableSpawnPoints.length === 0) {
          console.warn(
            `Not enough valid spawn points for ${teamConfig.name} team tanks!`,
          )
          break
        }
        const randomIndex = Math.floor(
          Math.random() * availableSpawnPoints.length,
        )
        const spawnPoint = availableSpawnPoints.splice(randomIndex, 1)[0] // Remove to prevent reuse
        this.addTank(
          teamConfig.name,
          spawnPoint.x,
          spawnPoint.y,
          getRandomDirection(),
        )
      }
    }
  }

  addTeam(teamName, script, parameterInfo, parameter) {
    script = script ?? defaultTeam.script
    parameterInfo = parameterInfo ?? defaultTeam.parameterInfo
    parameter = parameter ?? defaultTeam.parameter
    if (this.teams[teamName]) {
      console.warn(`Team ${teamName} already exists.`)
      return
    }
    const hash = Array.from(teamName).reduce(
      (acc, char) => acc + char.charCodeAt(0),
      0,
    )
    const hue = hash % 360
    this.teams[teamName] = {
      script: script,
      tankIds: [],
      parameter: parameter,
      parameterInfo: parameterInfo,
      color: `hsl(${hue}, 70%, 30%)`,
      lightColor: `hsl(${hue}, 70%, 80%)`,
    }
  }
  removeTeam(teamName) {
    if (!this.teams[teamName]) {
      console.warn(`Team ${teamName} does not exist.`)
      return
    }
    this.tanks = this.tanks.filter((tank) => tank.teamName !== teamName)
    delete this.teams[teamName]
  }
  addTank(teamName, x, y, direction) {
    if (!this.teams[teamName]) {
      this.addTeam(teamName)
    }
    const team = this.teams[teamName]
    const tank = new Tank(
      this.nextTankId++,
      { teamName, bg: team.color, fg: team.lightColor },
      x,
      y,
      direction,
    )
    this.tanks.push(tank)

    this.teams[teamName].tankIds.push(tank.id)
  }
  toJson() {
    return {
      gridSize: this.gridSize,
      battlefield: this.battlefield,
      fogs: this.fogs,
      tanks: this.tanks.map((t) => t.toJson()),
      bombs: this.bombs.map((b) => b.toJson()),
      teams: Object.fromEntries(
        Object.entries(this.teams).map(([teamName, teamData]) => [
          teamName,
          {
            script: teamData.script,
            tankIds: teamData.tankIds,
            parameter: teamData.parameter || {},
            parameterInfo: teamData.parameterInfo || {},
          },
        ]),
      ),
      nextTankId: this.nextTankId,
      nextBombId: this.nextBombId,
      tick: this.tick,
      isGameOver: this.isGameOver,
      winnerTeam: this.winnerTeam,
    }
  }
  static fromJson(json) {
    const state = new GameState()
    state.gridSize = json.gridSize
    state.battlefield = json.battlefield
    state.fogs = json.fogs
    state.tanks = json.tanks.map((tJson) => Tank.fromJson(tJson))
    state.bombs = json.bombs.map((bJson) => Bomb.fromJson(bJson))
    state.teams = {}
    for (const teamName in json.teams) {
      state.teams[teamName] = {
        script: json.teams[teamName].script,
        tankIds: [...json.teams[teamName].tankIds],
        parameter: json.teams[teamName].parameter
          ? { ...json.teams[teamName].parameter }
          : {},
        parameterInfo: json.teams[teamName].parameterInfo
          ? { ...json.teams[teamName].parameterInfo }
          : {},
      }
    }
    state.nextTankId = json.nextTankId
    state.nextBombId = json.nextBombId
    state.tick = json.tick
    state.isGameOver = json.isGameOver
    state.winnerTeam = json.winnerTeam
    return state
  }
}
