'use strict';

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { install } = require('../../extension/src/contentscript.js');

let dom;
let win;
let doc;
let extension;

function setup(html, options) {
    dom = new JSDOM(`<!DOCTYPE html><body>${html}</body>`, { url: 'https://example.com/page' });
    win = dom.window;
    doc = win.document;
    extension = install(win, options);
}

beforeEach(() => setup(''));
afterEach(() => {
    extension.uninstall();
    dom.window.close();
});

/** Type text into an input/textarea the way a browser would: insert + "input" event. */
function typeInto(el, text) {
    el.focus();
    for (const ch of text) {
        const start = el.selectionStart;
        el.setRangeText(ch, start, el.selectionEnd, 'end');
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: ch }));
    }
}

/** Press Backspace: fire a cancelable beforeinput, delete only if not prevented. */
function backspace(el) {
    const event = new win.InputEvent('beforeinput', { bubbles: true, composed: true, cancelable: true, inputType: 'deleteContentBackward' });
    el.dispatchEvent(event);
    if (!event.defaultPrevented) {
        const caret = el.selectionStart;
        el.setRangeText('', caret - 1, caret, 'end');
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    }
}

/** Type into a contenteditable element: insert into the text node at the caret. */
function typeIntoEditable(el, text) {
    for (const ch of text) {
        const selection = win.getSelection();
        const node = selection.anchorNode.nodeType === 3 ? selection.anchorNode : el.firstChild;
        const offset = selection.anchorNode.nodeType === 3 ? selection.anchorOffset : node.data.length;
        node.insertData(offset, ch);
        const range = doc.createRange();
        range.setStart(node, offset + 1);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: ch }));
    }
}

function placeCaretAtEnd(el) {
    const range = doc.createRange();
    range.setStart(el.firstChild, el.firstChild.data.length);
    range.collapse(true);
    win.getSelection().removeAllRanges();
    win.getSelection().addRange(range);
}

describe('text fields', () => {
    test('textarea: double space after a word becomes ". "', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  world');
        assert.equal(el.value, 'Hello. world');
        assert.equal(el.selectionStart, 'Hello. world'.length);
    });

    test('input type=text and type=search are supported', () => {
        setup('<input type="text"><input type="search">');
        for (const el of doc.querySelectorAll('input')) {
            typeInto(el, 'One  two');
            assert.equal(el.value, 'One. two');
        }
    });

    test('caret in the middle of text: only the spaces at the caret change', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        el.value = 'code:    x;\nFirst second';
        el.setSelectionRange(17, 17); // right after "First"
        typeInto(el, '  ');
        assert.equal(el.value, 'code:    x;\nFirst.  second');
        assert.equal(el.selectionStart, 19);
    });

    test('existing double spaces elsewhere are never touched (regression)', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        el.value = '    indented code';
        el.setSelectionRange(el.value.length, el.value.length);
        typeInto(el, 'x');
        assert.equal(el.value, '    indented codex');
    });

    test('password, email and number inputs are ignored', () => {
        setup('<input type="password"><input type="email"><input type="tel">');
        for (const el of doc.querySelectorAll('input')) {
            // email/number fields have no selection API, so set the value directly.
            el.value = 'secret  ';
            const before = el.value;
            assert.doesNotThrow(() => el.dispatchEvent(
                new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' })));
            assert.equal(el.value, before, el.type);
        }
    });

    test('read-only fields and code editors are ignored', () => {
        setup('<div class="cm-editor"><textarea id="code"></textarea></div><textarea id="off" data-double-space-period="off"></textarea>');
        for (const el of doc.querySelectorAll('textarea')) {
            typeInto(el, 'Hello  ');
            assert.equal(el.value, 'Hello  ', el.id);
        }
    });

    test('no period after punctuation or at line start', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'End.  \n  ');
        assert.equal(el.value, 'End.  \n  ');
    });

    test('IME composition is ignored', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        el.value = 'Hello  ';
        el.setSelectionRange(7, 7);
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ', isComposing: true }));
        assert.equal(el.value, 'Hello  ');
    });

    test('dispatches an "input" event so frameworks (React, Vue) see the change', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        const seen = [];
        el.addEventListener('input', (e) => seen.push([e.inputType, el.value]));
        typeInto(el, 'Hi  ');
        assert.deepEqual(seen.filter(([type]) => type === 'insertReplacementText'), [['insertReplacementText', 'Hi. ']]);
    });

    test('prefers document.execCommand("insertText") to keep the undo stack', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        const calls = [];
        doc.execCommand = (command, ui, value) => {
            calls.push([command, value]);
            el.setRangeText(value, el.selectionStart, el.selectionEnd, 'end');
            return true;
        };
        typeInto(el, 'Hi  ');
        assert.deepEqual(calls, [['insertText', '. ']]);
        assert.equal(el.value, 'Hi. ');
    });

    test('falls back when execCommand reports success but changes nothing', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        doc.execCommand = () => true;
        typeInto(el, 'Hi  ');
        assert.equal(el.value, 'Hi. ');
    });
});

describe('Backspace right after the replacement', () => {
    test('restores the two spaces', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  ');
        assert.equal(el.value, 'Hello. ');
        backspace(el);
        assert.equal(el.value, 'Hello  ');
        backspace(el);
        assert.equal(el.value, 'Hello ');
    });

    test('works normally once the user typed something else', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  x');
        backspace(el);
        backspace(el);
        assert.equal(el.value, 'Hello.');
    });

    test('Android keyboards ("Unidentified" key) can still revert', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  ');
        el.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'Unidentified' }));
        backspace(el);
        assert.equal(el.value, 'Hello  ');
    });

    test('works normally after a key that moves the caret', () => {
        setup('<textarea></textarea>');
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  ');
        el.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
        backspace(el);
        assert.equal(el.value, 'Hello.');
    });
});

describe('contenteditable', () => {
    test('double space becomes ". " in a contenteditable element', () => {
        setup('<div contenteditable="true">Hello</div>');
        const el = doc.querySelector('div');
        placeCaretAtEnd(el);
        typeIntoEditable(el, '  world');
        assert.equal(el.textContent, 'Hello. world');
    });

    test('handles the non-breaking space that editors insert', () => {
        setup('<div contenteditable="true">Hello</div>');
        const el = doc.querySelector('div');
        placeCaretAtEnd(el);
        typeIntoEditable(el, ' ');
        el.firstChild.insertData(el.firstChild.length, ' ');
        placeCaretAtEnd(el);
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
        assert.equal(el.textContent, 'Hello. ');
    });

    test('does not throw on keys typed outside editable elements (regression)', () => {
        setup('<p>Just text</p>');
        assert.doesNotThrow(() => {
            doc.body.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
        });
    });

    /** Put the caret at (node, offset), type one space there and fire "input". */
    function typeSpaceAt(el, node, offset) {
        node.insertData(offset, ' ');
        const range = doc.createRange();
        range.setStart(node, offset + 1);
        range.collapse(true);
        win.getSelection().removeAllRanges();
        win.getSelection().addRange(range);
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
    }

    test('word ending in a formatted or linked element (<b>, <a>) still gets a period', () => {
        const cases = {
            '<b>Bold</b>\u00a0': 'Bold. ',
            '<a href="#">link</a>\u00a0': 'link. ',
            '<span><i>deep</i></span><span></span>\u00a0': 'deep. '
        };
        for (const [html, expected] of Object.entries(cases)) {
            setup(`<div contenteditable="true">${html}</div>`);
            const el = doc.querySelector('div');
            const text = el.lastChild;
            typeSpaceAt(el, text, 1);
            assert.equal(el.textContent, expected, html);
            assert.match(el.lastChild.data, /^\. $/, html);
        }
    });

    test('two spaces split over two elements are both replaced', () => {
        setup('<div contenteditable="true"><b>Bold\u00a0</b></div>');
        const el = doc.querySelector('div');
        el.appendChild(doc.createTextNode(''));
        typeSpaceAt(el, el.lastChild, 0);
        assert.equal(el.textContent, 'Bold. ');
    });

    test('no period across a line break or a block boundary', () => {
        for (const html of ['Hello<br>\u00a0', 'Hello<div>\u00a0</div>', '<p>Hello</p><p>\u00a0</p>']) {
            setup(`<div contenteditable="true">${html}</div>`);
            const el = doc.querySelector('div');
            const before = el.textContent;
            const walker = doc.createTreeWalker(el, 4 /* SHOW_TEXT */);
            let text = null;
            while (walker.nextNode()) {
                text = walker.currentNode;
            }
            typeSpaceAt(el, text, 1);
            assert.equal(el.textContent, before + ' ', html);
        }
    });

    test('fallback does not edit text that an editor already changed', () => {
        setup('<div contenteditable="true">Hello\u00a0</div>');
        const el = doc.querySelector('div');
        // An editor that cancels execCommand and rewrites the text itself.
        doc.execCommand = () => {
            el.firstChild.data = 'Hello. ';
            return false;
        };
        typeSpaceAt(el, el.firstChild, 6);
        assert.equal(el.textContent, 'Hello. ');
    });

    test('Backspace right after the period restores the spaces', () => {
        setup('<div contenteditable="true"><b>Bold</b>\u00a0</div>');
        const el = doc.querySelector('div');
        typeSpaceAt(el, el.lastChild, 1);
        const event = new win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' });
        el.dispatchEvent(event);
        assert.equal(event.defaultPrevented, true);
        assert.equal(el.textContent, 'Bold\u00a0 ');
    });

    // A fake execCommand('insertText') that edits the selection like a browser.
    function recordingExecCommand(calls) {
        return (command, ui, value) => {
            calls.push(value);
            const selection = win.getSelection();
            const range = selection.getRangeAt(0);
            range.deleteContents();
            const node = range.startContainer;
            node.insertData(range.startOffset, value);
            selection.collapse(node, range.startOffset + value.length);
            return true;
        };
    }

    function backspace(el) {
        const event = new win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' });
        el.dispatchEvent(event);
        return event;
    }

    test('after an inline element only the first space is replaced (Chromium puts ". " inside a preceding <b>)', () => {
        setup('<div contenteditable="true"><b>Bold</b>\u00a0</div>');
        const el = doc.querySelector('div');
        const calls = [];
        doc.execCommand = recordingExecCommand(calls);
        typeSpaceAt(el, el.lastChild, 1);
        assert.deepEqual(calls, ['.']); // one insertText call: one undo step
        assert.equal(el.innerHTML, '<b>Bold</b>. ');
        assert.equal(win.getSelection().anchorNode, el.lastChild);
        assert.equal(win.getSelection().anchorOffset, 2); // after the second space

        // Backspace revert: the period becomes a no-break space, the space stays.
        assert.equal(backspace(el).defaultPrevented, true);
        assert.deepEqual(calls, ['.', '\u00a0']);
        assert.equal(el.innerHTML, '<b>Bold</b>&nbsp; ');
        assert.equal(win.getSelection().anchorOffset, 2);
    });

    test('first space inside <b>, second after it: the second one stays outside', () => {
        // "Bold " typed in bold, Ctrl+B off, then the second space.
        setup('<div contenteditable="true"><b>Bold\u00a0</b></div>');
        const el = doc.querySelector('div');
        el.appendChild(doc.createTextNode(''));
        const calls = [];
        doc.execCommand = recordingExecCommand(calls);
        typeSpaceAt(el, el.lastChild, 0);
        assert.deepEqual(calls, ['.']);
        assert.equal(el.innerHTML, '<b>Bold.</b> ');
        assert.equal(win.getSelection().anchorNode, el.lastChild);
        assert.equal(win.getSelection().anchorOffset, 1);

        // Backspace finds ". " across the two text nodes.
        assert.equal(backspace(el).defaultPrevented, true);
        assert.equal(el.innerHTML, '<b>Bold&nbsp;</b> ');
        assert.equal(win.getSelection().anchorNode, el.lastChild);
    });

    test('inside one text node the replacement is a single insertText call', () => {
        setup('<div contenteditable="true">Hello\u00a0</div>');
        const el = doc.querySelector('div');
        const calls = [];
        doc.execCommand = (command, ui, value) => {
            calls.push(value);
            return false;
        };
        typeSpaceAt(el, el.firstChild, 6);
        assert.deepEqual(calls, ['. ']);
        assert.equal(el.textContent, 'Hello. ');
    });

    test('after an inline element, without execCommand the DOM is edited directly', () => {
        setup('<div contenteditable="true"><b>Bold</b>\u00a0</div>');
        const el = doc.querySelector('div');
        doc.execCommand = () => false;
        typeSpaceAt(el, el.lastChild, 1);
        assert.equal(el.innerHTML, '<b>Bold</b>. ');
        assert.equal(win.getSelection().anchorNode, el.lastChild);
        assert.equal(win.getSelection().anchorOffset, 2);
    });

    test('contenteditable="false" is ignored', () => {
        setup('<div contenteditable="false">Hello  </div>');
        const el = doc.querySelector('div');
        placeCaretAtEnd(el);
        el.dispatchEvent(new win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
        assert.equal(el.textContent, 'Hello  ');
    });
});

describe('shadow DOM', () => {
    test('works in a textarea inside an open shadow root', () => {
        setup('<div id="host"></div>');
        const shadow = doc.getElementById('host').attachShadow({ mode: 'open' });
        shadow.innerHTML = '<textarea></textarea>';
        const el = shadow.querySelector('textarea');
        typeInto(el, 'Shadow  ');
        assert.equal(el.value, 'Shadow. ');
    });
});

describe('settings', () => {
    test('global switch off disables the replacement', () => {
        setup('<textarea></textarea>', { settings: { enabled: false } });
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  ');
        assert.equal(el.value, 'Hello  ');
    });

    test('per-site switch disables the replacement on that host only', () => {
        setup('<textarea></textarea>', { settings: { disabledHosts: ['example.com'] } });
        const el = doc.querySelector('textarea');
        typeInto(el, 'Hello  ');
        assert.equal(el.value, 'Hello  ');
        extension.updateSettings({ disabledHosts: ['other.org'] });
        typeInto(el, 'x  ');
        assert.equal(el.value, 'Hello  x. ');
    });

    test('loads settings from storage and reacts to changes', () => {
        const listeners = [];
        const storage = {
            sync: { get: (defaults, callback) => callback({ ...defaults, enabled: false }) },
            onChanged: { addListener: (fn) => listeners.push(fn), removeListener: () => {} }
        };
        setup('<textarea></textarea>', { storage });
        const el = doc.querySelector('textarea');
        typeInto(el, 'Off  ');
        assert.equal(el.value, 'Off  ');
        listeners.forEach((fn) => fn({ enabled: { oldValue: false, newValue: true } }, 'sync'));
        typeInto(el, 'on  ');
        assert.equal(el.value, 'Off  on. ');
    });
});
