/* Popup: global on/off switch and per-site switch, stored in chrome.storage.sync. */
(function () {
    'use strict';

    const core = globalThis.DoubleSpacePeriod;
    const storage = chrome.storage.sync;

    const enabledBox = document.getElementById('enabled');
    const siteRow = document.getElementById('site-row');
    const siteBox = document.getElementById('site-enabled');
    const siteHost = document.getElementById('site-host');
    const docsBox = document.getElementById('google-docs');
    const errorBox = document.getElementById('error');

    let settings = Object.assign({}, core.DEFAULT_SETTINGS);
    let host = null;

    function render() {
        enabledBox.checked = settings.enabled !== false;
        docsBox.checked = settings.googleDocs === true;
        docsBox.disabled = !enabledBox.checked;
        if (host) {
            siteRow.hidden = false;
            siteHost.textContent = host;
            siteBox.checked = !(settings.disabledHosts || []).includes(host);
            siteBox.disabled = !enabledBox.checked;
        }
    }

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = !message;
    }

    /*
     * storage.sync allows 8 KB per key (and 100 KB in total), so a very long list of
     * disabled sites can be refused. Without a check the switch would look saved but
     * revert on the next popup open. On failure: tell the user and show what is stored.
     */
    function save(values) {
        showError('');
        storage.set(values, function () {
            const error = chrome.runtime.lastError;
            if (!error) {
                return;
            }
            showError('Could not save the setting: ' + (error.message || error) +
                '. Try re-enabling some sites first.');
            load();
        });
    }

    function load() {
        storage.get(Object.assign({}, core.DEFAULT_SETTINGS), function (stored) {
            settings = Object.assign({}, core.DEFAULT_SETTINGS, stored);
            render();
        });
    }

    function hostOf(url) {
        try {
            const parsed = new URL(url);
            return /^https?:$/.test(parsed.protocol) && parsed.hostname ? core.normalizeHost(parsed.hostname) : null;
        } catch (e) {
            return null;
        }
    }

    enabledBox.addEventListener('change', function () {
        settings.enabled = enabledBox.checked;
        save({ enabled: settings.enabled });
        render();
    });

    docsBox.addEventListener('change', function () {
        settings.googleDocs = docsBox.checked;
        save({ googleDocs: settings.googleDocs });
        render();
    });

    siteBox.addEventListener('change', function () {
        const hosts = new Set((settings.disabledHosts || []).map(core.normalizeHost));
        if (siteBox.checked) {
            hosts.delete(host);
        } else {
            hosts.add(host);
        }
        settings.disabledHosts = Array.from(hosts).sort();
        save({ disabledHosts: settings.disabledHosts });
        render();
    });

    storage.get(Object.assign({}, core.DEFAULT_SETTINGS), function (stored) {
        settings = Object.assign(settings, stored);
        // activeTab gives the URL of the current tab only while the popup is open.
        chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
            host = tabs && tabs[0] && tabs[0].url ? hostOf(tabs[0].url) : null;
            render();
        });
        render();
    });
}());
