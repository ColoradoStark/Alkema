// The zone loop (docs/zones/loop.md, the same for every zone; FieldDemons.js): a climb's packs taken on in the order you
// meet them, its packs hunting you one at a time, coming back once every one has fallen.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { audio } from '../../audio/audio.js';
import { ZONES, REGROW_MS } from '../zones.js';
import { TILE, PACKS, FAMILIES, PLACES, numbers } from './rules.js';
import { nextHunter, regrows, climbStep } from './decide.js';

// The zone loop (docs/zones/loop.md, the same for every zone; the user's, November 2026: they had to go looking for
// foes, and wanted packs pursuing them, in the way of where they're going, not all at once): in a zone you haven't
// cleared its packs come for you wherever you are in it, HUNTERS packs at most after you at a time, the nearest
// first wherever it is in the zone (it was within 28 tiles, and the user still went looking in the Meadowlands), the next HUNT_LULL_MS after one's beaten; one far off (past HUNT_SIGHT) comes at HUNT_PACE at least
const HUNTERS = 1;      // (two at once, the user's, November 2026: too many charging, a fight of button mashing; they like to see what they're doing and think)

const HUNT_LULL_MS = 2500;
const HUNT_LOOK_MS = 500;
const REGROW_AWAY = 14 * TILE;   // a zone's felled pack comes back only with you this far from it (out of sight)

export const Loop = {
    /** Does any of a zone's foes (but its boss) still stand? Its boss isn't there till none does. */
    _sealed(fam) {
        return PLACES.some(p => p.family === fam && !p.lair && !this.fell.has(p.i));
    },

    /** Every one of a pack felled? */
    _beaten(pack) {
        return PLACES.every(p => p.pack !== pack || this.slain.has(p.i));
    },

    /**
     * A climb's packs are its steps in the order you take them on, wherever they stand (the user's, November 2026:
     * whichever way you go, the next pack you meet is the next one up, never one far up it for going the wrong way):
     * who's in a pack is its own, how strong it is the step it's given as you first rouse or strike it. A zone's boss,
     * the guards and the wood's heart keep their own.
     */
    _ordered(pack) {
        const p = PACKS[pack];
        return !!ZONES[p?.family]?.climb && !p.guard && !p.lair;
    },

    /** The step a pack is on: the one it was given, or the one it would be taken on at now. */
    _stepOf(pack) {
        return climbStep(pack, PACKS, this.order, k => this._ordered(k), k => this._beaten(k));
    },

    /** A climb's pack taken on: its step given, and its foes made for it. */
    _takeOn(pack) {
        if (!this._ordered(pack) || this.order.has(pack)) return;
        const step = this._stepOf(pack);
        this.order.set(pack, step);
        const zone = ZONES[FAMILIES[PACKS[pack].family].climb || PACKS[pack].family];
        for (const f of this.foes) if (f.pack === pack && f.hp > 0 && f.step !== step) {
            const { hp, damage } = numbers(f.kind, f.tier, zone, step);
            Object.assign(f, { step, hp: Math.round(hp * f.hp / f.maxHp), maxHp: hp, damage });
        }
    },

    /**
     * A zone's packs come back (docs/zones/loop.md): once every one of them has fallen once, a pack felled comes back
     * REGROW_MS after, you away from it (out of sight of its post), on the step it was given, to be fought again for
     * what it pays (the user's, November 2026: grind a little for the boss); till then what you beat stays beaten (the
     * user's: back to the healer between fights loses nothing). Looked at once a second. None comes back in sight of
     * where you come to fallen (`Progress.comeTo`: Highmarket's door has a post three tiles off), so you never come to in a fight.
     */
    _regrow(feet) {
        const now = this.scene.time.now;
        if (now - (this._regrowT ?? -Infinity) < 1000 || this._arena) return;      // (none in a boss's fight: his ground's the whole clearing, its packs' places in it)
        this._regrowT = now;
        const city = this.scene.progress.comeTo();
        for (const fam of this._up) {
            if (!ZONES[fam] || this._coming.has(fam) || !this._allFell(fam)) continue;
            PACKS.forEach((pack, k) => {
                if (pack.family !== fam) return;
                const places = PLACES.filter(p => p.pack === k), down = places.every(p => this.slain.has(p.i));
                if (!regrows(pack, { fellAt: this.fellAt.get(k), now, after: REGROW_MS, down, feet, city, away: REGROW_AWAY })) return;
                this.fellAt.delete(k);
                for (const f of this.foes) if (f.pack === k && f.state === 'dead') f.foe.destroy();
                this.foes = this.foes.filter(f => !(f.pack === k && f.state === 'dead'));
                for (const p of places) {
                    this.slain.delete(p.i);
                    this.foes.push(this._body(fam, p));
                }
            });
        }
    },

    /** Has every pack of a zone (its boss aside) fallen once? */
    _allFell(fam) {
        return PLACES.every(p => p.family !== fam || p.lair || this.fell.has(p.i));
    },

    /**
     * The zone loop's hunt (docs/zones/loop.md): in a zone you haven't cleared, its packs come for you wherever you are
     * in it, HUNTERS at most after you at once, the nearest standing first, the next HUNT_LULL_MS after there was room
     * (the user's, November 2026: no going looking for foes, packs pursuing you and in your way, not all at once).
     * None in a boss's fight. Looked at every HUNT_LOOK_MS.
     */
    _hunt(feet) {
        const now = this.scene.time.now;
        if (now - (this._huntT ?? -Infinity) < HUNT_LOOK_MS) return;
        this._huntT = now;
        const fam = `z${this.scene.overworld?.zoneAt?.(feet.x, feet.y)?.id}`;
        if (!this._hunted(fam) || this._arena || this.fallen || this.you.hidden > 0 || !this._up.has(fam)) return;
        const after = new Set(this.foes.filter(f => f.hp > 0 && !f.guard && !f.spec.boss && f.state !== 'post' && f.state !== 'home' && f.state !== 'dead').map(f => f.pack));
        if (after.size >= HUNTERS) return void (this._huntFree = now);
        if (now - this._huntFree < HUNT_LULL_MS) return;
        const best = nextHunter(this.foes, fam, feet, after);
        if (!best) return;
        if (!this.engaged) audio.play('foe_orc', { volume: 0.6 });
        this._rouse(best.pack, true);
        this._huntFree = now;
    },

    /**
     * Do a zone's packs hunt you in it? The hunt on, and the zone the one you're on (progress.js `hunting`).
     */
    _hunted(fam) {
        return this.hunt && !!this.scene.progress?.hunting(fam);
    },
};
