import AcLangError from './AcLangError.js'

const TokenType = {
  STRUCT: 'STRUCT',
  INT: 'INT',
  VOID: 'VOID',
  IF: 'IF',
  ELSE: 'ELSE',
  FOR: 'FOR',
  WHILE: 'WHILE',
  RETURN: 'RETURN',
  BREAK: 'BREAK',
  CONTINUE: 'CONTINUE',
  SIZEOF: 'SIZEOF',
  TYPEDEF: 'TYPEDEF',
  IDENTIFIER: 'IDENTIFIER',
  NUMBER: 'NUMBER',
  ASSIGN: '=',
  PLUS: '+',
  MINUS: '-',
  STAR: '*',
  SLASH: '/',
  MOD: '%',
  EQ: '==',
  NE: '!=',
  LT: '<',
  GT: '>',
  LE: '<=',
  GE: '>=',
  AND: '&&',
  OR: '||',
  NOT: '!',
  LPAREN: '(',
  RPAREN: ')',
  LBRACE: '{',
  RBRACE: '}',
  LBRACKET: '[',
  RBRACKET: ']',
  SEMI: ';',
  COMMA: ',',
  DOT: '.',
  ARROW: '->',
  BITAND: '&',
  BITOR: '|',
  BITXOR: '^',
  BITNOT: '~',
  LSHIFT: '<<',
  RSHIFT: '>>',
  INC: '++',
  DEC: '--',
  EOF: 'EOF',
}

const Keywords = {
  struct: TokenType.STRUCT,
  int: TokenType.INT,
  void: TokenType.VOID,
  if: TokenType.IF,
  else: TokenType.ELSE,
  for: TokenType.FOR,
  while: TokenType.WHILE,
  return: TokenType.RETURN,
  break: TokenType.BREAK,
  continue: TokenType.CONTINUE,
  sizeof: TokenType.SIZEOF,
  typedef: TokenType.TYPEDEF,
}

class Lexer {
  constructor(source) {
    this.source = source
    this.pos = 0
    this.line = 1
    this.col = 1
    this.char = this.source[this.pos]
  }

  advance() {
    if (this.char === '\n') {
      this.line++
      this.col = 1
    } else {
      this.col++
    }
    this.pos++
    this.char = this.pos < this.source.length ? this.source[this.pos] : null
  }

  skipWhitespace() {
    while (this.char !== null && /\s/.test(this.char)) this.advance()
  }

  skipComment() {
    // Single-line comment
    if (this.char === '/' && this.source[this.pos + 1] === '/') {
      while (this.char !== null && this.char !== '\n') {
        if (
          this.char === '/' &&
          this.source[this.pos + 1] === '/' &&
          this.source[this.pos + 2] === '!'
        )
          break
        this.advance()
      }
      return true
    }
    // Multi-line comment
    if (this.char === '/' && this.source[this.pos + 1] === '*') {
      const startLine = this.line
      this.advance() // consume '/'
      this.advance() // consume '*'
      while (this.char !== null) {
        if (this.char === '*' && this.source[this.pos + 1] === '/') {
          this.advance() // consume '*'
          this.advance() // consume '/'
          return true
        }
        this.advance()
      }
      throw new AcLangError(
        `Unclosed multi-line comment starting at line ${startLine}`,
      )
    }
    return false
  }

  number() {
    let result = ''
    while (this.char !== null && /\d/.test(this.char)) {
      result += this.char
      this.advance()
    }
    return {
      type: TokenType.NUMBER,
      value: parseInt(result, 10),
      line: this.line,
    }
  }

  identifier() {
    let result = ''
    while (
      this.char !== null &&
      (/[a-zA-Z_]/.test(this.char) ||
        (result.length > 0 && /\d/.test(this.char)))
    ) {
      result += this.char
      this.advance()
    }
    const type = Keywords[result] || TokenType.IDENTIFIER
    return { type, value: result, line: this.line }
  }

  nextToken() {
    while (this.char !== null) {
      if (/\s/.test(this.char)) {
        this.skipWhitespace()
        continue
      }
      if (this.skipComment()) {
        continue
      }

      const currentLine = this.line

      const twoCharOps = {
        '==': TokenType.EQ,
        '!=': TokenType.NE,
        '<=': TokenType.LE,
        '>=': TokenType.GE,
        '&&': TokenType.AND,
        '||': TokenType.OR,
        '->': TokenType.ARROW,
        '<<': TokenType.LSHIFT,
        '>>': TokenType.RSHIFT,
        '++': TokenType.INC,
        '--': TokenType.DEC,
      }
      const twoChar = this.source.substring(this.pos, this.pos + 2)
      if (twoCharOps[twoChar]) {
        this.advance()
        this.advance()
        return { type: twoCharOps[twoChar], value: twoChar, line: currentLine }
      }

      const oneCharOps = {
        '=': TokenType.ASSIGN,
        '+': TokenType.PLUS,
        '-': TokenType.MINUS,
        '*': TokenType.STAR,
        '/': TokenType.SLASH,
        '%': TokenType.MOD,
        '<': TokenType.LT,
        '>': TokenType.GT,
        '!': TokenType.NOT,
        '(': TokenType.LPAREN,
        ')': TokenType.RPAREN,
        '{': TokenType.LBRACE,
        '}': TokenType.RBRACE,
        '[': TokenType.LBRACKET,
        ']': TokenType.RBRACKET,
        ';': TokenType.SEMI,
        ',': TokenType.COMMA,
        '.': TokenType.DOT,
        '&': TokenType.BITAND,
        '|': TokenType.BITOR,
        '^': TokenType.BITXOR,
        '~': TokenType.BITNOT,
      }
      if (oneCharOps[this.char]) {
        const char = this.char
        this.advance()
        return { type: oneCharOps[char], value: char, line: currentLine }
      }

      if (/\d/.test(this.char)) return this.number()
      if (/[a-zA-Z_]/.test(this.char)) return this.identifier()

      throw new AcLangError(`Invalid character: ${this.char}`)
    }
    return { type: TokenType.EOF, value: null, line: this.line }
  }
}

export default class Parser {
  constructor(source) {
    this.lexer = new Lexer(source)
    this.currentToken = this.lexer.nextToken()
    this.typeSystem = {
      types: { int: { size: 4, members: {} } },
      structDefs: {},
      typeAliases: {},
    }
    this.anonStructCounter = 0
    this.loopDepth = 0
  }

  eat(type) {
    if (this.currentToken.type === type) {
      this.currentToken = this.lexer.nextToken()
    } else {
      throw new AcLangError(
        `Parse Error (line ${this.lexer.line}): Expected ${type}, got ${this.currentToken.type} ('${this.currentToken.value}')`,
      )
    }
  }

  parse() {
    this.preScanStructs()
    return this.parseProgram()
  }

  preScanStructs() {
    const tempLexer = new Lexer(this.lexer.source)
    let token = tempLexer.nextToken()
    while (token.type !== TokenType.EOF) {
      if (token.type === TokenType.STRUCT) {
        const lookahead1 = tempLexer.nextToken()
        if (lookahead1.type === TokenType.IDENTIFIER) {
          const lookahead2 = tempLexer.nextToken()
          if (lookahead2.type === TokenType.LBRACE) {
            this.typeSystem.structDefs[lookahead1.value] = true
            this.typeSystem.types[lookahead1.value] = { size: 0, members: {} }
          }
        }
      }
      token = tempLexer.nextToken()
    }
  }

  isStructDefinition() {
    if (this.currentToken.type !== TokenType.STRUCT) return false
    const tempLexer = new Lexer(this.lexer.source.substring(this.lexer.pos))
    let t1 = tempLexer.nextToken()
    if (t1.type === TokenType.LBRACE) return true
    if (
      t1.type === TokenType.IDENTIFIER &&
      tempLexer.nextToken().type === TokenType.LBRACE
    )
      return true
    return false
  }

  parseProgram() {
    const program = {
      type: 'Program',
      functions: {},
      structs: this.typeSystem.types,
      typeAliases: this.typeSystem.typeAliases,
    }
    while (this.currentToken.type !== TokenType.EOF) {
      if (this.isStructDefinition()) {
        const structNode = this.parseStructDefStatement()
        if (structNode.name) program.structs[structNode.name] = structNode
      } else if (this.currentToken.type === TokenType.TYPEDEF) {
        this.parseTypedefStatement()
      } else {
        const funcNode = this.parseFunctionDef()
        program.functions[funcNode.name] = funcNode
      }
    }
    return program
  }

  parseStructDefStatement() {
    const structInfo = this.parseStructDefinition()
    this.eat(TokenType.SEMI)
    return structInfo
  }

  parseStructDefinition() {
    const line = this.currentToken.line
    this.eat(TokenType.STRUCT)
    let name = null
    if (this.currentToken.type === TokenType.IDENTIFIER) {
      name = this.currentToken.value
      this.eat(TokenType.IDENTIFIER)
    }
    const body = this.parseStructBody()
    const structInfo = { name, ...body, line }
    if (name) this.typeSystem.types[name] = structInfo
    return structInfo
  }

  parseStructBody() {
    this.eat(TokenType.LBRACE)
    let currentOffset = 0
    const members = {}
    while (this.currentToken.type !== TokenType.RBRACE) {
      const baseType = this.parseType()

      do {
        // Allow multiple declarators like `int a, *b;`
        const declarator = this.parseDeclarator(baseType)
        const memberName = declarator.varName
        if (!memberName) {
          throw new AcLangError('Struct members must be named.')
        }
        if (declarator.init || declarator.arrayInitializer) {
          throw new AcLangError(
            'Initializers are not allowed for struct members.',
          )
        }

        const memberType = declarator.varType
        let memberSize

        if (declarator.isArrayDeclaration) {
          const dimensions = []
          for (const expr of declarator.arrayDimensionExprs) {
            if (!expr || expr.type !== 'Literal') {
              throw new AcLangError(
                `Array size in struct member must be a constant integer literal.`,
              )
            }
            dimensions.push(expr.value)
          }

          const arraySize = dimensions.reduce((acc, size) => acc * size, 1)
          const elementTypeName = declarator.elementType.name.replace(
            /\*+$/,
            '',
          )
          const elementTypeInfo = this.typeSystem.types[elementTypeName]
          if (!elementTypeInfo || !elementTypeInfo.size) {
            throw new AcLangError(
              `Unknown element type size for '${elementTypeName}' in array member.`,
            )
          }
          const elementSize = declarator.elementType.isPointer
            ? 4
            : elementTypeInfo.size
          memberSize = arraySize * elementSize

          members[memberName] = {
            type: memberType,
            offset: currentOffset,
            size: memberSize, // Total size of array
            isArray: true,
            arraySize: arraySize, // Number of elements
            elementType: declarator.elementType,
          }
        } else {
          if (memberType.isPointer || memberType.isFunctionPointer) {
            memberSize = 4
          } else {
            const typeInfo = this.typeSystem.types[memberType.name]
            if (!typeInfo || typeInfo.size === 0)
              throw new AcLangError(
                `Incomplete or unknown type: '${memberType.name}'`,
              )
            memberSize = typeInfo.size
          }
          members[memberName] = {
            type: memberType,
            offset: currentOffset,
            size: memberSize,
            isArray: false,
          }
        }

        currentOffset += memberSize

        if (this.currentToken.type !== TokenType.COMMA) {
          break
        }
        this.eat(TokenType.COMMA)
      } while (true)

      this.eat(TokenType.SEMI)
    }
    this.eat(TokenType.RBRACE)
    return { size: currentOffset, members }
  }

  parseType() {
    let isPointer = false
    let baseTypeName

    if (this.typeSystem.typeAliases[this.currentToken.value]) {
      baseTypeName = this.typeSystem.typeAliases[this.currentToken.value]
      this.eat(TokenType.IDENTIFIER)
    } else if (this.currentToken.type === TokenType.INT) {
      this.eat(TokenType.INT)
      baseTypeName = 'int'
    } else if (this.currentToken.type === TokenType.VOID) {
      this.eat(TokenType.VOID)
      baseTypeName = 'void'
    } else if (this.currentToken.type === TokenType.STRUCT) {
      const tempLexer = new Lexer(this.lexer.source.substring(this.lexer.pos))
      const t1 = tempLexer.nextToken()
      const t2 = t1.type === TokenType.IDENTIFIER ? tempLexer.nextToken() : null
      if (
        t1.type === TokenType.LBRACE ||
        (t2 && t2.type === TokenType.LBRACE)
      ) {
        const structInfo = this.parseStructDefinition()
        baseTypeName = structInfo.name || `_anon_${this.anonStructCounter++}`
        if (!structInfo.name) this.typeSystem.types[baseTypeName] = structInfo
      } else {
        this.eat(TokenType.STRUCT)
        baseTypeName = this.currentToken.value
        this.eat(TokenType.IDENTIFIER)
        if (!this.typeSystem.structDefs[baseTypeName])
          throw new AcLangError(`Undefined struct type: '${baseTypeName}'`)
      }
    } else {
      throw new AcLangError(
        `Type specifier expected, found ${this.currentToken.type}`,
      )
    }

    let fullName = baseTypeName
    while (this.currentToken.type === TokenType.STAR) {
      this.eat(TokenType.STAR)
      isPointer = true
      fullName += '*'
    }

    if (isPointer && !this.typeSystem.types[fullName]) {
      this.typeSystem.types[fullName] = { size: 4, members: {} }
    }

    const wasPointer = baseTypeName.endsWith('*')

    return { name: fullName, isPointer: isPointer || wasPointer }
  }

  parseFunctionDef() {
    const line = this.currentToken.line
    const returnType = this.parseType()
    const name = this.currentToken.value
    this.eat(TokenType.IDENTIFIER)
    this.eat(TokenType.LPAREN)
    const params = []
    if (this.currentToken.type !== TokenType.RPAREN) {
      do {
        if (params.length > 0) this.eat(TokenType.COMMA)
        const paramType = this.parseType()
        const paramName = this.currentToken.value
        this.eat(TokenType.IDENTIFIER)

        if (this.currentToken.type === TokenType.LBRACKET) {
          this.eat(TokenType.LBRACKET)
          this.eat(TokenType.RBRACKET)

          paramType.name += '*'
          paramType.isPointer = true
          if (!this.typeSystem.types[paramType.name]) {
            this.typeSystem.types[paramType.name] = { size: 4, members: {} }
          }
        }

        params.push({ type: 'Param', name: paramName, paramType })
      } while (this.currentToken.type === TokenType.COMMA)
    }
    this.eat(TokenType.RPAREN)
    const body = this.parseBlock()
    return { type: 'FunctionDef', name, returnType, params, body, line }
  }

  parseBlock() {
    const line = this.currentToken.line
    this.eat(TokenType.LBRACE)
    const statements = []
    while (
      this.currentToken.type !== TokenType.RBRACE &&
      this.currentToken.type !== TokenType.EOF
    ) {
      statements.push(this.parseStatement())
    }
    this.eat(TokenType.RBRACE)
    return { type: 'Block', statements, line }
  }

  parseStatement() {
    const line = this.currentToken.line
    let stmt

    const type = this.currentToken.type
    const isDecl =
      type === TokenType.INT ||
      type === TokenType.VOID ||
      type === TokenType.STRUCT ||
      (type === TokenType.IDENTIFIER &&
        this.typeSystem.typeAliases[this.currentToken.value])

    if (isDecl) {
      stmt = this.parseVariableDeclaration()
    } else {
      switch (this.currentToken.type) {
        case TokenType.IF:
          stmt = this.parseIfStatement()
          break
        case TokenType.WHILE:
          stmt = this.parseWhileStatement()
          break
        case TokenType.FOR:
          stmt = this.parseForStatement()
          break
        case TokenType.RETURN:
          stmt = this.parseReturnStatement()
          break
        case TokenType.LBRACE:
          stmt = this.parseBlock()
          break
        case TokenType.BREAK:
          stmt = this.parseBreakStatement()
          break
        case TokenType.CONTINUE:
          stmt = this.parseContinueStatement()
          break
        case TokenType.TYPEDEF:
          stmt = this.parseTypedefStatement()
          break
        case TokenType.SEMI:
          this.eat(TokenType.SEMI)
          stmt = { type: 'EmptyStatement' }
          break
        default:
          stmt = this.parseExpressionStatement()
          break
      }
    }
    stmt.line = stmt.line || line // Ensure line number is set
    return stmt
  }

  parseTypedefStatement() {
    this.eat(TokenType.TYPEDEF)
    const baseType = this.parseType()

    do {
      const declarator = this.parseDeclarator(baseType)
      if (declarator.init || declarator.arrayInitializer) {
        throw new AcLangError('Initializer not allowed in typedef')
      }

      const aliasName = declarator.varName
      const finalType = declarator.varType

      this.typeSystem.typeAliases[aliasName] = finalType.name

      const finalTypeNameWithoutPointers = finalType.name.replace(/\*+$/, '')
      const typeInfo = this.typeSystem.types[finalTypeNameWithoutPointers]

      if (!this.typeSystem.types[finalType.name]) {
        this.typeSystem.types[finalType.name] = { size: 4 }
      }

      if (this.typeSystem.types[aliasName] === undefined) {
        this.typeSystem.types[aliasName] = finalType.isPointer
          ? { size: 4 }
          : typeInfo
      }

      if (typeInfo && typeInfo.members) {
        this.typeSystem.structDefs[aliasName] = true
      }

      if (this.currentToken.type !== TokenType.COMMA) {
        break
      }
      this.eat(TokenType.COMMA)
    } while (true)

    this.eat(TokenType.SEMI)
    return { type: 'EmptyStatement' }
  }

  parseBreakStatement() {
    this.eat(TokenType.BREAK)
    if (this.loopDepth === 0)
      throw new AcLangError("'break' statement not in loop")
    this.eat(TokenType.SEMI)
    return { type: 'BreakStatement' }
  }

  parseContinueStatement() {
    this.eat(TokenType.CONTINUE)
    if (this.loopDepth === 0)
      throw new AcLangError("'continue' statement not in loop")
    this.eat(TokenType.SEMI)
    return { type: 'ContinueStatement' }
  }

  parseArrayLiteral() {
    this.eat(TokenType.LBRACE)
    const elements = []
    if (this.currentToken.type !== TokenType.RBRACE) {
      do {
        if (elements.length > 0) this.eat(TokenType.COMMA)
        if (this.currentToken.type === TokenType.RBRACE) break // handles trailing comma

        if (this.currentToken.type === TokenType.LBRACE) {
          elements.push(this.parseArrayLiteral())
        } else {
          elements.push(this.parseExpression())
        }
      } while (this.currentToken.type === TokenType.COMMA)
    }
    this.eat(TokenType.RBRACE)
    return { type: 'ArrayLiteral', elements }
  }

  _isFunctionPointerDeclarator() {
    if (this.currentToken.type !== TokenType.LPAREN) return false

    const tempLexer = new Lexer(this.lexer.source.substring(this.lexer.pos))
    let t = tempLexer.nextToken() // peek at token after '('
    if (t.type !== TokenType.STAR) return false

    t = tempLexer.nextToken()
    if (t.type !== TokenType.IDENTIFIER) return false

    t = tempLexer.nextToken()
    if (t.type !== TokenType.RPAREN) return false

    t = tempLexer.nextToken()
    if (t.type !== TokenType.LPAREN) return false

    return true
  }

  parseDeclarator(baseType) {
    let varInfo = { varType: { ...baseType }, varName: null }

    if (this._isFunctionPointerDeclarator()) {
      this.eat(TokenType.LPAREN)
      this.eat(TokenType.STAR)
      varInfo.varName = this.currentToken.value
      this.eat(TokenType.IDENTIFIER)
      this.eat(TokenType.RPAREN)

      this.eat(TokenType.LPAREN)
      const paramTypes = []
      if (this.currentToken.type !== TokenType.RPAREN) {
        do {
          if (paramTypes.length > 0) this.eat(TokenType.COMMA)
          if (
            this.currentToken.type === TokenType.VOID &&
            this.lexer.char === ')'
          ) {
            this.eat(TokenType.VOID)
            break
          }
          paramTypes.push(this.parseType())
        } while (this.currentToken.type === TokenType.COMMA)
      }
      this.eat(TokenType.RPAREN)

      varInfo.varType = {
        name: 'function',
        isFunctionPointer: true,
        returnType: baseType,
        paramTypes,
      }
      if (!this.typeSystem.types[varInfo.varType.name]) {
        this.typeSystem.types[varInfo.varType.name] = { size: 4 }
      }
    } else {
      while (this.currentToken.type === TokenType.STAR) {
        this.eat(TokenType.STAR)
        varInfo.varType.name += '*'
        varInfo.varType.isPointer = true
      }

      if (this.currentToken.type === TokenType.IDENTIFIER) {
        varInfo.varName = this.currentToken.value
        this.eat(TokenType.IDENTIFIER)
      }

      const dimensions = []
      while (this.currentToken.type === TokenType.LBRACKET) {
        this.eat(TokenType.LBRACKET)
        let sizeExpr = null
        if (this.currentToken.type !== TokenType.RBRACKET) {
          sizeExpr = this.parseExpression()
        }
        this.eat(TokenType.RBRACKET)
        dimensions.push(sizeExpr)
      }

      if (dimensions.length > 0) {
        varInfo.isArrayDeclaration = true
        varInfo.elementType = { ...varInfo.varType }
        varInfo.arrayDimensionExprs = dimensions

        let finalTypeName = varInfo.varType.name
        dimensions.forEach(() => {
          finalTypeName += '*'
        })
        varInfo.varType = {
          ...varInfo.varType,
          name: finalTypeName,
          isPointer: true,
        }

        if (!this.typeSystem.types[varInfo.varType.name]) {
          this.typeSystem.types[varInfo.varType.name] = { size: 4 }
        }

        if (this.currentToken.type === TokenType.ASSIGN) {
          this.eat(TokenType.ASSIGN)
          varInfo.arrayInitializer = this.parseArrayLiteral()
        } else if (dimensions.some((d) => d === null)) {
          throw new AcLangError('Array size must be specified')
        }
      }
    }

    if (
      !varInfo.isArrayDeclaration &&
      !varInfo.varType.isFunctionPointer &&
      this.currentToken.type === TokenType.ASSIGN
    ) {
      this.eat(TokenType.ASSIGN)
      varInfo.init = this.parseExpression()
    }

    return { type: 'VariableDeclaration', ...varInfo }
  }

  parseVariableDeclaration() {
    const line = this.currentToken.line
    const baseType = this.parseType()
    if (baseType.name === 'void' && !baseType.isPointer) {
      throw new AcLangError("Variable has incomplete type 'void'")
    }

    const declarations = []
    do {
      const declaratorNode = this.parseDeclarator(baseType)
      declarations.push(declaratorNode)

      if (this.currentToken.type === TokenType.COMMA) {
        this.eat(TokenType.COMMA)
      } else {
        break
      }
    } while (true)

    this.eat(TokenType.SEMI)

    if (declarations.length === 1) {
      declarations[0].line = declarations[0].line || line
      return declarations[0]
    }

    return { type: 'DeclarationList', declarations, line }
  }

  parseIfStatement() {
    this.eat(TokenType.IF)
    this.eat(TokenType.LPAREN)
    const condition = this.parseExpression()
    this.eat(TokenType.RPAREN)
    const thenBranch = this.parseStatement()
    let elseBranch = null
    if (this.currentToken.type === TokenType.ELSE) {
      this.eat(TokenType.ELSE)
      elseBranch = this.parseStatement()
    }
    return { type: 'IfStatement', condition, thenBranch, elseBranch }
  }

  parseLoopStatement(parseBody) {
    this.loopDepth++
    const node = parseBody()
    this.loopDepth--
    return node
  }

  parseWhileStatement() {
    return this.parseLoopStatement(() => {
      this.eat(TokenType.WHILE)
      this.eat(TokenType.LPAREN)
      const condition = this.parseExpression()
      this.eat(TokenType.RPAREN)
      const body = this.parseStatement()
      return { type: 'WhileStatement', condition, body }
    })
  }

  parseForStatement() {
    return this.parseLoopStatement(() => {
      this.eat(TokenType.FOR)
      this.eat(TokenType.LPAREN)
      let init = null
      if (this.currentToken.type !== TokenType.SEMI) {
        const line = this.currentToken.line
        const type = this.currentToken.type
        if (
          type === TokenType.INT ||
          type === TokenType.VOID ||
          type === TokenType.STRUCT ||
          (type === TokenType.IDENTIFIER &&
            this.typeSystem.typeAliases[this.currentToken.value])
        ) {
          init = this.parseVariableDeclaration()
        } else {
          init = {
            type: 'ExpressionStatement',
            expression: this.parseExpression(),
          }
          this.eat(TokenType.SEMI)
        }
        init.line = line
      } else {
        this.eat(TokenType.SEMI)
      }
      let condition = null
      if (this.currentToken.type !== TokenType.SEMI)
        condition = this.parseExpression()
      this.eat(TokenType.SEMI)
      let increment = null
      if (this.currentToken.type !== TokenType.RPAREN)
        increment = this.parseExpression()
      this.eat(TokenType.RPAREN)
      const body = this.parseStatement()
      return { type: 'ForStatement', init, condition, increment, body }
    })
  }

  parseReturnStatement() {
    this.eat(TokenType.RETURN)
    const value =
      this.currentToken.type === TokenType.SEMI ? null : this.parseExpression()
    this.eat(TokenType.SEMI)
    return { type: 'ReturnStatement', value }
  }

  parseExpressionStatement() {
    const expr = this.parseExpression()
    this.eat(TokenType.SEMI)
    return { type: 'ExpressionStatement', expression: expr }
  }

  getPrecedence(tokenType) {
    const precedences = {
      [TokenType.ASSIGN]: 2,
      [TokenType.OR]: 3,
      [TokenType.AND]: 4,
      [TokenType.BITOR]: 5,
      [TokenType.BITXOR]: 6,
      [TokenType.BITAND]: 7,
      [TokenType.EQ]: 8,
      [TokenType.NE]: 8,
      [TokenType.LT]: 9,
      [TokenType.GT]: 9,
      [TokenType.LE]: 9,
      [TokenType.GE]: 9,
      [TokenType.LSHIFT]: 10,
      [TokenType.RSHIFT]: 10,
      [TokenType.PLUS]: 11,
      [TokenType.MINUS]: 11,
      [TokenType.STAR]: 12,
      [TokenType.SLASH]: 12,
      [TokenType.MOD]: 12,
      [TokenType.INC]: 13,
      [TokenType.DEC]: 13,
      [TokenType.LPAREN]: 14,
      [TokenType.LBRACKET]: 14,
      [TokenType.DOT]: 14,
      [TokenType.ARROW]: 14,
    }
    return precedences[tokenType] || 0
  }

  parseExpression(precedence = 0) {
    let left = this.parsePrefix()
    while (precedence < this.getPrecedence(this.currentToken.type)) {
      left = this.parseInfix(left)
    }
    return left
  }

  _isCastExpressionAhead() {
    const tempLexer = new Lexer(this.lexer.source.substring(this.lexer.pos))
    let lookaheadToken = tempLexer.nextToken()

    const isTypeStart =
      lookaheadToken.type === TokenType.INT ||
      lookaheadToken.type === TokenType.VOID ||
      (lookaheadToken.type === TokenType.IDENTIFIER &&
        this.typeSystem.typeAliases[lookaheadToken.value])

    const isStructType = lookaheadToken.type === TokenType.STRUCT

    if (!isTypeStart && !isStructType) {
      return false
    }

    if (isStructType) {
      lookaheadToken = tempLexer.nextToken()
      if (lookaheadToken.type !== TokenType.IDENTIFIER) return false
      if (!this.typeSystem.structDefs[lookaheadToken.value]) return false
      lookaheadToken = tempLexer.nextToken()
    } else {
      lookaheadToken = tempLexer.nextToken()
    }

    while (lookaheadToken.type === TokenType.STAR) {
      lookaheadToken = tempLexer.nextToken()
    }

    if (lookaheadToken.type !== TokenType.RPAREN) {
      return false
    }

    const tokenAfterParen = tempLexer.nextToken()
    const canStartUnary = [
      TokenType.IDENTIFIER,
      TokenType.NUMBER,
      TokenType.LPAREN,
      TokenType.STAR,
      TokenType.BITAND,
      TokenType.MINUS,
      TokenType.INC,
      TokenType.DEC,
      TokenType.BITNOT,
      TokenType.NOT,
      TokenType.SIZEOF,
    ].includes(tokenAfterParen.type)

    return canStartUnary
  }

  parsePrefix() {
    const token = this.currentToken
    if (token.type === TokenType.SIZEOF) {
      this.eat(TokenType.SIZEOF)
      this.eat(TokenType.LPAREN)
      let argNode =
        this.currentToken.type === TokenType.INT ||
        this.currentToken.type === TokenType.STRUCT ||
        this.currentToken.type === TokenType.VOID ||
        (this.currentToken.type === TokenType.IDENTIFIER &&
          this.typeSystem.typeAliases[this.currentToken.value])
          ? { type: 'TypeName', value: this.parseType() }
          : this.parseExpression()
      this.eat(TokenType.RPAREN)
      return { type: 'SizeOfExpression', argument: argNode }
    }
    if (token.type === TokenType.BITAND) {
      this.eat(TokenType.BITAND)
      const right = this.parseExpression(13) // unary has high precedence
      if (right.type === 'UnaryOp' && right.operator === '*') {
        return right.right
      }
      return { type: 'AddressOf', expression: right }
    }
    if (
      [
        TokenType.MINUS,
        TokenType.NOT,
        TokenType.STAR,
        TokenType.BITNOT,
        TokenType.INC,
        TokenType.DEC,
      ].includes(token.type)
    ) {
      this.eat(token.type)
      const right = this.parseExpression(13)
      if (token.type === TokenType.INC || token.type === TokenType.DEC) {
        return {
          type: 'UpdateExpression',
          operator: token.value,
          argument: right,
          prefix: true,
        }
      }
      return { type: 'UnaryOp', operator: token.value, right }
    }
    if (token.type === TokenType.LPAREN) {
      if (this._isCastExpressionAhead()) {
        this.eat(TokenType.LPAREN)
        const castType = this.parseType()
        this.eat(TokenType.RPAREN)
        const expression = this.parseExpression(13)
        return {
          type: 'CastExpression',
          castType,
          expression,
          line: token.line,
        }
      } else {
        this.eat(TokenType.LPAREN)
        const expr = this.parseExpression()
        this.eat(TokenType.RPAREN)
        return expr
      }
    }
    if (token.type === TokenType.NUMBER) {
      this.eat(TokenType.NUMBER)
      return { type: 'Literal', value: token.value }
    }
    if (token.type === TokenType.IDENTIFIER) {
      const name = token.value
      const literals = {
        NULL: 0,
        EXIT_SUCCESS: 0,
        EXIT_FAILURE: -1,
        INT_MAX: 2147483647,
        INT_MIN: -2147483648,
      }
      if (name in literals) {
        this.eat(TokenType.IDENTIFIER)
        return { type: 'Literal', value: literals[name] }
      }
      this.eat(TokenType.IDENTIFIER)
      return { type: 'Identifier', name }
    }
    throw new AcLangError(`Unexpected token in expression: ${token.type}`)
  }

  parseInfix(left) {
    const token = this.currentToken
    const precedence = this.getPrecedence(token.type)

    if (token.type === TokenType.LPAREN) {
      this.eat(TokenType.LPAREN)
      const args = []
      if (this.currentToken.type !== TokenType.RPAREN) {
        do {
          if (args.length > 0) this.eat(TokenType.COMMA)
          args.push(this.parseExpression())
        } while (this.currentToken.type === TokenType.COMMA)
      }
      this.eat(TokenType.RPAREN)
      return { type: 'CallExpression', callee: left, args, line: token.line }
    } else if (token.type === TokenType.INC || token.type === TokenType.DEC) {
      this.eat(token.type)
      return {
        type: 'UpdateExpression',
        operator: token.value,
        argument: left,
        prefix: false,
      }
    } else if (
      [TokenType.DOT, TokenType.ARROW, TokenType.LBRACKET].includes(token.type)
    ) {
      if (token.type === TokenType.LBRACKET) {
        this.eat(TokenType.LBRACKET)
        const index = this.parseExpression()
        this.eat(TokenType.RBRACKET)
        const addExpr = { type: 'BinaryOp', operator: '+', left, right: index }
        return { type: 'UnaryOp', operator: '*', right: addExpr }
      }
      const op = token.value
      this.eat(token.type)
      const member = this.currentToken.value
      this.eat(TokenType.IDENTIFIER)
      if (op === '->') left = { type: 'UnaryOp', operator: '*', right: left }
      return { type: 'MemberAccess', object: left, property: member }
    } else if (token.type === TokenType.ASSIGN) {
      this.eat(TokenType.ASSIGN)
      const right = this.parseExpression(precedence - 1)
      return { type: 'Assignment', left, right }
    } else {
      this.eat(token.type)
      const right = this.parseExpression(precedence)
      return { type: 'BinaryOp', operator: token.value, left, right }
    }
  }
}
