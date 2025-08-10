const executers = new Map()

class RemoteExecuterBase {
  async execute(code, context) {
    const { executingSession, utils } = context
    const key = this.constructor.name
    let ce = executers.get(key)
    if (ce) {
      if (ce.executingSession !== executingSession) {
        ce.dispose?.()
        executers.delete(key)
        ce = undefined
      }
      if (ce?.exited) {
        executers.delete(key)
        ce = undefined
      }
    }

    if (!ce) {
      ce = new RemoteExecuterInternal()
      ce.executingSession = executingSession
      executers.set(key, ce)
    }
    await ce.start(this, context)
    return ce.execute(code)
  }
}

class RemoteExecuterInternal {
  async start(ctx, { utils, env }) {
    if (!this.startTask) {
      this.startTask = new Promise(async (resolve) => {
        let resolveNext = resolve
        await import('socket.io')
        const io = window.io
        let socket = io()
        let output = ''
        let id = 0
        let nextPrompt
        let { args, decode, wrapCode, prelude } = await ctx.getArgs(env)
        const endOfBlock = `EndOfBlock${Date.now()}`
        const endOfBlockn = `${endOfBlock}\n`
        let blockFinished = false
        const incId = () => {
          id = id + 1
          nextPrompt = ctx.getPrompt(id)
        }
        incId()
        const releaseResolve = () => {
          let r = resolveNext
          resolveNext = undefined
          blockFinished = undefined
          let outs = output
          output = ''
          if (r) {
            r(outs)
          }
        }
        socket.on('stdout', (data) => {
          let lineFinished = false
          output += decode(data)
          if (nextPrompt) {
            if (output.endsWith(nextPrompt)) {
              output = output.slice(0, -nextPrompt.length)
              if (id === 1) {
                blockFinished = true
              }
              incId()
              lineFinished = true
            }
          } else {
            lineFinished = true
          }

          if (output.endsWith(endOfBlockn)) {
            output = output.slice(0, -endOfBlockn.length)
            blockFinished = true
          }

          if (lineFinished && blockFinished) {
            releaseResolve()
          }
        })
        socket.on('stderr', (data) => {
          // output += decode(data)
        })
        socket.on('exit', (data) => {
          this.socket = undefined
          this.exited = true
          this.startTask = undefined
          socket = undefined
          releaseResolve()
        })
        socket.on('disconnect', (data) => {
          this.socket = undefined
          this.exited = true
        })
        this.execute = async (code) => {
          if (resolveNext) {
            return { err: 'Previous command running.' }
          }
          if (prelude !== undefined) {
            let preludeCode = prelude
            prelude = undefined
            await this.execute(preludeCode)
          }
          return await new Promise(async (resolve) => {
            resolveNext = resolve
            const fixedCode = await wrapCode(code, endOfBlock, {})
            // console.log(fixedCode)
            socket.emit('stdin', fixedCode)
          })
        }
        socket.emit(...args)
        this.dispose = () => {
          socket?.disconnect()
        }
      })
    }
    return this.startTask
  }
}

export default RemoteExecuterBase
