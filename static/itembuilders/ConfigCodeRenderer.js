import evaluate from './configLang.js'
const CONFIG_CODESPAN_PREFIXS = new Set(['$', '|'])
class ConfigCodeRenderer {
  async renderCode({ lang, text }, ctx) {
    if (lang !== 'config') {
      return
    }
    const configState = ctx.configState ?? {}
    text = text.trim()
    try {
      if (text[0] === '{') {
        text = `@(${text})`
      }
      const obj = await evaluate(text, ctx.configState ?? {})
      ctx.configState = ctx.configState ?? {}
      Object.assign(ctx.configState, obj)
      return ''
    } catch (error) {
      return
    }
  }

  async renderCodespan({ text }, ctx) {
    text = text.trim()
    if (!CONFIG_CODESPAN_PREFIXS.has(text[0])) {
      return
    }
    const value = await evaluate(text, ctx.configState ?? {})
    return String(value)
  }
}

export default ConfigCodeRenderer
