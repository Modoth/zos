const pty = require('node-pty')

class CommandServer {
  constructor(options) {
    this.options = options
    this.cmds = this.options?.cmds?.length
      ? new Set(this.options.cmds)
      : undefined
    this.alias = this.options?.alias ?? {}
    this.cmdOptions = Object.assign(
      {},
      {
        name: 'xterm-color',
        cols: 80,
        rows: 30,
        cwd: process.env.HOME,
        env: process.env,
      },
      this.options?.cmdOptions,
    )
  }
  parseCommand(args) {
    let [processCmd, ...processArgs] = args
    if (this.alias[processCmd]) {
      const alias = this.alias[processCmd]
      return [
        alias.cmd ?? processCmd,
        [...(alias.args ?? []), ...processArgs],
        alias.options,
      ]
    } else if (this.cmds && this.cmds.has(processCmd)) {
      return [processCmd, processArgs]
    }
  }
  connect(ws, ...args) {
    const echoOff = !!args.shift()
    const cmdInfo = this.parseCommand(args)
    if (!cmdInfo) {
      ws.emit('stderr', 'No such command')
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
    let [processCmd, processArgs, options] = cmdInfo
    let proc
    try {
      if (echoOff) {
        const shcmd =
          String.raw`stty -echo && clear && PS1="\u@\h:\w\$ " && exec ` +
          [
            processCmd,
            processArgs.map(
              (a) => `'${a.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}''`,
            ),
          ].join(' ')
        processCmd = 'sh'
        processArgs = ['-l', '-c', shcmd]
      }
      const ptyProcess = pty.spawn(
        processCmd,
        processArgs,
        Object.assign({}, this.cmdOptions, options),
      )
      ptyProcess.onData((data) => {
        ws.emit('stdout', data)
      })
      ptyProcess.onExit(({ exitCode, signal }) => {
        ws.emit('exit', exitCode)
        ws.disconnect()
      })

      ws.on('stdin', (data) => {
        ptyProcess.write(data)
      })
      ws.on('resize', (cols, rows) => {
        ptyProcess.resize(cols, rows)
      })
      ws.on('disconnect', () => {
        ptyProcess.kill()
      })
    } catch (error) {
      ws.emit('stderr', error)
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
  }
}
module.exports = CommandServer
