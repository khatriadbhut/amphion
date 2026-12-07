import type { SendReview } from '../../shared/connections.js';

/** Builder-owned UI. Content is loaded from the held server record, never from the frame. */
export async function confirmSend(frameId: string, id: string): Promise<unknown> {
  const url = `/api/connections/confirmations/${encodeURIComponent(id)}`;
  const read = await fetch(`${url}?frameId=${encodeURIComponent(frameId)}`, { credentials: 'same-origin' });
  const review: SendReview = await read.json();
  if (!read.ok) throw new Error('This confirmation has closed. Send again from the app.');
  return new Promise((resolve, reject) => {
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    dialog.className = 'send-confirmation'; dialog.setAttribute('aria-label', 'Confirm send');
    const title = document.createElement('h2'); title.textContent = 'Send this message?';
    const notice = document.createElement('p'); notice.textContent = 'This app holds patient details. Check the destination and the full message before sending.';
    const destination = document.createElement('p'); destination.className = 'send-destination'; destination.textContent = review.destination;
    const local = document.createElement('p'); local.textContent = 'Delivery: local test sink. No outside message will be sent.';
    const content = document.createElement('pre'); content.textContent = JSON.stringify(review.payload, null, 2);
    const status = document.createElement('p'); status.setAttribute('role', 'status');
    const cancel = document.createElement('button'); cancel.textContent = 'Cancel'; cancel.className = 'ghost';
    const confirm = document.createElement('button'); confirm.textContent = 'Confirm send'; confirm.className = 'primary';
    const cleanup = () => { clearTimeout(timer); dialog.close(); dialog.remove(); if (previous instanceof HTMLElement) previous.focus(); };
    const decide = async (yes: boolean) => {
      cancel.disabled = true; confirm.disabled = true;
      try {
        const reply = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frameId, confirm: yes }) });
        const out = await reply.json();
        if (!reply.ok) throw new Error(out.error?.message ?? 'Could not send this message.');
        cleanup(); resolve(out);
      } catch (e) {
        status.textContent = (e as Error).message;
        confirm.disabled = false; cancel.disabled = false;
        // A closed frame or expired record cannot be retried from this confirmation.
        if (/closed|expired|destination changed/i.test((e as Error).message)) { cleanup(); reject(e); }
      }
    };
    cancel.onclick = () => { void decide(false); };
    confirm.onclick = () => { void decide(true); };
    dialog.oncancel = e => { e.preventDefault(); void decide(false); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('This confirmation expired. Send again from the app.')); }, Math.max(1, Date.parse(review.expiresAt) - Date.now()));
    dialog.append(title, notice, destination, local, content, status, cancel, confirm);
    document.body.append(dialog); dialog.showModal(); cancel.focus();
  });
}
