// What a hero has done (progress.js): flags kept with them, and what follows from them.
import { describe, test, expect } from 'vitest';
import { Progress } from '../../src/progress.js';
import { ORDER } from '../../src/battle/zones.js';

describe('Progress', () => {
    test('a flag set is kept, once, and heard', () => {
        const saved = [], heard = [];
        const p = new Progress({ 'gw-key': true }, { save: f => saved.push(f), onSet: f => heard.push(f) });
        expect(p.has('gw-key')).toBe(true);
        expect(p.set('gw-key')).toBe(false);
        expect(p.set('heart-spear')).toBe(true);
        expect(p.set('')).toBe(false);
        expect(saved).toEqual([{ 'gw-key': true, 'heart-spear': true }]);
        expect(heard).toEqual(['heart-spear']);
    });

    test('a kept save is not changed under it', () => {
        const kept = { 'gw-key': true };
        new Progress(kept).set('tut-upgrade');
        expect(kept).toEqual({ 'gw-key': true });
    });

    test("a gate's condition: a flag, or ! a flag", () => {
        const p = new Progress({ open: true });
        expect([p.holds('open'), p.holds('!open'), p.holds('shut'), p.holds('!shut')]).toEqual([true, false, false, true]);
    });

    test("a zone is cleared by its boss felled, and only that (the user's, November 2026: strong as he's made for counted once, and they walked past the Meadowlands' boss)", () => {
        const p = new Progress({ 'cleared-z20': true });
        expect(p.cleared('z20')).toBe(true);
        expect(p.cleared('z19')).toBe(false);
        expect(p.clear('z19')).toBe(true);
        expect(p.clear('z19')).toBe(false);       // (a blessing only the first time)
    });

    test('the zone that hunts you is the first on the road not cleared, and only that', () => {
        const p = new Progress();
        for (const zone of ORDER) {
            expect(ORDER.filter(z => p.hunting(z))).toEqual([zone]);
            p.clear(zone);
        }
        expect(ORDER.filter(z => p.hunting(z))).toEqual([]);
        expect(p.hunting('edge')).toBe(false);
    });
});
