export default class AcLangError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AcLangError'
  }
}
