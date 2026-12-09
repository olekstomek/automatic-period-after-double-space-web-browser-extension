'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { test: base, chromium } = require('@playwright/test');

const EXTENSION_PATH = path.resolve(__dirname, '../../extension');

const PAGE = `<!DOCTYPE html>
<html><body>
  <textarea id="textarea"></textarea>
  <input id="text" type="text">
  <input id="password" type="password">
  <div id="editable" contenteditable="true"></div>
  <div id="host"></div>
  <iframe id="frame" src="/frame"></iframe>
  <script>
    const shadow = document.getElementById('host').attachShadow({ mode: 'open' });
    shadow.innerHTML = '<textarea id="shadow"></textarea>';
    window.inputEvents = [];
    document.getElementById('textarea').addEventListener('input', (e) => window.inputEvents.push(e.target.value));
  </script>
</body></html>`;

/**
 * Chromium derives an unpacked extension's ID from its absolute path:
 * SHA-256 of the path, first 32 hex digits mapped 0-f -> a-p.
 */
const EXTENSION_ID = crypto.createHash('sha256').update(EXTENSION_PATH).digest('hex')
    .slice(0, 32).replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

const FRAME = '<!DOCTYPE html><html><body><textarea id="in-frame"></textarea></body></html>';

/**
 * Playwright fixtures: a Chromium instance with the unpacked extension loaded
 * and a tiny local HTTP server serving the test page (content scripts are not
 * injected into file:// pages by default).
 */
const test = base.extend({
    // eslint-disable-next-line no-empty-pattern
    server: [async ({}, use) => {
        const server = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(req.url === '/frame' ? FRAME : PAGE);
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        await use(`http://127.0.0.1:${server.address().port}/`);
        await new Promise((resolve) => server.close(resolve));
    }, { scope: 'worker' }],

    // eslint-disable-next-line no-empty-pattern
    context: async ({}, use) => {
        const context = await chromium.launchPersistentContext('', {
            channel: 'chromium', // the "new headless" Chromium supports extensions
            // Optional: use an already installed Chromium (not branded Chrome:
            // it ignores --load-extension since Chrome 137).
            executablePath: process.env.CHROMIUM_PATH || undefined,
            args: [
                `--disable-extensions-except=${EXTENSION_PATH}`,
                `--load-extension=${EXTENSION_PATH}`
            ]
        });
        await use(context);
        await context.close();
    },

    page: async ({ context, server }, use) => {
        const page = await context.newPage();
        await page.goto(server);
        // Content script runs at document_start; wait until the page is ready.
        await page.waitForLoadState('domcontentloaded');
        await use(page);
    }
});

module.exports = { test, expect: test.expect, EXTENSION_ID };
