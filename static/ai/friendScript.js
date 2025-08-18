async function _({ socketUrl, channelId }) {
  let s = io(socketUrl)
  const ctx = {}
  const AsyncFunction = (async () => {}).constructor
  const generatorStrings = new Set([
    '[object AsyncGenerator]',
    '[object Generator]',
  ])
  const isGenerator = (obj) =>
    obj && generatorStrings.has(Object.prototype.toString.call(obj))
  s.on('message', async (msg) => {
    switch (msg?.type) {
      case 'execute': {
        const { id, code } = msg
        let result = await new AsyncFunction('ctx', `return (${code})`).bind(
          ctx,
        )()
        if (result instanceof Function) {
          result = await result.bind(ctx)()
        }
        if (isGenerator(result)) {
          s.emit('message', { id, generator: true })
          for await (const i of result) {
            s.emit('message', { id, result: i })
          }
          s.emit('message', { id, done: true })
          return
        }
        s.emit('message', { id, result })
        return
      }

      default:
        return
    }
  })
  s.on('disconnect', () => (s = undefined))
  s.emit('msgchannel', { channelId })
}
