/**
 * engine.js — Чистое ядро правил оригинальной стратегической игры «Ядро 7×7».
 *
 * Этот модуль не зависит от DOM и интерфейса. Его используют как UI,
 * так и боты с системой симуляций — единый источник правды и генератор ходов.
 * Работает как в браузере (window.YadroEngine), так и в Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YadroEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BOARD_SIZE = 7;
  const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const ROWS = ['1', '2', '3', '4', '5', '6', '7'];
  const CORE_COL = 3; // D
  const CORE_ROW = 3; // 4 (индекс 3 -> строка '4')
  const WIN_SCORE = 10;
  const DEFAULT_MAX_FULL_MOVES = 150;

  const INITIAL_WHITE = ['A1', 'A2', 'A3', 'B1', 'B2', 'C1'];
  const INITIAL_BLACK = ['G7', 'G6', 'G5', 'F7', 'F6', 'E7'];

  const DIAGONAL_DIRS = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  const ALL_EIGHT_DIRS = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];

  /**
   * Преобразует координаты (col: 0..6, row: 0..6) в строку вида 'A1'..'G7'.
   */
  function coordToStr(col, row) {
    return COLS[col] + ROWS[row];
  }

  /**
   * Преобразует строку вида 'D4' в { col, row }.
   */
  function strToCoord(str) {
    if (typeof str !== 'string' || str.length !== 2) {
      throw new Error('Некорректная координата: ' + str);
    }
    const col = COLS.indexOf(str[0].toUpperCase());
    const row = ROWS.indexOf(str[1]);
    if (col === -1 || row === -1) {
      throw new Error('Координата вне доски 7×7: ' + str);
    }
    return { col, row };
  }

  function isOnBoard(col, row) {
    return col >= 0 && col < BOARD_SIZE && row >= 0 && row < BOARD_SIZE;
  }

  function isCore(col, row) {
    return col === CORE_COL && row === CORE_ROW;
  }

  /**
   * Центральная зона 3×3: столбцы C..E (2..4), строки 3..5 (индексы 2..4).
   */
  function isCentralZone(col, row) {
    return col >= 2 && col <= 4 && row >= 2 && row <= 4;
  }

  /**
   * Цвет клетки: A1 (0,0) и G7 (6,6) — чёрные клетки; цвета чередуются.
   */
  function getSquareColor(col, row) {
    return (col + row) % 2 === 0 ? 'black' : 'white';
  }

  function getOpponent(player) {
    return player === 'white' ? 'black' : 'white';
  }

  /**
   * Создаёт пустую доску 7×7.
   */
  function createEmptyBoard() {
    const board = new Array(BOARD_SIZE);
    for (let r = 0; r < BOARD_SIZE; r++) {
      board[r] = new Array(BOARD_SIZE).fill(null);
    }
    return board;
  }

  /**
   * Создаёт начальное состояние партии согласно правилам.
   */
  function createInitialState(options) {
    const opts = options || {};
    const maxFullMoves =
      typeof opts.maxFullMoves === 'number' && opts.maxFullMoves >= 1
        ? Math.floor(opts.maxFullMoves)
        : DEFAULT_MAX_FULL_MOVES;

    const board = createEmptyBoard();

    INITIAL_WHITE.forEach(function (coord, idx) {
      const pos = strToCoord(coord);
      board[pos.row][pos.col] = {
        id: 'W' + (idx + 1),
        owner: 'white',
        colorMode: getSquareColor(pos.col, pos.row),
      };
    });

    INITIAL_BLACK.forEach(function (coord, idx) {
      const pos = strToCoord(coord);
      board[pos.row][pos.col] = {
        id: 'B' + (idx + 1),
        owner: 'black',
        colorMode: getSquareColor(pos.col, pos.row),
      };
    });

    return {
      board: board,
      currentPlayer: 'white',
      scores: { white: 6, black: 6 },
      pieceCounts: { white: 6, black: 6 },
      halfMoveCount: 0,
      fullMoveCount: 0,
      maxFullMoves: maxFullMoves,
      status: 'ongoing', // 'ongoing' | 'win' | 'draw'
      winner: null, // 'white' | 'black' | null
      winReason: null, // 'points' | 'elimination' | 'no_moves' | 'move_limit' | null
      lastMove: null,
      metrics: {
        captures: { white: 0, black: 0 },
        d4HoldTicks: { white: 0, black: 0 },
      },
    };
  }

  /**
   * Глубокое клонирование состояния игры (для отмены хода, симуляций и Minimax).
   */
  function cloneState(state) {
    const board = new Array(BOARD_SIZE);
    for (let r = 0; r < BOARD_SIZE; r++) {
      const srcRow = state.board[r];
      const dstRow = new Array(BOARD_SIZE);
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = srcRow[c];
        dstRow[c] = p
          ? { id: p.id, owner: p.owner, colorMode: p.colorMode }
          : null;
      }
      board[r] = dstRow;
    }

    return {
      board: board,
      currentPlayer: state.currentPlayer,
      scores: { white: state.scores.white, black: state.scores.black },
      pieceCounts: {
        white: state.pieceCounts.white,
        black: state.pieceCounts.black,
      },
      halfMoveCount: state.halfMoveCount,
      fullMoveCount: state.fullMoveCount,
      maxFullMoves: state.maxFullMoves,
      status: state.status,
      winner: state.winner,
      winReason: state.winReason,
      lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
      metrics: {
        captures: {
          white: state.metrics.captures.white,
          black: state.metrics.captures.black,
        },
        d4HoldTicks: {
          white: state.metrics.d4HoldTicks.white,
          black: state.metrics.d4HoldTicks.black,
        },
      },
    };
  }

  /**
   * Вычисляет две боковые клетки для диагонального шага (from -> to).
   * Например, A1 (0,0) -> B2 (1,1) даёт A2 (0,1) и B1 (1,0).
   */
  function getLateralSquares(fromCol, fromRow, toCol, toRow) {
    const dc = toCol - fromCol;
    const dr = toRow - fromRow;
    if (Math.abs(dc) !== 1 || Math.abs(dr) !== 1) {
      return [];
    }
    return [
      { col: fromCol, row: toRow },
      { col: toCol, row: fromRow },
    ];
  }

  /**
   * Собирает информацию о боковых захватах для диагонального хода.
   */
  function collectLateralCaptures(board, owner, fromCol, fromRow, toCol, toRow) {
    const opponent = getOpponent(owner);
    const lateralSquares = getLateralSquares(fromCol, fromRow, toCol, toRow);
    const lateralCaptures = [];
    for (let i = 0; i < lateralSquares.length; i++) {
      const sq = lateralSquares[i];
      const occupant = board[sq.row][sq.col];
      if (occupant && occupant.owner === opponent) {
        lateralCaptures.push({ col: sq.col, row: sq.row, pieceId: occupant.id });
      }
    }
    return {
      lateralSquares: lateralSquares,
      lateralCaptures: lateralCaptures,
    };
  }

  /**
   * Генерирует все законные ходы конкретной фигуры на (col, row).
   * Реализует:
   * 1) Особые правила выхода из Ядра D4 (8 направлений, только пустые клетки, смена режима).
   * 2) Особые правила входа на D4 из зоны 3×3 (независимо от цвета, с захватом врага на D4).
   * 3) Обычное диагональное движение по клеткам своего цветового режима.
   * 4) Боковой захват для всех диагональных перемещений (обычных, вход на D4, выход из D4).
   */
  function getLegalMovesForPiece(state, col, row) {
    if (state.status !== 'ongoing' || !isOnBoard(col, row)) {
      return [];
    }
    const piece = state.board[row][col];
    if (!piece) {
      return [];
    }

    const owner = piece.owner;
    const opponent = getOpponent(owner);
    const moves = [];

    // Случай 1: Фигура находится на Ядре D4 — применяются только правила выхода из D4.
    if (isCore(col, row)) {
      for (let i = 0; i < ALL_EIGHT_DIRS.length; i++) {
        const dc = ALL_EIGHT_DIRS[i][0];
        const dr = ALL_EIGHT_DIRS[i][1];
        const nc = col + dc;
        const nr = row + dr;

        // Выход с D4 запрещён на занятые клетки (ни на свои, ни на вражеские).
        if (state.board[nr][nc] !== null) {
          continue;
        }

        const isDiagonal = dc !== 0 && dr !== 0;
        const lateral = isDiagonal
          ? collectLateralCaptures(state.board, owner, col, row, nc, nr)
          : { lateralSquares: [], lateralCaptures: [] };

        moves.push({
          from: { col: col, row: row },
          to: { col: nc, row: nr },
          pieceId: piece.id,
          owner: owner,
          moveType: 'd4_exit',
          isDiagonal: isDiagonal,
          d4Capture: false,
          lateralSquares: lateral.lateralSquares,
          lateralCaptures: lateral.lateralCaptures,
          newColorMode: getSquareColor(nc, nr),
        });
      }
      return moves;
    }

    // Случай 2: Обычное диагональное движение (клетка назначения != D4).
    for (let i = 0; i < DIAGONAL_DIRS.length; i++) {
      const dc = DIAGONAL_DIRS[i][0];
      const dr = DIAGONAL_DIRS[i][1];
      const nc = col + dc;
      const nr = row + dr;

      if (!isOnBoard(nc, nr)) {
        continue;
      }

      // Вход на D4 обрабатывается отдельным правилом ниже, чтобы не дублировать ходы
      // и корректно разрешить вход с захватом вражеской фигуры на D4.
      if (isCore(nc, nr)) {
        continue;
      }

      // Нельзя занять клетку ни со своей, ни с вражеской фигурой обычным способом.
      if (state.board[nr][nc] !== null) {
        continue;
      }

      // Клетка должна соответствовать цветовому режиму движения фигуры.
      if (getSquareColor(nc, nr) !== piece.colorMode) {
        continue;
      }

      const lateral = collectLateralCaptures(state.board, owner, col, row, nc, nr);

      moves.push({
        from: { col: col, row: row },
        to: { col: nc, row: nr },
        pieceId: piece.id,
        owner: owner,
        moveType: 'normal',
        isDiagonal: true,
        d4Capture: false,
        lateralSquares: lateral.lateralSquares,
        lateralCaptures: lateral.lateralCaptures,
        newColorMode: piece.colorMode,
      });
    }

    // Случай 3: Вход на Ядро D4 из любой другой клетки центральной зоны 3×3.
    if (isCentralZone(col, row)) {
      const coreOccupant = state.board[CORE_ROW][CORE_COL];
      // Нельзя войти на D4, если там стоит своя фигура.
      if (!coreOccupant || coreOccupant.owner === opponent) {
        const dc = CORE_COL - col;
        const dr = CORE_ROW - row;
        const isDiagonal = dc !== 0 && dr !== 0;
        const d4Capture = Boolean(coreOccupant && coreOccupant.owner === opponent);

        // При диагональном входе на D4 (из углов C3, E3, C5, E5) действует боковой захват.
        // При входе по прямой (D3, C4, E4, D5) бокового захвата нет.
        const lateral = isDiagonal
          ? collectLateralCaptures(state.board, owner, col, row, CORE_COL, CORE_ROW)
          : { lateralSquares: [], lateralCaptures: [] };

        moves.push({
          from: { col: col, row: row },
          to: { col: CORE_COL, row: CORE_ROW },
          pieceId: piece.id,
          owner: owner,
          moveType: 'd4_entry',
          isDiagonal: isDiagonal,
          d4Capture: d4Capture,
          lateralSquares: lateral.lateralSquares,
          lateralCaptures: lateral.lateralCaptures,
          newColorMode: piece.colorMode,
        });
      }
    }

    return moves;
  }

  /**
   * Единый генератор всех законных ходов игрока (по умолчанию текущего игрока).
   */
  function getLegalMoves(state, player) {
    if (state.status !== 'ongoing') {
      return [];
    }
    const targetPlayer = player || state.currentPlayer;
    const allMoves = [];

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const piece = state.board[r][c];
        if (piece && piece.owner === targetPlayer) {
          const pieceMoves = getLegalMovesForPiece(state, c, r);
          for (let i = 0; i < pieceMoves.length; i++) {
            allMoves.push(pieceMoves[i]);
          }
        }
      }
    }

    return allMoves;
  }

  /**
   * Быстрая проверка наличия хотя бы одного законного хода у игрока.
   */
  function hasAnyLegalMove(state, player) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const piece = state.board[r][c];
        if (piece && piece.owner === player) {
          if (getLegalMovesForPiece(state, c, r).length > 0) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Проверяет, соответствует ли предложенный ход списку законных ходов.
   */
  function findMatchingLegalMove(state, move) {
    if (!move || !move.from || !move.to) {
      return null;
    }
    const piece = isOnBoard(move.from.col, move.from.row)
      ? state.board[move.from.row][move.from.col]
      : null;
    if (!piece || piece.owner !== state.currentPlayer) {
      return null;
    }
    const pieceMoves = getLegalMovesForPiece(state, move.from.col, move.from.row);
    for (let i = 0; i < pieceMoves.length; i++) {
      const m = pieceMoves[i];
      if (m.to.col === move.to.col && m.to.row === move.to.row) {
        return m;
      }
    }
    return null;
  }

  /**
   * Применяет ход к состоянию и возвращает НОВОЕ состояние (без мутации исходного).
   * Проверяет легальность хода, захваты (D4 + боковые), очки, условия победы,
   * лимит полных ходов и бонус за удержание D4 при возврате очереди к владельцу.
   */
  function applyMove(state, move, options) {
    const opts = options || {};
    const shouldValidate = opts.validate !== false;

    if (state.status !== 'ongoing') {
      throw new Error('Нельзя выполнить ход: партия уже завершена.');
    }

    let resolvedMove = move;
    if (shouldValidate) {
      resolvedMove = findMatchingLegalMove(state, move);
      if (!resolvedMove) {
        throw new Error(
          'Незаконный ход: ' +
            (move && move.from ? coordToStr(move.from.col, move.from.row) : '?') +
            ' -> ' +
            (move && move.to ? coordToStr(move.to.col, move.to.row) : '?')
        );
      }
    }

    const next = cloneState(state);
    const player = next.currentPlayer;
    const opponent = getOpponent(player);
    const from = resolvedMove.from;
    const to = resolvedMove.to;

    const movingPiece = next.board[from.row][from.col];
    next.board[from.row][from.col] = null;

    const capturedPieces = [];

    // 1. Захват фигуры противника на Ядре D4 при входе.
    if (isCore(to.col, to.row) && next.board[CORE_ROW][CORE_COL] !== null) {
      const victim = next.board[CORE_ROW][CORE_COL];
      capturedPieces.push({
        col: CORE_COL,
        row: CORE_ROW,
        pieceId: victim.id,
        reason: 'd4_entry',
      });
      next.board[CORE_ROW][CORE_COL] = null;
    }

    // Перемещаем фигуру на целевую клетку.
    if (resolvedMove.moveType === 'd4_exit') {
      movingPiece.colorMode = getSquareColor(to.col, to.row);
    }
    next.board[to.row][to.col] = movingPiece;

    // 2. Боковой захват при любом диагональном перемещении.
    if (resolvedMove.isDiagonal) {
      const lateralSquares = getLateralSquares(from.col, from.row, to.col, to.row);
      for (let i = 0; i < lateralSquares.length; i++) {
        const sq = lateralSquares[i];
        const occupant = next.board[sq.row][sq.col];
        if (occupant && occupant.owner === opponent) {
          capturedPieces.push({
            col: sq.col,
            row: sq.row,
            pieceId: occupant.id,
            reason: 'lateral',
          });
          next.board[sq.row][sq.col] = null;
        }
      }
    }

    // 3. Начисление/списание очков за захваты.
    const capCount = capturedPieces.length;
    if (capCount > 0) {
      next.scores[player] += capCount;
      next.scores[opponent] -= capCount;
      next.pieceCounts[opponent] -= capCount;
      next.metrics.captures[player] += capCount;
    }

    // 4. Обновление счётчика ходов.
    next.halfMoveCount += 1;
    next.fullMoveCount = Math.floor(next.halfMoveCount / 2);

    const moveRecord = {
      halfMoveNumber: next.halfMoveCount,
      fullMoveNumber: Math.ceil(next.halfMoveCount / 2),
      player: player,
      pieceId: movingPiece.id,
      from: { col: from.col, row: from.row },
      to: { col: to.col, row: to.row },
      fromStr: coordToStr(from.col, from.row),
      toStr: coordToStr(to.col, to.row),
      moveType: resolvedMove.moveType,
      isDiagonal: resolvedMove.isDiagonal,
      capturedPieces: capturedPieces,
      d4HoldBonusFor: null,
      scoresAfter: null,
    };

    // 5. Проверка условий победы текущего игрока сразу после его хода.
    if (next.scores[player] >= WIN_SCORE) {
      next.status = 'win';
      next.winner = player;
      next.winReason = 'points';
      moveRecord.scoresAfter = { white: next.scores.white, black: next.scores.black };
      next.lastMove = moveRecord;
      return next;
    }

    if (next.pieceCounts[opponent] <= 0) {
      next.status = 'win';
      next.winner = player;
      next.winReason = 'elimination';
      moveRecord.scoresAfter = { white: next.scores.white, black: next.scores.black };
      next.lastMove = moveRecord;
      return next;
    }

    if (!hasAnyLegalMove(next, opponent)) {
      next.status = 'win';
      next.winner = player;
      next.winReason = 'no_moves';
      moveRecord.scoresAfter = { white: next.scores.white, black: next.scores.black };
      next.lastMove = moveRecord;
      return next;
    }

    // 6. Проверка завершения по лимиту полных ходов (после завершения хода чёрных):
    // побеждает игрок с большим счётом; при равенстве — владелец фигуры на Ядре D4; иначе ничья.
    if (next.halfMoveCount % 2 === 0 && next.fullMoveCount >= next.maxFullMoves) {
      if (next.scores.white > next.scores.black) {
        next.status = 'win';
        next.winner = 'white';
        next.winReason = 'move_limit_points';
      } else if (next.scores.black > next.scores.white) {
        next.status = 'win';
        next.winner = 'black';
        next.winReason = 'move_limit_points';
      } else {
        const coreAtLimit = next.board[CORE_ROW][CORE_COL];
        if (coreAtLimit) {
          next.status = 'win';
          next.winner = coreAtLimit.owner;
          next.winReason = 'move_limit_core';
        } else {
          next.status = 'draw';
          next.winner = null;
          next.winReason = 'move_limit';
        }
      }
      moveRecord.scoresAfter = { white: next.scores.white, black: next.scores.black };
      next.lastMove = moveRecord;
      return next;
    }

    // 7. Передача очереди хода сопернику.
    next.currentPlayer = opponent;

    // 8. Бонус за удержание Ядра D4:
    // Если фигура игрока (к которому сейчас перешла очередь хода) всё ещё стоит на D4,
    // значит она продержалась весь цикл с его прошлого хода — начисляется +1 очко.
    const corePiece = next.board[CORE_ROW][CORE_COL];
    if (corePiece && corePiece.owner === opponent) {
      next.scores[opponent] += 1;
      next.metrics.d4HoldTicks[opponent] += 1;
      moveRecord.d4HoldBonusFor = opponent;

      if (next.scores[opponent] >= WIN_SCORE) {
        next.status = 'win';
        next.winner = opponent;
        next.winReason = 'points';
      }
    }

    moveRecord.scoresAfter = { white: next.scores.white, black: next.scores.black };
    next.lastMove = moveRecord;
    return next;
  }

  /**
   * Вспомогательная функция для тестов: создаёт чистое состояние из произвольной расстановки.
   */
  function createCustomState(config) {
    const cfg = config || {};
    const board = createEmptyBoard();
    let whiteCount = 0;
    let blackCount = 0;

    (cfg.pieces || []).forEach(function (item, idx) {
      const pos = typeof item.pos === 'string' ? strToCoord(item.pos) : item.pos;
      const colorMode = item.colorMode || getSquareColor(pos.col, pos.row);
      const id =
        item.id ||
        (item.owner === 'white' ? 'W' + (whiteCount + 1) : 'B' + (blackCount + 1)) +
          '_' +
          idx;
      board[pos.row][pos.col] = {
        id: id,
        owner: item.owner,
        colorMode: colorMode,
      };
      if (item.owner === 'white') whiteCount++;
      else blackCount++;
    });

    return {
      board: board,
      currentPlayer: cfg.currentPlayer || 'white',
      scores: {
        white: cfg.whiteScore !== undefined ? cfg.whiteScore : 6,
        black: cfg.blackScore !== undefined ? cfg.blackScore : 6,
      },
      pieceCounts: { white: whiteCount, black: blackCount },
      halfMoveCount: cfg.halfMoveCount || 0,
      fullMoveCount: Math.floor((cfg.halfMoveCount || 0) / 2),
      maxFullMoves: cfg.maxFullMoves || DEFAULT_MAX_FULL_MOVES,
      status: 'ongoing',
      winner: null,
      winReason: null,
      lastMove: null,
      metrics: {
        captures: { white: 0, black: 0 },
        d4HoldTicks: { white: 0, black: 0 },
      },
    };
  }

  return {
    BOARD_SIZE: BOARD_SIZE,
    COLS: COLS,
    ROWS: ROWS,
    CORE_COL: CORE_COL,
    CORE_ROW: CORE_ROW,
    WIN_SCORE: WIN_SCORE,
    DEFAULT_MAX_FULL_MOVES: DEFAULT_MAX_FULL_MOVES,
    INITIAL_WHITE: INITIAL_WHITE,
    INITIAL_BLACK: INITIAL_BLACK,
    coordToStr: coordToStr,
    strToCoord: strToCoord,
    isOnBoard: isOnBoard,
    isCore: isCore,
    isCentralZone: isCentralZone,
    getSquareColor: getSquareColor,
    getOpponent: getOpponent,
    createEmptyBoard: createEmptyBoard,
    createInitialState: createInitialState,
    createCustomState: createCustomState,
    cloneState: cloneState,
    getLateralSquares: getLateralSquares,
    getLegalMovesForPiece: getLegalMovesForPiece,
    getLegalMoves: getLegalMoves,
    hasAnyLegalMove: hasAnyLegalMove,
    findMatchingLegalMove: findMatchingLegalMove,
    applyMove: applyMove,
  };
});
