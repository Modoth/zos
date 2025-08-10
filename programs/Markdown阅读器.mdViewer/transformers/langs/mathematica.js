import RemoteExecuterBase from './RemoteExecuterBase.js'
import { preprocessWolframCodeForImports } from './mathematica/wolframPreprocessor.js'

let prelude

class WolframExecuter extends RemoteExecuterBase {
  async wrapCode(code, endOfBlock, { readFile }) {
    code = await preprocessWolframCodeForImports(code, async (url) => {
      try {
        const res = await $file.read({
          subtype: `${url}`,
        })
        return new TextDecoder().decode(res)
      } catch (error) {
        return url
      }
    })
    return `First[{With[{},${code}] // Print, Print["${endOfBlock}"]}]\n`
  }
  getPrompt(id) {
    return `\nIn[${id}]:= `
  }

  async getArgs(env) {
    prelude =
      // '' ??
      prelude ??
      (await (
        await fetch(new URL('./mathematica/prelude.wl', import.meta.url).href)
      ).text())
    switch (env) {
      case 'mac': {
        const decoder = new TextDecoder()
        return {
          decode: (i) => decoder.decode(i),
          args: ['tcp', '192.168.3.210', '8001'],
          wrapCode: this.wrapCode,
          prelude,
        }
      }
      default:
        return {
          decode: (i) => i,
          args: ['exec', 'wolfram'],
          wrapCode: this.wrapCode,
          prelude,
        }
    }
    return
  }
  render(result = '') {
    const container = document.createElement('div')
    result = result.replaceAll(/\\\n\s\n>\s*/g, '')
    const lines = result.split('\n')
    const addLine = (line) => {
      const span = document.createElement('div')
      span.innerText = line
      container.appendChild(span)
    }
    const notSupportType = (type) => {
      addLine(`Not supported [${type}]`)
    }
    const invalidType = (type) => {
      addLine(`Invalid [${type}]`)
    }
    const addBase64 = (type, base64) => {
      if (type === 'image/svg+xml') {
        try {
          let data = base64.slice('data:image/svg+xml;base64,'.length)
          data = atob(data)
          const parser = new DOMParser()
          const svgDoc = parser.parseFromString(data, 'image/svg+xml')
          const parserError = svgDoc.querySelector('parsererror')
          if (parserError) {
            return invalidType(type)
          }
          const svgElement = svgDoc.documentElement

          if (
            svgElement.tagName.toLowerCase() !== 'svg' ||
            svgElement.namespaceURI !== 'http://www.w3.org/2000/svg'
          ) {
            return invalidType(type)
          }
          const importedSvgElement = document.importNode(svgElement, true)
          importedSvgElement.style.width = '100%'
          importedSvgElement.style.display = 'block'
          importedSvgElement.style.margin = '0 auto'
          const div = document.createElement('div')
          const shadowRoot = div.attachShadow({ mode: 'open' })
          shadowRoot.appendChild(importedSvgElement)
          const style = document.createElement('style')
          style.textContent = `
svg path:hover {
  filter: hue-rotate(180deg);
}
        `

          // Append elements to the shadow root
          shadowRoot.appendChild(style)
          container.appendChild(div)
          return
        } catch (error) {
          return invalidType(type)
        }
      }
      if (type.startsWith('image/')) {
        const img = document.createElement('img')
        img.src = base64
        img.style.display = 'block'
        img.style.margin = '0 auto'
        img.style.mixBlendMode = 'multiply'
        container.appendChild(img)
        return
      }
      notSupportType(type)
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const reg =
        /^data:(?<type>([a-zA-Z0-9-]+\/[a-zA-Z0-9-+.#]+(?:;[a-zA-Z0-9-]+=[a-zA-Z0-9-]+)*)?);base64,[a-zA-Z0-9+/]+={0,2}$/
      const match = line.match(reg)
      if (!match) {
        addLine(line)
        continue
      }
      const type = match.groups.type.toLowerCase()
      let base64 = line
      for (i++; i < lines.length; i++) {
        const line = lines[i]
        if (!line) {
          break
        }
        base64 += line
      }
      addBase64(type, base64)
    }

    return container
  }
}

export default WolframExecuter
