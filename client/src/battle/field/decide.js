// The overworld fight's decisions as plain functions of what they're given (FieldDemons.js and its parts ask them):
// which way a foe faces, how hard a blow lands on you, how a combo runs, a way round rock, a boss's ground, which
// pack hunts you next, whether a felled one comes back, a climb's next step. Draws nothing, holds nothing: tested
// without a browser (tests/unit/field.test.js).

/** The way to face going (dx, dy). */
export const dirOf = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));

const TURN_HOLD = 1.5;          // it keeps facing its way till another is this much more its way (near a diagonal it flickered)

/** The way to face going (dx, dy), from facing `was`: kept while it's still nearly as much that way. */
export const steadyDir = (was, dx, dy) => {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (was === (dx < 0 ? 'left' : 'right') && ax * TURN_HOLD >= ay) return was;
    if (was === (dy < 0 ? 'up' : 'down') && ay * TURN_HOLD >= ax) return was;
    return dirOf(dx, dy);
};

/**
 * A blow of `damage` on you (`m`, as the fight sees you): less half your defence, less a Shield Wall's share (`ward`,
 * `wardCut`), more in a Berserk rage (`rage.hurt`); never less than one.
 */
export function blowTaken(damage, m) {
    damage = Math.max(1, damage - Math.floor((m.defence || 0) / 2));
    if (m.ward > 0) damage = Math.max(1, Math.round(damage * (1 - m.wardCut)));
    if (m.rage) damage = Math.round(damage * (m.rage.hurt || 1));
    return damage;
}

/** Kills in a row after one at `now`: one more if within `within` ms of the last (at `last`), else a new run. */
export function comboAfter(combo, last, now, within) {
    return now - last <= within ? combo + 1 : 1;
}

/**
 * A way on foot from `a` to `b` (feet) where `walk(x, y)` says feet may go, as points to walk through, or null if
 * there's none near: a search on a grid of `cell` squares, no further than `reach` beyond the two.
 */
export function findRoute(a, b, reach, walk, cell) {
    const G = cell, at0 = (p) => [Math.round(p.x / G), Math.round(p.y / G)];
    const [sx, sy] = at0(a), [tx, ty] = at0(b), pad = Math.ceil(reach / G);
    const x0 = Math.min(sx, tx) - pad, y0 = Math.min(sy, ty) - pad, w = Math.abs(sx - tx) + 2 * pad + 1, h = Math.abs(sy - ty) + 2 * pad + 1;
    const from = new Int32Array(w * h).fill(-2), at = (x, y) => (y - y0) * w + (x - x0);
    const ok = (x, y) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && from[at(x, y)] === -2 && walk(x * G, y * G);
    const q = [[sx, sy]];
    from[at(sx, sy)] = -1;
    for (let k = 0; k < q.length; k++) {
        const [x, y] = q[k];
        if (Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1) {
            const path = [];
            for (let i = at(x, y); i >= 0; i = from[i]) path.push({ x: (i % w + x0) * G, y: (Math.floor(i / w) + y0) * G });
            return path.reverse().slice(1);
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (!ok(x + dx, y + dy)) continue;
            from[at(x + dx, y + dy)] = at(x, y);
            q.push([x + dx, y + dy]);
        }
    }
    return null;
}

/**
 * In a boss's fighting ground (`arena` on his pack: his zone's ground within its box, less its `arenaCut`; none, all
 * his zone)? `zoneAt(x, y)` the zone's id there (undefined: none, water), `inWood(x, y)` whether it's in the trees.
 */
export function inArena(pack, x, y, zoneAt, inWood) {
    const box = pack.arena;
    if (box && (x < box[0] || y < box[1] || x > box[2] || y > box[3])) return false;
    const cut = pack.arenaCut;
    if (cut && x >= cut[0] && y >= cut[1] && x <= cut[2] && y <= cut[3]) return false;
    const z = zoneAt(x, y), own = zoneAt(...pack.at);
    // (never another zone's: the user, November 2026, fighting the Ancient Ogre, walked on into the Meadowlands; water,
    // no zone's, his within the box, a bridge over a river and all)
    if (z !== undefined && z !== own) return false;
    if (box && !inWood(x, y)) return true;        // (within its box, open ground out of the wood is his)
    if (pack.openOnly) return false;      // (a clearing his ground, the wood about it the elves': the Market Fields')
    return z !== undefined;
}

/**
 * Which of `foes` hunts you next in zone `fam` (you at `feet`): the nearest standing at its post or gone home, none
 * of a pack already after you (`after`), no boss, no guard, none calmed a while; or null.
 */
export function nextHunter(foes, fam, feet, after) {
    let best = null, near = Infinity;
    for (const f of foes) {
        if (f.family !== fam || f.hp <= 0 || f.spec.boss || f.guard || after.has(f.pack) || (f.state !== 'post' && f.state !== 'home') || f.calm > 0) continue;
        const d = Math.hypot(f.foe.x - feet.x, f.foe.y - feet.y);
        if (d < near) [best, near] = [f, d];
    }
    return best;
}

/**
 * Does a felled pack come back now? Every one of it down (`down`), its last felled `after` ms or more ago (`fellAt`),
 * and its post at least `away` from you and from where you come to fallen (`feet`, `city`).
 */
export function regrows(pack, { fellAt, now, after, down, feet, city, away }) {
    if (pack.lair || pack.guard || fellAt === undefined || now - fellAt < after || !down) return false;
    const [x, y] = pack.at;
    return Math.hypot(x - feet.x, y - feet.y) >= away && Math.hypot(x - city.x, y - city.y) >= away;
}

/**
 * The step up its climb a pack is on (the user's, November 2026: whichever way you go, the next pack you meet is the
 * next one up): the one it was given (`given`, a Map), else how many of its zone's ordered packs have been given one
 * or beaten. `packs` the zone's packs by index; `ordered(k)` whether pack k is on its climb's order; `beaten(k)`.
 */
export function climbStep(k, packs, given, ordered, beaten) {
    if (!ordered(k)) return packs[k].step;
    if (given.has(k)) return given.get(k);
    const fam = packs[k].family;
    return packs.filter((o, j) => o.family === fam && ordered(j) && (given.has(j) || beaten(j))).length;
}
