/* Chinese Chess AI core: evaluation + iterative-deepening alpha-beta search.
 * Depends on ChessRules (legalMoves, applyMove, isInCheck, boardKey) and ChessOpenings.
 * Board: 90 cells, index r*9+c, r=0 Black back rank, r=9 Red back rank.
 */
(function (root) {
  'use strict';

  var MATERIAL = { K: 10000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };
  var BUDGETS = { easy: 100, normal: 250, hard: 600, master: 1200 };
  var MAX_DEPTH = { easy: 2, normal: 4, hard: 6, master: 8 };
  var INF = 1000000;
  var MATE = 100000;
  var Q_MAX_PLY = 8;
  var TT_MAX = 60000;

  // PSTs are stored in "own side" orientation: row 0 = own back rank, row 9 = enemy back rank.
  // For a Red piece at board row r use row 9-r; for a Black piece use row r.
  var PST = {
    K: [
      0, 0, 0, 6, 10, 6, 0, 0, 0,
      0, 0, 0, 4, 8, 4, 0, 0, 0,
      0, 0, 0, 2, 5, 2, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0
    ],
    A: [
      0, 0, 0, 6, 10, 6, 0, 0, 0,
      0, 0, 0, 6, 10, 6, 0, 0, 0,
      0, 0, 0, 8, 12, 8, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0
    ],
    B: [
      0, 0, 4, 0, 0, 0, 4, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 6, 0, 0, 0, 6, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      4, 0, 0, 0, 8, 0, 0, 0, 4,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0
    ],
    N: [
      -20, -10, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 6, 8, 8, 8, 6, 0, -10,
      -10, 2, 8, 12, 14, 12, 8, 2, -10,
      -10, 2, 10, 14, 16, 14, 10, 2, -10,
      -10, 2, 10, 16, 18, 16, 10, 2, -10,
      -10, 4, 10, 14, 16, 14, 10, 4, -10,
      -10, 2, 8, 12, 12, 12, 8, 2, -10,
      -12, -6, 2, 4, 4, 4, 2, -6, -12,
      -20, -10, -10, -10, -10, -10, -10, -10, -20
    ],
    R: [
      0, 0, 2, 6, 10, 6, 2, 0, 0,
      0, 0, 2, 6, 10, 6, 2, 0, 0,
      0, 0, 2, 6, 10, 6, 2, 0, 0,
      0, 0, 2, 8, 12, 8, 2, 0, 0,
      0, 0, 4, 10, 14, 10, 4, 0, 0,
      0, 0, 4, 10, 14, 10, 4, 0, 0,
      0, 0, 4, 10, 14, 10, 4, 0, 0,
      0, 0, 4, 10, 14, 10, 4, 0, 0,
      4, 4, 8, 14, 18, 14, 8, 4, 4,
      0, 0, 2, 6, 8, 6, 2, 0, 0
    ],
    C: [
      0, 0, 0, 4, 8, 4, 0, 0, 0,
      0, 2, 2, 4, 8, 4, 2, 2, 0,
      0, 0, 4, 6, 10, 6, 4, 0, 0,
      0, 2, 4, 8, 10, 8, 4, 2, 0,
      0, 0, 4, 8, 12, 8, 4, 0, 0,
      0, 2, 6, 8, 12, 8, 6, 2, 0,
      0, 2, 4, 6, 10, 6, 4, 2, 0,
      0, 2, 2, 4, 8, 4, 2, 2, 0,
      2, 2, 2, 4, 8, 4, 2, 2, 2,
      0, 0, 0, 2, 4, 2, 0, 0, 0
    ],
    P: [
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 2, 2, 4, 2, 2, 0, 0,
      2, 0, 4, 8, 10, 8, 4, 0, 2,
      4, 0, 8, 12, 16, 12, 8, 0, 4,
      6, 0, 10, 16, 20, 16, 10, 0, 6,
      8, 0, 12, 18, 24, 18, 12, 0, 8,
      4, 0, 8, 12, 16, 12, 8, 0, 4,
      0, 0, 0, 0, 0, 0, 0, 0, 0
    ]
  };

  function now() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function otherSide(side) { return side === 'r' ? 'b' : 'r'; }

  function sameMove(a, b) {
    return !!a && !!b && a.from === b.from && a.to === b.to;
  }

  function evaluate(board, side) {
    var score = 0;
    for (var sq = 0; sq < 90; sq++) {
      var piece = board[sq];
      if (!piece) continue;
      var row = (sq / 9) | 0;
      var col = sq % 9;
      var isRed = piece.charAt(0) === 'r';
      var ownRow = isRed ? 9 - row : row;
      var type = piece.charAt(1);
      var val = MATERIAL[type] + PST[type][ownRow * 9 + col];
      if (type === 'P' && (isRed ? row <= 4 : row >= 5)) val += 80;
      score += (isRed === (side === 'r')) ? val : -val;
    }
    return score;
  }

  function chooseMove(board, side, opts) {
    opts = opts || {};
    var start = now();
    var rules = root.ChessRules || (typeof window !== 'undefined' ? window.ChessRules : null);
    var openings = root.ChessOpenings || (typeof window !== 'undefined' ? window.ChessOpenings : null);
    if (!rules || typeof rules.legalMoves !== 'function' || typeof rules.applyMove !== 'function') {
      throw new Error('ChessAI requires ChessRules');
    }
    var legal = rules.legalMoves(board, side);
    if (!legal || legal.length === 0) return null;

    var difficulty = BUDGETS[opts.difficulty] ? opts.difficulty : 'normal';
    var requested = opts.timeBudgetMs;
    var budget = (typeof requested === 'number' && isFinite(requested) && requested > 0)
      ? Math.min(10000, Math.max(10, requested))
      : BUDGETS[difficulty];
    var deadline = start + budget;
    var opponent = typeof rules.opponent === 'function' ? rules.opponent(side) : otherSide(side);

    function finish(move, score, depth, nodes) {
      return { from: move.from, to: move.to, score: score, depth: depth, nodes: nodes, elapsedMs: now() - start };
    }

    // Instant book response when the opening matches.
    var book = [];
    if (openings) {
      var history = opts.moveList || opts.history;
      if (Array.isArray(history) && typeof openings.match === 'function') {
        book = openings.match(history) || [];
      }
      if (book.length === 0 && typeof openings.matchBoard === 'function') {
        book = openings.matchBoard(board) || [];
      }
    }
    var bookLegal = [];
    for (var bi = 0; bi < book.length; bi++) {
      for (var li = 0; li < legal.length; li++) {
        if (sameMove(book[bi], legal[li])) { bookLegal.push(legal[li]); break; }
      }
    }
    if (bookLegal.length > 0) {
      var pick = bookLegal[0];
      if (difficulty === 'easy' && bookLegal.length > 1) {
        pick = bookLegal[(Math.random() * bookLegal.length) | 0];
      }
      return finish(pick, 0, 0, 0);
    }

    var nodes = 0;
    var aborted = false;
    var tt = Object.create(null);
    var ttCount = 0;
    var boardKeyFn = typeof rules.boardKey === 'function'
      ? rules.boardKey
      : function (b) { return b.join(''); };
    var isInCheck = typeof rules.isInCheck === 'function' ? rules.isInCheck : function () { return false; };

    function checkTime(force) {
      if (aborted) return true;
      if (!force && (nodes & 255) !== 0) return false;
      if (now() >= deadline) { aborted = true; return true; }
      return false;
    }

    function pieceType(move, b) {
      return (move.piece || b[move.from] || '?').charAt(1);
    }

    // Most Valuable Victim - Least Valuable Attacker, with transposition/killer priority.
    function orderMoves(b, moves, pvMove, killer) {
      var scored = new Array(moves.length);
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i];
        var victim = b[m.to];
        var score = 0;
        if (sameMove(pvMove, m)) {
          score = 1000000;
        } else if (victim) {
          score = 100000 + (MATERIAL[victim.charAt(1)] || 0) * 16 - (MATERIAL[pieceType(m, b)] || 0);
        } else if (sameMove(killer, m)) {
          score = 50000;
        }
        scored[i] = { move: m, score: score };
      }
      scored.sort(function (a, b2) { return b2.score - a.score; });
      return scored;
    }

    function quiesce(b, me, alpha, beta, qply) {
      nodes++;
      if (checkTime(false)) return 0;
      var stand = evaluate(b, me);
      if (qply <= 0 || stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      var moves = rules.legalMoves(b, me);
      if (!moves || moves.length === 0) return stand;
      var captures = [];
      for (var i = 0; i < moves.length; i++) {
        if (b[moves[i].to]) captures.push(moves[i]);
      }
      if (captures.length === 0) return alpha;
      var ordered = orderMoves(b, captures, null, null);
      for (var j = 0; j < ordered.length; j++) {
        var m = ordered[j].move;
        var score = -quiesce(rules.applyMove(b, m), other(me), -beta, -alpha, qply - 1);
        if (aborted) return 0;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    function other(s) { return s === side ? opponent : side; }

    function search(b, me, depth, alpha, beta, ply) {
      nodes++;
      if (checkTime(false)) return 0;
      if (depth <= 0) return quiesce(b, me, alpha, beta, Q_MAX_PLY);

      var key = boardKeyFn(b) + '|' + me;
      var entry = tt[key];
      var ttMove = null;
      if (entry) {
        ttMove = entry.move;
        if (entry.depth >= depth) {
          if (entry.flag === 0) return entry.score;
          if (entry.flag === 1 && entry.score >= beta) return entry.score;
          if (entry.flag === 2 && entry.score <= alpha) return entry.score;
        }
      }

      var moves = rules.legalMoves(b, me);
      if (!moves || moves.length === 0) {
        return isInCheck(b, me) ? -MATE + ply : 0;
      }
      var origAlpha = alpha;
      var ordered = orderMoves(b, moves, ttMove, killers[ply]);
      var best = -INF;
      var bestMove = null;
      for (var i = 0; i < ordered.length; i++) {
        var m = ordered[i].move;
        var score = -search(rules.applyMove(b, m), other(me), depth - 1, -beta, -alpha, ply + 1);
        if (aborted) return 0;
        if (score > best) { best = score; bestMove = m; }
        if (score > alpha) alpha = score;
        if (alpha >= beta) {
          if (!b[m.to]) killers[ply] = m;
          break;
        }
      }
      if (ttCount >= TT_MAX) { tt = Object.create(null); ttCount = 0; }
      tt[key] = {
        depth: depth,
        score: best,
        flag: best <= origAlpha ? 2 : (best >= beta ? 1 : 0),
        move: bestMove
      };
      ttCount++;
      return best;
    }

    var killers = new Array(MAX_DEPTH[difficulty] + Q_MAX_PLY + 4);
    var bestMove = legal[0];
    var bestScore = -INF;
    var completedDepth = 0;
    var rootScores = [];
    var maxDepth = MAX_DEPTH[difficulty];

    for (var depth = 1; depth <= maxDepth; depth++) {
      var iterBest = null;
      var iterScore = -INF;
      var scores = [];
      var alpha = -INF;
      var beta = INF;
      var orderedRoot = orderMoves(board, legal, bestMove, null);
      for (var i = 0; i < orderedRoot.length; i++) {
        if (checkTime(true)) break;
        var m = orderedRoot[i].move;
        var score = -search(rules.applyMove(board, m), opponent, depth - 1, -beta, -alpha, 1);
        if (aborted) break;
        scores.push({ move: m, score: score });
        if (score > iterScore) { iterScore = score; iterBest = m; }
        if (score > alpha) alpha = score;
      }
      if (aborted) break;
      bestMove = iterBest;
      bestScore = iterScore;
      rootScores = scores;
      completedDepth = depth;
      if (Math.abs(iterScore) > MATE - 100) break;
    }

    // Easy mode: pick randomly among near-best moves to allow inaccuracies.
    if (difficulty === 'easy' && rootScores.length > 1) {
      var threshold = bestScore - 140;
      var pool = [];
      for (var k = 0; k < rootScores.length; k++) {
        if (rootScores[k].score >= threshold) pool.push(rootScores[k]);
      }
      if (pool.length > 0) {
        var chosen = pool[(Math.random() * pool.length) | 0];
        bestMove = chosen.move;
        bestScore = chosen.score;
      }
    }

    return finish(bestMove, bestScore, completedDepth, nodes);
  }

  var api = { chooseMove: chooseMove, evaluate: evaluate, BUDGETS: BUDGETS, MATERIAL: MATERIAL, PST: PST };
  root.ChessAI = api;
  if (typeof window !== 'undefined' && window !== root) window.ChessAI = api;
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis));
