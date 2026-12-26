/**
 * Keeps the application's own pages, so it opens with no internet
 * (docs/OFFLINE_PLAN.md, step 13.2).
 *
 * Only pages and the files they load. Every page here is the same for everybody
 * and carries no laboratory's data: that comes from the API, whose requests this
 * file never answers and never stores, whichever address they are on.
 *
 * The network always wins. What is kept is used only when there is no answer, so
 * nobody is left on an old version while the internet works.
 */
const PAGES = "labman-pages-v1";
const PICTURES = "labman-pictures-v1";
/** How long a page may take before the kept one is shown instead. */
const PATIENCE_MS = 8_000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("labman-") && name !== PAGES && name !== PICTURES) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "keep") event.waitUntil(keepOnce(event.data.pages));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") event.respondWith(openPage(request, url));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(openFile(request));
  else if (url.pathname === "/_next/image" || url.pathname.startsWith("/favicon/")) {
    event.respondWith(openPicture(request));
  }
});

async function openPage(request, url) {
  const kept = await (await caches.open(PAGES)).match(url.pathname);
  try {
    const answer = await (kept ? inTime(fetch(request)) : fetch(request));
    return kept && answer.status >= 500 ? kept : answer;
  } catch {
    return kept ?? elsewhere(url);
  }
}

/** A page that was not kept: one record's own page, or the bare address. */
function elsewhere(url) {
  if (url.pathname === "/offline") return Response.error();
  const target = new URL(url.pathname === "/" ? "/dashboard" : "/offline", url);
  if (url.pathname !== "/") target.searchParams.set("to", url.pathname + url.search);
  return Response.redirect(target);
}

/** Named by their content, so a kept one is never out of date. */
async function openFile(request) {
  const cache = await caches.open(PAGES);
  const kept = await cache.match(request);
  if (kept) return kept;
  const answer = await fetch(request);
  if (answer.ok) await cache.put(request, answer.clone());
  return answer;
}

async function openPicture(request) {
  const cache = await caches.open(PICTURES);
  try {
    const answer = await fetch(request);
    if (answer.ok) await cache.put(request, answer.clone());
    return answer;
  } catch {
    return (await cache.match(request)) ?? Response.error();
  }
}

function inTime(answer) {
  return Promise.race([
    answer,
    new Promise((_, reject) => setTimeout(() => reject(new Error("slow")), PATIENCE_MS)),
  ]);
}

/** Several tabs ask at once; one pass serves them all. */
let keeping = null;
function keepOnce(pages) {
  keeping ??= keep(pages).finally(() => {
    keeping = null;
  });
  return keeping;
}

const FILE = /(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s)<>]+/g;
const filesIn = (text) =>
  [...text.matchAll(FILE)].map(([found]) =>
    new URL(found.startsWith("/") ? found : `/_next/${found}`, self.location.origin).toString(),
  );

/**
 * Fetches every page and what it loads, then swaps them in together. If the
 * connection drops half way, what was kept before stays whole.
 */
async function keep(pages) {
  const cache = await caches.open(PAGES);
  // The first page names the build it came from, so an unchanged one means the
  // rest have not changed either.
  const [marker] = pages;
  const latest = await fetch(marker, { cache: "no-store" });
  if (!latest.ok) return;
  const before = await cache.match(marker);
  const stored = new Set((await cache.keys()).map((key) => new URL(key.url).pathname));
  if (
    before &&
    (await before.text()) === (await latest.clone().text()) &&
    pages.every((page) => stored.has(page))
  ) {
    return;
  }

  const fetched = new Map([[marker, latest]]);
  const files = new Set();
  await Promise.all(
    pages.map(async (page) => {
      const answer = page === marker ? latest : await fetch(page, { cache: "no-store" });
      if (!answer.ok || answer.redirected) return;
      fetched.set(page, answer);
      for (const file of filesIn(await answer.clone().text())) files.add(file);
    }),
  );
  await Promise.all(
    [...files].map(async (file) => {
      const answer = (await cache.match(file)) ?? (await fetch(file));
      if (!answer.ok) return;
      fetched.set(file, answer);
      if (!file.split("?")[0].endsWith(".css")) return;
      // Fonts are named only inside the stylesheet, relative to it.
      for (const [, path] of (await answer.clone().text()).matchAll(/url\(["']?([^"')]+)/g)) {
        const font = new URL(path, file);
        if (font.origin !== self.location.origin || fetched.has(font.href)) continue;
        const bytes = (await cache.match(font.href)) ?? (await fetch(font.href));
        if (bytes.ok) fetched.set(font.href, bytes);
      }
    }),
  );

  await Promise.all([...fetched].map(([address, answer]) => cache.put(address, answer)));
  const wanted = new Set(
    [...fetched.keys()].map((address) => new URL(address, self.location.origin).href),
  );
  for (const key of await cache.keys()) if (!wanted.has(key.url)) await cache.delete(key);
}
