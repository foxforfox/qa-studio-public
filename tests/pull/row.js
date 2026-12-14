const wait = (ms) => new Promise((r) => setTimeout(r, ms));
localStorage.setItem('qa.tip.4', '1');
select('all'); await wait(1200);
const row = document.querySelector('#items .item[data-sku]'), r = row.getBoundingClientRect();
window.__toasts = []; const realToast = toast; window.toast = (t, ms) => { window.__toasts.push(t); return realToast(t, ms); };
setTimeout(() => console.log('late'), 0);
return JSON.stringify({ sku: row.dataset.sku, x: Math.round(r.left + 80), y: Math.round(r.top + r.height / 2), ih: innerHeight, iw: innerWidth });
