"use strict";

// Keeps one complete copy of the app for offline play. The version is part of this
// file, so each release installs a fresh copy and then removes the old one.
const CACHE = "onmyhead-{{version}}";
const FILES = [
  "./",
  "privacy",
  "terms",
  "styles.css?v={{version}}",
  "app.js?v={{version}}",
  "decks.json",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/favicon.png",
];
// Entries are relative to the script's scope, so the game works at / and in a subfolder.
// Everything is compared as absolute URLs.
const START = new URL("./", self.registration.scope).href;
const SAVED = new Set(FILES.map((file) => new URL(file, self.registration.scope).href));
const NETWORK_TIMEOUT_MS = 3000; // a weak signal should not hold up the game

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll([...SAVED].map((url) => new Request(url, { cache: "reload" })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((name) => name.startsWith("onmyhead-") && name !== CACHE);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // The start page matches whatever its query string.
  const key = url.origin + url.pathname === START ? START : url.href;
  if (SAVED.has(key)) event.respondWith(respond(request, key, url.searchParams.has("v")));
});

/**
 * Network first, so new releases show up straight away. Versioned files use the saved
 * copy first: it always matches the page that asked for it.
 */
async function respond(request, key, versioned) {
  const saved = await (await caches.open(CACHE)).match(key);
  if (!saved) return fetch(request);
  if (versioned) return saved;

  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, saved));
  // A 5xx usually means the tunnel is up but the game server is not.
  const network = fetch(request).then(
    (response) => (response.status >= 500 ? saved : response),
    () => saved,
  );
  return Promise.race([network, timeout]);
}
