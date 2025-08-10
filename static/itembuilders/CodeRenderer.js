class CodeRenderer {
  renderCode({ lang, text }) {
    const pre = document.createElement('pre')
    const code = document.createElement('code')
    pre.appendChild(code)
    if (lang) {
      code.setAttribute('class', lang)
    }
    code.innerHTML = text
    return pre.outerHTML
  }
}

export default CodeRenderer
