/*
 * EXPERIMENTAL: Google Docs mode (off by default, switched on in the popup).
 *
 * Google Docs does not use a normal text field. It draws the document on a
 * canvas and receives keys in a hidden iframe (.docs-texteventtarget-iframe)
 * whose content it clears after every key. The regular content script never
 * sees two spaces next to each other there, so this script:
 *  1. remembers the last few characters typed (from trusted keydown events),
 *  2. when a space follows "<word> ", swallows that second space and sends
 *     Docs a Backspace plus ". " as synthetic keyboard events.
 *
 * Docs is not a public API: this may stop working whenever Docs changes.
 */
(function (root) {
    'use strict';

    const isNode = typeof module !== 'undefined' && module.exports;
    const core = isNode ? require('./core.js') : root.DoubleSpacePeriod;

    const EVENT_TARGET_IFRAME = 'iframe.docs-texteventtarget-iframe';

    // Virtual key codes (keydown/keyup) of the characters in core.REPLACEMENT.
    const VIRTUAL_KEYS = {
        '.': { code: 'Period', keyCode: 190 },
        ' ': { code: 'Space', keyCode: 32 }
    };

    /**
     * @param {Window} win the top-level Google Docs window
     * @param {{settings?: object, storage?: object}} [options]
     * @returns {{updateSettings: function(object): void, uninstall: function(): void}}
     */
    function install(win, options) {
        options = options || {};
        const doc = win.document;
        let settings = Object.assign({}, core.DEFAULT_SETTINGS, options.settings);
        let buffer = '';
        let composing = false;
        const attached = [];   // [{frameWin, remove}]
        const watchedFrames = new WeakSet();

        function isActive() {
            return settings.googleDocs === true && !core.isDisabledFor(settings, [win.location.hostname]);
        }

        function onKeyDown(event) {
            if (!event.isTrusted) {
                return; // our own synthetic events, or another extension's
            }
            if (!isActive() || composing || event.isComposing || event.key === 'Process' || event.key === 'Dead') {
                buffer = '';
                return;
            }
            if (core.shouldReplaceTyped(buffer, event)) {
                event.preventDefault();
                event.stopImmediatePropagation();
                const target = event.target;
                const view = target.ownerDocument.defaultView;
                sendKey(view, target, { key: 'Backspace', code: 'Backspace', keyCode: 8 });
                typeText(view, target, core.REPLACEMENT);
                buffer = core.REPLACEMENT;
                return;
            }
            buffer = core.trackTypedKey(buffer, event);
        }

        function reset() {
            buffer = '';
        }

        function onCompositionStart() {
            composing = true;
            buffer = '';
        }

        function onCompositionEnd() {
            composing = false;
            buffer = '';
        }

        function attach(frameWin) {
            if (!frameWin || attached.some(function (a) { return a.frameWin === frameWin; })) {
                return;
            }
            const listeners = [
                ['keydown', onKeyDown],
                ['pointerdown', reset],
                ['compositionstart', onCompositionStart],
                ['compositionend', onCompositionEnd],
                ['paste', reset],
                ['cut', reset]
            ];
            listeners.forEach(function (l) { frameWin.addEventListener(l[0], l[1], true); });
            attached.push({
                frameWin: frameWin,
                remove: function () {
                    listeners.forEach(function (l) { frameWin.removeEventListener(l[0], l[1], true); });
                }
            });
        }

        function scan() {
            const frames = doc.querySelectorAll(EVENT_TARGET_IFRAME);
            for (let i = 0; i < frames.length; i++) {
                const frame = frames[i];
                if (!watchedFrames.has(frame)) {
                    watchedFrames.add(frame);
                    // The frame's document can be replaced: attach again after a load.
                    frame.addEventListener('load', function () { attach(frame.contentWindow); });
                }
                try {
                    attach(frame.contentWindow);
                } catch (e) {
                    // Not accessible (should not happen: the frame is same-origin).
                }
            }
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
            buffer = '';
            syncObserver();
        }

        // Docs changes its DOM all the time. The mode is off by default, so watch
        // the DOM (and look for the key frame) only while it is switched on.
        let observer = null;
        function syncObserver() {
            if (isActive() && !observer) {
                observer = new win.MutationObserver(scan);
                observer.observe(doc.documentElement || doc, { childList: true, subtree: true });
                scan();
            } else if (!isActive() && observer) {
                observer.disconnect();
                observer = null;
            }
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

        // Clicks on the canvas move the caret: forget what was typed.
        win.addEventListener('pointerdown', reset, true);
        syncObserver();

        return {
            updateSettings: updateSettings,
            uninstall: function () {
                if (observer) {
                    observer.disconnect();
                    observer = null;
                }
                win.removeEventListener('pointerdown', reset, true);
                attached.splice(0).forEach(function (a) { a.remove(); });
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

    /** One key press (keydown + keyup), e.g. Backspace, as Docs expects it. */
    function sendKey(view, target, k) {
        ['keydown', 'keyup'].forEach(function (type) {
            target.dispatchEvent(keyEvent(view, type, k));
        });
    }

    /** Type text: keydown, keypress (legacy charCode, used by Docs), keyup per character. */
    function typeText(view, target, text) {
        Array.from(text).forEach(function (ch) {
            const code = ch.codePointAt(0);
            // keydown/keyup carry the virtual key code, keypress the character code.
            // They differ for "." (190 vs 46): keyCode 46 on keydown is the Delete key.
            const vk = VIRTUAL_KEYS[ch];
            if (!vk) {
                throw new Error('No virtual key code for ' + JSON.stringify(ch));
            }
            const k = { key: ch, code: vk.code, keyCode: vk.keyCode, charCode: 0 };
            target.dispatchEvent(keyEvent(view, 'keydown', k));
            target.dispatchEvent(keyEvent(view, 'keypress', Object.assign({}, k, { keyCode: code, charCode: code })));
            target.dispatchEvent(keyEvent(view, 'keyup', k));
        });
    }

    function keyEvent(view, type, k) {
        // keyCode/charCode/which in the init dictionary are visible to the page's own
        // scripts (unlike properties defined on the event in the extension's world).
        return new view.KeyboardEvent(type, {
            key: k.key,
            code: k.code,
            keyCode: k.keyCode,
            charCode: k.charCode || 0,
            which: type === 'keypress' ? k.charCode : k.keyCode,
            bubbles: true,
            cancelable: true,
            composed: true,
            view: view
        });
    }

    if (isNode) {
        module.exports = { install: install };
    } else if (!root.__doubleSpacePeriodDocsInstalled && root === root.top) {
        root.__doubleSpacePeriodDocsInstalled = true;
        install(root, { storage: root.chrome && root.chrome.storage });
    }
}(typeof globalThis !== 'undefined' ? globalThis : this));
