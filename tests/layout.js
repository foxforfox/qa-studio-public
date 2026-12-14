// Test: the layout she arranges by hand. Drags the column lines, folds and reopens a column, moves columns,
// resizes and folds the drawer, Big view, reorders rows in a job; ends on the usual layout with nothing saved.
// Pass: jobsBack = jobsWider, drawerBack = drawerTaller, big[0] = window width, rows changed, errs [].
select(`job:${urgentJob().id}`); // the tests work in a job; the app itself opens on what Claude sent
const errs = []; addEventListener('error', (e) => errs.push(e.message));
const pe = (type, el, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1 }));
const drag = (el, x1, y1) => { const r = el.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + Math.min(r.height / 2, 6);
  pe('pointerdown', el, x0, y0); for (let i = 1; i <= 6; i++) pe('pointermove', document.body, x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); pe('pointerup', document.body, x1, y1); };
const click = (el) => { const r = el.getBoundingClientRect(); pe('pointerdown', el, r.left + 2, r.top + 20); pe('pointerup', document.body, r.left + 2, r.top + 20); };
const W = (n) => panelEl(n).offsetWidth, split = (n) => splits.find((s) => s.dataset.for === n), out = {};
resetLayout();
out.start = [W('jobs'), W('products'), W('viewer'), $('drawer').offsetHeight, box.clientHeight];
let r = split('jobs').getBoundingClientRect(); drag(split('jobs'), r.left + 80, 300); out.jobsWider = W('jobs');
r = split('products').getBoundingClientRect(); drag(split('products'), r.left - 60, 300); out.productsNarrower = W('products');
drag(split('jobs'), 20, 300); out.jobsFolded = [appEl.classList.contains('jobs-shut'), W('jobs'), getComputedStyle($('job-switch')).display, split('jobs').classList.contains('shut')];
out.viewerShare80 = +(W('viewer') / innerWidth).toFixed(2);
click(split('jobs')); out.jobsBack = W('jobs');
// move the jobs column to the far right
drag(panelEl('jobs').querySelector('.grip'), innerWidth - 30, 6); out.order = [...appEl.children].map((el) => el.dataset.panel || '|').join(' ');
out.saved = JSON.parse(localStorage.getItem(LAYOUT_KEY)).order;
r = split('jobs').getBoundingClientRect(); drag(split('jobs'), r.left - 50, 300); out.jobsRightWider = W('jobs');
drag(panelEl('viewer').querySelector('.grip'), 10, 6); out.order2 = Layout.order.join(' ');
// drawer
const sd = $('split-drawer'); r = sd.getBoundingClientRect(); drag(sd, r.left + 100, r.top - 150); out.drawerTaller = $('drawer').offsetHeight;
r = sd.getBoundingClientRect(); drag(sd, r.left + 100, innerHeight - 5); out.drawerFolded = [appEl.classList.contains('drawer-shut'), $('drawer').offsetHeight];
$('drawer-tabs').querySelector('button').click(); out.drawerBack = $('drawer').offsetHeight;
thumbSize.value = 180; thumbSize.dispatchEvent(new Event('input')); out.thumb = getComputedStyle(appEl).getPropertyValue('--thumb');
// big view
setBigView(true); await new Promise((d) => setTimeout(d, 100)); out.big = [box.clientWidth, box.clientHeight, innerWidth, innerHeight];
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); out.bigOff = bigView;
// reorder rows in the job
const before = currentJob().tasks.map((t) => t.sku).slice(0, 4);
const rows = [...$('items').querySelectorAll('.item')]; const r3 = rows[2].getBoundingClientRect();
drag(rows[0], r3.left + 50, r3.bottom - 4);
out.rows = [before.join(','), currentJob().tasks.map((t) => t.sku).slice(0, 4).join(',')];
// keys still step
stepItem(1); out.stepped = App.item.sku;
resetLayout(); localStorage.removeItem(LAYOUT_KEY);
out.reset = [Layout.order.join(' '), W('jobs'), W('products')]; out.errs = errs;
return JSON.stringify(out);
