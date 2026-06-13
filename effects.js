// effects.js — palettes, style presets, and GPU sprite-texture generation.
//
// GNOME 46 note: Clutter.Canvas was removed from mutter's Clutter-14, so we do
// NOT rasterize with Cairo. Instead each sprite is a tiny premultiplied-alpha
// RGBA buffer built once in plain JS, uploaded to a Clutter.Image (a
// Clutter.Content), and *shared* across many lightweight Clutter.Actors. The
// GPU composites everything; the only CPU cost is one small buffer per
// (shape,color) pair, cached for the life of the extension.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';

// ---------------------------------------------------------------------------
// Color palettes. Each color is [r, g, b] in 0..1.
// ---------------------------------------------------------------------------

function hex(s) {
    return [
        parseInt(s.slice(1, 3), 16) / 255,
        parseInt(s.slice(3, 5), 16) / 255,
        parseInt(s.slice(5, 7), 16) / 255,
    ];
}

export const PALETTES = {
    vibrant: ['#FF1461', '#18FF92', '#5A87FF', '#FBF38C', '#FFD24A', '#B14AFF', '#2EE6E6'].map(hex),
    warm:    ['#FFF3C4', '#FFD24A', '#FFB13C', '#FF7A1A', '#FF4E2A', '#FF2D6F'].map(hex),
    cool:    ['#BFE9FF', '#5A87FF', '#8E7CFF', '#2EE6E6', '#E0C3FF', '#FFFFFF'].map(hex),
    neon:    ['#FF2079', '#19F0FF', '#B6FF00', '#FF8A00', '#A020F0', '#00FFA3'].map(hex),
    rainbow: ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#0A84FF', '#AF52DE'].map(hex),
    pastel:  ['#FFB3BA', '#FFDFBA', '#FFFFBA', '#BAFFC9', '#BAE1FF', '#E3BAFF'].map(hex),
    mono:    ['#FFFFFF', '#F0F2FF', '#D8E4FF', '#FFFFFF', '#EAF2FF'].map(hex),
};

// ---------------------------------------------------------------------------
// Style presets. Velocities are px/sec, gravity px/sec^2, drag 1/sec,
// lifetimes ms, sizes logical px. Multipliers from settings are applied later.
// ---------------------------------------------------------------------------

export const STYLES = {
    fireworks: {
        shape: 'glow', palette: 'vibrant',
        speedMin: 240, speedMax: 660, upwardBias: 90, gravity: 980, drag: 1.7,
        sizeMin: 9, sizeMax: 22, lifeMin: 700, lifeMax: 1250,
        shrink: 0.72, spinMax: 0, flutter: false, twinkle: false, buoyancy: false,
        baseAlpha: 0.95,
    },
    confetti: {
        shape: 'confetti', palette: 'vibrant',
        speedMin: 220, speedMax: 560, upwardBias: 300, gravity: 1150, drag: 1.15,
        sizeMin: 8, sizeMax: 15, lifeMin: 1100, lifeMax: 2000,
        shrink: 0.0, spinMax: 760, flutter: true, twinkle: false, buoyancy: false,
        baseAlpha: 1.0,
    },
    sparkles: {
        shape: 'star', palette: 'cool',
        speedMin: 120, speedMax: 400, upwardBias: 40, gravity: 280, drag: 2.3,
        sizeMin: 9, sizeMax: 20, lifeMin: 520, lifeMax: 1050,
        shrink: 0.6, spinMax: 220, flutter: false, twinkle: true, buoyancy: false,
        baseAlpha: 1.0,
    },
    embers: {
        shape: 'glow', palette: 'warm',
        speedMin: 70, speedMax: 280, upwardBias: 150, gravity: 240, drag: 1.5,
        sizeMin: 5, sizeMax: 15, lifeMin: 950, lifeMax: 1750,
        shrink: 0.7, spinMax: 0, flutter: false, twinkle: true, buoyancy: true,
        baseAlpha: 0.92,
    },
};

export const STYLE_NAMES = Object.keys(STYLES);

// Resolve a style name (incl. 'random') into a concrete preset object.
export function resolveStyle(name, rng = Math.random) {
    if (name === 'random' || !STYLES[name]) {
        const pick = STYLE_NAMES[(rng() * STYLE_NAMES.length) | 0];
        return {name: pick, ...STYLES[pick]};
    }
    return {name, ...STYLES[name]};
}

// Resolve the palette: 'auto' follows the style's preferred palette.
export function resolvePalette(themeName, preset) {
    if (themeName && themeName !== 'auto' && PALETTES[themeName])
        return PALETTES[themeName];
    return PALETTES[preset.palette] || PALETTES.vibrant;
}

// ---------------------------------------------------------------------------
// Sprite texture generation (premultiplied RGBA, uploaded to Clutter.Image).
// ---------------------------------------------------------------------------

const TEX = 64; // texture resolution; actors are scaled to their display size

function newImage(data, size) {
    const image = new Clutter.Image();
    // Premultiplied alpha => clean soft edges and additive-looking overlaps.
    const ok = image.set_data(data, Cogl.PixelFormat.RGBA_8888_PRE, size, size, size * 4);
    if (!ok)
        throw new Error('Clutter.Image.set_data failed');
    return image;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Soft glowing dot: near-white hot core fading through the color to transparent.
function buildGlow([r, g, b], size = TEX) {
    const data = new Uint8Array(size * size * 4);
    const c = (size - 1) / 2;
    const rad = size / 2;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const nx = (x - c) / rad;
            const ny = (y - c) / rad;
            const d = Math.sqrt(nx * nx + ny * ny); // 0 center .. ~1 edge
            let a = d >= 1 ? 0 : Math.pow(1 - d, 2.4); // soft falloff
            // White-hot core blended toward the saturated color outward.
            let core = clamp01(1 - d / 0.42);
            core = core * core;
            const rr = r + (1 - r) * core;
            const gg = g + (1 - g) * core;
            const bb = b + (1 - b) * core;
            a = clamp01(a);
            const i = (y * size + x) * 4;
            data[i + 0] = Math.round(rr * a * 255); // premultiplied
            data[i + 1] = Math.round(gg * a * 255);
            data[i + 2] = Math.round(bb * a * 255);
            data[i + 3] = Math.round(a * 255);
        }
    }
    return data;
}

// 4-point sparkle: bright core plus two soft crossing rays.
function buildStar([r, g, b], size = TEX) {
    const data = new Uint8Array(size * size * 4);
    const c = (size - 1) / 2;
    const rad = size / 2;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const nx = (x - c) / rad;
            const ny = (y - c) / rad;
            const d = Math.sqrt(nx * nx + ny * ny);
            const core = Math.pow(clamp01(1 - d / 0.6), 2.6);
            const rayH = clamp01(1 - Math.abs(ny) / 0.06) * Math.pow(clamp01(1 - Math.abs(nx)), 1.6);
            const rayV = clamp01(1 - Math.abs(nx) / 0.06) * Math.pow(clamp01(1 - Math.abs(ny)), 1.6);
            let a = clamp01(Math.max(core, rayH * 0.95, rayV * 0.95));
            // Glints are mostly white with a hint of color.
            const core2 = clamp01(1 - d / 0.5);
            const rr = r + (1 - r) * core2;
            const gg = g + (1 - g) * core2;
            const bb = b + (1 - b) * core2;
            const i = (y * size + x) * 4;
            data[i + 0] = Math.round(rr * a * 255);
            data[i + 1] = Math.round(gg * a * 255);
            data[i + 2] = Math.round(bb * a * 255);
            data[i + 3] = Math.round(a * 255);
        }
    }
    return data;
}

// Solid rounded-rect confetti chip with a 1px anti-aliased edge and a subtle
// diagonal shine for a little life.
function buildConfetti([r, g, b], size = TEX) {
    const data = new Uint8Array(size * size * 4);
    const margin = size * 0.12;
    const rr = size * 0.16; // corner radius
    const hw = size / 2 - margin;
    const hh = size / 2 - margin;
    const cx = (size - 1) / 2;
    const cy = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            // Signed distance to a rounded rectangle centered in the texture.
            const dx = Math.abs(x - cx) - (hw - rr);
            const dy = Math.abs(y - cy) - (hh - rr);
            const ax = Math.max(dx, 0);
            const ay = Math.max(dy, 0);
            const outside = Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(dx, dy), 0) - rr;
            const a = clamp01(0.5 - outside); // ~1px AA band
            // Diagonal sheen: brighten one corner slightly.
            const sheen = clamp01(((x + y) / (2 * size) - 0.25) * 0.6);
            const rrr = clamp01(r + sheen);
            const ggg = clamp01(g + sheen);
            const bbb = clamp01(b + sheen);
            const i = (y * size + x) * 4;
            data[i + 0] = Math.round(rrr * a * 255);
            data[i + 1] = Math.round(ggg * a * 255);
            data[i + 2] = Math.round(bbb * a * 255);
            data[i + 3] = Math.round(a * 255);
        }
    }
    return data;
}

const BUILDERS = {
    glow: buildGlow,
    star: buildStar,
    confetti: buildConfetti,
};

// ---------------------------------------------------------------------------
// SpriteCache — lazily builds and caches one Clutter.Image per (shape,color).
// Images are shared by reference across every actor, so a 200-particle burst
// uploads at most a handful of textures.
// ---------------------------------------------------------------------------

export class SpriteCache {
    constructor() {
        this._cache = new Map();
    }

    // color is [r,g,b]; returns a shared Clutter.Image.
    get(shape, color) {
        const builder = BUILDERS[shape] || buildGlow;
        const key = `${shape}:${Math.round(color[0] * 255)},${Math.round(color[1] * 255)},${Math.round(color[2] * 255)}`;
        let img = this._cache.get(key);
        if (!img) {
            img = newImage(builder(color, TEX), TEX);
            this._cache.set(key, img);
        }
        return img;
    }

    destroy() {
        // Dropping references lets GJS/GC release the GObject images once the
        // actors that used them are destroyed.
        this._cache.clear();
    }
}
