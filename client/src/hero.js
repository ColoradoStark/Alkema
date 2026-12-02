// The hero being played, as every scene sees them: their hit points and magic, what they've done (`progress`), and
// keeping it all with their save. Draws nothing (tests/unit/hero.test.js). The GameScene holds the one hero a page
// plays (`scene.hero`; another hero is another page load); the UIScene shows them, the fight hurts them and spends
// their magic, a healer mends them, each through this rather than through each other.
import { Progress } from './progress.js';

/** A magic point comes back this often: faster in a fight than out of one (hit points only at a healer, the user's). */
export const MP_BACK_MS = { fighting: 3000, resting: 6000 };

/**
 * Your hit points as your most changes (a level bought, gear put on or taken off): you're as hurt as you were, the
 * hit points it adds or takes added to or taken from the ones you have (the user's, November 2026: with only the most
 * raised, upgrading looked like losing health, and the next pack was fought with none of it), never below one. No
 * wound is mended by it: only the healer heals (the user's, earlier in November: a level healed you).
 */
export function lifeAfter(hp, max) {
    return { now: Math.max(1, Math.min(max, hp.now + max - hp.max)), max };
}

/**
 * The hit points you join with: what your save kept (`hp`, the user's: coming back to the game filled them), held
 * to your most; a new hero, or a save from before it was kept, full. Fallen as you left, you come to with one.
 */
export function lifeAtStart(saved, max) {
    return { now: Number.isFinite(saved) ? Math.max(1, Math.min(Math.round(saved), max)) : max, max };
}

export class Hero {
    /** `saved` the save's data as kept; `save(fields)` keeps some of it (account.updateProgress). */
    constructor(saved = {}, save = () => {}) {
        this._saved = saved;
        this._save = save;
        this.progress = new Progress(saved.flags, { save: flags => save({ flags }) });
        this.hp = null;         // (till the realm's reckoned their stats: start)
        this.mp = null;
        this._mpT = { fighting: 0, resting: 0 };      // (each its own count: time out of a fight doesn't hurry it in one)
    }

    /** Their stats reckoned: hit points as their save kept them, magic full. */
    start(hpMax, mpMax) {
        this.hp = lifeAtStart(this._saved.hp, hpMax);
        this._hpKept = this.hp.now;
        this.mp = { now: mpMax, max: mpMax };
        this._mpMax = mpMax;
    }

    /**
     * Their stats changed (a level bought, gear put on or off): their hit points as `lifeAfter` says, their magic as
     * much more or less as the most changed (Focus); hit points that changed are kept with their save.
     */
    follow(hpMax, mpMax) {
        if (!this.hp) return;
        if (hpMax && hpMax !== this.hp.max) Object.assign(this.hp, lifeAfter(this.hp, hpMax));
        if (mpMax !== undefined && mpMax !== this._mpMax) {
            const more = mpMax - (this._mpMax ?? mpMax);
            this._mpMax = mpMax;
            this.mp.max = Math.max(0, this.mp.max + more);
            this.mp.now = Math.max(0, Math.min(this.mp.max, this.mp.now + more));
        }
        if (this.hp.now !== this._hpKept) {
            this._hpKept = this.hp.now;
            this._save({ hp: this.hp.now });
        }
    }

    /** A blow on them: true if it felled them. */
    hurt(damage) {
        this.hp.now = Math.max(0, this.hp.now - damage);
        return this.hp.now <= 0;
    }

    /** Spend magic (a spell cast); false if there isn't enough. */
    spend(n) {
        if (!this.mp || this.mp.now < n) return false;
        this.mp.now -= n;
        return true;
    }

    /** Magic spent on a spell that didn't go, back. */
    refund(n) {
        if (this.mp) this.mp.now = Math.min(this.mp.max, this.mp.now + n);
    }

    /** Hit points full (come to, fallen), and magic too (a healer, the font). */
    mend(magic = true) {
        if (this.hp) this.hp.now = this.hp.max;
        if (magic && this.mp) this.mp.now = this.mp.max;
    }

    /**
     * `delta` ms gone by, `fighting` or not: magic comes back a point at a time, every MP_BACK_MS's, `regen` times
     * quicker (Second Wind).
     */
    magicBack(delta, fighting, regen = 1) {
        const way = fighting ? 'fighting' : 'resting';
        if (!this.mp || this.mp.now >= this.mp.max) return;
        if ((this._mpT[way] += delta) < MP_BACK_MS[way] / regen) return;
        this._mpT[way] = 0;
        this.mp.now++;
    }
}
