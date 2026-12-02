// The overworld fight's decisions (battle/field/decide.js), without a browser: what field.spec.js sees played out.
import { describe, test, expect } from 'vitest';
import { dirOf, steadyDir, blowTaken, comboAfter, findRoute, inArena, nextHunter, regrows, climbStep } from '../../src/battle/field/decide.js';

describe('Facing', () => {
    test('the way it goes most', () => {
        expect([dirOf(5, 1), dirOf(-5, 1), dirOf(1, 5), dirOf(1, -5)]).toEqual(['right', 'left', 'down', 'up']);
    });

    test('near a diagonal it keeps the way it faced, not flickering between two', () => {
        expect(steadyDir('right', 10, 12)).toBe('right');
        expect(steadyDir('down', 12, 10)).toBe('down');
        expect(steadyDir('right', 10, 20)).toBe('down');
        expect(steadyDir('left', 10, 1)).toBe('right');
    });
});

describe('A blow on you', () => {
    test('less half your defence, never under one', () => {
        expect(blowTaken(20, { defence: 6 })).toBe(17);
        expect(blowTaken(2, { defence: 60 })).toBe(1);
    });

    test('a Shield Wall takes its share, a Berserk rage adds its', () => {
        expect(blowTaken(20, { ward: 1, wardCut: 0.5 })).toBe(10);
        expect(blowTaken(20, { ward: 0, wardCut: 0.5 })).toBe(20);
        expect(blowTaken(20, { rage: { hurt: 1.5 } })).toBe(30);
    });
});

test('a kill within the combo time of the last goes on the run; later, a new one', () => {
    expect(comboAfter(3, 1000, 4000, 4000)).toBe(4);
    expect(comboAfter(3, 1000, 5001, 4000)).toBe(1);
});

describe('A way round', () => {
    // a wall at x 64-96 from y -200 to 200, open everywhere else
    const walk = (x, y) => !(x >= 64 && x <= 96 && Math.abs(y) <= 200);
    test('round a wall, never through it', () => {
        const route = findRoute({ x: 0, y: 0 }, { x: 160, y: 0 }, 512, walk, 16);
        expect(route.length).toBeGreaterThan(10);
        expect(route.every(p => walk(p.x, p.y))).toBe(true);
        expect(Math.hypot(route.at(-1).x - 160, route.at(-1).y)).toBeLessThanOrEqual(32);
    });

    test('none, with the way round further than it looks', () => {
        expect(findRoute({ x: 0, y: 0 }, { x: 160, y: 0 }, 64, walk, 16)).toBe(null);
    });
});

describe("A boss's ground", () => {
    const zoneAt = (x) => (x < 1000 ? 7 : 8), wood = (x, y) => y > 500;
    test('his zone within his box, out of the wood; not over into the next zone, nor in the cut', () => {
        const pack = { at: [100, 100], arena: [0, 0, 1200, 1000], arenaCut: [200, 200, 300, 300] };
        expect(inArena(pack, 150, 150, zoneAt, wood)).toBe(true);
        expect(inArena(pack, 1100, 150, zoneAt, wood)).toBe(false);
        expect(inArena(pack, 250, 250, zoneAt, wood)).toBe(false);
        expect(inArena(pack, -10, 150, zoneAt, wood)).toBe(false);
        expect(inArena(pack, 150, 600, zoneAt, wood)).toBe(true);
        expect(inArena({ ...pack, openOnly: true }, 150, 600, zoneAt, wood)).toBe(false);
    });

    test('with no box, his whole zone', () => {
        expect(inArena({ at: [100, 100] }, 900, 900, zoneAt, wood)).toBe(true);
        expect(inArena({ at: [100, 100] }, 900, 900, () => undefined, wood)).toBe(false);
    });
});

describe('The hunt', () => {
    const foe = (pack, x, more = {}) => ({ family: 'z35', pack, hp: 10, spec: {}, state: 'post', foe: { x, y: 0 }, ...more });
    test("the nearest pack at its post comes; not a boss, a guard, one calmed, one already after you, nor another zone's", () => {
        const foes = [foe(1, 900), foe(2, 300), foe(3, 100, { spec: { boss: true } }), foe(4, 100, { guard: true }), foe(5, 100, { calm: 500 }),
            foe(6, 50), foe(7, 60, { family: 'z28' }), foe(8, 70, { state: 'chase' }), foe(9, 80, { hp: 0 })];
        expect(nextHunter(foes, 'z35', { x: 0, y: 0 }, new Set([6])).pack).toBe(2);
        expect(nextHunter(foes.slice(2), 'z35', { x: 0, y: 0 }, new Set([6]))).toBe(null);
    });

    test('one gone home comes again', () => {
        expect(nextHunter([foe(1, 10, { state: 'home' })], 'z35', { x: 0, y: 0 }, new Set()).pack).toBe(1);
    });
});

describe('A felled pack coming back', () => {
    const pack = { at: [1000, 0] }, base = { fellAt: 0, now: 90000, after: 90000, down: true, feet: { x: 0, y: 0 }, city: { x: 0, y: 5000 }, away: 448 };
    test('once its time is up, every one of it down, you and where you come to well away', () => {
        expect(regrows(pack, base)).toBe(true);
        expect(regrows(pack, { ...base, now: 89999 })).toBe(false);
        expect(regrows(pack, { ...base, down: false })).toBe(false);
        expect(regrows(pack, { ...base, fellAt: undefined })).toBe(false);
        expect(regrows(pack, { ...base, feet: { x: 700, y: 0 } })).toBe(false);
        expect(regrows(pack, { ...base, city: { x: 1000, y: 300 } })).toBe(false);
    });

    test("never a boss's, nor a guard's", () => {
        expect(regrows({ ...pack, lair: true }, base)).toBe(false);
        expect(regrows({ ...pack, guard: true }, base)).toBe(false);
    });
});

describe("A climb's steps", () => {
    const packs = [{ family: 'z35', step: 0 }, { family: 'z35', step: 1 }, { family: 'z35', step: 2 }, { family: 'z35', step: 9 }, { family: 'z28', step: 0 }];
    const ordered = k => k !== 3;
    test('the next pack you take on is the next step up, whichever it is', () => {
        const given = new Map();
        expect(climbStep(2, packs, given, ordered, () => false)).toBe(0);
        given.set(2, 0);
        expect(climbStep(0, packs, given, ordered, () => false)).toBe(1);
        expect(climbStep(2, packs, given, ordered, () => false)).toBe(0);
        expect(climbStep(1, packs, given, ordered, k => k === 0)).toBe(2);
    });

    test("a boss's, a guard's keep their own; another zone's climb is its own", () => {
        expect(climbStep(3, packs, new Map([[0, 0], [1, 1]]), ordered, () => false)).toBe(9);
        expect(climbStep(4, packs, new Map([[0, 0], [1, 1]]), ordered, () => false)).toBe(0);
    });
});
