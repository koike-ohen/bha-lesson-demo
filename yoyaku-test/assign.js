/* gas/Assign.gs から自動で作る。直すのは元のほう（test/pack.js で写る） */
/**
 * 希望から下書きを作る決まり。申し込んだ時刻と順番は、どこにも使わない。
 * コーチの画面でも同じ決まりを使うため、test/pack.js がこのファイルを site/assign.js に写す。
 */
const WISH_MAX = 8;   // 第8希望まで。受けたい回数の上限でもある（4回券2つ分）

function dayNo(key) { return Number(String(key).split('-')[0]); }
/** くじの番号。同じ文字列なら、いつ計算しても同じになる（やり直して結果を選べないように）。 */
function lot(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
function heldBy(plan, id) { return Object.keys(plan).filter(function (k) { return plan[k] === id; }); }
/** 枠がその人に入れられないときの理由。空文字なら入れられる。p.days＝すでに予約が入っている日と数。 */
function blocked(plan, p, key, dayMax) {
  const held = heldBy(plan, p.id), d = dayNo(key);
  if (held.indexOf(key) >= 0) return 'すでに入っています';
  if (held.length >= p.want) return '希望の' + p.want + '回がそろっています';
  if (held.filter(function (k) { return dayNo(k) === d; }).length + ((p.days && p.days[d]) || 0) >= dayMax) return '同じ日に' + dayMax + '枠入っています';
  return '';
}
/**
 * 優先の人に先に opt.prioSlots 枠まで。そのあと全員に1人1回分ずつ、残っている中でいちばん上の希望へ。次の周は逆の順番から。
 * people: [{ id, lot, want, wishes, prio, days }]　opt: { prioSlots, dayMax, taken: { '5-1': 1 } }
 */
function assign(people, opt) {
  const plan = {}, line = people.slice().sort(function (a, b) { return a.lot - b.lot || (a.id < b.id ? -1 : 1); });
  const deal = function (group, rounds) {
    for (let round = 0; round < rounds; round++) {
      (round % 2 ? group.slice().reverse() : group).forEach(function (p) {
        if (heldBy(plan, p.id).length > round) return;   // 先に決まった分があれば、ほかの人が追いつくまで待つ
        const key = p.wishes.filter(function (k) { return !plan[k] && !opt.taken[k] && !blocked(plan, p, k, opt.dayMax); })[0];
        if (key) plan[key] = p.id;
      });
    }
  };
  deal(line.filter(function (p) { return p.prio; }), opt.prioSlots);
  deal(line, WISH_MAX);
  return plan;
}
