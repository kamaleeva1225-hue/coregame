/**
 * bots.js — ИИ ботов для игры «Ядро 7×7».
 *
 * Реализует:
 * - 5 уникальных стратегий (Агрессор, Защитник, Стратег, Захватчик Ядра, Хитрец)
 * - 3 уровня сложности (Лёгкий, Средний, Сложный)
 * - Minimax с Alpha-Beta отсечением, итеративным углублением и сортировкой ходов
 * - Использует исключительно единый движок YadroEngine.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.YadroBots = factory(root.YadroEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (Engine) {
  'use strict';

  const BOT_STRATEGIES = [
    {
      id: 'aggressor',
      name: 'Агрессор',
      shortDesc: 'Охотится за захватами и двойными боковыми атаками, готов рисковать ради очков.',
    },
    {
      id: 'defender',
      name: 'Защитник',
      shortDesc: 'Бережёт фигуры, прикрывает подступы к D4 и избегает опасных позиций.',
    },
    {
      id: 'strategist',
      name: 'Стратег',
      shortDesc: 'Балансирует мобильность, контроль центра 3×3, цветовые режимы и ответы врага.',
    },
    {
      id: 'core_invader',
      name: 'Захватчик Ядра',
      shortDesc: 'Стремится занять и удержать Ядро D4 ради очков, оценивая угрозу перехвата.',
    },
    {
      id: 'trickster',
      name: 'Хитрец',
      shortDesc: 'Создаёт тактические вилки, заманивает врага и сковывает его подвижность.',
    },
  ];

  const DIFFICULTIES = [
    { id: 'easy', name: 'Лёгкий', maxDepth: 1, nodeBudget: 200, noise: 38 },
    { id: 'medium', name: 'Средний', maxDepth: 3, nodeBudget: 3200, noise: 6 },
    { id: 'hard', name: 'Сложный', maxDepth: 4, nodeBudget: 11000, noise: 0 },
  ];

  const STRATEGY_WEIGHTS = {
    aggressor: {
      scoreDiff: 245,
      nearWinBonus: 260,
      pieceDiff: 175,
      coreHoldSafe: 190,
      coreHoldContested: 70,
      oppCorePenalty: -190,
      centralZone: 24,
      coreProximity: 12,
      mobility: 10,
      colorDiversity: 15,
      myThreatPenalty: -38,
      oppThreatBonus: 105,
      myDoubleThreatBonus: 185,
      oppDoubleThreatPenalty: -50,
      coreGuardBonus: 20,
      trapBaitBonus: 25,
    },
    defender: {
      scoreDiff: 175,
      nearWinBonus: 210,
      pieceDiff: 225,
      coreHoldSafe: 210,
      coreHoldContested: 15,
      oppCorePenalty: -230,
      centralZone: 32,
      coreProximity: 10,
      mobility: 18,
      colorDiversity: 28,
      myThreatPenalty: -215,
      oppThreatBonus: 55,
      myDoubleThreatBonus: 85,
      oppDoubleThreatPenalty: -260,
      coreGuardBonus: 85,
      trapBaitBonus: 10,
    },
    strategist: {
      scoreDiff: 205,
      nearWinBonus: 240,
      pieceDiff: 200,
      coreHoldSafe: 245,
      coreHoldContested: 55,
      oppCorePenalty: -245,
      centralZone: 46,
      coreProximity: 16,
      mobility: 24,
      colorDiversity: 48,
      myThreatPenalty: -115,
      oppThreatBonus: 78,
      myDoubleThreatBonus: 125,
      oppDoubleThreatPenalty: -135,
      coreGuardBonus: 52,
      trapBaitBonus: 35,
    },
    core_invader: {
      scoreDiff: 195,
      nearWinBonus: 280,
      pieceDiff: 165,
      coreHoldSafe: 390,
      coreHoldContested: 135,
      oppCorePenalty: -350,
      centralZone: 62,
      coreProximity: 28,
      mobility: 14,
      colorDiversity: 22,
      myThreatPenalty: -85,
      oppThreatBonus: 60,
      myDoubleThreatBonus: 95,
      oppDoubleThreatPenalty: -95,
      coreGuardBonus: 90,
      trapBaitBonus: 15,
    },
    trickster: {
      scoreDiff: 165,
      nearWinBonus: 230,
      pieceDiff: 170,
      coreHoldSafe: 205,
      coreHoldContested: 65,
      oppCorePenalty: -210,
      centralZone: 38,
      coreProximity: 15,
      mobility: 30,
      colorDiversity: 42,
      myThreatPenalty: -90,
      oppThreatBonus: 115,
      myDoubleThreatBonus: 170,
      oppDoubleThreatPenalty: -105,
      coreGuardBonus: 45,
      trapBaitBonus: 110,
    },
  };

  function getStrategyInfo(strategyId) {
    for (let i = 0; i < BOT_STRATEGIES.length; i++) {
      if (BOT_STRATEGIES[i].id === strategyId) return BOT_STRATEGIES[i];
    }
    return BOT_STRATEGIES[2]; // strategist fallback
  }

  function getDifficultyInfo(difficultyId) {
    for (let i = 0; i < DIFFICULTIES.length; i++) {
      if (DIFFICULTIES[i].id === difficultyId) return DIFFICULTIES[i];
    }
    return DIFFICULTIES[1]; // medium fallback
  }

  /**
   * Подсчёт угроз по списку ходов: какие фигуры соперника под боем,
   * есть ли двойной/тройной захват и атака на D4.
   */
  function analyzeThreatMoves(moves) {
    const threatenedCoords = {};
    let uniqueThreatened = 0;
    let maxSingleCapture = 0;
    let doubleCaptureMoves = 0;
    let canCaptureCore = false;

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      let capThisMove = m.lateralCaptures.length + (m.d4Capture ? 1 : 0);
      if (m.d4Capture) {
        canCaptureCore = true;
        const coreKey = Engine.CORE_COL + ',' + Engine.CORE_ROW;
        if (!threatenedCoords[coreKey]) {
          threatenedCoords[coreKey] = true;
          uniqueThreatened++;
        }
      }
      for (let j = 0; j < m.lateralCaptures.length; j++) {
        const c = m.lateralCaptures[j];
        const key = c.col + ',' + c.row;
        if (!threatenedCoords[key]) {
          threatenedCoords[key] = true;
          uniqueThreatened++;
        }
      }
      if (capThisMove > maxSingleCapture) {
        maxSingleCapture = capThisMove;
      }
      if (capThisMove >= 2) {
        doubleCaptureMoves++;
      }
    }

    return {
      uniqueThreatened: uniqueThreatened,
      maxSingleCapture: maxSingleCapture,
      doubleCaptureMoves: doubleCaptureMoves,
      canCaptureCore: canCaptureCore,
    };
  }

  /**
   * Оценочная функция позиции с точки зрения игрока `perspective` ('white' | 'black').
   */
  function evaluateState(state, perspective, strategyId, plyFromRoot) {
    const opp = Engine.getOpponent(perspective);

    // Терминальные состояния
    if (state.status === 'win') {
      if (state.winner === perspective) {
        return 100000 - plyFromRoot * 50;
      }
      return -100000 + plyFromRoot * 50;
    }
    if (state.status === 'draw') {
      // Если бот ведёт в счёте, ничья нежелательна; если проигрывает — приемлема.
      const diff = state.scores[perspective] - state.scores[opp];
      return -diff * 30;
    }

    const w = STRATEGY_WEIGHTS[strategyId] || STRATEGY_WEIGHTS.strategist;

    const myScore = state.scores[perspective];
    const oppScore = state.scores[opp];
    const scoreDiff = myScore - oppScore;
    const pieceDiff = state.pieceCounts[perspective] - state.pieceCounts[opp];

    let val = scoreDiff * w.scoreDiff + pieceDiff * w.pieceDiff;

    // Бонус за приближение к победному порогу 10 очков
    if (myScore >= 8) {
      val += (myScore - 7) * w.nearWinBonus;
    }
    if (oppScore >= 8) {
      val -= (oppScore - 7) * w.nearWinBonus;
    }

    // Анализ доски: центр, близость к D4, цветовые режимы
    let myCentral = 0;
    let oppCentral = 0;
    let myProximity = 0;
    let oppProximity = 0;
    let myWhiteMode = 0;
    let myBlackMode = 0;
    let oppWhiteMode = 0;
    let oppBlackMode = 0;

    for (let r = 0; r < Engine.BOARD_SIZE; r++) {
      for (let c = 0; c < Engine.BOARD_SIZE; c++) {
        const p = state.board[r][c];
        if (!p) continue;

        const distToCore = Math.max(
          Math.abs(c - Engine.CORE_COL),
          Math.abs(r - Engine.CORE_ROW)
        );
        const prox = 3 - distToCore; // от 0 (край) до 3 (на D4)
        const inZone = Engine.isCentralZone(c, r) && !Engine.isCore(c, r);

        if (p.owner === perspective) {
          myProximity += prox;
          if (inZone) myCentral++;
          if (p.colorMode === 'white') myWhiteMode++;
          else myBlackMode++;
        } else {
          oppProximity += prox;
          if (inZone) oppCentral++;
          if (p.colorMode === 'white') oppWhiteMode++;
          else oppBlackMode++;
        }
      }
    }

    val += (myCentral - oppCentral) * w.centralZone;
    val += (myProximity - oppProximity) * w.coreProximity;

    // Разнообразие цветовых режимов (наличие фигур и на белых, и на чёрных диагоналях)
    const myDiversity = myWhiteMode > 0 && myBlackMode > 0 ? 1 : 0;
    const oppDiversity = oppWhiteMode > 0 && oppBlackMode > 0 ? 1 : 0;
    val += (myDiversity - oppDiversity) * w.colorDiversity;

    // Тактические угрозы и мобильность для обоих игроков
    const myMoves = Engine.getLegalMoves(state, perspective);
    const oppMoves = Engine.getLegalMoves(state, opp);

    const myThreats = analyzeThreatMoves(myMoves);
    const oppThreats = analyzeThreatMoves(oppMoves);

    val += (myMoves.length - oppMoves.length) * w.mobility;

    // Контроль Ядра D4
    const corePiece = state.board[Engine.CORE_ROW][Engine.CORE_COL];
    if (corePiece) {
      if (corePiece.owner === perspective) {
        // Безопасно ли удержание D4 от немедленного перехвата?
        val += oppThreats.canCaptureCore ? w.coreHoldContested : w.coreHoldSafe;
        // Прикрытие Ядра: если враг заберёт D4, есть ли у нас ответный вход в 3×3?
        if (myCentral >= 1) {
          val += w.coreGuardBonus;
        }
      } else {
        val += w.oppCorePenalty;
        if (myThreats.canCaptureCore) {
          val += Math.abs(w.oppCorePenalty) * 0.45;
        }
      }
    } else {
      // Пустое Ядро: бонус за контроль подступов
      val += myCentral * (w.coreGuardBonus * 0.45);
      val -= oppCentral * (w.coreGuardBonus * 0.35);
    }

    // Угрозы захватов
    val += myThreats.uniqueThreatened * w.oppThreatBonus;
    val += oppThreats.uniqueThreatened * w.myThreatPenalty;
    val += myThreats.doubleCaptureMoves * w.myDoubleThreatBonus;
    val += oppThreats.doubleCaptureMoves * w.oppDoubleThreatPenalty;

    // Специфика Хитреца: заманивание и сковывание подвижности
    if (w.trapBaitBonus > 0) {
      if (oppMoves.length <= 3) {
        val += (4 - oppMoves.length) * w.trapBaitBonus;
      }
      if (myThreats.uniqueThreatened >= 2) {
        val += w.trapBaitBonus * 0.8;
      }
      // Ловушка вокруг Ядра: если враг на D4, а у нас >= 2 фигур в зоне 3×3
      if (corePiece && corePiece.owner === opp && myCentral >= 2) {
        val += w.trapBaitBonus;
      }
    }

    return val;
  }

  /**
   * Быстрая эвристическая оценка хода для сортировки (ускоряет Alpha-Beta отсечение).
   */
  function scoreMoveForOrdering(move, strategyId, prevBestMove) {
    if (
      prevBestMove &&
      move.from.col === prevBestMove.from.col &&
      move.from.row === prevBestMove.from.row &&
      move.to.col === prevBestMove.to.col &&
      move.to.row === prevBestMove.to.row
    ) {
      return 100000;
    }

    let score = 0;
    const capCount = move.lateralCaptures.length + (move.d4Capture ? 1 : 0);
    score += capCount * 500;
    if (move.moveType === 'd4_entry') {
      score += strategyId === 'core_invader' ? 420 : 250;
    }
    if (Engine.isCentralZone(move.to.col, move.to.row)) {
      score += 60;
    }
    if (move.moveType === 'd4_exit' && !move.isDiagonal) {
      // Смена цветового режима может быть полезна для Стратега и Хитреца
      score += strategyId === 'trickster' || strategyId === 'strategist' ? 40 : 10;
    }
    return score;
  }

  function orderMoves(moves, strategyId, prevBestMove) {
    const scored = moves.map(function (m) {
      return {
        move: m,
        orderScore: scoreMoveForOrdering(m, strategyId, prevBestMove),
      };
    });
    scored.sort(function (a, b) {
      return b.orderScore - a.orderScore;
    });
    return scored.map(function (item) {
      return item.move;
    });
  }

  /**
   * Minimax с Alpha-Beta отсечением и ограничением по бюджету узлов.
   */
  function alphaBeta(
    state,
    depth,
    alpha,
    beta,
    maximizingPlayer,
    rootPlayer,
    strategyId,
    ply,
    searchCtx
  ) {
    searchCtx.nodes++;
    if (searchCtx.nodes >= searchCtx.nodeBudget) {
      searchCtx.aborted = true;
      return 0;
    }

    if (depth === 0 || state.status !== 'ongoing') {
      return evaluateState(state, rootPlayer, strategyId, ply);
    }

    const moves = orderMoves(
      Engine.getLegalMoves(state, state.currentPlayer),
      strategyId,
      null
    );

    if (moves.length === 0) {
      return evaluateState(state, rootPlayer, strategyId, ply);
    }

    if (maximizingPlayer) {
      let best = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        const nextState = Engine.applyMove(state, moves[i], { validate: false });
        const score = alphaBeta(
          nextState,
          depth - 1,
          alpha,
          beta,
          nextState.currentPlayer === rootPlayer,
          rootPlayer,
          strategyId,
          ply + 1,
          searchCtx
        );
        if (searchCtx.aborted) return best;
        if (score > best) best = score;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < moves.length; i++) {
        const nextState = Engine.applyMove(state, moves[i], { validate: false });
        const score = alphaBeta(
          nextState,
          depth - 1,
          alpha,
          beta,
          nextState.currentPlayer === rootPlayer,
          rootPlayer,
          strategyId,
          ply + 1,
          searchCtx
        );
        if (searchCtx.aborted) return best;
        if (score < best) best = score;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  /**
   * Создаёт компактный ключ позиции для предотвращения бесконечных повторений ботами.
   */
  function getPositionSignature(state) {
    let s = state.currentPlayer[0] + '|';
    for (let r = 0; r < Engine.BOARD_SIZE; r++) {
      for (let c = 0; c < Engine.BOARD_SIZE; c++) {
        const p = state.board[r][c];
        if (p) {
          s += p.owner[0] + p.colorMode[0] + c + r;
        }
      }
    }
    return s;
  }

  /**
   * Выбирает лучший законный ход для указанного бота и сложности.
   */
  function chooseMove(state, strategyId, difficultyId, options) {
    if (state.status !== 'ongoing') {
      return null;
    }

    const rootPlayer = state.currentPlayer;
    const legalMoves = Engine.getLegalMoves(state, rootPlayer);
    if (legalMoves.length === 0) {
      return null;
    }
    if (legalMoves.length === 1) {
      return legalMoves[0];
    }

    const diff = getDifficultyInfo(difficultyId);
    const opts = options || {};
    const recentSignatures = opts.recentSignatures || null;

    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    // Итеративное углубление от 1 до maxDepth
    const searchCtx = {
      nodes: 0,
      nodeBudget: diff.nodeBudget,
      aborted: false,
    };

    for (let depth = 1; depth <= diff.maxDepth; depth++) {
      const ordered = orderMoves(legalMoves, strategyId, bestMove);
      let iterBestMove = ordered[0];
      let iterBestScore = -Infinity;
      const scoredMoves = [];

      for (let i = 0; i < ordered.length; i++) {
        const move = ordered[i];
        const nextState = Engine.applyMove(state, move, { validate: false });

        let score = alphaBeta(
          nextState,
          depth - 1,
          -Infinity,
          Infinity,
          nextState.currentPlayer === rootPlayer,
          rootPlayer,
          strategyId,
          1,
          searchCtx
        );

        if (searchCtx.aborted && depth > 1) {
          break;
        }

        // Небольшой штраф за немедленный возврат в уже недавно бывшую позицию,
        // чтобы партии ботов не зацикливались без причины.
        if (recentSignatures) {
          const sig = getPositionSignature(nextState);
          const count = recentSignatures[sig] || 0;
          if (count > 0 && score < 50000) {
            score -= count * 28;
          }
        }

        // Лёгкий контролируемый шум на низких сложностях
        if (diff.noise > 0 && score < 50000 && score > -50000) {
          score += (Math.random() - 0.5) * diff.noise;
        }

        scoredMoves.push({ move: move, score: score });

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = move;
        }
      }

      if (searchCtx.aborted && depth > 1) {
        break;
      }

      bestMove = iterBestMove;
      bestScore = iterBestScore;

      // Если найден гарантированный форсированный выигрыш, углубляться дальше не нужно.
      if (bestScore >= 90000) {
        break;
      }
    }

    // Финальная гарантия легальности через единый валидатор движка.
    const verified = Engine.findMatchingLegalMove(state, bestMove);
    return verified || legalMoves[0];
  }

  return {
    BOT_STRATEGIES: BOT_STRATEGIES,
    DIFFICULTIES: DIFFICULTIES,
    getStrategyInfo: getStrategyInfo,
    getDifficultyInfo: getDifficultyInfo,
    evaluateState: evaluateState,
    getPositionSignature: getPositionSignature,
    chooseMove: chooseMove,
  };
});
