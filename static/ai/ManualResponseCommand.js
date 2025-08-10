export default class {
  constructor() {
    this.fullname = 'manualresponse'
  }

  async manualResponse({ shell }) {
    return await shell.promptInput('手动输入数据')
  }
}
