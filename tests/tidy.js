// Test: nothing sloppy in how the buttons sit. In every
// state below, usual and compact, each visible button is measured:
//   iconsCentred      an icon-only button's icon sits in its middle (within 0.6 px)
//   iconButtonsSquare an icon-only button is square (within 1 px), so its hover and pressed shapes are too
//   iconsLevel        an icon beside words sits level with them (within 1.1 px)
//   barsEven          the buttons in one bar (a row with its own background or border) share one middle, and the tools
//                     in it one height (photos and the big verdict buttons are bigger on purpose)
//   wordsFit          words stay inside their button, unless it cuts them off with an ellipsis on purpose
// `off` lists what failed, with the state and the numbers. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const R = (el) => el.getBoundingClientRect(), f1 = (x) => Math.round(x * 10) / 10;
const shown = (el) => { const r = R(el); if (r.width < 1 || r.height < 1 || el.closest('[hidden]')) return false;
  for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; }
  return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight; };
const nm = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + [...el.classList].map((c) => '.' + c).join('')) + (el.dataset.act ? `[${el.dataset.act}]` : '') + (el.dataset.mode ? `[${el.dataset.mode}]` : '');
const words = (el) => { const rs = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.data.trim() || !shown(n.parentElement)) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 0) rs.push(r); }
  return rs; };
const paints = (s) => !['rgba(0, 0, 0, 0)', 'transparent'].includes(s.backgroundColor) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0;
const offAt = new Map(); // one line per check and element, with the states it shows in
const fail = (check, state, el, what) => { out[check] = false; const k = `${check} ${nm(el)}`; if (!offAt.has(k)) offAt.set(k, { what, states: [] }); const o = offAt.get(k); if (!o.states.includes(state)) o.states.push(state); };
for (const k of ['iconsCentred', 'iconButtonsSquare', 'iconsLevel', 'barsEven', 'wordsFit']) out[k] = true;

function measure(state) {
  const btns = [...document.querySelectorAll('button, .pull-grip')].filter(shown);
  for (const b of btns) {
    const br = R(b), ic = [...b.querySelectorAll(':scope > svg.ic, :scope > * > svg.ic')].find(shown), ws = words(b), s = getComputedStyle(b);
    if (ic && !ws.length) {
      const ir = R(ic), dx = ir.left + ir.width / 2 - (br.left + br.width / 2), dy = ir.top + ir.height / 2 - (br.top + br.height / 2);
      if (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6) fail('iconsCentred', state, b, `icon off by ${f1(dx)},${f1(dy)} px`);
      if (Math.abs(br.width - br.height) > 1) fail('iconButtonsSquare', state, b, `${f1(br.width)}x${f1(br.height)}`);
    }
    if (ic && ws.length) { const dy = R(ic).top + R(ic).height / 2 - (ws[0].top + ws[0].height / 2); if (Math.abs(dy) > 1.1) fail('iconsLevel', state, b, `icon ${f1(dy)} px off its words`); }
    if (ws.length && s.textOverflow !== 'ellipsis') { const over = Math.max(...ws.map((r) => Math.max(r.right - br.right, br.left - r.left))); if (over > 0.5) fail('wordsFit', state, b, `words ${f1(over)} px outside`); }
  }
  const bars = new Map();
  for (const b of btns) { if (b.tagName !== 'BUTTON') continue; let bar = null;
    for (let p = b.parentElement, i = 0; i < 4 && p && p !== document.body; i++, p = p.parentElement) { const s = getComputedStyle(p); if (!s.display.includes('flex') || s.flexDirection.startsWith('column')) break; bar = p; if (paints(s)) break; }
    if (bar && paints(getComputedStyle(bar))) bars.set(bar, [...(bars.get(bar) || []), b]); }
  for (const [bar, bs] of bars) { if (bs.length < 2) continue;
    const mids = bs.map((b) => R(b).top + R(b).height / 2), lo = Math.min(...mids);
    bs.forEach((b, i) => { if (mids[i] - lo > 0.6) fail('barsEven', state, b, `${f1(mids[i] - lo)} px lower than the rest of ${nm(bar)}`); });
    const tools = bs.filter((b) => !b.querySelector('img') && !b.classList.contains('v-btn')), hs = tools.map((b) => R(b).height), h0 = Math.min(...hs);
    tools.forEach((b, i) => { if (hs[i] - h0 > 0.6) fail('barsEven', state, b, `${f1(hs[i])} px tall, others in ${nm(bar)} ${f1(h0)}`); });
  }
}

// a product with several views, reference photos and older versions; every state, usual and compact
const p = Catalog.newest.find((q) => currentViews(q).length >= 3 && refPhotos(q).length >= 2) || Catalog.newest[0];
select('all'); openItem({ sku: p.sku, bare: true }); await wait(900);
const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const states = [
  ['usual'],
  ['time machine', () => $('tm-on').click(), () => $('tm-on').click()],
  ['drawing', () => setDrawing(true), () => setDrawing(false)],
  ['lining up', () => startAdjust(), esc],
  ['big view', () => setBigView(true), () => setBigView(false)],
  ['about this photo', () => setStory(true), () => setStory(false)],
  ['setup', () => showSetup(), () => $('setup-dialog').close()],
  ['help', () => showHelp(), () => $('help-dialog').close()],
  ['job dialog', () => openJobDialog(urgentJob()), () => $('job-dialog').close()],
];
for (const compact of [false, true]) {
  setCompact(compact); await wait(400);
  for (const [name, on, back] of states) { if (on) on(); await wait(450); measure((compact ? 'compact ' : '') + name); if (back) back(); await wait(200); }
}
setCompact(false);
out.off = [...offAt].map(([k, o]) => `${k}: ${o.what} (${o.states.length} states: ${o.states.slice(0, 3).join(', ')}${o.states.length > 3 ? '…' : ''})`); out.errs = errs;
return JSON.stringify(out);
