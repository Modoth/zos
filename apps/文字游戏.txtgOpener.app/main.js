import { GameViewModel } from './viewmodel.js';
import { View } from './view.js';
import { t } from './i18n.js';

class App {
  constructor() {
    if (!globalThis.smd) {
      console.error('smd library not loaded!');
      document.body.innerHTML = 'Error: Missing core rendering library.';
      return;
    }
    this.viewModel = new GameViewModel();
    this.view = new View(this.viewModel);
    this.viewModel.onStream = (stream) => this.view.streamRender(stream);
    this.registerSystemMenus();
    this.viewModel.startGame();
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
      chat: async (history, options) => {
        console.log('Mock $ai.chat called with:', history, options);
        if (options?.json) {
          return JSON.stringify({
            game: { 
              description: '# Test Game', 
              scene: 'You are in a test room.',
              themeColors: { background: '#111', text: '#eee', primary: '#f00', accent: '#333' }
            },
            player: { name: 'Tester' }
          });
        }
        if (options?.stream) {
          async function* streamGenerator() {
            yield 'This ';
            yield 'is a ';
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
    const streamPromise = new Promise(resolve => {
      vm.onStream = async (stream) => {
        let content = '';
        for await (const chunk of stream) { content += chunk; }
        resolve(content);
      };
    });
    vm.sendAction('Test Action');
    const streamedContent = await streamPromise;
    console.assert(streamedContent === 'This is a streamed response.', 'Test 2 Failed: Stream content mismatch');
    console.log('Test 2 Passed: sendAction');

    console.log('--- Tests Finished ---');
  };

  // To run tests, open browser console and type: globalThis.test.run()
  globalThis.test = { run: runTests };
}