const editor = document.querySelector("#editor");
const panel = document.querySelector("#keyboard");
const preedit = document.querySelector("#preedit");
const candidates = document.querySelector("#candidates");
const previous = panel.querySelector('[data-action="prev"]');
const next = panel.querySelector('[data-action="next"]');
const status = document.querySelector("#status");
const token = document.querySelector('meta[name="deckfloat-editor"]').content;
const storageKey = "deckfloat.t9.prototype.geometry.v1";
const defaults = { x: 0.92, y: 0.9, width: 360, height: 430 };
const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
let saved = readGeometry();
let box;

function readGeometry() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (data && Object.keys(defaults).every(key => Number.isFinite(data[key]))) {
      return { x: clamp(data.x, 0, 1), y: clamp(data.y, 0, 1),
        width: clamp(data.width, 260, 780), height: clamp(data.height, 408, 750) };
    }
  } catch { /* Use the prototype defaults when storage is unavailable. */ }
  return { ...defaults };
}

function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch { /* Geometry is optional. */ }
}

function draw() {
  const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
  const width = Math.min(saved.width, viewport.width);
  const height = Math.min(saved.height, viewport.height);
  const x = saved.x * (viewport.width - width);
  const y = saved.y * (viewport.height - height);
  box = { width, height, x, y, viewport };
  Object.assign(panel.style, { left: x + "px", top: y + "px", width: width + "px", height: height + "px" });
}

function anchor(position, span, previous) {
  return span > 0 ? clamp(position / span, 0, 1) : previous;
}

function gesture(id, mode) {
  const handle = document.querySelector("#" + id);
  let drag;
  handle.addEventListener("pointerdown", event => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, box: { ...box } };
  });
  handle.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    const start = drag.box;
    const viewport = box.viewport;
    if (mode === "width") saved.width = clamp(start.width + dx, 260, Math.max(260, Math.min(780, viewport.width)));
    if (mode === "height") saved.height = clamp(start.height + dy, 408, Math.max(408, Math.min(750, viewport.height)));
    if (mode !== "height") saved.x = anchor(start.x + (mode === "move" ? dx : 0), viewport.width - Math.min(saved.width, viewport.width), saved.x);
    if (mode !== "width") saved.y = anchor(start.y + (mode === "move" ? dy : 0), viewport.height - Math.min(saved.height, viewport.height), saved.y);
    draw();
  });
  function finish(event) {
    if (drag?.id !== event.pointerId) return;
    if (drag.moved) persist();
    drag = undefined;
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(name, finish);
}

gesture("move", "move");
gesture("width", "width");
gesture("height", "height");
window.addEventListener("resize", draw);
document.querySelector("#reset").addEventListener("click", () => {
  saved = { ...defaults };
  persist();
  draw();
});
draw();

let state = { preedit: "", candidates: [], page: 0, lastPage: true };
let queue = Promise.resolve();
let pending = 0;
let failed = false;

function showCandidates() {
  preedit.textContent = state.preedit;
  candidates.replaceChildren(...state.candidates.map((label, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = "select " + index;
    button.textContent = label;
    button.disabled = pending > 0 || failed;
    return button;
  }));
  previous.disabled = pending > 0 || failed || state.page === 0;
  next.disabled = pending > 0 || failed || state.lastPage;
}

function edit(text, erase = false) {
  let { selectionStart, selectionEnd } = editor;
  if (erase && selectionStart === selectionEnd && selectionStart > 0) {
    const last = Array.from(editor.value.slice(0, selectionStart)).at(-1);
    selectionStart -= last.length;
  }
  editor.setRangeText(text, selectionStart, selectionEnd, "end");
}

function enqueue(action, literal) {
  if (failed || pending >= 32) return;
  pending++;
  showCandidates();
  queue = queue.then(async () => {
    if (failed) return;
    if (literal !== undefined && !state.preedit) {
      edit(literal);
      return;
    }
    if (literal !== undefined) {
      status.textContent = "先选词上屏，再输入符号";
      return;
    }
    const composing = Boolean(state.preedit);
    const response = await fetch("/engine", { method: "POST", headers: { "X-Editor": token }, body: action });
    if (!response.ok) throw new Error("engine unavailable");
    state = await response.json();
    status.textContent = "";
    if (state.commit) edit(state.commit);
    else if (!state.ok && !composing && action === "back") edit("", true);
    else if (!state.ok && !composing && action === "space") edit(" ");
  }).catch(() => {
    failed = true;
    status.textContent = "本地会话已断开，请重新打开原型";
  }).finally(() => {
    pending--;
    showCandidates();
  });
}

panel.addEventListener("pointerdown", event => {
  if (event.target.closest("button")) event.preventDefault();
});
panel.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  if (button.dataset.action || button.dataset.editor !== undefined) enqueue(button.dataset.action, button.dataset.editor);
});
showCandidates();
enqueue("state");
