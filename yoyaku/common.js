/* 保護者の画面とコーチの画面で共通の部品（通信・日付・表示）。つなぎ先は config.js にある。 */
const GRADES = ['小1', '小2', '小3', '小4', '小5', '小6', '中1', '中2', '中3', '高1', '高2', '高3'];
const COACH = { omi: '大見', tani: '谷岡', off: '休み' };
const DOW = '日月火水木金土';
const CIRCLED = ['', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
const GROUP_NAME = '中学生硬式グループ';
const GROUP_AT = '14:00〜16:00';
const PARTY_MAX = 4;
const WISH_TOP = 8;                // 第8希望まで（サーバーの WISH_MAX と同じ）
const FETCH_TIMEOUT_MS = 45000;      // longer than the server's own 20 s queue
const GIVE_UP_MS = 180000;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newRid = () => 'r' + Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

async function postOnce(fn, args) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), FETCH_TIMEOUT_MS);
  try {
    // text/plain avoids a preflight, which Apps Script cannot answer.
    const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }), credentials: 'omit', signal: stop.signal });
    return JSON.parse(await r.text());
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the server and keeps asking while it is crowded. Apps Script turns away everything above 30 runs at a time,
 * so a refusal is normal right after opening. Safe to repeat: every write carries a number the server accepts only once.
 * Throws an Error with .known = true when the server answered with a message meant for the user.
 */
async function call(fn, args = [], { giveUpMs = GIVE_UP_MS, onRetry } = {}) {
  const start = Date.now();
  for (let n = 1; ; n++) {
    let data = null;
    try { data = await postOnce(fn, args); } catch (e) { /* turned away, offline or timed out: ask again */ }
    if (data && data.error && data.known) throw Object.assign(new Error(data.error), { known: true });
    if (data && data.result && !data.result.busy) return data.result;
    if (Date.now() - start > giveUpMs) throw new Error('混み合っています。少し待ってから、もう一度お試しください。');
    if (onRetry) onRetry(n);
    await sleep(Math.min(1000 + n * 700, 6000) * (0.5 + Math.random()));   // spread out, so phones do not all return together
  }
}

/* ---------- dates and slots ---------- */
const cal = { y: 0, m: 0, last: 0, first: 0 };
function setMonth(month) {
  cal.y = Math.floor(month / 100); cal.m = month % 100;
  cal.last = new Date(cal.y, cal.m, 0).getDate(); cal.first = new Date(cal.y, cal.m - 1, 1).getDay();
}
const dow = (d) => DOW[(cal.first + Number(d) - 1) % 7];
const parts = (key) => key.split('-').map(Number);
/** Places in a day's list in clock order, without the empty ones. A key like "10-5" holds the place, which never moves; people see the order. */
const orderOf = (times) => times.map((_, i) => i).filter((i) => times[i]).sort((a, b) => (times[a] < times[b] ? -1 : 1));
const noOf = (key) => { const [d, s] = parts(key); return orderOf(timesOf(d)).indexOf(s - 1) + 1; };   // timesOf: app.js and coach.js
const byKey = (a, b) => parts(a)[0] - parts(b)[0] || noOf(a) - noOf(b);
const trialTime = (t) => { const a = t.split('〜')[0], p = a.split(':').map(Number); return a + '〜' + (p[0] + 1) + ':' + String(p[1]).padStart(2, '0'); };
function labelOf(key, time, trial) {
  const d = parts(key)[0], group = time === GROUP_AT;
  return cal.m + '/' + d + '（' + dow(d) + '）' + CIRCLED[noOf(key)] + ' ' + (trial && !group ? trialTime(time) : time) + (group ? ' ' + GROUP_NAME : '') + (trial ? '　初回体験' : '');
}
function openText(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]));
  return p.month + '月' + p.day + '日（' + p.weekday + '）' + p.hour + ':' + p.minute;
}

/* ---------- people fields (same on both screens) ---------- */
const JUNIOR = ['中1', '中2', '中3'];   // the junior-high hardball group takes only these
const gradeOptions = (list = GRADES) => list.map((g) => '<option' + (g === (list.includes('小5') ? '小5' : list[0]) ? ' selected' : '') + '>' + g + '</option>').join('');
const countOptions = () => Array.from({ length: PARTY_MAX }, (_, i) => '<option value="' + (i + 1) + '">' + (i + 1) + '人' + (i ? '（兄弟・お友達と一緒に）' : '') + '</option>').join('');
/** Adds or removes rows only, so names already typed stay. */
function renderMore(box, n) {
  while (box.children.length > n) box.lastChild.remove();
  while (box.children.length < n) {
    const i = box.children.length + 2, id = box.id + i, d = document.createElement('div');
    d.className = 'person';
    d.innerHTML = '<b>' + i + '人目</b><div class="field"><label for="' + id + 'n">お名前</label><input id="' + id + 'n" data-f="name" maxlength="30" autocomplete="off"></div><div class="two-in"><div class="field"><label for="' + id + 'g">学年</label><select id="' + id + 'g" data-f="grade">'
      + gradeOptions() + '</select></div><div class="field"><label for="' + id + 'r">ご関係</label><select id="' + id + 'r" data-f="rel"><option value="sib">ご兄弟</option><option value="friend">お友達</option></select></div></div>';
    box.appendChild(d);
  }
}
const readMore = (box) => Array.from(box.querySelectorAll('.person'), (x) => Object.fromEntries(['name', 'grade', 'rel'].map((f) => [f, x.querySelector('[data-f=' + f + ']').value.trim()])));

/** What is wrong with the names and contact details; empty when nothing is. */
function peopleError(f) {
  const names = [f.name].concat(f.more.map((x) => x.name)).map((x) => x.replace(/[\s　]/g, ''));
  return !f.name ? '選手のお名前を入れてください。' : !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(f.mail) ? 'メールアドレスをお確かめください。'
    : names.includes('') ? '参加する方全員のお名前を入れてください。' : new Set(names).size !== names.length ? '同じお名前が2つ入っています。' : '';
}

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); msg.textContent = 'コピーしました。'; } catch (e) { msg.textContent = 'コピーできませんでした。文章を長押しして選んでください。'; }
}
/** First press asks, second press acts. Returns true on the second press. */
function pressTwice(btn, text) {
  if (btn.dataset.sure) return true;
  const was = btn.textContent;
  btn.dataset.sure = '1'; btn.textContent = text; btn.classList.add('sure');
  setTimeout(() => { if (btn.isConnected && !btn.disabled) { delete btn.dataset.sure; btn.textContent = was; btn.classList.remove('sure'); } }, 6000);
  return false;
}
