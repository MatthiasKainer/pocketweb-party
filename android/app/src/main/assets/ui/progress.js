/* Fake build progress from the approved loading screen.
   Fast at first, then eases toward 95% and crawls until the edit finishes. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PocketProgress = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var MARKS = [0, 18, 40, 67, 86, 100];
  var CIRC = 226.2;

  function stepIndex(p) {
    var s = -1;
    for (var i = 0; i < MARKS.length - 1; i++) {
      if (p >= MARKS[i] && p < MARKS[i + 1]) s = i;
    }
    return s < 0 ? 4 : s;
  }

  function stepProgress(p, dt, editDone) {
    var target = editDone ? 100 : 95;
    var k = editDone ? 1.6 : (p < 40 ? 0.9 : p < 70 ? 0.35 : p < 88 ? 0.16 : 0.05);
    var next = p + (target - p) * k * dt;
    if (next < p) next = p;
    return Math.min(target, next);
  }

  function etaText(p) {
    var I = (typeof globalThis !== 'undefined' ? globalThis : this).PocketI18n, W = function (k, v) { return I ? I.t(k, v) : k; };
    if (p >= 94) return W('load.almost');
    var r = Math.max(3, Math.round((100 - p) * 0.55));
    return W('load.secondsLeft', { n: r });
  }

  return { MARKS: MARKS, CIRC: CIRC, stepIndex: stepIndex, stepProgress: stepProgress, etaText: etaText };
});
