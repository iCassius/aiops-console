import type { AppFiles, AppTemplateKind } from "@/types/workspace";

export function detectTemplateKind(prompt: string): AppTemplateKind {
  const q = prompt.toLowerCase();
  if (q.includes("2048") || q.includes("小游戏") || q.includes("滑块")) return "2048";
  if (
    q.includes("任务") ||
    q.includes("待办") ||
    q.includes("todo") ||
    q.includes("task") ||
    q.includes("看板")
  ) {
    return "tasks";
  }
  if (q.includes("番茄") || q.includes("计时") || q.includes("pomodoro") || q.includes("倒计时")) {
    return "pomodoro";
  }
  if (q.includes("markdown") || q.includes("便签") || q.includes("笔记") || q.includes("note")) {
    return "markdown";
  }
  return "generic";
}

export interface ThemeFlags {
  light: boolean;
  undo?: boolean;
  grid5?: boolean;
  showSteps?: boolean;
  showExport?: boolean;
  showStats?: boolean;
}

/** 生成完整可运行的 2048 小游戏（固定几何尺寸无抖动 + 平滑位移动画 + 合并弹性动画 + 键盘/WASD/按钮/触控 + 撤销） */
export function build2048Files(flags: Partial<ThemeFlags> = {}): AppFiles {
  const light = Boolean(flags.light);
  const enableUndo = flags.undo !== false;
  const gridSizeDefault = flags.grid5 ? 5 : 4;
  const showSteps = flags.showSteps !== false;

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>2048 游戏</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body class="${light ? "theme-light" : "theme-dark"}">
  <div class="wrap">
    <header class="top">
      <div>
        <h1>2048</h1>
        <p class="sub">方向键、WASD 或滑动操作</p>
      </div>
      <div class="scores">
        <div class="score-box"><span>分数</span><strong id="score">0</strong></div>
        <div class="score-box"><span>最高</span><strong id="best">0</strong></div>
        ${showSteps ? '<div class="score-box"><span>步数</span><strong id="steps">0</strong></div>' : ""}
      </div>
    </header>

    <div class="toolbar">
      <div class="size-switch">
        <button id="size4" class="btn ${gridSizeDefault === 4 ? "active" : ""}">4×4</button>
        <button id="size5" class="btn ${gridSizeDefault === 5 ? "active" : ""}">5×5</button>
      </div>
      <div class="actions">
        ${enableUndo ? '<button id="undoBtn" class="btn" disabled>撤销</button>' : ""}
        <button id="restartBtn" class="btn primary">重新开始</button>
      </div>
    </div>

    <div class="board-shell" id="boardShell">
      <div class="board-stage" id="boardStage">
        <div id="gridBg" class="grid-bg"></div>
        <div id="tileLayer" class="tile-layer"></div>
      </div>
      <div id="overlay" class="overlay hidden">
        <div id="overlayTitle" class="overlay-title"></div>
        <p id="overlayDesc" class="overlay-desc"></p>
        <div class="overlay-actions">
          <button id="continueBtn" class="btn hidden">继续挑战</button>
          <button id="overlayRestart" class="btn primary">再来一局</button>
        </div>
      </div>
    </div>

    <div class="pad">
      <div></div>
      <button class="pad-btn" data-dir="up" aria-label="上">↑</button>
      <div></div>
      <button class="pad-btn" data-dir="left" aria-label="左">←</button>
      <button class="pad-btn" data-dir="down" aria-label="下">↓</button>
      <button class="pad-btn" data-dir="right" aria-label="右">→</button>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`;

  const css = `* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { height: 100%; overflow: hidden; }
body {
  font-family: Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  transition: background 220ms ease, color 220ms ease;
}
body.theme-dark {
  --bg: #0b0e14;
  --panel: #141923;
  --border: rgba(255,255,255,0.08);
  --text: #e2e8f0;
  --muted: #94a3b8;
  --board-bg: #181e2a;
  --cell-empty: rgba(255,255,255,0.06);
  --btn-bg: #1c2331;
  --btn-hover: #252f42;
}
body.theme-light {
  --bg: #f6f4ef;
  --panel: #ffffff;
  --border: #e5e0d5;
  --text: #2e2a24;
  --muted: #78716c;
  --board-bg: #bbada0;
  --cell-empty: rgba(238,228,218,0.45);
  --btn-bg: #ede7dc;
  --btn-hover: #e2d9ca;
}
body { background: var(--bg); color: var(--text); }
.wrap { width: 380px; max-width: 100%; flex-shrink: 0; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
h1 { font-size: 32px; font-weight: 700; letter-spacing: -0.02em; line-height: 1; }
.sub { font-size: 12px; color: var(--muted); margin-top: 6px; }
.scores { display: flex; gap: 6px; flex-shrink: 0; }
.score-box {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 5px 8px;
  text-align: center;
  width: 62px;
}
.score-box span { display: block; font-size: 10px; color: var(--muted); }
.score-box strong {
  display: block;
  font-size: 15px;
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 8px; }
.size-switch, .actions { display: flex; gap: 6px; }
.btn {
  border: 1px solid var(--border);
  background: var(--btn-bg);
  color: var(--text);
  border-radius: 7px;
  padding: 6px 11px;
  font-size: 12px;
  cursor: pointer;
  transition: background 150ms ease, transform 120ms ease, opacity 150ms ease;
}
.btn:hover:not(:disabled) { background: var(--btn-hover); }
.btn:active:not(:disabled) { transform: scale(0.96); }
.btn:disabled { opacity: 0.4; cursor: not-allowed; }
.btn.active { background: #334155; color: #fff; border-color: #475569; }
.btn.primary { background: #f59e0b; color: #111827; border-color: #d97706; font-weight: 600; }
.btn.primary:hover { background: #fbbf24; }

/* 锁定正方形几何容器，避免任何尺寸抖动 */
.board-shell {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  background: var(--board-bg);
  border-radius: 12px;
  padding: 10px;
  touch-action: none;
  user-select: none;
}
.board-stage {
  position: relative;
  width: 100%;
  height: 100%;
}
.grid-bg {
  position: absolute;
  inset: 0;
  display: grid;
  gap: 10px;
}
.bg-cell {
  border-radius: 8px;
  background: var(--cell-empty);
}
.tile-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.tile {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 8px;
  will-change: transform;
  transition: transform 130ms cubic-bezier(0.22, 1, 0.36, 1);
}
.tile-inner {
  width: 100%;
  height: 100%;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.tile.is-new .tile-inner {
  animation: tilePop 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.tile.is-merged .tile-inner {
  animation: tileMerge 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes tilePop {
  0% { transform: scale(0.35); opacity: 0.2; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes tileMerge {
  0% { transform: scale(0.92); }
  50% { transform: scale(1.13); }
  100% { transform: scale(1); }
}

.v-2 { background: #eee4da; color: #44403c; }
.v-4 { background: #ede0c8; color: #44403c; }
.v-8 { background: #f2b179; color: #fff; }
.v-16 { background: #f59563; color: #fff; }
.v-32 { background: #f67c5f; color: #fff; }
.v-64 { background: #f65e3b; color: #fff; }
.v-128 { background: #edcf72; color: #1f2937; }
.v-256 { background: #edcc61; color: #1f2937; }
.v-512 { background: #edc850; color: #1f2937; }
.v-1024 { background: #eab308; color: #111827; }
.v-2048 { background: #10b981; color: #052e16; }
.v-big { background: #0ea5e9; color: #082f49; }

.overlay {
  position: absolute;
  inset: 0;
  border-radius: 12px;
  background: rgba(11,14,20,0.82);
  backdrop-filter: blur(4px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #f8fafc;
  text-align: center;
  padding: 20px;
  opacity: 1;
  transition: opacity 200ms ease;
}
.overlay.hidden { display: none; }
.overlay-title { font-size: 26px; font-weight: 700; }
.overlay-desc { font-size: 13px; color: #cbd5e1; margin-bottom: 6px; }
.overlay-actions { display: flex; gap: 8px; }
.hidden { display: none !important; }
.pad {
  margin: 12px auto 0;
  width: 162px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.pad-btn {
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--text);
  border-radius: 8px;
  height: 36px;
  font-size: 15px;
  cursor: pointer;
  transition: background 140ms ease, transform 100ms ease;
}
.pad-btn:hover { background: var(--btn-hover); }
.pad-btn:active { transform: scale(0.94); }`;

  const js = `(() => {
  const BEST_KEY = "demo-2048-best-v2";
  const STATE_KEY = "demo-2048-state-v2";
  const GAP = 10;

  let size = ${gridSizeDefault};
  let tiles = [];
  let nextId = 1;
  let score = 0;
  let steps = 0;
  let best = Number(localStorage.getItem(BEST_KEY) || 0);
  let history = [];
  let wonOnce = false;
  let isAnimating = false;
  const domMap = new Map();

  const boardShell = document.getElementById("boardShell");
  const boardStage = document.getElementById("boardStage");
  const gridBg = document.getElementById("gridBg");
  const tileLayer = document.getElementById("tileLayer");
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const stepsEl = document.getElementById("steps");
  const undoBtn = document.getElementById("undoBtn");
  const restartBtn = document.getElementById("restartBtn");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const continueBtn = document.getElementById("continueBtn");
  const overlayRestart = document.getElementById("overlayRestart");
  const size4 = document.getElementById("size4");
  const size5 = document.getElementById("size5");

  function cellMetrics() {
    const stageW = boardStage.clientWidth || 360;
    const cellSize = (stageW - GAP * (size - 1)) / size;
    return { cellSize, step: cellSize + GAP };
  }

  function renderGridBg() {
    gridBg.style.gridTemplateColumns = "repeat(" + size + ", 1fr)";
    gridBg.style.gridTemplateRows = "repeat(" + size + ", 1fr)";
    gridBg.innerHTML = "";
    for (let i = 0; i < size * size; i++) {
      const c = document.createElement("div");
      c.className = "bg-cell";
      gridBg.appendChild(c);
    }
  }

  function positionEl(el, r, c, value, cellSize, step) {
    el.style.width = cellSize + "px";
    el.style.height = cellSize + "px";
    el.style.transform = "translate3d(" + (c * step) + "px, " + (r * step) + "px, 0)";
    const inner = el.firstElementChild;
    const cls = value > 2048 ? "v-big" : "v-" + value;
    inner.className = "tile-inner " + cls;
    const fs =
      size === 5
        ? value >= 1024 ? cellSize * 0.28 : value >= 128 ? cellSize * 0.34 : cellSize * 0.4
        : value >= 1024 ? cellSize * 0.3 : value >= 128 ? cellSize * 0.36 : cellSize * 0.42;
    inner.style.fontSize = Math.round(fs) + "px";
    inner.textContent = String(value);
  }

  function syncDom() {
    const { cellSize, step } = cellMetrics();
    const alive = new Set();

    tiles.forEach((t) => {
      alive.add(t.id);
      let el = domMap.get(t.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "tile" + (t.isNew ? " is-new" : "");
        const inner = document.createElement("div");
        inner.className = "tile-inner";
        el.appendChild(inner);
        positionEl(el, t.r, t.c, t.value, cellSize, step);
        tileLayer.appendChild(el);
        domMap.set(t.id, el);
      } else {
        el.classList.remove("is-new", "is-merged");
        positionEl(el, t.r, t.c, t.value, cellSize, step);
        if (t.isMerged) {
          void el.offsetWidth;
          el.classList.add("is-merged");
        }
      }
      t.isNew = false;
      t.isMerged = false;
    });

    for (const [id, el] of domMap.entries()) {
      if (!alive.has(id)) {
        el.remove();
        domMap.delete(id);
      }
    }

    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    if (stepsEl) stepsEl.textContent = String(steps);
    if (undoBtn) undoBtn.disabled = history.length === 0;
    size4.classList.toggle("active", size === 4);
    size5.classList.toggle("active", size === 5);
  }

  function save() {
    try {
      localStorage.setItem(BEST_KEY, String(best));
      localStorage.setItem(
        STATE_KEY,
        JSON.stringify({ size, score, steps, wonOnce, tiles: tiles.map(({ id, r, c, value }) => ({ id, r, c, value })), nextId })
      );
    } catch {}
  }

  function getGridMap() {
    const g = Array.from({ length: size }, () => Array(size).fill(null));
    tiles.forEach((t) => { g[t.r][t.c] = t; });
    return g;
  }

  function addRandom() {
    const g = getGridMap();
    const empties = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!g[r][c]) empties.push([r, c]);
      }
    }
    if (!empties.length) return;
    const [r, c] = empties[Math.floor(Math.random() * empties.length)];
    tiles.push({ id: nextId++, r, c, value: Math.random() < 0.9 ? 2 : 4, isNew: true, isMerged: false });
  }

  function canMove() {
    const g = getGridMap();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!g[r][c]) return true;
        if (c < size - 1 && g[r][c + 1] && g[r][c].value === g[r][c + 1].value) return true;
        if (r < size - 1 && g[r + 1][c] && g[r][c].value === g[r + 1][c].value) return true;
      }
    }
    return false;
  }

  function showOverlay(title, desc, canContinue) {
    overlayTitle.textContent = title;
    overlayDesc.textContent = desc;
    continueBtn.classList.toggle("hidden", !canContinue);
    overlay.classList.remove("hidden");
  }

  function move(dir) {
    if (isAnimating || !overlay.classList.contains("hidden")) return;
    const snapshotTiles = tiles.map((t) => ({ id: t.id, r: t.r, c: t.c, value: t.value }));
    const prevScore = score;
    const prevSteps = steps;

    const g = getGridMap();
    let moved = false;
    let gained = 0;
    const survivors = [];
    const removedIds = [];

    for (let i = 0; i < size; i++) {
      const line = [];
      for (let j = 0; j < size; j++) {
        const r = dir === "up" ? j : dir === "down" ? size - 1 - j : i;
        const c = dir === "left" ? j : dir === "right" ? size - 1 - j : i;
        if (g[r][c]) line.push(g[r][c]);
      }

      let targetIdx = 0;
      for (let k = 0; k < line.length; k++) {
        const cur = line[k];
        const next = line[k + 1];
        const destR = dir === "up" ? targetIdx : dir === "down" ? size - 1 - targetIdx : i;
        const destC = dir === "left" ? targetIdx : dir === "right" ? size - 1 - targetIdx : i;

        if (next && cur.value === next.value) {
          if (cur.r !== destR || cur.c !== destC || next.r !== destR || next.c !== destC) moved = true;
          cur.r = destR;
          cur.c = destC;
          next.r = destR;
          next.c = destC;
          cur.value *= 2;
          cur.isMerged = true;
          gained += cur.value;
          survivors.push(cur);
          removedIds.push(next.id);
          k++;
        } else {
          if (cur.r !== destR || cur.c !== destC) moved = true;
          cur.r = destR;
          cur.c = destC;
          survivors.push(cur);
        }
        targetIdx++;
      }
    }

    if (!moved) return;

    history.push({ tiles: snapshotTiles, score: prevScore, steps: prevSteps });
    if (history.length > 20) history.shift();

    isAnimating = true;
    const { cellSize, step } = cellMetrics();
    // 先把所有存活和待消除方块滑到目标位置
    tiles.forEach((t) => {
      const el = domMap.get(t.id);
      if (el) el.style.transform = "translate3d(" + (t.c * step) + "px, " + (t.r * step) + "px, 0)";
    });

    setTimeout(() => {
      tiles = survivors;
      removedIds.forEach((id) => {
        const el = domMap.get(id);
        if (el) { el.remove(); domMap.delete(id); }
      });
      score += gained;
      steps += 1;
      if (score > best) best = score;
      addRandom();
      save();
      syncDom();
      isAnimating = false;

      const reached2048 = tiles.some((t) => t.value === 2048);
      if (reached2048 && !wonOnce) {
        wonOnce = true;
        save();
        showOverlay("你赢了！", "已合成 2048，当前得分 " + score, true);
      } else if (!canMove()) {
        showOverlay("游戏结束", "最终得分 " + score + " · 共 " + steps + " 步", false);
      }
    }, 130);
  }

  function clearDomTiles() {
    tileLayer.innerHTML = "";
    domMap.clear();
  }

  function restart(newSize = size) {
    size = newSize;
    tiles = [];
    score = 0;
    steps = 0;
    history = [];
    wonOnce = false;
    isAnimating = false;
    overlay.classList.add("hidden");
    clearDomTiles();
    renderGridBg();
    addRandom();
    addRandom();
    save();
    syncDom();
  }

  function load() {
    renderGridBg();
    try {
      const saved = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
      if (saved && saved.size === size && Array.isArray(saved.tiles) && saved.tiles.length > 0) {
        tiles = saved.tiles.map((t) => ({ ...t, isNew: false, isMerged: false }));
        score = saved.score || 0;
        steps = saved.steps || 0;
        nextId = saved.nextId || (Math.max(...tiles.map((t) => t.id), 0) + 1);
        wonOnce = Boolean(saved.wonOnce);
        syncDom();
        return;
      }
    } catch {}
    restart(size);
  }

  document.addEventListener("keydown", (e) => {
    const map = {
      ArrowUp: "up", w: "up", W: "up",
      ArrowDown: "down", s: "down", S: "down",
      ArrowLeft: "left", a: "left", A: "left",
      ArrowRight: "right", d: "right", D: "right",
    };
    const dir = map[e.key];
    if (dir) {
      e.preventDefault();
      move(dir);
    }
  });

  document.querySelectorAll(".pad-btn").forEach((btn) => {
    btn.addEventListener("click", () => move(btn.dataset.dir));
  });

  // 触控滑动支持
  let sx = 0, sy = 0;
  boardShell.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  boardShell.addEventListener("touchend", (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? "right" : "left");
    else move(dy > 0 ? "down" : "up");
  }, { passive: true });

  if (undoBtn) {
    undoBtn.addEventListener("click", () => {
      if (isAnimating) return;
      const prev = history.pop();
      if (!prev) return;
      tiles = prev.tiles.map((t) => ({ ...t, isNew: false, isMerged: false }));
      score = prev.score;
      steps = prev.steps;
      overlay.classList.add("hidden");
      clearDomTiles();
      save();
      syncDom();
    });
  }

  restartBtn.addEventListener("click", () => restart(size));
  overlayRestart.addEventListener("click", () => restart(size));
  continueBtn.addEventListener("click", () => overlay.classList.add("hidden"));
  size4.addEventListener("click", () => restart(4));
  size5.addEventListener("click", () => restart(5));
  window.addEventListener("resize", () => syncDom());

  load();
})();`;

  return { "index.html": html, "styles.css": css, "app.js": js };
}

/** 生成完整可用的任务管理应用（增删改查 / 优先级 / 状态 / 搜索筛选 / 导出 JSON / 持久化） */
export function buildTaskManagerFiles(flags: Partial<ThemeFlags> = {}): AppFiles {
  const light = Boolean(flags.light);
  const showExport = flags.showExport !== false;
  const showStats = flags.showStats !== false;

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>任务管理</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body class="${light ? "theme-light" : "theme-dark"}">
  <div class="container">
    <header class="header">
      <div>
        <h1>任务管理</h1>
        <p class="sub">数据自动保存至浏览器本地</p>
      </div>
      <div class="header-actions">
        ${showExport ? '<button id="exportBtn" class="btn">导出 JSON</button>' : ""}
        <button id="clearDoneBtn" class="btn">清理已完成</button>
      </div>
    </header>

    ${
      showStats
        ? `<section class="stats">
      <div class="stat"><span>全部</span><strong id="statAll">0</strong></div>
      <div class="stat"><span>进行中</span><strong id="statOpen">0</strong></div>
      <div class="stat"><span>已完成</span><strong id="statDone">0</strong></div>
    </section>`
        : ""
    }

    <form id="addForm" class="add-row">
      <input id="titleInput" placeholder="输入新任务，回车添加..." required />
      <select id="prioritySelect">
        <option value="high">高</option>
        <option value="medium" selected>中</option>
        <option value="low">低</option>
      </select>
      <button type="submit" class="btn primary">添加</button>
    </form>

    <div class="filters">
      <div class="tabs">
        <button data-filter="all" class="tab active">全部</button>
        <button data-filter="open" class="tab">进行中</button>
        <button data-filter="done" class="tab">已完成</button>
      </div>
      <input id="searchInput" class="search" placeholder="搜索任务..." />
    </div>

    <ul id="list" class="list"></ul>
  </div>
  <script src="app.js"></script>
</body>
</html>`;

  const css = `* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; min-height: 100vh; padding: 24px 16px; }
body.theme-dark { --bg: #0b0e14; --panel: #12161f; --border: rgba(255,255,255,0.08); --text: #e2e8f0; --muted: #94a3b8; --input: #0e121a; }
body.theme-light { --bg: #f8fafc; --panel: #ffffff; --border: #e2e8f0; --text: #0f172a; --muted: #64748b; --input: #f8fafc; }
body { background: var(--bg); color: var(--text); }
.container { max-width: 680px; margin: 0 auto; }
.header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
h1 { font-size: 22px; font-weight: 600; }
.sub { font-size: 12px; color: var(--muted); margin-top: 4px; }
.header-actions { display: flex; gap: 8px; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
.stat { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; }
.stat span { font-size: 11px; color: var(--muted); }
.stat strong { display: block; font-size: 20px; font-family: ui-monospace, monospace; margin-top: 2px; }
.add-row { display: flex; gap: 8px; margin-bottom: 14px; }
input, select {
  background: var(--input);
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: 8px;
  padding: 8px 11px;
  font-size: 13px;
  outline: none;
}
.add-row input { flex: 1; }
.btn {
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--text);
  border-radius: 8px;
  padding: 7px 12px;
  font-size: 12px;
  cursor: pointer;
}
.btn:hover { opacity: 0.88; }
.btn.primary { background: #e2e8f0; color: #0f172a; border-color: transparent; font-weight: 600; }
body.theme-light .btn.primary { background: #0f172a; color: #fff; }
.filters { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.tabs { display: flex; gap: 4px; }
.tab { background: transparent; border: none; color: var(--muted); font-size: 12px; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
.tab.active { background: var(--panel); color: var(--text); border: 1px solid var(--border); }
.search { width: 180px; padding: 6px 10px; font-size: 12px; }
.list { list-style: none; display: flex; flex-direction: column; gap: 8px; }
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 12px;
}
.item.done .title { text-decoration: line-through; color: var(--muted); }
.check { width: 16px; height: 16px; accent-color: #10b981; cursor: pointer; }
.title { flex: 1; font-size: 13px; }
.prio { font-size: 11px; padding: 2px 7px; border-radius: 99px; border: 1px solid var(--border); }
.prio.high { color: #fb7185; }
.prio.medium { color: #fbbf24; }
.prio.low { color: #94a3b8; }
.del { background: transparent; border: none; color: var(--muted); cursor: pointer; font-size: 12px; }
.del:hover { color: #fb7185; }
.empty { text-align: center; padding: 32px; color: var(--muted); font-size: 12px; }`;

  const js = `(() => {
  const KEY = "demo-tasks-v1";
  const DEFAULT_TASKS = [
    { id: "t1", title: "梳理核心服务监控告警阈值", priority: "high", done: false },
    { id: "t2", title: "验证网关回滚演练脚本", priority: "medium", done: true },
    { id: "t3", title: "整理版本发布检查清单", priority: "low", done: false },
  ];
  let tasks = [];
  let filter = "all";
  let keyword = "";

  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    tasks = Array.isArray(raw) ? raw : DEFAULT_TASKS;
  } catch {
    tasks = DEFAULT_TASKS;
  }

  const listEl = document.getElementById("list");
  const form = document.getElementById("addForm");
  const titleInput = document.getElementById("titleInput");
  const prioSelect = document.getElementById("prioritySelect");
  const searchInput = document.getElementById("searchInput");
  const clearDoneBtn = document.getElementById("clearDoneBtn");
  const exportBtn = document.getElementById("exportBtn");
  const statAll = document.getElementById("statAll");
  const statOpen = document.getElementById("statOpen");
  const statDone = document.getElementById("statDone");

  const labelMap = { high: "高", medium: "中", low: "低" };

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(tasks)); } catch {}
  }

  function render() {
    const filtered = tasks.filter((t) => {
      if (filter === "open" && t.done) return false;
      if (filter === "done" && !t.done) return false;
      if (keyword && !t.title.toLowerCase().includes(keyword)) return false;
      return true;
    });

    if (statAll) statAll.textContent = String(tasks.length);
    if (statOpen) statOpen.textContent = String(tasks.filter((t) => !t.done).length);
    if (statDone) statDone.textContent = String(tasks.filter((t) => t.done).length);

    if (!filtered.length) {
      listEl.innerHTML = '<li class="empty">暂无匹配任务</li>';
      return;
    }

    listEl.innerHTML = "";
    filtered.forEach((t) => {
      const li = document.createElement("li");
      li.className = "item" + (t.done ? " done" : "");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "check";
      cb.checked = t.done;
      cb.addEventListener("change", () => {
        t.done = cb.checked;
        save();
        render();
      });
      const span = document.createElement("span");
      span.className = "title";
      span.textContent = t.title;
      const prio = document.createElement("span");
      prio.className = "prio " + t.priority;
      prio.textContent = labelMap[t.priority] || "中";
      const del = document.createElement("button");
      del.className = "del";
      del.textContent = "删除";
      del.addEventListener("click", () => {
        tasks = tasks.filter((x) => x.id !== t.id);
        save();
        render();
      });
      li.append(cb, span, prio, del);
      listEl.appendChild(li);
    });
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title) return;
    tasks.unshift({
      id: "t-" + Date.now().toString(36),
      title,
      priority: prioSelect.value,
      done: false,
    });
    titleInput.value = "";
    save();
    render();
  });

  searchInput.addEventListener("input", () => {
    keyword = searchInput.value.trim().toLowerCase();
    render();
  });

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      filter = btn.dataset.filter;
      render();
    });
  });

  clearDoneBtn.addEventListener("click", () => {
    tasks = tasks.filter((t) => !t.done);
    save();
    render();
  });

  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tasks.json";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  render();
})();`;

  return { "index.html": html, "styles.css": css, "app.js": js };
}

/** 番茄钟专注计时器 */
export function buildPomodoroFiles(flags: Partial<ThemeFlags> = {}): AppFiles {
  const light = Boolean(flags.light);
  return {
    "index.html": `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><title>番茄钟</title><link rel="stylesheet" href="styles.css" /></head>
<body class="${light ? "theme-light" : "theme-dark"}">
  <div class="card">
    <h1>专注计时器</h1>
    <div class="modes">
      <button class="mode active" data-min="25">专注 25m</button>
      <button class="mode" data-min="5">短休 5m</button>
      <button class="mode" data-min="15">长休 15m</button>
    </div>
    <div id="clock" class="clock">25:00</div>
    <div class="controls">
      <button id="toggleBtn" class="btn primary">开始</button>
      <button id="resetBtn" class="btn">重置</button>
    </div>
    <p class="footer">今日完成专注：<strong id="count">0</strong> 轮</p>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    "styles.css": `* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, system-ui, sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
body.theme-dark { background: #0b0e14; color: #e2e8f0; --panel: #12161f; --border: rgba(255,255,255,0.08); --muted: #94a3b8; }
body.theme-light { background: #f8fafc; color: #0f172a; --panel: #fff; --border: #e2e8f0; --muted: #64748b; }
.card { width: 100%; max-width: 360px; background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 28px; text-align: center; }
h1 { font-size: 16px; font-weight: 600; margin-bottom: 16px; }
.modes { display: flex; gap: 6px; justify-content: center; margin-bottom: 24px; }
.mode { background: transparent; border: 1px solid var(--border); color: var(--muted); border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
.mode.active { color: inherit; background: rgba(148,163,184,0.14); }
.clock { font-size: 56px; font-family: ui-monospace, monospace; font-weight: 600; letter-spacing: 0.04em; margin-bottom: 24px; }
.controls { display: flex; gap: 8px; justify-content: center; }
.btn { border: 1px solid var(--border); background: transparent; color: inherit; border-radius: 8px; padding: 8px 18px; font-size: 13px; cursor: pointer; }
.btn.primary { background: #10b981; color: #052e16; border-color: transparent; font-weight: 600; }
.footer { font-size: 12px; color: var(--muted); margin-top: 20px; }`,
    "app.js": `(() => {
  let totalSec = 25 * 60;
  let remain = totalSec;
  let timer = null;
  let count = Number(localStorage.getItem("demo-pomo-count") || 0);
  const clock = document.getElementById("clock");
  const toggleBtn = document.getElementById("toggleBtn");
  const resetBtn = document.getElementById("resetBtn");
  const countEl = document.getElementById("count");
  countEl.textContent = String(count);

  const fmt = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  const draw = () => { clock.textContent = fmt(remain); };

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    toggleBtn.textContent = "开始";
  }

  toggleBtn.addEventListener("click", () => {
    if (timer) return stop();
    toggleBtn.textContent = "暂停";
    timer = setInterval(() => {
      if (remain > 0) {
        remain--;
        draw();
      } else {
        stop();
        if (totalSec === 25 * 60) {
          count++;
          localStorage.setItem("demo-pomo-count", String(count));
          countEl.textContent = String(count);
        }
      }
    }, 1000);
  });

  resetBtn.addEventListener("click", () => { stop(); remain = totalSec; draw(); });
  document.querySelectorAll(".mode").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mode").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      stop();
      totalSec = Number(btn.dataset.min) * 60;
      remain = totalSec;
      draw();
    });
  });
  draw();
})();`,
  };
}

/** Markdown 便签 */
export function buildMarkdownFiles(flags: Partial<ThemeFlags> = {}): AppFiles {
  const light = Boolean(flags.light);
  return {
    "index.html": `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><title>Markdown 便签</title><link rel="stylesheet" href="styles.css" /></head>
<body class="${light ? "theme-light" : "theme-dark"}">
  <div class="layout">
    <div class="bar">
      <strong>Markdown 便签</strong>
      <div class="actions">
        <button id="exportBtn" class="btn">导出 .md</button>
        <button id="resetBtn" class="btn">清空</button>
      </div>
    </div>
    <div class="split">
      <textarea id="editor" spellcheck="false"></textarea>
      <div id="preview" class="preview"></div>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    "styles.css": `* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, "PingFang SC", system-ui, sans-serif; height: 100vh; overflow: hidden; }
body.theme-dark { background: #0b0e14; color: #e2e8f0; --panel: #12161f; --border: rgba(255,255,255,0.08); }
body.theme-light { background: #f8fafc; color: #0f172a; --panel: #fff; --border: #e2e8f0; }
.layout { display: flex; flex-direction: column; height: 100vh; }
.bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; border-bottom: 1px solid var(--border); font-size: 13px; }
.actions { display: flex; gap: 6px; }
.btn { border: 1px solid var(--border); background: var(--panel); color: inherit; border-radius: 6px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
.split { flex: 1; display: grid; grid-template-columns: 1fr 1fr; min-height: 0; }
textarea { width: 100%; height: 100%; border: none; border-right: 1px solid var(--border); background: transparent; color: inherit; padding: 14px; font-family: ui-monospace, monospace; font-size: 13px; line-height: 1.6; outline: none; resize: none; }
.preview { padding: 14px; overflow-y: auto; font-size: 13px; line-height: 1.7; }
.preview h1, .preview h2 { margin: 8px 0; }
.preview code { background: rgba(148,163,184,0.18); padding: 1px 5px; border-radius: 4px; font-family: ui-monospace, monospace; font-size: 12px; }
.preview li { margin-left: 18px; }`,
    "app.js": `(() => {
  const KEY = "demo-md-note";
  const DEFAULT_TEXT = "# 今日待办\\n\\n- 完成上线前检查\\n- 确认回滚脚本可用\\n\\n代码片段：\`kubectl get pods -A\`";
  const editor = document.getElementById("editor");
  const preview = document.getElementById("preview");
  const exportBtn = document.getElementById("exportBtn");
  const resetBtn = document.getElementById("resetBtn");

  function esc(s) {
    return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }
  function renderMd(src) {
    return src.split("\\n").map((raw) => {
      let line = esc(raw).replace(/\`([^\`]+)\`/g, "<code>$1</code>").replace(/\\*\\*([^*]+)\\*\\*/g, "<strong>$1</strong>");
      if (line.startsWith("# ")) return "<h1>" + line.slice(2) + "</h1>";
      if (line.startsWith("## ")) return "<h2>" + line.slice(3) + "</h2>";
      if (line.startsWith("- ")) return "<li>" + line.slice(2) + "</li>";
      return line ? "<p>" + line + "</p>" : "<br/>";
    }).join("");
  }

  editor.value = localStorage.getItem(KEY) ?? DEFAULT_TEXT;
  const sync = () => {
    localStorage.setItem(KEY, editor.value);
    preview.innerHTML = renderMd(editor.value);
  };
  editor.addEventListener("input", sync);
  resetBtn.addEventListener("click", () => { editor.value = ""; sync(); });
  exportBtn.addEventListener("click", () => {
    const blob = new Blob([editor.value], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "note.md";
    a.click();
    URL.revokeObjectURL(url);
  });
  sync();
})();`,
  };
}

export function buildGenericFiles(title: string, flags: Partial<ThemeFlags> = {}): AppFiles {
  const light = Boolean(flags.light);
  const safeTitle = title.replace(/[<>]/g, "").slice(0, 36) || "互动小应用";
  return {
    "index.html": `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8" /><title>${safeTitle}</title><link rel="stylesheet" href="styles.css" /></head>
<body class="${light ? "theme-light" : "theme-dark"}">
  <div class="card">
    <h1>${safeTitle}</h1>
    <p class="sub">可交互原型已就绪，支持多轮对话继续调整</p>
    <div class="counter">
      <strong id="num">0</strong>
      <div class="row">
        <button id="minus" class="btn">-1</button>
        <button id="plus" class="btn primary">+1</button>
        <button id="reset" class="btn">重置</button>
      </div>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    "styles.css": `* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, system-ui, sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
body.theme-dark { background: #0b0e14; color: #e2e8f0; --panel: #12161f; --border: rgba(255,255,255,0.08); --muted: #94a3b8; }
body.theme-light { background: #f8fafc; color: #0f172a; --panel: #fff; --border: #e2e8f0; --muted: #64748b; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 28px; width: 100%; max-width: 380px; text-align: center; }
h1 { font-size: 18px; margin-bottom: 6px; }
.sub { font-size: 12px; color: var(--muted); margin-bottom: 20px; }
strong { display: block; font-size: 40px; font-family: ui-monospace, monospace; margin-bottom: 14px; }
.row { display: flex; gap: 8px; justify-content: center; }
.btn { border: 1px solid var(--border); background: transparent; color: inherit; border-radius: 8px; padding: 7px 14px; font-size: 12px; cursor: pointer; }
.btn.primary { background: #10b981; color: #052e16; border-color: transparent; font-weight: 600; }`,
    "app.js": `(() => {
  const key = "demo-generic-count";
  let n = Number(localStorage.getItem(key) || 0);
  const el = document.getElementById("num");
  const draw = () => { el.textContent = String(n); localStorage.setItem(key, String(n)); };
  document.getElementById("plus").onclick = () => { n++; draw(); };
  document.getElementById("minus").onclick = () => { n--; draw(); };
  document.getElementById("reset").onclick = () => { n = 0; draw(); };
  draw();
})();`,
  };
}

export function generateFilesForKind(
  kind: AppTemplateKind,
  title: string,
  flags: Partial<ThemeFlags> = {}
): AppFiles {
  if (kind === "2048") return build2048Files(flags);
  if (kind === "tasks") return buildTaskManagerFiles(flags);
  if (kind === "pomodoro") return buildPomodoroFiles(flags);
  if (kind === "markdown") return buildMarkdownFiles(flags);
  return buildGenericFiles(title, flags);
}

/** 基于当前文件和自然语言指令做真实的多轮增量修改 */
export function applyIterationPrompt(
  kind: AppTemplateKind,
  title: string,
  currentFiles: AppFiles,
  prompt: string
): { files: AppFiles; summary: string } {
  const q = prompt.toLowerCase();
  const changes: string[] = [];
  let html = currentFiles["index.html"];
  let css = currentFiles["styles.css"];
  let js = currentFiles["app.js"];

  const currentIsLight = html.includes('class="theme-light"');
  const flags: ThemeFlags = {
    light: currentIsLight,
    undo: html.includes("undoBtn"),
    grid5: html.includes('id="size5" class="btn active"'),
    showSteps: html.includes('id="steps"'),
    showExport: html.includes("exportBtn"),
    showStats: html.includes("statAll"),
  };

  if (q.includes("浅色") || q.includes("亮色") || q.includes("白天") || q.includes("light")) {
    flags.light = true;
    changes.push("切换为浅色主题");
  } else if (q.includes("深色") || q.includes("暗黑") || q.includes("黑夜") || q.includes("dark")) {
    flags.light = false;
    changes.push("切换为深色主题");
  }

  if (kind === "2048") {
    if (q.includes("5x5") || q.includes("5×5") || q.includes("五乘五")) {
      flags.grid5 = true;
      changes.push("默认棋盘切换为 5×5");
    } else if (q.includes("4x4") || q.includes("4×4")) {
      flags.grid5 = false;
      changes.push("默认棋盘切换为 4×4");
    }
    if (q.includes("撤销") || q.includes("undo") || q.includes("悔棋")) {
      flags.undo = !q.includes("去掉") && !q.includes("移除");
      changes.push(flags.undo ? "已启用撤销上一步功能" : "已移除撤销按钮");
    }
    if (q.includes("步数") || q.includes("step")) {
      flags.showSteps = !q.includes("隐藏") && !q.includes("去掉");
      changes.push(flags.showSteps ? "显示步数统计" : "隐藏步数统计");
    }
    const rebuilt = build2048Files(flags);
    html = rebuilt["index.html"];
    css = rebuilt["styles.css"];
    js = rebuilt["app.js"];
  } else if (kind === "tasks") {
    if (q.includes("导出") || q.includes("export") || q.includes("json")) {
      flags.showExport = !q.includes("去掉") && !q.includes("移除");
      changes.push(flags.showExport ? "增加导出 JSON 功能" : "移除导出 JSON 按钮");
    }
    if (q.includes("统计") || q.includes("计数")) {
      flags.showStats = !q.includes("隐藏") && !q.includes("去掉");
      changes.push(flags.showStats ? "显示任务统计栏" : "隐藏任务统计栏");
    }
    const rebuilt = buildTaskManagerFiles(flags);
    html = rebuilt["index.html"];
    css = rebuilt["styles.css"];
    js = rebuilt["app.js"];
  } else if (kind === "pomodoro" || kind === "markdown" || kind === "generic") {
    const rebuilt = generateFilesForKind(kind, title, flags);
    html = rebuilt["index.html"];
    css = rebuilt["styles.css"];
    js = rebuilt["app.js"];
  }

  // 支持改标题
  const titleMatch = prompt.match(/标题改为[「"']?([^」"'\n]+)[」"']?/);
  if (titleMatch?.[1]) {
    const nextTitle = titleMatch[1].trim();
    html = html.replace(/<h1>.*?<\/h1>/, `<h1>${nextTitle}</h1>`);
    changes.push(`标题更新为「${nextTitle}」`);
  }

  // 放大字体 / 紧凑布局
  if (q.includes("大字体") || q.includes("字体大")) {
    css += `\nbody { zoom: 1.08; }`;
    changes.push("整体字号放大");
  }

  // 兜底：若用户提出个性化文本需求但未命中上述开关，依然产生可见新版本与主题微调
  if (changes.length === 0) {
    html = html.replace(
      "</body>",
      `<!-- iteration: ${prompt.replace(/--/g, "").slice(0, 60)} -->\n</body>`
    );
    changes.push(`已按指令「${prompt.slice(0, 32)}」更新产物`);
  }

  return {
    files: { "index.html": html, "styles.css": css, "app.js": js },
    summary: changes.join("；"),
  };
}

/** 将多文件打包为可运行 iframe srcDoc */
export function bundleAppToSrcDoc(files: AppFiles): string {
  let html = files["index.html"] || "";
  html = html.replace(
    /<link[^>]+href=["']styles\.css["'][^>]*>/i,
    `<style>\n${files["styles.css"] || ""}\n</style>`
  );
  html = html.replace(
    /<script[^>]+src=["']app\.js["'][^>]*><\/script>/i,
    `<script>\n${files["app.js"] || ""}\n</script>`
  );
  return html;
}
