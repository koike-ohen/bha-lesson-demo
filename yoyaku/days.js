/* コーチの画面の「日程と枠」。押した内容は手元にためておき、「更新する」を押したときにまとめて1回で保存する。 */
const edits = {};   // day → { coach, times, was }. `was` is what the server had when the coach started on that day

const hit = (a, b) => { const [p, q] = a.split('〜'), [r, s] = b.split('〜'); return p < s && r < q; };
const savedDay = (d) => ({ coach: view.days[d].coach, times: view.days[d].coach === 'off' ? view.days[d].usual : slotsOf(d).filter(Boolean) });
const shownDay = (d) => edits[d] || savedDay(d);
/** Why this slot has to stay. Empty when it may go. */
function keptBy(d, time) {
  const i = slotsOf(d).indexOf(time), key = d + '-' + (i + 1);
  if (i < 0) return '';
  if (view.books.some((b) => b.day === d && b.slot === i + 1)) return '予約あり';
  return undecided() && W().list.some((p) => p.wishes.includes(key)) ? '希望あり' : '';
}
function editDay(d, next) {
  const now = savedDay(d), to = { was: view.days[d].sign, ...shownDay(d), ...next };
  const same = to.coach === now.coach && (to.coach === 'off' || to.times.slice().sort().join() === now.times.slice().sort().join());
  if (same) delete edits[d]; else edits[d] = to;
  $('setMsg').textContent = ''; renderDayList();
}
function pickCoach(d, coach) { editDay(d, { coach }); }
/** One line per kind of change, in the words of the confirmation. */
function changesOf(d) {
  const now = savedDay(d), to = edits[d];
  if (to.coach === 'off') return ['お休みにする'];
  const had = now.coach === 'off' ? [] : now.times, short = (list) => list.slice().sort().join('、');
  const plus = to.times.filter((t) => !had.includes(t)), minus = had.filter((t) => !to.times.includes(t));
  return [now.coach === 'off' ? 'お休みをやめて、' + COACH[to.coach] + 'コーチの日にする' : now.coach !== to.coach ? COACH[to.coach] + 'コーチに変える' : '',
    plus.length ? '足す枠：' + short(plus) : '', minus.length ? 'なくす枠：' + short(minus) : ''].filter(Boolean);
}
const editedDays = () => Object.keys(edits).map(Number).sort((a, b) => a - b);

function renderDayList() {
  const focused = document.activeElement && document.activeElement.dataset.time;   // keep the place for keyboard users
  $('setList').innerHTML = days().map((d) => {
    const day = view.days[d], to = shownDay(d), now = savedDay(d), had = now.coach === 'off' ? [] : now.times;
    const locked = slotsOf(d).some((t) => t && keptBy(d, t)), list = [...new Set(view.times.concat(day.group ? [GROUP_AT] : [], now.times))].sort();
    return '<div class="setrow' + (edits[d] ? ' edited' : '') + '"><b class="num">' + cal.m + '/' + d + '（' + dow(d) + '）</b><select data-coach="' + d + '" aria-label="' + d + '日のコーチ"' + (locked ? ' disabled' : '') + '>'
      + Object.entries(COACH).map(([k, v]) => '<option value="' + k + '"' + (k === to.coach ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' + (edits[d] ? '<span class="tag wait">変更中</span>' : '<span></span>')
      + (to.coach === 'off' ? '' : '<div class="times">' + list.map((t) => {
        const on = to.times.includes(t), kept = on ? keptBy(d, t) : '', clash = !on && to.times.some((x) => hit(x, t));
        const say = kept || (clash ? '時間が重なる' : t === GROUP_AT ? GROUP_NAME : '');
        return '<button type="button" class="tm num' + (on !== had.includes(t) ? ' moved' : '') + '" data-time="' + d + '|' + t + '" aria-pressed="' + on + '"' + (kept || clash ? ' disabled' : '') + '>' + t + (say ? '<small>' + say + '</small>' : '') + '</button>';
      }).join('') + '</div>') + '</div>';
  }).join('');
  if (focused) { const b = Array.from(document.querySelectorAll('[data-time]')).find((x) => x.dataset.time === focused); if (b) b.focus({ preventScroll: true }); }
  const n = editedDays().length;
  $('setBar').innerHTML = n ? '<div class="notice"><b class="num">' + n + '日分を変更中です</b>（まだ保存していません）<div class="foot"><button type="button" class="btn" data-check>変更を確かめる</button><button type="button" class="btn sub" data-drop>やめる</button></div></div>' : '';
}
function openCheck() {
  const empty = editedDays().find((d) => edits[d].coach !== 'off' && !edits[d].times.length);
  openDialog('<h3>この内容で更新しますか？</h3><div class="dl">' + editedDays().map((d) => '<div><b class="num">' + cal.m + '/' + d + '（' + dow(d) + '）</b><br><span class="num">' + changesOf(d).map(esc).join('<br>') + '</span></div>').join('') + '</div>'
    + (empty ? '<p class="note err">' + empty + '日は枠がありません。レッスンをしない日は「休み」を選んでください。</p>' : '<p class="note">更新すると、1分ほどで保護者の画面に反映されます。</p>')
    + '<div class="foot"><button type="button" class="btn" data-savedays' + (empty ? ' disabled' : '') + '>更新する</button><button type="button" class="btn sub" data-close>戻って直す</button></div>');
}
async function saveDays() {
  const list = editedDays().map((d) => ({ d, ...edits[d] }));
  $('dlgErr').textContent = '更新しています。';
  if (!await act('adminDays', list)) return;
  list.forEach((x) => delete edits[x.d]);
  $('dlg').close(); renderDayList(); $('setMsg').textContent = list.length + '日分を更新しました。';
}
/** Returns true when the press was for this part of the screen. */
function daysClick(b) {
  const t = b.dataset;
  if (t.time && t.time.includes('|')) {   // "day|time" = a slot; a bare name is a date setting, handled by coach.js
    const [d, time] = t.time.split('|'), times = shownDay(d).times;
    editDay(Number(d), { times: times.includes(time) ? times.filter((x) => x !== time) : times.concat(time) });
  } else if ('check' in t) openCheck();
  else if ('drop' in t) { if (pressTwice(b, 'もう1度押すと、変更を消します')) { editedDays().forEach((d) => delete edits[d]); renderDayList(); } }
  else if ('savedays' in t) saveDays();
  else return false;
  return true;
}
window.addEventListener('beforeunload', (ev) => { if (editedDays().length) ev.preventDefault(); });
