module.exports = class {
  constructor({ serverOrigins, io }) {
    this.serverOrigins = serverOrigins
    this.io = io
    this.channels = new Map()
  }
  cleanUpChannel(channelId) {
    const channel = this.channels.get(channelId)
    if (!channel) {
      return
    }
    this.channels.delete(channelId)
    channel.creator?.disconnect(true)
    channel.joiner?.disconnect(true)
  }
  connect(socket, { channelId, allowedOrigins }) {
    if (!channelId) {
      return socket.disconnect(true)
    }
    if (typeof allowedOrigins === 'string') {
      allowedOrigins = [allowedOrigins]
    }
    const isCreateRequest =
      Array.isArray(allowedOrigins) && allowedOrigins.length > 0
    const clientOrigin = socket.handshake.headers.origin
    if (isCreateRequest) {
      if (clientOrigin && !this.serverOrigins.has(clientOrigin)) {
        return socket.disconnect(true)
      }
      let channel = this.channels.get(channelId)
      if (channel) {
        channel.creator?.disconnect(true)
        channel.creator = socket
        socket.emit('join')
      } else {
        channel = {
          creator: socket,
          joiner: null,
          allowedOrigins: new Set(allowedOrigins ?? []),
        }
        this.channels.set(channelId, channel)
      }
      socket.on('message', (msg) => {
        if (channel.joiner) {
          channel.joiner.emit('message', msg)
        } else {
          socket.emit('unconnected', msg)
        }
      })
      socket.on('disconnect', () => {
        channel.creator = undefined
        if (!channel.joiner) {
          this.cleanUpChannel(channelId)
        }
      })
      return
    }
    if (!this.channels.has(channelId)) {
      return socket.disconnect(true)
    }
    const channel = this.channels.get(channelId)
    if (clientOrigin && !channel.allowedOrigins.has(clientOrigin)) {
      return socket.disconnect(true)
    }
    if (channel.joiner) {
      try {
        channel.joiner.disconnect(true)
      } catch {}
    }
    channel.joiner = socket
    socket.on('message', (msg) => {
      if (channel.creator) {
        channel.creator.emit('message', msg)
      } else {
        socket.emit('unconnected', msg)
      }
    })
    socket.on('disconnect', () => {
      channel.joiner = undefined
      if (!channel.creator) {
        this.cleanUpChannel(channelId)
      }
    })
    channel.creator.emit('join')
  }
}
