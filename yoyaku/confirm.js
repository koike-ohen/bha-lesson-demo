/* One more look before sending: what will be sent, with 確定 / 戻る. Nothing goes to the server until 確定 is pressed. */
const REL_NAME = { sib: 'ご兄弟', friend: 'お友達' };
const cfmLine = (k, v) => (v ? '<div><small>' + k + '</small>' + v + '</div>' : '');
const cfmPeople = (f) => esc(f.name) + '（' + esc(f.grade) + '）' + f.more.map((x) => '、' + esc(x.name) + '（' + esc(x.grade) + '・' + (REL_NAME[x.rel] || '') + '）').join('');
const cfmList = (keys, trial, ordered) => '<' + (ordered ? 'ol' : 'ul') + ' class="plain num cfm-l">' + keys.map((k, i) => '<li>' + (ordered ? '<span class="rank">第' + (i + 1) + '希望</span>' : '') + esc(label(k, trial)) + '</li>').join('') + '</' + (ordered ? 'ol' : 'ul') + '>';

/** kind: 'wish' or 'book'. go() sends; 戻る only closes, and everything typed stays as it was. */
function askSend(kind, f, go) {
  const wish = kind === 'wish';
  const head = wish ? (f.no ? 'この内容に直しますか？' : 'この内容で申し込みますか？') : 'この内容で申し込みますか？';
  const body = (wish ? cfmLine('受けたい回数', '<b class="num">' + f.want + '回</b>') + cfmLine('ご希望の日時（行きたい順）', cfmList(f.wishes, false, true))
    : cfmLine(f.trial ? '初回体験レッスン' : 'お申し込みの日時', f.picks.length ? cfmList(f.picks, f.trial) : '') + cfmLine('キャンセル待ち', f.waits.length ? cfmList(f.waits, f.trial) : ''))
    + cfmLine('選手のお名前', cfmPeople(f)) + cfmLine('Instagram', esc(f.contact)) + cfmLine('メールアドレス', esc(f.mail)) + cfmLine('ご紹介者', esc(f.ref || ''));
  const note = wish ? '送ったあとも、締め切りまで直せます。日程は、締め切り後に教室で調整して決定します。' : '';
  $('cfmBody').innerHTML = '<h3>' + head + '</h3><div class="dl">' + body + '</div>' + (note ? '<p class="note">' + note + '</p>' : '');
  $('cfmOk').textContent = wish ? 'この内容で送る' : '確定';   // a wish is not a booking yet, so it never says 確定 (parents took it as booked, 12/18)
  $('cfmOk').onclick = () => { $('cfm').close(); go(); };
  $('cfm').showModal(); $('cfm').scrollTop = 0; $('cfmBack').focus();
}
