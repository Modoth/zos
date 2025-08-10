// import '/cdn/sed.js.org/assets/libs/gnu_sed.js'
const ctxPipes = (ctx) => {
  const getCtxProp = (name) => {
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
  const setProperty = (obj, qProp, value) => {
    const tokens = qProp.split('.')
    const lastToken = tokens.pop()
    let current = obj
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]
      current = current[t] = current[t] ?? {}
    }
    current[lastToken] = value
  }

  const setCtxProp = (name, value) => setProperty(ctx, name, value)
  const callOnElement = (f, obj, ...args) => {
    if (obj?.map instanceof Function) {
      return obj.map((e) => callOnElement(f, e, ...args))
    }
    return f(obj, ...args)
  }

  const vars = []

  const wrapCallOnElement = (obj) => {
    const nobj = {}
    for (const p in obj) {
      nobj[p] = (...args) => callOnElement(obj[p], ...args)
    }
    return nobj
  }

  const setAlias = (pipes, alias) => {
    for (const p in alias) {
      const f = pipes[p]
      if (f) {
        for (const a of alias[p]) {
          pipes[a] = f
        }
      }
    }
  }

  const setCounts = (pipes, counts) => {
    for (const c of counts) {
      pipes[c].numArg = true
    }
  }

  const parseJSON = (str) => new Function(`return (${str});`).call()

  const isNum = (i) => {
    const t = typeof i
    return t === 'number' || t === 'bigint'
  }
  const elementPipes = {
    not: (i) => !i,
    urlE: (i, count = 1) => (isNum(i) ? i % count : encodeURIComponent(i)),
    num: (i) => parseFloat(i),
    upper: (str) => str.toUpperCase(),
    lower: (str) => str.toLowerCase(),
    toStr: (i) => String(i),
    toCode: (i) =>
      typeof i === 'string' ? i.codePointAt(0) : String.fromCodePoint(i),
    power: (i, count = 2) => i ** count,
    time: (i, count = 2) =>
      typeof i === 'string' ? i.repeat(count) : i * count,
    devide: (i, count = 2) => i / count,
    inc: (i, count = 1) =>
      typeof i === 'string' ? i + ' '.repeat(count) : i + count,
    neg: (i) => (typeof i === 'string' ? i.trim() : -i),
    parse: (i, ...data) => {
      if (!data.length) {
        return parseJSON(i)
      }
      if (data.length === 1) {
        return parseJSON(data[0])
      }
      return data.map((d) => parseJSON(d))
    },
    call: (i, ...value) => {
      const res = value.map((v) =>
        Function('ctx,x', `with(ctx??{}){return ${v}}`).call(undefined, ctx, i),
      )
      return value.length > 1 ? res : res[0]
    },
  }

  const callOnDepth = {
    convert: (data, ...templates) => {
      const convertOne = (data, template) => {
        try {
          template =
            typeof template === 'string' ? parseJSON(template) : template
          if (isArray(data)) {
            const obj = {}
            const copyTo = (template, obj) => {
              for (const p in template) {
                let ptemp = template[p]
                if (typeof ptemp === 'object') {
                  obj[p] = isArray(ptemp) ? [] : {}
                  copyTo(ptemp, obj[p])
                  continue
                }
                ptemp = String(ptemp)
                const tokens = ptemp.split('.')
                let temp = data
                for (let i of tokens) {
                  temp = temp[i]
                  if (temp === undefined) {
                    break
                  }
                }
                obj[p] = temp
              }
            }
            copyTo(template, obj)
            return obj
          } else {
            const arr = []
            const extract = (template, data) => {
              for (const p in template) {
                let ptemp = template[p]
                if (typeof ptemp === 'object') {
                  extract(ptemp, data[p])
                  continue
                }
                ptemp = parseInt(ptemp)
                if (ptemp >= 0) {
                  arr[ptemp] = data?.[p]
                }
              }
            }
            extract(template, data)
            return arr
          }
        } catch {
          return undefined
        }
      }
      if (!templates.length) {
        return data
      }
      if (templates.length === 1) {
        return convertOne(data, templates[0])
      }

      return data.map((d) => convertOne(data, d))
    },
  }

  const wrapCallOnDepth = (obj) => {
    const nobj = {}
    for (const p in obj) {
      const actualCall = obj[p]
      nobj[p] = (data, ...templates) => {
        let depth = 0
        if (typeof templates[templates.length - 1] === 'number') {
          depth = templates[templates.length - 1]
          templates = templates.slice(0, -1)
        }
        const handleDepth = (d, dp) => {
          if (dp <= 0) {
            if (templates.length === 1) {
              return actualCall(d, templates[0])
            }
            return templates.map((t) => actualCall(d, t))
          }
          return d.map((i) => handleDepth(i, dp - 1))
        }
        return handleDepth(data, depth)
      }
      nobj[p].numArg = true
    }
    return nobj
  }

  const numArgs = {
    ato: ['', ' ', ',', ';', '\t', '\n'],
  }
  const isArray = (i) => i instanceof Array
  const wrapInArr = (data, depth) =>
    depth ? [wrapInArr(data, depth - 1)] : data
  const pipes = Object.assign(
    {},
    wrapCallOnElement(elementPipes),
    wrapCallOnDepth(callOnDepth),
    {
      first: (obj, count = 0) =>
        count >= 0 ? obj[count] : wrapInArr(obj, -count),
      last: (obj, count = 0) => obj[obj.length - count - 1],
      afrom: (i, length) => {
        const na = Array.from(i)
        if (length === undefined) {
          return na
        }
        return [na.slice(0, length), na.slice(length)]
      },
      ato: (obj, count = 0) =>
        obj.reduce((p, i, idx) => {
          if (count === 2) {
            if (idx === 1) {
              p = [p]
            }
            if (idx === obj.length - 1) {
              return [...p, ...i]
            }
            return [...p, i]
          }
          if (isArray(i)) {
            switch (count) {
              case 0:
                return [...p, ...i]
              case 1:
                return Array.from(
                  { length: Math.max(p.length, i.length) },
                  (_, j) => {
                    const a =
                      (idx === 1 ? [p[j]] : p[j]) ?? Array.from({ length: j })
                    return [...a, i[j]]
                  },
                )
              default:
                return [...p, ...i]
            }
          }
          if (isNum(i)) {
            switch (count) {
              case 0:
                return p + i
              case 1:
                return p * i
              case 3:
                return idx === 1
                  ? [p, p + i]
                  : [...p, (p[p.length - 1] ?? 0) + i]
              case 4:
                return idx === 1
                  ? [p, p * i]
                  : [...p, (p[p.length - 1] ?? 1) * i]
              default:
                return p + i
            }
          }
          return p + numArgs.ato[count] + i
        }),
      id: (i, ...value) => {
        if (!value.length) {
          return i
        }
        return value.length === 1 ? value[0] : value
      },
      rev: (i) =>
        i instanceof Array ? i.reverse() : Array.from(i).reverse().join(''),
      sort: (i) => i.sort(),
      set: (i, ...props) => {
        const count = props[0]
        if (typeof count === 'string') {
          if (props.length === 1) {
            setCtxProp(count, i)
          } else {
            props.forEach((p, id) => setCtxProp(p, i[id]))
          }
        } else if (count === undefined) {
          vars.push(i)
        } else if (count < 0) {
          vars.length = 0
        } else {
          vars[count] = i
        }
        return i
      },
      get: (i, ...props) => {
        const count = props[0]
        if (typeof count === 'string') {
          if (props.length === 1) {
            return getCtxProp(count)
          }
          return props.map(getCtxProp)
        }
        if (count === undefined) {
          return vars.pop()
        } else if (count < 0) {
          const a = [...vars]
          vars.length = 0
          return a
        } else {
          return vars[count]
        }
      },
      getAppend: (i, count) => [
        ...i,
        ...(count < 0 ? pipes.get(i, count) : [pipes.get(i, count)]),
      ],
      transpose: (data) => {
        return data[0].map((_, colIndex) => data.map((row) => row[colIndex]))
      },
      range: (data, length) =>
        length === undefined ? [data] : Array.from({ length }, (_, i) => i),
      wrap: (data, output_type, ...strArgs) => ({
        data,
        output_type,
        meta: { strArgs },
      }),
    },
  )

  const counts = [
    'inc',
    'time',
    'devide',
    'ato',
    'afrom',
    'urlE',
    'first',
    'last',
    'power',
    'set',
    'get',
    'getAppend',
    'id',
    'parse',
    'range',
    'call',
  ]
  setCounts(pipes, counts)

  const alias = {
    afrom: ['{'],
    ato: ['}', 'sum'],
    call: ['('],
    devide: ['/'],
    first: ['['],
    get: ['$'],
    getAppend: [':'],
    id: ['='],
    inc: ['+'],
    last: [']'],
    lower: ['u'],
    neg: ['-'],
    not: ['!'],
    num: ['#'],
    parse: ['@'],
    power: ['^', 'pow'],
    range: [')'],
    rev: ['>'],
    set: ['&'],
    sort: ['<'],
    time: ['*'],
    toCode: ['.'],
    toStr: ['"'],
    transpose: ["'"],
    upper: ['U'],
    urlE: ['mod', '%'],
    wrap: ['?'],
    convert: ['~'],
  }

  setAlias(pipes, alias)
  return pipes
}

export default ctxPipes
