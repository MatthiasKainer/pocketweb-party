// Starts a music or video player only when it is tapped (until then nothing is requested from the service), and lets a photo
// opened large be swiped to the next or previous one (its Previous and Next links work without this).
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('.player-play');
  if (!b) return;
  var u = b.getAttribute('data-embed') || '';
  if (!/^https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/|w\.soundcloud\.com\/player\/|open\.spotify\.com\/embed\/)/.test(u)) return;
  var f = document.createElement('iframe');
  f.src = u; f.className = 'player-frame'; f.title = b.getAttribute('aria-label') || '';
  f.setAttribute('allow', 'autoplay; encrypted-media; fullscreen'); f.setAttribute('allowfullscreen', ''); f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  var card = b.closest('.player-card');
  card.classList.add('on'); card.insertBefore(f, b); b.remove();
});
var swipe = null;
document.addEventListener('touchstart', function (e) { swipe = e.touches.length === 1 && document.querySelector('.lightbox:target') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
document.addEventListener('touchend', function (e) {
  var box = swipe && document.querySelector('.lightbox:target'), t = e.changedTouches[0];
  if (!box) return;
  var dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  var to = box.querySelector(dx < 0 ? '.lightbox-next' : '.lightbox-prev');
  if (to) to.click();
}, { passive: true });
