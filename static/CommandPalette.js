class CommandPalette {
  constructor(options) {
    this.options = options
    this.config = options.config
    this.ai = options.ai
    this.utils = options.utils
    this.keyToItems = {}
    this.items = {}
    this.idToKeys = {}
    this.MAX_ITEMS = 100
    this.providers = {}
    this.lazyProviders = {}
    this.aiHistory = []
    this.cmdHistory = []
    this.AI_HISTORY_MAX_SIZE = 50
    this.CMD_HISTORY_MAX_SIZE = 50
  }

  registerLazyProvider(provider) {
    if (!provider?.id) return
    this.unregisterLazyProvider(provider.id)
    this.lazyProviders[provider.id] = provider
  }

  unregisterLazyProvider(id) {
    delete this.lazyProviders[id]
  }

  registerProvider(provider) {
    if (!provider?.id) return
    this.providers[provider.id] = provider
  }

  unregisterProvider(id) {
    delete this.providers[id]
  }

  register(item) {
    if (!item?.id || !item.group) return

    const { id, name, group, groupName, key, desc } = item
    const idgroup = `${group}::${id}`
    item.query = `${name?.toLowerCase() ?? ''}${id?.toLowerCase() ?? ''} ${(groupName ?? group)?.toLowerCase() ?? ''} ${desc?.toLowerCase() ?? ''}`
    item.idgroup = idgroup

    this.items[idgroup] = item
    if (key) {
      if (this.keyToItems[key]) {
        delete this.idToKeys[this.keyToItems[key].idgroup]
      }
      this.keyToItems[key] = item
      this.idToKeys[idgroup] = key
    }
  }

  unregister(group, id) {
    this.unregisterIdGroup(`${group}::${id}`)
  }

  unregisterIdGroup(idgroup) {
    if (this.idToKeys[idgroup]) {
      delete this.keyToItems[this.idToKeys[idgroup]]
      delete this.idToKeys[idgroup]
    }
    delete this.items[idgroup]
  }

  unregisterGroup(group) {
    const prefix = `${group}::`
    for (const idgroup in this.items) {
      if (idgroup.startsWith(prefix)) {
        this.unregisterIdGroup(idgroup)
      }
    }
  }

  keyHandler(ev) {
    if (this.palletteView) {
      return
    }
    if (!ev.composed || !(ev.metaKey || ev.ctrlKey)) return

    const { altKey, metaKey, shiftKey, ctrlKey, key } = ev
    const binded = `${metaKey ? 'M-' : ''}${ctrlKey ? 'C-' : ''}${shiftKey ? 'S-' : ''}${altKey ? 'A-' : ''}${key.toUpperCase()}`
    const item = this.keyToItems[binded]

    if (item) {
      ev.preventDefault?.()
      ev.stopPropagation?.()
      ev.stopImmediatePropagation?.()
      item.action({ trigger: 'key' })
    }
  }

  hiddenPalette() {
    if (!this.palletteView) return

    this.abortController?.abort()
    this.palletteView.remove()
    if (this.options.shell.currentWindow?.apis?.focus) {
      this.options.shell.currentWindow.apis.focus()
    } else {
      this.lastfocusedElement?.focus()
    }

    this.abortController = undefined
    this.session = undefined
    this.lastfocusedElement = undefined
    this.palletteView = undefined
  }

  _calculateScore(item, searchTokens) {
    if (!item?.action && !item.isHistoryItem) return 0
    if (!searchTokens.length) return 1

    const SCORE_WEIGHTS = { title: 100, desc: 10, query: 1 }
    const CASE_SENSITIVE_MULTIPLIER = 2
    let totalScore = 1
    const scale = 1 << Math.min(30, searchTokens.length)
    for (let token of searchTokens) {
      const required = token[0] === '@'
      const forbiden = token[0] === '!'
      if (required || forbiden) {
        token = token.slice(1)
        if (!token) {
          continue
        }
      }
      const lowerToken = token.toLowerCase()
      let fieldScore = 0

      for (const field in SCORE_WEIGHTS) {
        if (item[field]?.includes(token)) {
          fieldScore += SCORE_WEIGHTS[field] * CASE_SENSITIVE_MULTIPLIER
        } else if (item[field]?.toLowerCase().includes(lowerToken)) {
          fieldScore += SCORE_WEIGHTS[field]
        }
      }

      if (required && !fieldScore) {
        return 0
      }

      if (forbiden && fieldScore) {
        return 0
      }

      if (fieldScore) totalScore *= (fieldScore * token.length) / scale
    }
    return totalScore > 1 ? totalScore : 0
  }

  showPalette(init = '') {
    if (this.palletteView) {
      this.hiddenPalette()
      return
    }
    this.abortController = new AbortController()
    this.lastfocusedElement = document.activeElement
    window.f = this.lastfocusedElement

    const session = {}
    this.session = session
    const checkSession = () => session === this.session

    let providedItems
    let menuItems
    let aiprompt
    let cmdprompt
    let updateQuery
    let currentQuery

    const palletteView = document.createElement('div')
    this.palletteView = palletteView
    palletteView.className = 'pallette-ui'
    palletteView.onclick = () => this.hiddenPalette()

    const panel = document.createElement('div')
    panel.className = 'pallette-panel'
    panel.onclick = (ev) => ev.stopPropagation()
    palletteView.appendChild(panel)

    const input = document.createElement('div')
    input.className = 'pallette-input'
    input.setAttribute('contenteditable', true)
    panel.appendChild(input)

    const output = document.createElement('div')
    output.className = 'pallette-output'
    panel.appendChild(output)

    let selectedIdx
    let selectedItem
    let viewItems = []
    const selectedClass = 'pallette-output-item-selected'

    const selectItem = (idx) => {
      selectedItem?.classList.remove(selectedClass)
      if (idx === undefined || !viewItems.length) {
        selectedIdx = undefined
        selectedItem = undefined
        return
      }
      selectedIdx = (idx + viewItems.length) % viewItems.length
      selectedItem = viewItems[selectedIdx]
      if (selectedItem) {
        selectedItem.classList.add(selectedClass)
        selectedItem.scrollIntoView({ block: 'nearest' })
      }
    }

    const handleEnter = async (ev) => {
      if ((aiprompt || cmdprompt) && !ev.metaKey) return // Allow enter for newlines

      ev.preventDefault()
      ev.stopPropagation()
      ev.stopImmediatePropagation()

      if (selectedItem) {
        selectedItem.onclick?.({ shiftKey: ev.shiftKey })
        selectItem()
      } else if (aiprompt) {
        this.aiHistory = [
          aiprompt,
          ...this.aiHistory.filter((i) => i !== aiprompt),
        ].slice(0, this.AI_HISTORY_MAX_SIZE)

        this.hiddenPalette()
        this.aiService =
          this.aiService ??
          new (await import('./ai/AIService.js')).default({
            shell: this.options.shell,
            config: this.ai.config,
            openAIClient: this.ai.client,
            utils: this.utils,
          })
        await this.aiService.chat(aiprompt, {
          agent: this.options.shell.currentWindow.aiAgent,
        })
      } else if (cmdprompt) {
        this.cmdHistory = [
          cmdprompt,
          ...this.cmdHistory.filter((i) => i !== cmdprompt),
        ].slice(0, this.CMD_HISTORY_MAX_SIZE)
        this.hiddenPalette()
        this.cmdService =
          this.cmdService ??
          new (await import('./cmd/CMDService.js')).default({
            shell: this.options.shell,
            utils: this.utils,
          })
        await this.cmdService.chat(cmdprompt, {
          agent: this.options.shell.currentWindow.aiAgent,
        })
      } else {
        this.hiddenPalette()
      }
    }
    input.addEventListener('input', (ev) => {
      ev.stopPropagation()
      updateQuery(input.innerText)
    })
    input.addEventListener(
      'keydown',
      (ev) => {
        ev.stopPropagation()
        switch (ev.key) {
          case 'Escape':
            ev.preventDefault()
            selectedItem ? selectItem() : this.hiddenPalette()
            break
          case 'ArrowDown':
            ev.preventDefault()
            selectItem((selectedIdx ?? -1) + 1)
            break
          case 'ArrowUp':
            ev.preventDefault()
            selectItem((selectedIdx ?? 0) - 1)
            break
          case 'Enter':
            handleEnter(ev)
            break
        }
      },
      {
        capture: true,
      },
    )

    const getLazyItems = (groupedProvidedItems) => {
      for (const lazyProvider of Object.values(this.lazyProviders)) {
        Promise.resolve(
          lazyProvider.get(undefined, { signal: this.abortController.signal }),
        ).then((items) => {
          if (checkSession()) {
            groupedProvidedItems[lazyProvider.id] = {
              priority: lazyProvider.priority,
              items,
            }
            providedItems = Object.values(groupedProvidedItems)
              .sort((i, j) => (i.priority ?? 1) - (j.priority ?? 1))
              .flatMap((g) => g.items)
            updateQuery?.(currentQuery)
          }
        })
      }
    }
    const updateProvidedItems = () => {
      if (providedItems) return
      const groupedProvidedItems = Object.fromEntries(
        Object.values(this.providers).map((p) => [
          p.id,
          { priority: p.priority, items: p.get() },
        ]),
      )
      providedItems = Object.values(groupedProvidedItems)
        .sort((i, j) => (i.priority ?? 1) - (j.priority ?? 1))
        .flatMap((g) => g.items)
      getLazyItems(groupedProvidedItems)
    }

    const updateMenuItems = () => {
      if (menuItems) return
      menuItems = Object.values(this.items)
        .filter((i) => !i.bindingOnly)
        .map((item) => {
          const keyHint = this.idToKeys[item.idgroup]
            ? `[${this.idToKeys[item.idgroup]}] `
            : ''
          return {
            id: item.idgroup,
            title: [item.name, item.id].filter(Boolean).join(' '),
            desc: item.desc ?? `${keyHint}${item.groupName ?? item.group}`,
            query: item.query,
            action: item.action,
          }
        })
    }

    updateQuery = (query) => {
      const match = query.match(/^(?<type>\S)\s+(?<content>(\r|\n|.)*)\s*$/m)
      currentQuery = query
      output.innerHTML = ''
      viewItems = []
      aiprompt = undefined
      cmdprompt = undefined

      if (!match) {
        selectItem()
        return
      }

      const { type, content } = match.groups
      const searchTokens =
        type === '?' ? [content.trim()] : content.split(' ').filter(Boolean)
      let allItems
      let manualSelect = false

      switch (type) {
        case '>':
          updateMenuItems()
          allItems = menuItems
          break
        case '@':
          updateProvidedItems()
          allItems = providedItems
          break
        case '?':
          aiprompt = content
          manualSelect = true
          allItems = this.aiHistory.map((h) => ({
            id: h,
            title: h,
            desc: 'AI History',
            query: h.toLowerCase(),
            isHistoryItem: true,
            historyType: '?',
          }))
          if (!content.trim()) {
            aiprompt = undefined
          }
          break
        case '!':
          cmdprompt = content
          manualSelect = true
          allItems = this.cmdHistory.map((h) => ({
            id: h,
            title: h,
            desc: 'CMD History',
            query: h.toLowerCase(),
            isHistoryItem: true,
            historyType: '!',
          }))
          if (!content.trim()) {
            cmdprompt = undefined
          }
          break
        default:
          selectItem()
          return
      }

      if (!allItems) {
        selectItem()
        return
      }

      const scoredItems = []
      const addedItemIds = new Set()
      for (const item of allItems) {
        if (addedItemIds.has(item.id)) continue
        const score = this._calculateScore(item, searchTokens)
        if (score > 0) {
          scoredItems.push({ item, score })
          addedItemIds.add(item.id)
        }
      }

      scoredItems.sort((a, b) => b.score - a.score)

      for (const { item } of scoredItems.slice(0, this.MAX_ITEMS)) {
        const v = document.createElement('div')
        v.className = 'pallette-output-item'
        const title = document.createElement('div')
        const desc = document.createElement('div')
        title.innerText = item.title
        desc.innerText = item.desc

        if (item.isHistoryItem) {
          v.onclick = () => {
            input.innerText = `${item.historyType} ${item.id}`
            updateQuery(input.innerText)
            setTimeout(() => {
              input.focus()
              const selection = window.getSelection()
              const range = document.createRange()
              range.selectNodeContents(input)
              range.collapse(false)
              selection.removeAllRanges()
              selection.addRange(range)
            }, 0)
          }
        } else {
          v.onclick = ({ shiftKey }) => {
            this.hiddenPalette()
            item.action({ trigger: 'click', shift: shiftKey })
          }
        }

        v.appendChild(title)
        v.appendChild(desc)
        viewItems.push(v)
        output.appendChild(v)
      }
      if (!manualSelect) {
        selectItem(0)
      }
    }

    input.innerText = init
    updateQuery(init)
    setTimeout(() => {
      input.focus()
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(input)
      range.collapse(false)
      selection.removeAllRanges()
      selection.addRange(range)
    }, 0)
    document.body.appendChild(palletteView)
  }

  init() {
    document.addEventListener('keydown', this.keyHandler.bind(this), {
      capture: true,
    })
    this.register({
      id: 'show-commands',
      name: 'Show Commands',
      group: 'palette',
      action: () => this.showPalette(''),
      key: 'M-S-P',
      bindingOnly: true,
    })
    this.register({
      id: 'show-commands-alt',
      name: 'Show Commands',
      group: 'palette',
      action: () => this.showPalette('> '),
      key: 'M-.',
      bindingOnly: true,
    })
    this.register({
      id: 'show-providers',
      name: 'Show Providers',
      group: 'palette',
      action: () => this.showPalette('@ '),
      key: 'M-O',
      bindingOnly: true,
    })
    this.register({
      id: 'show-cmd-providers',
      name: 'Show Providers',
      group: 'palette',
      action: () => this.showPalette('! '),
      key: 'M-1',
      bindingOnly: true,
    })
    this.register({
      id: 'show-ai-prompt',
      name: 'Show AI Prompt',
      group: 'palette',
      action: () => this.showPalette('? '),
      key: 'M-P',
      bindingOnly: true,
    })
  }
}

export default CommandPalette
