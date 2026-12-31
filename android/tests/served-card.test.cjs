// The directory's card of a site (DirectoryLink.card, mirrored by the simulator's siteCard) and its guestbook check describe
// what visitors get: the served copy in live/, never pages that are still being edited in site/.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('the site card and the guestbook check read the published copy, not the one being edited', async () => {
  const { siteCard, hasGuestbook } = await import(path.join(__dirname, '../../tools/sim/lib/host.mjs'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-card-'));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  write('live/.plan.json', JSON.stringify({ title: 'Published name', pages: [{ slug: 'home' }] }));
  write('live/index.html', '<a href="/pages/visit.html">Visit</a>');
  write('live/pages/visit.html', '<form class="biz-form" method="post" action="/callback"><input type="hidden" name="kind" value="Ask for a visit"></form>');
  write('last-plan.json', JSON.stringify({ title: 'Half-typed new nam', pages: [{ slug: 'home' }, { slug: 'guestbook' }] }));
  write('site/index.html', '<a href="/pages/order.html">Order</a>');
  const card = siteCard(root);
  assert.equal(card.title, 'Published name');
  assert.equal(card.ask, 'Ask for a visit');
  assert.equal(hasGuestbook(root), false);
  fs.rmSync(root, { recursive: true, force: true });
});

// MainActivity.finishGuestbook (mirrored by the simulator): adding a friend tells the page whether the Friends block went
// online and whether the friend was told, so its words match what visitors get.
test('adding a friend passes on that the Friends block is online, and that the friend was told', async () => {
  const { Phone } = await import(path.join(__dirname, '../../tools/sim/lib/phone.mjs'));
  const sent = [];
  const fake = { root: os.tmpdir(), plan: {}, siteChanged() {}, updateHistoryControls() {}, nativeJson: async () => ({ plan: { title: 'x' } }), resolveJs: (id, r) => sent.push(r) };
  await Phone.prototype.finishGuestbook.call(fake, 'a', { ok: true, online: true, told: true });
  await Phone.prototype.finishGuestbook.call(fake, 'b', { ok: true });
  assert.equal(sent[0].online, true);
  assert.equal(sent[0].told, true);
  assert.equal(sent[1].online, undefined);
});
