# my-agent

AIVA is a browser-based assistant for a real estate virtual assistant.

Real Estate VA opens by default and suggests two reply options for lead conversations. Reviser and Ask AIVA retain their existing workflow. App text and AI responses are in English.

The Scripts tab contains approved messages, internal instructions, and partner contacts. Search by keyword, filter by category, favorite scripts, pick a handoff partner, and use Copy to copy a message exactly. Scripts are stored in templates.js; viewing, searching, and copying them make no AI requests.

There are no lead forms, qualification checklists, or stage-tracking controls. Scripts is a reference library and does not send messages. Previously stored lead data is left untouched in browser storage but is no longer used.

## UI/UX features

- Streaming AI replies with a Stop button, Retry on error, Regenerate, and Edit last message
- Real Estate VA reply options shown as separate copyable cards
- Toast notifications, confirmations before clearing, and inline copy feedback
- Draft autosave per panel and persistent Reviser results
- Pinned Notes accessible from the top bar, with character count
- Model and voice-language settings, data backup export/import, and clear-all-data controls
- Command palette with Ctrl/Cmd+K for tabs, actions, and scripts
- Listing Location batch mode (separate listings with a line containing `---`) with Google Maps links
- Clickable links in AI replies, memory toggle per chat, and chat export as `.txt`
- Dark/light theme with system preference fallback
- PWA manifest and offline service worker (when served over HTTP)

## Run

Open index.html or serve this directory with a local HTTP server. AI features use the API key entered in the app.

For PWA/offline support, serve with a local HTTP server (for example `python -m http.server`) and open the page over `http://localhost`.
