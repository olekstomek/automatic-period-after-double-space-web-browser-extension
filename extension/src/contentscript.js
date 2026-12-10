/*
 * Content script: turns a double space typed after a word into ". ".
 *
 * Works in <input type="text|search">, <textarea> and contenteditable editors.
 * Uses document.execCommand('insertText') where possible, so that:
 *  - the browser's undo stack (Ctrl+Z) keeps working,
 *  - frameworks such as React/Vue receive a regular "input" event.
 * Backspace pressed right after an automatic ". " restores the two spaces.
 */
(function (root) {
    'use strict';

    const isNode = typeof module !== 'undefined' && module.exports;
    const core = isNode ? require('./core.js') : root.DoubleSpacePeriod;

    // Code editors and fields that opted out: never touch them.
    const EXCLUDED_SELECTOR = [
        '.CodeMirror',
        '.cm-editor',
        '.monaco-editor',
        '.ace_editor',
        '[data-double-space-period="off"]'
    ].join(', ');

    // Keys that do not mean "the user moved on". Android virtual keyboards report
    // every key, Backspace included, as "Unidentified"; the input/beforeinput
    // checks below still guard the revert there.
    const NEUTRAL_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Unidentified']);

    // Inline (phrasing) elements a word may end in, e.g. "<b>word</b>  ".
    // Block elements and <br> end the search: two spaces at the start of a
    // line never become a period.
    const INLINE_TAGS = new Set(['A', 'ABBR', 'B', 'BDI', 'BDO', 'CITE', 'CODE', 'DATA', 'DEL', 'DFN', 'EM',
        'FONT', 'I', 'INS', 'KBD', 'MARK', 'Q', 'S', 'SAMP', 'SMALL', 'SPAN', 'STRIKE', 'STRONG', 'SUB', 'SUP',
        'TIME', 'U', 'VAR']);

    /**
     * Attach the behaviour to a window.
     *
     * @param {Window} win
     * @param {{settings?: object, storage?: object}} [options]
     *        settings: initial settings (tests);
     *        storage: chrome.storage-like API to load and watch settings.
     * @returns {{updateSettings: function(object): void, uninstall: function(): void}}
     */
    function install(win, options) {
        options = options || {};
        const doc = win.document;
        const hosts = getHosts(win);
        let settings = Object.assign({}, core.DEFAULT_SETTINGS, options.settings);
        let applying = false;   // true while we modify the text ourselves
        let last = null;        // the last automatic replacement, for Backspace revert

        function isActive() {
            return !core.isDisabledFor(settings, hosts);
        }

        function onInput(event) {
            if (applying) {
                return;
            }
            last = null;
            if (!isActive() || event.isComposing || event.inputType !== 'insertText' || event.data !== ' ') {
                return;
            }
            const target = getTarget(event);
            if (!target || isExcluded(target)) {
                return;
            }
            if (core.isSupportedTextField(target)) {
                handleTextField(target);
            } else if (isContentEditable(target)) {
                handleContentEditable(target);
            }
        }

        function handleTextField(el) {
            const caret = el.selectionStart;
            if (caret === null || caret !== el.selectionEnd) {
                return;
            }
            const replacement = core.findReplacement(el.value, caret);
            if (!replacement) {
                return;
            }
            replaceInTextField(el, replacement);
            last = { target: el, node: null, end: el.selectionEnd };
        }

        function handleContentEditable(target) {
            const selection = getSelectionFor(target);
            if (!selection || !selection.isCollapsed || selection.rangeCount === 0) {
                return;
            }
            const node = selection.anchorNode;
            const offset = selection.anchorOffset;
            if (!node || node.nodeType !== 3 /* TEXT_NODE */) {
                return;
            }
            // The word may end in another inline element ("<b>word</b>  "),
            // so look at the last few characters across inline boundaries.
            const chars = charsBefore(target, node, offset, 4);
            const before = chars.map(function (c) { return c.node.data[c.offset]; }).join('');
            const replacement = core.findReplacement(before, before.length);
            if (!replacement) {
                return;
            }
            const start = chars[replacement.start];
            replaceInContentEditable(target, selection,
                { startNode: start.node, startOffset: start.offset, endNode: node, endOffset: offset },
                replacement.text);
            const after = getSelectionFor(target);
            last = { target: target, node: after.anchorNode, end: after.anchorOffset };
        }

        function onBeforeInput(event) {
            if (applying || event.inputType !== 'deleteContentBackward' || !last) {
                return;
            }
            const previous = last;
            last = null;
            const target = getTarget(event);
            if (target !== previous.target || !isActive()) {
                return;
            }
            const revert = { start: previous.end - 2, end: previous.end, text: '  ' };
            if (previous.node === null) {
                if (target.selectionStart === previous.end && target.selectionEnd === previous.end &&
                    core.canRevert(target.value, previous.end)) {
                    event.preventDefault();
                    replaceInTextField(target, revert);
                }
                return;
            }
            const selection = getSelectionFor(target);
            if (!selection || !selection.isCollapsed || selection.anchorNode !== previous.node ||
                selection.anchorOffset !== previous.end || !previous.node.isConnected) {
                return;
            }
            // ". " may span two text nodes ("<b>Bold.</b>&nbsp;"), so read the
            // two characters across inline boundaries.
            const chars = charsBefore(target, previous.node, previous.end, 2);
            const before = chars.map(function (c) { return c.node.data[c.offset]; }).join('');
            if (chars.length === 2 && core.canRevert(before, 2)) {
                event.preventDefault();
                replaceInContentEditable(target, selection, {
                    startNode: chars[0].node, startOffset: chars[0].offset,
                    endNode: previous.node, endOffset: previous.end
                }, revert.text);
            }
        }

        function onKeyDown(event) {
            // Any other key (arrows, letters, Enter...) means the user moved on.
            if (event.key !== 'Backspace' && !NEUTRAL_KEYS.has(event.key)) {
                last = null;
            }
        }

        function onPointerDown() {
            last = null;
        }

        function replaceInTextField(el, replacement) {
            applying = true;
            try {
                el.setSelectionRange(replacement.start, replacement.end);
                const inserted = execInsertText(doc, replacement.text) &&
                    el.value.slice(replacement.start, replacement.start + replacement.text.length) === replacement.text;
                if (!inserted) {
                    el.setRangeText(replacement.text, replacement.start, replacement.end, 'end');
                    dispatchInput(win, el, replacement.text);
                }
            } finally {
                applying = false;
            }
        }

        function replaceInContentEditable(target, selection, where, text) {
            applying = true;
            try {
                const range = doc.createRange();
                range.setStart(where.startNode, where.startOffset);
                range.setEnd(where.endNode, where.endOffset);
                const expected = range.toString();
                selection.removeAllRanges();
                selection.addRange(range);
                // Chromium: when insertText replaces a selection that starts at
                // the beginning of a text node right after an inline element
                // ("<b>Bold</b>|  ") with text that ends in a plain space, the
                // text goes into that element, and so does everything typed
                // next. The same happens when the selection starts inside the
                // element ("<b>Bold </b> |", space typed before Ctrl+B off).
                // At such a boundary only the first character changes ("  " to
                // ". " and back: the second space stays where it is), so replace
                // just that one (a space as a no-break space, as Chromium stores
                // it) and put the caret back after the second space. One
                // insertText call: one undo step in every browser.
                if (atBoundary(where, expected, text)) {
                    const first = doc.createRange();
                    first.setStart(where.startNode, where.startOffset);
                    first.setEnd(where.startNode, where.startOffset + 1);
                    selection.removeAllRanges();
                    selection.addRange(first);
                    const head = text[0] === ' ' ? '\u00a0' : text[0];
                    if (!execInsertText(doc, head)) {
                        if (!where.startNode.isConnected || first.toString() !== expected[0]) {
                            return;
                        }
                        where.startNode.replaceData(where.startOffset, 1, head);
                        dispatchInput(win, target, head);
                    }
                    caretAfterSpace(selection, where);
                    return;
                }
                if (!execInsertText(doc, text)) {
                    // execCommand unavailable or cancelled (e.g. by an editor's
                    // beforeinput handler). Edit the DOM ourselves, but only if
                    // the editor did not already change that text.
                    if (!where.startNode.isConnected || range.toString() !== expected) {
                        return;
                    }
                    range.deleteContents();
                    where.startNode.insertData(where.startOffset, text);
                    const caret = doc.createRange();
                    caret.setStart(where.startNode, where.startOffset + text.length);
                    caret.collapse(true);
                    selection.removeAllRanges();
                    selection.addRange(caret);
                    dispatchInput(win, target, text);
                }
            } finally {
                applying = false;
            }
        }

        function getSelectionFor(target) {
            const rootNode = target.getRootNode ? target.getRootNode() : doc;
            if (rootNode !== doc && typeof rootNode.getSelection === 'function') {
                return rootNode.getSelection(); // Chromium: selection inside a shadow root
            }
            return win.getSelection();
        }

        function onStorageChanged(changes, area) {
            if (area !== 'sync') {
                return;
            }
            const update = {};
            Object.keys(changes).forEach(function (key) {
                update[key] = changes[key].newValue;
            });
            updateSettings(update);
        }

        function updateSettings(update) {
            settings = Object.assign({}, settings, update);
            last = null;
        }

        if (options.storage && options.storage.sync) {
            try {
                options.storage.sync.get(Object.assign({}, core.DEFAULT_SETTINGS), function (stored) {
                    if (stored) {
                        updateSettings(stored);
                    }
                });
                options.storage.onChanged.addListener(onStorageChanged);
            } catch (e) {
                // Storage unavailable (e.g. extension reloaded): keep defaults.
            }
        }

        win.addEventListener('input', onInput, true);
        win.addEventListener('beforeinput', onBeforeInput, true);
        win.addEventListener('keydown', onKeyDown, true);
        win.addEventListener('pointerdown', onPointerDown, true);

        return {
            updateSettings: updateSettings,
            uninstall: function () {
                win.removeEventListener('input', onInput, true);
                win.removeEventListener('beforeinput', onBeforeInput, true);
                win.removeEventListener('keydown', onKeyDown, true);
                win.removeEventListener('pointerdown', onPointerDown, true);
                if (options.storage && options.storage.onChanged) {
                    try {
                        options.storage.onChanged.removeListener(onStorageChanged);
                    } catch (e) {
                        // ignore
                    }
                }
            }
        };
    }

    /** The real element that received the input, also inside open shadow roots. */
    function getTarget(event) {
        const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
        const target = path.length > 0 ? path[0] : event.target;
        return target && target.nodeType === 1 /* ELEMENT_NODE */ ? target : null;
    }

    function isExcluded(el) {
        return typeof el.closest === 'function' && el.closest(EXCLUDED_SELECTOR) !== null;
    }

    function isContentEditable(el) {
        if (typeof el.isContentEditable === 'boolean') {
            return el.isContentEditable;
        }
        // Fallback for environments without isContentEditable (e.g. jsdom).
        const host = el.closest('[contenteditable]');
        return host !== null && host.getAttribute('contenteditable') !== 'false';
    }

    function isInline(node) {
        return node.nodeType === 1 && INLINE_TAGS.has(String(node.tagName).toUpperCase());
    }

    /** The text node before `node` in the same line of `host`, crossing inline elements only. */
    function previousTextNode(node, host) {
        let current = node;
        for (;;) {
            while (!current.previousSibling) {
                current = current.parentNode;
                if (!current || current === host || !isInline(current)) {
                    return null;
                }
            }
            current = current.previousSibling;
            while (isInline(current) && current.lastChild) {
                current = current.lastChild;
            }
            if (current.nodeType === 3 /* TEXT_NODE */) {
                return current;
            }
            if (current.nodeType === 1 && !isInline(current)) {
                return null; // <br>, <div>, <img>...
            }
            // Empty inline element or comment: keep looking.
        }
    }

    /**
     * The last `count` characters before (node, offset), as {node, offset}
     * positions in document order, possibly spread over several text nodes.
     */
    function charsBefore(host, node, offset, count) {
        const chars = [];
        let current = node;
        let end = offset;
        while (current && chars.length < count) {
            for (let i = end - 1; i >= 0 && chars.length < count; i--) {
                chars.unshift({ node: current, offset: i });
            }
            current = previousTextNode(current, host);
            end = current ? current.data.length : 0;
        }
        return chars;
    }

    /**
     * Does replacing `where` (currently `expected`) with `text` cross an inline
     * element boundary where Chromium would move the text into that element?
     * Only for the two-character swaps "  " <-> ". ", whose second character
     * (a space) does not change.
     */
    function atBoundary(where, expected, text) {
        return text.length === 2 && expected.length === 2 && text[1] === ' ' &&
            /[ \u00a0]/.test(expected[1]) &&
            (where.startOffset === 0 || where.startNode !== where.endNode);
    }

    /** Collapse the selection right after the unchanged second space of `where`. */
    function caretAfterSpace(selection, where) {
        const node = where.endNode;
        if (node.isConnected && /[ \u00a0]/.test(node.data[where.endOffset - 1] || '')) {
            selection.collapse(node, where.endOffset);
            return;
        }
        // The editor rebuilt the text node: step over the space after the caret.
        const caret = selection.anchorNode;
        const offset = selection.anchorOffset;
        if (caret && caret.nodeType === 3 /* TEXT_NODE */ && /[ \u00a0]/.test(caret.data[offset] || '')) {
            selection.collapse(caret, offset + 1);
        }
    }

    function execInsertText(doc, text) {
        if (typeof doc.execCommand !== 'function') {
            return false;
        }
        try {
            return doc.execCommand('insertText', false, text) === true;
        } catch (e) {
            return false;
        }
    }

    function dispatchInput(win, el, data) {
        let event;
        try {
            event = new win.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: data });
        } catch (e) {
            event = new win.Event('input', { bubbles: true, composed: true });
        }
        el.dispatchEvent(event);
    }

    /** The page host and, inside frames, the top-level page host (for per-site disabling). */
    function getHosts(win) {
        const hosts = [win.location.hostname];
        try {
            if (win.top && win.top !== win) {
                hosts.push(win.top.location.hostname);
            }
        } catch (e) {
            // Cross-origin top frame: fall back to ancestorOrigins (Chromium).
            const ancestors = win.location.ancestorOrigins;
            if (ancestors && ancestors.length > 0) {
                try {
                    hosts.push(new URL(ancestors[ancestors.length - 1]).hostname);
                } catch (ignored) {
                    // ignore malformed origin
                }
            }
        }
        return hosts.filter(Boolean);
    }

    if (isNode) {
        module.exports = { install: install, getHosts: getHosts };
    } else if (!root.__doubleSpacePeriodInstalled) {
        root.__doubleSpacePeriodInstalled = true;
        // chrome.* with callbacks works in Chromium and in Firefox.
        install(root, { storage: root.chrome && root.chrome.storage });
    }
}(typeof globalThis !== 'undefined' ? globalThis : this));
