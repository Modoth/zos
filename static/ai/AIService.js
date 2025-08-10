import FriendAIClient from './FriendAIClient.js'
import OpenAIClient from './OpenAIClient.js'
import AICommands from './AICommands.js'
import { RemoteServiceBase } from '../utils/RemoteServiceBase.js'

export default class AIService extends RemoteServiceBase {
  constructor(args) {
    super(args, AICommands)
    const { config, utils, shell, openAIClient } = args
    if (this.config.domain) {
      this.client = new FriendAIClient(this.config.domain, {
        utils,
        shell,
        config,
      })
    } else {
      this.client = new OpenAIClient(openAIClient, { config })
    }
  }

  async postBuildPrompt(params, { agent }) {
    let dataProperties = {}
    let manualResponse
    for (const p in params) {
      const command = this.commands[p]
      if (!command) {
        continue
      }
      manualResponse = command.manualResponse
      if (command.dataProperties) {
        Object.assign(dataProperties, command.dataProperties)
      }
    }
    const properties = {}
    const required = []
    const propertyOrdering = []
    for (const p in dataProperties) {
      let existed = !!properties[p]
      properties[p] = Object.assign({}, dataProperties[p])
      if (properties[p]?.required) {
        delete properties[p].required
        if (!existed) {
          required.push(p)
        }
      }
      if (!existed) {
        propertyOrdering.push(p)
      }
    }
    const response_format = Object.keys(properties).length
      ? {
          type: 'json_schema',
          json_schema: {
            name: 'response_format',
            strict: 'true',
            schema: {
              type: 'object',
              properties,
              propertyOrdering,
              required,
            },
          },
        }
      : undefined
    return {
      response_format,
      manualResponse,
    }
  }

  async chatRemote(p) {
    const format = 'markdown'
    if (p.manualResponse) {
      const content = await p.manualResponse({ shell: this.shell })
      return {
        data: [{ cdata: { data: content } }],
        controller: { abort: () => {} },
        format,
      }
    } else {
      await this.client.init?.()
      const res = await this.client.chat({
        messages: [{ role: 'user', content: p.prompt }],
        response_format: p.response_format,
      })
      return { ...res, format }
    }
  }
}
