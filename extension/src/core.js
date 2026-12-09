/*
 * Pure logic of the extension: no DOM, no browser APIs.
 * Loaded as a classic content script (exposes globalThis.DoubleSpacePeriod)
 * and as a CommonJS module in Node tests.
 */
(function (root) {
    'use strict';

    const REPLACEMENT = '. ';

    // A "space" typed by the user. Contenteditable editors often store one of
    // two consecutive spaces as a non-breaking space (U+00A0).
    const SPACE = /[  ]/;

    // The character before the two spaces must end a word: a letter, a digit
    // (Unicode-aware, so "ą", "ß", "я" count too) or a closing bracket/quote.
    // This keeps "Koniec.  " unchanged (no "Koniec.. ") and leaves indentation
    // and blank-line spaces alone.
    const WORD_END = /[\p{L}\p{N}\p{M})\]}"'”’»]$/u;

    /**
     * Decide whether the two characters right before the caret should become ". ".
     *
     * @param {string} text  full text of the field (or text node)
     * @param {number} caret caret position, right after the space that was just typed
     * @returns {{start: number, end: number, text: string} | null}
     *          the range [start, end) to replace and its replacement, or null
     */
    function findReplacement(text, caret) {
        if (typeof text !== 'string' || !Number.isInteger(caret)) {
            return null;
        }
        if (caret < 3 || caret > text.length) {
            return null;
        }
        if (!SPACE.test(text[caret - 1]) || !SPACE.test(text[caret - 2])) {
            return null;
        }
        // Only the last character before the spaces matters; 2 code units are enough
        // for a letter outside the BMP. Avoids copying the whole field on every space.
        if (!WORD_END.test(text.slice(Math.max(0, caret - 4), caret - 2))) {
            return null;
        }
        return { start: caret - 2, end: caret, text: REPLACEMENT };
    }

    /** Apply a replacement returned by findReplacement (handy in tests and fallbacks). */
    function applyReplacement(text, replacement) {
        return text.slice(0, replacement.start) + replacement.text + text.slice(replacement.end);
    }

    /**
     * Is the caret right after an automatic ". " that can be reverted to two spaces?
     * Used to make Backspace right after the replacement restore "  ".
     */
    function canRevert(text, caret) {
        return typeof text === 'string' && Number.isInteger(caret) && caret >= 2 &&
            caret <= text.length && text[caret - 2] === '.' && SPACE.test(text[caret - 1]);
    }

    const SUPPORTED_INPUT_TYPES = new Set(['text', 'search']);

    /**
     * Should the extension touch this <input>/<textarea>?
     * Only plain text fields: never password, email, url, number, etc.
     *
     * @param {{tagName: string, type?: string, readOnly?: boolean, disabled?: boolean}} el
     */
    function isSupportedTextField(el) {
        if (!el || el.readOnly || el.disabled) {
            return false;
        }
        const tag = String(el.tagName).toUpperCase();
        if (tag === 'TEXTAREA') {
            return true;
        }
        if (tag === 'INPUT') {
            return SUPPORTED_INPUT_TYPES.has(String(el.type || 'text').toLowerCase());
        }
        return false;
    }

    /**
     * Is the extension disabled for one of the given hosts?
     *
     * @param {{enabled?: boolean, disabledHosts?: string[]}} settings
     * @param {string[]} hosts the page host and, for frames, the top-level host
     */
    function isDisabledFor(settings, hosts) {
        if (!settings) {
            return false;
        }
        if (settings.enabled === false) {
            return true;
        }
        const disabled = new Set((settings.disabledHosts || []).map(normalizeHost));
        return hosts.some(function (host) {
            return host && disabled.has(normalizeHost(host));
        });
    }

    function normalizeHost(host) {
        return String(host).trim().toLowerCase().replace(/^www\./, '');
    }

    const api = {
        REPLACEMENT: REPLACEMENT,
        findReplacement: findReplacement,
        applyReplacement: applyReplacement,
        canRevert: canRevert,
        isSupportedTextField: isSupportedTextField,
        isDisabledFor: isDisabledFor,
        normalizeHost: normalizeHost,
        DEFAULT_SETTINGS: Object.freeze({ enabled: true, disabledHosts: [] })
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    } else {
        root.DoubleSpacePeriod = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this));
