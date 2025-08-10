const runConfig = async (config) => {
  const process = require('process')
  const DOC_ROOT = process.env.DOC_ROOT
  const {
    join,
    normalize,
    resolve,
    extname,
    dirname,
    basename,
    sep,
  } = require('path')
  const { ServerResponse, IncomingMessage } = require('http')
  const getHandlers = async (useHttps) => {
    const {
      access,
      rename,
      stat,
      readFile,
      writeFile,
      readdir,
      mkdir,
      rm,
      rmdir,
      unlink,
      constants,
    } = require('fs/promises')
    const { move, copy } = require('fs-extra')
    const { createReadStream, createWriteStream } = require('fs')
    // const { createServer, ServerResponse, IncomingMessage } = require('http')
    const url = require('url')
    const https = require('https')

    let initSqlJs

    const mimeTypes = require('./thirds/mimeTypes.js')

    const moreMimeTypes = require('./mimeTypes.js')

    const readBody = (req) =>
      new Promise((resolve, reject) => {
        let data = []
        req.on('data', (chunk) => {
          data.push(chunk)
        })
        req.on('error', reject)
        req.on('end', () => {
          resolve(data)
        })
      })

    const getFileName = (req, prefix) => {
      const pathname = req.rePathname
      const fileName = decodeURI(pathname.slice(prefix.length))
      return fileName
    }

    const tryGetFilePath = (req, res, prefix, root) => {
      const fileName = getFileName(req, prefix)
      const filePath = normalize(resolve(join(root, fileName)))

      if (!(filePath === root || filePath.startsWith(root + '/'))) {
        handleNotFound(res)
        return
      }
      return filePath
    }

    const endJson = (res, json) => {
      res.writeHead(200, {
        'Content-Type': mimeTypes.json,
      })
      res.end(JSON.stringify(json))
    }

    const handleNotFound = (res) => {
      res.writeHead(404)
      res.end()
    }

    const handleSuccess = (res) => {
      res.writeHead(200)
      res.end()
    }

    /**@type {(filePath:String, req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const getFileContent = async (filePath, req, res, cacheControl) => {
      const bname = basename(filePath)
      const extension = extname(filePath).slice(1) || bname
      const type =
        mimeTypes[extension] ?? moreMimeTypes[extension] ?? mimeTypes.bin
      const fileStat = await stat(filePath)
      if (!fileStat.isFile()) {
        return handleNotFound(res)
      }
      res.setHeader('Content-Type', type)
      if (config.entryNames.has(bname)) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      } else if (req.method === 'GET' && cacheControl) {
        res.setHeader(
          'Cache-Control',
          cacheControl === true ? config.staticCacheControl : cacheControl,
        )
      }
      const range = req.headers.range

      let readStream
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-')
        const start = parseInt(parts[0], 10)
        let end = parts[1] ? parseInt(parts[1], 10) : fileStat.size - 1
        if (end > fileStat.size - 1) {
          end = fileStat.size - 1
        }
        const chunksize = end - start + 1
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileStat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
        })
        if (req.method === 'HEAD') {
          res.end()
          return
        }
        readStream = createReadStream(filePath, { start, end })
      } else {
        res.writeHead(200, { 'Content-Length': fileStat.size })
        if (req.method === 'HEAD') {
          res.end()
          return
        }
        readStream = createReadStream(filePath)
      }
      readStream.pipe(res)
    }

    /**@type {(filePath:String, req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const getDirContent = async (filePath, req, res, childHandlers) => {
      const files = []
      const pathIncludes = req.headers['path-includes']
      const filter = pathIncludes?.trim()
        ? (f) => f.includes(pathIncludes)
        : () => true
      const recursive = !!req.headers['path-includes-recursive']
      for (const f of await readdir(filePath, { recursive })) {
        if (!filter(f)) {
          continue
        }
        const p = join(filePath, f)
        try {
          const fileStat = await stat(p)
          if (fileStat.isDirectory()) {
            files.push({ name: f, type: 'directory' })
            continue
          }
          if (fileStat.isFile()) {
            files.push({ name: f, type: 'file', size: fileStat.size })
            continue
          }
        } catch {}
      }
      files.push(
        ...childHandlers
          .filter(filter)
          .map((name) => ({ name, type: 'directory' })),
      )
      endJson(res, files)
    }

    const fileCacheTask = {}

    const cacheFile = async (req, prefix, root, reverseCache) => {
      const fileName = getFileName(req, prefix)
      const filePath = normalize(resolve(join(root, fileName)))
      if (!fileCacheTask[filePath]) {
        const foler = dirname(filePath)
        await mkdir(foler, { recursive: true, force: true })
        const tempFilePath = filePath + '.downloading'
        const file = createWriteStream(tempFilePath)
        fileCacheTask[filePath] = new Promise((resolve) => {
          const succ = async () => {
            await rename(tempFilePath, filePath)
            resolve(true)
          }
          const protocol = 'https://'
          const proxyUrl =
            protocol === 'https://'
              ? process.env.HTTPS_PROXY
              : process.env.HTTP_PROXY
          const options = {
            headers: {
              'user-agent':
                'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
            },
          }
          if (proxyUrl) {
            const { HttpsProxyAgent } = require('https-proxy-agent')
            const agent = new HttpsProxyAgent(proxyUrl)
            options.agent = agent
          }
          const fromUrl =
            protocol +
            (typeof reverseCache === 'string' ? reverseCache : '') +
            fileName.replace(/^\/+/, '')
          console.log(
            `Try Cache: ${filePath} from:\n${fromUrl}, use: ${proxyUrl}`,
          )
          https
            .get(fromUrl, options, function (response) {
              if (response.headers['content-encoding']) {
                const { pipeline } = require('stream')
                const zlib = require('zlib')
                const gzip = zlib.createGunzip()
                pipeline(response, gzip, file, (err) => {
                  if (err) {
                    console.log(
                      'Cached failed: ' + filePath + '\nError:\n' + err,
                    )
                    resolve(false)
                  } else {
                    succ()
                  }
                })
              } else {
                response.pipe(file)
                file.on('finish', function () {
                  file.close(() => {
                    succ()
                  })
                })
              }
            })
            .on('error', async function (err) {
              console.log(err)
              // await unlink(tempFilePath)
              resolve(false)
            })
        })
      }
      return await fileCacheTask[filePath]
    }

    /**@type {({prefix:String,root:String })=>(req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const handleFs =
      ({ prefix, root, cacheControl, reverseCache }) =>
      async (req, res, childHandlers) => {
        if (req.method === 'GET' || req.method === 'HEAD') {
          const filePath = tryGetFilePath(req, res, prefix, root)
          if (!filePath) {
            return
          }
          let fileStat
          try {
            fileStat = await stat(filePath)
          } catch (err) {
            if (
              err?.code === 'ENOENT' &&
              reverseCache &&
              (await cacheFile(req, prefix, root, reverseCache))
            ) {
            } else {
              handleNotFound(res)
              return
            }
            fileStat = await stat(filePath)
          }
          if (fileStat.isFile()) {
            return await getFileContent(filePath, req, res, cacheControl)
          }
          if (!reverseCache?.nodir && fileStat.isDirectory()) {
            if (req.method === 'HEAD') {
              res.setHeader('Content-Type', 'application/jsondir+json')
              res.writeHead(200)
              res.end()
              return
            }
            return await getDirContent(filePath, req, res, childHandlers)
          }
        }

        // use for create folder, move file etc...
        if (req.method === 'PUT') {
          const filePath = tryGetFilePath(req, res, prefix, root)
          if (!filePath) {
            return
          }
          let moveFrom = req.headers['move-from']
          const copyFile = moveFrom && req.headers['copy-file'] === 'true'
          const moveOverride =
            moveFrom && req.headers['move-override'] === 'true'
          if (moveFrom) {
            moveFrom = decodeURI(moveFrom)
            if (!moveFrom.startsWith(prefix)) {
              handleNotFound(res)
              return
            }
            moveFrom = moveFrom.slice(prefix.length)
            moveFrom = normalize(resolve(join(root, moveFrom)))
            if (!moveFrom.startsWith(root + '/')) {
              handleNotFound(res)
              return
            }
            try {
              if (
                !(await access(moveFrom)
                  .then(() => true)
                  .catch(() => false))
              ) {
                handleNotFound(res)
                return
              }
              if (
                !moveOverride &&
                (await access(filePath)
                  .then(() => true)
                  .catch(() => false))
              ) {
                handleNotFound(res)
                return
              }
              if (copyFile) {
                await copy(moveFrom, filePath)
              } else {
                await move(moveFrom, filePath, { overwrite: true })
              }

              res.writeHead(200)
              res.end()
              return
            } catch (error) {
              console.log(error)
              handleNotFound(res)
              return
            }
            return
          }
          await mkdir(filePath, { recursive: true })
          res.writeHead(200)
          res.end()
          return
        }

        if (req.method === 'POST') {
          const filePath = tryGetFilePath(req, res, prefix, root)
          if (!filePath) {
            return
          }
          const buffer = await readBody(req)
          const foler = dirname(filePath)
          await mkdir(foler, { recursive: true })
          await writeFile(filePath, buffer)
          res.writeHead(200)
          res.end()
          return
        }

        if (req.method === 'DELETE') {
          const filePath = tryGetFilePath(req, res, prefix, root)
          if (!filePath) {
            return
          }
          const fileStat = await stat(filePath)
          if (fileStat.isFile()) {
            await rm(filePath, { force: true })
            res.writeHead(200)
            res.end()
            return
          }
          if (fileStat.isDirectory()) {
            await rmdir(filePath)
            res.writeHead(200)
            res.end()
            return
          }
          handleNotFound(res)
          return
        }

        handleNotFound(res)
      }

    /**@type {({prefix:String,root:String })=>(req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const handleSql =
      ({ prefix, root }) =>
      async (req, res) => {
        if (req.method !== 'POST' && req.method !== 'PUT') {
          return handleNotFound()
        }
        const filePath = tryGetFilePath(req, res, prefix, root)
        if (!filePath) {
          return
        }
        const query = String(await readBody(req))
        const buffer = await readFile(filePath)
        initSqlJs = initSqlJs ?? require('./thirds/sql.js')
        const SQL = await initSqlJs({})
        const db = new SQL.Database(buffer)
        const result = db.exec(query)
        const modified = db.getRowsModified()
        if (modified) {
          const data = db.export()
          const buffer = Buffer.from(data)
          await writeFile(filePath, buffer)
        }
        db.close()
        endJson(res, result)
      }

    const getRequestBodyAsBuffer = (req) => {
      return new Promise((resolve, reject) => {
        const chunks = []
        req.on('data', (chunk) => {
          chunks.push(chunk)
        })
        req.on('end', () => {
          resolve(Buffer.concat(chunks))
        })
        req.on('error', (err) => {
          reject(err)
        })
      })
    }

    /**@type {({prefix:String,root:String })=>(req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const handleApi =
      ({ prefix }) =>
      async (req, res) => {
        const api = getFileName(req, prefix).slice(1)
        console.log(`api request: ${api}`)
        switch (api) {
          case 'restart':
            handleSuccess(res)
            restart()
            return
          case 'w3gparse':
            {
              const W3GReplay = require('w3gjs').default
              const fs = require('fs/promises')
              const path = require('path')
              const os = require('os')

              if (req.method !== 'POST') {
                res.writeHead(405, { 'Content-Type': 'text/plain' })
                res.end('Method Not Allowed: Please POST the w3g file.')
                return
              }

              let tempFilePath = null
              try {
                const fileBuffer = await getRequestBodyAsBuffer(req)
                if (fileBuffer.length === 0) {
                  res.writeHead(400, { 'Content-Type': 'text/plain' })
                  res.end('Bad Request: Empty request body.')
                  return
                }

                const tempDir = os.tmpdir()
                tempFilePath = path.join(
                  tempDir,
                  `replay-${Date.now()}-${Math.round(Math.random() * 1e9)}.w3g`,
                )

                await fs.writeFile(tempFilePath, fileBuffer)

                const parser = new W3GReplay()
                const result = await parser.parse(tempFilePath)

                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify(result, null, 2))
              } catch (error) {
                console.error('Error parsing w3g file:', error)
                const errorMessage =
                  error instanceof Error
                    ? error.message
                    : 'An unknown error occurred.'
                res.writeHead(500, { 'Content-Type': 'text/plain' })
                res.end(`Failed to parse W3G file: ${errorMessage}`)
              } finally {
                if (tempFilePath) {
                  try {
                    await fs.unlink(tempFilePath)
                    console.log(`Cleaned up temp file: ${tempFilePath}`)
                  } catch (cleanupError) {
                    console.error(
                      `Failed to clean up temp file ${tempFilePath}:`,
                      cleanupError,
                    )
                  }
                }
              }
            }
            return
          default:
            handleNotFound(res)
        }
      }

    /**@type {({prefix:String,root:String })=>(req:IncomingMessage, res:ServerResponse<IncomingMessage>&{req: IncomingMessage}) => Void} */
    const handleProxy =
      ({ prefix }) =>
      async (req, res) => {
        const { URL } = require('url')
        const targetUrl = new URL(req.reUrl.slice(prefix.length + 1))

        let http
        let proxyUrl
        switch (targetUrl.protocol) {
          case 'http:':
            http = require('http')
            break
          case 'https:':
            http = require('https')
            proxyUrl = process.env.HTTPS_PROXY
            break
          default:
            break
        }
        if (!http) {
          handleNotFound(res)
          return
        }

        const options = {
          hostname: targetUrl.hostname,
          port: targetUrl.port || 443,
          path: targetUrl.pathname + targetUrl.search,
          method: req.method,
          headers: { ...req.headers },
        }

        for (const todel of [
          'host',
          'connection',
          'cookie',
          'origin',
          'referer',
          'authorization',
        ]) {
          delete options.headers[todel]
        }
        const CUSTOME_HEADER_PREFIX = 'x-proxy-'
        const customHeaders = Object.keys(options.headers).filter((h) =>
          h.startsWith(CUSTOME_HEADER_PREFIX),
        )
        for (const h of customHeaders) {
          const v = options.headers[h]
          delete options.headers[h]
          options.headers[h.slice(CUSTOME_HEADER_PREFIX.length)] = v
        }

        if (proxyUrl) {
          const { HttpsProxyAgent } = require('https-proxy-agent')
          const agent = new HttpsProxyAgent(proxyUrl)
          options.agent = agent
        }
        const proxyReq = http.request(options, (proxyRes) => {
          const headers = { ...proxyRes.headers }
          for (const todel of ['set-cookie']) {
            delete headers[todel]
          }
          res.writeHead(proxyRes.statusCode, headers)
          proxyRes.pipe(res)
          req.on('close', () => {
            proxyRes.destroy()
          })

          req.on('error', (error) => {
            console.log(error)
            proxyRes.destroy()
          })
        })

        proxyReq.on('error', (err) => {
          console.log('proxyReq', err)
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain' })
          }
          res.end(
            `Proxy Error: Could not connect to target server (${err.message})`,
          )
        })
        req.pipe(proxyReq)
        res.on('close', () => {
          proxyReq.destroy()
        })

        req.on('error', (err) => {
          console.log('proxyReq', err)
          proxyReq.destroy()
        })
      }

    const handleError =
      ({ prefix, root }) =>
      async (req, res) => {
        handleNotFound(res)
      }

    const allHandlers = {
      api: handleApi,
      proxy: handleProxy,
      fs: handleFs,
      sql: handleSql,
      error: handleError,
    }

    const handlers = [
      {
        prefix: '/static',
        root: '../static',
      },
      { type: 'api', prefix: '/api' },
      config.proxy ? { type: 'proxy', prefix: '/proxy' } : undefined,
      ...config.handlers,
      { type: 'error', prefix: '' },
    ]
      .filter((i) => i)
      .map(({ type, prefix, root, reverseCache, cacheControl, pwdRoot }) => {
        return [
          prefix,
          allHandlers[type ?? 'fs']({
            prefix,
            root:
              root &&
              normalize(
                resolve(!pwdRoot && DOC_ROOT ? join(DOC_ROOT, root) : root),
              ),
            cacheControl:
              true || useHttps
                ? (cacheControl ?? config.defaultCacheControl)
                : false,
            reverseCache,
          }),
          { prefix },
        ]
      })

    for (const [_, _2, h] of handlers) {
      if (!h.prefix) {
        continue
      }
      h.prefixDir = dirname(h.prefix)
      h.prefixName = basename(h.prefix)
    }
    return handlers
  }

  let authorized = new Set()
  let passwd
  const tryLogin = async (https, req, res) => {
    if (https?.passwd) {
      if (!passwd) {
        const { readFile } = require('fs/promises')
        const str = await readFile(
          DOC_ROOT ? join(DOC_ROOT, https.passwd) : https.passwd,
          'utf8',
        )
        passwd = JSON.parse(str)
      }
      const authheader = req.headers.authorization
      if (authorized.has(authorized)) {
        return true
      }
      const resNotAuth = (res) => {
        res.setHeader('WWW-Authenticate', 'Basic')
        res.writeHead(401)
        res.end()
      }
      if (!authheader) {
        return resNotAuth(res)
      }
      const [user, pass] = new Buffer.from(authheader.split(' ')[1], 'base64')
        .toString()
        .split(':')

      if (!passwd[user] || passwd[user] !== pass) {
        console.error(`User ${user} login failed.`)
        return resNotAuth(res)
      }
      authorized.add(authheader)
      return true
    }
    return true
  }

  const handleReq = (https) => {
    let handlers

    return async (req, res) => {
      if (!(await tryLogin(https, req, res))) {
        return
      }
      handlers = handlers ?? (await getHandlers(https))
      let [pathname, ...others] = decodeURI(req.url).split('?')
      const query = others.join('')
      if (pathname === '/' && config.index) {
        res.writeHead(302, {
          Location: config.index,
        })
        res.end()
        return
      }
      for (const { from, to } of config.handlerRedirects) {
        if (pathname === from || pathname.startsWith(from + '/')) {
          pathname = to + pathname.slice(from.length)
          break
        }
      }
      req.rePathname = pathname
      req.reUrl = pathname + (query ? `?${query}` : '')
      const childHandlers = []
      const pathname_noslash = pathname.replace(/\/*$/, '')
      for (const [prefix, _, h] of handlers) {
        if (prefix !== pathname_noslash && h.prefixDir === pathname_noslash) {
          childHandlers.push(h.prefixName)
        }
      }
      for (const [prefix, h] of handlers) {
        if (pathname === prefix || pathname.startsWith(prefix + '/')) {
          try {
            await h(req, res, childHandlers)
            return
          } catch (e) {
            console.log(e)
          }
        }
      }
      try {
        res.end()
      } catch {}
      console.log('Unhandled exception.', Date.now(), req.url)
    }
  }

  let hostnames = config.hostname
  if (typeof hostnames === 'string') {
    hostnames = [
      { hostname: hostnames, port: config.port, https: config.https },
    ]
  }
  if (!hostnames?.length) {
    if (config.https) {
      hostnames = require('./ips').netips.map((hostname) => ({
        hostname,
        port: config.port,
        https: config.https,
      }))
    } else {
      hostnames = []
    }
    hostnames.push({ hostname: '127.0.0.1', port: config.port, https: false })
  }
  const servers = []
  const restart = async () => {
    const process = require('node:process')
    try {
      console.log('About to close...')
      await new Promise((resolve) => setTimeout(resolve, 50))
      for (const { server } of servers) {
        await new Promise((resolve) => server.close(resolve))
      }
      console.log('HTTP server closed')
      const { spawn } = require('node:child_process')
      const child = spawn(process.argv[0], process.argv.slice(1), {
        detached: true,
        stdio: 'inherit',
      })
      child.unref()
      console.log('new HTTP server opened')
    } catch (e) {
      console.log(e)
    }
    process.exit()
  }
  const createSingleServer = async (hostname, port, useHttps) => {
    if (useHttps) {
      let options
      try {
        const { readFile } = require('fs/promises')
        const certsRoot = config.certsRoot ?? ''

        const pemPrefix = join(
          DOC_ROOT ? join(DOC_ROOT, certsRoot) : certsRoot,
          hostname ? `${hostname}.` : '',
        )
        options = {
          key: await readFile(`${pemPrefix}key.pem`),
          cert: await readFile(`${pemPrefix}cert.pem`),
        }
      } catch (e) {
        console.log(`Invalid cert for ${hostname}\n${e}`)
        return
      }
      server = require('https').createServer(options, handleReq(useHttps))
    } else {
      server = require('http').createServer(handleReq(useHttps))
    }
    return { server, hostname, port, useHttps }
  }

  for (const { hostname, port, https } of hostnames) {
    const server = await createSingleServer(hostname, port, https)
    if (server) {
      servers.push(server)
    }
  }

  if (Object.keys(config.socket?.services ?? {}).length) {
    const sservers = {}
    for (const { server, hostname, port, useHttps } of servers) {
      const hostnames =
        hostname === '127.0.0.1' || hostname === 'localhost'
          ? ['127.0.0.1', 'localhost']
          : [hostname]
      const isDefaultPort =
        (useHttps && port == 443) || (!useHttps && port == 80)
      const portString = isDefaultPort ? '' : `:${port}`
      const serverOrigins = new Set(
        hostnames.map(
          (h) => `${useHttps ? 'https' : 'http'}://${h}${portString}`,
        ),
      )
      new require('socket.io')(server, config.socket.options).on(
        'connection',
        (socket) => {
          for (const name in config.socket.services) {
            socket.on(name, (...args) => {
              if (
                socket.handshake.headers.origin &&
                !serverOrigins.has(socket.handshake.headers.origin) &&
                !config.socket.services[name].cors
              ) {
                socket.disconnect()
                return
              }
              if (!sservers[name]) {
                const { src, options } = config.socket.services[name]
                const Server = require(src)
                sservers[name] = new Server(
                  config.socket.services[name].cors
                    ? Object.assign({}, options, { serverOrigins })
                    : options,
                )
              }
              sservers[name].connect(socket, ...args)
            })
          }
        },
      )
    }
  }

  for (const { server, hostname, port, useHttps } of servers) {
    if (hostname) {
      server.listen(port, hostname, () => {
        console.log(
          `Server is running on ${useHttps ? 'https' : 'http'}://${hostname}:${port}`,
        )
      })
    } else {
      server.listen(port, () => {
        console.log(
          `Server is running on ${useHttps ? 'https' : 'http'}://0.0.0.0:${port}`,
        )
      })
    }
  }

  if (servers.length) {
    if (process.env.NODELAB === 'true') {
      setTimeout(() => {
        webAppReady()
      }, 0)
    }
  } else {
    console.error('No server running.')
  }
}

module.exports = runConfig
