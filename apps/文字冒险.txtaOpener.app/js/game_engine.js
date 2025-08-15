export class GameEngine {
  constructor(client, saveState) {
    if (this.constructor === GameEngine) {
      throw new TypeError(
        'Abstract class "GameEngine" cannot be instantiated directly.',
      )
    }
    this.client = client
    this.saveState = saveState
  }

  async initialize() {
    // Optional initialization logic for subclasses
    return Promise.resolve()
  }

  async takeAction(actionId) {
    throw new Error('Method "takeAction(actionId)" must be implemented.')
  }

  async getSaveData() {
    throw new Error('Method "getSaveData()" must be implemented.')
  }
}
