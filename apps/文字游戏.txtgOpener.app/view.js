import { t } from './i18n.js'

export class View {
  constructor(viewModel, smd) {
    this.vm = viewModel
    this.elements = {
      playerName: document.getElementById('player-name'),
      thinkLog: document.getElementById('think-log'),
      gameName: document.getElementById('game-name'),
      description: document.getElementById('game-description'),
      sceneContainer: document.getElementById('scene-container'),
      actionBar: document.getElementById('action-bar'),
      actionButtons: document.getElementById('action-buttons'),
      customActionInput: document.getElementById('custom-action-input'),
      sendCustomActionBtn: document.getElementById('send-custom-action-btn'),
      loader: document.getElementById('loader'),
      gameContainer: document.getElementById('game-container'),
      editModal: document.getElementById('edit-modal'),
      modalTitle: document.getElementById('modal-title'),
      modalTextarea: document.getElementById('modal-textarea'),
      modalCancelBtn: document.getElementById('modal-cancel-btn'),
      modalSaveBtn: document.getElementById('modal-save-btn'),
    }

    this.smd = smd
    this.streamParser = null
    this.streamHost = null
    this.bindEvents()
    this.observeViewModel()
  }

  bindEvents() {
    ;['A', 'B', 'C', 'D', 'E', 'F'].forEach((choice) => {
      const btn = document.createElement('button')
      btn.className = 'action-btn'
      btn.textContent = choice
      btn.addEventListener('click', () => this.vm.sendAction(choice))
      this.elements.actionButtons.appendChild(btn)
    })

    if (globalThis.$file?.write) {
      this.elements.gameName.classList.add('editable')
      this.elements.gameName.title = t('editDescriptionTitle')
      this.elements.gameName.addEventListener('click', () =>
        this.showEditModal(),
      )
    }

    this.elements.modalCancelBtn.addEventListener('click', () =>
      this.hideEditModal(),
    )
    this.elements.modalSaveBtn.addEventListener('click', () => {
      const newDescription = this.elements.modalTextarea.value
      this.hideEditModal()
      this.vm.updateGameDescription(newDescription)
    })

    const sendAction = () => {
      const action = this.elements.customActionInput.value.trim()
      if (action) {
        this.vm.sendAction(action)
        this.elements.customActionInput.value = ''
      }
    }
    this.elements.sendCustomActionBtn.addEventListener('click', sendAction)
    this.elements.customActionInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendAction()
    })
  }

  observeViewModel() {
    this.vm.onStateChange = (state) => this.render(state)
  }

  renderStaticMarkdown(element, content) {
    if (!content || !element) return
    element.innerHTML = ''
    const parser = this.smd.parser(this.smd.default_renderer(element))
    this.smd.parser_write(parser, content)
    this.smd.parser_end(parser)
  }

  render(state) {
    this.elements.playerName.textContent = state.playerName
    this.elements.gameName.textContent = state.gameName
    this.elements.loader.classList.toggle('hidden', !state.isLoading)
    this.elements.actionBar.style.pointerEvents = state.isLoading
      ? 'none'
      : 'auto'

    if (state.description) {
      this.renderStaticMarkdown(this.elements.description, state.description)
      state.description = '' // Render only once
    }

    if (state.themeColors) {
      this.applyTheme(state.themeColors)
      state.themeColors = null // Apply only once
    }

    if (state.scene) {
      this.renderStaticMarkdown(this.elements.sceneContainer, state.scene)
      state.scene = ''
    }
  }

  applyTheme(theme) {
    const rootStyle = document.documentElement.style
    rootStyle.setProperty('--background-color', theme.background || '#121212')
    rootStyle.setProperty('--text-color', theme.text || '#e0e0e0')
    rootStyle.setProperty('--primary-color', theme.primary || '#3b82f6')
    rootStyle.setProperty('--accent-color', theme.accent || '#1e293b')
    rootStyle.setProperty('--warn-color', theme.warn || '#f9a825')
  }

  showEditModal() {
    this.elements.modalTitle.textContent = t('editDescriptionTitle')
    this.elements.modalSaveBtn.textContent = t('save')
    this.elements.modalCancelBtn.textContent = t('cancel')
    this.elements.modalTextarea.value = this.vm.state.rawDescription
    this.elements.editModal.classList.remove('hidden')
    this.elements.modalTextarea.focus()
  }

  hideEditModal() {
    this.elements.editModal.classList.add('hidden')
  }

  beginStream() {
    this.streamHost = document.createElement('div')
    this.elements.sceneContainer.appendChild(this.streamHost)
    this.streamHost.scrollIntoView({ behavior: 'smooth', block: 'end' })

    if (this.streamParser) {
      this.smd.parser_end(this.streamParser)
    }
    this.streamParser = this.smd.parser(
      this.smd.default_renderer(this.streamHost),
    )
  }

  updateStream(chunk, think) {
    if (think) {
      this.elements.thinkLog.innerText = chunk
      return
    }
    this.elements.thinkLog.innerHTML = ''

    if (!this.streamParser) return
    this.smd.parser_write(this.streamParser, chunk)
  }

  endStream() {
    this.elements.thinkLog.innerHTML = ''
    if (!this.streamParser) return
    this.smd.parser_end(this.streamParser)
    this.streamParser = null
    this.streamHost = null
  }
}
