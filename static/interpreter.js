class AcLangError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AcLangError'
  }
}

class StopExecutionError extends Error {
  constructor(message = 'Execution stopped by user.') {
    super(message)
    this.name = 'StopExecutionError'
  }
}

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
        this.line++;
        this.col = 1;
    } else {
        this.col++;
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
      throw new AcLangError(`Unclosed multi-line comment starting at line ${startLine}`)
    }
    return false
  }

  number() {
    let result = ''
    while (this.char !== null && /\d/.test(this.char)) {
      result += this.char
      this.advance()
    }
    return { type: TokenType.NUMBER, value: parseInt(result, 10), line: this.line }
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

      const currentLine = this.line;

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

class Parser {
  constructor(source) {
    this.lexer = new Lexer(source)
    this.currentToken = this.lexer.nextToken()
    this.typeSystem = {
      types: { int: { size: 4, members: {} } },
      structDefs: {},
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
    }
    while (this.currentToken.type !== TokenType.EOF) {
      if (this.isStructDefinition()) {
        const structNode = this.parseStructDefStatement()
        if (structNode.name) program.structs[structNode.name] = structNode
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
    const line = this.currentToken.line;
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
      const memberType = this.parseType()
      const memberName = this.currentToken.value
      this.eat(TokenType.IDENTIFIER)
      this.eat(TokenType.SEMI)
      const typeName = memberType.isPointer ? 'int*' : memberType.name
      const typeInfo = this.typeSystem.types[typeName.replace(/\*+$/, '')]
      if (!typeInfo || (typeInfo.size === 0 && !memberType.isPointer)) {
        throw new AcLangError(
          `Member '${memberName}' has incomplete type '${memberType.name}'`,
        )
      }
      members[memberName] = { type: memberType, offset: currentOffset }
      currentOffset += memberType.isPointer ? 4 : typeInfo.size
    }
    this.eat(TokenType.RBRACE)
    return { size: currentOffset, members }
  }

  parseType() {
    let isPointer = false
    let baseTypeName

    if (this.currentToken.type === TokenType.INT) {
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

    if (isPointer && !this.typeSystem.types[fullName])
      this.typeSystem.types[fullName] = { size: 4, members: {} }

    return { name: fullName, isPointer }
  }

  parseFunctionDef() {
    const line = this.currentToken.line;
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
    const line = this.currentToken.line;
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
    const line = this.currentToken.line;
    let stmt;
    switch (this.currentToken.type) {
      case TokenType.IF:
        stmt = this.parseIfStatement(); break;
      case TokenType.WHILE:
        stmt = this.parseWhileStatement(); break;
      case TokenType.FOR:
        stmt = this.parseForStatement(); break;
      case TokenType.RETURN:
        stmt = this.parseReturnStatement(); break;
      case TokenType.LBRACE:
        stmt = this.parseBlock(); break;
      case TokenType.BREAK:
        stmt = this.parseBreakStatement(); break;
      case TokenType.CONTINUE:
        stmt = this.parseContinueStatement(); break;
      case TokenType.INT:
      case TokenType.STRUCT:
      case TokenType.VOID:
        stmt = this.parseVariableDeclaration(); break;
      case TokenType.SEMI:
        this.eat(TokenType.SEMI)
        stmt = { type: 'EmptyStatement' }; break;
      default:
        stmt = this.parseExpressionStatement(); break;
    }
    stmt.line = stmt.line || line; // Ensure line number is set
    return stmt;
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
        if (this.currentToken.type === TokenType.RBRACE) break
        elements.push(this.parseExpression())
      } while (this.currentToken.type === TokenType.COMMA)
    }
    this.eat(TokenType.RBRACE)
    return { type: 'ArrayLiteral', elements }
  }

  parseVariableDeclaration() {
    const baseType = this.parseType();
    if (baseType.name === 'void' && !baseType.isPointer) {
        throw new AcLangError("Variable has incomplete type 'void'");
    }

    let varInfo = { varType: baseType, varName: null }

    if (this.currentToken.type === TokenType.LPAREN) {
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
          paramTypes.push(this.parseType())
        } while (this.currentToken.type === TokenType.COMMA)
      }
      this.eat(TokenType.RPAREN)
      varInfo.varType = {
        ...baseType,
        isFunctionPointer: true,
        returnType: baseType,
        paramTypes,
      }
    } else {
      varInfo.varName = this.currentToken.value
      this.eat(TokenType.IDENTIFIER)
    }

    if (this.currentToken.type === TokenType.LBRACKET) {
      // Array
      this.eat(TokenType.LBRACKET)
      let sizeExpr = null
      if (this.currentToken.type !== TokenType.RBRACKET) {
        sizeExpr = this.parseExpression()
      }
      this.eat(TokenType.RBRACKET)
      varInfo.varType = {
        ...baseType,
        name: baseType.name + '*',
        isPointer: true,
      }
      varInfo.elementType = baseType
      varInfo.isArrayDeclaration = true
      varInfo.arraySizeExpr = sizeExpr
      if (this.currentToken.type === TokenType.ASSIGN) {
        this.eat(TokenType.ASSIGN)
        if (this.currentToken.type === TokenType.LBRACE) {
          varInfo.arrayInitializer = this.parseArrayLiteral()
        } else {
          // Allow `int arr[] = expr;` as a shorthand for `int arr[] = {expr};`
          const initExpr = this.parseExpression()
          varInfo.arrayInitializer = {
            type: 'ArrayLiteral',
            elements: [initExpr],
          }
        }
      } else if (!sizeExpr) {
        throw new AcLangError(
          'Array size must be specified when no initializer is present.',
        )
      }
    } else {
      // Scalar or pointer
      if (this.currentToken.type === TokenType.ASSIGN) {
        this.eat(TokenType.ASSIGN)
        varInfo.init = this.parseExpression()
      }
    }
    this.eat(TokenType.SEMI)
    return { type: 'VariableDeclaration', ...varInfo }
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
        const line = this.currentToken.line;
        if (
          this.currentToken.type === TokenType.INT ||
          this.currentToken.type === TokenType.STRUCT ||
          this.currentToken.type === TokenType.VOID
        ) {
          init = this.parseVariableDeclaration()
        } else {
          init = {
            type: 'ExpressionStatement',
            expression: this.parseExpression(),
          }
          this.eat(TokenType.SEMI)
        }
        init.line = line;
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

  parsePrefix() {
    const token = this.currentToken
    if (token.type === TokenType.SIZEOF) {
      this.eat(TokenType.SIZEOF)
      this.eat(TokenType.LPAREN)
      let argNode =
        this.currentToken.type === TokenType.INT ||
        this.currentToken.type === TokenType.STRUCT ||
        this.currentToken.type === TokenType.VOID
          ? { type: 'TypeName', value: this.parseType() }
          : this.parseExpression()
      this.eat(TokenType.RPAREN)
      return { type: 'SizeOfExpression', argument: argNode }
    }
    if (token.type === TokenType.BITAND) {
      this.eat(TokenType.BITAND)
      const right = this.parseExpression(13) // unary has high precedence
      // `&arr[i]` is parsed as `&(*(arr+i))`. This simplifies to `arr+i`.
      if (right.type === 'UnaryOp' && right.operator === '*') {
        return right.right // &(*(expr)) -> expr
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
      // Lookahead to distinguish type cast vs grouped expression
      const tempLexer = new Lexer(this.lexer.source.substring(this.lexer.pos));
      const lookahead = tempLexer.nextToken();

      if ([TokenType.INT, TokenType.VOID, TokenType.STRUCT].includes(lookahead.type)) {
          // This is a potential cast. We need to verify it's a `(type)` form.
          const snapshot = {
              token: this.currentToken,
              pos: this.lexer.pos,
              line: this.lexer.line,
              col: this.lexer.col,
              char: this.lexer.char,
          };
          let isCast = false;
          try {
              this.eat(TokenType.LPAREN);
              this.parseType();
              this.eat(TokenType.RPAREN);
              isCast = true;
          } catch (e) {
              isCast = false;
          }
          // Restore parser state.
          this.currentToken = snapshot.token;
          this.lexer.pos = snapshot.pos;
          this.lexer.line = snapshot.line;
          this.lexer.col = snapshot.col;
          this.lexer.char = snapshot.char;

          if (isCast) {
              this.eat(TokenType.LPAREN);
              const castType = this.parseType();
              this.eat(TokenType.RPAREN);
              const expression = this.parseExpression(13); // Unary op precedence
              return { type: 'CastExpression', castType, expression, line: token.line };
          }
      }

      // If not a potential cast or the lookahead failed, parse as a grouped expression.
      this.eat(TokenType.LPAREN);
      const expr = this.parseExpression();
      this.eat(TokenType.RPAREN);
      return expr;
    }
    if (token.type === TokenType.NUMBER) {
      this.eat(TokenType.NUMBER)
      return { type: 'Literal', value: token.value }
    }
    if (token.type === TokenType.IDENTIFIER) {
      const name = token.value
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

class ACInterpreter {
  constructor(config) {
    const memorySize = config.memorySize || 65536
    const stackSize = config.stackSize || 8192
    if (memorySize <= stackSize)
      throw new Error('Memory size must be greater than stack size.')
    this.memory = new ArrayBuffer(memorySize)
    this.memView = new DataView(this.memory)
    this.heapPointer = 16
    this.stackBase = memorySize
    this.stackPointer = this.stackBase
    this.control = config.control || {
      shouldPause: () => false,
      shouldStop: () => false,
      onMemoryAccess: async () => {},
      onDebuggerPause: async () => 'resume',
    }

    this.debuggerState = 'running'; // running, paused, step_over, step_into, step_out
    this.breakpoints = new Set();
    this.callStackDepth = 0;
    this.stepOverStackDepth = -1;
    this.stepOutStackDepth = -1;
  }

  async memoryAccess(op) {
    if (this.control.shouldStop()) throw new StopExecutionError()
    while (this.control.shouldPause() && this.debuggerState !== 'paused') {
      if (this.control.shouldStop()) throw new StopExecutionError()
      await new Promise((r) => setTimeout(r, 100))
    }
    await this.control.onMemoryAccess(op)
  }

  async readMem(address, noEvent = false) {
    const value = this.memView.getInt32(address, true)
    if(!noEvent) await this.memoryAccess({ address, value, type: 'read' })
    return value
  }

  poke(address, value) {
    this.memView.setInt32(address, value, true)
  }

  async writeMem(address, value) {
    this.memView.setInt32(address, value, true)
    await this.memoryAccess({ address, value, type: 'write' })
  }

  directWriteMem(address, value) {
    this.memView.setInt32(address, value, true)
  }

  async run(source, inputStream, breakpoints = new Set()) {
    try {
      this.inputStream = [...inputStream]
      this.outputStream = []
      this.heapPointer = 16
      this.stackPointer = this.stackBase
      this.breakpoints = breakpoints;
      this.debuggerState = 'running';

      const parser = new Parser(source)
      const ast = parser.parse()
      this.globalEnv = new Environment()
      this.types = ast.structs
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
      await this.visit(mainCall, this.globalEnv, true)
      return { success: true, output: this.outputStream }
    } catch (e) {
      if (e instanceof StopExecutionError)
        return { success: false, error: e.message }
      console.error(e)
      return {
        success: false,
        error:
          e instanceof AcLangError
            ? e.message
            : 'An unexpected internal error occurred.',
      }
    }
  }

  setupBuiltins() {
    this.globalEnv.define('malloc', {
      builtin: (args) => {
        if (args.length !== 1)
          throw new AcLangError('malloc requires 1 argument')
        const size = args[0]
        if (this.heapPointer + size > this.stackPointer)
          throw new AcLangError('Out of memory')
        const addr = this.heapPointer
        this.heapPointer += size
        return addr
      },
    })
    this.globalEnv.define('free', { builtin: () => {} })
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
        this.outputStream.push(args[0])
      },
    })
     this.globalEnv.define('sleep', {
      isAsync: true,
      builtin: async (args) => {
        if (args.length !== 1) throw new AcLangError('sleep requires 1 argument (ms)');
        await new Promise(r => setTimeout(r, args[0]));
        return 0;
      },
    });
  }

  async preVisitStatement(node, env) {
    if (this.control.shouldStop()) throw new StopExecutionError();
    if (!node || !node.line) return;

    const shouldBreak =
      (this.breakpoints.has(node.line) && this.debuggerState !== 'step_out') ||
      (this.debuggerState === 'step_into') ||
      (this.debuggerState === 'step_over' && this.callStackDepth <= this.stepOverStackDepth) ||
      (this.debuggerState === 'step_out' && this.callStackDepth < this.stepOutStackDepth);

    if (shouldBreak) {
      this.debuggerState = 'paused';
      const command = await this.control.onDebuggerPause(node.line, env);
      this.handleDebuggerCommand(command);
    }
  }

  handleDebuggerCommand(command) {
      switch (command) {
          case 'resume':
              this.debuggerState = 'running';
              break;
          case 'step_over':
              this.debuggerState = 'step_over';
              this.stepOverStackDepth = this.callStackDepth;
              break;
          case 'step_into':
              this.debuggerState = 'step_into';
              break;
          case 'step_out':
              this.debuggerState = 'step_out';
              this.stepOutStackDepth = this.callStackDepth;
              break;
      }
  }

  async visit(node, env, isTopLevelCall = false) {
    if(!isTopLevelCall && node.type !== 'Block') await this.preVisitStatement(node, env);
    if (
      !node ||
      node.type === 'EmptyStatement' ||
      node.type === 'StructDefinitionStatement'
    )
      return
    const visitor = `visit${node.type}`
    if (this[visitor]) return await this[visitor](node, env)
    throw new AcLangError(`No visitor for node type: ${node.type}`)
  }

  _inferExprType(exprNode, env) {
    if (exprNode.type === 'Identifier') return env.get(exprNode.name).type
    if (exprNode.type === 'UnaryOp' && exprNode.operator === '*') {
      const pointerType = this._inferExprType(exprNode.right, env)
      if (!pointerType.isPointer)
        throw new AcLangError(
          `Cannot dereference non-pointer: ${pointerType.name}`,
        )
      return { name: pointerType.name.replace(/\*$/, ''), isPointer: false }
    }
    if (
      exprNode.type === 'BinaryOp' &&
      ['+', '-'].includes(exprNode.operator)
    ) {
      const leftType = this._inferExprType(exprNode.left, env)
      if (leftType.isPointer) return leftType
      const rightType = this._inferExprType(exprNode.right, env)
      if (rightType.isPointer) return rightType
    }
    if (exprNode.type === 'MemberAccess')
      return this.evaluateLValue(exprNode, env).type
    if (exprNode.type === 'CastExpression') {
      return exprNode.castType;
    } 
    return { name: 'int', isPointer: false }
  }

  async visitSizeOfExpression(node, env) {
    const arg = node.argument
    if (arg.type === 'Identifier') {
      const variable = env.get(arg.name)
      if (variable.isArray) return variable.arraySizeInBytes
    }
    if (arg.type === 'TypeName') {
      if (arg.value.name === 'void' && !arg.value.isPointer) {
        throw new AcLangError('sizeof applied to void type');
      }
      const typeName = arg.value.name.replace(/\*+$/, '')
      const typeInfo = this.types[typeName]
      if (!typeInfo)
        throw new AcLangError(`Unknown type in sizeof: ${typeName}`)
      return arg.value.isPointer ? 4 : typeInfo.size
    }
    const exprType = this._inferExprType(arg, env)
    const typeName = exprType.name.replace(/\*+$/, '')
    const typeInfo = this.types[typeName]
    if (!typeInfo)
      throw new AcLangError(`Cannot determine size of type '${typeName}'`)
    return exprType.isPointer ? 4 : typeInfo.size
  }

  async visitBlock(node, env) {
    const blockEnv = new Environment(env)
    for (const stmt of node.statements) {
      const result = await this.visit(stmt, blockEnv)
      if (result && (result.isReturn || result.isBreak || result.isContinue))
        return result
    }
  }

  async visitVariableDeclaration(node, env) {
    if (node.isArrayDeclaration) {
      const { elementType, arrayInitializer, varName, varType, arraySizeExpr } =
        node
      const elementSize = this.types[elementType.name]?.size
      if (!elementSize)
        throw new AcLangError(`Unknown element type: ${elementType.name}`)
      let numElements
      if (arraySizeExpr) {
        numElements = await this.visit(arraySizeExpr, env)
        if (arrayInitializer && arrayInitializer.elements.length > numElements)
          throw new AcLangError(
            `Too many initializers for array size ${numElements}`,
          )
      } else if (arrayInitializer) {
        numElements = arrayInitializer.elements.length
      } else {
        throw new AcLangError('Array must have size or initializer.')
      }
      const totalSize = numElements * elementSize
      this.stackPointer -= totalSize
      const arrAddr = this.stackPointer
      if (this.stackPointer < this.heapPointer)
        throw new AcLangError('Stack overflow')
      env.define(varName, {
        address: arrAddr,
        type: varType,
        isArray: true,
        arraySizeInBytes: totalSize,
      })
      for (let i = 0; i < totalSize; i += 4) await this.writeMem(arrAddr + i, 0)
      if (arrayInitializer) {
        for (let i = 0; i < arrayInitializer.elements.length; i++) {
          const value = await this.visit(arrayInitializer.elements[i], env)
          await this.writeMem(arrAddr + i * elementSize, value)
        }
      }
    } else {
      const size =
        node.varType.isPointer || node.varType.isFunctionPointer
          ? 4
          : this.types[node.varType.name.replace(/\*+$/, '')].size
      this.stackPointer -= size
      const addr = this.stackPointer
      if (this.stackPointer < this.heapPointer)
        throw new AcLangError('Stack overflow')
      env.define(node.varName, { address: addr, type: node.varType })
      if (node.init) {
        const value = await this.visit(node.init, env)
        await this.writeMem(addr, value)
      }
    }
  }

  async visitIfStatement(node, env) {
    if ((await this.visit(node.condition, env)) !== 0)
      return await this.visit(node.thenBranch, env)
    else if (node.elseBranch) return await this.visit(node.elseBranch, env)
  }

  async visitWhileStatement(node, env) {
    while ((await this.visit(node.condition, env)) !== 0) {
      const result = await this.visit(node.body, env)
      if (result) {
        if (result.isReturn) return result
        if (result.isBreak) break
        if (result.isContinue) continue
      }
    }
  }

  async visitForStatement(node, env) {
    const forEnv = new Environment(env)
    if (node.init) await this.visit(node.init, forEnv)
    while (
      !node.condition ||
      (await this.visit(node.condition, forEnv)) !== 0
    ) {
      const result = await this.visit(node.body, forEnv)
      if (result) {
        if (result.isReturn) return result
        if (result.isBreak) break
        if (result.isContinue) {
          if (node.increment) await this.visit(node.increment, forEnv)
          continue
        }
      }
      if (node.increment) await this.visit(node.increment, forEnv)
    }
  }

  async visitReturnStatement(node, env) {
    return {
      isReturn: true,
      value: node.value ? await this.visit(node.value, env) : 0,
    }
  }
  visitBreakStatement() {
    return { isBreak: true }
  }
  visitContinueStatement() {
    return { isContinue: true }
  }

  async visitExpressionStatement(node, env) {
    await this.visit(node.expression, env)
  }

  async visitUpdateExpression(node, env) {
    const lvalue = await this.evaluateLValue(node.argument, env)
    if (!lvalue || lvalue.address === undefined)
      throw new AcLangError('Expression is not assignable')
    const originalValue = await this.readMem(lvalue.address)
    const amount = node.operator === '++' ? 1 : -1
    const newValue = originalValue + amount
    await this.writeMem(lvalue.address, newValue)
    return node.prefix ? newValue : originalValue
  }

  async visitAssignment(node, env) {
    if (node.left.type === 'Identifier' && env.get(node.left.name)?.isArray)
      throw new AcLangError('Assignment to expression with array type')
    const value = await this.visit(node.right, env)
    const lvalue = await this.evaluateLValue(node.left, env)
    await this.writeMem(lvalue.address, value)
    return value
  }

  async visitBinaryOp(node, env) {
    if (['+', '-'].includes(node.operator)) {
      const leftType = this._inferExprType(node.left, env)
      if (leftType.isPointer) {
        const ptrVal = await this.visit(node.left, env)
        const intVal = await this.visit(node.right, env)
        const elementSize =
          this.types[leftType.name.replace(/\*+$/, '')]?.size || 4
        return node.operator === '+'
          ? ptrVal + intVal * elementSize
          : ptrVal - intVal * elementSize
      }
    }
    const left = await this.visit(node.left, env)
    const right = await this.visit(node.right, env)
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

  async visitUnaryOp(node, env) {
    if (node.operator === '*')
      return await this.readMem((await this.evaluateLValue(node, env)).address)
    const rightVal = await this.visit(node.right, env)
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

  visitLiteral(node) {
    return node.value
  }

  async visitAddressOf(node, env) {
    const expr = node.expression;
    if (expr.type === 'Identifier' && this.functionNameToIndex[expr.name]) {
      return this.functionNameToIndex[expr.name];
    }
    return (await this.evaluateLValue(expr, env)).address;
  }

  async visitIdentifier(node, env) {
    const variable = env.get(node.name)
    if (variable.isArray) return variable.address
    return await this.readMem(variable.address)
  }
  
  async visitCastExpression(node, env) {
    return await this.visit(node.expression, env);
  }

  async visitCallExpression(node, env, isTopLevelCall = false) {
    await this.preVisitStatement(node, env);

    const calleeNode = node.callee
    let funcDef, builtinInfo;

    if (calleeNode.type === 'Identifier') {
      const name = calleeNode.name
      const builtin = this.globalEnv.vars[name]
      if (builtin?.builtin) {
        builtinInfo = builtin;
      } else if (this.functions[name]) {
        funcDef = this.functions[name]
      }
    }

    if (!funcDef && !builtinInfo) {
      const funcIndex = await this.visit(calleeNode, env)
      const funcName = this.functionMap[funcIndex]
      if (funcName === undefined) {
        throw new AcLangError(
          `'${calleeNode.name || '[complex expression]'}' is not a function or a valid function pointer`,
        )
      }
      funcDef = this.functions[funcName]
    }

    const argValues = []
    for (const arg of node.args) argValues.push(await this.visit(arg, env))

    if (builtinInfo) {
        if(builtinInfo.isAsync) {
            return await builtinInfo.builtin(argValues);
        } else {
            return builtinInfo.builtin(argValues);
        }
    }
    
    if (!funcDef) throw new AcLangError(`Could not resolve function to call.`)

    this.callStackDepth++;
    const originalSp = this.stackPointer
    const callEnv = new Environment(this.globalEnv)
    for (let i = 0; i < funcDef.params.length; i++) {
      const param = funcDef.params[i]
      const size = param.paramType.isPointer
        ? 4
        : this.types[param.paramType.name.replace(/\*+$/, '')].size
      this.stackPointer -= size
      const paramAddr = this.stackPointer
      if (this.stackPointer < this.heapPointer)
        throw new AcLangError('Stack overflow')
      await this.writeMem(paramAddr, argValues[i])
      callEnv.define(param.name, { address: paramAddr, type: param.paramType })
    }

    const result = await this.visit(funcDef.body, callEnv)
    this.stackPointer = originalSp
    this.callStackDepth--;
    if (this.debuggerState === 'step_out' && this.callStackDepth < this.stepOutStackDepth) {
      this.debuggerState = 'step_into'; 
    }

    if (funcDef.returnType.name === 'void') {
      return 0;
    }

    return result?.isReturn ? result.value : 0
  }

  async visitMemberAccess(node, env) {
    const lvalue = await this.evaluateLValue(node, env)
    return await this.readMem(lvalue.address)
  }

  async evaluateLValue(node, env) {
    if (node.type === 'Identifier') return env.get(node.name)
    if (node.type === 'UnaryOp' && node.operator === '*') {
      const address = await this.visit(node.right, env)
      return { address: address, type: this._inferExprType(node, env) }
    }
    if (node.type === 'MemberAccess') {
      const structLval = await this.evaluateLValue(node.object, env)
      if (structLval.type.isPointer)
        throw new AcLangError(
          'Internal parser error: member access on raw pointer L-value',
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
      }
    }
    if (node.type === 'CastExpression') {
        // The L-value is the L-value of the inner expression
        return await this.evaluateLValue(node.expression, env);
    }
    throw new AcLangError(`Expression is not a valid l-value: ${node.type}`)
  }
}
