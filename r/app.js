// web/receive/app.js — AirBoard in a browser (docs/AIRBOARD_WEB_RECEIVE_DESIGN.md).
//
// 1. The page makes its keys and a secret, and shows them as a QR code.
// 2. The phone's AirBoard reads it, and both meet in a hand-over room on the
//    relay; the phone sends its public keys with a MAC from the secret.
// 3. The page joins the pair's room like any device: what passes is sealed
//    end to end (crypto.js); the relay cannot read it.
//
// 12/8 (owner's choice: all four): the page looks like the PC app (a side bar
// with the phones, the board with the history), keeps its history in this
// browser when "この PC を覚える" is on, puts a received text on the PC's
// clipboard when it may, and pairs with several phones: one identity for the
// page, one pair (its own id, secret, pass and socket) per phone.
import * as c from "./crypto.js";
import { qrSvg } from "./qr.js";

const params = new URLSearchParams(location.search);
const RELAY = (params.get("relay") || "wss://airboard-relay.airboard-relay.workers.dev").replace(/\/+$/, "");
const RELAY_HTTP = RELAY.replace(/^ws/, "http");
const STORE_KEY = "airboard-web-v1";
const DB_NAME = "airboard-web";
const ja = (navigator.language || "ja").toLowerCase().startsWith("ja");
const FREE_FILE_BYTES = 25 * 1024 * 1024;
// What the history keeps in this browser (only when "この PC を覚える").
const KEEP_ITEMS = 200;
const KEEP_BYTES = 50 * 1024 * 1024;
const KEEP_FILE_BYTES = 25 * 1024 * 1024;

const T = ja
  ? {
      title: "ブラウザで受け取る",
      noInstall: "この PC には何も入れずに使えます。",
      lead: "スマホの AirBoard で、この QR コードを読んでください。",
      addTitle: "スマホを追加",
      addLead: "追加するスマホの AirBoard で、この QR コードを読んでください。今つながっているスマホは、そのままです。",
      how: "AirBoard の「共有」タブで「PC のブラウザとつなぐ」を押す（ないときは、いちばん上の行（右端に ▼）→「QRを読み込む」）",
      oldApp: "「QRの形式が不正です」と出たら、AirBoard を最新の版に更新してください。",
      waiting: "スマホを待っています…",
      remember: "この PC を覚える（次から QR なしでつながる・履歴を残す）",
      cancel: "やめる",
      unsupported: "このブラウザでは使えません。Chrome・Edge・Safari・Firefox を新しくしてください。",
      onPhone: "これは PC のブラウザで開くページです。",
      onPhone1: "① スマホに AirBoard を入れる（無料）",
      onPhone2: "② AirBoard の「共有」タブで「PC のブラウザとつなぐ」を押して（ないときは、いちばん上の行（右端に ▼）→「QRを読み込む」）、PC の画面の QR コードをもう一度読む",
      free: "無料",
      phones: "スマホ",
      addPhone: "スマホを追加",
      noPhone: "つながっているスマホはありません",
      connecting: "つないでいます…",
      ready: (n) => `${n} とつながっています`,
      readyMany: (k) => `${k} 台のスマホとつながっています`,
      phoneAway: (n) => `${n} の AirBoard が閉じています。スマホで AirBoard を開いてください。`,
      subOnline: "接続中",
      subClosed: "AirBoard が閉じています",
      subAway: "別のネット",
      subConnecting: "つないでいます…",
      subStopped: "別のタブで使用中",
      away: "スマホと PC が別のネットにあります。同じ Wi‑Fi のときは無料です。外からは AirBoard Pro で使えます（スマホの AirBoard の設定 →「AirBoard Pro」）。",
      awayHelp: "同じ Wi‑Fi なのにこう出るとき：スマホの Wi‑Fi が切れてモバイル回線になっていないか確かめてください。",
      placeholder: "ここに貼り付け（Ctrl+V）て、スマホへ送る",
      send: "スマホへ送る",
      file: "ファイルを選ぶ",
      drop: "ここにファイルを落としてもスマホへ送れます",
      received: "履歴",
      filterAll: "すべて",
      filterText: "テキスト",
      filterFile: "ファイル",
      clearHistory: "履歴を消す",
      clearAsk: "このブラウザに残した履歴を消しますか？",
      empty: "スマホでコピーした文字や、送った写真・ファイルがここに出ます。",
      copy: "コピー",
      copied: "コピーしました",
      copiedAuto: "PC にコピー済み",
      save: "保存",
      sent: "送りました",
      sending: "送っています…",
      receiving: "受け取っています…",
      notKept: "このブラウザには残していません",
      tooBig: "25 MB より大きいファイルは、PC に AirBoard を入れると送れます。",
      pcApp: "PC に AirBoard を入れると、25 MB を超えるファイルも送れて、このページを開いていなくてもコピーがそのまま PC に入ります。",
      pcAppLink: "PC 版について",
      pcAppHref: "/airboard/",
      failed: "送れませんでした。もう一度試してください。",
      noTarget: "つながっているスマホがありません。スマホで AirBoard を開いてください。",
      forget: "この PC を忘れる",
      forgetAsk: "この PC とのつながりを消しますか？ つないだスマホと、このブラウザに残した履歴がすべて消えます。次は QR コードを読み直します。",
      forgetPhone: (n) => `${n} を忘れる`,
      forgetPhoneAsk: (n) => `${n} とのつながりを消しますか？ 次は QR コードを読み直します。`,
      clipAuto: "受け取った文字を PC のクリップボードに入れる（このページを前に出しているとき）",
      replaced: "別のタブで開かれました。このタブは止まっています。",
      fromPhone: (n) => `${n} から`,
      fromHere: "この PC から",
      toPhones: (k) => `スマホ ${k} 台へ`,
      privacyKept: "中身はスマホとこのブラウザの間で暗号化され、中継サーバーは読めません。「この PC を覚える」にしているので、受け取ったもの・送ったもの（新しい 200 件まで）をこのブラウザの中に残します。消すときは「履歴を消す」か「この PC を忘れる」を押してください。",
      privacy: "中身はスマホとこのブラウザの間で暗号化され、中継サーバーは読めません。ページを閉じると、受け取ったものはこのブラウザから消えます。残したいものは「保存」か「コピー」をしてください。",
    }
  : {
      title: "Use AirBoard in your browser (no install)",
      noInstall: "No install needed on this PC.",
      lead: "Scan this QR code with AirBoard on your phone.",
      addTitle: "Add a phone",
      addLead: "Scan this QR code with AirBoard on the phone you're adding. Phones already connected stay connected.",
      how: "In AirBoard's Share tab, tap “Connect a PC browser” (if it isn't there: the top row (▼ at its right) → Scan QR)",
      oldApp: "If AirBoard says “Invalid QR format”, update it to the latest version.",
      waiting: "Waiting for your phone…",
      remember: "Remember this PC (no QR next time, keep the history)",
      cancel: "Cancel",
      unsupported: "This browser can't run it. Please update Chrome, Edge, Safari or Firefox.",
      onPhone: "This page is for the browser on your PC.",
      onPhone1: "1. Install AirBoard on your phone (free)",
      onPhone2: "2. In AirBoard's Share tab, tap “Connect a PC browser” (if it isn't there: the top row (▼ at its right) → Scan QR), and scan the code on your PC's screen again",
      free: "Free",
      phones: "Phones",
      addPhone: "Add a phone",
      noPhone: "No phone connected",
      connecting: "Connecting…",
      ready: (n) => `Connected to ${n}`,
      readyMany: (k) => `Connected to ${k} phones`,
      phoneAway: (n) => `AirBoard on ${n} is closed. Open AirBoard on your phone.`,
      subOnline: "Connected",
      subClosed: "AirBoard is closed",
      subAway: "Another network",
      subConnecting: "Connecting…",
      subStopped: "In use in another tab",
      away: "Your phone and this PC are on different networks. It's free on the same Wi‑Fi; from elsewhere, use AirBoard Pro (in AirBoard on your phone: Settings → AirBoard Pro).",
      awayHelp: "On the same Wi‑Fi but still seeing this? Check that your phone hasn't dropped to mobile data.",
      placeholder: "Paste here (Ctrl+V) to send to your phone",
      send: "Send to phone",
      file: "Choose files",
      drop: "Or drop files here to send them to your phone",
      received: "History",
      filterAll: "All",
      filterText: "Text",
      filterFile: "Files",
      clearHistory: "Clear history",
      clearAsk: "Clear the history kept in this browser?",
      empty: "Text you copy on your phone, and photos and files you send, show up here.",
      copy: "Copy",
      copied: "Copied",
      copiedAuto: "Copied to this PC",
      save: "Save",
      sent: "Sent",
      sending: "Sending…",
      receiving: "Receiving…",
      notKept: "Not kept in this browser",
      tooBig: "Files over 25 MB need AirBoard installed on the PC.",
      pcApp: "With AirBoard installed on the PC, you can send files over 25 MB, and copies go straight onto the PC without this page open.",
      pcAppLink: "About the PC app",
      pcAppHref: "/en/airboard/",
      failed: "Couldn't send. Please try again.",
      noTarget: "No phone is connected. Open AirBoard on your phone.",
      forget: "Forget this PC",
      forgetAsk: "Remove this PC's connections? Every phone and the history kept in this browser are removed. You'll scan the QR code again next time.",
      forgetPhone: (n) => `Forget ${n}`,
      forgetPhoneAsk: (n) => `Remove the connection with ${n}? You'll scan the QR code again next time.`,
      clipAuto: "Put received text on this PC's clipboard (while this page is in front)",
      replaced: "Opened in another tab. This tab has stopped.",
      fromPhone: (n) => `From ${n}`,
      fromHere: "From this PC",
      toPhones: (k) => `to ${k} phones`,
      privacyKept: "Everything is encrypted between your phones and this browser; the relay can't read it. As “Remember this PC” is on, what you receive and send (the newest 200 items) is kept in this browser. To remove it, use “Clear history” or “Forget this PC”.",
      privacy: "Everything is encrypted between your phone and this browser; the relay can't read it. Closing the page clears what you received from this browser, so save or copy what you want to keep.",
    };

const ICON = {
  clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4.5V3.8c0-.4.3-.8.8-.8h4.4c.5 0 .8.4.8.8v.7c0 .5-.3.8-.8.8H9.8c-.5 0-.8-.3-.8-.8z"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12l16-8-6 16-2.5-6.5z"/></svg>',
  attach: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>',
};

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => ($(id).hidden = !on);

function browserName() {
  const ua = navigator.userAgent;
  const b = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? (ja ? `${b}（${os}）` : `${b} (${os})`) : b;
}

// ---- what this browser keeps ----------------------------------------------------
//
// localStorage: the page's keys, the phones and settings ({v: 2, me, phones,
// clipAuto}); the 12/2 shape {me, peer, proPass} (one phone) is read as a list
// of one. IndexedDB: the history, only while remembered.

function loadSaved() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
  } catch {
    return null;
  }
  if (!raw || !raw.me) return null;
  if (raw.v === 2) return { me: raw.me, phones: Array.isArray(raw.phones) ? raw.phones : [], clipAuto: raw.clipAuto !== false };
  if (raw.peer) return { me: raw.me, phones: [{ peer: raw.peer, proPass: raw.proPass ?? null }], clipAuto: true };
  return null;
}

function writeSaved(value) {
  try {
    if (value) localStorage.setItem(STORE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    /* private window: works for this visit only */
  }
}

let db = null;
function openDb() {
  if (db) return Promise.resolve(db);
  return new Promise((resolve) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch {
      return resolve(null);
    }
    req.onupgradeneeded = () => req.result.createObjectStore("items", { keyPath: "id" });
    req.onsuccess = () => resolve((db = req.result));
    req.onerror = () => resolve(null);
  });
}

function idb(mode, fn) {
  return openDb().then(
    (d) =>
      d &&
      new Promise((resolve) => {
        const tx = d.transaction("items", mode);
        const out = fn(tx.objectStore("items"));
        tx.oncomplete = () => resolve(out?.result ?? null);
        tx.onerror = tx.onabort = () => resolve(null);
      }),
  );
}

async function keepItem(rec) {
  if (!remembered) return;
  // Only the data: the row's elements stay on the page.
  const { id, kind, at, from, text, name, size, blob, note } = rec;
  await idb("readwrite", (s) => s.put({ id, kind, at, from, text, name, size, blob: blob || null, note }));
  // The newest 200 items and 50 MB of files.
  const all = (await idb("readonly", (s) => s.getAll())) || [];
  all.sort((a, b) => b.at - a.at);
  let bytes = 0;
  const drop = [];
  all.forEach((r, i) => {
    bytes += r.blob ? r.blob.size : 0;
    if (i >= KEEP_ITEMS || bytes > KEEP_BYTES) drop.push(r.id);
  });
  if (drop.length) await idb("readwrite", (s) => drop.forEach((id) => s.delete(id)));
}

const clearKept = () => idb("readwrite", (s) => s.clear());

// ---- state ------------------------------------------------------------------

let me = null; // this browser's identity, the same for every phone
let meSaved = null; // its exported form
let remembered = false;
let clipAuto = false;
const pairs = new Map(); // pairId -> pair
let replacedAll = false;

function newPair(peer, proPass) {
  return {
    peer, // { sign, agree, name, deviceId }
    proPass, // a pass the phone shared (Pro), if any
    secret: null, // { pairId, key }
    ws: null,
    connecting: false, // 12/6: one socket at a time, per pair
    stopped: false,
    retryMs: 2000,
    retryTimer: null,
    pingTimer: null,
    online: false,
    away: false,
    replaced: false,
    waitingTickets: new Map(),
    heldWaiters: new Map(),
  };
}

async function save() {
  if (!remembered) return;
  if (!meSaved) meSaved = await c.exportIdentity(me);
  writeSaved({ v: 2, me: meSaved, phones: [...pairs.values()].map((p) => ({ peer: p.peer, proPass: p.proPass })), clipAuto });
}

// ---- 1. the QR code (the first phone, or one more) -------------------------------

let handover = null; // the open hand-over: { hs, done }

async function startPairing(adding) {
  stopPairing();
  if (!me) me = await c.newIdentity();
  const pair = $("pair");
  pair.classList.toggle("modal", adding);
  show("pair");
  show("solo", !adding && pairs.size === 0);
  if (!adding) show("app", false);
  $("pairTitle").textContent = adding ? T.addTitle : T.title;
  $("pairLead").textContent = adding ? T.addLead : T.lead;
  show("pairNoInstall", !adding);
  show("rememberRow", !remembered);
  const qrSecret = crypto.getRandomValues(new Uint8Array(16));
  const link = c.qrLink(location.origin + location.pathname, qrSecret, me);
  $("qr").innerHTML = qrSvg(link);
  $("qr").dataset.link = link; // for tests: what the code says
  const room = await c.handoverRoom(qrSecret);
  const name = browserName();
  const hs = new WebSocket(`${RELAY}/v1/web/${room}`, ["airboard-v1"]);
  const mine = { hs, done: false };
  handover = mine;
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
    mine.done = true;
    setTimeout(() => hs.close(), 500);
    if (!remembered && $("remember").checked) {
      remembered = true;
      clipAuto = true;
    }
    const peer = { sign: b.sign, agree: b.agree, name: String(b.name || "Phone").slice(0, 60), deviceId: String(b.deviceId || "") };
    // The same phone again (read the code twice, or re-paired): replace it.
    for (const [id, p] of pairs) if (p.peer.sign === peer.sign) dropPair(id);
    handover = null;
    show("pair", false);
    await addPair(peer, null);
    await save();
    enterApp();
  };
  hs.onclose = () => {
    if (handover === mine && !mine.done) setTimeout(() => handover === mine && startPairing(adding), 3000); // the room went away: a fresh code
  };
}

function stopPairing() {
  const h = handover;
  handover = null;
  if (h && !h.done) h.hs.close();
}

// ---- 2. the pairs' rooms ------------------------------------------------------------

async function addPair(peer, proPass) {
  const p = newPair(peer, proPass);
  p.secret = await c.pairSecret(me, c.unb64(peer.sign), c.unb64(peer.agree));
  pairs.set(p.secret.pairId, p);
  render();
  connect(p);
  return p;
}

function dropPair(id) {
  const p = pairs.get(id);
  if (!p) return;
  p.stopped = true;
  clearTimeout(p.retryTimer);
  clearInterval(p.pingTimer);
  if (p.ws) {
    p.ws.onclose = null;
    p.ws.onmessage = null;
    try {
      p.ws.close();
    } catch {
      /* already closed */
    }
  }
  pairs.delete(id);
}

async function freePass(p) {
  const key = c.b64(me.signPub);
  const ts = Date.now();
  const sig = c.b64(await c.sign(me, c.freePassMessage(key, p.peer.sign, ts)));
  const r = await fetch(`${RELAY_HTTP}/v1/freepass`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, peer: p.peer.sign, ts, sig }),
  });
  if (!r.ok) throw new Error(`freepass ${r.status}`);
  return (await r.json()).pass;
}

// 12/6: only one socket at a time for a pair. Opening the page could fire
// "visibilitychange" while the first socket was still connecting; a second
// connect() then replaced the socket, and the first one's "hello" was
// answered on the new, still-connecting one ("Still in CONNECTING state").
async function connect(p) {
  clearTimeout(p.retryTimer);
  if (p.stopped || p.connecting) return;
  p.connecting = true;
  render();
  let pass;
  try {
    pass = p.proPass && p.proPass.exp > Date.now() + 60000 ? p.proPass.pass : await freePass(p);
  } catch {
    p.connecting = false;
    return retry(p);
  }
  p.connecting = false;
  if (p.stopped) return;
  if (p.ws && p.ws.readyState < 2) {
    p.ws.onclose = null;
    p.ws.onmessage = null;
    p.ws.close();
  }
  const sock = new WebSocket(`${RELAY}/v1/pair/${p.secret.pairId}`, ["airboard-v1", `airboard-pass.${pass}`]);
  p.ws = sock;
  sock.onmessage = (e) => {
    if (sock === p.ws) onMessage(p, JSON.parse(e.data));
  };
  sock.onclose = (e) => {
    if (sock !== p.ws) return;
    clearInterval(p.pingTimer);
    p.online = false;
    if (e.code === 4000) {
      p.stopped = true;
      p.replaced = true;
      render();
      return;
    }
    retry(p);
  };
}

function retry(p) {
  if (p.stopped) return;
  render();
  p.retryTimer = setTimeout(() => connect(p), p.retryMs + Math.random() * 1000);
  p.retryMs = Math.min(p.retryMs * 2, 60000);
}

function setPeer(p, online, sameNet) {
  p.online = !!online;
  // 12/5: the phone may prove the home network a moment after joining (its
  // other way out, IPv4 or IPv6); the "another network" notice then goes.
  if (online && (sameNet || p.proPass)) p.away = false;
  render();
}

async function onMessage(p, msg) {
  switch (msg.t) {
    case "hello": {
      const sig = c.b64(await c.sign(me, c.relayAuthMessage(p.secret.pairId, msg.nonce)));
      p.ws.send(JSON.stringify({ t: "auth", keys: [c.b64(me.signPub), p.peer.sign], sig }));
      break;
    }
    case "ready":
      p.retryMs = 2000;
      setPeer(p, msg.peer, msg.sameNet);
      clearInterval(p.pingTimer);
      p.pingTimer = setInterval(() => p.ws?.readyState === 1 && p.ws.send('{"t":"ping"}'), 4 * 60 * 1000);
      break;
    case "peer":
      setPeer(p, msg.online, msg.sameNet);
      break;
    case "box": {
      const plain = c.open(p.secret, msg.b);
      if (!plain) return;
      let m;
      try {
        m = JSON.parse(new TextDecoder().decode(plain));
      } catch {
        return;
      }
      if (m.type === "clip_item" && m.payload && (m.payload.type ?? "text") === "text" && m.payload.text) {
        receiveText(String(m.payload.text), T.fromPhone(m.payload.deviceName || p.peer.name));
      } else if (m.type === "remote_pass" && m.payload && m.payload.pass && m.payload.pair === p.secret.pairId) {
        // The phone has Pro: its pass lets this pair use the relay from anywhere.
        p.proPass = { pass: String(m.payload.pass), exp: Number(m.payload.exp) || Date.now() + 86400000 };
        p.away = false;
        await save();
        render();
      }
      break;
    }
    case "refused":
      p.away = true;
      render();
      break;
    case "file":
      receiveFile(p, msg);
      break;
    case "file_ticket":
      p.waitingTickets.get(msg.id)?.resolve(msg.ticket);
      break;
    case "file_refused":
      p.waitingTickets.get(msg.id)?.reject(new Error(msg.reason));
      p.heldWaiters.get(msg.id)?.reject(new Error(msg.reason));
      if (msg.reason === "away") {
        p.away = true;
        render();
      }
      break;
    case "file_held":
      p.heldWaiters.get(msg.id)?.resolve();
      break;
  }
}

function ticketFor(p, id, message) {
  return new Promise((resolve, reject) => {
    p.waitingTickets.set(id, { resolve, reject });
    p.ws.send(JSON.stringify(message));
    setTimeout(() => reject(new Error("timeout")), 15000);
  }).finally(() => p.waitingTickets.delete(id));
}

// ---- the side bar --------------------------------------------------------------------

function pairState(p) {
  if (p.replaced) return ["err", T.subStopped];
  if (p.online && p.away) return ["warn", T.subAway];
  if (p.online) return ["ok", T.subOnline];
  if (p.ws?.readyState === 1) return ["warn", T.subClosed];
  return ["busy", T.subConnecting];
}

function render() {
  if (!$("app") || $("app").hidden) return;
  const list = [...pairs.values()];
  // The phones.
  const ul = $("peers");
  ul.textContent = "";
  for (const p of list) {
    const [kind, sub] = pairState(p);
    const li = document.createElement("li");
    li.dataset.kind = kind;
    li.innerHTML = `<span class="ph">${ICON.phone}</span><div class="who"><b></b><span><i class="dot" data-kind="${kind}"></i><em></em></span></div>`;
    li.querySelector("b").textContent = p.peer.name;
    li.querySelector("em").textContent = sub;
    li.querySelector("em").style.fontStyle = "normal";
    const x = document.createElement("button");
    x.className = "icon-btn";
    x.type = "button";
    x.title = x.ariaLabel = T.forgetPhone(p.peer.name);
    x.innerHTML = ICON.close;
    x.onclick = () => forgetPhone(p);
    li.append(x);
    ul.append(li);
  }
  // The line under the logo.
  const online = list.filter((p) => p.online);
  let kind = "";
  let text = T.noPhone;
  if (replacedAll || (list.length && list.every((p) => p.replaced))) [kind, text] = ["err", T.replaced];
  else if (online.length > 1) [kind, text] = [online.some((p) => p.away) ? "warn" : "ok", T.readyMany(online.length)];
  else if (online.length === 1) [kind, text] = [online[0].away ? "warn" : "ok", T.ready(online[0].peer.name)];
  else if (list.length === 1 && list[0].ws?.readyState === 1) [kind, text] = ["warn", T.phoneAway(list[0].peer.name)];
  else if (list.length) [kind, text] = ["busy", T.connecting];
  $("state").dataset.kind = kind;
  $("status").textContent = text;
  // Another network, or another tab.
  const away = list.some((p) => p.away);
  const replaced = list.some((p) => p.replaced);
  show("notice", away || replaced);
  $("noticeText").textContent = replaced ? T.replaced : T.away;
  show("awayHelp", away && !replaced);
  // Settings.
  $("clipAuto").checked = clipAuto;
  show("clearHistory", remembered && $("items").children.length > 0);
  $("privacy").textContent = remembered ? T.privacyKept : T.privacy;
}

function enterApp() {
  show("solo", false);
  show("pair", false);
  show("app");
  render();
}

async function forgetPhone(p) {
  if (!confirm(T.forgetPhoneAsk(p.peer.name))) return;
  dropPair(p.secret.pairId);
  await save();
  if (pairs.size === 0) startPairing(false);
  else render();
}

// ---- the history -------------------------------------------------------------------

function timeText(at) {
  const d = new Date(at);
  const hm = d.toLocaleTimeString(ja ? "ja-JP" : undefined, { hour: "2-digit", minute: "2-digit" });
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return hm;
  return `${d.toLocaleDateString(ja ? "ja-JP" : undefined, { month: "numeric", day: "numeric" })} ${hm}`;
}

function imageType(name) {
  return /\.(png|jpe?g|gif|webp)$/i.test(name) ? `image/${name.split(".").pop().toLowerCase().replace("jpg", "jpeg")}` : /\.heic$/i.test(name) ? "image/heic" : /\.pdf$/i.test(name) ? "application/pdf" : "application/octet-stream";
}

function sizeText(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function copyButton(text, after) {
  const b = document.createElement("button");
  b.className = "btn tonal small";
  b.type = "button";
  b.textContent = T.copy;
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = T.copied;
      setTimeout(() => (b.textContent = T.copy), 1500);
      after?.();
    } catch {
      /* nothing to say: the text is on the page */
    }
  };
  return b;
}

/** One history row: {id, kind: "text"|"file", at, from, text | name, size, blob, note}. */
function row(rec) {
  $("empty").hidden = true;
  const li = document.createElement("li");
  li.className = "item";
  li.dataset.kind = rec.kind;
  const ic = document.createElement("span");
  ic.className = "ic";
  const body = document.createElement("div");
  body.className = "body";
  const acts = document.createElement("div");
  acts.className = "acts";
  const meta = document.createElement("p");
  meta.className = "meta";
  if (rec.kind === "text") {
    ic.innerHTML = ICON.clip;
    const p = document.createElement("p");
    p.className = "text";
    p.textContent = rec.text;
    body.append(p);
    acts.append(copyButton(rec.text));
  } else {
    ic.innerHTML = ICON.file;
    const p = document.createElement("p");
    p.className = "text";
    body.append(p);
    rec.label = p;
  }
  body.append(meta);
  li.append(ic, body, acts);
  rec.li = li;
  rec.meta = meta;
  rec.acts = acts;
  rec.ic = ic;
  paint(rec);
  $("items").prepend(li);
  render();
  return rec;
}

/** Brings a row up to date with its record (a file arriving, a copy made). */
function paint(rec) {
  rec.meta.textContent = [rec.from, timeText(rec.at), rec.note].filter(Boolean).join(" · ");
  if (rec.kind !== "file") return;
  rec.label.textContent = rec.size ? `${rec.name} · ${sizeText(rec.size)}` : rec.name;
  if (rec.blob && !rec.url) {
    rec.url = URL.createObjectURL(rec.blob);
    const type = rec.blob.type || imageType(rec.name);
    if (type.startsWith("image/") && !/heic/i.test(type)) {
      const thumb = document.createElement("img");
      thumb.src = rec.url;
      thumb.alt = "";
      rec.ic.textContent = "";
      rec.ic.append(thumb);
      const big = document.createElement("img");
      big.className = "preview";
      big.src = rec.url;
      big.alt = rec.name;
      rec.label.after(big);
    }
    const a = document.createElement("a");
    a.className = "btn tonal small";
    a.href = rec.url;
    a.download = rec.name;
    a.textContent = T.save;
    rec.acts.append(a);
  }
}

function newRec(fields) {
  return { id: `${Date.now().toString(36)}-${c.hex(crypto.getRandomValues(new Uint8Array(4)))}`, at: Date.now(), ...fields };
}

async function receiveText(text, from) {
  const rec = row(newRec({ kind: "text", text, from }));
  // 12/8: straight onto the clipboard when the browser lets the page (it
  // must be in front; Safari also wants a click, so it may say no: then the
  // row's "コピー" is there, and nothing more is said).
  if (clipAuto && document.visibilityState === "visible" && document.hasFocus()) {
    try {
      await navigator.clipboard.writeText(text);
      rec.note = T.copiedAuto;
      paint(rec);
    } catch {
      /* refused: the copy button stays */
    }
  }
  await keepItem(rec);
}

async function receiveFile(p, msg) {
  const metaPlain = c.open(p.secret, msg.meta);
  if (!metaPlain) return;
  let meta;
  try {
    meta = JSON.parse(new TextDecoder().decode(metaPlain));
  } catch {
    return;
  }
  const name = String(meta.name || "file").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
  const rec = row(newRec({ kind: "file", name, from: T.fromPhone(meta.deviceName || p.peer.name), note: T.receiving }));
  try {
    const ticket = await ticketFor(p, msg.id, { t: "file_get", id: msg.id });
    const r = await fetch(`${RELAY_HTTP}/v1/file/${p.secret.pairId}/${msg.id}`, { headers: { "x-airboard-ticket": ticket } });
    if (!r.ok) throw new Error(`download ${r.status}`);
    const plain = c.openFile(p.secret, new Uint8Array(await r.arrayBuffer()));
    if (!plain) throw new Error("not this pair's file");
    if (meta.sha256 && (await c.sha256Hex(plain)) !== String(meta.sha256).toLowerCase()) throw new Error("changed on the way");
    p.ws.send(JSON.stringify({ t: "file_done", id: msg.id }));
    rec.blob = new Blob([plain], { type: imageType(name) });
    rec.size = plain.length;
    rec.note = "";
    paint(rec);
    await keepFileRec(rec);
  } catch {
    rec.note = T.failed;
    paint(rec);
  }
}

async function keepFileRec(rec) {
  if (rec.blob && rec.blob.size > KEEP_FILE_BYTES) {
    await keepItem({ ...rec, blob: null, note: T.notKept });
    return;
  }
  await keepItem(rec);
}

async function showKept() {
  const all = (await idb("readonly", (s) => s.getAll())) || [];
  all.sort((a, b) => a.at - b.at);
  for (const r of all) row({ ...r, url: null });
}

// ---- sending ----------------------------------------------------------------------

function randomHex(n) {
  return c.hex(crypto.getRandomValues(new Uint8Array(n)));
}

const targets = () => [...pairs.values()].filter((p) => p.ws?.readyState === 1 && p.online);

async function sendText() {
  const text = $("input").value;
  if (!text.trim()) return;
  const to = targets();
  if (!to.length) {
    $("status").textContent = T.noTarget;
    $("state").dataset.kind = "warn";
    return;
  }
  for (const p of to) {
    const payload = { type: "text", text, clipId: randomHex(8), deviceName: browserName() };
    p.ws.send(JSON.stringify({ t: "box", b: c.seal(p.secret, new TextEncoder().encode(JSON.stringify({ type: "clip_item", payload }))) }));
  }
  const rec = row(newRec({ kind: "text", text, from: T.fromHere, note: to.length > 1 ? T.toPhones(to.length) : "" }));
  $("input").value = "";
  await keepItem(rec);
}

async function sendFileTo(p, file, plain) {
  if (file.size > FREE_FILE_BYTES && !p.proPass) throw new Error("too_big");
  const sealed = c.sealFile(p.secret, plain);
  const id = randomHex(16);
  const meta = { v: 1, name: file.name, size: plain.length, sha256: await c.sha256Hex(plain), deviceName: browserName() };
  const held = new Promise((resolve, reject) => p.heldWaiters.set(id, { resolve, reject }));
  try {
    const ticket = await ticketFor(p, id, { t: "file_offer", id, size: sealed.length, meta: c.seal(p.secret, new TextEncoder().encode(JSON.stringify(meta))) });
    const r = await fetch(`${RELAY_HTTP}/v1/file/${p.secret.pairId}/${id}`, {
      method: "PUT",
      headers: { "x-airboard-ticket": ticket, "content-type": "application/octet-stream" },
      body: sealed,
    });
    if (r.status !== 204) throw new Error(`upload ${r.status}`);
    await Promise.race([held, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 30000))]);
  } finally {
    p.heldWaiters.delete(id);
  }
}

async function sendFile(file) {
  const rec = row(newRec({ kind: "file", name: file.name, size: file.size, from: T.fromHere, note: T.sending }));
  const to = targets();
  if (!to.length) {
    rec.note = T.noTarget;
    paint(rec);
    return;
  }
  const plain = new Uint8Array(await file.arrayBuffer());
  const errors = [];
  for (const p of to) {
    try {
      await sendFileTo(p, file, plain);
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (errors.length === to.length) {
    rec.note = errors[0] === "too_big" ? T.tooBig : errors[0] === "away" ? T.away : T.failed;
    paint(rec);
    return;
  }
  rec.blob = file.slice(0, file.size, file.type || imageType(file.name));
  rec.note = to.length > 1 ? `${T.sent} · ${T.toPhones(to.length - errors.length)}` : T.sent;
  paint(rec);
  await keepFileRec(rec);
}

// ---- start ----------------------------------------------------------------------

function texts() {
  document.documentElement.lang = ja ? "ja" : "en";
  document.title = `AirBoard | ${T.title}`;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = T[el.dataset.t];
  $("input").placeholder = T.placeholder;
  $("pcAppLink").href = T.pcAppHref;
  for (const id of ["brandLink"]) $(id).href = T.pcAppHref;
  $("send").innerHTML = `${ICON.send}<span></span>`;
  $("send").querySelector("span").textContent = T.send;
  $("fileBtn").innerHTML = `${ICON.attach}<span></span>`;
  $("fileBtn").querySelector("span").textContent = T.file;
  $("add").innerHTML = ICON.plus;
  $("add").title = $("add").ariaLabel = T.addPhone;
  if (matchMedia("(prefers-color-scheme: dark)").matches) {
    for (const img of document.querySelectorAll("img.logo")) img.src = img.src.replace("logotype_navy", "logotype_white");
  }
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
  document.addEventListener("dragover", (e) => {
    if ($("app").hidden) return;
    e.preventDefault();
    drop.classList.add("dragging");
  });
  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) drop.classList.remove("dragging");
  });
  document.addEventListener("drop", (e) => {
    if ($("app").hidden) return;
    e.preventDefault();
    drop.classList.remove("dragging");
    for (const f of e.dataTransfer.files) sendFile(f);
  });
  for (const chip of document.querySelectorAll(".chip")) {
    chip.onclick = () => {
      for (const other of document.querySelectorAll(".chip")) other.setAttribute("aria-pressed", String(other === chip));
      $("items").dataset.filter = chip.dataset.filter;
    };
  }
  $("add").onclick = () => startPairing(true);
  $("cancelAdd").onclick = () => {
    stopPairing();
    show("pair", false);
  };
  $("clipAuto").onchange = async () => {
    clipAuto = $("clipAuto").checked;
    await save();
  };
  $("clearHistory").onclick = async () => {
    if (!confirm(T.clearAsk)) return;
    await clearKept();
    $("items").textContent = "";
    show("empty");
    render();
  };
  $("forget").onclick = async () => {
    if (!confirm(T.forgetAsk)) return;
    for (const id of [...pairs.keys()]) dropPair(id);
    writeSaved(null);
    await clearKept();
    location.reload();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    // Only a pair with no socket open or opening (CONNECTING = 0, OPEN = 1).
    for (const p of pairs.values()) {
      if (p.secret && !(p.ws && p.ws.readyState < 2) && !p.stopped) {
        p.retryMs = 2000;
        connect(p);
      }
    }
  });
  const saved = loadSaved();
  if (saved) {
    me = await c.importIdentity(saved.me);
    meSaved = saved.me;
    remembered = true;
    clipAuto = saved.clipAuto;
  }
  if (saved?.phones.length) {
    enterApp();
    await showKept();
    for (const ph of saved.phones) if (ph?.peer?.sign) await addPair(ph.peer, ph.proPass ?? null);
    await save();
    render();
  } else {
    await startPairing(false);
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

main();
