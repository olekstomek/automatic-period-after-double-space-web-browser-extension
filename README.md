# automatic-period-after-double-space-web-browser-extension
This extension turns double spaces into period and space

You can install in your browser:

| [ Firefox ](https://addons.mozilla.org/pl/firefox/addon/tomasz-oleksik/) | [ Microsoft Edge ](https://microsoftedge.microsoft.com/addons/detail/period-formed-by-double-s/fkicmiahpmabklcacfkklhmaeiddpknc/) | [ Opera ](https://addons.opera.com/pl/extensions/details/period-formed-by-double-space/) *| [ Google Chrome ](https://chrome.google.com/webstore/detail/period-formed-by-double-s/dhohfolhpadafflaejoednehcmedpabp/) |
|-	|-	|-	|-	|

`* allow access to search page result in opera://extensions if you need`

This extension saves you from reaching for the period key. All you have to do is use a space twice at the end of the sentence (similar to the keyboard, e.g. Gboard). This way you get a period at the end of the sentence and a space. You can keep writing your text.

Example:

This is the first sentence `<space>` `<space>` This is the second sentence `<space>` `<space>`

You will receive as a result:
This is the first sentence`. `This is the second sentence`. ` 

![double_space_create_period](https://user-images.githubusercontent.com/26818304/103561659-1baae400-4eba-11eb-8515-4f834e92d48a.gif)

Faster input of content - at the end of the sentence, you only need to use one key (space) twice to have the same effect as pressing the two buttons space and period.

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

For `test:e2e` run `npx playwright install chromium` once. To reuse an already installed
Chromium set `CHROMIUM_PATH=/path/to/chromium` (branded Google Chrome cannot load
unpacked extensions from the command line).

Project layout:

- `extension/` – what is shipped to the stores (manifest V3)
  - `src/core.js` – pure logic, no DOM: decides when two spaces become `. `
  - `src/contentscript.js` – listens to `input`/`beforeinput` and edits the field
  - `popup.html`, `popup.js` – global and per-site switch (`chrome.storage.sync`)
- `test/unit`, `test/dom`, `test/e2e` – tests
