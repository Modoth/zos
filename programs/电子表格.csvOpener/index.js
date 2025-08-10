class SpreadsheetApp {
  constructor() {
    this.ROW_HEIGHT = 28
    this.COL_WIDTH = 100
    this.HEADER_WIDTH = 60
    this.HEADER_HEIGHT = 28
    this.RENDER_BUFFER = 5
    this.ROWS_TO_ADD_ON_SCROLL = 50
    this.COLS_TO_ADD_ON_SCROLL = 13
    this.INITIAL_ROWS = 50
    this.DEFAULT_COLS = 13
    this.HISTORY_LIMIT = 20
    this.sheetDataRaw = [[]]
    this.hyperformulaInstance = null
    this.activeCell = { row: 0, col: 0 }
    this.selectedRange = { start: { row: 0, col: 0 }, end: { row: 0, col: 0 } }
    this.isEditing = !1
    this.isDragging = !1
    this.undoStack = []
    this.redoStack = []
    this.hfFunctions = []
    this.hfFunctionDetails = {}
    this.autocompleteVisibleInput = null
    this.currentSuggestions = []
    this.selectedSuggestionIndex = -1
    this.autocompleteTimeout = null
    this.rangeSelectionTargetInput = null
    this.isSelectingForInput = !1
    this.rangeSelectionInitialState = null
    this.selectionMode = 'cell'
    this.fillHandle = null
    this.isFilling = !1
    this.fillRangePreview = null
    this.spreadsheetContainer = document.getElementById('spreadsheet-container')
    this.formulaBar = document.getElementById('formula-bar')
    this.activeCellDisplay = document.getElementById('active-cell-display')
    this.chartContainer = document.getElementById('chart-container')
    this.chartPlot = document.getElementById('chart-plot')
    this.autocompleteSuggestionsDiv = document.getElementById(
      'autocomplete-suggestions',
    )
    this.chartParamsPanel = document.getElementById('chart-params-panel')
    this.chartRangeInput = document.getElementById('chart-range-input')
    this.chartTypeSelect = document.getElementById('chart-type-select')
    this.createChartBtn = document.getElementById('create-chart-btn')
    this.cancelChartBtn = document.getElementById('cancel-chart-btn')
    this.spreadsheetGrid = null
    this.virtualScroller = null
    this.lang = {
      zh: {
        spreadsheetTitle: '增强型电子表格',
        formulaBarPlaceholder: '输入公式或文本',
        saveMenu: '保存',
        themeMenu: '主题',
        lightTheme: '浅色主题',
        darkTheme: '深色主题',
        languageMenu: '语言',
        chineseLang: '中文',
        englishLang: '英文',
        chartMenu: '绘制图表',
        chartError: '绘制图表失败: ',
        chartParamsTitle: '图表参数',
        chartRangeLabel: '数据范围',
        chartTypeLabel: '图表类型',
        cancelBtn: '取消',
        createBtn: '创建',
      },
      en: {
        spreadsheetTitle: 'Enhanced Spreadsheet',
        formulaBarPlaceholder: 'Enter formula or text',
        saveMenu: 'Save',
        themeMenu: 'Theme',
        lightTheme: 'Light Theme',
        darkTheme: 'Dark Theme',
        languageMenu: 'Language',
        chineseLang: 'Chinese',
        englishLang: 'English',
        chartMenu: 'Draw Chart',
        chartError: 'Failed to draw chart: ',
        chartParamsTitle: 'Chart Parameters',
        chartRangeLabel: 'Data Range',
        chartTypeLabel: 'Chart Type',
        cancelBtn: 'Cancel',
        createBtn: 'Create',
      },
    }
    this.currentLang = 'zh'
  }
  async init() {
    this._setupUI()
    this._bindEventListeners()
    await this._loadData()
    this._rebuildHyperFormulaInstance()
    await this._populateHfFunctions()
    this._updateVirtualScrollerSize()
    this.setTheme('light')
    this.setLanguage('zh')
    this._registerMenus()
    this._activateCell(0, 0)
    this._renderVisibleGrid()
  }
  async _loadData() {
    try {
      if (typeof $file !== 'undefined' && (await $file.path())) {
        const buffer = await $file.read()
        const csv = new TextDecoder().decode(buffer)
        this.sheetDataRaw = this._csvToArray(csv)
      } else {
        throw new Error('No file API available or no file path provided.')
      }
    } catch (e) {
      console.warn('File not loaded, creating new sheet:', e.message)
      this.sheetDataRaw = Array.from({ length: this.INITIAL_ROWS }, () =>
        Array(this.DEFAULT_COLS).fill(''),
      )
    }
  }

  _setupUI() {
    this.spreadsheetContainer.innerHTML = ''
    this.virtualScroller = document.createElement('div')
    Object.assign(this.virtualScroller.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      zIndex: '-1',
    })
    this.spreadsheetGrid = document.createElement('div')
    this.spreadsheetGrid.id = 'spreadsheet-grid'
    this.fillHandle = document.createElement('div')
    this.fillHandle.className = 'fill-handle'
    this.spreadsheetContainer.append(
      this.virtualScroller,
      this.spreadsheetGrid,
      this.fillHandle,
    )
  }

  _bindEventListeners() {
    this.spreadsheetContainer.addEventListener(
      'scroll',
      () => requestAnimationFrame(() => this._renderVisibleGrid()),
      { passive: !0 },
    )
    this.spreadsheetGrid.addEventListener(
      'click',
      this._handleGridClick.bind(this),
    )
    this.spreadsheetGrid.addEventListener(
      'mousedown',
      this._handleGridMouseDown.bind(this),
    )
    document.addEventListener(
      'mousemove',
      this._handleDocumentMouseMove.bind(this),
    )
    document.addEventListener('mouseup', this._handleDocumentMouseUp.bind(this))
    this.formulaBar.addEventListener(
      'input',
      this._handleFormulaBarInput.bind(this),
    )
    this.formulaBar.addEventListener(
      'keydown',
      this._handleFormulaBarKeyDown.bind(this),
    )
    this.formulaBar.addEventListener(
      'blur',
      this._commitFormulaBarChange.bind(this),
    )
    document.addEventListener('keydown', this._handleDocumentKeyDown.bind(this))
    this.autocompleteVisibleInput = this.formulaBar
    this._setupAutocomplete(this.formulaBar)
    this.formulaBar.addEventListener('focus', () => {
      this.rangeSelectionTargetInput = this.formulaBar
    })
    this.formulaBar.addEventListener('blur', () => {
      if (!this.isSelectingForInput) this.rangeSelectionTargetInput = null
    })
    this.chartRangeInput.addEventListener('focus', () => {
      this.rangeSelectionTargetInput = this.chartRangeInput
    })
    this.chartRangeInput.addEventListener('blur', () => {
      if (!this.isSelectingForInput) this.rangeSelectionTargetInput = null
    })
    this.createChartBtn.addEventListener('click', () =>
      this._createChartFromPanel(),
    )
    this.cancelChartBtn.addEventListener(
      'click',
      () => (this.chartParamsPanel.style.display = 'none'),
    )
    this.fillHandle.addEventListener(
      'mousedown',
      this._handleFillHandleMouseDown.bind(this),
    )
  }

  _registerMenus() {
    if (
      typeof $window === 'undefined' ||
      typeof $window.registerMenus !== 'function'
    )
      return
    const menus = []
    if (typeof $file?.write !== 'undefined') {
      menus.push({
        id: 'save',
        name: this.lang[this.currentLang].saveMenu,
        execute: async ({ menu }) => {
          if (menu.enabled) {
            return
          }
          menu.enabled = true
          await this._saveFile()
          menu.enabled = false
        },
      })
    }
    menus.push({
      id: 'chart',
      name: this.lang[this.currentLang].chartMenu,
      execute: () => this._showChartPanel(),
    })
    $window.registerMenus(...menus)
  }
  _saveState() {
    const currentState = JSON.stringify(this.sheetDataRaw)
    if (
      this.undoStack.length > 0 &&
      this.undoStack[this.undoStack.length - 1] === currentState
    ) {
      return
    }
    this.undoStack.push(currentState)
    if (this.undoStack.length > this.HISTORY_LIMIT) {
      this.undoStack.shift()
    }
    this.redoStack = []
  }
  _undo() {
    if (this.undoStack.length === 0) return
    this.redoStack.push(JSON.stringify(this.sheetDataRaw))
    const prevState = this.undoStack.pop()
    this.sheetDataRaw = JSON.parse(prevState)
    this._rebuildHyperFormulaInstance()
    this._activateCell(this.activeCell.row, this.activeCell.col)
  }
  _redo() {
    if (this.redoStack.length === 0) return
    this.undoStack.push(JSON.stringify(this.sheetDataRaw))
    const nextState = this.redoStack.pop()
    this.sheetDataRaw = JSON.parse(nextState)
    this._rebuildHyperFormulaInstance()
    this._activateCell(this.activeCell.row, this.activeCell.col)
  }
  _commitFormulaBarChange() {
    if (this.isEditing) return
    const currentValue =
      this.sheetDataRaw[this.activeCell.row]?.[this.activeCell.col] || ''
    if (this.formulaBar.value !== currentValue) {
      this._saveState()
      this._updateCell(
        this.activeCell.row,
        this.activeCell.col,
        this.formulaBar.value,
      )
    }
  }
  async _populateHfFunctions() {
    try {
      const { default: customFunctions } = await import('./functions.js')
      this.hfFunctions = customFunctions.map((fn) => fn.name.toUpperCase())
      this.hfFunctionDetails = {}
      customFunctions.forEach((fn) => {
        this.hfFunctionDetails[fn.name.toUpperCase()] = {
          name: fn.name.toUpperCase(),
          syntax: fn.syntax || `${fn.name.toUpperCase()}(...)`,
          description: fn.description || '',
        }
      })
    } catch (e) {}
  }
  _rebuildHyperFormulaInstance() {
    if (this.hyperformulaInstance) {
      this.hyperformulaInstance.destroy()
    }
    this.hyperformulaInstance = HyperFormula.buildFromArray(this.sheetDataRaw, {
      licenseKey: 'gpl-v3',
    })
    this.hyperformulaInstance.on('valuesUpdated', () =>
      this._renderVisibleGrid(),
    )
  }
  _updateTexts() {
    document.querySelectorAll('[data-lang-key]').forEach((el) => {
      const key = el.getAttribute('data-lang-key')
      if (this.lang[this.currentLang]?.[key]) {
        if (
          el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT'
        ) {
          el.placeholder = this.lang[this.currentLang][key]
        } else {
          el.textContent = this.lang[this.currentLang][key]
        }
      }
    })
    document.title = this.lang[this.currentLang].spreadsheetTitle
  }
  setLanguage(lang) {
    this.currentLang = lang
    this._updateTexts()
    this._registerMenus()
  }
  setTheme(theme) {
    document.body.className = theme
    this._renderVisibleGrid()
  }
  _getColumnName(col) {
    let name = ''
    let C = col + 1
    while (C > 0) {
      let rem = (C - 1) % 26
      name = String.fromCharCode(65 + rem) + name
      C = Math.floor((C - rem) / 26)
    }
    return name
  }
  _getColumnIndex(colName) {
    let index = 0
    for (const char of colName) {
      index = index * 26 + char.charCodeAt(0) - 64
    }
    return index - 1
  }
  _parseA1Notation(a1) {
    const match = a1.toUpperCase().match(/^([A-Z]+)(\d+)$/)
    if (!match) {
      return null
    }
    return {
      row: parseInt(match[2], 10) - 1,
      col: this._getColumnIndex(match[1]),
    }
  }
  _toA1Notation(row, col) {
    return `${this._getColumnName(col)}${row + 1}`
  }
  _csvToArray(csv) {
    const rows = csv.split(/\r?\n/)
    if (rows.length === 0 || (rows.length === 1 && rows[0] === '')) return [[]]
    const data = rows.map((row) => row.split(','))
    let maxCols = Math.max(0, ...data.map((r) => r.length))
    return data.map((row) =>
      row.concat(Array(Math.max(0, maxCols - row.length)).fill('')),
    )
  }
  _arrayToCsv() {
    const lastRow = this._findLastUsedRow()
    const lastCol = this._findLastUsedCol()
    const a1Value = this.sheetDataRaw[0]?.[0]
    if (
      lastRow === 0 &&
      lastCol === 0 &&
      (!a1Value || String(a1Value).trim() === '')
    ) {
      return ''
    }
    const csvRows = []
    for (let r = 0; r <= lastRow; r++) {
      const rowData = []
      const currentRow = this.sheetDataRaw[r] || []
      for (let c = 0; c <= lastCol; c++) {
        const cellValue = currentRow[c] || ''
        if (/[\",\n\r]/.test(cellValue)) {
          rowData.push(`\"${cellValue.replace(/\"/g, '""')}\"`)
        } else {
          rowData.push(cellValue)
        }
      }
      csvRows.push(rowData.join(','))
    }
    return csvRows.join('\n')
  }
  _normalizeRange(range) {
    return {
      start: {
        row: Math.min(range.start.row, range.end.row),
        col: Math.min(range.start.col, range.end.col),
      },
      end: {
        row: Math.max(range.start.row, range.end.row),
        col: Math.max(range.start.col, range.end.col),
      },
    }
  }
  async _saveFile() {
    if (typeof $file === 'undefined' || typeof $file.write !== 'function')
      return
    const csvString = this._arrayToCsv()
    const buffer = new TextEncoder().encode(csvString)
    try {
      await $file.write(buffer)
    } catch (e) {
      console.error('Failed to save file:', e)
    }
  }
  _updateVirtualScrollerSize() {
    if (!this.virtualScroller) return
    const rows = this.sheetDataRaw.length
    const cols = this.sheetDataRaw[0]?.length || 0
    this.virtualScroller.style.width = `${cols * this.COL_WIDTH + this.HEADER_WIDTH}px`
    this.virtualScroller.style.height = `${rows * this.ROW_HEIGHT + this.HEADER_HEIGHT}px`
  }
  _addMoreRows(count) {
    const cols = this.sheetDataRaw[0]?.length || this.DEFAULT_COLS
    const startRow = this.sheetDataRaw.length
    for (let i = 0; i < count; i++) {
      this.sheetDataRaw.push(Array(cols).fill(''))
    }
    if (this.hyperformulaInstance) {
      this.hyperformulaInstance.addRows(0, [startRow, count])
    }
    this._updateVirtualScrollerSize()
  }
  _addMoreCols(count) {
    const currentCols = this.sheetDataRaw[0]?.length || 0
    this.sheetDataRaw.forEach((row) => {
      row.push(...Array(count).fill(''))
    })
    if (this.hyperformulaInstance) {
      this.hyperformulaInstance.addColumns(0, [currentCols, count])
    }
    this._updateVirtualScrollerSize()
  }
  _renderVisibleGrid() {
    if (!this.spreadsheetGrid || !this.virtualScroller) return
    const { scrollTop, scrollLeft, clientWidth, clientHeight } =
      this.spreadsheetContainer
    let totalRows = this.sheetDataRaw.length
    let totalCols = this.sheetDataRaw[0]?.length || 0
    const lastUsedRow = this._findLastUsedRow()
    if (
      scrollTop + clientHeight >=
        totalRows * this.ROW_HEIGHT - this.RENDER_BUFFER * this.ROW_HEIGHT ||
      (lastUsedRow >= totalRows - 1 && totalRows > 0)
    ) {
      this._addMoreRows(this.ROWS_TO_ADD_ON_SCROLL)
      totalRows = this.sheetDataRaw.length
    }
    const lastUsedCol = this._findLastUsedCol()
    if (
      scrollLeft + clientWidth >=
        totalCols * this.COL_WIDTH - this.RENDER_BUFFER * this.COL_WIDTH ||
      (lastUsedCol >= totalCols - 1 && totalCols > 0)
    ) {
      this._addMoreCols(this.COLS_TO_ADD_ON_SCROLL)
      totalCols = this.sheetDataRaw[0]?.length || 0
    }
    const fragment = document.createDocumentFragment()
    const startRow = Math.max(
      0,
      Math.floor(scrollTop / this.ROW_HEIGHT) - this.RENDER_BUFFER,
    )
    const endRow = Math.min(
      totalRows - 1,
      Math.ceil((scrollTop + clientHeight) / this.ROW_HEIGHT) +
        this.RENDER_BUFFER,
    )
    const startCol = Math.max(
      0,
      Math.floor(scrollLeft / this.COL_WIDTH) - this.RENDER_BUFFER,
    )
    const endCol = Math.min(
      totalCols - 1,
      Math.ceil((scrollLeft + clientWidth) / this.COL_WIDTH) +
        this.RENDER_BUFFER,
    )
    const normRange = this._normalizeRange(this.selectedRange)
    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const cell = document.createElement('div')
        cell.className = 'data-cell'
        cell.dataset.row = row
        cell.dataset.col = col
        Object.assign(cell.style, {
          top: `${row * this.ROW_HEIGHT + this.HEADER_HEIGHT}px`,
          left: `${col * this.COL_WIDTH + this.HEADER_WIDTH}px`,
          width: `${this.COL_WIDTH}px`,
          height: `${this.ROW_HEIGHT}px`,
        })
        if (
          row >= normRange.start.row &&
          row <= normRange.end.row &&
          col >= normRange.start.col &&
          col <= normRange.end.col
        ) {
          cell.classList.add('selected')
        }
        if (this.fillRangePreview) {
          const normFillRange = this._normalizeRange(this.fillRangePreview)
          if (
            row >= normFillRange.start.row &&
            row <= normFillRange.end.row &&
            col >= normFillRange.start.col &&
            col <= normFillRange.end.col
          ) {
            cell.classList.add('fill-preview')
          }
        }
        if (row === this.activeCell.row && col === this.activeCell.col) {
          cell.classList.add('active')
        }
        cell.innerHTML = `<span class="cell-display-value">${this._getCellDisplayValue(row, col)}</span><input type="text" class="cell-input">`
        fragment.appendChild(cell)
      }
    }
    for (let col = startCol; col <= endCol; col++) {
      const colHeader = document.createElement('div')
      colHeader.className = 'header-cell col-header'
      colHeader.textContent = this._getColumnName(col)
      colHeader.dataset.colIndex = col
      Object.assign(colHeader.style, {
        top: `${scrollTop}px`,
        left: `${col * this.COL_WIDTH + this.HEADER_WIDTH}px`,
        width: `${this.COL_WIDTH}px`,
        height: `${this.HEADER_HEIGHT}px`,
      })
      fragment.appendChild(colHeader)
    }
    for (let row = startRow; row <= endRow; row++) {
      const rowHeader = document.createElement('div')
      rowHeader.className = 'header-cell row-header'
      rowHeader.textContent = row + 1
      rowHeader.dataset.rowIndex = row
      Object.assign(rowHeader.style, {
        top: `${row * this.ROW_HEIGHT + this.HEADER_HEIGHT}px`,
        left: `${scrollLeft}px`,
        width: `${this.HEADER_WIDTH}px`,
        height: `${this.ROW_HEIGHT}px`,
      })
      fragment.appendChild(rowHeader)
    }
    const corner = document.createElement('div')
    corner.className = 'header-cell corner-cell'
    Object.assign(corner.style, {
      top: `${scrollTop}px`,
      left: `${scrollLeft}px`,
      width: `${this.HEADER_WIDTH}px`,
      height: `${this.HEADER_HEIGHT}px`,
    })
    fragment.appendChild(corner)
    this.spreadsheetGrid.innerHTML = ''
    this.spreadsheetGrid.appendChild(fragment)
    this._updateFillHandleVisibilityAndPosition()
  }
  _updateFillHandleVisibilityAndPosition() {
    if (this.isEditing || !this.fillHandle) {
      if (this.fillHandle) this.fillHandle.style.display = 'none'
      return
    }
    const normRange = this._normalizeRange(this.selectedRange)
    const handleCell = this._getRenderedCell(
      normRange.end.row,
      normRange.end.col,
    )
    if (handleCell) {
      this.fillHandle.style.left = `${handleCell.offsetLeft + handleCell.offsetWidth - 5}px`
      this.fillHandle.style.top = `${handleCell.offsetTop + handleCell.offsetHeight - 5}px`
      this.fillHandle.style.display = 'block'
    } else {
      this.fillHandle.style.display = 'none'
    }
  }
  _scrollToCell(row, col) {
    const { clientWidth, clientHeight, scrollLeft, scrollTop } =
      this.spreadsheetContainer
    const cellTop = row * this.ROW_HEIGHT
    const cellLeft = col * this.COL_WIDTH
    let newScrollTop = scrollTop
    let newScrollLeft = scrollLeft
    if (cellLeft < scrollLeft) {
      newScrollLeft = cellLeft
    } else if (
      cellLeft + this.COL_WIDTH >
      scrollLeft + clientWidth - this.HEADER_WIDTH
    ) {
      newScrollLeft =
        cellLeft + this.COL_WIDTH - (clientWidth - this.HEADER_WIDTH)
    }
    if (cellTop < scrollTop) {
      newScrollTop = cellTop
    } else if (
      cellTop + this.ROW_HEIGHT >
      scrollTop + clientHeight - this.HEADER_HEIGHT
    ) {
      newScrollTop =
        cellTop + this.ROW_HEIGHT - (clientHeight - this.HEADER_HEIGHT)
    }
    if (newScrollTop === scrollTop && newScrollLeft === scrollLeft) {
      this._renderVisibleGrid()
    } else {
      this.spreadsheetContainer.scrollTo({
        top: newScrollTop,
        left: newScrollLeft,
      })
    }
  }
  _updateDisplay() {
    const normRange = this._normalizeRange(this.selectedRange)
    let displayStr
    if (this.selectionMode === 'col') {
      displayStr =
        normRange.start.col === normRange.end.col
          ? this._getColumnName(normRange.start.col)
          : `${this._getColumnName(normRange.start.col)}:${this._getColumnName(normRange.end.col)}`
    } else if (this.selectionMode === 'row') {
      displayStr =
        normRange.start.row === normRange.end.row
          ? String(normRange.start.row + 1)
          : `${normRange.start.row + 1}:${normRange.end.row + 1}`
    } else {
      const isSingleCell =
        normRange.start.row === normRange.end.row &&
        normRange.start.col === normRange.end.col
      displayStr = isSingleCell
        ? this._toA1Notation(this.activeCell.row, this.activeCell.col)
        : `${this._toA1Notation(normRange.start.row, normRange.start.col)}:${this._toA1Notation(normRange.end.row, normRange.end.col)}`
    }
    this.activeCellDisplay.textContent = displayStr
    this.formulaBar.value =
      this.sheetDataRaw[this.activeCell.row]?.[this.activeCell.col] || ''
    if (this.rangeSelectionTargetInput && this.isSelectingForInput) {
      this._updateInputWithRange()
    }
  }
  _activateCell(row, col, shiftKey = false) {
    if (this.isEditing) {
      this._exitEditMode()
    }
    this.fillRangePreview = null
    this.selectionMode = 'cell'
    if (shiftKey) {
      this.selectedRange.end = { row: row, col: col }
    } else {
      this.selectedRange = {
        start: { row: row, col: col },
        end: { row: row, col: col },
      }
    }
    this.activeCell = { row: row, col: col }
    this._updateDisplay()
    this._hideSuggestions()
    this._scrollToCell(row, col)
  }
  _getRenderedCell(row, col) {
    return this.spreadsheetGrid.querySelector(
      `.data-cell[data-row="${row}"][data-col="${col}"]`,
    )
  }
  _enterEditMode(row, col, initialValue = '') {
    this._scrollToCell(row, col)
    requestAnimationFrame(() => {
      const cell = this._getRenderedCell(row, col)
      if (!cell) return
      const input = cell.querySelector('.cell-input')
      cell.querySelector('.cell-display-value').classList.add('editing')
      input.style.display = 'block'
      this.isEditing = !0
      this._updateFillHandleVisibilityAndPosition()
      this.autocompleteVisibleInput = input
      const rawValue = this.sheetDataRaw[row]?.[col] || ''
      input.value = initialValue || rawValue
      this.formulaBar.value = input.value
      input.addEventListener('keydown', this._handleCellInputKeyDown.bind(this))
      input.focus()
      if (initialValue) {
        input.setSelectionRange(initialValue.length, initialValue.length)
      } else {
        input.setSelectionRange(rawValue.length, rawValue.length)
      }
      this._setupAutocomplete(input)
    })
  }
  _exitEditMode() {
    if (!this.isEditing) return
    const { row, col } = this.activeCell
    const cell = this._getRenderedCell(row, col)
    this.isEditing = !1
    if (cell) {
      const input = cell.querySelector('.cell-input')
      const newValue = input.value
      input.style.display = 'none'
      cell.querySelector('.cell-display-value').classList.remove('editing')
      const normRange = this._normalizeRange(this.selectedRange)
      if (newValue !== (this.sheetDataRaw[row]?.[col] || '')) {
        this._saveState()
      }
      const rows = normRange.end.row - normRange.start.row + 1
      const cols = normRange.end.col - normRange.start.col + 1
      const newValues = Array.from({ length: rows }, () =>
        Array(cols).fill(newValue),
      )
      for (let r = normRange.start.row; r <= normRange.end.row; r++) {
        for (let c = normRange.start.col; c <= normRange.end.col; c++) {
          if (!this.sheetDataRaw[r]) this.sheetDataRaw[r] = []
          this.sheetDataRaw[r][c] = newValue
        }
      }
      if (this.hyperformulaInstance) {
        this.hyperformulaInstance.setCellContents(
          { sheet: 0, row: normRange.start.row, col: normRange.start.col },
          newValues,
        )
      } else {
        this._renderVisibleGrid()
      }
    }
    this._hideSuggestions()
    this.formulaBar.value =
      this.sheetDataRaw[this.activeCell.row]?.[this.activeCell.col] || ''
    this.autocompleteVisibleInput = this.formulaBar
    this._updateFillHandleVisibilityAndPosition()
  }
  _updateCell(row, col, value) {
    if (this.sheetDataRaw[row] && this.sheetDataRaw[row][col] === value) return
    if (!this.sheetDataRaw[row]) this.sheetDataRaw[row] = []
    this.sheetDataRaw[row][col] = value
    if (this.hyperformulaInstance) {
      this.hyperformulaInstance.setCellContents({ sheet: 0, row, col }, [
        [value],
      ])
    } else {
      this._renderVisibleGrid()
    }
  }
  _getCellDisplayValue(row, col) {
    if (!this.hyperformulaInstance) return this.sheetDataRaw[row]?.[col] || ''
    const value = this.hyperformulaInstance.getCellValue({ sheet: 0, row, col })
    if (typeof value === 'object' && value !== null && value.error) {
      return value.error
    }
    return value != null ? String(value) : ''
  }
  _setupAutocomplete(inputElement) {
    inputElement.addEventListener('input', () => {
      this._filterAndShowSuggestions(inputElement)
      if (this.isEditing) {
        this.formulaBar.value = inputElement.value
      }
    })
  }
  _filterAndShowSuggestions(inputElement) {
    clearTimeout(this.autocompleteTimeout)
    this.autocompleteTimeout = setTimeout(() => {
      const text = inputElement.value
      if (text.startsWith('=')) {
        const query = text.substring(1).toUpperCase()
        this.currentSuggestions = this.hfFunctions.filter((name) =>
          name.startsWith(query),
        )
        this._renderSuggestions(this.currentSuggestions, inputElement)
      } else {
        this._hideSuggestions()
      }
    }, 100)
  }
  _renderSuggestions(suggestions, inputElement) {
    this.autocompleteSuggestionsDiv.innerHTML = ''
    if (suggestions.length === 0) {
      this._hideSuggestions()
      return
    }
    suggestions.forEach((name) => {
      const item = document.createElement('div')
      item.className = 'autocomplete-item'
      const details = this.hfFunctionDetails[name]
      item.innerHTML = `<div class="function-name">${name}</div><div class="function-syntax">${details?.syntax || ''}</div><div class="function-description">${details?.description || ''}</div>`
      item.addEventListener('mousedown', (e) => {
        e.preventDefault()
        this._selectSuggestion(name)
      })
      this.autocompleteSuggestionsDiv.appendChild(item)
    })
    this.selectedSuggestionIndex = -1
    const rect = inputElement.getBoundingClientRect()
    Object.assign(this.autocompleteSuggestionsDiv.style, {
      top: `${rect.bottom + window.scrollY}px`,
      left: `${rect.left + window.scrollX}px`,
      minWidth: `${rect.width}px`,
      display: 'block',
    })
  }
  _hideSuggestions() {
    this.autocompleteSuggestionsDiv.style.display = 'none'
    this.currentSuggestions = []
  }
  _selectSuggestion(suggestionName) {
    if (!this.autocompleteVisibleInput) return
    this.autocompleteVisibleInput.value = `=${suggestionName}(`
    this.autocompleteVisibleInput.focus()
    const pos = this.autocompleteVisibleInput.value.length - 1
    this.autocompleteVisibleInput.setSelectionRange(pos, pos)
    if (this.isEditing) {
      this.formulaBar.value = this.autocompleteVisibleInput.value
    }
    this._hideSuggestions()
  }
  _highlightSelectedSuggestion() {
    this.autocompleteSuggestionsDiv
      .querySelectorAll('.autocomplete-item')
      .forEach((item, index) => {
        item.classList.toggle(
          'selected',
          index === this.selectedSuggestionIndex,
        )
        if (index === this.selectedSuggestionIndex) {
          item.scrollIntoView({ block: 'nearest' })
        }
      })
  }
  _handleGridClick(e) {
    const cell = e.target.closest('.data-cell')
    if (cell) {
      const row = parseInt(cell.dataset.row)
      const col = parseInt(cell.dataset.col)
      const isSingleSelection =
        this.selectedRange.start.row === this.selectedRange.end.row &&
        this.selectedRange.start.col === this.selectedRange.end.col
      if (
        !this.isEditing &&
        this.activeCell.row === row &&
        this.activeCell.col === col &&
        isSingleSelection
      ) {
        this._enterEditMode(row, col)
      } else {
        this._activateCell(row, col, e.shiftKey)
      }
    }
  }
  _handleCellInputKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const { row, col } = this.activeCell
      this._exitEditMode()
      if (row < this.sheetDataRaw.length - 1) {
        this._activateCell(row + 1, col)
      } else {
        this._activateCell(row, col)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      const { row, col } = this.activeCell
      this.isEditing = false
      const cell = this._getRenderedCell(row, col)
      if (cell) {
        const input = cell.querySelector('.cell-input')
        input.style.display = 'none'
        cell.querySelector('.cell-display-value').classList.remove('editing')
      }
      this.formulaBar.value = this.sheetDataRaw[row]?.[col] || ''
      this.formulaBar.blur()
    }
  }
  _handleGridMouseDown(e) {
    const colHeader = e.target.closest('.col-header')
    if (colHeader) {
      this.isDragging = true
      const col = parseInt(colHeader.dataset.colIndex)
      this._selectColumn(col, e.shiftKey)
      return
    }
    const rowHeader = e.target.closest('.row-header')
    if (rowHeader) {
      this.isDragging = true
      const row = parseInt(rowHeader.dataset.rowIndex)
      this._selectRow(row, e.shiftKey)
      return
    }
    const cell = e.target.closest('.data-cell')
    if (cell) {
      if (this.rangeSelectionTargetInput) {
        e.preventDefault()
        this.isSelectingForInput = !0
        const input = this.rangeSelectionTargetInput
        this.rangeSelectionInitialState = {
          value: input.value,
          start: input.selectionStart,
          end: input.selectionEnd,
        }
      } else if (this.isEditing) {
        return
      }
      this.isDragging = !0
      this._activateCell(
        parseInt(cell.dataset.row),
        parseInt(cell.dataset.col),
        e.shiftKey,
      )
    }
  }
  _handleFillHandleMouseDown(e) {
    e.preventDefault()
    e.stopPropagation()
    this.isFilling = !0
    document.body.style.cursor = 'crosshair'
  }
  _handleDocumentMouseMove(e) {
    if (this.isFilling) {
      e.preventDefault()
      const { scrollTop, scrollLeft } = this.spreadsheetContainer
      const rect = this.spreadsheetGrid.getBoundingClientRect()
      const x = e.clientX - rect.left + scrollLeft
      const y = e.clientY - rect.top + scrollTop
      const row = Math.max(
        0,
        Math.floor((y - this.HEADER_HEIGHT) / this.ROW_HEIGHT),
      )
      const col = Math.max(
        0,
        Math.floor((x - this.HEADER_WIDTH) / this.COL_WIDTH),
      )
      this.fillRangePreview = {
        start: this.selectedRange.start,
        end: { row, col },
      }
      this._renderVisibleGrid()
      return
    }
    if (!this.isDragging) return
    if (this.selectionMode === 'col') {
      const colHeader = e.target.closest('.col-header')
      if (colHeader) {
        const col = parseInt(colHeader.dataset.colIndex)
        this.selectedRange.end.col = col
        this._updateDisplay()
        this._renderVisibleGrid()
      }
      return
    }
    if (this.selectionMode === 'row') {
      const rowHeader = e.target.closest('.row-header')
      if (rowHeader) {
        const row = parseInt(rowHeader.dataset.rowIndex)
        this.selectedRange.end.row = row
        this._updateDisplay()
        this._renderVisibleGrid()
      }
      return
    }
    const cell = e.target.closest('.data-cell')
    if (cell) {
      this.selectedRange.end = {
        row: parseInt(cell.dataset.row),
        col: parseInt(cell.dataset.col),
      }
      this._updateDisplay()
      if (this.isSelectingForInput) {
        this._updateInputWithRange()
      }
      this._renderVisibleGrid()
    }
  }
  _handleDocumentMouseUp() {
    if (this.isFilling) {
      this.isFilling = !1
      document.body.style.cursor = 'default'
      if (this.fillRangePreview) {
        this._performAutoFill(this.selectedRange, this.fillRangePreview)
        this.selectedRange = this.fillRangePreview
        this.fillRangePreview = null
        this._activateCell(
          this.selectedRange.start.row,
          this.selectedRange.start.col,
          !0,
        )
      }
      return
    }
    this.isDragging = !1
    if (this.isSelectingForInput) {
      this.isSelectingForInput = !1
      this.rangeSelectionTargetInput.focus()
      this.rangeSelectionInitialState = null
    }
  }
  _performAutoFill(sourceRange, fillRange) {
    this._saveState()
    const normSource = this._normalizeRange(sourceRange)
    const normFill = this._normalizeRange(fillRange)

    const detectNumericSeries = (data) => {
      if (data.length < 2) return null
      const numbers = data.map((v) => {
        if (v === '' || v === null || isNaN(Number(v))) return NaN
        return Number(v)
      })
      if (numbers.some(isNaN)) return null
      const step = numbers[1] - numbers[0]
      for (let i = 2; i < numbers.length; i++) {
        if (Math.abs(numbers[i] - numbers[i - 1] - step) > 1e-9) {
          return null
        }
      }
      return step
    }

    const sourceRows = normSource.end.row - normSource.start.row + 1
    const sourceCols = normSource.end.col - normSource.start.col + 1
    const sourceData = Array.from({ length: sourceRows }, (_, r) =>
      Array.from(
        { length: sourceCols },
        (_, c) =>
          this.sheetDataRaw[normSource.start.row + r]?.[
            normSource.start.col + c
          ] || '',
      ),
    )

    const fillRows = normFill.end.row - normFill.start.row + 1
    const fillCols = normFill.end.col - normFill.start.col + 1

    let fullFillData = []

    if (sourceCols === fillCols && sourceRows < fillRows) {
      // Vertical fill
      const colSteps = Array.from({ length: sourceCols }, (_, c) =>
        detectNumericSeries(sourceData.map((row) => row[c])),
      )
      for (let r = normFill.start.row; r <= normFill.end.row; r++) {
        const rowData = []
        for (let c = normFill.start.col; c <= normFill.end.col; c++) {
          if (r >= normSource.start.row && r <= normSource.end.row) {
            rowData.push(this.sheetDataRaw[r]?.[c] || '')
            continue
          }
          const sourceColRel = c - normSource.start.col
          const step = colSteps[sourceColRel]
          if (step !== null) {
            const baseRow =
              r > normSource.end.row ? normSource.end.row : normSource.start.row
            const baseValue = parseFloat(this.sheetDataRaw[baseRow][c])
            rowData.push(baseValue + (r - baseRow) * step)
          } else {
            let sourceRowRel = (r - normSource.start.row) % sourceRows
            if (sourceRowRel < 0) sourceRowRel += sourceRows
            rowData.push(sourceData[sourceRowRel][sourceColRel])
          }
        }
        fullFillData.push(rowData)
      }
    } else if (sourceRows === fillRows && sourceCols < fillCols) {
      // Horizontal fill
      const rowSteps = sourceData.map((row) => detectNumericSeries(row))
      for (let r = normFill.start.row; r <= normFill.end.row; r++) {
        const rowData = []
        const sourceRowRel = r - normSource.start.row
        const step = rowSteps[sourceRowRel]
        for (let c = normFill.start.col; c <= normFill.end.col; c++) {
          if (c >= normSource.start.col && c <= normSource.end.col) {
            rowData.push(this.sheetDataRaw[r]?.[c] || '')
            continue
          }
          if (step !== null) {
            const baseCol =
              c > normSource.end.col ? normSource.end.col : normSource.start.col
            const baseValue = parseFloat(this.sheetDataRaw[r][baseCol])
            rowData.push(baseValue + (c - baseCol) * step)
          } else {
            let sourceColRel = (c - normSource.start.col) % sourceCols
            if (sourceColRel < 0) sourceColRel += sourceCols
            rowData.push(sourceData[sourceRowRel][sourceColRel])
          }
        }
        fullFillData.push(rowData)
      }
    } else {
      // Fallback to simple repeating block fill
      for (let r = normFill.start.row; r <= normFill.end.row; r++) {
        const rowData = []
        for (let c = normFill.start.col; c <= normFill.end.col; c++) {
          let sourceRowRel = (r - normSource.start.row) % sourceRows
          if (sourceRowRel < 0) sourceRowRel += sourceRows
          let sourceColRel = (c - normSource.start.col) % sourceCols
          if (sourceColRel < 0) sourceColRel += sourceCols
          rowData.push(sourceData[sourceRowRel][sourceColRel])
        }
        fullFillData.push(rowData)
      }
    }

    if (normFill.end.row >= this.sheetDataRaw.length) {
      this._addMoreRows(normFill.end.row - this.sheetDataRaw.length + 1)
    }
    for (let r = 0; r < fullFillData.length; r++) {
      const row = normFill.start.row + r
      if (!this.sheetDataRaw[row]) this.sheetDataRaw[row] = []
      for (let c = 0; c < fullFillData[r].length; c++) {
        this.sheetDataRaw[row][normFill.start.col + c] = fullFillData[r][c]
      }
    }

    this.hyperformulaInstance.setCellContents(
      { sheet: 0, row: normFill.start.row, col: normFill.start.col },
      fullFillData,
    )
  }
  _updateInputWithRange() {
    if (!this.rangeSelectionTargetInput || !this.rangeSelectionInitialState)
      return
    const normRange = this._normalizeRange(this.selectedRange)
    let rangeStr
    if (this.selectionMode === 'row') {
      rangeStr = `${normRange.start.row + 1}:${normRange.end.row + 1}`
    } else if (this.selectionMode === 'col') {
      rangeStr = `${this._getColumnName(normRange.start.col)}:${this._getColumnName(normRange.end.col)}`
    } else {
      const isSingleCell =
        normRange.start.row === normRange.end.row &&
        normRange.start.col === normRange.end.col
      rangeStr = isSingleCell
        ? this._toA1Notation(normRange.start.row, normRange.start.col)
        : `${this._toA1Notation(normRange.start.row, normRange.start.col)}:${this._toA1Notation(normRange.end.row, normRange.end.col)}`
    }
    const input = this.rangeSelectionTargetInput
    const { value, start } = this.rangeSelectionInitialState
    const newValue = value.substring(0, start) + rangeStr
    input.value = newValue
    input.setSelectionRange(newValue.length, newValue.length)
  }
  _handleFormulaBarInput() {
    if (!this.isEditing) {
      this._filterAndShowSuggestions(this.formulaBar)
    }
  }
  _handleFormulaBarKeyDown(e) {
    if (
      this.autocompleteSuggestionsDiv.style.display === 'block' &&
      ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key)
    ) {
      e.preventDefault()
      if (e.key === 'ArrowDown') {
        this.selectedSuggestionIndex =
          (this.selectedSuggestionIndex + 1) % this.currentSuggestions.length
      } else if (e.key === 'ArrowUp') {
        this.selectedSuggestionIndex =
          (this.selectedSuggestionIndex - 1 + this.currentSuggestions.length) %
          this.currentSuggestions.length
      } else if (
        (e.key === 'Enter' || e.key === 'Tab') &&
        this.currentSuggestions.length > 0
      ) {
        this._selectSuggestion(
          this.currentSuggestions[
            this.selectedSuggestionIndex > -1 ? this.selectedSuggestionIndex : 0
          ],
        )
      }
      this._highlightSelectedSuggestion()
      return
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this._commitFormulaBarChange()
      this.formulaBar.blur()
      if (this.activeCell.row < this.sheetDataRaw.length - 1) {
        this._activateCell(this.activeCell.row + 1, this.activeCell.col)
      }
    } else if (e.key === 'Escape') {
      this.formulaBar.value =
        this.sheetDataRaw[this.activeCell.row]?.[this.activeCell.col] || ''
      this.formulaBar.blur()
    }
  }
  _handleDocumentKeyDown(e) {
    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case 'z':
          e.preventDefault()
          this._undo()
          return
        case 'r':
          e.preventDefault()
          this._redo()
          return
      }
    }
    if (
      this.isEditing ||
      document.activeElement === this.formulaBar ||
      this.chartParamsPanel.style.display === 'flex'
    )
      return
    let { row, col } = this.activeCell
    const totalRows = this.sheetDataRaw.length
    const totalCols = this.sheetDataRaw[0]?.length || 0
    let navigation = false
    switch (e.key) {
      case 'ArrowUp':
        row = Math.max(0, row - 1)
        navigation = !0
        break
      case 'ArrowDown':
        row = Math.min(totalRows - 1, row + 1)
        navigation = !0
        break
      case 'ArrowLeft':
        col = Math.max(0, col - 1)
        navigation = !0
        break
      case 'ArrowRight':
        col = Math.min(totalCols - 1, col + 1)
        navigation = !0
        break
      case 'Tab':
        col = e.shiftKey
          ? Math.max(0, col - 1)
          : Math.min(totalCols - 1, col + 1)
        navigation = !0
        break
      case 'Enter':
      case 'F2':
        e.preventDefault()
        this._enterEditMode(row, col)
        break
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        this._saveState()
        const normRange = this._normalizeRange(this.selectedRange)
        for (let r = normRange.start.row; r <= normRange.end.row; r++) {
          for (let c = normRange.start.col; c <= normRange.end.col; c++) {
            this._updateCell(r, c, '')
          }
        }
        this.formulaBar.value = ''
        break
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          this._enterEditMode(row, col, e.key)
        }
    }
    if (navigation) {
      e.preventDefault()
      this._activateCell(row, col, e.shiftKey)
    }
  }
  _showChartPanel() {
    const normRange = this._normalizeRange(this.selectedRange)
    const isRangeSelected =
      normRange.start.row !== normRange.end.row ||
      normRange.start.col !== normRange.end.col
    const defaultRangeStr = isRangeSelected
      ? `${this._toA1Notation(normRange.start.row, normRange.start.col)}:${this._toA1Notation(normRange.end.row, normRange.end.col)}`
      : ''
    this.chartRangeInput.value = defaultRangeStr
    this.chartParamsPanel.style.display = 'flex'
    this.chartRangeInput.focus()
  }
  async _createChartFromPanel() {
    const rangeStr = this.chartRangeInput.value
    const chartType = this.chartTypeSelect.value
    this.chartParamsPanel.style.display = 'none'
    if (!rangeStr) return
    try {
      const parts = rangeStr.split(':').map((p) => p.trim())
      if (parts.length !== 2) throw new Error('Invalid range format.')
      const startCoords = this._parseA1Notation(parts[0])
      const endCoords = this._parseA1Notation(parts[1])
      if (!startCoords || !endCoords)
        throw new Error('Invalid cell notation in range.')
      const range = this._normalizeRange({ start: startCoords, end: endCoords })
      const labels = []
      const seriesData = []
      for (let r = range.start.row; r <= range.end.row; r++) {
        labels.push(this._getCellDisplayValue(r, range.start.col))
      }
      if (chartType === 'pie') {
        if (range.end.col > range.start.col) {
          const values = []
          const dataCol = range.start.col + 1
          for (let r = range.start.row; r <= range.end.row; r++) {
            values.push(parseFloat(this._getCellDisplayValue(r, dataCol)) || 0)
          }
          const seriesName =
            this._getCellDisplayValue(range.start.row - 1, dataCol) ||
            this._getColumnName(dataCol)
          seriesData.push({
            values: values,
            labels: labels,
            type: 'pie',
            name: seriesName,
          })
        }
      } else {
        for (let c = range.start.col + 1; c <= range.end.col; c++) {
          const yData = []
          for (let r = range.start.row; r <= range.end.row; r++) {
            yData.push(this._getCellDisplayValue(r, c))
          }
          const seriesName =
            this._getCellDisplayValue(range.start.row - 1, c) ||
            this._getColumnName(c)
          seriesData.push({
            x: labels,
            y: yData,
            name: seriesName,
            type: chartType,
          })
        }
      }
      if (seriesData.length === 0 && labels.length > 0 && chartType !== 'pie') {
        const yData = []
        for (let r = range.start.row; r <= range.end.row; r++) {
          yData.push(this._getCellDisplayValue(r, range.start.col))
        }
        seriesData.push({
          y: yData,
          name: this._getColumnName(range.start.col),
          type: chartType,
        })
      }
      this.chartPlot.innerHTML = '<button id="chart-close-btn">×</button>'
      document.getElementById('chart-close-btn').onclick = () =>
        (this.chartContainer.style.display = 'none')
      const layout = {
        title: `Chart for ${rangeStr}`,
        paper_bgcolor: getComputedStyle(document.body).getPropertyValue(
          '--bg-color',
        ),
        plot_bgcolor: getComputedStyle(document.body).getPropertyValue(
          '--bg-color',
        ),
        font: {
          color: getComputedStyle(document.body).getPropertyValue(
            '--text-color',
          ),
        },
      }
      Plotly.newPlot(this.chartPlot, seriesData, layout)
      this.chartContainer.style.display = 'flex'
    } catch (e) {
      alert(this.lang[this.currentLang].chartError + e.message)
    }
  }
  _findLastUsedRow() {
    let lastRow = -1
    for (let r = this.sheetDataRaw.length - 1; r >= 0; r--) {
      if (
        this.sheetDataRaw[r] &&
        this.sheetDataRaw[r].some((cell) => cell && String(cell).trim() !== '')
      ) {
        lastRow = r
        break
      }
    }
    return lastRow === -1 ? 0 : lastRow
  }
  _findLastUsedCol() {
    let lastCol = -1
    for (let r = 0; r < this.sheetDataRaw.length; r++) {
      const row = this.sheetDataRaw[r]
      if (!row) continue
      for (let c = row.length - 1; c >= 0; c--) {
        if (row[c] && String(row[c]).trim() !== '') {
          lastCol = Math.max(lastCol, c)
          break
        }
      }
    }
    return lastCol === -1 ? 0 : lastCol
  }
  _selectColumn(col, shiftKey = false) {
    if (this.isEditing) this._exitEditMode()
    const lastRow = this._findLastUsedRow()
    this.selectionMode = 'col'
    if (shiftKey && this.selectedRange.start) {
      this.selectedRange.end.col = col
      this.selectedRange.end.row = lastRow
      this.selectedRange.start.row = 0
    } else {
      this.activeCell = { row: 0, col: col }
      this.selectedRange = {
        start: { row: 0, col: col },
        end: { row: lastRow, col: col },
      }
    }
    this._updateDisplay()
    this._renderVisibleGrid()
  }
  _selectRow(row, shiftKey = false) {
    if (this.isEditing) this._exitEditMode()
    const lastCol = this._findLastUsedCol()
    this.selectionMode = 'row'
    if (shiftKey && this.selectedRange.start) {
      this.selectedRange.end.row = row
      this.selectedRange.end.col = lastCol
      this.selectedRange.start.col = 0
    } else {
      this.activeCell = { row: row, col: 0 }
      this.selectedRange = {
        start: { row: row, col: 0 },
        end: { row: row, col: lastCol },
      }
    }
    this._updateDisplay()
    this._renderVisibleGrid()
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const app = new SpreadsheetApp()
  app.init()
})
