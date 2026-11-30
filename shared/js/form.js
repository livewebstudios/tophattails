// shared/js/form.js
// The booking form: preselects the "What are you noticing?" option from any part or service button,
// and posts to Formspree without leaving the page.
export function initForm() {
  const form = document.querySelector('[data-book-form]');
  if (!form) return;
  const select = form.querySelector('[name="noticing"]');
  const status = form.querySelector('[data-status]');
  const button = form.querySelector('button');

  document.addEventListener('click', (e) => {
    const from = e.target.closest('[data-noticing]');
    if (!from || !select) return;
    const opt = [...select.options].find((o) => o.dataset.part === from.dataset.noticing);
    if (opt) { select.value = opt.value; select.dispatchEvent(new Event('change', { bubbles: true })); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.querySelector('[name="_gotcha"]').value) { done(true); return; }
    button.disabled = true; form.classList.add('is-sending');
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
      done(res.ok);
    } catch (err) { done(false); }
  });

  function done(ok) {
    button.disabled = false; form.classList.remove('is-sending');
    status.textContent = ok ? status.dataset.success : status.dataset.error;
    status.classList.toggle('is-error', !ok); status.classList.toggle('is-ok', ok);
    if (ok) form.reset();
  }
}
