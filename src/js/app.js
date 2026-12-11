"use strict";
/* ════════════════════════════════════════════════════════════════════════
   SORA EDITOR v2 (desktop) — motor do editor
   Interface estilo Filmora · motor de timeline estilo Premiere
   Roda no WebView do Tauri (app desktop) ou no navegador (modo web).
   ════════════════════════════════════════════════════════════════════════ */

// ─────────────────────────── Utilidades ───────────────────────────
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function fmtTime(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
function fmtTC(s) {
  const fps = state.project.fps || 30;
  s = Math.max(0, s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60), f = Math.floor((s % 1) * fps);
  return [h, m, sec, f].map((n) => String(n).padStart(2, "0")).join(":");
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// PRNG com semente (para formas de onda determinísticas)
function seededRandom(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; };
}

// ─────────────────────────── Presets ───────────────────────────
const FILTERS = [
  { id: "none",    name: "Nenhum",          css: "none" },
  { id: "bw",      name: "Preto e branco",  css: "grayscale(1)" },
  { id: "sepia",   name: "Sépia",           css: "sepia(0.8)" },
  { id: "warm",    name: "Quente",          css: "sepia(0.35) saturate(1.4) hue-rotate(-10deg)" },
  { id: "cool",    name: "Frio",            css: "saturate(1.2) hue-rotate(15deg) brightness(1.05)" },
  { id: "vintage", name: "Vintage",         css: "sepia(0.5) contrast(0.9) brightness(1.1)" },
  { id: "vivid",   name: "Vívido",          css: "saturate(1.8) contrast(1.15)" },
  { id: "soft",    name: "Suave",           css: "brightness(1.1) contrast(0.9) saturate(1.1)" },
];
const TRANSITIONS = [
  { id: "none",     name: "Nenhuma" },
  { id: "fade",     name: "Fade" },
  { id: "slide",    name: "Deslizar" },
  { id: "zoom",     name: "Zoom" },
  { id: "dissolve", name: "Dissolver" },
];
const TRACKS = ["V2", "V1", "A1"];
const TRACK_ORDER = { V1: 0, V2: 1, A1: -1 };
const ASPECTS = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [960, 960], "4:3": [960, 720] };

// ─────────────────────────── Estado ───────────────────────────
const state = {
  project: null,
  media: [],
  playhead: 0,
  playing: false,
  selectedId: null,
  zoom: 20,
  masterVolume: 0.8,
  qualityScale: 1,
  history: [],
  historyIdx: -1,
  dirty: true,
  trackState: {
    V2: { locked: false, muted: false, hidden: false },
    V1: { locked: false, muted: false, hidden: false },
    A1: { locked: false, muted: false, hidden: false },
  },
};

function newProject(name = "Untitled", aspect = "16:9") {
  const [w, h] = ASPECTS[aspect] || ASPECTS["16:9"];
  return { name, width: w, height: h, fps: 30, clips: [] };
}
state.project = newProject();

function projectDuration() {
  let d = 10;
  for (const c of state.project.clips) d = Math.max(d, c.start + c.duration);
  return d;
}
function getClip(id) { return state.project.clips.find((c) => c.id === id) || null; }
function getMedia(id) { return state.media.find((m) => m.id === id) || null; }

// ─────────────────────────── Ponte Tauri (app desktop) ───────────────────────────
async function tauriInvoke(cmd, args = {}) {
  try {
    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
      return await window.__TAURI__.core.invoke(cmd, args);
    }
  } catch (e) { console.warn("[Sora] Tauri invoke falhou:", cmd, e); }
  return null;
}
const isDesktop = () => !!(window.__TAURI__ && window.__TAURI__.core);

// ─────────────────────────── Histórico ───────────────────────────
function pushHistory() {
  const snap = JSON.stringify(state.project);
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(snap);
  if (state.history.length > 60) state.history.shift();
  state.historyIdx = state.history.length - 1;
  updateUndoButtons();
  autosave();
}
function undo() {
  if (state.historyIdx <= 0) return;
  state.historyIdx--;
  state.project = JSON.parse(state.history[state.historyIdx]);
  afterProjectChange();
}
function redo() {
  if (state.historyIdx >= state.history.length - 1) return;
  state.historyIdx++;
  state.project = JSON.parse(state.history[state.historyIdx]);
  afterProjectChange();
}
function updateUndoButtons() {
  $("#btn-undo").style.opacity = state.historyIdx <= 0 ? 0.4 : 1;
  $("#btn-redo").style.opacity = state.historyIdx >= state.history.length - 1 ? 0.4 : 1;
}
function afterProjectChange() {
  if (state.selectedId && !getClip(state.selectedId)) state.selectedId = null;
  renderTimeline();
  renderProperties();
  updateProjectInfo();
  state.dirty = true;
  updateUndoButtons();
}

// ─────────────────────────── Autosave + projetos recentes ───────────────────────────
function autosave() {
  try { localStorage.setItem("sora-autosave", JSON.stringify(state.project)); } catch (e) { /* sem espaço */ }
  const ind = $("#save-indicator");
  if (ind) { ind.textContent = "✓"; ind.style.opacity = 1; }
}
function getRecent() {
  try { return JSON.parse(localStorage.getItem("sora-recent") || "[]"); } catch (e) { return []; }
}
function addRecent() {
  try {
    const list = getRecent().filter((r) => r.name !== state.project.name);
    list.unshift({
      name: state.project.name,
      date: new Date().toLocaleString("pt-BR"),
      project: state.project,
    });
    localStorage.setItem("sora-recent", JSON.stringify(list.slice(0, 12)));
  } catch (e) { /* sem espaço */ }
  renderRecent();
}
function renderRecent() {
  const list = getRecent();
  const box = $("#recent-list");
  if (!list.length) {
    box.innerHTML = `<div class="recent-empty"><div class="empty-icon">📦</div>
      <p>Recent Project</p><p class="hint">Nenhum projeto recente — crie um novo para começar</p></div>`;
    return;
  }
  box.innerHTML = "";
  list.forEach((r, i) => {
    const card = document.createElement("div");
    card.className = "recent-card";
    card.innerHTML = `<div class="rc-name">${escapeHtml(r.name)}</div>
      <div class="rc-date">${escapeHtml(r.date)} · ${r.project.clips.length} clipes</div>
      <button class="rc-del" title="Remover da lista">✕</button>`;
    card.addEventListener("click", () => { openProject(r.project); });
    card.querySelector(".rc-del").addEventListener("click", (e) => {
      e.stopPropagation();
      const l = getRecent(); l.splice(i, 1);
      localStorage.setItem("sora-recent", JSON.stringify(l));
      renderRecent();
    });
    box.appendChild(card);
  });
}

// ─────────────────────────── Telas (Startup / Editor) ───────────────────────────
function showStartup() {
  setPlaying(false);
  addRecent();
  $("#editor").hidden = true;
  $("#startup").hidden = false;
  renderRecent();
}
function openEditor() {
  $("#startup").hidden = true;
  $("#editor").hidden = false;
  $("#project-name").textContent = state.project.name;
  renderTimeline();
  renderProperties();
  updateProjectInfo();
  state.dirty = true;
}
function openProject(project) {
  pushHistory();
  state.project = project;
  state.selectedId = null;
  state.playhead = 0;
  afterProjectChange();
  openEditor();
}
function createProjectFromStartup(demo = false) {
  const aspect = $("#aspect-select").value;
  state.project = newProject("Untitled", aspect);
  state.selectedId = null;
  state.playhead = 0;
  state.history = []; state.historyIdx = -1;
  pushHistory();
  openEditor();
  if (demo) loadDemoContent();
}

$("#btn-new-project").addEventListener("click", () => createProjectFromStartup(false));
$("#promo-demo").addEventListener("click", () => createProjectFromStartup(true));
$$(".mode-card").forEach((card) => card.addEventListener("click", () => {
  if (card.dataset.mode === "instant") createProjectFromStartup(true);
  else alert("Este modo chega na v2.0 — por enquanto use o Instant Mode ou crie um projeto normal! 🎬");
}));
$$(".startup-nav-item").forEach((b) => b.addEventListener("click", () => {
  $$(".startup-nav-item").forEach((x) => x.classList.toggle("active", x === b));
  if (b.dataset.nav !== "create") alert("Esta seção chega na v2.0 — crie um projeto local para começar! 🎬");
}));
$("#btn-open-project").addEventListener("click", () => $("#project-input").click());

// ═══════════════════════════ IMPORTAÇÃO DE MÍDIA ═══════════════════════════
function detectType(file) {
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("image/")) return "image";
  return null;
}

async function importFiles(files) {
  const list = [...files].filter((f) => detectType(f));
  if (!list.length) { alert("Nenhum arquivo de mídia válido (vídeo, imagem ou áudio)."); return; }
  for (const file of list) {
    const type = detectType(file);
    const url = URL.createObjectURL(file);
    const media = { id: uid(), name: file.name, type, url, duration: 0, el: null, thumb: null };
    if (type === "video" || type === "audio") {
      const el = document.createElement(type);
      el.src = url; el.preload = "metadata"; el.crossOrigin = "anonymous";
      media.el = el;
      await new Promise((res) => {
        el.onloadedmetadata = () => { media.duration = el.duration || 0; res(); };
        el.onerror = res;
      });
      if (type === "video") media.thumb = await makeVideoThumb(el);
    } else {
      media.duration = 10;
      media.thumb = url;
    }
    state.media.push(media);
    renderMediaItem(media);
  }
  $("#media-empty").style.display = "none";
}

function makeVideoThumb(el) {
  return new Promise((resolve) => {
    const done = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 160; c.height = 90;
        c.getContext("2d").drawImage(el, 0, 0, 160, 90);
        resolve(c.toDataURL("image/jpeg", 0.6));
      } catch (e) { resolve(null); }
    };
    const wasMuted = el.muted;
    el.muted = true;
    el.currentTime = Math.min(1, (el.duration || 2) * 0.1);
    el.onseeked = () => { done(); el.muted = wasMuted; };
    setTimeout(() => { done(); el.muted = wasMuted; }, 1500);
  });
}

function renderMediaItem(media) {
  const grid = $("#media-grid");
  const div = document.createElement("div");
  div.className = "media-item";
  div.draggable = true;
  div.dataset.mediaId = media.id;
  div.title = `${media.name}\nArraste para a timeline ou clique em +`;
  const visual = media.type === "audio"
    ? `<div class="media-icon">🎵</div>`
    : media.thumb
      ? `<img src="${media.thumb}" alt="">`
      : `<div class="media-icon">🎬</div>`;
  div.innerHTML = `${visual}
    <span class="media-dur">${fmtTime(media.duration)}</span>
    <button class="media-add" title="Adicionar à timeline">+</button>
    <div class="media-name">${escapeHtml(media.name)}</div>`;
  div.querySelector(".media-add").addEventListener("click", (e) => {
    e.stopPropagation();
    addMediaToTimeline(media.id, state.playhead);
  });
  div.addEventListener("dblclick", () => addMediaToTimeline(media.id, state.playhead));
  div.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/sora-media", media.id);
    e.dataTransfer.effectAllowed = "copy";
  });
  grid.appendChild(div);
}

// ─────────────────────────── Criar clipes ───────────────────────────
function baseClip(partial) {
  return Object.assign({
    id: uid(), type: "video", mediaId: null, name: "Clipe",
    track: "V1", start: 0, duration: 5, trimStart: 0, trimEnd: 0,
    volume: 100, speed: 1, opacity: 100, scale: 100, x: 0, y: 0, rotation: 0,
    filter: "none", transition: "none",
    text: "", fontSize: 64, color: "#ffffff", hue: 260,
  }, partial);
}

function addMediaToTimeline(mediaId, atTime, trackOverride) {
  const media = getMedia(mediaId);
  if (!media) return;
  pushHistory();
  const track = trackOverride || (media.type === "audio" ? "A1" : "V1");
  const dur = media.type === "image" ? 5 : Math.max(0.5, media.duration || 5);
  const clip = baseClip({
    type: media.type, mediaId, name: media.name.replace(/\.[^.]+$/, ""),
    track, start: Math.max(0, atTime), duration: dur,
    trimStart: 0, trimEnd: dur,
  });
  state.project.clips.push(clip);
  state.selectedId = clip.id;
  afterProjectChange();
}

function addTextClip(kind) {
  pushHistory();
  const presets = {
    "Título":  { text: "Meu Título", fontSize: 72 },
    "Legenda": { text: "Legenda aqui", fontSize: 36 },
    "Créditos": { text: "Créditos", fontSize: 48 },
  };
  const p = presets[kind] || presets["Título"];
  const clip = baseClip({
    type: "text", name: p.text, track: "V2",
    start: state.playhead, duration: 4, trimEnd: 4,
    text: p.text, fontSize: p.fontSize,
  });
  state.project.clips.push(clip);
  state.selectedId = clip.id;
  afterProjectChange();
}

function addColorClip(hue, name, start, duration) {
  const clip = baseClip({ type: "color", name, track: "V1", start, duration, trimEnd: duration, hue });
  state.project.clips.push(clip);
  return clip;
}

// ─────────────────────────── Edição de clipes ───────────────────────────
function splitClipAt(clipId, time) {
  const clip = getClip(clipId);
  if (!clip || time <= clip.start + 0.05 || time >= clip.start + clip.duration - 0.05) return false;
  if (state.trackState[clip.track].locked) { alert("Trilha bloqueada (🔒). Desbloqueie para editar."); return false; }
  pushHistory();
  const offset = time - clip.start;
  const right = baseClip({
    ...clip, id: uid(),
    start: time,
    duration: clip.duration - offset,
    trimStart: clip.trimStart + offset * clip.speed,
    trimEnd: clip.trimEnd,
  });
  clip.duration = offset;
  clip.trimEnd = clip.trimStart + offset * clip.speed;
  state.project.clips.push(right);
  state.selectedId = right.id;
  afterProjectChange();
  return true;
}

function splitAtPlayhead() {
  const clip = getClip(state.selectedId);
  if (clip && splitClipAt(clip.id, state.playhead)) return;
  let any = false;
  for (const c of [...state.project.clips]) {
    if (state.playhead > c.start + 0.05 && state.playhead < c.start + c.duration - 0.05) {
      if (splitClipAt(c.id, state.playhead)) any = true;
    }
  }
  if (!any) alert("Posicione o cursor sobre um clipe para dividir.");
}

function deleteSelected() {
  const clip = getClip(state.selectedId);
  if (!clip) return;
  if (state.trackState[clip.track].locked) { alert("Trilha bloqueada (🔒). Desbloqueie para editar."); return; }
  pushHistory();
  state.project.clips = state.project.clips.filter((c) => c.id !== clip.id);
  state.selectedId = null;
  afterProjectChange();
}

function duplicateSelected() {
  const clip = getClip(state.selectedId);
  if (!clip) return;
  pushHistory();
  const copy = baseClip({ ...clip, id: uid(), start: clip.start + clip.duration + 0.1 });
  state.project.clips.push(copy);
  state.selectedId = copy.id;
  afterProjectChange();
}

// ═══════════════════════════ TIMELINE ═══════════════════════════
const laneEls = { V2: $("#lane-V2"), V1: $("#lane-V1"), A1: $("#lane-A1") };

function drawWaveform(canvas, seedStr, color) {
  const w = canvas.width = Math.max(20, canvas.clientWidth || 100);
  const h = canvas.height = 16;
  const ctx = canvas.getContext("2d");
  const rnd = seededRandom(seedStr);
  ctx.fillStyle = color;
  const bars = Math.floor(w / 3);
  for (let i = 0; i < bars; i++) {
    const bh = 2 + rnd() * (h - 4);
    ctx.fillRect(i * 3, (h - bh) / 2, 2, bh);
  }
}

function renderTimeline() {
  const dur = projectDuration();
  const content = $("#timeline-content");
  const width = Math.max(dur * state.zoom + 200, $("#timeline-scroll").clientWidth - 64);
  content.style.width = width + 64 + "px";
  renderRuler(dur, width);
  for (const t of TRACKS) laneEls[t].innerHTML = "";
  const sorted = [...state.project.clips].sort((a, b) => a.start - b.start);
  for (const clip of sorted) {
    const el = document.createElement("div");
    el.className = `clip type-${clip.type}` + (clip.id === state.selectedId ? " selected" : "");
    el.dataset.clipId = clip.id;
    el.style.left = clip.start * state.zoom + "px";
    el.style.width = Math.max(8, clip.duration * state.zoom) + "px";
    // filmstrip (miniaturas repetidas) para vídeo/imagem
    if ((clip.type === "video" || clip.type === "image") && clip.mediaId) {
      const media = getMedia(clip.mediaId);
      if (media && media.thumb) el.style.backgroundImage = `url(${media.thumb})`;
    }
    el.innerHTML = `<span class="clip-name">${clip.type === "video" ? "▶ " : clip.type === "audio" ? "🎵 " : clip.type === "text" ? "T " : ""}${escapeHtml(clip.name)}</span>
      <div class="trim-handle left"></div><div class="trim-handle right"></div>`;
    if (clip.type === "video" || clip.type === "audio") {
      const wave = document.createElement("canvas");
      wave.className = "wave";
      el.appendChild(wave);
      requestAnimationFrame(() => drawWaveform(wave, clip.id, clip.type === "audio" ? "#7db4ff" : "rgba(255,255,255,.55)"));
    }
    el.addEventListener("pointerdown", (e) => startClipDrag(e, clip));
    laneEls[clip.track].appendChild(el);
  }
  updatePlayheadUI();
}

function renderRuler(dur, width) {
  const ruler = $("#ruler");
  ruler.style.width = width + "px";
  ruler.querySelectorAll(".tick, .tick-label").forEach((n) => n.remove());
  const step = state.zoom < 8 ? 5 : state.zoom < 20 ? 2 : 1;
  for (let t = 0; t <= dur; t += step) {
    const tick = document.createElement("div");
    tick.className = "tick"; tick.style.left = t * state.zoom + "px";
    const label = document.createElement("div");
    label.className = "tick-label"; label.style.left = t * state.zoom + "px";
    label.textContent = fmtTC(t);
    ruler.append(tick, label);
  }
}

function updatePlayheadUI() {
  $("#playhead").style.left = state.playhead * state.zoom + "px";
  $("#timecode").textContent = fmtTC(state.playhead);
  const dur = projectDuration();
  $("#duration-label").textContent = `${fmtTime(state.playhead)} / ${fmtTime(dur)}`;
  $("#seek-slider").value = dur > 0 ? (state.playhead / dur) * 100 : 0;
  updateProjectInfo();
}

$("#ruler").addEventListener("pointerdown", (e) => {
  const rect = $("#ruler").getBoundingClientRect();
  seekTo(clamp((e.clientX - rect.left) / state.zoom, 0, projectDuration()));
  const move = (ev) => seekTo(clamp((ev.clientX - rect.left) / state.zoom, 0, projectDuration()));
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
});

function seekTo(t) {
  state.playhead = t;
  state.dirty = true;
  updatePlayheadUI();
}

function startClipDrag(e, clip) {
  e.preventDefault();
  if (state.trackState[clip.track].locked) { alert("Trilha bloqueada (🔒). Desbloqueie para editar."); return; }
  state.selectedId = clip.id;
  renderTimeline(); renderProperties();
  const handle = e.target.classList.contains("trim-handle")
    ? (e.target.classList.contains("left") ? "left" : "right") : "move";
  const startX = e.clientX, startY = e.clientY;
  const orig = { start: clip.start, duration: clip.duration, trimStart: clip.trimStart, track: clip.track };
  const media = clip.mediaId ? getMedia(clip.mediaId) : null;
  const maxDur = media && media.type === "video" ? media.duration : Infinity;
  let moved = false;

  const onMove = (ev) => {
    const dt = (ev.clientX - startX) / state.zoom;
    if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
    if (handle === "move") {
      clip.start = Math.max(0, orig.start + dt);
      const laneRect = laneEls[orig.track].getBoundingClientRect();
      const relY = ev.clientY - laneRect.top;
      if (relY < -20 && orig.track === "V1") clip.track = "V2";
      else if (relY > laneRect.height + 20 && orig.track === "V2") clip.track = "V1";
      else if (orig.track === "V1" && ev.clientY > laneRect.bottom + 30) clip.track = "A1";
      else if (orig.track === "A1" && ev.clientY < laneRect.top - 30) clip.track = "V1";
    } else if (handle === "left") {
      const newStart = clamp(orig.start + dt, 0, orig.start + orig.duration - 0.1);
      const delta = newStart - orig.start;
      clip.start = newStart;
      clip.trimStart = Math.max(0, orig.trimStart + delta * clip.speed);
      clip.duration = orig.duration - (clip.trimStart - orig.trimStart) / clip.speed;
    } else {
      clip.duration = clamp(orig.duration + dt, 0.1, Math.max(0.1, maxDur - orig.trimStart));
      clip.trimEnd = clip.trimStart + clip.duration * clip.speed;
    }
    renderTimeline(); state.dirty = true;
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    if (moved) { pushHistory(); renderProperties(); }
    else { state.selectedId = clip.id; renderTimeline(); renderProperties(); }
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

for (const t of TRACKS) {
  laneEls[t].addEventListener("dragover", (e) => { e.preventDefault(); });
  laneEls[t].addEventListener("drop", (e) => {
    e.preventDefault();
    const mediaId = e.dataTransfer.getData("text/sora-media");
    if (!mediaId) return;
    const rect = laneEls[t].getBoundingClientRect();
    const at = Math.max(0, (e.clientX - rect.left) / state.zoom);
    addMediaToTimeline(mediaId, at, t);
  });
}

// botões de trilha (bloquear / silenciar / ocultar)
function buildTrackButtons() {
  $$(".track-row").forEach((row) => {
    const track = row.dataset.track;
    const label = row.querySelector(".track-label");
    const mk = (icon, title, key) => {
      const b = document.createElement("button");
      b.className = "t-btn"; b.textContent = icon; b.title = title;
      b.addEventListener("click", () => {
        state.trackState[track][key] = !state.trackState[track][key];
        b.classList.toggle("off", state.trackState[track][key]);
        state.dirty = true;
      });
      return b;
    };
    label.append(mk("🔒", "Bloquear trilha", "locked"), mk("🔊", "Silenciar trilha", "muted"), mk("👁", "Ocultar trilha", "hidden"));
  });
}

// ═══════════════════════════ MOTOR DE REPRODUÇÃO ═══════════════════════════
const monitor = $("#monitor");
const mctx = monitor.getContext("2d");
let lastFrame = performance.now();

function activeClipsAt(t) {
  return state.project.clips
    .filter((c) => t >= c.start && t < c.start + c.duration)
    .filter((c) => !state.trackState[c.track].hidden)
    .sort((a, b) => (TRACK_ORDER[a.track] ?? 0) - (TRACK_ORDER[b.track] ?? 0));
}

function syncMediaElements(t) {
  const active = new Set();
  for (const clip of activeClipsAt(t)) {
    if (!clip.mediaId) continue;
    const media = getMedia(clip.mediaId);
    if (!media || !media.el) continue;
    active.add(media.id);
    const el = media.el;
    const target = clip.trimStart + (t - clip.start) * clip.speed;
    if (Math.abs(el.currentTime - target) > 0.35) {
      try {
        el.currentTime = target;
        el.onseeked = () => { state.dirty = true; };
      } catch (e) { /* ainda carregando */ }
    }
    el.playbackRate = clip.speed;
    const muted = state.trackState[clip.track].muted;
    el.volume = muted ? 0 : (clip.volume / 100) * state.masterVolume;
    if (state.playing && el.paused) el.play().catch(() => {});
    if (!state.playing && !el.paused) el.pause();
  }
  for (const media of state.media) {
    if (media.el && !active.has(media.id) && !media.el.paused) media.el.pause();
  }
}

function transitionAlpha(clip, t) {
  const p = clamp((t - clip.start) / 0.5, 0, 1);
  const out = clamp((clip.start + clip.duration - t) / 0.5, 0, 1);
  switch (clip.transition) {
    case "fade": case "dissolve": return Math.min(p, out);
    default: return 1;
  }
}

function drawFrame(t) {
  const W = state.project.width, H = state.project.height;
  const scale = state.qualityScale;
  const cw = Math.max(2, Math.round(W * scale)), ch = Math.max(2, Math.round(H * scale));
  if (monitor.width !== cw || monitor.height !== ch) { monitor.width = cw; monitor.height = ch; }
  mctx.setTransform(scale, 0, 0, scale, 0, 0);
  mctx.fillStyle = "#000";
  mctx.fillRect(0, 0, W, H);

  const clips = activeClipsAt(t);
  const visual = clips.filter((c) => c.type !== "audio");
  $("#monitor-empty").style.display = visual.length ? "none" : "flex";

  for (const clip of visual) {
    const alpha = transitionAlpha(clip, t) * (clip.opacity / 100);
    if (alpha <= 0) continue;
    mctx.save();
    mctx.globalAlpha = alpha;
    const p = clamp((t - clip.start) / 0.5, 0, 1);
    let dx = 0, scaleMul = 1;
    if (clip.transition === "slide") dx = (1 - p) * W * 0.3;
    if (clip.transition === "zoom") scaleMul = 0.7 + 0.3 * p;
    mctx.translate(W / 2 + clip.x + dx, H / 2 + clip.y);
    mctx.rotate((clip.rotation * Math.PI) / 180);
    mctx.scale((clip.scale / 100) * scaleMul, (clip.scale / 100) * scaleMul);

    const filter = FILTERS.find((f) => f.id === clip.filter);
    if (filter && filter.css !== "none") mctx.filter = filter.css;

    if (clip.type === "video" || clip.type === "image") {
      const media = clip.mediaId ? getMedia(clip.mediaId) : null;
      const src = media && media.el ? media.el : null;
      if (src && src.readyState >= 2) {
        drawContain(src, W, H);
      } else if (media && media.type === "image" && media.thumb) {
        const img = new Image(); img.src = media.thumb;
        if (img.complete) drawContain(img, W, H);
      }
    } else if (clip.type === "color") {
      const g = mctx.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
      g.addColorStop(0, `hsl(${clip.hue}, 80%, 45%)`);
      g.addColorStop(1, `hsl(${(clip.hue + 60) % 360}, 85%, 30%)`);
      mctx.fillStyle = g;
      mctx.fillRect(-W / 2, -H / 2, W, H);
      mctx.fillStyle = "rgba(255,255,255,.9)";
      mctx.font = `700 ${Math.round(H * 0.08)}px sans-serif`;
      mctx.textAlign = "center"; mctx.textBaseline = "middle";
      mctx.fillText(clip.name, 0, 0);
    } else if (clip.type === "text") {
      mctx.fillStyle = clip.color;
      mctx.font = `700 ${clip.fontSize}px sans-serif`;
      mctx.textAlign = "center"; mctx.textBaseline = "middle";
      mctx.shadowColor = "rgba(0,0,0,.6)"; mctx.shadowBlur = 8;
      wrapText(clip.text, 0, 0, W * 0.9, clip.fontSize * 1.2);
    }
    mctx.restore();
  }
  mctx.filter = "none";
  mctx.setTransform(1, 0, 0, 1, 0, 0);
}

function drawContain(src, W, H) {
  const sw = src.videoWidth || src.naturalWidth || src.width;
  const sh = src.videoHeight || src.naturalHeight || src.height;
  if (!sw || !sh) return;
  const s = Math.min(W / sw, H / sh);
  const w = sw * s, h = sh * s;
  mctx.drawImage(src, -w / 2, -h / 2, w, h);
}

function wrapText(text, x, y, maxW, lineH) {
  const words = String(text).split(" ");
  const lines = []; let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (mctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  const startY = y - ((lines.length - 1) * lineH) / 2;
  lines.forEach((l, i) => mctx.fillText(l, x, startY + i * lineH));
}

function loop(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (state.playing) {
    state.playhead += dt;
    if (state.playhead >= projectDuration()) { state.playhead = projectDuration(); setPlaying(false); }
    syncMediaElements(state.playhead);
    drawFrame(state.playhead);
    updatePlayheadUI();
  } else if (state.dirty) {
    syncMediaElements(state.playhead);
    drawFrame(state.playhead);
    state.dirty = false;
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function setPlaying(on) {
  state.playing = on;
  $("#btn-play").textContent = on ? "⏸" : "▶";
  if (!on) for (const m of state.media) if (m.el) m.el.pause();
  state.dirty = true;
}

// ═══════════════════════════ PROPRIEDADES + PROJECT INFO ═══════════════════════════
function renderProperties() {
  const clip = getClip(state.selectedId);
  $("#props-empty").hidden = !!clip;
  $("#props-body").hidden = !clip;
  if (!clip) return;
  $("#prop-name").value = clip.name;
  $("#prop-start").value = clip.start.toFixed(2);
  $("#prop-duration").value = clip.duration.toFixed(2);
  $("#prop-speed").value = String(clip.speed);
  $("#prop-volume").value = clip.volume;
  $("#prop-opacity").value = clip.opacity;
  $("#prop-opacity-val").textContent = clip.opacity + "%";
  $("#prop-scale").value = clip.scale;
  $("#prop-scale-val").textContent = clip.scale + "%";
  $("#prop-x").value = Math.round(clip.x);
  $("#prop-y").value = Math.round(clip.y);
  $("#prop-rotation").value = clip.rotation;
  $("#prop-filter").value = clip.filter;
  $("#prop-transition").value = clip.transition;
  $("#text-props").hidden = clip.type !== "text";
  if (clip.type === "text") {
    $("#prop-text").value = clip.text;
    $("#prop-fontsize").value = clip.fontSize;
    $("#prop-color").value = clip.color;
  }
}

function updateProjectInfo() {
  $("#info-name").textContent = state.project.name;
  $("#info-resolution").textContent = `${state.project.width} × ${state.project.height}`;
  $("#info-fps").textContent = `${state.project.fps} fps`;
  $("#info-duration").textContent = fmtTC(projectDuration());
  $("#info-clips").textContent = state.project.clips.length;
  $("#project-name").textContent = state.project.name;
}

function bindProp(id, fn, event = "input") {
  $(id).addEventListener(event, () => {
    const clip = getClip(state.selectedId);
    if (!clip) return;
    fn(clip);
    state.dirty = true;
    renderTimeline();
  });
  $(id).addEventListener("change", () => pushHistory());
}
bindProp("#prop-name", (c) => { c.name = $("#prop-name").value; });
bindProp("#prop-start", (c) => { c.start = Math.max(0, parseFloat($("#prop-start").value) || 0); });
bindProp("#prop-duration", (c) => { c.duration = Math.max(0.1, parseFloat($("#prop-duration").value) || 0.1); });
bindProp("#prop-speed", (c) => { c.speed = parseFloat($("#prop-speed").value); });
bindProp("#prop-volume", (c) => { c.volume = parseInt($("#prop-volume").value); });
bindProp("#prop-opacity", (c) => { c.opacity = parseInt($("#prop-opacity").value); $("#prop-opacity-val").textContent = c.opacity + "%"; });
bindProp("#prop-scale", (c) => { c.scale = parseInt($("#prop-scale").value); $("#prop-scale-val").textContent = c.scale + "%"; });
bindProp("#prop-x", (c) => { c.x = parseFloat($("#prop-x").value) || 0; });
bindProp("#prop-y", (c) => { c.y = parseFloat($("#prop-y").value) || 0; });
bindProp("#prop-rotation", (c) => { c.rotation = parseInt($("#prop-rotation").value); });
bindProp("#prop-filter", (c) => { c.filter = $("#prop-filter").value; });
bindProp("#prop-transition", (c) => { c.transition = $("#prop-transition").value; });
bindProp("#prop-text", (c) => { c.text = $("#prop-text").value; c.name = c.text; });
bindProp("#prop-fontsize", (c) => { c.fontSize = parseInt($("#prop-fontsize").value) || 64; });
bindProp("#prop-color", (c) => { c.color = $("#prop-color").value; });

$("#prop-split").addEventListener("click", splitAtPlayhead);
$("#prop-delete").addEventListener("click", deleteSelected);
$("#prop-duplicate").addEventListener("click", duplicateSelected);

// abas do painel direito
$("#props-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  $$("#props-tabs .tab").forEach((t) => t.classList.toggle("active", t === tab));
  $("#ptab-info").classList.toggle("active", tab.dataset.ptab === "info");
  $("#ptab-props").classList.toggle("active", tab.dataset.ptab === "props");
});

// ═══════════════════════════ FILTROS & TRANSIÇÕES ═══════════════════════════
function buildPresetLists() {
  const fl = $("#filter-list");
  FILTERS.forEach((f, i) => {
    const b = document.createElement("button");
    b.className = "preset-item";
    const hues = [260, 200, 30, 350, 180, 280, 120, 45];
    b.innerHTML = `<span class="swatch" style="background:linear-gradient(135deg,hsl(${hues[i]},70%,50%),hsl(${(hues[i] + 50) % 360},70%,35%));filter:${f.css}"></span>
      <span>${f.name}<small>${f.css === "none" ? "Sem filtro" : f.css}</small></span>`;
    b.addEventListener("click", () => {
      const clip = getClip(state.selectedId);
      if (!clip) { alert("Selecione um clipe na timeline primeiro."); return; }
      pushHistory(); clip.filter = f.id; afterProjectChange();
    });
    fl.appendChild(b);
  });
  const tl = $("#transition-list");
  TRANSITIONS.forEach((t) => {
    const b = document.createElement("button");
    b.className = "preset-item";
    b.innerHTML = `<span class="swatch" style="background:linear-gradient(135deg,#00d09c,#3a6bff)"></span><span>${t.name}</span>`;
    b.addEventListener("click", () => {
      const clip = getClip(state.selectedId);
      if (!clip) { alert("Selecione um clipe na timeline primeiro."); return; }
      pushHistory(); clip.transition = t.id; afterProjectChange();
    });
    tl.appendChild(b);
  });
  const pf = $("#prop-filter");
  FILTERS.forEach((f) => pf.add(new Option(f.name, f.id)));
  const pt = $("#prop-transition");
  TRANSITIONS.forEach((t) => pt.add(new Option(t.name, t.id)));
}

// ═══════════════════════════ EXPORTAÇÃO ═══════════════════════════
async function startExport() {
  const dur = projectDuration();
  if (!state.project.clips.length) { alert("A timeline está vazia. Adicione clipes antes de exportar."); return; }
  openModal("Export", `
    <div class="export-row">
      <div class="prop-group"><label>Nome do arquivo</label><input id="exp-name" type="text" value="${escapeHtml(state.project.name)}"></div>
      <div class="prop-group"><label>Qualidade</label>
        <select id="exp-quality"><option value="2.5">Alta (2.5 Mbps)</option><option value="1.2" selected>Média (1.2 Mbps)</option><option value="0.6">Leve (0.6 Mbps)</option></select>
      </div>
    </div>
    <p class="hint">A exportação é em tempo real (WebM). O vídeo será reproduzido do início ao fim — não feche o app durante a exportação.</p>
    <progress id="exp-progress" value="0" max="100"></progress>
    <p id="exp-status" class="hint">Pronto para exportar (${fmtTime(dur)} de vídeo).</p>
    <div id="exp-result"></div>
    <div class="modal-actions" style="margin-top:12px">
      <button id="exp-start" class="btn-export">▶ Iniciar exportação</button>
    </div>`);
  $("#exp-start").addEventListener("click", runExport);
}

async function runExport() {
  const name = $("#exp-name").value || "sora-video";
  const bitrate = parseFloat($("#exp-quality").value) * 1e6;
  const dur = projectDuration();
  const status = $("#exp-status"), progress = $("#exp-progress");
  $("#exp-start").disabled = true;
  const prevScale = state.qualityScale;
  state.qualityScale = 1; // exporta em resolução total

  const stream = monitor.captureStream(state.project.fps || 30);
  let audioCtx = null;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const dest = audioCtx.createMediaStreamDestination();
    for (const media of state.media) {
      if (!media.el || media.el.dataset.soraRouted) continue;
      try {
        const src = audioCtx.createMediaElementSource(media.el);
        src.connect(dest);
        media.el.dataset.soraRouted = "1";
      } catch (e) { /* elemento já roteado */ }
    }
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch (e) { /* exporta só vídeo */ }

  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: bitrate });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec.onstop = res; });

  status.textContent = "Exportando… não feche o app.";
  seekTo(0);
  setPlaying(true);
  rec.start(250);
  const timer = setInterval(() => {
    const p = clamp((state.playhead / dur) * 100, 0, 100);
    progress.value = p;
    status.textContent = `Exportando… ${Math.round(p)}%`;
    if (state.playhead >= dur - 0.05 || !state.playing) {
      clearInterval(timer);
      setPlaying(false);
      if (rec.state !== "inactive") rec.stop();
    }
  }, 200);
  await done;
  if (audioCtx) audioCtx.close().catch(() => {});
  state.qualityScale = prevScale;
  state.dirty = true;
  const blob = new Blob(chunks, { type: "video/webm" });
  const url = URL.createObjectURL(blob);
  progress.value = 100;
  status.textContent = `Concluído! ${(blob.size / 1024 / 1024).toFixed(1)} MB`;
  $("#exp-result").innerHTML = `
    <video src="${url}" controls style="width:100%;border-radius:8px;margin-top:10px"></video>
    <a class="video-preview-link" href="${url}" download="${escapeHtml(name)}.webm">⬇ Baixar ${escapeHtml(name)}.webm</a>`;
  $("#exp-start").disabled = false;
}

// ═══════════════════════════ SALVAR / ABRIR ═══════════════════════════
async function saveProject() {
  // valida no núcleo Rust (app desktop) — ignora silenciosamente no modo web
  const durMs = await tauriInvoke("project_duration", { json: JSON.stringify(state.project) });
  if (durMs !== null) console.log("[Sora] duração validada pelo núcleo Rust:", durMs, "ms");
  const data = JSON.stringify({ app: "Sora Editor", version: 2, project: state.project }, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.project.name}.sora.json`;
  a.click();
  addRecent();
  alert("Projeto salvo!\n\nNota: as mídias importadas não são embutidas no arquivo — ao reabrir, reimporte os mesmos arquivos e eles serão vinculados pelo nome.");
}

function openProjectFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const p = data.project || data;
      if (!p || !Array.isArray(p.clips)) throw new Error("formato inválido");
      openProject(p);
      alert("Projeto aberto! Reimporte as mídias usadas para vincular os clipes.");
    } catch (e) { alert("Não foi possível abrir este arquivo de projeto."); }
  };
  reader.readAsText(file);
}

// ═══════════════════════════ DEMO ═══════════════════════════
function loadDemoContent() {
  pushHistory();
  state.project.name = "Demo Sora Editor";
  addColorClip(160, "Abertura", 0, 4);
  addColorClip(200, "Cena 2", 4, 4);
  addColorClip(330, "Final", 8, 4);
  const title = baseClip({
    type: "text", name: "Bem-vindo ao Sora!", track: "V2",
    start: 0.5, duration: 3.5, trimEnd: 3.5,
    text: "Bem-vindo ao Sora Editor! 🎬", fontSize: 64,
  });
  const sub = baseClip({
    type: "text", name: "Leve, rápido e fácil", track: "V2",
    start: 4.5, duration: 3, trimEnd: 3,
    text: "Leve, rápido e fácil ✨", fontSize: 44,
  });
  state.project.clips.push(title, sub);
  state.selectedId = title.id;
  afterProjectChange();
  seekTo(0);
}

// ═══════════════════════════ MODAIS ═══════════════════════════
function openModal(title, html) {
  $("#modal-title").textContent = title;
  $("#modal-content").innerHTML = html;
  $("#modal-overlay").hidden = false;
}
function closeModal() { $("#modal-overlay").hidden = true; }
$("#modal-close").addEventListener("click", closeModal);
$("#modal-overlay").addEventListener("click", (e) => { if (e.target.id === "modal-overlay") closeModal(); });

function showShortcuts() {
  openModal("Keyboard Shortcuts", `
    <table class="kbd-table">
      <tr><td>Espaço</td><td>Reproduzir / Pausar</td></tr>
      <tr><td>J / K / L</td><td>Rebobinar / Pausar / Avançar</td></tr>
      <tr><td>← / →</td><td>Frame anterior / próximo</td></tr>
      <tr><td>Home / End</td><td>Início / fim da timeline</td></tr>
      <tr><td>C</td><td>Dividir clipe no cursor</td></tr>
      <tr><td>Delete / Backspace</td><td>Excluir clipe selecionado</td></tr>
      <tr><td>Ctrl+Z / Ctrl+Y</td><td>Desfazer / Refazer</td></tr>
      <tr><td>Ctrl+S</td><td>Salvar projeto</td></tr>
      <tr><td>Ctrl+E</td><td>Exportar vídeo</td></tr>
      <tr><td>+ / −</td><td>Zoom da timeline</td></tr>
    </table>`);
}

async function showAbout() {
  const ver = (await tauriInvoke("app_version")) || "1.0.0 (modo web)";
  openModal("Sobre o Sora Editor", `
    <p style="line-height:1.7"><b>Sora Editor v${ver}</b> — editor de vídeo leve estilo Filmora, com núcleo em Rust (Tauri).</p>
    <p class="hint" style="margin-top:10px">Feito para rodar bem em máquinas fracas: interface leve, sem frameworks pesados e exportação eficiente.</p>
    <p class="hint">Modo: ${isDesktop() ? "🖥️ App desktop (Tauri)" : "🌐 Navegador (modo web)"}</p>`);
}

function showSettings() {
  const p = state.project;
  openModal("Project Settings", `
    <div class="prop-group"><label>Nome do projeto</label><input id="set-name" type="text" value="${escapeHtml(p.name)}"></div>
    <div class="export-row">
      <div class="prop-group"><label>Resolução</label>
        <select id="set-res">
          <option value="1280x720" ${p.width === 1280 && p.height === 720 ? "selected" : ""}>1280×720 (HD)</option>
          <option value="1920x1080" ${p.width === 1920 && p.height === 1080 ? "selected" : ""}>1920×1080 (Full HD)</option>
          <option value="854x480" ${p.width === 854 && p.height === 480 ? "selected" : ""}>854×480 (Leve)</option>
          <option value="1080x1080" ${p.width === 1080 && p.height === 1080 ? "selected" : ""}>1080×1080 (Quadrado)</option>
          <option value="720x1280" ${p.width === 720 && p.height === 1280 ? "selected" : ""}>720×1280 (Vertical)</option>
        </select>
      </div>
      <div class="prop-group"><label>Frame rate</label>
        <select id="set-fps">${[24, 25, 30, 60].map((f) => `<option ${p.fps === f ? "selected" : ""}>${f}</option>`).join("")}</select>
      </div>
    </div>
    <div class="modal-actions" style="margin-top:12px">
      <button id="set-apply" class="btn-export">Aplicar</button>
    </div>`);
  $("#set-apply").addEventListener("click", () => {
    pushHistory();
    p.name = $("#set-name").value || "Untitled";
    const [w, h] = $("#set-res").value.split("x").map(Number);
    p.width = w; p.height = h;
    p.fps = parseInt($("#set-fps").value);
    afterProjectChange();
    closeModal();
  });
}

// ═══════════════════════════ EVENTOS GLOBAIS ═══════════════════════════
$$(".dropdown button").forEach((b) => b.addEventListener("click", () => handleAction(b.dataset.action)));
function handleAction(action) {
  switch (action) {
    case "new": showStartup(); break;
    case "open": $("#project-input").click(); break;
    case "save": case "saveAs": saveProject(); break;
    case "import": $("#file-input").click(); break;
    case "export": startExport(); break;
    case "back": case "exit": showStartup(); break;
    case "undo": undo(); break;
    case "redo": redo(); break;
    case "split": splitAtPlayhead(); break;
    case "delete": deleteSelected(); break;
    case "duplicate": duplicateSelected(); break;
    case "demo": loadDemoContent(); break;
    case "clear": if (confirm("Remover todos os clipes da timeline?")) { pushHistory(); state.project.clips = []; state.selectedId = null; afterProjectChange(); } break;
    case "settings": showSettings(); break;
    case "shortcuts": showShortcuts(); break;
    case "about": showAbout(); break;
    case "zoomin": setZoom(state.zoom * 1.3); break;
    case "zoomout": setZoom(state.zoom / 1.3); break;
    case "zoomfit": zoomFit(); break;
  }
}

$("#lib-tabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  $$("#lib-tabs .tab").forEach((t) => t.classList.toggle("active", t === tab));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + tab.dataset.tab));
});
$$(".folder[data-soon]").forEach((f) => f.addEventListener("click", () => {
  alert(`${f.dataset.soon} chega na v2.0 — por enquanto use a pasta "Mine"! 🎬`);
}));

$("#btn-import").addEventListener("click", () => $("#file-input").click());
$("#btn-export").addEventListener("click", startExport);
$("#btn-undo").addEventListener("click", undo);
$("#btn-redo").addEventListener("click", redo);
$("#btn-settings").addEventListener("click", showSettings);
$("#file-input").addEventListener("change", (e) => { importFiles(e.target.files); e.target.value = ""; });
$("#project-input").addEventListener("change", (e) => { if (e.target.files[0]) openProjectFile(e.target.files[0]); e.target.value = ""; });
$$("[data-add-text]").forEach((b) => b.addEventListener("click", () => addTextClip(b.dataset.addText)));

// transporte
$("#btn-play").addEventListener("click", () => setPlaying(!state.playing));
$("#btn-stop").addEventListener("click", () => { setPlaying(false); seekTo(0); });
$("#btn-start").addEventListener("click", () => seekTo(0));
$("#btn-prev-frame").addEventListener("click", () => seekTo(Math.max(0, state.playhead - 1 / (state.project.fps || 30))));
$("#btn-next-frame").addEventListener("click", () => seekTo(state.playhead + 1 / (state.project.fps || 30)));
$("#seek-slider").addEventListener("input", (e) => seekTo((parseFloat(e.target.value) / 100) * projectDuration()));
$("#volume-slider").addEventListener("input", (e) => { state.masterVolume = parseInt(e.target.value) / 100; state.dirty = true; });
$("#quality-select").addEventListener("change", (e) => {
  state.qualityScale = e.target.value === "full" ? 1 : e.target.value === "half" ? 0.5 : 0.25;
  state.dirty = true;
});
$("#btn-snapshot").addEventListener("click", () => {
  drawFrame(state.playhead);
  monitor.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `frame-${fmtTC(state.playhead).replace(/:/g, "-")}.png`;
    a.click();
  });
});

// zoom
function setZoom(z) { state.zoom = clamp(z, 4, 80); $("#zoom-slider").value = state.zoom; renderTimeline(); }
function zoomFit() {
  const w = $("#timeline-scroll").clientWidth - 64;
  setZoom(w / projectDuration());
}
$("#zoom-slider").addEventListener("input", (e) => setZoom(parseFloat(e.target.value)));
$("#zoom-in").addEventListener("click", () => setZoom(state.zoom * 1.3));
$("#zoom-out").addEventListener("click", () => setZoom(state.zoom / 1.3));
$("#zoom-fit").addEventListener("click", zoomFit);

// ferramentas da timeline
$("#tl-split").addEventListener("click", splitAtPlayhead);
$("#tl-delete").addEventListener("click", deleteSelected);
$("#tl-undo").addEventListener("click", undo);
$("#tl-redo").addEventListener("click", redo);
$("#tl-add-text").addEventListener("click", () => addTextClip("Título"));
$("#tl-link").addEventListener("click", () => alert("Vincular áudio/vídeo chega na v1.1! 🎬"));

// drag & drop de arquivos
let dragDepth = 0;
window.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; document.body.classList.add("dragging"); });
window.addEventListener("dragleave", (e) => { e.preventDefault(); if (--dragDepth <= 0) document.body.classList.remove("dragging"); });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove("dragging");
  if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
});

// teclado
window.addEventListener("keydown", (e) => {
  if ($("#editor").hidden) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "select" || tag === "textarea") return;
  const k = e.key;
  if (k === " " || k === "Spacebar") { e.preventDefault(); setPlaying(!state.playing); }
  else if (k === "j" || k === "J") seekTo(Math.max(0, state.playhead - 1));
  else if (k === "k" || k === "K") setPlaying(false);
  else if (k === "l" || k === "L") seekTo(state.playhead + 1);
  else if (k === "ArrowLeft") seekTo(Math.max(0, state.playhead - 1 / (state.project.fps || 30)));
  else if (k === "ArrowRight") seekTo(state.playhead + 1 / (state.project.fps || 30));
  else if (k === "Home") seekTo(0);
  else if (k === "End") seekTo(projectDuration());
  else if (k === "c" || k === "C") splitAtPlayhead();
  else if (k === "Delete" || k === "Backspace") deleteSelected();
  else if (k === "+" || k === "=") setZoom(state.zoom * 1.2);
  else if (k === "-") setZoom(state.zoom / 1.2);
  else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z") { e.preventDefault(); undo(); }
  else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "y") { e.preventDefault(); redo(); }
  else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "s") { e.preventDefault(); saveProject(); }
  else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "e") { e.preventDefault(); startExport(); }
});

// ═══════════════════════════ INICIALIZAÇÃO ═══════════════════════════
buildPresetLists();
buildTrackButtons();
renderRecent();
// restaura autosave como projeto recente (sem abrir automaticamente)
try {
  const raw = localStorage.getItem("sora-autosave");
  if (raw) {
    const p = JSON.parse(raw);
    if (p && Array.isArray(p.clips) && p.clips.length && !getRecent().some((r) => r.name === p.name)) {
      const list = getRecent();
      list.unshift({ name: p.name, date: "restaurado automaticamente", project: p });
      localStorage.setItem("sora-recent", JSON.stringify(list.slice(0, 12)));
      renderRecent();
    }
  }
} catch (e) { /* sem autosave */ }
tauriInvoke("app_version").then((v) => {
  if (v) $("#startup-version").textContent = `Sora Editor v${v} (desktop)`;
});
