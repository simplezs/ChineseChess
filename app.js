/* 中国象棋 - 主控制器：状态机、Canvas 棋盘、交互、计时、复盘、Worker 调度 */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('boardCanvas');
  const ctx = canvas.getContext('2d');
  const R = window.ChessRules;
  const N = window.ChessNotation;
  const S = window.ChessStorage;
  const A = window.ChessAudio;

  const W = 640, H = 712;
  const OX = 44, OY = 46;     // 棋盘左上角交点
  const GAP = 69;             // 格距
  const R_SIDE = 28;          // 棋子半径
  const DUR = { easy: 100, normal: 250, hard: 600, master: 1200 };
  const DIFF_NAME = { easy: '入门', normal: '普通', hard: '困难', master: '大师' };

  const state = {
    settings: S.loadSettings(),
    board: R.createBoard(),
    moves: [],
    side: 'r',
    result: null,
    phase: 'playing', // 'playing'|'replay'|'over'
    replayIndex: 0,
    selected: null,
    legalFrom: [],
    hint: null,
    hover: null,
    aiThinking: false,
    requestId: 0,
    worker: null,
    rotateNext: 'r',
    clock: { enabled: false, limitMs: 0, remain: { r: 0, b: 0 }, lastTickAt: 0 },
    timerId: null,
    historyKeys: [],
    lastCapturePly: 0,
  };

  // ---------- 通用 ----------
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function fmtTime(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }
  function opponent(s) { return s === 'r' ? 'b' : 'r'; }
  function sideName(s) { return s === 'r' ? '红方' : '黑方'; }

  function showModal(title, bodyHtml, onOk, okText = '确定') {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = bodyHtml;
    $('modalOk').textContent = okText;
    $('modal').hidden = false;
    $('modalOk').onclick = () => { closeModal(); if (onOk) onOk(); };
  }
  function closeModal() { $('modal').hidden = true; $('modalOk').onclick = null; }
  $('modalClose').addEventListener('click', closeModal);
  $('modalCancel').addEventListener('click', closeModal);
  document.querySelector('.modal-backdrop').addEventListener('click', closeModal);

  // ---------- 主题与音效 ----------
  function applyTheme() {
    document.documentElement.dataset.theme = state.settings.theme;
    $('themeToggle').textContent = state.settings.theme === 'dark' ? '☀️' : '🌙';
    document.querySelector('meta[name="theme-color"]').content =
      state.settings.theme === 'dark' ? '#1d1c1a' : '#1d1c1a';
    draw();
  }
  $('themeToggle').addEventListener('click', () => {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    S.setTheme(state.settings.theme);
    applyTheme();
  });
  function applyMute() {
    A.setMuted(state.settings.muted);
    $('muteToggle').textContent = state.settings.muted ? '🔇' : '🔊';
  }
  $('muteToggle').addEventListener('click', () => {
    state.settings.muted = !state.settings.muted;
    S.setMuted(state.settings.muted);
    applyMute();
    toast(state.settings.muted ? '已静音' : '音效已开启');
  });

  // ---------- Worker ----------
  function resetWorker() {
    state.requestId++;
    if (state.worker) { state.worker.terminate(); state.worker = null; }
    state.aiThinking = false;
    $('thinkingBadge').hidden = true;
  }
  function ensureWorker() {
    if (state.worker) return state.worker;
    try {
      state.worker = new Worker('ai-worker.js');
      state.worker.onmessage = (e) => onWorkerMessage(e.data);
      state.worker.onerror = () => {
        state.aiThinking = false;
        $('thinkingBadge').hidden = true;
        toast('AI 计算出错，请重试');
      };
    } catch (_) { state.worker = null; }
    return state.worker;
  }
  function onWorkerMessage(data) {
    if (!data || data.requestId !== state.requestId) return;
    state.aiThinking = false;
    $('thinkingBadge').hidden = true;
    if (data.type === 'error') { toast('AI 出错：' + data.message); return; }
    const m = data.move;
    if (!m || !Number.isInteger(m.from) || !Number.isInteger(m.to)) { toast('AI 未找到着法'); return; }
    if (state.phase !== 'playing' || state.result) return;
    if (state.side !== state.aiColor) return;
    commitMove(m.from, m.to);
  }
  function scheduleAI() {
    if (state.settings.mode !== 'pve' || state.phase !== 'playing' || state.result) return;
    state.aiColor = opponent(state.settings.humanColor);
    if (state.side !== state.aiColor) return;
    resetWorker();
    const id = state.requestId;
    state.aiThinking = true;
    $('thinkingBadge').hidden = false;
    updateUI();
    const opts = { difficulty: state.settings.difficulty, timeBudgetMs: DUR[state.settings.difficulty], moveList: state.moves };
    const w = ensureWorker();
    if (w) w.postMessage({ type: 'think', requestId: id, board: state.board, side: state.aiColor, opts });
    else setTimeout(() => {
      if (id !== state.requestId) return;
      try {
        const m = window.ChessAI.chooseMove(state.board, state.aiColor, { ...opts, timeBudgetMs: 100 });
        onWorkerMessage({ type: 'result', requestId: id, move: m });
      } catch (err) { onWorkerMessage({ type: 'error', requestId: id, message: err.message }); }
    }, 30);
  }

  // ---------- 新局 ----------
  function startNewGame(silent = false) {
    resetWorker();
    stopClock();
    state.board = R.createBoard();
    state.moves = [];
    state.side = 'r';
    state.result = null;
    state.phase = 'playing';
    state.replayIndex = 0;
    state.selected = null;
    state.legalFrom = [];
    state.hint = null;
    state.hover = null;
    state.historyKeys = [R.boardKey(state.board)];
    state.lastCapturePly = 0;

    if (state.settings.mode === 'pve') {
      if (state.settings.color === 'rotate') {
        state.settings.humanColor = state.rotateNext;
        state.rotateNext = opponent(state.rotateNext);
      } else state.settings.humanColor = state.settings.color;
      state.aiColor = opponent(state.settings.humanColor);
    }
    const limit = Number(state.settings.clock) || 0;
    state.clock = { enabled: limit > 0, limitMs: limit, remain: { r: limit, b: limit }, lastTickAt: Date.now() };
    if (state.clock.enabled) startClock();
    S.clearResume();
    $('resultOverlay').hidden = true;
    $('replayBar').hidden = true;
    $('resumeBanner').hidden = true;
    updateUI();
    renderMoveList();
    draw();
    if (!silent) toast('新局已开始');
    scheduleAI();
  }

  // ---------- 落子 ----------
  function commitMove(from, to) {
    if (state.phase !== 'playing' || state.result) return false;
    const legal = R.legalMoves(state.board, state.side);
    const mv = legal.find((m) => m.from === from && m.to === to);
    if (!mv) return false;

    const before = state.board;
    const notation = N.moveToChinese(before, mv, state.moves);
    state.board = R.applyMove(before, mv);
    const playingSide = state.side;
    state.moves.push({ ...mv, notation, side: playingSide, ts: Date.now() });
    if (mv.captured) state.lastCapturePly = state.moves.length;
    state.historyKeys.push(R.boardKey(state.board));
    state.selected = null;
    state.legalFrom = [];
    state.hint = null;

    const check = R.isInCheck(state.board, opponent(playingSide));
    A.play(mv.captured ? 'capture' : 'place');
    if (check) setTimeout(() => A.play('check'), 120);

    const res = R.checkResult(state.board, opponent(playingSide), state.historyKeys, state.lastCapturePly);
    if (res.over) {
      finishGame(res);
    } else {
      state.side = opponent(playingSide);
      if (state.clock.enabled) state.clock.lastTickAt = Date.now();
      updateUI();
      renderMoveList();
      draw();
      saveResume();
      scheduleAI();
    }
    return true;
  }

  function finishGame(res) {
    stopClock();
    resetWorker();
    state.phase = 'over';
    state.result = res;
    S.clearResume();
    let outcome = null;
    if (state.settings.mode === 'pve') {
      if (res.winner === 'draw') outcome = 'draw';
      else outcome = res.winner === state.settings.humanColor ? 'win' : 'lose';
      S.recordResult({ mode: 'pve', difficulty: state.settings.difficulty, outcome });
    } else outcome = res.winner === 'draw' ? 'draw' : 'win';
    A.play(outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : 'place');

    const reasonText = {
      checkmate: '将死', stalemate: '困毙', timeout: '超时判负',
      resign: '认输', draw: '双方议和', draw60: '60 回合无吃子', draw3fold: '三次重复局面',
    }[res.reason] || '对局结束';
    $('resultIcon').textContent = res.winner === 'draw' ? '🤝' : (outcome === 'win' || state.settings.mode === 'pvp' ? '🎉' : '😔');
    $('resultTitle').textContent = res.winner === 'draw' ? '和棋' :
      (state.settings.mode === 'pvp' ? `${sideName(res.winner)}获胜` : (outcome === 'win' ? '你赢了！' : 'AI 获胜'));
    $('resultDesc').textContent = `${reasonText} · 共 ${state.moves.length} 手`;
    $('resultOverlay').hidden = false;
    updateUI();
    renderMoveList();
    draw();
    renderStats();
  }

  function saveResume() {
    if (state.result || state.phase !== 'playing') return;
    S.saveResume({
      settings: state.settings, board: state.board, moves: state.moves,
      side: state.side, result: state.result, clock: state.clock,
      rotateNext: state.rotateNext, historyKeys: state.historyKeys,
      lastCapturePly: state.lastCapturePly,
    });
  }

  // ---------- 计时 ----------
  function startClock() {
    stopClock();
    state.clock.lastTickAt = Date.now();
    state.timerId = setInterval(() => {
      if (!state.clock.enabled || state.phase !== 'playing' || state.result) return;
      const now = Date.now();
      const dt = now - state.clock.lastTickAt;
      state.clock.lastTickAt = now;
      state.clock.remain[state.side] = Math.max(0, state.clock.remain[state.side] - dt);
      updateClockUI();
      if (state.clock.remain[state.side] === 0) {
        finishGame({ winner: opponent(state.side), reason: 'timeout' });
      }
    }, 100);
  }
  function stopClock() { if (state.timerId) { clearInterval(state.timerId); state.timerId = null; } }
  function updateClockUI() {
    $('clockRedTime').textContent = state.clock.enabled ? fmtTime(state.clock.remain.r) : '--:--';
    $('clockBlackTime').textContent = state.clock.enabled ? fmtTime(state.clock.remain.b) : '--:--';
    const active = state.phase === 'playing' && !state.result ? state.side : null;
    $('clockRed').classList.toggle('active', active === 'r');
    $('clockBlack').classList.toggle('active', active === 'b');
    $('clockRed').classList.toggle('low', state.clock.enabled && state.clock.remain.r < 30000);
    $('clockBlack').classList.toggle('low', state.clock.enabled && state.clock.remain.b < 30000);
  }

  // ---------- Canvas 绘制 ----------
  function px(c) { return OX + c * GAP; }
  function py(r) { return OY + r * GAP; }

  function draw() {
    const dark = state.settings.theme === 'dark';
    ctx.clearRect(0, 0, W, H);
    // 木纹棋盘底
    const bg = ctx.createLinearGradient(0, 0, W, H);
    if (dark) { bg.addColorStop(0, '#b58d5c'); bg.addColorStop(1, '#8d6a42'); }
    else { bg.addColorStop(0, '#f0d7a8'); bg.addColorStop(1, '#dfbd87'); }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = dark ? 0.08 : 0.10;
    for (let y = 0; y < H; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? '#6b4420' : '#fff3d6';
      ctx.fillRect(0, y, W, 2);
    }
    ctx.restore();

    // 外框
    ctx.strokeStyle = '#6b4a28'; ctx.lineWidth = 2;
    ctx.strokeRect(OX - 14, OY - 14, GAP * 8 + 28, GAP * 9 + 28);
    ctx.lineWidth = 1;
    ctx.strokeRect(OX - 9, OY - 9, GAP * 8 + 18, GAP * 9 + 18);

    // 横线（10 行）
    ctx.strokeStyle = 'rgba(80,54,28,.8)';
    for (let r = 0; r < 10; r++) {
      ctx.beginPath(); ctx.moveTo(px(0), py(r)); ctx.lineTo(px(8), py(r)); ctx.stroke();
    }
    // 竖线（楚河汉界断开）
    for (let c = 0; c < 9; c++) {
      if (c === 0 || c === 8) {
        ctx.beginPath(); ctx.moveTo(px(c), py(0)); ctx.lineTo(px(c), py(9)); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(px(c), py(0)); ctx.lineTo(px(c), py(4)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px(c), py(5)); ctx.lineTo(px(c), py(9)); ctx.stroke();
      }
    }
    // 九宫斜线
    ctx.beginPath();
    ctx.moveTo(px(3), py(0)); ctx.lineTo(px(5), py(2));
    ctx.moveTo(px(5), py(0)); ctx.lineTo(px(3), py(2));
    ctx.moveTo(px(3), py(7)); ctx.lineTo(px(5), py(9));
    ctx.moveTo(px(5), py(7)); ctx.lineTo(px(3), py(9));
    ctx.stroke();

    // 楚河汉界
    ctx.save();
    ctx.fillStyle = 'rgba(80,54,28,.82)';
    ctx.font = 'bold 22px "KaiTi", "STKaiti", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('楚 河', px(2), (py(4) + py(5)) / 2);
    ctx.fillText('汉 界', px(6), (py(4) + py(5)) / 2);
    ctx.restore();

    // 炮位/兵位星位
    const stars = [[1,2],[7,2],[1,7],[7,7],[0,3],[2,3],[4,3],[6,3],[8,3],[0,6],[2,6],[4,6],[6,6],[8,6]];
    ctx.strokeStyle = 'rgba(80,54,28,.75)'; ctx.lineWidth = 1.2;
    for (const [c, r] of stars) {
      const x = px(c), y = py(r), d = 5, g = 3;
      if (c > 0) { ctx.beginPath(); ctx.moveTo(x-d-g, y-d); ctx.lineTo(x-d, y-d); ctx.moveTo(x-d-g, y+d); ctx.lineTo(x-d, y+d); ctx.stroke(); }
      if (c < 8) { ctx.beginPath(); ctx.moveTo(x+d+g, y-d); ctx.lineTo(x+d, y-d); ctx.moveTo(x+d+g, y+d); ctx.lineTo(x+d, y+d); ctx.stroke(); }
    }

    const display = state.phase === 'replay' ? replayBoard() : state.board;
    const last = state.phase === 'replay'
      ? (state.replayIndex > 0 ? state.moves[state.replayIndex - 1] : null)
      : (state.moves.length ? state.moves[state.moves.length - 1] : null);

    // 上一手起止标记
    if (last) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232,93,19,.75)'; ctx.lineWidth = 2;
      ctx.strokeRect(px(last.from % 9) - 10, py(Math.floor(last.from / 9)) - 10, 20, 20);
      ctx.strokeRect(px(last.to % 9) - 10, py(Math.floor(last.to / 9)) - 10, 20, 20);
      ctx.restore();
    }

    // 选中与合法落点
    if (state.phase === 'playing' && !state.result) {
      if (state.selected != null) {
        ctx.save();
        ctx.strokeStyle = '#e85d13'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px(state.selected % 9), py(Math.floor(state.selected / 9)), R_SIDE + 4, 0, Math.PI * 2); ctx.stroke();
        for (const m of state.legalFrom) {
          const x = px(m.to % 9), y = py(Math.floor(m.to / 9));
          if (m.captured) {
            ctx.strokeStyle = 'rgba(207,63,50,.85)'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(x, y, R_SIDE + 3, 0, Math.PI * 2); ctx.stroke();
          } else {
            ctx.fillStyle = 'rgba(18,134,101,.55)';
            ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.restore();
      }
      if (state.hint) {
        ctx.save();
        ctx.strokeStyle = '#128665'; ctx.lineWidth = 3;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(px(state.hint.from % 9), py(Math.floor(state.hint.from / 9)), R_SIDE + 4, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(px(state.hint.to % 9), py(Math.floor(state.hint.to / 9)), R_SIDE + 4, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (state.hover && state.selected == null) {
        const idx = state.hover.r * 9 + state.hover.c;
        if (display[idx]) {
          ctx.save();
          ctx.strokeStyle = 'rgba(232,93,19,.5)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(px(state.hover.c), py(state.hover.r), R_SIDE + 3, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 棋子
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 9; c++) {
        const piece = display[r * 9 + c];
        if (piece) drawPiece(px(c), py(r), piece);
      }
    }

    // 将军警示圈
    if (state.phase !== 'replay' && !state.result) {
      const checkedSide = state.side;
      if (R.isInCheck(state.board, checkedSide)) {
        for (let i = 0; i < 90; i++) {
          if (state.board[i] === checkedSide + 'K') {
            ctx.save();
            ctx.strokeStyle = '#cf3f32'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(px(i % 9), py(Math.floor(i / 9)), R_SIDE + 6, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
          }
        }
      }
    }
  }

  function drawPiece(x, y, piece) {
    const red = piece[0] === 'r';
    ctx.save();
    ctx.shadowColor = 'rgba(40,25,10,.35)';
    ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    const g = ctx.createRadialGradient(x - 8, y - 9, 3, x, y, R_SIDE);
    if (red) { g.addColorStop(0, '#fff6e6'); g.addColorStop(1, '#e3c394'); }
    else { g.addColorStop(0, '#f7f3e8'); g.addColorStop(1, '#d8cfb8'); }
    ctx.beginPath(); ctx.arc(x, y, R_SIDE, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = red ? '#b4531b' : '#5c5343';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, R_SIDE - 4, 0, Math.PI * 2);
    ctx.strokeStyle = red ? 'rgba(180,83,27,.5)' : 'rgba(92,83,67,.5)';
    ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = red ? '#b8321a' : '#25221c';
    ctx.font = 'bold 24px "KaiTi", "STKaiti", "Microsoft YaHei", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(R.pieceName(piece), x, y + 1);
    ctx.restore();
  }

  function replayBoard() {
    const b = R.createBoard();
    for (let i = 0; i < state.replayIndex && i < state.moves.length; i++) {
      const m = state.moves[i];
      b[m.to] = b[m.from]; b[m.from] = 0;
    }
    return b;
  }

  // ---------- UI ----------
  function updateUI() {
    updateClockUI();
    const displaySide = state.phase === 'replay'
      ? (state.replayIndex > 0 ? state.moves[state.replayIndex - 1].side : 'r')
      : state.side;
    $('turnStone').className = 'stone-dot ' + displaySide;
    let text = state.phase === 'replay' ? '复盘浏览' :
      (state.result ? '对局结束' : `${sideName(displaySide)}走棋`);
    if (state.settings.mode === 'pve' && state.phase === 'playing' && !state.result) {
      text += (displaySide === state.settings.humanColor ? '（你）' : '（AI）');
    }
    $('turnText').textContent = text;
    const checked = !state.result && R.isInCheck(state.board, state.side);
    $('checkBadge').hidden = state.phase === 'replay' || !checked;
    $('thinkingBadge').hidden = !state.aiThinking;
    $('stepInfo').textContent = `第 ${state.phase === 'replay' ? state.replayIndex : state.moves.length} 手`;

    const playing = state.phase === 'playing' && !state.result;
    $('undoBtn').disabled = !playing || state.aiThinking;
    $('hintBtn').disabled = !playing || state.aiThinking || state.settings.mode !== 'pve';
    $('resignBtn').disabled = !playing;
    $('drawBtn').disabled = !playing;
    $('saveRecordBtn').disabled = state.moves.length === 0;
    $('replayBar').hidden = state.phase !== 'replay';
    if (state.phase === 'replay') $('replayPos').textContent = `${state.replayIndex} / ${state.moves.length}`;

    $('modeSelect').value = state.settings.mode;
    $('difficultySelect').value = state.settings.difficulty;
    $('colorSelect').value = state.settings.color;
    $('clockSelect').value = String(state.settings.clock);
    $('difficultyField').hidden = state.settings.mode !== 'pve';
    $('colorField').hidden = state.settings.mode !== 'pve';
  }

  function renderMoveList() {
    const list = state.moves;
    if (!list.length) { $('moveList').innerHTML = '<p class="hint">尚未落子</p>'; return; }
    let html = '<div class="move-rows">';
    for (let i = 0; i < list.length; i += 2) {
      const n = Math.floor(i / 2) + 1;
      const r = list[i], b = list[i + 1];
      html += `<div class="move-row" data-ply="${i + 1}"><span class="move-num">${n}.</span>` +
        `<span class="move-red" data-ply="${i + 1}">${r.notation}</span>` +
        `<span class="move-black" data-ply="${i + 2}">${b ? b.notation : '…'}</span></div>`;
    }
    html += '</div>';
    $('moveList').innerHTML = html;
  }

  function renderStats() {
    const st = S.loadStats();
    $('statsBox').innerHTML = `
      <div class="stat-item"><div class="stat-num">${st.win}</div><div class="stat-label">胜</div></div>
      <div class="stat-item"><div class="stat-num">${st.lose}</div><div class="stat-label">负</div></div>
      <div class="stat-item"><div class="stat-num">${st.draw}</div><div class="stat-label">平</div></div>
      <div class="stats-detail">共 ${st.total} 局 · 连胜 ${st.streak} · 最高 ${st.bestStreak}<br>` +
      Object.keys(DIFF_NAME).map((k) => {
        const d = st.byDifficulty[k] || { win: 0, lose: 0, draw: 0 };
        return `${DIFF_NAME[k]} ${d.win}胜${d.lose}负${d.draw}平`;
      }).join(' · ') + '</div>';
  }

  function renderRecords() {
    const list = S.loadRecords();
    $('recordList').innerHTML = list.length ? list.map((rec) => `
      <div class="record-item" data-id="${rec.id}">
        <div class="record-info">
          <div class="record-name">${(rec.name || '未命名对局').replace(/</g, '&lt;')}</div>
          <div class="record-meta">${rec.moves.length} 手 · ${new Date(rec.createdAt).toLocaleDateString('zh-CN')}</div>
        </div>
        <button class="btn btn-sm" type="button" data-act="load">复盘</button>
        <button class="btn btn-sm" type="button" data-act="del">✕</button>
      </div>`).join('') : '<p class="hint">暂无棋谱</p>';
  }

  // ---------- Canvas 交互 ----------
  function boardPos(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    const y = (e.clientY - rect.top) / rect.height * H;
    const c = Math.round((x - OX) / GAP);
    const r = Math.round((y - OY) / GAP);
    if (r < 0 || r >= 10 || c < 0 || c >= 9) return null;
    if (Math.abs(x - px(c)) > GAP * 0.46 || Math.abs(y - py(r)) > GAP * 0.46) return null;
    return { r, c };
  }

  canvas.addEventListener('mousemove', (e) => {
    if (state.phase !== 'playing' || state.result) return;
    const p = boardPos(e);
    if (p?.r !== state.hover?.r || p?.c !== state.hover?.c) { state.hover = p; draw(); }
  });
  canvas.addEventListener('mouseleave', () => { state.hover = null; draw(); });
  canvas.addEventListener('click', (e) => {
    if (state.phase !== 'playing' || state.result) return;
    if (state.aiThinking) { toast('AI 正在思考，请稍候'); return; }
    if (state.settings.mode === 'pve' && state.side !== state.settings.humanColor) return;
    const p = boardPos(e);
    if (!p) return;
    const idx = p.r * 9 + p.c;
    const display = state.board;

    if (state.selected != null) {
      const mv = state.legalFrom.find((m) => m.to === idx);
      if (mv) { commitMove(mv.from, mv.to); return; }
    }
    if (display[idx] && R.sideOf(display[idx]) === state.side) {
      state.selected = idx;
      state.legalFrom = R.legalMoves(state.board, state.side).filter((m) => m.from === idx);
      state.hint = null;
      draw();
    } else {
      state.selected = null;
      state.legalFrom = [];
      draw();
    }
  });

  // ---------- 操作 ----------
  $('newGameBtn').addEventListener('click', () => startNewGame());
  $('resultNewBtn').addEventListener('click', () => startNewGame());
  $('resultReplayBtn').addEventListener('click', () => enterReplay());

  $('undoBtn').addEventListener('click', () => {
    if (state.phase !== 'playing' || state.result) return;
    resetWorker();
    let steps = 1;
    if (state.settings.mode === 'pve' && state.moves.length >= 2 && state.side === state.settings.humanColor) steps = 2;
    steps = Math.min(steps, state.moves.length);
    if (!steps) return;
    const b = R.createBoard();
    const kept = state.moves.slice(0, state.moves.length - steps);
    for (const m of kept) { b[m.to] = b[m.from]; b[m.from] = 0; }
    state.board = b;
    state.moves = kept;
    state.side = kept.length ? kept[kept.length - 1].side === 'r' ? 'b' : 'r' : 'r';
    state.historyKeys = [R.boardKey(b)];
    state.lastCapturePly = kept.length;
    state.selected = null; state.legalFrom = []; state.hint = null;
    if (state.clock.enabled) state.clock.lastTickAt = Date.now();
    updateUI(); renderMoveList(); draw(); saveResume();
    toast(`已悔棋 ${steps} 手`);
    scheduleAI();
  });

  $('hintBtn').addEventListener('click', () => {
    if (state.phase !== 'playing' || state.result || state.aiThinking) return;
    try {
      const m = window.ChessAI.chooseMove(state.board, state.side, { difficulty: 'normal', timeBudgetMs: 150, moveList: state.moves });
      if (m && m.from != null) {
        state.hint = { from: m.from, to: m.to };
        draw();
        toast('提示：' + N.moveToChinese(state.board, { from: m.from, to: m.to, piece: state.board[m.from], captured: state.board[m.to] }, state.moves));
      }
    } catch (_) { toast('提示计算失败'); }
  });

  $('resignBtn').addEventListener('click', () => {
    if (state.phase !== 'playing' || state.result) return;
    const loser = state.settings.mode === 'pve' ? state.settings.humanColor : state.side;
    finishGame({ winner: opponent(loser), reason: 'resign' });
  });
  $('drawBtn').addEventListener('click', () => {
    if (state.phase !== 'playing' || state.result) return;
    if (state.settings.mode === 'pvp') finishGame({ winner: 'draw', reason: 'draw' });
    else showModal('求和', '<p>AI 根据当前局势评估是否接受求和。</p>', () => {
      const m = window.ChessAI.chooseMove(state.board, state.aiColor, { difficulty: 'normal', timeBudgetMs: 120 });
      if (m && m.score != null && m.score > 100) toast('AI 局势占优，拒绝求和');
      else finishGame({ winner: 'draw', reason: 'draw' });
    }, '提出求和');
  });

  function settingsChange(id, key, msg) {
    $(id).addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === state.settings[key]) return;
      const apply = () => {
        state.settings[key] = val;
        S.saveSettings(state.settings);
        startNewGame(true);
        toast(msg || '设置已更新');
      };
      if (state.moves.length > 0 && !state.result) showModal('切换设置', '<p>切换此项将开始新的一局，确定继续吗？</p>', apply, '确定切换');
      else apply();
    });
  }
  settingsChange('modeSelect', 'mode', '已切换对局模式');
  settingsChange('difficultySelect', 'difficulty', '已切换 AI 难度');
  settingsChange('colorSelect', 'color', '已切换执子');
  settingsChange('clockSelect', 'clock', '已切换计时设置');

  // 复盘
  function enterReplay() {
    if (!state.moves.length) { toast('尚无棋步可复盘'); return; }
    resetWorker(); stopClock();
    state.phase = 'replay';
    state.replayIndex = state.moves.length;
    $('resultOverlay').hidden = true;
    updateUI(); draw();
  }
  $('replayFirst').addEventListener('click', () => { state.replayIndex = 0; updateUI(); draw(); });
  $('replayPrev').addEventListener('click', () => { state.replayIndex = Math.max(0, state.replayIndex - 1); updateUI(); draw(); });
  $('replayNext').addEventListener('click', () => { state.replayIndex = Math.min(state.moves.length, state.replayIndex + 1); updateUI(); draw(); });
  $('replayLast').addEventListener('click', () => { state.replayIndex = state.moves.length; updateUI(); draw(); });
  $('replayExit').addEventListener('click', () => {
    state.phase = state.result ? 'over' : 'playing';
    updateUI(); draw();
    if (state.phase === 'over') $('resultOverlay').hidden = false;
    if (state.clock.enabled && state.phase === 'playing' && !state.result) startClock();
  });
  $('moveList').addEventListener('click', (e) => {
    if (state.phase !== 'replay') return;
    const el = e.target.closest('[data-ply]');
    if (!el) return;
    state.replayIndex = Math.min(state.moves.length, Number(el.dataset.ply));
    updateUI(); draw();
  });

  // 棋谱
  $('saveRecordBtn').addEventListener('click', () => {
    if (!state.moves.length) return;
    const res = S.saveRecord({
      name: `${state.settings.mode === 'pve' ? '人机' : '双人'} · ${DIFF_NAME[state.settings.difficulty]}`,
      mode: state.settings.mode, difficulty: state.settings.difficulty,
      color: state.settings.color, moves: state.moves, result: state.result,
      createdAt: Date.now(),
    });
    renderRecords();
    toast(`棋谱已保存（共 ${res.records.length} 局）`);
  });
  $('recordList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('.record-item').dataset.id;
    if (b.dataset.act === 'del') { S.deleteRecord(id); renderRecords(); toast('已删除棋谱'); return; }
    const rec = S.loadRecords().find((x) => x.id === id);
    if (!rec) return;
    resetWorker(); stopClock(); S.clearResume();
    state.settings = { ...state.settings, ...(rec.settings || {}), mode: rec.mode, difficulty: rec.difficulty, color: rec.color };
    S.saveSettings(state.settings);
    state.board = R.createBoard();
    state.historyKeys = [R.boardKey(state.board)];
    for (const m of rec.moves) {
      state.board[m.to] = state.board[m.from]; state.board[m.from] = 0;
      state.historyKeys.push(R.boardKey(state.board));
    }
    state.moves = rec.moves.slice();
    state.result = rec.result || null;
    state.side = state.moves.length ? (state.moves[state.moves.length - 1].side === 'r' ? 'b' : 'r') : 'r';
    state.phase = rec.result ? 'over' : 'playing';
    state.replayIndex = state.moves.length;
    $('resultOverlay').hidden = true;
    updateUI(); renderMoveList(); draw(); enterReplay();
    toast('棋谱已载入');
  });
  $('resetStatsBtn').addEventListener('click', () => {
    showModal('重置战绩', '<p>确定清空所有战绩统计吗？</p>', () => { S.resetStats(); renderStats(); toast('战绩已重置'); }, '确定重置');
  });

  // 续玩
  $('resumeYes').addEventListener('click', () => {
    const d = S.loadResume();
    if (!d) { $('resumeBanner').hidden = true; return; }
    state.settings = { ...state.settings, ...(d.settings || {}) };
    S.saveSettings(state.settings);
    state.board = d.board; state.moves = d.moves || [];
    state.side = d.side || 'r'; state.result = d.result || null;
    state.clock = d.clock || state.clock;
    state.rotateNext = d.rotateNext || state.rotateNext;
    state.historyKeys = d.historyKeys || [R.boardKey(state.board)];
    state.lastCapturePly = d.lastCapturePly || 0;
    state.phase = 'playing';
    $('resumeBanner').hidden = true;
    if (state.clock.enabled) startClock();
    updateUI(); renderMoveList(); draw();
    toast('已恢复上次对局');
    scheduleAI();
  });
  $('resumeNo').addEventListener('click', () => { S.clearResume(); $('resumeBanner').hidden = true; startNewGame(true); });

  // ---------- 启动 ----------
  function init() {
    state.settings = Object.assign({}, S.loadSettings(), state.settings);
    state.settings.theme = S.getTheme() || state.settings.theme || 'light';
    state.settings.muted = S.getMuted();
    applyTheme();
    applyMute();
    updateUI();
    renderStats();
    renderRecords();
    draw();
    if (S.loadResume()) $('resumeBanner').hidden = false;
  }
  init();
})();
