/* コーチの画面。URLの # の後ろにある鍵で開く（# の後ろはサーバーの記録に残らない）。 */
const COMMON = ['16:10〜17:20', '17:25〜18:35', '18:40〜19:50', '19:55〜21:05'];
const TYPE_NAMES = { wk: '平日 16:10〜21:05', sp: '冬休み 13:40〜19:50', sat: '土曜 12:40〜21:05', sun: '日曜 14:55〜18:35' };
const REFRESH_MS = 60000;
const KEY = location.hash.slice(1);

let view = null, busy = false, bookKey = '', rid = '';

/* ---------- reading ---------- */
const slotsOf = (d) => view.days[d].slots;
const timeOf = (key) => { const [d, s] = parts(key); return slotsOf(d)[s - 1]; };
const isGroup = (key) => timeOf(key) === GROUP_AT;
const at = (key, st) => view.books.filter((b) => b.day + '-' + b.slot === key && b.st === st);
const seated = (key) => at(key, '確定').reduce((n, b) => n + b.count, 0);
const roomFor = (key, count) => (isGroup(key) ? 5 - seated(key) >= count : !at(key, '確定').length);
const people = (b) => b.name + '（' + b.grade + '）' + (b.more ? '、' + b.more : '');
const days = () => Object.keys(view.days).map(Number);
const keysOf = (d) => slotsOf(d).map((_, i) => d + '-' + (i + 1));

/** Runs one change on the server and redraws from its answer. */
async function act(fn, ...args) {
  if (busy) return false;
  busy = true; document.body.style.cursor = 'progress'; $('err').textContent = '';
  try { view = (await call(fn, [KEY, ...args])).view; return true; }
  catch (e) { const box = $('dlg').open ? $('dlgErr') : $('err'); box.textContent = e.message; return false; }
  finally { busy = false; document.body.style.cursor = ''; render(); }
}

/* ---------- drawing ---------- */
function render() {
  setMonth(view.set.month);
  $('loadMsg').hidden = true; $('body').hidden = false;
  $('title').textContent = 'コーチの画面　' + cal.y + '年' + cal.m + '月';
  const solo = days().flatMap(keysOf).filter((k) => !isGroup(k)), booked = solo.filter((k) => at(k, '確定').length).length;
  $('tTotal').textContent = solo.length; $('tBooked').textContent = booked; $('tLeft').textContent = solo.length - booked; $('tWait').textContent = view.books.filter((b) => b.st === '待ち').length;
  const ph = view.phase, opensAt = ph === 'after' ? W().restAt : view.set.openAt, before = view.now < opensAt;
  $('stText').textContent = view.set.stopped ? '受付を止めています' : ph === 'adjust' ? '希望の受付は終わりました（調整中）' : before ? (ph === 'after' ? '決定済み。空いた枠の受付は ' : '受付前（') + openText(opensAt) + (ph === 'after' ? ' から' : ' に始まります）') : ph === 'wish' ? '希望の受付中（' + openText(W().closeAt) + ' まで）' : ph === 'after' ? '決定済み。空いた枠を先着順で受付中' : '受付中';
  $('stNote').textContent = view.set.stopped ? '保護者の画面には「DMでご連絡ください」のご案内が出ています。入っている予約はそのままです。' : '困ったときは、「受付を止める」で受付だけを止められます。入っている予約は消えません。';
  if (!$('stopBtn').dataset.sure) { $('stopBtn').textContent = view.set.stopped ? '受付を再開する' : '受付を止める'; }
  renderAdjust(); renderAlerts(); renderSheet(); renderToday(); renderPost(); renderSet();
}
function renderAlerts() {
  const free = view.books.filter((b) => b.st === '待ち' && b.day > view.today - 1 && roomFor(b.day + '-' + b.slot, b.count));
  $('alerts').innerHTML = (free.length ? '<div class="notice"><b>空いた枠に、キャンセル待ちの方がいます</b><br><small class="note">直前に空いた枠や上限に届いている方は、自動では確定しません。ご本人に確かめてから確定してください。</small>' + free.map((b) => '<div style="margin-top:8px"><span class="num">' + esc(labelOf(b.day + '-' + b.slot, timeOf(b.day + '-' + b.slot), b.trial)) + '　' + esc(b.name) + ' さん</span> <button type="button" class="btn sub small" data-open="' + esc(b.no) + '">くわしく</button></div>').join('') + '</div>' : '')
    + (view.set.mailOn && view.unsent ? '<div class="notice"><b class="num">まだ送れていないメールが' + view.unsent + '件あります</b><br><small class="note">5分ごとに順番に送ります。時間がたっても減らないときは、予約シートと希望シートの「お知らせ」の列をご確認ください。</small></div>' : '');
}
function cellHTML(key) {
  const ok = at(key, '確定'), wait = at(key, '待ち'), group = isGroup(key);
  return (group ? '<b>' + GROUP_NAME + '　<span class="num">' + seated(key) + '/5人</span></b>' : '')
    + ok.map((b) => '<button type="button" class="cell" data-open="' + esc(b.no) + '">' + (b.trial ? '<span class="tag-t">初回体験</span><br>' : '') + esc(b.name) + ' <small class="note">' + esc(b.grade) + (b.count > 1 ? '・計' + b.count + '人' : '') + '</small></button>').join('')
    + (roomFor(key, 1) ? '<button type="button" class="cell free" data-new="' + key + '" aria-label="' + esc(labelOf(key, timeOf(key))) + ' に予約を入れる">' + (group ? '＋入れる' : '空き') + '</button>' : '')
    + wait.map((b, i) => '<button type="button" class="cell waitn" data-open="' + esc(b.no) + '">待ち' + (i + 1) + ' ' + esc(b.name) + '</button>').join('');
}
function renderSheet() {
  $('sheet').innerHTML = '<thead><tr><th>日</th><th>コーチ</th><th>16:10より前</th>' + COMMON.map((t) => '<th class="num">' + t + '</th>').join('') + '</tr></thead><tbody>' + days().map((d) => {
    const day = view.days[d], head = '<td class="num">' + d + '（' + dow(d) + '）</td>';
    if (day.coach === 'off') return '<tr class="offrow">' + head + '<td colspan="6">休み</td></tr>';
    const early = keysOf(d).filter((k) => !COMMON.includes(timeOf(k)));
    return '<tr>' + head + '<td><i class="chip c-' + day.coach + '">' + COACH[day.coach] + '</i></td>'
      + (early.length ? '<td>' + early.map((k) => '<div class="early"><small class="num">' + timeOf(k) + '</small><br>' + cellHTML(k) + '</div>').join('') + '</td>' : '<td class="none">—</td>')
      + COMMON.map((t) => { const i = day.slots.indexOf(t); return i < 0 ? '<td class="none">—</td>' : '<td>' + cellHTML(d + '-' + (i + 1)) + '</td>'; }).join('') + '</tr>';
  }).join('') + '</tbody>';
}
function renderToday() {
  const open = days().filter((d) => view.days[d].coach !== 'off'), was = Number($('day').value);
  const d = open.includes(was) ? was : open.find((x) => x >= view.today) || open[0];
  if (!d) { $('dayText').value = $('whoText').value = ''; return; }
  $('day').innerHTML = open.map((x) => '<option value="' + x + '"' + (x === d ? ' selected' : '') + '>' + cal.m + '月' + x + '日（' + dow(x) + '）' + COACH[view.days[x].coach] + '</option>').join('');
  let n = 0, free = 0;
  const lines = keysOf(d).map((k) => {
    const ok = at(k, '確定'), t = timeOf(k), mark = CIRCLED[parts(k)[1]] + ' ';
    const who = (b) => people(b) + (b.trial ? '【初回体験】' : '') + (b.ref ? 'ご紹介：' + b.ref + ' さん' : '');
    if (isGroup(k)) return mark + t + '　' + GROUP_NAME + '（' + seated(k) + '/5人）' + ok.map((b) => '\n　　' + who(b)).join('');
    if (ok.length) n++; else free++;
    return mark + (ok[0] && ok[0].trial ? trialTime(t) : t) + '　' + (ok[0] ? who(ok[0]) : '空き');
  });
  $('dayText').value = '【' + cal.m + '/' + d + '（' + dow(d) + '）' + COACH[view.days[d].coach] + 'コーチ 本日のご予約】\n\n' + lines.join('\n') + '\n\n個人の予約 ' + n + '件／空き ' + free + '件';
  const list = view.books.filter((b) => b.st === '確定' && b.day === d).sort((a, b) => a.slot - b.slot), keep = $('who').value;
  $('who').innerHTML = list.map((b) => '<option value="' + esc(b.no) + '"' + (b.no === keep ? ' selected' : '') + '>' + CIRCLED[b.slot] + ' ' + esc(b.name) + (b.contact ? '（' + esc(b.contact) + '）' : '') + '</option>').join('') || '<option value="">この日の予約はありません</option>';
  renderWho();
}
function renderWho() {
  const b = view.books.find((x) => x.no === $('who').value);
  $('whoText').value = !b ? '' : b.name + ' さんの保護者さま\n\n今日のレッスンのお知らせです。\n\n' + labelOf(b.day + '-' + b.slot, timeOf(b.day + '-' + b.slot), b.trial) + '\n' + COACH[view.days[b.day].coach] + 'コーチ\n\n遅れるときやお休みのときは、早めにご連絡ください。\nBaseball Hero Academy';
}
/** A post about the free slots, by the same rule as the parents' page: not past, and nobody waiting for it. */
function renderPost() {
  const stop = view.set.stopped ? '受付を止めているあいだは、お知らせを作りません。' : undecided() ? '日程を決定すると、空いた枠のお知らせを作れます。' : '';
  $('postWait').hidden = !stop; $('postWait').textContent = stop; $('postBox').hidden = !!stop;
  if (stop) return;
  const ahead = days().filter((d) => d > view.today && view.days[d].coach !== 'off'), many = new Set(days().map((d) => view.days[d].coach).filter((c) => c !== 'off')).size > 1;
  const line = (d, what) => '📅 ' + cal.m + '月' + d + '日（' + dow(d) + '）' + what + (many ? '　' + COACH[view.days[d].coach] + 'コーチ' : '');
  const solo = ahead.map((d) => [d, keysOf(d).filter((k) => !isGroup(k) && roomFor(k, 1) && !at(k, '待ち').length)]).filter((x) => x[1].length).map(([d, ks]) => line(d, ks.map((k) => timeOf(k).split('〜')[0] + '〜').join('／')));
  const group = ahead.filter((d) => keysOf(d).some((k) => isGroup(k) && roomFor(k, 1))).map((d) => line(d, GROUP_AT));
  const url = view.set.pageUrl, block = (name, lines, opensAt) => (lines.length ? '【' + name + '】\n' + lines.join('\n') + '\n' + (view.now < opensAt ? openText(opensAt) + 'から、先着順で受け付けます。' : '先着順で受け付けています。') + '\n\n' : '');
  $('postText').value = '⚾️ ' + cal.m + '月のレッスン 空き枠のお知らせ ⚾️\n\nいつもBaseball Hero Academyをご利用いただき、ありがとうございます！\n\n'
    + block('個人レッスン', solo, W() ? W().restAt : view.set.openAt) + block(GROUP_NAME, group, view.set.openAt)   // the group is open from the first day
    + (solo.length || group.length ? 'ご覧になったときには、埋まっている場合があります。' : cal.m + '月の枠は、すべて埋まりました。')
    + (url ? '\n\n▼お申し込みはこちら\n' + url : '');
  $('postLink').hidden = !url; $('postUrl').value = url;
}
function renderSet() {
  const times = [['openAt', view.set.openAt, true], ['closeAt', W() && W().closeAt, undecided()], ['restAt2', W() && W().restAt, view.phase === 'after']];
  times.forEach(([id, ms, on]) => { $(id + 'Box').hidden = !on; if (on && ms && document.activeElement !== $(id)) $(id).value = inputTime(ms); });
  $('setList').innerHTML = days().map((d) => {
    const day = view.days[d], used = view.books.filter((b) => b.day === d), i = COMMON.indexOf(day.slots[day.slots.length - 1]), next = i < 0 ? '' : COMMON[i + 1], n = day.slots.length;
    const opts = (list, now) => Object.entries(list).map(([k, v]) => '<option value="' + k + '"' + (k === now ? ' selected' : '') + '>' + v + '</option>').join('');
    const lastUsed = used.some((b) => b.slot === n);
    return '<div class="setrow"><span class="num">' + cal.m + '/' + d + '（' + dow(d) + '）</span><select data-set="coach" data-d="' + d + '" aria-label="' + d + '日のコーチ"' + (used.length ? ' disabled' : '') + '>' + opts(COACH, day.coach) + '</select>'
      + '<select data-set="type" data-d="' + d + '" aria-label="' + d + '日の時刻表"' + (used.length || day.coach === 'off' ? ' disabled' : '') + '>' + opts(TYPE_NAMES, day.type) + '</select>'
      + (next || day.extra.length ? '<div class="addslot">' + (next ? '<button type="button" class="btn sub small" data-add="' + d + '">＋' + (n + 1) + '枠目を追加（' + next + '）</button>' : '')
        + (day.extra.length ? '<button type="button" class="btn sub small" data-cut="' + d + '"' + (lastUsed ? ' disabled' : '') + '>追加した' + n + '枠目をやめる' + (lastUsed ? '（予約あり）' : '') + '</button>' : '') + '</div>' : '') + '</div>';
  }).join('');
}

/* ---------- dialogs ---------- */
function openDialog(html) { $('dlgBody').innerHTML = html + '<p class="note err" id="dlgErr" role="alert"></p>'; if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0; }
const closeBtn = '<button type="button" class="btn sub" data-close style="margin-top:12px">閉じる</button>';
function openBook(no) {
  const b = view.books.find((x) => x.no === no), key = b.day + '-' + b.slot, wait = b.st === '待ち';
  const line = (k, v) => (v ? '<div><small>' + k + '</small>' + esc(v) + '</div>' : '');
  openDialog('<h3 class="num">' + esc(labelOf(key, timeOf(key), b.trial)) + '</h3>' + (wait ? '<span class="tag wait">キャンセル待ち</span>' : '<span class="tag done">確定</span>')
    + '<div class="dl">' + line('お名前', people(b)) + line('Instagram', b.contact) + line('メール', b.mail) + line('ご紹介者', b.ref) + line('メモ', b.memo) + line('予約番号', b.no) + '</div>'
    + (wait && roomFor(key, b.count) ? '<p><button type="button" class="btn" data-promote="' + esc(no) + '">この方で確定する</button></p>' : '')
    + (view.set.pageUrl ? '<p class="note">この方専用のページです。ご本人だけに送ってください。日の変更と取り消しができます。</p><p><button type="button" class="btn sub small" data-link="' + esc(no) + '">専用リンクをコピー</button> <span class="note" role="status"></span></p>' : '')
    + '<p style="margin-top:14px"><button type="button" class="btn sub small" data-cancel="' + esc(no) + '">' + (wait ? 'キャンセル待ちから外す' : 'この予約を取り消す') + '</button></p>' + closeBtn);
}
function openNew(key) {
  bookKey = key; rid = newRid();
  const wait = at(key, '待ち');
  openDialog('<form id="nForm" novalidate><h3 class="num">' + esc(labelOf(key, timeOf(key))) + '</h3><p class="note">手で予約を入れます。受付が始まる前でも入れられ、保護者の画面では「満」に変わります。</p>'
    + (wait.length ? '<p class="note err">この枠には、キャンセル待ちの方が' + wait.length + '人います。</p>' : '')
    + '<div class="field"><label for="nName">選手のお名前</label><input id="nName" maxlength="30" autocomplete="off"></div>'
    + '<div class="field"><label for="nGrade">学年</label><select id="nGrade">' + gradeOptions() + '</select></div><div class="field"><label for="nCount">参加人数</label><select id="nCount">' + countOptions() + '</select></div><div id="nMore"></div>'
    + '<div class="field"><label for="nContact">Instagramのお名前（任意）</label><input id="nContact" maxlength="60" autocomplete="off" autocapitalize="off"></div>'
    + '<div class="field"><label for="nMail">メールアドレス（任意）</label><input id="nMail" type="email" maxlength="120" autocomplete="off"></div>'
    + '<label class="check"><input type="checkbox" id="nTrial"><span>初回体験レッスン</span></label>'
    + '<button class="btn" type="submit" style="width:100%;margin-top:12px">予約を入れる</button></form>' + closeBtn);
}
async function saveNew() {
  const f = { rid, key: bookKey, name: $('nName').value.trim(), grade: $('nGrade').value, contact: $('nContact').value.trim(), mail: $('nMail').value.trim(), trial: $('nTrial').checked, more: readMore($('nMore')) };
  $('dlgErr').textContent = '送っています。';
  if (await act('adminBook', f)) $('dlg').close();
}

/* ---------- events ---------- */
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled || (view && adjustClick(b))) return;
  const t = b.dataset;
  if (t.tab) { showTab(t.tab); if (t.tab === 'tPost') refresh(); }
  else if (t.open) openBook(t.open);
  else if (t.new) openNew(t.new);
  else if (t.close !== undefined) $('dlg').close();
  else if (t.copy) copyText($(t.copy).value, b.nextElementSibling);
  else if (t.link) copyText(view.set.pageUrl + '#' + view.books.find((x) => x.no === t.link).token, b.nextElementSibling);
  else if (t.promote) { if (await act('adminPromote', t.promote)) $('dlg').close(); }
  else if (t.cancel) { if (pressTwice(b, '本当に取り消す') && await act('adminCancel', t.cancel)) $('dlg').close(); }
  else if (t.add) act('adminDay', t.add, { add: 1 });
  else if (t.cut) act('adminDay', t.cut, { cut: 1 });
  else if (b.id === 'stopBtn') {
    const stopped = !view.set.stopped;
    if (pressTwice(b, stopped ? '本当に止める' : '本当に再開する')) { delete t.sure; b.classList.remove('sure'); b.textContent = '送っています'; act('adminSet', { stopped }); }
  } else if (t.time) {
    const ms = new Date($(t.time).value + ':00+09:00').getTime(), msg = b.nextElementSibling;
    if (!ms) { msg.textContent = '日時を入れてください。'; return; }
    msg.textContent = '';
    if (await act('adminSet', { [t.time.replace('2', '')]: ms })) msg.textContent = openText(ms) + ' に変えました。';
  }
});
function showTab(id) {
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === id)));
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.id === id));
}
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'prioSlots') {
    if (adjusting() && W().edited && !window.confirm('手で直した分は消えて、下書きを作り直します。よろしいですか？')) { t.blur(); render(); return; }
    const n = Number(t.value); t.blur(); redo('adminSet', { prioSlots: n }); return;
  }
  if (t.id === 'day') renderToday();
  else if (t.id === 'who') renderWho();
  else if (t.id === 'nCount') renderMore($('nMore'), Number(t.value) - 1);
  else if (t.dataset.set) { const day = view.days[t.dataset.d]; act('adminDay', t.dataset.d, { coach: day.coach, type: day.type, [t.dataset.set]: t.value }); }
});
document.addEventListener('submit', (ev) => { ev.preventDefault(); if (ev.target.id === 'aForm') saveWish(); else saveNew(); });
window.addEventListener('hashchange', () => location.reload());

async function start() {
  if (!KEY) { $('loadMsg').textContent = 'この画面は、コーチ専用のURLから開いてください。'; return; }
  try { view = (await call('adminLoad', [KEY])).view; if (undecided()) showTab('tPlan'); render(); } catch (e) { $('loadMsg').textContent = e.message; return; }
  document.addEventListener('visibilitychange', refresh);   // back from another app: do not wait for the next round
  for (;;) { await sleep(REFRESH_MS); await refresh(); }
}
/** Brings in what families did meanwhile. Never while the coach is in the middle of something. */
async function refresh() {
  const idle = () => !document.hidden && !busy && !saving && !dirty && !$('dlg').open && !document.querySelector('[data-sure]');
  if (!idle()) return;
  const was = view;
  try { const r = await postOnce('adminLoad', [KEY]); if (r.result && idle() && view === was) { view = r.result.view; render(); } } catch (e) { /* next round */ }
}
start();
