/**
 * stats.js — Система симуляций, турниров, сбора статистики и рейтинга Elo.
 *
 * Работает как в браузере (window.YadroStats), так и в Node.js.
 * Рейтинги Elo и накопленная статистика стратегий сохраняются в localStorage.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'), require('./bots.js'));
  } else {
    root.YadroStats = factory(root.YadroEngine, root.YadroBots);
  }
})(typeof self !== 'undefined' ? self : this, function (Engine, Bots) {
  'use strict';

  const ELO_STORAGE_KEY = 'yadro7x7_elo_ratings_v1';
  const STATS_STORAGE_KEY = 'yadro7x7_strategy_stats_v1';
  const INITIAL_ELO = 1000;
  const ELO_K = 32;

  function safeGetStorage(key) {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(key);
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function safeSetStorage(key, value) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch (e) {
      // Игнорируем в окружениях без localStorage (например, Node.js)
    }
  }

  function createDefaultEloMap() {
    const map = {};
    Bots.BOT_STRATEGIES.forEach(function (b) {
      map[b.id] = INITIAL_ELO;
    });
    return map;
  }

  function loadEloRatings() {
    const defaults = createDefaultEloMap();
    const raw = safeGetStorage(ELO_STORAGE_KEY);
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw);
      Bots.BOT_STRATEGIES.forEach(function (b) {
        if (typeof parsed[b.id] === 'number' && isFinite(parsed[b.id])) {
          defaults[b.id] = parsed[b.id];
        }
      });
    } catch (e) {
      return defaults;
    }
    return defaults;
  }

  function saveEloRatings(eloMap) {
    safeSetStorage(ELO_STORAGE_KEY, JSON.stringify(eloMap));
  }

  function resetEloRatings() {
    const defaults = createDefaultEloMap();
    saveEloRatings(defaults);
    return defaults;
  }

  function createEmptySummary() {
    const byStrategy = {};
    Bots.BOT_STRATEGIES.forEach(function (b) {
      byStrategy[b.id] = {
        id: b.id,
        name: b.name,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        gamesAsWhite: 0,
        winsAsWhite: 0,
        gamesAsBlack: 0,
        winsAsBlack: 0,
        totalScore: 0,
        totalCaptures: 0,
        totalD4HoldTicks: 0,
      };
    });

    return {
      gamesPlayed: 0,
      whiteWins: 0,
      blackWins: 0,
      draws: 0,
      totalFullMoves: 0,
      totalCaptures: 0,
      totalWhiteScore: 0,
      totalBlackScore: 0,
      totalD4HoldTicks: 0,
      winReasons: {
        points: 0,
        elimination: 0,
        no_moves: 0,
        move_limit: 0,
        move_limit_points: 0,
        move_limit_core: 0,
      },
      byStrategy: byStrategy,
    };
  }

  function loadPersistentStats() {
    const base = createEmptySummary();
    const raw = safeGetStorage(STATS_STORAGE_KEY);
    if (!raw) return base;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.gamesPlayed === 'number') {
        // Гарантируем наличие всех ключей стратегий
        Bots.BOT_STRATEGIES.forEach(function (b) {
          if (!parsed.byStrategy || !parsed.byStrategy[b.id]) {
            parsed.byStrategy = parsed.byStrategy || {};
            parsed.byStrategy[b.id] = base.byStrategy[b.id];
          }
        });
        return parsed;
      }
    } catch (e) {
      return base;
    }
    return base;
  }

  function savePersistentStats(summary) {
    safeSetStorage(STATS_STORAGE_KEY, JSON.stringify(summary));
  }

  function resetPersistentStats() {
    const empty = createEmptySummary();
    savePersistentStats(empty);
    return empty;
  }

  /**
   * Обновляет рейтинг Elo двух стратегий после завершённой партии.
   */
  function updateElo(eloMap, whiteId, blackId, winner) {
    const rW = typeof eloMap[whiteId] === 'number' ? eloMap[whiteId] : INITIAL_ELO;
    const rB = typeof eloMap[blackId] === 'number' ? eloMap[blackId] : INITIAL_ELO;

    const expectedW = 1 / (1 + Math.pow(10, (rB - rW) / 400));
    const expectedB = 1 - expectedW;

    const scoreW = winner === 'white' ? 1 : winner === 'black' ? 0 : 0.5;
    const scoreB = 1 - scoreW;

    eloMap[whiteId] = Math.round(rW + ELO_K * (scoreW - expectedW));
    eloMap[blackId] = Math.round(rB + ELO_K * (scoreB - expectedB));
    return eloMap;
  }

  /**
   * Записывает результат одной партии в агрегированную сводку.
   */
  function recordGameIntoSummary(summary, result) {
    summary.gamesPlayed += 1;
    if (result.winner === 'white') summary.whiteWins += 1;
    else if (result.winner === 'black') summary.blackWins += 1;
    else summary.draws += 1;

    summary.totalFullMoves += result.fullMoves;
    summary.totalCaptures += result.totalCaptures;
    summary.totalWhiteScore += result.whiteScore;
    summary.totalBlackScore += result.blackScore;
    summary.totalD4HoldTicks += result.totalD4HoldTicks;

    if (result.winReason && summary.winReasons[result.winReason] !== undefined) {
      summary.winReasons[result.winReason] += 1;
    }

    const wStat = summary.byStrategy[result.whiteStrategy];
    const bStat = summary.byStrategy[result.blackStrategy];

    if (wStat) {
      wStat.games += 1;
      wStat.gamesAsWhite += 1;
      wStat.totalScore += result.whiteScore;
      wStat.totalCaptures += result.whiteCaptures;
      wStat.totalD4HoldTicks += result.whiteD4HoldTicks;
      if (result.winner === 'white') {
        wStat.wins += 1;
        wStat.winsAsWhite += 1;
      } else if (result.winner === 'black') {
        wStat.losses += 1;
      } else {
        wStat.draws += 1;
      }
    }

    if (bStat) {
      bStat.games += 1;
      bStat.gamesAsBlack += 1;
      bStat.totalScore += result.blackScore;
      bStat.totalCaptures += result.blackCaptures;
      bStat.totalD4HoldTicks += result.blackD4HoldTicks;
      if (result.winner === 'black') {
        bStat.wins += 1;
        bStat.winsAsBlack += 1;
      } else if (result.winner === 'white') {
        bStat.losses += 1;
      } else {
        bStat.draws += 1;
      }
    }
  }

  /**
   * Проигрывает одну полную партию между двумя ботами.
   */
  function playSingleBotGame(whiteCfg, blackCfg, maxFullMoves) {
    let state = Engine.createInitialState({ maxFullMoves: maxFullMoves });
    const recentSignatures = {};

    while (state.status === 'ongoing') {
      const sig = Bots.getPositionSignature(state);
      recentSignatures[sig] = (recentSignatures[sig] || 0) + 1;

      const cfg = state.currentPlayer === 'white' ? whiteCfg : blackCfg;
      const move = Bots.chooseMove(state, cfg.strategy, cfg.difficulty, {
        recentSignatures: recentSignatures,
      });
      if (!move) break;
      state = Engine.applyMove(state, move, { validate: true });
    }

    // Длительность в полных ходах (округление вверх, если партия завершилась на ходе белых)
    const fullMovesPlayed = state.halfMoveCount / 2;

    return {
      whiteStrategy: whiteCfg.strategy,
      whiteDifficulty: whiteCfg.difficulty,
      blackStrategy: blackCfg.strategy,
      blackDifficulty: blackCfg.difficulty,
      winner: state.winner,
      status: state.status,
      winReason: state.winReason,
      fullMoves: fullMovesPlayed,
      whiteScore: state.scores.white,
      blackScore: state.scores.black,
      whiteCaptures: state.metrics.captures.white,
      blackCaptures: state.metrics.captures.black,
      totalCaptures: state.metrics.captures.white + state.metrics.captures.black,
      whiteD4HoldTicks: state.metrics.d4HoldTicks.white,
      blackD4HoldTicks: state.metrics.d4HoldTicks.black,
      totalD4HoldTicks: state.metrics.d4HoldTicks.white + state.metrics.d4HoldTicks.black,
    };
  }

  /**
   * Генерирует список матчей для кругового турнира всех 5 стратегий.
   */
  function buildTournamentQueue(difficultyId, roundsPerPair) {
    const strategies = Bots.BOT_STRATEGIES.map(function (b) {
      return b.id;
    });
    const queue = [];
    const rounds = Math.max(1, roundsPerPair || 1);

    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < strategies.length; i++) {
        for (let j = 0; j < strategies.length; j++) {
          if (i === j) continue;
          queue.push({
            white: { strategy: strategies[i], difficulty: difficultyId },
            black: { strategy: strategies[j], difficulty: difficultyId },
          });
        }
      }
    }
    return queue;
  }

  /**
   * Контроллер асинхронной симуляции (серия или турнир) с поддержкой Пауза/Продолжить/Стоп.
   */
  function createSimulationController(callbacks) {
    const cb = callbacks || {};
    let queue = [];
    let currentIndex = 0;
    let maxFullMoves = Engine.DEFAULT_MAX_FULL_MOVES;
    let running = false;
    let paused = false;
    let timerId = null;
    let sessionSummary = createEmptySummary();
    let recentGames = [];

    function emitProgress() {
      if (typeof cb.onProgress === 'function') {
        cb.onProgress({
          totalGames: queue.length,
          completedGames: currentIndex,
          running: running,
          paused: paused,
          sessionSummary: sessionSummary,
          recentGames: recentGames.slice(-12),
        });
      }
    }

    function stepNext() {
      if (!running || paused) return;
      if (currentIndex >= queue.length) {
        running = false;
        paused = false;
        emitProgress();
        if (typeof cb.onComplete === 'function') {
          cb.onComplete({
            totalGames: queue.length,
            completedGames: currentIndex,
            sessionSummary: sessionSummary,
          });
        }
        return;
      }

      const match = queue[currentIndex];
      const result = playSingleBotGame(match.white, match.black, maxFullMoves);
      currentIndex += 1;

      recordGameIntoSummary(sessionSummary, result);
      recentGames.push(result);

      if (typeof cb.onGameFinished === 'function') {
        cb.onGameFinished(result);
      }

      emitProgress();
      timerId = setTimeout(stepNext, 0);
    }

    function start(matchQueue, movesLimit) {
      stop();
      queue = matchQueue.slice();
      currentIndex = 0;
      maxFullMoves = movesLimit || Engine.DEFAULT_MAX_FULL_MOVES;
      sessionSummary = createEmptySummary();
      recentGames = [];
      running = true;
      paused = false;
      emitProgress();
      timerId = setTimeout(stepNext, 0);
    }

    function pause() {
      if (!running) return;
      paused = true;
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      emitProgress();
    }

    function resume() {
      if (!running || !paused) return;
      paused = false;
      emitProgress();
      timerId = setTimeout(stepNext, 0);
    }

    function stop() {
      running = false;
      paused = false;
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      emitProgress();
    }

    return {
      start: start,
      pause: pause,
      resume: resume,
      stop: stop,
      isRunning: function () {
        return running;
      },
      isPaused: function () {
        return paused;
      },
      getSessionSummary: function () {
        return sessionSummary;
      },
    };
  }

  return {
    INITIAL_ELO: INITIAL_ELO,
    ELO_K: ELO_K,
    loadEloRatings: loadEloRatings,
    saveEloRatings: saveEloRatings,
    resetEloRatings: resetEloRatings,
    createEmptySummary: createEmptySummary,
    loadPersistentStats: loadPersistentStats,
    savePersistentStats: savePersistentStats,
    resetPersistentStats: resetPersistentStats,
    updateElo: updateElo,
    recordGameIntoSummary: recordGameIntoSummary,
    playSingleBotGame: playSingleBotGame,
    buildTournamentQueue: buildTournamentQueue,
    createSimulationController: createSimulationController,
  };
});
