/* 保護者の画面のうち、希望を出すところ。app.js から呼ばれる。決まったかどうかは、決定後にサーバーから届くものだけを見せる。 */
const wish = { want: 0, keys: [], day: null, editing: '', adding: false, side: 'solo' };
let myWishes = {};   // by private link

const wishesMine = () => Object.entries(myWishes).flatMap(([t, list]) => list.map((x) => ({ ...x, token: t })));
const period = () => openText(pub.openAt) + '〜' + openText(pub.closeAt);
const newsText = () => (pub.news ? pub.news + 'に' : '後日、') + 'このページ' + (pub.mail ? 'とメール' : '') + 'でお知らせします。';
const hasGroup = () => pub.days.some((x) => x.slots.some((s) => s.g));
const people2 = (x) => esc(x.name) + '（' + esc(x.grade) + '）' + (x.more ? '、' + esc(x.more) : '');
const readMoreText = (t) => Array.from(String(t).matchAll(/(.+?)（([小中高]\d)・(ご兄弟|お友達)）(?:、|$)/g), (m) => ({ name: m[1], grade: m[2], rel: m[3] === 'お友達' ? 'friend' : 'sib' }));

/** The form is for the junior-high group alone: offer 中1〜中3 only, keeping a choice that still fits. */
const groupForm = () => !moving && (wishOn() || (picked.length + waits.length > 0 && picked.concat(waits).every((k) => !!slotOf(k)?.g)));
function fitGrades() {
  const list = groupForm() ? JUNIOR : GRADES;
  [$('fGrade'), ...$('fMore').querySelectorAll('[data-f=grade]')].forEach((sel) => {
    if (sel.options.length === list.length) return;
    const was = sel.value; sel.innerHTML = gradeOptions(list); if (list.includes(was)) sel.value = was;
  });
}

/** Which part of the page is on: the wishes, or the first-come calendar. */
function wishOn() { const ph = phase(); return ph === 'before' || ph === 'wish' || ph === 'adjust'; }
function groupOnly() { return wishOn(); }   // while wishes are being collected, the calendar is for the group only

function renderWishPart() {
  const ph = phase(), on = wishOn() && !pub.stopped, list = wishesMine(), filling = on && ph === 'wish' && (!list.length || !!wish.editing || wish.adding);
  $('sides').hidden = !on || !hasGroup();
  document.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.side === wish.side)));
  $('wishArea').hidden = !on || wish.side !== 'solo';
  $('bookArea').hidden = on && wish.side === 'solo';
  renderOutcome(ph, list);
  if ($('wishArea').hidden) return false;
  $('title').textContent = cal.y + '年' + cal.m + '月 レッスンのご希望';
  $('wishNotice').innerHTML = ph === 'before' ? '<div class="notice"><b>ご希望の受付は、<span class="num">' + esc(openText(pub.openAt)) + '</span> に始まります。</b><br>締め切りは ' + esc(openText(pub.closeAt)) + ' です。お申し込みの早い順をもとに、教室で日程を調整して決定します。<br>受けたい回数と希望の日時は、受付が始まると、このページで選べるようになります。</div>'
    : ph === 'wish' ? '<div class="notice"><b class="num">受付：' + esc(period()) + '</b><br>お申し込みの早い順をもとに、教室で日程を調整して決定します。締め切りまで何度でも直せて、直しても順番は変わりません。</div><p class="note">結果は、' + esc(newsText()) + '</p>'
      : '<div class="notice"><b>ただいま教室で調整しています。</b><br>ご希望の受付は、' + esc(openText(pub.closeAt)) + ' に締め切りました。結果は、' + esc(newsText()) + '</div>';
  $('wishMine').hidden = !list.length || filling;
  if (!$('wishMine').hidden) {
    $('wishMineTitle').textContent = '仮のお申し込みの内容';
    $('wishMineList').innerHTML = list.map((x) => '<li class="card"><p><b>' + people2(x) + '</b><br>受けたい回数：<b class="num">' + x.want + '回</b></p><ol class="plain num">' + x.wishes.map((k, i) => '<li><span class="rank">第' + (i + 1) + '希望</span>' + esc(label(k)) + '</li>').join('') + '</ol>'
      + (ph === 'wish' ? '<div class="foot"><button type="button" class="btn sub small" data-wedit="' + esc(x.no) + '">直す</button><button type="button" class="btn sub small" data-wdrop="' + esc(x.no) + '" data-t="' + x.token + '">取り下げる</button></div>' : '') + '</li>').join('');
    $('wishAdd').hidden = ph !== 'wish';
  }
  $('wishForm').hidden = !filling && !(on && ph === 'before');
  document.querySelectorAll('[data-fill]').forEach((x) => { x.hidden = !filling; });   // before the opening, the timetable can be looked at only
  $('wCalTitle').textContent = filling ? '2. ご希望の日時' : cal.m + '月の予定';
  if (!$('wishForm').hidden) renderFill(filling);
  $('trialLater').hidden = ph === 'adjust';
  return filling;
}

/** After the decision: how many of the hoped-for lessons were settled. The dates themselves are in the list of bookings. */
function renderOutcome(ph, list) {
  const done = ph === 'after' ? list.filter((x) => x.got !== null) : [];
  $('outcome').hidden = !done.length;
  if (!done.length) return;
  const short = done.some((x) => x.got < x.want), open = soloOpen();
  $('outcomeBox').innerHTML = done.map((x) => '<div class="res ' + (x.got ? 'ok' : 'info') + '">' + (x.got ? ICON.ok : '') + '<p><b class="num">' + (x.got ? x.got + '回分が決まりました' : '今回はご用意できませんでした') + '</b>' + people2(x) + '<br><small class="note num">ご希望は' + x.want + '回</small></p></div>').join('')
    + (short ? '<p class="note" style="margin-top:8px">空いている枠は、' + (open ? '下のカレンダーから先着順でお申し込みいただけます。' : esc(openText(pub.soloAt)) + ' から、このページで先着順に受け付けます。') + '</p>' : '');
}

/* ---------- filling in ---------- */
const wishable = (k) => { const s = slotOf(k); return s && !s.g && !s.full && !passed(parts(k)[0]); };
function renderFill(filling) {
  wish.keys = wish.keys.filter(wishable);
  const { want, keys, day } = wish;
  $('wishEditNote').innerHTML = wish.editing ? '<div class="notice"><b>ご希望を直しています。</b><br>下の「直した内容を送る」を押すまで、前のご希望のままです。<br><button type="button" class="btn sub small" data-wstop style="margin-top:6px">直すのをやめる</button></div>'
    : wish.adding ? '<div class="notice"><b>もう1人分のご希望です。</b><br><button type="button" class="btn sub small" data-wstop style="margin-top:6px">やめる</button></div>' : '';
  $('wWantTitle').textContent = '1. ' + cal.m + '月に受けたい回数';
  $('wWants').innerHTML = Array.from({ length: pub.ticketMax }, (_, i) => '<button type="button" data-want="' + (i + 1) + '" aria-pressed="' + (want === i + 1) + '">' + (i + 1) + '回</button>').join('');
  $('wCal').innerHTML = Array.from(DOW, (w, i) => '<div class="dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>').join('') + '<div class="blank"></div>'.repeat(cal.first) + pub.days.map((x) => {
    const d = x.d, solo = orderOf(timesOf(d)).map((i) => d + '-' + (i + 1)).filter((k) => !slotOf(k).g), n = keys.filter((k) => parts(k)[0] === d).length, any = solo.some(wishable);
    if (!solo.length) return '<div class="day off"><span class="d num">' + d + '</span><i class="chip c-off">休み</i></div>';
    return '<button type="button" class="day' + (n ? ' picked' : '') + (any ? '' : ' full') + (day === d ? ' sel' : '') + '" data-wday="' + d + '" aria-label="' + cal.m + '月' + d + '日 ' + COACH[x.coach] + 'コーチ' + (n ? ' ' + n + 'つ選択中' : '') + (any ? '' : ' 選べる枠なし') + '"><span class="d num">' + d + '</span><i class="chip c-' + x.coach + '">' + COACH[x.coach] + '</i>'
      + (n ? '<span class="pk num">希望' + n + '</span>' : any ? '' : '<span class="left">満</span>') + '</button>';
  }).join('');
  const x = day && dayOf(day);
  $('wSlotSec').hidden = !x;
  if (x) {
    $('wSlotTitle').textContent = cal.m + '月' + day + '日（' + dow(day) + '）' + COACH[x.coach] + 'コーチ';
    $('wSlots').innerHTML = orderOf(timesOf(day)).map((i, n) => {
      const s = x.slots[i], k = day + '-' + (i + 1), r = keys.indexOf(k), can = wishable(k), st = r >= 0 ? '第' + (r + 1) + '希望' : !can ? '満' : filling ? '選ぶ' : '受付前';
      return s.g ? '' : '<button type="button" class="slot' + (r >= 0 ? ' picked' : can ? '' : ' taken') + '" data-wkey="' + k + '" aria-pressed="' + (r >= 0) + '"' + (can && filling ? '' : ' disabled') + '><span class="no num">' + (n + 1) + '</span><span class="t num">' + s.t + '</span><span class="st">' + st + '</span></button>';
    }).join('');
  }
  $('wOrderNote').textContent = keys.length ? '上から順に、行きたい順です。「↑」で順番を上げられます。' : 'まだ選ばれていません。カレンダーの日にちを押してください。';
  $('wOrder').innerHTML = keys.map((k, i) => '<li><span class="rank num">第' + (i + 1) + '希望</span><span class="num">' + esc(label(k)) + '</span><span class="acts"><button type="button" class="ic" data-wup="' + i + '"' + (i ? '' : ' disabled') + ' aria-label="第' + (i + 1) + '希望の順番を上げる">↑</button><button type="button" class="ic" data-wdel="' + i + '" aria-label="第' + (i + 1) + '希望を外す">外す</button></span></li>').join('');
}
function wishBar() {
  $('barText').textContent = working ? '順番に受け付けています' : (wish.want ? wish.want + '回受けたい' : '回数を選んでください') + '／希望 ' + wish.keys.length + 'つ';
  $('barBtn').textContent = wish.editing ? '直した内容を送る' : '希望を出す';
  $('barBtn').disabled = working;
}
function fillPeople(x) {   // for another child only the family's contact details stay
  $('wName').value = x.name || ''; $('wGrade').value = x.grade || '小5'; $('wContact').value = x.contact || ''; $('wMail').value = x.mail || '';
  const more = readMoreText(x.more || '');
  $('wCount').value = String(more.length + 1); renderMore($('wMore'), 0); renderMore($('wMore'), more.length);
  Array.from($('wMore').children).forEach((box, i) => Object.entries(more[i]).forEach(([f, v]) => { box.querySelector('[data-f=' + f + ']').value = v; }));
}
function openFill(x, adding) {
  Object.assign(wish, { want: adding ? 0 : x.want, keys: adding ? [] : x.wishes.slice(), day: null, editing: adding ? '' : x.no, adding });
  fillPeople(adding ? { contact: x.contact, mail: x.mail } : x);
  $('wErr').textContent = ''; $('resultSec').hidden = true;
  render(); $('wishForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeFill() { Object.assign(wish, { want: 0, keys: [], day: null, editing: '', adding: false }); }

function checkWish() {
  const old = wishesMine().find((x) => x.no === wish.editing);
  const f = {
    rid: newRid(), token: old ? old.token : tokens[0] || '', no: wish.editing, want: wish.want, wishes: wish.keys.slice(), name: $('wName').value.trim(), grade: $('wGrade').value,
    contact: $('wContact').value.trim(), mail: $('wMail').value.trim(), website: $('wWeb').value, more: readMore($('wMore')),
  };
  const err = !f.want ? '受けたい回数を選んでください。' : f.wishes.length < f.want ? '希望の日時を、受けたい回数（' + f.want + '回）以上選んでください。' : peopleError(f);
  $('wErr').textContent = err;
  if (err) $('wErr').scrollIntoView({ behavior: 'smooth', block: 'center' });
  return err ? null : f;
}
async function sendWish(form) {
  if (working) return;
  working = true;
  store.set(STORE.pending, { at: Date.now(), kind: 'wish', form });
  if (pub) render();
  waiting('ご希望の受付');
  try {
    const r = await call('submitWish', [form]);
    store.set(STORE.pending, null);
    addToken(r.token); myWishes[r.token] = r.wishes; setPub(r.month);
    closeFill();
    showResult('ご希望の受付', row('wt', form.no ? '仮のお申し込みを直しました（まだ確定ではありません）' : '仮のお申し込みが完了しました（まだ確定ではありません）', form.name + ' さん　' + form.want + '回・第' + form.wishes.length + '希望まで', '日程は、' + newsText() + (pub.mail ? '　控えのメールを ' + form.mail + ' に送ります。違っているときは、「直す」から直してください。' : '')));
  } catch (e) {
    if (e.known) { store.set(STORE.pending, null); showResult('ご希望の受付', row('ng', form.no ? '直せませんでした' : 'まだ受け付けていません', e.message)); refresh(); }
    else showResult('ご希望の受付', row('ng', 'まだ結果を受け取れていません', e.message) + '<button type="button" class="btn" id="again" style="width:100%;margin-top:10px">もう一度送る</button>');
  }
  working = false;
  if (pub) render();
}
async function dropWish(btn) {
  if (working || !pressTwice(btn, '本当に取り下げる')) return;
  working = true; btn.disabled = true; btn.textContent = '送っています';
  try {
    const r = await call('withdrawWish', [btn.dataset.t, btn.dataset.wdrop]);
    myWishes[btn.dataset.t] = r.wishes; setPub(r.month);
    showResult('ご希望の取り下げ', row('info', 'ご希望を取り下げました', '', '締め切りまでは、また出し直せます。'));
  } catch (e) { showResult('ご希望の取り下げ', row('ng', '取り下げられませんでした', e.message)); refresh(); }
  working = false; render();
}

/** Returns true when the click belonged to this part. */
function wishClick(b) {
  const x = b.dataset, w = wish.keys;
  if (x.side) wish.side = x.side;
  else if (x.want) wish.want = Number(x.want);
  else if (x.wday) { wish.day = Number(x.wday); $('wSlotMsg').textContent = ''; render(); $('wSlotSec').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return true; }
  else if (x.wkey) {
    const i = w.indexOf(x.wkey);
    $('wSlotMsg').textContent = i < 0 && w.length >= WISH_TOP ? '選べるのは第' + WISH_TOP + '希望までです。どれかを外してから選んでください。' : '';
    if (i >= 0) w.splice(i, 1); else if (w.length < WISH_TOP) w.push(x.wkey);
  } else if (x.wup) { const i = Number(x.wup); [w[i - 1], w[i]] = [w[i], w[i - 1]]; } else if (x.wdel) w.splice(Number(x.wdel), 1);
  else if (x.wedit) { openFill(wishesMine().find((y) => y.no === x.wedit), false); return true; }
  else if (b.id === 'wishAdd') { openFill(wishesMine()[0], true); return true; }
  else if ('wstop' in x) closeFill();
  else if (x.wdrop) { dropWish(b); return true; }
  else return false;
  render();
  return true;
}
