import { mountSealedFrame } from '../bridge/host.js';

const token = location.pathname.split('/').pop()!;
const container = document.getElementById('prospectApp')!;
const status = document.getElementById('prospectStatus')!;
const frame = mountSealedFrame(container, { frameId: 'prospect', src: `/prospect-frame/${encodeURIComponent(token)}` }, {
  bridgeUrl: `/api/prospect/${encodeURIComponent(token)}/bridge`, closeUrl: null,
  onDead: close,
  onError: () => { status.textContent = 'This part of the preview could not load.'; },
});
frame.iframe.title = 'Prospect app';

function close() {
  frame.host.kill('closed'); frame.iframe.remove();
  status.textContent = 'This prospect link has closed.';
}

// Revocation also closes a page that is still open. Data already seen cannot be recalled.
async function check() {
  try {
    const response = await fetch(`/api/prospect/${encodeURIComponent(token)}/status`, { cache: 'no-store' });
    if (!response.ok) close();
  } catch { /* Retry when the connection returns. */ }
}
setInterval(() => { void check(); }, 30_000);
window.addEventListener('focus', () => { void check(); });
