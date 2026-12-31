// What a result has to show. These look at the saved site, never at the wording of a prompt or an answer.
const flat = plan => {
  const all = {}, add = s => Object.assign(all, s || {});
  add(plan?.design?.styles); for (const p of plan?.pages || []) { add(p.styles); for (const s of p.sections || []) add(s.styles); }
  return all;
};
// The parts of a look worth reading in one line.
export const signs = plan => plan ? [plan.theme, plan.design?.layout, ...Object.entries(flat(plan)).filter(([k]) => /pattern$|effect|motion|cursor|world/.test(k)).map(([k, v]) => k + '=' + v)].filter(Boolean) : [];

export function check(p, r, before) {
  const bad = [], plan = r.plan;
  if (r.error) bad.push(r.error);
  // Only the owner knows the facts: such a request opens the chat, and nothing is changed yet.
  if (p.want === 'chat') return r.handoff?.type === 'fill' && !r.calls?.length ? [] : [...bad, 'The chat did not open'];
  if (!plan) return bad.length ? bad : ['No site was saved'];
  if (p.want === 'any') return bad;
  if (before && JSON.stringify(before) === JSON.stringify(plan)) bad.push('Nothing changed' + (r.reply ? ': ' + r.reply.slice(0, 160) : ''));
  if (before) for (const page of before.pages) if (!plan.pages.some(q => q.slug === page.slug)) bad.push('A page is gone: ' + page.slug);
  // Freedom of choice, both ways: a retro wish gets a world, an ordinary one never does.
  const world = plan.design?.styles?.['page.world'], moved = flat(plan), was = flat(before);
  if (p.want === 'retro' && !world) bad.push('A retro wish, but no world');
  if (p.want === 'plain' || p.want === 'modern') for (const key of ['page.world', 'page.effect', 'heading.effect', 'hero.stickers', 'page.trail']) if (moved[key] && (p.want === 'modern' || moved[key] !== was[key])) bad.push(`Not asked for: ${key}=${moved[key]}`);
  if (p.want === 'effect' && !['page.effect', 'heading.effect', 'hero.stickers', 'page.trail'].some(k => moved[k] && moved[k] !== was[k]) && !plan.pages.some(g => g.sections?.some(x => ['ticker', 'badges', 'stickers', 'pet', 'tune'].includes(x.kind)))) bad.push('Asked for an effect or a toy, got none');
  if (p.want === 'effect' && world) bad.push('Only a detail was asked for, but the whole look changed');
  if (p.want === 'filled') plan.pages.forEach((page, n) => {
    const was = before.pages[n], words = [page.intro, ...page.sections.map(s => s.text)].join(' ').toLowerCase().split(/[^\p{L}]+/u);
    if (!page.intro || page.sections.some(s => !s.text)) bad.push('Still empty: ' + page.slug);
    if (page.title !== was.title || page.heading !== was.heading || page.sections.some((s, i) => was.sections[i].text && s.text !== was.sections[i].text)) bad.push('The owner’s own words changed: ' + page.slug);
    const hits = list => words.filter(w => list.includes(w)).length;
    if (p.lang === 'de' && hits(['the', 'and', 'our', 'your', 'with', 'for', 'we', 'you']) >= hits(['der', 'die', 'das', 'und', 'wir', 'dein', 'deine', 'mit', 'für', 'dir', 'ist'])) bad.push('Not in German: ' + page.slug);
  });
  if (p.has) { const all = JSON.stringify(plan); for (const h of p.has) if (!all.includes(h)) bad.push('Missing: ' + h); }
  return bad;
}
