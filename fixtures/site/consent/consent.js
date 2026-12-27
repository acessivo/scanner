// Fixture cookie banners: a choice is stored in a cookie, so later pages of
// the same scan (the same browser context) do not show the banner again.
(function () {
  const stored = /(?:^|; )fixture_consent=([^;]*)/.exec(document.cookie);
  const close = () => {
    for (const el of document.querySelectorAll('[data-fixture-banner], [data-fixture-backdrop]')) {
      el.remove();
    }
    document.body.style.overflow = '';
    for (const el of document.querySelectorAll('[data-fixture-hidden]')) {
      el.removeAttribute('aria-hidden');
    }
  };
  const choose = (value) => {
    document.cookie = 'fixture_consent=' + value + '; path=/';
    close();
  };
  window.fixtureChoose = choose;
  if (stored) {
    close();
    return;
  }
  for (const el of document.querySelectorAll('[data-fixture-choice]')) {
    el.addEventListener('click', () => choose(el.getAttribute('data-fixture-choice')));
  }
  // A platform-like function, as some consent platforms offer.
  window.FixtureCmp = { rejectAll: () => choose('reject-function') };
  // Messages from a banner in a same-origin iframe.
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data && event.data.fixtureChoice) choose(event.data.fixtureChoice);
  });
})();
