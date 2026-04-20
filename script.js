/* eslint-disable no-use-before-define */

const $ = (sel) => document.querySelector(sel);

const els = {
  nInput: $("#nInput"),
  speedInput: $("#speedInput"),
  speedLabel: $("#speedLabel"),
  buildBtn: $("#buildBtn"),
  playPauseBtn: $("#playPauseBtn"),
  stepBtn: $("#stepBtn"),
  resetBtn: $("#resetBtn"),
  statusBadge: $("#statusBadge"),
  statusText: $("#statusText"),
  stepCounter: $("#stepCounter"),
  solutionCounter: $("#solutionCounter"),
  progressFill: $("#progressFill"),
  explainNow: $("#explainNow"),
  explainSmall: $("#explainSmall"),
  log: $("#log"),
  board: $("#board"),
};

/** @type {{ n: number, steps: Step[], idx: number, playing: boolean, timer: number|null }} */
const state = {
  n: 8,
  steps: [],
  idx: 0,
  playing: false,
  timer: null,
};

/**
 * @typedef {{ kind: 'try'|'conflict'|'place'|'remove'|'solution'|'done',
 *            row: number|null,
 *            col: number|null,
 *            queens: (number|null)[],
 *            message: string,
 *            conflictWith?: { row: number, col: number, reason: 'column'|'diag' } | null
 * }} Step
 */

init();

function init() {
  els.speedInput.addEventListener("input", () => {
    updateSpeedLabel();
    if (state.playing) {
      stopPlayback();
      startPlayback();
    }
  });

  els.buildBtn.addEventListener("click", () => buildSteps());
  els.playPauseBtn.addEventListener("click", () => togglePlayPause());
  els.stepBtn.addEventListener("click", () => singleStep());
  els.resetBtn.addEventListener("click", () => resetToStart());

  updateSpeedLabel();
  renderEmptyBoard(parseN());
  setUiMode("ready");
  renderFromState();
}

function parseN() {
  const raw = Number(els.nInput.value);
  const n = Number.isFinite(raw) ? Math.floor(raw) : 8;
  return clamp(n, 4, 14);
}

function buildSteps() {
  stopPlayback();

  const n = parseN();
  els.nInput.value = String(n);
  state.n = n;
  state.idx = 0;
  state.steps = [];

  renderEmptyBoard(n);
  els.log.textContent = "";

  setUiMode("building");
  const { steps, solutions } = generateSteps(n);

  state.steps = steps;
  state.idx = 0;

  setUiMode("built");
  els.solutionCounter.textContent = `Solutions found: ${solutions}`;
  renderFromState();
  appendLog(`Built ${steps.length} steps for N=${n}.`);
}

function togglePlayPause() {
  if (!state.steps.length) return;
  if (state.playing) {
    stopPlayback();
  } else {
    startPlayback();
  }
  renderControls();
}

function startPlayback() {
  if (!state.steps.length) return;
  state.playing = true;
  setUiMode("playing");
  scheduleNextTick();
}

function stopPlayback() {
  state.playing = false;
  if (state.timer != null) window.clearTimeout(state.timer);
  state.timer = null;
  if (state.steps.length) setUiMode("paused");
}

function scheduleNextTick() {
  if (!state.playing) return;
  const delay = speedToDelayMs(Number(els.speedInput.value));
  state.timer = window.setTimeout(() => {
    state.timer = null;
    if (!state.playing) return;
    const advanced = advanceStep();
    if (!advanced) {
      stopPlayback();
      setUiMode("done");
      renderControls();
      return;
    }
    scheduleNextTick();
  }, delay);
}

function singleStep() {
  if (!state.steps.length) return;
  stopPlayback();
  const advanced = advanceStep();
  if (!advanced) setUiMode("done");
  renderControls();
}

function resetToStart() {
  stopPlayback();
  state.idx = 0;
  renderFromState();
  setUiMode("built");
  renderControls();
  appendLog("Reset to start.");
}

function advanceStep() {
  if (state.idx >= state.steps.length) return false;
  const step = state.steps[state.idx];
  state.idx += 1;
  renderStep(step);
  return state.idx <= state.steps.length;
}

function renderFromState() {
  if (!state.steps.length) {
    renderEmptyBoard(state.n);
    els.stepCounter.textContent = "Step 0 / 0";
    els.progressFill.style.width = "0%";
    els.explainNow.textContent = "—";
    return;
  }
  const idx = clamp(state.idx, 0, state.steps.length);
  const step = idx === 0 ? null : state.steps[idx - 1];
  if (!step) {
    renderEmptyBoard(state.n);
    els.explainNow.textContent = "Ready to start. Press Play or Step.";
  } else {
    renderStep(step, { skipLog: true });
  }
}

function renderStep(step, opts = {}) {
  const n = state.n;
  const { queens } = step;

  renderBoard(n, queens, {
    highlight: step.row != null && step.col != null ? { row: step.row, col: step.col } : null,
    kind: step.kind,
    conflictWith: step.conflictWith ?? null,
  });

  const current = state.idx;
  els.stepCounter.textContent = `Step ${current} / ${state.steps.length}`;
  const pct = Math.round((current / state.steps.length) * 100);
  els.progressFill.style.width = `${pct}%`;

  els.explainNow.textContent = step.message;
  els.explainSmall.textContent = explanationFor(step);

  if (!opts.skipLog) appendLog(step.message);

  if (step.kind === "done") {
    setUiMode("done");
    renderControls();
  }
}

function explanationFor(step) {
  switch (step.kind) {
    case "try":
      return "We are testing whether a queen can be placed safely at this cell.";
    case "conflict":
      if (step.conflictWith) {
        const { row, col, reason } = step.conflictWith;
        const why = reason === "column" ? "same column" : "same diagonal";
        return `Conflict: it attacks the queen at row ${row + 1}, col ${col + 1} (${why}).`;
      }
      return "Conflict: this cell is attacked by an existing queen.";
    case "place":
      return "Safe position. We place a queen and move to the next row.";
    case "remove":
      return "Dead end reached. We backtrack by removing the last queen and trying the next column.";
    case "solution":
      return "A complete solution is formed (queens in every row). The search continues to explain backtracking.";
    case "done":
      return "Finished exploring the search tree.";
    default:
      return "";
  }
}

function setUiMode(mode) {
  // modes: ready, building, built, playing, paused, done
  if (mode === "ready") {
    els.statusBadge.textContent = "Ready";
    els.statusBadge.className = "badge";
    els.statusText.textContent = "Choose N and click “Build steps”.";
  } else if (mode === "building") {
    els.statusBadge.textContent = "Working";
    els.statusBadge.className = "badge";
    els.statusText.textContent = "Generating step-by-step moves...";
  } else if (mode === "built") {
    els.statusBadge.textContent = "Built";
    els.statusBadge.className = "badge ok";
    els.statusText.textContent = "Press Play to animate or Step to advance.";
  } else if (mode === "playing") {
    els.statusBadge.textContent = "Playing";
    els.statusBadge.className = "badge ok";
    els.statusText.textContent = "Animating steps. Use Pause to stop.";
  } else if (mode === "paused") {
    els.statusBadge.textContent = "Paused";
    els.statusBadge.className = "badge";
    els.statusText.textContent = "Paused. You can Step or Play.";
  } else if (mode === "done") {
    els.statusBadge.textContent = "Done";
    els.statusBadge.className = "badge ok";
    els.statusText.textContent = "Finished. You can Reset or rebuild with a different N.";
  }
  renderControls();
}

function renderControls() {
  const hasSteps = state.steps.length > 0;
  const atEnd = hasSteps && state.idx >= state.steps.length;

  els.playPauseBtn.disabled = !hasSteps || atEnd;
  els.stepBtn.disabled = !hasSteps || atEnd;
  els.resetBtn.disabled = !hasSteps;
  els.buildBtn.disabled = false;

  els.playPauseBtn.textContent = state.playing ? "Pause" : "Play";
}

function updateSpeedLabel() {
  const v = Number(els.speedInput.value);
  const delay = speedToDelayMs(v);
  const label =
    v >= 85 ? "Very fast" : v >= 70 ? "Fast" : v >= 45 ? "Normal" : v >= 25 ? "Slow" : "Very slow";
  els.speedLabel.textContent = `${label} (${delay}ms)`;
}

function speedToDelayMs(v) {
  // v in [1..100] -> delay in [900..60] (non-linear for nicer control)
  const t = clamp(v, 1, 100) / 100;
  const eased = 1 - Math.pow(t, 1.7);
  return Math.round(60 + eased * 840);
}

function appendLog(line) {
  const maxLines = 350;
  const existing = els.log.textContent ? els.log.textContent.split("\n") : [];
  existing.push(line);
  const trimmed = existing.length > maxLines ? existing.slice(existing.length - maxLines) : existing;
  els.log.textContent = trimmed.join("\n");
  els.log.scrollTop = els.log.scrollHeight;
}

function renderEmptyBoard(n) {
  els.board.style.setProperty("--n", String(n));
  els.board.innerHTML = "";
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      const cell = document.createElement("div");
      const light = (r + c) % 2 === 0;
      cell.className = `cell ${light ? "light" : "dark"}`;
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      const coord = document.createElement("div");
      coord.className = "coord";
      coord.textContent = `${r + 1},${c + 1}`;
      const queen = document.createElement("div");
      queen.className = "queen";
      queen.textContent = "";
      cell.appendChild(coord);
      cell.appendChild(queen);
      els.board.appendChild(cell);
    }
  }
}

function renderBoard(n, queens, opts) {
  if (Number(els.board.style.getPropertyValue("--n")) !== n) renderEmptyBoard(n);

  const highlight = opts?.highlight ?? null;
  const kind = opts?.kind ?? null;
  const conflictWith = opts?.conflictWith ?? null;

  const children = /** @type {HTMLDivElement[]} */ (Array.from(els.board.children));

  for (const cell of children) {
    cell.classList.remove("highlight", "conflict", "placed");
    const r = Number(cell.dataset.row);
    const c = Number(cell.dataset.col);
    const q = cell.querySelector(".queen");
    if (q) q.textContent = queens[r] === c ? "♛" : "";
  }

  if (highlight) {
    const idx = highlight.row * n + highlight.col;
    const cell = children[idx];
    if (cell) {
      if (kind === "conflict") cell.classList.add("conflict");
      else if (kind === "place") cell.classList.add("placed");
      else cell.classList.add("highlight");
    }
  }

  if (kind === "conflict" && conflictWith) {
    const idx2 = conflictWith.row * n + conflictWith.col;
    const cell2 = children[idx2];
    if (cell2) cell2.classList.add("conflict");
  }
}

function generateSteps(n) {
  /** @type {(number|null)[]} */
  const queens = Array.from({ length: n }, () => null);
  /** @type {Step[]} */
  const steps = [];
  let solutions = 0;

  function snapshot() {
    return queens.slice();
  }

  function push(kind, row, col, message, extra = {}) {
    steps.push({
      kind,
      row,
      col,
      queens: snapshot(),
      message,
      ...extra,
    });
  }

  function solve(row) {
    if (row === n) {
      solutions += 1;
      push("solution", null, null, `Solution #${solutions} found.`);
      return;
    }

    let placedAny = false;
    for (let col = 0; col < n; col += 1) {
      push("try", row, col, `Try row ${row + 1}, col ${col + 1}.`);
      const safe = checkSafe(queens, row, col);
      if (!safe.ok) {
        const w = safe.conflictWith;
        const because =
          w.reason === "column"
            ? `same column as row ${w.row + 1}, col ${w.col + 1}`
            : `diagonal with row ${w.row + 1}, col ${w.col + 1}`;
        push("conflict", row, col, `Conflict at row ${row + 1}, col ${col + 1} (${because}).`, {
          conflictWith: w,
        });
        continue;
      }

      queens[row] = col;
      placedAny = true;
      push("place", row, col, `Place queen at row ${row + 1}, col ${col + 1}.`);
      solve(row + 1);
      queens[row] = null;
      push("remove", row, col, `Backtrack: remove queen from row ${row + 1}, col ${col + 1}.`);
    }

    if (!placedAny) {
      // This line is mostly for explanation completeness (rarely triggers due to for-loop).
      push("done", null, null, `No valid placements at row ${row + 1}. Backtracking...`);
    }
  }

  push("try", null, null, `Start search for N=${n}. Place queens row-by-row.`);
  solve(0);
  push("done", null, null, `Search finished. Explored all possibilities for N=${n}.`);

  return { steps, solutions };
}

function checkSafe(queens, row, col) {
  for (let r = 0; r < row; r += 1) {
    const c = queens[r];
    if (c == null) continue;
    if (c === col) {
      return { ok: false, conflictWith: { row: r, col: c, reason: "column" } };
    }
    if (Math.abs(c - col) === Math.abs(r - row)) {
      return { ok: false, conflictWith: { row: r, col: c, reason: "diag" } };
    }
  }
  return { ok: true, conflictWith: null };
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}
