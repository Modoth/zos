export class GameState {
  constructor() {
    this.playerName = '';
    this.gameName = '';
    this.description = '';
    this.rawDescription = ''; // Persists for editing
    this.scene = '';
    this.themeColors = {};
    this.history = [];
    this.isLoading = false;
  }
}
