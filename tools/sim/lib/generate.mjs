// MainActivity.generate() for a phone with no AI model: Gemini Nano is not ready, no cloud model is connected
// (provider "auto" resolves to the offline "template" writer). Every branch that needs a model throws the same
// message Kotlin does. With the optional fake model (see README) a few more branches answer deterministically.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AgentContext, AiEditPlanner, DirectEdits, ToolEditPlanner, previewPage, kotlinDir } from './edits.mjs';
import { clip } from './util.mjs';


class Cancelled extends Error {}

export async function generate(phone, shellId, raw, fresh, replaceExisting, activePage, rewriteField, selectedSection, o = {}) {
  const { interview = null, polish = false, brief = null, preset = null, sourcePage = '', sourcePhotos = null, template = null } = o;
  const request = raw.trim();
  if (!request) return phone.resolveJs(shellId, { error: phone.w('m.describeWhatToBuild') });
  if (request.length > 1600) return phone.resolveJs(shellId, { error: phone.w('m.thisRequestIsToo') });
  if (phone.editBusy) return phone.resolveJs(shellId, { error: phone.w('m.stillFinishingThePrevious') });
  phone.setBusy(true);
  phone.activeGenerationId = shellId;
  phone.cancelRequested = false;
  const ensureActive = () => { if (phone.cancelRequested) throw new Cancelled(); };
  const checked = async (action, payload) => {
    const r = await phone.engine.json(phone.root, action, payload);
    if (!r.ok) throw new Error(String(r.error || phone.w('m.couldNotUpdateThe')).slice(0, 250));
    return r;
  };
  let before = null, snapshotKnown = false, cancelled = false, warning = null, alreadyApplied = false, usedPreset = false;
  let openedPage = null, assistantReply = null, contentHandoff = null;
  const problems = [], omissions = [];
  let noModel = false;
  const report = (phase, message, preview, slug) => phone.reportGeneration(shellId, phase, message, preview, slug);
  try {
    report(0, phone.w('m.readingYourSavedSite'));
    const initial = await checked('plan', {});
    before = initial.plan || null;
    snapshotKnown = true;
    if (fresh && before && !replaceExisting) throw new Error(phone.w('m.aSiteAlreadyExists'));
    const current = fresh ? null : before;
    const articlePhotos = interview && current ? AgentContext.selectedPhotos(current, sourcePhotos) : [];
    const limits = [[/^site:title$/, 90], [/^site:tagline$/, 240], [/^[a-z0-9-]+:heading$/, 110], [/^[a-z0-9-]+:intro$/, 480], [/^[a-z0-9-]+:section:(?:[0-9]|1[01]):text$/, 950], [/^[a-z0-9-]+:section:(?:[0-9]|1[01]):title$/, 100]];
    let rewriteLimit = 0;
    if (rewriteField) {
      const hit = limits.find(([re]) => re.test(rewriteField));
      if (!hit) throw new Error(phone.w('m.selectATextBlock'));
      rewriteLimit = hit[1];
    }
    let rewriteText = null;
    if (rewriteLimit > 0) {
      if (!current) throw new Error(phone.w('m.createASiteBefore'));
      rewriteText = phone.lookup(current, rewriteField);
      if (!rewriteText || !rewriteText.trim()) throw new Error(phone.w('m.thisTextBlockIs'));
    }
    const saveInterview = async draft => {
      ensureActive();
      const preview = await checked('content_preview', draft);
      report(2, phone.w('m.articleReady'), preview.plan, preview.pageSlug);
      ensureActive();
      report(3, phone.w('m.savingTheNewEntry'));
      const result = await checked('content_create', draft);
      openedPage = result.pageSlug;
    };
    run: {
      if (interview && !current) throw new Error(phone.w('m.createAWebsiteBefore'));
      if (interview && !polish) {
        usedPreset = true;
        const draft = { ...interview };
        if (articlePhotos.length) draft.source_images = articlePhotos;
        await saveInterview(draft);
        break run;
      }
      const direct = current && rewriteText === null && !interview
        ? (DirectEdits.header(request, current) || DirectEdits.corners(request, activePage, selectedSection) || DirectEdits.palette(request, current, activePage)
          || ((p => p && ToolEditPlanner.paletteTools(p))(AiEditPlanner.preset(request)))) : null;
      if (direct) {
        usedPreset = true;
        report(1, phone.w('m.preparingYourChange'));
        ensureActive();
        const preview = await checked('tools_preview', direct);
        report(2, phone.w('m.previewingChanges'), preview.plan, previewPage(direct[0], current, preview.plan, activePage));
        ensureActive();
        report(3, phone.w('m.savingYourChange'));
        const applied = await checked('tools_commit', direct);
        alreadyApplied = !applied.changed;
        break run;
      }
      const namedPage = current && rewriteText === null && !interview ? AiEditPlanner.simplePageName(request) : null;
      let calls = [], staged = current;
      const previewTools = async all => {
        try { return (await checked('tools_preview', all)).plan; } catch (e) { throw new Error(e.message || 'Invalid edit tool'); }
      };
      const stageTools = async next => {
        const all = ToolEditPlanner.append(calls, next);
        const previous = staged;
        const candidate = await previewTools(all);
        if (JSON.stringify(candidate) === JSON.stringify(previous)) throw new Error('The tools did not change the website.');
        calls = all; staged = candidate;
        report(2, phone.w('m.previewingChanges'), candidate, previewPage(next[0], previous, candidate, activePage));
        return candidate;
      };
      if (namedPage) {
        report(1, phone.w('m.addingPage'));
        await stageTools([ToolEditPlanner.addPage(namedPage)]);
        openedPage = ToolEditPlanner.newPages(current, staged)[0].slug;
      }
      const commitDefaultPage = async () => {
        const page = ToolEditPlanner.newPages(current, staged)[0];
        await stageTools(ToolEditPlanner.defaultPageContent(page));
        ensureActive();
        report(3, phone.w('m.savingPage'));
        await checked('tools_commit', calls);
        usedPreset = true;
      };
      // writer: "template" unless the fake model is on
      const writer = phone.sim.options.fakeModel ? 'fake' : 'template';
      if (writer === 'template') {
        if (interview) throw new Error('AI writing is unavailable. Your conversation is kept; enable Gemini Nano or connect a cloud model in Settings and retry.');
        if (namedPage) { await commitDefaultPage(); break run; }
        phone.lastEngine = 'phone';
        phone.markEngineOffline();
        if (current || rewriteText !== null) { noModel = true; throw new Error(phone.w('m.noHelper')); }
        if (!template) warning = phone.w('m.geminiNanoIsUnavailable');
        report(1, phone.w('m.preparingABasicOffline'));
        const output = template || await phone.offlinePlan(request, preset, before);
        ensureActive();
        report(3, phone.w('m.validatingAndSavingLocally'), output, 'home');
        await checked('save', output);
        phone.rememberStarter(output);
      } else {
        await fakeModel(phone, { checked, report, ensureActive, current, request, preset, before, interview, brief, articlePhotos, rewriteField, rewriteText, rewriteLimit, namedPage, commitDefaultPage, saveInterview });
      }
    }
  } catch (e) {
    if (e instanceof Cancelled) cancelled = true;
    else problems.push(String(e.message || phone.w('m.generationFailed')).slice(0, 1000));
  } finally {
    try {
      if (!problems.length && !cancelled && !assistantReply && !contentHandoff) report(4, phone.w('m.readingTheSavedResult'));
      const result = await phone.engine.json(phone.root, 'plan', {});
      if (!result.ok) throw new Error(result.error || phone.w('m.couldNotReadThe'));
      const saved = result.plan || null;
      phone.plan = saved;
      if (saved && !problems.length && !cancelled && !assistantReply && !contentHandoff) report(4, phone.w('m.savedPreview'), saved, openedPage || activePage);
      const changed = snapshotKnown && JSON.stringify(before) !== JSON.stringify(saved);
      const out = { engine: usedPreset ? 'local' : phone.lastEngine, changed, can_undo: !!result.can_undo, can_redo: !!result.can_redo };
      if (saved) out.plan = saved;
      if (changed && openedPage) out.pageSlug = openedPage;
      out.bytes = phone.siteIndexBytes();
      const notices = [warning, ...problems, ...omissions].filter(Boolean).join('\n').slice(0, 2400);
      if (cancelled) { out.cancelled = true; out.warning = changed ? phone.w('m.cancelledChangesWereSaved') : phone.w('m.cancelled'); }
      else if (!changed && !problems.length && assistantReply) { out.ok = true; out.assistantReply = assistantReply; }
      else if (!changed && !problems.length && contentHandoff) { out.ok = true; out.contentHandoff = contentHandoff; }
      else if ((changed || alreadyApplied) && saved) { out.ok = true; if (alreadyApplied) out.message = phone.w('m.alreadyApplied'); if (notices.trim()) out.warning = notices; }
      else { out.error = notices.trim() || phone.w('m.nothingChangedTryA'); if (noModel) out.no_model = true; }
      phone.updateHistoryControls(result);
      phone.resolveJs(shellId, out);
    } catch (e) {
      phone.resolveJs(shellId, { error: e.message || phone.w('m.couldNotReloadThe') });
    } finally {
      phone.activeGenerationId = null;
      phone.setBusy(false);
    }
  }
}
// The optional fake model (--fake-model). It stands in for the writer only where the Kotlin code asks a model for text;
// everything around it (starter, validation, saving) is the real engine. Answers are fixed so runs repeat.
async function fakeModel(phone, c) {
  phone.lastEngine = 'nano';
  const word = Array.from(c.request).slice(0, 60).join('');
  if (c.interview) {
    // ContentWriter.article would parse a model's text; here the article is the interview's own answers, polished with a fixed sentence.
    const draft = { ...c.interview };
    draft.intro = (draft.intro || '').trim() + ' (written by the simulator model)';
    if (c.articlePhotos.length) draft.source_images = c.articlePhotos;
    await c.saveInterview(draft);
    return;
  }
  if (!c.current) {
    const starter = await phone.starterPlan(c.request, c.preset, c.before);
    let draft = starter.plan;
    c.report(1, phone.w('m.yourWebsiteStructureIs'), draft, 'home');
    for (const page of ToolEditPlanner.pageList(draft)) {
      c.ensureActive();
      const copy = { heading: 'About ' + word, intro: 'Welcome to ' + word + '.' };
      (page.sections || []).forEach((s, i) => { copy['s' + (i + 1) + '_title'] = 'Section ' + (i + 1); copy['s' + (i + 1) + '_text'] = 'Fixed text written by the simulator model.'; });
      if (page.slug === 'home') { copy.site_title = Array.from(word).slice(0, 40).join(''); copy.tagline = 'Made with the simulator model'; }
      const filled = await c.checked('starter_fill', { plan: draft, page: page.slug, copy });
      draft = filled.plan;
      c.report(2, phone.w('m.pageReady'), draft, page.slug);
    }
    c.report(3, phone.w('m.validatingAndSavingYour'), draft, 'home');
    await c.checked('save', draft);
    phone.rememberStarter(draft);
    return;
  }
  if (c.rewriteText !== null) {
    const value = (c.rewriteText + ' (rewritten by the simulator model)').slice(0, c.rewriteLimit);
    const rewrite = [ToolEditPlanner.setText(c.rewriteField, value)];
    const preview = await c.checked('tools_preview', rewrite);
    c.report(2, phone.w('m.previewingTheRewrittenText'), preview.plan, previewPage(rewrite[0], c.current, preview.plan, ''));
    await c.checked('tools_commit', rewrite);
    return;
  }
  if (c.namedPage) { await c.commitDefaultPage(); return; }
  throw new Error('The simulator model only writes new sites, articles and text rewrites. ' + clip(c.request, 60));
}
