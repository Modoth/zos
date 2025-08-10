import AcLangError from './AcLangError.js'
import Parser from './Parser.js'
import ACCompiler from './ACCompiler.js'
import ACAssemblyCompiler from './ACAssemblyCompiler.js'

class StopExecutionError extends Error {
  constructor(message = 'Execution stopped by user.') {
    super(message)
    this.name = 'StopExecutionError'
  }
}

class Environment {
  constructor(parent = null) {
    this.vars = {}
    this.parent = parent
  }
  define(name, value) {
    this.vars[name] = value
  }
  get(name) {
    if (this.vars[name] !== undefined) return this.vars[name]
    if (this.parent) return this.parent.get(name)
    throw new AcLangError(`Undefined variable: ${name}`)
  }
  assign(name, value) {
    if (this.vars[name] !== undefined) {
      this.vars[name] = value
      return
    }
    if (this.parent) {
      this.parent.assign(name, value)
      return
    }
    throw new AcLangError(`Undefined variable for assignment: ${name}`)
  }
}

// Malloc implementation constants
const HEAP_START = 16 // Start heap after some reserved space (e.g., for sentinel pointers).
const CHUNK_HEADER_SIZE = 4 // For size and flags.
const MIN_CHUNK_SIZE = 16 // Must be large enough for header, fd, and bk pointers.
const ALIGNMENT = 8 // Chunks should be aligned.
const IN_USE_FLAG = 1 // The LSB of the size field.

export class ACInterpreter {
  constructor(config) {
    const memorySize = config.memorySize || 65536
    const stackSize = config.stackSize || 8192
    if (memorySize <= stackSize)
      throw new Error('Memory size must be greater than stack size.')
    this.memory = new ArrayBuffer(memorySize)
    this.memView = new DataView(this.memory)
    this.stackBase = memorySize
    this.stackPointer = this.stackBase
    this.interpret = config.interpret
    this.control = config.control || {
      shouldPause: () => false,
      shouldStop: () => false,
      onMemoryAccess: async () => {},
      onPutInt: () => {},
      onDebuggerPause: async () => 'resume',
    }

    this.debuggerState = 'running' // running, paused, step_over, step_into, step_out
    this.breakpoints = new Set()
    this.callStackDepth = 0
    this.stepOverStackDepth = -1
    this.stepOutStackDepth = -1
    this.stats = this.initStats()
    this.lastProcessedLine = null
    this.isVisualizationActive = false
    this.isSyncRun = false
  }

  initStats() {
    return {
      memReads: 0,
      memWrites: 0,
      maxStackUsed: 0,
      maxHeapUsed: 0,
      loopIterations: 0,
      functionCalls: 0,
      builtinCalls: {},
      basicOps: 0,
    }
  }

  incrementOpCount() {
    this.stats.basicOps++
  }

  updateMaxStackUsed() {
    const used = this.stackBase - this.stackPointer
    if (used > this.stats.maxStackUsed) {
      this.stats.maxStackUsed = used
    }
  }

  // Fast, synchronous, private helper for memory writes.
  _writeMemSync(address, value) {
    this.memView.setInt32(address, value, true)
    this.stats.memWrites++
  }

  // Fast, synchronous, private helper for memory reads.
  _readMemSync(address) {
    this.stats.memReads++
    return this.memView.getInt32(address, true)
  }

  poke(address, value) {
    this.memView.setInt32(address, value, true)
  }

  // This is the "slow path" for writes, used only when visualization is active.
  writeMem(address, value) {
    this.memView.setInt32(address, value, true)
    this.stats.memWrites++

    if (this.control.shouldStop()) throw new StopExecutionError()
    const checkPause = () =>
      new Promise((r) => {
        const check = () => {
          if (this.control.shouldStop()) throw new StopExecutionError()
          if (!this.control.shouldPause() || this.debuggerState === 'paused')
            r()
          else setTimeout(check, 100)
        }
        check()
      })
    return Promise.all([
      checkPause(),
      this.control.onMemoryAccess({ address, value, type: 'write' }),
    ])
  }

  // This is the "slow path" for reads, used only when visualization is active.
  readMem(address, noEvent = false) {
    const value = this.memView.getInt32(address, true)
    if (!noEvent) {
      this.stats.memReads++
      if (this.control.shouldStop()) throw new StopExecutionError()
      const checkPause = () =>
        new Promise((r) => {
          const check = () => {
            if (this.control.shouldStop()) throw new StopExecutionError()
            if (!this.control.shouldPause() || this.debuggerState === 'paused')
              r()
            else setTimeout(check, 100)
          }
          check()
        })
      return checkPause()
        .then(() =>
          this.control.onMemoryAccess({ address, value, type: 'read' }),
        )
        .then(() => value)
    }
    return Promise.resolve(value)
  }

  directWriteMem(address, value) {
    this.memView.setInt32(address, value, true)
  }

  async _runGenerator(generator) {
    let lastValue = undefined
    while (true) {
      const { value: yielded, done } = generator.next(lastValue)

      if (done) {
        return yielded
      }

      if (yielded && typeof yielded.then === 'function') {
        lastValue = await yielded
      } else {
        lastValue = yielded
      }
    }
  }

  async _execute(ast, inputStream, breakpoints, isSync) {
    try {
      this.inputStream = [...inputStream]
      this.outputStream = []
      this.stackPointer = this.stackBase
      this.isSyncRun = isSync
      this.breakpoints = isSync ? new Set() : breakpoints
      this.debuggerState = 'running'
      this.stats = this.initStats()
      this.lastProcessedLine = null
      this.isVisualizationActive = isSync
        ? false
        : this.control.isVisualizationActive()
      this.initHeap()

      this.globalEnv = new Environment()
      this.types = ast.structs
      if (ast.typeAliases) {
        for (const alias in ast.typeAliases) {
          const originalName = ast.typeAliases[alias].replace(/\*+$/, '')
          if (this.types[originalName]) {
            this.types[alias] = this.types[originalName]
          }
        }
      }

      this.functions = ast.functions
      this.functionMap = Object.keys(this.functions)
      this.functionNameToIndex = this.functionMap.reduce(
        (acc, name, i) => ({ ...acc, [name]: i }),
        {},
      )
      this.setupBuiltins()
      if (!this.functions['main'])
        throw new AcLangError('main function not found')

      const mainCall = {
        type: 'CallExpression',
        callee: { type: 'Identifier', name: 'main' },
        args: [],
        line: this.functions['main'].line,
      }

      const mainGenerator = this.visit(mainCall, this.globalEnv, true)
      await this._runGenerator(mainGenerator)

      return { success: true, output: this.outputStream, stats: this.stats }
    } catch (e) {
      if (e instanceof StopExecutionError) {
        return { success: false, error: e.message, stats: this.stats }
      }
      console.error(e)
      const baseError = e.message
      let finalError =
        e instanceof AcLangError
          ? this.lastProcessedLine
            ? `Line ${this.lastProcessedLine}: ${baseError}`
            : baseError
          : 'An unexpected internal error occurred.'

      return {
        success: false,
        error: finalError,
        stats: this.stats,
      }
    } finally {
      this.isSyncRun = false
    }
  }

  run(ast, inputStream, breakpoints = new Set()) {
    // Check if the user has selected the Wasm compiler via a config flag.
    if (this.interpret === 'wasm') {
      return this._compileExecuteWasm(ast, inputStream)
    }
    // Fallback to JS compiler or interpreter
    if (this.interpret === 'js') {
      return this._compileExecuteJs(ast, inputStream)
    }
    return this._execute(ast, inputStream, breakpoints, false)
  }

  runSync(ast, inputStream) {
    return this._execute(ast, inputStream, new Set(), true)
  }

  async _compileExecuteWasm(ast, inputStream) {
    try {
      // Dynamically import wabt.js from a CDN. This is required to compile
      // the text-based .wat format to a binary .wasm module.
      const wabtId = 'wabt-script'
      if(!document.getElementById(wabtId)){
        await new Promise(resolve => {
          const script =  document.createElement('script')
          script.src = '/npm/wabt@1.0.32/index.js'
          script.onload = async ()=>{
            window.wabt = await WabtModule()
            resolve()
          }
          script.id = wabtId
          document.head.appendChild(script)
        })
      }
      const wabt = window.wabt

      this.inputStream = [...inputStream]
      this.stats = this.initStats()
      this.types = ast.structs

      // Phase 1: Compile AST to WAT (WebAssembly Text Format) and JS Glue Code
      const compiler = new ACAssemblyCompiler(ast)
      const { wat, glue } = compiler.compile()

      // Phase 2: Compile WAT to a Wasm binary buffer using WABT
      const wasmModule = wabt.parseWat('module.wat', wat)
      const { buffer: wasmBytes } = wasmModule.toBinary({
        log: false,
        write_debug_names: true,
      })

      // Phase 3: Dynamically import the generated glue code as a JS module
      // A data URI is used to treat the string as a module file.
      const glueModule = await import(
        'data:text/javascript,' + encodeURIComponent(glue)
      )

      // Phase 4: Prepare the configuration and execute the Wasm module via the glue code
      const config = {
        inputStream: this.inputStream,
        onPutInt: this.control.onPutInt,
        onGetError: (msg) => {
          throw new AcLangError(msg)
        },
        memorySize: this.memory.byteLength,
        stackSize: this.stackBase - this.stackPointer,
      }

      const result = await glueModule.runWasm(wasmBytes, config)

      // Wasm execution doesn't produce detailed stats like the interpreter.
      // We can only track what the host (JS) sees.
      this.stats.builtinCalls.putInt = result.output?.length || 0

      return { ...result, stats: this.stats }
    } catch (e) {
      if (e instanceof StopExecutionError) {
        return { success: false, error: e.message, stats: this.stats }
      }
      console.error('Error during Wasm compiled execution:', e)
      const errorMsg =
        e instanceof AcLangError
          ? e.message
          : `An unexpected error occurred during Wasm execution: ${e.message}`
      return { success: false, error: errorMsg, stats: this.stats }
    }
  }

  async _compileExecuteJs(ast, inputStream) {
    try {
      this.inputStream = [...inputStream]
      this.outputStream = []
      this.stackPointer = this.stackBase
      this.stats = this.initStats()
      this.initHeap()
      this.types = ast.structs

      // Phase 1: Compile AST to JavaScript
      const compiler = new ACCompiler(ast)
      const compiledCode = compiler.compile()

      // Prepare execution context for the compiled function
      const context = {
        memView: this.memView,
        stackBase: this.stackBase,
        heapTop: this.heapTop,
        putInt: (val) => {
          this.outputStream.push(val)
          if (this.control.onPutInt) this.control.onPutInt(val)
        },
        inputStream: this.inputStream,
        builtins: {
          _malloc: this._malloc.bind(this),
          _free: this._free.bind(this),
        },
      }

      // Phase 2: Execute the generated code
      const compiledFunc = new Function('ctx', compiledCode)
      compiledFunc(context)

      return { success: true, output: this.outputStream, stats: this.stats }
    } catch (e) {
      if (e instanceof StopExecutionError) {
        return { success: false, error: e.message, stats: this.stats }
      }
      console.error('Error during compiled execution:', e)
      const errorMsg =
        e instanceof AcLangError
          ? e.message
          : 'An unexpected error occurred in compiled code.'
      return { success: false, error: errorMsg, stats: this.stats }
    }
  }

  setupBuiltins() {
    this.globalEnv.define('malloc', {
      builtin: (args) => {
        if (args.length !== 1)
          throw new AcLangError('malloc requires 1 argument')
        const size = args[0]
        if (size <= 0) return 0
        return this._malloc(size)
      },
    })
    this.globalEnv.define('free', {
      builtin: (args) => {
        if (args.length !== 1) throw new AcLangError('free requires 1 argument')
        const ptr = args[0]
        if (ptr !== 0) {
          // Freeing null is a no-op.
          this._free(ptr)
        }
        return 0
      },
    })
    this.globalEnv.define('getInt', {
      builtin: () => {
        if (this.inputStream.length === 0)
          throw new AcLangError('Input stream is empty')
        return this.inputStream.shift()
      },
    })
    this.globalEnv.define('putInt', {
      builtin: (args) => {
        if (args.length !== 1)
          throw new AcLangError('putInt requires 1 argument')
        const value = args[0]
        this.outputStream.push(value)
        if (this.control.onPutInt) {
          this.control.onPutInt(value)
        }
      },
    })

    const sleepBuiltin = {
      isAsync: true,
      builtin: (args) => {
        if (this.isSyncRun) {
          return Promise.resolve(0)
        }
        if (args.length !== 1)
          throw new AcLangError('sleep requires 1 argument (ms)')
        return new Promise((r) => setTimeout(r, args[0]))
      },
    }
    this.globalEnv.define('sleep', sleepBuiltin)

    this.globalEnv.define('exit', {
      builtin: (args) => {
        const exitCode = args.length > 0 ? args[0] : 0
        throw new StopExecutionError(`Exited with code ${exitCode}.`)
      },
    })
  }

  *preVisitStatement(node, env) {
    if (node && node.line) {
      this.lastProcessedLine = node.line
    }

    if (this.isSyncRun) return

    if (this.control.shouldStop()) throw new StopExecutionError()
    if (!node || !node.line) return

    const shouldBreak =
      (this.breakpoints.has(node.line) && this.debuggerState !== 'step_out') ||
      this.debuggerState === 'step_into' ||
      (this.debuggerState === 'step_over' &&
        this.callStackDepth <= this.stepOverStackDepth) ||
      (this.debuggerState === 'step_out' &&
        this.callStackDepth < this.stepOutStackDepth)

    if (shouldBreak) {
      this.debuggerState = 'paused'
      const command = yield this.control.onDebuggerPause(node.line, env)
      this.handleDebuggerCommand(command)
    }
  }

  handleDebuggerCommand(command) {
    switch (command) {
      case 'resume':
        this.debuggerState = 'running'
        break
      case 'step_over':
        this.debuggerState = 'step_over'
        this.stepOverStackDepth = this.callStackDepth
        break
      case 'step_into':
        this.debuggerState = 'step_into'
        break
      case 'step_out':
        this.debuggerState = 'step_out'
        this.stepOutStackDepth = this.callStackDepth
        break
    }
  }

  *visit(node, env, isTopLevelCall = false) {
    if (!isTopLevelCall && node.type !== 'Block')
      yield* this.preVisitStatement(node, env)
    if (
      !node ||
      node.type === 'EmptyStatement' ||
      node.type === 'StructDefinitionStatement'
    )
      return
    const visitor = `visit${node.type}`
    if (this[visitor]) return yield* this[visitor](node, env)
    throw new AcLangError(`No visitor for node type: ${node.type}`)
  }

  *_inferExprType(exprNode, env) {
    if (exprNode.type === 'Identifier') return env.get(exprNode.name).type
    if (exprNode.type === 'UnaryOp' && exprNode.operator === '*') {
      const pointerType = yield* this._inferExprType(exprNode.right, env)
      if (!pointerType.isPointer)
        throw new AcLangError(
          `Cannot dereference non-pointer: ${pointerType.name}`,
        )
      const newTypeName = pointerType.name.slice(0, -1)
      const newIsPointer = newTypeName.includes('*')
      return { name: newTypeName, isPointer: newIsPointer }
    }
    if (
      exprNode.type === 'BinaryOp' &&
      ['+', '-'].includes(exprNode.operator)
    ) {
      const leftType = yield* this._inferExprType(exprNode.left, env)
      if (leftType.isPointer) return leftType
      const rightType = yield* this._inferExprType(exprNode.right, env)
      if (rightType.isPointer) return rightType
    }
    if (exprNode.type === 'MemberAccess') {
      const lvalue = yield* this.evaluateLValue(exprNode, env)
      return lvalue.type
    }
    if (exprNode.type === 'CastExpression') {
      return exprNode.castType
    }
    return { name: 'int', isPointer: false }
  }

  *visitSizeOfExpression(node, env) {
    const arg = node.argument
    if (arg.type === 'Identifier') {
      const variable = env.get(arg.name)
      if (variable.isArray) return variable.arraySizeInBytes
    }
    if (arg.type === 'MemberAccess') {
      const lvalue = yield* this.evaluateLValue(arg, env)
      if (lvalue.isArray) {
        return lvalue.arraySizeInBytes
      }
    }
    if (arg.type === 'TypeName') {
      if (arg.value.name === 'void' && !arg.value.isPointer) {
        throw new AcLangError('sizeof applied to void type')
      }
      const typeName = arg.value.name.replace(/\*+$/, '')
      const typeInfo = this.types[typeName]
      if (!typeInfo)
        throw new AcLangError(`Unknown type in sizeof: ${typeName}`)
      return arg.value.isPointer ? 4 : typeInfo.size
    }
    const exprType = yield* this._inferExprType(arg, env)
    const typeName = exprType.name.replace(/\*+$/, '')
    const typeInfo = this.types[typeName]
    if (!typeInfo)
      throw new AcLangError(`Cannot determine size of type '${typeName}'`)
    return exprType.isPointer ? 4 : typeInfo.size
  }

  *visitBlock(node, env) {
    const originalSp = this.stackPointer
    const blockEnv = new Environment(env)
    try {
      for (const stmt of node.statements) {
        const result = yield* this.visit(stmt, blockEnv)
        if (
          result &&
          (result.isReturn || result.isBreak || result.isContinue)
        ) {
          return result
        }
      }
    } finally {
      // Every time a block is exited, its stack frame is released.
      this.stackPointer = originalSp
    }
  }

  *visitDeclarationList(node, env) {
    for (const declaration of node.declarations) {
      yield* this.visit(declaration, env)
    }
  }

  *visitVariableDeclaration(node, env) {
    if (node.isArrayDeclaration) {
      const {
        varName,
        varType,
        arrayDimensionExprs,
        elementType,
        arrayInitializer,
      } = node

      const dimensions = []
      for (const expr of arrayDimensionExprs) {
        if (expr) {
          dimensions.push(yield* this.visit(expr, env))
        } else {
          dimensions.push(null)
        }
      }

      const allocAndInit = function* (dims, currentInitializer, self) {
        let size = dims[0]
        const remainingDims = dims.slice(1)

        if (size === null) {
          if (
            !currentInitializer ||
            currentInitializer.type !== 'ArrayLiteral'
          ) {
            throw new AcLangError(
              'Array size missing and no/invalid initializer',
            )
          }
          size = currentInitializer.elements.length
        }

        const isLeafDimension = remainingDims.length === 0
        const elementSize = isLeafDimension
          ? self.types[elementType.name].size
          : 4

        const totalBlockSize = size * elementSize
        self.stackPointer -= totalBlockSize
        self.updateMaxStackUsed()
        const blockAddress = self.stackPointer
        if (self.stackPointer < self.heapTop)
          throw new AcLangError('Stack overflow')

        for (let i = 0; i < size; i++) {
          const elementAddress = blockAddress + i * elementSize
          const subInitializer =
            currentInitializer && i < currentInitializer.elements.length
              ? currentInitializer.elements[i]
              : null

          if (isLeafDimension) {
            let value = 0
            if (subInitializer) {
              if (subInitializer.type === 'ArrayLiteral')
                throw new AcLangError('Too many braces in initializer')
              value = yield* self.visit(subInitializer, env)
            }
            if (self.isVisualizationActive) {
              yield self.writeMem(elementAddress, value)
            } else {
              self._writeMemSync(elementAddress, value)
            }
          } else {
            const subArrayAddress = yield* allocAndInit(
              remainingDims,
              subInitializer,
              self,
            )
            if (self.isVisualizationActive) {
              yield self.writeMem(elementAddress, subArrayAddress)
            } else {
              self._writeMemSync(elementAddress, subArrayAddress)
            }
          }
        }
        return blockAddress
      }

      const baseAddress = yield* allocAndInit(
        dimensions,
        arrayInitializer,
        this,
      )
      env.define(varName, {
        address: baseAddress,
        type: varType,
        isArray: true,
        arraySizeInBytes: dimensions[0] * this.types[elementType.name].size,
      })
    } else {
      const size =
        node.varType.isPointer || node.varType.isFunctionPointer
          ? 4
          : this.types[node.varType.name.replace(/\*+$/, '')].size
      this.stackPointer -= size
      this.updateMaxStackUsed()
      const addr = this.stackPointer
      if (this.stackPointer < this.heapTop)
        throw new AcLangError('Stack overflow')
      env.define(node.varName, { address: addr, type: node.varType })
      if (node.init) {
        const value = yield* this.visit(node.init, env)
        if (this.isVisualizationActive) {
          yield this.writeMem(addr, value)
        } else {
          this._writeMemSync(addr, value)
        }
      }
    }
  }

  *visitIfStatement(node, env) {
    if ((yield* this.visit(node.condition, env)) !== 0)
      return yield* this.visit(node.thenBranch, env)
    else if (node.elseBranch) return yield* this.visit(node.elseBranch, env)
  }

  *visitWhileStatement(node, env) {
    while ((yield* this.visit(node.condition, env)) !== 0) {
      this.stats.loopIterations++
      const result = yield* this.visit(node.body, env)
      if (result) {
        if (result.isReturn) return result
        if (result.isBreak) break
        if (result.isContinue) continue
      }
    }
  }

  *visitForStatement(node, env) {
    const originalSp = this.stackPointer
    const forEnv = new Environment(env)
    try {
      if (node.init) yield* this.visit(node.init, forEnv)
      while (
        !node.condition ||
        (yield* this.visit(node.condition, forEnv)) !== 0
      ) {
        this.stats.loopIterations++
        const result = yield* this.visit(node.body, forEnv)
        if (result) {
          if (result.isReturn) return result
          if (result.isBreak) break
          if (result.isContinue) {
            if (node.increment) yield* this.visit(node.increment, forEnv)
            continue
          }
        }
        if (node.increment) yield* this.visit(node.increment, forEnv)
      }
    } finally {
      // The entire for-loop has its own scope, release its stack.
      this.stackPointer = originalSp
    }
  }

  *visitReturnStatement(node, env) {
    return {
      isReturn: true,
      value: node.value ? yield* this.visit(node.value, env) : 0,
    }
  }
  *visitBreakStatement() {
    return { isBreak: true }
  }
  *visitContinueStatement() {
    return { isContinue: true }
  }

  *visitExpressionStatement(node, env) {
    yield* this.visit(node.expression, env)
  }

  *visitUpdateExpression(node, env) {
    this.incrementOpCount();
    const lvalue = yield* this.evaluateLValue(node.argument, env);
    if (!lvalue || lvalue.address === undefined) {
      throw new AcLangError('Expression is not assignable');
    }

    const originalValue = this.isVisualizationActive
      ? yield this.readMem(lvalue.address)
      : this._readMemSync(lvalue.address);

    let amount = 1;
    // Handle pointer increment/decrement by scaling by the size of the pointed-to type.
    if (lvalue.type && lvalue.type.isPointer) {
      const elementTypeName = lvalue.type.name.slice(0, -1);
      const elementType = { name: elementTypeName, isPointer: elementTypeName.includes('*') };
      const typeInfo = this.types[elementType.name];

      if (elementType.isPointer) {
        amount = 4; // Size of a pointer
      } else if (typeInfo && typeInfo.size > 0) {
        amount = typeInfo.size;
      } else {
        throw new AcLangError(`Cannot determine size for pointer type '${lvalue.type.name}' in update expression`);
      }
    }

    const change = node.operator === '++' ? amount : -amount;
    const newValue = originalValue + change;

    if (this.isVisualizationActive) {
      yield this.writeMem(lvalue.address, newValue);
    } else {
      this._writeMemSync(lvalue.address, newValue);
    }

    return node.prefix ? newValue : originalValue;
  }

  *visitAssignment(node, env) {
    if (node.left.type === 'Identifier' && env.get(node.left.name)?.isArray)
      throw new AcLangError('Assignment to expression with array type')
    const value = yield* this.visit(node.right, env)
    const lvalue = yield* this.evaluateLValue(node.left, env)
    if (this.isVisualizationActive) {
      yield this.writeMem(lvalue.address, value)
    } else {
      this._writeMemSync(lvalue.address, value)
    }
    return value
  }

  *visitBinaryOp(node, env) {
    this.incrementOpCount()
    if (['+', '-'].includes(node.operator)) {
      const leftType = yield* this._inferExprType(node.left, env)
      const rightType = yield* this._inferExprType(node.right, env)

      if (leftType.isPointer || rightType.isPointer) {
        const getElementSize = (pointerType) => {
          if (!pointerType.isPointer)
            throw new AcLangError(
              'Internal error: getElementSize called on non-pointer',
            )
          const elementFullTypeName = pointerType.name.slice(0, -1)
          if (
            elementFullTypeName.endsWith('*') ||
            elementFullTypeName === 'function'
          ) {
            return 4 // pointer to pointer, pointer to function
          }
          const elementTypeInfo = this.types[elementFullTypeName]
          if (!elementTypeInfo || elementTypeInfo.size === 0) {
            throw new AcLangError(
              `Cannot perform pointer arithmetic on pointer to incomplete type '${elementFullTypeName}'`,
            )
          }
          return elementTypeInfo.size
        }

        const leftVal = yield* this.visit(node.left, env)
        const rightVal = yield* this.visit(node.right, env)

        // ptr +/- int
        if (leftType.isPointer && !rightType.isPointer) {
          const elementSize = getElementSize(leftType)
          if (node.operator === '+') return leftVal + rightVal * elementSize
          return leftVal - rightVal * elementSize
        }

        // int + ptr
        if (
          !leftType.isPointer &&
          rightType.isPointer &&
          node.operator === '+'
        ) {
          const elementSize = getElementSize(rightType)
          return rightVal + leftVal * elementSize
        }

        // ptr - ptr
        if (
          leftType.isPointer &&
          rightType.isPointer &&
          node.operator === '-'
        ) {
          if (leftType.name !== rightType.name) {
            throw new AcLangError(
              `Subtracting pointers of different types: '${leftType.name}' and '${rightType.name}'`,
            )
          }
          const elementSize = getElementSize(leftType)
          return (leftVal - rightVal) / elementSize
        }

        throw new AcLangError(
          `Invalid operands for pointer arithmetic: ${leftType.name} ${node.operator} ${rightType.name}`,
        )
      }
    }

    const left = yield* this.visit(node.left, env)
    const right = yield* this.visit(node.right, env)
    switch (node.operator) {
      case '+':
        return left + right
      case '-':
        return left - right
      case '*':
        return left * right
      case '/':
        return Math.floor(left / right)
      case '%':
        return left % right
      case '==':
        return left === right ? 1 : 0
      case '!=':
        return left !== right ? 1 : 0
      case '<':
        return left < right ? 1 : 0
      case '>':
        return left > right ? 1 : 0
      case '<=':
        return left <= right ? 1 : 0
      case '>=':
        return left >= right ? 1 : 0
      case '&&':
        return left && right ? 1 : 0
      case '||':
        return left || right ? 1 : 0
      case '&':
        return left & right
      case '|':
        return left | right
      case '^':
        return left ^ right
      case '<<':
        return left << right
      case '>>':
        return left >> right
      default:
        throw new AcLangError(`Unknown binary operator: ${node.operator}`)
    }
  }

  *visitUnaryOp(node, env) {
    this.incrementOpCount()
    if (node.operator === '*') {
      const lvalue = yield* this.evaluateLValue(node, env)
      return this.isVisualizationActive
        ? yield this.readMem(lvalue.address)
        : this._readMemSync(lvalue.address)
    }
    const rightVal = yield* this.visit(node.right, env)
    switch (node.operator) {
      case '-':
        return -rightVal
      case '!':
        return rightVal === 0 ? 1 : 0
      case '~':
        return ~rightVal
      default:
        throw new AcLangError(`Unknown unary operator: ${node.operator}`)
    }
  }

  *visitLiteral(node) {
    return node.value
  }

  *visitAddressOf(node, env) {
    const expr = node.expression
    if (expr.type === 'Identifier' && this.functionNameToIndex[expr.name]) {
      return this.functionNameToIndex[expr.name]
    }
    return (yield* this.evaluateLValue(expr, env)).address
  }

  *visitIdentifier(node, env) {
    const variable = env.get(node.name)
    if (variable.isArray) return variable.address
    return this.isVisualizationActive
      ? yield this.readMem(variable.address)
      : this._readMemSync(variable.address)
  }

  *visitCastExpression(node, env) {
    return yield* this.visit(node.expression, env)
  }

  *visitCallExpression(node, env, isTopLevelCall = false) {
    if (node.line) this.lastProcessedLine = node.line
    yield* this.preVisitStatement(node, env)

    const calleeNode = node.callee
    let funcDef, builtinInfo, calleeName

    if (calleeNode.type === 'Identifier') {
      calleeName = calleeNode.name
      const builtin = this.globalEnv.vars[calleeName]
      if (builtin?.builtin) {
        builtinInfo = builtin
      } else if (this.functions[calleeName]) {
        funcDef = this.functions[calleeName]
      }
    }

    if (!funcDef && !builtinInfo) {
      const funcIndex = yield* this.visit(calleeNode, env)
      calleeName = this.functionMap[funcIndex]
      if (calleeName === undefined) {
        throw new AcLangError(
          `'${calleeNode.name || '[complex expression]'}' is not a function or a valid function pointer`,
        )
      }
      funcDef = this.functions[calleeName]
    }

    const argValues = []
    for (const arg of node.args) argValues.push(yield* this.visit(arg, env))

    if (builtinInfo) {
      if (calleeName && calleeName !== 'sizeof') {
        this.stats.builtinCalls[calleeName] =
          (this.stats.builtinCalls[calleeName] || 0) + 1
      }
      if (builtinInfo.isAsync) {
        return yield builtinInfo.builtin(argValues)
      } else {
        return builtinInfo.builtin(argValues)
      }
    }

    if (!funcDef) throw new AcLangError(`Could not resolve function to call.`)

    this.stats.functionCalls++
    this.callStackDepth++
    const originalSp = this.stackPointer
    const callEnv = new Environment(this.globalEnv)
    for (let i = 0; i < funcDef.params.length; i++) {
      const param = funcDef.params[i]
      const size = param.paramType.isPointer
        ? 4
        : this.types[param.paramType.name.replace(/\*+$/, '')].size
      this.stackPointer -= size
      this.updateMaxStackUsed()
      const paramAddr = this.stackPointer
      if (this.stackPointer < this.heapTop)
        throw new AcLangError('Stack overflow')
      if (this.isVisualizationActive) {
        yield this.writeMem(paramAddr, argValues[i])
      } else {
        this._writeMemSync(paramAddr, argValues[i])
      }
      callEnv.define(param.name, { address: paramAddr, type: param.paramType })
    }

    const result = yield* this.visit(funcDef.body, callEnv)
    this.stackPointer = originalSp
    this.callStackDepth--
    if (
      this.debuggerState === 'step_out' &&
      this.callStackDepth < this.stepOutStackDepth
    ) {
      this.debuggerState = 'step_into'
    }

    if (funcDef.returnType.name === 'void') {
      return 0
    }

    return result?.isReturn ? result.value : 0
  }

  *visitMemberAccess(node, env) {
    const lvalue = yield* this.evaluateLValue(node, env)
    if (lvalue.isArray) {
      return lvalue.address // Array member access decays to pointer
    }
    return this.isVisualizationActive
      ? yield this.readMem(lvalue.address)
      : this._readMemSync(lvalue.address)
  }

  *evaluateLValue(node, env) {
    if (node.type === 'Identifier') return env.get(node.name)
    if (node.type === 'UnaryOp' && node.operator === '*') {
      const address = yield* this.visit(node.right, env)
      return { address: address, type: yield* this._inferExprType(node, env) }
    }
    if (node.type === 'MemberAccess') {
      const structLval = yield* this.evaluateLValue(node.object, env)
      if (structLval.type.isPointer && node.object.type !== 'UnaryOp')
        throw new AcLangError(
          'Member access requires a struct, not a pointer to a struct. Use -> instead of .',
        )
      const typeName = structLval.type.name
      const typeInfo = this.types[typeName]
      if (!typeInfo)
        throw new AcLangError(
          `Cannot access member of unknown type: ${typeName}`,
        )
      const memberInfo = typeInfo.members[node.property]
      if (!memberInfo)
        throw new AcLangError(
          `Type '${typeName}' has no member '${node.property}'`,
        )
      return {
        address: structLval.address + memberInfo.offset,
        type: memberInfo.type,
        isArray: memberInfo.isArray,
        arraySizeInBytes: memberInfo.isArray ? memberInfo.size : undefined,
      }
    }
    if (node.type === 'CastExpression') {
      const lvalue = yield* this.evaluateLValue(node.expression, env)
      return { ...lvalue, type: node.castType }
    }
    throw new AcLangError(`Expression is not a valid l-value: ${node.type}`)
  }

  // --- Malloc Implementation ---

  initHeap() {
    this.heapTop = HEAP_START
    // Address 0 is a virtual sentinel for the circular doubly-linked free list.
    // [0] = fd pointer, [4] = bk pointer.
    this.directWriteMem(0, 0) // fd points to itself.
    this.directWriteMem(4, 0) // bk points to itself.
  }

  // Chunk metadata helpers (operate on raw memory, no events)
  _getChunkSize(chunkAddr) {
    return this.memView.getInt32(chunkAddr, true) & ~IN_USE_FLAG
  }
  _isChunkInUse(chunkAddr) {
    return (this.memView.getInt32(chunkAddr, true) & IN_USE_FLAG) !== 0
  }
  _setChunkSizeAndFlags(chunkAddr, size, inUse) {
    this.directWriteMem(chunkAddr, size | (inUse ? IN_USE_FLAG : 0))
  }
  _getChunkFd(chunkAddr) {
    return chunkAddr === 0
      ? this.memView.getInt32(0, true)
      : this.memView.getInt32(chunkAddr + 4, true)
  }
  _setChunkFd(chunkAddr, fdAddr) {
    chunkAddr === 0
      ? this.directWriteMem(0, fdAddr)
      : this.directWriteMem(chunkAddr + 4, fdAddr)
  }
  _getChunkBk(chunkAddr) {
    return chunkAddr === 0
      ? this.memView.getInt32(4, true)
      : this.memView.getInt32(chunkAddr + 8, true)
  }
  _setChunkBk(chunkAddr, bkAddr) {
    chunkAddr === 0
      ? this.directWriteMem(4, bkAddr)
      : this.directWriteMem(chunkAddr + 8, bkAddr)
  }

  _getDataPtr(chunkAddr) {
    return chunkAddr + CHUNK_HEADER_SIZE
  }
  _getChunkAddr(dataPtr) {
    return dataPtr - CHUNK_HEADER_SIZE
  }

  _removeFromFreeList(chunkAddr) {
    const fd = this._getChunkFd(chunkAddr)
    const bk = this._getChunkBk(chunkAddr)
    this._setChunkFd(bk, fd)
    this._setChunkBk(fd, bk)
  }

  _insertIntoFreeList(chunkAddr) {
    const headFd = this._getChunkFd(0) // Get current first free chunk
    this._setChunkFd(chunkAddr, headFd) // New chunk's fd points to old first
    this._setChunkBk(chunkAddr, 0) // New chunk's bk points to sentinel
    this._setChunkBk(headFd, chunkAddr) // Old first's bk points to new chunk
    this._setChunkFd(0, chunkAddr) // Sentinel's fd points to new chunk
  }

  _malloc(size) {
    let requiredChunkSize = size + CHUNK_HEADER_SIZE
    if (requiredChunkSize < MIN_CHUNK_SIZE) {
      requiredChunkSize = MIN_CHUNK_SIZE
    }
    if (requiredChunkSize % ALIGNMENT !== 0) {
      requiredChunkSize += ALIGNMENT - (requiredChunkSize % ALIGNMENT)
    }

    // First-fit search
    let chunkAddr = this._getChunkFd(0)
    while (chunkAddr !== 0) {
      const currentChunkSize = this._getChunkSize(chunkAddr)
      if (currentChunkSize >= requiredChunkSize) {
        this._removeFromFreeList(chunkAddr)
        const remainingSize = currentChunkSize - requiredChunkSize
        if (remainingSize >= MIN_CHUNK_SIZE) {
          // Split the chunk
          this._setChunkSizeAndFlags(chunkAddr, requiredChunkSize, true)
          const newFreeChunkAddr = chunkAddr + requiredChunkSize
          this._setChunkSizeAndFlags(newFreeChunkAddr, remainingSize, false)
          this._insertIntoFreeList(newFreeChunkAddr)
        } else {
          // Use the whole chunk
          this._setChunkSizeAndFlags(chunkAddr, currentChunkSize, true)
        }
        this.stats.maxHeapUsed = Math.max(
          this.stats.maxHeapUsed,
          this.heapTop - HEAP_START,
        )
        return this._getDataPtr(chunkAddr)
      }
      chunkAddr = this._getChunkFd(chunkAddr)
    }

    // No suitable chunk, extend heap
    const newChunkAddr = this.heapTop
    if (newChunkAddr + requiredChunkSize > this.stackPointer) {
      throw new AcLangError('Out of memory')
    }
    this.heapTop += requiredChunkSize
    this._setChunkSizeAndFlags(newChunkAddr, requiredChunkSize, true)
    this.stats.maxHeapUsed = Math.max(
      this.stats.maxHeapUsed,
      this.heapTop - HEAP_START,
    )
    return this._getDataPtr(newChunkAddr)
  }

  _free(ptr) {
    if (ptr === 0) {
      return
    }
    let chunkAddr = this._getChunkAddr(ptr)

    // Check for double free
    if (!this._isChunkInUse(chunkAddr)) {
      // Silently ignore double free in this implementation
      return;
    }

    let size = this._getChunkSize(chunkAddr)

    // Coalesce forward
    const nextChunkAddr = chunkAddr + size
    if (nextChunkAddr < this.heapTop && !this._isChunkInUse(nextChunkAddr)) {
      size += this._getChunkSize(nextChunkAddr)
      this._removeFromFreeList(nextChunkAddr)
    }

    // Coalescing backward is complex without storing prev_size.
    // A simpler approach is to search for the previous free block,
    // but for now we only coalesce forward.

    this._setChunkSizeAndFlags(chunkAddr, size, false)
    this._insertIntoFreeList(chunkAddr)
  }
}

export default ACInterpreter
