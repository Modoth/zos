import ctxPipes from './pipes.js'

const parseDotObject = async (str, ctx, nl) => {
  if (!str) {
    return {}
  }
  const arg = {}
  let currents = [arg]
  const sections = str.split(/(?:(?<==|:)\n)|(?:\n\n\n)/)
  const reg =
    /^(?<dots>\.*)?(?<neg>!)?(?<qname>[^:=]*)(?:(?<equal>=|:)(?<value>.*)?)?/
  const tokenSep = nl ? /\n/ : /\s/
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i]
    const maybe = sec.match(/(=|:)$/)
    const tokens = sec
      .split(tokenSep)
      .map((i) => i.trim())
      .filter((i) => i)
    for (let j = 0; j < tokens.length; j++) {
      const token = tokens[j]
      const match = token.match(reg)
      const names = match?.groups?.qname?.split('.')
      const dots = match.groups.dots ?? ''
      if (dots.length === 0) {
        currents = [arg]
      } else if (dots.length > 1) {
        currents = currents.slice(0, 1 - dots.length)
      }
      if (!currents.length) {
        currents = [arg]
      }
      const neg = match.groups.neg
      let value = match.groups.value
      if (
        match.groups.equal &&
        match.groups.value === undefined &&
        j == tokens.length - 1 &&
        maybe
      ) {
        i++
        value = sections[i]
      }
      if (value === undefined && names.$() !== '' && !match.groups.equal) {
        value = true
      } else if (match.groups.equal === '=') {
        value = await replaceContent(value, ctx)
      }
      if (neg) {
        value = !value
      }
      let current = currents[currents.length - 1]
      for (let i = 0; i < names.length - 1; i++) {
        const name = names[i]
        if (name.match(/^\d+$/) && !Object.keys(current).length) {
          currents[currents.length - 1] = current = []
          if (currents.length > 1) {
            currents[currents.length - 2][names[i - 1]] = current
          }
        }
        current[name] = current[name] || {}
        current = current[name]
        currents.push(current)
      }
      const lastName = names[names.length - 1] || ''
      if (
        (!lastName || lastName.match(/^\d+$/)) &&
        !Object.keys(current).length
      ) {
        currents[currents.length - 1] = current = []
        if (currents.length > 1) {
          currents[currents.length - 2][names[names.length - 2]] = current
        }
      }
      current[lastName || current.length || 0] = value
    }
  }
  return arg
}

const handlePipes = async (pipeGroups, res, ctx) => {
  const pipeFuncs = ctxPipes(ctx)
  if (!pipeGroups?.length) {
    return res
  }
  pipeFuncs.$?.(undefined, -1)
  for (const pipes of pipeGroups
    .split(/(?<!\\)\|/)
    .map((i) => i.trim().replaceAll('\\|', '|'))
    .filter((i) => i)) {
    if (pipes.match(/;/)) {
      const pipesArr = pipes
        .split(';')
        .map((i) => i.trim())
        .filter((i) => i)
        .map((l) =>
          l
            .trim()
            .match(
              /^(?<numArg>\d+(?:\.\d+)?)?(?<pipe>.+?)(?:(?<sep>(?:,|\s|_|=))(?<args>.*))?$/,
            ),
        )
      for (let {
        groups: { numArg, pipe, sep, args },
      } of pipesArr) {
        if (!pipeFuncs[pipe]) {
          return undefined
        }

        if (typeof pipeFuncs[pipe] === 'string') {
          if (typeof res === 'string') {
            res = res.replaceAll(/^(?:.|\s)*$/g, pipeFuncs[pipe])
          }
          continue
        }
        args = args.trim()
        if (sep === '_') {
          args = [args]
        } else if (sep === ',') {
          args = args
            .split(',')
            .map((i) => i.trim())
            .filter((i) => i !== '')
        } else if (sep === ' ') {
          args = args.split(' ').map((i) => i.trim())
        } else if (sep === '=') {
          args = await replaceContent(args, ctx)
          if (!(args instanceof Array)) {
            args = [args]
          }
        }
        if (numArg !== undefined) {
          numArg = parseInt(numArg)
        }
        if (pipeFuncs[pipe].numArg) {
          let nargs
          if (~args.indexOf('_')) {
            nargs = args.map((i) => (i === '_' ? res : i))
          } else {
            nargs = [res, ...args]
          }
          if (numArg === undefined) {
            res = await pipeFuncs[pipe]?.(...nargs)
          } else {
            res = await pipeFuncs[pipe]?.(...nargs, numArg)
          }
        } else {
          numArg = numArg ?? 1
          for (let i = 0; i < numArg; i++) {
            let nargs
            if (~args.indexOf('_')) {
              nargs = args.map((i) => (i === '_' ? res : i))
            } else {
              nargs = [res, ...args]
            }
            res = await pipeFuncs[pipe]?.(...nargs)
          }
        }
      }
    } else {
      for (const p of Array.from(
        pipes.matchAll(/(?<numArg>-?\d+(?:\.\d+)?)?(?<pipe>\D)/g),
      )) {
        let { numArg, pipe } = p.groups
        if (!pipeFuncs[pipe]) {
          return undefined
        }
        numArg = numArg?.length ? parseFloat(numArg) : undefined
        if (pipeFuncs[pipe].numArg) {
          if (numArg === undefined) {
            res = await pipeFuncs[pipe](res)
          } else {
            res = await pipeFuncs[pipe](res, numArg)
          }
        } else {
          numArg = numArg ?? 1
          for (let i = 0; i < numArg; i++) {
            res = await pipeFuncs[pipe](res)
          }
        }
      }
    }
  }
  return res
}

const replaceContent = async (str, ctx, type = undefined) => {
  let content = str
  if (type === undefined) {
    type = str[0]
    content = str.slice(1)
  }

  if (!content.length) {
    return
  }
  const handleVar = (name) => {
    const paths = name.split('.')
    let obj = ctx
    for (const p of paths) {
      const t = typeof obj
      if (t === 'object' || t === 'string') {
        obj = obj[p]
        continue
      }
      return undefined
    }
    return obj
  }
  switch (type) {
    case '"':
    case "'":
      return content.replaceAll(type, ' ')
    case '#':
      return parseFloat(content)
    // case '%': {
    //   const fn_gnu_sed = await context.loadLib('fn_gnu_sed')
    //   return (str) => fn_gnu_sed(str, content)
    // }
    // case '^': {
    //   const fn_mawk = await context.loadLib('fn_mawk')
    //   return (str) => fn_mawk(str, content)
    // }
    case '&':
      return content.toLowerCase() === 'true'
    // case '+':
    //   return await context.executeMath(content, meta)
    case ':':
      return new Date(content)
    case '|': {
      const match = content.match(/^(?:(?<pipes>.*?)\|<)?(?<data>.*)$/)
      let { pipes, data } = match.groups
      if (pipes === undefined) {
        pipes = data
        data = ''
      }
      const res = await replaceContent(data, ctx)
      return await handlePipes(pipes, res, ctx)
    }
    // case '(': {
    //   const match = content.match(
    //     /^(?<arg>(?<plugin>\S+)(?:\s+.*?)?)\)\s*(?<data>(\s|.)*)$/,
    //   )
    //   if (!match) {
    //     return
    //   }
    //   const arg = await context.parseArg(match.groups.arg, additionalCtx)
    //   const data = await context.loadDataFrom(
    //     match.groups.data,
    //     arg,
    //     additionalCtx,
    //   )
    //   return {
    //     output_type: match.groups.plugin,
    //     data: data,
    //     meta: { arg },
    //   }
    // }
    // case '>':
    //   loadDataExecutor =
    //     loadDataExecutor ||
    //     new (await import(`./plugins/langs/javascript-locale.js`)).default()
    //   return (await loadDataExecutor.execute(content, meta)).output
    // case '/':
    //   return await (await fetch(replaceUrl(content))).text()
    case '@':
      try {
        return new Function(`return (${content});`).call()
      } catch {
        return undefined
      }
    case '.':
      return await parseDotObject(content, ctx)
    case ',': {
      const type = content[0]
      return await Promise.all(
        content
          .slice(1)
          .split(',')
          .map((i) => replaceContent(i.trim(), ctx, type)),
      )
    }
    case ';': {
      const type = content[0]
      return await Promise.all(
        content
          .slice(1)
          .split(';')
          .map((s) =>
            Promise.all(
              s.split(',').map((i) => replaceContent(i.trim(), ctx, type)),
            ),
          ),
      )
    }
    case '$':
      return handleVar(content)
    default:
      return handleVar(str)
  }
}

const evaluate = async (code, ctx) => {
  if (code[0] === '.' && code.match(/\n[^$]/)) {
    return await parseDotObject(code.slice(1), ctx, true)
  }
  return await replaceContent(code, ctx)
}
window.configEvaluate = async (code, ctx) => {
  const res = await evaluate(code, ctx)
  console.log('evaluate: ', code)
  console.log(res)
  return res
}
export default evaluate
