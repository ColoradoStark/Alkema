// What a hero has done, kept with them (their save's `flags`): the dungeons' gates opened and chests drained, the
// hoards taken, the tutorials seen, and the road's zones cleared, and what follows from them (which zone hunts you,
// where you come to fallen). Draws nothing, so it's tested without a browser (tests/unit/progress.test.js); the
// GameScene holds the hero's (`scene.progress`), and everything else asks it rather than spelling out a flag.
import { ORDER } from './battle/zones.js';
import { WORLD } from './world/places.js';
import ROUTE from './battle/route.json';

/**
 * The cities you come to fallen, each with the zone whose boss reaches it (the user's, 30 November 2026: Riverhold at
 * first, then Highmarket, then Stonebridge, the further you get): route.json's `start`, then each zone's `comeTo`.
 */
const CITIES = [[ROUTE.start, null], ...ROUTE.zones.filter(z => z.comeTo).map(z => [z.comeTo, `z${z.zone}`])];

export class Progress {
    /** `flags` as kept; `save(flags)` keeps them, `onSet(flag)` hears each newly set. */
    constructor(flags = {}, { save = () => {}, onSet = () => {} } = {}) {
        this.flags = { ...flags };
        this._save = save;
        this.onSet = onSet;
    }

    has(flag) {
        return !!this.flags[flag];
    }

    /** A condition ('flag' or '!flag', a dungeon's or a town's) holds. */
    holds(when) {
        return when.startsWith('!') ? !this.has(when.slice(1)) : this.has(when);
    }

    /** Set a flag for good, and keep it. True if it's new. */
    set(flag) {
        if (!flag || this.has(flag)) return false;
        this.flags[flag] = true;
        this._save({ ...this.flags });
        this.onSet(flag);
        return true;
    }

    /**
     * A zone you've cleared: its boss felled. Only that (the user's, November 2026: a hero as strong as he's made for
     * counted too, and they walked past the Meadowlands' boss).
     */
    cleared(zone) {
        return this.has(`cleared-${zone}`);
    }

    /** Its boss felled: true the first time. */
    clear(zone) {
        return this.set(`cleared-${zone}`);
    }

    /**
     * Do a zone's packs hunt you in it? One on the road (`ORDER`), not cleared, the zone before it cleared (till then its
     * wardens keep you out, and the land behind them is no hunting ground).
     */
    hunting(zone) {
        const k = ORDER.indexOf(zone);
        return k >= 0 && !this.cleared(zone) && (k === 0 || this.cleared(ORDER[k - 1]));
    }

    /** Where you come to fallen: below the last city you've reached on the road, where you stand coming out of it. */
    comeTo() {
        const [name] = CITIES.findLast(([, after]) => !after || this.cleared(after));
        const city = WORLD.places.find(p => p.name === name);
        return { x: city.x, y: city.y };
    }
}
