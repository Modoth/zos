const { spawn } = require('child_process')

class CommandServer {
  constructor(options) {
    this.options = options
    this.cmds = this.options?.cmds?.length
      ? new Set(this.options.cmds)
      : undefined
    this.alias = this.options?.alias ?? {}
    this.cmdOptions = Object.assign({}, {}, this.options?.cmdOptions)
  }
  parseCommand(args) {
    let [processCmd, ...processArgs] = args
    if (this.alias[processCmd]) {
      const alias = this.alias[processCmd]
      if (alias instanceof Function) {
        try {
          return alias(processCmd, processArgs)
        } catch (error) {
          return
        }
      }
      return [
        alias.cmd ?? processCmd,
        [...(alias.args ?? []), ...processArgs],
        alias.options,
        alias.sendString,
      ]
    } else if (this.cmds && this.cmds.has(processCmd)) {
      return [processCmd, processArgs]
    }
  }
  connect(ws, ...args) {
    const cmdInfo = this.parseCommand(args)
    if (!cmdInfo) {
      ws.emit('stderr', 'No such command')
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
    const [processCmd, processArgs, options, sendString] = cmdInfo
    let proc
    const wrapSend = sendString ? (i) => i?.toString() : (i) => i
    try {
      const childProcess = spawn(
        processCmd,
        processArgs,
        Object.assign({}, this.cmdOptions, options),
      )
      childProcess.stdout.on('data', (data) => {
        ws.emit('stdout', wrapSend(data))
      })
      childProcess.stderr.on('data', (data) => {
        ws.emit('stderr', wrapSend(data))
      })
      childProcess.on('close', (code, signal) => {
        ws.emit('exit', code)
        ws.disconnect()
      })
      childProcess.on('error', (data) => {
        console.error(data)
        ws.emit('stderr', wrapSend(data))
        ws.emit('exit', 1)
        ws.disconnect()
      })

      ws.on('stdin', (data) => {
        childProcess.stdin.write(data)
      })
      ws.on('resize', (cols, rows) => {
        //
      })
      ws.on('disconnect', () => {
        childProcess.kill()
      })
    } catch (data) {
      console.error(data)
      ws.emit('stderr', wrapSend(data))
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
  }
}
module.exports = CommandServer
