// Test: the left follows the right when the reference photos are only numbered (2026-11-24, the reviewer's recording: on
// S9000002 the left stayed on the brand's back photo, S9000002_0122, beside every view of ours). The Mac side reads which way
// the person faces from the picture (`poses`, Apple Vision body pose); Auto then puts the reference photo of the same side on
// the left. Uses S9000002 (read-only); without it the test says skipped. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 60 && !f(); i++) await wait(200); return f(); };
const e = product('S9000002');
if (!e || refPhotos(e).length < 4) return JSON.stringify({ skipped: true, errs });
const viewP = (key) => currentViews(e).find((f) => viewOf(e, f.p).key === key)?.p;
const front = viewP('front'), back = viewP('back'), side = viewP('side');
out.found = !!front && !!back && !!side && refPhotos(e).every((f) => !viewOf(e, f.p).angle); // numbered only: the names say no side
select('all'); openItem({ sku: e.sku, bare: true });
await until(() => refPhotos(e).every((f) => Poses.has(f.p)));
// 1. the Mac side read every reference photo: S9000002 has two of each side
const sides = refPhotos(e).map((f) => Poses.get(f.p));
out.read = ['front', 'side', 'back'].every((a) => sides.filter((x) => x === a).length >= 1) && api.length !== undefined;
// 2. each view of ours on the right brings the reference photo of the same side to the left
show(back, 'right'); await until(() => Poses.get(leftShown()) === 'back');
out.backLeft = Poses.get(leftShown()) === 'back' && Catalog.byPath.get(leftShown()).kind === 'ref';
show(front, 'right'); await until(() => Poses.get(leftShown()) === 'front');
out.frontLeft = Poses.get(leftShown()) === 'front';
show(side, 'right'); await until(() => Poses.get(leftShown()) === 'side');
out.sideLeft = Poses.get(leftShown()) === 'side';
// 3. a left she picked herself stays (Auto off)
const picked = refPhotos(e).find((f) => Poses.get(f.p) === 'back').p;
show(picked, 'left'); show(front, 'right'); await wait(800);
out.pickedStays = leftShown() === picked && !Pair.auto;
out.errs = errs;
return JSON.stringify(out);
