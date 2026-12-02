// A zone's boss (FieldDemons.js; docs/zones/loop.md): once the rest of his zone is beaten he comes to you, walls of mist
// hold you in his ground, and he has his own: a war horn, a rally, a rider's charge, a fury, a slam.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { FX_DEPTH } from '../SpellFx.js';
import { audio } from '../../audio/audio.js';
import { FEET, TILE, KNOCK, BODY, ROLES, PACKS, FAMILIES, PLACES } from './rules.js';
import { dirOf, steadyDir, inArena } from './decide.js';

const CALL_RING = 110;
const MIST_APART = 26;          // a boss's walls of mist drawn as soft puffs this far apart along them
const MIST_CELL = 16;           // ...found on a grid this fine
const BOSS_IN = [560, 500, 440, 380, 320];   // px off you a boss comes into the world (the user's: just out of sight he was on them too fast), furthest first          // px from a boss that the foes his horn calls come ashore

export const Bosses = {
    /**
     * The rest of his zone beaten, its boss comes into the world just out of sight and comes for you (the user's,
     * November 2026: waiting at the Point's tip was weird), from his own ground's side of you where it can (his sheet
     * loaded only now). Where he came in is his post: got away from, he goes back there and is mended.
     */
    async _comeAshore(fam) {
        if (!this._up.has(fam) || this._bossComing?.has(fam)) return;
        (this._bossComing ??= new Set()).add(fam);
        try {
            await FAMILIES[fam].load(this.scene, true);
        } finally {
            this._bossComing.delete(fam);
        }
        if (!this._up.has(fam)) return;         // (let go meanwhile: `forget` lets his sheet go too)
        const me = this.scene.localPlayer?.sprite, feet = me && { x: me.x, y: me.y + 23 };
        const came = [];
        for (const p of PLACES) {
            if (p.family !== fam || !p.lair || this.slain.has(p.i) || this.foes.some(f => f.i === p.i)) continue;
            const f = this._body(fam, p, (feet && this._offView(p, feet)) || this._clear(p));
            this.foes.push(f);
            came.push(f);
        }
        if (!came.length) return;
        audio.play('summon', { volume: 0.9 });
        await new Promise(done => { const ready = () => (came.every(f => f.foe.ready || f.state === 'dead') || !this._up.has(fam) ? done() : this.scene.time.delayedCall(100, ready)); ready(); });
        for (const f of came) if (this._up.has(fam) && f.state === 'post' && f.hp > 0) this._roused(f);
    },

    /**
     * A zone's boss isn't anywhere on the map waiting (the user's, November 2026: they went looking and he wasn't
     * where he should be): once the rest of his zone is beaten, while he stands and you're in his zone, he comes to you.
     */
    _bossCall(feet) {
        if (this.fallen) return;
        for (const fam of this._up) {
            if (this._coming.has(fam) || this._bossComing?.has(fam) || this._sealed(fam)) continue;
            const lair = PLACES.find(p => p.family === fam && p.lair && !this.slain.has(p.i) && !this.foes.some(f => f.i === p.i));
            if (lair && this._inArena(PACKS[lair.pack], feet.x, feet.y)) this._comeAshore(fam);
        }
    },

    /** In a boss's fighting ground (`arena` on his pack: his zone's ground within its box; none, all his zone)? */
    _inArena(pack, x, y) {
        const ow = this.scene.overworld;
        return inArena(pack, x, y, (x, y) => ow?.zoneAt?.(x, y)?.id, (x, y) => ow?.forest?.depthAt?.(x, y) > 0);
    },

    /**
     * A boss fight's walls (the user's, November 2026: no getting away from a boss fight, and his ground the whole
     * clearing, not a little ring): mist rises wherever his ground meets open ground beyond it (the corridors out, the
     * wood's edge), and holds you in till one of you falls. Its puff a canvas of its own, let go with it.
     */
    _arenaUp(f) {
        this._arenaDown();
        const me = this.scene.localPlayer?.sprite, pack = PACKS[f.pack];
        if (!me) return;
        const feet = { x: me.x, y: me.y + FEET };
        if (!this._inArena(pack, feet.x, feet.y)) return;
        const key = 'boss-mist';
        if (!this.scene.textures.exists(key)) {
            const n = 64, tex = this.scene.textures.createCanvas(key, n, n), ctx = tex.getContext();
            const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
            g.addColorStop(0, 'rgba(228, 232, 242, 0.8)');
            g.addColorStop(0.5, 'rgba(208, 214, 230, 0.38)');
            g.addColorStop(1, 'rgba(190, 200, 220, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, n, n);
            tex.refresh();
        }
        const puffs = [];
        for (const [x, y] of this._walls(pack)) {
            const puff = this.scene.add.image(x, y, key).setDepth(FX_DEPTH).setAlpha(0).setScale(1.5 + Math.random() * 0.7);
            this.scene.tweens.add({ targets: puff, alpha: 0.8 + Math.random() * 0.15, duration: 700, delay: Math.random() * 500 });
            this.scene.tweens.add({ targets: puff, scale: puff.scale * 1.25, duration: 1600 + Math.random() * 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 700 });
            puffs.push({ puff, x, y, a: Math.random() * Math.PI * 2 });
        }
        audio.play('summon', { volume: 0.6, rate: 0.6 });
        this._arena = { pack, boss: f, puffs, last: feet, t: 0 };
    },

    /** Where a boss's ground meets open ground outside it, MIST_APART apart: its walls. */
    _walls(pack) {
        const [x0, y0, x1, y1] = pack.arena || [pack.at[0] - 40 * TILE, pack.at[1] - 40 * TILE, pack.at[0] + 40 * TILE, pack.at[1] + 40 * TILE];
        const C = MIST_CELL, out = [];
        const inside = (x, y) => this._inArena(pack, x, y);
        for (let y = y0 - C; y <= y1 + C; y += C) for (let x = x0 - C; x <= x1 + C; x += C) {
            if (!inside(x, y) || !this._open(x, y)) continue;
            const edge = [[C, 0], [-C, 0], [0, C], [0, -C]].some(([dx, dy]) => !inside(x + dx, y + dy) && this._open(x + dx, y + dy));
            if (edge && out.every(([ox, oy]) => Math.hypot(ox - x, oy - y) >= MIST_APART)) out.push([x, y]);
        }
        return out;
    },

    /** The walls let you go (`fell`: he's beaten, and they thin away). */
    _arenaDown(fell = false) {
        const ring = this._arena;
        if (!ring) return;
        this._arena = null;
        // (its picture let go as the last puff drawn with it goes, never on a timer: a busy phone's tweens fall behind
        // the scene's clock, and let go under puffs still thinning, the next frame froze the game for good)
        const free = () => {
            if (!this._arena && this.scene.textures.exists('boss-mist') && !this.scene.children.list.some(o => o.texture?.key === 'boss-mist')) this.scene.textures.remove('boss-mist');
        };
        for (const { puff } of ring.puffs) {
            this.scene.tweens.killTweensOf(puff);
            if (!fell) {
                puff.destroy();
                continue;
            }
            puff.once('destroy', () => this.scene.time.delayedCall(0, free));       // (once it's off the display list)
            this.scene.tweens.add({ targets: puff, alpha: 0, scale: puff.scale * 1.6, duration: 1400, onComplete: () => puff.destroy() });
        }
        if (!fell) free();
    },

    /** In a boss's ground, you can't walk out of it: at its walls you're held where you were. Its mist drifts. */
    _hold() {
        const ring = this._arena, me = this.scene.localPlayer?.sprite;
        if (!ring) return;
        ring.t += 1;
        for (const p of ring.puffs) p.puff.setPosition(p.x + Math.sin(ring.t * 0.015 + p.a) * 5, p.y + Math.cos(ring.t * 0.012 + p.a) * 3);
        if (!me || this.fallen) return;
        const feet = { x: me.x, y: me.y + FEET };
        if (this._inArena(ring.pack, feet.x, feet.y)) ring.last = feet;
        else {
            me.setPosition(ring.last.x, ring.last.y - FEET);
            me.body?.reset(me.x, me.y);
        }
    },

    /** Somewhere well off `feet` in his fighting ground, open, as far as BOSS_IN allows, nearest the way to his own spot `p`. */
    _offView(p, feet) {
        const pack = PACKS[p.pack], [hx, hy] = pack.at, toward = Math.atan2(hy - feet.y, hx - feet.x);
        for (const r of BOSS_IN) for (let turn = 0; turn <= Math.PI; turn += Math.PI / 12) for (const side of turn ? [1, -1] : [1]) {
            const a = toward + turn * side, x = feet.x + Math.cos(a) * r, y = feet.y + Math.sin(a) * r;
            if (this._open(x, y) && this._inArena(pack, x, y)) return { x, y };
        }
        return null;
    },

    /** A boss comes for you: his name and title come up, the map darkens at its edges, and his bar along the bottom. */
    _bossBegins(f) {
        f.met = true;
        f.swings = 0;
        this.scene.scene.get('UIScene')?.bossCard?.(f.spec.label, f.spec.title);
        audio.play('reveal', { volume: 0.8 });
        audio.play('foe_orc', { volume: 0.9, rate: 0.7 });
        this.scene.cameras.main.shake(260, 0.004);
        f.foe.nameText?.setAlpha(0);        // (his name's on his bar now)
        this._arenaUp(f);
    },

    /** He's beaten: his bar empties, and a fanfare. */
    _bossFalls(f) {
        this._arenaDown(true);
        const first = this.scene.progress?.clear(f.family);       // (progress.js `cleared`: its packs hunt you no more, and the road's quest moves on)
        const ui = this.scene.scene.get('UIScene');
        if (first) ui?.upgrades?.offerFor(f.family);         // (a blessing to choose, once his fight's over: UIScene, Blessings.js)
        ui?.bossBar?.hide(true);
        this.scene.cameras.main.shake(300, 0.006);
        this.scene.time.delayedCall(700, () => {
            audio.play('victory');
            ui?.notice?.(`${f.spec.label.startsWith('Sir ') ? f.spec.label : `The ${f.spec.label}`} is defeated!`, 3600);
        });
    },

    /** Back home and mended (you fell, or got away): the fight begins afresh next time, those his horn called gone. */
    _bossResets(f) {
        f.met = f.horned = f.rallied = f.furious = false;
        f.swings = f.chain = 0;
        f.chargeT = null;
        if (f.state === 'charge') this._ridden(f);
        if (f.charging) this._unlane(f);
        f.foe.nameText?.setAlpha(1);
        for (const o of this.foes) if (o.called && o.pack === f.pack) {
            this._unslam(o);
            o.foe.destroy();
        }
        this.foes = this.foes.filter(o => !(o.called && o.pack === f.pack));
    },

    /**
     * At half his health the Rouser blows his war horn (he's a rouser), and goblins come ashore to him; at 60% of his
     * the Market Fields' knight sounds the rally (`which`: 'rally'), and his riders come.
     */
    _horn(f, which = 'horn') {
        const flag = which === 'horn' ? 'horned' : 'rallied';
        if (f.hp <= 0 || f[flag] || !this.foes.includes(f)) return;
        f[flag] = true;
        f.stun = Math.max(f.stun, 700);         // (blowing it)
        if (f.state === 'windup') this._calm(f);
        if (f.state === 'charge') this._ridden(f);
        const label = f.spec.label.startsWith('Sir ') ? f.spec.label : `The ${f.spec.label}`;
        this.scene.scene.get('UIScene')?.notice?.(`${label} ${f.spec[which].words || 'blows his war horn! Goblins come ashore.'}`, 3200);
        audio.play('summon', { volume: 0.9 });
        this.scene.cameras.main.shake(400, 0.003);
        const kinds = f.spec[which].call, me = this._you() || f.foe;
        // (they come from the far side of him from you, so you see them come)
        const away = Math.atan2(f.foe.y - me.y, f.foe.x - me.x);
        kinds.forEach((kind, k) => {
            const p = { kind, family: f.family, pack: f.pack, tier: f.tier, step: f.step, i: -1, role: ROLES[k % ROLES.length] };
            let at = null;
            for (const r of [CALL_RING, CALL_RING * 0.7, CALL_RING * 0.45]) {
                for (const da of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
                    const a = away + (k - (kinds.length - 1) / 2) * 0.7 + da;
                    const x = f.foe.x + Math.cos(a) * r, y = f.foe.y + Math.sin(a) * r;
                    if (this._open(x, y)) {
                        at = { x, y };
                        break;
                    }
                }
                if (at) break;
            }
            at ??= { x: f.foe.x, y: f.foe.y };
            const o = this._body(f.family, p, at);
            o.called = true;
            this.foes.push(o);
            this._roused(o);
            this.scene.effects?.smash?.(at.x, at.y - 10, at.y, 'pot');      // (a burst of dust as each comes)
        });
        audio.play('appear', { volume: 0.6 });
    },

    /** A rider stops and marks its lane: from it, through where you stand, its charge's length on (it rides it, not you). */
    _aimCharge(f, you) {
        const { foe } = f, c = f.spec.charge;
        const dx = you.x - foe.x, dy = you.y - foe.y, d = Math.hypot(dx, dy) || 1;
        f.state = 'windup';
        f.t = c.windup * (f.furious ? f.spec.fury.quicker : 1);
        f.charging = { dx: dx / d, dy: dy / d, x: foe.x, y: foe.y, len: this._runOf(f, dx / d, dy / d) };
        this._laneMark(f);          // (marked as it's set: drawn only on the next step, a frame's end could show him charging with none)
        foe.walking = false;
        foe.halt();
        foe.face(you.x, you.y);
        audio.play('foe_orc', { volume: 0.5, rate: 1.3 });
    },

    /** How far a rider can ride from where it stands, this way (unit dx, dy), up to its charge's length: open ground, its own, a boss's within his. */
    _runOf(f, dx, dy) {
        const c = f.spec.charge, foe = f.foe, boss = this._arena?.boss === f;
        let len = 0;
        for (let r = 8; r <= c.length; r += 8) {
            const x = foe.x + dx * r, y = foe.y + dy * r;
            if (!this._open(x, y) || !this._mine(f, x, y) || (boss && !this._inArena(PACKS[f.pack], x, y))) break;
            len = r;
        }
        return len;
    },

    /** Its lane, red on the ground, deeper as it comes. */
    _laneMark(f) {
        const c = f.spec.charge, r = f.charging, k = 1 - Math.max(0, f.t) / c.windup;
        const g = f.lane ??= this.scene.add.graphics();
        g.setDepth(f.foe.sprite.depth - 0.5);
        g.clear();
        const w = c.width / 2, nx = -r.dy * w, ny = r.dx * w, ex = r.x + r.dx * r.len, ey = r.y + r.dy * r.len;
        const quad = (len, alpha, colour) => {
            const fx = r.x + r.dx * len, fy = r.y + r.dy * len;
            g.fillStyle(colour, alpha).fillPoints([{ x: r.x + nx, y: r.y + ny }, { x: fx + nx, y: fy + ny }, { x: fx - nx, y: fy - ny }, { x: r.x - nx, y: r.y - ny }], true);
        };
        quad(r.len, 0.12 + 0.25 * k, 0xd02a1a);
        quad(r.len * k, 0.25 + 0.3 * k, 0xff4a2a);
        g.lineStyle(2, 0xff6a4a, 0.8).strokePoints([{ x: r.x + nx, y: r.y + ny }, { x: ex + nx, y: ey + ny }, { x: ex - nx, y: ey - ny }, { x: r.x - nx, y: r.y - ny }], true);
    },

    _unlane(f) {
        f.lane?.destroy();
        f.lane = null;
    },

    /** It rides its lane. */
    _charge(f) {
        const r = f.charging;
        f.charging = null;
        f.state = 'charge';
        f.run = { ...r, left: r.len, hit: false, dust: 0 };
        f.foe.tint(null);
        audio.play('swing', { volume: 0.8, rate: 0.6 });
        this.scene.cameras.main.shake(160, 0.003);
    },

    /** Riding: on down its lane at a gallop, running down whoever's in it (once), till it's ridden it or meets what stops it. */
    _gallop(f, dt) {
        const c = f.spec.charge, r = f.run, foe = f.foe, s = foe.sprite;
        const v = Math.min(r.left, c.speed * dt), x = s.x + r.dx * v, y = s.y + r.dy * v;
        const boss = this._arena?.boss === f;
        const stop = !v || !this._open(x, y + FEET) || !this._mine(f, x, y + FEET) || (boss && !this._inArena(PACKS[f.pack], x, y + FEET));
        if (!stop) {
            s.setPosition(x, y);
            r.left -= v;
            foe.walking = true;
            foe.travel?.(v, r.dx);
            if (!foe.striking) foe.walkAnim(f.dir = steadyDir(f.dir, r.dx, r.dy));
            if ((r.dust += v) > 40) {
                r.dust = 0;
                this.scene.effects?.smash?.(foe.x, foe.y - 4, foe.y, 'pot');
            }
        }
        const you = this._you();
        if (you && !r.hit && !this.fallen && Math.hypot(you.x - foe.x, you.y - foe.y) <= c.width / 2 + BODY / 2 && !(this.you.hidden > 0)) {
            r.hit = true;
            this._hurt(this.you, Math.round(f.damage * c.hurt), { x: foe.x - r.dx * 24, y: foe.y - r.dy * 24 });
            if (!this.fallen) this._knock(this.scene.localPlayer, { x: foe.x - r.dy * 30, y: foe.y + r.dx * 30 }, KNOCK * 2);
            this._hitStop(80);
        }
        if (stop || r.left <= 0) this._ridden(f);
    },

    /** A charge ridden: it reins in, winded (yours a moment); in a fury, it wheels round and comes again. */
    _ridden(f) {
        const c = f.spec.charge;
        this._unlane(f);
        f.run = null;
        f.state = 'recover';
        f.foe.walking = false;
        f.foe.halt();
        const again = f.furious && (f.chain = (f.chain || 0) + 1) < f.spec.fury.again;
        if (again) {
            f.t = 350;
            f.chargeT = 0;
        } else {
            f.chain = 0;
            f.t = c.recover;
            f.chargeT = c.every * (f.furious ? 0.6 : 1);
        }
        f.cd = Math.max(f.cd, 400);
    },

    /** At a third of his health the knight is in a fury: his blows quicker, his charges one on another. */
    _fury(f) {
        f.furious = true;
        f.chargeT = Math.min(f.chargeT ?? 0, 600);
        this.scene.scene.get('UIScene')?.notice?.(`${f.spec.label} ${f.spec.fury.words}`, 2800);
        audio.play('foe_orc', { volume: 1, rate: 0.6 });
        this.scene.cameras.main.shake(300, 0.005);
        f.foe.tint(0xff8a5a);
        this.scene.time.delayedCall(250, () => { if (f.hp > 0 && f.state !== 'windup') f.foe.tint(null); });
    },

    /** The ground he'll strike, marked red as he raises his weapon: deeper as the blow comes. */
    _slamMark(f) {
        const r = f.spec.slam.radius, k = 1 - Math.max(0, f.t) / f.spec.slam.windup;
        const g = f.ring ??= this.scene.add.graphics();
        g.setDepth(f.foe.sprite.depth - 0.5);
        g.clear();
        g.fillStyle(0xd02a1a, 0.12 + 0.28 * k).fillCircle(f.foe.x, f.foe.y, r);
        g.fillStyle(0xff4a2a, 0.25 + 0.3 * k).fillCircle(f.foe.x, f.foe.y, r * k);
        g.lineStyle(2, 0xff6a4a, 0.8).strokeCircle(f.foe.x, f.foe.y, r);
    },

    /** A slam's mark goes. */
    _unslam(f) {
        f.ring?.destroy();
        f.ring = null;
        if (f.state !== 'windup') f.slam = false;
    },

    /** His slam comes down: all about him struck, the ground shaking; out of the red, you're clear of it. */
    _slam(f) {
        const { foe, spec } = f, you = this._you();
        f.slam = false;
        this._unslam(f);
        foe.tint(null);
        f.state = 'recover';
        f.t = spec.recover;
        f.cd = spec.recover * 1.4;
        if (!you) return;
        foe.strike(spec.anim, dirOf(you.x - foe.x, you.y - foe.y), () => f.hp > 0);
        audio.play('swing', { volume: 0.8, rate: 0.7 });
        this.scene.time.delayedCall(200, () => {
            if (f.hp <= 0 || !this.foes.includes(f)) return;
            audio.play('rock', { volume: 1 });
            this.scene.cameras.main.shake(240, 0.012);
            this.scene.effects?.smash?.(foe.x, foe.y - 6, foe.y, 'pot');
            this._hitStop(90);
            const now = this._you();
            if (!now) return;
            if (Math.hypot(now.x - foe.x, now.y - foe.y) <= spec.slam.radius && !(this.you.hidden > 0)) {
                this._hurt(this.you, Math.round(f.damage * spec.slam.hurt), { x: foe.x, y: foe.y });
                if (!this.fallen) this._knock(this.scene.localPlayer, { x: foe.x, y: foe.y }, KNOCK * 2);
            } else this.scene.effects.floatText(now.x, now.y - 52, 'Dodged', '#c4b59f', 14);
        });
    },
};
