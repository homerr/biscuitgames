"use strict";

// ---------------------------------------------------------------------------
// Constants and tiny helpers
// ---------------------------------------------------------------------------

const STORAGE_CUSTOM_DECKS = "onmyhead.customDecks";
const STORAGE_BEST = "onmyhead.bestScores";
const STORAGE_SWAP_TILT = "onmyhead.swapTilt";

const TILT_THRESHOLD_DEG = 25;
const TILT_RESET_DEG = 10;
const TILT_COOLDOWN_MS = 650;
const ACTION_DEBOUNCE_MS = 180;
const COUNTDOWN_STEP_MS = 700;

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
  customDeckForm: $("#custom-deck-form"),
  customDeckName: $("#custom-deck-name"),
  customDeckWords: $("#custom-deck-words"),
  deleteDeck: $("#delete-deck"),
  countdownNumber: $("#countdown-number"),
  timeLeft: $("#time-left"),
  score: $("#score"),
  word: $("#word"),
  feedback: $("#feedback"),
  tapZones: document.querySelectorAll(".tap-zone"),
  resultScore: $("#result-score"),
  resultLabel: $("#result-label"),
  resultList: $("#result-list"),
  playAgain: $("#play-again"),
  backHome: $("#back-home"),
};

function showView(target) {
  for (const view of el.views) view.hidden = view !== target;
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
      "Tilt controls aren't available in this browser — tap left for correct, right to skip.";
  } else if (!window.isSecureContext) {
    el.motionNote.textContent =
      "Tilt needs HTTPS (or localhost). Over plain HTTP, tap left = correct, right = skip.";
  } else {
    el.motionNote.textContent =
      "Tilt down = correct, tilt up = skip. Tap zones also work.";
  }
}

// ---------------------------------------------------------------------------
// Tilt detection
//
// The accelerometer's z axis always points out of the screen, so the fraction
// of gravity along z tells us how far the screen normal is tilted down/up,
// regardless of portrait vs landscape. We calibrate against the "phone on
// forehead" resting angle during the countdown and trigger on the change.
// ---------------------------------------------------------------------------

const tilt = {
  baseline: null,
  samples: [],
  calibrating: false,
  armed: true,
  lastTriggerAt: 0,
};

let motionListening = false;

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
  if (!motionListening) {
    window.addEventListener("devicemotion", onMotion);
    motionListening = true;
  }
  return true;
}

function onMotion(event) {
  const a = event.accelerationIncludingGravity;
  if (!a || a.x == null || a.y == null || a.z == null) return;
  const magnitude = Math.hypot(a.x, a.y, a.z);
  if (magnitude < 4) return; // no usable gravity reading

  // 0° = screen vertical (on forehead), +90° = lying flat screen-up.
  const angle = Math.asin(clamp(a.z / magnitude, -1, 1)) * (180 / Math.PI);

  if (tilt.calibrating) {
    tilt.samples.push(angle);
    return;
  }
  if (!game.active) return;
  if (tilt.baseline == null) {
    tilt.baseline = angle;
    return;
  }

  const delta = angle - tilt.baseline;
  if (!tilt.armed) {
    if (Math.abs(delta) <= TILT_RESET_DEG) tilt.armed = true;
    return;
  }

  const now = performance.now();
  if (
    Math.abs(delta) < TILT_THRESHOLD_DEG ||
    now - tilt.lastTriggerAt < TILT_COOLDOWN_MS
  ) {
    return;
  }

  tilt.armed = false;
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
  lastActionAt: 0,
  active: false,
  wakeLock: null,
};

// Fullscreen and wake lock are best-effort. Some browsers never settle these
// promises, so callers must not await them or the game can get stuck.
function enterImmersive() {
  if (!document.fullscreenElement) {
    // Not available on iPhone Safari.
    ignoreFailure(() => document.documentElement.requestFullscreen?.({ navigationUI: "hide" }));
  }
  ignoreFailure(async () => {
    game.wakeLock = await navigator.wakeLock?.request("screen");
  });
}

function leaveImmersive() {
  if (document.fullscreenElement) ignoreFailure(() => document.exitFullscreen());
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

  tilt.baseline = null;
  tilt.samples = [];
  tilt.calibrating = true;
  tilt.armed = true;
  tilt.lastTriggerAt = 0;

  // Permission prompts must happen while the click still counts as a gesture.
  const motionEnabled = await enableMotion();
  if (!motionEnabled) {
    el.motionNote.textContent =
      "Motion access unavailable — use tap zones: left = correct, right = skip.";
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
  tilt.calibrating = false;
  tilt.baseline = tilt.samples.length
    ? tilt.samples.reduce((sum, angle) => sum + angle, 0) / tilt.samples.length
    : null;
  tilt.samples = [];
  tilt.armed = true;

  showView($("#play-view"));
  el.word.textContent = "";
  nextWord();
  updateHud();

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
  el.timeLeft.classList.toggle("urgent", game.remaining <= 10);
  el.score.textContent = String(game.score);
}

function tick() {
  if (!game.active) return;
  const msLeft = Math.max(0, game.endAt - performance.now());
  const secondsLeft = Math.ceil(msLeft / 1000);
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

function endRound() {
  if (!game.active) return;
  game.active = false;
  clearInterval(game.tickTimer);
  game.tickTimer = null;
  clearTimeout(game.feedbackTimer);
  el.feedback.className = "feedback";

  leaveImmersive();
  renderResults();
  showView($("#results-view"));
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
// Event wiring and startup
// ---------------------------------------------------------------------------

el.setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  startRound();
});

el.playAgain.addEventListener("click", () => {
  startRound();
});

el.backHome.addEventListener("click", () => {
  updateHomeDetails();
  showView($("#home-view"));
});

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

for (const zone of el.tapZones) {
  zone.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    recordAnswer(zone.dataset.action);
  });
}

async function init() {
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
