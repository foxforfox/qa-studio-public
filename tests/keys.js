// Test: Setup › Keys and ⌘Z. A key is set by clicking its row and
// pressing another; a key another row uses is refused; saved at once (no restart) and the page goes by it; "usual" and
// "All back" undo it. While drawing, ⌘Z (the Edit menu's Undo asks menuUndo) takes back the last line; a plain Z does not.
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (k, opts = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
const t = currentJob()?.tasks.find((x) => x.sku && pairFor(x.sku).right) || { sku: Catalog.newest[0].sku };
openItem({ sku: t.sku }); await wait(1000);
// 1. the tab
showSetup(); document.querySelector('.setup-tabs [data-tab=keys]').click(); await wait(100);
const cap = (a) => $('setup-keylist').querySelector(`[data-key-for=${a}]`);
out.tab = !$('setup-keys').hidden && $('setup-folders').hidden && cap('draw').textContent === 'D' && !cap('undoLine') && $('setup-save').textContent === 'Save';
// 2. Draw on E: click its key, press E; a key in use is refused
cap('draw').click(); out.recording = cap('draw').textContent === 'Press a key…';
key('g'); await wait(50);
out.refused = /already Looks good/.test($('setup-error').textContent) && !$('setup-error').hidden;
key('e'); await wait(50);
out.set = cap('draw').textContent === 'E' && !!$('setup-keylist').querySelector('[data-key-usual=draw]:not([hidden])');
$('setup-form').requestSubmit(); await wait(600);
const saved = await api('settings');
out.saved = !$('setup-dialog').open && saved.keys.draw === 'e' && Setup.keys.draw === 'e';
// 3. the page goes by it: E draws, D no longer does
key('d'); await wait(50); out.oldKeyOff = !Ink.on;
key('e'); await wait(50); out.newKeyOn = Ink.on;
// 4. ⌘Z while drawing takes back a line; a plain Z does not
const p = $('compare').querySelector('.cmp-pane.b img[data-path]'), r = p.getBoundingClientRect();
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 5 }));
pe('pointerdown', p, r.left + r.width * 0.4, r.top + r.height * 0.4); pe('pointermove', box, r.left + r.width * 0.5, r.top + r.height * 0.5); pe('pointerup', box, r.left + r.width * 0.5, r.top + r.height * 0.5);
await wait(200);
const n0 = strokesOf(p.dataset.path).length;
key('z'); await wait(100);
out.plainZNothing = strokesOf(p.dataset.path).length === n0 && n0 > 0;
out.cmdZ = menuUndo() === true && strokesOf(p.dataset.path).length === n0 - 1;
key('e'); await wait(50); out.offAgain = !Ink.on && menuUndo() === false;
// 5. back to the usual keys
showSetup(); document.querySelector('.setup-tabs [data-tab=keys]').click(); $('keys-reset').click();
$('setup-form').requestSubmit(); await wait(600);
key('d'); await wait(50); out.usualBack = Ink.on && !(await api('settings')).keys.draw; key('d');
out.errs = errs;
return JSON.stringify(out);
