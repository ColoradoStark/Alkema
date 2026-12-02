// The guards and wardens (FieldDemons.js; docs/zones/loop.md): one warns you off before it fights, standing in your way at
// the edge of its ground, a wall you can't walk through; further in, it fights.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { WARDEN_WORDS } from '../Bands.js';
import { TILE, BODY, BAR_DEEP, BAR_HOLD_MS } from './rules.js';

const BAR = 1.3 * TILE;          // it stands this far before you
const BAR_PRESS = 20;            // ...and walking on in, this near: inside its body's reach, so you're put back
const BAR_TURN = 16;             // it turns to you only once you're this far round it, side to side
const SHADOW = 3.75 * TILE;       // in the trees by its post, it keeps level with you this far either way of it
const RUSH = 1.5;                // ...keeping level with you, half again its pace, so it's before you as you come in
const BAR_RUSH = 1.3;            // ...and in your way, a third again
const GLANCE_MS = 500;           // ...where you'll cross its line, or where to keep across your way, judged this often
const BAR_WALL = 1.25 * TILE;    // barring, it stands in the way in this far either side of it
const BAR_SAY_MS = 6000;         // its warning, again this often while you stand there
const BAR_HANDOFF = TILE / 2;    // another guard bars you in one's stead only this much nearer you

const BAR_WORDS = {
    whitemage: 'A White Mage blocks your way: "The Duskwood is the Order\'s, and closed to the unproven. Turn back, before the light finds you."',
    sorceress: 'An Elvish Sorceress blocks your way: "No further. This wood is the Wardens\', and it does not suffer the unproven. Turn back."',
    shamanguard: 'An Elvish Shaman blocks your way: "No further. These woods are the Wardens\', and they do not suffer the unproven. Turn back."',
    druidguard: 'An Elvish Druid blocks your way: "The Darkwood is the Wardens\'. Go back to the road, and live."',
    enchantressguard: 'An Elvish Enchantress blocks your way: "The Barrows sleep, and the unproven do not wake them. Turn back."',
    marksman: 'An Elvish Marksman blocks your way, an arrow nocked: "Wyrmwood is the elves\' old kingdom. One more step and I loose. Turn back."',
    redmage: 'A Red Mage blocks your way: "The Twin Rivers are the College\'s. Go back before I singe you."',
    noblelord: 'A Noble Lord blocks your way: "The Westmarch is the lords\' war camp, no place for the unproven. Turn back."',
    maskedfighter: 'A Masked Fighter blocks your way, axe raised: "The Cliffs are the clan\'s. Turn back."',
    ...WARDEN_WORDS,        // (each zone's wardens: who to beat first)
};

// ...and what each says in the bubble over its head as it stops you, short (Heeds.js: the whole warning's in the notice)
const SHOUT = 'No further!';

const SHOUTS = { marksman: 'One more step...', maskedfighter: 'Turn back!' };

export const Guards = {
    /** How far in you are on a guard's ground (tiles): the wood's depth, or how far from where you crossed into its zone. */
    _deep(f, you) {
        if (f.woods) return this.scene.overworld?.forest?.depthAt(you.x, you.y) ?? 0;
        const e = this._entry;
        if (e?.zone === f.zone) return 1 + Math.hypot(you.x - e.x, you.y - e.y) / TILE;
        return this.scene.overworld?.zoneAt?.(you.x, you.y)?.id === f.zone ? 1 : 0;      // (a step ahead of you over its edge)
    },

    /** Are you only at the edge of a guard's ground, where it warns before it fights? */
    _shallow(f, you) {
        return this._deep(f, you) <= BAR_DEEP;
    },

    /**
     * A guard comes and stands before you, facing you, and warns you off: no blow. It keeps itself in your way further in
     * (the user's: a block as well as words; quicker than you, it's not walked round; walking back out, it lets you go),
     * a wall you can't pass through (`_apart`).
     */
    _bar(f, you, d, dt, delta, words = BAR_WORDS[f.kind], quiet = false) {
        const { foe } = f;
        // (one at a time, the nearest: the next post's, barring you too, walked into you from behind and shoved you
        // round the first; another stands and watches)
        // (and one barring you already keeps on till another's well nearer you than it: the two took turns, flashing)
        // (both barring and about as near, the one that began later gives way: neither did, and pushed from both sides
        // you were squeezed between them past them, field.spec.js "dashing into the wood" one time in three)
        if (this.foes.some(o => o !== f && o.barring && o.hp > 0 && Math.hypot(o.foe.x - you.x, o.foe.y - you.y) < d + (!f.barring ? BAR_HANDOFF : o.barSince < f.barSince ? BAR_HANDOFF : -BAR_HANDOFF))) {
            f.barring = false;
            this._step(f, 0, 0, dt, 1, you);
            if (!foe.striking && Math.abs(you.x - foe.x) > BAR_TURN) foe.face?.(you.x, foe.y);
            return;
        }
        // (walking further in, across your way, and a moment after: as you're put back out of it your pace drops, and
        // let go at once it stepped back and came on again, shaking; else toward its post)
        const v = this.scene.localPlayer?.sprite?.body?.velocity, sp = v ? Math.hypot(v.x, v.y) : 0;
        const ahead = sp > 20 && { x: you.x + v.x / sp * 2 * TILE, y: you.y + v.y / sp * 2 * TILE };
        if (ahead && this._deep(f, ahead) > this._deep(f, you)) {
            f.pressT = BAR_HOLD_MS;
            f.press = { x: v.x / sp, y: v.y / sp };
        } else f.pressT = Math.max(0, (f.pressT || 0) - delta);
        const pressing = f.pressT > 0;
        const toward = f.post;
        const [px, py] = pressing ? [f.press.x, f.press.y] : [toward.x - you.x, toward.y - you.y];
        const pd = Math.hypot(px, py) || 1, at = pressing ? BAR_PRESS : BAR;      // (pressing on: right up against you, so you're put back)
        const tx = you.x + px / pd * at, ty = you.y + py / pd * at, g = Math.hypot(tx - foe.x, ty - foe.y);
        // (already in your way, it only keeps across it, onto your line, and you slide off it no way round: following a
        // spot just ahead of you as you were put back, it went back and forth)
        const rx = foe.x - you.x, ry = foe.y - you.y, along = (rx * px + ry * py) / pd;
        const inWay = pressing && along > 0 && along < BODY * (foe.scale || 1) + BODY;
        // (where it keeps across to, judged at a glance now and then as it is coming in: you slide along it and cut
        // round its end, quick, and you're past; the user's: at every frame it was a wall no one could get round)
        if (!inWay) f.across = null;
        else if (!f.across || (f.acrossT -= delta) <= 0) {
            f.across = { x: you.x + px / pd * along, y: you.y + py / pd * along };
            f.acrossT = GLANCE_MS;
        }
        const [wx, wy] = inWay ? [f.across.x, f.across.y] : [tx, ty], w = Math.hypot(wx - foe.x, wy - foe.y);
        // (facing you side-on, turning only once you're well round it: straight above or below, it flipped to and fro)
        const left = Math.abs(rx) > BAR_TURN ? rx > 0 : foe.left ?? rx > 0, facing = { x: foe.x + (left ? -TILE : TILE), y: foe.y };
        const rush = BAR_RUSH;
        if ((inWay ? w > 1 : g > 3) && (pressing || d > BAR)) this._step(f, (wx - foe.x) / w, (wy - foe.y) / w, dt, Math.min(rush, w / (f.spec.speed * dt || 1)), facing);
        else {
            this._step(f, 0, 0, dt, 1, you);
            if (!foe.striking) foe.face?.(facing.x, facing.y);
        }
        // (said again only after a while, whoever bars you: said each time one took over, it flashed)
        const now = this.scene.time.now;
        this.heeds.seen(f);
        if (!(quiet && !pressing) && !(now - this._barSaid < BAR_SAY_MS)) {      // (not over its edge yet: once you press on toward it)
            this.say(words ?? 'A guard blocks your way: "Turn back. You are not ready for what lies beyond."', 4500);
            this.heeds.shout(f, SHOUTS[f.guard ? f.kind : f.family] ?? SHOUT);
            this._barSaid = now;
        }
        if (!f.barring) f.barSince = now;
        f.barring = true;
    },

    /**
     * You're in the trees by its post, not yet where it warns: it keeps level with you along its line, a tile in front of
     * where it stops warning, saying nothing and never coming out to you (the user's: at the edge it came too near), so
     * it's in your way as you go on in (the user ran in between two posts, past them both; `SHADOW` either way of its post).
     */
    _shadow(f, you, dt, delta) {
        const { foe, post } = f, { along, deeper } = this._line(f);
        // (a tile in front of where it warns no more: its post is BAR_DEEP in, and reached there it fought)
        const fore = deeper ? Math.max(0, (this.scene.overworld.forest.depthAt(post.x, post.y) - (BAR_DEEP - 1)) * TILE) : 0;
        // (where you'll cross its line, coming in on the slant, not where you are: there it was beside you, not before you)
        const v = this.scene.localPlayer?.sprite?.body?.velocity, at = { x: post.x - (deeper?.x ?? 0) * fore, y: post.y - (deeper?.y ?? 0) * fore };
        const ahead = deeper && v ? (at.x - you.x) * deeper.x + (at.y - you.y) * deeper.y : 0, vin = deeper && v ? v.x * deeper.x + v.y * deeper.y : 0;
        const lead = ahead > 0 && vin > 20 ? Math.min(1, ahead / vin) : 0;
        // (looked at now and then, a glance: a quick feint can still get past it, the user's: harder, not impossible)
        if (f.shadowK == null || (f.glance -= delta) <= 0) {
            f.glance = GLANCE_MS;
            f.shadowK = Math.max(-SHADOW, Math.min(SHADOW, (you.x + (v?.x ?? 0) * lead - post.x) * along.x + (you.y + (v?.y ?? 0) * lead - post.y) * along.y));
        }
        const k = f.shadowK;
        const tx = post.x + along.x * k - (deeper?.x ?? 0) * fore, ty = post.y + along.y * k - (deeper?.y ?? 0) * fore, g = Math.hypot(tx - foe.x, ty - foe.y);
        f.barring = false;
        this.heeds.seen(f);         // (her "!": she's seen you coming)
        const left = Math.abs(you.x - foe.x) > BAR_TURN ? you.x < foe.x : foe.left ?? you.x < foe.x, facing = { x: foe.x + (left ? -TILE : TILE), y: foe.y };
        if (g > 3) return this._step(f, (tx - foe.x) / g, (ty - foe.y) / g, dt, Math.min(RUSH, g / (f.spec.speed * dt || 1)), facing);
        this._step(f, 0, 0, dt);
        if (!foe.striking) foe.face?.(facing.x, facing.y);
    },

    /** A wood's guard's line at its post: `along` it, and `deeper` into the wood (none where the wood's flat about it). */
    _line(f) {
        if (!f.line) {
            const { post } = f, depth = (x, y) => (f.woods && this.scene.overworld?.forest?.depthAt(x, y)) || 0;
            const gx = depth(post.x + TILE, post.y) - depth(post.x - TILE, post.y), gy = depth(post.x, post.y + TILE) - depth(post.x, post.y - TILE);
            const g = Math.hypot(gx, gy);
            f.line = g ? { along: { x: -gy / g, y: gx / g }, deeper: { x: gx / g, y: gy / g } } : { along: { x: 0, y: 0 }, deeper: null };
        }
        return f.line;
    },

    /**
     * Does a guard warning you off stand in the way of your feet going from (px, py) to (x, y)? Asked by the world
     * each physics step as walls are (`Overworld.blocker`), so it holds at any frame rate: once a fight's step, a slow
     * phone's long frame carried you through it.
     */
    blocks(x, y, px, py) {
        for (const f of this.foes) {
            if (f.hp <= 0 || !f.barring) continue;
            const r = BODY * (f.foe.scale || 1) + BODY / 2, d = Math.hypot(f.foe.x - x, f.foe.y - y);
            if (d < r && d < Math.hypot(f.foe.x - px, f.foe.y - py)) return true;
            // (and a wood's guard bars the way in either side of it, `BAR_WALL`: round, a dash on the slant slid you off
            // it and past; round its end you can still get, quick)
            const { along, deeper } = this._line(f);
            if (!deeper) continue;
            const side = (x - f.foe.x) * deeper.x + (y - f.foe.y) * deeper.y, was = (px - f.foe.x) * deeper.x + (py - f.foe.y) * deeper.y;
            if (Math.abs((x - f.foe.x) * along.x + (y - f.foe.y) * along.y) < BAR_WALL && Math.abs(side) < r && side > was) return true;
        }
        return false;
    },
};
