# 🎉 Pop Party

A GNOME Shell extension that plays a **gorgeous particle burst** wherever a
window was, **every time you close it** — fireworks, confetti, sparkles, or
drifting embers. Web browsers are excluded by default, so closing tabs or
browser windows stays calm and quiet.

![style: fireworks · confetti · sparkles · embers](https://img.shields.io/badge/styles-fireworks%20%C2%B7%20confetti%20%C2%B7%20sparkles%20%C2%B7%20embers-ff1461)

## Features

- ✨ **Four hand-tuned effects** — *Fireworks* (glowing radial blast), *Confetti*
  (fluttering paper chips with paper-flip spin), *Sparkles* (twinkling glints),
  *Embers* (warm glow that drifts upward). Or pick **Random** for a surprise each time.
- 🎨 **Color palettes** — Vibrant, Warm, Cool, Neon, Rainbow, Pastel, Mono, or
  *Auto* (follows the effect).
- 🌍 **Smart browser exclusion** — closing Firefox / Chrome / Brave / Edge /
  Vivaldi / Epiphany / … never pops, so it won't fire when you close tabs.
- 🎚️ **Fully configurable** — particle count, size, gravity, duration, where
  particles originate (center / across the window / shatter from the edges),
  whether dialogs count, and your own extra app-exclusion list.
- 🚀 **GPU-friendly** — particles are pre-rendered glow textures (one per color,
  shared across hundreds of actors) composited by the GPU and driven by a single
  vsync-aligned `Clutter.Timeline`. A configurable cap keeps mass-closes smooth.
- 🧹 **Leak-safe** — every signal, timeline, and actor is torn down on disable.

## Requirements

- GNOME Shell **45 or 46** (uses the modern ESM extension format).
- Works on both Wayland and X11.

## Install

```bash
make install          # copies files + compiles the GSettings schema
# Wayland: log out and back in so the shell loads the new extension
#   (X11: Alt+F2, type 'r', Enter)
gnome-extensions enable pop-party@yoz.local
```

Open the settings with:

```bash
gnome-extensions prefs pop-party@yoz.local
```

### Developing

```bash
make link        # symlink this repo as the installed extension (live edits)
make lint        # syntax-check all JS
make schemas     # recompile the GSettings schema after editing it
```

You cannot restart GNOME Shell in place on Wayland. To test changes without
logging out, run a **nested** shell (a crash there won't kill your session):

```bash
dbus-run-session -- gnome-shell --nested --wayland
```

Watch logs from the live shell / extension:

```bash
journalctl -f -o cat /usr/bin/gnome-shell    # extension.js
journalctl -f -o cat /usr/bin/gjs            # prefs.js (separate process)
```

## How it works

- Hooks the **public** `global.window_manager` `destroy` signal. This is purely
  additive — we never override `_destroyWindow` or call `completed_destroy`, so
  GNOME's own close animation is unaffected.
- Reads the closing window's `get_frame_rect()` **synchronously** (it becomes
  invalid moments later) to place the burst, and only fires for `NORMAL`
  windows (plus dialogs if you enable that).
- Identifies browsers by combining `WM_CLASS`, the WM_CLASS instance,
  `gtk-application-id`, and the resolved `.desktop` id (cached from
  `window-created`, since `WindowTracker` returns null at destroy time), then
  case-insensitive substring matching against a built-in browser list.

## Uninstall

```bash
make uninstall    # removes ~/.local/share/gnome-shell/extensions/pop-party@yoz.local
```

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
