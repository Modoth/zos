function _() {
  const originalOpen = XMLHttpRequest.prototype.open
  const originalSend = XMLHttpRequest.prototype.send
  const resetXMLHttpRequest = () => {
    XMLHttpRequest.prototype.open = originalOpen
    XMLHttpRequest.prototype.send = originalSend
  }
  const aiurl =
    'https://alkalimakersuite-pa.clients6.google.com/$rpc/google.internal.alkali.applications.makersuite.v1.MakerSuiteService/GenerateContent'

  async function* splitArrayItem(data, deep, cdata) {
    let buffer = ''
    let all = []
    let first = true
    for await (const chunk of data) {
      console.log(chunk)
      buffer += chunk
      if (cdata) {
        all.push(chunk)
      }
      const lines = buffer.split(/,(?=\[\[\[\[\[\[)/)
      buffer = lines.pop()
      for (const line of lines) {
        if (first) {
          first = false
          yield line.slice(deep)
          continue
        }
        yield line
      }
    }
    if (first) {
      buffer = buffer.slice(deep)
    }
    buffer = buffer.replace(/,\[null,null,null,\["\d+",\d+,\d+\]\]\]\]$/, '')
    if (buffer) {
      yield buffer
    }
    if (cdata) {
      yield { cdata: all.join('') }
    }
  }

  async function* splitArrayItem2(data, deep, cdata) {
    const exp = new RegExp(
      `(?<=${'\\]'.repeat(deep)}),(?=${'\\['.repeat(deep)})`,
    )
    let buffer = ''
    let all = []
    let first = true
    for await (const chunk of data) {
      console.log(chunk)
      buffer += chunk
      if (cdata) {
        all.push(chunk)
      }
      const lines = buffer.split(/(?<=\]\]),(?=\[\[)/)
      buffer = lines.pop()
      for (const line of lines) {
        if (first) {
          first = false
          yield line.slice(deep)
          continue
        }
        yield line
      }
    }
    if (first) {
      buffer = buffer.slice(deep)
    }
    const lastExp = new RegExp(
      `(?<=${'\\]'.repeat(deep)}),(?=${'\\['.repeat(deep - 1)})`,
    )
    buffer = buffer.split(lastExp)[0]
    if (buffer) {
      yield buffer
    }
    if (cdata) {
      yield { cdata: all.join('') }
    }
  }

  function waitForNewElement(
    selector,
    parent = document.body,
    includeExisted = false,
  ) {
    return new Promise((resolve) => {
      if (includeExisted) {
        const existed = parent.querySelector(selector)
        if (existed) {
          return resolve(existed)
        }
      }
      const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type === 'childList') {
            const addedNode = Array.from(mutation.addedNodes).find(
              (node) => node.matches && node.matches(selector),
            )
            if (addedNode) {
              observer.disconnect()
              resolve(addedNode)
            }
          }
        }
      })
      observer.observe(parent, {
        childList: true,
        subtree: true,
      })
    })
  }

  function waitForElement(selector, timeout = 10000) {
    return new Promise((resolve, reject) => {
      const intervalTime = 100
      let timeWaited = 0
      const interval = setInterval(() => {
        const element = document.querySelector(selector)
        if (element) {
          clearInterval(interval)
          resolve(element)
        } else {
          timeWaited += intervalTime
          if (timeWaited >= timeout) {
            clearInterval(interval)
            reject(
              new Error(
                `Timed out after ${timeout / 1000}s waiting for selector: ${selector}`,
              ),
            )
          }
        }
      }, intervalTime)
    })
  }

  function waitForElementToDisappear(selector, timeout = 120000) {
    return new Promise((resolve, reject) => {
      const intervalTime = 200
      let timeWaited = 0
      const interval = setInterval(() => {
        const element = document.querySelector(selector)
        if (!element) {
          clearInterval(interval)
          resolve()
        } else {
          timeWaited += intervalTime
          if (timeWaited >= timeout) {
            clearInterval(interval)
            reject(
              new Error(
                `Timed out after ${timeout / 1000}s waiting for selector to disappear: ${selector}`,
              ),
            )
          }
        }
      }, intervalTime)
    })
  }

  async function runAiStudioPrompt(prompt, schema) {
    try {
      const structuredOutputToggle = await waitForElement(
        '[data-test-id="structuredOutputTooltip"] mat-slide-toggle',
      )
      const structuredOutputToggleBtn = await waitForElement(
        '[data-test-id="structuredOutputTooltip"] mat-slide-toggle button',
      )
      const isStructuredOutputEnabled =
        structuredOutputToggle.classList.contains(
          'mat-mdc-slide-toggle-checked',
        )
      if (!schema) {
        if (isStructuredOutputEnabled) {
          structuredOutputToggleBtn.click()
        }
      } else {
        if (!isStructuredOutputEnabled) {
          structuredOutputToggleBtn.click()
        }
        ;(
          await waitForElement(
            '[data-test-id="structuredOutputTooltip"] mat-slide-toggle ~ button',
          )
        ).click()
        ;(
          await waitForElement(
            '.edit-schema-dialog .mat-mdc-tab-labels > div:first-child',
          )
        ).click()
        const txt = await waitForElement('.edit-schema-dialog textarea')
        txt.value = JSON.stringify(schema)
        txt.dispatchEvent(
          new Event('input', { bubbles: true, cancelable: true }),
        )
        ;(
          await waitForElement(
            '.edit-schema-dialog mat-dialog-actions button:last-child',
          )
        ).click()
      }
      const promptInputSelector = '.prompt-input-wrapper-container textarea'
      const promptInput = await waitForElement(promptInputSelector)

      promptInput.focus()
      promptInput.value = prompt
      promptInput.dispatchEvent(
        new Event('input', { bubbles: true, cancelable: true }),
      )

      const runButton = await waitForElement('run-button button')
      XMLHttpRequest.prototype.open = function (method, url, ...args) {
        this._method = method
        this._url = url
        originalOpen.apply(this, [method, url, ...args])
      }
      const responses = []
      let resolve, reject
      XMLHttpRequest.prototype.send = function (...args) {
        if (this._url === aiurl) {
          resetXMLHttpRequest()
          let last = 0
          this.addEventListener('progress', (event) => {
            console.log(event)
            responses.push({ data: this.responseText.slice(last) })
            last = this.responseText.length
            resolve?.()
          })

          this.addEventListener('loadend', () => {
            responses.push({ data: this.responseText.slice(last) })
            responses.push({ done: true })
            window.lastResults = responses
            window.lastResult = this.responseText
            resolve?.()
          })
        }

        originalSend.apply(this, args)
      }
      runButton.click()
      return (async function* () {
        while (true) {
          responses.length ||
            (await new Promise((res, rej) => {
              resolve = res
              reject = rej
            }))
          const { data, done } = responses.shift()
          if (done) {
            return
          }
          yield data
        }
      })()
    } catch (error) {
      console.error('AI STUDIO AUTOMATION FAILED:', error)
      resetXMLHttpRequest()
      return []
    }
  }

  this.abort = async () => {
    const runButtonLabel = await waitForElement('run-button button .label')
    if (runButtonLabel.innerText === 'Stop') {
      const runButton = await waitForElement('run-button button')
      runButton.click()
    }
  }

  this.chat = async function* (args) {
    const prompt = args.messages.find((m) => m.role === 'user')?.content
    if (!prompt) {
      return
    }
    const cdata = args.cdata ?? true
    const getData = (item) => {
      const think = item?.[0]?.[0]?.[0]?.[0]?.[0]?.length > 2
      const data = item?.[0]?.[0]?.[0]?.[0]?.[0]?.[1] ?? ''
      return think ? { think: data } : data
    }
    const systemPrompt = args.messages.find((m) => m.role === 'system')?.content
    for await (const line of splitArrayItem(
      await runAiStudioPrompt(
        prompt,
        args.response_format?.json_schema?.schema,
      ),
      2,
      cdata,
    )) {
      if (line.cdata) {
        try {
          const arr = JSON.parse(line.cdata)[0]
          const think = []
          const data = []
          for (const item of arr) {
            const d = getData(item)
            if (!d) {
              continue
            }
            if (d.think) {
              think.push(d.think)
            } else {
              data.push(d)
            }
          }
          const cdata = {}
          if (think.length) {
            cdata.think = think.join('')
          }
          if (data.length) {
            cdata.data = data
              .join('')
              .trim()
              .replace(/^```.*?\n?\s*\{/, '{')
              .replace(/}\s*\n?\s*```$/, '}')
          }
          yield {
            cdata,
          }
        } catch (e) {
          console.log(e)
        }
        return
      }
      try {
        const item = JSON.parse(line)

        yield getData(item)
      } catch {}
    }
  }
}
