// particleEngine.js — spawns and animates short-lived particle bursts.
//
// Each burst owns one container actor (parented to the shell's uiGroup) and one
// Clutter.Timeline bound to that container's frame clock. The timeline's
// 'new-frame' callback runs a small, framerate-independent physics step over
// the burst's particles (outward velocity + gravity + drag + fade + spin). When
// the burst ends the container is destroyed, which frees every particle actor,
// and the timeline is dropped. disable() tears down any bursts still in flight.

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {SpriteCache, resolveStyle, resolvePalette} from './effects.js';

function easeOutBack(x) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const t = x - 1;
    return 1 + c3 * t * t * t + c1 * t * t;
}

function rand(min, max) {
    return min + Math.random() * (max - min);
}

const POP_MS = 140;      // scale "pop-in" time
const FADE_IN_MS = 70;   // opacity fade-in time

export class ParticleEngine {
    constructor() {
        this._sprites = new SpriteCache();
        this._bursts = new Set();
        this._activeCount = 0;
    }

    get activeCount() {
        return this._activeCount;
    }

    // rect: {x, y, width, height} in stage coords (from Meta.Window.get_frame_rect).
    // cfg:  {style, theme, count, sizeMul, gravityMul, durationMul, spawnMode, maxParticles}
    burst(rect, cfg) {
        const preset = resolveStyle(cfg.style);
        const palette = resolvePalette(cfg.theme, preset);

        const room = Math.max(0, (cfg.maxParticles ?? 600) - this._activeCount);
        if (room <= 0)
            return;
        const count = Math.min(cfg.count, room);
        if (count <= 0)
            return;

        const sizeMul = cfg.sizeMul ?? 1.0;
        const gravMul = cfg.gravityMul ?? 1.0;
        const durMul = cfg.durationMul ?? 1.0;

        const cx = rect.x + rect.width / 2;
        const cy = rect.y + rect.height / 2;

        const container = new St.Widget({reactive: false});
        container.set_position(0, 0);
        Main.layoutManager.uiGroup.add_child(container);

        // If anything below throws (e.g. a sprite/texture upload fails), make
        // sure the container is unparented from uiGroup rather than orphaned.
        try {
            const particles = [];
            let maxLife = 0;

            for (let i = 0; i < count; i++) {
                const color = palette[(Math.random() * palette.length) | 0];
                const image = this._sprites.get(preset.shape, color);

                // Spawn point within / around the window frame.
                let sx = cx;
                let sy = cy;
                if (cfg.spawnMode === 'area') {
                    sx = rand(rect.x + rect.width * 0.1, rect.x + rect.width * 0.9);
                    sy = rand(rect.y + rect.height * 0.1, rect.y + rect.height * 0.9);
                } else if (cfg.spawnMode === 'edges') {
                    const t = Math.random();
                    if (Math.random() < 0.5) {
                        sx = rect.x + t * rect.width;
                        sy = Math.random() < 0.5 ? rect.y : rect.y + rect.height;
                    } else {
                        sx = Math.random() < 0.5 ? rect.x : rect.x + rect.width;
                        sy = rect.y + t * rect.height;
                    }
                }

                // Launch direction: outward from window center for edge/area
                // spawns, otherwise a uniform radial blast.
                let angle;
                if (cfg.spawnMode === 'center') {
                    angle = Math.random() * Math.PI * 2;
                } else {
                    const base = Math.atan2(sy - cy, sx - cx);
                    angle = base + rand(-0.9, 0.9);
                }
                const speed = rand(preset.speedMin, preset.speedMax);
                const vx = Math.cos(angle) * speed;
                const vy = Math.sin(angle) * speed - preset.upwardBias;

                const size = rand(preset.sizeMin, preset.sizeMax) * sizeMul;
                const drawW = preset.shape === 'confetti' ? size * 0.55 : size;
                const drawH = size;
                const life = rand(preset.lifeMin, preset.lifeMax) * durMul;
                maxLife = Math.max(maxLife, life);

                const actor = new Clutter.Actor({
                    width: drawW,
                    height: drawH,
                    reactive: false,
                    opacity: 0,
                });
                actor.set_content(image);
                actor.set_pivot_point(0.5, 0.5);
                actor.set_position(sx - drawW / 2, sy - drawH / 2);
                container.add_child(actor);

                particles.push({
                    actor, x: sx, y: sy, vx, vy,
                    gravity: (preset.buoyancy ? -preset.gravity : preset.gravity) * gravMul,
                    drag: preset.drag,
                    life,
                    drawW, drawH,
                    baseAlpha: preset.baseAlpha,
                    rot: rand(0, 360),
                    vrot: rand(-preset.spinMax, preset.spinMax),
                    flutterPhase: rand(0, Math.PI * 2),
                    flutterSpeed: rand(0.004, 0.009),
                    twinklePhase: rand(0, Math.PI * 2),
                    twinkleFreq: rand(0.012, 0.022),
                    shrink: preset.shrink,
                    flutter: preset.flutter,
                    twinkle: preset.twinkle,
                    dead: false,
                });
            }

            const burst = {container, particles, prevElapsed: 0, count, finished: false, timeline: null};

            const timeline = new Clutter.Timeline({actor: container, duration: Math.ceil(maxLife) + 80});
            burst.timeline = timeline;
            timeline.connect('new-frame', (_tl, elapsed) => this._tick(burst, elapsed));
            timeline.connect('completed', () => this._finish(burst));
            timeline.connect('stopped', () => this._finish(burst));

            this._bursts.add(burst);
            this._activeCount += count;
            timeline.start();
        } catch (e) {
            container.destroy(); // unparent from uiGroup; frees any child actors
            throw e;             // logged by extension.js _onWindowDestroy
        }
    }

    _tick(burst, elapsed) {
        if (burst.finished)
            return;
        try {
            let dt = (elapsed - burst.prevElapsed) / 1000;
            burst.prevElapsed = elapsed;
            if (dt <= 0)
                return;
            if (dt > 0.05)
                dt = 0.05; // clamp after a stall so particles don't teleport

            let alive = 0;
            for (const p of burst.particles) {
                if (p.dead)
                    continue;
                const t = elapsed / p.life;
                if (t >= 1) {
                    p.dead = true;
                    p.actor.set_opacity(0);
                    continue;
                }
                alive++;

                // Integrate motion (exponential drag, then gravity).
                const k = Math.exp(-p.drag * dt);
                p.vx *= k;
                p.vy = p.vy * k + p.gravity * dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;

                // Opacity: quick fade-in, smooth fade-out tail, optional twinkle.
                const fadeIn = Math.min(1, elapsed / FADE_IN_MS);
                const tail = Math.max(0, (t - 0.55) / 0.45);
                let alpha = fadeIn * (1 - tail * tail) * p.baseAlpha;
                if (p.twinkle)
                    alpha *= 0.6 + 0.4 * Math.sin(elapsed * p.twinkleFreq + p.twinklePhase);
                if (alpha < 0)
                    alpha = 0;

                // Scale: pop-in overshoot, then shrink over the lifetime.
                const pop = easeOutBack(Math.min(1, elapsed / POP_MS));
                const lifeScale = 1 - p.shrink * t;
                let sxScale = pop * lifeScale;
                const syScale = sxScale;
                if (p.flutter) // paper-flip illusion for confetti
                    sxScale *= Math.cos(p.flutterPhase + elapsed * p.flutterSpeed);

                p.actor.set_position(p.x - p.drawW / 2, p.y - p.drawH / 2);
                p.actor.set_opacity(Math.round(255 * alpha));
                p.actor.set_scale(sxScale, syScale);
                if (p.vrot) {
                    p.rot += p.vrot * dt;
                    p.actor.rotation_angle_z = p.rot;
                }
            }

            if (alive === 0) {
                burst.timeline.stop(); // triggers 'stopped' -> _finish
            }
        } catch (e) {
            console.error('[Pop Party] particle tick failed:', e);
            this._finish(burst);
        }
    }

    _finish(burst) {
        if (burst.finished)
            return;
        burst.finished = true;
        this._bursts.delete(burst);
        this._activeCount = Math.max(0, this._activeCount - burst.count);
        try {
            burst.timeline?.stop();
        } catch (_e) { /* timeline may already be gone */ }
        burst.timeline = null;
        if (burst.container) {
            burst.container.destroy(); // frees all child particle actors
            burst.container = null;
        }
        burst.particles = null;
    }

    destroy() {
        for (const burst of [...this._bursts])
            this._finish(burst);
        this._bursts.clear();
        this._activeCount = 0;
        this._sprites.destroy();
        this._sprites = null;
    }
}
