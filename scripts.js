const SCRIPT_CATEGORIES = {
  originalPitch: 'Pitch',
  pitch: 'Pitch',
  qualify: 'Qualification',
  missing: 'Qualification',
  phone: 'Contact',
  handoff: 'Handoff',
  criteria: 'Deals',
  split: 'Deals',
  together: 'Deals'
};
const SCRIPT_FILTERS = ['All', 'Favorites', 'Pitch', 'Qualification', 'Contact', 'Handoff', 'Deals', 'Internal', 'Contacts'];
const FAV_KEY = 'aiva_script_favorites';
const RECENT_KEY = 'aiva_recent_scripts';
const PARTNER_KEY = 'aiva_scripts_partner';

let scriptCategory = 'All';
let scriptQuery = '';
let scriptPartner = 'Edward';

function loadScriptList(key) {
  try {
    const val = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(val) ? val : [];
  } catch (e) { return []; }
}
function saveScriptList(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}
function getScriptFavorites() { return new Set(loadScriptList(FAV_KEY)); }
function getScriptRecents() { return loadScriptList(RECENT_KEY); }

function appendHighlighted(el, text, query) {
  const q = String(query || '').trim();
  if (!q) { el.textContent = text; return; }
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) el.append(text.slice(last, m.index));
    const mark = document.createElement('mark');
    mark.textContent = m[0];
    el.append(mark);
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (last < text.length) el.append(text.slice(last));
}

function buildScriptItems() {
  const partner = DISPO_PARTNERS[scriptPartner] ? scriptPartner : 'Edward';
  const items = [
    {
      id: 'instructions',
      label: 'Instructions',
      category: 'Internal',
      internal: true,
      note: 'Internal reference — not an outgoing message.',
      text: 'Send your introduction first, then the long message below.\n\nAfter they agree, ask the qualification questions. If any questions are unanswered, ask again.\n\nIf they have been wholesaling for more than 2 years OR are doing deals every month, stop messaging and contact Leo.'
    },
    ...Object.entries(APPROVED_SCRIPTS).map(([key, script]) => ({
      id: key,
      label: script.label,
      category: SCRIPT_CATEGORIES[key] || 'Other',
      text: script.text.replaceAll('{partner}', partner).replaceAll('{number}', DISPO_PARTNERS[partner] || ''),
      note: key === 'missing' ? 'Use only when they answered whether they are direct to seller but did not answer the experience and frequency questions.' : ''
    })),
    {
      id: 'contacts',
      label: 'Partner contacts',
      category: 'Contacts',
      contacts: Object.entries(DISPO_PARTNERS)
    }
  ];
  const favs = getScriptFavorites();
  const recents = getScriptRecents();
  return items
    .filter(item => {
      if (scriptCategory === 'Favorites' && !favs.has(item.id)) return false;
      if (scriptCategory !== 'All' && scriptCategory !== 'Favorites' && item.category !== scriptCategory) return false;
      const hay = `${item.label} ${item.text || ''} ${item.note || ''} ${item.contacts ? item.contacts.map(c => c.join(' ')).join(' ') : ''}`.toLowerCase();
      return hay.includes(scriptQuery.trim().toLowerCase());
    })
    .sort((a, b) => {
      const fa = favs.has(a.id) ? 0 : 1, fb = favs.has(b.id) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      const ra = recents.indexOf(a.id), rb = recents.indexOf(b.id);
      const raScore = ra === -1 ? 999 : ra, rbScore = rb === -1 ? 999 : rb;
      return raScore - rbScore;
    });
}

async function copyScriptText(text, label, btn, scriptId) {
  const status = document.getElementById('scripts-copy-status');
  const finish = () => {
    if (scriptId) {
      const recents = getScriptRecents().filter(id => id !== scriptId);
      recents.unshift(scriptId);
      saveScriptList(RECENT_KEY, recents.slice(0, 5));
    }
    if (status) status.textContent = `${label} copied.`;
    if (btn) {
      const old = btn.textContent;
      btn.textContent = '✓ Copied';
      btn.classList.add('copied');
      setTimeout(() => { btn.textContent = old; btn.classList.remove('copied'); }, 1500);
    }
    if (typeof toast === 'function') toast(`${label} copied`);
  };
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) throw new Error('copy failed');
    }
    finish();
  } catch (e) {
    if (status) status.textContent = 'Clipboard unavailable. Select the message text and copy it manually.';
    if (typeof toast === 'function') toast('Clipboard unavailable', 'error');
  }
}

function renderScripts(query) {
  if (typeof query === 'string') scriptQuery = query;
  const list = document.getElementById('scripts-list');
  if (!list) return;
  list.replaceChildren();
  const favs = getScriptFavorites();
  const recents = getScriptRecents();
  const allCount = Object.keys(APPROVED_SCRIPTS).length + 2;
  const scripts = buildScriptItems();

  const countEl = document.getElementById('scripts-count');
  if (countEl) countEl.textContent = `${scripts.length} of ${allCount} scripts`;

  for (const script of scripts) {
    const card = document.createElement('article');
    card.className = 'script-card' + (script.internal ? ' internal' : '') + (script.contacts ? ' contacts' : '');

    const head = document.createElement('div');
    head.className = 'script-card-head';
    const heading = document.createElement('h2');
    appendHighlighted(heading, script.label, scriptQuery);
    head.append(heading);

    const meta = document.createElement('div');
    meta.className = 'script-head-meta';
    if (recents.includes(script.id) && scriptCategory === 'All') {
      const recent = document.createElement('span');
      recent.className = 'recent-badge';
      recent.textContent = 'Recent';
      meta.append(recent);
    }
    const badge = document.createElement('span');
    badge.className = 'script-badge';
    badge.textContent = script.category;
    meta.append(badge);
    const favBtn = document.createElement('button');
    favBtn.className = 'script-fav' + (favs.has(script.id) ? ' active' : '');
    favBtn.type = 'button';
    favBtn.title = favs.has(script.id) ? 'Remove from favorites' : 'Add to favorites';
    favBtn.setAttribute('aria-label', favBtn.title);
    favBtn.textContent = favs.has(script.id) ? '★' : '☆';
    favBtn.onclick = () => {
      const next = getScriptFavorites();
      if (next.has(script.id)) next.delete(script.id); else next.add(script.id);
      saveScriptList(FAV_KEY, [...next]);
      renderScripts();
    };
    meta.append(favBtn);
    head.append(meta);
    card.append(head);

    if (script.note) {
      const note = document.createElement('p');
      note.className = 'script-note';
      appendHighlighted(note, script.note, scriptQuery);
      card.append(note);
    }

    if (script.contacts) {
      const wrap = document.createElement('div');
      script.contacts.forEach(([name, number]) => {
        const row = document.createElement('div');
        row.className = 'contact-row';
        const text = document.createElement('span');
        appendHighlighted(text, `${name} - ${number}`, scriptQuery);
        const btn = document.createElement('button');
        btn.className = 'script-copy';
        btn.type = 'button';
        btn.textContent = 'Copy';
        btn.onclick = () => copyScriptText(`${name} - ${number}`, `${name}'s number`, btn, null);
        row.append(text, btn);
        wrap.append(row);
      });
      card.append(wrap);
    } else {
      const text = document.createElement('p');
      appendHighlighted(text, script.text, scriptQuery);
      card.append(text);
    }

    if (!script.internal) {
      if (script.contacts) {
        const actions = document.createElement('div');
        actions.className = 'script-actions';
        const allBtn = document.createElement('button');
        allBtn.className = 'script-copy';
        allBtn.type = 'button';
        allBtn.textContent = 'Copy all contacts';
        const allText = script.contacts.map(([name, number]) => `${name} - ${number}`).join('\n');
        allBtn.onclick = () => copyScriptText(allText, 'Partner contacts', allBtn, 'contacts');
        actions.append(allBtn);
        card.append(actions);
      } else {
        const actions = document.createElement('div');
        actions.className = 'script-actions';
        const button = document.createElement('button');
        button.className = 'script-copy';
        button.type = 'button';
        button.textContent = 'Copy';
        button.onclick = () => copyScriptText(script.text, script.label, button, script.id);
        actions.append(button);
        card.append(actions);
      }
    }
    list.append(card);
  }
  if (!list.children.length) {
    const empty = document.createElement('div');
    empty.className = 'scripts-empty';
    empty.textContent = scriptQuery.trim() || scriptCategory !== 'All'
      ? 'No matching scripts. Try a different keyword or category.'
      : 'No scripts available.';
    list.append(empty);
  }
}

function openScriptSearch(q) {
  scriptCategory = 'All';
  document.querySelectorAll('#scripts-filters .filter-chip').forEach((b, i) => {
    const on = i === 0;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const inp = document.getElementById('scripts-search');
  if (inp) { inp.value = q; inp.dispatchEvent(new Event('input')); }
}

function initScripts() {
  const partnerSelect = document.getElementById('scripts-partner');
  if (partnerSelect) {
    const saved = localStorage.getItem(PARTNER_KEY);
    scriptPartner = DISPO_PARTNERS[saved] ? saved : 'Edward';
    partnerSelect.replaceChildren();
    Object.keys(DISPO_PARTNERS).forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      partnerSelect.append(opt);
    });
    partnerSelect.value = scriptPartner;
    partnerSelect.addEventListener('change', () => {
      scriptPartner = partnerSelect.value;
      try { localStorage.setItem(PARTNER_KEY, scriptPartner); } catch (e) {}
      renderScripts();
    });
  }
  const filters = document.getElementById('scripts-filters');
  if (filters) {
    SCRIPT_FILTERS.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-chip' + (cat === 'All' ? ' active' : '');
      btn.textContent = cat;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', cat === 'All' ? 'true' : 'false');
      btn.addEventListener('click', () => {
        scriptCategory = cat;
        filters.querySelectorAll('.filter-chip').forEach(b => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
        });
        renderScripts();
      });
      filters.append(btn);
    });
  }
  const search = document.getElementById('scripts-search');
  if (search) search.addEventListener('input', event => renderScripts(event.target.value));
  renderScripts();
}

document.addEventListener('DOMContentLoaded', initScripts);
// #!/mng.ui
