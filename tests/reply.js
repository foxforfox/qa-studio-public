// Test: the app shows where her answer to a card is (2026-11-23). A card whose session waits says "Claude is waiting
// for your answer"; answering it says it was sent to a waiting session; once the session has read it (qa_show.py
// writes answer.read) the card says "Claude has your answer"; an answer nobody waits for says "not read yet".
// Pass: every value true, errs [].
const errs = [], out = {}; addEventListener('error', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const photo = coverPhoto(Catalog.newest.find((e) => coverPhoto(e)));
const put = (id, card) => api('deskSave', { id, json: JSON.stringify({ id, at: nowSec(), from: 'test', front: false, kind: 'show', title: 'Reply test', right: photo, ...card }) });
const head = () => $('v-head').textContent.replace(/\s+/g, ' ');
await put('r1', { session: 'sessA', listening: { session: 'sessA', until: nowSec() + 600 } });
await put('r2', { session: 'sessA', at: nowSec() - 5 });
await wait(3600);
select('review', { cardId: 'r1' }); await wait(400);
out.waiting = head().includes('Claude is waiting for your answer');
$('v-head').querySelector('[data-v=good]').click(); $('v-head').querySelector('[data-act=send]').click(); await wait(500);
out.sentToWaiting = $('toast').textContent.includes('Claude is waiting for it') && deskCard('r1').answer.verdict === 'good';
select('answered', { cardId: 'r1' }); await wait(400);
out.pickingUp = head().includes('Sent · Claude is picking it up');
// the session read it: qa_show.py marks the answer
const c = deskCard('r1'); delete c.listening;
await put('r1', { ...c, answer: { ...c.answer, read: { at: nowSec(), session: 'sessA', how: 'wait' } } });
await wait(3600);
out.read = head().includes('Claude has your answer') && !!$('v-head').querySelector('.answer-state.read');
// nobody waits for this one
select('review', { cardId: 'r2' }); await wait(400);
out.quietBefore = !head().includes('waiting for your answer');
$('v-head').querySelector('[data-v=good]').click(); $('v-head').querySelector('[data-act=send]').click(); await wait(500);
out.sentToIdle = $('toast').textContent.includes('Claude gets it at its next step');
select('answered', { cardId: 'r2' }); await wait(400);
out.notReadYet = head().includes('not read yet');
out.errs = errs;
return JSON.stringify(out);
