/* Chinese Chess opening book (coordinate based, 9x10 board, index = r * 9 + c).
 * r = 0 is Black's back rank, r = 9 is Red's back rank; c = 0..8 left to right.
 * Each line stores plies alternating Red, Black, starting from the initial board.
 */
(function (root) {
  'use strict';

  function idx(r, c) { return r * 9 + c; }

  // Named opening lines with coordinate sequences and Chinese notation for reference.
  var BOOK = [
    {
      name: '中炮对屏风马',
      notation: ['炮二平五', '马8进7', '马二进三', '车9平8', '车一平二', '马2进3'],
      moves: [
        { from: idx(7, 7), to: idx(7, 4) }, // 炮二平五
        { from: idx(0, 7), to: idx(2, 6) }, // 马8进7
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(0, 8), to: idx(0, 7) }, // 车9平8
        { from: idx(9, 8), to: idx(9, 7) }, // 车一平二
        { from: idx(0, 1), to: idx(2, 2) }  // 马2进3
      ]
    },
    {
      name: '飞相局',
      notation: ['相三进五', '炮8平5', '马二进三', '马8进7', '车一平二', '车9平8'],
      moves: [
        { from: idx(9, 6), to: idx(7, 4) }, // 相三进五
        { from: idx(2, 7), to: idx(2, 4) }, // 炮8平5
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(0, 7), to: idx(2, 6) }, // 马8进7
        { from: idx(9, 8), to: idx(9, 7) }, // 车一平二
        { from: idx(0, 8), to: idx(0, 7) }  // 车9平8
      ]
    },
    {
      name: '仙人指路',
      notation: ['兵七进一', '卒7进1', '炮二平五', '马8进7', '马二进三', '马2进3'],
      moves: [
        { from: idx(6, 2), to: idx(5, 2) }, // 兵七进一
        { from: idx(3, 6), to: idx(4, 6) }, // 卒7进1
        { from: idx(7, 7), to: idx(7, 4) }, // 炮二平五
        { from: idx(0, 7), to: idx(2, 6) }, // 马8进7
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(0, 1), to: idx(2, 2) }  // 马2进3
      ]
    },
    {
      name: '起马局',
      notation: ['马二进三', '卒7进1', '兵七进一', '马8进7', '马八进七', '车9平8'],
      moves: [
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(3, 6), to: idx(4, 6) }, // 卒7进1
        { from: idx(6, 2), to: idx(5, 2) }, // 兵七进一
        { from: idx(0, 7), to: idx(2, 6) }, // 马8进7
        { from: idx(9, 1), to: idx(7, 2) }, // 马八进七
        { from: idx(0, 8), to: idx(0, 7) }  // 车9平8
      ]
    },
    {
      name: '顺手炮',
      notation: ['炮二平五', '炮8平5', '马二进三', '马8进7', '车一平二', '车9平8'],
      moves: [
        { from: idx(7, 7), to: idx(7, 4) }, // 炮二平五
        { from: idx(2, 7), to: idx(2, 4) }, // 炮8平5
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(0, 7), to: idx(2, 6) }, // 马8进7
        { from: idx(9, 8), to: idx(9, 7) }, // 车一平二
        { from: idx(0, 8), to: idx(0, 7) }  // 车9平8
      ]
    },
    {
      name: '反宫马',
      notation: ['炮二平五', '马2进3', '马二进三', '炮8平6', '车一平二', '马8进7'],
      moves: [
        { from: idx(7, 7), to: idx(7, 4) }, // 炮二平五
        { from: idx(0, 1), to: idx(2, 2) }, // 马2进3
        { from: idx(9, 7), to: idx(7, 6) }, // 马二进三
        { from: idx(2, 7), to: idx(2, 5) }, // 炮8平6
        { from: idx(9, 8), to: idx(9, 7) }, // 车一平二
        { from: idx(0, 7), to: idx(2, 6) }  // 马8进7
      ]
    }
  ];

  function sameMove(a, b) {
    return !!a && !!b && a.from === b.from && a.to === b.to;
  }

  // Return next moves of all lines whose leading sequence matches moveList.
  function match(moveList) {
    if (!Array.isArray(moveList)) return [];
    var candidates = [];
    var seen = Object.create(null);
    for (var i = 0; i < BOOK.length; i++) {
      var line = BOOK[i].moves;
      if (moveList.length >= line.length) continue;
      var ok = true;
      for (var j = 0; j < moveList.length; j++) {
        if (!sameMove(moveList[j], line[j])) { ok = false; break; }
      }
      if (!ok) continue;
      var next = line[moveList.length];
      var key = next.from + '-' + next.to;
      if (!seen[key]) {
        seen[key] = true;
        candidates.push({ from: next.from, to: next.to });
      }
    }
    return candidates;
  }

  function initialBoard() {
    var rules = root.ChessRules;
    if (rules && typeof rules.createBoard === 'function') return rules.createBoard();
    var b = new Array(90).fill(0);
    var back = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
    for (var c = 0; c < 9; c++) {
      b[idx(0, c)] = 'b' + back[c];
      b[idx(9, c)] = 'r' + back[c];
    }
    b[idx(2, 1)] = 'bC'; b[idx(2, 7)] = 'bC';
    b[idx(7, 1)] = 'rC'; b[idx(7, 7)] = 'rC';
    for (var p = 0; p < 9; p += 2) {
      b[idx(3, p)] = 'bP';
      b[idx(6, p)] = 'rP';
    }
    return b;
  }

  function boardKey(board) {
    var rules = root.ChessRules;
    if (rules && typeof rules.boardKey === 'function') return rules.boardKey(board);
    var s = '';
    for (var i = 0; i < 90; i++) s += board[i] || '.';
    return s;
  }

  function step(board, move) {
    var rules = root.ChessRules;
    if (rules && typeof rules.applyMove === 'function') {
      return rules.applyMove(board, { from: move.from, to: move.to });
    }
    var next = board.slice();
    next[move.to] = next[move.from];
    next[move.from] = 0;
    return next;
  }

  // Cached prefix boards allow book lookup from a board alone (no move history needed).
  var prefixCache = null;
  function buildPrefixCache() {
    var cache = Object.create(null);
    for (var i = 0; i < BOOK.length; i++) {
      var moves = BOOK[i].moves;
      var board = initialBoard();
      for (var ply = 0; ply < moves.length; ply++) {
        var key = boardKey(board);
        if (!cache[key]) cache[key] = [];
        var mv = moves[ply];
        if (!cache[key].some(function (m) { return m.from === mv.from && m.to === mv.to; })) {
          cache[key].push({ from: mv.from, to: mv.to });
        }
        board = step(board, mv);
      }
    }
    prefixCache = cache;
  }

  // Return candidate next moves when only the current board is available.
  function matchBoard(board) {
    if (!Array.isArray(board) || board.length < 90) return [];
    if (!prefixCache) buildPrefixCache();
    var found = prefixCache[boardKey(board)];
    return found ? found.map(function (m) { return { from: m.from, to: m.to }; }) : [];
  }

  var api = { BOOK: BOOK, match: match, matchBoard: matchBoard };
  root.ChessOpenings = api;
  if (typeof window !== 'undefined' && window !== root) window.ChessOpenings = api;
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis));
