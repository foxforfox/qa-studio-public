'use strict';
// QA Studio page, part 2 of 20: Setup, the gear. Where QA Studio finds things on this Mac, so it works with anyone's
// folders.
//   Photo folders: each with what it holds. "Deliveries" sorts deliveries (a camera shoot there is reference
//   photos, an AI or GEN session folder is finished work); "Working files" like iCloud (edits and renders,
//   in progress unless a folder says otherwise).
//   Data folder: the jobs, the cards from Claude, the drawings (qa_show.py reads it too).
//   Folder words: folder names that say what the photos in them are, on top of the built-in ones (catalog.js).
// Saved by the Mac side in ~/Library/Application Support/QA Studio/settings.json, per Mac; it checks every folder,
// then QA Studio starts again with them. Nothing saved = the usual folders (Dropbox, iCloud).
const Setup = { roots: [], data: '', words: {}, keys: {}, file: '', home: '', saved: false, found: [], defaults: null, editing: null, tab: 'folders', recording: '' };
async function loadSetup() {
  if (!native) return;
  try { Object.assign(Setup, await api('settings')); } catch { /* an older Mac side: the usual folders, no extra words */ }
}
const ROLE_WORD = { deliveries: 'Deliveries (Dropbox)', working: 'Working files (iCloud)' };
// A long path by its last folders: "~/Library/CloudStorage/Dropbox".
const shortPath = (p) => { const t = p.replace(Setup.home, '~'), parts = t.split('/'); return parts.length > 4 ? `${parts[0]}/…/${parts.slice(-2).join('/')}` : t; };
const WORD_KINDS = ['ref', 'final', 'scrap', 'older'];
function renderSetup() {
  const s = Setup.editing;
  $('setup-roots').innerHTML = s.roots.map((r, i) => `<li data-i="${i}">
      <input class="setup-name" value="${esc(r.name || '')}" aria-label="Name" placeholder="Name">
      <span class="setup-path" title="${esc(r.path)}">${esc(shortPath(r.path))}</span>
      <select class="setup-role" aria-label="What it holds">${Object.entries(ROLE_WORD).map(([k, w]) => `<option value="${k}" ${r.role === k ? 'selected' : ''}>${w}</option>`).join('')}</select>
      <button class="quiet" type="button" data-act="pick" title="Choose another folder">Choose…</button>
      <button class="icon" type="button" data-act="remove" title="Take this folder off" aria-label="Take this folder off">${icon('x')}</button></li>`).join('')
    || '<li class="hint">No photo folders yet: add one.</li>';
  const have = new Set(s.roots.map((r) => r.path));
  $('setup-found').innerHTML = Setup.found.filter((f) => !have.has(f.path)).map((f) => `<button class="quiet" type="button" data-add="${esc(f.path)}" data-name="${esc(f.name)}" data-role="${f.role}" title="${esc(f.path)}">+ ${esc(f.name)}</button>`).join('');
  $('setup-data').textContent = s.data.replace(Setup.home, '~');
  for (const k of WORD_KINDS) $(`setup-${k}`).value = (s.words[k] || []).join(', ');
  $('setup-file').textContent = `Saved on this Mac in ${Setup.file.replace(Setup.home, '~')}${Setup.saved ? '' : ' (nothing saved yet: these are the usual folders)'}.`;
  $('setup-error').hidden = true;
}
function showSetup() {
  if (!native) return toast('Setup needs the QA Studio app');
  Setup.editing = { roots: Setup.roots.map((r) => ({ ...r })), data: Setup.data, words: { ...Setup.words }, keys: { ...Setup.keys } };
  Setup.recording = '';
  setSetupTab(Setup.tab);
  renderSetup();
  if (!$('setup-dialog').open) $('setup-dialog').showModal();
}
// What the boxes say now (names, roles and words are read straight from them).
function readSetupForm() {
  const s = Setup.editing;
  for (const li of $('setup-roots').querySelectorAll('li[data-i]')) {
    const r = s.roots[+li.dataset.i];
    r.name = li.querySelector('.setup-name').value.trim() || base(r.path);
    r.role = li.querySelector('.setup-role').value;
  }
  for (const k of WORD_KINDS) s.words[k] = $(`setup-${k}`).value.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  return s;
}
const pickFolder = (at) => api('pickFolder', at ? { at } : {}).catch(() => null);
$('setup-roots').addEventListener('click', async (e) => {
  const act = e.target.closest('button')?.dataset.act, li = e.target.closest('li[data-i]');
  if (!act || !li) return;
  const s = readSetupForm(), r = s.roots[+li.dataset.i];
  if (act === 'remove') s.roots.splice(+li.dataset.i, 1);
  if (act === 'pick') { const p = await pickFolder(r.path); if (p) Object.assign(r, { path: p, name: r.name || base(p) }); }
  renderSetup();
});
$('setup-found').addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  readSetupForm().roots.push({ name: b.dataset.name, path: b.dataset.add, role: b.dataset.role });
  renderSetup();
});
$('setup-add').addEventListener('click', async () => {
  const s = readSetupForm(), p = await pickFolder(Setup.home);
  if (p && !s.roots.some((r) => r.path === p)) s.roots.push({ name: base(p), path: p, role: /dropbox/i.test(p) ? 'deliveries' : 'working' });
  renderSetup();
});
$('setup-data-pick').addEventListener('click', async () => {
  const s = readSetupForm(), p = await pickFolder(s.data);
  if (p) s.data = p;
  renderSetup();
});
$('setup-reset').addEventListener('click', () => {
  Setup.editing = { ...Setup.editing, roots: Setup.defaults.roots.map((r) => ({ ...r })), data: Setup.defaults.data, words: {} };
  renderSetup();
});
$('setup-cancel').addEventListener('click', () => $('setup-dialog').close());
// Save: keys alone are saved at once (no restart); a change to the folders saves everything and starts QA Studio again.
const rootsKey = (roots) => JSON.stringify(roots.map((r) => [r.name, r.path, r.role]));
const sameFolders = (s) => rootsKey(s.roots) === rootsKey(Setup.roots) && s.data === Setup.data && WORD_KINDS.every((k) => (s.words[k] || []).join() === (Setup.words[k] || []).join());
$('setup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const s = readSetupForm();
  try {
    if (sameFolders(s)) {
      await api('saveKeys', { keys: s.keys });
      Setup.keys = { ...s.keys };
      toast('Keys saved. The menus show them too.');
    } else {
      await api('saveSettings', { settings: { roots: s.roots, data: s.data, words: s.words, keys: s.keys } });
      toast('Saved. QA Studio starts again with them.');
    }
    $('setup-dialog').close();
  } catch (err) {
    $('setup-error').textContent = String(err.message || err);
    $('setup-error').hidden = false;
  }
});

// ---------- Keys ----------
// One row per thing a key does (main.js KEY_DEFAULTS, KEY_WORDS): its key, click it and press another. A key another row
// uses is refused, in words. Only the keys she changed are kept; "usual" puts one back.
const keyCap = (k) => (k === ' ' ? 'Space' : k.toUpperCase());
function setSetupTab(tab) {
  Setup.tab = tab;
  for (const b of document.querySelectorAll('.setup-tabs [data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  $('setup-folders').hidden = tab !== 'folders';
  $('setup-keys').hidden = tab !== 'keys';
  if (tab === 'keys') renderKeys();
  $('setup-save').textContent = tab === 'keys' ? 'Save' : 'Save and restart';
}
function renderKeys() {
  const keys = Setup.editing.keys, now = (a) => keys[a] || KEY_DEFAULTS[a];
  $('setup-keylist').innerHTML = Object.keys(KEY_DEFAULTS).map((a) => `<li>
      <span>${esc(KEY_WORDS[a])}</span>
      <button class="key-cap ${Setup.recording === a ? 'recording' : ''}" type="button" data-key-for="${a}" title="Click, then press the key you want">${Setup.recording === a ? 'Press a key…' : esc(keyCap(now(a)))}</button>
      <button class="link" type="button" data-key-usual="${a}" ${keys[a] ? '' : 'hidden'} title="Back to the usual key">usual: ${esc(keyCap(KEY_DEFAULTS[a]))}</button></li>`).join('');
}
$('setup-dialog').addEventListener('click', (e) => {
  const tab = e.target.closest('.setup-tabs [data-tab]');
  if (tab) { readSetupForm(); return setSetupTab(tab.dataset.tab); }
  const cap = e.target.closest('[data-key-for]'), usual = e.target.closest('[data-key-usual]');
  if (cap) { Setup.recording = Setup.recording === cap.dataset.keyFor ? '' : cap.dataset.keyFor; $('setup-error').hidden = true; renderKeys(); }
  if (usual) { delete Setup.editing.keys[usual.dataset.keyUsual]; renderKeys(); }
});
$('keys-reset').addEventListener('click', () => { Setup.editing.keys = {}; Setup.recording = ''; renderKeys(); });
// the next key pressed while a row waits for one
addEventListener('keydown', (e) => {
  if (!Setup.recording || !$('setup-dialog').open) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const a = Setup.recording;
  if (e.key === 'Escape') { Setup.recording = ''; return renderKeys(); }
  if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) { $('setup-error').textContent = 'Press one letter, number or sign (no ⌘, arrows or Esc).'; $('setup-error').hidden = false; return; }
  const k = e.key.toLowerCase(), keys = Setup.editing.keys, now = (x) => keys[x] || KEY_DEFAULTS[x];
  const taken = Object.keys(KEY_DEFAULTS).find((x) => x !== a && now(x) === k);
  if (taken) { $('setup-error').textContent = `${keyCap(k)} is already ${KEY_WORDS[taken]}. Change that one first.`; $('setup-error').hidden = false; return; }
  if (k === KEY_DEFAULTS[a]) delete keys[a]; else keys[a] = k;
  Setup.recording = '';
  $('setup-error').hidden = true;
  renderKeys();
}, true);
$('setup').addEventListener('click', showSetup);
