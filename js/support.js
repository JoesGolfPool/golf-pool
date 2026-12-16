// The Support tab: health checks, errors, bugs and enhancements. Loads apart from the rest of the
// admin page, so a database without 010_support.sql only empties this tab.
import { $, $$, show, ask, toast } from './dom.js';
import { findEvent, tourFeed } from './logic.js';
import { FEED } from './config.js';
import { FAQ } from './faq.js';
import { faqHtml } from './faq-view.js';
import { healthRows, healthList, errorRows, backlogRows, backlogKind, busy, counts, alertNote, startOverWarning } from './support-view.js';

export function initSupport({ db, call, getTournament }) {
  let errors = [], items = [], section = null, ready = false, editing = null, openRow = null;
  const pending = new Map();

  function draw() {
    const n = counts(errors, items);
    $('#supportCount').textContent = n.total ? ` (${n.total})` : '';
    $('#alertCount').textContent = n.alerts || '';
    $('#bugCount').textContent = n.bugs || '';
    $('#errorList').innerHTML = errorRows(errors);
    if (section === 'faq') $('#faqList').innerHTML = faqHtml(FAQ, $('#faqSearch').value);
    const kind = backlogKind(section);
    if (!kind) return;
    $('#backlogTitle').textContent = kind === 'bug' ? 'Bug backlog' : 'Enhancement backlog';
    $('#backlogWhat').textContent = kind === 'bug' ? 'Bug' : 'Enhancement';
    $('#backlog').innerHTML = backlogRows(items, kind, { showFinished: $('#backlogDone').checked, editing, open: openRow, pending });
  }

  function open(name) {
    section = name;
    $$('[data-sub]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sub === name));
    $$('[data-section]').forEach(s => show(s, s.dataset.section === name));
    show($('#backlogBlock'), !!backlogKind(name));
    draw();
  }

  async function refresh() {
    try {
      [errors, items] = await Promise.all([
        ask(db.from('app_errors').select('*').is('dismissed_at', null).order('last_at', { ascending: false }).limit(200)),
        ask(db.from('support_items').select('*').order('created_at', { ascending: false })),
      ]);
      ready = true;
    } catch (error) {
      console.warn(error.message);
      ready = false;
    }
    show($('#supportOff'), !ready);
    draw();
  }

  const answers = async attempt => {
    try { await attempt(); return true; }
    catch (error) { console.warn(error.message); return false; }
  };

  async function scores() {
    const t = getTournament();
    if (!t?.feed_event_id || t.status === 'closed') return null;
    try {
      return !!await findEvent(t, async (query, tour) => (await fetch(tourFeed(FEED, tour) + query)).json());
    } catch (error) {
      console.warn(error.message);
      return false;
    }
  }

  async function check() {
    $('#healthList').innerHTML = '<li class="note">Checking…</li>';
    const [database, fn, status, feed] = await Promise.all([
      answers(() => ask(db.from('members').select('id').limit(1))),
      answers(() => call({ action: 'ping' })),
      ask(db.rpc('auto_mail_status')).catch(() => null),
      scores(),
    ]);
    const gmail = status?.connected ? await call({ action: 'check' }).then(r => r.alive, () => null) : null;
    $('#healthList').innerHTML = healthList(healthRows({ database, fn, status, gmail, scores: feed }));
    $('#alertWho').textContent = alertNote(await call({ action: 'alerts' }).catch(() => null));
  }

  // Each change is saved, then the lists are read again.
  async function save(change) {
    try { await ask(change); }
    catch (error) {
      console.warn(error.message);
      return toast('Not saved. Try again.'), false;
    }
    await refresh();
    return true;
  }

  $('[data-tab="support"]').addEventListener('click', async () => {
    await refresh();
    // Straight to what needs attention, the first time.
    if (!section) open(counts(errors, items).alerts ? 'alerts' : 'monitoring');
    await check();
  });
  $$('[data-sub]').forEach(b => b.addEventListener('click', () => open(b.dataset.sub)));
  $('#healthAgain').addEventListener('click', check);
  $('#faqSearch').addEventListener('input', draw);
  $('#backlogDone').addEventListener('change', draw);
  // The squash function starts the work on GitHub; the row is read again to see how it went.
  // The row greys out at once, so a click is seen to have gone through.
  async function squash(action, id) {
    pending.set(String(id), action);
    draw();
    try { await send(action, id); } finally { pending.delete(String(id)); await refresh(); }
  }
  async function send(action, id) {
    const { error } = await db.functions.invoke('squash', { body: { action, id } });
    if (error) {
      const said = await error.context?.json?.().then(b => b.error, () => null);
      console.warn(error.message);
      toast(said ? `Not done: ${said}.` : 'Not done. Try again.');
    }
  }

  const inPlay = () => {
    const t = getTournament();
    return !!t && t.status !== 'closed' && new Date(t.first_tee) <= new Date();
  };

  $('#backlog').addEventListener('click', async event => {
    const { build, deploy, step, copy, notes, save: saved, toggle, row } = event.target.closest('button, tr[data-row]')?.dataset ?? {};
    const find = id => items.find(i => String(i.id) === id);
    if (build) {
      const item = find(build), warning = startOverWarning(item);
      if (warning && !confirm(warning)) return;
      return squash('build', item.id);
    }
    if (deploy) {
      const warning = inPlay() ? 'A tournament is in play. ' : '';
      if (confirm(`${warning}Deploy this to the live site?`)) await squash('deploy', find(deploy).id);
      return;
    }
    if (step && confirm('Have you run the SQL and pasted the function files?')) return squash('stepDone', find(step).id);
    if (copy) {
      const [id, n] = copy.split(':');
      return navigator.clipboard.writeText(find(id).build_steps[n].text).then(() => toast('Copied.'), () => toast('Could not copy.'));
    }
    if (row) {
      openRow = openRow === row ? null : row;
      editing = null;
      return draw();
    }
    if (notes) { editing = find(notes).id; return draw(); }
    if (saved) {
      const text = $(`#backlog [data-text="${saved}"]`).value.trim();
      editing = null;
      return save(db.from('support_items').update({ notes: text }).eq('id', saved));
    }
    if (toggle) return save(db.from('support_items').update({ done_at: find(toggle).done_at ? null : new Date().toISOString() }).eq('id', toggle));
  });

  // While a build or deploy runs, look again now and then, but not over notes being typed.
  setInterval(() => {
    if (editing === null && $('[data-panel="support"]').offsetParent && busy(items)) refresh();
  }, 20_000);

  $('#errorList').addEventListener('click', event => {
    const { bug, dismiss } = event.target.dataset;
    if (dismiss) save(db.from('app_errors').update({ dismissed_at: new Date().toISOString() }).eq('id', dismiss));
    if (!bug) return;
    const found = errors.find(e => String(e.id) === bug);
    $('#bugTitle').value = found.message.slice(0, 200);
    $('#bugNotes').value = `From ${found.source}, seen ${found.times} times.\n${found.detail}`.trim();
    open('bugs');
    $('#bugTitle').focus();
  });

  for (const kind of ['bug', 'idea']) {
    $(`#${kind}Form`).addEventListener('submit', async event => {
      event.preventDefault();
      const title = $(`#${kind}Title`).value.trim();
      if (!title) return toast('Give it a title.');
      if (await save(db.from('support_items').insert({ kind, title, priority: $(`#${kind}Priority`).value, notes: $(`#${kind}Notes`).value.trim() }))) event.target.reset();
    });
  }

  return { refresh };
}
