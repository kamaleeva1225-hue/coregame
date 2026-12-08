/**
 * tests.js — Набор автоматических тестов для проверки всех правил игры «Ядро 7×7»
 * и корректности работы ботов.
 * Запуск в Node.js: node tests.js
 * Также подключается в браузере во вкладке «Тестирование» (window.YadroTests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const Engine = require('./engine.js');
    let Bots = null;
    try {
      Bots = require('./bots.js');
    } catch (e) {
      Bots = null;
    }
    const testsApi = factory(Engine, Bots);
    if (require.main === module) {
      const report = testsApi.runAllTests();
      console.log('=== Результаты тестов правил «Ядро 7×7» ===');
      report.results.forEach(function (r) {
        console.log((r.passed ? '[PASS] ' : '[FAIL] ') + r.name + (r.error ? ' -> ' + r.error : ''));
      });
      console.log('Итого: ' + report.passed + '/' + report.total + ' пройдено.');
      if (report.failed > 0) {
        process.exit(1);
      }
    }
    module.exports = testsApi;
  } else {
    root.YadroTests = factory(root.YadroEngine, root.YadroBots || null);
  }
})(typeof self !== 'undefined' ? self : this, function (Engine, Bots) {
  'use strict';

  function assert(cond, msg) {
    if (!cond) {
      throw new Error(msg || 'Assertion failed');
    }
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error((msg || 'Mismatch') + ': ожидалось ' + expected + ', получено ' + actual);
    }
  }

  function moveCoords(moves) {
    return moves
      .map(function (m) {
        return Engine.coordToStr(m.to.col, m.to.row);
      })
      .sort();
  }

  function makeMoveStr(state, fromStr, toStr) {
    const from = Engine.strToCoord(fromStr);
    const to = Engine.strToCoord(toStr);
    return Engine.applyMove(state, { from: from, to: to });
  }

  function buildTests(botsRef) {
    const tests = [];

    tests.push({
      name: '1. Поле 7×7, цвета клеток, Ядро D4 и зона 3×3',
      run: function () {
        assertEqual(Engine.getSquareColor(0, 0), 'black', 'A1 должна быть чёрной');
        assertEqual(Engine.getSquareColor(6, 6), 'black', 'G7 должна быть чёрной');
        assertEqual(Engine.getSquareColor(0, 1), 'white', 'A2 должна быть белой');
        assertEqual(Engine.getSquareColor(1, 0), 'white', 'B1 должна быть белой');
        assert(Engine.isCore(3, 3), 'D4 должна быть Ядром');
        assert(Engine.isCentralZone(2, 2) && Engine.isCentralZone(4, 4), 'C3..E5 — центральная зона');
        assert(!Engine.isCentralZone(1, 3), 'B4 вне центральной зоны');
      },
    });

    tests.push({
      name: '2. Начальная расстановка, очки и цветовые режимы фигур',
      run: function () {
        const s = Engine.createInitialState();
        assertEqual(s.currentPlayer, 'white', 'Белые ходят первыми');
        assertEqual(s.scores.white, 6, 'Начальные очки белых = 6');
        assertEqual(s.scores.black, 6, 'Начальные очки чёрных = 6');
        assertEqual(s.pieceCounts.white, 6, 'У белых 6 фигур');
        assertEqual(s.pieceCounts.black, 6, 'У чёрных 6 фигур');

        Engine.INITIAL_WHITE.forEach(function (coord) {
          const p = Engine.strToCoord(coord);
          const piece = s.board[p.row][p.col];
          assert(piece && piece.owner === 'white', 'Белая фигура на ' + coord);
          assertEqual(
            piece.colorMode,
            Engine.getSquareColor(p.col, p.row),
            'Режим фигуры на ' + coord
          );
        });

        Engine.INITIAL_BLACK.forEach(function (coord) {
          const p = Engine.strToCoord(coord);
          const piece = s.board[p.row][p.col];
          assert(piece && piece.owner === 'black', 'Чёрная фигура на ' + coord);
          assertEqual(
            piece.colorMode,
            Engine.getSquareColor(p.col, p.row),
            'Режим фигуры на ' + coord
          );
        });
      },
    });

    tests.push({
      name: '3. Обычное диагональное движение и запреты',
      run: function () {
        const s = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A1', owner: 'white', colorMode: 'black' },
            { pos: 'B2', owner: 'black' }, // враг на B2 — нельзя занять обычным ходом
            { pos: 'A2', owner: 'white', colorMode: 'white' },
            { pos: 'B3', owner: 'white' }, // своя на B3 — нельзя занять
            { pos: 'F2', owner: 'white', colorMode: 'black' },
          ],
        });

        const movesA1 = Engine.getLegalMovesForPiece(s, 0, 0);
        assertEqual(movesA1.length, 0, 'A1 не может занять вражескую B2 или выйти за доску');

        const movesA2 = Engine.getLegalMovesForPiece(s, 0, 1);
        assertEqual(moveCoords(movesA2).join(','), 'B1', 'A2 может пойти только на B1, но не на свою B3');

        // Проверка несоответствия цветового режима (если у фигуры режим white на чёрной клетке)
        const sMismatch = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [{ pos: 'A1', owner: 'white', colorMode: 'white' }],
        });
        assertEqual(
          Engine.getLegalMovesForPiece(sMismatch, 0, 0).length,
          0,
          'Фигура в белом режиме не может пойти на чёрную клетку B2'
        );
      },
    });

    tests.push({
      name: '4. Вход на Ядро D4: из 3×3, независимость от цвета, захват врага, запрет для своей',
      run: function () {
        // Вход по прямой с белой клетки D3 на D4 (с захватом чёрной фигуры на D4)
        let s = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D3', owner: 'white' }, // белая клетка, белый режим
            { pos: 'D4', owner: 'black' },
          ],
        });
        const movesD3 = moveCoords(Engine.getLegalMovesForPiece(s, 3, 2));
        assert(movesD3.indexOf('D4') !== -1, 'Фигура на D3 (белый режим) может войти на D4 и захватить врага');

        s = makeMoveStr(s, 'D3', 'D4');
        assertEqual(s.board[3][3].owner, 'white', 'Белая фигура заняла D4');
        assertEqual(s.scores.white, 7, 'Захват на D4: +1 очко атакующему');
        assertEqual(s.scores.black, 5, 'Захват на D4: -1 очко противнику');
        assertEqual(s.pieceCounts.black, 0, 'Чёрная фигура удалена');
        assertEqual(s.status, 'win', 'Захват последней фигуры завершает партию победой');

        // Запрет входа на D4, если там своя фигура
        const sOwn = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D3', owner: 'white' },
            { pos: 'D4', owner: 'white' },
            { pos: 'B2', owner: 'white' },
          ],
        });
        assert(
          moveCoords(Engine.getLegalMovesForPiece(sOwn, 3, 2)).indexOf('D4') === -1,
          'Нельзя войти на D4, если там своя фигура'
        );
        assert(
          moveCoords(Engine.getLegalMovesForPiece(sOwn, 1, 1)).indexOf('D4') === -1,
          'Фигура вне 3×3 не может войти на D4'
        );
      },
    });

    tests.push({
      name: '5. Выход с Ядра D4: 8 направлений, запрет приземления на врага/свою, смена цветового режима',
      run: function () {
        let s = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D4', owner: 'white', colorMode: 'black' },
            { pos: 'C3', owner: 'white' }, // своя на C3 — выход запрещён
            { pos: 'E5', owner: 'black' }, // враг на E5 — обычное приземление запрещено!
            { pos: 'G7', owner: 'black' },
          ],
        });
        const exits = moveCoords(Engine.getLegalMovesForPiece(s, 3, 3));
        assertEqual(
          exits.join(','),
          'C4,C5,D3,D5,E3,E4',
          'Выход возможен только на 6 пустых клеток вокруг D4 (ни на свою C3, ни на врага E5)'
        );

        // Выходим по прямой на белую клетку D3 -> режим должен смениться на white
        s = makeMoveStr(s, 'D4', 'D3');
        assertEqual(s.board[2][3].colorMode, 'white', 'После выхода на D3 режим стал белым');

        // Ход чёрных
        s = makeMoveStr(s, 'G7', 'F6');
        // Теперь белая фигура на D3 (в белом режиме) может пойти по диагонали на E2 (белая), C2 (белая), E4 (белая), C4 (белая), и на D4
        const movesAfterExit = moveCoords(Engine.getLegalMovesForPiece(s, 3, 2));
        assert(movesAfterExit.indexOf('E2') !== -1 && movesAfterExit.indexOf('C2') !== -1, 'Белый режим после выхода позволяет ходить по белым диагоналям');
      },
    });

    tests.push({
      name: '6. Боковой захват: обычный ход, диагональный вход на D4, диагональный выход из D4, прямые без захвата',
      run: function () {
        // 6a. Обычный диагональный ход A1 -> B2, двойной захват на A2 и B1
        let s1 = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'A2', owner: 'black' },
            { pos: 'B1', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        s1 = makeMoveStr(s1, 'A1', 'B2');
        assertEqual(s1.board[1][0], null, 'A2 захвачена сбоку');
        assertEqual(s1.board[0][1], null, 'B1 захвачена сбоку');
        assertEqual(s1.scores.white, 8, 'Двойной боковой захват: +2 очка белым');
        assertEqual(s1.scores.black, 4, 'Двойной боковой захват: -2 очка чёрным');

        // 6b. Свои фигуры не захватываются сбоку
        let sOwn = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'A2', owner: 'white' },
            { pos: 'B1', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sOwn = makeMoveStr(sOwn, 'A1', 'B2');
        assert(sOwn.board[1][0] !== null, 'Своя фигура на A2 не захвачена');
        assertEqual(sOwn.board[0][1], null, 'Вражеская фигура на B1 захвачена');
        assertEqual(sOwn.scores.white, 7, '+1 очко только за врага');

        // 6c. Диагональный вход на D4: C3 -> D4 захватывает D4 + боковые C4 и D3
        let sEntry = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'C3', owner: 'white' },
            { pos: 'C4', owner: 'black' },
            { pos: 'D3', owner: 'black' },
            { pos: 'D4', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sEntry = makeMoveStr(sEntry, 'C3', 'D4');
        assertEqual(sEntry.board[3][2], null, 'Боковая C4 захвачена при диагональном входе на D4');
        assertEqual(sEntry.board[2][3], null, 'Боковая D3 захвачена при диагональном входе на D4');
        assertEqual(sEntry.board[3][3].owner, 'white', 'D4 занята белой фигурой');
        assertEqual(sEntry.scores.white, 9, 'Захват D4 + 2 боковых = +3 очка');

        // 6d. Диагональный выход из D4: D4 -> E5 захватывает D5 и E4
        let sExitDiag = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D4', owner: 'white' },
            { pos: 'D5', owner: 'black' },
            { pos: 'E4', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sExitDiag = makeMoveStr(sExitDiag, 'D4', 'E5');
        assertEqual(sExitDiag.board[4][3], null, 'D5 захвачена при диагональном выходе D4->E5');
        assertEqual(sExitDiag.board[3][4], null, 'E4 захвачена при диагональном выходе D4->E5');
        assertEqual(sExitDiag.scores.white, 8, '+2 очка за боковые захваты при выходе из D4');

        // 6e. Прямой вход и прямой выход из D4 НЕ делают боковых захватов
        let sStraight = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D3', owner: 'white' },
            { pos: 'C3', owner: 'black' },
            { pos: 'E3', owner: 'black' },
            { pos: 'C4', owner: 'black' },
            { pos: 'E4', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sStraight = makeMoveStr(sStraight, 'D3', 'D4');
        assertEqual(sStraight.scores.white, 6, 'Прямой вход D3->D4 не даёт боковых захватов');
        sStraight = makeMoveStr(sStraight, 'G7', 'F6');
        // За удержание D4 белые получили +1 очко (стало 7), при этом боковые фигуры целы
        assertEqual(sStraight.scores.white, 7, '+1 за удержание D4 после хода чёрных');
        sStraight = makeMoveStr(sStraight, 'D4', 'D5');
        assertEqual(sStraight.scores.white, 7, 'Прямой выход D4->D5 не даёт боковых захватов');
        assert(sStraight.board[2][2] !== null && sStraight.board[2][4] !== null, 'C3 и E3 не захвачены при прямом входе');
        assert(sStraight.board[3][2] !== null && sStraight.board[3][4] !== null, 'C4 и E4 не захвачены при прямом выходе');
      },
    });

    tests.push({
      name: '7. Начисление очков за удержание Ядра D4 и отрицательный счёт без поражения',
      run: function () {
        let s = Engine.createCustomState({
          currentPlayer: 'white',
          whiteScore: 6,
          blackScore: 0, // проверка отрицательного счёта
          pieces: [
            { pos: 'D3', owner: 'white' },
            { pos: 'A1', owner: 'white' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        // Белые заходят на D4 — сразу очки не начисляются
        s = makeMoveStr(s, 'D3', 'D4');
        assertEqual(s.scores.white, 6, 'За само попадание на D4 очки не начисляются');

        // Чёрные делают ход (не захватывают D4) -> очередь возвращается белым -> +1 очко
        s = makeMoveStr(s, 'G7', 'F6');
        assertEqual(s.scores.white, 7, 'Удержание D4 до следующего хода белых даёт +1 очко');

        // Белые оставляют фигуру на D4, двигая другую (A1 -> B2)
        s = makeMoveStr(s, 'A1', 'B2');
        assertEqual(s.scores.white, 7, 'После хода другой фигурой очко ещё не начисляется');

        // Чёрные снова не захватывают D4 -> второй цикл удержания: +1 очко
        s = makeMoveStr(s, 'F6', 'G7');
        assertEqual(s.scores.white, 8, 'Повторный цикл удержания D4 даёт ещё +1 очко');

        // Если враг захватывает D4, очко за цикл не даётся
        let sCap = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'D3', owner: 'white' },
            { pos: 'A1', owner: 'white' },
            { pos: 'D5', owner: 'black' },
          ],
        });
        sCap = makeMoveStr(sCap, 'D3', 'D4');
        sCap = makeMoveStr(sCap, 'D5', 'D4'); // чёрные захватили D4
        assertEqual(sCap.scores.white, 5, 'У белых -1 за потерю фигуры и 0 за удержание');
        assertEqual(sCap.scores.black, 7, 'Чёрные получили +1 за захват');

        // Проверка 0 и отрицательного счёта: партия продолжается
        let sNeg = Engine.createCustomState({
          currentPlayer: 'white',
          whiteScore: 6,
          blackScore: 0,
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'A2', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sNeg = makeMoveStr(sNeg, 'A1', 'B2');
        assertEqual(sNeg.scores.black, -1, 'Счёт стал -1');
        assertEqual(sNeg.status, 'ongoing', 'Отрицательный счёт не означает автоматическое поражение');
      },
    });

    tests.push({
      name: '8. Все 3 условия победы и запрет пропуска хода',
      run: function () {
        // 8a. Победа по достижению 10 очков (через удержание D4)
        let sPts = Engine.createCustomState({
          currentPlayer: 'white',
          whiteScore: 9,
          blackScore: 6,
          pieces: [
            { pos: 'D4', owner: 'white' },
            { pos: 'A1', owner: 'white' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sPts = makeMoveStr(sPts, 'A1', 'B2');
        sPts = makeMoveStr(sPts, 'G7', 'F6');
        assertEqual(sPts.scores.white, 10, 'Удержание D4 довело счёт до 10');
        assertEqual(sPts.status, 'win', 'Победа по достижению 10 очков');
        assertEqual(sPts.winner, 'white', 'Победили белые');
        assertEqual(sPts.winReason, 'points', 'Причина победы: points');

        // 8b. Победа по захвату всех фигур (уже проверено в тесте 4, но проверим отдельно через боковой захват)
        let sElim = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'A2', owner: 'black' },
          ],
        });
        sElim = makeMoveStr(sElim, 'A1', 'B2');
        assertEqual(sElim.status, 'win', 'Победа при захвате всех фигур');
        assertEqual(sElim.winReason, 'elimination', 'Причина: elimination');

        // 8c. Победа при отсутствии законных ходов у соперника
        // Чёрная фигура в углу A1 (чёрный режим), белые на B2 (блокирует B2) и A3 (для хода белых).
        let sStale = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A3', owner: 'white' },
            { pos: 'A1', owner: 'black' }, // единственный ход чёрной фигуры — B2
          ],
        });
        // Белая A3 -> B2 перекрывает единственный ход чёрной фигуры A1!
        sStale = makeMoveStr(sStale, 'A3', 'B2');
        assertEqual(sStale.status, 'win', 'Чёрные без законных ходов -> победа белых');
        assertEqual(sStale.winner, 'white', 'Победитель — белые');
        assertEqual(sStale.winReason, 'no_moves', 'Причина: no_moves');

        // 8d. Если одна фигура заблокирована, а вторая может ходить — игра продолжается
        let sCont = Engine.createCustomState({
          currentPlayer: 'white',
          pieces: [
            { pos: 'A3', owner: 'white' },
            { pos: 'A1', owner: 'black' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sCont = makeMoveStr(sCont, 'A3', 'B2');
        assertEqual(sCont.status, 'ongoing', 'A1 заблокирована, но G7 может ходить — игра продолжается');
      },
    });

    tests.push({
      name: '9. Повторение ходов разрешено и итог при лимите ходов (очки -> D4 -> ничья)',
      run: function () {
        // 9a. Равные очки и пустое D4 -> ничья
        let s = Engine.createCustomState({
          currentPlayer: 'white',
          maxFullMoves: 2,
          whiteScore: 6,
          blackScore: 6,
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        s = makeMoveStr(s, 'A1', 'B2');
        s = makeMoveStr(s, 'G7', 'F6');
        assertEqual(s.fullMoveCount, 1, 'Завершён 1 полный ход');
        assertEqual(s.status, 'ongoing', 'Партия продолжается');

        // Повторение (возврат на прежние клетки без штрафа) — Полный ход 2
        s = makeMoveStr(s, 'B2', 'A1');
        assertEqual(s.status, 'ongoing', 'После хода белых на 2-м ходу партия ещё идёт');
        s = makeMoveStr(s, 'F6', 'G7');
        assertEqual(s.fullMoveCount, 2, 'Завершён 2-й полный ход');
        assertEqual(s.status, 'draw', 'При равенстве очков и пустом D4 объявляется ничья');
        assertEqual(s.winReason, 'move_limit', 'Причина: move_limit');

        // 9b. Перевес по очкам при лимите ходов -> победа лидера по очкам
        let sPts = Engine.createCustomState({
          currentPlayer: 'white',
          maxFullMoves: 1,
          whiteScore: 6,
          blackScore: 8,
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'G7', owner: 'black' },
          ],
        });
        sPts = makeMoveStr(sPts, 'A1', 'B2');
        sPts = makeMoveStr(sPts, 'G7', 'F6');
        assertEqual(sPts.status, 'win', 'Перевес по очкам при лимите даёт победу');
        assertEqual(sPts.winner, 'black', 'Побеждают чёрные (8 > 6)');
        assertEqual(sPts.winReason, 'move_limit_points', 'Причина: move_limit_points');

        // 9c. Равенство очков, но фишка на D4 -> победа владельца фишки на D4
        let sCore = Engine.createCustomState({
          currentPlayer: 'white',
          maxFullMoves: 1,
          whiteScore: 7,
          blackScore: 7,
          pieces: [
            { pos: 'A1', owner: 'white' },
            { pos: 'D5', owner: 'black' },
          ],
        });
        sCore = makeMoveStr(sCore, 'A1', 'B2');
        sCore = makeMoveStr(sCore, 'D5', 'D4');
        assertEqual(sCore.status, 'win', 'При равенстве очков побеждает владелец фигуры на D4');
        assertEqual(sCore.winner, 'black', 'На D4 стоит чёрная фигура -> побеждают чёрные');
        assertEqual(sCore.winReason, 'move_limit_core', 'Причина: move_limit_core');
      },
    });

    tests.push({
      name: '10. Отклонение незаконных ходов',
      run: function () {
        const s = Engine.createInitialState();
        let threw = false;
        try {
          // A1 не может ходить по прямой на A2 (тем более там своя фигура)
          makeMoveStr(s, 'A1', 'A2');
        } catch (e) {
          threw = true;
        }
        assert(threw, 'Незаконный ход должен отклоняться исключением');
      },
    });

    if (botsRef) {
      tests.push({
        name: '11. Все 5 стратегий ботов всегда возвращают только законные ходы',
        run: function () {
          const strategies = botsRef.BOT_STRATEGIES.map(function (b) {
            return b.id;
          });
          assert(strategies.length >= 5, 'Должно быть минимум 5 ботов');

          let s = Engine.createInitialState({ maxFullMoves: 25 });
          let ply = 0;
          while (s.status === 'ongoing' && ply < 20) {
            const strat = strategies[ply % strategies.length];
            const move = botsRef.chooseMove(s, strat, 'medium');
            const legal = Engine.findMatchingLegalMove(s, move);
            assert(legal !== null, 'Бот ' + strat + ' выбрал незаконный ход!');
            s = Engine.applyMove(s, legal);
            ply++;
          }
          assert(ply > 0, 'Боты совершили хотя бы несколько ходов');
        },
      });
    }

    return tests;
  }

  function runAllTests() {
    const tests = buildTests(botsRefFallback());
    const results = [];
    let passed = 0;
    let failed = 0;

    for (let i = 0; i < tests.length; i++) {
      const t = tests[i];
      try {
        t.run();
        passed++;
        results.push({ name: t.name, passed: true, error: null });
      } catch (err) {
        failed++;
        results.push({
          name: t.name,
          passed: false,
          error: err && err.message ? err.message : String(err),
        });
      }
    }

    return {
      total: tests.length,
      passed: passed,
      failed: failed,
      results: results,
    };
  }

  function botsRefFallback() {
    if (Bots) return Bots;
    if (typeof self !== 'undefined' && self.YadroBots) return self.YadroBots;
    return null;
  }

  return {
    runAllTests: runAllTests,
  };
});
