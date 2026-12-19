/* コーチの画面のうち、希望を見て決めるところ。入れ替えは画面ですぐ変わり、保存は裏で行う。 */
let draft = {}, undo = [], told = '', side = 'aDays', cellKey = '', wishRid = '';
const BACK = '1つ前に戻しました。', TOLD_MS = 4000;
let saving = null, dirty = false, saveErr = '';   // saving = the promise of the save under way

const W = () => view.wish;
const undecided = () => !!W() && view.phase !== 'after';
const adjusting = () => view.phase === 'adjust';
const person = (id) => W().list.find((p) => p.id === id);
const gotOf = (p) => heldBy(draft, p.id);
const whyNot = (p, k) => (W().open[k] ? blocked(draft, p, k, W().dayMax) : '予約が入っています');
const promised = (p) => Math.min(W().prioSlots, p.want);
const solos = () => days().flatMap(keysOf).filter((k) => !isGroup(k));
const full = (k) => labelOf(k, timeOf(k));
const brief = (k) => { const d = parts(k)[0]; return d + '日（' + dow(d) + '）' + timeOf(k).split('〜')[0] + '〜'; };
const rank = (p, k) => '第' + (p.wishes.indexOf(k) + 1) + '希望';
const who = (p) => esc(p.name) + '（' + esc(p.grade) + (p.count > 1 ? '・計' + p.count + '人' : '') + '）';
/** 1 = the earliest. Withdrawn wishes are not in the list, so the numbers have no gaps. */
const turnOf = (p) => '受付' + (W().list.filter((x) => Number(x.id.slice(1)) < Number(p.id.slice(1))).length + 1) + '番目';
const mark = (p) => (p.prio ? ' <span class="tag wait">優先</span>' : '');
/** The best wish this person could still get if they gave up slot k. */
const spare = (p, k) => { const rest = { ...draft }; delete rest[k]; return p.wishes.find((x) => x !== k && !rest[x] && W().open[x] && !blocked(rest, p, x, W().dayMax)); };
const behind = (a, b) => gotOf(a).length / a.want - gotOf(b).length / b.want;

/** Called whenever a fresh view arrives. Local changes not yet saved win over it. */
function takeView() {
  if (!W() || saving || dirty) return;
  if (JSON.stringify(Object.entries(draft).sort()) !== JSON.stringify(Object.entries(W().plan).sort())) undo = [];
  draft = { ...W().plan };
}

/* ---------- saving behind the screen ---------- */
function change(text, work) {
  undo.push({ ...draft });
  work(); told = text;
  save();
}
function save() {
  dirty = true; saveErr = '';
  if ($('dlg').open) $('dlg').close();
  if (!saving) saving = saveLoop().finally(() => { saving = null; takeView(); render(); if (told === BACK && !undo.length) setTimeout(() => { if (told === BACK && !undo.length) { told = ''; render(); } }, TOLD_MS); });
  render();
}
async function saveLoop() {
  while (dirty) {
    dirty = false;
    try { view = (await call('adminPlan', [KEY, W().ver, { ...draft }])).view; } catch (e) {
      if (!e.known) { dirty = true; saveErr = e.message; return; }
      told = ''; undo = []; saveErr = '';   // somebody else changed it: show theirs
      $('err').textContent = e.message.replace('画面を読み込み直してください。', 'いまの内容を表示しました。直前の入れ替えは入っていません。');
      try { view = (await call('adminLoad', [KEY])).view; } catch (e2) { /* the next refresh brings it */ }
      dirty = false;
      return;
    }
  }
}
/** Every other action waits until the plan is stored. Returns false if that did not work. */
async function settled() {
  if (dirty && !saving) save();
  if (saving) await saving;
  return !dirty;
}
window.addEventListener('beforeunload', (ev) => { if (saving || dirty) ev.preventDefault(); });

/* ---------- drawing ---------- */
function renderAdjust() {
  const on = undecided();
  $('planTab').hidden = !on; $('tilesBook').hidden = on;
  $('sheetNote').hidden = !on;
  if (!on) { if ($('tPlan').classList.contains('on')) showTab('tSheet'); return; }
  takeView();
  const all = W().list, none = all.filter((p) => !gotOf(p).length), done = all.filter((p) => gotOf(p).length === p.want), able = Object.keys(W().open), adj = adjusting();
  $('aState').textContent = adj ? '受付は終わりました。下書きができています' : view.phase === 'wish' ? '希望を受け付けています（' + openText(W().closeAt) + ' まで）' : '受付前です（' + openText(view.set.openAt) + ' から）';
  $('aNote').textContent = adj ? '入れ替えて、よければ「決定」を押してください。押すまで、保護者には何も届きません。' : '締め切りになると、下書きが自動でできます。';
  $('fixBtn').hidden = !adj; $('fixBtn').disabled = !all.length;
  const tiles = adj ? [['申し込み', all.length + '人'], ['希望の回数どおり', done.length + '人'], ['1回も入っていない', none.length + '人'], ['空いている枠', able.filter((k) => !draft[k]).length + '／' + able.length]]
    : [['申し込み', all.length + '人'], ['希望の回数の合計', all.reduce((n, p) => n + p.want, 0) + '回'], ['個人の枠', able.length + '枠'], ['希望が0人の枠', able.filter((k) => !all.some((p) => p.wishes.includes(k))).length + '枠']];
  $('aTiles').innerHTML = tiles.map(([a, b], i) => (adj && i === 2 && none.length ? '<button type="button" class="tile short" data-short><small>' + a + '</small><b class="num">' + b + '</b><small>押すと、その人が出ます</small></button>' : '<div class="tile"><small>' + a + '</small><b class="num">' + b + '</b></div>')).join('');
  $('aTold').innerHTML = !adj || (!told && !undo.length && !saveErr && !saving) ? '' : '<div class="notice" role="status">' + (told || '入れ替えた内容があります。') + '<br><small class="note">' + (saveErr ? '<b class="err">まだ保存できていません。</b>' + esc(saveErr) : saving || dirty ? '保存しています。' : '保存しました。') + '</small>'
    + (saveErr ? ' <button type="button" class="btn sub small" id="saveAgain">もう一度保存する</button>' : '') + (undo.length ? ' <button type="button" class="btn sub small" id="undoBtn">1つ前に戻す</button>' : '') + '</div>';
  $('remakeBtn').hidden = !adj || (!W().edited && !dirty && !saving);
  document.querySelectorAll('[data-aside]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aside === side)));
  ['aDays', 'aPeople'].forEach((id) => { $(id).hidden = id !== side; });
  if (side === 'aDays') renderDays(all, adj); else renderPeople(all, adj);
}
function renderDays(all, adj) {
  const list = days().filter((d) => slotsOf(d).length), most = Math.max(1, ...list.map((d) => slotsOf(d).length));
  $('aDaysNote').textContent = adj ? '枠を押すと、そこを希望している人が出ます。押して入れ替えられます。' : '枠ごとの、希望している人の数です。押すと、お名前が出ます。';
  $('aSheet').innerHTML = '<tr><th>日にち</th>' + Array.from({ length: most }, (_, i) => '<th>' + (i + 1) + '枠目</th>').join('') + '</tr>' + list.map((d) => '<tr><td class="num">' + d + '日（' + dow(d) + '）<br><i class="chip c-' + view.days[d].coach + '">' + COACH[view.days[d].coach] + '</i></td>' + Array.from({ length: most }, (_, i) => {
    const t = slotsOf(d)[i], k = d + '-' + (i + 1);
    if (!t) return '<td class="none blank">—</td>';
    const top = '<small class="num">' + t.split('〜')[0] + '〜</small><br>';
    if (isGroup(k)) return '<td class="none">' + top + '<small>硬式グループ</small></td>';
    if (!W().open[k]) return '<td class="none">' + top + '<small>' + (at(k, '確定').map((b) => esc(b.name)).join('、') || '終了') + (at(k, '確定').length ? '<br>予約済み' : '') + '</small></td>';
    const p = draft[k] && person(draft[k]), n = all.filter((x) => x.wishes.includes(k) && x.id !== draft[k]).length;
    return '<td><button type="button" class="cell' + (p || !adj ? '' : ' free') + '" data-acell="' + k + '">' + top + (p ? esc(p.name) + mark(p) + '<br><small>' + rank(p, k) + (n ? '・ほか' + n + '人' : '') + '</small>' : (adj ? '空き' + (n ? '<br><small>希望' + n + '人</small>' : '') : n ? '<span>希望<b class="num">' + n + '</b>人</span>' : '<small>希望なし</small>')) + '</button></td>';
  }).join('') + '</tr>').join('');
}
function renderPeople(all, adj) {
  const vip = all.filter((p) => p.prio), less = vip.filter((p) => gotOf(p).length < promised(p)), hold = vip.reduce((n, p) => n + promised(p), 0);
  const options = Array.from({ length: WISH_TOP + 1 }, (_, n) => '<option value="' + n + '"' + (n === W().prioSlots ? ' selected' : '') + '>' + (n ? n + '枠' : '0枠（使わない）') + '</option>').join('');
  if (document.activeElement !== $('prioSlots')) $('prioSlots').innerHTML = options;
  $('prioText').innerHTML = !W().prioSlots ? 'いまは優先を使っていません。印が付いていても、全員同じ決まりで割り当てます。'
    : '優先の方 <b class="num">' + vip.length + '人</b>・先に決める枠は最大 <b class="num">' + hold + '枠</b>（全' + Object.keys(W().open).length + '枠のうち）。' + (adj && less.length ? '<br><b class="err">先に決める枠に届いていない方：' + less.map((p) => esc(p.name)).join('、') + '</b>' : '');
  $('aPeopleNote').textContent = adj ? '優先の方、希望の回数に足りない方の順です。緑の点線の枠は空いていて、押すと入ります。' : '優先の印は、いま付けても、締め切りのあとに付けてもかまいません。翌月にも引き継ぎます。';
  $('aList').innerHTML = !all.length ? '<p class="note">まだ希望は届いていません。</p>' : [...all].sort((a, b) => b.prio - a.prio || behind(a, b)).map((p) => {
    const got = gotOf(p);
    return '<div class="pc' + (adj && !got.length ? ' short' : '') + '"><h4>' + who(p) + mark(p) + '<em class="num">' + turnOf(p) + '・' + p.want + '回希望' + (adj ? ' → <b>' + got.length + '回</b>' : '') + '</em></h4><div class="foot" style="margin-top:6px"><button type="button" class="pr" data-prio="' + esc(p.id) + '" aria-pressed="' + p.prio + '">' + (p.prio ? '優先を外す' : '優先にする') + '</button><button type="button" class="pr" data-info="' + esc(p.id) + '">くわしく</button></div><div class="ws">' + p.wishes.map((k, i) => {
      const t = '<small>第' + (i + 1) + '希望</small>' + brief(k);
      if (!adj) return '<span class="w num">' + t + '</span>';
      if (got.includes(k)) return '<span class="w got num">' + t + '<small>決まり</small></span>';
      if (draft[k]) return '<button type="button" class="w taken num" data-acell="' + k + '">' + t + '<small>' + esc(person(draft[k]).name) + 'さん</small></button>';
      const why = whyNot(p, k);
      return why ? '<span class="w num">' + t + '<small>' + (W().open[k] ? '空き' : '予約済み') + '</small></span>' : '<button type="button" class="w free num" data-put="' + esc(p.id) + '|' + k + '">' + t + '<small>空き・入れる</small></button>';
    }).join('') + '</div></div>';
  }).join('');
}

/* ---------- dialogs ---------- */
function openCell(k) {
  const now = draft[k] && person(draft[k]), adj = adjusting(), others = W().list.filter((p) => p.wishes.includes(k) && p.id !== draft[k]).sort((a, b) => b.prio - a.prio || behind(a, b) || a.wishes.indexOf(k) - b.wishes.indexOf(k));
  const count = (p) => p.want + '回希望' + (adj ? 'のうち' + gotOf(p).length + '回' : '') + '・' + turnOf(p);
  const next = now && spare(now, k);
  cellKey = k;
  openDialog('<h3 class="num">' + esc(full(k)) + '</h3>' + (adj ? '<p>いま：<b>' + (now ? who(now) + '</b>' + mark(now) + '　' + rank(now, k) + '・' + count(now) : '空き</b>') + '</p>' : '')
    + (adj && now && others.length ? '<p class="after">替えると、' + esc(now.name) + 'さんは<b class="num">' + (gotOf(now).length - 1) + '回</b>になります。' + (next ? rank(now, next) + 'の' + brief(next) + 'が空いているので、続けて入れられます。' : 'ほかの希望に、いま入れられる空きはありません。') + '</p>' : '')
    + '<p class="note" style="margin-top:12px">' + (others.length ? 'この枠を希望している' + (now ? 'ほかの' : '') + '人' : 'この枠を希望している' + (now ? 'ほかの' : '') + '人はいません。') + '</p>'
    + others.map((p) => { const why = adj ? whyNot(p, k) : ''; return '<div class="choice"><span>' + who(p) + mark(p) + '<br><small class="note num">' + rank(p, k) + '・' + count(p) + (why ? '・' + why : '') + '</small></span>' + (!adj || why ? '' : '<button type="button" class="btn small" data-swap="' + esc(p.id) + '">' + (now ? 'この人に替える' : 'この人を入れる') + '</button>') + '</div>'; }).join('')
    + '<div class="foot">' + (now ? '<button type="button" class="btn sub" data-clear>空きにする</button>' : '') + '<button type="button" class="btn sub" data-close>閉じる</button></div>');
}
/** When somebody loses a slot, another free one of theirs can be given on the spot. */
function offer(p) {
  const k = p.wishes.find((x) => !draft[x] && !whyNot(p, x)), low = p.prio && gotOf(p).length < promised(p) ? '<br><b>' + esc(p.name) + 'さんは優先の方ですが、' + promised(p) + '枠を下回ります。</b>' : '';
  return low + '<br>' + (k ? esc(p.name) + 'さんは、' + rank(p, k) + 'の' + brief(k) + 'が空いています。<button type="button" class="btn sub small" data-put="' + esc(p.id) + '|' + k + '">ここに入れる</button>' : esc(p.name) + 'さんの希望で、いま入れられる空きはありません。');
}
function openInfo(id) {
  const p = person(id), line = (k, v) => (v ? '<div><small>' + k + '</small>' + esc(v) + '</div>' : '');
  openDialog('<h3>' + esc(p.name) + ' さん' + mark(p) + '</h3><div class="dl">' + line('学年', p.grade) + line('一緒に受ける方', p.more) + line('受けたい回数', p.want + '回') + line('希望', p.wishes.map(brief).join(' → ')) + line('Instagram', p.contact) + line('メール', p.mail) + line('メモ', p.memo) + line('受付', turnOf(p) + '（' + p.id + '）') + '</div>'
    + (view.set.pageUrl ? '<p class="note">この方専用のページです。ご本人だけに送ってください。</p><p><button type="button" class="btn sub small" data-wlink="' + esc(id) + '">専用リンクをコピー</button> <span class="note" role="status"></span></p>' : '')
    + '<p style="margin-top:14px"><button type="button" class="btn sub small" data-unwish="' + esc(id) + '">この希望を取り下げる</button></p>' + closeBtn);
}
function openWish() {
  wishRid = newRid();
  const opts = '<option value="">選ばない</option>' + solos().filter((k) => W().open[k]).map((k) => '<option value="' + k + '">' + esc(full(k)) + '</option>').join('');
  openDialog('<form id="aForm" novalidate><h3>希望を手で足す</h3><p class="note">DMなどで届いた希望を入れます。締め切りのあとでも、決定の前なら入れられます。</p>'
    + '<div class="field"><label for="nName">選手のお名前</label><input id="nName" maxlength="30" autocomplete="off"></div><div class="field"><label for="nGrade">学年</label><select id="nGrade">' + gradeOptions() + '</select></div>'
    + '<div class="field"><label for="nCount">参加人数</label><select id="nCount">' + countOptions() + '</select></div><div id="nMore"></div>'
    + '<div class="field"><label for="nContact">Instagramのお名前（任意）</label><input id="nContact" maxlength="60" autocomplete="off" autocapitalize="off"></div><div class="field"><label for="nMail">メールアドレス（任意）</label><input id="nMail" type="email" maxlength="120" autocomplete="off"></div>'
    + '<div class="field"><label for="nWant">受けたい回数</label><select id="nWant">' + Array.from({ length: WISH_TOP }, (_, i) => '<option value="' + (i + 1) + '">' + (i + 1) + '回</option>').join('') + '</select></div>'
    + Array.from({ length: WISH_TOP }, (_, i) => '<div class="field"><label for="nW' + i + '">第' + (i + 1) + '希望</label><select id="nW' + i + '" data-nw>' + opts + '</select></div>').join('')
    + '<button class="btn" type="submit" style="width:100%;margin-top:12px">希望を足す</button></form>' + closeBtn);
}
async function saveWish() {
  const picks = Array.from(document.querySelectorAll('[data-nw]'), (x) => x.value).filter(Boolean);
  const f = { rid: wishRid, name: $('nName').value.trim(), grade: $('nGrade').value, contact: $('nContact').value.trim(), mail: $('nMail').value.trim(), more: readMore($('nMore')), want: Number($('nWant').value), wishes: [...new Set(picks)] };
  $('dlgErr').textContent = '送っています。';
  if (await act('adminWish', f)) $('dlg').close();
}
const inputTime = (ms) => new Date(ms + 9 * 36e5).toISOString().slice(0, 16);   // always Japan time
async function openFix() {
  if (!(await settled())) return;
  const all = W().list, none = all.filter((p) => !gotOf(p).length), mails = new Set(all.filter((p) => p.mail).map((p) => p.token)).size, noMail = all.filter((p) => !p.mail);
  const noon = new Date(inputTime(view.now).slice(0, 10) + 'T12:00:00+09:00').getTime() + 864e5;
  openDialog('<h3>この内容で決定しますか？</h3><p>' + all.length + '人の希望から、<b class="num">' + Object.keys(draft).length + '枠</b>を予約に入れます。保護者の画面に、結果が出ます。</p>'
    + (none.length ? '<div class="notice" style="margin-top:10px"><b>1回も入っていない方が' + none.length + '人います</b><br>' + none.map((p) => esc(p.name)).join('、') + '</div>' : '')
    + '<p class="note" style="margin-top:10px">' + (view.set.mailOn ? '結果のメールを' + mails + '通、順番に送ります（今日あと' + W().quota + '通まで送れます）。' + (W().quota !== null && mails > W().quota ? '<b class="err">足りない分は、明日以降に送られます。</b>' : '') : '「メールを送る」が「いいえ」のため、メールは送りません。') + (noMail.length ? '<br>メールアドレスがない方：' + noMail.map((p) => esc(p.name)).join('、') : '') + '</p>'
    + '<div class="field"><label for="restAt">空いた枠を、先着順で受け始める日時</label><input id="restAt" type="datetime-local" value="' + inputTime(noon) + '"></div>'
    + '<p class="note" style="margin-top:10px">決定したあとは、下書きには戻せません。直すときは、予約表から取り消しと手入力で行います。</p><div class="foot"><button type="button" class="btn" data-fix>決定する</button><button type="button" class="btn sub" data-close>まだ直す</button></div>');
}

/* ---------- events ---------- */
/** Returns true when the click belonged to this part. */
function adjustClick(b) {
  const x = b.dataset;
  if (x.aside) { side = x.aside; render(); } else if ('short' in x) { side = 'aPeople'; render(); $('aPeopleNote').scrollIntoView({ block: 'start' }); } else if (x.acell) openCell(x.acell);
  else if (x.put) { const [id, k] = x.put.split('|'); change(esc(person(id).name) + 'さんを、' + brief(k) + 'に入れました。', () => { draft[k] = id; }); }
  else if (x.swap) {
    const k = cellKey, out = draft[k] && person(draft[k]);
    change('', () => { draft[k] = x.swap; });
    told = esc(person(x.swap).name) + 'さんを、' + brief(k) + 'に入れました。' + (out ? offer(out) : ''); render();
  } else if ('clear' in x) { const k = cellKey, out = person(draft[k]); change(esc(out.name) + 'さんを外し、' + brief(k) + 'を空きにしました。', () => { delete draft[k]; }); }
  else if (b.id === 'undoBtn') { draft = undo.pop(); told = BACK; save(); }
  else if (b.id === 'saveAgain') save();
  else if (x.prio) remake(b, 'adminPrio', x.prio, !person(x.prio).prio);
  else if (b.id === 'remakeBtn') { if (pressTwice(b, '手直しを消して作り直す')) redo('adminRemake'); }
  else if (x.info) openInfo(x.info);
  else if (x.wlink) copyText(view.set.pageUrl + '#' + person(x.wlink).token, b.nextElementSibling);
  else if (x.unwish) { if (pressTwice(b, '本当に取り下げる')) redo('adminUnwish', x.unwish); }
  else if (b.id === 'wishNew') openWish();
  else if (b.id === 'fixBtn') openFix();
  else if ('fix' in x) decide();
  else return false;
  return true;
}
/** Marks and the number of slots start the draft over, so ask once more when there is handiwork to lose. */
function remake(b, fn, ...args) {
  if (adjusting() && (W().edited || dirty || saving) && !pressTwice(b, '手直しを消して作り直す')) return;
  redo(fn, ...args);
}
async function redo(fn, ...args) {
  if (!(await settled())) return;
  if (await act(fn, ...args)) { undo = []; told = adjusting() && fn !== 'adminUnwish' ? '下書きを作り直しました。' : ''; if ($('dlg').open) $('dlg').close(); render(); }
}
async function decide() {
  const ms = new Date($('restAt').value + ':00+09:00').getTime();
  if (!ms) { $('dlgErr').textContent = '日時を入れてください。'; return; }
  $('dlgErr').textContent = '送っています。このままお待ちください。';
  if (await act('adminFix', W().ver, ms)) { undo = []; told = ''; $('dlg').close(); showTab('tSheet'); }
}
