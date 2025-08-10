import AICommands from '../ai/AICommands.js'
import { RemoteServiceBase } from '../utils/RemoteServiceBase.js'

export default class AIService extends RemoteServiceBase {
  constructor(args) {
    super(args, AICommands)
  }

  async chatRemote(p) {
    const format = 'markdown'
    const content = '### hello, world!'
    return {
      data: [{ cdata: { data: p.prompt } }],
      controller: { abort: () => {} },
      format,
    }
  }
}
