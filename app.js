"use strict";

/* ================= CẤU HÌNH — CHỈ SỬA PHẦN NÀY ================= */
const CONFIG = {
  // Tài khoản đăng nhập. Lưu dạng mã băm (không lưu mật khẩu thô).
  // Tạo dòng mới bằng trang hash.html rồi dán vào đây. Thêm nhiều tài khoản được.
  USERS: [
    { user: "admin", hash: "1b2d5e686c285637feccee12ed51b6378f5b86021c18285950d81f39308ff6ec" },   // mật khẩu tạm: boss123 → ĐỔI NGAY
    { user: "bossboss", hash: "67f122a4943f9e51875a075feb8ff6a5d235d2f529ab9e774f9506bbd5a3b885" },
  ],

  // ID nằm trong link sheet: docs.google.com/spreadsheets/d/<SHEET_ID>/edit#gid=<GID>
  SHEET_ID: "1_1G2sCGX63sY6g01B2qBoGOu2WfmNDl3p7Yx_DzYsMc",
  GID: "1206146091",                 // số sau "gid=" trong link (tab chứa bảng boss)

  // Cột trong sheet (theo chữ cái ở đầu bảng)
  COL_GROUP: "B",           // SV (T7, L2, K6, L7...)
  COL_NAME:  "E",           // Tên boss
  COL_TIME:  "G",           // Tgian hồi sinh (dạng 12:42:00)
  COL_DEATH: "I",           // Giờ chết gần nhất (dạng 21/11 04:42:00)

  BOSS_WORD: "boss",        // chữ "boss" trong câu "Ca sáu có boss" (nếu giọng đọc sai thì thử đổi thành "bót")
  CALL_PHRASE: "Boss Boss!", // câu hô (giọng nữ tiếng Anh, hô 2 lần như file ALRMCLOCK)
  WARN_SECONDS: 60,         // báo trước bao nhiêu giây (đổi được trên trang)
  REFRESH_SECONDS: 30,      // bao lâu tải lại sheet 1 lần
  LOOKAHEAD_MINUTES: 0,   // chỉ hiện boss ra trong bao nhiêu phút tới (120 = 2 tiếng, 0 = hiện HẾT danh sách)
  PASSED_GRACE_MINUTES: 10, // mặc định: boss đã ra vẫn ở đầu bảng bao nhiêu phút (chọn 5/10/15 ngay trên trang)
};
/* =============================================================== */

const $ = (s) => document.querySelector(s);
// âm lượng thực tế (0-1): tắt tiếng thì bằng 0
const vol = () => (settings.silent ? 0 : settings.volume / 100);
const pad = (n) => String(n).padStart(2, "0");

const saved = JSON.parse(localStorage.getItem("bossAlarm") || "{}");
// Server chính (ưu tiên: xếp lên đầu, dùng bảng điểm 0/1+/3+ và TOP5). Đổi server thì chỉ sửa ở đây.
const MAIN_SV = ["T6", "T6XL"];
const isMainSv = (g) => MAIN_SV.includes(String(g || "").trim().toUpperCase());
// Xếp server: server chính lên trước (theo thứ tự trong MAIN_SV), còn lại theo ABC
const sortGroups = (arr) => [...arr].sort((a, b) => {
  const ia = MAIN_SV.indexOf(String(a).trim().toUpperCase()), ib = MAIN_SV.indexOf(String(b).trim().toUpperCase());
  if ((ia >= 0) !== (ib >= 0)) return ia >= 0 ? -1 : 1;
  if (ia >= 0 && ib >= 0) return ia - ib;
  return a < b ? -1 : a > b ? 1 : 0;
});

const settings = {
  warn: saved.warn ?? CONFIG.WARN_SECONDS,
  voice: saved.voiceOn ?? false,       // ô tick "Đọc tên boss" (mặc định tắt: chỉ hô "Boss Boss")
  beep: saved.beep ?? true,            // nay là: hô "Boss boss"
  dingKind: saved.dingKindV === 2 ? (saved.dingKind ?? "voice") : "voice",   // bản mới: mặc định "Boss ra" (bỏ lựa chọn "Ding ding" cũ đã lưu 1 lần)   // kiểu âm báo khi boss ra: ding | ting | voice
  serverCall: saved.serverCall ?? false,   // ô tick "Đọc tên server" (mặc định tắt): "Ca sáu có boss"
  beepVoice: saved.beepVoice ?? "female",  // giọng hô Boss Boss: female | male
  serverVoice: saved.serverVoice ?? "",    // giọng đọc tên server ("" = giống giọng đọc tên boss)
  dingVoice: saved.dingVoice ?? "",         // giọng đọc "Boss ra" ("" = giống giọng đọc tên boss)
  ding: saved.dingOn ?? false,         // ô tick "Bật âm báo khi boss ra": ding ding đúng lúc boss ra
  voiceName: saved.voiceName ?? "",
  hidden: new Set(saved.hidden ?? []),
  known: new Set(saved.known ?? []),   // server đã từng thấy: server mới (trừ K6) mặc định bị ẩn, người dùng tự bấm chọn hiện
  muted: new Set(saved.muted ?? []),   // boss bị tắt chuông (lưu theo tên)
  mutedGroups: new Set(saved.mutedGroups ?? []),   // server bị tắt báo (vẫn hiện trong bảng, chỉ không kêu)
  voiceByBoss: saved.voiceByBoss ?? {},    // giọng riêng từng boss: { "T7-Katan": "tên giọng" }
  voiceByGroup: saved.voiceByGroup ?? {},  // giọng riêng từng server: { T7: "tên giọng" }
  callMode: ["srvboss", "bossmale", "bossfemale", "srvhas", "bossonly", "ltdonate"].includes(saved.callMode) ? saved.callMode : "srvboss",   // âm báo chung (mặc định: tên server + tên boss)
  callByGroup: Object.fromEntries(Object.entries(saved.callByGroup ?? {}).filter(([, v]) => typeof v === "string")),   // âm báo riêng từng server: { T7: "bossonly" } — không có thì theo chung
  tierOff: Object.fromEntries(Object.entries(saved.tierOff ?? {}).map(([g, a]) => [g, isMainSv(g) ? [...new Set(a.map((t) => (t === "5" || t === "10" ? "3" : t)))] : a])),            // loại boss bị tắt báo theo server: { T7: ["0","1","3"] }
  grace: saved.grace ?? CONFIG.PASSED_GRACE_MINUTES,   // boss đã ra, ngắt khỏi đầu bảng sau bao nhiêu phút
  volume: saved.volume ?? 100,
  silent: saved.silent ?? false,                        // bấm icon 🔊 để tắt tiếng hẳn
  rate: saved.rate ?? 1.5,                              // tốc độ đọc (1 = bình thường)                          // âm lượng 0-100
  look: saved.look ?? CONFIG.LOOKAHEAD_MINUTES,         // hiện boss ra trong bao nhiêu phút tới (0 = tất cả trong ngày)
  // màu từng server: { T7: "#44c173", ... }. Bản màu mặc định mới (colorsV=3) sẽ thay màu cũ 1 lần
  colors: (() => {
    const v = saved.colorsV;
    if (![3, 4, 5, 6, 7].includes(v)) return {};
    const c = { ...(saved.colors ?? {}) };
    if (v === 3) for (const g of ["K6", "K6XL", "T6", "T6XL"]) delete c[g];   // v4: T6 lấy màu K6 cũ (đổi 1 lần)
    if (v <= 6) delete c.L7;                                                  // v7: L7 đổi sang xanh da trời #5bb5f0 (đổi 1 lần)
    return c;
  })(),
  hideMuted: saved.hideMuted ?? false,                  // nút "Ẩn boss tắt chuông": ẩn các boss đang tắt chuông khỏi bảng
  hideDone: saved.hideDone ?? false,                    // bấm tiêu đề "Đếm ngược": loại bỏ boss đã ra
  pins: saved.pins ?? {},                             // boss được "neo" 📌: { key: {name, group, h, m, s, death, t} }
  panel: saved.panel ?? true,                           // khung Cài đặt đang mở hay thu gọn
};

// Bảng màu mặc định, mỗi server được gán 1 màu khác nhau (đổi được bằng ô chọn màu trên nút server)
const PALETTE = ["#4f8cff", "#ff8a4c", "#3ecf8e", "#e86bd0", "#f2c94c", "#9b7bff", "#2bc4d9", "#ff6b6b"];

// Màu mặc định theo tên server
const DEFAULT_COLORS = {
  K6: "#4f8cff", K6XL: "#ff8a4c",   // K6 giờ là server thường (lấy màu cũ của T6)
  L2: "#de8f3f", L2XL: "#f6b26b",
  L7: "#5bb5f0", L7XL: "#49cae4",
  T7: "#44c173",
  T6: "#d0437c", T6XL: "#ea9999",   // server chính: lấy màu K6 cũ, cố định không phụ thuộc thứ tự
};

function colorOf(g) {
  if (!settings.colors[g]) {
    const used = new Set(Object.values(settings.colors));
    settings.colors[g] = DEFAULT_COLORS[g.toUpperCase()] ||
      PALETTE.find((c) => !used.has(c)) || PALETTE[Object.keys(settings.colors).length % PALETTE.length];
    saveSettings();
  }
  return settings.colors[g];
}
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function textOn(hex) {   // chữ đen hay trắng cho dễ đọc trên nền màu này
  const [r, g, b] = hexRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111" : "#fff";
}
function saveSettings() {
  localStorage.setItem("bossAlarm", JSON.stringify({
    warn: settings.warn, beep: settings.beep,
    voiceOn: settings.voice,
    dingOn: settings.ding,
    serverCall: settings.serverCall,
    beepVoice: settings.beepVoice,
    serverVoice: settings.serverVoice,
    dingVoice: settings.dingVoice,
    dingKind: settings.dingKind,
    dingKindV: 2,
    voiceName: settings.voiceName,
    grace: settings.grace,
    volume: settings.volume,
    silent: settings.silent,
    rate: settings.rate,
    look: settings.look,
    colors: settings.colors,
    colorsV: 7,
    pins: settings.pins,
    hideDone: settings.hideDone,
    hideMuted: settings.hideMuted,
    panel: settings.panel,
    hidden: [...settings.hidden],
    known: [...settings.known],
    muted: [...settings.muted],
    mutedGroups: [...settings.mutedGroups],
    voiceByBoss: settings.voiceByBoss,
    voiceByGroup: settings.voiceByGroup,
    callByGroup: settings.callByGroup,
    callMode: settings.callMode,
    tierOff: settings.tierOff,
  }));
}

const state = {
  bosses: [],            // [{group, name, h, m, s}]
  noTime: [],            // boss chưa có giờ hợp lệ (cột G lỗi / trống)
  groups: new Set(),
  alerted: new Set(),
  dinged: new Set(),     // boss đã kêu ding ding lúc ra
  seen: (() => { try { return JSON.parse(localStorage.getItem("bossSeen") || "{}"); } catch (e) { return {}; } })(),
  seenSaved: 0,          // lần cuối ghi "boss đã thấy" vào trình duyệt
  itemsByKey: {},        // boss đang hiện trong bảng (để neo 📌)
  audio: null,
  enabled: false,
  lastFetch: null,
  error: null,
};

/* ---------------- Google Sheet mặc định (cấu hình ở CONFIG phía trên) ---------------- */
function getSheet() {
  return { id: CONFIG.SHEET_ID, gid: CONFIG.GID };
}

// Tên server lấy từ TÊN BOSS (cột E): phần đứng trước dấu "-" cuối cùng.
//   "T7-Cruma Ô Uế"  → T7        "K6-XL-Katan" → K6-XL
// Tên boss không có dấu "-" thì dùng cột B (SV) làm dự phòng.
function groupOf(name, fallback) {
  const i = name.lastIndexOf("-");
  const g = i > 0 ? name.slice(0, i).trim() : "";
  return g || fallback || "?";
}

/* ---------------- Đọc Google Sheet ---------------- */
function colIndex(letter) {
  let n = 0;
  for (const c of letter.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Đọc NGÀY + giờ từ chữ, ví dụ "22/11/2026 23:26:00", "22/11 23:26", "23:26:00 22/11", "2026-11-22 23:26:00".
// Không có năm thì lấy năm gần ngày hôm nay nhất. Trả về mili-giây hoặc null.
function parseFullDate(text) {
  const s = (text || "").trim();
  if (!s) return null;
  let y, mo, d, h, mi, se, m;
  if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/))) {
    [y, mo, d, h, mi, se] = [+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)];
  } else if ((m = s.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/))) {
    [d, mo, y, h, mi, se] = [+m[1], +m[2], m[3] ? +m[3] : null, +m[4], +m[5], +(m[6] || 0)];
  } else if ((m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/))) {
    [h, mi, se, d, mo, y] = [+m[1], +m[2], +(m[3] || 0), +m[4], +m[5], m[6] ? +m[6] : null];
  } else return null;
  if (y != null && y < 100) y += 2000;
  const now = Date.now();
  let t;
  if (y == null) {
    y = new Date().getFullYear();
    t = new Date(y, mo - 1, d, h, mi, se).getTime();
    if (t < now - 180 * 86400000) t = new Date(y + 1, mo - 1, d, h, mi, se).getTime();
    else if (t > now + 180 * 86400000) t = new Date(y - 1, mo - 1, d, h, mi, se).getTime();
  } else t = new Date(y, mo - 1, d, h, mi, se).getTime();
  return Number.isNaN(t) ? null : t;
}

// 1 ô của sheet → { s: chữ hiển thị, t: mili-giây nếu ô có sẵn NGÀY (kể cả khi định dạng ô chỉ hiện giờ) }
function cellOf(c) {
  if (!c) return { s: "", t: null };
  const v = c.v;
  let s = c.f != null ? String(c.f) : (v == null || Array.isArray(v) ? "" : String(v));
  let t = null;
  if (typeof v === "string" && v.startsWith("Date(")) {
    const n = (v.match(/\d+/g) || []).map(Number);
    if (n[0] >= 2000 && n.length >= 6) t = new Date(n[0], n[1], n[2], n[3], n[4], n[5]).getTime();   // tháng trong "Date(...)" tính từ 0
    if (!s && n.length >= 6) s = `${n[3]}:${pad(n[4])}:${pad(n[5])}`;
  } else if (Array.isArray(v) && !s) {
    s = `${v[0]}:${pad(v[1] || 0)}:${pad(v[2] || 0)}`;   // chỉ có giờ trong ngày
  }
  return { s: s.trim(), t };
}

// Lấy toàn bộ dòng của sheet. Ưu tiên JSON (đọc được ngày ẩn trong ô giờ), lỗi thì dùng CSV (chỉ có giờ).
async function fetchSheetRows(sh) {
  const base = `https://docs.google.com/spreadsheets/d/${sh.id}/gviz/tq?gid=${sh.gid}&_=${Date.now()}`;
  try {
    const res = await fetch(base + "&tqx=out:json", { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const txt = await res.text();
    const j = JSON.parse(txt.slice(txt.indexOf("(") + 1, txt.lastIndexOf(")")));
    if (j.status === "error" || !j.table) throw new Error("gviz json error");
    return { rows: j.table.rows.map((r) => (r.c || []).map(cellOf)), mode: "json" };
  } catch (e) { /* thử lại bằng CSV */ }
  const res = await fetch(base + "&tqx=out:csv", { cache: "no-store" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return { rows: parseCSV(await res.text()).map((r) => r.map((s) => ({ s: (s || "").trim(), t: null }))), mode: "csv" };
}

async function loadSheet() {
  const sh = getSheet();
  if (!sh) {
    state.bosses = [];
    state.error = "Chưa có link Google Sheet — kiểm tra SHEET_ID trong app.js";
    return;
  }
  try {
    const { rows, mode } = await fetchSheetRows(sh);
    const iG = colIndex(CONFIG.COL_GROUP), iN = colIndex(CONFIG.COL_NAME), iT = colIndex(CONFIG.COL_TIME);
    const iD = colIndex(CONFIG.COL_DEATH);
    const empty = { s: "", t: null };
    const bosses = [];
    const noTime = [];   // dòng có tên boss nhưng cột giờ lỗi/trống (#VALUE!, ...) — chỉ hiện khi chọn "Hiện trước: Tất cả"
    let dated = 0;
    for (const r of rows) {
      const cT = r[iT] || empty;
      const name = (r[iN] || empty).s;
      const grp = (r[iG] || empty).s;
      const death = (r[iD] || empty).s;
      if (!name) continue;
      // ngày: (1) ô G có sẵn ngày  (2) cột phụ  (3) chữ trong ô G có kèm ngày
      let t = cT.t;
      if (t == null) t = parseFullDate(cT.s);
      let h, mi, se;
      if (t != null) {
        const d = new Date(t); h = d.getHours(); mi = d.getMinutes(); se = d.getSeconds();
      } else {
        const m = cT.s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
        if (!m) {
          if (name.includes("-")) noTime.push({ group: groupOf(name, grp), name, death });
          continue;
        }
        [h, mi, se] = [+m[1], +m[2], +(m[3] || 0)];
      }
      if (t != null) dated++;
      bosses.push({ group: groupOf(name, grp), name, h, m: mi, s: se, t, death });
    }
    state.bosses = bosses;
    state.noTime = noTime;
    state.dated = dated;
    state.mode = mode;
    state.groups = new Set(bosses.map((b) => b.group));   // chỉ server có boss đã có giờ
    // Mặc định chỉ hiện K6: server nào lần đầu xuất hiện (không phải K6) sẽ bị ẩn, người dùng bấm nút server để hiện thêm
    let newG = false;
    for (const g of state.groups) {
      if (settings.known.has(g)) continue;
      settings.known.add(g);
      if (!isMainSv(g)) settings.hidden.add(g);
      newG = true;
    }
    if (newG) { saveSettings(); state.sig = ""; }
    state.lastFetch = new Date();
    state.error = bosses.length ? null : "Đọc được sheet nhưng không thấy dòng nào có giờ hợp lệ (kiểm tra cột/GID)";
    renderFilters();
  } catch (e) {
    state.error = "Không tải được sheet: " + e.message + " — kiểm tra đã chia sẻ 'Bất kỳ ai có đường liên kết' chưa";
  }
}

/* ---------------- Âm thanh ---------------- */
function enableAudio() {
  if (state.enabled) return;
  if (!state.audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    state.audio = new Ctx();
    // oscillator im lặng chạy nền để tab không bị trình duyệt làm chậm timer
    const osc = state.audio.createOscillator();
    const g = state.audio.createGain();
    g.gain.value = 0;
    osc.connect(g).connect(state.audio.destination);
    osc.start();
  }
  state.audio.resume();
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(() => {});
  state.enabled = true;
  const b = $("#enableBtn");
  b.textContent = "✅ Âm thanh đã bật";
  b.classList.remove("primary");
  b.classList.add("on");
}

// Trình duyệt chỉ cho phát tiếng sau 1 lần người dùng chạm/bấm vào trang.
// Nên âm thanh tự bật ở lần chạm / bấm phím / đăng nhập đầu tiên, không cần bấm nút "Bật âm thanh".
["pointerdown", "keydown", "touchstart"].forEach((ev) =>
  document.addEventListener(ev, () => enableAudio(), { capture: true, passive: true })
);

/* ---------------- Giọng đọc tiếng Việt ---------------- */
// Tất cả giọng trong máy, giọng tiếng Việt xếp lên đầu
// Giọng online của Google Dịch (tiếng Việt) — dùng được trên mọi trình duyệt, cần có mạng.
// Đứng sau các giọng Việt cài sẵn trong máy (nếu có), nên máy nào có giọng Việt thì vẫn ưu tiên giọng đó.
const GTTS = { name: "🌐 Google Dịch - tiếng Việt (online)", lang: "vi-VN", gtts: true };

function allVoices() {
  const isVi = (v) => (/^vi/i.test(v.lang) ? 1 : 0);
  const local = ("speechSynthesis" in window)
    ? speechSynthesis.getVoices().slice().sort((a, b) => isVi(b) - isVi(a) || a.name.localeCompare(b.name))
    : [];
  local.unshift(GTTS);   // Google Dịch đứng đầu danh sách (giọng mặc định)
  return local;
}

function findVoice(name) {
  return name ? allVoices().find((v) => v.name === name) || null : null;
}

// Giọng mặc định: giọng đã chọn ở ô "Giọng đọc tên", không có thì giọng Việt đầu tiên
function pickVoice() {
  const list = allVoices();
  return list.find((v) => v.name === settings.voiceName) || GTTS;   // mặc định: Google Dịch - tiếng Việt
}

// Giọng cho 1 boss: giọng riêng của boss → giọng của server → giọng mặc định
function voiceFor(it, rowVoiceName) {
  return findVoice(settings.voiceByBoss[it.name]) || findVoice(settings.voiceByGroup[it.group]) || findVoice(rowVoiceName) || pickVoice();
}

function voiceOptions(selected, defaultLabel) {
  return `<option value="">${esc(defaultLabel)}</option>` + allVoices().map((v) =>
    `<option value="${esc(v.name)}"${v.name === selected ? " selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`
  ).join("");
}

function fillVoices() {
  const optDefault = "Mặc định (như giọng đọc tên boss)";
  $("#dingVoiceSel").innerHTML = voiceOptions(settings.dingVoice, optDefault);
  const sel = $("#voiceSel");
  const list = allVoices();
  if (!list.length) {
    sel.innerHTML = `<option>(máy chưa có giọng nào)</option>`;
    sel.disabled = true;
  } else {
    sel.disabled = false;
    sel.innerHTML = list.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join("");
    const cur = pickVoice();
    if (cur) sel.value = cur.name;
  }
  renderGroupVoices();
  syncCallVoice();
}

// Giọng riêng cho từng server (trong khung Ẩn/Hiện)
function renderGroupVoices() {
  const box = $("#serverCfg");
  if (!box) return;
  // chỉ vẽ lại phần giọng + màu chữ tên server, giữ nguyên ô gõ mã màu đang nhập
  box.querySelectorAll(".srow").forEach((row) => {
    const g = row.dataset.row;
    row.querySelector(".sname").style.color = colorOf(g);
    row.querySelector(".vpart").innerHTML =
      `<select data-gvoice="${esc(g)}">${voiceOptions(settings.voiceByGroup[g], "Mặc định")}</select>` +
      `<button class="btn mini" data-gplay="${esc(g)}" title="Nghe thử giọng của ${esc(g)}">▶</button>`;
  });
}

if ("speechSynthesis" in window) {
  speechSynthesis.onvoiceschanged = () => { fillVoices(); state.sig = ""; if (started) tick(); };
}

// Đọc bằng Google Dịch: các câu xếp hàng nói lần lượt, và chờ giọng của trình duyệt nói xong mới phát
let gttsChain = Promise.resolve();
function speakGoogle(text) {
  gttsChain = gttsChain.then(() => new Promise((resolve) => {
    let done = false;
    const end = () => { if (!done) { done = true; resolve(); } };
    const go = () => {
      if ("speechSynthesis" in window && (speechSynthesis.speaking || speechSynthesis.pending)) return setTimeout(go, 150);
      const a = new Audio("https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=" + encodeURIComponent(text));
      a.volume = Math.min(1, vol());
      a.defaultPlaybackRate = a.playbackRate = settings.rate;   // Google Dịch: tăng tốc cả đoạn âm thanh
      a.onended = end;
      a.onerror = () => {   // mất mạng / bị chặn → đọc tạm bằng giọng Việt trong máy (nếu có)
        console.warn("Google Dịch không đọc được (mạng/bị chặn)");
        const lv = ("speechSynthesis" in window) && speechSynthesis.getVoices().find((v) => /^vi/i.test(v.lang));
        if (lv) { const u = new SpeechSynthesisUtterance(text); u.voice = lv; u.lang = lv.lang; u.rate = settings.rate; u.volume = vol(); speechSynthesis.speak(u); }
        end();
      };
      setTimeout(end, 15000);
      a.play().catch(end);
    };
    go();
  }));
}

function speak(text, voice) {
  if (voice && voice.gtts) return speakGoogle(text);
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  const v = voice || pickVoice();
  if (v) u.voice = v;
  u.lang = v ? v.lang : "vi-VN";
  u.rate = settings.rate;
  u.volume = vol();
  speechSynthesis.speak(u);
}

function warnPhrase(s) {
  return s % 60 === 0 ? `${s / 60} phút` : `${s} giây`;
}

// Cách đọc tên boss (phần sau dấu "-"). Không có trong danh sách thì đọc nguyên chữ. Muốn sửa / thêm cứ thêm 1 dòng.
const PRONOUNCE = {
  "Andras": "an đrát",
  "Stonegeist": "xờ ton",
  "Glaki": "gờ la ki",
  "Balbo": "ba bô",
  "Malruk": "ma lúc",
  "Behemoth": "be he mót",
  "Chertuba": "chê tu ba",
  "Core Susceptor": "xê bảy",
  "Cruma Ô Uế": "xê bốn",
  "Gương của sự lãng quên": "Gương",
  "Hysilome": "Hiệp sỉ lợn",
  "Katan": "xê sáu",
  "Kelsus": "kêu xớt",
  "Orfen": "O phen",
  "Pan Dra'eed": "pan đờ ré",
  "Phoenix": "Phe nít",
  "Quái đột biến Cruma": "Đầm cờ-ru-ma",
  "Randor": "ran đo",
  "Savan": "kiến hai",
  "Selu": "xê lu",
  "Talkin": "lệ tổ",
  "Tempest": "tem pét",
  "Thanatos": "tha na tót",
  "Timiniel": "ti mi neo",
};
// so khớp không phân biệt hoa/thường, dấu, kiểu dấu nháy
const normName = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").replace(/[’‘`´]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();
const PRON_MAP = new Map(Object.entries(PRONOUNCE).map(([k, v]) => [normName(k), v]));

// Điểm từng boss. Mỗi server dùng 1 bảng điểm + 1 cách chia nhóm riêng:
//   K6 : nhóm "3" (3đ trở lên), "1" (1-2đ), "0" (0đ)
//   L7 và các server khác: nhóm "10" (10đ trở lên), "5" (5-9đ), "1" (1đ)
// Boss không có trong bảng điểm thì không bị lọc theo nhóm điểm (luôn báo).
const BOSS_POINTS_K6 = {
  "Phoenix": 15,
  "Laha": 10, "Orfen": 10, "Tinh Linh": 10,
  "Core Susceptor": 5, "Quái Thú Rồng": 5,
  "Cabrio": 3, "Flint": 3, "Glaki": 3, "Harp": 3, "Katan": 3, "Thanatos": 3,
  "Andras": 2, "Cruma Ô Uế": 2, "Gương của sự lãng quên": 2, "Hysilome": 2, "Randor": 2, "Samuel": 2,
  "Corun": 1, "Kiến Chúa": 1, "Lepiro": 1, "Savan": 1,
  "Balbo": 0, "Basila": 0, "Behemoth": 0, "Black Lily": 0, "Breka": 0, "Chertuba": 0, "Enkura": 0, "Felis": 0,
  "Gahareth": 0, "Kelsus": 0, "Matura": 0, "Medusa": 0, "Pan Dra'eed": 0, "Pan Narod": 0,
  "Quái đột biến Cruma": 0, "Sarka": 0, "Selu": 0, "Stonegeist": 0, "Talakin": 0, "Talkin": 0,
  "Tempest": 0, "Timiniel": 0, "Timitris": 0, "Tromba": 0,
};
const BOSS_POINTS_L7 = {
  "Phoenix": 20, "Tinh Linh": 20, "Orfen": 20, "Laha": 20,
  "Core Susceptor": 10, "Quái Thú Rồng": 10, "Malpas": 10, "Malphas": 10, "Tisiphone": 10, "Harp": 10, "Thanatos": 10,
  "Core Susceptor Không Gian": 10, "Krumar Không Gian": 10,
  "Glaki": 5, "Katan": 5, "Flint": 5, "Cabrio": 5, "Randor": 5, "Andras": 5, "Cruma Ô Uế": 5, "Hysilome": 5,
  "Gương của sự lãng quên": 5, "Samuel": 5,
  "Enkura": 1, "Tempest": 1, "Pan Narod": 1, "Chertuba": 1, "Basila": 1, "Talakin": 1, "Medusa": 1, "Sarka": 1,
  "Kelsus": 1, "Felis": 1, "Gahareth": 1, "Behemoth": 1, "Corun": 1, "Lepiro": 1, "Talkin": 1, "Timitris": 1,
  "Matura": 1, "Breka": 1, "Stonegeist": 1, "Balbo": 1, "Tromba": 1, "Kiến Chúa": 1, "Quái đột biến Cruma": 1,
  "Timiniel": 1, "Selu": 1, "Pan Dra'eed": 1, "Savan": 1, "Black Lily": 1,
};
const POINT_MAP_K6 = new Map(Object.entries(BOSS_POINTS_K6).map(([k, v]) => [normName(k), v]));
const POINT_MAP_L7 = new Map(Object.entries(BOSS_POINTS_L7).map(([k, v]) => [normName(k), v]));
function bossTier(name, g) {
  name = String(name || "");
  const i = name.lastIndexOf("-");
  const n = normName(i >= 0 ? name.slice(i + 1) : name);
  if (isK6(g)) {
    const pts = POINT_MAP_K6.get(n);
    return pts == null ? null : pts >= 3 ? "3" : pts >= 1 ? "1" : "0";   // K6: 3+ | 1+ (1-2đ) | 0
  }
  const pts = POINT_MAP_L7.get(n);
  return pts == null ? null : pts >= 10 ? "10" : pts >= 5 ? "5" : "1";    // L7: 10+ | 5 | 1
}
// Boss xuất hiện 100% (nhóm "100%" ở dòng "Báo boss" của từng server). Muốn thêm / bớt boss thì sửa danh sách ở đây.
const BOSS_100 = new Set(["Behemoth", "Black Lily", "Corun", "Quái đột biến Cruma", "Cruma Ô Uế", "Glaki",
  "Gương của sự lãng quên", "Katan", "Medusa", "Pan Dra'eed", "Randor", "Samuel", "Sarka", "Savan",
  "Stonegeist", "Talakin", "Timiniel", "Timitris"].map(normName));
const is100 = (it) => BOSS_100.has(normName(bossPart(it.name)));
// TOP5: nhóm boss riêng chỉ có ở server K6 (1 boss có thể vừa thuộc nhóm 0/1+/3+ vừa thuộc TOP5)
const TOP5_K6 = new Set(["Core Susceptor", "Laha", "Orfen", "Phoenix", "Quái Thú Rồng", "Tinh Linh"].map(normName));
const isK6 = isMainSv;   // tên cũ, giữ để code bên dưới không phải đổi
const bossPart = (name) => { name = String(name || ""); const i = name.lastIndexOf("-"); return (i >= 0 ? name.slice(i + 1) : name).trim(); };
// Các nhóm của 1 boss: nhóm điểm (K6: "0" | "1" | "3" — server khác: "1" | "5" | "10") và "top5" (chỉ K6)
function catsOf(it) {
  const c = [], t = bossTier(it.name, it.group);
  if (t) c.push(t);
  if (is100(it)) c.push("100");   // nhóm 100% (mọi server); 1 boss có thể thuộc nhiều nhóm
  if (isK6(it.group) && TOP5_K6.has(normName(bossPart(it.name)))) c.push("top5");
  return c;
}
// Boss bị tắt báo khi TẤT CẢ nhóm của nó đang tắt (còn 1 nhóm bật là vẫn báo). Boss không thuộc nhóm nào thì luôn báo.
// Mặc định: nhóm 100% TẮT báo ở mọi server (server nào đã tự chỉnh thì theo bản đã lưu)
const tierOffOf = (g) => settings.tierOff[g] || ["100"];
const tierMuted = (it) => {
  const c = catsOf(it);
  if (!c.length) return false;
  const off = tierOffOf(it.group);
  return c.every((x) => off.includes(x));
};
const isSilenced = (it) => settings.muted.has(it.name) || settings.mutedGroups.has(it.group) || tierMuted(it);
// Âm báo của 1 server: ô riêng của server, chưa chọn thì theo âm báo chung
const CALL_MODES = [
  ["srvboss", "Tên server + tên boss"],
  ["bossmale", "Boss Boss - giọng nam"],
  ["bossfemale", "Boss Boss - giọng nữ"],
  ["srvhas", "Tên server + có boss"],
  ["bossonly", "Chỉ tên boss"],
  ["ltdonate", "LT donate"],
];
const isBossBoss = (m) => m === "bossmale" || m === "bossfemale";
function modeOf(g) {
  const m = settings.callByGroup[g];
  return CALL_MODES.some(([v]) => v === m) ? m : settings.callMode;
}

// K6 → "Ca sáu", T7XL → "Tê bảy xâm lược" (không khớp dạng chữ+số thì trả về null)
function serverWords(group) {
  const letters = { K: "Ca", T: "Tê", L: "Lờ" };
  const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const g = String(group || "").replace(/[\s-]+/g, "").toUpperCase();
  const m = g.match(/^([A-Z]+?)(\d+)(XL)?$/);
  if (!m) return null;
  const [, l, d, xl] = m;
  const say = [...l].map((c) => letters[c] || c).join(" ");
  return `${say} ${[...d].map((x) => digits[+x]).join(" ")}${xl ? " xâm lược" : ""}`;
}

// "T7-Katan" → "Tê bảy xê sáu"; "K6XL-Andras" → "Ca sáu xâm lược an đrát"
function spokenName(name) {
  name = String(name || "");
  const i = name.lastIndexOf("-");
  const group = i > 0 ? name.slice(0, i).trim() : "";
  const boss = (i > 0 ? name.slice(i + 1) : name).trim();
  const bossSay = PRON_MAP.get(normName(boss)) || boss;
  const gs = group ? (serverWords(group) || group) : "";
  return `${gs} ${bossSay}`.trim();
}

// Chỉ tên boss (không có tên server): "T7-Katan" → "xê sáu"
function bossOnlyName(name) {
  name = String(name || "");
  const i = name.lastIndexOf("-");
  const boss = (i > 0 ? name.slice(i + 1) : name).trim();
  return PRON_MAP.get(normName(boss)) || boss;
}

// Câu hô "Boss Boss!" — giống file ALRMCLOCK_v5: giọng nữ tiếng Anh, pitch cao
function englishVoice(gender) {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const isF = (v) => /female|zira|samantha|karen|moira|susan|victoria|fiona|tessa|hazel|aria|jenny|catherine|linda|heera/i.test(v.name);
  const isM = (v) => !/female/i.test(v.name) && /male|david|mark|james|daniel|alex|fred|george|guy|ryan|thomas|richard|rishi|oliver|aaron|arthur/i.test(v.name);
  if (gender === "male") return voices.find(isM) || voices.find((v) => !isF(v)) || voices[0] || null;
  return voices.find(isF) || voices[0] || null;
}

function sayBoss(gender) {
  const u = new SpeechSynthesisUtterance(CONFIG.CALL_PHRASE);
  u.lang = "en-US";
  const male = gender === "male";
  const v = englishVoice(male ? "male" : "female");
  if (v) u.voice = v;
  u.pitch = male ? 0.9 : 1.8;
  u.rate = (male ? 1 : 1.1) * settings.rate;
  u.volume = vol();
  speechSynthesis.speak(u);
}

// Dự phòng nếu trình duyệt không có giọng nói: "ding ding"
function playDing() {
  const ctx = state.audio;
  if (!ctx) return;
  [0, 0.9].forEach((d) => {
    const t = ctx.currentTime + d;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    g.gain.setValueAtTime(Math.max(0.001, vol()), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.8);
  });
}

// Phiên âm tên server để đọc: K6 → "Ca sáu", T7XL → "Tê bảy xâm lược"
function serverPhrase(group) {
  const w = serverWords(group);
  return `${w || String(group || "").replace(/-/g, " ")} có ${CONFIG.BOSS_WORD}`;
}

// Âm báo lúc boss ra: "ding" | "ting" | "voice" (đọc "Boss ra") | "srvvoice" (đọc "Tên server + boss ra")
// items: các boss vừa ra [{ name, group }] — dùng cho kiểu "srvvoice"
function playChime(kind, items) {
  if (kind === "bossup" || kind === "bossfast") {
    if (!("speechSynthesis" in window)) return playDing();
    speechSynthesis.resume();
    const tail = kind === "bossup" ? "úp" : "nhanh nhanh kẻo miss";   // muốn đổi câu đọc thì sửa ở đây
    (items && items.length ? items : [sampleBoss()]).forEach((it) => {   // mỗi boss đọc 1 lần
      speak(`${bossOnlyName(it.name)} ${tail}`, voiceFor(it, settings.dingVoice));
    });
    return;
  }
  if (kind === "srvvoice") {
    if (!("speechSynthesis" in window)) return playDing();
    speechSynthesis.resume();
    const seen = new Set();
    (items && items.length ? items : [sampleBoss()]).forEach((it) => {
      if (seen.has(it.group)) return;   // mỗi server đọc 1 lần
      seen.add(it.group);
      const w = serverWords(it.group) || String(it.group || "").replace(/-/g, " ");
      speak(`${w} ${CONFIG.BOSS_WORD} ra`, voiceFor({ name: "", group: it.group }, settings.dingVoice));
    });
    return;
  }
  if (kind === "voice") {
    if ("speechSynthesis" in window) { speechSynthesis.resume(); speak("Boss ra", voiceFor({ name: "", group: "" }, settings.dingVoice)); }
    return;
  }
  if (kind !== "ting") return playDing();
  const ctx = state.audio;
  if (!ctx) return;
  [0, 0.3].forEach((d) => {            // ting ting: cao, ngắn, trong
    const t = ctx.currentTime + d;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1760;
    g.gain.setValueAtTime(Math.max(0.001, vol()), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  });
}

// items: [{ name, group }] — mỗi server báo theo âm báo của nó (hoặc forceMode khi bấm Thử)
function announce(items, forceMode) {
  const synth = "speechSynthesis" in window;
  if (synth) speechSynthesis.resume();
  const done = new Set();   // "Boss Boss" mỗi giọng hô 1 lần, "Tên server có boss" mỗi server 1 lần
  items.forEach((it) => {
    const mode = forceMode || modeOf(it.group);
    if (isBossBoss(mode)) {
      if (done.has(mode)) return;
      done.add(mode);
      if (synth) { const g = mode === "bossmale" ? "male" : "female"; sayBoss(g); sayBoss(g); } else playDing();   // "Boss Boss! Boss Boss!"
    } else if (mode === "srvhas") {
      if (done.has("s" + it.group)) return;
      done.add("s" + it.group);
      speak(serverPhrase(it.group), voiceFor(it));
    } else if (mode === "bossonly") {
      speak(bossOnlyName(it.name), voiceFor(it));
    } else if (mode === "ltdonate") {
      speak(`Lờ Tê ơi, ${spokenName(it.name)} sắp ra`, voiceFor(it));   // "LT (Lờ Tê) ơi" + tên server + tên boss + "sắp ra"
    } else {
      speak(spokenName(it.name), voiceFor(it));   // tên server + tên boss
    }
  });
}

/* ---------------- Vòng lặp mỗi giây ---------------- */
function fmt(sec) {
  const a = Math.abs(sec);
  const h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60;
  return (sec < 0 ? "-" : "") + (h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`);
}

// Cột Đếm ngược: cả chữ lẫn số đổi màu theo thời gian còn lại
//   trên 15 phút → trắng · trên 5 phút → xám · dưới 5 phút → đỏ
//   đúng phút boss ra → "Đến giờ" (đỏ đậm); sang phút sau → "Đã ra N phút"
function cdLevel(i) {
  if (i.arrived) return "n";          // đang trong phút boss ra
  const sec = i.remaining;
  if (sec < 0) return "x";            // đã ra
  if (sec >= 900) return "w";         // trên 15 phút
  if (sec >= 300) return "m";         // 5 – 15 phút
  return "r";                         // dưới 5 phút
}

function fmtCountdown(i) {
  const sec = i.remaining;
  const n = (v) => `<span class="n">${v}</span>`;
  if (sec <= 0) {
    const t = i.elapsedMin;           // số phút (theo đồng hồ) kể từ phút boss ra
    if (t < 1) return "Đến giờ";
    const h = Math.floor(t / 60), m = t % 60;
    if (h) return m ? `Đã ra ${n(h)} giờ ${n(m)} phút` : `Đã ra ${n(h)} giờ`;
    return `Đã ra ${n(t)} phút`;
  }
  if (sec < 120) {                    // dưới 2 phút: hiện cả giây
    const m = Math.floor(sec / 60), s = sec % 60;
    return m ? `Còn ${n(m)} phút ${n(pad(s))} giây` : `Còn ${n(s)} giây`;
  }
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h) return m ? `Còn ${n(h)} giờ ${n(m)} phút` : `Còn ${n(h)} giờ`;
  return `Còn ${n(m)} phút`;
}

// Icon chuông màu trắng (SVG); tắt chuông thì xám mờ và có gạch chéo
const BELL_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 22a2.2 2.2 0 0 0 2.2-2.2H9.8A2.2 2.2 0 0 0 12 22zm6.8-6.2V11c0-3.1-1.7-5.7-4.6-6.4V4a2.2 2.2 0 1 0-4.4 0v.6C6.9 5.3 5.2 7.9 5.2 11v4.8L3 18v1h18v-1l-2.2-2.2z"/></svg>';
const BELL_OFF_SVG = BELL_SVG.replace("</svg>", '<path d="M3.5 3.5 20.5 20.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>');
function bellBtn(name, off, gOff) {
  const tip = gOff ? "Server này đang TẮT báo (bật lại ở bảng cài đặt hoặc bấm chuông của server)"
    : off ? "Đang TẮT chuông — bấm để bật lại" : "Đang bật chuông — bấm để tắt báo boss này";
  return `<button class="bell${off ? " off" : ""}" data-name="${esc(name)}" title="${tip}">${off ? BELL_OFF_SVG : BELL_SVG}</button>`;
}

function esc(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Ghi nhớ boss đã thấy (để giữ lại dù sheet đổi dòng ngay lúc boss ra)
function saveSeen(force) {
  const t = Date.now();
  if (!force && t - state.seenSaved < 15000) return;
  state.seenSaved = t;
  try { localStorage.setItem("bossSeen", JSON.stringify(state.seen)); } catch (e) {}
}

function tick() {
  const now = new Date();
  const nowMs = now.getTime();
  $("#clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const graceMs = settings.grace * 60000;
  const items = [];
  const have = new Set();
  for (const b of state.bosses) {
    if (settings.hidden.has(b.group)) continue;
    let target, stale = false;
    if (b.t != null) {
      // sheet có NGÀY chính xác → dùng đúng ngày giờ đó, không đoán
      target = new Date(b.t);
      stale = target - now < -graceMs;   // đã ra quá thời gian ngắt mà sheet chưa cập nhật
    } else {
      // sheet chỉ có giờ → lấy lần gần nhất; đã qua quá thời gian ngắt thì sang giờ này của ngày mai
      target = new Date(now);
      target.setHours(b.h, b.m, b.s, 0);
      if (target - now < -graceMs) target.setDate(target.getDate() + 1);
    }
    const remaining = Math.round((target - now) / 1000);
    const it = {
      ...b, target, remaining, stale,
      tomorrow: target.getDate() !== now.getDate(),
      key: `${b.name}|${target.toDateString()}|${b.h}:${b.m}:${b.s}`,
    };
    items.push(it);
    have.add(it.key);
    // nhớ boss sắp ra (trong 2 tiếng) hoặc vừa ra, kèm lần cuối còn thấy trong sheet
    if (remaining <= 7200 && target - now >= -graceMs) {
      state.seen[it.key] = { name: b.name, group: b.group, h: b.h, m: b.m, s: b.s, death: b.death, t: target.getTime(), l: nowMs };
    }
  }
  items.sort((a, b) => (a.stale ? 1 : 0) - (b.stale ? 1 : 0) || a.remaining - b.remaining);

  // Báo động (chỉ boss đang có trong sheet)
  const toAnnounce = [];
  for (const it of items) {
    if (it.remaining <= settings.warn && it.remaining > -30 && !state.alerted.has(it.key)) {
      state.alerted.add(it.key);
      if (!isSilenced(it)) toAnnounce.push({ name: it.name, group: it.group });
    }
  }
  if (toAnnounce.length && state.enabled) announce(toAnnounce);

  // Âm báo "ding ding" đúng lúc boss ra (nếu có tick chọn)
  const dingItems = [];
  for (const it of items) {
    if (it.remaining <= 0 && it.remaining > -30 && !state.dinged.has(it.key)) {
      state.dinged.add(it.key);
      if (settings.ding && !isSilenced(it)) dingItems.push({ name: it.name, group: it.group });
    }
  }
  if (dingItems.length && state.enabled) playChime(settings.dingKind, dingItems);

  // Boss không còn trong sheet nhưng vẫn phải giữ:
  //  - boss đã neo 📌 → giữ đến khi bỏ neo
  //  - boss vừa ra mà sheet đổi dòng ngay lúc đó → giữ đủ thời gian "ngắt" (5/10/15 phút)
  const extras = [];
  const addExtra = (key, s, pinned) => {
    if (have.has(key) || settings.hidden.has(s.group)) return;
    have.add(key);
    extras.push({
      name: s.name, group: s.group, h: s.h, m: s.m, s: s.s, death: s.death || "",
      target: new Date(s.t), remaining: Math.round((s.t - nowMs) / 1000),
      tomorrow: false, ghost: true, key,
    });
  };
  for (const [key, s] of Object.entries(settings.pins)) {
    if (s.t < nowMs - 12 * 3600 * 1000) { delete settings.pins[key]; continue; }   // neo quá 12 tiếng thì tự bỏ
    addExtra(key, s, true);
  }
  for (const [key, s] of Object.entries(state.seen)) {
    const rem = s.t - nowMs;
    if (rem < -graceMs - 60000 && !settings.pins[key]) { delete state.seen[key]; continue; }   // quá hạn, dọn
    // chỉ giữ nếu boss đã tới giờ và trước đó sheet còn liệt kê nó sát giờ ra (tức là nó ra thật, không phải bị sửa/kill)
    if (rem <= 0 && rem >= -graceMs && s.l >= s.t - 60000) addExtra(key, s, false);
  }
  const all = items.concat(extras);
  // nhãn ngày cạnh giờ: "" = hôm nay, "mai" = ngày mai, còn lại hiện dd/mm
  const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
  const dayLabel = (d) => {
    const d0 = new Date(d); d0.setHours(0, 0, 0, 0);
    const diff = Math.round((d0 - today0) / 86400000);
    return diff === 0 ? "" : diff === 1 ? "mai" : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  };
  all.forEach((i) => {
    i.pinned = !!settings.pins[i.key];
    i.day = dayLabel(i.target);
    // phút (theo đồng hồ) đã trôi qua kể từ phút boss ra: 0 = đang đúng phút "Đến giờ", 1 = "Đã ra 1 phút"...
    i.elapsedMin = i.remaining <= 0 ? Math.floor(nowMs / 60000) - Math.floor(i.target.getTime() / 60000) : 0;
    i.arrived = i.remaining <= 0 && i.elapsedMin < 1;
  });
  // boss neo 📌 luôn nằm trên cùng (dù chưa ra), sau đó theo thời gian; boss quá hạn chưa cập nhật xuống cuối
  all.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.stale ? 1 : 0) - (b.stale ? 1 : 0) || a.remaining - b.remaining);
  state.itemsByKey = {};
  all.forEach((i) => { state.itemsByKey[i.key] = i; });
  saveSeen(false);

  // Hiển thị
  const maxSec = settings.look * 60;
  // Boss đã ra quá thời gian "ngắt" thì bị cắt khỏi bảng (trừ boss neo 📌); boss chưa quá thì vẫn giữ.
  // "Hiện trước: Tất cả" = hiện mọi boss, kể cả boss đã bị ngắt (nằm cuối bảng, giờ ra của ngày mai).
  // Bấm tiêu đề "Đếm ngược" → loại bỏ boss đã ra (boss neo 📌 và boss đang "Đến giờ" vẫn giữ)
  const doneGone = (i) => settings.hideDone && i.remaining < 0 && !i.arrived && !i.pinned;
  // Nút "Ẩn/hiện boss tắt chuông" (boss neo 📌 vẫn giữ)
  const filteredOut = (i) => !i.pinned && settings.hideMuted && isSilenced(i);
  const visible = all.filter((i) => !doneGone(i) && !filteredOut(i) && (i.pinned || i.ghost || maxSec === 0 || (!i.stale && i.remaining <= maxSec)));
  const tb = $("#list");
  // dòng boss: sáng đến hết phút "Đến giờ"; sang phút sau mới nhạt đi (boss neo 📌 thì luôn sáng)
  const rowClass = (i) =>
    (i.arrived ? "imminent arrived" : i.remaining < 0 ? (i.pinned ? "" : "passed") : i.remaining <= settings.warn ? "imminent" : i.remaining <= 300 ? "soon" : "") +
    (i.pinned ? " pinned" : "");
  // "Hiện trước: Tất cả" → hiện luôn cả boss chưa có giờ (cột G lỗi / trống) ở cuối bảng
  const noTimeRows = [];   // boss chưa có giờ: ẩn hẳn, có giờ rồi sẽ tự hiện
  const msg = state.error ||
    (!visible.length && !noTimeRows.length ? (maxSec > 0 ? `Không có boss nào ra trong ${settings.look / 60} tiếng tới (đổi ở ô "Hiện trước" trong bảng cài đặt)` : "Chưa có boss nào (kiểm tra link sheet hoặc đang ẩn hết server)") : null);
  if (msg) {
    tb.innerHTML = `<tr><td class="empty" colspan="5">${esc(msg)}</td></tr>`;   // 5 cột: tên, time ra, đếm ngược, time chết, icon
    state.sig = "";
  } else {
    // Chỉ dựng lại bảng khi danh sách đổi; còn lại chỉ cập nhật số đếm ngược
    // (để click không bị mất do bảng bị vẽ lại mỗi giây)
    const sig = visible.map((i) => i.key + i.day +(settings.muted.has(i.name) ? "1" : "0") + (settings.mutedGroups.has(i.group) || tierMuted(i) ? "G" : "") + (i.pinned ? "P" : "") + (settings.voiceByBoss[i.name] || "")).join("#") + "|" + noTimeRows.map((n) => n.name + (settings.muted.has(n.name) ? "1" : "0")).join("#");
    if (sig !== state.sig) {
      state.sig = sig;
      const noTimeHtml = noTimeRows.map((n) => {
        const off = settings.muted.has(n.name);
        return `<tr class="notime">
          <td class="name" style="color:${colorOf(n.group)}">${esc(n.name)}</td>
          <td class="num at">—</td>
          <td class="num cd lvl-x">Chưa có giờ</td>
          <td class="num death">${esc(n.death)}</td>
          <td class="ctl">${bellBtn(n.name, off)}</td>
        </tr>`;
      }).join("");
      tb.innerHTML = visible.map((i) => {
        const at = `${pad(i.h)}:${pad(i.m)}:${pad(i.s)}`;
        const c = colorOf(i.group);   // màu chữ của server (trùng màu nút server)
        const gOff = settings.mutedGroups.has(i.group) || tierMuted(i);
        const off = settings.muted.has(i.name) || gOff;
        const vsel = settings.voiceByBoss[i.name];
        return `<tr class="${rowClass(i)}">
          <td class="name" style="color:${c}">${esc(i.name)}</td>
          <td class="num at">${at}${i.day ? ` <span class="muted small">${i.day}</span>` : ""}<button type="button" class="copybtn" data-name="${esc(i.name)}" data-at="${at}" title="Copy tên boss + time ra (để dán vào chat game)">📋</button></td>
          <td class="num cd lvl-${cdLevel(i)}">${fmtCountdown(i)}</td>
          <td class="num death">${esc(i.death)}</td>
          <td class="ctl">
            ${bellBtn(i.name, off, gOff)}
            <button class="pin${i.pinned ? " on" : ""}" data-key="${esc(i.key)}" title="${i.pinned ? "Đang NEO — boss nằm trên cùng, không bị ngắt. Bấm để bỏ neo" : "Neo boss lên đầu bảng (không bị ngắt) để đánh sau"}">📌</button>
            <span class="vbtn${vsel ? " set" : ""}" title="Chọn giọng đọc riêng cho boss này">🎙<select data-bvoice="${esc(i.name)}">${voiceOptions(vsel, "Theo server / mặc định")}</select></span>
          </td>
        </tr>`;
      }).join("") + noTimeHtml;
    } else {
      visible.forEach((i, idx) => {
        const tr = tb.rows[idx];
        tr.className = rowClass(i);
        tr.cells[2].className = `num cd lvl-${cdLevel(i)}`;
        tr.cells[2].innerHTML = fmtCountdown(i);
      });
    }
  }

  // Tiêu đề tab
  const next = visible.find((i) => i.remaining >= 0);
  document.title = next ? `${fmt(next.remaining)} ${next.name}` : "Boss Alarm";

  // Dọn key cũ
  if (state.alerted.size > 500) state.alerted.clear();
  if (state.dinged.size > 500) state.dinged.clear();

  const nt = state.noTime.length;
  $("#status").textContent = state.lastFetch
    ? `Cập nhật sheet lúc ${state.lastFetch.toLocaleTimeString("vi-VN")} · hiện ${visible.length}/${state.bosses.length} boss có giờ` +
      ` · ${state.dated}/${state.bosses.length} boss có ngày` +
      (nt ? ` · ${nt} boss chưa có giờ (đang ẩn)` : "")
    : "Đang tải sheet…";
}

/* ---------------- UI ---------------- */
// Nút server nằm trên thanh tiêu đề: bấm để ẩn/hiện server đó. Màu nút = màu chữ tên boss trong bảng.
function chipStyle(g) {
  const c = colorOf(g);
  return settings.hidden.has(g)
    ? `border-color:${c};color:${c};background:transparent;opacity:.55`
    : `background:${c};border-color:${c};color:${textOn(c)}`;
}

// Chuông bật/tắt nhanh báo cho cả 1 server (vẫn hiện trong bảng, chỉ không kêu)
function gBellBtn(g) {
  const off = settings.mutedGroups.has(g);
  return `<button type="button" class="bell gbell${off ? " off" : ""}" data-gbell="${esc(g)}" title="${off ? `Đang TẮT báo server ${esc(g)} — bấm để bật` : `Đang bật báo server ${esc(g)} — bấm để tắt`}">${off ? BELL_OFF_SVG : BELL_SVG}</button>`;
}

// Âm báo từng server: 1 ô chọn ("" = theo chung). Giọng đọc nằm ở .vpart, nút K6: 0 / 1+ / 3+ — server khác: 1 / 5 / 10+ — rồi 100% / TOP5 ở .tpart
function modeHtml(g) {
  const cur = settings.callByGroup[g] || "";
  return `<span class="muted small">Âm báo:</span><select class="modesel" data-gmode="${esc(g)}" title="Âm báo khi boss của server này sắp ra">` +
    `<option value="">Theo cài đặt chung</option>` +
    CALL_MODES.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("") + `</select>`;
}
function tiersHtml(g) {
  const off = tierOffOf(g);
  const e = esc(g);
  const tier = (t, label) => {
    const on = !off.includes(t), what = t === "top5" ? "nhóm TOP5" : `boss ${label}`;
    return `<button type="button" class="btn mini tog${on ? " on" : ""}" data-gtier="${e}" data-t="${t}" title="${on ? "Đang bật báo" : "Đang TẮT báo"} ${what} của ${e} — bấm để đổi${t === "top5" ? ". Boss thuộc nhiều nhóm thì báo khi có 1 nhóm đang bật" : ""}">${label}</button>`;
  };
  return `<span class="muted small">Báo boss:</span>` + (isK6(g) ? tier("0", "0") + tier("1", "1+") + tier("3", "3+") : tier("1", "1") + tier("5", "5") + tier("10", "10+")) + tier("100", "100%") + (isK6(g) ? tier("top5", "TOP5") : "");
}

function renderFilters() {
  $("#filters").innerHTML = sortGroups(state.groups).map((g) =>
    `<span class="chip" data-g="${esc(g)}" style="${chipStyle(g)}">${esc(g)}</span>`
  ).join("");
  // Màu + giọng đọc của từng server: mỗi server 1 dòng, nằm trong bảng cài đặt
  $("#serverCfg").innerHTML = sortGroups(state.groups).map((g) =>
    `<div class="srow" data-row="${esc(g)}">${gBellBtn(g)}<span class="sname" style="color:${colorOf(g)}">${esc(g)}</span>` +
    `<input type="color" data-color="${esc(g)}" value="${colorOf(g)}">` +
    `<input type="text" class="hex" data-hex="${esc(g)}" value="${colorOf(g)}" maxlength="7" spellcheck="false" placeholder="#rrggbb" title="Dán mã màu hex, ví dụ #ff6b6b">` +
    `<span class="mpart">${modeHtml(g)}</span><span class="vpart"></span><span class="tpart">${tiersHtml(g)}</span></div>`
  ).join("") || '<span class="muted small">(có sheet rồi sẽ hiện)</span>';
  renderGroupVoices();
}

$("#serverCfg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gbell]");
  if (!b) return;
  const g = b.dataset.gbell;
  settings.mutedGroups.has(g) ? settings.mutedGroups.delete(g) : settings.mutedGroups.add(g);
  saveSettings();
  b.outerHTML = gBellBtn(g);
  tick();
});
$("#serverCfg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gtier]");
  if (!b) return;
  const g = b.dataset.gtier;
  const arr = settings.tierOff[g] || (settings.tierOff[g] = ["100"]);
  const i = arr.indexOf(b.dataset.t);
  i >= 0 ? arr.splice(i, 1) : arr.push(b.dataset.t);
  saveSettings();
  state.sig = "";
  b.closest(".tpart").innerHTML = tiersHtml(g);
  tick();
});
$("#serverCfg").addEventListener("change", (e) => {
  const g = e.target.dataset && e.target.dataset.gmode;
  if (!g) return;
  if (e.target.value) settings.callByGroup[g] = e.target.value;
  else delete settings.callByGroup[g];
  saveSettings();
});
$("#gAllOn").addEventListener("click", () => { settings.mutedGroups.clear(); saveSettings(); renderFilters(); tick(); });
$("#gAllOff").addEventListener("click", () => { state.groups.forEach((g) => settings.mutedGroups.add(g)); saveSettings(); renderFilters(); tick(); });

// Đặt lại TẤT CẢ cài đặt về mặc định (không đăng xuất)
$("#resetBtn").addEventListener("click", () => {
  if (!confirm("Đặt lại TẤT CẢ cài đặt về mặc định?\n\n(âm lượng, giọng đọc, màu server, chuông từng boss/server, boss đã ghim... sẽ về như ban đầu. Không bị đăng xuất.)")) return;
  localStorage.removeItem("bossAlarm");
  location.reload();
});

$("#filters").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  const g = chip && chip.dataset.g;
  if (!g) return;
  settings.hidden.has(g) ? settings.hidden.delete(g) : settings.hidden.add(g);
  saveSettings();
  renderFilters();
  tick();
});

// "#abc" / "ABC" / "#AABBCC" → "#aabbcc"; sai định dạng thì trả về null
function normHex(v) {
  let h = (v || "").trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/.test(h) ? "#" + h : null;
}

function setGroupColor(g, hex, source) {
  settings.colors[g] = hex;
  saveSettings();
  const chip = $(`#filters .chip[data-g="${CSS.escape(g)}"]`);
  if (chip) chip.setAttribute("style", chipStyle(g));
  // đồng bộ 2 ô (ô chọn màu và ô gõ mã) với nhau
  const picker = $(`#serverCfg [data-color="${CSS.escape(g)}"]`);
  const text = $(`#serverCfg [data-hex="${CSS.escape(g)}"]`);
  if (picker && source !== "picker") picker.value = hex;
  if (text && source !== "text") text.value = hex;
  renderGroupVoices();
  state.sig = "";   // vẽ lại bảng để chữ tên boss đổi màu theo
  tick();
}

$("#serverCfg").addEventListener("input", (e) => {
  const d = e.target.dataset || {};
  if (d.color) {
    setGroupColor(d.color, e.target.value, "picker");
  } else if (d.hex) {
    const hex = normHex(e.target.value);
    e.target.classList.toggle("bad", !hex && e.target.value.trim() !== "");
    if (hex) setGroupColor(d.hex, hex, "text");   // gõ / dán đủ mã hợp lệ là áp dụng ngay
  }
});

// Rời ô gõ mã: chuẩn hóa lại cho gọn (hoặc trả về màu đang dùng nếu gõ sai)
$("#serverCfg").addEventListener("change", (e) => {
  const g = e.target.dataset && e.target.dataset.hex;
  if (!g) return;
  e.target.value = normHex(e.target.value) || settings.colors[g];
  e.target.classList.remove("bad");
});

/* ---------------- Ẩn / Hiện khung cài đặt ---------------- */
function setPanel(open) {
  settings.panel = open;
  $("#settings").hidden = !open;
  $("#settingsBtn").classList.toggle("on", open);
  saveSettings();
}
$("#settingsBtn").addEventListener("click", () => setPanel(!settings.panel));
setPanel(settings.panel);

// Bấm chuông 🔔 sau tên boss: tắt / bật báo cho boss đó.
// Bấm ghim 📌: neo boss lại, không bị ngắt (để đánh sau); bấm lần nữa để bỏ neo.
// Nút 📋: copy "Tên-boss<tab>giờ ra" để dán vào chat game, ví dụ  K6XL-Tempest	19:04:00
// (muốn đổi dấu ngăn cách thì sửa "\t" thành " " hoặc " - " ở dòng dưới)
const copyFormat = (name, at) => `${name}\t${at}`;
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* thử cách dự phòng */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (e) {}
  ta.remove();
  return ok;
}
$("#list").addEventListener("click", async (e) => {
  const b = e.target.closest(".copybtn");
  if (!b) return;
  const ok = await copyText(copyFormat(b.dataset.name, b.dataset.at));
  b.textContent = ok ? "✅" : "⚠️";
  setTimeout(() => { b.textContent = "📋"; }, 1200);
});

$("#list").addEventListener("click", (e) => {
  const pin = e.target.closest(".pin");
  if (pin) {
    const key = pin.dataset.key;
    if (settings.pins[key]) {
      delete settings.pins[key];
    } else {
      const it = state.itemsByKey[key];
      if (it) settings.pins[key] = { name: it.name, group: it.group, h: it.h, m: it.m, s: it.s, death: it.death, t: it.target.getTime() };
    }
    saveSettings();
    tick();
    return;
  }
  const bell = e.target.closest(".bell");
  if (!bell) return;
  const name = bell.dataset.name;
  settings.muted.has(name) ? settings.muted.delete(name) : settings.muted.add(name);
  saveSettings();
  tick();
});

// Chọn giọng riêng cho 1 boss (icon 🎙)
$("#list").addEventListener("change", (e) => {
  const name = e.target.dataset && e.target.dataset.bvoice;
  if (!name) return;
  if (e.target.value) settings.voiceByBoss[name] = e.target.value;
  else delete settings.voiceByBoss[name];
  saveSettings();
  tick();
  previewVoice(name, null, e.target.value);
});

// Chọn giọng riêng cho 1 server (trong khung Ẩn/Hiện)
$("#serverCfg").addEventListener("change", (e) => {
  const g = e.target.dataset && e.target.dataset.gvoice;
  if (!g) return;
  if (e.target.value) settings.voiceByGroup[g] = e.target.value;
  else delete settings.voiceByGroup[g];
  saveSettings();
  previewVoice(null, g, e.target.value);
});

// Bấm ▶ cạnh ô chọn giọng của server để nghe thử
$("#serverCfg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-gplay]");
  if (b) previewVoice(null, b.dataset.gplay);
});

// Đọc thử ngay khi vừa chọn giọng, để nghe luôn
function previewVoice(bossName, group, voiceName) {
  if (!state.enabled) enableAudio();
  if (!("speechSynthesis" in window)) return;
  const sample = bossName || state.bosses.find((b) => b.group === group)?.name || "T7-Katan";
  const g = group || (state.bosses.find((b) => b.name === bossName) || {}).group;
  speechSynthesis.cancel();
  // đọc thử theo đúng âm báo của server đó (Chỉ tên boss thì chỉ đọc tên boss...)
  const mode = modeOf(g);
  if (isBossBoss(mode)) {   // Boss Boss giọng nam/nữ: hô "Boss Boss! Boss Boss!" như lúc báo thật
    const gd = mode === "bossmale" ? "male" : "female";
    speechSynthesis.resume();
    sayBoss(gd); sayBoss(gd);
    return;
  }
  const text = mode === "bossonly" ? bossOnlyName(sample) : mode === "srvhas" ? serverPhrase(g) : mode === "ltdonate" ? `Lờ Tê ơi, ${spokenName(sample)} sắp ra` : spokenName(sample);
  speak(text, voiceFor({ name: bossName || "", group: g }));
}

$("#enableBtn").addEventListener("click", enableAudio);

// Nút Donate: mở / đóng bảng QR bên phải (✕, phím Esc, hoặc tự đóng sau 30 giây)
let donateTimer = null;   // bảng donate tự đóng sau 30 giây
function setDonate(open) {
  clearTimeout(donateTimer);
  if (open) donateTimer = setTimeout(() => setDonate(false), 30000);
  $("#donatePanel").hidden = !open;
  $("#donateBtn").setAttribute("aria-expanded", String(open));
  $("#donateBtn").classList.toggle("on", open);
}
// "Ting ting" nhỏ khi bấm nút Donate (theo thanh âm lượng, nhỏ hơn âm báo boss; tắt tiếng thì im)
function donateTing() {
  const ctx = state.audio, v = vol() * 0.3;
  if (!ctx || v <= 0) return;
  [[0, 1568], [0.14, 2093]].forEach(([d, f]) => {
    const t = ctx.currentTime + d, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sine"; osc.frequency.value = f;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.36);
  });
}
$("#donateBtn").addEventListener("click", () => { enableAudio(); donateTing(); setDonate($("#donatePanel").hidden); });
$("#donateClose").addEventListener("click", () => setDonate(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setDonate(false); });
// Boss mẫu để nghe thử (lấy boss đầu bảng, không có thì T7-Katan)
function sampleBoss() {
  const b = state.bosses[0];
  return b ? { name: b.name, group: b.group } : { name: "T7-Katan", group: "T7" };
}
// Âm báo chung: ô chọn + giọng đọc + nút Thử
$("#callSel").value = settings.callMode;
// Kiểu "Boss Boss" dùng giọng nam/nữ riêng, nên ô giọng đọc tiếng Việt chỉ có tác dụng ở các kiểu còn lại
function syncCallVoice() { $("#voiceSel").disabled = isBossBoss(settings.callMode) || !allVoices().length; }
$("#callSel").addEventListener("change", (e) => { settings.callMode = e.target.value; saveSettings(); syncCallVoice(); });
$("#nameTest").addEventListener("click", () => { enableAudio(); announce([sampleBoss()], settings.callMode); });

$("#volRange").value = String(settings.volume);
$("#volVal").textContent = settings.volume + "%";
function paintVol() {
  const off = settings.silent || settings.volume === 0;
  $("#volIcon").textContent = off ? "🔇" : "🔊";
  $("#volRange").style.opacity = settings.silent ? 0.4 : 1;
}
paintVol();
$("#volRange").addEventListener("input", (e) => {
  settings.volume = +e.target.value;
  settings.silent = false;               // kéo thanh là bật tiếng lại
  $("#volVal").textContent = settings.volume + "%";
  paintVol();
  saveSettings();
});
// Bấm icon loa: tắt / bật tiếng
$("#volIcon").addEventListener("click", () => {
  settings.silent = !settings.silent;
  if (settings.silent && "speechSynthesis" in window) speechSynthesis.cancel();   // đang đọc dở thì ngắt luôn
  paintVol();
  saveSettings();
});
$("#rateSel").value = String(settings.rate);
if ($("#rateSel").value !== String(settings.rate)) { settings.rate = 1.5; $("#rateSel").value = "1.5"; }
$("#rateSel").addEventListener("change", (e) => { settings.rate = +e.target.value; saveSettings(); });
// Bấm tiêu đề cột "Đếm ngược": bật/tắt loại bỏ những boss đã ra khỏi bảng
function paintSortHeader() {
  const th = $("#sortCd");
  th.classList.toggle("active", settings.hideDone);
  $("#sortMark").textContent = settings.hideDone ? "▲" : "⇅";
  th.title = settings.hideDone ? "Đang ẨN boss đã ra (boss neo 📌 vẫn giữ). Bấm để hiện lại" : "Bấm để loại bỏ những boss đã ra";
}
$("#sortCd").addEventListener("click", () => {
  settings.hideDone = !settings.hideDone;
  saveSettings();
  paintSortHeader();
  state.sig = "";
  tick();
});
paintSortHeader();

// Nút "Ẩn/hiện boss tắt chuông": ẩn / hiện lại boss đang tắt chuông
function paintFilterBtns() {
  // đang hiện đủ boss → nút xanh, ghi "Ẩn boss tắt chuông"; đang ẩn → nút thường, ghi "Hiện boss tắt chuông"
  $("#hideMutedBtn").classList.toggle("on", !settings.hideMuted);
  $("#hideMutedBtn").textContent = settings.hideMuted ? "Hiện boss tắt chuông" : "Ẩn boss tắt chuông";
  $("#hideMutedBtn").title = settings.hideMuted ? "Đang ẨN boss tắt chuông. Bấm để hiện lại" : "Bấm để ẩn các boss đang tắt chuông khỏi bảng";
}
$("#hideMutedBtn").addEventListener("click", () => { settings.hideMuted = !settings.hideMuted; saveSettings(); paintFilterBtns(); state.sig = ""; tick(); });
paintFilterBtns();

$("#lookSel").value = String(settings.look);
if ($("#lookSel").value !== String(settings.look)) { settings.look = 0; $("#lookSel").value = "0"; }
$("#lookSel").addEventListener("change", (e) => { settings.look = +e.target.value; saveSettings(); state.sig = ""; tick(); });
$("#graceSel").value = String(settings.grace);
$("#graceSel").addEventListener("change", (e) => { settings.grace = +e.target.value; saveSettings(); tick(); });
$("#warnSelect").value = String(settings.warn);
$("#warnSelect").addEventListener("change", (e) => { settings.warn = +e.target.value; saveSettings(); });
fillVoices();
$("#voiceSel").addEventListener("change", (e) => { settings.voiceName = e.target.value; saveSettings(); });
$("#dingChk").checked = settings.ding;
$("#dingChk").addEventListener("change", (e) => { settings.ding = e.target.checked; saveSettings(); if (e.target.checked) { enableAudio(); playChime(settings.dingKind); } });
$("#dingSel").value = settings.dingKind;
if ($("#dingSel").value !== settings.dingKind) { settings.dingKind = "voice"; $("#dingSel").value = "voice"; }
const syncDingVoice = () => { $("#dingVoiceSel").disabled = !["voice", "srvvoice", "bossup", "bossfast"].includes(settings.dingKind); };
syncDingVoice();
$("#dingSel").addEventListener("change", (e) => { settings.dingKind = e.target.value; saveSettings(); syncDingVoice(); enableAudio(); playChime(settings.dingKind); });
$("#dingTest").addEventListener("click", () => { enableAudio(); playChime(settings.dingKind); });
$("#dingVoiceSel").addEventListener("change", (e) => { settings.dingVoice = e.target.value; saveSettings(); });

/* ---------------- Đăng nhập ---------------- */
// Lưu ý: GitHub Pages là web tĩnh nên đây chỉ là "khóa cửa" ở phía trình duyệt,
// ngăn người lạ vô tình vào dùng. Không phải bảo mật thật sự.
const AUTH_KEY = "bossAuth";

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function tryLogin(user, pass) {
  const u = user.trim().toLowerCase();
  const h = await sha256(u + ":" + pass);
  const ok = CONFIG.USERS.some((x) => x.user.toLowerCase() === u && x.hash === h);
  return ok ? h : null;
}

function hasSession() {
  try {
    const t = localStorage.getItem(AUTH_KEY);
    return !!t && CONFIG.USERS.some((x) => x.hash === t);
  } catch (e) { return false; }
}

let started = false;
function startApp() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  if (started) return;
  started = true;
  loadSheet().then(tick);
  setInterval(loadSheet, CONFIG.REFRESH_SECONDS * 1000);
  setInterval(tick, 1000);
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  enableAudio();   // bấm đăng nhập là 1 lần chạm → bật âm thanh luôn
  const err = $("#loginErr");
  err.textContent = "";
  try {
    const h = await tryLogin($("#u").value, $("#p").value);
    if (!h) { err.textContent = "Sai tài khoản hoặc mật khẩu"; return; }
    localStorage.setItem(AUTH_KEY, h);
    $("#p").value = "";
    startApp();
  } catch (e2) {
    err.textContent = "Trình duyệt không hỗ trợ đăng nhập (cần mở bằng https)";
  }
});

$("#logoutBtn").addEventListener("click", () => {
  localStorage.removeItem(AUTH_KEY);
  location.reload();
});

if (hasSession()) startApp();

/* ---------------- Báo có bản mới ---------------- */
// Mỗi 5 phút âm thầm tải lại index.html, so số "v" của app.js. Khác (mới hơn) thì hiện dải thông báo; giống thì không làm gì.
// (Nhớ tăng số ?v= của app.js trong index.html mỗi lần sửa code thì trang mới biết có bản mới.)
const UPDATE_CHECK_MS = 5 * 60 * 1000;
let updateDismissed = 0;   // số bản người dùng đã bấm "Để sau" (bản mới hơn nữa thì báo lại)
function currentVer() {
  const s = document.querySelector('script[src*="app.js"], script[data-src*="app.js"]');
  const m = s && (s.getAttribute("src") || s.dataset.src || "").match(/app\.js\?v=(\d+)/);
  return m ? +m[1] : null;
}
async function checkUpdate() {
  try {
    const cur = currentVer();
    if (cur == null) return;
    const res = await fetch("index.html?_=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return;
    const m = (await res.text()).match(/app\.js\?v=(\d+)/);
    const latest = m ? +m[1] : 0;
    if (latest > cur && latest > updateDismissed) {
      $("#updateBar").dataset.ver = String(latest);
      $("#updateBar").hidden = false;
    }
  } catch (e) { /* mất mạng / lỗi thì bỏ qua, 5 phút sau hỏi lại */ }
}
$("#updateReload").addEventListener("click", () => location.reload());
$("#updateLater").addEventListener("click", () => {
  updateDismissed = +$("#updateBar").dataset.ver || 0;
  $("#updateBar").hidden = true;
});
setInterval(checkUpdate, UPDATE_CHECK_MS);
