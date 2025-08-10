import languages from './languages.js'
export default class LocaleService {
  constructor() {
    this.languages = languages
    this.currentLang = 'zh'
    this.updateElements()
  }
  setLanguage(lang) {
    if (this.languages[lang]) {
      this.currentLang = lang
      this.updateElements()
    }
  }
  get(key, replacements = {}) {
    let text = this.languages[this.currentLang][key] || key
    for (const k in replacements) {
      text = text.replace(`{${k}}`, replacements[k])
    }
    return text
  }
  updateElements() {
    document.getElementById('edit-mode-btn').textContent = this.get('edit_mode')
    document.getElementById('edit-mode-btn-run').textContent =
      this.get('edit_mode')
    document.getElementById('run-mode-btn').textContent = this.get('run_mode')
    document.getElementById('run-mode-btn-run').textContent =
      this.get('run_mode')
    document.getElementById('script-editor-title').textContent = this.get(
      'script_editor_title',
    )
    document.getElementById('parameter-info-editor-title').textContent =
      this.get('parameter_info_editor_title')
    document.getElementById('parameter-editor-title').textContent = this.get(
      'parameter_editor_title',
    )
    document.getElementById('game-settings-title').textContent = this.get(
      'game_settings_title',
    )
    document.getElementById('save-settings-btn').textContent =
      this.get('save_settings')
    document.getElementById('load-settings-btn').textContent =
      this.get('load_settings')
    document.getElementById('reset-settings-btn').textContent =
      this.get('reset_settings')
    document.getElementById('current-settings-title').textContent = this.get(
      'current_settings_title',
    )
    document.getElementById('start-game-btn').textContent =
      this.get('start_game')
    document.getElementById('stop-game-btn').textContent = this.get('stop_game')
    document.getElementById('game-info-title-overlay').textContent =
      this.get('game_info_title')
    document.getElementById('log-output-title-overlay').textContent =
      this.get('log_output_title')
    document.getElementById('toggle-info-overlay-btn').textContent =
      this.get('toggle_info_panel')
    document.getElementById('log-output-title-editor').textContent =
      this.get('log_output_title')
    document.getElementById('team-select-label').textContent =
      this.get('team_select_label')
    document.getElementById('add-team-btn').textContent = this.get('add_team')
    document.getElementById('remove-team-btn').textContent =
      this.get('remove_team')
  }
}
