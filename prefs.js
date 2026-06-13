// prefs.js — Pop Party preferences (runs in a separate GTK4/Adwaita process;
// must NOT import Clutter/St/Meta/Shell).

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function comboRow(settings, key, title, subtitle, options) {
    const model = new Gtk.StringList();
    for (const o of options)
        model.append(o.label);
    const row = new Adw.ComboRow({title, subtitle, model});

    const indexOf = () => Math.max(0, options.findIndex(o => o.value === settings.get_string(key)));
    row.set_selected(indexOf());
    row.connect('notify::selected', () => {
        const v = options[row.get_selected()]?.value;
        if (v && settings.get_string(key) !== v)
            settings.set_string(key, v);
    });
    settings.connect(`changed::${key}`, () => {
        const i = indexOf();
        if (i !== row.get_selected())
            row.set_selected(i);
    });
    return row;
}

function spinRow(settings, key, title, subtitle, min, max, step, digits) {
    const row = Adw.SpinRow.new_with_range(min, max, step);
    row.set_title(title);
    if (subtitle)
        row.set_subtitle(subtitle);
    row.set_digits(digits);

    const isInt = digits === 0;
    const read = () => (isInt ? settings.get_int(key) : settings.get_double(key));
    const write = v => (isInt ? settings.set_int(key, Math.round(v)) : settings.set_double(key, v));

    row.set_value(read());
    row.connect('notify::value', () => {
        const v = isInt ? Math.round(row.get_value()) : row.get_value();
        if (Math.abs(read() - v) > 1e-6)
            write(v);
    });
    settings.connect(`changed::${key}`, () => {
        if (Math.abs(row.get_value() - read()) > 1e-6)
            row.set_value(read());
    });
    return row;
}

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function excludedAppsRow(settings) {
    const expander = new Adw.ExpanderRow({
        title: _('Additional excluded apps'),
        subtitle: _('Skip the effect for apps matching these WM_CLASS / id substrings'),
    });

    const addRow = new Adw.EntryRow({title: _('Add app (e.g. code, gnome-terminal)…')});
    addRow.set_show_apply_button(true);
    expander.add_row(addRow);

    let itemRows = [];
    const refresh = () => {
        for (const r of itemRows)
            expander.remove(r);
        itemRows = [];
        const list = settings.get_strv('excluded-apps');
        list.forEach((item, index) => {
            const r = new Adw.ActionRow({title: item});
            const btn = new Gtk.Button({
                icon_name: 'user-trash-symbolic',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
                tooltip_text: _('Remove'),
            });
            btn.connect('clicked', () => {
                const cur = settings.get_strv('excluded-apps');
                cur.splice(index, 1);
                settings.set_strv('excluded-apps', cur);
                refresh();
            });
            r.add_suffix(btn);
            expander.add_row(r);
            itemRows.push(r);
        });
    };

    addRow.connect('apply', () => {
        const t = addRow.get_text().trim();
        if (t) {
            const cur = settings.get_strv('excluded-apps');
            if (!cur.includes(t)) {
                cur.push(t);
                settings.set_strv('excluded-apps', cur);
            }
            addRow.set_text('');
            refresh();
        }
    });

    refresh();
    return expander;
}

export default class PopPartyPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings; // keep alive while the window is open
        window.set_default_size(620, 720);
        window.set_search_enabled(true);

        // ---- Effects page ----
        const effectsPage = new Adw.PreferencesPage({
            title: _('Effects'),
            icon_name: 'applications-graphics-symbolic',
        });
        window.add(effectsPage);

        const styleGroup = new Adw.PreferencesGroup({title: _('Style')});
        effectsPage.add(styleGroup);
        styleGroup.add(comboRow(settings, 'effect-style', _('Effect style'),
            _('What kind of burst to play'), [
                {value: 'fireworks', label: _('Fireworks — glowing radial blast')},
                {value: 'confetti', label: _('Confetti — fluttering paper chips')},
                {value: 'sparkles', label: _('Sparkles — twinkling glints')},
                {value: 'embers', label: _('Embers — drifting warm glow')},
                {value: 'random', label: _('Random — surprise me each time')},
            ]));
        styleGroup.add(comboRow(settings, 'color-theme', _('Color palette'),
            _('“Auto” follows the chosen effect style'), [
                {value: 'auto', label: _('Auto')},
                {value: 'vibrant', label: _('Vibrant')},
                {value: 'warm', label: _('Warm')},
                {value: 'cool', label: _('Cool')},
                {value: 'neon', label: _('Neon')},
                {value: 'rainbow', label: _('Rainbow')},
                {value: 'pastel', label: _('Pastel')},
                {value: 'mono', label: _('White / Mono')},
            ]));
        styleGroup.add(comboRow(settings, 'spawn-mode', _('Origin'),
            _('Where particles start'), [
                {value: 'area', label: _('Across the window')},
                {value: 'center', label: _('From the center')},
                {value: 'edges', label: _('Shatter from the edges')},
            ]));

        const motionGroup = new Adw.PreferencesGroup({title: _('Amount & motion')});
        effectsPage.add(motionGroup);
        motionGroup.add(spinRow(settings, 'particle-count', _('Particles per burst'),
            null, 8, 300, 1, 0));
        motionGroup.add(spinRow(settings, 'particle-size', _('Particle size'),
            _('Size multiplier'), 0.3, 3.0, 0.1, 1));
        motionGroup.add(spinRow(settings, 'gravity', _('Gravity'),
            _('How strongly particles fall (or rise, for embers)'), 0.0, 3.0, 0.1, 1));
        motionGroup.add(spinRow(settings, 'duration', _('Duration'),
            _('How long the burst lasts'), 0.3, 3.0, 0.1, 1));

        // ---- Filtering page ----
        const filterPage = new Adw.PreferencesPage({
            title: _('Filtering'),
            icon_name: 'edit-find-symbolic',
        });
        window.add(filterPage);

        const windowsGroup = new Adw.PreferencesGroup({
            title: _('Which windows'),
            description: _('Choose which closing windows trigger an effect'),
        });
        filterPage.add(windowsGroup);
        windowsGroup.add(switchRow(settings, 'exclude-browsers', _('Exclude web browsers'),
            _('Stay quiet when Firefox, Chrome, Brave, Edge, etc. close')));
        windowsGroup.add(switchRow(settings, 'include-dialogs', _('Include dialog windows'),
            _('Also play effects for dialogs, not just normal windows')));
        windowsGroup.add(excludedAppsRow(settings));

        const perfGroup = new Adw.PreferencesGroup({title: _('Performance')});
        filterPage.add(perfGroup);
        perfGroup.add(spinRow(settings, 'max-particles', _('Max concurrent particles'),
            _('Upper limit across all simultaneous bursts'), 50, 3000, 10, 0));
    }
}
