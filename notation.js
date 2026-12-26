/* Chinese chess traditional Chinese notation (纵线记谱), pure functions. */
(function (root) {
  'use strict';

  var RED = 'r';
  var CN_NUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  function isEmpty(cell) {
    return cell === 0 || cell === null || cell === undefined;
  }

  function rowOf(i) {
    return (i / 9) | 0;
  }

  function colOf(i) {
    return i % 9;
  }

  // Red: right-to-left 一..九 (c=8 -> 一, c=0 -> 九); Black: left-to-right 1..9 (c=0 -> 1).
  function fileLabel(side, col) {
    if (side === RED) return CN_NUM[9 - col];
    return String(col + 1);
  }

  function stepLabel(side, steps) {
    if (side === RED) return CN_NUM[steps];
    return String(steps);
  }

  function ordLabel(side, order, total) {
    if (total === 2) return order === 0 ? '前' : '后';
    if (total === 3) return order === 0 ? '前' : (order === 1 ? '中' : '后');
    if (order === 0) return '前';
    if (order === total - 1) return '后';
    return side === RED ? CN_NUM[order + 1] : String(order + 1);
  }

  function moveToChinese(boardBefore, move, moveList) {
    var piece = isEmpty(move.piece) ? boardBefore[move.from] : move.piece;
    if (isEmpty(piece)) return '';
    var side = piece[0];
    var type = piece[1];
    var fromRow = rowOf(move.from);
    var fromCol = colOf(move.from);
    var toRow = rowOf(move.to);
    var toCol = colOf(move.to);

    var rules = root.ChessRules;
    var pieceName = rules ? rules.pieceName(piece) : '';
    if (!pieceName) return '';

    // Same-type friendly pieces sharing the starting file need 前/中/后 disambiguation.
    var sameFile = [];
    for (var i = 0; i < 90; i++) {
      if (boardBefore[i] === piece && colOf(i) === fromCol) sameFile.push(i);
    }
    // 前 = closest to the opponent's side (red: smallest row; black: largest row).
    sameFile.sort(function (a, b) {
      return side === RED ? rowOf(a) - rowOf(b) : rowOf(b) - rowOf(a);
    });

    // 前/中/后 放在棋子名前；otherwise 列号放在棋子名后（炮二、马8、车九）
    var lead = '';
    var origin;
    if (sameFile.length >= 2) {
      var order = sameFile.indexOf(move.from);
      if (order < 0) order = 0;
      lead = ordLabel(side, order, sameFile.length);
      origin = '';
    } else {
      origin = fileLabel(side, fromCol);
    }

    var action;
    var suffix;
    if (fromRow === toRow) {
      action = '平';
      suffix = fileLabel(side, toCol);
    } else {
      var forward = side === RED ? toRow < fromRow : toRow > fromRow;
      action = forward ? '进' : '退';
      // Diagonal / L-moving pieces (N/A/B) use target file; straight pieces (R/C/K/P) use row step count.
      if (type === 'N' || type === 'A' || type === 'B') {
        suffix = fileLabel(side, toCol);
      } else {
        suffix = stepLabel(side, Math.abs(toRow - fromRow));
      }
    }

    return lead + pieceName + origin + action + suffix;
  }

  root.ChessNotation = {
    moveToChinese: moveToChinese,
    fileLabel: fileLabel
  };
})(typeof window !== 'undefined' ? window : globalThis);
