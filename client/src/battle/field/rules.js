// The overworld fight's numbers and rules (FieldDemons.js and its parts in this folder): how near, how far, how
// fast, how hard; the packs and where each foe stands; what a foe is made for and worth.

import { Orc } from '../FieldOrcs.js';
import { BAND_KINDS, BAND_HITS, BAND_HURTS, BAND_PAY, BANDS, loadBand, forgetBand, climbOf, sheetOf } from '../Bands.js';
import { Ship } from '../../world/Ship.js';
import { packEssence } from '../zones.js';

export const FEET = Ship.BELOW_HERO;

// How each fights out here, how many of its zone's hero's blows it takes and how much of their hit points its blow
// (Bands.js, by its Wesnoth level), and what it's worth (`bounty`, off a climb)
export const KINDS = BAND_KINDS, HITS = BAND_HITS, HURTS = BAND_HURTS, PAY = BAND_PAY;
// (the user never fell below 80% at a third of HURTS, October 2026: a fight on the road should be one you can lose)
const SOFTER = 1.4;             // every blow 30% less than HURTS says (the user's, October 2026: the packs coming round them made it much harder), then twice that (the user's, November 2026: they didn't hurt enough)
const COMBO_STEP = 0.25, COMBO_MAX = 3;     // each kill in it pays a quarter more, up to three times
const TIER_END = 2.5;           // the last pack, by Dunmere, is this much tougher (and richer) than the first
export const TILE = 32;
export const LOOK_MS = [1000, 2000];   // which it sees only now and then, as it chases (the user's: once a second or two is enough)
export const REACH = 40, LUNGE = 26, SHOT_REACH = 220;     // a blow's reach (feet to feet), a swing a little further off stepping you in to it; a shot's
export const ARROW_SPEED = 320, BOLT_SPEED = 180;
export const KNOCK = 12;
export const BODY = 22;

// Foes at the heroes' height as Wesnoth drew them, some a little bigger (`scale` in Bands.js), a boss up to twice
// (the user's, November 2026: every foe twice the size was far too big); bodies keep apart by their size (BODY at 1)
export const FOE_SCALE = 1;

export const LEVEL = 12;               // a side-on foe swings at you only this near level with you (and misses you this far off it)

// How each in a pack comes at you (the user's, after Pac-Man's ghosts: one pursues, one cuts you off, one
// gets round you, one wanders and darts in), by its place among its pack's fighters (casters keep back)
export const ROLES = ['chaser', 'flanker', 'ambusher', 'wanderer', 'flanker', 'ambusher'];

// The first area's guards warn before they fight (the user's, November 2026: stepping into the wood by night, they
// were killed before they knew it): a wood's guard lets you NOTICE_DEEP tiles in, where its gloom begins (the user's:
// at the very edge was still too near); then, within BAR_DEEP tiles of its edge, or of where you crossed into a guarded
// zone, a guard comes and stands before you, warns you off, and doesn't strike; further in, it fights
export const BAR_DEEP = 4;

export const NOTICE_DEEP = 2;
export const BAR_HOLD_MS = 700;         // ...and stays so, this long after you last pressed on

// The packs, zone by zone (Bands.js): each zone's a climb, its `step`th pack the `step`th up it
export const PACKS = Object.entries(BANDS).flatMap(([family, packs]) =>
    packs.map((p, k, all) => ({ ...p, family, tier: 1 + (TIER_END - 1) * k / Math.max(1, all.length - 1), step: p.step ?? k })));

/** Each zone's bodies: its sheets loaded and let go, and one made (feet at x, y). */
export const FAMILIES = Object.fromEntries(Object.keys(BANDS).map(zone => [zone, {
    load: (scene, boss) => loadBand(scene, zone, boss),
    forget: (scene) => forgetBand(scene, zone),
    make: (scene, x, y, kind, spec) => new Orc(scene, x, y, sheetOf(kind), spec.label),
    sheet: sheetOf,
    climb: climbOf(zone),
    until: BANDS[zone][0]?.until,       // (a zone's wardens: there till the zone before it is cleared)
}]));

const AROUND = [[0, 0], [-36, -18], [36, -18], [-30, 30], [30, 30], [0, -44]];    // where a pack's members stand about its spot

/** Each foe in every zone, a place for each: { x, y (feet, before they're stood clear of rock), kind, family, pack, tier, i }. */
export const PLACES = PACKS.flatMap((p, pack) => p.band.map((kind, k) => ({
    x: p.at[0] + AROUND[k][0], y: p.at[1] + AROUND[k][1], kind, family: p.family, pack, tier: p.tier, step: p.step ?? 0,
    role: KINDS[kind].ranged ? 'caster' : ROLES[p.band.slice(0, k).filter(o => !KINDS[o].ranged).length % ROLES.length],
    lair: !!p.lair,
}))).map((p, i) => ({ ...p, i }));

/**
 * A foe made for a hero ({attack, hp: max hit points, defence}: its zone's, `ZONES`) `tier` along the road (or, on a
 * climb, `step` packs up it): its hit points and blow.
 */
export function numbers(kind, tier, hero, step = 0) {
    const attack = Math.max(1, hero.attack || 5), hp = Math.max(10, hero.hp || 30), c = hero.climb;
    const more = c ? c.hp ** step : tier, harder = c ? c.hurt ** step : Math.sqrt(tier);
    return {
        hp: Math.max(4, Math.round(HITS[kind] * attack * more)),
        // (your defence takes half of itself off a blow, `_hurt`: given back here, as it's made for that hero's; a
        // quarter given back rounded a weak hero's fury down to a fortieth of their hit points)
        damage: Math.max(1, Math.round(HURTS[kind] * SOFTER * hp * harder)) + Math.floor((hero.defence || 0) / 2),
    };
}

/** A climb's foe's share of its pack's gold, `combo` kills in a row. */
export function climbBounty(kind, place, combo = 1) {
    const band = PACKS[place.pack].band, all = band.reduce((n, k) => n + HITS[k], 0);
    return Math.max(1, Math.round(packEssence(FAMILIES[place.family].climb || place.family, place.step) * HITS[kind] / all * Math.min(COMBO_MAX, 1 + COMBO_STEP * (combo - 1))));
}

/** The gold a `kind` is worth `tier` along the road, the cheapest next upgrade costing `price`, `combo` kills in a row. */
export function bounty(kind, tier, price, combo = 1) {
    return Math.max(1, Math.round(price * PAY[kind] * tier * Math.min(COMBO_MAX, 1 + COMBO_STEP * (combo - 1))));
}

