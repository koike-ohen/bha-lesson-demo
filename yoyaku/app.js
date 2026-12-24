/* 保護者の画面。画面は見せるだけで、取れたかどうかの判定はすべてサーバーが行う。 */
const STORE = { tokens: 'bha-yoyaku-tokens', pending: 'bha-yoyaku-pending' };
const TOKENS_MAX = 4;
const PENDING_MS = 10 * 60000;       // an application cut off by closing the page is finished if it is reopened this soon
const REFRESH_MS = 45000;
const MAX_TIMER_MS = 2 ** 31 - 1;
const ICON = {
  ok: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0F7B4B" stroke-width="3" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  ng: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#B42318" stroke-width="3" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

let pub = null, offset = 0, mine = {}, selDay = null, picked = [], waits = [], moving = null, working = false, openTimer = 0, openWas = false;

/* ---------- this phone remembers only its private links ---------- */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: the mail link still works */ } },
};
let tokens = (store.get(STORE.tokens) || []).filter((t) => /^t[0-9a-f]{64}$/.test(t));
function addToken(t) {
  if (!t) return;
  tokens = [t].concat(tokens.filter((x) => x !== t)).slice(0, TOKENS_MAX);
  store.set(STORE.tokens, tokens);
}
function takeHash() {
  const t = location.hash.slice(1);
  if (!/^t[0-9a-f]{64}$/.test(t)) return false;
  addToken(t);
  history.replaceState(null, '', location.pathname);   // keeps the private link out of screenshots and shared URLs
  return true;
}

/* ---------- reading the month ---------- */
const dayOf = (d) => pub.days.find((x) => x.d === d);
const timesOf = (d) => (dayOf(d) ? dayOf(d).slots.map((s) => s.t) : []);
const slotOf = (key) => { const [d, s] = parts(key), slot = dayOf(d)?.slots[s - 1]; return slot && slot.t ? slot : undefined; };
const label = (key, trial) => { const s = slotOf(key); return s ? labelOf(key, s.t, trial) : ''; };
const clock = () => Date.now() + offset;
const groupAt = () => pub.groupAt ?? pub.openAt;   // the group may open ahead of the wishes
const groupOver = () => !!pub.groupEnd && clock() >= pub.groupEnd;
const isOpen = () => !pub.stopped && clock() >= groupAt() && !groupOver();
const soloOpen = () => !pub.stopped && clock() >= pub.soloAt;
const slotOpen = (s) => (s.g ? isOpen() : soloOpen());
/** Same steps as phase_ on the server. 'first' = first come, first served only. */
const phase = () => (pub.mode !== 'wish' ? 'first' : pub.decided ? 'after' : clock() < pub.openAt ? 'before' : clock() < pub.closeAt ? 'wish' : 'adjust');
const canMove = (b) => !pub.stopped && (pub.mode !== 'wish' || !!slotOf(b.key)?.g || soloOpen());
const passed = (d) => d <= pub.today;
const allMine = () => Object.entries(mine).flatMap(([t, list]) => list.map((b) => ({ ...b, token: t }))).sort((a, b) => byKey(a.key, b.key));
const mineAt = (key) => allMine().find((b) => b.key === key);
const trialOn = () => $('fTrial').checked && !moving;
const inRow = (k, list) => !slotOf(k)?.g && list.some((x) => parts(x)[0] === parts(k)[0] && Math.abs(noOf(x) - noOf(k)) === 1 && !slotOf(x)?.g);
const dueText = () => (pub.due === 0 ? '当日' : pub.due === 1 ? '前日' : pub.due + '日前');

function setPub(m) {
  pub = m; offset = m.now - Date.now();
  setMonth(m.month);
  clearTimeout(openTimer);
  const left = Math.min(...[m.openAt, m.groupAt ?? 0, m.groupEnd ?? 0, m.mode === 'wish' ? m.closeAt : 0, m.soloAt].map((t) => t - m.now).filter((x) => x > 0));
  if (left < MAX_TIMER_MS) openTimer = setTimeout(render, left + 50);   // opens by itself at the set time, with no request to the server
}

/* ---------- drawing ---------- */
function render() {
  const open = wishOn() ? isOpen() : soloOpen(), opensAt = wishOn() ? groupAt() : pub.soloAt;
  $('loadSec').hidden = true; $('pbar').hidden = pub.stopped;
  $('title').textContent = cal.y + '年' + cal.m + '月 レッスンのご予約';
  picked = picked.filter((k) => slotOf(k) && slotOpen(slotOf(k)) && !slotOf(k).full && !mineAt(k));
  waits = waits.filter((k) => slotOf(k) && slotOpen(slotOf(k)) && slotOf(k).full && !mineAt(k));
  if (trialOn()) { picked = picked.slice(-1); waits = picked.length ? [] : waits.slice(-1); }   // a first trial is one lesson
  fitGrades();
  $('openNote').innerHTML = pub.stopped ? '<div class="notice"><b>' + esc(pub.notice || 'ただいま受付を止めています。') + '</b></div>'
    : open ? '' : wishOn() && groupOver() ? '<div class="notice"><b>' + GROUP_NAME + 'の受付は終わりました。</b></div>' : '<div class="notice"><b>' + (phase() === 'after' ? '空いている枠の受付' : '受付') + 'は <span class="num">' + esc(openText(opensAt)) + '</span> に始まります。</b><br>この画面を開いたままでも、時間になると選べるようになります。</div>';
  $('trialNote').innerHTML = trialOn() ? '<div class="notice"><b>初回体験レッスンの予約です。</b><br>料金は3,000円（税込）、個人レッスンは60分です。<br>ご希望の日と時間を1つ選んでください。</div>' : '';
  $('moveNote').innerHTML = moving ? '<div class="notice"><b class="num">' + esc(label(moving.key, moving.trial)) + '</b> から変更します。新しい日と時間を選んでください。<br><button type="button" class="btn sub small" id="moveStop" style="margin-top:6px">変更をやめる</button></div>' : '';
  $('multiNote').textContent = groupOnly() && !moving ? GROUP_NAME + 'は先着順です。出たい日を選んで、まとめて申し込めます。' : trialOn() ? '初回体験は、1回分を選んでください。' : moving || !open ? '' : '何日でも選べます。' + cal.m + '月分をまとめて選んで、1回で申し込めます。';
  renderCal(); renderSlots(open); renderPicks(open); renderMine();
  openWas = open;
  const filling = renderWishPart();
  if (filling) wishBar(); else if (!$('wishArea').hidden) $('pbar').hidden = true;
}

function renderCal() {
  let h = Array.from(DOW, (w, i) => '<div class="dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>').join('') + '<div class="blank"></div>'.repeat(cal.first);
  pub.days.forEach((day) => {
    const d = day.d, coach = COACH[day.coach], list = day.slots.filter((s) => s.t && (s.g || !groupOnly()));
    if (groupOnly() && !list.length && day.coach !== 'off') { h += '<div class="day off"><span class="d num">' + d + '</span></div>'; return; }
    if (day.coach === 'off') { h += '<div class="day off"><span class="d num">' + d + '</span><i class="chip c-off">休み</i></div>'; return; }
    const free = list.some((s) => !s.full), np = picked.concat(waits).filter((k) => parts(k)[0] === d).length, st = passed(d) ? '終了' : free ? '空き' : '満';
    h += '<button type="button" class="day' + (np ? ' picked' : '') + (free && !passed(d) ? '' : ' full') + (selDay === d ? ' sel' : '') + (allMine().some((b) => parts(b.key)[0] === d) ? ' has-mine' : '') + '" data-d="' + d + '" aria-label="'
      + cal.m + '月' + d + '日 ' + coach + 'コーチ ' + st + (np ? ' ' + np + '枠を選択中' : '') + '"><span class="d num">' + d + '</span><i class="chip c-' + day.coach + '">' + coach + '</i>'
      + (np ? '<span class="pk num">選択' + np + '</span>' : '<span class="left">' + st + '</span>') + '</button>';
  });
  $('cal').innerHTML = h;
  $('legend').innerHTML = ['omi', 'tani'].filter((c) => pub.days.some((x) => x.coach === c)).map((c) => '<span><i class="chip c-' + c + '">' + COACH[c] + '</i> ' + COACH[c] + 'コーチ</span>').join('') + '<span>「空き」の日は、予約できる時間があります</span>';
}

function renderSlots(open) {
  const day = selDay && dayOf(selDay);
  $('slotSec').hidden = !day || day.coach === 'off';
  if ($('slotSec').hidden) return;
  $('slotTitle').textContent = '2. 時間を選ぶ　' + cal.m + '月' + selDay + '日（' + dow(selDay) + '）' + COACH[day.coach] + 'コーチ';
  $('slotHelp').textContent = !open ? '' : moving ? '変更先の時間を選んでください。' : '空いている枠を押すと選べます。続けてほかの日も選べます。同じ日は' + pub.dayMax + '枠までで、となりの時間も選ぶと2枠続けて受けられます。「満」の枠を押すと、キャンセル待ちに入れます。';
  $('slots').innerHTML = orderOf(timesOf(selDay)).map((i, n) => {
    const s = day.slots[i], key = selDay + '-' + (i + 1), own = mineAt(key), open = slotOpen(s);
    if (groupOnly() && !s.g) return '';
    let cls = '', st = '空き', off = true;
    if (own) { cls = own.wait ? ' wait' : ' mine'; st = own.wait ? 'キャンセル待ち中' : 'ご予約済み'; }
    else if (passed(selDay)) { cls = ' taken'; st = '受付終了'; }
    else if (moving && !!s.g !== moving.group) { cls = ' taken'; st = '変更先の対象外'; }
    else if (!open) { cls = s.full ? ' taken' : ''; st = s.full ? '満' : pub.stopped ? '空き' : '受付前'; }
    else if (moving && s.full) { cls = ' taken'; st = '満'; }
    else {
      off = false;
      if (waits.includes(key)) { cls = ' wait'; st = 'キャンセル待ちを選択'; }
      else if (s.full) { cls = ' taken'; st = '満・キャンセル待ちする'; }
      else if (picked.includes(key)) { cls = ' picked'; st = '選択中'; }
    }
    return '<button type="button" class="slot' + cls + '" data-k="' + key + '"' + (off ? ' disabled' : '') + '><span class="no num">' + (n + 1) + '</span><span class="t num">' + s.t
      + (s.g ? '<br><small>' + GROUP_NAME + '（中学生対象・定員5人・1回3,000円）</small>' : '') + '</span><span class="st">' + st + '</span></button>';
  }).join('');
}

function renderPicks(open) {
  const n = picked.length + waits.length, trial = trialOn();
  $('barBtn').disabled = !n || working; $('barBtn').textContent = moving ? '変更する' : '申し込みへ';
  $('barText').textContent = working ? '順番に受け付けています' : !open ? '受付開始までお待ちください' : moving && n ? '変更先：' + label(picked[0], moving.trial)
    : n ? '選んだ枠：' + picked.length + '件' + (waits.length ? '／キャンセル待ち：' + waits.length + '件' : trial ? '' : '。続けてほかの日も選べます') : selDay ? '空いている時間を選んでください' : '日にちを選んでください';
  $('formSec').hidden = !n || !!moving;
  $('submitBtn').disabled = working;
  $('pickCount').textContent = '選んだ枠（' + n + '件）';
  $('pickSummary').innerHTML = picked.slice().sort(byKey).concat(waits.slice().sort(byKey)).map((k) => {
    const w = waits.includes(k);
    return '<li><span>' + (w ? 'キャンセル待ち　' : '') + esc(label(k, trial)) + (!w && inRow(k, picked) ? '<br><small class="note">2枠続けて</small>' : '') + '</span><button type="button" class="btn sub small" data-unpick="' + k + '">外す</button></li>';
  }).join('');
  $('refBox').hidden = !$('fTrial').checked;
  $('partyNote').hidden = $('fCount').value === '1' || trial || !picked.concat(waits).some((k) => !slotOf(k).g);
}

function renderMine() {
  const list = allMine(), done = list.filter((b) => !b.wait), keys = done.map((b) => b.key);
  $('mySec').hidden = !list.length;
  if (!list.length) return;
  $('myTitle').textContent = done.length ? '予約が完了している日（' + done.length + '件）' : 'キャンセル待ちの日';
  $('dueNote').textContent = phase() === 'after' && !soloOpen() ? '取り消しは、' + dueText() + 'までご自分でできます。日の変更は、空いた枠の受付が始まってからできます。' : '日の変更と取り消しは、' + dueText() + 'までご自分でできます。';
  $('myList').innerHTML = done.concat(list.filter((b) => b.wait)).map((b) => {
    const d = parts(b.key)[0], id = ' data-no="' + esc(b.no) + '" data-t="' + b.token + '"', name = '<br><small class="note">' + esc(b.name) + '（' + esc(b.grade) + '）' + (b.more ? '、' + esc(b.more) : '') + '</small>';
    if (b.wait) return '<li><span class="num">' + esc(label(b.key, b.trial)) + '<br><b class="waitn">キャンセル待ち ' + b.wait + '番目</b><small class="note">空いたら順番に自動で確定します。</small>' + name + '</span><div class="acts"><button type="button" class="btn sub small" data-act="cancel"' + id + '>やめる</button></div></li>';
    const can = d - pub.today >= pub.due;
    return '<li><span class="num">' + esc(label(b.key, b.trial)) + (inRow(b.key, keys) ? '<br><small class="note">2枠続けて</small>' : '') + (b.promoted ? '<br><b class="okt">キャンセル待ちから確定しました</b>' : '') + name + '</span>'
      + (can ? '<div class="acts">' + (!canMove(b) ? '' : '<button type="button" class="btn sub small" data-act="move"' + id + '>日を変える</button>') + '<button type="button" class="btn sub small" data-act="cancel"' + id + '>取り消す</button></div>'
        : '<small class="note late">' + (d < pub.today ? '終了' : '変更の期限を過ぎました。教室へご連絡ください') + '</small>') + '</li>';
  }).join('');
}

/* ---------- actions ---------- */
function showResult(title, html) {
  $('resultTitle').textContent = title; $('resultBox').innerHTML = html; $('resultSec').hidden = false;
  $('resultSec').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function waiting(title) {
  showResult(title, '<div class="res busy"><p><b>順番に受け付けています</b>このまま画面を閉じずにお待ちください。<br>混み合っていると、1分ほどかかることがあります。</p></div>');
}
const row = (kind, head, text, small) => '<div class="res ' + kind + '">' + (ICON[kind] || '') + '<p><b>' + esc(head) + '</b><span class="num">' + esc(text) + '</span>' + (small ? '<br><small class="note">' + esc(small) + '</small>' : '') + '</p></div>';

function keep(r, token) {
  if (r.token) { addToken(r.token); token = r.token; }
  if (token) mine[token] = r.mine;
  if (r.month) setPub(r.month);
}

function checkForm() {
  const f = {
    rid: newRid(), token: tokens[0] || '', name: $('fName').value.trim(), grade: $('fGrade').value, contact: $('fContact').value.trim(), mail: $('fMail').value.trim(), website: $('fWeb').value,
    more: readMore($('fMore')), trial: trialOn(), ref: $('fRef').value.trim(), picks: picked.slice(), waits: waits.slice(),
  };
  const err = peopleError(f);
  $('formErr').textContent = err;
  return err ? null : f;
}

async function send(form) {
  if (working) return;
  working = true;
  store.set(STORE.pending, { at: Date.now(), form });
  if (pub) render();
  waiting('お申し込みの結果');
  try {
    const r = await call('submitBooking', [form]);
    store.set(STORE.pending, null);
    keep(r);
    picked = []; waits = []; $('fTrial').checked = false; $('fRef').value = '';
    drawResult(r, form);
  } catch (e) {
    if (e.known) { store.set(STORE.pending, null); showResult('お申し込みの結果', row('ng', '予約は入っていません', e.message)); refresh(); }
    else showResult('お申し込みの結果', row('ng', 'まだ結果を受け取れていません', e.message) + '<button type="button" class="btn" id="again" style="width:100%;margin-top:10px">もう一度送る</button><p class="note" style="margin-top:6px">同じお申し込みとして送るので、2重には入りません。</p>');
  }
  working = false;
  if (pub) render();
}

function drawResult(r, form) {
  const ok = r.results.filter((x) => x.st === 'ok'), asked = r.results.filter((x) => form.picks.includes(x.key)), got = asked.filter((x) => x.st === 'ok').length;
  const people = form.more.length ? [form.name].concat(form.more.map((x) => x.name)).join('、') : '';
  let h = '';
  if (asked.length) h += '<p class="sum num">' + (got === asked.length ? '予約が完了しました（' + got + '件）' : got ? asked.length + '件のうち' + got + '件の予約が完了しました' : '予約は取れませんでした') + '</p>';
  if (ok.length) h += '<p class="note" style="margin-bottom:8px">上の「予約が完了している日」で、いつでも確かめられます。' + (pub.mail ? 'まもなくメールもお送りします。' : '') + '</p>';
  r.results.forEach((x) => {
    const t = label(x.key, form.trial);
    h += x.st === 'ok' ? row('ok', form.waits.includes(x.key) ? '空いていたので確定しました' : '確定しました', t, people)
      : x.st === 'wait' ? row('wt', 'キャンセル待ちに入りました', t, '空いたら順番に自動で確定' + (pub.mail ? 'し、メールでお知らせします。' : 'します。この画面で確かめられます。')) : row('ng', x.why, t);
  });
  const good = r.results.filter((x) => x.st !== 'ng');
  if (form.trial && good.length) h += row('info', '初回体験の料金は3,000円（税込）です', '', 'お支払いは教室でお願いします。');
  else if (good.some((x) => slotOf(x.key)?.g)) h += row('info', GROUP_NAME + 'は、1人1回3,000円です', '', '回数券は使いません。お支払いは教室でお願いします。');
  if (r.results.some((x) => x.st === 'ng')) h += '<p class="note" style="margin-top:8px">取れなかった枠は、カレンダーから別の枠を選び直すか、同じ枠のキャンセル待ちに入れます。</p>';
  showResult('お申し込みの結果', h);
}

async function doMove() {
  const from = moving, to = picked[0], oldText = label(from.key, from.trial);
  if (working || !to) return;
  working = true; render(); waiting('日の変更');
  try {
    const r = await call('moveBooking', [from.token, from.no, to]);
    keep(r, from.token);
    showResult('日の変更', r.moved ? row('ok', '変更しました', oldText + ' から ' + label(to, from.trial) + ' へ') : row('ng', '変更できませんでした', '選んだ枠は、ひと足先に埋まりました。元の予約はそのままです。'));
  } catch (e) {
    showResult('日の変更', row('ng', e.known ? '変更できませんでした' : 'まだ結果を受け取れていません', e.message, e.known ? '元の予約はそのままです。' : '上の「予約が完了している日」で、いまの予約をお確かめください。'));
    refresh();
  }
  moving = null; picked = []; working = false; render();
}

async function doCancel(btn) {
  if (working || !pressTwice(btn, btn.textContent === 'やめる' ? '本当にやめる' : '本当に取り消す')) return;
  working = true; btn.disabled = true; btn.textContent = '送っています'; $('myErr').textContent = '';
  const was = allMine().find((b) => b.no === btn.dataset.no);
  try {
    keep(await call('cancelBooking', [btn.dataset.t, btn.dataset.no]), btn.dataset.t);
    showResult('取り消し', row('info', was.wait ? 'キャンセル待ちをやめました' : '予約を取り消しました', label(was.key, was.trial)));
  } catch (e) { $('myErr').textContent = e.message; refresh(); }
  working = false; render();
}

/* ---------- loading ---------- */
async function load() {
  const lists = await Promise.all(tokens.map((t) => call('getMine', [t], { onRetry: slow })));
  if (lists.length) lists.forEach((r, i) => { mine[tokens[i]] = r.mine; myWishes[tokens[i]] = r.wishes || []; setPub(r.month); });
  else setPub(await call('getMonth', [], { onRetry: slow }));
}
function slow() { $('loadMsg').textContent = '混み合っています。順番に読み込んでいますので、このままお待ちください。'; }
async function refresh() {
  try { const open = openWas; await load(); if (!working || open !== isOpen()) render(); } catch (e) { /* the next round tries again */ }
}
/** One light request per phone, at a slightly different moment on each, and none while the page is hidden or busy. */
async function keepFresh() {
  for (;;) {
    await sleep(REFRESH_MS * (0.7 + Math.random() * 0.6));
    if (document.hidden || working || !pub) continue;
    try { const m = await postOnce('getMonth', []); if (m.result && !working) { const was = pub.decided; setPub(m.result); if (pub.decided !== was) await refresh(); else render(); } } catch (e) { /* next round */ }
  }
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled || (pub && wishClick(b))) return;
  if (b.dataset.d) { selDay = Number(b.dataset.d); $('slotMsg').textContent = ''; render(); $('slotSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else if (b.dataset.k) pick(b.dataset.k);
  else if (b.dataset.unpick) { picked = picked.filter((k) => k !== b.dataset.unpick); waits = waits.filter((k) => k !== b.dataset.unpick); render(); }
  else if (b.dataset.act === 'cancel') doCancel(b);
  else if (b.dataset.act === 'move') {
    const it = allMine().find((x) => x.no === b.dataset.no);
    if (wishOn()) wish.side = 'group';
    moving = { ...it, group: !!slotOf(it.key).g }; picked = []; waits = []; selDay = null; render(); $('moveNote').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (b.id === 'moveStop') { moving = null; picked = []; render(); }
  else if (b.id === 'again') { const p = store.get(STORE.pending); if (p) resend(p); }
  else if (b.id === 'barBtn') { if (!$('wishArea').hidden) { const f = !working && checkWish(); if (f) askSend('wish', f, () => sendWish(f)); } else if (moving) doMove(); else $('formSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
});
function resend(p) { if (p.kind === 'wish') sendWish(p.form); else send(p.form); }
function pick(key) {
  const d = parts(key)[0], full = slotOf(key).full, list = full ? waits : picked;
  $('slotMsg').textContent = '';
  if (list.includes(key)) list.splice(list.indexOf(key), 1);
  else if (moving) picked = [key];
  else if (trialOn()) { picked = full ? [] : [key]; waits = full ? [key] : []; }
  else if (picked.concat(waits).filter((k) => parts(k)[0] === d).length >= pub.dayMax) $('slotMsg').textContent = '同じ日に取れるのは' + pub.dayMax + '枠までです。';
  else list.push(key);
  render();
}
$('form').addEventListener('submit', (ev) => { ev.preventDefault(); const f = !working && checkForm(); if (f) askSend('book', f, () => send(f)); });
$('wPeople').addEventListener('submit', (ev) => { ev.preventDefault(); const f = !working && checkWish(); if (f) askSend('wish', f, () => sendWish(f)); });
$('fTrial').addEventListener('change', render);
$('wCount').addEventListener('change', () => renderMore($('wMore'), Number($('wCount').value) - 1));
$('fCount').addEventListener('change', () => { renderMore($('fMore'), Number($('fCount').value) - 1); render(); });
window.addEventListener('hashchange', () => { if (takeHash()) refresh(); });

async function start() {
  $('fGrade').innerHTML = $('wGrade').innerHTML = gradeOptions(); $('fCount').innerHTML = $('wCount').innerHTML = countOptions();
  takeHash();
  for (;;) {
    try { await load(); break; } catch (e) { $('loadMsg').textContent = e.message; await sleep(8000); }
  }
  render();
  const p = store.get(STORE.pending);
  if (p && Date.now() - p.at < PENDING_MS) resend(p); else if (p) store.set(STORE.pending, null);
  keepFresh();
}
start();
