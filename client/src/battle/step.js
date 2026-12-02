/**
 * How far a hero's step in to a swing can go: as much of (dx, dy) from `from` as stays on open ground the whole
 * way (`open(x, y)` asked of the feet), never into water or rock, nor over a strip of it. The user, December 2026:
 * swinging a mace at a foe across the water on the point below Highmarket, the step in put them in the river, and
 * walking couldn't get them out (Overworld.collide takes back every step that ends blocked).
 */
const SAMPLE = 4;       // px between the points looked at along the way

export function clearStep(open, from, dx, dy) {
    const len = Math.hypot(dx, dy);
    if (!len) return { x: 0, y: 0 };
    const n = Math.ceil(len / SAMPLE);
    let k = 0;
    for (let i = 1; i <= n; i++) {
        const t = i / n;
        if (!open(from.x + dx * t, from.y + dy * t)) break;
        k = t;
    }
    return { x: dx * k, y: dy * k };
}
