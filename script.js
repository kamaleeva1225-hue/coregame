/**
 * script.js — Контроллер интерфейса игры «Ядро 7×7».
 * Связывает YadroEngine, YadroBots, YadroStats и YadroTests с DOM.
 */
(function () {
  'use strict';

  const Engine = window.YadroEngine;
  const Bots = window.YadroBots;
  const Stats = window.YadroStats;
  const Tests = window.YadroTests;

  // ==================== СОСТОЯНИЕ ПРИЛОЖЕНИЯ ====================
  let gameState = Engine.createInitialState({ maxFullMoves: 150 });
  let undoStack = [];
  let moveLog = [];

  let selectedCoord = null; // { col, row }
  let selectedMoves = [];
  let hoveredTargetMove = null;
  let hoveredPieceCoord = null;
  let recommendedMove = null;

  let botTimerId = null;
  let botMoveToken = 0;
  let botPaused = false;
  let recentBotSignatures = {};

  let eloRatings = Stats.loadEloRatings();
  let persistentStats = Stats.loadPersistentStats();
  let simController = null;

  // ==================== DOM-ЭЛЕМЕНТЫ ====================
  const el = {
    navTabs: document.querySelectorAll('.nav-tab'),
    tabPanels: document.querySelectorAll('.tab-panel'),

    boardStage: document.getElementById('board-stage'),
    boardGrid: document.getElementById('board-grid'),
    boardArrowsSvg: document.getElementById('board-arrows-svg'),
    statusBanner: document.getElementById('game-status-banner'),
    turnIndicator: document.getElementById('turn-indicator'),
    turnText: document.getElementById('turn-text'),
    moveCounterDisplay: document.getElementById('move-counter-display'),

    whiteCard: document.getElementById('white-score-card'),
    blackCard: document.getElementById('black-score-card'),
    whiteScore: document.getElementById('white-score'),
    blackScore: document.getElementById('black-score'),
    whiteScoreBar: document.getElementById('white-score-bar'),
    blackScoreBar: document.getElementById('black-score-bar'),
    whitePieces: document.getElementById('white-pieces'),
    blackPieces: document.getElementById('black-pieces'),
    whiteCoreBadge: document.getElementById('white-core-badge'),
    blackCoreBadge: document.getElementById('black-core-badge'),

    toggleAttackArrows: document.getElementById('toggle-attack-arrows'),
    btnHintMove: document.getElementById('btn-hint-move'),
    hintBar: document.getElementById('hint-bar'),
    hintText: document.getElementById('hint-text'),

    inspectorText: document.getElementById('inspector-text'),
    moveLogList: document.getElementById('move-log-list'),
    logCountBadge: document.getElementById('log-count-badge'),

    gameModeSelect: document.getElementById('game-mode-select'),
    humanSideRow: document.getElementById('human-side-row'),
    humanSideSelect: document.getElementById('human-side-select'),

    whiteBotSettings: document.getElementById('white-bot-settings'),
    whiteBotStrategy: document.getElementById('white-bot-strategy'),
    whiteBotDifficulty: document.getElementById('white-bot-difficulty'),

    blackBotSettings: document.getElementById('black-bot-settings'),
    blackBotTitle: document.getElementById('black-bot-title'),
    blackBotStrategy: document.getElementById('black-bot-strategy'),
    blackBotDifficulty: document.getElementById('black-bot-difficulty'),

    botPlaybackControls: document.getElementById('bot-playback-controls'),
    botSpeedSelect: document.getElementById('bot-speed-select'),
    btnBotToggle: document.getElementById('btn-bot-toggle'),
    btnBotStep: document.getElementById('btn-bot-step'),

    maxMovesInput: document.getElementById('max-moves-input'),
    btnNewGame: document.getElementById('btn-new-game'),
    btnRestartGame: document.getElementById('btn-restart-game'),
    btnUndoMove: document.getElementById('btn-undo-move'),

    // Вкладка тестирования
    simWhiteStrategy: document.getElementById('sim-white-strategy'),
    simWhiteDifficulty: document.getElementById('sim-white-difficulty'),
    simBlackStrategy: document.getElementById('sim-black-strategy'),
    simBlackDifficulty: document.getElementById('sim-black-difficulty'),
    btnSwapBots: document.getElementById('btn-swap-bots'),
    simGamesCount: document.getElementById('sim-games-count'),
    simMaxMoves: document.getElementById('sim-max-moves'),
    btnRunSeries: document.getElementById('btn-run-series'),

    tourDifficulty: document.getElementById('tour-difficulty'),
    tourRounds: document.getElementById('tour-rounds'),
    btnRunTournament: document.getElementById('btn-run-tournament'),

    simProgressFill: document.getElementById('sim-progress-fill'),
    simStatusText: document.getElementById('sim-status-text'),
    simProgressCount: document.getElementById('sim-progress-count'),
    btnSimPause: document.getElementById('btn-sim-pause'),
    btnSimReset: document.getElementById('btn-sim-reset'),

    simGamesBadge: document.getElementById('sim-games-badge'),
    kpiWhiteWins: document.getElementById('kpi-white-wins'),
    kpiWhitePct: document.getElementById('kpi-white-pct'),
    kpiBlackWins: document.getElementById('kpi-black-wins'),
    kpiBlackPct: document.getElementById('kpi-black-pct'),
    kpiDraws: document.getElementById('kpi-draws'),
    kpiDrawsPct: document.getElementById('kpi-draws-pct'),
    kpiAvgMoves: document.getElementById('kpi-avg-moves'),
    kpiAvgCaptures: document.getElementById('kpi-avg-captures'),
    kpiAvgScores: document.getElementById('kpi-avg-scores'),
    kpiAvgD4: document.getElementById('kpi-avg-d4'),

    eloTableBody: document.getElementById('elo-table-body'),
    recentSimGamesBody: document.getElementById('recent-sim-games-body'),
    btnResetStats: document.getElementById('btn-reset-stats'),
    btnResetElo: document.getElementById('btn-reset-elo'),

    btnRunRuleTests: document.getElementById('btn-run-rule-tests'),
    ruleTestsSummary: document.getElementById('rule-tests-summary'),
    ruleTestsList: document.getElementById('rule-tests-list'),
  };

  // ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================
  function populateSelect(selectEl, items, defaultVal) {
    selectEl.innerHTML = '';
    items.forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.name;
      if (item.shortDesc) opt.title = item.shortDesc;
      selectEl.appendChild(opt);
    });
    if (defaultVal) selectEl.value = defaultVal;
  }

  function getMaxMovesFromInput() {
    const val = parseInt(el.maxMovesInput.value, 10);
    if (isNaN(val) || val < 10) return 150;
    return Math.min(1000, val);
  }

  function formatWinReason(reason) {
    switch (reason) {
      case 'points':
        return 'достигнуто 10 очков';
      case 'elimination':
        return 'захвачены все фигуры';
      case 'no_moves':
        return 'у соперника нет ходов';
      case 'move_limit':
        return 'лимит ходов (ничья)';
      case 'move_limit_points':
        return 'лимит ходов (перевес по очкам)';
      case 'move_limit_core':
        return 'лимит ходов (фигура на Ядре D4)';
      default:
        return 'завершено';
    }
  }

  function formatPlayerRu(player) {
    return player === 'white' ? 'Белые' : 'Чёрные';
  }

  function formatColorModeRu(mode) {
    return mode === 'white' ? 'Белый' : 'Чёрный';
  }

  function isHumanTurn() {
    if (gameState.status !== 'ongoing') return false;
    const mode = el.gameModeSelect.value;
    if (mode === 'human_vs_human') return true;
    if (mode === 'human_vs_bot') {
      return gameState.currentPlayer === el.humanSideSelect.value;
    }
    return false;
  }

  function isBotModeBoth() {
    const mode = el.gameModeSelect.value;
    return mode === 'bot_vs_bot' || mode === 'bot_auto_watch';
  }

  function getBotConfigForPlayer(player) {
    const mode = el.gameModeSelect.value;
    if (mode === 'human_vs_bot') {
      return {
        strategy: el.blackBotStrategy.value,
        difficulty: el.blackBotDifficulty.value,
      };
    }
    if (player === 'white') {
      return {
        strategy: el.whiteBotStrategy.value,
        difficulty: el.whiteBotDifficulty.value,
      };
    }
    return {
      strategy: el.blackBotStrategy.value,
      difficulty: el.blackBotDifficulty.value,
    };
  }

  // ==================== УПРАВЛЕНИЕ ПАРТИЕЙ ====================
  function clearBotTimer() {
    botMoveToken += 1;
    if (botTimerId !== null) {
      clearTimeout(botTimerId);
      botTimerId = null;
    }
  }

  function startNewGame() {
    clearBotTimer();
    const maxFullMoves = getMaxMovesFromInput();
    el.maxMovesInput.value = String(maxFullMoves);

    gameState = Engine.createInitialState({ maxFullMoves: maxFullMoves });
    undoStack = [];
    moveLog = [];
    selectedCoord = null;
    selectedMoves = [];
    hoveredTargetMove = null;
    hoveredPieceCoord = null;
    recommendedMove = null;
    recentBotSignatures = {};
    botPaused = el.gameModeSelect.value === 'bot_vs_bot';

    syncModeControlsUI();
    renderAll();
    maybeScheduleBotMove();
  }

  function executeMove(move) {
    if (gameState.status !== 'ongoing') return;
    undoStack.push({
      state: Engine.cloneState(gameState),
      logLen: moveLog.length,
    });

    const sig = Bots.getPositionSignature(gameState);
    recentBotSignatures[sig] = (recentBotSignatures[sig] || 0) + 1;

    gameState = Engine.applyMove(gameState, move, { validate: true });
    if (gameState.lastMove) {
      moveLog.push(gameState.lastMove);
    }

    selectedCoord = null;
    selectedMoves = [];
    hoveredTargetMove = null;
    recommendedMove = null;

    renderAll();
    maybeScheduleBotMove();
  }

  function undoLastMove() {
    if (undoStack.length === 0) return;
    clearBotTimer();

    const mode = el.gameModeSelect.value;
    if (mode === 'human_vs_bot') {
      const humanSide = el.humanSideSelect.value;
      // Откатываемся до ближайшего состояния, где ход за человеком (или до старта).
      while (undoStack.length > 0) {
        const snap = undoStack.pop();
        gameState = snap.state;
        moveLog.length = snap.logLen;
        if (gameState.currentPlayer === humanSide) break;
      }
    } else {
      const snap = undoStack.pop();
      gameState = snap.state;
      moveLog.length = snap.logLen;
      if (isBotModeBoth()) {
        botPaused = true;
      }
    }

    selectedCoord = null;
    selectedMoves = [];
    hoveredTargetMove = null;
    recommendedMove = null;
    syncModeControlsUI();
    renderAll();
  }

  function maybeScheduleBotMove() {
    clearBotTimer();
    if (gameState.status !== 'ongoing') return;
    if (isHumanTurn()) return;
    if (isBotModeBoth() && botPaused) return;

    const token = botMoveToken;
    const delay = isBotModeBoth() ? parseInt(el.botSpeedSelect.value, 10) || 400 : 220;

    botTimerId = setTimeout(function () {
      if (token !== botMoveToken) return;
      performSingleBotMove();
    }, delay);
  }

  function performSingleBotMove() {
    if (gameState.status !== 'ongoing' || isHumanTurn()) return;
    const cfg = getBotConfigForPlayer(gameState.currentPlayer);
    const move = Bots.chooseMove(gameState, cfg.strategy, cfg.difficulty, {
      recentSignatures: recentBotSignatures,
    });
    if (move) {
      executeMove(move);
    }
  }

  function syncModeControlsUI() {
    const mode = el.gameModeSelect.value;

    el.humanSideRow.classList.toggle('hidden', mode !== 'human_vs_bot');
    el.whiteBotSettings.classList.toggle('hidden', !isBotModeBoth());
    el.blackBotSettings.classList.toggle('hidden', mode === 'human_vs_human');
    el.botPlaybackControls.classList.toggle('hidden', !isBotModeBoth());

    if (mode === 'human_vs_bot') {
      const botColor = el.humanSideSelect.value === 'white' ? 'чёрных' : 'белых';
      el.blackBotTitle.textContent = 'Бот-соперник (играет за ' + botColor + ')';
    } else {
      el.blackBotTitle.textContent = 'Бот за чёрных';
    }

    if (isBotModeBoth()) {
      el.btnBotToggle.textContent = botPaused ? 'Продолжить' : 'Пауза';
      el.btnBotStep.disabled = gameState.status !== 'ongoing';
    }
  }

  // ==================== РЕНДЕР ДОСКИ И ПАНЕЛЕЙ ====================
  function renderAll() {
    renderStatusAndScores();
    renderBoard();
    renderAttackArrows();
    renderInspector();
    renderHintBar();
    renderMoveLog();
    el.btnUndoMove.disabled = undoStack.length === 0;
    el.btnHintMove.disabled = !isHumanTurn();
    if (isBotModeBoth()) {
      el.btnBotStep.disabled = gameState.status !== 'ongoing';
    }
  }

  function renderStatusAndScores() {
    const s = gameState;
    el.whiteScore.textContent = String(s.scores.white);
    el.blackScore.textContent = String(s.scores.black);
    el.whitePieces.textContent = String(s.pieceCounts.white);
    el.blackPieces.textContent = String(s.pieceCounts.black);

    const wPct = Math.max(0, Math.min(100, (s.scores.white / Engine.WIN_SCORE) * 100));
    const bPct = Math.max(0, Math.min(100, (s.scores.black / Engine.WIN_SCORE) * 100));
    el.whiteScoreBar.style.width = wPct + '%';
    el.blackScoreBar.style.width = bPct + '%';

    const corePiece = s.board[Engine.CORE_ROW][Engine.CORE_COL];
    el.whiteCoreBadge.classList.toggle('hidden', !(corePiece && corePiece.owner === 'white'));
    el.blackCoreBadge.classList.toggle('hidden', !(corePiece && corePiece.owner === 'black'));

    el.whiteCard.classList.toggle('active-turn', s.status === 'ongoing' && s.currentPlayer === 'white');
    el.blackCard.classList.toggle('active-turn', s.status === 'ongoing' && s.currentPlayer === 'black');

    el.moveCounterDisplay.innerHTML =
      'Полных ходов: <strong>' + s.fullMoveCount + '</strong> / <span>' + s.maxFullMoves + '</span>';

    const dot = el.turnIndicator.querySelector('.turn-dot');
    dot.className = 'turn-dot';

    if (s.status === 'ongoing') {
      el.statusBanner.classList.remove('game-over');
      dot.classList.add(s.currentPlayer);
      if (isHumanTurn()) {
        el.turnText.textContent = 'Ход: ' + formatPlayerRu(s.currentPlayer);
      } else {
        const cfg = getBotConfigForPlayer(s.currentPlayer);
        const stratName = Bots.getStrategyInfo(cfg.strategy).name;
        el.turnText.textContent = 'Ход бота (' + formatPlayerRu(s.currentPlayer) + ' · ' + stratName + ')';
      }
    } else if (s.status === 'win') {
      el.statusBanner.classList.add('game-over');
      dot.classList.add(s.winner);
      el.turnText.textContent =
        'Победа: ' + formatPlayerRu(s.winner) + ' (' + formatWinReason(s.winReason) + ')';
    } else {
      el.statusBanner.classList.add('game-over');
      dot.classList.add('draw');
      el.turnText.textContent = 'Ничья (' + formatWinReason(s.winReason) + ')';
    }
  }

  function renderBoard() {
    const grid = el.boardGrid;
    grid.innerHTML = '';

    // Карта доступных ходов для быстрого поиска по координатам
    const legalMap = {};
    selectedMoves.forEach(function (m) {
      legalMap[m.to.col + ',' + m.to.row] = m;
    });

    // Карта подсвечиваемых боковых клеток при наведении на целевую клетку
    const lateralMap = {};
    if (hoveredTargetMove && hoveredTargetMove.isDiagonal) {
      hoveredTargetMove.lateralSquares.forEach(function (sq) {
        const key = sq.col + ',' + sq.row;
        const hasCapture = hoveredTargetMove.lateralCaptures.some(function (cap) {
          return cap.col === sq.col && cap.row === sq.row;
        });
        lateralMap[key] = hasCapture ? 'capture' : 'empty';
      });
    }

    function addCoordCell(text) {
      const div = document.createElement('div');
      div.className = 'coord-label';
      div.textContent = text;
      grid.appendChild(div);
    }

    // Верхняя строка координат A..G
    addCoordCell('');
    for (let c = 0; c < Engine.BOARD_SIZE; c++) {
      addCoordCell(Engine.COLS[c]);
    }
    addCoordCell('');

    // Строки доски сверху вниз: 7 -> 1 (индекс 6 -> 0)
    for (let r = Engine.BOARD_SIZE - 1; r >= 0; r--) {
      addCoordCell(Engine.ROWS[r]);

      for (let c = 0; c < Engine.BOARD_SIZE; c++) {
        const cell = document.createElement('div');
        const sqColor = Engine.getSquareColor(c, r);
        const key = c + ',' + r;
        const coordStr = Engine.coordToStr(c, r);
        const piece = gameState.board[r][c];
        const legalMove = legalMap[key] || null;

        cell.className = 'board-cell sq-' + sqColor;
        cell.setAttribute('data-col', String(c));
        cell.setAttribute('data-row', String(r));
        cell.setAttribute('aria-label', 'Клетка ' + coordStr);

        if (Engine.isCentralZone(c, r)) {
          cell.classList.add('central-zone');
        }
        if (Engine.isCore(c, r)) {
          cell.classList.add('core-cell');
          const mark = document.createElement('span');
          mark.className = 'core-watermark';
          mark.textContent = 'D4';
          cell.appendChild(mark);
        }

        if (gameState.lastMove) {
          const lm = gameState.lastMove;
          if (lm.from.col === c && lm.from.row === r) cell.classList.add('last-from');
          if (lm.to.col === c && lm.to.row === r) cell.classList.add('last-to');
        }

        if (selectedCoord && selectedCoord.col === c && selectedCoord.row === r) {
          cell.classList.add('selected-cell');
        }

        if (recommendedMove) {
          if (recommendedMove.from.col === c && recommendedMove.from.row === r) {
            cell.classList.add('hint-from');
          }
          if (recommendedMove.to.col === c && recommendedMove.to.row === r) {
            cell.classList.add('hint-target');
          }
        }

        if (legalMove) {
          cell.classList.add('legal-target');
          if (legalMove.d4Capture) {
            cell.classList.add('d4-capture-target');
          }
          const totalCap = legalMove.lateralCaptures.length + (legalMove.d4Capture ? 1 : 0);
          if (totalCap > 0) {
            const tag = document.createElement('span');
            tag.className = 'move-capture-tag';
            tag.textContent = '×' + totalCap;
            cell.appendChild(tag);
          }

          cell.addEventListener('mouseenter', function () {
            hoveredTargetMove = legalMove;
            applyLateralPreviewClasses();
            renderHintBar();
          });
          cell.addEventListener('mouseleave', function () {
            if (hoveredTargetMove === legalMove) {
              hoveredTargetMove = null;
              applyLateralPreviewClasses();
              renderHintBar();
            }
          });
        }

        if (lateralMap[key] === 'capture') {
          cell.classList.add('lateral-preview');
        } else if (lateralMap[key] === 'empty') {
          cell.classList.add('lateral-preview-empty');
        }

        if (piece) {
          const pieceEl = document.createElement('div');
          pieceEl.className = 'piece ' + piece.owner + '-piece';

          const pip = document.createElement('span');
          pip.className = 'piece-mode-pip mode-' + piece.colorMode;
          pieceEl.appendChild(pip);

          pieceEl.addEventListener('mouseenter', function () {
            hoveredPieceCoord = { col: c, row: r };
            renderInspector();
          });
          pieceEl.addEventListener('mouseleave', function () {
            hoveredPieceCoord = null;
            renderInspector();
          });

          cell.appendChild(pieceEl);
        }

        cell.addEventListener('click', function () {
          handleCellClick(c, r);
        });

        grid.appendChild(cell);
      }

      addCoordCell(Engine.ROWS[r]);
    }

    // Нижняя строка координат A..G
    addCoordCell('');
    for (let c = 0; c < Engine.BOARD_SIZE; c++) {
      addCoordCell(Engine.COLS[c]);
    }
    addCoordCell('');
  }

  /**
   * Вычисляет центр клетки (col, row) относительно контейнера .board-stage для точных SVG-стрелок.
   */
  function getCellCenter(col, row) {
    const cell = el.boardGrid.querySelector(
      '.board-cell[data-col="' + col + '"][data-row="' + row + '"]'
    );
    if (!cell) return null;
    return {
      x: cell.offsetLeft + cell.offsetWidth / 2,
      y: cell.offsetTop + cell.offsetHeight / 2,
      size: cell.offsetWidth,
    };
  }

  /**
   * Рисует SVG-стрелочки возможных атак и угроз поверх поля 7×7.
   */
  function renderAttackArrows() {
    const svg = el.boardArrowsSvg;
    svg.innerHTML = '';

    if (!el.toggleAttackArrows.checked || gameState.status !== 'ongoing') {
      return;
    }

    const w = el.boardStage.clientWidth;
    const h = el.boardStage.clientHeight;
    if (!w || !h) return;

    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);

    const svgNS = 'http://www.w3.org/2000/svg';
    const defs = document.createElementNS(svgNS, 'defs');

    function createArrowMarker(id, fill) {
      const marker = document.createElementNS(svgNS, 'marker');
      marker.setAttribute('id', id);
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '8');
      marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '6');
      marker.setAttribute('markerHeight', '6');
      marker.setAttribute('orient', 'auto-start-reverse');
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 0 1 L 10 5 L 0 9 z');
      path.setAttribute('fill', fill);
      marker.appendChild(path);
      return marker;
    }

    defs.appendChild(createArrowMarker('arrow-head-theirs', '#e07a7a'));
    svg.appendChild(defs);

    const current = gameState.currentPlayer;
    const opponent = Engine.getOpponent(current);

    function collectAttackMoves(player) {
      return Engine.getLegalMoves(gameState, player).filter(function (m) {
        return m.d4Capture || m.lateralCaptures.length > 0;
      });
    }

    function drawArrowSet(moves, color, markerId) {
      moves.forEach(function (m) {
        const pFrom = getCellCenter(m.from.col, m.from.row);
        const pTo = getCellCenter(m.to.col, m.to.row);
        if (!pFrom || !pTo) return;

        const dx = pTo.x - pFrom.x;
        const dy = pTo.y - pFrom.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) return;

        const ux = dx / dist;
        const uy = dy / dist;
        const startOffset = pFrom.size * 0.22;
        const endOffset = pTo.size * 0.24;

        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', (pFrom.x + ux * startOffset).toFixed(1));
        line.setAttribute('y1', (pFrom.y + uy * startOffset).toFixed(1));
        line.setAttribute('x2', (pTo.x - ux * endOffset).toFixed(1));
        line.setAttribute('y2', (pTo.y - uy * endOffset).toFixed(1));
        line.setAttribute('stroke', color);
        line.setAttribute('stroke-width', '2.8');
        line.setAttribute('stroke-opacity', '0.86');
        line.setAttribute('marker-end', 'url(#' + markerId + ')');
        svg.appendChild(line);

        // Пунктирная связь от клетки приземления к вашим фигурам под боковым ударом
        m.lateralCaptures.forEach(function (cap) {
          const pCap = getCellCenter(cap.col, cap.row);
          if (!pCap) return;
          const capLine = document.createElementNS(svgNS, 'line');
          capLine.setAttribute('x1', pTo.x.toFixed(1));
          capLine.setAttribute('y1', pTo.y.toFixed(1));
          capLine.setAttribute('x2', pCap.x.toFixed(1));
          capLine.setAttribute('y2', pCap.y.toFixed(1));
          capLine.setAttribute('stroke', color);
          capLine.setAttribute('stroke-width', '2');
          capLine.setAttribute('stroke-dasharray', '3 3');
          capLine.setAttribute('stroke-opacity', '0.75');
          svg.appendChild(capLine);
        });
      });
    }

    // Показываем только возможные атаки соперника на ваши фигуры
    drawArrowSet(collectAttackMoves(opponent), '#e07a7a', 'arrow-head-theirs');
  }

  /**
   * Обновляет подсветку боковых клеток без полной перерисовки DOM, чтобы не срывать hover/click.
   */
  function applyLateralPreviewClasses() {
    const cells = el.boardGrid.querySelectorAll('.board-cell');
    const lateralMap = {};
    if (hoveredTargetMove && hoveredTargetMove.isDiagonal) {
      hoveredTargetMove.lateralSquares.forEach(function (sq) {
        const key = sq.col + ',' + sq.row;
        const hasCapture = hoveredTargetMove.lateralCaptures.some(function (cap) {
          return cap.col === sq.col && cap.row === sq.row;
        });
        lateralMap[key] = hasCapture ? 'capture' : 'empty';
      });
    }

    cells.forEach(function (cell) {
      cell.classList.remove('lateral-preview', 'lateral-preview-empty');
      const key = cell.getAttribute('data-col') + ',' + cell.getAttribute('data-row');
      if (lateralMap[key] === 'capture') {
        cell.classList.add('lateral-preview');
      } else if (lateralMap[key] === 'empty') {
        cell.classList.add('lateral-preview-empty');
      }
    });
  }

  function handleCellClick(col, row) {
    if (!isHumanTurn()) return;

    // 1. Если клик по законной целевой клетке для выбранной фигуры — делаем ход.
    for (let i = 0; i < selectedMoves.length; i++) {
      const m = selectedMoves[i];
      if (m.to.col === col && m.to.row === row) {
        executeMove(m);
        return;
      }
    }

    // 2. Если клик по своей фигуре — выбираем её и подсвечиваем ходы.
    const piece = gameState.board[row][col];
    if (piece && piece.owner === gameState.currentPlayer) {
      if (selectedCoord && selectedCoord.col === col && selectedCoord.row === row) {
        selectedCoord = null;
        selectedMoves = [];
      } else {
        selectedCoord = { col: col, row: row };
        selectedMoves = Engine.getLegalMovesForPiece(gameState, col, row);
      }
      hoveredTargetMove = null;
      renderBoard();
      renderAttackArrows();
      renderInspector();
      renderHintBar();
      return;
    }

    // 3. Иначе сбрасываем выделение.
    if (selectedCoord) {
      selectedCoord = null;
      selectedMoves = [];
      hoveredTargetMove = null;
      renderBoard();
      renderAttackArrows();
      renderInspector();
      renderHintBar();
    }
  }

  function formatMoveHintDescription(m) {
    const fromStr = Engine.coordToStr(m.from.col, m.from.row);
    const toStr = Engine.coordToStr(m.to.col, m.to.row);
    const parts = [];
    if (m.moveType === 'd4_entry') {
      parts.push('вход на Ядро D4 (не зависит от цвета)');
      if (m.d4Capture) parts.push('захват врага на D4');
    } else if (m.moveType === 'd4_exit') {
      parts.push('выход из D4 (новый режим: ' + formatColorModeRu(m.newColorMode) + ')');
    } else {
      parts.push('диагональный ход (' + formatColorModeRu(m.newColorMode) + ' режим)');
    }
    if (m.lateralCaptures.length > 0) {
      const capList = m.lateralCaptures
        .map(function (c) {
          return Engine.coordToStr(c.col, c.row);
        })
        .join(', ');
      parts.push('боковой захват: ' + capList + ' (+' + m.lateralCaptures.length + ' очк.)');
    }
    return fromStr + ' → ' + toStr + ' — ' + parts.join('; ') + '.';
  }

  function renderHintBar() {
    if (!recommendedMove || gameState.status !== 'ongoing') {
      el.hintBar.classList.add('hidden');
      el.hintText.textContent = '';
      return;
    }

    el.hintBar.classList.remove('hidden');
    el.hintText.textContent = formatMoveHintDescription(recommendedMove);
  }

  function suggestMoveHint() {
    if (!isHumanTurn()) return;
    const move = Bots.chooseMove(gameState, 'strategist', 'medium', {
      recentSignatures: recentBotSignatures,
    });
    if (!move) return;

    recommendedMove = move;
    selectedCoord = { col: move.from.col, row: move.from.row };
    selectedMoves = Engine.getLegalMovesForPiece(gameState, move.from.col, move.from.row);
    hoveredTargetMove = null;
    renderBoard();
    renderAttackArrows();
    renderInspector();
    renderHintBar();
  }

  function renderInspector() {
    const target = hoveredPieceCoord || selectedCoord;
    if (!target) {
      el.inspectorText.textContent =
        'Наведите курсор на фигуру или выберите её для просмотра цветового режима и доступных ходов.';
      return;
    }

    const piece = gameState.board[target.row][target.col];
    if (!piece) {
      el.inspectorText.textContent =
        'Наведите курсор на фигуру или выберите её для просмотра цветового режима и доступных ходов.';
      return;
    }

    const coord = Engine.coordToStr(target.col, target.row);
    const movesCount = Engine.getLegalMovesForPiece(gameState, target.col, target.row).length;
    const onCore = Engine.isCore(target.col, target.row);
    const modeLabel = onCore
      ? 'На Ядре D4 (выход на любую пустую из 8 клеток, режим обновится после выхода)'
      : formatColorModeRu(piece.colorMode);

    el.inspectorText.innerHTML =
      '<strong>' +
      piece.id +
      '</strong> (' +
      formatPlayerRu(piece.owner) +
      ', ' +
      coord +
      ') · Режим движения: <strong>' +
      modeLabel +
      '</strong> · Доступно ходов: <strong>' +
      movesCount +
      '</strong>';
  }

  function renderMoveLog() {
    el.logCountBadge.textContent = moveLog.length + ' ходов';
    if (moveLog.length === 0) {
      el.moveLogList.innerHTML =
        '<li class="move-log-empty">Партия ещё не началась. Белые ходят первыми.</li>';
      return;
    }

    el.moveLogList.innerHTML = '';
    // Показываем последние ходы сверху вниз для удобства наблюдения
    for (let i = moveLog.length - 1; i >= 0; i--) {
      const m = moveLog[i];
      const li = document.createElement('li');
      li.className = 'move-log-item ' + m.player + '-move';

      const mainSpan = document.createElement('span');
      let typeNote = '';
      if (m.moveType === 'd4_entry') typeNote = ' (вход в D4)';
      else if (m.moveType === 'd4_exit') typeNote = ' (выход из D4)';
      mainSpan.textContent =
        '#' +
        m.fullMoveNumber +
        ' ' +
        (m.player === 'white' ? 'Б' : 'Ч') +
        ': ' +
        m.fromStr +
        ' → ' +
        m.toStr +
        typeNote;

      const tagsSpan = document.createElement('span');
      if (m.capturedPieces && m.capturedPieces.length > 0) {
        const capTag = document.createElement('span');
        capTag.className = 'log-tag capture';
        capTag.textContent = '×' + m.capturedPieces.length + ' захв.';
        tagsSpan.appendChild(capTag);
      }
      if (m.d4HoldBonusFor) {
        const holdTag = document.createElement('span');
        holdTag.className = 'log-tag d4-hold';
        holdTag.textContent =
          '+1 Ядро (' + (m.d4HoldBonusFor === 'white' ? 'Б' : 'Ч') + ')';
        tagsSpan.appendChild(holdTag);
      }

      li.appendChild(mainSpan);
      li.appendChild(tagsSpan);
      el.moveLogList.appendChild(li);
    }
  }

  // ==================== ТЕСТИРОВАНИЕ, СТАТИСТИКА И ELO ====================
  function renderSimulationSummary(summary) {
    const n = summary.gamesPlayed;
    el.simGamesBadge.textContent = n + ' партий';

    const pct = function (val) {
      return n > 0 ? ((val / n) * 100).toFixed(1) + '%' : '0%';
    };
    const avg = function (sum) {
      return n > 0 ? (sum / n).toFixed(1) : '0';
    };

    el.kpiWhiteWins.textContent = String(summary.whiteWins);
    el.kpiWhitePct.textContent = pct(summary.whiteWins);

    el.kpiBlackWins.textContent = String(summary.blackWins);
    el.kpiBlackPct.textContent = pct(summary.blackWins);

    el.kpiDraws.textContent = String(summary.draws);
    el.kpiDrawsPct.textContent = pct(summary.draws);

    el.kpiAvgMoves.textContent = avg(summary.totalFullMoves);
    el.kpiAvgCaptures.textContent = avg(summary.totalCaptures);
    el.kpiAvgScores.textContent =
      avg(summary.totalWhiteScore) + ' / ' + avg(summary.totalBlackScore);
    el.kpiAvgD4.textContent = avg(summary.totalD4HoldTicks);
  }

  function renderEloAndStrategyTable() {
    const rows = Bots.BOT_STRATEGIES.map(function (b) {
      const s = persistentStats.byStrategy[b.id] || {
        games: 0,
        wins: 0,
        gamesAsWhite: 0,
        winsAsWhite: 0,
        gamesAsBlack: 0,
        winsAsBlack: 0,
        totalScore: 0,
        totalD4HoldTicks: 0,
      };
      return {
        id: b.id,
        name: b.name,
        elo: eloRatings[b.id] !== undefined ? eloRatings[b.id] : Stats.INITIAL_ELO,
        stat: s,
      };
    });

    rows.sort(function (a, b) {
      return b.elo - a.elo;
    });

    el.eloTableBody.innerHTML = '';
    rows.forEach(function (row) {
      const s = row.stat;
      const winPct = s.games > 0 ? ((s.wins / s.games) * 100).toFixed(1) + '%' : '—';
      const wPct =
        s.gamesAsWhite > 0 ? ((s.winsAsWhite / s.gamesAsWhite) * 100).toFixed(1) + '%' : '—';
      const bPct =
        s.gamesAsBlack > 0 ? ((s.winsAsBlack / s.gamesAsBlack) * 100).toFixed(1) + '%' : '—';
      const avgScore = s.games > 0 ? (s.totalScore / s.games).toFixed(1) : '—';
      const avgD4 = s.games > 0 ? (s.totalD4HoldTicks / s.games).toFixed(2) : '—';

      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><strong>' +
        row.name +
        '</strong></td>' +
        '<td><span class="elo-badge">' +
        row.elo +
        '</span></td>' +
        '<td>' +
        s.games +
        '</td>' +
        '<td>' +
        winPct +
        '</td>' +
        '<td>' +
        wPct +
        '</td>' +
        '<td>' +
        bPct +
        '</td>' +
        '<td>' +
        avgScore +
        '</td>' +
        '<td>' +
        avgD4 +
        '</td>';
      el.eloTableBody.appendChild(tr);
    });
  }

  function renderRecentSimGames(games) {
    if (!games || games.length === 0) {
      el.recentSimGamesBody.innerHTML =
        '<tr><td colspan="6" class="muted-cell">Запустите серию или турнир, чтобы увидеть результаты партий.</td></tr>';
      return;
    }

    el.recentSimGamesBody.innerHTML = '';
    for (let i = games.length - 1; i >= 0; i--) {
      const g = games[i];
      const wName = Bots.getStrategyInfo(g.whiteStrategy).name;
      const bName = Bots.getStrategyInfo(g.blackStrategy).name;
      const outcome =
        g.winner === 'white'
          ? 'Победа белых'
          : g.winner === 'black'
          ? 'Победа чёрных'
          : 'Ничья';

      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td>' +
        wName +
        '</td>' +
        '<td>' +
        bName +
        '</td>' +
        '<td>' +
        outcome +
        '</td>' +
        '<td>' +
        g.whiteScore +
        ' : ' +
        g.blackScore +
        '</td>' +
        '<td>' +
        g.fullMoves +
        '</td>' +
        '<td>' +
        formatWinReason(g.winReason) +
        '</td>';
      el.recentSimGamesBody.appendChild(tr);
    }
  }

  function initSimulationController() {
    simController = Stats.createSimulationController({
      onGameFinished: function (result) {
        Stats.updateElo(eloRatings, result.whiteStrategy, result.blackStrategy, result.winner);
        Stats.saveEloRatings(eloRatings);

        Stats.recordGameIntoSummary(persistentStats, result);
        Stats.savePersistentStats(persistentStats);
      },
      onProgress: function (snap) {
        const pct = snap.totalGames > 0 ? (snap.completedGames / snap.totalGames) * 100 : 0;
        el.simProgressFill.style.width = pct.toFixed(1) + '%';
        el.simProgressCount.textContent = snap.completedGames + ' / ' + snap.totalGames;

        if (snap.running) {
          el.simStatusText.textContent = snap.paused ? 'На паузе' : 'Выполняется симуляция...';
          el.btnSimPause.disabled = false;
          el.btnSimPause.textContent = snap.paused ? 'Продолжить' : 'Остановить';
          el.btnSimReset.disabled = false;
        } else if (snap.totalGames > 0 && snap.completedGames >= snap.totalGames) {
          el.simStatusText.textContent = 'Симуляция завершена';
          el.btnSimPause.disabled = true;
          el.btnSimPause.textContent = 'Остановить';
          el.btnSimReset.disabled = false;
        } else {
          el.simStatusText.textContent = 'Готов к запуску';
          el.btnSimPause.disabled = true;
          el.btnSimPause.textContent = 'Остановить';
          el.btnSimReset.disabled = true;
        }

        renderSimulationSummary(snap.sessionSummary);
        renderEloAndStrategyTable();
        renderRecentSimGames(snap.recentGames);
      },
      onComplete: function () {
        el.simStatusText.textContent = 'Симуляция завершена';
      },
    });
  }

  function runRuleVerificationInUI() {
    const report = Tests.runAllTests();
    el.ruleTestsSummary.textContent =
      'Пройдено проверок: ' + report.passed + ' из ' + report.total + (report.failed === 0 ? ' (ошибок нет)' : '');

    el.ruleTestsList.innerHTML = '';
    report.results.forEach(function (r) {
      const li = document.createElement('li');
      li.className = 'rule-test-item';

      const pill = document.createElement('span');
      pill.className = 'test-pill ' + (r.passed ? 'pass' : 'fail');
      pill.textContent = r.passed ? 'PASS' : 'FAIL';

      const text = document.createElement('span');
      text.textContent = r.name + (r.error ? ' — ' + r.error : '');

      li.appendChild(pill);
      li.appendChild(text);
      el.ruleTestsList.appendChild(li);
    });
  }

  // ==================== ИНИЦИАЛИЗАЦИЯ И СОБЫТИЯ ====================
  function bindEvents() {
    // Навигация по вкладкам
    el.navTabs.forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        const target = tabBtn.getAttribute('data-tab');
        el.navTabs.forEach(function (b) {
          const active = b === tabBtn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        el.tabPanels.forEach(function (panel) {
          panel.classList.toggle('active', panel.id === 'tab-' + target);
        });
        if (target === 'play') {
          renderAttackArrows();
        }
      });
    });

    el.gameModeSelect.addEventListener('change', function () {
      botPaused = el.gameModeSelect.value === 'bot_vs_bot';
      syncModeControlsUI();
      renderStatusAndScores();
      maybeScheduleBotMove();
    });

    el.humanSideSelect.addEventListener('change', function () {
      selectedCoord = null;
      selectedMoves = [];
      hoveredTargetMove = null;
      syncModeControlsUI();
      renderAll();
      maybeScheduleBotMove();
    });

    el.whiteBotStrategy.addEventListener('change', renderStatusAndScores);
    el.blackBotStrategy.addEventListener('change', renderStatusAndScores);

    el.maxMovesInput.addEventListener('change', function () {
      const val = getMaxMovesFromInput();
      el.maxMovesInput.value = String(val);
      gameState.maxFullMoves = val;
      renderStatusAndScores();
    });

    el.btnNewGame.addEventListener('click', startNewGame);
    el.btnRestartGame.addEventListener('click', startNewGame);
    el.btnUndoMove.addEventListener('click', undoLastMove);

    el.toggleAttackArrows.addEventListener('change', renderAttackArrows);
    el.btnHintMove.addEventListener('click', suggestMoveHint);
    window.addEventListener('resize', renderAttackArrows);

    el.btnBotToggle.addEventListener('click', function () {
      if (!isBotModeBoth()) return;
      botPaused = !botPaused;
      syncModeControlsUI();
      if (!botPaused) {
        maybeScheduleBotMove();
      } else {
        clearBotTimer();
      }
    });

    el.btnBotStep.addEventListener('click', function () {
      if (!isBotModeBoth() || gameState.status !== 'ongoing') return;
      botPaused = true;
      clearBotTimer();
      syncModeControlsUI();
      performSingleBotMove();
    });

    // Вкладка тестирования
    el.btnSwapBots.addEventListener('click', function () {
      const ws = el.simWhiteStrategy.value;
      const wd = el.simWhiteDifficulty.value;
      el.simWhiteStrategy.value = el.simBlackStrategy.value;
      el.simWhiteDifficulty.value = el.simBlackDifficulty.value;
      el.simBlackStrategy.value = ws;
      el.simBlackDifficulty.value = wd;
    });

    el.btnRunSeries.addEventListener('click', function () {
      const count = Math.max(1, Math.min(500, parseInt(el.simGamesCount.value, 10) || 20));
      const maxMoves = Math.max(10, Math.min(1000, parseInt(el.simMaxMoves.value, 10) || 150));
      const queue = [];
      for (let i = 0; i < count; i++) {
        queue.push({
          white: {
            strategy: el.simWhiteStrategy.value,
            difficulty: el.simWhiteDifficulty.value,
          },
          black: {
            strategy: el.simBlackStrategy.value,
            difficulty: el.simBlackDifficulty.value,
          },
        });
      }
      simController.start(queue, maxMoves);
    });

    el.btnRunTournament.addEventListener('click', function () {
      const diff = el.tourDifficulty.value;
      const rounds = Math.max(1, Math.min(15, parseInt(el.tourRounds.value, 10) || 1));
      const maxMoves = Math.max(10, Math.min(1000, parseInt(el.simMaxMoves.value, 10) || 150));
      const queue = Stats.buildTournamentQueue(diff, rounds);
      simController.start(queue, maxMoves);
    });

    el.btnSimPause.addEventListener('click', function () {
      if (!simController.isRunning()) return;
      if (simController.isPaused()) {
        simController.resume();
      } else {
        simController.pause();
      }
    });

    el.btnSimReset.addEventListener('click', function () {
      simController.stop();
      renderSimulationSummary(Stats.createEmptySummary());
      renderRecentSimGames([]);
      el.simProgressFill.style.width = '0%';
      el.simProgressCount.textContent = '0 / 0';
      el.simStatusText.textContent = 'Готов к запуску';
    });

    el.btnResetElo.addEventListener('click', function () {
      eloRatings = Stats.resetEloRatings();
      renderEloAndStrategyTable();
    });

    el.btnResetStats.addEventListener('click', function () {
      persistentStats = Stats.resetPersistentStats();
      renderEloAndStrategyTable();
    });

    el.btnRunRuleTests.addEventListener('click', runRuleVerificationInUI);
  }

  function init() {
    populateSelect(el.whiteBotStrategy, Bots.BOT_STRATEGIES, 'core_invader');
    populateSelect(el.whiteBotDifficulty, Bots.DIFFICULTIES, 'medium');
    populateSelect(el.blackBotStrategy, Bots.BOT_STRATEGIES, 'strategist');
    populateSelect(el.blackBotDifficulty, Bots.DIFFICULTIES, 'medium');

    populateSelect(el.simWhiteStrategy, Bots.BOT_STRATEGIES, 'aggressor');
    populateSelect(el.simWhiteDifficulty, Bots.DIFFICULTIES, 'medium');
    populateSelect(el.simBlackStrategy, Bots.BOT_STRATEGIES, 'defender');
    populateSelect(el.simBlackDifficulty, Bots.DIFFICULTIES, 'medium');
    populateSelect(el.tourDifficulty, Bots.DIFFICULTIES, 'medium');

    initSimulationController();
    bindEvents();
    syncModeControlsUI();
    renderAll();
    renderSimulationSummary(Stats.createEmptySummary());
    renderEloAndStrategyTable();
    runRuleVerificationInUI();
  }

  init();
})();
