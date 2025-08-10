import AcLangError from './AcLangError.js'

export default class ACCompiler {
  constructor(ast) {
    this.ast = ast
    this.output = []
    this.types = ast.structs
    this.scope = new Map()
    this.varCounter = 0
    this.currentFunctionName = null
    this.functionNodes = ast.functions
    this.functionMap = Object.keys(this.functionNodes)
    this.functionNameToIndex = this.functionMap.reduce(
      (acc, name, i) => ({ ...acc, [name]: i }),
      {},
    )
  }

  getTypeSize(typeNode) {
    if (typeNode.isPointer || typeNode.isFunctionPointer) {
      return 4
    }
    const typeName = typeNode.name.replace(/\*+$/, '')
    const typeInfo = this.types[typeName]
    if (!typeInfo || typeof typeInfo.size !== 'number') {
      throw new AcLangError(
        `Cannot determine size of incomplete or unknown type: '${typeName}'`,
      )
    }
    return typeInfo.size
  }

  compile() {
    this.output.push(`"use strict";`)
    this.output.push(
      `// Compiled AC Code - GENERATED AT ${new Date().toISOString()}`,
    )
    this.output.push(`let sp = ctx.stackBase;`)
    this.output.push(
      `let temp; // A temporary variable for post-increment/decrement`,
    )
    this.output.push(
      `const __function_table = [${this.functionMap.join(', ')}];`,
    )

    const functionDeclarations = Object.values(this.functionNodes)
      .map((func) => this.compileFunction(func))
      .join('\n\n')

    this.output.push(functionDeclarations)

    // Entry point
    this.output.push(`main();`)

    return this.output.join('\n')
  }

  freshVar(prefix = 'v') {
    return `${prefix}$${this.varCounter++}`
  }

  enterScope() {
    const newScope = new Map()
    newScope.set('__parent__', this.scope)
    this.scope = newScope
  }

  exitScope() {
    this.scope = this.scope.get('__parent__') || new Map()
  }

  findVar(name) {
    let currentScope = this.scope
    while (currentScope) {
      if (currentScope.has(name)) {
        return currentScope.get(name)
      }
      currentScope = currentScope.get('__parent__')
    }
    return null
  }

  compileFunction(node) {
    this.currentFunctionName = node.name
    this.enterScope()

    const jsParams = node.params.map((p) => this.freshVar(p.name))
    let body = `function ${node.name}(${jsParams.join(', ')}) {\n`

    // Functions manage their own stack frame.
    body += '  const __sp_backup = sp;\n'
    body += '  try {\n'

    // Allocate parameters on the stack.
    node.params.forEach((p, i) => {
      const jsVar = jsParams[i]
      const size = this.getTypeSize(p.paramType)
      const addrVar = this.freshVar(`${p.name}_addr`)
      this.scope.set(p.name, {
        address: addrVar,
        type: p.paramType,
        kind: 'stack',
      })
      body += `    sp -= ${size};\n`
      body += `    if (sp < ctx.heapTop) throw new AcLangError('Stack overflow');\n`
      body += `    const ${addrVar} = sp;\n`
      body += `    ctx.memView.setInt32(${addrVar}, ${jsVar}, true);\n`
    })

    // Compile the function body statements.
    for (const stmt of node.body.statements) {
      body += `    ${this.compileStatement(stmt)}`
    }

    // Implicit return for void functions.
    if (
      node.returnType.name === 'void' &&
      !node.body.statements.some((s) => s.type === 'ReturnStatement')
    ) {
      body += '    return;\n'
    }

    body += '  } finally {\n'
    body += '    sp = __sp_backup;\n'
    body += '  }\n'
    body += '}\n'

    this.exitScope()
    return body
  }

  compileBlock(node, newScope = true) {
    if (newScope) this.enterScope()
    let code = '{\n  const __sp_backup = sp;\n  try {\n'
    for (const stmt of node.statements) {
      code += `    ${this.compileStatement(stmt)}`
    }
    code += '  } finally { sp = __sp_backup; }\n}\n'
    if (newScope) this.exitScope()
    return code
  }

  compileStatement(node) {
    switch (node.type) {
      case 'DeclarationList':
        return node.declarations.map((d) => this.compileStatement(d)).join('')
      case 'VariableDeclaration': {
        const { varName, varType, init } = node
        const size = this.getTypeSize(varType)
        const addrVar = this.freshVar(`${varName}_addr`)
        this.scope.set(varName, {
          address: addrVar,
          type: varType,
          kind: 'stack',
        })
        let decl = `sp -= ${size};\n`
        decl += `if (sp < ctx.heapTop) throw new AcLangError('Stack overflow');\n`
        decl += `const ${addrVar} = sp;\n`
        if (init) {
          const initStr = this.compileExpression(init)
          decl += `ctx.memView.setInt32(${addrVar}, ${initStr}, true);\n`
        }
        return decl
      }
      case 'ExpressionStatement':
        return `${this.compileExpression(node.expression)};\n`
      case 'ReturnStatement':
        return `return ${node.value ? this.compileExpression(node.value) : ''};\n`
      case 'ForStatement': {
        this.enterScope()
        // The body of a for/while/if must have its stack frame managed.
        // We create a helper to wrap the body JS if it's not already a block.
        const ensureStackFrame = (bodyNode, bodyJs) => {
          if (bodyNode.type !== 'Block') {
            return `{\n  const __sp_backup = sp;\n  try {\n    ${bodyJs}\n  } finally { sp = __sp_backup; }\n}`
          }
          return bodyJs
        }

        const init = node.init
          ? node.init.type === 'ExpressionStatement'
            ? this.compileExpression(node.init.expression)
            : this.compileStatement(node.init).trim().slice(0, -1)
          : ''
        const cond = node.condition
          ? this.compileExpression(node.condition)
          : 'true'
        const inc = node.increment ? this.compileExpression(node.increment) : ''
        let body = this.compileStatement(node.body)
        body = ensureStackFrame(node.body, body)
        this.exitScope()
        return `for (${init}; ${cond}; ${inc}) ${body}`
      }
      case 'WhileStatement': {
        const ensureStackFrame = (bodyNode, bodyJs) => {
          if (bodyNode.type !== 'Block') {
            return `{\n  const __sp_backup = sp;\n  try {\n    ${bodyJs}\n  } finally { sp = __sp_backup; }\n}`
          }
          return bodyJs
        }
        const cond = this.compileExpression(node.condition)
        let body = this.compileStatement(node.body)
        body = ensureStackFrame(node.body, body)
        return `while (${cond}) ${body}`
      }
      case 'Block':
        return this.compileBlock(node)
      case 'IfStatement': {
        const ensureStackFrame = (bodyNode, bodyJs) => {
          if (bodyNode.type !== 'Block') {
            return `{\n  const __sp_backup = sp;\n  try {\n    ${bodyJs}\n  } finally { sp = __sp_backup; }\n}`
          }
          return bodyJs
        }
        const cond = this.compileExpression(node.condition)
        const thenBranch = ensureStackFrame(
          node.thenBranch,
          this.compileStatement(node.thenBranch),
        )
        let ifCode = `if (${cond}) ${thenBranch}`
        if (node.elseBranch) {
          const elseBranch = ensureStackFrame(
            node.elseBranch,
            this.compileStatement(node.elseBranch),
          )
          ifCode += ` else ${elseBranch}`
        }
        return ifCode
      }
      case 'BreakStatement':
        return 'break;\n'
      case 'ContinueStatement':
        return 'continue;\n'
      case 'EmptyStatement':
        return ';\n'
      default:
        throw new AcLangError(`Unsupported statement in compiler: ${node.type}`)
    }
  }

  _inferExprType(node) {
    if (!node) return { name: 'int', isPointer: false }
    switch (node.type) {
      case 'Identifier':
        if (this.functionNodes[node.name]) {
          const funcNode = this.functionNodes[node.name]
          return {
            name: 'function',
            isFunctionPointer: true,
            returnType: funcNode.returnType,
            paramTypes: funcNode.params.map((p) => p.paramType),
          }
        }
        return (
          this.findVar(node.name)?.type || { name: 'int', isPointer: false }
        )
      case 'SubscriptExpression': {
        const arrayType = this._inferExprType(node.array)
        if (!arrayType.isPointer)
          throw new AcLangError('Subscript applied to non-array type')
        const elementTypeName = arrayType.name.slice(0, -1)
        return {
          name: elementTypeName,
          isPointer: elementTypeName.includes('*'),
        }
      }
      case 'UnaryOp':
        if (node.operator === '*') {
          const pointerType = this._inferExprType(node.right)
          const elementTypeName = pointerType.name.slice(0, -1)
          return {
            name: elementTypeName,
            isPointer: elementTypeName.includes('*'),
          }
        }
        return { name: 'int', isPointer: false }
      case 'CallExpression': {
        if (node.callee.type === 'Identifier') {
          const calleeName = node.callee.name
          switch (calleeName) {
            case 'malloc':
              return { name: 'int*', isPointer: true }
            case 'free':
              return { name: 'void' }
            case 'getInt':
              return { name: 'int' }
            case 'putInt':
              return { name: 'void' }
          }
        }

        const calleeType = this._inferExprType(node.callee)
        if (calleeType && calleeType.isFunctionPointer) {
          return calleeType.returnType
        }

        // Fallback for direct calls if not caught by Identifier inference
        if (node.callee.type === 'Identifier') {
          const funcNode = this.functionNodes[node.callee.name]
          if (funcNode) {
            return funcNode.returnType
          }
        }

        return { name: 'int', isPointer: false } // Cannot infer, default to int
      }
      case 'MemberAccess': {
        const objectType = this._inferExprType(node.object)
        const typeInfo = this.types[objectType.name]
        if (!typeInfo)
          throw new AcLangError(
            `Cannot infer type of member '${node.property}' on unknown struct '${objectType.name}'`,
          )
        const memberInfo = typeInfo.members[node.property]
        if (!memberInfo)
          throw new AcLangError(
            `Struct '${objectType.name}' has no member '${node.property}'`,
          )
        return memberInfo.type
      }
      case 'AddressOf': {
        const innerType = this._inferExprType(node.expression)
        return { name: `${innerType.name}*`, isPointer: true }
      }
      case 'CastExpression':
        return node.castType
      case 'Literal':
      default:
        return { name: 'int', isPointer: false }
    }
  }

  compileLValue(node) {
    const address = this.compileAddress(node)
    return {
      address: address,
      getter: `ctx.memView.getInt32(${address}, true)`,
      setter: `ctx.memView.setInt32(${address}, __VALUE__, true)`,
    }
  }

  compileExpression(node) {
    switch (node.type) {
      case 'Literal':
        return node.value
      case 'Identifier':
        if (this.functionNodes[node.name]) {
          return this.functionNameToIndex[node.name]
        }
        // An identifier used as an r-value is a memory read
        return this.compileLValue(node).getter
      case 'BinaryOp': {
        const leftStr = this.compileExpression(node.left)
        const rightStr = this.compileExpression(node.right)
        const leftType = this._inferExprType(node.left)

        if (
          leftType.isPointer &&
          (node.operator === '+' || node.operator === '-')
        ) {
          const elementSize = this.getTypeSize({
            ...leftType,
            name: leftType.name.slice(0, -1),
            isPointer: leftType.name.slice(0, -1).includes('*'),
          })
          return `(${leftStr} ${node.operator} (${rightStr} * ${elementSize}))`
        }

        if (node.operator === '/')
          return `(Math.floor(${leftStr} / ${rightStr}))`
        return `(${leftStr} ${node.operator} ${rightStr})`
      }
      case 'Assignment': {
        const lvalue = this.compileLValue(node.left)
        const rightStr = this.compileExpression(node.right)
        return `(${lvalue.setter.replace('__VALUE__', rightStr)})`
      }
      case 'UpdateExpression': {
        const lvalue = this.compileLValue(node.argument)
        const op = node.operator === '++' ? '+' : '-'
        if (node.prefix) {
          return `(${lvalue.setter.replace('__VALUE__', `${lvalue.getter} ${op} 1`)})`
        } else {
          return `(temp = ${lvalue.getter}, ${lvalue.setter.replace('__VALUE__', `temp ${op} 1`)}, temp)`
        }
      }
      case 'CallExpression': {
        const args = node.args.map((a) => this.compileExpression(a)).join(', ')

        if (node.callee.type === 'Identifier') {
          const calleeName = node.callee.name
          switch (calleeName) {
            case 'malloc':
              return `ctx.builtins._malloc(${args})`
            case 'free':
              return `ctx.builtins._free(${args})`
            case 'putInt':
              return `ctx.putInt(${args})`
            case 'getInt':
              return `ctx.inputStream.shift()`
          }
        }

        const funcPtrValue = this.compileExpression(node.callee)
        return `__function_table[${funcPtrValue}](${args})`
      }
      case 'SizeOfExpression': {
        const typeNode = node.argument
        if (typeNode.type === 'TypeName')
          return this.getTypeSize(typeNode.value)
        const exprType = this._inferExprType(typeNode)
        return this.getTypeSize(exprType)
      }
      case 'SubscriptExpression':
        return this.compileLValue(node).getter
      case 'UnaryOp': {
        if (node.operator === '*') return this.compileLValue(node).getter
        const operand = this.compileExpression(node.right)
        if (node.operator === '!') return `(${operand} === 0 ? 1 : 0)`
        return `(${node.operator}${operand})`
      }
      case 'AddressOf':
        return this.compileAddress(node.expression)
      case 'MemberAccess':
        return this.compileLValue(node).getter
      case 'CastExpression':
        return this.compileExpression(node.expression)
      default:
        throw new AcLangError(
          `Unsupported expression in compiler: ${node.type}`,
        )
    }
  }

  compileAddress(node) {
    switch (node.type) {
      case 'Identifier': {
        if (this.functionNameToIndex[node.name] !== undefined) {
          return this.functionNameToIndex[node.name]
        }
        const info = this.findVar(node.name)
        if (!info || info.kind !== 'stack')
          throw new AcLangError(
            `Cannot take address of non-stack variable ${node.name}`,
          )
        return info.address
      }
      case 'SubscriptExpression': {
        const arrayStr = this.compileExpression(node.array)
        const indexStr = this.compileExpression(node.index)
        const arrayType = this._inferExprType(node.array)
        const elementTypeName = arrayType.name.slice(0, -1)
        const elementSize = this.getTypeSize({
          name: elementTypeName,
          isPointer: elementTypeName.includes('*'),
        })
        return `(${arrayStr} + (${indexStr}) * ${elementSize})`
      }
      case 'UnaryOp': {
        if (node.operator === '*') return this.compileExpression(node.right)
        throw new AcLangError(
          `Cannot take address of '${node.operator}' expression.`,
        )
      }
      case 'MemberAccess': {
        const objectAddress = this.compileAddress(node.object)
        const objectType = this._inferExprType(node.object)
        const typeInfo = this.types[objectType.name]
        if (!typeInfo)
          throw new AcLangError(
            `Cannot access member on unknown struct type '${objectType.name}'`,
          )
        const memberInfo = typeInfo.members[node.property]
        if (!memberInfo)
          throw new AcLangError(
            `Struct '${objectType.name}' has no member '${node.property}'`,
          )
        return `(${objectAddress} + ${memberInfo.offset})`
      }
      case 'CastExpression':
        return this.compileAddress(node.expression)
      default:
        throw new AcLangError(
          `Cannot take the address of expression type: ${node.type}`,
        )
    }
  }
}
