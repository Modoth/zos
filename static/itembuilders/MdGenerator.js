class MdGenerator {
  async generate({ content }, ctx) {
    const { doAsync } = ctx
    if (!content) {
      return ''
    }
    const { marked } = await import('./marked.js')
    const renderer = {
      code: async (arg) => {
        return await doAsync('renderCode', arg, ctx)
      },
      codespan: async (arg) => {
        return await doAsync('renderCodespan', arg, ctx)
      },
    }

    marked.use({ renderer })
    return await marked.parse(content)
  }
}

export default MdGenerator
