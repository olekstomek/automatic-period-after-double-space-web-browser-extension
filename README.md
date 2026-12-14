# automatic-period-after-double-space-web-browser-extension

[![CI](https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension/actions/workflows/ci.yml)

This extension turns a double space typed after a word into a period and a space, just like
mobile keyboards (e.g. Gboard) do: one key pressed twice instead of reaching for the period key.

![double space turns into a period](docs/demo-contenteditable.gif)

You can install in your browser:

| [ Firefox ](https://addons.mozilla.org/pl/firefox/addon/tomasz-oleksik/) | [ Microsoft Edge ](https://microsoftedge.microsoft.com/addons/detail/period-formed-by-double-s/fkicmiahpmabklcacfkklhmaeiddpknc/) | [ Opera ](https://addons.opera.com/pl/extensions/details/period-formed-by-double-space/) *| [ Google Chrome ](https://chrome.google.com/webstore/detail/period-formed-by-double-s/dhohfolhpadafflaejoednehcmedpabp/) |
|-	|-	|-	|-	|

`* allow access to search page result in opera://extensions if you need`

> ℹ️ **New version coming soon.** Version 2.0 (Manifest V3, rich text editors, popup switches,
> experimental Google Docs mode) is ready in this repository and will be published to the
> stores soon. Until then the stores may still offer the previous version, which works only in
> plain text fields.

## Where it works

- `<textarea>`, `<input type="text">` and `<input type="search">`
- rich text editors based on `contenteditable` (e.g. mail and chat apps)
- fields inside iframes and open shadow roots

It never touches password, email, URL, number and other non-prose fields, read-only fields
or code editors (CodeMirror, Monaco, Ace). A page author can opt a field out with
`data-double-space-period="off"`.

The period is added only after a word: after a letter, a digit or a closing bracket/quote.
`End.  ` stays as it is, and spaces used for indentation are never changed.

**Undo:** press Backspace right after the period to get your two spaces back, or use Ctrl+Z.

**Turn it off:** click the extension icon to switch it off everywhere or only on the current site.
The same popup has the switch for the experimental Google Docs mode (see below).
Settings are kept in `chrome.storage.sync`, so they follow your browser profile.

**Privacy:** the extension never stores or sends what you type; see [PRIVACY.md](PRIVACY.md).

**Known limitations:**

- Canvas-based editors (Google Docs, Sheets, Slides, Figma…) have no text field the extension can
  read; only Google Docs has an experimental mode (below).
- In Firefox a field inside a cross-origin iframe follows the global switch, but not the
  per-site switch of the page around it.

### Google Docs (experimental)

> ⚠️ **Experimental, off by default.** Turn it on in the popup: *Google Docs (experimental)*.

Google Docs is not a normal text field: it draws the document on a canvas and receives
keys in a hidden frame that it empties after every key, so the extension cannot read the
text before the caret. In this mode the extension remembers the last few characters you
typed and, on the second space after a word, sends Docs a Backspace and `. ` as simulated
key presses.

Limitations:

- It relies on how Google Docs works today, not on a public API, and may stop working
  after any Docs update. If it does, switch it off in the popup.
- After a click, arrow keys, Enter or a shortcut the extension does not know what is
  before the caret, so the first double space after that is left alone.
- Backspace does not bring the two spaces back; use Ctrl+Z (it may take more than one undo step).
- Only Google Docs documents (`docs.google.com/document/…`), not Sheets or Slides.

## Development

Requires Node.js 22+.

```sh
npm install
npm test            # unit tests (pure logic) + DOM tests (jsdom)
npm run test:e2e    # Playwright: real Chromium with the extension loaded
npm run lint        # web-ext lint (Mozilla addons-linter)
npm run build       # ZIP for the stores in dist/
npm run start:firefox   # try it in a temporary Firefox profile
```

GitHub Actions (`.github/workflows/ci.yml`) runs tests, lint, e2e tests and the build on every
pull request and push to `master`; the store ZIP is attached to each run as an artifact.

For `test:e2e` run `npx playwright install chromium` once. To reuse an already installed
Chromium set `CHROMIUM_PATH=/path/to/chromium` (branded Google Chrome cannot load
unpacked extensions from the command line).

Project layout:

- `extension/` – what is shipped to the stores (manifest V3)
  - `src/core.js` – pure logic, no DOM: decides when two spaces become `. `
  - `src/contentscript.js` – listens to `input`/`beforeinput` and edits the field
  - `src/gdocs.js` – experimental Google Docs mode (simulated key presses)
  - `popup.html`, `popup.js` – global, per-site and Google Docs switches (`chrome.storage.sync`)
- `test/unit`, `test/dom`, `test/e2e` – tests
- `CHROMEWEBSTORE.md` – texts for the Chrome Web Store dashboard (permission justifications, privacy form)
