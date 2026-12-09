'use strict';

const { test, expect, EXTENSION_ID } = require('./fixtures');

/*
 * A minimal stand-in for Google Docs (the real site cannot be used in tests):
 * the text lives in a JS model drawn outside any text field, and keys arrive in
 * a hidden iframe (.docs-texteventtarget-iframe) that is cleared after every key.
 * Like Docs, the model reads legacy keyCode/charCode, and runs in the page's own
 * world, so the test also checks that the extension's synthetic events carry them.
 */
const DOCS_URL = 'https://docs.google.com/document/d/test/edit';
const DOCS_PAGE = `<!DOCTYPE html>
<html><body>
  <div id="canvas"></div>
  <script>
    window.model = '';
    const canvas = document.getElementById('canvas');
    const frame = document.createElement('iframe');
    frame.className = 'docs-texteventtarget-iframe';
    document.body.appendChild(frame);
    const fdoc = frame.contentDocument;
    fdoc.body.innerHTML = '<div id="target" contenteditable="true"></div>';
    const target = fdoc.getElementById('target');
    function draw() { canvas.textContent = window.model; target.textContent = ''; }
    target.addEventListener('keydown', (e) => {
      if (e.keyCode === 8) { window.model = window.model.slice(0, -1); e.preventDefault(); draw(); }
    });
    target.addEventListener('keypress', (e) => {
      if (e.charCode) { window.model += String.fromCharCode(e.charCode); e.preventDefault(); draw(); }
    });
    target.focus();
  </script>
</body></html>`;

async function setGoogleDocs(context, value) {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
    const box = popup.locator('#google-docs');
    await expect(box).not.toBeChecked();
    if (value) {
        await box.check();
    }
    await popup.close();
}

async function openDocs(context) {
    await context.route('https://docs.google.com/**', (route) =>
        route.fulfill({ status: 200, contentType: 'text/html', body: DOCS_PAGE }));
    const docs = await context.newPage();
    await docs.goto(DOCS_URL);
    await docs.waitForLoadState('load');
    const target = docs.frameLocator('iframe.docs-texteventtarget-iframe').locator('#target');
    await target.click();
    return { docs, target, canvas: docs.locator('#canvas') };
}

test('Google Docs mode is off by default', async ({ context }) => {
    await setGoogleDocs(context, false);
    const { target, canvas } = await openDocs(context);
    await target.pressSequentially('Hello  world');
    await expect(canvas).toHaveText('Hello  world');
});

test('Google Docs mode (experimental): double space becomes ". "', async ({ context }) => {
    await setGoogleDocs(context, true);
    const { target, canvas } = await openDocs(context);
    await target.pressSequentially('Hello  world  ');
    await expect(canvas).toHaveText('Hello. world. ');
    await target.pressSequentially(' x');
    // A third space after ". " stays a space; punctuation is never doubled.
    await expect(canvas).toHaveText('Hello. world.  x');
});

test('Google Docs mode: after a click or arrow key nothing is guessed', async ({ context }) => {
    await setGoogleDocs(context, true);
    const { target, canvas } = await openDocs(context);
    await target.pressSequentially('Ab ');
    await target.press('ArrowLeft');
    await target.press('ArrowRight');
    await target.pressSequentially(' ');
    await expect(canvas).toHaveText('Ab  ');
});
