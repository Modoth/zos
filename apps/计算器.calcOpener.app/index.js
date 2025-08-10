const lang = {
  zh: {
    appName: '计算器',
    save: '保存状态',
    grandTotal: '总计',
    memoryIndicator: 'M',
    close: '关闭',
  },
  en: {
    appName: 'Calculator',
    save: 'Save State',
    grandTotal: 'GT',
    memoryIndicator: 'M',
    close: 'Close',
  },
}
let currentLang = 'zh'
function getText(key) {
  return lang[currentLang][key] || key
}
function ab2str(buf) {
  return new TextDecoder().decode(buf)
}
function str2ab(str) {
  return new TextEncoder().encode(str).buffer
}
class CalculatorModel {
  constructor() {
    this.currentValue = '0'
    this.memory = 0
    this.grandTotal = 0
    this.waitingForNewNumber = false
    this.listeners = []
    this.valueStack = []
    this.operatorStack = []
    this.currentExpression = '0'
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
  }
  notify() {
    this.listeners.forEach((callback) => callback(this))
  }
  subscribe(callback) {
    this.listeners.push(callback)
  }
  unsubscribe(callback) {
    this.listeners = this.listeners.filter((listener) => listener !== callback)
  }
  precedence(op) {
    switch (op) {
      case 'add':
      case 'subtract':
        return 1
      case 'multiply':
      case 'divide':
      case 'markup':
        return 2
      default:
        return 0
    }
  }
  applyOperator(operator, val1, val2) {
    const num1 = parseFloat(val1)
    const num2 = parseFloat(val2)
    let result
    switch (operator) {
      case 'add':
        result = num1 + num2
        break
      case 'subtract':
        result = num1 - num2
        break
      case 'multiply':
        result = num1 * num2
        break
      case 'divide':
        if (num2 === 0) return 'Error'
        result = num1 / num2
        break
      case 'markup':
        result = num1 * (1 + num2 / 100)
        break
      default:
        return num2
    }
    return parseFloat(result.toPrecision(12)).toString()
  }
  digit(digitValue) {
    if (this.currentValue === 'Error') {
      this.clearAll()
      this.currentExpression = '0'
      return
    }
    if (
      this.lastEvaluatedResult !== null ||
      (this.currentValue === '0' &&
        !this.waitingForNewNumber &&
        this.operatorStack.length === 0)
    ) {
      this.clearAll()
      this.currentValue = digitValue
      this.currentExpression = digitValue
    } else if (this.waitingForNewNumber) {
      this.currentValue = digitValue
      this.currentExpression += digitValue
      this.waitingForNewNumber = false
    } else {
      this.currentValue += digitValue
      this.currentExpression += digitValue
    }
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.notify()
  }
  decimal() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      this.currentExpression = '0'
    }
    if (
      this.lastEvaluatedResult !== null ||
      (this.currentValue === '0' &&
        !this.waitingForNewNumber &&
        this.operatorStack.length === 0)
    ) {
      this.clearAll()
      this.currentValue = '0.'
      this.currentExpression = '0.'
    } else if (this.waitingForNewNumber) {
      this.currentValue = '0.'
      this.currentExpression += '0.'
      this.waitingForNewNumber = false
    } else if (!this.currentValue.includes('.')) {
      this.currentValue += '.'
      this.currentExpression += '.'
    }
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.notify()
  }
  setOperator(op) {
    if (this.currentValue === 'Error') {
      this.clearAll()
      this.currentExpression = '0'
      return
    }
    this.lastEvaluatedResult = null
    if (this.lastInputWasOperator) {
      const previousOp = this.operatorStack.pop()
      this.currentExpression = this.currentExpression.slice(
        0,
        -this.operatorDisplay(previousOp).length,
      )
    } else {
      this.valueStack.push(parseFloat(this.currentValue))
    }
    while (
      this.operatorStack.length > 0 &&
      this.precedence(this.operatorStack[this.operatorStack.length - 1]) >=
        this.precedence(op)
    ) {
      const currentOp = this.operatorStack.pop()
      const num2 = this.valueStack.pop()
      const num1 = this.valueStack.pop()
      if (num1 === undefined || num2 === undefined) {
        this.currentValue = 'Error'
        this.clearAll()
        this.currentExpression = 'Error'
        this.notify()
        return
      }
      const result = this.applyOperator(currentOp, num1, num2)
      if (result === 'Error') {
        this.currentValue = result
        this.clearAll()
        this.currentExpression = 'Error'
        this.notify()
        return
      }
      this.valueStack.push(parseFloat(result))
      this.currentValue = result
    }
    this.operatorStack.push(op)
    this.currentExpression += this.operatorDisplay(op)
    this.waitingForNewNumber = true
    this.lastInputWasOperator = true
    this.notify()
  }
  equals() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      this.currentExpression = '0'
      return
    }
    let finalResult
    if (this.lastInputWasOperator) {
      if (this.operatorStack.length > 0 && this.valueStack.length > 0) {
        const lastOp = this.operatorStack.pop()
        const lastVal = this.valueStack[this.valueStack.length - 1]
        this.valueStack.push(lastVal)
        this.operatorStack.push(lastOp)
      } else {
        if (this.operatorStack.length > 0) {
          const lastOperator = this.operatorStack[this.operatorStack.length - 1]
          const lastOperand = this.valueStack[this.valueStack.length - 1]
          this.valueStack.push(lastOperand)
        }
      }
    } else {
      this.valueStack.push(parseFloat(this.currentValue))
    }
    while (this.operatorStack.length > 0) {
      const currentOp = this.operatorStack.pop()
      const num2 = this.valueStack.pop()
      const num1 = this.valueStack.pop()
      if (num1 === undefined || num2 === undefined) {
        this.currentValue = 'Error'
        this.clearAll()
        this.currentExpression = 'Error'
        this.notify()
        return
      }
      const result = this.applyOperator(currentOp, num1, num2)
      if (result === 'Error') {
        this.currentValue = result
        this.clearAll()
        this.currentExpression = 'Error'
        this.notify()
        return
      }
      this.valueStack.push(parseFloat(result))
    }
    if (this.valueStack.length === 1) {
      finalResult = this.valueStack.pop().toString()
      this.currentValue = finalResult
      this.grandTotal = parseFloat(
        this.applyOperator('add', this.grandTotal, finalResult),
      )
      this.lastEvaluatedResult = finalResult
    } else {
      if (this.currentValue !== 'Error') {
        finalResult = this.currentValue
      } else {
        finalResult = 'Error'
      }
    }
    this.clearCalculationState()
    this.waitingForNewNumber = true
    this.lastInputWasOperator = false
    this.currentExpression = finalResult
    this.notify()
  }
  clearCalculationState() {
    this.valueStack = []
    this.operatorStack = []
  }
  operatorDisplay(op) {
    switch (op) {
      case 'add':
        return '+'
      case 'subtract':
        return '-'
      case 'multiply':
        return '*'
      case 'divide':
        return '/'
      case 'markup':
        return 'MU'
      default:
        return ''
    }
  }
  clearAll() {
    this.currentValue = '0'
    this.memory = 0
    this.grandTotal = 0
    this.waitingForNewNumber = false
    this.valueStack = []
    this.operatorStack = []
    this.currentExpression = '0'
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.notify()
  }
  clearEntry() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      return
    }
    this.currentValue = '0'
    this.waitingForNewNumber = false
    this.lastEvaluatedResult = null
    this.notify()
  }
  memoryAdd() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      return
    }
    this.memory = parseFloat(
      this.applyOperator('add', this.memory, this.currentValue),
    )
    this.currentValue = this.memory.toString()
    this.waitingForNewNumber = true
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.currentExpression = this.currentValue
    this.notify()
  }
  memorySubtract() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      return
    }
    this.memory = parseFloat(
      this.applyOperator('subtract', this.memory, this.currentValue),
    )
    this.currentValue = this.memory.toString()
    this.waitingForNewNumber = true
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.currentExpression = this.currentValue
    this.notify()
  }
  memoryRecall() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      return
    }
    this.currentValue = this.memory.toString()
    this.waitingForNewNumber = true
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.currentExpression = this.currentValue
    this.notify()
  }
  grandTotalF() {
    if (this.currentValue === 'Error') {
      this.clearAll()
      return
    }
    this.currentValue = this.grandTotal.toString()
    this.waitingForNewNumber = true
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.currentExpression = this.currentValue
    this.notify()
  }
  markup() {
    this.setOperator('markup')
  }
  loadState(state) {
    this.currentValue = state.currentValue || '0'
    this.memory = state.memory || 0
    this.grandTotal = state.grandTotal || 0
    this.waitingForNewNumber = state.waitingForNewNumber || false
    this.valueStack = []
    this.operatorStack = []
    this.currentExpression = this.currentValue
    this.lastInputWasOperator = false
    this.lastEvaluatedResult = null
    this.notify()
  }
  getState() {
    return {
      currentValue: this.currentValue,
      memory: this.memory,
      grandTotal: this.grandTotal,
      waitingForNewNumber: this.waitingForNewNumber,
    }
  }
}
class CalculatorViewModel {
  constructor(model) {
    this.model = model
    this.displayValueElement = document.getElementById('display-value')
    this.memoryIndicatorElement = document.getElementById('memory-indicator')
    this.expressionDisplayElement =
      document.getElementById('expression-display')
    this.model.subscribe(this.render.bind(this))
  }
  render(model) {
    this.displayValueElement.textContent = model.currentValue
    this.expressionDisplayElement.textContent = model.currentExpression
    if (model.waitingForNewNumber) {
      this.displayValueElement.classList.add('waiting-input')
    } else {
      this.displayValueElement.classList.remove('waiting-input')
    }
    this.memoryIndicatorElement.style.visibility =
      model.memory !== 0 ? 'visible' : 'hidden'
    const defaultFontSizeEm = 1.8
    const minFontSizeEm = 0.8
    this.displayValueElement.style.fontSize = `${defaultFontSizeEm}em`
    const containerWidth = this.displayValueElement.clientWidth
    const contentScrollWidth = this.displayValueElement.scrollWidth
    const pxBuffer = 2
    if (contentScrollWidth > containerWidth + pxBuffer) {
      const scaleFactor = (containerWidth + pxBuffer) / contentScrollWidth
      let newFontSize = defaultFontSizeEm * scaleFactor
      newFontSize = Math.max(newFontSize, minFontSizeEm)
      this.displayValueElement.style.fontSize = `${newFontSize}em`
    }
    this.saveState()
  }
  handleButtonClick(command, value) {
    switch (command) {
      case 'digit':
        this.model.digit(value)
        break
      case 'decimal':
        this.model.decimal()
        break
      case 'operator':
        if (typeof this.model.setOperator === 'function') {
          this.model.setOperator(value)
        } else {
          console.error(
            'CalculatorModel.setOperator method is not defined or not a function.',
          )
        }
        break
      case 'equals':
        this.model.equals()
        break
      case 'clearAll':
        this.model.clearAll()
        break
      case 'clearEntry':
        this.model.clearEntry()
        break
      case 'memory':
        switch (value) {
          case 'M+':
            this.model.memoryAdd()
            break
          case 'M-':
            this.model.memorySubtract()
            break
          case 'MR':
            this.model.memoryRecall()
            break
          case 'MC':
            this.model.memoryClear()
            break
        }
        break
      case 'grandTotal':
        this.model.grandTotalF()
        break
      case 'markup':
        this.model.markup()
        break
    }
  }
  async saveState() {
    if (typeof $file !== 'undefined' && typeof $file.write === 'function') {
      try {
        const state = this.model.getState()
        const jsonString = JSON.stringify(state)
        await $file.write(str2ab(jsonString))
      } catch (error) {
        console.error('Failed to save calculator state:', error)
      }
    }
  }
  async loadState() {
    if (typeof $file !== 'undefined' && typeof $file.read === 'function') {
      try {
        const buffer = await $file.read()
        const jsonString = ab2str(buffer)
        const state = JSON.parse(jsonString)
        this.model.loadState(state)
      } catch (error) {
        console.warn('No saved state found or failed to load:', error)
        this.model.clearAll()
      }
    } else {
      this.model.clearAll()
    }
  }
  toggleTheme() {
    const currentTheme = document.body.getAttribute('data-theme')
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark'
    document.body.setAttribute('data-theme', newTheme)
  }
  registerMenus() {
    if (
      typeof $window !== 'undefined' &&
      typeof $window.registerMenus === 'function'
    ) {
      const menus = []
      $window.registerMenus(...menus)
    }
  }
}
document.addEventListener('DOMContentLoaded', async () => {
  const model = new CalculatorModel()
  const viewModel = new CalculatorViewModel(model)
  document.querySelectorAll('.buttons .button').forEach((button) => {
    button.addEventListener('click', () => {
      const command = button.dataset.command
      const value = button.dataset.value || button.textContent
      viewModel.handleButtonClick(command, value)
    })
  })
  await viewModel.loadState()
  viewModel.registerMenus()
})
