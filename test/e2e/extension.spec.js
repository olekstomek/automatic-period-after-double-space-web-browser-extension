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
