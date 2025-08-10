const os = require('os')
const ifs = os.networkInterfaces()
const ips = {}
for (const n in ifs) {
    if (
        n.match(/^lo\d+$/) ||
        n.match(/^wlan\d+$/) ||
        n.match(/^en\d+$/) ||
        n.match(/^bridge\d+$/) ||
        false
    ) {
        for (const a of ifs[n]) {
            if (a.family === 'IPv4') {
                ips[n] = a.address
                break
            }
        }
    }
}
const netips = Object.values(ips).filter(i => i !== '127.0.0.1')
const e = {
    ips,
    netips
}
// console.log(ifs)
console.log(e)
module.exports = e
