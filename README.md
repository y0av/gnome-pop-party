<p align="center">
  <img src="assets/hero.png" alt="A window bursting into a shower of colorful glowing particles" width="560">
</p>

<h1 align="center">🎉 Pop Party</h1>

<p align="center">
  A GNOME Shell extension that plays a <b>gorgeous particle burst</b> wherever a
  window was, <b>every time you close it</b> — fireworks, confetti, sparkles, or
  drifting embers. Web browsers are excluded by default, so closing tabs or
  browser windows stays calm and quiet.
</p>

<p align="center">
  <img alt="GNOME Shell 45 · 46" src="https://img.shields.io/badge/GNOME%20Shell-45%20%C2%B7%2046-4A86CF">
  <img alt="styles: fireworks · confetti · sparkles · embers" src="https://img.shields.io/badge/styles-fireworks%20%C2%B7%20confetti%20%C2%B7%20sparkles%20%C2%B7%20embers-FF1461">
  <img alt="license GPL-2.0-or-later" src="https://img.shields.io/badge/license-GPL--2.0--or--later-blue">
</p>

<sub><i>Banner above is an illustrative render — the real effect is a live particle animation on window close.</i></sub>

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

### From extensions.gnome.org (recommended, once published)

Search for **“Pop Party”** on [extensions.gnome.org](https://extensions.gnome.org/)
and flip the switch, or install the GNOME **Extension Manager** app and search there.

### From source

```bash
git clone https://github.com/y0av/gnome-pop-party.git
cd gnome-pop-party
make install          # copies files into ~/.local/share/gnome-shell/extensions + compiles the schema
```

Then **log out and back in** (Wayland can't load a brand-new extension into a
running session; on X11 you can instead press `Alt`+`F2`, type `r`, `Enter`), and
enable it:

```bash
gnome-extensions enable pop-party@y0av.github.io
```

### From a release zip

Download `pop-party@y0av.github.io.shell-extension.zip` from
[Releases](https://github.com/y0av/gnome-pop-party/releases), then:

```bash
gnome-extensions install --force pop-party@y0av.github.io.shell-extension.zip
# log out / back in, then enable as above
```

## Settings

```bash
gnome-extensions prefs pop-party@y0av.github.io
```

- **Effect style** — Fireworks / Confetti / Sparkles / Embers / Random
- **Color palette** — Auto, Vibrant, Warm, Cool, Neon, Rainbow, Pastel, Mono
- **Origin** — across the window / from the center / shatter from the edges
- **Amount & motion** — particles per burst, size, gravity, duration
- **Filtering** — exclude browsers, include dialogs, a custom exclusion list
- **Performance** — max concurrent particles

## How it works

- Hooks the **public** `global.window_manager` `destroy` signal. This is purely
  additive — it never overrides `_destroyWindow` or calls `completed_destroy`, so
  GNOME's own close animation is unaffected.
- Reads the closing window's `get_frame_rect()` **synchronously** (it becomes
  invalid moments later) to place the burst, and only fires for `NORMAL`
  windows (plus dialogs if you enable that).
- Identifies browsers by combining `WM_CLASS`, the WM_CLASS instance,
  `gtk-application-id`, and the resolved `.desktop` id (cached from
  `window-created`, since `WindowTracker` returns null at destroy time), then
  case-insensitive substring matching against a built-in browser list.
- Renders particles as premultiplied-alpha glow textures on a `Clutter.Image`
  (one per color, shared across all actors) animated by a single
  `Clutter.Timeline` running a framerate-independent physics step.

## Developing

```bash
make link        # symlink this repo as the installed extension (live edits)
make lint        # syntax-check all JS
make schemas     # recompile the GSettings schema after editing it
make pack        # build the extensions.gnome.org upload zip
```

To test changes without logging out (Wayland), run a **nested** shell — a crash
there won't kill your session:

```bash
dbus-run-session -- gnome-shell --nested --wayland
```

Watch logs:

```bash
journalctl -f -o cat /usr/bin/gnome-shell    # extension.js
journalctl -f -o cat /usr/bin/gjs            # prefs.js (separate process)
```

## Uninstall

```bash
make uninstall    # removes ~/.local/share/gnome-shell/extensions/pop-party@y0av.github.io
```

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
