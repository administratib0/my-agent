/* ===== AIVA app logic ===== */
let API_KEY = '';
let MODEL = localStorage.getItem('aiva_model') || 'gemini-2.5-flash';
const ACCURACY_RULES = "\n\nACCURACY RULES: Answer only from the given context, pinned notes, and the conversation so far. Never invent prices, names, dates, addresses, phone numbers, or legal and financial facts. Use earlier messages in this chat: never ask again for details the user already gave. If the question is unclear or missing key details, ask one short clarifying question instead of guessing. If you are not sure, say so briefly. Keep answers clean and direct, with no filler and no repeated points.";

let reHistory = [], agHistory = [];
let reLength = 'short', agLength = 'short';
let reviserTone = 'casual';
let pinnedNotes = '';
let currentTab = 'realestate';
let listingBatch = false;
let pendingImport = null;
let pendingConfirm = null;

const STORE_RE = 'aiva_re_history_v2';
const STORE_AG = 'aiva_ag_history_v2';
const STORE_NOTES = 'aiva_pinned_notes';
const memoryOn = {
  re: localStorage.getItem('aiva_memory_re') !== 'off',
  ag: localStorage.getItem('aiva_memory_ag') !== 'off'
};
const activeControllers = { re: null, ag: null };

const SUN_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
const MOON_SVG = '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>';

/* ---------- storage ---------- */
async function storeSave(key, val) {
  try { await window.storage.set(key, JSON.stringify(val)); } catch (e) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e2) {}
  }
}
async function storeLoad(key) {
  try { const r = await window.storage.get(key); return r ? JSON.parse(r.value) : null; } catch (e) {
    try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch (e2) { return null; }
  }
}
async function storeDel(key) {
  try { await window.storage.delete(key); } catch (e) {}
  try { localStorage.removeItem(key); } catch (e2) {}
}
function saveHistory(tab, useStoreSave = true) {
  const key = tab === 're' ? STORE_RE : STORE_AG;
  const arr = historyArr(tab);
  if (useStoreSave) return storeSave(key, arr);
  try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) {}
}
function historyArr(tab) { return tab === 're' ? reHistory : agHistory; }
function feedIdFor(tab) { return tab === 're' ? 're-feed' : 'ag-feed'; }
function inputIdFor(tab) { return tab === 're' ? 're-input' : 'ag-input'; }

/* ---------- toast ---------- */
function toast(message, type = '') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, 2200);
}

/* ---------- modal helpers ---------- */
function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('open');
  const focusable = el.querySelector('input:not([hidden]), select, textarea, button');
  if (focusable) setTimeout(() => focusable.focus(), 40);
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
}
function confirmAction(title, message, okLabel, onConfirm) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-message').textContent = message;
  const ok = document.getElementById('confirm-ok');
  ok.textContent = okLabel;
  pendingConfirm = onConfirm;
  openModal('confirm-modal');
}
document.addEventListener('DOMContentLoaded', () => {
  const ok = document.getElementById('confirm-ok');
  if (ok) ok.addEventListener('click', async () => {
    const fn = pendingConfirm; pendingConfirm = null;
    closeModal('confirm-modal');
    if (fn) await fn();
  });
});

/* ---------- theme & status ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-btn-top');
  if (btn) btn.innerHTML = theme === 'dark' ? SUN_SVG : MOON_SVG;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0712' : '#7c3aed');
}
function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = dark ? 'light' : 'dark';
  applyTheme(next);
  localStorage.setItem('aiva_theme', next);
}
function refreshStatus() {
  const dot = document.getElementById('status-dot');
  if (!dot) return;
  const busy = !!(activeControllers.re || activeControllers.ag);
  const offline = !navigator.onLine;
  dot.classList.toggle('offline', offline);
  dot.classList.toggle('busy', busy && !offline);
  dot.title = offline ? 'Offline' : busy ? 'AIVA is responding…' : 'Online';
  const label = document.getElementById('status-text');
  if (label) label.textContent = offline ? 'Offline' : busy ? 'Thinking…' : 'Online';
}

/* ---------- sidebar & tabs ---------- */
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-overlay').classList.add('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('open');
}
const tabLabels = { scripts: 'Scripts', realestate: 'Real Estate VA', english: 'Reviser', chat: 'Ask AIVA', listing: 'Listing Location' };
function switchTab(tab, el) {
  if (!tabLabels[tab]) return;
  currentTab = tab;
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('panel-' + tab);
  if (panel) panel.classList.add('active');
  const btn = el || document.querySelector(`.nav-btn[data-tab="${tab}"]`) || document.getElementById('nav-' + tab);
  if (btn) btn.classList.add('active');
  document.getElementById('topbar-label').textContent = tabLabels[tab];
  closeSidebar();
  const feed = document.getElementById(tab === 'realestate' ? 're-feed' : tab === 'chat' ? 'ag-feed' : '');
  if (feed) feed.scrollTop = feed.scrollHeight;
}

/* ---------- notes ---------- */
let noteTimer = null;
function updateNotesCount() {
  const el = document.getElementById('notes-count');
  if (el) el.textContent = pinnedNotes.trim() ? `${pinnedNotes.trim().length} chars` : '';
}
function saveNotes() {
  const ta = document.getElementById('notes-textarea');
  pinnedNotes = ta ? ta.value : '';
  localStorage.setItem(STORE_NOTES, pinnedNotes);
  updateNotesCount();
  clearTimeout(noteTimer);
  const el = document.getElementById('notes-saved');
  el.classList.remove('show');
  noteTimer = setTimeout(() => { el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2000); }, 300);
}
function getNotesCtx() {
  return pinnedNotes.trim() ? `\n\n📌 PINNED NOTES (always reference when relevant):\n${pinnedNotes.trim()}` : '';
}
function focusNotes() {
  if (window.innerWidth <= 640) openSidebar();
  const ta = document.getElementById('notes-textarea');
  if (ta) { ta.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); ta.focus(); }
}

/* ---------- drafts ---------- */
const DRAFT_KEYS = { 're-input': 'aiva_draft_re', 'ag-input': 'aiva_draft_ag', 'english-input': 'aiva_draft_english', 'listing-input': 'aiva_draft_listing' };
function saveDraftFor(id) {
  const el = document.getElementById(id);
  const key = DRAFT_KEYS[id];
  if (!el || !key) return;
  if (el.value.trim()) localStorage.setItem(key, el.value); else localStorage.removeItem(key);
}
function clearDraftFor(id) {
  const key = DRAFT_KEYS[id];
  if (key) localStorage.removeItem(key);
}
function restoreDrafts() {
  Object.entries(DRAFT_KEYS).forEach(([id, key]) => {
    const el = document.getElementById(id);
    const saved = localStorage.getItem(key);
    if (el && saved) { el.value = saved; if (el.tagName === 'TEXTAREA') autoResize(el); }
  });
}

/* ---------- reply length / memory ---------- */
function setLength(tab, val, el) {
  if (tab === 're') reLength = val; else agLength = val;
  el.closest('.input-toolbar').querySelectorAll('.pill-btn').forEach(b => {
    if (['Short', 'Normal', 'Detailed'].includes(b.textContent.trim())) b.classList.remove('active');
  });
  el.classList.add('active');
}
function getLengthInstr(len) {
  if (len === 'short') return 'Be SHORT — 1-3 sentences max.';
  if (len === 'long') return 'Be DETAILED with thorough explanation.';
  return 'Give a well-rounded, clear reply.';
}
function updateMemoryUI(tab) {
  const btn = document.getElementById(tab + '-mem');
  if (!btn) return;
  const on = memoryOn[tab];
  btn.classList.toggle('mem-off', !on);
  const label = btn.querySelector('span:last-child');
  if (label) label.textContent = on ? 'Memory ON' : 'Memory OFF';
  btn.title = on ? 'Conversation memory is ON — click to turn off' : 'Conversation memory is OFF — click to turn on';
}
function toggleMemory(tab) {
  memoryOn[tab] = !memoryOn[tab];
  localStorage.setItem(tab === 're' ? 'aiva_memory_re' : 'aiva_memory_ag', memoryOn[tab] ? 'on' : 'off');
  updateMemoryUI(tab);
  toast(`Memory ${memoryOn[tab] ? 'ON' : 'OFF'}`);
}

/* ---------- voice ---------- */
let recog = null, activeVBtn = null, voiceBase = '', voiceFinal = '';
function toggleVoice(inputId, btnId) {
  if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    toast('Voice not supported. Try Chrome or Edge.', 'error'); return;
  }
  const btn = document.getElementById(btnId);
  if (recog && activeVBtn === btnId) { recog.stop(); return; }
  if (recog) recog.stop();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  recog = new SR();
  recog.lang = localStorage.getItem('aiva_voice_lang') || 'en-PH';
  recog.continuous = true;
  recog.interimResults = true;
  activeVBtn = btnId; btn.classList.add('recording');
  const el = document.getElementById(inputId);
  voiceBase = el.value.trim();
  voiceFinal = '';
  recog.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) voiceFinal += t.trim() + ' ';
      else interim += t;
    }
    el.value = [voiceBase, voiceFinal.trim(), interim.trim()].filter(Boolean).join(' ');
    autoResize(el);
  };
  recog.onend = recog.onerror = () => {
    btn.classList.remove('recording');
    activeVBtn = null; recog = null;
    saveDraftFor(inputId);
  };
  try { recog.start(); } catch (e) { btn.classList.remove('recording'); activeVBtn = null; recog = null; }
}
function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 160) + 'px';
}

/* ---------- formatting ---------- */
function timeNow(ts) {
  return new Date(ts || Date.now()).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}
function esc(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function linkify(escaped) {
  return escaped.replace(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/g, (m) => {
    let url = m, trail = '';
    while (/[).,!?;:'"]$/.test(url)) { trail = url.slice(-1) + trail; url = url.slice(0, -1); }
    const href = url.startsWith('http') ? url : 'https://' + url;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${url}</a>${trail}`;
  });
}
function fmt(t) {
  const inline = s => linkify(esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'));
  return String(t).split(/\n{2,}/).map(block => {
    const lines = block.split('\n').filter(l => l.trim() !== '');
    if (lines.length && lines.every(l => /^\s*[-*•]\s+/.test(l))) {
      return '<ul>' + lines.map(l => '<li>' + inline(l.replace(/^\s*[-*•]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    return '<p>' + lines.map(l => /^#{1,4}\s/.test(l)
      ? '<strong>' + inline(l.replace(/^#{1,4}\s*/, '')) + '</strong>'
      : inline(l)).join('<br>') + '</p>';
  }).join('');
}
function copyToClipboard(text, btn) {
  const done = () => {
    if (btn) {
      const old = btn.textContent;
      btn.textContent = '✓ Copied!';
      btn.classList.add('copied');
      setTimeout(() => { btn.textContent = old; btn.classList.remove('copied'); }, 1500);
    }
    toast('Copied to clipboard');
  };
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  }
  return fallbackCopy(text, done);
}
function fallbackCopy(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) { done(); return Promise.resolve(); }
  } catch (e) {}
  toast('Clipboard unavailable. Select the text and copy manually.', 'error');
  return Promise.resolve();
}
function copyText(text, btn) { return copyToClipboard(text, btn); }
function copyOpt(btn) {
  const card = btn.closest('.option-card') || btn.closest('.msg-options');
  const textEl = card ? card.querySelector('.option-text') : btn.previousElementSibling;
  if (textEl) copyToClipboard(textEl.textContent, btn);
}
function copyMsg(btn) {
  const text = btn.closest('.msg-content').querySelector('.msg-bubble').textContent;
  copyToClipboard(text, btn);
}

/* ---------- message rendering ---------- */
function appendMsg(feedId, role, text, opts = {}) {
  const feed = document.getElementById(feedId);
  if (!feed) return null;
  const empty = feed.querySelector('.chat-empty');
  if (empty) empty.style.display = 'none';
  const isUser = role === 'user';
  const isError = role === 'error';
  const row = document.createElement('div');
  row.className = `msg-row ${isUser ? 'user' : isError ? 'error' : 'ai'}`;
  const showMeta = opts.showMeta !== false;
  const timeHtml = showMeta ? `<span class="msg-time">${esc(opts.time || timeNow())}</span>` : '';
  const copyHtml = showMeta && !isUser ? `<button class="msg-copy" onclick="copyMsg(this)">Copy</button>` : '';
  row.innerHTML = `
    <div class="msg-avatar">${isUser ? 'You' : isError ? '!' : '🤍'}</div>
    <div class="msg-content">
      <span class="msg-name">${isUser ? 'You' : isError ? 'Error' : 'AIVA'}</span>
      <div class="msg-bubble">${isUser || isError ? esc(text) : fmt(text)}</div>
      ${showMeta ? `<div class="msg-meta">${timeHtml}${copyHtml}</div>` : ''}
    </div>`;
  if (isError && opts.retryTab) {
    const meta = row.querySelector('.msg-meta');
    const retry = document.createElement('button');
    retry.className = 'msg-copy';
    retry.textContent = '↻ Retry';
    retry.onclick = () => regenerate(opts.retryTab);
    meta.appendChild(retry);
  }
  feed.appendChild(row);
  if (!isUser && !isError && feedId === 're-feed') attachReplyOptions(row, text);
  feed.scrollTop = feed.scrollHeight;
  refreshLastMeta(feedId);
  return row;
}
function attachReplyOptions(row, text) {
  const options = extractReplyOptions(text);
  if (!options.length) return;
  const content = row.querySelector('.msg-content');
  const box = document.createElement('div');
  box.className = 'msg-options';
  options.forEach((opt, i) => {
    const card = document.createElement('div');
    card.className = 'option-card';
    card.innerHTML = `<div class="option-num">${esc(opt.label)}</div><div class="option-text"></div><button class="option-copy" onclick="copyOpt(this)">Copy</button>`;
    card.querySelector('.option-text').textContent = opt.text;
    box.appendChild(card);
  });
  const bubble = content.querySelector('.msg-bubble');
  bubble.insertAdjacentElement('afterend', box);
}
function extractReplyOptions(text) {
  const lines = String(text).split('\n');
  const options = [];
  let current = null;
  const stopRe = /^\s*(?:#{1,4}\s*)?(?:\*\*)?(?:🎯|💡|💬|📌|NEXT STEP|Next step|SITUATION|REPLY OPTIONS)\b/i;
  for (const line of lines) {
    const m = line.match(/^\s*(?:#{1,4}\s*)?(?:\*\*)?Option\s*([12])\b\s*[:\-–—]?\s*(?:\*\*)?\s*(.*)$/i);
    if (m && !/REPLY OPTIONS/i.test(line)) {
      if (current) options.push(current);
      current = { n: m[1], text: (m[2] || '').replace(/^[:\-–—]\s*/, '') };
      continue;
    }
    if (current) {
      if (stopRe.test(line)) { options.push(current); current = null; continue; }
      current.text += (current.text ? '\n' : '') + line;
    }
  }
  if (current) options.push(current);
  return options
    .map(o => ({ label: `Option ${o.n}`, text: o.text.trim().replace(/^\*\*|\*\*$/g, '').trim() }))
    .filter(o => o.text);
}
function refreshLastMeta(feedId) {
  const feed = document.getElementById(feedId);
  if (!feed) return;
  feed.querySelectorAll('.edit-btn').forEach(b => b.remove());
  feed.querySelectorAll('.regen-btn').forEach(b => b.remove());
  const users = feed.querySelectorAll('.msg-row.user .msg-meta');
  if (users.length) {
    const b = document.createElement('button');
    b.className = 'msg-copy edit-btn';
    b.textContent = 'Edit';
    b.onclick = () => editLastMessage(feedId);
    users[users.length - 1].appendChild(b);
  }
  const ais = feed.querySelectorAll('.msg-row.ai .msg-meta');
  if (ais.length) {
    const b = document.createElement('button');
    b.className = 'msg-copy regen-btn';
    b.textContent = '↻ Regenerate';
    b.onclick = () => regenerate(feedId === 're-feed' ? 're' : 'ag');
    ais[ais.length - 1].appendChild(b);
  }
}
function createTypingRow(feedId) {
  const feed = document.getElementById(feedId);
  const empty = feed.querySelector('.chat-empty');
  if (empty) empty.style.display = 'none';
  const row = document.createElement('div');
  row.className = 'msg-row ai';
  row.innerHTML = `
    <div class="msg-avatar">🤍</div>
    <div class="msg-content">
      <span class="msg-name">AIVA</span>
      <div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>
      <span class="typing-label">AIVA is thinking…</span>
    </div>`;
  feed.appendChild(row);
  feed.scrollTop = feed.scrollHeight;
  return row;
}
function appendChips(feedId, chips, tab) {
  const feed = document.getElementById(feedId);
  if (!feed) return;
  feed.querySelectorAll('.chips-row').forEach(r => r.remove());
  if (!Array.isArray(chips) || !chips.length) return;
  const row = document.createElement('div');
  row.className = 'chips-row';
  chips.slice(0, 3).forEach(q => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = q;
    btn.onclick = () => {
      const input = document.getElementById(inputIdFor(tab));
      input.value = q; row.remove();
      tab === 're' ? askRealEstate() : askAgent();
    };
    row.appendChild(btn);
  });
  const dismiss = document.createElement('button');
  dismiss.className = 'chip-dismiss';
  dismiss.title = 'Dismiss suggestions';
  dismiss.setAttribute('aria-label', 'Dismiss suggestions');
  dismiss.textContent = '×';
  dismiss.onclick = () => row.remove();
  row.appendChild(dismiss);
  feed.appendChild(row);
  feed.scrollTop = feed.scrollHeight;
}

/* ---------- Gemini calls ---------- */
/* Gemini rejects unknown fields (like our internal `ts` timestamp), so only
   send clean { role, parts } turns. Consecutive same-role turns are merged. */
function toGeminiTurns(history) {
  const turns = [];
  for (const m of (history || [])) {
    if (!m) continue;
    const role = m.role === 'model' ? 'model' : m.role === 'user' ? 'user' : null;
    if (!role) continue;
    const text = Array.isArray(m.parts)
      ? m.parts.map(p => (p && typeof p.text === 'string') ? p.text : '').join('')
      : (typeof m.text === 'string' ? m.text : '');
    if (!text.trim()) continue;
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) prev.parts[0].text += '\n\n' + text;
    else turns.push({ role, parts: [{ text }] });
  }
  return turns;
}
async function callWithHistory(systemPrompt, history) {
  const contents = [
    { role: 'user', parts: [{ text: systemPrompt + ACCURACY_RULES + '\n\n[Understood.]' }] },
    { role: 'model', parts: [{ text: 'Understood. Ready to help.' }] },
    ...toGeminiTurns(history)
  ];
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents, generationConfig: { temperature: 0.3 } }) });
    const d = await res.json();
    if (d.error) return `Error: ${d.error.message}`;
    return d.candidates?.[0]?.content?.parts?.[0]?.text || 'Something went wrong.';
  } catch { return 'Something went wrong. Please try again.'; }
}
async function callSimple(prompt) {
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2 } }) });
    const d = await res.json();
    if (d.error) return `Error: ${d.error.message}`;
    return d.candidates?.[0]?.content?.parts?.[0]?.text || 'Something went wrong.';
  } catch { return 'Something went wrong.'; }
}
async function streamGemini(systemPrompt, history, onChunk, signal) {
  const contents = [
    { role: 'user', parts: [{ text: systemPrompt + ACCURACY_RULES + '\n\n[Understood.]' }] },
    { role: 'model', parts: [{ text: 'Understood. Ready to help.' }] },
    ...toGeminiTurns(history)
  ];
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent?alt=sse&key=${API_KEY}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents, generationConfig: { temperature: 0.3 } }), signal });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { const j = await res.json(); if (j.error?.message) msg = j.error.message; } catch (e) {}
    throw new Error(msg);
  }
  if (!res.body) {
    const d = await res.json();
    if (d.error) throw new Error(d.error.message);
    const text = d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    if (!text) throw new Error('No response received. Try again.');
    onChunk(text);
    return text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', full = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      let d;
      try { d = JSON.parse(payload); } catch (e) { continue; }
      if (d.error) throw new Error(d.error.message || 'API error');
      const parts = d.candidates?.[0]?.content?.parts || [];
      const chunk = parts.map(p => p.text || '').join('');
      if (chunk) { full += chunk; onChunk(full); }
    }
  }
  if (!full.trim()) throw new Error('No response received. Try again.');
  return full;
}
/* ---------- prompt building ---------- */
function buildREPrompt(q) {
  const isConvo = q.includes('\n') || q.length > 200 ||
    /buyer|seller|lead|interested|property|magkano|presyo|pa-follow|follow.?up|lote|lot|house|condo/i.test(q);
  if (isConvo) {
    return REALESTATE_CONTEXT + getNotesCtx() + `

You are an expert Filipino Real Estate VA with deep knowledge of sales psychology and lead nurturing.

The user has shared a conversation or lead message. Your job:

1. 💡 SITUATION ANALYSIS — 2-3 sentences on what's really happening. What does the lead want? What's the opportunity?

2. 💬 REPLY OPTIONS — Exactly 2 options labeled Option 1 / Option 2.
   Language: English only, professional but warm.
   Give two useful alternatives suited to the conversation. Never provide a third option.

3. 🎯 NEXT STEP — One clear recommended action.`;
  }
  return REALESTATE_CONTEXT + getNotesCtx() + `

You are a smart experienced Filipino Real Estate VA. Think like a real VA who has handled hundreds of leads.
- Use templates as foundation but reason beyond them
- Apply real estate best practices and Filipino communication style
- Be practical and specific
- When suggesting a message to send, give exactly two alternatives labeled Option 1 and Option 2. For general questions, answer directly.
 - Language: English only, professional but warm.
- ${getLengthInstr(reLength)}`;
}

/* ---------- chat send / stream / stop / regenerate ---------- */
async function generateReply(tab) {
  const feedId = feedIdFor(tab);
  const feed = document.getElementById(feedId);
  const inputEl = document.getElementById(inputIdFor(tab));
  const sendBtn = document.getElementById(tab + '-send');
  const stopBtn = document.getElementById(tab + '-stop');
  const history = historyArr(tab);
  const lastUser = [...history].reverse().find(m => m.role === 'user');
  if (!lastUser) return;
  const q = lastUser.parts[0].text;
  const controller = new AbortController();
  activeControllers[tab] = controller;
  if (sendBtn) sendBtn.disabled = true;
  if (stopBtn) stopBtn.hidden = false;
  refreshStatus();
  feed.querySelectorAll('.chips-row').forEach(r => r.remove());
  const row = createTypingRow(feedId);
  const bubble = row.querySelector('.msg-bubble');
  const typingLabel = row.querySelector('.typing-label');
  let started = false, full = '';
  const historyArg = memoryOn[tab] ? history : history.slice(-1);
  const systemPrompt = tab === 're'
    ? buildREPrompt(q)
    : AGENT_CONTEXT + getNotesCtx() + `\n\nRemember full conversation. ${getLengthInstr(agLength)}`;
  try {
    full = await streamGemini(systemPrompt, historyArg, text => {
      full = text;
      if (!started) {
        started = true;
        bubble.innerHTML = '';
        if (typingLabel) typingLabel.remove();
      }
      bubble.innerHTML = fmt(text);
      feed.scrollTop = feed.scrollHeight;
    }, controller.signal);
    row.remove();
    history.push({ role: 'model', parts: [{ text: full }], ts: Date.now() });
    await saveHistory(tab);
    appendMsg(feedId, 'ai', full, { showMeta: true });
    if (tab === 'ag') genFollowUps(full, feedId, 'ag');
  } catch (err) {
    row.remove();
    if (err.name === 'AbortError') {
      if (controller._discard) {
        /* aborted because chat was cleared or key changed — do not render */
      } else if (full.trim()) {
        history.push({ role: 'model', parts: [{ text: full }], ts: Date.now() });
        await saveHistory(tab);
        appendMsg(feedId, 'ai', full, { showMeta: true });
        toast('Generation stopped');
      } else {
        appendMsg(feedId, 'error', 'Generation stopped before any response.', { showMeta: true, retryTab: tab });
      }
    } else {
      appendMsg(feedId, 'error', err.message || 'Something went wrong.', { showMeta: true, retryTab: tab });
      toast('Something went wrong', 'error');
    }
  } finally {
    activeControllers[tab] = null;
    if (sendBtn) sendBtn.disabled = false;
    if (stopBtn) stopBtn.hidden = true;
    refreshStatus();
    if (inputEl) inputEl.focus();
  }
}
async function sendMessage(tab) {
  if (activeControllers[tab]) return;
  const input = document.getElementById(inputIdFor(tab));
  const q = input.value.trim();
  if (!q) return;
  const feedId = feedIdFor(tab);
  const history = historyArr(tab);
  document.querySelectorAll(`#${feedId} .msg-row.error`).forEach(r => r.remove());
  if (history.length && history[history.length - 1].role === 'user') {
    history.pop();
    const uRows = document.querySelectorAll(`#${feedId} .msg-row.user`);
    if (uRows.length) uRows[uRows.length - 1].remove();
  }
  history.push({ role: 'user', parts: [{ text: q }], ts: Date.now() });
  appendMsg(feedId, 'user', q, { showMeta: true });
  input.value = ''; input.style.height = 'auto';
  clearDraftFor(inputIdFor(tab));
  await saveHistory(tab);
  await generateReply(tab);
}
function askRealEstate() { return sendMessage('re'); }
function askAgent() { return sendMessage('ag'); }
function stopGeneration(tab) {
  const c = activeControllers[tab];
  if (c) c.abort();
}
async function regenerate(tab) {
  if (activeControllers[tab]) return;
  const feedId = feedIdFor(tab);
  const history = historyArr(tab);
  document.querySelectorAll(`#${feedId} .msg-row.error`).forEach(r => r.remove());
  if (history.length && history[history.length - 1].role === 'model') {
    history.pop();
    const aiRows = document.querySelectorAll(`#${feedId} .msg-row.ai`);
    if (aiRows.length) aiRows[aiRows.length - 1].remove();
  }
  if (!history.length || history[history.length - 1].role !== 'user') return;
  await saveHistory(tab);
  await generateReply(tab);
}
async function editLastMessage(feedId) {
  const tab = feedId === 're-feed' ? 're' : 'ag';
  if (activeControllers[tab]) return;
  const history = historyArr(tab);
  document.querySelectorAll(`#${feedId} .msg-row.error`).forEach(r => r.remove());
  document.querySelectorAll(`#${feedId} .chips-row`).forEach(r => r.remove());
  if (history.length && history[history.length - 1].role === 'model') {
    history.pop();
    const aiRows = document.querySelectorAll(`#${feedId} .msg-row.ai`);
    if (aiRows.length) aiRows[aiRows.length - 1].remove();
  }
  if (history.length && history[history.length - 1].role === 'user') {
    const msg = history.pop();
    const uRows = document.querySelectorAll(`#${feedId} .msg-row.user`);
    if (uRows.length) uRows[uRows.length - 1].remove();
    const input = document.getElementById(inputIdFor(tab));
    input.value = msg.parts[0].text;
    autoResize(input);
    input.focus();
    saveDraftFor(inputIdFor(tab));
    await saveHistory(tab);
    const empty = document.querySelector(`#${feedId} .chat-empty`);
    if (empty && !document.querySelector(`#${feedId} .msg-row`)) empty.style.display = '';
    refreshLastMeta(feedId);
  }
}
function confirmClear(tab) {
  const label = tab === 're' ? 'Real Estate VA' : 'Ask AIVA';
  confirmAction(
    'Clear this chat?',
    `This will delete all messages in ${label}. This cannot be undone.`,
    'Clear chat',
    () => clearChatDirect(tab, true)
  );
}
async function clearChatDirect(tab, showToast = false) {
  if (activeControllers[tab]) { activeControllers[tab]._discard = true; activeControllers[tab].abort(); }
  const feedId = feedIdFor(tab);
  const feed = document.getElementById(feedId);
  [...feed.children].forEach(c => { if (!c.classList.contains('chat-empty')) c.remove(); });
  const empty = feed.querySelector('.chat-empty');
  if (empty) empty.style.display = '';
  historyArr(tab).length = 0;
  await storeDel(tab === 're' ? STORE_RE : STORE_AG);
  if (showToast) toast('Chat cleared');
}
async function clearChat(tab) {
  return confirmClear(tab);
}
function downloadFile(filename, content, type = 'text/plain') {
  const blob = new Blob([content], { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportChat(tab) {
  const history = historyArr(tab);
  if (!history.length) { toast('Nothing to export yet.'); return; }
  const name = tab === 're' ? 'Real Estate VA' : 'Ask AIVA';
  const lines = history.map(m => `${m.role === 'user' ? 'You' : 'AIVA'}: ${m.parts[0].text}`).join('\n\n');
  const content = `AIVA — ${name} chat\nExported: ${new Date().toLocaleString()}\n\n${lines}\n`;
  downloadFile(`aiva-${tab === 're' ? 'real-estate' : 'ask-aiva'}-chat.txt`, content);
  toast('Chat exported');
}
function useStarter(tab, btn) {
  const input = document.getElementById(inputIdFor(tab));
  if (btn.dataset.focus) {
    input.focus();
    toast('Paste the lead conversation here');
    return;
  }
  input.value = btn.dataset.prompt || '';
  autoResize(input);
  tab === 're' ? askRealEstate() : askAgent();
}
async function genFollowUps(lastReply, feedId, tab) {
  try {
    const res = await callSimple(`Based on: "${lastReply.substring(0, 300)}"
Generate 3 short follow-up questions. Natural and practical.
Return ONLY a JSON array: ["q1","q2","q3"]`);
    const arr = JSON.parse(res.replace(/```json|```/g, '').trim());
    if (Array.isArray(arr)) appendChips(feedId, arr, tab);
  } catch (e) {}
}

/* ---------- reviser ---------- */
function setReviserTone(tone, el) {
  reviserTone = tone;
  el.closest('.tone-row').querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
}
function renderReviserResult(result) {
  const optEl = document.getElementById('english-options');
  if (!optEl) return;
  const lines = String(result).split('\n').filter(l => /^\s*[1-3]\./.test(l));
  if (lines.length >= 3) {
    optEl.innerHTML = `<div class="options-list">${lines.slice(0, 3).map((l, i) => {
      const c = l.replace(/^\s*[1-3]\.\s*/, '').trim();
      return `<div class="option-card"><div class="option-num">Version ${i + 1}</div><div class="option-text">${esc(c)}</div><button class="option-copy" onclick="copyOpt(this)">Copy</button></div>`;
    }).join('')}</div>`;
  } else {
    optEl.innerHTML = `<div class="option-card" style="margin-top:1rem"><div class="option-text">${esc(result)}</div></div>`;
  }
}
let revising = false;
async function reviseEnglish() {
  if (revising) return;
  const input = document.getElementById('english-input');
  const text = input.value.trim();
  if (!text) { toast('Type some text to revise first.'); return; }
  const btn = document.getElementById('revise-btn');
  const optEl = document.getElementById('english-options');
  revising = true; btn.disabled = true;
  const oldLabel = btn.textContent; btn.textContent = 'Revising…';
  optEl.innerHTML = '<div class="typing-dots" style="padding:1rem 0"><span></span><span></span><span></span></div>';
  const toneInstr = reviserTone === 'professional'
    ? 'Tone: PROFESSIONAL — polished, clear, business-appropriate.'
    : 'Tone: CASUAL — friendly, natural, like real texting.';
  try {
    const result = await callSimple(REVISER_CONTEXT + `\n\nFix spelling errors. Rewrite in 3 ways.\n${toneInstr}\n\nReturn ONLY:\n1. [version]\n2. [version]\n3. [version]\n\nText: ${text}`);
    renderReviserResult(result);
    localStorage.setItem('aiva_reviser_result', result);
    if (result.startsWith('Error:')) toast(result, 'error');
  } finally {
    revising = false; btn.disabled = false; btn.textContent = oldLabel;
  }
}
function clearReviser() {
  const input = document.getElementById('english-input');
  if (input) input.value = '';
  const optEl = document.getElementById('english-options');
  if (optEl) optEl.innerHTML = '';
  localStorage.removeItem('aiva_reviser_result');
  clearDraftFor('english-input');
  if (input) input.focus();
}

/* ---------- listing location ---------- */
function titleCase(s) {
  return String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
function toggleListingBatch(btn) {
  listingBatch = !listingBatch;
  btn.classList.toggle('active', listingBatch);
  document.getElementById('listing-batch-hint').hidden = !listingBatch;
}
async function locateListing(text) {
  const raw = await callSimple(`Identify the city and state where this property is located. Use the street address, neighborhood name, ZIP code, or well-known local place names in the listing. Do not guess if you cannot reasonably determine it.
Return ONLY valid JSON, no markdown, no extra text, in this exact shape:
{"city":"City Name","state":"XX","confident":true}
Use the full city name and the two-letter US state code. If you cannot determine it, return empty strings for city and state and confident as false.

Listing:
${text}`);
  if (raw.startsWith('Error:')) return { error: raw };
  let data = null;
  try { data = JSON.parse(raw.replace(/```json|```/g, '').trim()); } catch (e) {}
  if (!data || !data.city || !data.state) return null;
  return {
    value: `${titleCase(String(data.city).trim())}, ${String(data.state).trim().toUpperCase().slice(0, 2)}`,
    confident: data.confident !== false
  };
}
function buildLocationCard(result) {
  const card = document.createElement('div');
  card.className = 'option-card';
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(result.value)}`;
  card.innerHTML = `<div class="option-num">City & State</div><div class="option-text">${esc(result.value)}</div><div class="result-links"><button class="option-copy" onclick="copyOpt(this)">Copy</button><a class="option-copy" href="${mapUrl}" target="_blank" rel="noopener noreferrer">Open in Maps ↗</a></div>${result.confident ? '' : '<div class="listing-note">AIVA is not fully sure. Please verify before using it.</div>'}`;
  return card;
}
let listingBusy = false;
async function extractListing() {
  if (listingBusy) return;
  const text = document.getElementById('listing-input').value.trim();
  if (!text) { toast('Paste a listing first.'); return; }
  const out = document.getElementById('listing-result');
  const btn = document.getElementById('listing-btn');
  listingBusy = true; btn.disabled = true;
  const oldLabel = btn.textContent; btn.textContent = 'Finding…';
  try {
    const chunks = listingBatch
      ? text.split(/\n\s*---\s*\n/).map(s => s.trim()).filter(Boolean)
      : [text];
    if (chunks.length === 1) {
      out.innerHTML = '<div class="listing-loading">Reading listing…</div>';
      const res = await locateListing(chunks[0]);
      out.innerHTML = '';
      if (res && res.error) out.innerHTML = `<div class="listing-note">${esc(res.error)}</div>`;
      else if (!res) out.innerHTML = '<div class="listing-note">Could not confirm the city and state from this listing. Please check the address or neighborhood manually.</div>';
      else out.appendChild(buildLocationCard(res));
    } else {
      out.innerHTML = '';
      for (let i = 0; i < chunks.length; i++) {
        const wrap = document.createElement('div');
        wrap.className = 'batch-result';
        const label = document.createElement('div');
        label.className = 'listing-loading';
        label.style.marginTop = '0';
        label.textContent = `Listing ${i + 1} of ${chunks.length}`;
        wrap.appendChild(label);
        out.appendChild(wrap);
        const res = await locateListing(chunks[i]);
        if (res && res.value) {
          const card = buildLocationCard(res);
          card.style.marginTop = '.4rem';
          wrap.appendChild(card);
        } else {
          const note = document.createElement('div');
          note.className = 'listing-note';
          note.textContent = res && res.error ? res.error : 'Could not confirm the city and state for this listing.';
          wrap.appendChild(note);
        }
      }
    }
  } finally {
    listingBusy = false; btn.disabled = false; btn.textContent = oldLabel;
  }
}
/* ---------- setup / API key ---------- */
function showApp() {
  document.getElementById('setup-screen').style.display = 'none';
  document.getElementById('main-app').classList.add('visible');
}
function toggleKeyVis() {
  const inp = document.getElementById('api-key-input');
  inp.type = inp.type === 'password' ? 'text' : 'password';
  document.getElementById('toggle-btn').textContent = inp.type === 'password' ? '👁' : '🙈';
}
async function saveApiKey() {
  const key = document.getElementById('api-key-input').value.trim();
  const errEl = document.getElementById('setup-error');
  errEl.style.display = 'none';
  if (!key || key.length < 20) { errEl.textContent = '❌ Please enter a valid API key.'; errEl.style.display = 'block'; return; }
  const btn = document.querySelector('.btn-setup');
  const oldLabel = btn.textContent;
  btn.textContent = 'Verifying…'; btn.disabled = true;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Hi' }] }] }) });
    const d = await res.json();
    if (d.error) {
      errEl.textContent = `❌ ${d.error.message}`; errEl.style.display = 'block';
      btn.textContent = oldLabel; btn.disabled = false; return;
    }
    API_KEY = key; localStorage.setItem('gemini_api_key', key);
    showApp(); await initData(); refreshStatus();
    toast('API key saved');
  } catch (e) {
    errEl.textContent = '❌ Could not connect. Check your internet.';
    errEl.style.display = 'block'; btn.textContent = oldLabel; btn.disabled = false;
  }
}
function changeKey() {
  if (activeControllers.re) { activeControllers.re._discard = true; activeControllers.re.abort(); }
  if (activeControllers.ag) { activeControllers.ag._discard = true; activeControllers.ag.abort(); }
  closeModal('settings-modal');
  localStorage.removeItem('gemini_api_key'); API_KEY = '';
  document.getElementById('main-app').classList.remove('visible');
  document.getElementById('setup-screen').style.display = 'flex';
  document.getElementById('api-key-input').value = '';
  const btn = document.querySelector('.btn-setup');
  btn.textContent = 'Start AIVA →'; btn.disabled = false;
  refreshStatus();
}

/* ---------- settings / backup ---------- */
function maskKey(key) {
  if (!key) return 'Not set';
  if (key.length <= 12) return '••••••••';
  return key.slice(0, 4) + '••••••••••••' + key.slice(-4);
}
function openSettings() {
  const mask = document.getElementById('settings-key-mask');
  if (mask) mask.textContent = maskKey(API_KEY);
  const modelSel = document.getElementById('settings-model');
  if (modelSel) modelSel.value = MODEL;
  const langSel = document.getElementById('settings-voice-lang');
  if (langSel) langSel.value = localStorage.getItem('aiva_voice_lang') || 'en-PH';
  openModal('settings-modal');
}
function exportBackup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('aiva_')) data[k] = localStorage.getItem(k);
  }
  const backup = { app: 'AIVA', version: 1, exportedAt: new Date().toISOString(), data };
  downloadFile(`aiva-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast('Backup downloaded (API key not included)');
}
function importBackup(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); } catch (e) { toast('Invalid backup file', 'error'); return; }
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') { toast('Invalid backup file', 'error'); return; }
    pendingImport = parsed.data;
    confirmAction('Import backup?', 'This will replace your saved AIVA settings, notes, and chats with the backup contents.', 'Import', () => applyImport(pendingImport));
  };
  reader.readAsText(file);
}
function applyImport(data) {
  Object.keys(localStorage).forEach(k => {
    if (k.startsWith('aiva_')) localStorage.removeItem(k);
  });
  Object.entries(data).forEach(([k, v]) => {
    if (k.startsWith('aiva_') && typeof v === 'string') localStorage.setItem(k, v);
  });
  toast('Backup imported. Reloading…');
  setTimeout(() => location.reload(), 700);
}
function confirmClearAll() {
  confirmAction('Clear all data?', 'This deletes your API key, saved chats, notes, drafts, and preferences from this browser. This cannot be undone.', 'Delete everything', () => {
    Object.keys(localStorage).forEach(k => {
      if (k.startsWith('aiva_') || k === 'gemini_api_key') localStorage.removeItem(k);
    });
    location.reload();
  });
}

/* ---------- command palette ---------- */
let paletteFiltered = [], paletteIndex = 0;
function buildPaletteItems() {
  const items = [
    { group: 'Go to', label: 'Real Estate VA', icon: '🏠', run: () => switchTab('realestate') },
    { group: 'Go to', label: 'Scripts', icon: '📋', run: () => switchTab('scripts') },
    { group: 'Go to', label: 'Reviser', icon: '✍️', run: () => switchTab('english') },
    { group: 'Go to', label: 'Listing Location', icon: '📍', run: () => switchTab('listing') },
    { group: 'Go to', label: 'Ask AIVA', icon: '🤖', run: () => switchTab('chat') },
    { group: 'Actions', label: 'Toggle dark mode', icon: '🌓', run: toggleTheme },
    { group: 'Actions', label: 'Open settings', icon: '⚙️', run: () => { closeModal('palette-modal'); openSettings(); } },
    { group: 'Actions', label: 'Focus pinned notes', icon: '📌', run: () => { closeModal('palette-modal'); focusNotes(); } },
    { group: 'Actions', label: 'New Real Estate VA chat', icon: '🆕', run: () => { switchTab('realestate'); confirmClear('re'); } },
    { group: 'Actions', label: 'New Ask AIVA chat', icon: '🆕', run: () => { switchTab('chat'); confirmClear('ag'); } },
    { group: 'Actions', label: 'Export Real Estate VA chat', icon: '⬇️', run: () => exportChat('re') },
    { group: 'Actions', label: 'Export Ask AIVA chat', icon: '⬇️', run: () => exportChat('ag') }
  ];
  if (typeof APPROVED_SCRIPTS !== 'undefined') {
    Object.values(APPROVED_SCRIPTS).forEach(s => items.push({
      group: 'Scripts', label: s.label, icon: '📋', hint: 'Open in Scripts',
      run: () => {
        switchTab('scripts');
        if (typeof openScriptSearch === 'function') openScriptSearch(s.label);
      }
    }));
  }
  items.push({
    group: 'Scripts', label: 'Instructions (internal)', icon: '📋', hint: 'Open in Scripts',
    run: () => {
      switchTab('scripts');
      if (typeof openScriptSearch === 'function') openScriptSearch('Instructions');
    }
  });
  items.push({
    group: 'Scripts', label: 'Partner contacts', icon: '📋', hint: 'Open in Scripts',
    run: () => {
      switchTab('scripts');
      if (typeof openScriptSearch === 'function') openScriptSearch('Partner contacts');
    }
  });
  return items;
}
function openPalette() {
  const input = document.getElementById('palette-input');
  if (input) input.value = '';
  renderPalette('');
  openModal('palette-modal');
  setTimeout(() => { if (input) input.focus(); }, 30);
}
function renderPalette(query) {
  const res = document.getElementById('palette-results');
  if (!res) return;
  const q = String(query || '').trim().toLowerCase();
  paletteFiltered = buildPaletteItems().filter(it => it.label.toLowerCase().includes(q));
  paletteIndex = 0;
  res.innerHTML = '';
  if (!paletteFiltered.length) {
    res.innerHTML = '<div class="palette-empty">No matching commands or scripts.</div>';
    return;
  }
  let lastGroup = '';
  paletteFiltered.forEach((item, i) => {
    if (item.group !== lastGroup) {
      const label = document.createElement('div');
      label.className = 'palette-group-label';
      label.textContent = item.group;
      res.appendChild(label);
      lastGroup = item.group;
    }
    const btn = document.createElement('button');
    btn.className = 'palette-item' + (i === 0 ? ' selected' : '');
    btn.dataset.index = i;
    btn.innerHTML = `<span>${item.icon || ''}</span><span>${esc(item.label)}</span>${item.hint ? `<span class="palette-hint">${esc(item.hint)}</span>` : ''}`;
    btn.onmouseenter = () => { paletteIndex = i; highlightPalette(); };
    btn.onclick = () => runPaletteItem(item);
    res.appendChild(btn);
  });
}
function highlightPalette() {
  document.querySelectorAll('#palette-results .palette-item').forEach((el, i) => {
    el.classList.toggle('selected', i === paletteIndex);
    if (i === paletteIndex) el.scrollIntoView({ block: 'nearest' });
  });
}
function runPaletteItem(item) {
  closeModal('palette-modal');
  if (item && item.run) item.run();
}
function paletteKey(event) {
  if (event.key === 'Escape') { closeModal('palette-modal'); return; }
  if (!paletteFiltered.length) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    paletteIndex = (paletteIndex + 1) % paletteFiltered.length;
    highlightPalette();
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    paletteIndex = (paletteIndex - 1 + paletteFiltered.length) % paletteFiltered.length;
    highlightPalette();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    runPaletteItem(paletteFiltered[paletteIndex]);
  }
}

/* ---------- history load ---------- */
async function initData() {
  reHistory = (await storeLoad(STORE_RE)) || [];
  agHistory = (await storeLoad(STORE_AG)) || [];
  if (!Array.isArray(reHistory)) reHistory = [];
  if (!Array.isArray(agHistory)) agHistory = [];
  [['re-feed', reHistory, 're'], ['ag-feed', agHistory, 'ag']].forEach(([feedId, history]) => {
    const feed = document.getElementById(feedId);
    if (!feed) return;
    [...feed.children].forEach(c => { if (!c.classList.contains('chat-empty')) c.remove(); });
    const empty = feed.querySelector('.chat-empty');
    if (empty) empty.style.display = '';
    history.forEach(m => {
      if (!m || !m.parts || !m.parts[0]) return;
      const role = m.role === 'model' ? 'ai' : 'user';
      appendMsg(feedId, role, m.parts[0].text, { showMeta: true, time: m.ts ? timeNow(m.ts) : 'Earlier' });
    });
  });
}

/* ---------- init ---------- */
function trapModalFocus(event) {
  if (event.key !== 'Tab') return;
  const modal = document.querySelector('.modal-backdrop.open .modal');
  if (!modal) return;
  const focusable = [...modal.querySelectorAll('button, input, select, textarea, a[href]')].filter(el => !el.hidden && el.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem('aiva_theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(savedTheme);

  pinnedNotes = localStorage.getItem(STORE_NOTES) || '';
  const notesTa = document.getElementById('notes-textarea');
  if (notesTa) notesTa.value = pinnedNotes;
  updateNotesCount();

  restoreDrafts();
  ['re-input', 'ag-input'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const tab = id === 're-input' ? 're' : 'ag';
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        tab === 're' ? askRealEstate() : askAgent();
      }
    });
    el.addEventListener('input', () => { autoResize(el); saveDraftFor(id); });
  });
  const eng = document.getElementById('english-input');
  if (eng) {
    eng.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); reviseEnglish(); }
    });
    eng.addEventListener('input', () => saveDraftFor('english-input'));
  }
  const lst = document.getElementById('listing-input');
  if (lst) lst.addEventListener('input', () => saveDraftFor('listing-input'));
  const keyInp = document.getElementById('api-key-input');
  if (keyInp) keyInp.addEventListener('keydown', e => { if (e.key === 'Enter') saveApiKey(); });

  const savedReviser = localStorage.getItem('aiva_reviser_result');
  if (savedReviser) renderReviserResult(savedReviser);

  const modelSel = document.getElementById('settings-model');
  if (modelSel) {
    modelSel.value = MODEL;
    modelSel.addEventListener('change', () => {
      MODEL = modelSel.value;
      localStorage.setItem('aiva_model', MODEL);
      toast('Model updated');
    });
  }
  const langSel = document.getElementById('settings-voice-lang');
  if (langSel) {
    langSel.value = localStorage.getItem('aiva_voice_lang') || 'en-PH';
    langSel.addEventListener('change', () => {
      localStorage.setItem('aiva_voice_lang', langSel.value);
      toast('Voice language updated');
    });
  }

  updateMemoryUI('re');
  updateMemoryUI('ag');
  refreshStatus();
  window.addEventListener('online', refreshStatus);
  window.addEventListener('offline', refreshStatus);

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openPalette();
      return;
    }
    if (e.key === 'Escape') {
      const openModals = document.querySelectorAll('.modal-backdrop.open');
      if (openModals.length) closeModal(openModals[openModals.length - 1].id);
      closeSidebar();
      return;
    }
    trapModalFocus(e);
  });

  const savedKey = localStorage.getItem('gemini_api_key');
  if (savedKey) {
    API_KEY = savedKey;
    showApp();
    initData();
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
});
