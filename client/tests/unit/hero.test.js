// The hero being played (hero.js): their hit points and magic, and keeping them.
import { describe, test, expect } from 'vitest';
import { Hero, MP_BACK_MS } from '../../src/hero.js';

/** A hero started with `hp` of 20 hit points and 10 magic, what they keep. */
function hero(saved = {}) {
    const kept = [];
    const h = new Hero(saved, fields => kept.push(fields));
    h.start(20, 10);
    return { h, kept };
}

describe('Hero', () => {
    test('nothing to show till the realm has reckoned their stats', () => {
        const h = new Hero();
        expect([h.hp, h.mp, h.spend(1)]).toEqual([null, null, false]);
        h.follow(30, 5);
        h.mend();
        h.magicBack(1e9, true);
        expect(h.hp).toBe(null);
    });

    test('they join with the hit points their save kept, and magic full', () => {
        expect(hero({ hp: 7 }).h.hp).toEqual({ now: 7, max: 20 });
        expect(hero().h.mp).toEqual({ now: 10, max: 10 });
    });

    test('a blow hurts them, and fells them at none; hit points kept as they change, once', () => {
        const { h, kept } = hero();
        expect(h.hurt(15)).toBe(false);
        h.follow(20, 10);
        h.follow(20, 10);
        expect(kept).toEqual([{ hp: 5 }]);
        expect(h.hurt(15)).toBe(true);
        expect(h.hp.now).toBe(0);
    });

    test('their most grown, as hurt as they were; Focus adds its magic', () => {
        const { h } = hero({ hp: 5 });
        h.follow(68, 14);
        expect(h.hp).toEqual({ now: 53, max: 68 });
        expect(h.mp).toEqual({ now: 14, max: 14 });
    });

    test("magic spent, given back, and coming back a point at a time", () => {
        const { h } = hero();
        expect(h.spend(8)).toBe(true);
        expect(h.spend(8)).toBe(false);
        h.refund(20);
        expect(h.mp.now).toBe(10);
        h.spend(3);
        h.magicBack(MP_BACK_MS.fighting - 1, true);
        h.magicBack(MP_BACK_MS.resting - 1, false);
        expect(h.mp.now).toBe(7);           // (time out of a fight doesn't hurry it in one)
        h.magicBack(1, true);
        expect(h.mp.now).toBe(8);
        h.magicBack(MP_BACK_MS.resting / 2, false, 2);       // (Second Wind)
        expect(h.mp.now).toBe(9);
    });

    test('mended: hit points full, and magic too unless only come to', () => {
        const { h } = hero();
        h.hurt(19); h.spend(10);
        h.mend(false);
        expect([h.hp.now, h.mp.now]).toEqual([20, 0]);
        h.mend();
        expect(h.mp.now).toBe(10);
    });

    test('their flags kept with their save, under `flags`', () => {
        const { h, kept } = hero({ flags: { 'gw-key': true } });
        h.progress.set('tut-upgrade');
        expect(kept).toEqual([{ flags: { 'gw-key': true, 'tut-upgrade': true } }]);
    });
});
