// Blows, shots and spells (FieldDemons.js): yours at them and theirs at you, what each is worth, and what spells leave
// on whoever they strike.
// Its methods are FieldDemons's own (`this` the fight), kept here by what they're about.

import { UNIT } from '../Demons.js';
import { rollLoot } from '../Chests.js';
import { ACTION_SPELLS, SPELL_COLOURS } from '../ActionSpells.js';
import { FX_DEPTH } from '../SpellFx.js';
import { availableMoves } from '../../creator/Showcase.js';
import { audio } from '../../audio/audio.js';
import { short } from '../../upgrades/Upgrades.js';
import { clearStep } from '../step.js';
import { ZONES, GOLD_SHARE } from '../zones.js';
import { FEET, LOOK_MS, REACH, LUNGE, SHOT_REACH, ARROW_SPEED, BOLT_SPEED, KNOCK, LEVEL, PACKS, FAMILIES, PLACES, climbBounty, bounty } from './rules.js';
import { dirOf, blowTaken, comboAfter } from './decide.js';

const ELF_BOLTS = new Set(['ice-missile', 'entangle', 'thorns']);      // the elves' own magic (Bands.js), Wesnoth's
const ELF_FX = 1.25;            // grown as Wesnoth's units are (battlegen.py)
const OVER_YOU = 56;           // a number about you (a blow on you, a mend) above your head, over your name, not on you
const COMBO_MS = 4000;          // a kill within this of the last keeps a combo going
const AIM = Math.cos(Math.PI * 0.4);    // what's within 72 degrees of the way you face is "ahead"
const SWING_HIT_MS = 170;       // from a swing starting to its landing
const FOE_ARROW = ARROW_SPEED * 0.7;     // a foe's arrow at you, 30% slower than yours (the user's, November 2026: hard to dodge)
const GUARD_MS = 700;           // struck, you can't be struck again for this long
const STEADY_MS = 1500;        // staggered by a blow, it isn't again for this long: its next blow comes through (the user's: they kept hitting one faster than it could strike back)
const FALL_MS = 1600;

export const Combat = {
    /** Your queued swing or spell, and your magic coming back as you fight. */
    _yours(delta) {
        const who = this.you.who;
        if (this.engaged) this.scene.hero.magicBack(delta, true, this.scene.scene.get('UIScene')?.upgrades?.regen ?? 1);
        if (who.isAttacking) return;
        if (this._queuedSpell) {
            const { spell, at } = this._queuedSpell;
            this._queuedSpell = null;
            // (the swing it waited on can have felled the last foe in sight: gone off at no one, it threw and froze the
            // game for good, the user's; it goes only if it still can, else its magic comes back)
            if (ACTION_SPELLS[spell.kind]?.can?.call(this, this.you, spell, at) == null) this._castNow(this.you, spell, at, true);
            else this.scene.hero.refund(at.mp || 0);
        } else if (this._queued) {
            this._queued = false;
            this._swing(this.you, true);
        }
    },

    /**
     * The attack button, with a foe near enough to go at: a swing (or a shot) at it, now or as soon as
     * this one's done. False with none near: the world's own swing, then.
     */
    attack() {
        if (!this.foes.length || this.fallen) return false;
        const ranged = this.you.ranged;
        if (!this._aim(this.you, ranged ? SHOT_REACH : REACH + LUNGE)) return false;
        this._queued = true;
        return true;
    },

    /**
     * The blue button, with a demon in sight: cast the spell you equipped (at the
     * rank you know it, if it isn't resting and you've the magic; then it rests). False with none near,
     * or none after you and it can't go: the world's own cast, then.
     */
    castEquipped() {
        if (!this.standing.length || this.fallen) return false;
        const m = this.you, ui = this.scene.scene.get('UIScene'), book = m.book;
        const spell = book?.spell(book.equipped), at = book?.at(book?.equipped), kind = spell && ACTION_SPELLS[spell.kind];
        // (it can't go: with one after you, it says why; with none, the world's own cast)
        const why = !spell || !at || !kind ? 'Equip a spell on the Equip page'
            : ui.bottomControls.coolingDown ? ''
            : (at.mp || 0) > (this.scene.hero.mp?.now || 0) ? `${spell.name} needs ${at.mp} MP`
            : kind.can?.call(this, m, spell, at);
        if (why != null) {
            if (!this.engaged) return false;
            if (why) this._no(why);
            return true;
        }
        this.scene.hero.spend(at.mp || 0);
        ui.bottomControls.startCooldown(at.cd * 1000);
        if (m.who.isAttacking) this._queuedSpell = { spell, at };
        else this._castNow(m, spell, at, true);
        this.scene.emitCast();          // (others see you cast)
        ui.quests?.record('cast');
        return true;
    },

    /** A blow on a demon, from `from` (feet): the number, a flash, a knock back, its wind-up stopped; struck, it's after you. */
    _strikeFoe(f, damage, from, { words = null, colour = '#fff2a8' } = {}) {
        if (f.hp <= 0) return;
        this._takeOn(f.pack);           // (its step up the climb, before the blow lands)
        const { foe } = f, fx = this.scene.effects;
        if (f.mark > 0) damage = Math.round(damage * (1 + f.markMore));      // Hunter's Mark
        f.hp = Math.max(0, f.hp - damage);
        const horn = f.spec.horn;
        if (horn && f.met && !f.horned && f.hp > 0 && f.hp <= f.maxHp * horn.at) this.scene.time.delayedCall(300, () => this._horn(f));
        const rally = f.spec.rally;
        if (rally && f.met && !f.rallied && f.hp > 0 && f.hp <= f.maxHp * rally.at) this.scene.time.delayedCall(300, () => this._horn(f, 'rally'));
        const fury = f.spec.fury;
        if (fury && f.met && !f.furious && f.hp > 0 && f.hp <= f.maxHp * fury.at) this._fury(f);
        if (f.state === 'post' || f.state === 'home') this._roused(f);
        // (a guard struck, they're all after you now: no more warnings, the road no refuge from their shots; the user's)
        if (f.guard) this.provoked = true;
        else for (const o of this.foes) if (o.pack === f.pack && !o.guard) o.struck = true;
        audio.play('hit_blade', { volume: 0.8 });
        fx.impact('metal', foe.x, foe.y - 22, foe.y);
        this._pop(foe.x, foe.y - foe.tall, short(damage), colour, words ? 24 : 20);
        if (words) this._pop(foe.x, foe.y - foe.tall - 18, words, colour, 14);
        this._rouse(f.pack);
        foe.tint(0xffffff, true);
        this.scene.time.delayedCall(80, () => foe.tint(f.state === 'windup' ? 0xff5050 : null));
        this._knock(foe, from, f.spec.poise || f.steady > 0 ? KNOCK / 3 : KNOCK);
        // (a Wesnoth or Duelyst body plays its own defend, the ground shaking a little, and holds a moment longer)
        if (foe.flinch && f.hp > 0) {
            foe.flinch();
            this.scene.cameras.main.shake(70, 0.002);
        }
        this._hitStop(foe.weight);
        if (f.hp <= 0) return this._slay(f);
        audio.play('foe_orc', { volume: 0.5, rate: 1.2 });
        if (f.spec.poise || f.steady > 0) return;           // a brute isn't staggered (its swing comes on regardless), nor one staggered a moment ago
        if (f.state === 'windup') {
            f.state = 'recover';
            f.t = 350;
            foe.tint(null);
        }
        f.stun = Math.max(f.stun, 160);
        f.steady = STEADY_MS;
    },

    /** One of a pack is after you: they all are. */
    _rouse(pack, hunts = false) {
        // (hunting you, its step waits till it's fought: set off first, the hunters took the climb's first steps and the
        // pack you shot first was a step up, the user's)
        if (!hunts) this._takeOn(pack);
        for (const o of this.foes) if (o.pack === pack && o.hp > 0 && (o.state === 'post' || o.state === 'home')) this._roused(o, hunts);
    },

    /** After you: it comes on a while before it first looks how far off you are (struck from further off, it gave up there and then, and was mended). */
    _roused(f, hunts = false) {
        if (f.spec.boss && !f.met && PACKS[f.pack]?.lair) this._bossBegins(f);
        f.state = 'chase';
        if (hunts) f.hunts = true;      // (come from further off, it keeps after you as far, till it goes home)
        f.barring = false;      // (a guard warning you off, struck: no wall now, a fight)
        f.lookT = LOOK_MS[1];
        f.lost = false;
        f.clearT = 0;
        f.idle = null;
    },

    _slay(f) {
        audio.play('foe_down');
        f.state = 'dead';
        if (!f.called) {        // (one his horn called isn't one of the zone's places)
            this.slain.add(f.i);
            this.fell.add(f.i);
            this.fellAt.set(f.pack, this.scene.time.now);
        }
        this._unslam(f);
        f.foe.die();
        this._reward(f);
        if (f.spec.boss && f.met) this._bossFalls(f);
        // The first pack up a climb beaten: what comes next wants upgrading for (the tutorial, the first time)
        if (ZONES[f.family]?.climb && !f.step && PLACES.filter(p => p.pack === f.pack).every(p => this.slain.has(p.i)))
            this.scene.scene.get('UIScene')?.tutorUpgrade?.('Well fought! The foes further on are stronger. Spend the essence they left you on upgrades.');
    },

    /** How strong you are (attack times hit points), as a climb weighs it. */
    _strength() {
        return (this.scene.scene.get('UIScene')?.inventory?.stats?.attack ?? 5) * (this.scene.hero.hp?.max ?? 1);
    },

    /**
     * What it was worth: gold bursting out where it fell (a share of the cheapest upgrade you could
     * buy next, more along the road, more in a combo); the champion leaves a chest, and something in it.
     */
    _reward(f) {
        const ui = this.scene.scene.get('UIScene'), inv = ui?.inventory, fx = this.scene.effects;
        const now = this.scene.time.now;
        this.combo = comboAfter(this.combo, this._lastKill, now, COMBO_MS);
        this._lastKill = now;
        const { x, y } = f.foe, paid = ZONES[FAMILIES[f.family].climb || f.family].climb ? climbBounty(f.kind, { ...(PLACES[f.i] ?? f), step: f.step }, this.combo) : bounty(f.kind, f.tier, this._price(ui), this.combo);
        const worth = inv?.gleaned?.(paid) ?? paid;      // (Gleaning, a blessing)
        // Its essence, all it's worth, for the Upgrade page (the user's: gold is for town), and a little gold
        inv?.gather(worth);
        this._sparkle(x, y - f.foe.tall / 2, 0xb884ff, 14);
        this._pop(x, y - f.foe.tall + 4, `+${short(worth)} essence`, '#d7b8ff', 18);
        if (this.combo > 1) this.scene.time.delayedCall(220, () => this._pop(x, y - f.foe.tall - 16, `Combo ×${this.combo}`, '#ffb347', 16));
        const coin = Math.ceil(worth * GOLD_SHARE);
        if (f.spec.chest) {     // (the champion, the warlord)
            this.scene.chests?.drop(x, y, { gold: coin, item: rollLoot(4).item });
            return;
        }
        const gold = inv?.found(coin) ?? coin;
        inv?.loot(gold);
        audio.play('coins');
        fx?.coinBurst(x, y - 14, y + 6);
        this.scene.time.delayedCall(380, () => this._pop(x + 14, y - f.foe.tall + 10, `+${short(gold)} gold`, '#fbf236', 14));
    },

    /** What the cheapest upgrade you could buy next costs (what the demons' gold is reckoned in). */
    _price(ui) {
        return ui?.upgrades?.cheapest() ?? 20;
    },

    /** Everything holds a moment as a blow lands; none once they're gone (a spell's blow landing as you went through a door held the world still). */
    _hitStop(ms = 55) {
        if (this.over || this._freeze > 0) return;
        this._freeze = ms;
        this.scene.anims.pauseAll();
    },

    /** It stops, and flashes red: its blow is coming. */
    _windup(f) {
        f.state = 'windup';
        f.t = f.spec.windup * (f.furious ? f.spec.fury.quicker : 1);
        const slam = f.spec.slam;
        if (slam && (f.met || !f.spec.boss) && (f.swings = (f.swings || 0) + 1) % slam.every === 0) {      // (a boss's on his own ground's fight; a pack's any time)
            f.slam = true;
            f.t = slam.windup;
            audio.play('foe_orc', { volume: 0.8, rate: 0.75 });
        }
        f.foe.walking = false;
        f.foe.halt();
    },

    /** Its blow: it lunges, and lands on you if you're still in reach (a warlock's fire flies where you stood). */
    _foeSwing(f) {
        if (f.slam) return this._slam(f);
        if (f.charging) return this._charge(f);
        const { foe, spec } = f, you = this._you();
        foe.tint(null);
        f.state = 'recover';
        f.dart = false;         // (a wanderer's dart is done: it drifts off again)
        f.t = spec.recover * 0.6;
        f.cd = spec.recover;
        if (!you) return;
        foe.strike(spec.anim, dirOf(you.x - foe.x, you.y - foe.y), () => f.hp > 0);
        if (spec.ranged) {          // a warlock's fire, an archer's arrow (its bow's own twang)
            if (spec.missile !== 'arrow') audio.play('cast', { volume: 0.5 });
            // (an elf's halo about her as she casts, Wesnoth's: faerie fire's about her head, nature's lower)
            const size = spec.scale || 1;
            if (spec.halo) this._fx(spec.halo, foe.x, foe.y - (spec.halo === 'nature-halo' ? 26 : 40) * size, { scale: ELF_FX * size });
            if (spec.beam) {
                this._beam(f, { x: you.x, y: you.y });
                f.t = 600;
                return;
            }
            this.scene.time.delayedCall(250, () => {
                if (f.hp > 0 && this.foes.includes(f) && !this.fallen) this._launch({ x: foe.x, y: foe.y - 26 }, { x: you.x, y: you.y - 18 }, spec.missile || 'fire', 'foe', f.damage, { tint: spec.own ? 0xffffff : spec.tint, scale: spec.halo ? ELF_FX : 1 });
            });
            f.t = 600;
            return;
        }
        audio.play('swing', { volume: 0.7 });
        // (a side-on one lunges straight across)
        const side = spec.side && !(f.cornered > 0);
        const ty = side ? foe.y : you.y, d = Math.hypot(you.x - foe.x, ty - foe.y) || 1;
        const k = Math.min(spec.lunge || 0, Math.max(0, d - 16)) / d;
        const x = foe.sprite.x + (you.x - foe.x) * k, y = foe.sprite.y + (ty - foe.y) * k;
        if (k && this._open(x, y + FEET) && this._mine(f, x, y + FEET)) this.scene.tweens.add({ targets: foe.sprite, x, y, duration: 140 });
        this.scene.time.delayedCall(200, () => {
            const now = this._you();
            if (f.hp <= 0 || !now || !this.foes.includes(f)) return;
            // Cursed (Evil Eye), or swinging at smoke (Smoke Bomb, Vanish): a miss
            if ((f.curse > 0 && Math.random() < f.miss) || this.you.hidden > 0) this.scene.effects.floatText(now.x, now.y - 52, 'Missed', '#c4b59f', 14);
            else if (side ? Math.abs(now.y - foe.y) <= LEVEL + 6 && Math.abs(now.x - foe.x) <= spec.reach + 8
                : Math.hypot(now.x - foe.x, now.y - foe.y) <= spec.reach + 8) this._hurt(this.you, Math.round(f.damage * (0.8 + Math.random() * 0.4)), { x: foe.x, y: foe.y });
            else this.scene.effects.floatText(now.x, now.y - 52, 'Dodged', '#c4b59f', 14);
        });
    },

    /**
     * A blow on you: less half your defence (and a Shield Wall's share, more in a Berserk rage; a ward
     * turns it aside); at no hit points left you fall, and come to where you set out.
     */
    _hurt(m, damage, from) {
        const hero = this.scene.hero, me = this.scene.localPlayer, s = me?.sprite;
        if (!hero.hp || !s || m.guard > 0 || this.fallen || this._held) return;
        if (m.blocks > 0) {             // Protect
            m.blocks--;
            m.guard = GUARD_MS / 2;
            audio.play('block', { volume: 0.7 });
            this._sparkle(s.x, s.y, 0xfff6c0, 10);
            this.scene.effects.floatText(s.x, s.y - OVER_YOU, 'Warded', '#fff6c0', 16);
            return;
        }
        damage = blowTaken(damage, m);         // (less your defence, a Shield Wall's share; more in a Berserk rage)
        const felled = hero.hurt(damage);
        m.guard = GUARD_MS;
        this.scene.effects.floatText(s.x, s.y - OVER_YOU, short(damage), '#ff6a5a', 20);
        me.playSound?.('hurt');
        s.flashHit?.(120);
        this._knock(me, from, KNOCK);
        this.scene.cameras.main.shake(90, 0.004);
        if (!felled) return;
        this.fallen = true;
        this.scene._fallenInField = true;           // (GameScene: you don't walk meanwhile)
        me.setVelocity?.(0, 0);
        me.isAttacking = false;
        this._queued = false;
        this._queuedSpell = null;
        if (availableMoves(me.characterData || {})('hurt')) s.playAnimation('hurt', 'down');
        this.scene.scene.get('UIScene')?.notice?.('You fall...', 2000);
        this.scene.time.delayedCall(FALL_MS, () => this.scene.comeTo?.());
    },

    /** Knock someone (a character: yours or a demon) back from `from` (feet), not into what blocks. */
    _knock(who, from, px) {
        const s = who.sprite, d = Math.hypot(s.x - from.x, s.y + FEET - from.y) || 1;
        const x = s.x + (s.x - from.x) / d * px, y = s.y + (s.y + FEET - from.y) / d * px;
        const f = this.foes.find(f => f.foe === who);       // (a foe kept out of the woods isn't knocked into them)
        if (this._open(x, y + FEET) && !(f?.openLand && this._beyond(x, y + FEET))) this.scene.tweens.add({ targets: s, x, y, duration: 90, ease: 'Quad.easeOut' });
    },

    /** A hero's step in to a swing, as far as open ground goes (`clearStep`): never into the water or rock, where
     * walking can't get you out. */
    _stepIn(s, dx, dy) {
        const { x, y } = clearStep((x, y) => this._open(x, y), { x: s.x, y: s.y + FEET }, dx, dy);
        if (x || y) this.scene.tweens.add({ targets: s, x: s.x + x, y: s.y + y, duration: 110 });
    },

    /**
     * Who a swing goes at: the nearest foe in reach, ahead of them first (a foe behind counts as
     * further off). `reach` for a blow is a little more than its own: they step in to it.
     */
    _aim(m, reach) {
        const me = this._feet(m), [fx, fy] = UNIT[m.who.sprite.currentDirection || 'up'];
        let best = null, bestScore = Infinity;
        for (const f of this.standing) {
            const dx = f.foe.x - me.x, dy = f.foe.y - me.y, d = Math.hypot(dx, dy);
            if (d > reach) continue;
            const ahead = d < 1 || (dx * fx + dy * fy) / d >= AIM;
            const score = ahead ? d : d * 1.8;
            if (score < bestScore) {
                best = f;
                bestScore = score;
            }
        }
        return best;
    },

    /** A swing or a shot at whoever's in reach. */
    _swing(m, yours = false) {
        const who = m.who;
        const ranged = m.ranged;
        const f = this._aim(m, ranged ? SHOT_REACH : REACH + LUNGE);
        const me = this._feet(m);
        if (f) {
            who.sprite.setDirection(dirOf(f.foe.x - me.x, f.foe.y - me.y));
            const d = Math.hypot(f.foe.x - me.x, f.foe.y - me.y);
            if (!ranged && d > REACH - 6) {         // just out of reach: step in to it
                const k = Math.min(LUNGE, d - REACH + 10) / d;
                this._stepIn(who.sprite, (f.foe.x - me.x) * k, (f.foe.y - me.y) * k);
            }
        }
        who.shotRange = ranged ? 0.01 : undefined;          // (its own arrow flies only the way it faces: ours flies at them)
        who.playAttack(yours ? () => this.scene.emitAttack() : undefined);
        who.shotRange = undefined;
        if (ranged) {
            if (f) this.scene.time.delayedCall(200, () => this._shoot(m, f, 'arrow'));
            return;
        }
        // The blow lands on what's before them when it comes down (it may have moved)
        this.scene.time.delayedCall(SWING_HIT_MS, () => {
            if (this.over || m.out) return;
            const at = this._feet(m), [fx, fy] = UNIT[who.sprite.currentDirection || 'up'];
            const struck = this.standing.filter(o => {
                const dx = o.foe.x - at.x, dy = o.foe.y - at.y, d = Math.hypot(dx, dy);
                return d <= REACH + 6 && (d < 16 || (dx * fx + dy * fy) / d >= AIM * 0.8);
            }).slice(0, 2);
            if (!struck.length) {
                if (yours) audio.play('swing', { volume: 0.4 });
                return;
            }
            for (const o of struck) this._strikeFoe(o, this._blow(m), at);
        });
    },

    /** A shot flying from you at a foe (as fast as an arrow, or a bolt): it strikes the first foe it meets. */
    _shoot(m, f, kind, damage = null) {
        if (this.over || m.out) return;
        const from = this._feet(m), to = { x: f.foe.x, y: f.foe.y - 18 };
        this._launch({ x: from.x, y: from.y - 22 }, to, kind, 'party', damage ?? this._blow(m));
    },

    /** Something flying: an arrow, or fire (yours, or a warlock's). It goes the way it was aimed, to its range. */
    _launch(from, to, kind, side, damage, { scale = 1, trail = null, reach = SHOT_REACH + 80, speed = null, onHit = null, tint = null, home = null } = {}) {
        const a = Math.atan2(to.y - from.y, to.x - from.x);
        speed ??= kind === 'arrow' ? (side === 'foe' ? FOE_ARROW : ARROW_SPEED) : BOLT_SPEED;
        let sprite, glow = null;
        if (kind === 'arrow' && this.scene.textures.exists('arrow-projectile')) {
            sprite = this.scene.add.sprite(from.x, from.y, 'arrow-projectile', 3 * 13 + 5).setRotation(a);
            // (a foe's twang; yours played as you drew, and twice a shot grated, the user's)
            if (side !== 'party') audio.play('bow', { volume: 0.5 });
        } else if (ELF_BOLTS.has(kind)) {           // an elf's, Wesnoth's own: faerie fire's bolt pointing its way in its glow, vines and thorns as they're drawn
            sprite = this.scene.add.sprite(from.x, from.y, 'spell-fx').play(`spell-fx-${kind}`).setScale(scale);
            if (kind === 'ice-missile') {
                sprite.setRotation(a + Math.PI / 2);
                glow = this.scene.add.sprite(from.x, from.y, 'spell-fx').play('spell-fx-ice-halo').setScale(scale * 0.6).setDepth(32);
            }
            audio.play('zap', { volume: 0.5 });
        } else {
            const anim = kind === 'fire-missile' ? 'spell-fx-fire-missile' : 'spell-fx-fireball';
            sprite = this.scene.add.sprite(from.x, from.y, 'spell-fx').play(anim).setRotation(a + Math.PI / 2).setScale(scale);
            if (side === 'foe') sprite.setTint(0xb070ff);
            if (!onHit) audio.play('zap', { volume: 0.5 });
        }
        sprite.setDepth(32);
        if (tint) sprite.setTint(tint);
        this.shots.push({ sprite, glow, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, left: reach, side, damage, kind, trail, onHit, home, speed, tint });
    },

    _fly(dt) {
        for (const s of this.shots) {
            if (s.done) continue;
            if (s.home?.hp > 0) {       // (a missile that never misses turns after its foe)
                const want = Math.atan2(s.home.foe.y - 18 - s.sprite.y, s.home.foe.x - s.sprite.x);
                const now = Math.atan2(s.vy, s.vx), turn = Phaser.Math.Angle.Wrap(want - now);
                const a = now + Phaser.Math.Clamp(turn, -6 * dt, 6 * dt);
                s.vx = Math.cos(a) * s.speed;
                s.vy = Math.sin(a) * s.speed;
                s.sprite.setRotation(s.kind === 'arrow' ? a : a + Math.PI / 2);
            }
            const step = Math.hypot(s.vx, s.vy) * dt;
            s.sprite.x += s.vx * dt;
            s.sprite.y += s.vy * dt;
            s.glow?.setPosition(s.sprite.x, s.sprite.y);
            s.left -= step;
            if (s.trail) {          // a spell's fire trails sparks
                this.sparks.setParticleTint(s.trail);
                this.sparks.emitParticleAt(s.sprite.x, s.sprite.y, 1);
            }
            const near = (x, y) => Math.hypot(s.sprite.x - x, s.sprite.y - (y - 18)) < 16;
            if (s.side === 'party') {
                const f = this.standing.find(o => near(o.foe.x, o.foe.y));
                if (f) {
                    s.done = true;
                    const where = { x: s.sprite.x - s.vx * 0.1, y: s.sprite.y + 18 - s.vy * 0.1 };
                    if (s.onHit) s.onHit(f, where);
                    else {
                        if (s.kind !== 'arrow') this._fx('fireball-impact', f.foe.x, f.foe.y, { origin: 0.75 });
                        this._strikeFoe(f, s.damage, where);
                    }
                }
            } else {
                const m = this.fighting.find(o => near(o.who.sprite.x, o.who.sprite.y + FEET));
                if (m) {
                    s.done = true;
                    if (s.kind === 'ice-missile') this._fx('ice-burst', s.sprite.x, s.sprite.y, { scale: s.sprite.scale });       // (faerie fire bursts; Wesnoth's vines and thorns just strike)
                    else if (s.kind !== 'arrow' && !ELF_BOLTS.has(s.kind)) this._fx('fireball-impact', m.who.sprite.x, m.who.sprite.y + FEET, { origin: 0.75, tint: s.tint });      // (a water elemental's bursts in water's colour)
                    this._hurt(m, s.damage, { x: s.sprite.x - s.vx * 0.1, y: s.sprite.y + 18 - s.vy * 0.1 });
                }
            }
            if (s.left <= 0 || s.sprite.x < -20 || s.sprite.x > this.width + 20 || s.sprite.y < -20 || s.sprite.y > this.height + 20) s.done = true;
            if (s.done) {
                s.sprite.destroy();
                s.glow?.destroy();
            }
        }
        this.shots = this.shots.filter(s => !s.done);
    },

    /**
     * A melee spell's swing: bigger (they swell as they swing it), sparks of its colour along the arc,
     * and `onHit(struck)` with every foe before them when it comes down.
     */
    _bigSwing(m, colour, yours, onHit, { aim = true, round = false } = {}) {
        const who = m.who, s = who.sprite;
        if (aim) {
            const f = this._aim(m, this.MELEE_REACH + 20);
            if (f) {
                const me = this._feet(m), d = Math.hypot(f.foe.x - me.x, f.foe.y - me.y);
                s.setDirection(dirOf(f.foe.x - me.x, f.foe.y - me.y));
                if (d > REACH - 6) {
                    const k = Math.min(LUNGE + 16, d - REACH + 10) / d;
                    this._stepIn(s, (f.foe.x - me.x) * k, (f.foe.y - me.y) * k);
                }
            }
        }
        who.isAttacking = false;
        who.playAttack(yours ? () => this.scene.emitAttack() : undefined);
        this._swell(m, colour);
        this.scene.time.delayedCall(SWING_HIT_MS + 20, () => {
            if (this.over || m.out) return;
            const at = this._feet(m), [ux, uy] = UNIT[s.currentDirection || 'up'];
            const struck = this.standing.filter(o => {
                const dx = o.foe.x - at.x, dy = o.foe.y - at.y, d = Math.hypot(dx, dy);
                return round ? d <= REACH * 1.8 : d <= REACH * 1.5 && (d < 18 || (dx * ux + dy * uy) / d >= AIM * 0.6);
            });
            for (const o of struck) this._sparkle(o.foe.x, o.foe.y - 22, colour, 10);
            onHit(struck);
        });
    },

    _nearestTo(p) {
        return [...this.standing].sort((a, b) => Math.hypot(a.foe.x - p.x, a.foe.y - p.y) - Math.hypot(b.foe.x - p.x, b.foe.y - p.y))[0] || null;
    },

    _dirOf(dx, dy) { return dirOf(dx, dy); },

    _castNow(m, spell, at, yours) {
        if (yours) this._shakeFor(spell);
        ACTION_SPELLS[spell.kind].run.call(this, m, spell, at, yours);
    },

    _no(words) {
        audio.play('error', { volume: 0.5 });
        this.say(words, 1600);
    },

    /**
     * A White Mage's beam of light (Wesnoth's, from the heavens): where you stood glows gold as it gathers, then it
     * falls there, striking you if you're still within its `radius`; stepped out, you're clear of it.
     */
    _beam(f, at) {
        const { radius, delay } = f.spec.beam;
        const g = this._live(this.scene.add.graphics().setDepth(FX_DEPTH - 1));
        this.scene.tweens.addCounter({ from: 0, to: 1, duration: delay, onUpdate: tw => {
            if (!g.active) return;
            const k = tw.getValue();
            g.clear();
            g.fillStyle(0xffe680, 0.1 + 0.25 * k).fillEllipse(at.x, at.y, radius * 2, radius * 1.2);
            g.lineStyle(2, 0xfff2b0, 0.4 + 0.5 * k).strokeEllipse(at.x, at.y, radius * 2, radius * 1.2);
        } });
        this.scene.time.delayedCall(delay, () => {
            g.destroy();
            if (f.hp <= 0 || !this.foes.includes(f) || this.fallen) return;
            this._fx('light-beam', at.x, at.y + 6, { origin: 1, scale: 0.6 });
            audio.play('zap', { volume: 0.6, rate: 0.8 });
            const now = this._you();
            if (!now) return;
            if (Math.hypot(now.x - at.x, (now.y - at.y) * 1.6) <= radius && !(this.you.hidden > 0)) this._hurt(this.you, f.damage, at);
            else this.scene.effects.floatText(now.x, now.y - 52, 'Dodged', '#c4b59f', 14);
        });
    },

    /**
     * What spells leave on people as the fight goes on: on foes, slowed, marked, cursed, fleeing,
     * poisoned (a blow of it every second); on yours, warded, raging, hidden. Each runs down, and
     * shows while it lasts (motes of its colour, now and then; the hidden see-through).
     */
    _statuses(delta) {
        const puff = (this._puffT = (this._puffT || 0) + delta) >= 260;
        if (puff) this._puffT = 0;
        for (const f of this.standing) {
            for (const k of ['slow', 'mark', 'curse', 'fear']) if (f[k] > 0) f[k] -= delta;
            if (puff) {
                const colour = f.poison ? 0x99e550 : f.slow > 0 ? 0x9fd0ff : f.curse > 0 || f.fear > 0 ? 0xb070ff : f.mark > 0 ? 0xff5050 : null;
                if (colour) this._rise(f.foe.x, f.foe.y - 8, colour, 2);
            }
            if (f.poison) {
                f.poison.t -= delta;
                if ((f.poison.tick -= delta) <= 0) {
                    f.poison.tick = 1000;
                    f.hp = Math.max(0, f.hp - f.poison.dmg);
                    this._pop(f.foe.x, f.foe.y - f.foe.tall, short(f.poison.dmg), '#99e550', 16);
                    if (f.hp <= 0) this._slay(f);
                }
                if (f.poison.t <= 0) f.poison = null;
            }
        }
        for (const m of this.party) {
            if (m.ward > 0) m.ward -= delta;
            if (m.blockT > 0 && (m.blockT -= delta) <= 0) m.blocks = 0;
            if (m.rage && (m.rage.t -= delta) <= 0) m.rage = null;
            if (m.hidden > 0 && (m.hidden -= delta) <= 0) m.ambush = 0;
            if (!m.fallen && (m.hidden > 0) !== !!m.seeThrough) {        // (only as it starts and ends: other fades are tweens)
                m.seeThrough = m.hidden > 0;
                m.who.sprite.setAlpha(m.seeThrough ? 0.35 : 1);
            }
            if (puff && !m.out) {
                const s = m.who.sprite;
                if (m.ward > 0 || m.blocks > 0) this._rise(s.x, s.y + 10, 0xfff6c0, 2);
                if (m.rage) this._rise(s.x, s.y + 10, m.rage.colour, 2);
            }
        }
    },

    /** Healing light on whoever's worst hurt. */
    _mend(m, them, mend = 6 + (m.spellPower || 0)) {
        m.healCd = 5000;
        m.who.playCast();
        audio.play('holy', { volume: 0.7 });
        const s = them.who.sprite;
        this._fx('healing', s.x, s.y);
        this.motes.setParticleTint(SPELL_COLOURS.MEND);
        this.motes.explode(14, s.x, s.y + 14);
        this.glints.setParticleTint(0xc8ffc8);
        this.glints.explode(6, s.x, s.y);
        them.life.now = Math.min(them.life.max, them.life.now + mend);
        this.scene.effects.floatText(s.x, s.y - OVER_YOU, `+${short(mend)}`, '#7ee07e', 20);
    },

    _feet(m) { return { x: m.who.sprite.x, y: m.who.sprite.y + FEET }; },

    /** How hard your blow lands (your attack, give or take), times `mult`: harder in a rage (Berserk), and from hiding
     * (Vanish), which brings you out of it. */
    _blow(m, mult = 1) {
        let k = m.rage?.hit || 1;
        if (m.ambush) {
            k *= m.ambush;
            m.ambush = 0;
            m.hidden = 0;
        }
        return this._plainBlow(m, mult * k);
    },

    /** Your blow without what a rage or an ambush adds (a poison's strength). */
    _plainBlow(m, mult = 1) {
        const attack = m.attack ?? (this.scene.scene.get('UIScene')?.inventory?.stats?.attack || 5);
        return Math.max(1, Math.round(attack * mult * (0.6 + Math.random() * 0.8)));
    },

    /** A spell's blow: its power with the caster's, or their blow times its `mult`, with little to chance. */
    _spellBlow(m, at) {
        if (at.power) return at.power + (m.spellPower || 0);
        const attack = m.attack ?? (this.scene.scene.get('UIScene')?.inventory?.stats?.attack || 5);
        return Math.max(1, Math.round(attack * at.mult * (0.9 + Math.random() * 0.2)));
    },
};
