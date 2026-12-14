// Timing: opening products nothing was fetched ahead for (ms until shown / sharp), then Differences.
// 2026-11-14 on the Mac mini: shown 30-60 ms, sharp 50-560 ms, Differences ~100 ms.
// Products that are NOT next to the open one (nothing fetched ahead): ms until the stand-in shows and until sharp.
const errs = []; addEventListener('error', (e) => errs.push(e.message));
const far = jobs().filter((l) => l !== currentJob() && !l.hidden).flatMap((l) => l.tasks).filter((t) => t.sku && defaultPair(product(t.sku)).left && defaultPair(product(t.sku)).right).slice(0, 4).map((t) => t.sku);
const out = { vis: document.visibilityState, focus: document.hasFocus(), runs: [] };
for (const sku of far) {
  const t0 = performance.now(), r = { sku, name: productName(sku) };
  openItem({ sku });
  const imgs = [...box.querySelectorAll('img[data-path]')];
  r.instant = imgs.every((i) => i.complete && i.naturalWidth > 0);
  await Promise.race([new Promise((r2) => setTimeout(r2, 20000)), Promise.all(imgs.map((i) => new Promise((done) => {
    const check = () => { if (i.naturalWidth > 0) r.shown ??= Math.round(performance.now() - t0); if (i.naturalWidth > 400) done(); };
    i.addEventListener('load', check); check();
  })))]);
  r.sharp = Math.round(performance.now() - t0); r.px = imgs.map((i) => i.naturalWidth);
  out.runs.push(r);
}
// Differences is only worked out when asked for
const t1 = performance.now();
document.querySelector('#compare-modes [data-mode=diff]').click();
out.diffLabel0 = $('compare-meta').textContent;
await new Promise((res) => { const end = performance.now() + 20000; const t = () => (App.diff || App.diffFailed || performance.now() > end ? res() : setTimeout(t, 20)); t(); });
out.diff = [Math.round(performance.now() - t1), $('compare-meta').textContent, !!App.diff];
document.querySelector('#compare-modes [data-mode=side]').click();
out.marks = performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]);
out.errs = errs;
return JSON.stringify(out);
