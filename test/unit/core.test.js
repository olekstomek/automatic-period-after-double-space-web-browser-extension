'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../extension/src/core.js');

/** Simulate typing: text with "|" marking the caret right after the second space. */
function typed(textWithCaret) {
    const caret = textWithCaret.indexOf('|');
    const text = textWithCaret.replace('|', '');
    const replacement = core.findReplacement(text, caret);
    return replacement ? core.applyReplacement(text, replacement) : null;
}

describe('findReplacement', () => {
    test('turns a double space after a word into ". "', () => {
        assert.equal(typed('Hello  |'), 'Hello. ');
    });

    test('returns the range of the two spaces', () => {
        assert.deepEqual(core.findReplacement('Hello  ', 7), { start: 5, end: 7, text: '. ' });
    });

    test('works in the middle of text and leaves the rest untouched', () => {
        assert.equal(typed('First  |second  third'), 'First. second  third');
    });

    test('only looks at the caret, not at earlier double spaces (regression)', () => {
        // The old implementation replaced the FIRST "  " in the whole field.
        assert.equal(typed('code:    x = 1;  |'), null);
        assert.equal(typed('Indented:    text  |'), 'Indented:    text. ');
    });

    test('works after digits and Unicode letters', () => {
        assert.equal(typed('Mam 3  |'), 'Mam 3. ');
        assert.equal(typed('Zażółć gęślą jaźń  |'), 'Zażółć gęślą jaźń. ');
        assert.equal(typed('Straße  |'), 'Straße. ');
        assert.equal(typed('Привет  |'), 'Привет. ');
        assert.equal(typed('Math 𝐀  |'), 'Math 𝐀. '); // letter outside the BMP (surrogate pair)
    });

    test('works after closing brackets and quotes', () => {
        assert.equal(typed('(see above)  |'), '(see above). ');
        assert.equal(typed('He said "yes"  |'), 'He said "yes". ');
        assert.equal(typed('Powiedział „tak”  |'), 'Powiedział „tak”. ');
    });

    test('accepts non-breaking spaces produced by contenteditable', () => {
        assert.equal(typed('Hello  |'), 'Hello. ');
        assert.equal(typed('Hello  |'), 'Hello. ');
    });

    test('does not add a period after punctuation', () => {
        for (const text of ['End.  |', 'Really?  |', 'Wow!  |', 'List:  |', 'a,  |', 'Wait...  |']) {
            assert.equal(typed(text), null, text);
        }
    });

    test('does not touch indentation, blank lines or triple spaces', () => {
        assert.equal(typed('  |'), null);
        assert.equal(typed('line\n  |'), null);
        assert.equal(typed('word   |'), null);
        assert.equal(typed('word\t  |'), null);
    });

    test('does not add a period after emoji', () => {
        assert.equal(typed('Nice 👍  |'), null);
    });

    test('requires two spaces right before the caret', () => {
        assert.equal(typed('Hello |'), null);
        assert.equal(typed('Hello  |x'), 'Hello. x');
        assert.equal(typed('Hel|lo  '), null);
    });

    test('rejects invalid input', () => {
        assert.equal(core.findReplacement(undefined, 3), null);
        assert.equal(core.findReplacement('Hello  ', null), null);
        assert.equal(core.findReplacement('Hello  ', 99), null);
        assert.equal(core.findReplacement('', 0), null);
    });
});

describe('canRevert', () => {
    test('is true right after ". "', () => {
        assert.equal(core.canRevert('Hello. ', 7), true);
        assert.equal(core.canRevert('Hello. ', 7), true);
    });

    test('is false elsewhere', () => {
        assert.equal(core.canRevert('Hello  ', 7), false);
        assert.equal(core.canRevert('Hello. x', 8), false);
        assert.equal(core.canRevert('', 0), false);
    });
});

describe('isSupportedTextField', () => {
    test('accepts textarea and text-like inputs', () => {
        assert.equal(core.isSupportedTextField({ tagName: 'TEXTAREA' }), true);
        assert.equal(core.isSupportedTextField({ tagName: 'INPUT', type: 'text' }), true);
        assert.equal(core.isSupportedTextField({ tagName: 'INPUT', type: 'search' }), true);
        assert.equal(core.isSupportedTextField({ tagName: 'input' }), true);
    });

    test('rejects password and other non-prose inputs', () => {
        for (const type of ['password', 'email', 'url', 'number', 'tel', 'date', 'checkbox']) {
            assert.equal(core.isSupportedTextField({ tagName: 'INPUT', type }), false, type);
        }
    });

    test('rejects read-only, disabled and other elements', () => {
        assert.equal(core.isSupportedTextField({ tagName: 'TEXTAREA', readOnly: true }), false);
        assert.equal(core.isSupportedTextField({ tagName: 'INPUT', type: 'text', disabled: true }), false);
        assert.equal(core.isSupportedTextField({ tagName: 'DIV' }), false);
        assert.equal(core.isSupportedTextField(null), false);
    });
});

describe('isDisabledFor', () => {
    test('is enabled by default', () => {
        assert.equal(core.isDisabledFor(core.DEFAULT_SETTINGS, ['example.com']), false);
        assert.equal(core.isDisabledFor(undefined, ['example.com']), false);
    });

    test('global switch disables everywhere', () => {
        assert.equal(core.isDisabledFor({ enabled: false, disabledHosts: [] }, ['example.com']), true);
    });

    test('per-site switch matches host, ignoring case and www.', () => {
        const settings = { enabled: true, disabledHosts: ['github.com'] };
        assert.equal(core.isDisabledFor(settings, ['github.com']), true);
        assert.equal(core.isDisabledFor(settings, ['WWW.GitHub.com']), true);
        assert.equal(core.isDisabledFor(settings, ['gist.github.com']), false);
        assert.equal(core.isDisabledFor(settings, ['frame.example', 'github.com']), true);
    });
});

describe('Google Docs mode: trackTypedKey / shouldReplaceTyped', () => {
    /** Feed keys to the tracker; return the buffer and whether the last key triggers. */
    function type(keys) {
        let buffer = '';
        let triggered = false;
        for (const k of keys) {
            const event = typeof k === 'string' ? { key: k } : k;
            triggered = core.shouldReplaceTyped(buffer, event);
            buffer = triggered ? core.REPLACEMENT : core.trackTypedKey(buffer, event);
        }
        return { buffer, triggered };
    }

    test('word + two spaces triggers', () => {
        assert.equal(type(['H', 'i', ' ', ' ']).triggered, true);
        assert.equal(type(['ą', ' ', ' ']).triggered, true);
        assert.equal(type(['x', ')', ' ', ' ']).triggered, true);
    });

    test('one space, punctuation or triple space does not trigger', () => {
        assert.equal(type(['H', 'i', ' ']).triggered, false);
        assert.equal(type(['.', ' ', ' ']).triggered, false);
        assert.equal(type(['a', ' ', ' ', ' ']).triggered, false);
    });

    test('the buffer keeps only the last 4 characters', () => {
        assert.equal(type(['a', 'b', 'c', 'd', 'e', 'f']).buffer, 'cdef');
    });

    test('navigation, Enter and shortcuts forget the context', () => {
        assert.equal(type(['a', ' ', 'ArrowLeft', ' ']).triggered, false);
        assert.equal(type(['a', 'Enter', ' ', ' ']).triggered, false);
        assert.equal(type(['a', ' ', { key: 'v', ctrlKey: true }, ' ']).triggered, false);
        assert.equal(type(['a', ' ', { key: 'z', metaKey: true }, ' ']).triggered, false);
    });

    test('Shift and AltGr (Ctrl+Alt) still count as typing', () => {
        assert.equal(type(['Shift', 'A', ' ', ' ']).triggered, true);
        assert.equal(type([{ key: 'ą', ctrlKey: true, altKey: true }, ' ', ' ']).triggered, true);
    });

    test('Backspace removes the last remembered character', () => {
        assert.equal(type(['a', ' ', 'x', 'Backspace', ' ']).triggered, true);
        assert.equal(type(['a', '.', 'Backspace', 'Backspace', ' ', ' ']).triggered, false);
    });

    test('Ctrl/Alt/Cmd+Backspace (delete a word) forget the context', () => {
        assert.equal(type(['a', ' ', 'x', { key: 'Backspace', ctrlKey: true }, ' ']).triggered, false);
        assert.equal(type(['a', ' ', 'x', { key: 'Backspace', altKey: true }, ' ']).triggered, false);
        assert.equal(type(['a', ' ', 'x', { key: 'Backspace', metaKey: true }, ' ']).triggered, false);
    });

    test('space with a modifier never triggers', () => {
        assert.equal(type(['a', ' ', { key: ' ', ctrlKey: true }]).triggered, false);
    });
});
