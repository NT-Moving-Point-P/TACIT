// ネットがなくても遊べるようにするための仕組み（サービスワーカー）。
// 一度開いたときに、画面に要るファイルを端末に保存しておき、次からはそれを使う。
// 外へデータを送ることはしない。同じサーバーのファイルを保存するだけ。

// 保存場所の名前。名前の変わらないファイル（アイコンなど）を入れ替えたときは番号を上げる（古い保存場所は消える）
const CACHE = "tacit-v6";
// TACIT が作る保存場所の名前の頭。古い版を消すときは、この頭のものだけを消す
// （保存場所の一覧は同じサイトのほかのアプリと共有なので、ほかのアプリの保存場所は消さない）
const OWN_PREFIXES = ["tacit-", "coop-card-"];

// この仕組みが置かれた場所。サイトの一番上でも、下の階層（例：…/TACIT/）でも動くように、場所はここから作る
const BASE = new URL("./", self.location.href).href;

// 入れたとき：トップの画面と、そこから読むファイル（組み立てで名前の変わる JS・CSS）を保存する
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch(BASE, { cache: "no-store" });
      const html = await response.clone().text();
      await cache.put(BASE, response);
      // 画面から読むファイルのうち、同じ場所の下にあるものだけを保存する
      const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((m) => new URL(m[1], BASE).href)
        .filter((u) => u.startsWith(BASE));
      await cache.addAll(urls);
      await self.skipWaiting();
    })(),
  );
});

// 新しい版になったとき：古い保存場所を消す
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((n) => n !== CACHE && OWN_PREFIXES.some((p) => n.startsWith(p)));
      await Promise.all(old.map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // 画面（HTML）：ネットにつながれば新しいものを使い、保存し直す。つながらなければ保存したものを使う
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put(BASE, response.clone());
          return response;
        } catch {
          return (await cache.match(BASE)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // ほかのファイル：保存したものがあればそれを使う。なければ取りに行き、保存する
  // （JS・CSS は中身が変わると名前も変わるので、古いものを使い続けることはない）
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })(),
  );
});
