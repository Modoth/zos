export default class OpenAIClient {
  constructor(openAIClient, { config }) {
    this.openAIClient = openAIClient
    this.config = config
  }
  async chat(args) {
    const res = await this.openAIClient.chat.completions.create(
      Object.assign({}, args, {
        model: this.config.defaultModel,
        stream: true,
      }),
    )
    return {
      controller: res.controller,
      data: (async function* () {
        for await (const event of res) {
          yield event.choices?.[0]?.delta?.content
        }
      })(),
    }
  }
}
