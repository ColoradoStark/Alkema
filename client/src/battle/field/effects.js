// What a fight shows (FieldDemons.js): numbers over heads, health bars, sparks, motes and spells' pictures, each let go
// as it's done or as the fight ends.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { FX, FX_DEPTH } from '../SpellFx.js';
import { audio } from '../../audio/audio.js';

const POP_CLEAR = 56;          // no part of a number over a foe comes up nearer your middle than this, past the foes in reach of you (floating on out away from you)

const SPELL_SWELL = 1.4;        // how much bigger a melee spell swings
const SPELL_SHAKE = [150, 0.006];     // a starter spell, cast by you: a light shake (ms, intensity)

export const Effects = {
    /**
     * A number or word over a foe, kept off you (`POP_CLEAR` from your middle) and floating on out away from you: with
     * them all about you, you can still see yourself and who's in your way (the user's, November 2026).
     */
    _pop(x, y, text, colour, size) {
        const s = this.scene.localPlayer?.sprite;
        this.scene.effects?.floatText(x, y, text, colour, size, s ? { x: s.x, y: s.y, clear: POP_CLEAR } : null);
    },

    /** A bar over each demon that's been hurt. */
    _bars() {
        const g = this.bars;
        if (!g) return;
        g.clear();
        for (const f of this.foes) {
            if (f.hp <= 0 || f.hp >= f.maxHp || (f.spec.boss && f.met)) continue;      // (a boss's is along the bottom)
            const w = (f.spec.scale || 1) > 1 ? 44 : 28, x = f.foe.x - w / 2, y = f.foe.y - f.foe.tall - 6;
            g.fillStyle(0x1d131e, 0.9).fillRect(x - 1, y - 1, w + 2, 5);
            g.fillStyle(0xd04648, 1).fillRect(x, y, w * f.hp / f.maxHp, 3);
        }
    },

    /** A burst of light of a colour: sparks and glints. */
    _sparkle(x, y, colour, n = 10) {
        this.sparks.setParticleTint(colour);
        this.sparks.explode(n, x, y);
        this.glints.setParticleTint(colour);
        this.glints.explode(Math.ceil(n / 2), x, y);
    },

    /** Motes of a colour rising from a point (a mending). */
    _rise(x, y, colour, n = 14) {
        this.motes.setParticleTint(colour);
        this.motes.explode(n, x, y);
    },

    /** Lightning from above on a point (feet): Wesnoth's bolt, a flash, sparks, a crack. */
    _lightning(x, y) {
        this._fx(`lightning-${1 + Math.floor(Math.random() * 3)}`, x, y + 4, { origin: 0.93, scale: 0.6 });
        this._fx('white-impact', x, y - 16, { scale: 0.8 });
        this._sparkle(x, y - 10, 0x9fd0ff, 16);
        audio.play('zap', { volume: 0.9 });
        audio.play('hit_blade', { volume: 0.6 });
    },

    /**
     * A melee spell's swing (the user's): they swell as they swing it, sparks of its colour along the
     * arc from one side of the way they face to the other, and the whoosh.
     */
    _swell(m, colour) {
        const s = m.who.sprite;
        // (only its own last swell stopped: Phaser's killTweensOf stops every tween on them, and Shadowstrike's
        // fade back in went with it, the user left invisible)
        m.swelling?.stop();
        m.swelling = this.scene.tweens.add({ targets: s, scaleX: SPELL_SWELL, scaleY: SPELL_SWELL, duration: 90, ease: 'Back.easeOut',
            yoyo: true, hold: 300, onComplete: () => s.setScale(1) });
        const [fx, fy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[s.currentDirection || 'up'], face = Math.atan2(fy, fx);
        for (let i = 0; i <= 6; i++) {
            this.scene.time.delayedCall(40 + i * 22, () => {
                if (!this.sparks.active) return;
                const a = face - 1.1 + i * (2.2 / 6), r = 30;
                this.sparks.setParticleTint(colour);
                this.sparks.emitParticleAt(s.x + Math.cos(a) * r, s.y + 4 + Math.sin(a) * r * 0.8, 3);
            });
        }
        audio.play('swing', { volume: 0.7 });
    },

    /** A spell you've had from the start, cast by you: the screen shakes a little (the user's). */
    _shakeFor(spell) {
        if (spell.ranks[0].level <= 1) this.scene.cameras.main.shake(...SPELL_SHAKE);
    },

    /** An effect's sprite, kept till it's done, so a fight that ends meanwhile takes it with it (its picture is let go then). */
    _live(s) {
        (this._effects ??= new Set()).add(s);
        s.once('destroy', () => this._effects.delete(s));
        return s;
    },

    /** An effect (fx.json) playing once at a point, then gone. */
    _fx(name, x, y, { origin = 0.5, scale = 1, tint = null } = {}) {
        const s = this._live(this.scene.add.sprite(x, y, FX).setOrigin(0.5, origin).setScale(scale).setDepth(FX_DEPTH));
        if (tint) s.setTint(tint);
        s.play(`${FX}-${name}`);
        s.once('animationcomplete', () => s.destroy());
        return new Promise(resolve => s.once('animationcomplete', resolve));
    },
};
