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
        storage.set({ enabled: settings.enabled });
        render();
    });

    docsBox.addEventListener('change', function () {
        settings.googleDocs = docsBox.checked;
        storage.set({ googleDocs: settings.googleDocs });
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
        storage.set({ disabledHosts: settings.disabledHosts });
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
