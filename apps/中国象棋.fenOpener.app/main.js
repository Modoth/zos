;(function () {
  'use strict'

  const PIECES = {
    K: { n: '帥', c: 'red' },
    A: { n: '仕', c: 'red' },
    B: { n: '相', c: 'red' },
    N: { n: '馬', c: 'red' },
    R: { n: '車', c: 'red' },
    C: { n: '炮', c: 'red' },
    P: { n: '兵', c: 'red' },
    k: { n: '將', c: 'black' },
    a: { n: '士', c: 'black' },
    b: { n: '象', c: 'black' },
    n: { n: '馬', c: 'black' },
    r: { n: '車', c: 'black' },
    c: { n: '砲', c: 'black' },
    p: { n: '卒', c: 'black' },
  }
  const PIECE_MOVE_POWER_SCALE = {
    K: 1.5,
    N: 1.2,
    P: 1.25,
    k: 1.5,
    n: 1.25,
    p: 1.25,
  }
  const PIECE_FOG_POWER = {
    K: 6,
    A: 2,
    B: 2,
    N: 4,
    R: 9,
    C: 5,
    P: 1,
    k: 6,
    a: 2,
    b: 2,
    n: 4,
    r: 9,
    c: 5,
    p: 1,
  }
  const COLS = 'abcdefghi',
    DEFAULT_FEN =
      'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    DEFAULT_TIME = 600

  const dom = {
    boardContainer: document.getElementById('board-container'),
    canvas: document.getElementById('board-canvas'),
    ctx: document.getElementById('board-canvas').getContext('2d'),
    fogCanvas: document.getElementById('fog-canvas'),
    fogCtx: document.getElementById('fog-canvas').getContext('2d'),
    piecesContainer: document.getElementById('pieces-container'),
    statusBar: document.getElementById('status-bar'),
    redTimer: document.getElementById('red-timer'),
    blackTimer: document.getElementById('black-timer'),
    replayControls: document.getElementById('replay-controls'),
    playModeOptions: document.getElementById('play-mode-options'),
    playModeControls: document.getElementById('play-mode-controls'),
    playerChangeOptions: document.getElementById('player-change-options'),
    btnPrev: document.getElementById('btn-prev'),
    btnNext: document.getElementById('btn-next'),
    btnAutoReplay: document.getElementById('btn-auto-replay'),
    btnEnterPlayMode: document.getElementById('btn-enter-play-mode'),
    btnVsPlayer: document.getElementById('btn-vs-player'),
    btnRedVsAI: document.getElementById('btn-red-vs-ai'),
    btnAIVsBlack: document.getElementById('btn-ai-vs-black'),
    btnAIVsAI: document.getElementById('btn-ai-vs-ai'),
    btnCancelPlayMode: document.getElementById('btn-cancel-play-mode'),
    btnKeepExit: document.getElementById('btn-keep-exit'),
    btnDiscardExit: document.getElementById('btn-discard-exit'),
    btnPauseResume: document.getElementById('btn-pause-resume'),
    btnChangePlayers: document.getElementById('btn-change-players'),
    btnCancelChange: document.getElementById('btn-cancel-change'),
  }
  let state = {
    board: Array(10)
      .fill(null)
      .map(() => Array(9).fill(null)),
    initialFen: '',
    movesAsStrings: [],
    moveHistory: [],
    currentMoveIndex: -1,
    appMode: 'replay',
    playSubMode: null,
    playModeStartIndex: -1,
    turn: 'r',
    selectedPiece: null,
    autoReplayTimer: null,
    gameTimer: null,
    isPaused: false,
    isGameOver: false,
    winner: null,
    redTime: DEFAULT_TIME,
    blackTime: DEFAULT_TIME,
  }
  let boardDimensions = {
    squareSize: 0,
    pieceSize: 0,
    boardWidth: 0,
    boardHeight: 0,
  }

  /**
   * A sophisticated Chinese Chess (Xiangqi) AI Engine.
   *
   * Features:
   * - Alpha-Beta Pruning for search efficiency.
   * - Iterative Deepening with a time limit for responsive play.
   * - Transposition Tables (Zobrist Hashing) to cache evaluations.
   * - Quiescence Search to stabilize evaluations.
   * - Heuristic evaluation based on material and Piece-Square Tables (PST).
   *
   * This version includes a mapping layer to adapt to any application's piece identifiers.
   */
  class AIEngine {
    constructor({ timeLimit = 2000, maxDepth = 10 } = {}) {
      this.timeLimit = timeLimit
      this.maxDepth = maxDepth

      // --- Engine State ---
      this.nodes = 0
      this.bestMoveRoot = null
      this.startTime = 0
      this.isCancelled = false
      this.currentSearchDepth = 0

      // --- Transposition Table ---
      this.tt = new Map()

      // =======================================================================
      // >> IMPORTANT CONFIGURATION <<
      // Map YOUR application's piece identifiers to the engine's standard identifiers.
      // The engine uses uppercase for Red and lowercase for Black.
      //
      // EXAMPLE: If your app uses 'r_chariot' for a red Chariot, change
      // 'R': 'R' to 'r_chariot': 'R'.
      // =======================================================================
      this.USER_TO_ENGINE_PIECE_MAP = {
        // Red Pieces (Your App -> Engine)
        R: 'R',
        H: 'H',
        E: 'E',
        A: 'A',
        K: 'K',
        C: 'C',
        P: 'P',
        // Black Pieces (Your App -> Engine)
        r: 'r',
        h: 'h',
        e: 'e',
        a: 'a',
        k: 'k',
        c: 'c',
        p: 'p',
      }

      // --- Heuristics (using engine's internal identifiers) ---
      this.PIECE_VALUES = {
        K: 20000,
        A: 200,
        E: 200,
        H: 450,
        R: 900,
        C: 500,
        P: 100,
        k: -20000,
        a: -200,
        e: -200,
        h: -450,
        r: -900,
        c: -500,
        p: -100,
      }
      // Piece-Square Tables (PSTs) for Red side (Black's are mirrored)
      this.PST = {
        P: [
          [0, 3, 6, 9, 12, 9, 6, 3, 0],
          [18, 36, 56, 72, 80, 72, 56, 36, 18],
          [14, 26, 42, 58, 68, 58, 42, 26, 14],
          [10, 20, 30, 40, 50, 40, 30, 20, 10],
          [8, 16, 24, 32, 40, 32, 24, 16, 8],
          [4, 8, 12, 16, 20, 16, 12, 8, 4],
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0, 0, 0, 0, 0],
        ],
        H: [
          [4, 8, 16, 12, 4, 12, 16, 8, 4],
          [4, 10, 28, 16, 8, 16, 28, 10, 4],
          [12, 16, 24, 32, 24, 32, 24, 16, 12],
          [12, 24, 32, 40, 32, 40, 32, 24, 12],
          [16, 20, 32, 32, 48, 32, 32, 20, 16],
          [12, 20, 24, 32, 40, 32, 24, 20, 12],
          [8, 24, 16, 24, 32, 24, 16, 24, 8],
          [4, 8, 4, 8, 16, 8, 4, 8, 4],
          [0, 2, 4, 4, -2, 4, 4, 2, 0],
          [0, -4, 0, -4, -4, -4, 0, -4, 0],
        ],
        R: [
          [14, 14, 12, 18, 16, 18, 12, 14, 14],
          [16, 20, 18, 24, 26, 24, 18, 20, 16],
          [12, 12, 12, 18, 20, 18, 12, 12, 12],
          [12, 18, 16, 22, 24, 22, 16, 18, 12],
          [12, 14, 12, 18, 20, 18, 12, 14, 12],
          [12, 16, 14, 20, 22, 20, 14, 16, 12],
          [6, 10, 8, 14, 16, 14, 8, 10, 6],
          [4, 8, 6, 12, 4, 12, 6, 8, 4],
          [8, 4, 8, 10, 12, 10, 8, 4, 8],
          [8, 4, 8, 12, 14, 12, 8, 4, 8],
        ],
      }

      // Zobrist keys are initialized once using the engine's standard piece set
      this.zobristTable = this._initializeZobrist()
      this.zobristSide = this._random64()
    }

    /**
     * PUBLIC METHOD: The main entry point for the AI.
     */
    async findBestMove(userBoard, color) {
      // --- Setup for new search ---
      this.board = this._translateBoard(userBoard) // Translate to internal format
      this.isMaximizing = color === 'r'
      this.nodes = 0
      this.startTime = Date.now()
      this.isCancelled = false
      this.tt.clear()
      this.bestMoveRoot = null

      // Find a fallback move (first legal one) in case of immediate timeout
      const legalMoves = this._generateMoves(color)
      if (legalMoves.length > 0) {
        this.bestMoveRoot = { from: legalMoves[0].from, to: legalMoves[0].to }
      } else {
        return null // No legal moves
      }

      // --- Iterative Deepening Loop ---
      for (let depth = 1; depth <= this.maxDepth; depth++) {
        this.currentSearchDepth = depth
        let bestMoveThisIteration = null
        try {
          const score = await this._search(
            depth,
            -Infinity,
            Infinity,
            this.isMaximizing,
            0,
          )
          bestMoveThisIteration = this.bestMoveAtPv
          if (Math.abs(score) > 19000) {
            // Checkmate found
            console.log(`Checkmate found at depth ${depth}`)
            if (bestMoveThisIteration)
              this.bestMoveRoot = {
                from: bestMoveThisIteration.from,
                to: bestMoveThisIteration.to,
              }
            break
          }
        } catch (e) {
          if (e.message === 'Timeout') {
            console.log(
              `Timeout at depth ${depth}, using best move from depth ${depth - 1}.`,
            )
            break
          }
          throw e
        }
        if (bestMoveThisIteration)
          this.bestMoveRoot = {
            from: bestMoveThisIteration.from,
            to: bestMoveThisIteration.to,
          }
        if (Date.now() - this.startTime > this.timeLimit) break
      }

      console.log(
        `AI finished. Depth: ${this.currentSearchDepth}, Nodes: ${this.nodes}. Best move:`,
        this.bestMoveRoot,
      )
      return this.bestMoveRoot
    }

    // --- Translation Layer ---
    _translateBoard(userBoard) {
      return userBoard.map((row) =>
        row.map((piece) => this.USER_TO_ENGINE_PIECE_MAP[piece] || null),
      )
    }

    // --- Private Search Implementation ---
    async _search(depth, alpha, beta, isMaximizing, ply) {
      if (Date.now() - this.startTime > this.timeLimit) {
        this.isCancelled = true
        throw new Error('Timeout')
      }
      this.nodes++

      const hash = this._computeZobristHash(isMaximizing)
      const ttEntry = this.tt.get(hash)
      if (ttEntry && ttEntry.depth >= depth) {
        if (ttEntry.flag === 'EXACT') return ttEntry.score
        if (ttEntry.flag === 'LOWERBOUND')
          alpha = Math.max(alpha, ttEntry.score)
        if (ttEntry.flag === 'UPPERBOUND') beta = Math.min(beta, ttEntry.score)
        if (alpha >= beta) return ttEntry.score
      }

      if (depth === 0) return this._quiescenceSearch(alpha, beta, isMaximizing)

      const moves = this._generateMoves(isMaximizing ? 'r' : 'b')
      if (moves.length === 0)
        return this._isKingInCheck(isMaximizing ? 'r' : 'b') ? -20000 + ply : 0

      moves.sort(
        (a, b) =>
          Math.abs(this.PIECE_VALUES[b.captured] || 0) -
          Math.abs(this.PIECE_VALUES[a.captured] || 0),
      )

      let bestMoveForThisNode = null
      let originalAlpha = alpha
      let bestScore = -Infinity

      if (!isMaximizing) bestScore = Infinity

      for (const move of moves) {
        await new Promise((r) => setTimeout(r, 0))
        const captured = this._makeMove(move)
        const score = this._search(
          depth - 1,
          alpha,
          beta,
          !isMaximizing,
          ply + 1,
        )
        this._unmakeMove(move, captured)
        if (this.isCancelled) break

        if (isMaximizing) {
          if (score > bestScore) {
            bestScore = score
            bestMoveForThisNode = move
          }
          alpha = Math.max(alpha, bestScore)
        } else {
          if (score < bestScore) {
            bestScore = score
            bestMoveForThisNode = move
          }
          beta = Math.min(beta, bestScore)
        }
        if (alpha >= beta) break
      }

      if (!this.isCancelled) {
        this._storeTT(hash, depth, bestScore, originalAlpha, beta)
        if (ply === 0) this.bestMoveAtPv = bestMoveForThisNode
      }
      return bestScore
    }

    _quiescenceSearch(alpha, beta, isMaximizing) {
      this.nodes++
      const standPat = this._evaluate()

      if (isMaximizing) {
        if (standPat >= beta) return beta
        alpha = Math.max(alpha, standPat)
      } else {
        if (standPat <= alpha) return alpha
        beta = Math.min(beta, standPat)
      }

      const captureMoves = this._generateMoves(isMaximizing ? 'r' : 'b', true)
      captureMoves.sort(
        (a, b) =>
          Math.abs(this.PIECE_VALUES[b.captured] || 0) -
          Math.abs(this.PIECE_VALUES[a.captured] || 0),
      )

      for (const move of captureMoves) {
        const captured = this._makeMove(move)
        const score = this._quiescenceSearch(alpha, beta, !isMaximizing)
        this._unmakeMove(move, captured)

        if (isMaximizing) alpha = Math.max(alpha, score)
        else beta = Math.min(beta, score)
        if (alpha >= beta) break
      }
      return isMaximizing ? alpha : beta
    }

    _storeTT(hash, depth, score, alpha, beta) {
      let flag = 'EXACT'
      if (score <= alpha) flag = 'UPPERBOUND'
      else if (score >= beta) flag = 'LOWERBOUND'
      this.tt.set(hash, { depth, score, flag })
    }

    _evaluate() {
      let score = 0
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          const piece = this.board[r][c]
          if (!piece) continue
          score += this.PIECE_VALUES[piece] || 0
          const isRed = piece < 'a'
          const pieceType = piece.toUpperCase()
          if (this.PST[pieceType]) {
            const pstRow = isRed ? r : 9 - r
            const pstCol = isRed ? c : 8 - c
            const posVal = this.PST[pieceType][pstRow][pstCol] || 0
            score += isRed ? posVal : -posVal
          }
        }
      }
      return score
    }

    // --- Move Generation (and all subsequent helpers) now uses the internal board format ---
    _generateMoves(color, capturesOnly = false) {
      const moves = []
      for (let r = 0; r < 10; r++)
        for (let c = 0; c < 9; c++) {
          const piece = this.board[r][c]
          if (piece && this._isPieceOfColor(piece, color)) {
            this._getPieceMoves({ y: r, x: c }, piece, moves, capturesOnly)
          }
        }
      return moves.filter((move) => !this._moveLeavesKingInCheck(move, color))
    }

    // ... (The rest of the helper functions: _getPieceMoves, _addMove, _getRookMoves, etc.)
    // ... (No changes are needed in these functions from the previous version, as they)
    // ... (already operate on the internal, translated board.)
    _getPieceMoves(from, piece, moves, capturesOnly) {
      const pieceType = piece.toUpperCase()
      switch (pieceType) {
        case 'R':
          this._getRookMoves(from, piece, moves, capturesOnly)
          break
        case 'H':
          this._getHorseMoves(from, piece, moves, capturesOnly)
          break
        case 'E':
          this._getElephantMoves(from, piece, moves, capturesOnly)
          break
        case 'A':
          this._getAdvisorMoves(from, piece, moves, capturesOnly)
          break
        case 'K':
          this._getKingMoves(from, piece, moves, capturesOnly)
          break
        case 'C':
          this._getCannonMoves(from, piece, moves, capturesOnly)
          break
        case 'P':
          this._getPawnMoves(from, piece, moves, capturesOnly)
          break
      }
    }
    _addMove(from, to, piece, moves, capturesOnly) {
      const targetPiece = this.board[to.y][to.x]
      if (capturesOnly && !targetPiece) return
      moves.push({ from, to, piece, captured: targetPiece })
    }
    _getSlidingMoves(from, piece, moves, capturesOnly, directions) {
      const myColor = this._isPieceOfColor(piece, 'r') ? 'r' : 'b'
      for (const [dy, dx] of directions) {
        for (let i = 1; i < 10; i++) {
          const toY = from.y + dy * i,
            toX = from.x + dx * i
          if (toY < 0 || toY > 9 || toX < 0 || toX > 8) break
          const targetPiece = this.board[toY][toX]
          if (targetPiece) {
            if (!this._isPieceOfColor(targetPiece, myColor))
              this._addMove(from, { y: toY, x: toX }, piece, moves, false)
            break
          }
          this._addMove(from, { y: toY, x: toX }, piece, moves, capturesOnly)
        }
      }
    }
    _getRookMoves(from, piece, moves, capturesOnly) {
      this._getSlidingMoves(from, piece, moves, capturesOnly, [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ])
    }
    _getCannonMoves(from, piece, moves, capturesOnly) {
      const myColor = this._isPieceOfColor(piece, 'r') ? 'r' : 'b'
      for (const [dy, dx] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        let jumped = false
        for (let i = 1; i < 10; i++) {
          const toY = from.y + dy * i,
            toX = from.x + dx * i
          if (toY < 0 || toY > 9 || toX < 0 || toX > 8) break
          const targetPiece = this.board[toY][toX]
          if (!jumped) {
            if (targetPiece) {
              jumped = true
            } else {
              this._addMove(
                from,
                { y: toY, x: toX },
                piece,
                moves,
                capturesOnly,
              )
            }
          } else {
            if (targetPiece) {
              if (!this._isPieceOfColor(targetPiece, myColor))
                this._addMove(from, { y: toY, x: toX }, piece, moves, false)
              break
            }
          }
        }
      }
    }
    _getHorseMoves(from, piece, moves, capturesOnly) {
      const myColor = this._isPieceOfColor(piece, 'r') ? 'r' : 'b'
      const steps = [
        [-2, -1],
        [-2, 1],
        [-1, -2],
        [-1, 2],
        [1, -2],
        [1, 2],
        [2, -1],
        [2, 1],
      ]
      const blocks = [
        [-1, 0],
        [-1, 0],
        [0, -1],
        [0, 1],
        [0, -1],
        [0, 1],
        [1, 0],
        [1, 0],
      ]
      for (let i = 0; i < steps.length; i++) {
        const blockY = from.y + blocks[i][0],
          blockX = from.x + blocks[i][1]
        if (this.board[blockY] && this.board[blockY][blockX]) continue
        const toY = from.y + steps[i][0],
          toX = from.x + steps[i][1]
        if (toY >= 0 && toY < 10 && toX >= 0 && toX < 9) {
          const targetPiece = this.board[toY][toX]
          if (!targetPiece || !this._isPieceOfColor(targetPiece, myColor))
            this._addMove(from, { y: toY, x: toX }, piece, moves, capturesOnly)
        }
      }
    }
    _getElephantMoves(from, piece, moves, capturesOnly) {
      const isRed = this._isPieceOfColor(piece, 'r')
      const steps = [
        [-2, -2],
        [-2, 2],
        [2, -2],
        [2, 2],
      ]
      const blocks = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ]
      for (let i = 0; i < steps.length; i++) {
        const blockY = from.y + blocks[i][0],
          blockX = from.x + blocks[i][1]
        if (this.board[blockY] && this.board[blockY][blockX]) continue
        const toY = from.y + steps[i][0],
          toX = from.x + steps[i][1]
        if (toY >= 0 && toY < 10 && toX >= 0 && toX < 9) {
          if ((isRed && toY > 4) || (!isRed && toY < 5)) continue
          const targetPiece = this.board[toY][toX]
          if (
            !targetPiece ||
            !this._isPieceOfColor(targetPiece, isRed ? 'r' : 'b')
          )
            this._addMove(from, { y: toY, x: toX }, piece, moves, capturesOnly)
        }
      }
    }
    _getAdvisorMoves(from, piece, moves, capturesOnly) {
      const isRed = this._isPieceOfColor(piece, 'r')
      for (const [dy, dx] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ]) {
        const toY = from.y + dy,
          toX = from.x + dx
        if (this._isInPalace({ y: toY, x: toX }, isRed)) {
          const targetPiece = this.board[toY][toX]
          if (
            !targetPiece ||
            !this._isPieceOfColor(targetPiece, isRed ? 'r' : 'b')
          )
            this._addMove(from, { y: toY, x: toX }, piece, moves, capturesOnly)
        }
      }
    }
    _getKingMoves(from, piece, moves, capturesOnly) {
      const isRed = this._isPieceOfColor(piece, 'r')
      for (const [dy, dx] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const toY = from.y + dy,
          toX = from.x + dx
        if (this._isInPalace({ y: toY, x: toX }, isRed)) {
          const targetPiece = this.board[toY][toX]
          if (
            !targetPiece ||
            !this._isPieceOfColor(targetPiece, isRed ? 'r' : 'b')
          )
            this._addMove(from, { y: toY, x: toX }, piece, moves, capturesOnly)
        }
      }
      const opKingPos = this._findKing(isRed ? 'b' : 'r')
      if (opKingPos && opKingPos.x === from.x) {
        let isClear = true
        for (
          let r = Math.min(from.y, opKingPos.y) + 1;
          r < Math.max(from.y, opKingPos.y);
          r++
        ) {
          if (this.board[r][from.x]) {
            isClear = false
            break
          }
        }
        if (isClear) this._addMove(from, opKingPos, piece, moves, false)
      }
    }
    _getPawnMoves(from, piece, moves, capturesOnly) {
      const isRed = this._isPieceOfColor(piece, 'r')
      const forward = isRed ? -1 : 1
      const toY = from.y + forward
      if (toY >= 0 && toY < 10) {
        const targetPiece = this.board[toY][from.x]
        if (
          !targetPiece ||
          !this._isPieceOfColor(targetPiece, isRed ? 'r' : 'b')
        )
          this._addMove(from, { y: toY, x: from.x }, piece, moves, capturesOnly)
      }
      if ((isRed && from.y < 5) || (!isRed && from.y > 4)) {
        for (const dx of [-1, 1]) {
          const toX = from.x + dx
          if (toX >= 0 && toX < 9) {
            const targetPiece = this.board[from.y][toX]
            if (
              !targetPiece ||
              !this._isPieceOfColor(targetPiece, isRed ? 'r' : 'b')
            )
              this._addMove(
                from,
                { y: from.y, x: toX },
                piece,
                moves,
                capturesOnly,
              )
          }
        }
      }
    }
    _makeMove(move) {
      const captured = this.board[move.to.y][move.to.x]
      this.board[move.to.y][move.to.x] = move.piece
      this.board[move.from.y][move.from.x] = null
      return captured
    }
    _unmakeMove(move, captured) {
      this.board[move.from.y][move.from.x] = move.piece
      this.board[move.to.y][move.to.x] = captured
    }
    _isPieceOfColor(piece, color) {
      return (color === 'r') === piece < 'a'
    }
    _isInPalace(pos, isRed) {
      return (
        pos.x >= 3 &&
        pos.x <= 5 &&
        (isRed ? pos.y >= 7 && pos.y <= 9 : pos.y >= 0 && pos.y <= 2)
      )
    }
    _findKing(color) {
      const kingChar = color === 'r' ? 'K' : 'k'
      for (let r = 0; r < 10; r++)
        for (let c = 0; c < 9; c++)
          if (this.board[r][c] === kingChar) return { y: r, x: c }
      return null
    }
    _isKingInCheck(color) {
      const kingPos = this._findKing(color)
      if (!kingPos) return true
      const enemyColor = color === 'r' ? 'b' : 'r'
      const enemyMoves = []
      for (let r = 0; r < 10; r++)
        for (let c = 0; c < 9; c++) {
          const piece = this.board[r][c]
          if (piece && this._isPieceOfColor(piece, enemyColor))
            this._getPieceMoves({ y: r, x: c }, piece, enemyMoves, false)
        }
      for (const move of enemyMoves)
        if (move.to.y === kingPos.y && move.to.x === kingPos.x) return true
      return false
    }
    _moveLeavesKingInCheck(move, color) {
      const captured = this._makeMove(move)
      const inCheck = this._isKingInCheck(color)
      this._unmakeMove(move, captured)
      return inCheck
    }

    // --- Zobrist Hashing ---
    _random64() {
      return (
        (BigInt(Math.floor(Math.random() * 0xffffffff)) << 32n) |
        BigInt(Math.floor(Math.random() * 0xffffffff))
      )
    }

    _initializeZobrist() {
      const table = {}
      const enginePieces = Object.values(this.USER_TO_ENGINE_PIECE_MAP)
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          for (const piece of enginePieces) {
            const key = `${piece},${r},${c}` // Create a unique key for each piece at each position
            table[key] = this._random64()
          }
        }
      }
      return table
    }

    _computeZobristHash(isMaximizing) {
      let h = 0n
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          const piece = this.board[r][c]
          if (piece) {
            // This lookup is now safe because the board has been translated.
            const key = `${piece},${r},${c}`
            h ^= this.zobristTable[key]
          }
        }
      }
      if (!isMaximizing) h ^= this.zobristSide
      return h
    }
  }
  const aiEngine = new AIEngine()

  function isMoveValid(f, t, b) {
    if (f.x === t.x && f.y === t.y) return false
    const p = b[f.y][f.x],
      e = b[t.y][t.x],
      pI = PIECES[p],
      eI = e ? PIECES[e] : null
    if (eI && eI.c === pI.c) return false
    const dx = t.x - f.x,
      dy = t.y - f.y,
      adx = Math.abs(dx),
      ady = Math.abs(dy)
    switch (p.toLowerCase()) {
      case 'k':
        return (
          adx <= 1 &&
          ady <= 1 &&
          !(adx === 1 && ady === 1) &&
          isInPalace(t, pI.c)
        )
      case 'a':
        return adx === 1 && ady === 1 && isInPalace(t, pI.c)
      case 'b':
        if (adx !== 2 || ady !== 2) return false
        if ((pI.c === 'red' && t.y < 5) || (pI.c === 'black' && t.y > 4))
          return false
        return !b[f.y + dy / 2][f.x + dx / 2]
      case 'n':
        if (!((adx === 1 && ady === 2) || (adx === 2 && ady === 1)))
          return false
        return !b[f.y + (ady === 2 ? dy / 2 : 0)][
          f.x + (adx === 2 ? dx / 2 : 0)
        ]
      case 'r':
        return (dx === 0 || dy === 0) && countPiecesBetween(f, t, b) === 0
      case 'c':
        if (dx !== 0 && dy !== 0) return false
        const n = countPiecesBetween(f, t, b)
        return e ? n === 1 : n === 0
      case 'p':
        const o = pI.c === 'red' ? -1 : 1
        if (dy === o && dx === 0) return true
        return (
          ((pI.c === 'red' && f.y < 5) || (pI.c === 'black' && f.y > 4)) &&
          adx === 1 &&
          dy === 0
        )
    }
    return false
  }
  function isInPalace(c, r) {
    return (
      c.x >= 3 &&
      c.x <= 5 &&
      (r === 'red' ? c.y >= 7 && c.y <= 9 : c.y >= 0 && c.y <= 2)
    )
  }
  function countPiecesBetween(f, t, b) {
    let c = 0
    if (f.y === t.y) {
      const s = Math.sign(t.x - f.x)
      for (let x = f.x + s; x !== t.x; x += s) if (b[f.y][x]) c++
    } else if (f.x === t.x) {
      const s = Math.sign(t.y - f.y)
      for (let y = f.y + s; y !== t.y; y += s) if (b[y][f.x]) c++
    }
    return c
  }
  function findPiece(p, b) {
    for (let r = 0; r < 10; r++)
      for (let c = 0; c < 9; c++) if (b[r][c] === p) return { x: c, y: r }
    return null
  }
  function checkWinCondition() {
    if (!findPiece('K', state.board)) endGame('b')
    else if (!findPiece('k', state.board)) endGame('r')
  }
  function endGame(w) {
    if (state.isGameOver) return
    state.isGameOver = true
    state.winner = w
    stopGameTimers()
    updateStatusAndControls()
  }
  function fenToBoard(f) {
    state.board = Array(10)
      .fill(null)
      .map(() => Array(9).fill(null))
    const [p, a] = (f || DEFAULT_FEN).split(' ')
    state.turn = a === 'w' || a === 'r' ? 'r' : 'b'
    p.split('/').forEach((r, y) => {
      let x = 0
      for (const c of r)
        if (/[1-9]/.test(c)) x += parseInt(c, 10)
        else if (x < 9) {
          state.board[y][x] = c
          x++
        }
    })
  }
  function parseMoveStrings(m) {
    state.movesAsStrings = []
    if (!m) return
    for (let i = 0; i + 4 <= m.length; i += 4)
      state.movesAsStrings.push(m.substring(i, i + 4))
  }
  function notationToCoords(n) {
    return { x: COLS.indexOf(n[0]), y: 9 - parseInt(n[1], 10) }
  }
  function coordsToNotation(c) {
    return `${COLS[c.x]}${9 - c.y}`
  }
  function _executeMove(f, t) {
    const p = state.board[f.y][f.x],
      c = state.board[t.y][t.x]
    state.board[t.y][t.x] = p
    state.board[f.y][f.x] = null
    return { from: f, to: t, piece: p, captured: c }
  }
  function _unexecuteMove(m) {
    state.board[m.from.y][m.from.x] = m.piece
    state.board[m.to.y][m.to.x] = m.captured
  }
  function applyNewMove(f, t) {
    const r = _executeMove(f, t)
    state.turn = state.turn === 'r' ? 'b' : 'r'
    state.moveHistory.splice(state.currentMoveIndex + 1)
    state.movesAsStrings.splice(state.currentMoveIndex + 1)
    state.moveHistory.push(r)
    state.movesAsStrings.push(coordsToNotation(f) + coordsToNotation(t))
    state.currentMoveIndex++
    checkWinCondition()
  }
  function formatTime(s) {
    if (s < 0) s = 0
    const m = Math.floor(s / 60),
      c = s % 60
    return `${m}:${c < 10 ? '0' : ''}${c}`
  }
  function updateTimerDisplay() {
    dom.redTimer.textContent = formatTime(state.redTime)
    dom.blackTimer.textContent = formatTime(state.blackTime)
  }
  function stopGameTimers() {
    if (state.gameTimer) clearInterval(state.gameTimer)
    state.gameTimer = null
  }
  function startGameTimers() {
    stopGameTimers()
    state.gameTimer = setInterval(() => {
      if (state.isPaused || state.isGameOver) return
      state.turn === 'r' ? state.redTime-- : state.blackTime--
      if (state.redTime <= 0) endGame('b')
      if (state.blackTime <= 0) endGame('r')
      updateTimerDisplay()
    }, 1000)
  }

  function calculatePiecePower(pieceX, pieceY, board) {
    const pieceCode = board[pieceY][pieceX]
    if (!pieceCode) return 0
    const pieceInfo = PIECES[pieceCode]
    const fromPos = { x: pieceX, y: pieceY }

    let how_many_pieces_it_can_eat = 0
    let how_many_empty_positions_it_can_move_to = 0

    // Calculate standard moves and captures
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const toPos = { x: c, y: r }
        if (isMoveValid(fromPos, toPos, board)) {
          if (board[r][c]) {
            how_many_pieces_it_can_eat++
          } else {
            how_many_empty_positions_it_can_move_to++
          }
        }
      }
    }

    // Calculate "how_many_empty_positions_it_can_move_to_by_eat_if_there_has_a_piece"
    // This is interpreted as: for a cannon, how many empty squares are located behind a single screen.
    let special_cannon_moves = 0
    const isCannon = pieceCode.toLowerCase() === 'c'
    if (isCannon) {
      for (let r = 0; r < 10; r++) {
        for (let c = 0; c < 9; c++) {
          const toPos = { x: c, y: r }
          // Condition: must be on a straight line, not the current square
          if (
            (c !== fromPos.x && r !== fromPos.y) ||
            (c === fromPos.x && r === fromPos.y)
          ) {
            continue
          }
          // Condition: target position must be empty
          if (!board[r][c]) {
            // Condition: must jump exactly one piece (the "eat" rule)
            if (countPiecesBetween(fromPos, toPos, board) === 1) {
              special_cannon_moves++
            }
          }
        }
      }
    }

    // Calculate how many pieces can eat it
    let how_many_pieces_can_eat_it = 0
    const enemyColor = pieceInfo.c === 'red' ? 'black' : 'red'
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const attackerCode = board[r][c]
        if (attackerCode && PIECES[attackerCode].c === enemyColor) {
          if (isMoveValid({ x: c, y: r }, fromPos, board)) {
            how_many_pieces_can_eat_it++
          }
        }
      }
    }

    // Apply the final formula
    const moveScore = (PIECE_MOVE_POWER_SCALE[pieceCode] ?? 1) * 0.5
    const power =
      1 * how_many_pieces_it_can_eat +
      (isCannon
        ? moveScore * special_cannon_moves +
          0.1 * how_many_empty_positions_it_can_move_to
        : moveScore * how_many_empty_positions_it_can_move_to) -
      2 * how_many_pieces_can_eat_it

    return power
  }

  function powerToScale(power) {
    const scale = 1.0 + power * 0.08 // Adjust 0.02 to change sensitivity
    return Math.max(0.5, Math.min(2, scale)) // Clamp between 0.8 and 1.2
  }

  function drawFog() {
    const d = boardDimensions
    if (!d.boardWidth) return
    const f = dom.fogCtx
    f.clearRect(0, 0, d.boardWidth, d.boardHeight)
    const rRgb = (
        getComputedStyle(document.documentElement)
          .getPropertyValue('--red-piece-text')
          .match(/\d+/g) || []
      )
        .slice(0, 3)
        .join(','),
      bKgb = (
        getComputedStyle(document.documentElement)
          .getPropertyValue('--black-piece-text')
          .match(/\d+/g) || []
      )
        .slice(0, 3)
        .join(',')
    if (!rRgb || !bKgb) return
    f.globalCompositeOperation = 'lighter'
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const pC = state.board[r][c]
        if (!pC) continue
        const pI = PIECES[pC]
        let p = PIECE_FOG_POWER[pC]
        if (pC.toLowerCase() === 'p') {
          if ((pI.c === 'red' && r < 5) || (pI.c === 'black' && r > 4)) {
            p *= 2.5
          }
        }
        const cX = (c + 0.5) * d.squareSize,
          cY = (r + 0.5) * d.squareSize,
          rad = d.squareSize * 2.5,
          op = p / 45
        const cRgb = pI.c === 'red' ? rRgb : bKgb
        const g = f.createRadialGradient(cX, cY, 0, cX, cY, rad)
        g.addColorStop(0, `rgba(${cRgb},${op})`)
        g.addColorStop(1, `rgba(${cRgb},0)`)
        f.fillStyle = g
        f.fillRect(0, 0, d.boardWidth, d.boardHeight)
      }
    }
    f.globalCompositeOperation = 'source-over'
  }
  function drawBoard() {
    const d = boardDimensions
    const r = window.devicePixelRatio || 1
    dom.canvas.width = d.boardWidth * r
    dom.canvas.height = d.boardHeight * r
    dom.ctx.scale(r, r)
    dom.fogCanvas.width = d.boardWidth * r
    dom.fogCanvas.height = d.boardHeight * r
    dom.fogCtx.scale(r, r)
    dom.ctx.clearRect(0, 0, d.boardWidth, d.boardHeight)
    dom.ctx.strokeStyle = getComputedStyle(
      document.documentElement,
    ).getPropertyValue('--line-color')
    dom.ctx.lineWidth = 1.5
    for (let o = 0; o < 9; o++) {
      const t = (o + 0.5) * d.squareSize
      dom.ctx.beginPath()
      dom.ctx.moveTo(t, 0.5 * d.squareSize)
      dom.ctx.lineTo(
        t,
        o === 0 || o === 8 ? 9.5 * d.squareSize : 4.5 * d.squareSize,
      )
      if (o > 0 && o < 8) {
        dom.ctx.moveTo(t, 5.5 * d.squareSize)
        dom.ctx.lineTo(t, 9.5 * d.squareSize)
      }
      dom.ctx.stroke()
    }
    for (let o = 0; o < 10; o++) {
      const t = (o + 0.5) * d.squareSize
      dom.ctx.beginPath()
      dom.ctx.moveTo(0.5 * d.squareSize, t)
      dom.ctx.lineTo(8.5 * d.squareSize, t)
      dom.ctx.stroke()
    }
    dom.ctx.beginPath()
    dom.ctx.moveTo(3.5 * d.squareSize, 0.5 * d.squareSize)
    dom.ctx.lineTo(5.5 * d.squareSize, 2.5 * d.squareSize)
    dom.ctx.moveTo(5.5 * d.squareSize, 0.5 * d.squareSize)
    dom.ctx.lineTo(3.5 * d.squareSize, 2.5 * d.squareSize)
    dom.ctx.moveTo(3.5 * d.squareSize, 7.5 * d.squareSize)
    dom.ctx.lineTo(5.5 * d.squareSize, 9.5 * d.squareSize)
    dom.ctx.moveTo(5.5 * d.squareSize, 7.5 * d.squareSize)
    dom.ctx.lineTo(3.5 * d.squareSize, 9.5 * d.squareSize)
    dom.ctx.stroke()
  }
  function renderAll() {
    const d = boardDimensions
    dom.piecesContainer.innerHTML = ''
    dom.boardContainer
      .querySelectorAll('.last-move-marker')
      .forEach((m) => m.remove())
    for (let r = 0; r < 10; r++)
      for (let c = 0; c < 9; c++) {
        const pC = state.board[r][c]
        if (pC) {
          const pI = PIECES[pC],
            el = document.createElement('div')
          el.className = `piece ${pI.c}`
          el.textContent = pI.n
          const power = calculatePiecePower(c, r, state.board)
          const scale = powerToScale(power)
          el.style.setProperty('--power-scale', scale)
          el.style.cssText += `width:${d.pieceSize}px;height:${d.pieceSize}px;font-size:${d.pieceSize * 0.7}px;left:${(c + 0.5) * d.squareSize - d.pieceSize / 2}px;top:${(r + 0.5) * d.squareSize - d.pieceSize / 2}px;`
          el.dataset.x = c
          el.dataset.y = r
          dom.piecesContainer.appendChild(el)
        }
      }
    drawFog()
    if (
      state.currentMoveIndex > -1 &&
      state.moveHistory[state.currentMoveIndex]
    ) {
      const lM = state.moveHistory[state.currentMoveIndex],
        mS = d.squareSize * 0.9
      ;['from', 'to'].forEach((p) => {
        const m = document.createElement('div')
        m.className = 'last-move-marker'
        m.style.cssText = `width:${mS}px;height:${mS}px;left:${(lM[p].x + 0.5) * d.squareSize - mS / 2}px;top:${(lM[p].y + 0.5) * d.squareSize - mS / 2}px;`
        dom.boardContainer.appendChild(m)
      })
    }
    updateStatusAndControls()
  }
  function updateStatusAndControls() {
    let t = ''
    const e = state.turn === 'r' ? '红方' : '黑方'
    dom.replayControls.style.display = 'none'
    dom.playModeOptions.style.display = 'none'
    dom.playModeControls.style.display = 'none'
    dom.playerChangeOptions.style.display = 'none'
    if (state.isGameOver) {
      t = `游戏结束! ${state.winner === 'r' ? '红方' : '黑方'} 胜利.`
      dom.playModeControls.style.display = 'flex'
      dom.btnPauseResume.style.display = 'none'
      dom.btnChangePlayers.style.display = 'none'
      ;[dom.btnKeepExit, dom.btnDiscardExit].forEach(
        (s) => (s.disabled = false),
      )
    } else if ('replay' === state.appMode) {
      t = `打谱 | 进度 ${state.currentMoveIndex + 1}/${state.movesAsStrings.length}`
      dom.replayControls.style.display = 'flex'
      dom.btnPrev.disabled =
        null !== state.autoReplayTimer || state.currentMoveIndex < 0
      dom.btnNext.disabled =
        null !== state.autoReplayTimer ||
        state.currentMoveIndex >= state.movesAsStrings.length - 1
      dom.btnAutoReplay.textContent =
        null !== state.autoReplayTimer ? '暂停' : '自动打谱'
      dom.btnEnterPlayMode.disabled = null !== state.autoReplayTimer
    } else if ('play' === state.appMode) {
      const s = {
          'red-vs-ai': '黑方AI',
          'ai-vs-black': '红方AI',
          'ai-vs-ai': '双AI',
          player: '双人',
        },
        a =
          ('red-vs-ai' === state.playSubMode && 'b' === state.turn) ||
          ('ai-vs-black' === state.playSubMode && 'r' === state.turn) ||
          'ai-vs-ai' === state.playSubMode
      t = `对弈 (${s[state.playSubMode]}) | ${e}${a ? '(AI...)' : ''}`
      dom.playModeControls.style.display = 'flex'
      dom.btnChangePlayers.style.display = 'block'
      dom.btnPauseResume.style.display =
        'ai-vs-ai' === state.playSubMode ? 'block' : 'none'
      dom.btnPauseResume.textContent = state.isPaused ? '继续' : '暂停'
      ;[dom.btnKeepExit, dom.btnDiscardExit, dom.btnChangePlayers].forEach(
        (s) => (s.disabled = state.isPaused),
      )
    } else {
      'mode-select' === state.appMode ? (t = '选择模式') : (t = '改变模式')
      dom.playerChangeOptions.style.display =
        'change-players' === state.appMode ? 'flex' : 'none'
      dom.playModeOptions.style.display =
        'mode-select' === state.appMode ? 'flex' : 'none'
    }
    dom.statusBar.textContent = t
    updateTimerDisplay()
  }
  function onResize() {
    const c = dom.boardContainer.clientWidth
    boardDimensions = {
      squareSize: c / 9,
      pieceSize: 0.9 * (c / 9),
      boardWidth: c,
      boardHeight: 10 * (c / 9),
    }
    dom.boardContainer.style.height = `${boardDimensions.boardHeight}px`
    drawBoard()
    renderAll()
  }
  async function makeAIMove() {
    if (state.isGameOver || state.isPaused) return
    const m = await aiEngine.findBestMove(state.board, state.turn)
    if (m) {
      applyNewMove(m.from, m.to)
    } else {
      endGame(state.turn === 'r' ? 'b' : 'r')
    }
    renderAll()
    triggerNextAIMove()
  }
  function triggerNextAIMove() {
    if (state.isGameOver || state.isPaused) return
    const isAIsTurn =
      state.appMode === 'play' &&
      ((state.playSubMode === 'red-vs-ai' && state.turn === 'b') ||
        (state.playSubMode === 'ai-vs-black' && state.turn === 'r') ||
        state.playSubMode === 'ai-vs-ai')
    if (isAIsTurn) {
      updateStatusAndControls()
      setTimeout(makeAIMove, 1100)
    }
  }
  function handleBoardClick(e) {
    if (state.appMode !== 'play' || state.isGameOver || state.isPaused) return
    const isAIsTurn =
      (state.playSubMode === 'red-vs-ai' && state.turn === 'b') ||
      (state.playSubMode === 'ai-vs-black' && state.turn === 'r') ||
      state.playSubMode === 'ai-vs-ai'
    if (isAIsTurn) return
    const r = dom.canvas.getBoundingClientRect(),
      x = Math.floor((e.clientX - r.left) / boardDimensions.squareSize),
      y = Math.floor((e.clientY - r.top) / boardDimensions.squareSize)
    if (x < 0 || x > 8 || y < 0 || y > 9) return
    const pC = state.board[y][x],
      pColor = pC ? PIECES[pC].c : null,
      tColor = state.turn === 'r' ? 'red' : 'black'
    if (state.selectedPiece) {
      const f = { x: state.selectedPiece.x, y: state.selectedPiece.y },
        t = { x, y }
      state.selectedPiece.el.classList.remove('selected')
      if (isMoveValid(f, t, state.board)) {
        applyNewMove(f, t)
        renderAll()
        triggerNextAIMove()
      }
      state.selectedPiece = null
    } else if (pColor === tColor) {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      if (el && el.classList.contains('piece')) {
        el.classList.add('selected')
        state.selectedPiece = { x, y, el: el }
      }
    }
  }
  function doNextMoveReplay() {
    if (state.currentMoveIndex >= state.movesAsStrings.length - 1) return
    state.currentMoveIndex++
    const m = state.movesAsStrings[state.currentMoveIndex]
    const r = _executeMove(
      notationToCoords(m.substring(0, 2)),
      notationToCoords(m.substring(2, 4)),
    )
    state.turn = state.turn === 'r' ? 'b' : 'r'
    state.moveHistory.push(r)
    renderAll()
  }
  function doPrevMoveReplay() {
    if (state.currentMoveIndex < 0) return
    stopAutoReplay()
    _unexecuteMove(state.moveHistory.pop())
    state.currentMoveIndex--
    state.turn = state.turn === 'r' ? 'b' : 'r'
    renderAll()
  }
  function autoReplayStep() {
    doNextMoveReplay()
    if (
      state.currentMoveIndex < state.movesAsStrings.length - 1 &&
      state.autoReplayTimer
    ) {
      state.autoReplayTimer = setTimeout(autoReplayStep, 1000)
    } else {
      stopAutoReplay()
    }
  }
  function stopAutoReplay() {
    if (!state.autoReplayTimer) return
    clearTimeout(state.autoReplayTimer)
    state.autoReplayTimer = null
    updateStatusAndControls()
  }
  function toggleAutoReplay() {
    if (state.autoReplayTimer) {
      stopAutoReplay()
    } else {
      state.autoReplayTimer = setTimeout(autoReplayStep, 10)
      updateStatusAndControls()
    }
  }
  function toggleAIPause() {
    state.isPaused = !state.isPaused
    if (!state.isPaused) {
      triggerNextAIMove()
    }
    updateStatusAndControls()
  }
  function showPlayModeOptions() {
    stopAutoReplay()
    state.appMode = 'mode-select'
    updateStatusAndControls()
  }
  function enterPlayMode(s) {
    state.playModeStartIndex = state.currentMoveIndex
    state.playSubMode = s
    state.appMode = 'play'
    state.redTime = DEFAULT_TIME
    state.blackTime = DEFAULT_TIME
    startGameTimers()
    updateStatusAndControls()
    triggerNextAIMove()
  }
  function exitPlayMode(k) {
    stopGameTimers()
    state.appMode = 'replay'
    state.playSubMode = null
    state.isPaused = false
    if (!k) {
      resetToStateAtIndex(state.playModeStartIndex)
    }
    if (state.selectedPiece) {
      state.selectedPiece.el.classList.remove('selected')
      state.selectedPiece = null
    }
    state.isGameOver = false
    state.winner = null
    updateStatusAndControls()
  }
  function resetToStateAtIndex(i) {
    fenToBoard(state.initialFen)
    state.moveHistory = []
    state.currentMoveIndex = -1
    const initialTurnData = state.initialFen.split(' ')[1]
    state.turn = initialTurnData === 'w' ? 'r' : 'b'
    for (let j = 0; j <= i; j++) {
      const m = state.movesAsStrings[j]
      const r = _executeMove(
        notationToCoords(m.substring(0, 2)),
        notationToCoords(m.substring(2, 4)),
      )
      state.moveHistory.push(r)
      state.turn = state.turn === 'r' ? 'b' : 'r'
    }
    renderAll()
  }
  async function saveFile() {
    try {
      const c =
        state.initialFen === DEFAULT_FEN
          ? state.movesAsStrings.join('')
          : `${state.initialFen}\n${state.movesAsStrings.join('')}`
      await $file.write(new TextEncoder().encode(c))
      alert('保存成功!')
    } catch (e) {
      alert(`保存失败: ${e.message}`)
    }
  }
  async function loadFile() {
    try {
      dom.statusBar.textContent = '加载中...'
      const c = new TextDecoder().decode(await $file.read())
      const l = c.trim().split('\n')
      let f, m
      if (l.length === 1 && /^[a-i][0-9]/.test(l[0])) {
        f = DEFAULT_FEN
        m = l[0]
      } else {
        ;[f, m] = l
      }
      state.initialFen = f || DEFAULT_FEN
      resetToInitialState(state.initialFen, m || '')
      if (typeof $file.path === 'function') {
        document.title = `XQ - ${(await $file.path()).split(/[\\/]/).pop()}`
      }
    } catch (e) {
      dom.statusBar.textContent = `失败: ${e.message}`
      resetToInitialState()
    }
  }
  function resetToInitialState(f = state.initialFen, m = '') {
    stopAutoReplay()
    stopGameTimers()
    Object.assign(state, {
      moveHistory: [],
      currentMoveIndex: -1,
      selectedPiece: null,
      isPaused: false,
      isGameOver: false,
      winner: null,
      redTime: DEFAULT_TIME,
      blackTime: DEFAULT_TIME,
    })
    fenToBoard(f)
    parseMoveStrings(m)
  }
  function showModal(title, content, buttons) {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.onclick = (e) => {
      if (e.target === overlay) overlay.remove()
    }
    const dialog = document.createElement('div')
    dialog.className = 'modal-dialog'
    const header = document.createElement('h3')
    header.textContent = title
    const buttonContainer = document.createElement('div')
    buttonContainer.className = 'buttons'
    buttons.forEach((btnConfig) => {
      const button = document.createElement('button')
      button.textContent = btnConfig.label
      button.onclick = () => {
        btnConfig.action()
        overlay.remove()
      }
      buttonContainer.appendChild(button)
    })
    dialog.append(header, content, buttonContainer)
    overlay.appendChild(dialog)
    document.body.appendChild(overlay)
  }
  function copyMoves() {
    const input = document.createElement('input')
    input.type = 'text'
    input.value = state.movesAsStrings.join('')
    input.readOnly = true
    input.style.marginTop = '10px'
    input.onclick = () => input.select()
    const content = document.createElement('div')
    content.textContent = ''
    content.appendChild(input)
    showModal('复制', content, [{ label: '关闭', action: () => {} }])
    input.select()
  }
  function pasteMoves() {
    const input = document.createElement('input')
    input.type = 'text'
    input.style.marginTop = '10px'
    const content = document.createElement('div')
    content.textContent = ''
    content.appendChild(input)
    showModal('粘贴', content, [
      { label: '取消', action: () => {} },
      {
        label: '应用',
        action: () => {
          const text = input.value.trim()
          if (!/^[a-i][0-9]/.test(text) || text.length % 4 !== 0) {
            return alert('格式错误')
          }
          state.initialFen = DEFAULT_FEN
          resetToInitialState(DEFAULT_FEN, text)
          alert('粘贴成功')
        },
      },
    ])
  }
  function showChangePlayerOptions() {
    state.appMode = 'change-players'
    updateStatusAndControls()
  }
  function handleChangePlayer(m) {
    state.playSubMode = m
    state.appMode = 'play'
    updateStatusAndControls()
    triggerNextAIMove()
  }

  async function init() {
    window.addEventListener('resize', onResize)
    dom.boardContainer.addEventListener('click', handleBoardClick)
    dom.btnPrev.addEventListener('click', doPrevMoveReplay)
    dom.btnNext.addEventListener('click', doNextMoveReplay)
    dom.btnAutoReplay.addEventListener('click', toggleAutoReplay)
    dom.btnEnterPlayMode.addEventListener('click', showPlayModeOptions)
    dom.btnVsPlayer.addEventListener('click', () => enterPlayMode('player'))
    dom.btnRedVsAI.addEventListener('click', () => enterPlayMode('red-vs-ai'))
    dom.btnAIVsBlack.addEventListener('click', () =>
      enterPlayMode('ai-vs-black'),
    )
    dom.btnAIVsAI.addEventListener('click', () => enterPlayMode('ai-vs-ai'))
    dom.btnCancelPlayMode.addEventListener('click', () => exitPlayMode(true))
    dom.btnKeepExit.addEventListener('click', () => exitPlayMode(true))
    dom.btnDiscardExit.addEventListener('click', () => exitPlayMode(false))
    dom.btnPauseResume.addEventListener('click', toggleAIPause)
    dom.btnChangePlayers.addEventListener('click', showChangePlayerOptions)
    dom.btnCancelChange.addEventListener('click', () =>
      handleChangePlayer(state.playSubMode),
    )
    dom.playerChangeOptions
      .querySelectorAll('button[data-mode]')
      .forEach((b) =>
        b.addEventListener('click', () => handleChangePlayer(b.dataset.mode)),
      )

    try {
      if (typeof $registerMenus === 'function')
        $registerMenus(
          { id: 'save', name: '保存', execute: saveFile },
          // { id: 'reload', name: '加载', execute: loadFile },
          // {
          //   id: 'reset',
          //   name: '重新开始',
          //   execute: () => resetToInitialState(state.initialFen, ''),
          // },
          { id: 'copy_moves', name: '复制', execute: copyMoves },
          { id: 'paste_moves', name: '粘贴', execute: pasteMoves },
        )
    } catch (e) {
      console.warn(e)
    }

    await loadFile()
    onResize()
  }

  window.addEventListener('DOMContentLoaded', init)
})()
