export class View {
  constructor(viewModel) {
    this.vm = viewModel;
    this.elements = {
      playerName: document.getElementById('player-name'),
      description: document.getElementById('game-description'),
      sceneContainer: document.getElementById('scene-container'),
      actionButtons: document.getElementById('action-buttons'),
      customActionInput: document.getElementById('custom-action-input'),
      sendCustomActionBtn: document.getElementById('send-custom-action-btn'),
      loader: document.getElementById('loader'),
      gameContainer: document.getElementById('game-container'),
    };
    
    this.renderer = globalThis.smd();
    this.bindEvents();
    this.observeViewModel();
  }

  bindEvents() {
    ['A', 'B', 'C', 'D'].forEach(choice => {
        const btn = document.createElement('button');
        btn.className = 'action-btn';
        btn.textContent = choice;
        btn.addEventListener('click', () => this.vm.sendAction(choice));
        this.elements.actionButtons.appendChild(btn);
    });

    const sendAction = () => {
        const action = this.elements.customActionInput.value.trim();
        if (action) {
            this.vm.sendAction(action);
            this.elements.customActionInput.value = '';
        }
    };
    this.elements.sendCustomActionBtn.addEventListener('click', sendAction);
    this.elements.customActionInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendAction();
    });
  }

  observeViewModel() {
    this.vm.onStateChange = (state) => this.render(state);
  }

  render(state) {
    this.elements.playerName.textContent = state.playerName;
    this.elements.loader.classList.toggle('hidden', !state.isLoading);
    document.body.style.pointerEvents = state.isLoading ? 'none' : 'auto';

    if (state.description) {
        this.renderer.render(this.elements.description, state.description);
        state.description = ''; // Render only once
    }

    if (state.themeColors) {
        this.applyTheme(state.themeColors);
        state.themeColors = null; // Apply only once
    }
    
    if(state.scene) {
        this.renderer.render(this.elements.sceneContainer, state.scene);
        state.scene = ''; // Prevent re-rendering
        this.elements.gameContainer.scrollTop = this.elements.gameContainer.scrollHeight;
    }
  }

  applyTheme(theme) {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--background-color', theme.background || '#121212');
    rootStyle.setProperty('--text-color', theme.text || '#e0e0e0');
    rootStyle.setProperty('--primary-color', theme.primary || '#3b82f6');
    rootStyle.setProperty('--accent-color', theme.accent || '#1e293b');
  }

  async streamRender(stream) {
    const streamHost = document.createElement('div');
    this.elements.sceneContainer.appendChild(streamHost);
    streamHost.innerHTML = '<hr>';

    let fullContent = '';
    for await (const chunk of stream) {
        fullContent += chunk;
        this.renderer.render(streamHost, fullContent);
        this.elements.gameContainer.scrollTop = this.elements.gameContainer.scrollHeight;
    }
  }
}