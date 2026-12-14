# Chrome Web Store listing – Period Formed By Double Space

> Last updated: 2026-12-14
>
> Copy-paste source for the Chrome Web Store Developer Dashboard. Keep it in step with
> `extension/manifest.json`: update the permission justifications whenever permissions or
> content scripts change. This file is not part of the store ZIP (`npm run build` packs only
> `extension/`).

## Store listing

**Name** (must match `manifest.json`): Period Formed By Double Space

**Short description** (max 132 characters, matches `manifest.json`):
Turns a double space typed after a word into a period and a space.

**Detailed description** (the store shows plain text, no Markdown):

```
Type two spaces after a word and get a period and a space, just like on a phone keyboard: one key pressed twice instead of reaching for the period key.

Works in:
- text areas and single-line text and search fields
- rich text editors in mail, chat and other web apps
- fields inside frames and web components
- Google Docs, in an experimental mode that is off by default

Leaves alone:
- passwords, e-mail addresses, URLs, numbers and other non-prose fields
- code editors
- spaces after punctuation ("End.  " stays as it is) and spaces used for indentation

Undo: press Backspace right after the period to get your two spaces back, or use Ctrl+Z.

Switch it off everywhere or only on the current website by clicking the extension icon.

Privacy: the extension never stores or sends what you type. It saves only your on/off settings in your browser. No analytics, no network requests.

Source code and issues: https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension
```

**Category:** Productivity (alternative: Accessibility)

**Single purpose:**
Inserts a period and a space when the user types two spaces after a word in a text field on a web page.

**Primary language:** English

## Graphics

| Asset | Size | Status | Notes |
|-------|------|--------|-------|
| Store icon | 128×128 PNG | ✅ Ready | `extension/resources/icon_128x128.png` |
| Screenshot 1 (required) | 1280×800 or 640×400 | 🟡 Needs update | Typing "Hello  world" in a mail-like editor, result "Hello. world" |
| Screenshot 2 | 1280×800 or 640×400 | 🟡 Needs update | The 2.0 popup: global, per-site and Google Docs switches |
| Small promo tile | 440×280 | ⬜ Optional | |

Screenshots from version 1.x do not show the 2.0 popup; outdated screenshots can cause a rejection.

## Privacy practices tab

### Permission justifications

| Permission | Justification |
|------------|---------------|
| `storage` | Saves the user's settings from the popup: the on/off switch, the list of websites on which the user switched the extension off, and the experimental Google Docs switch. |
| `activeTab` | When the user opens the popup, reads the address of the current tab only to show the "Enabled on <website>" switch with the site's name, so the user can switch the extension off for that website. |
| Host permission (content scripts on all websites, all frames) | The extension's single feature is to fix typing in any text field the user types into, on any website and in embedded frames such as mail composers and comment boxes. The content script reacts only to the user's own typing in editable fields, reads the characters right before the cursor and replaces two spaces with a period and a space. It never reads other page content and sends nothing off the device. |
| Content script on `docs.google.com/document/*` | Experimental Google Docs mode, off by default and turned on by the user in the popup: Google Docs has no normal text field, so this script follows the keys typed in the document to apply the same double-space rule. |

### Remote code

No, I am not using remote code. All JavaScript is packaged in the extension.

### Data usage

The extension does not collect or transmit any user data. Leave every data type unchecked
(personally identifiable information, health, financial and payment, authentication,
personal communications, location, web history, user activity, website content).

Text the user types is processed only locally, in memory, to decide whether to insert a
period, and is never stored or sent. Settings are stored with `chrome.storage.sync`, which the
browser may sync to the user's own Google account; the developer never receives them.

Certify:

- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

### Privacy policy URL

https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension/blob/master/PRIVACY.md

## Developer info

- Contact e-mail: set and verify in the Developer Dashboard (shown publicly on the listing).
- Support URL: https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension/issues
- Homepage URL: https://github.com/olekstomek/automatic-period-after-double-space-web-browser-extension

## Before uploading

- [ ] `version` in `extension/manifest.json` is higher than the last version uploaded to the store
- [ ] `npm test`, `npm run test:e2e` and `npm run lint` pass (CI)
- [ ] ZIP from `npm run build` (or the CI artifact `extension-zip`)
- [ ] Loaded unpacked in Chrome: popup opens without console errors, typing works on a few sites
- [ ] Screenshots match the current popup
- [ ] Privacy policy URL opens
- [ ] Expect a longer manual review: the extension runs on all websites

## Version history

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 2.0.0 | 2026-12 | Manifest V3, rich text editors, popup with global, per-site and Google Docs switches, experimental Google Docs mode | Draft |

## Review notes

Known limitations (also in README): canvas-based editors other than Google Docs are not
supported; the Google Docs mode depends on how Docs works today and is off by default.
