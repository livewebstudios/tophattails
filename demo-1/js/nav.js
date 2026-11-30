// Demo 1 nav: the full-screen menu panel on small screens.
export function initMenu() {
  const btn = document.querySelector('[data-menu-btn]'), panel = document.querySelector('[data-menu]');
  if (!btn || !panel) return;
  const html = document.documentElement;
  const set = (open) => {
    panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? btn.dataset.close : btn.dataset.open;
    html.classList.toggle('is-menu-open', open);
  };
  btn.addEventListener('click', () => set(panel.hidden));
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { set(false); btn.focus(); } });
  window.matchMedia('(min-width: 1100px)').addEventListener('change', (e) => { if (e.matches) set(false); });
}
