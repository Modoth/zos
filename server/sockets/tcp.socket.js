const net = require('net')

class CommandServer {
  constructor(options) {
    this.options = options
  }
  connect(ws, host, port) {
    if (!host || !port) {
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
    try {
      let tcpClient = new net.Socket()
      tcpClient.connect(port, host, () => {
        ws.emit('start')
      })
      tcpClient.on('data', (data) => {
        ws.emit('stdout', data)
      })
      tcpClient.on('error', (err) => {
        ws.emit('stderr', err)
        ws.emit('exit', 1)
        ws.disconnect()
        if (tcpClient) {
          tcpClient.destroy()
        }
      })
      tcpClient.on('close', (hadError) => {
        ws.emit('exit', hadError)
      })

      ws.on('stdin', (data) => {
        if (tcpClient && !tcpClient.destroyed && tcpClient.writable) {
          tcpClient.write(data)
        } else {
          ws.emit('stderr', data)
          ws.emit('exit', 1)
          ws.disconnect()
        }
      })
      ws.on('disconnect', () => {
        if (tcpClient && !tcpClient.destroyed) {
          tcpClient.end()
        }
      })
    } catch (data) {
      ws.emit('stderr', data)
      ws.emit('exit', 1)
      ws.disconnect()
      return
    }
  }
}
module.exports = CommandServer
