const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const os = require('node:os');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const sandbox = vm.createContext({ crypto: require('node:crypto').webcrypto, document: { addEventListener() {} } });
vm.runInContext(fs.readFileSync(path.join(root, 'templates.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'assistant.js'), 'utf8'), sandbox);
const evaluate = code => vm.runInContext(code, sandbox);
evaluate("var lead = newScriptLead('Test'); lead.stage = 'qualify';");
assert.equal(evaluate('nextScriptAction(lead).key'), 'qualify');
evaluate("lead.direct = 'yes'");
assert.equal(evaluate('nextScriptAction(lead).key'), 'missing');
evaluate("lead.years = '2'; lead.frequency = 'less'");
assert.equal(evaluate('nextScriptAction(lead).key'), 'phone');
evaluate("lead.phone = '951-555-1234'");
assert.equal(evaluate('nextScriptAction(lead).key'), 'handoff');
evaluate("lead.years = '2.01'");
assert.match(evaluate('nextScriptAction(lead).message'), /Stop replies/);
evaluate("lead.years = '0'; lead.frequency = 'monthly'");
assert.match(evaluate('nextScriptAction(lead).message'), /Stop replies/);
evaluate("lead.frequency = 'less'; lead.market = 'on'");
assert.equal(evaluate('nextScriptAction(lead).key'), '');
assert.equal(evaluate(`Object.keys(validateLeadAnalysis({years:{value:9,evidence:'invented'}}, 'I just started')).length`), 0);
assert.equal(evaluate(`Object.keys(validateLeadAnalysis({years:{value:3,evidence:'3 years'}}, 'Been wholesaling for 3 years')).length`), 1);
assert.equal(evaluate(`Object.keys(validateLeadAnalysis({direct:{value:'maybe',evidence:'maybe'}}, 'maybe')).length`), 0);

async function main() {
  const server = http.createServer((request, response) => {
    const files = { '/': 'index.html', '/templates.js': 'templates.js', '/assistant.js': 'assistant.js', '/assistant.css': 'assistant.css' };
    const file = files[request.url];
    if (!file) { response.writeHead(404); return response.end(); }
    response.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    response.end(fs.readFileSync(path.join(root, file)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1365, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    let aiRequests = 0;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('https://generativelanguage.googleapis.com/**', async route => {
      aiRequests++;
      await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ years: { value: 3, evidence: '3 years' }, frequency: { value: 'monthly', evidence: 'every month' } }) }] } }] } });
    });
    const url = `http://127.0.0.1:${server.address().port}`;
    await page.goto(url);
    await page.getByRole('button', { name: 'Use approved scripts without an API key' }).click();
    await page.locator('summary').filter({ hasText: 'Approved introduction' }).click();
    await page.locator('#approved-intro').fill('Hello, is your deal still available?');
    await page.locator('#save-intro').click();
    await page.locator('#copy-script').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Hello, is your deal still available?');
    assert.equal(await page.locator('#stage').inputValue(), 'intro');
    await page.locator('#sent-script').click();
    assert.equal(await page.locator('#stage').inputValue(), 'pitch');
    await page.locator('#sent-script').click();
    assert.equal(await page.locator('#stage').inputValue(), 'waiting');
    assert.equal(await page.locator('#copy-script').isDisabled(), true);
    await page.locator('#stage').selectOption('qualify');
    await page.locator('#direct').selectOption('yes');
    assert.match(await page.locator('#approved-preview').innerText(), /Got it and how often/);
    await page.locator('#years').fill('2');
    await page.locator('#years').press('Tab');
    await page.locator('#frequency').selectOption('less');
    assert.match(await page.locator('#approved-preview').innerText(), /Please send me your phone/);
    await page.locator('#phone').fill('951-555-1234');
    await page.locator('#phone').press('Tab');
    await page.locator('#partner').selectOption('Travis');
    assert.match(await page.locator('#approved-preview').innerText(), /Travis - \(602\) 571-7463/);
    await page.locator('#years').fill('3');
    await page.locator('#years').press('Tab');
    assert.equal(await page.locator('#copy-script').isDisabled(), true);
    assert.match(await page.locator('.assistant-alert').innerText(), /Stop replies/);
    await page.locator('#years').fill('1');
    await page.locator('#years').press('Tab');
    await page.locator('#frequency').selectOption('monthly');
    assert.equal(await page.locator('#sent-script').isDisabled(), true);
    assert.equal(aiRequests, 0);
    page.once('dialog', dialog => dialog.accept('Second wholesaler'));
    await page.locator('#add-script-lead').click();
    assert.equal(await page.locator('#years').inputValue(), '');
    assert.equal(await page.locator('#stage').inputValue(), 'intro');
    assert.match(await page.locator('.assistant-log').innerText(), /No messages recorded/);
    await page.locator('#lead-incoming').fill('I have been wholesaling for 3 years and close every month.');
    await page.evaluate(() => { API_KEY = 'test-key'; localStorage.setItem('gemini_api_key', 'test-key'); });
    await page.locator('#analyze-incoming').click();
    await page.locator('#apply-analysis').waitFor();
    assert.equal(await page.locator('#years').inputValue(), '');
    await page.locator('[data-fact="years"]').check();
    await page.locator('[data-fact="frequency"]').check();
    await page.locator('#apply-analysis').click();
    assert.equal(await page.locator('#years').inputValue(), '3');
    assert.equal(await page.locator('#copy-script').isDisabled(), true);
    assert.equal(aiRequests, 1);
    await page.reload();
    assert.equal(await page.locator('#name').inputValue(), 'Second wholesaler');
    assert.equal(await page.locator('#years').inputValue(), '3');
    assert.match(await page.locator('.assistant-log').innerText(), /Received/);
    await page.screenshot({ path: path.join(os.tmpdir(), 'aiva-assistant-desktop.png'), fullPage: true, animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.screenshot({ path: path.join(os.tmpdir(), 'aiva-assistant-mobile.png'), fullPage: true, animations: 'disabled' });
    assert.equal(await page.locator('#sidebar').evaluate(element => element.getBoundingClientRect().right <= 0), true);
    await page.locator('.mobile-menu-btn').click();
    await page.locator('#nav-scripts').click();
    await page.locator('#theme-btn-top').click();
    await page.screenshot({ path: path.join(os.tmpdir(), 'aiva-assistant-dark.png'), fullPage: true, animations: 'disabled' });
    assert.deepEqual(errors, []);
    console.log('PASS: routing boundaries, escalation, reviewed extraction, exact scripts, copy vs sent, isolated leads, persistence, mobile width, and zero AI requests for manual workflow.');
    console.log(`Screenshots: ${path.join(os.tmpdir(), 'aiva-assistant-desktop.png')} and ${path.join(os.tmpdir(), 'aiva-assistant-mobile.png')}`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
// #!/mng.ui
