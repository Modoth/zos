const MERMAID_BLOCK_RESULT = 'mermaid-block-result'
const MERMAID_BLOCK_RESULT_SELECTOR = `.${MERMAID_BLOCK_RESULT}`
let mermaid
class MermaidTransformer {
  constructor(context) {
    this.context = context
    this.css = true
  }
  transform({ block }) {
    const view = document.createElement('div')
    view.classList.add(MERMAID_BLOCK_RESULT)
    view.innerHTML = block.innerHTML
    return view
  }
  async end() {
    // '/cdn/cdn.jsdelivr.net/npm/mermaid@11.7.0/dist/mermaid.min.js'
    if (!mermaid) {
      mermaid = await this.context.utils.loadLibrary(
        'mermaid',
        '/cdn/cdn.jsdelivr.net/npm/mermaid@11.7.0/dist/mermaid.min.js',
      )
      mermaid.initialize({ startOnLoad: false, theme: 'default' })
    }
    setTimeout(
      () => mermaid.run({ querySelector: MERMAID_BLOCK_RESULT_SELECTOR }),
      0,
    )
  }
}

export default MermaidTransformer
