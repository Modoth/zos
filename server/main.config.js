const process = require('process')
const socket = require('./configs/socket.js')
const handlers = require('./configs/handlers.js')
module.exports = {
  port: 8888,
  index: '/static/entry.html',
  entryNames: new Set([
    'entry.html',
    'javascript-worker.js',
    'transformers.js',
    'pdf.worker.min.mjs',
    'pdf.worker.mjs'
  ]),
  certsRoot: '../../certs',
  ...handlers,
  proxy: {},
  defaultCacheControl: true,
  staticCacheControl: 'public, max-age=31557600',
  socket,
}
