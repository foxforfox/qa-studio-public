'use strict';
// QA Studio page, part 6 of 20: her verdicts, sent to the studio by the Mac side. Split out of catalog.js in the 2026-11-24 refactor.

// ---------- verdicts for the studio ----------
// Whenever she sets a verdict, the studio is told (mac/Studio.swift queues and sends it; format V1 in the README).
// A verdict is on the PRODUCT, not on one photo: the status sits on the
// job's task for a SKU, and the photo pair a task remembers is only what she last looked at. So it covers the
// product's finished photos in Dropbox: the ones sorted as `final`, from the newest delivered Output folder
// (or, when no Output folder has any, from the folder of the newest finished photo). iCloud photos are left
// out, the studio can't see them. A plain to-do has no SKU and so no photos.
const outputFolder = (f) => { const d = f.dir.split('/'), i = d.findIndex((x) => OUTPUT_DIR.test(x)); return i < 0 ? '' : d.slice(0, i + 1).join('/'); };
function verdictPhotos(sku) {
  const finals = (product(sku)?.files || []).filter((f) => f.kind === 'final' && !!Catalog.roots.dbx && f.p.startsWith(`${Catalog.roots.dbx}/`));
  const delivered = finals.filter(outputFolder);
  const pool = delivered.length ? delivered : finals;
  const folder = pool[0] && (outputFolder(pool[0]) || pool[0].dir); // files are newest first
  return pool.filter((f) => (outputFolder(f) || f.dir) === folder);
}
// `only`: just that photo (its note changed).
function recordVerdict(task, only) {
  if (!task.sku || !Catalog.ready) return;
  const rows = verdictPhotos(task.sku).filter((f) => !only || f.p === only)
    .map((f) => ({ sku: task.sku, path: f.p, status: task.status, note: (f.c || '').trim() || null }));
  if (rows.length) sendVerdicts(rows);
}
async function sendVerdicts(rows) {
  try {
    const r = await api('verdicts', { rows });
    if (r.failed) toast(`${plural(r.failed, 'photo')} could not be read, so the studio did not hear about ${r.failed === 1 ? 'it' : 'them'} (still downloading from Dropbox?).`, 6000);
    studioSync();
  } catch (e) { showError(e); }
}

// The small line at the bottom of the sidebar: whether the verdicts reached the studio. The Mac app keeps them in an
// outbox and sends them (mac/Studio.swift); this only shows how that stands, and says what is wrong once per launch.
// No token on this Mac yet is not a fault (the studio side may not even be live): the line says the verdicts are
// saved, in grey, and no notice is shown. A token the studio refuses is a fault and still says so.
const STUDIO_NOTICE = {
  auth: 'Studio token missing or not accepted. Your verdicts wait on this Mac until it is fixed (ask your studio admin).',
};
const studioSaid = new Set();
let studioAsking = false;
// Looked at again every 5 s only while rows wait to be sent (since 2026-12-06: nothing runs while nothing happens); a new
// verdict looks at once (sendVerdicts).
let studioNext = 0;
async function studioSync() {
  if (studioAsking) return;
  studioAsking = true;
  clearTimeout(studioNext);
  let s = null;
  try { s = await api('studio'); showStudio(s); } catch { /* the next look tries again */ } finally { studioAsking = false; }
  if (!s || (s.waiting && s.state !== 'notoken')) studioNext = setTimeout(studioSync, 5000);
}
function showStudio({ waiting, state, answered }) {
  const text = waiting && state === 'notoken' ? `${waiting} saved for the studio`
    : waiting ? `${waiting} waiting · ${{ auth: 'token not accepted', sending: 'sending…' }[state] || 'not connected'}`
    : answered ? 'Sent to Studio ✓' : '';
  const el = $('studio-state');
  el.textContent = text;
  el.classList.toggle('warn', !!waiting && state === 'auth');
  el.title = !text ? '' : state === 'notoken' ? 'Your verdicts are saved on this Mac. They go to the studio by themselves once this Mac has a Studio token (from your studio admin).'
    : 'Your verdicts go to the studio. Ones that could not be sent yet wait on this Mac and are sent when it is reachable.';
  if (waiting && STUDIO_NOTICE[state] && !studioSaid.has(state)) { studioSaid.add(state); toast(STUDIO_NOTICE[state], 8000); }
}
studioSync();
