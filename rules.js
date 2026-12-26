/* Chinese chess rules engine: pure functions, no DOM or module dependencies. */
(function (root) {
  'use strict';

  var RED = 'r';
  var BLACK = 'b';

  var PIECE_NAMES = {
    rK: '帅', rA: '仕', rB: '相', rN: '马', rR: '车', rC: '炮', rP: '兵',
    bK: '将', bA: '士', bB: '象', bN: '马', bR: '车', bC: '炮', bP: '卒'
  };

  var INITIAL_ROWS = [
    ['bR', 'bN', 'bB', 'bA', 'bK', 'bA', 'bB', 'bN', 'bR'],
    null,
    [0, 'bC', 0, 0, 0, 0, 0, 'bC', 0],
    ['bP', 0, 'bP', 0, 'bP', 0, 'bP', 0, 'bP'],
    null,
    null,
    ['rP', 0, 'rP', 0, 'rP', 0, 'rP', 0, 'rP'],
    [0, 'rC', 0, 0, 0, 0, 0, 'rC', 0],
    null,
    ['rR', 'rN', 'rB', 'rA', 'rK', 'rA', 'rB', 'rN', 'rR']
  ];

  var ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  var DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  var HORSE_STEPS = [
    [-2, -1, -1, 0], [-2, 1, -1, 0],
    [2, -1, 1, 0], [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1],
    [-1, 2, 0, 1], [1, 2, 0, 1]
  ];

  function idx(r, c) {
    return r * 9 + c;
  }

  function rowOf(i) {
    return (i / 9) | 0;
  }

  function colOf(i) {
    return i % 9;
  }

  function inBounds(r, c) {
    return r >= 0 && r <= 9 && c >= 0 && c <= 8;
  }

  function isEmpty(cell) {
    return cell === 0 || cell === null || cell === undefined;
  }

  function createBoard() {
    var board = new Array(90);
    for (var r = 0; r < 10; r++) {
      var row = INITIAL_ROWS[r];
      for (var c = 0; c < 9; c++) {
        board[idx(r, c)] = row ? row[c] : 0;
      }
    }
    return board;
  }

  function sideOf(piece) {
    if (isEmpty(piece) || typeof piece !== 'string' || piece.length < 2) return null;
    if (piece[0] === RED) return RED;
    if (piece[0] === BLACK) return BLACK;
    return null;
  }

  function opponent(side) {
    return side === RED ? BLACK : RED;
  }

  function pieceName(piece) {
    return PIECE_NAMES[piece] || '';
  }

  function inPalace(side, r, c) {
    if (c < 3 || c > 5) return false;
    return side === RED ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }

  function addMove(moves, from, to, piece, captured) {
    moves.push({ from: from, to: to, piece: piece, captured: isEmpty(captured) ? 0 : captured });
  }

  function tryStep(board, moves, from, r, c, piece, side) {
    if (!inBounds(r, c)) return;
    var to = idx(r, c);
    var target = board[to];
    if (!isEmpty(target) && sideOf(target) === side) return;
    addMove(moves, from, to, piece, target);
  }

  function pseudoMoves(board, from) {
    var moves = [];
    var piece = board[from];
    if (isEmpty(piece)) return moves;
    var side = sideOf(piece);
    if (!side) return moves;

    var type = piece[1];
    var r = rowOf(from);
    var c = colOf(from);
    var i, dr, dc, nr, nc, to, target, legR, legC;

    if (type === 'K') {
      for (i = 0; i < 4; i++) {
        nr = r + ORTHO[i][0];
        nc = c + ORTHO[i][1];
        if (inPalace(side, nr, nc)) tryStep(board, moves, from, nr, nc, piece, side);
      }
    } else if (type === 'A') {
      for (i = 0; i < 4; i++) {
        nr = r + DIAG[i][0];
        nc = c + DIAG[i][1];
        if (inPalace(side, nr, nc)) tryStep(board, moves, from, nr, nc, piece, side);
      }
    } else if (type === 'B') {
      for (i = 0; i < 4; i++) {
        dr = DIAG[i][0] * 2;
        dc = DIAG[i][1] * 2;
        nr = r + dr;
        nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        if (side === RED && nr < 5) continue;
        if (side === BLACK && nr > 4) continue;
        // 塞象眼：田字中心有子则不能走
        if (!isEmpty(board[idx(r + DIAG[i][0], c + DIAG[i][1])])) continue;
        tryStep(board, moves, from, nr, nc, piece, side);
      }
    } else if (type === 'N') {
      for (i = 0; i < 8; i++) {
        nr = r + HORSE_STEPS[i][0];
        nc = c + HORSE_STEPS[i][1];
        if (!inBounds(nr, nc)) continue;
        // 蹩马腿：相邻正交格有子则不能走
        legR = r + HORSE_STEPS[i][2];
        legC = c + HORSE_STEPS[i][3];
        if (!isEmpty(board[idx(legR, legC)])) continue;
        tryStep(board, moves, from, nr, nc, piece, side);
      }
    } else if (type === 'R') {
      for (i = 0; i < 4; i++) {
        dr = ORTHO[i][0];
        dc = ORTHO[i][1];
        nr = r + dr;
        nc = c + dc;
        while (inBounds(nr, nc)) {
          to = idx(nr, nc);
          target = board[to];
          if (isEmpty(target)) {
            addMove(moves, from, to, piece, 0);
          } else {
            if (sideOf(target) !== side) addMove(moves, from, to, piece, target);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'C') {
      for (i = 0; i < 4; i++) {
        dr = ORTHO[i][0];
        dc = ORTHO[i][1];
        nr = r + dr;
        nc = c + dc;
        var hasScreen = false;
        while (inBounds(nr, nc)) {
          to = idx(nr, nc);
          target = board[to];
          if (!hasScreen) {
            if (isEmpty(target)) {
              addMove(moves, from, to, piece, 0);
            } else {
              hasScreen = true;
            }
          } else if (!isEmpty(target)) {
            if (sideOf(target) !== side) addMove(moves, from, to, piece, target);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'P') {
      var forward = side === RED ? -1 : 1;
      nr = r + forward;
      if (inBounds(nr, c)) tryStep(board, moves, from, nr, c, piece, side);
      var crossed = side === RED ? r <= 4 : r >= 5;
      if (crossed) {
        tryStep(board, moves, from, r, c - 1, piece, side);
        tryStep(board, moves, from, r, c + 1, piece, side);
      }
    }

    return moves;
  }

  function findKing(board, side) {
    var kingCode = side + 'K';
    for (var i = 0; i < 90; i++) {
      if (board[i] === kingCode) return i;
    }
    return -1;
  }

  function facingKings(board, redKing, blackKing) {
    if (redKing < 0 || blackKing < 0) return false;
    if (colOf(redKing) !== colOf(blackKing)) return false;
    var c = colOf(redKing);
    var rStart = Math.min(rowOf(redKing), rowOf(blackKing)) + 1;
    var rEnd = Math.max(rowOf(redKing), rowOf(blackKing));
    for (var r = rStart; r < rEnd; r++) {
      if (!isEmpty(board[idx(r, c)])) return false;
    }
    return true;
  }

  function isInCheck(board, side) {
    var ownKing = findKing(board, side);
    if (ownKing < 0) return true;
    var enemy = opponent(side);
    if (facingKings(board, findKing(board, RED), findKing(board, BLACK))) return true;

    for (var i = 0; i < 90; i++) {
      var piece = board[i];
      if (isEmpty(piece) || sideOf(piece) !== enemy) continue;
      var moves = pseudoMoves(board, i);
      for (var j = 0; j < moves.length; j++) {
        if (moves[j].to === ownKing) return true;
      }
    }
    return false;
  }

  function applyMove(board, move) {
    var next = board.slice();
    next[move.from] = 0;
    next[move.to] = isEmpty(move.piece) ? board[move.from] : move.piece;
    return next;
  }

  function legalMoves(board, side) {
    var result = [];
    for (var i = 0; i < 90; i++) {
      var piece = board[i];
      if (isEmpty(piece) || sideOf(piece) !== side) continue;
      var moves = pseudoMoves(board, i);
      for (var j = 0; j < moves.length; j++) {
        var move = moves[j];
        if (!isInCheck(applyMove(board, move), side)) result.push(move);
      }
    }
    return result;
  }

  // Two characters per cell: '..' for empty, otherwise the piece code (e.g. 'rK').
  // This makes the key both exact for repetition detection and decodable for piece counts.
  function boardKey(board) {
    var out = '';
    for (var i = 0; i < 90; i++) {
      var cell = board[i];
      out += isEmpty(cell) ? '..' : cell;
    }
    return out;
  }

  function keyFromSnapshot(entry) {
    if (typeof entry === 'string') return entry;
    if (Array.isArray(entry) && entry.length === 90) return boardKey(entry);
    if (entry && typeof entry === 'object' && Array.isArray(entry.board)) return boardKey(entry.board);
    return null;
  }

  function pieceCountFromKey(key) {
    if (typeof key !== 'string') return null;
    var count = 0;
    for (var i = 0; i + 1 < key.length; i += 2) {
      if (key.substr(i, 2) !== '..') count++;
    }
    return count;
  }

  function checkResult(board, sideToMove, history) {
    var moves = legalMoves(board, sideToMove);
    if (moves.length === 0) {
      var winner = opponent(sideToMove);
      return {
        over: true,
        winner: winner,
        reason: isInCheck(board, sideToMove) ? 'checkmate' : 'stalemate'
      };
    }

    if (Array.isArray(history) && history.length > 0) {
      var keys = [];
      for (var i = 0; i < history.length; i++) {
        var key = keyFromSnapshot(history[i]);
        if (key !== null) keys.push(key);
      }
      var currentKey = boardKey(board);
      if (keys.length === 0 || keys[keys.length - 1] !== currentKey) keys.push(currentKey);

      var repetitions = 0;
      for (var j = 0; j < keys.length; j++) {
        if (keys[j] === currentKey) repetitions++;
      }
      if (repetitions >= 3) {
        return { over: true, winner: 'draw', reason: 'draw3fold' };
      }

      var halfMoves = 0;
      var prevCount = pieceCountFromKey(keys[keys.length - 1]);
      for (var k = keys.length - 2; k >= 0; k--) {
        halfMoves++;
        var count = pieceCountFromKey(keys[k]);
        if (count !== null && prevCount !== null && count !== prevCount) break;
      }
      if (halfMoves >= 120) {
        return { over: true, winner: 'draw', reason: 'draw60' };
      }
    }

    return { over: false, winner: null, reason: null };
  }

  root.ChessRules = {
    createBoard: createBoard,
    sideOf: sideOf,
    opponent: opponent,
    pieceName: pieceName,
    pseudoMoves: pseudoMoves,
    isInCheck: isInCheck,
    legalMoves: legalMoves,
    applyMove: applyMove,
    checkResult: checkResult,
    boardKey: boardKey
  };
})(typeof window !== 'undefined' ? window : globalThis);
