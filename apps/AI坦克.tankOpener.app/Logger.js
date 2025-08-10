export default class Logger {
  constructor(primaryOutputElement, secondaryOutputElement) {
    this.primaryOutputElement = primaryOutputElement
    this.secondaryOutputElement = secondaryOutputElement
  }
  log(message) {
    const now = new Date()
    const time = now.toLocaleTimeString()
    const newLine = `[${time}] ${message}\n`
    this.primaryOutputElement.textContent += newLine
    this.primaryOutputElement.scrollTop = this.primaryOutputElement.scrollHeight
    if (this.secondaryOutputElement) {
      this.secondaryOutputElement.textContent += newLine
      this.secondaryOutputElement.scrollTop =
        this.secondaryOutputElement.scrollHeight
    }
  }
  error(message) {
    this.log(`ERROR: ${message}`)
  }
}
