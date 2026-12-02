// A foe's mind out on the overworld (FieldDemons.js): each step, whether it waits at its post, comes for you its pack's
// way (its role), goes round rock by the map, keeps its distance or circles waiting its turn, gives up and goes home.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { audio } from '../../audio/audio.js';
import { FEET, TILE, LOOK_MS, REACH, SHOT_REACH, BODY, LEVEL, NOTICE_DEEP, BAR_HOLD_MS } from './rules.js';
import { steadyDir, findRoute } from './decide.js';

const AGGRO = 5 * TILE;         // it comes for you within five tiles (the user's)
const GUARD_SEES = 7.5 * TILE;  // ...a wood's guard within this: their posts half as far apart again as they were (the user's, November 2026: fewer along the edge), so they see as much further
const HUNT_SIGHT = 9 * TILE;     // one hunting you (loop.js `_hunt`), far off past this, comes at HUNT_PACE at least
const HUNT_PACE = 150;
const LEASH = 10 * TILE;        // and gives up once you're this far from it, however far from home it's come (the user's: a leash on its post was a line to stand behind and shoot it from; at five a corner lost the bear)
const SLOWED = 0.4;             // a slowed demon's pace (Frost Lance)
const ATTACKERS = 2;            // at most this many wind up a blow at you at once; the rest circle (a warlock's fire doesn't wait its turn)
const AHEAD = 4 * TILE;         // an ambusher makes for this far ahead of where you're going
const RING = 64;                // a flanker makes for this far off you, on the side away from its packmates
const SKITTISH = 4 * TILE;      // a wanderer, this near, drifts about you rather than closing in...
const DART = 0.35;              // ...and darts in this often a second, given its turn
const STALL_MS = 1000;          // a side-on foe getting nowhere toward your side this long...
const CORNERED_MS = 3000;       // ...comes straight on this long
const ROUTE_CELL = 16, ROUTE_REACH = 16 * TILE;       // with rock between, it finds a way round on a grid this fine, this far about
const CLEAR_MS = 300, ROUTE_EVERY = 1000;       // it looks whether the way's straight this often, and finds a new way round at most this often
const GIVE_UP_MS = 8000;        // after you this long getting no nearer and no blow at you, it gives up and goes home
const HOME_STUCK_MS = 3000;     // going home this long getting no nearer, it finds its way afresh
const HOME_REACH = 40 * TILE;   // and looks this far about for it (it walked there: there's a way back)
const SLIDE = [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];     // ways along a wall, tried in turn

export const Mind = {
    /** A demon's mind, each frame: `you` your feet (null if it can't see you: hidden in smoke, or `out`, fallen). */
    _think(f, delta, dt, you, out, gone = false) {
        const { foe } = f;
        f.cd -= delta;
        f.steady -= delta;
        if (f.state === 'charge') return this._gallop(f, dt);       // (a charge runs its course, whatever else)
        if (f.stun > 0) {
            f.stun -= delta;
            return;
        }
        // Afraid (Evil Eye): away from you
        const me = this._you();
        if (f.fear > 0 && me) {
            if (f.state === 'windup') this._calm(f);
            const dx = foe.x - me.x, dy = foe.y - me.y, d = Math.hypot(dx, dy) || 1;
            return this._step(f, dx / d, dy / d, dt);
        }
        // You're hidden (Smoke Bomb, Vanish): one that was after you stands, lost
        if (!you && !out && !gone && f.state !== 'post' && f.state !== 'home') {
            if (f.state === 'windup') this._calm(f);
            return this._step(f, 0, 0, dt);
        }
        const fromPost = Math.hypot(foe.x - f.post.x, foe.y - f.post.y);
        const d = you ? Math.hypot(you.x - foe.x, you.y - foe.y) : Infinity;
        // At its post, it waits for you to come within five tiles; got away from it, it goes back
        if (f.state === 'post' || f.state === 'home') {
            // (barring you already, it lets you go only once you're back out of the trees: where the gloom begins, put back
            // a step it stood off, came on again, and warned you again, flashing; the user saw it)
            if (you && f.guard && !this.provoked && f.woods && this._deep(f, you) < (f.barring ? 1 : NOTICE_DEEP)) {
                // (put back out of the trees, a moment more before it lets you go: let go at once, your thumb still on
                // the way in took you straight back, past it as the next post's came, field.spec.js "dashing into the wood")
                if (f.barring && d <= GUARD_SEES && (f.outT = (f.outT || 0) + delta) < BAR_HOLD_MS) return this._bar(f, you, d, dt, delta);
                f.outT = 0;
                if (d <= GUARD_SEES && this._deep(f, you) > 0) return this._shadow(f, you, dt, delta);
                f.shadowK = null;
                return this._home(f, dt, fromPost, delta);
            }
            if (d <= GUARD_SEES && f.guard && !this.provoked && this._shallow(f, you)) {
                f.outT = 0;
                return this._bar(f, you, d, dt, delta);
            }
            f.barring = false;
            if (d <= (f.guard ? GUARD_SEES : AGGRO) && !((f.calm -= delta) > 0)) {
                if (!this.engaged) audio.play('foe_orc', { volume: 0.6 });
                this._rouse(f.pack);
            } else return this._home(f, dt, fromPost, delta);
        }
        // Now and then, chasing, it looks how far off you've got
        if ((f.lookT = (f.lookT ?? 0) - delta) <= 0) {
            f.lookT = LOOK_MS[0] + Math.random() * (LOOK_MS[1] - LOOK_MS[0]);
            // (nor is one hunting you: it keeps after you while you're in its zone, `gone` above)
            f.lost = !f.hunts && d > Math.max(LEASH, (f.spec.keep || 0) + 80) && this._arena?.boss !== f;     // (a caster's own distance kept is no getting away; nor is a boss's ring)
        }
        if (!you || f.lost) {
            f.lost = false;
            f.hunts = false;
            if (f.state === 'windup') foe.tint(null);
            f.state = 'home';
            f.idle = null;
            f.route = null;
            f.clearT = 0;
            return this._home(f, dt, fromPost, delta);
        }
        const dx = you.x - foe.x, dy = you.y - foe.y, u = d || 1;
        if (f.state === 'windup' && f.charging) {      // (its lane set: it rides where it marked, not where you've gone)
            this._laneMark(f);
            f.t -= delta;
            foe.tint(Math.floor(f.t / 90) % 2 ? 0xff5050 : 0xffb0b0);
            if (f.t <= 0) this._foeSwing(f);
            return;
        }
        if (f.state === 'windup') {
            if (f.slam) this._slamMark(f);
            if (f.spec.presses && d > f.spec.reach * 0.6) this._step(f, dx / u, dy / u, dt, 1, you);     // (a warden: no walking out of its reach)
            foe.face(you.x, you.y);
            f.t -= delta;
            foe.tint(Math.floor(f.t / 90) % 2 ? 0xff5050 : 0xffb0b0);     // the tell
            if (f.t <= 0) this._foeSwing(f);
            return;
        }
        if (f.state === 'recover') {
            f.t -= delta;
            if (f.t <= 0) f.state = 'chase';
            return this._step(f, 0, 0, dt);
        }
        // (a guard you struck, you out of its trees: it comes to their edge and shoots from there, no way round to you)
        if (f.guard && f.woods && !this._mine(f, you.x, you.y)) {
            if (d > (f.spec.keep || 0)) this._step(f, dx / u, dy / u, dt);
            else {
                this._step(f, 0, 0, dt);
                foe.face(you.x, you.y);
            }
            if (f.spec.ranged && f.cd <= 0 && d < SHOT_REACH + 60) this._windup(f);
            return;
        }
        // You a step into the land beyond, the elves' woods, where it doesn't go: it comes to the edge and waits there
        // for you, a shooter shooting, in reach a swing (no way to you, it went home there and then, and mended)
        if (f.openLand && this._beyond(you.x, you.y) && this._arena?.boss !== f) {
            const reach = f.spec.ranged ? f.spec.keep : f.spec.reach;
            // (at the edge in reach of you, it's where it means to be: only one getting no nearer from further off gives up)
            if (d <= reach + 100) f.idle = null;
            else if (this._idle(f, d, delta)) {
                f.lookT = LOOK_MS[1];
                f.lost = true;
                f.calm = GIVE_UP_MS / 2;
                return;
            }
            if (d > reach) this._step(f, dx / u, dy / u, dt);
            else {
                this._step(f, 0, 0, dt);
                foe.face(you.x, you.y);
            }
            const free = f.spec.ranged || this.foes.filter(o => o.state === 'windup' && !o.spec.ranged).length < ATTACKERS;
            if (free && f.cd <= 0 && d <= (f.spec.ranged ? SHOT_REACH + 60 : f.spec.reach)) this._windup(f);
            return;
        }
        // Rock or water between it and you: round by the map (no way at all, or getting nowhere a long while: home)
        const way = this._way(f, you, delta, dt);
        if ((way === 'none' || this._idle(f, d, delta)) && this._arena?.boss !== f) {
            f.lookT = LOOK_MS[1];      // (not looked at again, and found near enough, before it's turned for home)
            f.lost = true;
            f.calm = GIVE_UP_MS / 2;        // (and isn't roused again at once, there being no way to you)
            return;
        }
        if (way) return;
        // (walking into rock on its way round to a side or a place of its role's: straight at you a while)
        if (this._stuck(f, delta)) this._corner(f);
        if (f.cornered > 0 && !f.spec.side) f.cornered -= delta;
        // A rider off you, a clear run between: it charges (`charge`: it stops, marks its lane, and rides it)
        const c = f.spec.charge;
        if (c && (f.chargeT = (f.chargeT ?? c.every / 2) - delta) <= 0 && d >= c.from && d <= c.length - 60 && this._straight(foe, you, f)) {
            if (this._runOf(f, dx / u, dy / u) >= d + 40) return this._aimCharge(f, you);
            f.chargeT = 300;        // (no run past you from here: it looks again in a moment, not every frame)
        }
        if (f.spec.ranged) {
            // A warlock keeps its distance, backing off facing you (turning to walk away and back to you
            // every frame, it flickered on the spot), and throws fire when it's ready, whoever else is at you
            if (d < f.spec.keep - 30 && !(f.cornered > 0)) this._step(f, -dx / u, -dy / u, dt, 0.8, you);
            else if (d > f.spec.keep + 40) this._step(f, dx / u, dy / u, dt);
            else {
                this._step(f, 0, 0, dt);
                foe.face(you.x, you.y);
            }
            if (f.cd <= 0 && d < SHOT_REACH + 60) this._windup(f);
            return;
        }
        const free = this.foes.filter(o => o.state === 'windup' && !o.spec.ranged).length < ATTACKERS;
        // Coming at you its own way (its role), till it's close
        const goal = f.cornered > 0 ? null : this._goal(f, you, d, free, delta);
        if (goal) {
            const gx = goal.x - foe.x, gy = goal.y - foe.y, g = Math.hypot(gx, gy);
            if (g > 6) return this._step(f, gx / g, gy / g, dt, goal.pace || 1, goal.face ? you : null);
            this._step(f, 0, 0, dt);
            return foe.face(you.x, you.y);
        }
        if (f.spec.side && !(f.cornered > 0)) return this._flank(f, you, d, free, dt, delta);
        if (f.cornered > 0 && f.spec.side) f.cornered -= delta;
        if (d <= f.spec.reach) {
            this._step(f, 0, 0, dt);
            foe.face(you.x, you.y);
            if (free && f.cd <= 0) this._windup(f);
            return;
        }
        if (!free && d < f.spec.reach + 70) {         // others are at you: it circles, waiting its turn
            const side = f.side ??= Math.random() < 0.5 ? 1 : -1;
            // (in or out by how far it is from its ring, not all one way or the other at a line: it jittered on it)
            const away = Math.max(-0.6, Math.min(0.3, (d - f.spec.reach - 40) / 50));
            return this._step(f, (-dy / u) * side + (dx / u) * away, (dx / u) * side + (dy / u) * away, dt, 0.6, you);
        }
        this._step(f, dx / u, dy / u, dt);
    },

    /**
     * Where its role takes it on its way to you (`you`, its feet `d` off), or null: straight at you, to strike.
     * A chaser comes straight on; an ambusher makes for where you're going; a flanker gets round to the far
     * side of you from its packmates (a pack closes round you); a wanderer, close, drifts about you and darts
     * in now and then when it's given its turn.
     */
    _goal(f, you, d, free, delta) {
        const { foe, spec } = f, close = spec.reach + 24;
        if (f.role === 'chaser' || (d <= close && f.role !== 'flanker')) return null;
        if (f.role === 'ambusher') {
            const h = this._heading;
            if (!h || d < AHEAD / 2) return null;
            return { x: you.x + h.x * AHEAD, y: you.y + h.y * AHEAD };
        }
        if (f.role === 'flanker') {
            // the far side of you from its packmates after you (from where they are, round to the other side)
            const mates = this.foes.filter(o => o !== f && o.pack === f.pack && o.hp > 0 && o.role !== 'flanker' && o.state !== 'post' && o.state !== 'home');
            if (!mates.length) return null;
            const mx = mates.reduce((n, o) => n + o.foe.x, 0) / mates.length, my = mates.reduce((n, o) => n + o.foe.y, 0) / mates.length;
            const flankers = this.foes.filter(o => o.pack === f.pack && o.role === 'flanker' && o.hp > 0);
            const a = Math.atan2(you.y - my, you.x - mx) + (flankers.length > 1 ? (flankers.indexOf(f) % 2 ? 0.9 : -0.9) : 0);    // (two go either side)
            const now = Math.atan2(foe.y - you.y, foe.x - you.x), gap = Math.atan2(Math.sin(a - now), Math.cos(a - now));
            if (Math.abs(gap) < 0.5) {      // round: in it goes
                f.round = 0;
                return null;
            }
            // going round you, not through you: round the ring, out of reach, while it's near, keeping to the
            // way round it chose (straight across from where it wanted to be, it went one way and the other)
            const ring = Math.max(RING, close + 20);
            if (d < ring * 1.8) {
                if (!f.round || Math.abs(gap) < 2.6) f.round = Math.sign(gap) || 1;
                const step = now + f.round * Math.min(Math.abs(gap), 0.8);
                return { x: you.x + Math.cos(step) * ring, y: you.y + Math.sin(step) * ring, face: true };
            }
            f.round = 0;
            return { x: you.x + Math.cos(a) * ring, y: you.y + Math.sin(a) * ring };
        }
        if (f.role === 'wanderer') {
            if (f.dart) return null;
            if (d > SKITTISH) return null;
            if (free && f.cd <= 0 && Math.random() < DART * delta / 1000) {
                f.dart = true;
                return null;
            }
            // somewhere about you, out of reach, a new place every second or two (or once it's there)
            f.wanderT = (f.wanderT || 0) - delta;
            const there = f.wander && Math.hypot(you.x + f.wander.dx - foe.x, you.y + f.wander.dy - foe.y) < 10;
            if (!f.wander || f.wanderT <= 0 || there) {
                const a = Math.random() * Math.PI * 2, r = close + 16 + Math.random() * 50;
                f.wander = { dx: Math.cos(a) * r, dy: Math.sin(a) * r };
                f.wanderT = 900 + Math.random() * 1200;
            }
            return { x: you.x + f.wander.dx, y: you.y + f.wander.dy, pace: 0.8, face: true };
        }
        return null;
    },

    /**
     * Drawn side-on with one sideways swing (Duelyst's, the user's): it comes round to your left or right
     * (the side it's on, or the other if one's winding up there already), level with you, and swings
     * across; waiting its turn, it hangs back on its side.
     */
    _flank(f, you, d, free, dt, delta) {
        const { foe, spec } = f;
        const taken = (side) => this.foes.some(o => o !== f && o.hp > 0 && o.state === 'windup' && o.flank === side);
        // (a side it can't stand on, rock or sea: the other; neither, it comes straight on, `cornered`)
        const open = (side) => this._open(you.x + side * spec.reach * 0.75, you.y) || this._open(you.x + side * (spec.reach + 50), you.y);
        if (!f.flank || d > spec.reach + 70) f.flank = foe.x < you.x ? -1 : 1;
        if (taken(f.flank) && !taken(-f.flank)) f.flank = -f.flank;
        if (!open(f.flank)) f.flank = -f.flank;
        if (!open(f.flank)) return this._corner(f);
        // Getting nowhere toward its side (the way round walled off): straight on a while
        f.stall = (f.stall || 0) + delta;
        if (!f.stallAt || Math.hypot(foe.x - f.stallAt.x, foe.y - f.stallAt.y) > 12) {
            f.stallAt = { x: foe.x, y: foe.y };
            f.stall = 0;
        }
        if (f.stall > STALL_MS) return this._corner(f);
        const off = foe.x - you.x;
        if (free && Math.abs(you.y - foe.y) <= LEVEL && Math.sign(off) === f.flank && Math.abs(off) <= spec.reach) {
            this._step(f, 0, 0, dt);
            foe.face(you.x, foe.y);
            f.stall = 0;
            if (f.cd <= 0) this._windup(f);
            return;
        }
        const spot = { x: you.x + f.flank * (free ? spec.reach * 0.75 : spec.reach + 50), y: you.y };
        const dx = spot.x - foe.x, dy = spot.y - foe.y, to = Math.hypot(dx, dy);
        if (to < 4) {
            this._step(f, 0, 0, dt);
            f.stall = 0;
            return foe.face(you.x, foe.y);
        }
        this._step(f, dx / to, dy / to, dt, free ? 1 : 0.6);
    },

    /**
     * Rock, water or a wall between it and `to` (feet; looked at every CLEAR_MS), it goes round by the world's
     * map, a way found and kept while it still leads there (the user's, again and again: one stood stuck on a
     * ledge above them, the great bear by Castle Dunmere's moat). True while it's going round; 'none' if
     * there's no way at all; false if the way's straight (its own mind takes it from there).
     */
    _way(f, to, delta, dt, pace = 1, reach = ROUTE_REACH) {
        const { foe } = f;
        // (in rock, pushed there: straight on, walking out; or where it's going isn't ground, a ship's deck: straight on, as near as it can)
        if (!this._open(foe.x, foe.y) || !this._open(to.x, to.y)) return false;
        if ((f.clearT = (f.clearT || 0) - delta) <= 0) {
            f.clearT = CLEAR_MS;
            f.clear = this._straight(foe, to, f);
            f.routeAge = (f.routeAge || 0) + CLEAR_MS;
            if (f.clear) f.route = null;
            else if (!f.route || (f.routeAge >= ROUTE_EVERY && Math.hypot(f.routeTo.x - to.x, f.routeTo.y - to.y) > 2 * TILE)) {
                f.route = this._route(foe, to, reach, f);
                f.routeTo = { x: to.x, y: to.y };
                f.routeAge = 0;
                if (!f.route) return 'none';
            }
        }
        if (f.clear || !f.route) return false;
        const near = Math.max(6, f.spec.speed * pace * dt + 1);       // (a step can't overshoot it)
        while (f.route.length && Math.hypot(f.route[0].x - foe.x, f.route[0].y - foe.y) < near) f.route.shift();
        if (!f.route.length) {
            f.route = null;
            f.clearT = 0;
            return false;
        }
        const p = f.route[0], gx = p.x - foe.x, gy = p.y - foe.y, g = Math.hypot(gx, gy);
        const v = f.spec.speed * pace * dt;
        if (this._step(f, gx / g, gy / g, dt, pace) < v / 2) {
            // Caught on a corner (rock's, or its zone's edge on a tile's line) a hair off its way's line: it squares
            // up onto the line, and goes on along it (it crept toward it ever slower, never there: stuck six seconds)
            const may = this._walk(f), s = foe.sprite, k = (n) => Math.max(-v, Math.min(v, n));
            if (Math.abs(gy) < Math.abs(gx)) { if (may(foe.x, foe.y + k(gy))) s.y += k(gy); }
            else if (may(foe.x + k(gx), foe.y)) s.x += k(gx);
        }
        return true;
    },

    /** Can feet walk straight from `a` to `b` (`f`'s, keeping to its zone)? */
    _straight(a, b, f = null) {
        const walk = this._walk(f), n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
        for (let i = 1; i <= n; i++) if (!walk(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false;
        return true;
    },

    /** Where `f` may walk: open ground in its zone (anywhere open, for one out of it: it walks back in). */
    _walk(f) {
        return f && this._mine(f, f.foe.x, f.foe.y) ? (x, y) => this._open(x, y) && this._mine(f, x, y) : (x, y) => this._open(x, y);
    },

    /** Trying to walk, it's gone less than half a tile in STALL_MS. */
    _stuck(f, delta) {
        const { foe } = f;
        if (!foe.walking || !f.stuckAt || Math.hypot(foe.x - f.stuckAt.x, foe.y - f.stuckAt.y) > 16) {
            f.stuckAt = { x: foe.x, y: foe.y };
            f.stuckT = 0;
            return false;
        }
        if ((f.stuckT += delta) < STALL_MS) return false;
        f.stuckAt = null;
        return true;
    },

    /**
     * After you GIVE_UP_MS getting no nearer (by a tile, or along its way round) and never beside you nor winding up: true, it gives up.
     * (Close by with the way clear, waiting its turn or keeping its distance, it's still in the fight.)
     */
    _idle(f, d, delta) {
        const near = f.clear && d < Math.max(f.spec.keep || 0, f.spec.reach || REACH) + 100;
        // (going round by a way it found, each step along it is getting nearer, however far that way first leads
        // from you: kept to its zone, a way round can, and it gave up halfway)
        const left = f.route?.length ?? Infinity;
        if (!f.idle || near || d < f.idle.best - TILE || left < f.idle.left - 2) {
            f.idle = { best: d, left, t: 0 };
            return false;
        }
        return (f.idle.t += delta) > GIVE_UP_MS;
    },

    /**
     * A way on foot from `a` to `b` (feet) over the world's map, as points to walk through, or null if there's none
     * near: a search on a grid of ROUTE_CELL squares, no further than ROUTE_REACH beyond the two.
     */
    _route(a, b, reach = ROUTE_REACH, f = null) {
        return findRoute(a, b, reach, this._walk(f), ROUTE_CELL);
    },

    /** A side-on foe that can't get to your side comes straight on, and swings at you from wherever it is, for a while. */
    _corner(f) {
        f.cornered = CORNERED_MS;
        f.stall = 0;
        f.stallAt = null;
    },

    /** Home to its post, walking, round by the map (never put back there: the user's, it could go wrong all sorts of ways). */
    _home(f, dt, fromPost, delta = dt * 1000) {
        if (fromPost < 4) {
            if (f.state === 'home') {
                f.state = 'post';
                f.hp = Math.max(f.hp, f.maxHp);     // home again, mended
                f.struck = false;
                f.idle = null;
                f.foe.rest();
                if (f.spec.boss && f.met) this._bossResets(f);
            }
            return this._step(f, 0, 0, dt);
        }
        if (!f.idle || fromPost < f.idle.best - TILE) f.idle = { best: fromPost, t: 0 };
        if ((f.idle.t += delta) > HOME_STUCK_MS) {          // getting nowhere: its way found afresh
            f.idle.t = 0;
            f.route = null;
            f.clearT = 0;
        }
        if (this._way(f, f.post, delta, dt, 0.7, HOME_REACH) === true) return;
        this._step(f, (f.post.x - f.foe.x) / fromPost, (f.post.y - f.foe.y) / fromPost, dt, 0.7);
    },

    /** It walks (dx, dy) a step's worth, facing its way or, given `facing` (feet), that; how far it went. */
    _step(f, dx, dy, dt, pace = 1, facing = null) {
        const foe = f.foe, s = foe.sprite;
        foe.walking = !!(dx || dy);
        // (one hunting you, far off, comes quickly till it's in sight: docs/zones/loop.md)
        const me = f.hunts && this._you(), far = me && Math.hypot(me.x - s.x, me.y - s.y) > HUNT_SIGHT;
        const v = (far ? Math.max(f.spec.speed * pace, HUNT_PACE) : f.spec.speed * pace) * (f.slow > 0 ? SLOWED : 1) * dt;
        const x0 = s.x, y0 = s.y, x = s.x + dx * v, y = s.y + dy * v;
        // (pushed into rock, or over its zone's edge: it walks out)
        const may = this._walk(f);
        if (!this._open(s.x, s.y + FEET)) s.setPosition(x, y);
        else {
            if (may(x, s.y + FEET)) s.x = x;
            if (may(s.x, y + FEET)) s.y = y;
        }
        if (v && (dx || dy) && s.x === x0 && s.y === y0) {
            // Walked square into rock (a cliff's diagonal stopped both ways at once): along it instead
            for (const a of SLIDE) {
                const c = Math.cos(a), n = Math.sin(a), rx = dx * c - dy * n, ry = dx * n + dy * c;
                if (may(x0 + rx * v, y0 + ry * v + FEET)) {
                    s.x = x0 + rx * v;
                    s.y = y0 + ry * v;
                    break;
                }
            }
        }
        const went = Math.hypot(s.x - x0, s.y - y0);
        if (went) foe.travel?.(went, (s.x - x0) / went);        // (one that slides steps by how far it went)
        if (foe.striking) return went;
        if (dx || dy) foe.walkAnim(f.dir = facing ? steadyDir(f.dir, facing.x - foe.x, facing.y - foe.y) : steadyDir(f.dir, dx, dy));
        else foe.halt();
        return went;
    },

    /** No two on one spot (you're moved least). */
    _apart() {
        const me = this.scene.localPlayer?.sprite;
        // (a guard warning you off stands its ground, a wall you can't walk through: the user's, a block as well as words)
        const all = this.foes.filter(f => f.hp > 0).map(f => ({ s: f.foe.sprite, f, w: f.barring ? 0 : 1, r: BODY / 2 * (f.foe.scale || 1) * (f.barring ? 2 : 1) }));
        if (me && !this.fallen) all.push({ s: me, w: 0.15, r: BODY / 2 });
        for (let i = 0; i < all.length; i++) {
            for (let j = i + 1; j < all.length; j++) {
                const a = all[i].s, b = all[j].s, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
                const body = all[i].r + all[j].r;
                if (d >= body) continue;
                const push = (body - d) / 2, ux = d ? dx / d : 1, uy = d ? dy / d : 0;
                // (one that won't move: the other's put out of it altogether)
                const wa = all[j].w ? all[i].w : 2, wb = all[i].w ? all[j].w : 2;
                // (and never shoved into the woods it keeps out of)
                for (const [s, k, f] of [[a, -push * wa, all[i].f], [b, push * wb, all[j].f]]) {
                    const x = s.x + ux * k, y = s.y + uy * k;
                    if (this._open(x, y + FEET) && !(f?.openLand && this._beyond(x, y + FEET))) s.setPosition(x, y);
                }
            }
        }
    },

    _calm(f) {
        f.state = 'recover';
        f.t = 300;
        f.foe.tint(null);
    },
};
