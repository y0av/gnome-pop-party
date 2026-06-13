// extension.js — Pop Party
//
// Observes window closes via global.window_manager's public 'destroy' signal
// (additive: we never override _destroyWindow or call completed_destroy, so
// GNOME's own close animation is untouched), reads the closing window's frame
// rectangle synchronously, filters out browsers (and any user-excluded apps),
// and fires a particle burst at the window's location.

import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {ParticleEngine} from './particleEngine.js';

// Lowercased substrings matched against a window's combined identity (WM_CLASS
// name + instance, GTK application id, and resolved .desktop id). Deliberately
// specific to avoid false positives (e.g. no bare "zen"/"edge"/"min").
const BROWSER_TOKENS = [
    'firefox', 'mozilla', 'librewolf', 'waterfox', 'floorp', 'icecat',
    'zen-browser', 'zen.browser', 'zen_browser',
    'google-chrome', 'chromium', 'chrome', 'brave', 'vivaldi', 'opera',
    'microsoft-edge', 'msedge', 'epiphany', 'gnome-web', 'falkon', 'midori',
    'qutebrowser', 'torbrowser', 'tor-browser', 'yandex', 'palemoon',
    'seamonkey', 'thorium', 'ungoogled', 'slimjet',
];

// Ignore leftover/degenerate rectangles (menus, tooltips that slip past the
// window-type filter, already-gone windows).
const MIN_DIM = 40;

export default class PopPartyExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._engine = new ParticleEngine();
        this._tracker = Shell.WindowTracker.get_default();
        // Best-effort cache of each window's .desktop id, resolved while the
        // window is healthy — the tracker often returns null once a window is
        // unmanaging/being destroyed.
        this._appIds = new WeakMap();

        this._createdId = global.display.connect('window-created', (_display, win) => {
            try {
                const app = this._tracker.get_window_app(win);
                if (app)
                    this._appIds.set(win, app.get_id());
            } catch (_e) { /* identity is best-effort */ }
        });

        this._destroyId = global.window_manager.connect('destroy', (_wm, actor) => {
            this._onWindowDestroy(actor);
        });
    }

    _onWindowDestroy(actor) {
        try {
            const win = actor?.meta_window;
            if (!win)
                return;

            // Window-type filter: normal windows always; dialogs only if asked.
            const type = win.get_window_type();
            const isNormal = type === Meta.WindowType.NORMAL;
            const isDialog = type === Meta.WindowType.DIALOG ||
                             type === Meta.WindowType.MODAL_DIALOG;
            if (!isNormal && !(isDialog && this._settings.get_boolean('include-dialogs')))
                return;

            // Build a combined identity string for matching.
            let appId = this._appIds.get(win);
            if (!appId) {
                try {
                    appId = this._tracker.get_window_app(win)?.get_id() ?? '';
                } catch (_e) {
                    appId = '';
                }
            }
            const identity = [
                win.get_wm_class(),
                win.get_wm_class_instance(),
                win.get_gtk_application_id?.(),
                appId,
            ].filter(Boolean).join(' ').toLowerCase();

            if (this._settings.get_boolean('exclude-browsers') &&
                BROWSER_TOKENS.some(tok => identity.includes(tok)))
                return;

            const extra = this._settings.get_strv('excluded-apps');
            if (extra.some(tok => {
                const needle = (tok ?? '').trim().toLowerCase();
                return needle.length > 0 && identity.includes(needle);
            }))
                return;

            // Geometry must be read synchronously — the actor/window are torn
            // down right after this handler returns.
            const rect = win.get_frame_rect();
            if (!rect || rect.width < MIN_DIM || rect.height < MIN_DIM)
                return;

            this._engine.burst(
                {x: rect.x, y: rect.y, width: rect.width, height: rect.height},
                this._config());
        } catch (e) {
            console.error('[Pop Party] window-destroy handler failed:', e);
        }
    }

    _config() {
        const s = this._settings;
        return {
            style: s.get_string('effect-style'),
            theme: s.get_string('color-theme'),
            count: s.get_int('particle-count'),
            sizeMul: s.get_double('particle-size'),
            gravityMul: s.get_double('gravity'),
            durationMul: s.get_double('duration'),
            spawnMode: s.get_string('spawn-mode'),
            maxParticles: s.get_int('max-particles'),
        };
    }

    disable() {
        if (this._destroyId) {
            global.window_manager.disconnect(this._destroyId);
            this._destroyId = 0;
        }
        if (this._createdId) {
            global.display.disconnect(this._createdId);
            this._createdId = 0;
        }
        this._engine?.destroy();
        this._engine = null;
        this._appIds = null;
        this._tracker = null;
        this._settings = null;
    }
}
