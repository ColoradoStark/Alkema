// How hard the overworld's foes are, by zone (FieldDemons.js fights them): plain numbers, nothing drawn, so the
// balance can be tested without a browser (tests/unit/zones.test.js).
import { WORLD } from '../world/places.js';

/**
 * How hard each zone is (docs/WORLD.md: by how remote it is and how hostile its climate): its packs are a climb, each
 * made for a hero this strong, not matched to you. Grow, and a zone gets easier.
 */
export const ZONES = {
    // The Saltmere Point (35), below Riverhold where heroes start: the first loop, after Clicker Heroes. Its first pack
    // made for the weakest new hero, each pack up it 2.5 times the health of the one before and its blow twice (at 1.6
    // and 1.5, Clicker Heroes' own, an archer still beat the next unupgraded: the user wants it a wall), paying `essence`
    // times `more` a pack along it: the first falls fast to a new hero, and each after needs what the last paid spent
    // on the Upgrade page, or you die. What it pays grows slowly (the user's, November 2026: the numbers got too big too
    // fast, millions up one road), the upgrades' prices as slowly with it
    z35: { attack: 5, hp: 16, defence: 2, climb: { hp: 2.5, hurt: 2, essence: 36, more: 1.5 } },       // (essence 20% less, the user's, November 2026: powered up too fast; it was 50; then 10% less again, 40 to 36, the user's playing up to Stonebridge)
};
// The Market Fields (28), north of Riverhold up the river road: the next zone (the user's, November 2026: bigger, at
// least twice the foes, and a harder boss you grind a little for). Its climb takes up where the Point's leaves off
// (its first pack made for a hero the Point's seventh pack past its last), fourteen packs a little gentler a step (2.3
// times the health, 1.9 the blow; at the Point's 2.5 and 2 the weakest new hero fell short halfway up), paying as the
// Point's do. Its packs come back a while after they fall (`REGROW_MS`, below): to grind, as Clicker
// Heroes' zones are farmed, for its boss, made for the hero three packs past its last (`BOSS_STEP`): cleared, a hero is
// a tenth to a half of what he's made for; a round or two more of its top two packs and they're there (tests/unit/zones.test.js).
const POINT = ZONES.z35, ON = 7;
ZONES.z28 = {
    attack: POINT.attack * POINT.climb.hp ** ON, hp: POINT.hp * POINT.climb.hurt ** ON, defence: POINT.defence,
    climb: { hp: 2.3, hurt: 1.9, essence: POINT.climb.essence * POINT.climb.more ** ON, more: 1.5 },
};

// The road on to Stonebridge (the user's, November 2026: zones 20 and 19, two boss fights and a lot of levelling up),
// each zone's climb taking up where the last's boss leaves off (its first pack the step past him), as the Market
// Fields' does, and as gentle a step, its packs coming back to grind for its boss, made for the hero three packs past
// its last: the Riverlands (20) over the bridge by Highmarket, sixteen packs; the Meadowlands (19), eighteen.
// Each is made for a hero as strong as that, split between attack and hit points as a new hero's are (`SPLIT`), and
// its packs grow in health and blow alike (each the root of the strength a step asks): the Upgrade page grows your
// attack and hit points about alike, and with health growing 2.3 times a pack and blows 1.9 the two drifted apart
// pack after pack, so by the Riverlands an ogre took 50 to 100 blows and 20 or 30 of its own hardly hurt (the user's,
// November 2026). The strength each pack asks, and so the prices and pay, are as they were.
const SPLIT = POINT.attack / POINT.hp;
const onFrom = (prev, at) => {
    const strength = prev.attack * prev.hp * (prev.climb.hp * prev.climb.hurt) ** at, grow = Math.sqrt(prev.climb.hp * prev.climb.hurt);
    return {
        attack: Math.sqrt(strength * SPLIT), hp: Math.sqrt(strength / SPLIT), defence: prev.defence,
        climb: { ...prev.climb, hp: grow, hurt: grow, essence: prev.climb.essence * prev.climb.more ** at },
    };
};

/**
 * The zone loop's order (docs/zones/loop.md: the same loop for every zone, the user's, November 2026): each zone's climb
 * takes up where the one before's boss leaves off, so the next is too strong for you till you've grown. Nothing else
 * keeps you out of a zone: none is barred, no edge held.
 */
export const ORDER = ['z35', 'z28', 'z20', 'z19', 'z25'];

/** The step a zone's boss is made for: the Point's at its last pack's, the others' three past their last. */
export const BOSS_STEP = { z35: 6, z28: 16, z20: 18, z19: 20, z25: 18 };
// (Stonebridge Heath, 25: the heath road on from the Meadowlands' bridge to the Westmarch, Wesnoth's outlaws, sixteen packs)
for (const [was, is] of [['z28', 'z20'], ['z20', 'z19'], ['z19', 'z25']]) ZONES[is] = onFrom(ZONES[was], BOSS_STEP[was] + 1);

/**
 * The world's edge (docs/zones/loop.md): the guards round the land not built yet, the wood's heart past them, and each
 * zone's warden at its way in till the zone before is cleared, all made on this climb, `EDGE_PAST` packs past the last
 * zone's boss in the loop's order, so however far you've come you've no shot against them (the user's, November 2026:
 * made up the Point's climb, by Sir Aldous they beat the elves and their blows hardly moved the hit points). It moves on
 * as the loop grows.
 */
export const EDGE = 'edge';
const EDGE_PAST = 8;
ZONES[EDGE] = onFrom(ZONES[ORDER.at(-1)], BOSS_STEP[ORDER.at(-1)] + EDGE_PAST);

/**
 * A zone you've cleared: its boss felled (the flag `cleared-<zone>` kept with your hero). Only that (the user's,
 * November 2026: a hero as strong as he's made for counted too, and they walked past the Meadowlands' boss).
 */
export function cleared(fam, flags) {
    return !!flags?.[`cleared-${fam}`];
}

/**
 * A zone's packs come back this long after they fall, you away from them, once every one of them has fallen once
 * (docs/zones/loop.md: what you beat stays beaten till then, so a trip to the healer loses nothing; then you can grind
 * for its boss).
 */
export const REGROW_MS = 90000;

/**
 * Where you come to, fallen (`GameScene.comeTo`, mended wherever you fell): below the last city you've reached on the
 * road, where you stand coming out of it (the user's, 30 November 2026: Riverhold at first, then Highmarket, then
 * Stonebridge, the further you get). A city is reached once the boss at its door has fallen (`after`).
 */
const CITIES = [['Riverhold', null], ['Highmarket', 'z28'], ['Stonebridge', 'z19']];
export function comeToFor(flags) {
    const [name] = CITIES.findLast(([, after]) => !after || cleared(after, flags));
    const city = WORLD.places.find(p => p.name === name);
    return { x: city.x, y: city.y };
}

/** A felled foe's gold, a share of its essence (what pays a healer, shops, chests). */
export const GOLD_SHARE = 0.25 / 0.72;     // (a quarter of what essence paid before it was cut 20% and 10%: gold as it was)

/** The home zone: the Saltmere Point, the first loop (the user's: clear one zone, then grow). */
export const HOME = 35;

/** On a climb, what the `step`th pack up it pays between them (a share each, by how long each takes to fell). */
export function packEssence(fam, step) {
    const c = ZONES[fam].climb;
    return c.essence * c.more ** step;
}

/**
 * How strong (attack times hit points) a hero must be for the `step`th pack up a climb: what its zone's hero is
 * made for, grown as the pack is. Below it, it's too strong for you.
 */
export function strengthFor(fam, step) {
    const z = ZONES[fam], c = z.climb;
    return z.attack * c.hp ** step * z.hp * c.hurt ** step;
}

/**
 * Whether the `step`th pack up a climb is too strong for a hero this strong: short of even what the pack below it
 * was made for (the user's ranger, a third of the second pack's mark, was told so and beat it unupgraded; a whole
 * pack short is what fells you).
 */
export function tooStrong(fam, step, strength) {
    return step > 0 && strength < strengthFor(fam, step - 1);
}
