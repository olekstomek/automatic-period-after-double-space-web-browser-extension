'use strict';

const { test, expect, EXTENSION_ID } = require('./fixtures');

const UNDO = process.platform === 'darwin' ? 'Meta+Z' : 'Control+Z';

test('textarea: double space after a word becomes ". "', async ({ page }) => {
    await page.locator('#textarea').pressSequentially('Hello  world');
    await expect(page.locator('#textarea')).toHaveValue('Hello. world');
});

test('input type=text works and fires an input event (React/Vue friendly)', async ({ page }) => {
    await page.locator('#text').pressSequentially('One  two');
    await expect(page.locator('#text')).toHaveValue('One. two');
    await page.locator('#textarea').pressSequentially('Hi  ');
    // Values seen by "input" listeners: a framework would get the final text.
    const values = await page.evaluate(() => window.inputEvents);
    expect(values).toContain('Hi. ');
});

test('password fields are never changed', async ({ page }) => {
    await page.locator('#password').pressSequentially('secret  ');
    await expect(page.locator('#password')).toHaveValue('secret  ');
});

test('no period after punctuation', async ({ page }) => {
    await page.locator('#textarea').pressSequentially('End.  ');
    await expect(page.locator('#textarea')).toHaveValue('End.  ');
});

test('existing double spaces (code indentation) are left alone', async ({ page }) => {
    const textarea = page.locator('#textarea');
    await textarea.fill('    indented');
    await textarea.press('End');
    await textarea.pressSequentially(' code');
    await expect(textarea).toHaveValue('    indented code');
});

test('Ctrl+Z undoes the automatic period', async ({ page }) => {
    const textarea = page.locator('#textarea');
    await textarea.pressSequentially('Hello  ');
    await expect(textarea).toHaveValue('Hello. ');
    await textarea.press(UNDO);
    await expect(textarea).toHaveValue('Hello  ');
});

test('Backspace right after the period restores the two spaces', async ({ page }) => {
    const textarea = page.locator('#textarea');
    await textarea.pressSequentially('Hello  ');
    await textarea.press('Backspace');
    await expect(textarea).toHaveValue('Hello  ');
    await textarea.press('Backspace');
    await expect(textarea).toHaveValue('Hello ');
});

test('contenteditable: double space becomes ". "', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    await editable.pressSequentially('Hello  world');
    await expect(editable).toHaveText('Hello. world');
});

test('textarea inside a shadow root', async ({ page }) => {
    const shadowTextarea = page.locator('#host').locator('#shadow');
    await shadowTextarea.pressSequentially('Shadow  ');
    await expect(shadowTextarea).toHaveValue('Shadow. ');
});

test('textarea inside an iframe (all_frames)', async ({ page }) => {
    const textarea = page.frameLocator('#frame').locator('#in-frame');
    await textarea.pressSequentially('Frame  ');
    await expect(textarea).toHaveValue('Frame. ');
});

test('popup: turning the extension off stops the replacement', async ({ page, context }) => {
    const popup = await context.newPage();
    const errors = [];
    popup.on('pageerror', (error) => errors.push(error));
    await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
    const enabled = popup.locator('#enabled');
    await expect(enabled).toBeChecked();
    await enabled.uncheck();
    await popup.close();

    const textarea = page.locator('#textarea');
    await textarea.pressSequentially('Off  ');
    await expect(textarea).toHaveValue('Off  ');
    expect(errors).toEqual([]);
});

test('popup: a setting refused by the storage.sync quota shows an error and reverts', async ({ context }) => {
    const popup = await context.newPage();
    const errors = [];
    popup.on('pageerror', (error) => errors.push(error));
    await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
    // Fill storage.sync (100 KB in total) up to a few bytes, so that the next new key is refused.
    await popup.evaluate(async () => {
        const sync = chrome.storage.sync;
        for (let i = 0; i < 12; i++) {
            await sync.set({ ['pad' + i]: 'x'.repeat(8000) });
        }
        const left = sync.QUOTA_BYTES - await sync.getBytesInUse(null);
        // A string value costs its JSON length (+2 quotes) plus the key length.
        await sync.set({ padLast: 'x'.repeat(left - 'padLast'.length - 2 - 5) });
    });
    await popup.reload();
    const docs = popup.locator('#google-docs');
    await expect(docs).not.toBeChecked();
    await docs.click();
    await expect(popup.locator('#error')).toBeVisible();
    await expect(popup.locator('#error')).toContainText('Could not save');
    await expect(docs).not.toBeChecked();
    expect(errors).toEqual([]);
    await popup.evaluate(() => chrome.storage.sync.clear());
    await popup.close();
});

test('contenteditable: word in bold or in a link still gets a period', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    await editable.press('Control+B');
    await editable.pressSequentially('Bold');
    await editable.press('Control+B');
    await editable.pressSequentially('  next');
    await expect(editable).toHaveText('Bold. next');

    await editable.evaluate((el) => {
        el.innerHTML = 'See <a href="#">link</a>';
        const range = document.createRange();
        range.setStartAfter(el.lastChild);
        range.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
    });
    await page.keyboard.type('  ok');
    await expect(editable).toHaveText('See link. ok');
});

test('contenteditable: ". " and the next words stay outside <b> after Ctrl+B off', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    await editable.press('Control+B');
    await editable.pressSequentially('Bold');
    await editable.press('Control+B');
    await editable.pressSequentially('  next');
    await expect(editable.locator('b')).toHaveText('Bold');
    await expect(editable).toHaveText('Bold. next');

    // Backspace revert keeps the spaces outside <b> too.
    await editable.evaluate((el) => { el.innerHTML = ''; });
    await editable.press('Control+B');
    await editable.pressSequentially('Bold');
    await editable.press('Control+B');
    await editable.pressSequentially('  ');
    await editable.press('Backspace');
    await editable.pressSequentially('x');
    await expect(editable.locator('b')).toHaveText('Bold');
    await expect(editable).toHaveText('Bold  x');
});

test('contenteditable: after Ctrl+B / Ctrl+I off, one Ctrl+Z restores the two spaces outside', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    for (const [key, tag] of [['Control+B', 'b'], ['Control+I', 'i']]) {
        await editable.evaluate((el) => { el.innerHTML = ''; });
        await editable.press(key);
        await editable.pressSequentially('Word');
        await editable.press(key);
        await editable.pressSequentially('  ');
        await expect(editable).toHaveText('Word. ');
        await editable.press(UNDO);
        // toHaveText collapses spaces: compare the raw text.
        expect(await editable.evaluate((el) => el.textContent.replace(/\u00a0/g, ' '))).toBe('Word  ');
        await expect(editable.locator(tag)).toHaveText('Word');
    }
});

test('contenteditable: first space typed in bold, second after Ctrl+B off: next words are not bold', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    await editable.press('Control+B');
    await editable.pressSequentially('Bold ');
    await editable.press('Control+B');
    await editable.pressSequentially(' next');
    await expect(editable).toHaveText('Bold. next');
    await expect(editable.locator('b')).toHaveText('Bold.');

    // Backspace revert works across the two text nodes.
    await editable.evaluate((el) => { el.innerHTML = ''; });
    await editable.press('Control+B');
    await editable.pressSequentially('Bold ');
    await editable.press('Control+B');
    await editable.pressSequentially(' ');
    await editable.press('Backspace');
    await editable.pressSequentially('x');
    await expect(editable).toHaveText('Bold  x');
    await expect(editable.locator('b')).toHaveText('Bold ');
});

test('contenteditable: Backspace and Ctrl+Z restore the two spaces', async ({ page }) => {
    const editable = page.locator('#editable');
    await editable.click();
    await editable.pressSequentially('Hello  ');
    await expect(editable).toHaveText('Hello. ');
    await editable.press('Backspace');
    await expect(editable).toHaveText('Hello  ');
    await editable.pressSequentially('x');
    await editable.press('Control+A');
    await editable.press('Delete');
    await editable.pressSequentially('Again  ');
    await editable.press(UNDO);
    await expect(editable).toHaveText('Again  ');
});

test('per-site switch: a disabled host is left alone', async ({ page, context }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
    // The popup stores hosts exactly like this when "Enabled on <site>" is unchecked.
    await popup.evaluate(() => chrome.storage.sync.set({ disabledHosts: ['127.0.0.1'] }));
    await popup.close();

    const textarea = page.locator('#textarea');
    await textarea.pressSequentially('Site  ');
    await expect(textarea).toHaveValue('Site  ');
    await expect(page.frameLocator('#frame').locator('#in-frame')).toBeVisible();
    await page.frameLocator('#frame').locator('#in-frame').pressSequentially('Frame  ');
    await expect(page.frameLocator('#frame').locator('#in-frame')).toHaveValue('Frame  ');
});
