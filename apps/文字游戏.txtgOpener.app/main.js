import { GameViewModel } from './viewmodel.js';
import { View } from './view.js';
import { t } from './i18n.js';

class App {
  constructor() {
    this.initialize();
  }

  async initialize() {
    try {
      const smd = await import('/cdn/cdn.jsdelivr.net/npm/streaming-markdown/smd.min.js');
      
      this.viewModel = new GameViewModel();
      this.view = new View(this.viewModel, smd);

      this.viewModel.onStreamStart = () => this.view.beginStream();
      this.viewModel.onStreamUpdate = (chunk) => this.view.updateStream(chunk);
      this.viewModel.onStreamEnd = () => this.view.endStream();

      this.registerSystemMenus();
      this.viewModel.startGame();
    } catch (error) {
      console.error('smd library not loaded!', error);
      document.body.innerHTML = 'Error: Missing core rendering library.';
    }
  }

  registerSystemMenus() {
    if (globalThis.$window?.registerMenus) {
      globalThis.$window.registerMenus({
        id: 'text-adventure.new-game',
        name: t('newGame'),
        execute: ({ boundMenu }) => {
          boundMenu.enabled = true;
          this.viewModel.startGame().finally(() => {
            boundMenu.enabled = false;
          });
        },
      });
    }
  }
}

new App();

if (globalThis.test) {
  // Basic TDD structure
  const runTests = async () => {
    console.log('--- Running Tests ---');

    // Mock system interfaces
    globalThis.$ai = {
      chat: async (params) => {
        console.log('Mock $ai.chat called with:', params);
        if (params?.response_format?.type === 'json_schema') {
          return JSON.stringify({
            game: { 
              description: '# Test Game', 
              scene: 'You are in a test room.',
              themeColors: { background: '#111', text: '#eee', primary: '#f00', accent: '#333', warn: '#f9a825' }
            },
            player: { name: 'Tester' }
          });
        }
        if (params?.stream) {
          async function* streamGenerator() {
            yield 'This ';
            await new Promise(r => setTimeout(r, 10)); // Simulate network latency
            yield 'is a ';
            await new Promise(r => setTimeout(r, 10));
            yield 'streamed response.';
          }
          return streamGenerator();
        }
        return 'Default mock response.';
      }
    };
    globalThis.$file = { read: async () => new TextEncoder().encode('Test file prompt.').buffer };
    globalThis.$window = { registerMenus: async () => console.log('Mock registerMenus called.') };

    const vm = new GameViewModel();
    let lastState = null;
    vm.onStateChange = (state) => { lastState = { ...state }; };

    // Test 1: startGame
    await vm.startGame();
    console.assert(lastState.playerName === 'Tester', 'Test 1 Failed: Player name mismatch');
    console.assert(lastState.description === '# Test Game', 'Test 1 Failed: Description mismatch');
    console.log('Test 1 Passed: startGame');

    // Test 2: sendAction
    const streamChunks = [];
    vm.onStreamStart = () => {};
    vm.onStreamUpdate = (chunk) => streamChunks.push(chunk);
    vm.onStreamEnd = () => {};

    await vm.sendAction('Test Action');

    const finalStreamedContent = streamChunks.join('');
    console.assert(finalStreamedContent === 'This is a streamed response.', 'Test 2 Failed: Stream content mismatch');
    const lastHistory = vm.state.history.slice(-1)[0];
    console.assert(lastHistory.role === 'assistant', 'Test 2 Failed: History role mismatch');
    console.assert(lastHistory.content === 'This is a streamed response.', 'Test 2 Failed: History content mismatch');
    console.log('Test 2 Passed: sendAction');

    console.log('--- Tests Finished ---');
  };

  // To run tests, open browser console and type: globalThis.test.run()
  globalThis.test = { run: runTests };
}