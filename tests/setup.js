// Test: Setup, the gear. The window shows the photo folders with what each holds, the data folder and the folder
// words; Save checks every folder (a folder that isn't there is refused, in words) and writes the settings (in a test,
// a scratch file and no restart); an extra folder word sorts like a built-in one; "Back to the usual folders" puts the
// usual ones back. Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 1. the window, from the gear
$('setup').click(); await wait(400);
const rows = () => [...$('setup-roots').querySelectorAll('li[data-i]')];
out.opens = $('setup-dialog').open && rows().length === 2 && rows()[0].querySelector('.setup-role').value === 'deliveries'
  && rows()[1].querySelector('.setup-role').value === 'working' && $('setup-data').textContent.endsWith('data') && /usual folders/.test($('setup-file').textContent);
out.rolesInScan = Catalog.roots.list.length === 2 && Catalog.roots.list[0].role === 'deliveries' && Catalog.roots.list[1].role === 'working';
// 2. a folder that isn't there is refused, and said so
Setup.editing.roots[0].path = `${Setup.home}/no such folder for qa`; renderSetup();
$('setup-form').requestSubmit(); await wait(500);
out.refused = !$('setup-error').hidden && /not a folder/.test($('setup-error').textContent) && $('setup-dialog').open;
// 3. the usual folders back, an extra folder word, saved
$('setup-reset').click(); await wait(100);
$('setup-ref').value = 'my shoots, Camera Day';
$('setup-form').requestSubmit(); await wait(800);
const saved = await api('settings');
out.saved = !$('setup-dialog').open && saved.saved === true && saved.words.ref.join() === 'my shoots,camera day' && saved.file.includes('qa-studio-test');
// 4. the word sorts like a built-in one (the running app read the settings at start; the page takes them in here)
Setup.words = saved.words;
const dir = `${Catalog.roots.icl}/Some Product S1234567/camera day`;
out.wordSorts = folderRule(dir, Catalog.roots).sure === 'ref' && folderRule(`${Catalog.roots.icl}/Some Product S1234567/edits`, Catalog.roots).sure === '';
out.deliveriesRule = folderRule(`${Catalog.roots.dbx}/AI_BULK/2026/11_NOV/AI session`, Catalog.roots).rest === 'final' && folderRule(`${Catalog.roots.icl}/x`, Catalog.roots).rest === 'work';
out.errs = errs;
return JSON.stringify(out);
