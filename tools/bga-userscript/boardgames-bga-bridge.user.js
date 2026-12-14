// ==UserScript==
// @name         BoardGames BGA Bridge
// @namespace    boardgames-bridge
// @version      3.1.1
// @description  Relays your live BGA table (7 Wonders, Connect Four — gamedatas + notifications) to your BoardGames site for spectating and analysis. Capture mode also records what your browser sends to BGA, for building send-side features. Sends nothing to BGA itself.
// @match        *://boardgamearena.com/*
// @match        *://*.boardgamearena.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      *
// @run-at       document-start
// ==/UserScript==

// ─── What it does ────────────────────────────────────────────────────────────
// This script passively observes tables you are seated at or permitted to
// watch. It only READS state that BGA already delivers to your browser, and
// forwards it to YOUR OWN server. It never sends requests to
// boardgamearena.com and never plays moves for you.
//
// ─── Why it captures the way it does ─────────────────────────────────────────
// BGA's realtime notifications arrive over a WebSocket before any documented
// `gameui` API sees them, and `gameui.notifqueue`'s internals are undocumented
// and version-dependent. So the PRIMARY capture is a WebSocket tee installed
// at document-start (robust, sees everything); `gameui.gamedatas` is polled
// separately for the full-state checkpoint. A `notifqueue` hook is installed
// opportunistically when the method happens to exist.
//
// NOTE: the script runs INSIDE the game iframe too (no @noframes) — that is
// where `gameui` lives.

(function () {
  "use strict";

  const FLUSH_INTERVAL_MS = 750;
  const FLUSH_BATCH_SIZE = 20;
  const MAX_BATCH = 50; // must match BGA_INGEST_MAX_EVENTS on the server
  const POLL_MS = 500;
  const POLL_MAX_MS = 180000;
  const BACKOFF_MIN_MS = 1000;
  const BACKOFF_MAX_MS = 30000;

  // Page globals live on `unsafeWindow`, NOT on the sandboxed `window`.
  const pageWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;

  // ─── Which game ────────────────────────────────────────────────────────────
  // BGA serves each game under its own path (`/1/connectfour?table=…`); each
  // bridged game has its own ingest token on our site, so the config is kept
  // per game. A page of any other game relays nothing.
  const BGA_GAMES = { sevenwonders: "7-wonders", connectfour: "connect-4" };
  const pathGame = location.pathname.split("/").find((part) => part in BGA_GAMES);
  const game = pathGame ? BGA_GAMES[pathGame] : null;

  /** @type {Record<string, {ingestUrl?: string, token?: string}>} */
  const stored = GM_getValue("bga-bridge-games", null) || {};
  // Version 2 kept one config, for 7 Wonders: carry it over.
  const legacy = GM_getValue("bga-bridge", null);
  if (legacy && legacy.token && !stored["7-wonders"]) stored["7-wonders"] = legacy;
  /** @type {{ingestUrl?: string, token?: string}} */
  const gameConfig = (game && stored[game]) || {};

  // ─── Capture mode ──────────────────────────────────────────────────────────
  // For learning BGA's protocol: on EVERY BGA page (the lobby too, where
  // queueing happens) everything goes to a local capture sink — what BGA sends
  // AND what this browser sends to BGA (fetch / XHR / beacons / WebSocket
  // frames, each with its response). Secrets are masked before they leave the
  // page: cookies, auth and request-token headers, and any field named like a
  // token, password or email (the value becomes "[masked:<length>]").
  /** @type {{enabled?: boolean, url?: string}} */
  const capture = GM_getValue("bga-bridge-capture", null) || {};
  const capturing = capture.enabled === true && !!capture.url;
  /** Where events go: the capture sink in capture mode, else this game's bridge. */
  const config = capturing ? { ingestUrl: capture.url, token: "capture" } : gameConfig;

  GM_registerMenuCommand(
    capturing ? "Capture mode: ON — turn off" : "Capture mode: record everything to a local sink",
    () => {
      if (capturing) {
        GM_setValue("bga-bridge-capture", { ...capture, enabled: false });
        alert("Capture mode off. Reload the page.");
        return;
      }
      const url = prompt(
        "Capture sink URL (run: node tools/bga-userscript/capture-sink.mjs out.jsonl 3999):",
        capture.url || "http://localhost:3999/ingest",
      );
      if (url === null) return;
      GM_setValue("bga-bridge-capture", { enabled: true, url: url.trim() });
      alert("Capture mode on: every BGA page records to the sink. Reload the page.");
    },
  );

  GM_registerMenuCommand("Set bridge server URL + token (this game)", () => {
    if (!game) {
      alert("Open a 7 Wonders or Connect Four table on BGA first: each game has its own token.");
      return;
    }
    const ingestUrl = prompt(
      "Ingest URL (e.g. https://your-site.example/api/bga-ingest, or http://localhost:3999/ingest for the capture sink):",
      gameConfig.ingestUrl || "",
    );
    if (ingestUrl === null) return;
    const token = prompt(
      "Ingest token (from the Connect to BGA screen; any value for the capture sink):",
      gameConfig.token || "",
    );
    if (token === null) return;
    gameConfig.ingestUrl = ingestUrl.trim();
    gameConfig.token = token.trim();
    stored[game] = gameConfig;
    GM_setValue("bga-bridge-games", stored);
    alert(`Bridge config for ${game} saved. Reload the game page.`);
  });

  GM_registerMenuCommand("Diagnose bridge", () => {
    const gameui = pageWindow.gameui;
    const lines = [
      `url: ${location.href}`,
      `in iframe: ${window.top !== window.self}`,
      `game: ${game || "(not a bridged game)"}`,
      `capture mode: ${capturing ? `ON → ${capture.url} (outgoing: ${outgoingCount})` : "off"}`,
      `ingestUrl: ${config.ingestUrl || "(unset)"}`,
      `token: ${config.token ? "set" : "(unset)"}`,
      `unsafeWindow available: ${typeof unsafeWindow !== "undefined"}`,
      `gameui: ${gameui ? "present" : "MISSING"}`,
      `gameui.gamedatas: ${gameui && gameui.gamedatas ? "present" : "MISSING"}`,
      `gameui.notifqueue: ${gameui && gameui.notifqueue ? "present" : "MISSING"}`,
      `websocket tee installed: ${wsTeeInstalled}`,
      `ws frames seen: ${wsFrameCount}`,
      `queued: ${queue.length}, sent: ${sentCount}`,
      `last error: ${lastError || "none"}`,
    ];
    console.log("[bga-bridge]\n" + lines.join("\n"));
    alert(lines.join("\n"));
  });

  // ─── Status badge ──────────────────────────────────────────────────────────

  let badge = null;
  let paused = false;
  let sentCount = 0;
  let lastError = null;

  function setBadge(text, color) {
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement("div");
      badge.style.cssText =
        "position:fixed;bottom:8px;right:8px;z-index:99999;padding:4px 10px;" +
        "border-radius:6px;font:11px/1.4 sans-serif;color:#fff;cursor:pointer;" +
        "opacity:0.85;box-shadow:0 1px 4px rgba(0,0,0,.4)";
      badge.title = "BoardGames BGA bridge — click to pause/resume";
      badge.addEventListener("click", () => {
        paused = !paused;
        setBadge(paused ? "bridge paused" : "bridging", paused ? "#555" : "#15803d");
      });
      document.body.appendChild(badge);
    }
    badge.textContent = text;
    badge.style.background = color;
  }

  // ─── Event queue ───────────────────────────────────────────────────────────

  let seq = 0;
  /** @type {Array<{seq:number,kind:string,payload:unknown,ts:number}>} */
  const queue = [];
  let inFlight = false;
  let backoffMs = 0;

  /**
   * Structured-clone-ish deep copy that survives cycles and DOM/function
   * values instead of throwing (a naive JSON round-trip loses the whole
   * payload the moment BGA attaches a back-reference).
   */
  function sanitize(value, depth = 0, seen = new WeakSet()) {
    if (value === null || typeof value !== "object") {
      return typeof value === "function" ? undefined : value;
    }
    // BGA's realtime frames nest deeply (push → pub → data → data[] → args →
    // cards → …). Cap generously so card/wonder payloads survive intact; the
    // cycle guard below is what actually bounds the walk.
    if (depth > 40) return "[deep]";
    if (seen.has(value)) return "[circular]";
    if (typeof Node !== "undefined" && value instanceof Node) return "[dom]";
    seen.add(value);
    if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1, seen));
    const out = {};
    for (const key of Object.keys(value)) {
      try {
        const copied = sanitize(value[key], depth + 1, seen);
        if (copied !== undefined) out[key] = copied;
      } catch (_e) {
        /* skip hostile getters */
      }
    }
    return out;
  }

  function enqueue(kind, payload) {
    if (paused || (!game && !capturing)) return;
    queue.push({ seq: seq++, kind, payload: sanitize(payload), ts: Date.now() });
  }

  // ─── WebSocket tee (primary notification capture) ──────────────────────────

  let wsTeeInstalled = false;
  let wsFrameCount = 0;

  function installWebSocketTee() {
    const NativeWebSocket = pageWindow.WebSocket;
    if (!NativeWebSocket || NativeWebSocket.__bgaBridgePatched) return;

    function PatchedWebSocket(url, protocols) {
      const socket =
        protocols === undefined
          ? new NativeWebSocket(url)
          : new NativeWebSocket(url, protocols);
      try {
        if (String(url).includes("boardgamearena.com")) {
          socket.addEventListener("message", (event) => {
            wsFrameCount++;
            let data = event.data;
            if (typeof data === "string") {
              try {
                data = JSON.parse(data);
              } catch (_e) {
                /* keep the raw string */
              }
            } else {
              return; // binary frames (ping/pong) carry no game state
            }
            enqueue("notif", { source: "ws", url: String(url), data });
          });
        }
      } catch (_e) {
        /* never break the page's socket */
      }
      return socket;
    }
    PatchedWebSocket.prototype = NativeWebSocket.prototype;
    PatchedWebSocket.__bgaBridgePatched = true;
    for (const key of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"]) {
      PatchedWebSocket[key] = NativeWebSocket[key];
    }
    pageWindow.WebSocket = PatchedWebSocket;
    wsTeeInstalled = true;
    console.log("[bga-bridge] WebSocket tee installed");
  }

  // ─── Outgoing capture (capture mode only) ──────────────────────────────────

  let outgoingCount = 0;
  const SECRET_KEY = /token|password|passwd|pwd|secret|email|session|auth|jwt|cookie|credential|signature/i;
  const SECRET_HEADER = /cookie|authorization|token|csrf|xsrf/i;
  const BODY_LIMIT = 20000;
  const masked = (value) => `[masked:${String(value).length}]`;

  /** Masks secret-looking fields anywhere in a parsed JSON value. */
  function maskDeep(value) {
    if (Array.isArray(value)) return value.map(maskDeep);
    if (value && typeof value === "object") {
      const out = {};
      for (const [key, v] of Object.entries(value)) {
        out[key] = SECRET_KEY.test(key) && (typeof v !== "object" || v === null) ? masked(v) : maskDeep(v);
      }
      return out;
    }
    return value;
  }

  /** A query string or form body with its secret-looking parameters masked. */
  function maskParams(text) {
    try {
      const params = new URLSearchParams(text);
      let any = false;
      for (const [key, v] of [...params]) {
        any = true;
        if (SECRET_KEY.test(key)) params.set(key, masked(v));
      }
      return any ? params.toString() : text;
    } catch (_e) {
      return text;
    }
  }

  function maskUrl(raw) {
    try {
      const url = new URL(String(raw), location.href);
      url.search = maskParams(url.search.slice(1));
      return url.toString();
    } catch (_e) {
      return String(raw);
    }
  }

  /** A request or response body as JSON when it parses (masked), else masked form/text, cut long. */
  function readBody(body) {
    if (body === undefined || body === null) return null;
    let text;
    if (typeof body === "string") text = body;
    else if (body instanceof URLSearchParams) text = body.toString();
    else if (typeof FormData !== "undefined" && body instanceof FormData) {
      const out = {};
      for (const [key, v] of body.entries()) {
        out[key] = typeof v === "string" ? (SECRET_KEY.test(key) ? masked(v) : v) : "[file]";
      }
      return out;
    } else return `[${Object.prototype.toString.call(body)}]`;
    try {
      return maskDeep(JSON.parse(text));
    } catch (_e) {
      const form = maskParams(text);
      return form.length > BODY_LIMIT ? `${form.slice(0, BODY_LIMIT)}…[cut]` : form;
    }
  }

  function maskHeaders(headers) {
    const out = {};
    try {
      const entries =
        headers instanceof Headers
          ? [...headers.entries()]
          : Array.isArray(headers)
            ? headers
            : Object.entries(headers || {});
      for (const [key, v] of entries) out[key] = SECRET_HEADER.test(key) ? masked(v) : v;
    } catch (_e) {
      /* unreadable headers */
    }
    return out;
  }

  function recordOutgoing(entry) {
    outgoingCount++;
    enqueue("notif", { source: "outgoing", page: maskUrl(location.href), ...entry });
  }

  function installOutgoingCapture() {
    if (pageWindow.__bgaBridgeOutgoing) return;
    pageWindow.__bgaBridgeOutgoing = true;

    // fetch
    const nativeFetch = pageWindow.fetch;
    if (typeof nativeFetch === "function") {
      pageWindow.fetch = function (input, init) {
        const started = Date.now();
        const url = typeof input === "string" || input instanceof URL ? String(input) : input?.url;
        const method = (init?.method || input?.method || "GET").toUpperCase();
        const request = {
          via: "fetch",
          method,
          url: maskUrl(url),
          headers: maskHeaders(init?.headers || input?.headers),
          body: readBody(init?.body),
        };
        const promise = nativeFetch.apply(this, arguments);
        promise.then(
          (res) => {
            res
              .clone()
              .text()
              .then(
                (text) =>
                  recordOutgoing({ ...request, status: res.status, ms: Date.now() - started, response: readBody(text) }),
                () => recordOutgoing({ ...request, status: res.status, response: "[unreadable]" }),
              );
          },
          (err) => recordOutgoing({ ...request, error: String(err) }),
        );
        return promise;
      };
    }

    // XMLHttpRequest (BGA's own ajax calls go through dojo's XHR)
    const XHR = pageWindow.XMLHttpRequest;
    if (XHR) {
      const open = XHR.prototype.open;
      const setHeader = XHR.prototype.setRequestHeader;
      const send = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__bgaOut = { via: "xhr", method: String(method).toUpperCase(), url: maskUrl(url), headers: {} };
        return open.apply(this, arguments);
      };
      XHR.prototype.setRequestHeader = function (key, value) {
        if (this.__bgaOut) Object.assign(this.__bgaOut.headers, maskHeaders([[key, value]]));
        return setHeader.apply(this, arguments);
      };
      XHR.prototype.send = function (body) {
        const out = this.__bgaOut;
        if (out) {
          const started = Date.now();
          out.body = readBody(body);
          this.addEventListener("loadend", () => {
            let response = null;
            try {
              response =
                this.responseType === "" || this.responseType === "text"
                  ? readBody(this.responseText)
                  : this.responseType === "json"
                    ? maskDeep(this.response)
                    : `[${this.responseType}]`;
            } catch (_e) {
              response = "[unreadable]";
            }
            recordOutgoing({ ...out, status: this.status, ms: Date.now() - started, response });
          });
        }
        return send.apply(this, arguments);
      };
    }

    // Beacons
    const nav = pageWindow.navigator;
    if (nav && typeof nav.sendBeacon === "function") {
      const beacon = nav.sendBeacon.bind(nav);
      nav.sendBeacon = (url, data) => {
        recordOutgoing({ via: "beacon", method: "POST", url: maskUrl(url), body: readBody(data) });
        return beacon(url, data);
      };
    }

    // WebSocket frames this page sends (subscribe, connect — its token masked)
    const WS = pageWindow.WebSocket;
    if (WS && WS.prototype) {
      const wsSend = WS.prototype.send;
      WS.prototype.send = function (data) {
        try {
          if (typeof data === "string") {
            const frames = data.split("\n").map((line) => readBody(line));
            recordOutgoing({ via: "ws", url: maskUrl(this.url), frames });
          }
        } catch (_e) {
          /* never break the socket */
        }
        return wsSend.apply(this, arguments);
      };
    }

    // Each page this tab opens (the lobby → a table → back), for the flow.
    recordOutgoing({ via: "page", method: "GET", url: maskUrl(location.href) });
    console.log("[bga-bridge] capture mode: recording outgoing requests");
  }

  if (capturing) installOutgoingCapture();

  // Not a bridged game's page (the lobby, another game): stay out of the way,
  // unless capture mode records everything.
  if (!game && !capturing) return;

  installWebSocketTee();

  // ─── gamedatas checkpoint + optional notifqueue hook ───────────────────────

  let checkpointSent = false;
  let notifqueueHooked = false;

  function enqueueCheckpoint() {
    const gameui = pageWindow.gameui;
    if (!gameui || !gameui.gamedatas) return false;
    enqueue("gamedatas", gameui.gamedatas);
    return true;
  }

  function tryHookNotifqueue() {
    const gameui = pageWindow.gameui;
    if (!gameui || !gameui.notifqueue || notifqueueHooked) return;
    const queueObj = gameui.notifqueue;
    // `onNotification` is not part of any documented API; wrap it only when
    // this BGA build actually exposes it. The WebSocket tee is the real feed.
    if (typeof queueObj.onNotification === "function") {
      const original = queueObj.onNotification;
      queueObj.onNotification = function (notif) {
        try {
          enqueue("notif", { source: "notifqueue", data: notif });
        } catch (_e) {
          /* never break the game UI */
        }
        return original.apply(this, arguments);
      };
      notifqueueHooked = true;
      console.log("[bga-bridge] notifqueue.onNotification hooked");
    }
  }

  const started = Date.now();
  const poll = setInterval(() => {
    installWebSocketTee(); // BGA may reassign window.WebSocket late
    tryHookNotifqueue();

    if (!checkpointSent) checkpointSent = enqueueCheckpoint();

    if (capturing) {
      if (!paused && !lastError) setBadge(`capturing · ${sentCount} sent`, "#7c3aed");
    } else if (!config.ingestUrl || !config.token) {
      setBadge("bridge: set URL + token (Tampermonkey menu)", "#b45309");
    } else if (checkpointSent || wsFrameCount > 0) {
      if (!paused && !lastError) setBadge(`bridging · ${sentCount} sent`, "#15803d");
    } else {
      setBadge("waiting for game…", "#666");
    }

    if (!capturing && Date.now() - started > POLL_MAX_MS && !checkpointSent && wsFrameCount === 0) {
      clearInterval(poll);
      if (badge) badge.remove();
    }
  }, POLL_MS);

  // ─── Delivery ──────────────────────────────────────────────────────────────

  function flush() {
    if (paused || inFlight || backoffMs > 0 || queue.length === 0) return;
    if (!config.ingestUrl || !config.token) return;

    const batch = queue.slice(0, MAX_BATCH);
    inFlight = true;
    GM_xmlhttpRequest({
      method: "POST",
      url: config.ingestUrl,
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({ token: config.token, events: batch }),
      timeout: 15000,
      onload(res) {
        inFlight = false;
        if (res.status === 200) {
          queue.splice(0, batch.length);
          sentCount += batch.length;
          backoffMs = 0;
          lastError = null;
          setBadge(`bridging · ${sentCount} sent`, "#15803d");
        } else {
          failBatch(`HTTP ${res.status}`);
        }
      },
      onerror() {
        inFlight = false;
        failBatch("network error");
      },
      ontimeout() {
        inFlight = false;
        failBatch("timeout");
      },
    });
  }

  function failBatch(reason) {
    lastError = reason;
    backoffMs = Math.min(backoffMs === 0 ? BACKOFF_MIN_MS : backoffMs * 2, BACKOFF_MAX_MS);
    setBadge(`bridge error (${reason}) — retrying`, "#b91c1c");
    const wait = backoffMs;
    setTimeout(() => {
      backoffMs = 0;
      // The session may have been re-created server-side while we were down;
      // a fresh checkpoint makes the stream self-healing.
      if (reason === "HTTP 401") checkpointSent = false;
    }, wait);
  }

  setInterval(flush, FLUSH_INTERVAL_MS);
  setInterval(() => {
    if (queue.length >= FLUSH_BATCH_SIZE) flush();
  }, 100);
})();
