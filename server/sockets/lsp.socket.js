const { spawn } = require('child_process')

class LspServer {
  constructor(options) {
    this.options = options
    this.langs = this.options?.langs ?? {}
    this.alias = this.options?.alias ?? {}
  }
  parseCommand(args) {
    let langName = args[0]
    langName = this.alias[langName] ?? langName
    if (!langName || !this.langs[langName]) {
      return
    }
    const lang = this.langs[langName]
    return [lang.cmd, lang.args ?? [], lang.options ?? {}]
  }
  connect(ws, ...args) {
    const cmdInfo = this.parseCommand(args)
    if (!cmdInfo) {
      ws.disconnect()
      return
    }
    const [processCmd, processArgs, options] = cmdInfo
    let proc
    try {
      const childProcess = spawn(
        processCmd,
        processArgs,
        Object.assign(options),
      )

      let buffer = Buffer.alloc(0)
      let contentLength = 0

      childProcess.stdout.on('data', (data) => {
        buffer = Buffer.concat([buffer, data])

        while (true) {
          if (contentLength === 0) {
            const headerEndIndex = buffer.indexOf('\r\n\r\n')
            if (headerEndIndex === -1) break

            const headerString = buffer
              .slice(0, headerEndIndex)
              .toString('ascii')
            const lines = headerString.split('\r\n')
            let foundContentLength = false
            for (const line of lines) {
              const parts = line.split(': ')
              if (parts[0] === 'Content-Length') {
                contentLength = parseInt(parts[1], 10)
                foundContentLength = true
                break
              }
            }
            if (!foundContentLength) {
              console.error(
                'LSP: Missing Content-Length header. Discarding buffer.',
              )
              buffer = Buffer.alloc(0)
              break
            }
            buffer = buffer.slice(headerEndIndex + 4)
          }

          if (buffer.length >= contentLength) {
            const messageContent = buffer.slice(0, contentLength)
            const remainingBuffer = buffer.slice(contentLength)
            try {
              const lspMessage = messageContent.toString('utf8')
              ws.emit('message', lspMessage)
            } catch (e) {
              console.error(
                'Failed to parse LSP JSON from server:',
                e.message,
                messageContent.toString(),
              )
            }

            buffer = remainingBuffer
            contentLength = 0
          } else {
            break
          }
        }
      })
      childProcess.stderr.on('data', (data) => {
        console.log(data)
        //
      })
      childProcess.on('close', (code, signal) => {
        ws.disconnect()
      })
      childProcess.on('error', (error) => {
        console.log(error)
        ws.disconnect()
      })

      ws.on('message', (jsonRequest) => {
        const contentLength = Buffer.byteLength(jsonRequest, 'utf8')
        const fullLSPRequest =
          `Content-Length: ${contentLength}\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n` +
          jsonRequest
        childProcess.stdin.write(fullLSPRequest)
      })
      ws.on('disconnect', () => {
        childProcess.kill()
      })
    } catch (error) {
      console.log(error)
      ws.disconnect()
      return
    }
  }
}
module.exports = LspServer
