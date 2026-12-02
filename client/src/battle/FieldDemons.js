// Foes out on the overworld itself, fought where you meet them: the game's one way of fighting (the user's,
// November 2026: the turn-based fights and the real-time ones on battle maps tried beside it, and gone). Who stands
// where is each zone's (Bands.js; docs/WORLD.md: Wesnoth's units, zone by zone, by remoteness and climate). Come
// within AGGRO of one and it comes for you: it closes in, stops and flashes red (the wind-up), and swings; step out of
// reach to dodge it. Your swing (the attack button, aimed at the nearest in front of you) strikes what's before you
// when it lands. Get far enough away and it gives up and walks back to its post.
//
// Your swing turns you to the nearest and lands as it comes down; a bow's arrow flies at it and strikes when
// it gets there; the blue button casts the spell you equipped (ActionSpells.js), with its effects, particles
// and rest, and what it leaves on them (slowed, marked, held...) and on you (warded, raging, hidden). Magic
// comes back as you fight.
//
// They stand in packs (PACKS: the user found lone ones dull, October 2026), each zone's a climb (zones.js): its
// fighters darting in, the heavy ones a blow doesn't stagger, the shooters hanging back; rouse one and its pack comes.
// Its last is its boss, grown and named, and leaves a chest. Every one you fell pays essence (a share of its pack's,
// more for kills close together, COMBO_MS apart).
//
// A zone's sheets load once you're near its packs (NEAR) with the spells' effects, and are let go when you're far from
// them (FAR), or go into a place. The slain stay down for the visit (the user's: with no hit points back but at a
// healer, a beaten pack doesn't stand again while you're in town being mended).

import { forgetFx, loadSpellFx, spellParticles } from './SpellFx.js';
import { getRangedAnimation } from '../sprites/weaponTypes.js';
import { Heeds } from './Heeds.js';
import { ZONES } from './zones.js';
import { FEET, KINDS, TILE, REACH, LUNGE, FOE_SCALE, PACKS, FAMILIES, PLACES, numbers } from './field/rules.js';
import { Mind } from './field/mind.js';
import { Guards } from './field/guards.js';
import { Loop } from './field/loop.js';
import { Bosses } from './field/bosses.js';
import { Combat } from './field/combat.js';
import { Effects } from './field/effects.js';
export { FOE_SCALE, BAR_DEEP, NOTICE_DEEP, PACKS, PLACES, numbers, climbBounty, bounty } from './field/rules.js';
export { ZONES, packEssence, strengthFor } from './zones.js';         // (how hard each zone is: zones.js)

const NEAR = 28 * TILE;         // the demons (and their sheet) come when you're this close to any post
const FAR = 40 * TILE;          // and go when you're this far from them all
const SIGHT = 12 * TILE;        // what a spell or a shot can go at: the demons this near you
const STEP_MS = 50;             // the fight moves on in steps of at most this (a slow phone's long frame is several)
const MAX_FRAME_MS = 250;       // ...and no more than this a frame (back from a hidden tab, not seconds at once)
const MENU_GRACE_MS = 1200;     // back from a menu, you've this long before anything strikes you

// (its parts, by what they're about: battle/field/)
export class FieldDemons {
    constructor(scene) {
        this.scene = scene;
        this.foes = [];           // { foe: Demon, kind, spec, pack, tier, post, hp, maxHp, damage, state, t, cd, stun, and what spells leave on it }
        this.slain = new Set();   // places whose demon is down (this visit to the game; once every pack of its zone has fallen once, a while: `_regrow`)
        this.fell = new Set();    // places whose demon has been felled once (a zone's boss comes once every one has)
        this.fellAt = new Map();  // a pack => when its last fell (`_regrow`)
        this.order = new Map();   // a climb's pack => the step up it it was given, as you took it on (this visit)
        this.combo = 0;           // kills in a row, each within COMBO_MS of the last
        this._lastKill = -Infinity;
        this.shots = [];          // arrows and spells in flight (_launch, _fly)
        this.heeds = new Heeds(scene);       // a guard's "!" as she sees you coming, her words over her as she stops you
        this._up = new Set();      // the bands (FAMILIES) come or coming: you're near their stretch of coast
        this._coming = new Set();  // those whose sheets are loading
        this._near = new Set();
        this._huntFree = -Infinity;     // when fewer than HUNTERS packs were last after you (the next comes HUNT_LULL_MS on)
        this.only = null;         // (the tests' switch, as weatherOverride: which bands may come, family => bool; null, every one)
        this.hunt = true;         // (and whether a zone's packs hunt you, `_hunt`: off for tests about something else)
        this._freeze = 0;
        this.MELEE_REACH = REACH + LUNGE + 10;
        this.FEET = FEET;
        this.width = this.height = Infinity;        // (a shot flies its reach: the world has no edge to stop it)
        const ui = () => scene.scene.get('UIScene');
        // You, as the fight sees you (what ActionSpells and the swings ask of you)
        this.you = {
            get who() { return scene.localPlayer; },
            get name() { return (scene.localPlayer?.characterData?.name || 'You').split(' ')[0]; },
            get life() { return scene.hero.hp || { now: 1, max: 1 }; },
            get magic() { return scene.hero.mp || { now: 0, max: 0 }; },
            get book() { return ui()?.spellbook; },
            get spellPower() { return ui()?.inventory?.stats?.spell ?? 0; },
            get defence() { return ui()?.inventory?.stats?.defence ?? 0; },
            get ranged() { return !!getRangedAnimation(scene.localPlayer?.characterData); },
            attack: null, role: 'you', guard: 0,
        };
        this.party = [this.you];
    }

    /** Is one of them after you (your hit points don't come back meanwhile)? */
    get engaged() {
        return this.foes.some(f => f.hp > 0 && f.state !== 'home' && f.state !== 'post');
    }

    /** No fight going on: they're gone (left behind, or you're on your way back to where you set out). */
    get over() {
        return !this.foes.length;
    }

    /** You, unless you've fallen. */
    get fighting() {
        return this.fallen ? [] : [this.you];
    }

    /** The demons standing near enough for a spell or a shot to go at. */
    get standing() {
        const me = this._you();
        if (!me) return [];
        // (a boss fight is him and his alone, the user's: an elf by his ground, even on it, isn't to be struck by mistake)
        const fight = this._arena?.boss.family;
        // (nor a guard not after you, at her post or barring your way: a new mage cast the tutorial's fireball, it flew at
        // the elves, and they all came and killed them, the user's)
        const peace = f => f.guard && !this.provoked && (f.state === 'post' || f.state === 'home');
        return this.foes.filter(f => f.hp > 0 && (!fight || f.family === fight) && !peace(f) && Math.hypot(f.foe.x - me.x, f.foe.y - me.y) <= SIGHT);
    }

    /** Sheets on their way? */
    get _loading() {
        return this._coming.size > 0;
    }

    /** Each frame, out in the world on foot (`feet`: yours), or null anywhere else (they go). */
    update(delta, feet) {
        if (!feet) {
            this._near.clear();
            return this.release();
        }
        // Each band comes as you near its stretch of coast, and goes as you leave it
        const here = `z${this.scene.overworld?.zoneAt?.(feet.x, feet.y)?.id}`;
        this._near = new Set(Object.keys(FAMILIES).filter(fam => (!this.only || this.only(fam)) && !(FAMILIES[fam].until && this.scene.progress?.cleared(FAMILIES[fam].until))
            && ((fam === here && this._hunted(fam)) || PACKS.some(({ at: [x, y], family, near, far }) =>
            family === fam && Math.hypot(x - feet.x, y - feet.y) < (this._up.has(fam) ? far ?? FAR : near ?? NEAR)))));
        // (and stays while one of it is after you, however far from its posts it's followed you)
        for (const f of this.foes) if (f.hp > 0 && f.state !== 'post' && f.state !== 'home' && Math.hypot(f.foe.x - feet.x, f.foe.y - feet.y) < SIGHT && (!this.only || this.only(f.family))) this._near.add(f.family);
        if (!this._near.size) return this.release();
        for (const fam of this._up) if (!this._near.has(fam)) this._dismiss(fam);
        for (const fam of this._near) if (!this._up.has(fam)) this._summon(fam);
        this._bossCall(feet);
        this._regrow(feet);
        this._hold();
        this._hunt(feet);
        if (this._freeze > 0) {             // hit-stop: everything holds for a moment
            this._freeze -= delta;
            for (const f of this.foes) f.foe.place?.();        // (a shadow kept under one knocked back meanwhile)
            if (this._freeze > 0) return;
            this.scene.anims.resumeAll();
            // (only the hold's own moment: on a slow phone's long frame, the whole frame held slowed them against you)
            delta = -this._freeze;
            this._freeze = 0;
        }
        if (!this.foes.length) return;
        // A menu open (Upgrade, Equip, Items, a shop), the fight holds (the user's: upgrading, they were struck);
        // back from it, a moment before anything strikes you
        const menu = !!this.scene.scene.get('UIScene')?.menuUp;
        if (menu !== !!this._held) {
            this._held = menu;
            for (const f of this.foes) {
                if (f.hp <= 0) continue;
                if (menu && f.state === 'windup') {
                    f.state = 'recover';
                    f.t = 300;
                    f.foe.tint(null);
                }
                if (menu) f.foe.halt();
                else f.cd = Math.max(f.cd, MENU_GRACE_MS);
            }
            if (!menu) this.you.guard = Math.max(this.you.guard, MENU_GRACE_MS);
        }
        if (menu) return;
        // A long frame (a slow phone's) in steps of at most STEP_MS: in one step cut short, they walked, wound up and
        // came at you in slow motion while your swings came as fast as ever, and you could strike faster than they ever could back
        for (let left = Math.min(delta, MAX_FRAME_MS); left > 0 && !(this._freeze > 0) && this.foes.length; left -= STEP_MS) {
            this._tick(Math.min(left, STEP_MS), feet);
        }
        this.heeds.update(this.foes);
        this._bars();
        // A boss after you: his bar along the bottom of the screen (the user's), not over his head
        const boss = this.foes.find(f => f.spec.boss && f.met && f.hp > 0 && f.state !== 'home' && f.state !== 'post');
        this.boss = boss || null;       // (his music while he's after you: GameScene.updateMusic)
        this.scene.scene.get('UIScene')?.bossBar?.set(boss ? boss.spec.label : null, boss ? boss.hp / boss.maxHp : 0, delta);
    }

    /** The fight moved on `delta` ms (at most STEP_MS). */
    _tick(delta, feet) {
        const dt = delta / 1000;
        this.you.guard = Math.max(0, this.you.guard - delta);
        const me = this.scene.localPlayer;
        const out = this.fallen || !me?.sprite;
        const v = me?.sprite?.body?.velocity;
        if (v && (v.x || v.y)) this._heading = { x: v.x / Math.hypot(v.x, v.y), y: v.y / Math.hypot(v.x, v.y) };     // (the way you last went)
        if (!out) this._yours(delta);
        // Out of a foe's zone, you're out of its reach: it doesn't follow you over (the user's)
        const yours = this.scene.overworld?.zoneAt?.(feet.x, feet.y)?.id ?? null;
        if (yours !== null && yours !== this._entry?.zone) this._entry = { zone: yours, x: feet.x, y: feet.y };       // (where you crossed into it: a guard's ground is reckoned from there)
        for (const f of this.foes) {
            if (f.ring && (f.state !== 'windup' || f.hp <= 0)) this._unslam(f);       // (a slam put off: its mark goes)
            if (f.lane && ((f.state !== 'windup' && f.state !== 'charge') || f.hp <= 0)) this._unlane(f);      // (a charge put off, or ridden)
            if (f.hp <= 0) continue;
            // (a guard you've struck keeps after you out of its trees, shooting from them: `_think`)
            // (and one barring you keeps you in sight a step over its zone's edge: where two guards' zones meet in the
            // trees, each put you back over into the other's and they took turns, flashing; the user saw it)
            const gone = yours !== null && this._arena?.boss !== f && !this._mine(f, feet.x, feet.y, !(f.guard && this.provoked), false)
                && !(f.barring && Math.hypot(f.foe.x - feet.x, f.foe.y - feet.y) < 2 * TILE);
            this._think(f, delta, dt, out || gone || this.you.hidden > 0 ? null : feet, out, gone);
            f.foe.tick?.(delta);
            f.foe.setDepthAt();
        }
        this._fly(dt);
        this._statuses(delta);
        this._apart();
    }

    /** A band comes (one of each sheet first, loading; then the rest on them), and the spells' effects with them. */
    async _summon(fam) {
        const band = FAMILIES[fam];
        this._up.add(fam);
        this._coming.add(fam);
        try {
            await Promise.all([band.load(this.scene, !this._sealed(fam)), loadSpellFx(this.scene)]);
            // gone from their coast while they came: make none of them
            if (!this._up.has(fam) || !this._near.has(fam)) {
                this._up.delete(fam);
                this._forget(fam);
                if (!this._up.size && !this.bars) this._unload();      // (and the spells' effects that came with them)
                return;
            }
            // (the fight's bars and particles, even with none of them left to make: its boss comes to you on them, and
            // felled with none, the game stopped; every pack of a zone beaten, gone off and come back, his was)
            if (!this.bars) {
                Object.assign(this, spellParticles(this.scene));
                this.bars = this.scene.add.graphics().setDepth(29);
            }
            // (a zone's boss isn't made with them: he comes to you once the rest of it is beaten, `_bossCall`)
            const left = PLACES.filter(p => p.family === fam && !this.slain.has(p.i) && !p.lair);
            if (!left.length) return;
            const make = (p) => this._body(fam, p);
            // One of each sheet first (not a fetch of it for every one wearing it)
            const firsts = [...new Map(left.map(p => [band.sheet(p.kind), p])).values()];
            const mine = firsts.map(make);
            this.foes.push(...mine);
            await new Promise(resolve => {
                const ready = () => (mine.every(f => f.foe.ready) || !this._up.has(fam) ? resolve() : this.scene.time.delayedCall(100, ready));
                ready();
            });
            if (!this._up.has(fam)) return;      // (let go meanwhile)
            for (const p of left) if (!firsts.includes(p)) this.foes.push(make(p));
        } finally {
            this._coming.delete(fam);
        }
    }

    /** One of a band made, at its place `p` (or `at`): its body and its numbers. */
    _body(fam, p, at = this._clear(p)) {
        const band = FAMILIES[fam], spec = KINDS[p.kind];
        const foe = band.make(this.scene, at.x, at.y, p.kind, spec);
        foe.grow(FOE_SCALE * (spec.scale || 1));
        if (spec.paper === false) foe.paper = false;
        if (spec.exact) foe.exact = true;
        if (spec.label) foe.labelColour('#ff8a7a');
        foe.setDepthAt();
        const step = this._stepOf(p.pack);
        const { hp, damage } = numbers(p.kind, p.tier, ZONES[band.climb || fam], step);
        // (the zone it keeps to, its pack's post's: a pack on a border was split, and one struck from over it went
        // home and was mended at once; none known, it goes where it likes)
        const zone = this.scene.overworld?.zoneAt?.(...PACKS[p.pack].at)?.id ?? null;
        return { foe, kind: p.kind, family: fam, spec, pack: p.pack, tier: p.tier, step, post: at, i: p.i, role: p.role, hp, maxHp: hp, damage, zone, woods: !!PACKS[p.pack].woods, guard: !!PACKS[p.pack].guard, openLand: !PACKS[p.pack].guard && !this._beyond(...PACKS[p.pack].at), state: 'post', t: 0, cd: 0, stun: 0, steady: 0 };
    }

    /** A band goes (you've left its stretch of coast), and its sheets; its slain stay down. */
    _dismiss(fam) {
        this._up.delete(fam);
        // (one sheet between many: destroyed together, the first lets it go)
        for (const f of this.foes) if (f.family === fam) {
            this._unslam(f);
            f.foe.destroy();
        }
        this.foes = this.foes.filter(f => f.family !== fam);
        this._forget(fam);
    }

    /** A band's sheets go. */
    _forget(fam) {
        FAMILIES[fam].forget(this.scene);
    }

    /** Where a demon stands at its place: there, or the nearest open ground about it. */
    _clear(p) {
        for (const r of [0, 12, 24, 36]) {
            for (let a = 0; a < (r ? 8 : 1); a++) {
                const x = p.x + Math.cos(a * Math.PI / 4) * r, y = p.y + Math.sin(a * Math.PI / 4) * r;
                if (this._open(x, y)) return { x, y };
            }
        }
        const [x, y] = PACKS[p.pack].at;
        return { x, y };
    }

    /** They go, and their sheet with them, and the spells' effects (you've left the coast, or gone into a place). */
    release() {
        this._arenaDown();
        this.scene.scene.get('UIScene')?.bossBar?.hide();
        this.boss = null;
        this.provoked = false;      // (gone into a place: the guards forget you)
        this.heeds.clear();
        for (const fam of [...this._up]) this._dismiss(fam);
        if (this._freeze > 0) this.scene.anims.resumeAll();        // (a hit-stop never outlives them)
        this._freeze = 0;
        if (!this.bars) return;
        this.combo = 0;
        this.bars?.destroy();
        this.bars = null;
        this.shots.forEach(s => { s.sprite.destroy(); s.glow?.destroy(); });
        this.shots = [];
        for (const e of [this.sparks, this.motes, this.glints]) e?.destroy();
        this.sparks = this.motes = this.glints = null;
        for (const s of [...(this._effects || [])]) {
            this.scene.tweens.killTweensOf(s);
            s.destroy();
        }
        this._queued = false;
        this._queuedSpell = null;
        for (const k of ['ward', 'blocks', 'blockT', 'rage', 'hidden', 'ambush']) delete this.you[k];
        if (this.you.seeThrough) this.you.who?.sprite?.setAlpha(1);
        this.you.seeThrough = false;
        this._unload();
        this.fallen = false;
    }

    /** The spells' effects go. */
    _unload() {
        forgetFx(this.scene);
    }

    say(text, ms = 1600) {
        this.scene.scene.get('UIScene')?.notice?.(text, ms);
    }

    _you() {
        const s = this.scene.localPlayer?.sprite;
        return s && !this.fallen ? { x: s.x, y: s.y + FEET } : null;
    }

    /** You've come to elsewhere: they forget you. */
    forgive() {
        this.fallen = false;
        this.provoked = false;
        // (felled in a boss's ring: he's gone, mended, and comes to you again next time you're in his zone)
        const boss = this._arena?.boss;
        if (boss) {
            this._arenaDown();
            this._bossResets(boss);
            this._unslam(boss);
            boss.foe.destroy();
            this.foes = this.foes.filter(f => f !== boss);
            this.scene.scene.get('UIScene')?.bossBar?.hide();
        }
        for (const f of this.foes) if (f.hp > 0 && f.state !== 'post') {
            if (f.state === 'windup') f.foe.tint(null);
            f.state = 'home';
        }
    }

    /** Can't be stood on (water, or anything else in the way). */
    _wet(x, y) {
        return !this._open(x, y);
    }

    _inside() {
        return true;
    }

    /** Is (x, y) in the zone `f` keeps to (or the sea, or anywhere for one that keeps to none)? */
    _mine(f, x, y, trees = true, land = true) {
        // (one that keeps to the trees, the first area's guards: off the road, out of the wood, isn't its)
        if (trees && f.woods && !(this.scene.overworld?.forest?.depthAt(x, y) > 0)) return false;
        // (and one posted on open ground keeps out of the land beyond, the elves' woods: followed in and swung at, a
        // Market Fields rider brought the sorceress on the user; you in there, it waits at the edge, still after you)
        if (land && f.openLand && this._beyond(x, y)) return false;
        // (nor one you've struck, its pack with it: shot from over its zone's line, the first rats went home and were
        // mended, struck ten or twenty times and never felled, the user's; you began it, it comes for you)
        if (f.zone === null || f.struck) return true;
        const z = this.scene.overworld?.zoneAt?.(x, y);
        return !z || z.id === f.zone;
    }

    /** Land you can't go into yet (zonegen.py `open_land`): the woods the elves keep. */
    _beyond(x, y) {
        return !!this.scene.overworld?.zones?.closed(Math.floor(x / TILE), Math.floor(y / TILE));
    }

    /** Can feet stand at (x, y) on the world's map? */
    _open(x, y) {
        return !this.scene.overworld.boxBlocked(x - 9, y - 5, 18, 10);
    }

    destroy() {
        this.release();
    }
}
Object.assign(FieldDemons.prototype, Mind, Guards, Loop, Bosses, Combat, Effects);
