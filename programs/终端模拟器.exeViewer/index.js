document.addEventListener('DOMContentLoaded', async () => {
  window.$window.toggleFullscreen({ noBorder: true })
  const options = {
    cursorBlink: true,
    macOptionIsMeta: true,
    fontSize: 14,
    fontFamily:
      'SFMono-Regular, Consolas, "Liberation Mono", Menlo, Courier, monospace',
    allowProposedApi: true, // Required for fitAddon.proposeDimensions if used
  }
  // Initialize xterm.js
  const term = new Terminal(options)
  const termInput = new Terminal(options)

  const tcontainer = document.getElementById('term-container')
  const terminalContainerInput = document.getElementById('term-container-input')

  term.open(tcontainer)
  termInput.open(terminalContainerInput)
  let fitAddon = new FitAddon.FitAddon()
  let fitAddonInput = new FitAddon.FitAddon()
  term.loadAddon(fitAddon)
  term.loadAddon(
    new ImageAddon.ImageAddon({
      enableSizeReports: true,
      pixelLimit: 16777216,
      sixelSupport: true, // enable sixel support
      sixelScrolling: true, // whether to scroll on image output
      sixelPaletteLimit: 256, // initial sixel palette size
      sixelSizeLimit: 25000000, // size limit of a single sixel sequence
      storageLimit: 128, // FIFO storage limit in MB
      showPlaceholder: true, // whether to show a placeholder for evicted images
      iipSupport: true, // enable iTerm IIP support
      iipSizeLimit: 20000000, // size limit of a single IIP sequence
    }),
  )
  termInput.loadAddon(fitAddonInput)
  const tc = {
    HEADER: '\033[95m',
    OKBLUE: '\033[94m',
    OKCYAN: '\033[96m',
    OKGREEN: '\033[92m',
    WARNING: '\033[93m',
    FAIL: '\033[91m',
    ENDC: '\033[0m',
    BOLD: '\033[1m',
    UNDERLINE: '\033[4m',
  }
  let socket = io()

  const { decode, args, resize } = await (async () => {
    const env = (await $config?.envName?.()) ?? 'default'
    switch (env) {
      // case 'mac': {
      //   const decoder = new TextDecoder()
      //   return {
      //     decode: (i) => decoder.decode(i),
      //     args: ['tcp', '192.168.3.210', '8001'],
      //   }
      // }
      default: {
        // const content = new TextDecoder().decode(await window.$file.read())
        // debugger
        const path = await window.$file.path()
        const name = path
          .split('/')
          .pop()
          .replace(/\.exe(\.\w+)?$/, '')
        return {
          decode: (i) => i,
          args: ['pty', false, name],
          resize: (dims) => ['resize', dims.cols, dims.rows],
        }
      }
    }
  })()

  socket.on('stdout', (data) => {
    term.write(decode(data))
  })
  socket.on('stderr', (data) => {
    term.write(`${tc.FAIL}${decode(data)}${tc.ENDC}`)
  })
  socket.on('exit', (data) => {
    console.log(data)
  })
  socket.on('disconnect', (data) => {
    socket = undefined
  })

  termInput.onData((data) => {
    switch (data) {
      case '\r':
        data = '\n'
        break
      case '\x7F':
        data = '\b \b'
        break
      default:
        break
    }
    socket.emit('stdin', data)
  })
  term.attachCustomKeyEventHandler(() => {
    terminalContainerInput.classList.remove('disabled')
    termInput.focus()
    return false
  })
  terminalContainerInput.onclick = () => {
    terminalContainerInput.classList.add('disabled')
    term.focus()
  }

  socket.emit(...args)
  term.focus()
  termInput.focus()
  const fitTerminal = () => {
    const dims = fitAddon.proposeDimensions()
    if (dims) {
      termInput.resize(dims.cols, dims.rows)
      term.resize(dims.cols, dims.rows)
      if (resize) {
        socket.emit(...resize(dims))
      }
    }
  }

  window.addEventListener('resize', fitTerminal)
  setTimeout(fitTerminal, 0)
})
