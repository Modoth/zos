export class View {
  constructor(viewModel, smd) {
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
    
    this.smd = smd;
    this.streamParser = null;
    this.streamHost = null;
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

  renderStaticMarkdown(element, content) {
    if (!content || !element) return;
    element.innerHTML = '';
    const parser = this.smd.parser(this.smd.default_renderer(element));
    this.smd.parser_write(parser, content);
    this.smd.parser_end(parser);
  }

  render(state) {
    this.elements.playerName.textContent = state.playerName;
    this.elements.loader.classList.toggle('hidden', !state.isLoading);
    document.body.style.pointerEvents = state.isLoading ? 'none' : 'auto';

    if (state.description) {
        this.renderStaticMarkdown(this.elements.description, state.description);
        state.description = ''; // Render only once
    }

    if (state.themeColors) {
        this.applyTheme(state.themeColors);
        state.themeColors = null; // Apply only once
    }
    
    if(state.scene) {
        this.renderStaticMarkdown(this.elements.sceneContainer, state.scene);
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
    rootStyle.setProperty('--warn-color', theme.warn || '#f9a825');
  }

  beginStream() {
    this.elements.sceneContainer.insertAdjacentHTML('beforeend', '<hr>');

    this.streamHost = document.createElement('div');
    this.elements.sceneContainer.appendChild(this.streamHost);
    this.streamHost.scrollIntoView({ behavior: 'smooth', block: 'end' });

    if (this.streamParser) { 
        this.smd.parser_end(this.streamParser);
    }
    this.streamParser = this.smd.parser(this.smd.default_renderer(this.streamHost));
  }

  updateStream(chunk) {
    if (!this.streamParser) return;
    this.smd.parser_write(this.streamParser, chunk);
    this.elements.gameContainer.scrollTop = this.elements.gameContainer.scrollHeight;
  }

  endStream() {
    if (!this.streamParser) return;
    this.smd.parser_end(this.streamParser);
    this.streamParser = null;
    this.streamHost = null;
  }
}