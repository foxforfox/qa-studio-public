'use strict';
// QA Studio page, part 9 of 20: the box to add a product or a to-do, a job's settings, and the folder picker. Split out of jobs.js in the 2026-11-24 refactor.

// ---------- one box to add things ----------
const AddBox = { matches: [], active: 0, query: '' }; // query = what the matches were worked out for
function suggest() {
  const q = $('add-input').value.trim();
  AddBox.query = q;
  if (q.length < 2 || !Catalog.ready) { $('suggest').hidden = true; AddBox.matches = []; AddBox.active = 'todo'; return; }
  const have = new Set(currentJob().tasks.map((t) => t.sku));
  AddBox.matches = searchProducts(q).slice(0, 6);
  AddBox.active = 0;
  $('suggest').innerHTML = AddBox.matches.map((e, i) => `
    <li data-i="${i}" aria-selected="${i === 0}"><img class="thumb" src="${esc(thumbURL(coverPhoto(e), 120))}" alt="">
      <span><b>${esc(e.name || e.sku)}</b><small>${e.name ? e.sku : ''}${have.has(e.sku) ? ' · already in this job' : ''}</small></span></li>`).join('')
    + `<li data-i="todo" aria-selected="${!AddBox.matches.length}"><span class="thumb none">+</span><span>Add “${esc(q)}” as a to-do</span></li>`;
  if (!AddBox.matches.length) AddBox.active = 'todo';
  $('suggest').hidden = false;
}
function addPicked(which) {
  const l = currentJob(), q = $('add-input').value.trim();
  if (!q) return;
  if (AddBox.query !== q) { suggest(); which = AddBox.active; } // Return came before the list caught up with the typing
  const e = which === 'todo' ? null : AddBox.matches[which];
  const sku = e?.sku || skuOf(q);
  const already = sku && l.tasks.find((x) => x.sku === sku);
  $('add-input').value = '';
  $('suggest').hidden = true;
  if (already) return openItem(itemOfTask(already));
  const t = e ? newTask({ sku: e.sku, text: e.name }) : skuOf(q) ? newTask({ sku: skuOf(q) }) : newTask({ text: q });
  l.tasks.push(t);
  save(); renderSidebar(); renderColumn(); openItem(itemOfTask(t));
}
$('add-input').addEventListener('input', debounce(suggest, 100));
$('add-input').addEventListener('keydown', (e) => {
  const opts = [...AddBox.matches.keys(), 'todo'];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const i = opts.indexOf(AddBox.active) + (e.key === 'ArrowDown' ? 1 : -1);
    AddBox.active = opts[(i + opts.length) % opts.length];
    for (const li of $('suggest').children) li.setAttribute('aria-selected', String(String(li.dataset.i) === String(AddBox.active)));
  }
  if (e.key === 'Escape') $('suggest').hidden = true;
});
$('add-form').addEventListener('submit', (e) => { e.preventDefault(); addPicked(AddBox.active); });
$('suggest').addEventListener('mousedown', (e) => {
  const li = e.target.closest('li');
  if (li) { e.preventDefault(); addPicked(li.dataset.i === 'todo' ? 'todo' : +li.dataset.i); }
});
$('add-input').addEventListener('blur', () => setTimeout(() => { $('suggest').hidden = true; }, 150));

// ---------- job settings ----------
const JobDialog = { job: null, folder: '', armed: false };
// The jobs were replaced by the copy on disk: the open dialog follows its job, or closes if it is gone.
function jobsReplaced() {
  if (!JobDialog.job) return;
  JobDialog.job = jobs().find((l) => l.id === JobDialog.job.id) || null;
  if (!JobDialog.job && $('job-dialog').open) $('job-dialog').close();
}
function openJobDialog(l) {
  JobDialog.job = l; JobDialog.folder = l?.folder || ''; JobDialog.armed = false;
  $('job-dialog-title').textContent = l ? 'Edit job' : 'New job';
  $('job-name').value = l?.name || '';
  $('job-due').value = l?.due || '';
  $('job-asap').checked = !!l?.asap;
  $('job-delete').hidden = !l;
  $('job-delete').textContent = 'Delete job';
  $('job-hide').hidden = !l;
  $('job-hide').textContent = l?.hidden ? 'I’m doing this after all' : 'I’m not doing this';
  showFolder();
  $('job-dialog').showModal();
  $('job-name').focus();
}
function showFolder() {
  // a long name breaks after an underscore, not mid-word (2026-12-02)
  $('job-folder').innerHTML = JobDialog.folder ? esc(folderWords(expandHome(JobDialog.folder))).replace(/_/g, '_<wbr>') : 'None';
  $('job-folder-clear').hidden = !JobDialog.folder;
}
$('job-due').addEventListener('input', () => { if ($('job-due').value) $('job-asap').checked = false; });
$('job-folder-pick').addEventListener('click', () => openPicker(JobDialog.folder ? expandHome(JobDialog.folder) : DBX, (p) => { JobDialog.folder = p; showFolder(); }));
$('job-folder-clear').addEventListener('click', () => { JobDialog.folder = ''; showFolder(); });
$('job-cancel').addEventListener('click', () => $('job-dialog').close());
$('job-hide').addEventListener('click', () => {
  const l = JobDialog.job;
  $('job-dialog').close();
  if (l.hidden) return putJobAway(l, false);
  l.hidden = true; delete l.done; // not doing it: put away without calling it done
  save();
  if (currentJob() === l) select(waitingCards().length ? 'review' : 'recent'); else renderSidebar();
  toast(`${l.name} moved to Done and not doing`);
});
$('job-delete').addEventListener('click', () => {
  if (!JobDialog.armed) { JobDialog.armed = true; $('job-delete').textContent = 'Click again to delete'; return; }
  App.data.lists = jobs().filter((l) => l !== JobDialog.job);
  if (App.item?.taskId && !findTask(App.item.taskId)) App.item = null; // an open to-do went with its job
  save(); $('job-dialog').close(); select('recent');
});
$('job-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const fields = { name: $('job-name').value.trim(), due: $('job-due').value, asap: $('job-asap').checked, folder: JobDialog.folder };
  const l = JobDialog.job ? Object.assign(JobDialog.job, fields) : newJob(fields);
  if (!JobDialog.job) jobs().push(l);
  $('job-dialog').close();
  save();
  select(`job:${l.id}`);
  if (Catalog.ready) fillJobsFromFolders().then((added) => { if (added) { renderSidebar(); renderColumn(); toast(`${plural(added, 'product')} added from the folder`); } });
});

// ---------- folder picker ----------
const FolderPicker = { path: '', parent: null, onPick: null };
function openPicker(start, onPick) {
  FolderPicker.onPick = onPick;
  $('picker').showModal();
  browse(start);
}
async function browse(path) {
  let r;
  try {
    r = JSON.parse(await api('ls', { path }));
  } catch (e) {
    // Nothing is chosen until a folder really opens (the job's old folder may have been renamed).
    Object.assign(FolderPicker, { path: '', parent: null });
    $('picker-use-folder').disabled = true;
    $('picker-path').textContent = `Can’t open that folder: ${e.message || e}`;
    if (path !== DBX) browse(DBX);
    return;
  }
  Object.assign(FolderPicker, { path: r.path, parent: r.parent });
  $('picker-use-folder').disabled = false;
  $('picker-path').textContent = folderWords(r.path) || r.path;
  $('picker-up').disabled = !r.parent;
  $('picker-roots').innerHTML = r.roots.map((x) => `<button class="quiet" data-path="${esc(x.path)}">${esc(x.name)}</button>`).join('');
  const dirs = r.entries.filter((x) => x.dir);
  $('picker-dirs').innerHTML = dirs.map((x) => `<li><button data-path="${esc(x.path)}">${esc(x.name)}</button></li>`).join('') || '<li class="empty">No folders inside</li>';
}
$('picker').addEventListener('click', (e) => {
  if (e.target === $('picker')) return $('picker').close(); // backdrop
  const b = e.target.closest('button[data-path]');
  if (b) browse(b.dataset.path);
});
$('picker-up').addEventListener('click', () => FolderPicker.parent && browse(FolderPicker.parent));
$('picker-use-folder').addEventListener('click', () => { $('picker').close(); FolderPicker.onPick(FolderPicker.path); });
$('picker-close').addEventListener('click', () => $('picker').close());
