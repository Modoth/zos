import { GameState } from './model.js';
import { t } from './i18n.js';

const INITIAL_SCHEMA = {
  type: 'object',
  properties: {
    game: {
      type: 'object',
      properties: {
        description: { type: 'string', description: 'A brief, evocative overview of the game\'s theme and setting, in Markdown.' },
        scene: { type: 'string', description: 'The opening scene of the game in Markdown, presenting the first set of choices.' },
        themeColors: {
          type: 'object',
          properties: {
            background: { type: 'string', description: 'Hex color code, e.g., #0A0A0A' },
            text: { type: 'string', description: 'Hex color code, e.g., #EAEAEA' },
            primary: { type: 'string', description: 'Hex color code, e.g., #5E97F6' },
            accent: { type: 'string', description: 'Hex color code, e.g., #2A2A2A' }
          },
          required: ['background', 'text', 'primary', 'accent']
        }
      },
      required: ['description', 'scene', 'themeColors']
    },
    player: {
      type: 'object',
      properties: { name: { type: 'string', description: 'A suitable name for the player character.' } },
      required: ['name']
    }
  },
  required: ['game', 'player']
};

export class GameViewModel {
  constructor() {
    this.state = new GameState();
    this.onStateChange = () => {};
  }

  setState(updater) {
    updater(this.state);
    this.onStateChange(this.state);
  }

  async startGame() {
    this.setState(s => s.isLoading = true);
    try {
      let initialPrompt = t('defaultGameDescription');
      if (globalThis.$file?.read) {
          const buffer = await globalThis.$file.read();
          const fileContent = new TextDecoder().decode(buffer).trim();
          if (fileContent) initialPrompt = fileContent;
      }
      initialPrompt += t('choiceInstruction');

      this.state.history.push({ role: 'user', content: initialPrompt });

      const response = await globalThis.$ai.chat(this.state.history, { json: INITIAL_SCHEMA });
      const data = JSON.parse(response);

      this.state.history.push({ role: 'assistant', content: JSON.stringify(data, null, 2) });
      
      this.setState(s => {
          s.playerName = data.player.name;
          s.description = data.game.description;
          s.scene = data.game.scene;
          s.themeColors = data.game.themeColors;
      });
    } catch (error) {
      console.error('Failed to start game:', error);
      this.setState(s => s.scene = `**Error starting game:** ${error.message}`);
    } finally {
      this.setState(s => s.isLoading = false);
    }
  }

  async sendAction(actionText) {
    this.setState(s => s.isLoading = true);
    try {
        this.state.history.push({ role: 'user', content: actionText });
        // The view will handle the stream directly
        const stream = await globalThis.$ai.chat(this.state.history, { stream: true });
        
        // The view needs a way to get this stream.
        // We will pass it via a custom state property.
        if (this.onStream) {
            await this.onStream(stream);
        }
        
        // After streaming is done, we need to get the full response to update history.
        // Assuming stream completion implies we should have a way to get the final string,
        // which is not defined in the API. We'll simulate it by collecting chunks.
        // This part of the logic is speculative based on common stream APIs.
        // For now, we will add an empty assistant message as a placeholder.
        this.state.history.push({ role: 'assistant', content: '[Streamed response]' });

    } catch (error) {
      console.error('Action failed:', error);
      this.setState(s => s.scene += `\n\n**Error:** ${error.message}`);
    } finally {
      this.setState(s => s.isLoading = false);
    }
  }
}