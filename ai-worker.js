/* Web Worker wrapper: runs ChessAI.chooseMove off the main thread. */
importScripts('rules.js', 'openings.js', 'ai-core.js');

self.onmessage = function (event) {
  var msg = event.data || {};
  if (msg.type !== 'think') return;
  var requestId = msg.requestId;
  try {
    var board = Array.isArray(msg.board) ? msg.board.slice() : null;
    if (!board || board.length !== 90) throw new Error('Invalid board');
    var move = self.ChessAI.chooseMove(board, msg.side, msg.opts || {});
    if (!move) throw new Error('No legal moves for side ' + msg.side);
    self.postMessage({ type: 'result', requestId: requestId, move: move });
  } catch (err) {
    self.postMessage({
      type: 'error',
      requestId: requestId,
      message: err && err.message ? err.message : String(err)
    });
  }
};
