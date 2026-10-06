function renderScripts(query = '') {
  const list = document.getElementById('scripts-list');
  list.replaceChildren();
  const scripts = [
    { label: 'Instructions', text: 'Send your introduction first, then the long message below.\n\nAfter they agree, ask the qualification questions. If any questions are unanswered, ask again.\n\nIf they have been wholesaling for more than 2 years OR are doing deals every month, stop messaging and contact Leo.', note: 'Internal reference — not an outgoing message.', internal: true },
    ...Object.entries(APPROVED_SCRIPTS).map(([key, script]) => ({ ...script, text: script.text.replaceAll('{partner}', 'Edward').replaceAll('{number}', DISPO_PARTNERS.Edward), note: key === 'missing' ? 'Use only when they answered whether they are direct to seller but did not answer the experience and frequency questions.' : '' })),
    { label: 'Partner contacts', text: Object.entries(DISPO_PARTNERS).map(([name, number]) => `${name} - ${number}`).join('\n') }
  ];
  for (const script of scripts.filter(item => `${item.label} ${item.text} ${item.note || ''}`.toLowerCase().includes(query.trim().toLowerCase()))) {
    const card = document.createElement('article');
    card.className = 'script-card';
    const heading = document.createElement('h2');
    heading.textContent = script.label;
    card.append(heading);
    if (script.note) {
      const note = document.createElement('p');
      note.className = 'script-note';
      note.textContent = script.note;
      card.append(note);
    }
    const text = document.createElement('p');
    text.textContent = script.text;
    card.append(text);
    if (!script.internal) {
      const button = document.createElement('button');
      button.className = 'script-copy';
      button.textContent = 'Copy';
      button.onclick = async () => {
        const status = document.getElementById('scripts-copy-status');
        try {
          await navigator.clipboard.writeText(script.text);
          status.textContent = `${script.label} copied.`;
        } catch {
          status.textContent = 'Clipboard unavailable. Select the message text and copy it manually.';
        }
      };
      card.append(button);
    }
    list.append(card);
  }
  if (!list.children.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No matching scripts.';
    list.append(empty);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderScripts();
  document.getElementById('scripts-search').addEventListener('input', event => renderScripts(event.target.value));
});
// #!/mng.ui
