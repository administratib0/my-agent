# my-agent

AIVA is a browser-based assistant for a real estate virtual assistant.

## Script Assistant

Open `index.html` or serve this directory with a local HTTP server. Choose **Use approved scripts without an API key** to try the manual workflow.

1. Add a lead and paste the team's approved introduction in **Approved introduction**.
2. Update the conversation stage and qualification fields as the lead answers.
3. Copy the recommended approved message, then use **Mark as sent** after sending it yourself.
4. Select **They agreed to work together** after the lead accepts the pitch.

Each lead has separate details, an incoming draft, and recorded message history, stored in the current browser. Storage is not shared between devices or website addresses. Copying alone does not advance the stage. The app does not send messages or notify anyone.

More than two years of wholesaling experience or deals every month triggers **Stop replies — contact Leo**. On-market deals pause the workflow for team review. Correct the checklist if a value was entered incorrectly.

Approved messages and partner contacts are in `templates.js`. Script selection, qualification tracking, and copying make no AI requests. Optional **Analyze with AI** requires an API key and sends the incoming message for fact extraction. Review the quoted evidence and select the correct facts before applying them; unknown or ambiguous answers need manual review. The Real Estate VA tab returns one reply and one next step without an additional follow-up suggestion request.

The interface and generated responses use English. Screenshot input is not part of this version.

## Verification

Run `node tests/assistant.test.cjs` with Playwright available on the Node module path and Microsoft Edge installed. Tests use a temporary local server, an isolated browser profile, and a mocked AI response; no real API key is required. Coverage includes workflow transitions, escalation boundaries, exact template copying, lead isolation, persistence, reviewed extraction, and mobile layout.
