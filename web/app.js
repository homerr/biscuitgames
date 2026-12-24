"use strict";

// ---------------------------------------------------------------------------
// Constants and tiny helpers
// ---------------------------------------------------------------------------

const STORAGE_CUSTOM_DECKS = "onmyhead.customDecks";
const STORAGE_BEST = "onmyhead.bestScores";
const STORAGE_SWAP_TILT = "onmyhead.swapTilt";
const STORAGE_HIDE_INSTALL_TIP = "onmyhead.hideInstallTip";

// Tilt tuning: raise the threshold or hold time if nods trigger too easily.
const TILT_THRESHOLD_DEG = 35;
const TILT_HOLD_MS = 100; // must stay past the threshold this long
const TILT_RESET_DEG = 12;
const TILT_COOLDOWN_MS = 650;
const TILT_SMOOTHING_MS = 80;
const STEADY_WINDOW_MS = 500;
const STEADY_SPREAD_DEG = 6;
const UPRIGHT_LIMIT_DEG = 30; // only calibrate with the screen near vertical
const STUCK_RECALIBRATE_MS = 3000;
const ACTION_DEBOUNCE_MS = 180;
const COUNTDOWN_STEP_MS = 700;
const URGENT_SECONDS = 10;
const QUIT_HOLD_MS = 800;

const $ = (selector) => document.querySelector(selector);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function storageGet(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing or full storage: the game still works without saving.
  }
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------

const el = {
  views: ["#home-view", "#countdown-view", "#play-view", "#results-view"].map($),
  setupForm: $("#setup-form"),
  deckSelect: $("#deck-select"),
  durationSelect: $("#duration-select"),
  swapTilt: $("#swap-tilt"),
  bestScore: $("#best-score"),
  motionNote: $("#motion-note"),
  installTip: $("#install-tip"),
  dismissInstallTip: $("#dismiss-install-tip"),
  appVersion: $("#app-version"),
  customDeckForm: $("#custom-deck-form"),
  customDeckName: $("#custom-deck-name"),
  customDeckWords: $("#custom-deck-words"),
  deleteDeck: $("#delete-deck"),
  countdownNumber: $("#countdown-number"),
  timer: $("#timer"),
  timerRing: $("#timer-ring"),
  timeLeft: $("#time-left"),
  score: $("#score"),
  word: $("#word"),
  feedback: $("#feedback"),
  answerButtons: document.querySelectorAll(".answer"),
  resultScore: $("#result-score"),
  resultLabel: $("#result-label"),
  resultList: $("#result-list"),
  playAgain: $("#play-again"),
  backHome: $("#back-home"),
};

function showView(target) {
  for (const view of el.views) view.hidden = view !== target;
  const inRound = target.id === "countdown-view" || target.id === "play-view";
  document.documentElement.classList.toggle("in-round", inRound);
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Decks and persistent settings (all client-side localStorage)
// ---------------------------------------------------------------------------

let builtinDecks = [];
let customDecks = loadCustomDecks();
let swapTilt = storageGet(STORAGE_SWAP_TILT, "0") === "1";

function loadCustomDecks() {
  try {
    const parsed = JSON.parse(storageGet(STORAGE_CUSTOM_DECKS, "[]"));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (deck) =>
          deck &&
          typeof deck.id === "string" &&
          typeof deck.name === "string" &&
          Array.isArray(deck.words),
      )
      .map((deck) => ({
        id: deck.id,
        name: deck.name,
        words: deck.words.map(String).map((word) => word.trim()).filter(Boolean),
      }))
      .filter((deck) => deck.words.length > 0);
  } catch {
    return [];
  }
}

function saveCustomDecks() {
  storageSet(STORAGE_CUSTOM_DECKS, JSON.stringify(customDecks));
}

const allDecks = () => [...builtinDecks, ...customDecks];
const findDeck = (id) => allDecks().find((deck) => deck.id === id);
const isCustomDeck = (id) => id.startsWith("custom-");

function renderDeckOptions(selectedId) {
  const decks = allDecks();
  el.deckSelect.replaceChildren(
    ...decks.map((deck) => {
      const option = document.createElement("option");
      option.value = deck.id;
      option.textContent = isCustomDeck(deck.id) ? `${deck.name} (custom)` : deck.name;
      return option;
    }),
  );
  if (selectedId && decks.some((deck) => deck.id === selectedId)) {
    el.deckSelect.value = selectedId;
  }
  updateHomeDetails();
}

function bestKey(deckId, duration) {
  return `${deckId}:${duration}`;
}

function loadBestScores() {
  try {
    const parsed = JSON.parse(storageGet(STORAGE_BEST, "{}"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function getBest(deckId, duration) {
  return loadBestScores()[bestKey(deckId, duration)] ?? null;
}

/** Returns true when `score` becomes the new best for this deck + duration. */
function recordBest(deckId, duration, score) {
  const scores = loadBestScores();
  const key = bestKey(deckId, duration);
  const previous = scores[key];
  if (previous != null && score <= previous) return false;
  scores[key] = score;
  storageSet(STORAGE_BEST, JSON.stringify(scores));
  return true;
}

function updateHomeDetails() {
  const deck = findDeck(el.deckSelect.value);
  const duration = Number(el.durationSelect.value);
  const best = deck ? getBest(deck.id, duration) : null;
  el.bestScore.textContent =
    best == null ? "No best score yet for this deck and length." : `Best score: ${best}`;
  el.deleteDeck.hidden = !(deck && isCustomDeck(deck.id));
  updateMotionNote();
}

function updateMotionNote() {
  if (!("DeviceMotionEvent" in window)) {
    el.motionNote.textContent =
      "Tilt controls aren't available in this browser — use the Correct and Skip buttons.";
  } else if (!window.isSecureContext) {
    el.motionNote.textContent =
      "Tilt needs HTTPS (or localhost). Over plain HTTP, use the Correct and Skip buttons.";
  } else {
    el.motionNote.textContent =
      "Tilt down = correct, tilt up = skip. The on-screen buttons also work.";
  }
}

// ---------------------------------------------------------------------------
// Tilt detection
//
// The accelerometer's z axis always points out of the screen, so the fraction
// of gravity along z tells us how far the screen normal is tilted down/up,
// regardless of portrait vs landscape. The neutral angle is taken only while the
// phone is steady and near vertical, so raising it to the forehead never counts.
// Until then the baseline is null and tilting does nothing.
// ---------------------------------------------------------------------------

const tilt = {
  gravity: null, // smoothed { x, y, z }
  lastSampleAt: 0,
  baseline: null,
  recent: [], // { at, angle } covering the last STEADY_WINDOW_MS
  armed: true,
  beyondSince: null,
  lastTriggerAt: 0,
};

function resetTilt() {
  tilt.gravity = null;
  tilt.baseline = null;
  tilt.recent = [];
  tilt.armed = true;
  tilt.beyondSince = null;
  tilt.lastTriggerAt = 0;
}

async function enableMotion() {
  if (!("DeviceMotionEvent" in window)) return false;
  try {
    if (typeof DeviceMotionEvent.requestPermission === "function") {
      const permission = await DeviceMotionEvent.requestPermission();
      if (permission !== "granted") return false;
    }
  } catch (error) {
    console.warn("Motion permission request failed", error);
    return false;
  }
  window.addEventListener("devicemotion", onMotion); // adding it twice has no effect
  return true;
}

/** Smoothed screen angle: 0° = vertical (on forehead), ±90° = lying flat. */
function readAngle(event, now) {
  const a = event.accelerationIncludingGravity;
  if (!a || a.x == null || a.y == null || a.z == null) return null;
  // Remove the phone's own movement where the browser reports it, so that bumps
  // and shakes don't look like tilting.
  const move = event.acceleration;
  const raw = {
    x: a.x - (move?.x ?? 0),
    y: a.y - (move?.y ?? 0),
    z: a.z - (move?.z ?? 0),
  };

  const elapsed = now - tilt.lastSampleAt;
  tilt.lastSampleAt = now;
  if (!tilt.gravity || elapsed > STEADY_WINDOW_MS) {
    tilt.gravity = raw;
    tilt.recent = [];
    tilt.beyondSince = null;
  } else {
    const weight = 1 - Math.exp(-elapsed / TILT_SMOOTHING_MS);
    for (const axis of ["x", "y", "z"]) {
      tilt.gravity[axis] += (raw[axis] - tilt.gravity[axis]) * weight;
    }
  }

  const { x, y, z } = tilt.gravity;
  const magnitude = Math.hypot(x, y, z);
  if (magnitude < 4) return null; // no usable gravity reading
  return Math.asin(clamp(z / magnitude, -1, 1)) * (180 / Math.PI);
}

/** Average angle if the phone has been steady and near vertical, else null. */
function steadyAngle(angle, now) {
  tilt.recent.push({ at: now, angle });
  // Keep one sample older than the window, proving the window is fully covered.
  while (tilt.recent.length > 1 && now - tilt.recent[1].at >= STEADY_WINDOW_MS) {
    tilt.recent.shift();
  }
  if (now - tilt.recent[0].at < STEADY_WINDOW_MS) return null;

  const angles = tilt.recent.map((sample) => sample.angle);
  if (Math.max(...angles) - Math.min(...angles) > STEADY_SPREAD_DEG) return null;
  const mean = angles.reduce((sum, value) => sum + value, 0) / angles.length;
  return Math.abs(mean) <= UPRIGHT_LIMIT_DEG ? mean : null;
}

function onMotion(event) {
  const now = performance.now();
  const angle = readAngle(event, now);
  if (angle == null) return;

  // Follow the resting position as it drifts. After an answer, wait for the
  // return to neutral instead, unless that neutral is clearly out of date.
  const steady = steadyAngle(angle, now);
  if (steady != null && (tilt.armed || now - tilt.lastTriggerAt > STUCK_RECALIBRATE_MS)) {
    tilt.baseline = steady;
    tilt.armed = true;
  }
  if (!game.active || tilt.baseline == null) return;

  const delta = angle - tilt.baseline;
  if (!tilt.armed) {
    if (Math.abs(delta) <= TILT_RESET_DEG) tilt.armed = true;
    return;
  }
  if (Math.abs(delta) < TILT_THRESHOLD_DEG) {
    tilt.beyondSince = null;
    return;
  }
  tilt.beyondSince ??= now;
  if (now - tilt.beyondSince < TILT_HOLD_MS || now - tilt.lastTriggerAt < TILT_COOLDOWN_MS) {
    return;
  }

  tilt.armed = false;
  tilt.beyondSince = null;
  tilt.lastTriggerAt = now;
  const tiltedDown = delta < 0; // screen normal dipping toward the floor
  const outcome = tiltedDown !== swapTilt ? "correct" : "skip";
  recordAnswer(outcome);
}

// ---------------------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------------------

const game = {
  deck: null,
  duration: 60,
  remaining: 60,
  score: 0,
  answers: [],
  queue: [],
  currentWord: "",
  endAt: 0,
  tickTimer: null,
  feedbackTimer: null,
  quitTimer: null,
  lastActionAt: 0,
  active: false,
  keepAwake: false,
  wakeLock: null,
};

// Fullscreen and wake lock are best-effort. Some browsers never settle these
// promises, so callers must not await them or the game can get stuck.
function enterImmersive() {
  if (!document.fullscreenElement) {
    // Not available on iPhone Safari.
    ignoreFailure(() => document.documentElement.requestFullscreen?.({ navigationUI: "hide" }));
  }
  game.keepAwake = true;
  requestWakeLock();
}

function requestWakeLock() {
  ignoreFailure(async () => {
    const lock = await navigator.wakeLock?.request("screen");
    // The round may have ended while the request was pending.
    if (game.keepAwake) game.wakeLock = lock;
    else await lock?.release();
  });
}

function leaveImmersive() {
  if (document.fullscreenElement) ignoreFailure(() => document.exitFullscreen());
  game.keepAwake = false;
  const lock = game.wakeLock;
  game.wakeLock = null;
  ignoreFailure(() => lock?.release());
}

async function ignoreFailure(action) {
  try {
    await action();
  } catch {
    // Optional feature: refused or unsupported is fine.
  }
}

async function startRound() {
  const deck = findDeck(el.deckSelect.value);
  const duration = Number(el.durationSelect.value);
  if (!deck || !deck.words.length || !Number.isFinite(duration)) return;

  game.deck = deck;
  game.duration = duration;
  game.remaining = duration;
  game.score = 0;
  game.answers = [];
  game.queue = [];
  game.currentWord = "";
  game.active = false;

  resetTilt();

  // Permission prompts must happen while the click still counts as a gesture.
  const motionEnabled = await enableMotion();
  if (!motionEnabled) {
    el.motionNote.textContent =
      "Motion access unavailable — use the Correct and Skip buttons.";
  }
  enterImmersive();

  showView($("#countdown-view"));
  for (const label of ["3", "2", "1", "Go!"]) {
    el.countdownNumber.textContent = label;
    await sleep(label === "Go!" ? COUNTDOWN_STEP_MS / 2 : COUNTDOWN_STEP_MS);
  }
  beginPlay();
}

function beginPlay() {
  game.active = true;
  // If the phone has moved since it was last steady, wait for it to settle again.
  const latest = tilt.recent.at(-1)?.angle;
  if (tilt.baseline != null && Math.abs(latest - tilt.baseline) > TILT_RESET_DEG) {
    tilt.baseline = null;
  }
  tilt.beyondSince = null;

  showView($("#play-view"));
  el.word.textContent = "";
  nextWord();
  updateHud();
  updateRing(1);

  game.endAt = performance.now() + game.duration * 1000;
  clearInterval(game.tickTimer);
  game.tickTimer = setInterval(tick, 100);
}

function nextWord() {
  if (game.queue.length === 0) {
    game.queue = shuffle(game.deck.words);
    // Avoid repeating the last word when the deck reshuffles.
    if (game.queue.length > 1 && game.queue.at(-1) === game.currentWord) {
      game.queue.unshift(game.queue.pop());
    }
  }
  game.currentWord = game.queue.pop();
  el.word.textContent = game.currentWord;
}

function updateHud() {
  el.timeLeft.textContent = String(game.remaining);
  el.timer.classList.toggle("urgent", game.remaining <= URGENT_SECONDS);
  el.score.textContent = String(game.score);
}

/** Draw the fraction (1 to 0) of the ring that is still left. */
function updateRing(fraction) {
  el.timerRing.style.strokeDashoffset = String(1 - fraction);
}

function tick() {
  if (!game.active) return;
  const msLeft = Math.max(0, game.endAt - performance.now());
  const secondsLeft = Math.ceil(msLeft / 1000);
  updateRing(msLeft / (game.duration * 1000));
  if (secondsLeft !== game.remaining) {
    game.remaining = secondsLeft;
    updateHud();
  }
  if (msLeft <= 0) endRound();
}

function recordAnswer(outcome) {
  if (!game.active || !game.currentWord) return;
  const now = performance.now();
  if (now - game.lastActionAt < ACTION_DEBOUNCE_MS) return;
  game.lastActionAt = now;

  game.answers.push({ word: game.currentWord, outcome });
  if (outcome === "correct") {
    game.score += 1;
    el.score.textContent = String(game.score);
  }
  showFeedback(outcome);
  nextWord();
}

function showFeedback(outcome) {
  el.feedback.textContent = outcome === "correct" ? "✓" : "↷";
  el.feedback.className = `feedback show ${outcome}`;
  clearTimeout(game.feedbackTimer);
  game.feedbackTimer = setTimeout(() => {
    el.feedback.className = "feedback";
  }, 320);
}

/** Stop the active round's timers and effects, whatever screen comes next. */
function stopRound() {
  game.active = false;
  cancelQuitHold();
  clearInterval(game.tickTimer);
  game.tickTimer = null;
  clearTimeout(game.feedbackTimer);
  el.feedback.className = "feedback";

  window.removeEventListener("devicemotion", onMotion); // no sensor work between rounds
  leaveImmersive();
}

function endRound() {
  if (!game.active) return;
  stopRound();
  renderResults();
  showView($("#results-view"));
}

/** Abandon the round: no results and no best score. */
function quitRound() {
  if (!game.active) return;
  stopRound();
  showHome();
}

function showHome() {
  updateHomeDetails();
  showView($("#home-view"));
}

function startQuitHold() {
  cancelQuitHold();
  el.timer.classList.add("holding");
  game.quitTimer = setTimeout(quitRound, QUIT_HOLD_MS);
}

function cancelQuitHold() {
  clearTimeout(game.quitTimer);
  el.timer.classList.remove("holding");
}

function renderResults() {
  const newBest = recordBest(game.deck.id, game.duration, game.score);
  el.resultScore.textContent = String(game.score);
  const noun = game.score === 1 ? "correct answer" : "correct answers";
  el.resultLabel.textContent = newBest ? `${noun} · New best!` : noun;

  el.resultList.replaceChildren();
  if (game.answers.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No guesses this round";
    el.resultList.append(empty);
    return;
  }

  for (const answer of [...game.answers].reverse()) {
    const row = document.createElement("li");
    const word = document.createElement("span");
    word.textContent = answer.word;
    const mark = document.createElement("span");
    mark.className = answer.outcome === "correct" ? "ok" : "skip";
    mark.textContent = answer.outcome === "correct" ? "✓" : "Skipped";
    row.append(word, mark);
    el.resultList.append(row);
  }
}

// ---------------------------------------------------------------------------
// Home screen app
// ---------------------------------------------------------------------------

/** iPhone Safari can neither go full screen nor offer to install, so explain how. */
function showInstallTip() {
  const ua = navigator.userAgent;
  const iphoneSafari =
    /iPhone|iPod/.test(ua) && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua);
  const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  const dismissed = storageGet(STORAGE_HIDE_INSTALL_TIP, "0") === "1";
  el.installTip.hidden = !iphoneSafari || installed || dismissed;
}

function registerServiceWorker() {
  // Not in `cargo run` builds: it would keep answering on localhost afterwards.
  if (el.appVersion.textContent.endsWith("-dev")) return;
  ignoreFailure(() => navigator.serviceWorker?.register("/sw.js"));
}

// ---------------------------------------------------------------------------
// Event wiring and startup
// ---------------------------------------------------------------------------

el.setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  startRound();
});

el.playAgain.addEventListener("click", () => {
  startRound();
});

el.backHome.addEventListener("click", showHome);

el.deckSelect.addEventListener("change", updateHomeDetails);
el.durationSelect.addEventListener("change", updateHomeDetails);

el.swapTilt.checked = swapTilt;
el.swapTilt.addEventListener("change", () => {
  swapTilt = el.swapTilt.checked;
  storageSet(STORAGE_SWAP_TILT, swapTilt ? "1" : "0");
});

el.customDeckForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = el.customDeckName.value.trim();
  const seen = new Set();
  const words = el.customDeckWords.value
    .split(/\r?\n/)
    .map((word) => word.trim())
    .filter((word) => {
      if (!word) return false;
      const key = word.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  if (!name || words.length === 0) return;

  const deck = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    words,
  };
  customDecks.push(deck);
  saveCustomDecks();
  el.customDeckForm.reset();
  renderDeckOptions(deck.id);
});

el.deleteDeck.addEventListener("click", () => {
  const id = el.deckSelect.value;
  if (!isCustomDeck(id)) return;
  if (!confirm("Delete this custom deck?")) return;
  customDecks = customDecks.filter((deck) => deck.id !== id);
  saveCustomDecks();
  renderDeckOptions();
});

for (const button of el.answerButtons) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    recordAnswer(button.dataset.action);
  });
}

el.timer.style.setProperty("--quit-hold", `${QUIT_HOLD_MS}ms`);
el.timer.addEventListener("pointerdown", (event) => {
  if (event.isPrimary && event.button === 0) startQuitHold();
});
for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
  el.timer.addEventListener(type, cancelQuitHold);
}
// A long press would otherwise open the browser's context menu.
el.timer.addEventListener("contextmenu", (event) => event.preventDefault());

// Browsers drop the wake lock whenever the page is hidden.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && game.keepAwake) requestWakeLock();
});

el.dismissInstallTip.addEventListener("click", () => {
  storageSet(STORAGE_HIDE_INSTALL_TIP, "1");
  el.installTip.hidden = true;
});

async function init() {
  showInstallTip();
  registerServiceWorker();
  try {
    const response = await fetch("/api/decks");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    builtinDecks = await response.json();
  } catch (error) {
    console.error("Failed to load decks", error);
    el.deckSelect.disabled = true;
    el.motionNote.textContent = "Could not load decks. Is the server running?";
    return;
  }
  renderDeckOptions();
}

init();
