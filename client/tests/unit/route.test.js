// The road (route.json, docs/zones/loop.md): one file says which zones there are, in what order, and what each brings;
// the climb, the quests, where you come to, the wardens and tools/zonegen.py's layouts all follow it (the user's,
// December 2026: the story's route isn't settled, so changing it should be one edit, not six).
import { describe, test, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import ROUTE from '../../src/battle/route.json';
import MARKET from '../../src/battle/market.json';
import ROAD_PLACES from '../../src/battle/road.json';
import WARDENS from '../../src/battle/wardens.json';
import { WORLD } from '../../src/world/places.js';
import { ORDER, BOSS_STEP, HOME, ZONES } from '../../src/battle/zones.js';
import { ROAD } from '../../src/world/journey.js';
import { Progress } from '../../src/progress.js';
vi.mock('../../src/battle/Foe.js', () => ({ loadFoe() {}, forgetFoe() {} }));
const { BANDS, BAND_KINDS, ZONE_WARDENS, WARDEN_WORDS, wardenOf } = await import('../../src/battle/Bands.js');

const ZONE_NAMES = JSON.parse(readFileSync(new URL('../../assets/world/zones.json', import.meta.url))).zones;
const fam = (z) => `z${z.zone}`;

describe('The route', () => {
    test('every zone on it is one of the drawn zones, once, and every place it names is on the world', () => {
        const ids = ROUTE.zones.map(z => z.zone);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(ZONE_NAMES.some(z => z.id === id), `zone ${id}`).toBe(true);
        const places = WORLD.places.map(p => p.name);
        for (const name of [ROUTE.start, ...ROUTE.zones.flatMap(z => [z.comeTo, z.reach?.place, z.layout.toward]).filter(Boolean)])
            expect(places, name).toContain(name);
    });

    test('every kind it names, in its packs, as its boss and its wardens, is a foe the game knows; its boss is a boss', () => {
        for (const z of ROUTE.zones) {
            for (const kind of [...z.packs.flat(), z.boss, ...(z.wardens || [])]) expect(BAND_KINDS[kind], `${fam(z)}: ${kind}`).toBeDefined();
            expect(BAND_KINDS[z.boss].boss, `${fam(z)}'s boss`).toBe(true);
            expect(z.packs.length).toBeGreaterThan(0);
            expect(z.bossStep).toBeGreaterThanOrEqual(z.packs.length - 1);
        }
    });

    test("what tools/zonegen.py placed matches it (change the route's packs or order: run it again)", () => {
        for (const z of ROUTE.zones) {
            const placed = { fixed: z.layout.at, market: MARKET.packs, road: ROAD_PLACES[fam(z)]?.packs }[z.layout.kind];
            expect(placed?.length, `${fam(z)}'s ${z.layout.kind} places`).toBe(z.packs.length);
        }
        // every zone after the first has its wardens' posts, and nothing else does
        expect(Object.keys(WARDENS).sort()).toEqual(ORDER.slice(1).sort());
    });

    test('the game follows it: the loop\'s order, home, each zone\'s climb, bands, boss, wardens and quest', () => {
        expect(ORDER).toEqual(ROUTE.zones.map(fam));
        expect(HOME).toBe(ROUTE.zones[0].zone);
        for (const z of ROUTE.zones) {
            const f = fam(z);
            expect(ZONES[f], f).toBeDefined();
            expect(BOSS_STEP[f]).toBe(z.bossStep);
            expect(BANDS[f].filter(p => !p.lair).map(p => p.band)).toEqual(z.packs);
            expect(BANDS[f].filter(p => p.lair).map(p => p.band)).toEqual([[z.boss]]);
            if (z.wardens) {
                expect(ZONE_WARDENS[f]).toEqual(z.wardens);
                for (const kind of z.wardens) expect(WARDEN_WORDS[wardenOf(kind)]).toContain(z.warns);
            }
            expect(ROAD.find(s => s.zone === f)?.text).toBe(z.quest);
        }
        // a zone's climb takes up past the one before's boss: each first pack stronger than the last zone's boss
        ORDER.slice(1).forEach((f, k) => {
            const prev = ZONES[ORDER[k]], at = BOSS_STEP[ORDER[k]];
            expect(ZONES[f].attack * ZONES[f].hp).toBeGreaterThan(prev.attack * prev.hp * (prev.climb.hp * prev.climb.hurt) ** at);
        });
    });

    test('the quest steps go zone by zone, each place to reach after the zone that opens onto it', () => {
        const steps = ROAD.map(s => s.zone || s.place);
        expect(steps).toEqual(ROUTE.zones.flatMap(z => [fam(z), ...(z.reach ? [z.reach.place] : [])]));
    });

    test('you come to at the start, then at each city its zone opens, in the route\'s order', () => {
        const at = (name) => { const p = WORLD.places.find(p => p.name === name); return { x: p.x, y: p.y }; };
        const progress = new Progress();
        expect(progress.comeTo()).toEqual(at(ROUTE.start));
        let city = ROUTE.start;
        for (const z of ROUTE.zones) {
            progress.clear(fam(z));
            city = z.comeTo || city;
            expect(progress.comeTo(), fam(z)).toEqual(at(city));
        }
    });
});
