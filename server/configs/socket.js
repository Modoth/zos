const socat = require('./socat.exec.js')
const lspPwd = `../npm/lsp`
module.exports = {
  options: {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
      credentials: false,
    },
  },
  services: {
    msgchannel: { src: './sockets/nes.msgchannel.js', cors: true },
    nes: { src: './sockets/nes.socket.js' },
    lsp: {
      disabled: true, // moved to client side
      src: './sockets/lsp.socket.js',
      options: {
        langs: {
          javascript: {
            cmd: 'npx',
            args: ['typescript-language-server', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
          python3: {
            cmd: 'npx',
            args: ['pyright-langserver', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
        },
        alias: {
          typescript: 'javascript',
          python: 'python3',
        },
      },
    },
    tcp: {
      src: './sockets/tcp.socket.js',
      options: {},
    },
    exec: {
      src: './sockets/exec.socket.js',
      options: {
        cmds: ['wolfram', 'evcxr'],
        alias: {
          socat,
          wolfram: {
            sendString: true,
          },
          evcxr: {
            sendString: true,
          },
          'lsp-python': {
            cmd: 'npx',
            args: ['pyright-langserver', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
          'lsp-python3': {
            cmd: 'npx',
            args: ['pyright-langserver', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
          'lsp-javascript': {
            cmd: 'npx',
            args: ['typescript-language-server', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
          'lsp-typescript': {
            cmd: 'npx',
            args: ['typescript-language-server', '--stdio'],
            options: {
              cwd: lspPwd,
            },
          },
        },
      },
    },
    pty: {
      src: './sockets/pty.socket.js',
      options: {
        cmds: [
          'dev.sh',
          'wolfram',
          'evcxr',
          'node',
          'bash',
          'python',
          'sage',
          'llama',
        ],
        // alias: {
        //   ll: {
        //     command: 'ls',
        //     args: ['-l'],
        //   },
        //   'test.sh': {},
        // },
      },
    },
  },
}


