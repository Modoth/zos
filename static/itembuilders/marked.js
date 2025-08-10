import { marked } from '../thirds/marked.js'
const fixedSymbol = Symbol()
const fixMarked = (name, Class) => {
  if (!marked[name]?.prototype || marked[name].prototype[fixedSymbol]) {
    return
  }
  marked[name].prototype[fixedSymbol] = true
  const ignoreMethods = new Set(['constructor'])
  Object.getOwnPropertyNames(Class.prototype)
    .filter((i) => !ignoreMethods.has(i))
    .forEach((method) => {
      marked[name].prototype[method] = Class.prototype[method]
    })
}

const other = {
  percentDecode: /%25/g,
}
function cleanUrl(href) {
  try {
    href = encodeURI(href).replace(other.percentDecode, '%')
  } catch {
    return null
  }
  return href
}
class _Parser {
  async parse(n, r = !0) {
    let s = ''
    for (let t = 0; t < n.length; t++) {
      var e = n[t]
      if (
        this.options.extensions &&
        this.options.extensions.renderers &&
        this.options.extensions.renderers[e.type]
      ) {
        var i = e,
          l = await this.options.extensions.renderers[i.type].call(
            { parser: this },
            i,
          )
        if (
          !1 !== l ||
          ![
            'space',
            'hr',
            'heading',
            'code',
            'table',
            'blockquote',
            'list',
            'html',
            'paragraph',
            'text',
          ].includes(i.type)
        ) {
          s += l || ''
          continue
        }
      }
      var a = e
      switch (a.type) {
        case 'space':
          s += await this.renderer.space(a)
          continue
        case 'hr':
          s += await this.renderer.hr(a)
          continue
        case 'heading':
          s += await this.renderer.heading(a)
          continue
        case 'code':
          s += await this.renderer.code(a)
          continue
        case 'table':
          s += await this.renderer.table(a)
          continue
        case 'blockquote':
          s += await this.renderer.blockquote(a)
          continue
        case 'list':
          s += await this.renderer.list(a)
          continue
        case 'html':
          s += await this.renderer.html(a)
          continue
        case 'paragraph':
          s += await this.renderer.paragraph(a)
          continue
        case 'text': {
          var o
          let e = await this.renderer.text(a)
          for (; t + 1 < n.length && 'text' === n[t + 1].type; )
            (o = n[++t]), (e += '\n' + (await this.renderer.text(o)))
          s += r
            ? await this.renderer.paragraph({
                type: 'paragraph',
                raw: e,
                text: e,
                tokens: [{ type: 'text', raw: e, text: e }],
              })
            : e
          continue
        }
        default:
          var c = 'Token with "' + a.type + '" type was not found.'
          if (this.options.silent) return console.error(c), ''
          throw new Error(c)
      }
    }
    return s
  }

  async parseInline(t, n) {
    n = n || this.renderer
    let r = ''
    for (let e = 0; e < t.length; e++) {
      var s = t[e]
      if (
        this.options.extensions &&
        this.options.extensions.renderers &&
        this.options.extensions.renderers[s.type]
      ) {
        var i = await this.options.extensions.renderers[s.type].call(
          { parser: this },
          s,
        )
        if (
          !1 !== i ||
          ![
            'escape',
            'html',
            'link',
            'image',
            'strong',
            'em',
            'codespan',
            'br',
            'del',
            'text',
          ].includes(s.type)
        ) {
          r += i || ''
          continue
        }
      }
      var l = s
      switch (l.type) {
        case 'escape':
          r += await n.text(l)
          break
        case 'html':
          r += await n.html(l)
          break
        case 'link':
          r += await n.link(l)
          break
        case 'image':
          r += await n.image(l)
          break
        case 'strong':
          r += await n.strong(l)
          break
        case 'em':
          r += await n.em(l)
          break
        case 'codespan':
          r += await n.codespan(l)
          break
        case 'br':
          r += await n.br(l)
          break
        case 'del':
          r += await n.del(l)
          break
        case 'text':
          r += await n.text(l)
          break
        default:
          var a = 'Token with "' + l.type + '" type was not found.'
          if (this.options.silent) return console.error(a), ''
          throw new Error(a)
      }
    }
    return r
  }
}

class _Renderer {
  async blockquote({ tokens: e }) {
    return `<blockquote>
${await this.parser.parse(e)}</blockquote>
`
  }
  async heading({ tokens: e, depth: t }) {
    return `<h${t}>${await this.parser.parseInline(e)}</h${t}>
`
  }
  async listitem(e) {
    let t = ''
    var n
    return (
      e.task &&
        ((n = this.checkbox({
          checked: !!e.checked,
        })),
        e.loose
          ? 0 < e.tokens.length && 'paragraph' === e.tokens[0].type
            ? ((e.tokens[0].text = n + ' ' + e.tokens[0].text),
              e.tokens[0].tokens &&
                0 < e.tokens[0].tokens.length &&
                'text' === e.tokens[0].tokens[0].type &&
                (e.tokens[0].tokens[0].text =
                  n + ' ' + e.tokens[0].tokens[0].text))
            : e.tokens.unshift({
                type: 'text',
                raw: n + ' ',
                text: n + ' ',
              })
          : (t += n + ' ')),
      `<li>${(t += await this.parser.parse(e.tokens, !!e.loose))}</li>
`
    )
  }
  async paragraph({ tokens: e }) {
    return `<p>${await this.parser.parseInline(e)}</p>
`
  }
  async tablecell(e) {
    var t = await this.parser.parseInline(e.tokens),
      n = e.header ? 'th' : 'td'
    return (
      (e.align ? `<${n} align="${e.align}">` : `<${n}>`) +
      t +
      `</${n}>
`
    )
  }
  async strong({ tokens: e }) {
    return `<strong>${await this.parser.parseInline(e)}</strong>`
  }
  async em({ tokens: e }) {
    return `<em>${await this.parser.parseInline(e)}</em>`
  }
  async del({ tokens: e }) {
    return `<del>${await this.parser.parseInline(e)}</del>`
  }
  async link({ href: e, title: t, tokens: n }) {
    var n = await this.parser.parseInline(n),
      r = cleanUrl(e)
    if (null === r) return n
    let s = '<a href="' + (e = r) + '"'
    return t && (s += ' title="' + t + '"'), (s += '>' + n + '</a>')
  }
  async text(e) {
    return 'tokens' in e && e.tokens
      ? await this.parser.parseInline(e.tokens)
      : e.text
  }
}

fixMarked('Parser', _Parser)
fixMarked('Renderer', _Renderer)

export * from '../thirds/marked.js'
