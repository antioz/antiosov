// Переключатель светлой/тёмной темы на контентных страницах antiosov.ru.
// Дефолт — светлая (исходная); выбор сохраняется в localStorage.theme.
(function () {
  var root = document.documentElement;
  var KEY = 'theme';

  function current() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

  function meta() {
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = current() === 'dark' ? '#0a0a0a' : '#ffffff';
  }

  function label(btn) {
    var dark = current() === 'dark';
    var t = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
    btn.setAttribute('aria-label', t);
    btn.title = t;
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
  }

  function apply(t) {
    root.setAttribute('data-theme', t);
    try { localStorage.setItem(KEY, t); } catch (e) {}
    meta();
    var btn = document.getElementById('themeToggle');
    if (btn) label(btn);
    try { window.dispatchEvent(new CustomEvent('antiosov:theme', { detail: { theme: t } })); } catch (e) {}
  }

  function init() {
    if (document.querySelector('.src-switch')) document.body.classList.add('has-src-switch');
    meta();
    if (document.getElementById('themeToggle')) return;
    var btn = document.createElement('button');
    btn.id = 'themeToggle';
    btn.type = 'button';
    btn.innerHTML =
      '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
      '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    btn.addEventListener('click', function () { apply(current() === 'dark' ? 'light' : 'dark'); });
    document.body.appendChild(btn);
    label(btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.addEventListener('storage', function (e) {
    if (e.key === KEY && (e.newValue === 'dark' || e.newValue === 'light')) {
      root.setAttribute('data-theme', e.newValue);
      meta();
      var btn = document.getElementById('themeToggle');
      if (btn) label(btn);
    }
  });
})();
