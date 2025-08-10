import AcLangError from './AcLangError.js'

export default class ACAssemblyCompiler {
  constructor(ast) {
    this.ast = ast
    this.wat = []
    this.glue = []
    this.types = ast.structs
    this.scope = new Map()
    this.funcScopes = new Map() // { funcName: { locals: Map, node: ASTNode } }
    this.currentFunctionName = null
    this.functionNodes = ast.functions
    this.loopLabels = []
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
    this._compileWat()
    this._compileGlue()
    return {
      wat: this.wat.join('\n'),
      glue: this.glue.join('\n'),
    }
  }

  _compileGlue() {
    this.glue.push(`// AC -> Wasm Glue Code - GENERATED AT ${new Date().toISOString()}`)
    this.glue.push(`
export async function runWasm(wasmBytes, config) {
    const { inputStream, onPutInt, onGetError, memorySize, stackSize } = config;
    const outputStream = [];

    // Wasm memory is measured in 64KiB pages.
    const memPages = Math.ceil(memorySize / 65536);
    const memory = new WebAssembly.Memory({ initial: memPages, maximum: memPages });

    let importObject = {
        js: {
            putInt: (val) => {
                if (onPutInt) onPutInt(val);
                outputStream.push(val);
            },
            getInt: () => {
                if (inputStream.length === 0) {
                    if (onGetError) onGetError("Input stream is empty");
                    throw new Error("Wasm tried to getInt from empty stream");
                }
                return inputStream.shift();
            },
            mem: memory,
            // Abort codes: 1=Stack Overflow, 2=Heap Out of Memory
            abort: (code) => {
                let message = "Wasm execution aborted with code " + code;
                if (code === 1) message = "Stack overflow";
                if (code === 2) message = "Heap out of memory";
                throw new Error(message);
            }
        },
    };

    try {
        const { instance } = await WebAssembly.instantiate(wasmBytes, importObject);
        const { _start, set_stack_base, set_heap_base } = instance.exports;

        const HEAP_START = 16; // Must match constant in interpreter
        set_stack_base(memorySize);
        set_heap_base(HEAP_START);

        // This was incorrect for the simple bump allocator used in Wasm.
        // The bump allocator doesn't use a free list, so initializing a sentinel
        // is unnecessary and potentially confusing. It has been removed.

        _start(); // Execute main
        return { success: true, output: outputStream, memory: memory.buffer };
    } catch (e) {
        console.error("Wasm execution error:", e);
        return { success: false, error: e.message };
    }
}
`)
  }

  _compileWat() {
    this.wat.push(`;; Compiled AC Code to Wasm - GENERATED AT ${new Date().toISOString()}`)
    this.wat.push('(module')
    this.wat.push('  (import "js" "mem" (memory 1))')
    this.wat.push('  (import "js" "putInt" (func $putInt (param i32)))')
    this.wat.push('  (import "js" "getInt" (func $getInt (result i32)))')
    this.wat.push('  (import "js" "abort" (func $abort (param i32)))')

    this.wat.push('  (global $sp (mut i32) (i32.const 0)) ;; Stack Pointer')
    this.wat.push('  (global $heap_base (mut i32) (i32.const 0)) ;; Malloc Top')

    for (const func of Object.values(this.functionNodes)) {
      this.wat.push(this.compileFunction(func))
    }

    this.wat.push(this.getMallocWat())
    this.wat.push(this.getFreeWat())

    const mainFuncNode = this.functionNodes['main']
    this.wat.push('  (func (export "_start")')
    this.wat.push('    call $main')
    if (mainFuncNode && mainFuncNode.returnType.name !== 'void') {
      this.wat.push('    drop ;; a.out ignores return value of main')
    }
    this.wat.push('  )')

    this.wat.push('  (export "malloc" (func $malloc))')
    this.wat.push('  (export "free" (func $free))')

    this.wat.push('  (func (export "set_stack_base") (param $base i32)')
    this.wat.push('    local.get $base')
    this.wat.push('    global.set $sp')
    this.wat.push('  )')

    this.wat.push('  (func (export "set_heap_base") (param $base i32)')
    this.wat.push('    local.get $base')
    this.wat.push('    global.set $heap_base')
    this.wat.push('  )')

    this.wat.push(')')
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
    this.scope = new Map()
    const funcScope = { locals: new Map(), node }
    this.funcScopes.set(node.name, funcScope)

    const addLocal = (name, type) => {
      if (funcScope.locals.has(name)) return;
      funcScope.locals.set(name, { name: `addr_${name}`, type })
    }
    
    node.params.forEach((p) => addLocal(p.name, p.paramType));

    const scanDeclarations = (block) => {
      for (const stmt of block.statements) {
        if (stmt.type === 'DeclarationList') {
          stmt.declarations.forEach((d) => addLocal(d.varName, d.varType))
        } else if (stmt.type === 'VariableDeclaration') {
          addLocal(stmt.varName, stmt.varType)
        } else if (stmt.type === 'Block') {
          scanDeclarations(stmt)
        } else if (stmt.type === 'ForStatement') {
          if (stmt.init) {
            if (stmt.init.type === 'VariableDeclaration') addLocal(stmt.init.varName, stmt.init.varType)
            if (stmt.init.type === 'DeclarationList') stmt.init.declarations.forEach((d) => addLocal(d.varName, d.varType))
          }
          if (stmt.body.type === 'Block') scanDeclarations(stmt.body)
        } else if (stmt.type === 'IfStatement') {
          if (stmt.thenBranch.type === 'Block') scanDeclarations(stmt.thenBranch)
          if (stmt.elseBranch && stmt.elseBranch.type === 'Block') scanDeclarations(stmt.elseBranch)
        } else if (stmt.type === 'WhileStatement') {
          if (stmt.body.type === 'Block') scanDeclarations(stmt.body)
        }
      }
    }
    scanDeclarations(node.body)

    let signature = `  (func $${node.name} (export "${node.name}")`
    node.params.forEach((p) => {
      signature += ` (param $param_${p.name} i32)`
    })
    if (node.returnType.name !== 'void') {
      signature += ' (result i32)'
    }

    let locals = '(local $temp_val i32) (local $temp_addr i32) (local $temp_new_val i32) (local $scope_sp i32)'
    funcScope.locals.forEach((info, name) => {
      locals += ` (local $${info.name} i32)`
    })

    const body = [
      `${signature}`,
      `    ${locals}`,
    ]

    this.enterScope()

    node.params.forEach((p, i) => {
      const size = this.getTypeSize(p.paramType);
      const varInfo = funcScope.locals.get(p.name);
      this.scope.set(p.name, { localName: `$${varInfo.name}`, type: p.paramType });
      body.push(`    ;; Store param ${p.name}`);
      body.push(`    global.get $sp`);
      body.push(`    i32.const ${size}`);
      body.push('    i32.sub');
      body.push('    global.set $sp');
      body.push(`    global.get $sp`);
      body.push(`    local.set $${varInfo.name}`);
      body.push(`    local.get $${varInfo.name}`);
      body.push(`    local.get $param_${p.name}`);
      body.push('    i32.store offset=0 align=4');
    });

    body.push(this.compileBlock(node.body, false));

    if (node.returnType.name === 'void') {
      body.push('    return')
    } else {
       const hasReturn = node.body.statements.some(s => s.type === 'ReturnStatement' || (s.type === 'Block' && s.statements.some(bs => bs.type === 'ReturnStatement')));
       if (!hasReturn) {
          body.push('    i32.const 0 ;; implicit return 0');
          body.push('    return');
       }
    }

    body.push('  )')
    this.exitScope()
    this.currentFunctionName = null
    return body.join('\n')
  }

  compileBlock(node, newScope = true) {
    if (newScope) this.enterScope();
    
    const code = [];
    if (newScope) {
        code.push("    ;; -- Entering new scope, saving SP --");
        code.push("    global.get $sp");
        code.push("    local.set $scope_sp");
    }

    node.statements.forEach(stmt => {
        code.push(this.compileStatement(stmt));
    });

    if (newScope) {
        code.push("    ;; -- Exiting scope, restoring SP --");
        code.push("    local.get $scope_sp");
        code.push("    global.set $sp");
    }

    if (newScope) this.exitScope();
    return code.join('\n');
  }

  compileStatement(node) {
    switch (node.type) {
      case 'DeclarationList':
        return node.declarations.map((d) => this.compileStatement(d)).join('\n')
      case 'VariableDeclaration': {
        const { varName, varType, init } = node
        const size = this.getTypeSize(varType)
        const funcScope = this.funcScopes.get(this.currentFunctionName);
        const varInfo = funcScope.locals.get(varName);
        const localName = `$${varInfo.name}`;

        this.scope.set(varName, { localName, type: varType })

        let decl = []
        decl.push(`    ;; Declaring ${varName}`)
        decl.push(`    global.get $sp`)
        decl.push(`    i32.const ${size}`)
        decl.push('    i32.sub')
        decl.push('    global.set $sp')
        decl.push('    ;; Check for stack overflow')
        decl.push('    global.get $sp')
        decl.push('    global.get $heap_base')
        decl.push('    i32.lt_s')
        decl.push('    if')
        decl.push('      i32.const 1 ;; overflow code')
        decl.push('      call $abort')
        decl.push('    end')
        decl.push('    global.get $sp')
        decl.push(`    local.set ${localName}`)

        if (init) {
          decl.push(`    local.get ${localName} ;; address for init`)
          decl.push(this.compileExpression(init))
          decl.push('    i32.store offset=0 align=4')
        }
        return decl.join('\n')
      }
      case 'ExpressionStatement': {
        const exprType = this._getExprType(node.expression);
        const exprCode = this.compileExpression(node.expression);
        if (exprType && exprType.name !== 'void') {
            return `${exprCode}\n    drop`;
        }
        return exprCode;
      }
      case 'ReturnStatement':
        if (node.value) {
          return `${this.compileExpression(node.value)}\n    return`
        }
        return '    return'
      case 'ForStatement': {
        const loopId = this.loopLabels.length;
        this.loopLabels.push(`for_${loopId}`);
        this.enterScope();
        
        const code = `
    ${node.init ? this.compileStatement(node.init) : ''}
    block $break_for_${loopId}
      loop $cont_for_${loopId}
        ${node.condition ? this.compileExpression(node.condition) : 'i32.const 1'}
        i32.eqz
        br_if $break_for_${loopId}
        
        ;; Body of for loop with its own stack scope
        ${this.compileBlock({type: 'Block', statements: [node.body]}, true)}
        
        ${node.increment ? this.compileExpression(node.increment) + '\n        drop' : ''}
        br $cont_for_${loopId}
      end
    end`;

        this.exitScope();
        this.loopLabels.pop();
        return code;
      }
      case 'WhileStatement': {
        const loopId = this.loopLabels.length;
        this.loopLabels.push(`while_${loopId}`);
        const code = `
    block $break_while_${loopId}
      loop $cont_while_${loopId}
        ${this.compileExpression(node.condition)}
        i32.eqz
        br_if $break_while_${loopId}
        
        ;; Body of while loop with its own stack scope
        ${this.compileBlock({type: 'Block', statements: [node.body]}, true)}

        br $cont_while_${loopId}
      end
    end`;
        this.loopLabels.pop();
        return code;
      }
      case 'Block':
        return this.compileBlock(node, true)
      case 'IfStatement': {
        let code = [this.compileExpression(node.condition)];
        code.push('    if');
        
        // Compile THEN branch inside a scoped block
        code.push('      (then');
        code.push(this.compileBlock({type: 'Block', statements: [node.thenBranch]}, true));
        code.push('      )');
        
        // Compile ELSE branch (if it exists) inside its own scoped block
        if (node.elseBranch) {
          code.push('      (else');
          code.push(this.compileBlock({type: 'Block', statements: [node.elseBranch]}, true));
          code.push('      )');
        }
        
        code.push('    end');
        return code.join('\n');
      }
      case 'BreakStatement':
        return `    br $break_${this.loopLabels[this.loopLabels.length - 1]}`
      case 'ContinueStatement':
        return `    br $cont_${this.loopLabels[this.loopLabels.length - 1]}`
      case 'EmptyStatement':
        return '    nop ;; empty statement'
      default:
        throw new AcLangError(`Unsupported statement in Wasm compiler: ${node.type}`)
    }
  }

  compileExpression(node) {
    switch (node.type) {
      case 'Literal':
        return `    i32.const ${node.value}`
      case 'Identifier':
        return `${this.compileAddress(node)}\n    i32.load offset=0 align=4`
      case 'BinaryOp': {
        const leftType = this._getExprType(node.left);

        if (leftType.isPointer && ['+', '-'].includes(node.operator)) {
            const elementTypeName = leftType.name.slice(0, -1);
            const elementSize = this.getTypeSize({ name: elementTypeName, isPointer: elementTypeName.includes('*') });
            const left = this.compileExpression(node.left);
            const right = this.compileExpression(node.right);
            return `${left}\n${right}\n    i32.const ${elementSize}\n    i32.mul\n    ${node.operator === '+' ? 'i32.add' : 'i32.sub'}`;
        }
        
        const left = this.compileExpression(node.left)
        const right = this.compileExpression(node.right)
        const opMap = {
          '+': 'i32.add', '-': 'i32.sub', '*': 'i32.mul', '/': 'i32.div_s',
          '%': 'i32.rem_s', '==': 'i32.eq', '!=': 'i32.ne', '<': 'i32.lt_s',
          '>': 'i32.gt_s', '<=': 'i32.le_s', '>=': 'i32.ge_s', '&': 'i32.and',
          '|': 'i32.or', '^': 'i32.xor', '<<': 'i32.shl', '>>': 'i32.shr_s',
        }
        if (opMap[node.operator]) return `${left}\n${right}\n    ${opMap[node.operator]}`;
        
        // Handle logical operators with short-circuiting
        if (node.operator === '&&') {
            return `(if (result i32) ${left} (then ${right}) (else (i32.const 0)))`;
        }
        if (node.operator === '||') {
            return `(if (result i32) ${left} (then (i32.const 1)) (else ${right}))`;
        }
        
        throw new Error(`Unsupported binary op: ${node.operator}`)
      }
      case 'Assignment': {
        const addr = this.compileAddress(node.left)
        const val = this.compileExpression(node.right)
        return `${addr}\n${val}\n    local.tee $temp_val\n    i32.store offset=0 align=4\n    local.get $temp_val`
      }
      case 'UpdateExpression': {
        const addrCode = this.compileAddress(node.argument);
        const argumentType = this._getExprType(node.argument);
        let amount = 1;

        if (argumentType.isPointer) {
            const elementTypeName = argumentType.name.slice(0, -1);
            amount = this.getTypeSize({ name: elementTypeName, isPointer: elementTypeName.includes('*') });
        }

        const op_is_inc = node.operator === '++';
        const add_or_sub = op_is_inc ? 'i32.add' : 'i32.sub';
        
        let code = [];
        code.push(addrCode); 
        code.push('    local.set $temp_addr');

        code.push('    local.get $temp_addr');
        code.push('    i32.load');
        code.push('    local.set $temp_val');

        code.push('    local.get $temp_val');
        code.push(`    i32.const ${amount}`);
        code.push(`    ${add_or_sub}`);
        code.push('    local.set $temp_new_val');

        code.push('    local.get $temp_addr');
        code.push('    local.get $temp_new_val');
        code.push('    i32.store');

        if (node.prefix) {
            code.push('    local.get $temp_new_val');
        } else {
            code.push('    local.get $temp_val');
        }
        return code.join('\n');
      }
      case 'CallExpression': {
        const args = node.args.map((a) => this.compileExpression(a)).join('\n')
        
        if (node.callee.type !== 'Identifier') {
            throw new AcLangError('Wasm compilation for function pointers is not yet supported.');
        }

        const calleeName = node.callee.name;
        let wasmCallee;
        switch(calleeName) {
            case 'malloc': wasmCallee = '$malloc'; break;
            case 'free': wasmCallee = '$free'; break;
            case 'getInt': wasmCallee = '$getInt'; break;
            case 'putInt': wasmCallee = '$putInt'; break;
            default: wasmCallee = `$${calleeName}`;
        }
        return `${args}\n    call ${wasmCallee}`
      }
      case 'SizeOfExpression': {
        let size;
        const arg = node.argument;
        if (arg.type === 'TypeName') {
            size = this.getTypeSize(arg.value);
        } else {
            const exprType = this._getExprType(arg);
            size = this.getTypeSize(exprType);
        }
        return `    i32.const ${size}`;
      }
      case 'UnaryOp': {
        if (node.operator === '*')
          return `${this.compileAddress(node)}\n    i32.load offset=0 align=4`
        const operand = this.compileExpression(node.right)
        if (node.operator === '!') return `${operand}\n    i32.eqz`
        if (node.operator === '-') return `    i32.const 0\n${operand}\n    i32.sub`
        if (node.operator === '~') return `    i32.const -1\n    i32.xor`
        throw new Error(`Unsupported unary op: ${node.operator}`)
      }
      case 'AddressOf':
        return this.compileAddress(node.expression)
      case 'MemberAccess':
        return `${this.compileAddress(node)}\n    i32.load offset=0 align=4`
      case 'SubscriptExpression':
        return `${this.compileAddress(node)}\n    i32.load offset=0 align=4`
      case 'CastExpression':
        return this.compileExpression(node.expression)
      default:
        throw new AcLangError(`Unsupported expression in Wasm compiler: ${node.type}`)
    }
  }

  compileAddress(node) {
    switch (node.type) {
      case 'Identifier': {
        const info = this.findVar(node.name)
        if (!info) throw new AcLangError(`Undefined variable: ${node.name}`)
        return `    local.get ${info.localName}`
      }
      case 'UnaryOp': {
        if (node.operator === '*') {
          return this.compileExpression(node.right)
        }
        throw new AcLangError(`Cannot take address of '${node.operator}' expression.`)
      }
      case 'SubscriptExpression': {
        const arrayType = this._getExprType(node.array);
        const elementTypeName = arrayType.name.slice(0, -1);
        const elementSize = this.getTypeSize({ name: elementTypeName, isPointer: elementTypeName.includes('*') });
        const baseAddr = this.compileExpression(node.array);
        const indexVal = this.compileExpression(node.index);
        return `${baseAddr}\n${indexVal}\n    i32.const ${elementSize}\n    i32.mul\n    i32.add`
      }
      case 'MemberAccess': {
        const objectAddress = this.compileAddress(node.object);
        const objectType = this._getExprType(node.object);
        const typeInfo = this.types[objectType.name.replace(/\*+$/, '')];
        if (!typeInfo)
          throw new AcLangError(`Cannot access member on unknown struct type '${objectType.name}'`)
        const memberInfo = typeInfo.members[node.property]
        if (!memberInfo)
          throw new AcLangError(`Struct '${objectType.name}' has no member '${node.property}'`)
        return `${objectAddress}\n    i32.const ${memberInfo.offset}\n    i32.add`
      }
      case 'CastExpression':
        return this.compileAddress(node.expression)
      default:
        throw new AcLangError(`Cannot take address of expression type: ${node.type}`)
    }
  }

  _getExprType(node) {
    if (!node) return { name: 'int', isPointer: false }
    switch (node.type) {
      case 'Identifier':
        const v = this.findVar(node.name)
        return v ? v.type : { name: 'int', isPointer: false }
      case 'CallExpression': {
        if (node.callee.type !== 'Identifier') {
            return { name: 'int' }; 
        }
        const calleeName = node.callee.name;
        switch(calleeName) {
            case 'malloc': return { name: 'int*', isPointer: true };
            case 'free': return { name: 'void' };
            case 'getInt': return { name: 'int' };
            case 'putInt': return { name: 'void' };
        }
        const funcNode = this.functionNodes[calleeName];
        if (!funcNode) throw new AcLangError(`Cannot infer return type of unknown function ${calleeName}`);
        return funcNode.returnType;
      }
      case 'UpdateExpression':
        return this._getExprType(node.argument);
      case 'AddressOf': {
        const innerType = this._getExprType(node.expression);
        return { name: `${innerType.name}*`, isPointer: true };
      }
      case 'SubscriptExpression': {
        const arrayType = this._getExprType(node.array);
        if (!arrayType.isPointer) throw new AcLangError('Subscript applied to non-array type');
        const elementTypeName = arrayType.name.slice(0, -1);
        return { name: elementTypeName, isPointer: elementTypeName.includes('*') };
      }
      case 'UnaryOp':
        if (node.operator === '*') {
          const pointerType = this._getExprType(node.right);
          if (!pointerType.isPointer) throw new AcLangError('Dereferencing non-pointer');
          const elementTypeName = pointerType.name.slice(0, -1);
          return { name: elementTypeName, isPointer: elementTypeName.includes('*') };
        }
        return { name: 'int' };
      case 'MemberAccess': {
        const objectType = this._getExprType(node.object)
        const typeInfo = this.types[objectType.name.replace(/\*+$/, '')];
        if (!typeInfo) throw new AcLangError(`Unknown struct '${objectType.name}'`)
        const memberInfo = typeInfo.members[node.property]
        if (!memberInfo) throw new AcLangError(`Struct '${objectType.name}' has no member '${node.property}'`)
        return memberInfo.type
      }
      case 'CastExpression':
        return node.castType
      case 'Literal':
      case 'BinaryOp':
      case 'Assignment':
        return { name: 'int' } 
      case 'SizeOfExpression':
        return { name: 'int' }
      default:
        throw new AcLangError(`Cannot infer type for expression: ${node.type}`)
    }
  }

  getMallocWat() {
    return `
  (func $malloc (param $size i32) (result i32)
    (local $addr i32)
    (local $aligned_size i32)
    
    ;; Align size to be a multiple of 8 for proper alignment of any data type.
    local.get $size
    i32.const 7
    i32.add
    i32.const -8
    i32.and
    local.set $aligned_size
    
    global.get $heap_base
    local.set $addr
    
    global.get $heap_base
    local.get $aligned_size
    i32.add
    global.set $heap_base
    
    global.get $heap_base
    global.get $sp
    i32.ge_u
    if
      i32.const 2 ;; heap overflow code
      call $abort
    end
    
    local.get $addr
  )`
  }

  getFreeWat() {
    return `
  (func $free (param $ptr i32)
    ;; No-op for this simple bump allocator.
  )`
  }
}
