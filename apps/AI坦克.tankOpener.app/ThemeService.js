export default class ThemeService {
  constructor() {
    this.currentTheme = 'dark'
    this.applyTheme(this.currentTheme)
  }
  applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.style.setProperty(
        '--current-bg-color',
        'var(--dark-bg-color)',
      )
      document.documentElement.style.setProperty(
        '--current-text-color',
        'var(--dark-text-color)',
      )
      document.documentElement.style.setProperty(
        '--current-border-color',
        'var(--dark-border-color)',
      )
      document.documentElement.style.setProperty(
        '--current-accent-color',
        'var(--dark-accent-color)',
      )
      this.currentTheme = 'dark'
    } else {
      document.documentElement.style.setProperty(
        '--current-bg-color',
        'var(--light-bg-color)',
      )
      document.documentElement.style.setProperty(
        '--current-text-color',
        'var(--light-text-color)',
      )
      document.documentElement.style.setProperty(
        '--current-border-color',
        'var(--light-border-color)',
      )
      document.documentElement.style.setProperty(
        '--current-accent-color',
        'var(--light-accent-color)',
      )
      this.currentTheme = 'light'
    }
  }
  toggleTheme() {
    this.applyTheme(this.currentTheme === 'light' ? 'dark' : 'light')
  }
}