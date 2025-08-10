const config = require('./main.config.js')
const runConfig = require('./main.js')
config.hostname = '127.0.0.1'
runConfig(config)
