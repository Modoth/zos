import { GameEngine } from './game_engine.js'
import { t } from './i18n/i18n.js'

export class OfflineGameEngine extends GameEngine {
  constructor(client, saveState) {
    super(client, saveState)
    this.engineInstance = null
  }

  async initialize() {
    if (!this.saveState.engineScript) {
      throw new Error('Offline mode selected but no engine script found.')
    }

    try {
      const EngineClass = new Function(
        `return ${this.saveState.engineScript}`,
      )()
      this.engineInstance = new EngineClass(this.saveState.engineState || null)
    } catch (e) {
      console.error('Failed to instantiate offline game engine:', e)
      throw new Error(`Engine script is invalid: ${e.message}`)
    }

    this.client.logEntry(t('gameStart'), 'game-response')
    const initialState = this.engineInstance.getCurrentState()
    this.client.updateGameState(initialState)
  }

  async takeAction(actionId) {
    this.client.setLoading(true)
    try {
      const newState = await Promise.resolve(
        this.engineInstance.processAction(actionId),
      )
      this.client.updateGameState(newState)
    } catch (error) {
      console.error('Error in offline engine processAction:', error)
      this.client.logEntry(`Engine Runtime Error: ${error.message}`, 'error')
    } finally {
      this.client.setLoading(false)
    }
  }

  async getSaveData() {
    const engineState = this.engineInstance.getSaveData()
    this.saveState.engineState = engineState
    return this.saveState
  }
}
