// web/receive/app.js — AirBoard in a browser (docs/AIRBOARD_WEB_RECEIVE_DESIGN.md).
//
// 1. The page makes its keys and a secret, and shows them as a QR code.
// 2. The phone's AirBoard reads it, and both meet in a hand-over room on the
//    relay; the phone sends its public keys with a MAC from the secret.
// 3. The page joins the pair's room like any device: what passes is sealed
//    end to end (crypto.js); the relay cannot read it.
import * as c from "./crypto.js";
import { qrSvg } from "./qr.js";

const params = new URLSearchParams(location.search);
const RELAY = (params.get("relay") || "wss://airboard-relay.airboard-relay.workers.dev").replace(/\/+$/, "");
const RELAY_HTTP = RELAY.replace(/^ws/, "http");
const STORE_KEY = "airboard-web-v1";
const ja = (navigator.language || "ja").toLowerCase().startsWith("ja");
const FREE_FILE_BYTES = 25 * 1024 * 1024;

const T = ja
  ? {
      title: "ブラウザで受け取る",
      noInstall: "この PC には何も入れずに使えます。",
      lead: "スマホの AirBoard で、この QR コードを読んでください。",
      how: "AirBoard の「共有」タブで「PC のブラウザとつなぐ」を押す（ないときは、いちばん上の行（右端に ▼）→「QRを読み込む」）",
      oldApp: "「QRの形式が不正です」と出たら、AirBoard を最新の版に更新してください。",
      waiting: "スマホを待っています…",
      remember: "この PC を覚える（次から QR なしでつながる）",
      unsupported: "このブラウザでは使えません。Chrome・Edge・Safari・Firefox を新しくしてください。",
      onPhone: "これは PC のブラウザで開くページです。",
      onPhone1: "① スマホに AirBoard を入れる（無料）",
      onPhone2: "② AirBoard の「共有」タブで「PC のブラウザとつなぐ」を押して（ないときは、いちばん上の行（右端に ▼）→「QRを読み込む」）、PC の画面の QR コードをもう一度読む",
      free: "無料",
      connecting: "つないでいます…",
      ready: (n) => `${n} とつながっています`,
      phoneAway: (n) => `${n} の AirBoard が閉じています。スマホで AirBoard を開いてください。`,
      away: "スマホと PC が別のネットにあります。同じ Wi‑Fi のときは無料です。外からは AirBoard Pro で使えます（スマホの AirBoard の設定 →「AirBoard Pro」）。",
      awayHelp: "同じ Wi‑Fi なのにこう出るとき：スマホの Wi‑Fi が切れてモバイル回線になっていないか確かめてください。",
      placeholder: "ここに貼り付け（Ctrl+V）て、スマホへ送る",
      send: "スマホへ送る",
      file: "ファイルを選ぶ",
      drop: "ここにファイルを落としてもスマホへ送れます",
      received: "受け取ったもの",
      empty: "スマホでコピーした文字や、送った写真・ファイルがここに出ます。",
      copy: "コピー",
      copied: "コピーしました",
      save: "保存",
      sent: "送りました",
      sending: "送っています…",
      tooBig: "25 MB より大きいファイルは、PC に AirBoard を入れると送れます。",
      pcApp: "PC に AirBoard を入れると、25 MB を超えるファイルも送れて、ページを閉じても履歴が残ります。",
      pcAppLink: "PC 版について",
      pcAppHref: "/airboard/",
      failed: "送れませんでした。もう一度試してください。",
      forget: "この PC を忘れる",
      forgetAsk: "この PC とのつながりを消しますか？ 次は QR コードを読み直します。",
      replaced: "別のタブで開かれました。このタブは止まっています。",
      fromPhone: (n) => `${n} から`,
      fromHere: "この PC から",
      privacy: "中身はスマホとこのブラウザの間で暗号化され、中継サーバーは読めません。ページを閉じると、受け取ったものはこのブラウザから消えます。残したいものは「保存」か「コピー」をしてください。",
    }
  : {
      title: "Use AirBoard in your browser (no install)",
      noInstall: "No install needed on this PC.",
      lead: "Scan this QR code with AirBoard on your phone.",
      how: "In AirBoard's Share tab, tap “Connect a PC browser” (if it isn't there: the top row (▼ at its right) → Scan QR)",
      oldApp: "If AirBoard says “Invalid QR format”, update it to the latest version.",
      waiting: "Waiting for your phone…",
      remember: "Remember this PC (no QR next time)",
      unsupported: "This browser can't run it. Please update Chrome, Edge, Safari or Firefox.",
      onPhone: "This page is for the browser on your PC.",
      onPhone1: "1. Install AirBoard on your phone (free)",
      onPhone2: "2. In AirBoard's Share tab, tap “Connect a PC browser” (if it isn't there: the top row (▼ at its right) → Scan QR), and scan the code on your PC's screen again",
      free: "Free",
      connecting: "Connecting…",
      ready: (n) => `Connected to ${n}`,
      phoneAway: (n) => `AirBoard on ${n} is closed. Open AirBoard on your phone.`,
      away: "Your phone and this PC are on different networks. It's free on the same Wi‑Fi; from elsewhere, use AirBoard Pro (in AirBoard on your phone: Settings → AirBoard Pro).",
      awayHelp: "On the same Wi‑Fi but still seeing this? Check that your phone hasn't dropped to mobile data.",
      placeholder: "Paste here (Ctrl+V) to send to your phone",
      send: "Send to phone",
      file: "Choose files",
      drop: "Or drop files here to send them to your phone",
      received: "Received",
      empty: "Text you copy on your phone, and photos and files you send, show up here.",
      copy: "Copy",
      copied: "Copied",
      save: "Save",
      sent: "Sent",
      sending: "Sending…",
      tooBig: "Files over 25 MB need AirBoard installed on the PC.",
      pcApp: "With AirBoard installed on the PC, you can send files over 25 MB and keep your history after closing the page.",
      pcAppLink: "About the PC app",
      pcAppHref: "/en/airboard/",
      failed: "Couldn't send. Please try again.",
      forget: "Forget this PC",
      forgetAsk: "Remove the connection with this PC? You'll scan the QR code again next time.",
      replaced: "Opened in another tab. This tab has stopped.",
      fromPhone: (n) => `From ${n}`,
      fromHere: "From this PC",
      privacy: "Everything is encrypted between your phone and this browser; the relay can't read it. Closing the page clears what you received from this browser, so save or copy what you want to keep.",
    };

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => ($(id).hidden = !on);

function browserName() {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? (ja ? `${b}（${os}）` : `${b} (${os})`) : b;
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || "null");
  } catch {
    return null;
  }
}

function keep(value) {
  try {
    if (value) localStorage.setItem(STORE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    /* private window: works for this visit only */
  }
}

async function supported() {
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign"]);
    await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]);
    return true;
  } catch {
    return false;
  }
}

// ---- state ------------------------------------------------------------------

let me = null; // this browser's identity
let peer = null; // { sign, agree, name, deviceId }
let secret = null; // { pairId, key }
let ws = null;
let proPass = null; // a pass the phone shared (Pro), if any
let retryMs = 2000;
let retryTimer = null;
let pingTimer = null;
let stopped = false;
const waitingTickets = new Map();
const heldWaiters = new Map();

function status(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.dataset.kind = kind;
}

// ---- 1. the QR code -----------------------------------------------------------

async function startPairing() {
  show("pair");
  show("live", false);
  me = await c.newIdentity();
  const qrSecret = crypto.getRandomValues(new Uint8Array(16));
  const link = c.qrLink(location.origin + location.pathname, qrSecret, me);
  $("qr").innerHTML = qrSvg(link);
  $("qr").dataset.link = link; // for tests: what the code says
  const room = await c.handoverRoom(qrSecret);
  const name = browserName();
  const hs = new WebSocket(`${RELAY}/v1/web/${room}`, ["airboard-v1"]);
  hs.onmessage = async (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t !== "hs") return;
    let b;
    try {
      b = JSON.parse(msg.b);
    } catch {
      return;
    }
    if (b.v !== 1 || b.kind !== "phone") return;
    const want = await c.handoverMac(qrSecret, c.phoneHandoverText(b.sign, b.agree, b.name, b.deviceId));
    if (want !== b.mac) return; // not the phone that read this code
    const signB64 = c.b64(me.signPub);
    hs.send(JSON.stringify({ t: "hs", b: JSON.stringify({ v: 1, kind: "page", name, mac: await c.handoverMac(qrSecret, c.pageHandoverText(signB64, name)) }) }));
    peer = { sign: b.sign, agree: b.agree, name: String(b.name || "Phone").slice(0, 60), deviceId: String(b.deviceId || "") };
    setTimeout(() => hs.close(), 500);
    if ($("remember").checked) keep({ me: await c.exportIdentity(me), peer });
    await startLive();
  };
  hs.onclose = () => {
    if (!peer && !stopped) setTimeout(startPairing, 3000); // the room went away: a fresh code
  };
}

// ---- 2. the pair's room ---------------------------------------------------------

async function freePass() {
  const key = c.b64(me.signPub);
  const ts = Date.now();
  const sig = c.b64(await c.sign(me, c.freePassMessage(key, peer.sign, ts)));
  const r = await fetch(`${RELAY_HTTP}/v1/freepass`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, peer: peer.sign, ts, sig }),
  });
  if (!r.ok) throw new Error(`freepass ${r.status}`);
  return (await r.json()).pass;
}

async function startLive() {
  show("pair", false);
  show("live");
  $("peerName").textContent = peer.name;
  secret = await c.pairSecret(me, c.unb64(peer.sign), c.unb64(peer.agree));
  connect();
}

// 12/6: only one socket at a time. Opening the page could fire
// "visibilitychange" while the first socket was still connecting; a second
// connect() then replaced `ws`, and the first socket's "hello" was answered
// on the new, still-connecting one ("Still in CONNECTING state").
let connecting = false;

async function connect() {
  clearTimeout(retryTimer);
  if (stopped || connecting) return;
  connecting = true;
  status(T.connecting);
  let pass;
  try {
    pass = proPass && proPass.exp > Date.now() + 60000 ? proPass.pass : await freePass();
  } catch {
    connecting = false;
    return retry();
  }
  connecting = false;
  if (stopped) return;
  if (ws && ws.readyState < 2) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.close();
  }
  const sock = new WebSocket(`${RELAY}/v1/pair/${secret.pairId}`, ["airboard-v1", `airboard-pass.${pass}`]);
  ws = sock;
  sock.onmessage = (e) => {
    if (sock === ws) onMessage(JSON.parse(e.data));
  };
  sock.onclose = (e) => {
    if (sock !== ws) return;
    clearInterval(pingTimer);
    if (e.code === 4000) {
      stopped = true;
      status(T.replaced, "warn");
      return;
    }
    retry();
  };
}

function retry() {
  status(T.connecting);
  retryTimer = setTimeout(connect, retryMs + Math.random() * 1000);
  retryMs = Math.min(retryMs * 2, 60000);
}

function peerState(online, sameNet) {
  if (!online) status(T.phoneAway(peer.name), "warn");
  else status(T.ready(peer.name), "ok");
  // 12/5: the phone may prove the home network a moment after joining (its
  // other way out, IPv4 or IPv6); the "another network" notice then goes.
  if (online && (sameNet || proPass)) $("awayHelp").hidden = true;
}

async function onMessage(msg) {
  switch (msg.t) {
    case "hello": {
      const sig = c.b64(await c.sign(me, c.relayAuthMessage(secret.pairId, msg.nonce)));
      ws.send(JSON.stringify({ t: "auth", keys: [c.b64(me.signPub), peer.sign], sig }));
      break;
    }
    case "ready":
      retryMs = 2000;
      peerState(msg.peer, msg.sameNet);
      clearInterval(pingTimer);
      pingTimer = setInterval(() => ws?.readyState === 1 && ws.send('{"t":"ping"}'), 4 * 60 * 1000);
      break;
    case "peer":
      peerState(msg.online, msg.sameNet);
      break;
    case "box": {
      const plain = c.open(secret, msg.b);
      if (!plain) return;
      let m;
      try {
        m = JSON.parse(new TextDecoder().decode(plain));
      } catch {
        return;
      }
      if (m.type === "clip_item" && m.payload && (m.payload.type ?? "text") === "text" && m.payload.text) {
        addText(String(m.payload.text), T.fromPhone(m.payload.deviceName || peer.name));
      } else if (m.type === "remote_pass" && m.payload && m.payload.pass && m.payload.pair === secret.pairId) {
        // The phone has Pro: its pass lets this pair use the relay from anywhere.
        proPass = { pass: String(m.payload.pass), exp: Number(m.payload.exp) || Date.now() + 86400000 };
        const saved = load();
        if (saved) keep({ ...saved, proPass });
      }
      break;
    }
    case "refused":
      status(T.away, "warn");
      $("awayHelp").hidden = false;
      break;
    case "file":
      receiveFile(msg);
      break;
    case "file_ticket":
      waitingTickets.get(msg.id)?.resolve(msg.ticket);
      break;
    case "file_refused":
      waitingTickets.get(msg.id)?.reject(new Error(msg.reason));
      heldWaiters.get(msg.id)?.reject(new Error(msg.reason));
      if (msg.reason === "away") status(T.away, "warn");
      break;
    case "file_held":
      heldWaiters.get(msg.id)?.resolve();
      break;
  }
}

function ticketFor(id, message) {
  return new Promise((resolve, reject) => {
    waitingTickets.set(id, { resolve, reject });
    ws.send(JSON.stringify(message));
    setTimeout(() => reject(new Error("timeout")), 15000);
  }).finally(() => waitingTickets.delete(id));
}

// ---- receiving -------------------------------------------------------------------

function card(from) {
  $("empty").hidden = true;
  const li = document.createElement("li");
  li.className = "card";
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = `${from} · ${new Date().toLocaleTimeString(ja ? "ja-JP" : undefined, { hour: "2-digit", minute: "2-digit" })}`;
  li.append(meta);
  $("items").prepend(li);
  return li;
}

function addText(text, from) {
  const li = card(from);
  const p = document.createElement("p");
  p.className = "text";
  p.textContent = text;
  const b = document.createElement("button");
  b.className = "btn";
  b.textContent = T.copy;
  b.onclick = async () => {
    await navigator.clipboard.writeText(text);
    b.textContent = T.copied;
    setTimeout(() => (b.textContent = T.copy), 1500);
  };
  li.append(p, b);
}

async function receiveFile(msg) {
  const metaPlain = c.open(secret, msg.meta);
  if (!metaPlain) return;
  let meta;
  try {
    meta = JSON.parse(new TextDecoder().decode(metaPlain));
  } catch {
    return;
  }
  const name = String(meta.name || "file").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
  const li = card(T.fromPhone(meta.deviceName || peer.name));
  const label = document.createElement("p");
  label.className = "text";
  label.textContent = `${name} · ${T.sending}`;
  li.append(label);
  try {
    const ticket = await ticketFor(msg.id, { t: "file_get", id: msg.id });
    const r = await fetch(`${RELAY_HTTP}/v1/file/${secret.pairId}/${msg.id}`, { headers: { "x-airboard-ticket": ticket } });
    if (!r.ok) throw new Error(`download ${r.status}`);
    const plain = c.openFile(secret, new Uint8Array(await r.arrayBuffer()));
    if (!plain) throw new Error("not this pair's file");
    if (meta.sha256 && (await c.sha256Hex(plain)) !== String(meta.sha256).toLowerCase()) throw new Error("changed on the way");
    ws.send(JSON.stringify({ t: "file_done", id: msg.id }));
    const type = /\.(png|jpe?g|gif|webp|heic)$/i.test(name) ? `image/${name.split(".").pop().toLowerCase().replace("jpg", "jpeg")}` : /\.pdf$/i.test(name) ? "application/pdf" : "application/octet-stream";
    const url = URL.createObjectURL(new Blob([plain], { type }));
    label.textContent = `${name} · ${sizeText(plain.length)}`;
    if (type.startsWith("image/") && !/heic/i.test(type)) {
      const img = document.createElement("img");
      img.src = url;
      img.alt = name;
      li.append(img);
    }
    const a = document.createElement("a");
    a.className = "btn";
    a.href = url;
    a.download = name;
    a.textContent = T.save;
    li.append(a);
  } catch {
    label.textContent = `${name} · ${T.failed}`;
  }
}

function sizeText(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---- sending ----------------------------------------------------------------------

function randomHex(n) {
  return c.hex(crypto.getRandomValues(new Uint8Array(n)));
}

async function sendText() {
  const text = $("input").value;
  if (!text.trim() || ws?.readyState !== 1) return;
  const payload = { type: "text", text, clipId: randomHex(8), deviceName: browserName() };
  ws.send(JSON.stringify({ t: "box", b: c.seal(secret, new TextEncoder().encode(JSON.stringify({ type: "clip_item", payload }))) }));
  addText(text, T.fromHere);
  $("input").value = "";
}

async function sendFile(file) {
  const li = card(T.fromHere);
  const label = document.createElement("p");
  label.className = "text";
  label.textContent = `${file.name} · ${T.sending}`;
  li.append(label);
  if (file.size > FREE_FILE_BYTES && !proPass) {
    label.textContent = `${file.name} · ${T.tooBig}`;
    return;
  }
  try {
    const plain = new Uint8Array(await file.arrayBuffer());
    const sealed = c.sealFile(secret, plain);
    const id = randomHex(16);
    const meta = { v: 1, name: file.name, size: plain.length, sha256: await c.sha256Hex(plain), deviceName: browserName() };
    const held = new Promise((resolve, reject) => heldWaiters.set(id, { resolve, reject }));
    const ticket = await ticketFor(id, { t: "file_offer", id, size: sealed.length, meta: c.seal(secret, new TextEncoder().encode(JSON.stringify(meta))) });
    const r = await fetch(`${RELAY_HTTP}/v1/file/${secret.pairId}/${id}`, {
      method: "PUT",
      headers: { "x-airboard-ticket": ticket, "content-type": "application/octet-stream" },
      body: sealed,
    });
    if (r.status !== 204) throw new Error(`upload ${r.status}`);
    await Promise.race([held, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 30000))]);
    label.textContent = `${file.name} · ${T.sent}`;
  } catch (e) {
    label.textContent = `${file.name} · ${e.message === "too_big" ? T.tooBig : e.message === "away" ? T.away : T.failed}`;
  }
}

// ---- start ----------------------------------------------------------------------

function texts() {
  document.documentElement.lang = ja ? "ja" : "en";
  document.title = `AirBoard | ${T.title}`;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
  $("input").placeholder = T.placeholder;
  $("pcAppLink").href = T.pcAppHref;
}

async function main() {
  texts();
  if (location.hash.startsWith("#1.") && /Android|iPhone|iPad/.test(navigator.userAgent)) {
    // A phone's camera opened the QR code's link: AirBoard is not installed.
    show("onPhone");
    return;
  }
  if (!(await supported())) {
    show("unsupported");
    return;
  }
  history.replaceState(null, "", location.pathname + location.search); // drop any code from the address bar
  $("send").onclick = sendText;
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) sendText();
  });
  $("files").onchange = () => {
    for (const f of $("files").files) sendFile(f);
    $("files").value = "";
  };
  const drop = $("live");
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("dragging");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("dragging"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("dragging");
    for (const f of e.dataTransfer.files) sendFile(f);
  });
  $("forget").onclick = () => {
    if (!confirm(T.forgetAsk)) return;
    keep(null);
    stopped = true;
    ws?.close();
    location.reload();
  };
  document.addEventListener("visibilitychange", () => {
    // Only when no socket is open or opening (CONNECTING = 0, OPEN = 1).
    if (document.visibilityState === "visible" && secret && !(ws && ws.readyState < 2) && !stopped) {
      retryMs = 2000;
      connect();
    }
  });
  const saved = load();
  if (saved?.me && saved?.peer) {
    me = await c.importIdentity(saved.me);
    peer = saved.peer;
    proPass = saved.proPass ?? null;
    await startLive();
  } else {
    await startPairing();
  }
}

main();
