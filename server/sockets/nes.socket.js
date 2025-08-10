class NesServer {
    constructor() {
        this.rooms = new Map()
        this.clients = new Map()
    }
    connect(socket, name) {
        const join = name => {
            name = name.trim()
            console.log(name)
            if (!name) {
                return
            }
            if (!this.rooms.has(name)) {
                this.rooms.set(name, [])
            }
            this.rooms.get(name).push(socket)
            this.clients.set(socket, name)
            console.log('join room: ', name)
            socket.emit('welcome', '')
        }
        join(name)
        socket.on('disconnect', () => {
            const roomName = this.clients.get(socket)
            if (!roomName) {
                return
            }
            this.clients.delete(socket)
            const room = this.rooms.get(roomName)
            if (!room) {
                return
            }
            const newRoom = room.filter(s => s !== socket)
            if (newRoom.length) {
                this.rooms.set(roomName, newRoom)
            } else {
                this.rooms.delete(roomName)
            }
        })
        socket.on('chat message', msg => {
            const roomName = this.clients.get(socket)
            console.log('chat message: ', msg, '\nin room:', roomName)
            if (!roomName) {
                return
            }
            const room = this.rooms.get(roomName)
            if (!room) {
                return
            }
            console.log('members:', room.length)
            for (let s of room) {
                if (s === socket) {
                    continue
                }
                s.emit('chat message', msg);
            }
        })
    }
}
module.exports = NesServer
