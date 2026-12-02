import { describe, it, expect } from 'vitest';
import { clearStep } from '../../src/battle/step.js';

// Ground: open land for x < 100, water from 100 on (a shore running north-south).
const open = (x) => x < 100;
const at = (x, y) => open(x, y);

describe('A swing\'s step in never takes you into water', () => {
    it('steps the whole way on open ground', () => {
        expect(clearStep(at, { x: 20, y: 0 }, 26, 0)).toEqual({ x: 26, y: 0 });
    });

    it('stops short at the water\'s edge: a foe across the water', () => {
        const s = clearStep(at, { x: 90, y: 0 }, 26, 0);
        expect(s.x).toBeGreaterThan(0);
        expect(at(90 + s.x, 0)).toBe(true);
    });

    it('doesn\'t step at all with water at your feet', () => {
        expect(clearStep(at, { x: 99.5, y: 0 }, 26, 0)).toEqual({ x: 0, y: 0 });
    });

    it('never hops over a strip of water to land beyond it', () => {
        const strip = (x) => x < 100 || x > 110;     // water from 100 to 110, land again past it
        const s = clearStep(strip, { x: 95, y: 0 }, 26, 0);
        expect(95 + s.x).toBeLessThan(100);
    });
});
