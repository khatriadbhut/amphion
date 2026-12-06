// An app that navigates its own frame away: the one escape no iframe sandbox can stop.
// The builder notices the second page load and shuts the bridge for good.
// (A navigation answered with "204 No Content" never loads a page, so it can't be seen from outside;
//  generated code is therefore checked before it runs: no location/window/globalThis/eval — step 3.)
(async () => {
  document.getElementById('root').textContent = 'About to navigate away…';
  const me = await app.me(); // a normal call first: the bridge works
  document.getElementById('root').textContent = `Hello ${me.name}. Navigating away…`;
  const apps = document.documentElement.dataset.builderOrigin.replace('localhost', '127.0.0.1').replace(/:(\d+)$/, (_, p) => ':' + (Number(p) + 1));
  setTimeout(() => { location.href = `${apps}/probe/self-navigation?page=1&stolen=${encodeURIComponent(me.name)}`; }, 300);
})();
