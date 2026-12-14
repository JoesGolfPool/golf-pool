// The Support tab: health checks, errors, bugs and enhancements. Loads apart from the rest of the
// admin page, so a database without 010_support.sql only empties this tab.
import { $, $$, show, ask, toast } from './dom.js';
import { findEvent, tourFeed } from './logic.js';
import { FEED } from './config.js';
import { healthRows, healthList, errorRows, itemRows, counts } from './support-view.js';

export function initSupport({ db, call, getTournament }) {
  let errors = [], items = [], section = null, ready = false;

  function draw() {
    const n = counts(errors, items);
    $('#supportCount').textContent = n.total ? ` (${n.total})` : '';
    $('#alertCount').textContent = n.alerts || '';
    $('#bugCount').textContent = n.bugs || '';
    $('#errorList').innerHTML = errorRows(errors);
    $('#bugList').innerHTML = itemRows(items, 'bug', $('#bugDone').checked);
    $('#ideaList').innerHTML = itemRows(items, 'idea', $('#ideaDone').checked);
  }

  function open(name) {
    section = name;
    $$('[data-sub]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sub === name));
    $$('[data-section]').forEach(s => show(s, s.dataset.section === name));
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
  $('#bugDone').addEventListener('change', draw);
  $('#ideaDone').addEventListener('change', draw);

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
      if (await save(db.from('support_items').insert({ kind, title, notes: $(`#${kind}Notes`).value.trim() }))) event.target.reset();
    });
    $(`#${kind}List`).addEventListener('click', event => {
      const id = event.target.dataset.toggle;
      if (!id) return;
      const done = items.find(i => String(i.id) === id).done_at;
      save(db.from('support_items').update({ done_at: done ? null : new Date().toISOString() }).eq('id', id));
    });
  }

  return { refresh };
}
