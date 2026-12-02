// Foes on the overworld itself, fought where they stand (the user's): The Battle for Wesnoth's units, zone by zone
// (Bands.js, docs/WORLD.md); for now the Saltmere Point's (zone 35, below Riverhold where heroes start): its rats, the
// river's outlaws and the goblins come ashore, seven packs up a climb in the order you take them on, and the Goblin
// Rouser coming ashore once they're all beaten, a boss fought alone on his own ground. Within five tiles one
// comes for you, winds up (flashing red) and swings; your swing strikes it; far enough off it goes home.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Into the world; only the Point's band comes (`bands`: 'all' lets the first area's guards come too). */
async function enterWorld(page, path = '/', bands = 'z35') {
    await page.goto(path);
    await page.waitForFunction(() => {
        const s = window.__PHASER_GAME?.scene.getScene('CreateScene');
        return s?.figure?.visible && !s._inFlight;
    }, null, { timeout: 60000 });
    await page.locator('#cc-play').click();
    await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('GameScene')?.localPlayer?.sprite?.sprite, null, { timeout: 30000 });
    await page.evaluate((bands) => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene');
        gs.dayNight.hourOverride = 12;
        gs.fieldDemons.only = bands === 'all' ? null : (family) => family === bands;
        gs.fieldDemons.hunt = false;        // (the zone loop's hunt: only where a test is about it, `hunting`)
    }, bands);
}

/** The zone loop's hunt on (docs/zones/loop.md: its packs come for you wherever you are in a zone not cleared). */
const hunting = (page) => page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.hunt = true; });

/** Put the hero's feet at (x, y). */
const standAt = (page, x, y) => page.evaluate(([x, y]) => {
    const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
    gs.tweens.killTweensOf(me);         // (a knock back under way would carry you back to the fight, its 90 ms longer on a busy machine)
    me.setPosition(x, y - 23);
    me.body.reset(me.x, me.y);
    gs.cameras.main.centerOn(me.x, me.y);
}, [x, y]);

// Where the river road from Riverhold comes into the Point: near enough every pack that they come, none near enough to rouse
const POINT = { x: 6192, y: 12480 };
// Where heroes start, below Riverhold's gate: far from every pack
const START = { x: 6320, y: 11143 };
// In the Point's clearing, the Rouser's fighting ground
const CLEARING = { x: 6450, y: 13000 };
const KINDS = ['footpad', 'impaler', 'poacher', 'rat', 'rouser', 'ruffian', 'spearman', 'woodsman'];
const SHOOTERS = ['woodsman', 'poacher'];

const field = (page) => page.evaluate(() => {
    const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
    return {
        count: fd.foes.length, drawn: fd.foes.filter(f => f.foe.ready).length,
        sheets: window.__PHASER_GAME.textures.getTextureKeys().filter(k => k.startsWith('foe-')).sort(),
        kinds: [...new Set(fd.foes.map(f => f.kind))].sort(),
        states: Object.fromEntries(fd.foes.map(f => [f.i, f.state])), hp: Object.fromEntries(fd.foes.map(f => [f.i, f.hp])),
    };
});

// (the Point's: its packs and places come first in PACKS and PLACES, so their numbers are the same)
const places = (page) => page.evaluate(() => import('/src/battle/FieldDemons.js').then(m => ({ PLACES: m.PLACES.filter(p => p.family === 'z35'), PACKS: m.PACKS.filter(p => p.family === 'z35') })));

/**
 * The elven spear carried sparkles only as it's swung (the user's: always sparkling, walking about, got annoying;
 * the column over its chest that led them there they liked, and it stays): none walking, stars as it's swung, and
 * none again once the swing's done.
 */
async function sparklesAsSwung(page) {
    const glow = () => page.evaluate(() => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), em = gs.elvenGlow.lit.get(gs.localPlayer.id);
        return em ? { emitting: em.emitting, alive: em.getAliveParticleCount() } : null;
    });
    await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.textures.exists('elven-glow')), { timeout: 30000 }).toBe(true);
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(1200);
    expect(await glow(), 'walking, no stars').toEqual({ emitting: false, alive: 0 });
    await page.keyboard.up('ArrowLeft');
    // (and the elves' own magic, Wesnoth's, as they cast it: faerie fire's starburst as it's swung, the nature glow as it's cast with)
    const casting = () => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').children.list
        .filter(o => o.active && o.anims?.isPlaying && /^elven-cast/.test(o.anims.currentAnim.key)).map(o => o.anims.currentAnim.key).sort());
    expect(await casting(), 'walking, no magic').toEqual([]);
    await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.playAttack());
    await expect.poll(casting, { timeout: 2000 }).toEqual(['elven-cast-faerie', 'elven-cast-glow']);
    await expect.poll(() => glow().then(g => g?.alive || 0), { timeout: 2000 }).toBeGreaterThan(0);
    // ...at the spearhead and a little past it, not all along the spear and over the body (the user's): facing left, the
    // spear thrust out left, every star and the flash well out to the left of the hero
    const atTip = await page.evaluate(() => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite, em = gs.elvenGlow.lit.get(gs.localPlayer.id);
        const flash = gs.children.list.find(o => o.active && o.anims?.currentAnim?.key === 'elven-cast-faerie');
        return { stars: em.alive.map(q => [q.x - me.x, q.y - me.y]), flash: flash && [flash.x - me.x, flash.y - me.y] };
    });
    expect(atTip.flash[0], `the flash at the spearhead: ${JSON.stringify(atTip.flash)}`).toBeLessThan(-14);
    for (const [x, y] of atTip.stars) expect(x, `a star out by the spearhead, not over the body: ${JSON.stringify(atTip.stars)}`).toBeLessThan(-10);
    await expect.poll(glow, { timeout: 5000 }).toEqual({ emitting: false, alive: 0 });
    expect(await casting(), 'gone once swung').toEqual([]);
    await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.playCast());
    await expect.poll(casting, { timeout: 2000 }).toEqual(['elven-cast-nature']);
    await expect.poll(casting, { timeout: 5000 }).toEqual([]);
}

/** At the Point, every pack of it come and drawn (its boss isn't there till they're beaten). */
async function atThePoint(page) {
    const { PLACES } = await places(page);
    await standAt(page, POINT.x, POINT.y);
    await expect.poll(() => field(page).then(f => f.drawn), { timeout: 30000 }).toBe(PLACES.filter(p => !p.lair).length);
}

/** The rest of the Point counted beaten (where each stands, still drawn), and the Rouser come ashore and drawn. */
async function bossOut(page) {
    await page.evaluate(() => import('/src/battle/FieldDemons.js').then(({ PLACES }) => {
        const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
        for (const p of PLACES) if (p.family === 'z35' && !p.lair) { fd.slain.add(p.i); fd.fell.add(p.i); }
    }));
    await standAt(page, CLEARING.x, CLEARING.y);          // (he comes as you're in his clearing)
    await expect.poll(() => page.evaluate(() => !!window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.kind === 'rouser')?.foe.ready), { timeout: 15000 }).toBe(true);
}

/** A hero far stronger than the Point is made for, and kept standing. */
const mighty = (page) => page.evaluate(() => {
    const stats = window.__PHASER_GAME.scene.getScene('UIScene').inventory.stats;
    Object.defineProperty(stats, 'attack', { value: 300, configurable: true, writable: true });
}).then(() => keepUp(page));

/** Keep the hero standing (full hit points: and so many that no flurry between two checks fells them). */
const keepUp = (page) => page.evaluate(() => {
    // (in its stats too: the game sets your most hit points from them every frame)
    const ui = window.__PHASER_GAME.scene.getScene('UIScene'), stats = ui.inventory.stats;
    if (stats && !(stats.hp?.max >= 100000)) Object.defineProperty(stats, 'hp', { value: { ...stats.hp, max: 100000 }, configurable: true, writable: true });
    ui.hero.hp.max = Math.max(ui.hero.hp.max, 100000); ui.hero.hp.now = ui.hero.hp.max;
});

/** Open ground `r` px off a foe's post (or its body, `fromBody`), in its own zone. */
const offFoe = (page, i, r, fromBody = false) => page.evaluate(([i, r, fromBody]) => {
    const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i);
    const c = fromBody ? { x: f.foe.x, y: f.foe.y } : f.post;
    for (let a = Math.PI / 2; a < Math.PI * 2.5; a += 0.1) {
        const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
        if (fd._open(x, y) && gs.overworld.zoneAt(x, y)?.id === f.zone) return { x, y };
    }
    return null;
}, [i, r, fromBody]);

async function strikesBack(page) {
    const { PLACES } = await places(page);
    const h = PLACES.find(p => p.kind === 'impaler');
    await atThePoint(page);
    await keepUp(page);         // (an impaler four packs up the climb fells a new hero in a blow)
    const r = await page.evaluate(async (i) => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
        const H = fd.foes.find(f => f.i === i);
        H.hp = 1e6;
        // (the rest held, out of the way: its packmates about its post would take the blows meant for it)
        for (const o of fd.foes) if (o !== H) { o.stun = 1e9; o.foe.sprite.setPosition(0, 0); }
        // (on open ground near its post, room about it: set down in a tree, you'd be nowhere it could get to, and it gave up)
        const mine = (x, y) => fd._open(x, y) && gs.overworld.zoneAt(x, y)?.id === H.zone;
        out: for (let r = 0; r < 300; r += 8) for (let a = 0; a < 16; a++) {
            const x = H.post.x + Math.cos(a * Math.PI / 8) * r, y = H.post.y + Math.sin(a * Math.PI / 8) * r;
            if ([[-90, 0], [-40, 0], [0, 0], [40, 0], [0, -40], [0, 40], [-40, -40], [-40, 40]].every(([dx, dy]) => mine(x + dx, y + dy))) { H.foe.sprite.setPosition(x, y - 23); break out; }
        }
        me.setPosition(H.foe.x - 40, H.foe.y - 23);
        me.body.reset(me.x, me.y);
        fd._rouse(H.pack);
        const swing = fd._foeSwing.bind(fd);
        let swings = 0;
        fd._foeSwing = (f) => { if (f === H) swings++; return swing(f); };
        // (eight seconds of the game's own clock: a busy machine runs it slower than the wall's)
        const t0 = gs.time.now, log = [];
        let last = '';
        while (gs.time.now - t0 < 8000) {
            const st = `${H.state}${H.stun > 0 ? ' stun' : ''}${H.steady > 0 ? ' steady' : ''} d${Math.round(Math.hypot(H.foe.x - me.x, H.foe.y - me.y - 23))} dy${Math.round(H.foe.y - me.y - 23)}`;
            if (st.replace(/ d-?\d+ dy-?\d+/, '') !== last) { log.push(`${Math.round(gs.time.now - t0)} ${st}`); last = st.replace(/ d-?\d+ dy-?\d+/, ''); }
            ui.hero.hp.now = ui.hero.hp.max;
            fd.attack();            // (as fast as the button goes: a press mid-swing is kept)
            if (Math.hypot(H.foe.x - me.x, H.foe.y - me.y - 23) > 50) {       // (after it as it's knocked back, on open ground beside it)
                const by = [[-36, 0], [36, 0], [0, 36], [0, -36]].find(([dx, dy]) => mine(H.foe.x + dx, H.foe.y + dy)) || [-36, 0];
                me.setPosition(H.foe.x + by[0], H.foe.y + by[1] - 23);
                me.body.reset(me.x, me.y);
            }
            await new Promise(r => setTimeout(r, 100));
        }
        return { swings, struck: 1e6 - H.hp, log };
    }, h.i);
    expect(r.struck).toBeGreaterThan(0);
    expect(r.swings, r.log.join(' | ')).toBeGreaterThanOrEqual(2);
}

test.describe("The Saltmere Point's foes", () => {
    test('a spell equipped with foes near shows on the blue button at once, not only after a cast', async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page);
        await standAt(page, POINT.x, POINT.y);
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.bars, null, { timeout: 30000 });
        const shown = () => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bottomControls.spellFrame);
        const other = await page.evaluate(() => {
            const book = window.__PHASER_GAME.scene.getScene('UIScene').spellbook;
            const i = book.list.findIndex(s => s.id !== book.equipped && s.kind);
            book.known[book.list[i].id] ||= 1;
            book._equipped = book.list[i].id;            // (as Equip's Magic tab does, the fight held meanwhile)
            return i * 4 + book.rankOf(book.list[i].id) - 1;      // (its rank's painting, the Magic tab's)
        });
        await expect.poll(shown, { timeout: 3000 }).toBe(other);
    });

    test("packs of three to six on Wesnoth's sheets come as you near the Point (none by Riverhold, where heroes start); rouse one and its pack comes; they fall to your blows in essence and gold; far off, they go", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        const { PLACES, PACKS } = await places(page);
        expect(PACKS.every(p => p.family === 'z35' && (p.lair ? p.band.length === 1 : p.band.length >= 3 && p.band.length <= 6))).toBe(true);
        // Where heroes start: nothing
        await page.waitForTimeout(1500);
        expect(await field(page).then(f => f.count)).toBe(0);
        // At the Point: every pack, on its own sheets, at its post
        await atThePoint(page);
        const all = await field(page);
        const there = KINDS.filter(k => k !== 'rouser');        // (he comes ashore once they're beaten)
        expect(all.kinds).toEqual(there);
        expect(all.sheets).toEqual(there.map(k => `foe-${k}`));
        expect(Object.values(all.states).every(s => s === 'post')).toBe(true);
        // Each stands on open ground, in the Point
        const placed = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            return fd.foes.map(f => ({ open: fd._open(f.foe.x, f.foe.y), zone: gs.overworld.zoneAt(f.foe.x, f.foe.y)?.id }));
        });
        expect(placed.every(p => p.open && p.zone === 35)).toBe(true);
        // The first pack: stand three tiles off a rat, and the whole pack comes, not just it
        const pack = PLACES.filter(p => p.pack === 0), rat = pack.find(p => p.kind === 'rat');
        const near = await offFoe(page, rat.i, 90);
        expect(near).not.toBe(null);
        await standAt(page, near.x, near.y);
        await expect.poll(() => field(page).then(f => pack.every(p => f.states[p.i] !== 'post')), { timeout: 3000 }).toBe(true);
        // They come at you, and one lands a blow
        const before = await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').hero.hp.now);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').hero.hp.now), { timeout: 15000 }).toBeLessThan(before);
        await mighty(page);
        // Swing back (at whichever is nearest before you) till one falls: essence, and a little gold
        const was = await page.evaluate(() => { const inv = window.__PHASER_GAME.scene.getScene('UIScene').inventory; return { gold: inv.gold, essence: inv.essence }; });
        const down = async () => { const f = await field(page); return pack.filter(p => f.states[p.i] === 'dead' || f.hp[p.i] === 0).length; };
        for (let n = 0; n < 80 && !(await down()); n++) {
            await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').handleAttack());
            await page.waitForTimeout(450);
            await keepUp(page);
        }
        expect(await down()).toBeGreaterThan(0);
        const now = await page.evaluate(() => { const inv = window.__PHASER_GAME.scene.getScene('UIScene').inventory; return { gold: inv.gold, essence: inv.essence }; });
        expect(now.essence).toBeGreaterThan(was.essence);
        expect(now.gold).toBeGreaterThan(was.gold);
        // Back by Riverhold: they and their sheets go
        await standAt(page, START.x, START.y);
        await expect.poll(() => field(page), { timeout: 5000 }).toMatchObject({ count: 0, sheets: [] });
    });

    test("leave the Point before they've come, and none of them is made: no sheet of theirs stays", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        // The moment they start coming, you're off back to Riverhold
        await page.evaluate(([p, s]) => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
            const go = ({ x, y }) => { me.setPosition(x, y - 23); me.body.reset(me.x, me.y); };
            go(p);
            const look = () => (gs.fieldDemons._loading ? (go(s), done()) : requestAnimationFrame(look));
            look();
        }), [POINT, START]);
        await page.waitForFunction(() => !window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._loading, null, { timeout: 20000 });
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.length)).toBe(0);
        // (and what came with them is gone again: their sheets, the spells' effects)
        expect(await page.evaluate(() => window.__PHASER_GAME.textures.getTextureKeys().filter(k => k.startsWith('foe-') || k === 'spell-fx' || k === 'spell-icons'))).toEqual([]);
    });

    test('get away from one and, looking now and then, it gives up, back to its post', async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        await page.evaluate(() => {          // it's after you...
            window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.i === 0).state = 'chase';
        });
        // ...and keeps after you three tiles off...
        const near = await offFoe(page, 0, 96, true);
        await keepUp(page);
        await standAt(page, near.x, near.y);
        await page.waitForTimeout(2500);
        expect(await field(page).then(f => f.states[0])).not.toMatch(/home|post/);
        // ...but got more than ten from it (the user's: at five a corner lost the bear), it sees so within a second or two, and goes home
        const away = await offFoe(page, 0, 13 * 32, true);
        expect(away).not.toBe(null);
        await keepUp(page);
        await page.evaluate(() => { const gs = window.__PHASER_GAME.scene.getScene('GameScene'); gs.tweens.killTweensOf(gs.localPlayer.sprite); });     // (a knock back from its last blow, still going, would carry you back to it)
        await standAt(page, away.x, away.y);
        // (it looks now: left to its own next look, up to two seconds off, it had run most of the way back to you on a
        // busy machine, and found you inside its ten again)
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.i === 0).lookT = 0; });
        await expect.poll(() => field(page).then(f => f.states[0]), { timeout: 2600 }).toBe('home');
        await expect.poll(() => field(page).then(f => f.states[0]), { timeout: 30000 }).toBe('post');
    });

    test("how powerful each is goes by its Wesnoth level (the user's): an L0 takes about two and a half of its zone's hero's blows, an L1 four, the boss thirty (alone on his ground); each foe is made for its zone and its pack's step up the climb; kills close together pay a combo", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const r = await page.evaluate(async () => {
            const { numbers, bounty, ZONES } = await import('/src/battle/FieldDemons.js');
            const hero = ZONES.z35, blows = (k) => numbers(k, 1, hero).hp / hero.attack;
            return {
                l0: ['rat', 'ruffian', 'spearman', 'woodsman'].map(blows), l1: ['footpad', 'poacher', 'impaler'].map(blows), boss: blows('rouser'),
                hurts: ['rat', 'impaler', 'rouser'].map(k => numbers(k, 1, { attack: 6, hp: 100, defence: 0 }).damage),
                combo: [1, 2, 5, 20].map(n => bounty('rat', 1, 100, n)),
            };
        });
        for (const b of r.l0) expect(b).toBeCloseTo(2.5, 0);
        for (const b of r.l1) expect(b).toBeCloseTo(4, 0);
        expect(r.boss).toBeCloseTo(30, 0);
        expect(r.hurts[0]).toBeLessThan(r.hurts[1]);        // (an L1 hits harder than an L0; the boss harder still)
        expect(r.hurts[1]).toBeLessThan(r.hurts[2]);
        expect(r.combo).toEqual([25, 31, 50, 75]);      // a quarter more for each in the combo, up to three times
        // At the Point: each has its numbers for its zone and its pack's step
        await atThePoint(page);
        const off = await page.evaluate(async () => {
            const { numbers, ZONES } = await import('/src/battle/FieldDemons.js');
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return fd.foes.filter(f => { const n = numbers(f.kind, f.tier, ZONES[f.family], f.step); return f.maxHp !== n.hp || f.damage !== n.damage; }).length;
        });
        expect(off).toBe(0);
    });

    test("a shooter hangs back and shoots arrows; the boss isn't staggered out of its swing, its kin are; the boss is grown, named and leaves a chest; kills close together pay a combo", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        const { PLACES } = await places(page);
        await atThePoint(page);
        // The second pack's woodsman: stand five tiles off it (the others kept at their posts), and arrows come at you
        const w = PLACES.find(p => p.kind === 'woodsman');
        const spot = await offFoe(page, w.i, 150);
        expect(spot).not.toBe(null);
        await page.evaluate((i) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const f of fd.foes) if (f.i !== i) f.stun = 1e9;            // (only the woodsman moves)
            fd.foes.find(f => f.i === i).state = 'chase';
        }, w.i);
        await standAt(page, spot.x, spot.y);
        const arrow = await page.waitForFunction(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const hp = window.__PHASER_GAME.scene.getScene('UIScene').hero.hp;
            hp.now = hp.max;            // (kept standing)
            return fd.shots.find(s => s.side === 'foe')?.kind;
        }, null, { timeout: 15000 }).then(h => h.jsonValue());
        expect(arrow).toBe('arrow');
        const keptBack = await page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), f = gs.fieldDemons.foes.find(f => f.i === i), me = gs.localPlayer.sprite;
            return Math.hypot(f.foe.x - me.x, f.foe.y - (me.y + 23));
        }, w.i);
        expect(keptBack).toBeGreaterThan(60);
        // The boss struck mid wind-up swings on; an impaler struck mid wind-up is staggered out of it
        await bossOut(page);
        const struck = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const out = {};
            for (const kind of ['rouser', 'impaler']) {
                const f = fd.foes.find(f => f.kind === kind && f.hp > 1);
                fd._windup(f);
                fd._strikeFoe(f, 1, { x: f.foe.x, y: f.foe.y + 30 });
                out[kind] = f.state;
            }
            return out;
        });
        expect(struck).toEqual({ rouser: 'windup', impaler: 'recover' });
        // Two felled close together: the second pays a combo; the boss, grown and named, leaves a chest
        const paid = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, inv = gs.scene.get('UIScene').inventory;
            const rats = fd.foes.filter(f => f.kind === 'rat' && f.hp > 0 && f.pack === 0).slice(0, 2);
            const got = [inv.essence];
            for (const f of rats) { fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 }); got.push(inv.essence); }
            const chests = gs.chests.chests.length;
            const boss = fd.foes.find(f => f.kind === 'rouser'), kin = fd.foes.find(f => f.kind === 'impaler');
            const grown = { boss: boss.foe.scale, kin: kin.foe.scale };
            fd._strikeFoe(boss, boss.hp, { x: boss.foe.x, y: boss.foe.y + 30 });
            return { first: got[1] - got[0], second: got[2] - got[1], chests: gs.chests.chests.length - chests, label: boss.foe.nameText.text, grown };
        });
        expect(paid.second).toBeGreaterThan(paid.first);
        expect(paid.chests).toBe(1);
        expect(paid.label).toBe('Goblin Rouser');
        expect(paid.grown.boss).toBeGreaterThan(paid.grown.kin * 1.3);
    });

    test('as on the battle map: your arrow flies at the foe and strikes as it gets there; the blue button casts the spell you equipped', async ({ page }) => {
        test.setTimeout(150000);
        await page.goto('/');
        await page.waitForFunction(() => {
            const s = window.__PHASER_GAME?.scene.getScene('CreateScene');
            return s?.figure?.visible && !s._inFlight;
        }, null, { timeout: 60000 });
        await page.locator('.cc-tile[data-id="ranger"]').click();
        await page.waitForFunction(() => {
            const s = window.__PHASER_GAME.scene.getScene('CreateScene');
            return s.state?.character?.character_class === 'ranger' && s.figure?.visible && !s._inFlight;
        }, null, { timeout: 45000 });
        await page.locator('#cc-play').click();
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('UIScene')?.spellbook && window.__PHASER_GAME.scene.getScene('GameScene')?.localPlayer?.sprite?.sprite, null, { timeout: 30000 });
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            gs.dayNight.hourOverride = 12;
            gs.fieldDemons.only = (family) => family === 'z35';
            gs.fieldDemons.hunt = false;        // (the zone loop's hunt: not what this is about)
        });
        const { PLACES, PACKS } = await places(page);
        await atThePoint(page);
        // Six tiles straight off the loneliest pack, on the side furthest from any other, facing it: they stay at their posts
        const lone = PACKS.map((p, i) => ({ i, p: p.at, gap: Math.min(...PACKS.filter((_, j) => j !== i).map(q => Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]))) }))
            .sort((a, b) => b.gap - a.gap)[0];
        const spot = await page.evaluate(([px, py, packs]) => {
            const ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld;
            const others = packs.map(q => q.at).filter(q => q[0] !== px || q[1] !== py);
            return [[0, 1, 'up'], [0, -1, 'down'], [1, 0, 'left'], [-1, 0, 'right']]
                .map(([ux, uy, face]) => ({ x: px + ux * 200, y: py + uy * 200, face }))
                .filter(p => !ow.boxBlocked(p.x - 9, p.y - 5, 18, 10) && ow.zoneAt(p.x, p.y)?.id === 35)
                .map(p => ({ ...p, gap: Math.min(...others.map(q => Math.hypot(q[0] - p.x, q[1] - p.y))) }))
                .sort((a, b) => b.gap - a.gap)[0] || null;
        }, [...lone.p, PACKS]);
        expect(spot).not.toBe(null);
        await standAt(page, spot.x, spot.y);
        await page.evaluate((face) => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.sprite.setDirection(face), spot.face);
        await page.waitForTimeout(500);
        const pack = PLACES.filter(p => p.pack === lone.i);
        const still = await field(page);
        expect(pack.every(p => still.states[p.i] === 'post')).toBe(true);
        // Your arrow goes at the nearest before you, flies, and only strikes once it gets there
        const aimed = await page.evaluate(() => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd._aim(fd.you, 220); return f && { i: f.i, hp: f.hp, max: f.maxHp }; });
        expect(aimed).not.toBe(null);
        expect(aimed.hp).toBe(aimed.max);
        expect(pack.map(p => p.i)).toContain(aimed.i);
        await page.evaluate(async () => {
            const audio = window.__ALKEMA_AUDIO;       // (the game's own: a module imported here can be a second copy, Vite serving the game a newer one)
            window.__bows = 0;
            const play = audio.play.bind(audio);
            audio.play = (name, o) => { if (name === 'bow') window.__bows++; return play(name, o); };
            window.__PHASER_GAME.scene.getScene('UIScene').handleAttack();
        });
        const hit = await page.waitForFunction((i) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return fd.shots.length && { shots: fd.shots.map(s => s.kind), hp: fd.foes.find(f => f.i === i).hp };
        }, aimed.i, { timeout: 5000 }).then(h => h.jsonValue());
        expect(hit.shots).toEqual(['arrow']);
        expect(hit.hp).toBe(aimed.max);
        await expect.poll(() => field(page).then(f => f.hp[aimed.i]), { timeout: 5000 }).toBeLessThan(aimed.max);
        // one twang a shot (the user's: firing a lot it grated; it was played twice, as you drew and as it flew)
        expect(await page.evaluate(() => window.__bows)).toBe(1);
        const allHp = (f) => Object.values(f.hp).reduce((n, h) => n + h, 0);
        const afterArrow = allHp(await field(page));
        await keepUp(page);
        // The blue button: the spell you equipped (a mage's Fireball), its magic spent, then it rests
        const cast = await page.evaluate(async () => {
            const ui = window.__PHASER_GAME.scene.getScene('UIScene'), fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const f of fd.foes) f.stun = 1e9;          // (held where they are: a bolt flies where one stood, and one charging can be past it)
            ui.spellbook = new ui.spellbook.constructor({ spells: ui.inventory.catalogue.spells, heroClass: 'mage', saved: false });
            ui.spellbook.equip('fireball');
            ui.hero.mp.max = Math.max(ui.hero.mp.max, 20);
            ui.hero.mp.now = ui.hero.mp.max;
            const mp = ui.hero.mp.now;
            ui.handleAbility();
            await new Promise(r => { const t = setInterval(() => fd.shots.some(s => s.side === 'party') && (clearInterval(t), r()), 20); setTimeout(() => (clearInterval(t), r()), 5000); });
            return { spent: mp - ui.hero.mp.now, resting: ui.bottomControls.coolingDown, shots: fd.shots.filter(s => s.side === 'party').map(s => s.kind), need: ui.spellbook.at('fireball').mp };
        });
        expect(cast.spent).toBe(cast.need);
        expect(cast.resting).toBe(true);
        expect(cast.shots).toContain('fire');
        // (the arrow roused its pack: the fireball goes at whichever is nearest before you)
        await expect.poll(() => field(page).then(allHp), { timeout: 5000 }).toBeLessThan(afterArrow);
    });
});

test.describe('A fight you can lose', () => {
    test('a blow hurts (an L0 an eighth of the hit points of the hero its zone is made for, an L1 a fifth, the boss nearly a third); the boss is nearly a rat\'s pace, his band well manned; a shooter shoots while two others are at you', async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        const r = await page.evaluate(async () => {
            const { numbers, PACKS } = await import('/src/battle/FieldDemons.js');
            const hero = { attack: 6, hp: 40, defence: 2 };
            const share = (kind) => (numbers(kind, 1, hero).damage - Math.floor(hero.defence / 2)) / hero.hp;
            const boss = PACKS.find(p => p.band.includes('rouser'));
            return { l0: share('rat'), l1: share('impaler'), boss: share('rouser'), escort: PACKS[PACKS.indexOf(boss) - 1].band.length };
        });
        expect(r.l0).toBeGreaterThanOrEqual(0.11);
        expect(r.l0).toBeLessThanOrEqual(0.14);
        expect(r.l1).toBeGreaterThanOrEqual(0.17);
        expect(r.l1).toBeLessThanOrEqual(0.21);
        expect(r.boss).toBeGreaterThanOrEqual(0.28);
        expect(r.boss).toBeLessThanOrEqual(0.33);
        expect(r.escort).toBeGreaterThanOrEqual(5);
        await atThePoint(page);
        await bossOut(page);
        const busy = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const boss = fd.foes.find(f => f.kind === 'rouser'), rat = fd.foes.find(f => f.kind === 'rat');
            const w = fd.foes.find(f => f.kind === 'woodsman');
            const melee = fd.foes.filter(f => f.pack === w.pack && !f.spec.ranged).slice(0, 2);
            for (const f of melee) fd._windup(f);
            w.state = 'chase';
            w.cd = 0;
            me.setPosition(w.foe.x, w.foe.y + 140 - 23);
            fd._think(w, 16, 0.016, { x: me.x, y: me.y + 23 }, false);
            return { pace: boss.spec.speed / rat.spec.speed, shooter: w.state, melee: melee.length };
        });
        expect(busy.melee).toBe(2);
        expect(busy.pace).toBeGreaterThanOrEqual(0.9);
        expect(busy.shooter).toBe('windup');
    });

    test('crowded onto you, no foe turns back and forth on the spot (a caster backing off faced away and back every frame)', async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await atThePoint(page);
        const { PLACES } = await places(page);
        const pack = PLACES.find(p => SHOOTERS.includes(p.kind) && PLACES.filter(q => q.pack === p.pack).length >= 5).pack;
        await keepUp(page);
        const turns = await page.evaluate(async (pack) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = window.__PHASER_GAME.scene.getScene('UIScene');
            const them = fd.foes.filter(f => f.pack === pack), me = gs.localPlayer.sprite, p = them[0].post;
            me.setPosition(p.x, p.y - 23);
            me.body.reset(me.x, me.y);
            const turns = them.map(() => 0), was = them.map(f => f.foe.left);
            them.forEach((f, k) => {
                f.foe.sprite.setPosition(me.x + (k % 2 ? 2 : -2), me.y + (k > 2 ? 2 : -2));       // all on you at once
                f.state = 'chase';
            });
            const t0 = performance.now();
            while (performance.now() - t0 < 3000) {
                ui.hero.hp.now = ui.hero.hp.max;
                await new Promise(r => requestAnimationFrame(r));
                them.forEach((f, k) => { if (f.foe.left !== was[k]) turns[k]++; was[k] = f.foe.left; });
            }
            return them.map((f, k) => `${f.kind} ${turns[k]}`);
        }, pack);
        for (const t of turns) expect(Number(t.split(' ')[1]), t).toBeLessThanOrEqual(8);
    });
});

test.describe('A fight on the world sounds like one', () => {
    test("roused foes after you, the battle music plays; once they're beaten or have given up, the world's music comes back (the user's)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await atThePoint(page);
        const mood = () => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene')._mood);
        await expect.poll(mood, { timeout: 10000 }).not.toBe('battle');
        await page.evaluate(async () => { window.__packs = await import('/src/battle/FieldDemons.js'); });
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const PACKS = window.__packs.PACKS.filter(p => p.family === 'z35');
            // (three tiles off the first pack, on the side away from the rest: none of them roused too)
            const p = fd.foes.find(f => f.pack === 0).post;
            const at = [...Array(16)].map((_, a) => ({ x: p.x + Math.cos(a * Math.PI / 8) * 100, y: p.y + Math.sin(a * Math.PI / 8) * 100 }))
                .filter(q => fd._open(q.x, q.y))
                .sort((a, b) => Math.min(...PACKS.slice(1).map(o => Math.hypot(o.at[0] - b.x, o.at[1] - b.y))) - Math.min(...PACKS.slice(1).map(o => Math.hypot(o.at[0] - a.x, o.at[1] - a.y))))[0];
            me.setPosition(at.x, at.y - 23); me.body.reset(me.x, me.y);
            fd._rouse(0);
        });
        await keepUp(page);
        await expect.poll(mood, { timeout: 2000 }).toBe('battle');
        // beaten: the world's again
        await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const f of fd.foes.filter(f => f.pack === 0)) { f.hp = 0; fd._slay(f); }
        });
        await expect.poll(mood, { timeout: 10000 }).not.toBe('battle');
    });
});

test.describe("A foe after you doesn't let go while you're near", () => {
    test("however far from home it's come, it keeps after you till you've got well away from it: no line it won't cross to stand behind and shoot it from (the user's: the great bear stopped at a point by Dunmere, going back and forth, easy to cheese)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        const r = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
            const audio = window.__ALKEMA_AUDIO;       // (the game's own: an import here can be a second copy)
            let growls = 0;
            const play = audio.play.bind(audio);
            audio.play = (name, o) => { if (name === 'foe_orc') growls++; return play(name, o); };
            // (in its own zone, which it keeps to: the first pack's rat, followed well away from its post)
            const f = fd.foes.find(o => o.pack === 0 && !o.spec.ranged);
            for (const o of fd.foes) if (o !== f) o.stun = 1e9;
            const mine = (x, y) => gs.overworld.zoneAt(x, y)?.id === f.zone;
            // (well inside its zone, four tiles of it all about: chasing you about there, it's never out of it)
            const spot = (tiles) => {
                for (let r = tiles; r < tiles + 20; r += 1) for (let a = 0; a < Math.PI * 2; a += 0.05) {
                    const x = f.post.x + Math.cos(a) * r * 32, y = f.post.y + Math.sin(a) * r * 32;
                    if (fd._open(x, y) && fd._open(x + 50, y) && [...Array(16)].every((_, k) => mine(x + Math.cos(k * Math.PI / 8) * 128, y + Math.sin(k * Math.PI / 8) * 128))) return { x, y };
                }
                return null;
            };
            const watch = async (at, ms) => {
                f.foe.sprite.setPosition(at.x, at.y - 23);
                me.setPosition(at.x + 50, at.y - 23); me.body.reset(me.x, me.y);
                f.state = 'chase';
                const states = new Set();
                const t0 = performance.now();
                while (performance.now() - t0 < ms) {
                    ui.hero.hp.max = 1e6; ui.hero.hp.now = 1e6;
                    // you keep beside it (on open ground in its zone: set down in a tree, you'd be out of its reach)
                    const by = [[50, 0], [-50, 0], [0, 50], [0, -50]].find(([dx, dy]) => mine(f.foe.x + dx, f.foe.y + dy) && fd._open(f.foe.x + dx, f.foe.y + dy));
                    if (fd.foes.includes(f) && by) me.setPosition(f.foe.x + by[0], f.foe.y + by[1] - 23);
                    states.add(fd.foes.includes(f) ? f.state : 'gone');
                    await new Promise(r => requestAnimationFrame(r));
                }
                return [...states];
            };
            const at = spot(11);       // (further from its post than it would follow you, were it leashed to it)
            const past = at ? await watch(at, 3000) : null;
            for (const o of fd.foes) o.stun = 0;
            return { past, growls };
        });
        expect(r.past).not.toBe(null);
        for (const st of r.past) expect(['chase', 'windup', 'recover'], r.past.join(' ')).toContain(st);
        expect(r.growls).toBeLessThanOrEqual(1);
    });
});

test.describe('The zone, not your hero, says how hard its foes are', () => {
    test("the Point's first pack is a fair fight for a new hero; the same whoever you are, and a stronger hero finds them easier (the user's: no invisible wall)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const fresh = { attack: 7, hp: 20, defence: 4 };       // (a new hero: attack 4-9, hit points 16-31)
        // a blow's share of a new hero's hit points (less half their defence, as _hurt takes), and the blows a foe takes
        const look = () => page.evaluate(async (fresh) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return { first: fd.foes.filter(f => f.pack === 0 && !f.step).map(f => ({ blows: f.maxHp / fresh.attack, hurt: (f.damage - Math.floor(fresh.defence / 2)) / fresh.hp })),
                all: Object.fromEntries(fd.foes.map(f => [f.i, [f.maxHp, f.damage]])) };
        }, fresh);
        await atThePoint(page);
        const point = await look();
        expect(point.first.length).toBe(3);
        for (const v of point.first) {
            expect(v.blows).toBeLessThan(25);
            expect(v.hurt).toBeLessThan(0.4);
        }
        // grown far stronger: the same foes
        await page.evaluate(() => {
            const stats = window.__PHASER_GAME.scene.getScene('UIScene').inventory.stats;
            Object.defineProperty(stats, 'attack', { value: (stats.attack || 5) * 30, configurable: true, writable: true });
        });
        await page.waitForTimeout(300);
        const now = (await look()).all;
        for (const [i, was] of Object.entries(point.all)) if (now[i]) expect(now[i], `foe ${i}`).toEqual(was);
    });
});

test.describe('The climb up the Saltmere Point (after Clicker Heroes)', () => {
    test("the Point has seven packs up the climb and the Rouser beyond them, each foe made for its pack (2.5 times the health a pack): its balance against the Upgrade page is tests/unit/zones.test.js's", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const r = await page.evaluate(async () => {
            const { numbers, ZONES, PACKS, PLACES } = await import('/src/battle/FieldDemons.js');
            const z = ZONES.z35;
            return { steps: PACKS.filter(p => p.family === 'z35').map(p => p.step), ratio: numbers('rouser', 1, z, 3).hp / numbers('rouser', 1, z, 0).hp,
                places: PLACES.every(p => p.step === PACKS[p.pack].step), boss: PACKS.filter(p => p.family === 'z35').at(-1).band[0] };
        });
        expect(r.steps).toEqual([0, 1, 2, 3, 4, 5, 6, 6]);        // (the Rouser's ground a step with his band's)
        expect(r.ratio / 2.5 ** 3).toBeCloseTo(1, 1);
        expect(r.places).toBe(true);
        expect(r.boss).toBe('rouser');          // (its boss's band last)
    });

    test("whichever pack you take on first is the first step up the climb, the next you take on the next, wherever they stand (the user's: going straight down, they ran into a pack far up it): who's in a pack stays its own; a felled one pays for its step", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await keepUp(page);
        await atThePoint(page);
        const r = await page.evaluate(async () => {
            const { numbers, ZONES } = await import('/src/battle/FieldDemons.js');
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, z = ZONES.z35;
            for (const f of fd.foes) f.stun = 1e9;          // (held: only what's asked happens)
            const made = (pack) => fd.foes.filter(f => f.pack === pack).every(f => f.maxHp === numbers(f.kind, f.tier, z, f.step).hp);
            const steps = (pack) => [...new Set(fd.foes.filter(f => f.pack === pack).map(f => f.step))];
            // the last pack (the far end, impalers and a poacher) struck first: the first step
            const last = Math.max(...fd.foes.map(f => f.pack)), one = fd.foes.find(f => f.pack === last);
            const kinds = fd.foes.filter(f => f.pack === last).map(f => f.kind).sort();
            fd._strikeFoe(one, 1, { x: one.foe.x, y: one.foe.y + 30 });
            const first = { steps: steps(last), made: made(last), hurt: one.maxHp - one.hp };
            // then the rats, roused: the next
            fd._rouse(0);
            const second = { steps: steps(0), made: made(0) };
            // and one not taken on yet would be the one after
            const third = fd._stepOf(3);
            // felled, each pays for the step it was taken on at
            const { packEssence } = await import('/src/battle/zones.js');
            const ui = window.__PHASER_GAME.scene.getScene('UIScene'), essence = ui.inventory.essence;
            for (const f of fd.foes.filter(f => f.pack === last)) { f.hp = 0; fd._slay(f); fd._lastKill = -1e9; }
            return { first, second, third, kinds, after: kinds.length === fd.foes.filter(f => f.pack === last).map(f => f.kind).length,
                paid: ui.inventory.essence - essence, pays: packEssence('z35', 0) };
        });
        expect(r.first).toEqual({ steps: [0], made: true, hurt: 1 });
        expect(r.second).toEqual({ steps: [1], made: true });
        expect(r.third).toBe(2);
        expect(r.kinds).toContain('impaler');
        expect(Math.abs(r.paid - r.pays)).toBeLessThanOrEqual(5);        // (each share rounded)
    });

    test("near a pack too strong for you, no skull over it and no warning (the user's, November 2026: they didn't like the look of them); beaten, the first pack shows you how to upgrade: never an arrow on the Upgrade tab (the user's: it sent them to the menu early), one on a buy button there; bought, it's done and never shown again (the user's: teach the system)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await page.evaluate(() => {
            // (weaker than any new hero: told only when short of the pack below too; as strong as this whatever the
            // hero's stats come to, which arrive after you're in)
            window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._strength = () => 3 * 16;
        });
        const { PACKS, PLACES } = await places(page);
        const second = PACKS.find(p => p.step === 1);
        const firsts = PLACES.filter(p => p.step === 0).map(p => p.i);
        // the first pack beaten; seven tiles off the second pack, on open ground in the Point
        const spot = await page.evaluate(([x, y, firsts]) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            for (const i of firsts) fd.slain.add(i);
            for (let a = 0; a < Math.PI * 2; a += 0.1) {
                const px = x + Math.cos(a) * 7 * 32, py = y + Math.sin(a) * 7 * 32;
                if (fd._open(px, py) && gs.overworld.zoneAt(px, py)?.id === 35) return { x: px, y: py };
            }
            return null;
        }, [...second.at, firsts]);
        expect(spot).not.toBe(null);
        await standAt(page, spot.x, spot.y);
        const pointing = () => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bottomControls.pointing);
        await expect.poll(() => field(page).then(f => f.count), { timeout: 30000 }).toBeGreaterThan(0);
        await page.waitForTimeout(2500);
        expect(await pointing(), 'not sent to upgrade by a pack too strong').toBe(null);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene')._notice?.text ?? '')).not.toMatch(/too strong/i);
        expect(await page.evaluate(() => window.__PHASER_GAME.textures.exists('danger-skull')), 'no skull').toBe(false);
        // The first pack beaten shows the way to upgrade (as the next test's does by felling it)
        // (never to the Upgrade tab's menu, the user's, November 2026: the old prompt sent them there early in the game;
        // the arrow's the banner's over the pad, once there's essence for it)
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').tutorUpgrade('Well fought!'));
        await page.waitForTimeout(1500);
        expect(await pointing(), 'no arrow on the Upgrade tab, short of essence').toBe(null);
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('UIScene').inventory.essence += 500; });
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').upgradeBanner.visible), { timeout: 15000 }).toBe(true);
        await page.waitForTimeout(500);
        expect(await pointing(), 'no arrow on the Upgrade tab, the banner up').toBe(null);
        // The Upgrade page, if you go there: an arrow on a buy button, and it's bought
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bottomControls.switchTab('stats'));
        const buy = page.locator('.gear-up.is-tutor .gear-up-buy');
        await expect(buy).toHaveCount(1);
        await expect(page.locator('.gear-tutor-arrow')).toHaveCount(1);
        await buy.click();
        await expect(page.locator('.gear-tutor-arrow')).toHaveCount(0);
        expect(await pointing()).toBe(null);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').progress.flags['tut-upgrade'])).toBe(true);
        // never again
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').tutorUpgrade());
        expect(await pointing()).toBe(null);
    });

    test('the first pack falls fast to a new hero and leaves its essence (and a little gold), and beaten it says to upgrade for what comes next', async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await keepUp(page);
        const { PLACES } = await places(page);
        const first = PLACES.filter(p => p.step === 0);
        await atThePoint(page);
        const r = await page.evaluate(async (ids) => {
            const { packEssence } = await import('/src/battle/FieldDemons.js');
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene');
            const essence = ui.inventory.essence, gold = ui.inventory.gold, them = fd.foes.filter(f => ids.includes(f.i));
            const blows = them.map(f => f.maxHp / 7);          // (a middling new hero's blows)
            for (const f of them) { f.hp = 0; fd._slay(f); fd._lastKill = -1e9; }     // (no combo)
            return { blows, got: ui.inventory.essence - essence, gold: ui.inventory.gold - gold, pays: packEssence('z35', 0), pointing: ui.bottomControls.pointing };
        }, first.map(p => p.i));
        for (const b of r.blows) expect(b).toBeLessThanOrEqual(3);
        expect(Math.abs(r.got - r.pays)).toBeLessThanOrEqual(first.length);     // (each share rounded)
        expect(r.gold).toBeGreaterThan(0);          // (and a little gold, for town: the user's)
        // (told to upgrade: what it paid buys the next, so the arrow's on the banner over the pad, not the Upgrade tab)
        await expect.poll(() => page.evaluate(() => {
            const ui = window.__PHASER_GAME.scene.getScene('UIScene');
            return [ui.upgradeBanner.box.visible, ui.upgradeBanner.pointing, ui.bottomControls.pointing];
        }), { timeout: 5000 }).toEqual([true, true, null]);
    });
});

test.describe('Foes that close in keep their heads', () => {
    test("surrounded, the numbers keep off you (the user's, November 2026: a blow's, the essence's and the gold's were all over them and the foes about them, and they couldn't see a way out): no part of one over a foe comes up nearer your middle than POP_CLEAR (56), past the foes in reach of you, and floats on away from you, big ones read short", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        const got = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const frame = () => new Promise(r => requestAnimationFrame(r));
            const labels = [], was = gs.effects.floatText.bind(gs.effects);
            gs.effects.floatText = (...a) => { const l = was(...a); labels.push(l); return l; };
            const ring = fd.foes.filter(f => f.hp > 0).slice(0, 6);
            for (const f of fd.foes) f.stun = 1e9;
            ring.forEach((f, k) => {
                const a = k / ring.length * Math.PI * 2;
                f.foe.sprite.setPosition(me.x + Math.cos(a) * 34, me.y + 23 + Math.sin(a) * 30 - 23);
            });
            for (const f of ring) { f.hp = f.maxHp = 1e15; fd._strikeFoe(f, 123456789012345, me); }
            for (const f of ring.slice(0, 3)) { f.hp = 0; fd._reward(f); }
            await frame();
            const start = labels.map(l => ({ text: l.text, x: l.x, y: l.y, w: l.width, h: l.height }));
            await new Promise(r => setTimeout(r, 700));
            const later = labels.map(l => ({ x: l.x, y: l.y }));
            return { me: { x: me.x, y: me.y }, start, later };
        });
        await page.screenshot({ path: 'tests/zzshots/numbers-surrounded.png' });
        // (from your middle to the nearest of its box, and its middle's way out later)
        const box = (l) => Math.hypot(Math.max(0, Math.abs(l.x - got.me.x) - l.w / 2), Math.max(0, Math.abs(l.y - got.me.y) - l.h / 2));
        const near = got.start.map((l, k) => ({ ...l, edge: box(l), d: Math.hypot(l.x - got.me.x, l.y - got.me.y), d2: Math.hypot(got.later[k].x - got.me.x, got.later[k].y - got.me.y) }));
        expect(near.length).toBeGreaterThan(8);
        for (const l of near) {
            expect(l.edge, JSON.stringify(l)).toBeGreaterThanOrEqual(55.5);
            expect(l.d2, JSON.stringify(l)).toBeGreaterThanOrEqual(l.d);
        }
        expect(near.filter(l => /^\d/.test(l.text)).every(l => l.text === '123T'), JSON.stringify(near)).toBe(true);
    });

    test("roused about you, no foe jams on the spot turning back and forth (the user's: bumping into each other, a couple of pixels one way and the other, flashing, getting nowhere)", async ({ page }) => {
        test.setTimeout(240000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        const flips = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
            const { PLACES } = await import('/src/battle/FieldDemons.js');
            const frame = () => new Promise(r => requestAnimationFrame(r));
            const fd = gs.fieldDemons, out = [];
            for (const pack of [2, 3, 4, 5]) {
                const p = PLACES.find(q => q.pack === pack);
                for (const [ox, oy] of [[0, 60], [60, 0], [-60, 0], [0, -60]]) {
                    if (!fd._open(p.x + ox, p.y + oy)) continue;
                    me.setPosition(p.x + ox, p.y + oy - 23); me.body.reset(me.x, me.y);
                    for (const f of fd.foes) f.stun = f.pack === pack ? 0 : 1e9;
                    const them = fd.foes.filter(f => f.pack === pack && f.hp > 0 && !f.spec.ranged);
                    const turns = them.map(() => 0);
                    them.forEach((f) => {
                        f.foe.sprite.setPosition(f.post.x, f.post.y - 23);
                        f.state = 'chase';
                    });
                    const was = them.map(f => f.foe.left);
                    const t1 = performance.now();
                    while (performance.now() - t1 < 4000) {
                        ui.hero.hp.max = 1e6; ui.hero.hp.now = 1e6;
                        await frame();
                        them.forEach((f, k) => {
                            if (f.foe.left !== was[k] && f.state === 'chase') turns[k]++;
                            was[k] = f.foe.left;
                        });
                    }
                    them.forEach((f, k) => out.push({ at: `${pack} ${ox},${oy} ${f.kind} ${f.role}`, turns: turns[k] }));
                }
                for (const f of fd.foes) f.stun = 0;
            }
            return out;
        });
        expect(flips.length).toBeGreaterThan(10);
        for (const f of flips) expect(f.turns, f.at).toBeLessThanOrEqual(16);
    });
});

test.describe('Falling out on the world', () => {
    test("you come to where heroes start at full health (the user's, November 2026: everywhere), and none come back on their own: the healer's for that (the user's)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await standAt(page, POINT.x, POINT.y);
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.length, null, { timeout: 30000 });
        await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, hp = window.__PHASER_GAME.scene.getScene('UIScene').hero.hp;
            fd._hurt(fd.you, hp.max * 10, { x: 0, y: 0 });
        });
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').hero.hp.now)).toBe(0);
        await page.waitForFunction(() => !window.__PHASER_GAME.scene.getScene('GameScene')._fallenInField, null, { timeout: 10000 });
        expect(await page.evaluate(() => { const hp = window.__PHASER_GAME.scene.getScene('UIScene').hero.hp; return hp.now === hp.max; })).toBe(true);
        // (where heroes start: below Riverhold)
        const at = await page.evaluate(() => { const me = window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.sprite; return { x: me.x, y: me.y }; });
        expect(Math.hypot(at.x - START.x, at.y - START.y)).toBeLessThan(96);
        // Out of any fight a while (a hit point used to come back every 3 s): still one; magic still comes back
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = window.__PHASER_GAME.scene.getScene('UIScene');
            gs.fieldDemons.release();
            ui.hero.hp.now = 1;
            ui.hero.mp.max = Math.max(ui.hero.mp.max, 10);       // (a warrior may have none to come back)
            ui.hero.mp.now = 0;
            ui.hero._mpT.resting = 5000;
        });
        await page.waitForTimeout(4000);
        const bars = await page.evaluate(() => { const ui = window.__PHASER_GAME.scene.getScene('UIScene'); return { hp: ui.hero.hp.now, mp: ui.hero.mp.now, max: ui.hero.mp.max, fight: ui.scene.get('GameScene').fieldDemons.engaged }; });
        expect(bars.hp).toBe(1);
        expect(bars.mp, JSON.stringify(bars)).toBeGreaterThan(0);
    });

    test("fallen once the Market Fields are cleared, you come to below Highmarket, the last city on the road you've reached (the user's, 30 November 2026), and no pack's there", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z28');
        const town = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            gs.progress.flags['cleared-z35'] = gs.progress.flags['cleared-z28'] = true;
            return import('/src/world/places.js').then(m => m.WORLD.places.find(p => p.name === 'Highmarket'));
        });
        await standAt(page, POINT.x, POINT.y);
        await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, hp = window.__PHASER_GAME.scene.getScene('UIScene').hero.hp;
            fd._hurt(fd.you, hp.max * 10, { x: 0, y: 0 });
        });
        await page.waitForFunction(() => !window.__PHASER_GAME.scene.getScene('GameScene')._fallenInField, null, { timeout: 10000 });
        const at = await page.evaluate(() => { const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite, hp = gs.scene.get('UIScene').hero.hp; return { x: me.x, y: me.y + 23, full: hp.now === hp.max }; });
        expect(Math.hypot(at.x - town.x, at.y - town.y), JSON.stringify(at)).toBeLessThan(48);
        expect(at.full).toBe(true);
        // Its packs come (the zone cleared, they fight only if you come near): every one of them felled and come back
        // again, none by where you came to
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.family === 'z28'), null, { timeout: 30000 });
        const near = await page.evaluate(async ([x, y]) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, { PLACES } = await import('/src/battle/FieldDemons.js');
            for (const p of PLACES) if (p.family === 'z28' && !p.lair) { fd.fell.add(p.i); fd.slain.add(p.i); fd.fellAt.set(p.pack, -1e9); }
            for (const f of fd.foes) if (f.family === 'z28' && !f.spec.boss) { f.state = 'dead'; f.hp = 0; }
            fd._regrowT = -Infinity;
            fd._regrow({ x: 0, y: 0 });        // (you far off: only where you come to holds them back)
            return fd.foes.filter(f => f.family === 'z28' && f.hp > 0).map(f => Math.round(Math.hypot(f.foe.x - x, f.foe.y - y) / 32));
        }, [town.x, town.y]);
        expect(near.length, 'packs came back').toBeGreaterThan(0);
        expect(Math.min(...near), 'none in reach of where you came to (the road\'s reach, 7 tiles, the furthest)').toBeGreaterThan(9);
    });

    test("fallen as you go into a place, you're there, standing, at full health (the user's: they went into Dunmere as a blow felled them, and were nowhere: put back at the world's start inside the castle's map)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await standAt(page, POINT.x, POINT.y);
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.length, null, { timeout: 30000 });
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, hp = gs.scene.get('UIScene').hero.hp;
            fd._hurt(fd.you, hp.max * 10, { x: 0, y: 0 });
            gs.enterPlace({ name: 'Castle Dunmere', x: 10960, y: 10188 });
        });
        await page.waitForTimeout(5000);
        const r = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
            return { town: !!gs.town, on: !!gs.town && me.x > 0 && me.y > 0 && me.x < gs.town.width && me.y < gs.town.height,
                visible: me.visible, fallen: !!gs._fallenInField, full: gs.scene.get('UIScene').hero.hp.now === gs.scene.get('UIScene').hero.hp.max };
        });
        expect(r).toEqual({ town: true, on: true, visible: true, fallen: false, full: true });
    });

    test("those you've slain stay down: into a place and out again (the user's, to try: the castle's healer between fights), or off and back", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const { PLACES } = await places(page);
        await atThePoint(page);
        const gone = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const two = fd.foes.slice(0, 2);
            for (const f of two) fd._strikeFoe(f, 1e12, { x: f.foe.x, y: f.foe.y + 30 });       // (each made for its step as it's taken on)
            fd.release();           // (as going into a place does)
            return two.map(f => f.i);
        });
        expect(await field(page).then(f => f.count)).toBe(0);
        await expect.poll(() => field(page).then(f => f.drawn), { timeout: 30000 }).toBe(PLACES.filter(p => !p.lair).length - 2);
        const back = await page.evaluate((gone) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => gone.includes(f.i)).length, gone);
        expect(back).toBe(0);
    });
});

test.describe('A unit Wesnoth drew no walk for steps all the same', () => {
    test("the ruffian hops a step at a time by the distance it goes (two a tile, its shadow on the ground, dust at each footfall), squashes and stretches, rocks and leans, turns like paper; struck, it freezes, flashes, plays its defend and the ground shakes; the goblin spearman, drawn running, runs", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        expect(await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return { ruffian: fd.foes.find(f => f.kind === 'ruffian').foe.slides, spearman: fd.foes.find(f => f.kind === 'spearman').foe.slides };
        })).toEqual({ ruffian: true, spearman: false });
        // Walked by hand, frame by frame (no frame of the game's between): a tile right at full pace, a tile at half, then back left
        const walk = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.kind === 'ruffian');
            for (const o of fd.foes) if (o !== f) o.stun = 1e9;
            const foe = f.foe, s = foe.sprite, fx = gs.effects;
            let puffs = 0;
            const footstep = fx.footstep.bind(fx);
            fx.footstep = (x, y) => { puffs++; footstep(x, y); };
            const out = { lifts: [], feet: [], shadow: [], tilts: [], stretch: [] };
            const go = (dx, px, pace) => {
                const x0 = s.x, falls0 = puffs;
                for (let n = 0; n < 400 && Math.abs(s.x - x0) < px; n++) {
                    fd._step(f, dx, 0, 0.016, pace);
                    foe.tick(16);
                    out.lifts.push(foe.lift);
                    out.feet.push(foe.y - (s.y + 23));
                    out.shadow.push(foe.shadow.y - foe.y);
                    out.tilts.push(s.rotation * dx);
                    out.stretch.push(Math.abs(s.scaleX * s.scaleY - foe.scale * foe.scale) / (foe.scale * foe.scale));
                }
                return { falls: puffs - falls0, moved: Math.abs(s.x - x0) };
            };
            f.state = 'post';
            // (on open ground in its zone, with room either way)
            for (let dx = -200; dx <= 200; dx += 8) {
                const x = f.post.x + dx;
                if ([-70, -35, 0, 35, 70].every(o => fd._open(x + o, f.post.y) && gs.overworld.zoneAt(x + o, f.post.y)?.id === f.zone)) { s.setPosition(x, f.post.y - 23); break; }
            }
            foe._flip(false);
            foe._turnT = 0;
            s.setFlipX(false);
            const still = s.x;
            for (let n = 0; n < 30; n++) { fd._step(f, 0, 0, 0.016); foe.tick(16); }
            const restLift = foe.lift;
            out.full = go(1, 33, 1);
            out.half = go(1, 33, 0.5);
            // turning: no instant mirror, the width goes through nothing
            const widths = [];
            let flipAt = null;
            for (let n = 0; n < 20; n++) {
                fd._step(f, -1, 0, 0.016);
                foe.tick(16);
                widths.push(Math.abs(s.scaleX) / foe.scale);
                if (flipAt === null && s.flipX) flipAt = n;
            }
            out.turn = { min: Math.min(...widths), first: widths[0], end: widths.at(-1), flipAt, flipped: s.flipX };
            out.back = go(-1, 33, 1);
            fx.footstep = footstep;
            return { ...out, restLift, still };
        });
        // Two footfalls a tile, at any pace: tied to the distance, not the time
        expect(walk.full.falls).toBe(2);
        expect(walk.half.falls).toBe(2);
        expect(walk.restLift).toBe(0);
        // A hop about three pixels high, its feet (where it is) never moved by it, its shadow on the ground
        expect(Math.max(...walk.lifts)).toBeGreaterThan(2.5);
        expect(Math.max(...walk.lifts)).toBeLessThanOrEqual(3.5);
        expect(walk.feet.every(d => Math.abs(d) < 0.01)).toBe(true);
        expect(walk.shadow.every(d => Math.abs(d) < 0.5)).toBe(true);
        // Squash and stretch by a few per cent, its area kept
        expect(Math.max(...walk.lifts.map((l, i) => walk.stretch[i]))).toBeLessThan(0.02);
        // Leaning into the way it goes, rocking a few degrees either way
        const deg = walk.tilts.map(r => r * 180 / Math.PI);
        expect(deg.filter(d => d > 0).length).toBeGreaterThan(deg.length / 2);
        expect(Math.max(...deg.map(Math.abs))).toBeLessThan(10);
        // A paper turn: the width squeezed through nothing, flipped there, and opened out again
        expect(walk.turn.first).toBeGreaterThan(0.5);
        expect(walk.turn.min).toBeLessThan(0.2);
        expect(walk.turn.flipAt).toBeGreaterThan(0);
        expect(walk.turn.flipped).toBe(true);
        expect(walk.turn.end).toBeGreaterThan(0.95);
        expect(walk.back.falls).toBeGreaterThanOrEqual(2);       // (and one more, maybe, its feet coming on round)
        // Struck: it holds still a moment, flashes white, plays its defend, and the ground shakes a little
        const hit = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.kind === 'ruffian');
            f.state = 'chase';
            fd._strikeFoe(f, 1, { x: f.foe.x - 30, y: f.foe.y });
            return { freeze: fd._freeze, anim: f.foe.sprite.anims.currentAnim?.key, tinted: f.foe.sprite.isTinted, shake: gs.cameras.main.shakeEffect.isRunning };
        });
        expect(hit).toEqual({ freeze: 70, anim: 'foe-ruffian-defend-s', tinted: true, shake: true });
        // Gone with it: its shadow too
        const gone = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), f = gs.fieldDemons.foes.find(f => f.kind === 'ruffian');
            const shadow = f.foe.shadow;
            gs.fieldDemons.release();
            return shadow.active;
        });
        expect(gone).toBe(false);
    });
});

test.describe('Each in a pack comes its own way (after Pac-Man\'s ghosts)', () => {
    test('a pack has a chaser, a flanker and an ambusher (and a wanderer when it is big enough); the ambusher makes for where you are going, the flanker for your far side from its packmates, the wanderer drifts about you close up', async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const { PLACES, PACKS } = await places(page);
        // Every pack's fighters: the first a chaser, then a flanker, an ambusher, a wanderer...; its shooters keep back
        for (let pack = 0; pack < PACKS.length; pack++) {
            const roles = PLACES.filter(p => p.pack === pack).map(p => p.role);
            expect(roles.filter(r => r !== 'caster').slice(0, 3), `pack ${pack}`).toEqual(['chaser', 'flanker', 'ambusher'].slice(0, roles.filter(r => r !== 'caster').length));
        }
        expect(PLACES.some(p => p.role === 'wanderer')).toBe(true);
        expect(PLACES.filter(p => SHOOTERS.includes(p.kind)).every(p => p.role === 'caster')).toBe(true);
        await atThePoint(page);
        const goals = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const pack = fd.foes.find(f => f.role === 'wanderer').pack, of = (role) => fd.foes.find(f => f.pack === pack && f.role === role);
            const you = { x: 5000, y: 5000 };
            for (const f of fd.foes.filter(f => f.pack === pack)) f.state = 'chase';
            const put = (f, x, y) => f.foe.sprite.setPosition(x, y - fd.FEET);
            // you going east: the ambusher, south of you, makes for well ahead of you
            fd._heading = { x: 1, y: 0 };
            put(of('ambusher'), you.x, you.y + 200);
            const ambush = fd._goal(of('ambusher'), you, 200, true, 16);
            // its packmates west of you: the flanker, north, makes for your east
            for (const f of fd.foes.filter(f => f.pack === pack && f.role !== 'flanker')) put(f, you.x - 150, you.y);
            put(of('flanker'), you.x, you.y - 300);
            const flank = fd._goal(of('flanker'), you, 300, true, 16);
            // the wanderer, three tiles off, waiting its turn: somewhere about you, out of reach; far off, straight at you
            const w = of('wanderer');
            w.cd = 1e9;
            put(w, you.x + 96, you.y);
            const near = [...Array(20)].map(() => { w.wanderT = 0; const g = fd._goal(w, you, 96, true, 16); return g && Math.hypot(g.x - you.x, g.y - you.y); });
            put(w, you.x + 400, you.y);
            const far = fd._goal(w, you, 400, true, 16);
            return { ambush: ambush && [ambush.x - you.x, ambush.y - you.y], flank: flank && [flank.x - you.x, flank.y - you.y], near, reach: w.spec.reach, far, chaser: fd._goal(of('chaser'), you, 300, true, 16) };
        });
        expect(goals.ambush[0]).toBeGreaterThanOrEqual(100);
        expect(Math.abs(goals.ambush[1])).toBeLessThan(5);
        expect(goals.flank[0]).toBeGreaterThan(0);          // (on its way round to the east)
        expect(goals.near.every(r => r > goals.reach)).toBe(true);
        expect(goals.far).toBe(null);
        expect(goals.chaser).toBe(null);
    });

    test('roused, a pack closes round you from more than one side', async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        const { PLACES } = await places(page);
        await atThePoint(page);
        const pack = PLACES.find(p => p.role === 'wanderer').pack;
        await keepUp(page);
        const spread = await page.evaluate(async (pack) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
            const them = fd.foes.filter(f => f.pack === pack && !f.spec.ranged);
            for (const f of fd.foes) if (f.pack !== pack) f.stun = 1e9;
            const p = them[0].post;
            // you, four tiles off the pack, standing still
            for (const [ux, uy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (fd._open(p.x + ux * 128, p.y + uy * 128)) { me.setPosition(p.x + ux * 128, p.y + uy * 128 - 23); break; }
            me.body.reset(me.x, me.y);
            for (const f of them) f.state = 'chase';
            let most = 0;
            // (five seconds of the fight, run by hand 50 ms a turn and looked at every turn: looked at once a frame, under
            // load a frame was a quarter of a second of it, and the moments they stood widest apart went unseen)
            gs.scene.pause();
            for (let t = 0; t < 5000; t += 50) {
                ui.hero.hp.max = 1e6; ui.hero.hp.now = 1e6;
                fd._tick(50, { x: me.x, y: me.y + 23 });
                const a = them.filter(f => f.hp > 0 && Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23) < 110).map(f => Math.atan2(f.foe.y - me.y - 23, f.foe.x - me.x));
                for (const x of a) for (const y of a) most = Math.max(most, Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))));
            }
            gs.scene.resume();
            return most * 180 / Math.PI;
        }, pack);
        // (more than a right angle apart about you: from more than one side. It was 110, inside what a pack does: run
        // by hand, sixteen times on the code as deployed in November 2026, the widest ranged 107 to 179)
        expect(spread).toBeGreaterThan(90);
    });
});

test.describe('Struck again and again, a foe still strikes back', () => {
    test("struck as fast as you can swing, a foe still strikes back (the user's: they kept hitting one faster than it could attack, wearing it down): a blow staggers it once, then not again for a moment", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await strikesBack(page);
    });

    test("on a slow phone too (the CPU slowed eight times): a foe struck as fast as you can swing still strikes back, not slowed against you", async ({ page }) => {
        // (its long frames were cut to 50 ms and a hit-stop held a whole one: it walked and wound up in slow motion while you didn't)
        test.setTimeout(180000);
        await enterWorld(page);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 8 });
        await strikesBack(page);
    });

    test("with rock or water between it and you and the way round not straight, it finds the way round to you (the user's: one stood stuck on a ledge above them)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        // (spots in the Point, found here: foe and you with what blocks between, the straight way not open)
        const reached = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
            const f = fd.foes.find(o => o.kind === 'impaler');
            for (const o of fd.foes) if (o !== f) o.stun = 1e9;
            const mine = (x, y) => fd._open(x, y) && gs.overworld.zoneAt(x, y)?.id === f.zone;
            const spots = [];
            for (let py = 12500; py < 13600 && spots.length < 3; py += 40) for (let px = 6100; px < 7100 && spots.length < 3; px += 40) {
                if (!mine(px, py)) continue;
                for (const [dx, dy] of [[0, 160], [160, 0], [0, -160], [-160, 0]]) {
                    const qx = px + dx, qy = py + dy;
                    if (!mine(qx, qy) || fd._straight({ x: px, y: py }, { x: qx, y: qy }, f) || spots.some(s => Math.hypot(s[0] - px, s[1] - py) < 300)) continue;
                    // (and a way round there is, in its zone, as the game's own search finds it)
                    f.foe.sprite.setPosition(px, py - 23);
                    if (fd._route(f.foe, { x: qx, y: qy }, 16 * 32, f)) { spots.push([px, py, qx, qy]); break; }
                }
            }
            const out = [];
            for (const [px, py, qx, qy] of spots) {
                f.foe.sprite.setPosition(px, py - 23);
                Object.assign(f, { state: 'chase', cornered: 0, flank: 0, lost: false, lookT: 1e9, route: null, stuckAt: null, idle: null });
                let ok = false, game = 0, trail = [], last = '';
                // (timed by the game's own clock, as far as a foe goes in a frame, not the wall's: under load it ran out)
                while (game < 15000 && !ok) {
                    ui.hero.hp.now = ui.hero.hp.max;
                    me.setPosition(qx, qy - 23); me.body.reset(me.x, me.y);
                    ok = Math.hypot(f.foe.x - qx, f.foe.y - qy) < 70 || f.state === 'windup';
                    const st = `${f.state}${f.route ? ' r' + f.route.length : ''}`;
                    if (st !== last || Math.floor(game / 500) !== Math.floor((game - 50) / 500)) { trail.push(`${Math.round(game)} ${st} ${Math.round(f.foe.x)},${Math.round(f.foe.y)} to ${f.route?.[0] ? Math.round(f.route[0].x) + ',' + Math.round(f.route[0].y) : '-'} c${Math.round(f.cornered || 0)} stun${Math.round(f.stun || 0)} st${Math.round(f.stall || 0)} idle${f.idle ? Math.round(f.idle.t) : '-'} slow${f.slow || 0} frz${Math.round(fd._freeze || 0)} held${fd._held ? 1 : 0}${(() => {
                        // (what holds it: the nearest other body, whether its next step is open ground, the frame)
                        const o = fd.foes.filter(o => o !== f && o.hp > 0).map(o => Math.hypot(o.foe.x - f.foe.x, o.foe.y - f.foe.y)).sort((a, b) => a - b)[0];
                        const p = f.route?.[0], g = p && Math.hypot(p.x - f.foe.x, p.y - f.foe.y), may = fd._walk(f);
                        const open = p && g ? may(f.foe.x + (p.x - f.foe.x) / g * 4, f.foe.y + (p.y - f.foe.y) / g * 4) : null;
                        return ` near${Math.round(o ?? -1)} open${open === null ? '-' : open ? 1 : 0} dt${Math.round(gs.game.loop.delta)}`;
                    })()}`); last = st; }
                    await new Promise(r => requestAnimationFrame(r));
                    game += Math.min(gs.game.loop.delta, 50);
                }
                out.push(ok || trail.join(' | '));
            }
            for (const o of fd.foes) o.stun = 0;
            return { spots, out };
        });
        expect(reached.spots.length, 'spots with rock or water between').toBeGreaterThan(0);
        expect(reached.out.every(o => o === true), JSON.stringify(reached)).toBe(true);
    });
});

test.describe('Never stuck', () => {
    test("a swing's step in never takes you into the water (the user's, December 2026: swinging a mace at a foe across the water below Highmarket, they were stepped into the river and couldn't walk out)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        const out = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const f = fd.foes.find(o => o.kind === 'rat' && o.foe.ready);
            for (const o of fd.foes) o.stun = 1e9;
            // (spots on the Point's shore: your feet on open ground, the water a step in toward a foe out over it)
            const spots = [];
            for (let py = 12300; py < 13700 && spots.length < 4; py += 24) for (let px = 5900; px < 7200 && spots.length < 4; px += 24) {
                if (!fd._open(px, py) || spots.some(s => Math.hypot(s.x - px, s.y - py) < 200)) continue;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    if (!fd._open(px + dx * 8, py + dy * 8) || fd._open(px + dx * 24, py + dy * 24)) continue;
                    spots.push({ x: px, y: py, dx, dy });
                    break;
                }
            }
            const wet = [];
            for (const s of spots) {
                gs.tweens.killTweensOf(me);
                me.setPosition(s.x, s.y - 23); me.body.reset(me.x, me.y);
                f.foe.sprite.setPosition(s.x + s.dx * 56, s.y + s.dy * 56 - 23);
                fd._swing(fd.you);
                await new Promise(r => setTimeout(r, 400));
                if (!fd._open(me.x, me.y + 23)) wet.push([s, Math.round(me.x), Math.round(me.y + 23)]);
            }
            for (const o of fd.foes) o.stun = 0;
            return { spots: spots.length, wet };
        });
        expect(out.spots, 'spots on the shore').toBeGreaterThan(0);
        expect(out.wet, JSON.stringify(out.wet)).toEqual([]);
    });

    test("going round by its way, it doesn't catch on a rock's corner a hair off its line (the ledge test's foe stood 6 s a hundredth of a pixel above a turn of its way, the tile beside it over its zone's edge, creeping toward the line and never there)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        const held = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            gs.scene.pause();
            const f = fd.foes.find(o => o.kind === 'impaler');
            const out = [];
            // (where it stood by the Point's ledge: its way on east along y 12768, a tile's top line, the tile east of it above that line another zone)
            for (const off of [0.1, 0.25, 0.4, 0.6, 0.8, 1, 1.5, 2, 3]) {
                f.foe.sprite.setPosition(6207, 12768 - off - 23);
                Object.assign(f, { state: 'chase', clear: false, clearT: 1e9, route: [{ x: 6224, y: 12768 }, { x: 6240, y: 12768 }, { x: 6256, y: 12768 }], slow: 0 });
                const x0 = f.foe.x;
                for (let k = 0; k < 15; k++) fd._way(f, { x: 6340, y: 12740 }, 33, 0.033);
                if (f.foe.x - x0 < 10) out.push(`${off}: ${Math.round((f.foe.x - x0) * 10) / 10} px`);
            }
            gs.scene.resume();
            return out;
        });
        expect(held, 'half a second on its way, it went under 10 px').toEqual([]);
    });

    test("wherever you are in the Point, a foe gets to you or gives up and walks home (never put back there: the user's): none stands stuck at rock or water (the user's, five times: the great bear stood stuck by the castle)", async ({ page }) => {
        test.setTimeout(300000);
        await enterWorld(page);
        await atThePoint(page);
        await bossOut(page);
        // (the game held, each foe's mind run by hand, 50 ms a turn: from about you, toward you; then home, to its own post)
        const stuck = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            gs.scene.pause();
            let r = 7;
            const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
            const out = [];
            for (const kind of ['rouser', 'impaler']) {
                const f = fd.foes.find(o => o.kind === kind), post = { ...f.post };     // (the Rouser come ashore: bossOut)
                for (const o of fd.foes) if (o !== f) { o.stun = 1e12; o.foe.sprite.setPosition(0, 0); }
                // (in its zone: it never leaves it, and out of it you're out of its reach)
                const mine = (x, y) => fd._open(x, y) && gs.overworld.zoneAt(x, y)?.id === f.zone;
                for (let py = 12400; py < 13700; py += 96) for (let px = 6050; px < 7150; px += 96) {
                    if (!mine(px, py)) continue;
                    let sx, sy, tries = 0;
                    do {
                        const a = rnd() * 6.283, d = (3 + rnd() * 6) * 32;
                        sx = px + Math.cos(a) * d; sy = py + Math.sin(a) * d;
                    } while (!mine(sx, sy) && ++tries < 30);
                    if (tries >= 30) continue;
                    f.foe.sprite.setPosition(sx, sy - fd.FEET);
                    me.setPosition(px, py - fd.FEET);
                    Object.assign(f, { state: 'chase', cd: 0, stun: 0, calm: 0, cornered: 0, flank: 0, lost: false, lookT: 1e9, route: null, clearT: 0, idle: null, t: 0, hp: f.maxHp });
                    let got = false;
                    for (let t = 0; t < 30000 && !got; t += 50) {
                        fd._think(f, 50, 0.05, { x: px, y: py }, false);
                        got = f.state === 'windup' || f.state === 'recover' || f.state === 'home';     // (or, no way to you, it gave up)
                    }
                    // and from there (you got away), home
                    if (f.state === 'windup') f.foe.tint(null);
                    Object.assign(f, { calm: 0, lost: false, lookT: 1e9 });
                    Object.assign(f, { state: 'home', route: null, clearT: 0 });
                    let home = false, jump = 0;
                    for (let t = 0; t < 60000 && !home; t += 50) {
                        const was = { x: f.foe.x, y: f.foe.y };
                        fd._think(f, 50, 0.05, { x: 0, y: 0 }, false);
                        jump = Math.max(jump, Math.hypot(f.foe.x - was.x, f.foe.y - was.y));
                        home = f.state === 'post';
                    }
                    if (!got || !home || jump > 20) out.push({ kind, you: [px, py], from: [Math.round(sx), Math.round(sy)], got, home, jump, at: [Math.round(f.foe.x), Math.round(f.foe.y)] });
                    f.post = post;
                }
                f.foe.sprite.setPosition(post.x, post.y - fd.FEET);
                f.state = 'post';
            }
            for (const o of fd.foes) o.stun = 0;
            gs.scene.resume();
            return out;
        });
        expect(stuck).toEqual([]);
    });
});

test.describe('A menu open, the fight holds', () => {
    test("on the Upgrade page no foe strikes you (the user's: upgrading, they were attacked), and back on the map you have a moment before they do", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await keepUp(page);
        await atThePoint(page);
        const watch = () => page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene');
            if (!fd._seen) {
                fd._seen = { windups: 0, hurt: 0 };
                const w = fd._windup.bind(fd);
                fd._windup = (o) => { fd._seen.windups++; w(o); };
            }
            fd._seen.windups = 0;
            fd._hpAt = ui.hero.hp.now;
        });
        const seen = () => page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene');
            return { windups: fd._seen.windups, lost: fd._hpAt - ui.hero.hp.now };
        });
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const f = fd.foes.find(o => o.kind === 'rat' && o.foe.ready);
            me.setPosition(f.post.x + 50, f.post.y - fd.FEET);
            me.body.reset(me.x, me.y);
            fd._rouse(f.pack);
            gs.scene.get('UIScene').gear.openUpgrades();
        });
        await watch();
        await page.waitForTimeout(5000);
        expect(await seen()).toEqual({ windups: 0, lost: 0 });
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').gear.close());
        await watch();
        await page.waitForTimeout(900);
        expect(await seen()).toEqual({ windups: 0, lost: 0 });
        // (then the fight goes on)
        await expect.poll(async () => (await seen()).windups, { timeout: 10000 }).toBeGreaterThan(0);
    });
});

test.describe('Shadowstrike on the map', () => {
    test("a thief's Shadowstrike: gone in shadow and there again behind the foe, seen (the user's: they were left invisible, their light walking about with no one in it)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await keepUp(page);
        await atThePoint(page);
        const alpha = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene'), me = gs.localPlayer.sprite;
            ui.spellbook = new ui.spellbook.constructor({ spells: ui.inventory.catalogue.spells, heroClass: 'thief', saved: false });
            ui.spellbook.equip('shadowstrike');
            ui.hero.mp.max = ui.hero.mp.now = 50;
            const f = fd.foes.find(o => o.kind === 'rat' && o.foe.ready);
            me.setPosition(f.foe.x + 60, f.foe.y - 23);
            me.body.reset(me.x, me.y);
            fd._rouse(f.pack);
            await new Promise(r => setTimeout(r, 300));
            fd.castEquipped();
            await new Promise(r => setTimeout(r, 2000));
            return me.alpha;
        });
        expect(alpha).toBe(1);
    });
});

test.describe('A blow holds the world only a moment', () => {
    test("a blow landing as they go (a spell's, struck just as you go through a door) doesn't leave everything held still (the user had seen it)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page);
        await keepUp(page);
        await atThePoint(page);
        const paused = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const f = fd.foes.find(o => o.foe.ready);
            const from = { x: f.foe.x + 30, y: f.foe.y };
            gs._changingRoom = true;        // (gone through a door: they're let go)
            await new Promise(r => setTimeout(r, 200));
            fd._strikeFoe(f, 1, from);      // (and the spell's blow lands)
            await new Promise(r => setTimeout(r, 1500));
            const paused = gs.anims.paused;
            gs._changingRoom = false;
            return paused;
        });
        expect(paused).toBe(false);
    });
});

test.describe("The first area is blocked off (the user's: the story beyond isn't written yet)", () => {
    /** A guard by the road out of Riverhold (`woods`) with open road a few tiles from it, and wood beside it: at its
     * edge (within BAR_DEEP tiles in, where it warns) and deeper (where it fights), both within its reach. */
    const roadside = (page) => page.evaluate(async () => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
        const { PACKS, BAR_DEEP, NOTICE_DEEP } = await import('/src/battle/FieldDemons.js');
        const open = (x, y) => !ow.boxBlocked(x - 9, y - 5, 18, 10), depth = (x, y) => ow.forest.depthAt(x, y);
        const near = (gx, gy, ok, r0 = 32, r1 = 144) => {
            for (let r = r0; r <= r1; r += 16) for (let a = 0; a < 16; a++) {
                const x = gx + Math.cos(a * Math.PI / 8) * r, y = gy + Math.sin(a * Math.PI / 8) * r;
                if (open(x, y) && ow.zoneAt(x, y)?.id === 33 && ok(depth(x, y))) return { x, y };
            }
            return null;
        };
        // (one of Riverhold's wood's own, zone 33's: the Market Fields' wood has its elves too, by zone 33's edge)
        for (const p of PACKS.filter(p => p.guard && p.woods && ow.zoneAt(...p.at)?.id === 33)) {
            const [gx, gy] = p.at;
            const road = near(gx, gy, d => !(d > 0), 64, 192), edge = near(gx, gy, d => d > 0 && d < NOTICE_DEEP),
                dim = near(gx, gy, d => d === NOTICE_DEEP), deep = near(gx, gy, d => d > BAR_DEEP + 0.5);
            if (road && edge && dim && deep) return { family: p.family, at: { x: gx, y: gy }, road, edge, dim, deep };
        }
        return null;
    });
    const guard = (page, at) => page.evaluate(({ x, y }) => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
        // (the one posted there: where two zones' woods meet, another's guard can stand a tile off)
        const f = gs.fieldDemons.foes.filter(f => f.post && Math.hypot(f.post.x - x, f.post.y - y) < 48 && f.family.startsWith('guards'))
            .sort((a, b) => Math.hypot(a.post.x - x, a.post.y - y) - Math.hypot(b.post.x - x, b.post.y - y))[0];
        return f && { state: f.state, kind: f.kind, hp: f.maxHp, barring: !!f.barring, off: Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23), onRoad: !(gs.overworld.forest.depthAt(f.foe.x, f.foe.y) > 0), ready: f.foe.ready };
    }, at);
    const notice = (page) => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene')._notice?.text ?? '');
    const hurt = (page) => page.evaluate(() => { const ui = window.__PHASER_GAME.scene.getScene('UIScene'); return ui.hero.hp.max - ui.hero.hp.now; });

    test("on the road out of Riverhold no guard comes for you; a step into the wood nothing comes; on where it darkens one comes and warns you off, striking no blow (the user's: they died before they knew it, then found it came too near the edge); deeper, it fights, far too strong; and it never sets foot on the road", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const spot = await roadside(page);
        expect(spot).not.toBeNull();
        await standAt(page, spot.road.x, spot.road.y);
        await expect.poll(() => guard(page, spot.at).then(g => g?.ready), { timeout: 30000 }).toBe(true);
        // On the road, a few tiles off it: it stands
        await page.waitForTimeout(2500);
        expect((await guard(page, spot.at)).state).toBe('post');
        // A step into the trees, before the gloom falls: it still stands (the user's: it came too near the edge)
        await standAt(page, spot.edge.x, spot.edge.y);
        await page.waitForTimeout(2500);
        const g1 = await guard(page, spot.at);
        expect(g1.state, 'at the very edge it stands').toBe('post');
        expect(g1.barring, 'and says nothing yet').toBe(false);
        // On in, where the wood darkens: it comes and stands before you, and says why you may go no further
        await standAt(page, spot.dim.x, spot.dim.y);
        await expect.poll(() => guard(page, spot.at).then(g => g.barring && g.off < 64), { timeout: 10000 }).toBe(true);
        expect(await notice(page)).toMatch(/Turn back/);
        await page.waitForTimeout(3000);
        const g0 = await guard(page, spot.at);
        expect(g0.state, 'it warns, it does not fight').toBe('post');
        expect(await hurt(page), 'no blow struck').toBe(0);
        // Walked straight at it, you can't pass through it: it stands in your way (the user's: a block, not just words)
        const where = () => page.evaluate(({ x, y }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
            const f = gs.fieldDemons.foes.find(f => f.post && Math.hypot(f.post.x - x, f.post.y - y) < 48);
            return { me: { x: me.x, y: me.y + 23 }, it: { x: f.foe.x, y: f.foe.y } };
        }, spot.at);
        const w0 = await where();
        const dx = w0.it.x - w0.me.x, dy = w0.it.y - w0.me.y;
        const [key, axis, sign] = Math.abs(dx) > Math.abs(dy) ? [dx > 0 ? 'ArrowRight' : 'ArrowLeft', 'x', Math.sign(dx)] : [dy > 0 ? 'ArrowDown' : 'ArrowUp', 'y', Math.sign(dy)];
        // Every frame she's in your way: how she turns and how she moves
        await page.evaluate(({ x, y }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            const f = gs.fieldDemons.foes.find(f => f.post && Math.hypot(f.post.x - x, f.post.y - y) < 48);
            const log = window.__barLog = [];
            window.__barRec = () => log.push({ mx: gs.localPlayer.sprite.x, my: gs.localPlayer.sprite.y + 23, bar: !!f.barring, x: f.foe.x, y: f.foe.y, left: f.foe.left, turn: f.foe._turnT, rot: f.foe.sprite.rotation });
            gs.events.on('postupdate', window.__barRec);
        }, spot.at);
        await page.keyboard.down(key);
        await page.waitForTimeout(1800);
        await page.keyboard.up(key);
        await page.waitForTimeout(1500);       // ...and standing there, up against her
        const log = await page.evaluate(() => {
            window.__PHASER_GAME.scene.getScene('GameScene').events.off('postupdate', window.__barRec);
            return window.__barLog;
        });
        // She doesn't turn like a card (the user's: they'd rather the elves didn't), and doesn't shake: blocking you,
        // she faces one way, and her steps don't go back and forth
        const flips = log.filter((s, i) => i && s.left !== log[i - 1].left).length;
        let backs = 0;
        for (let i = 2; i < log.length; i++) {
            const a = { x: log[i - 1].x - log[i - 2].x, y: log[i - 1].y - log[i - 2].y }, b = { x: log[i].x - log[i - 1].x, y: log[i].y - log[i - 1].y };
            if (Math.hypot(a.x, a.y) > 0.3 && Math.hypot(b.x, b.y) > 0.3 && a.x * b.x + a.y * b.y < 0) backs++;
        }
        const diag = JSON.stringify({ frames: log.length, flips, backs, turning: log.filter(s => s.turn > 0).length, rocking: log.filter(s => Math.abs(s.rot) > 0.01).length, sample: log.filter((_, i) => i % 4 === 0).map(s => [Math.round(s.x), Math.round(s.y), Math.round(s.mx), Math.round(s.my), s.left ? 'L' : 'R', s.bar]) });
        expect(log.filter(s => s.turn > 0).length, `no card turn: ${diag}`).toBe(0);
        expect(flips, `facing one way: ${diag}`).toBeLessThanOrEqual(1);
        expect(backs, `no shaking: ${diag}`).toBeLessThanOrEqual(2);
        const w1 = await where();
        // (you'd have walked over 200 px: you got no further than where it stood)
        expect((w1.me[axis] - w0.me[axis]) * sign, `no further than up to it: ${diag}`).toBeLessThan(Math.abs(w0.it[axis] - w0.me[axis]));
        expect(Math.hypot(w1.it.x - w1.me.x, w1.it.y - w1.me.y), 'it stands before you still').toBeLessThan(48);
        expect((await guard(page, spot.at)).barring, 'warning you, not fighting').toBe(true);
        expect(await hurt(page), 'and still no blow').toBe(0);
        // Deeper in: it fights, and the Point's whole climb wouldn't make you its match
        await standAt(page, spot.deep.x, spot.deep.y);
        await expect.poll(() => guard(page, spot.at).then(g => g.state), { timeout: 10000 }).toMatch(/chase|windup|recover/);
        const g = await guard(page, spot.at);
        expect(g.kind, 'Fernwick Dales\' elf, the plan\'s, no woses').toBe('shamanguard');
        expect(g.hp).toBeGreaterThan(1e6);
        // Back on the road: it turns for home, never stepping out of the trees
        await standAt(page, spot.road.x, spot.road.y);
        for (let k = 0; k < 15; k++) {
            expect((await guard(page, spot.at)).onRoad, 'never on the road').toBe(false);
            await page.waitForTimeout(200);
        }
        await expect.poll(() => guard(page, spot.at).then(g => g.state), { timeout: 10000 }).toMatch(/home|post/);
    });

    test("she heeds you before she stops you (the user's, picked from mock-ups): a step into her trees a \"!\" pops over her head; on where it darkens, \"No further!\" in a bubble over her as she stops you; back on the road both go, and nothing of them is kept", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        // (only the guards: by Riverhold's road the Market Fields' riders come for you too)
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.only = (fam) => fam.startsWith('guards'); });
        const spot = await roadside(page);
        expect(spot).not.toBeNull();
        await standAt(page, spot.road.x, spot.road.y);
        await expect.poll(() => guard(page, spot.at).then(g => g?.ready), { timeout: 30000 }).toBe(true);
        await page.waitForTimeout(1500);
        // What's over her, every frame
        await page.evaluate(({ x, y }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const f = fd.foes.filter(f => f.post && Math.hypot(f.post.x - x, f.post.y - y) < 48 && f.family.startsWith('guards'))
                .sort((a, b) => Math.hypot(a.post.x - x, a.post.y - y) - Math.hypot(b.post.x - x, b.post.y - y))[0];
            window.__heeds = [];
            window.__heedRec = () => { const h = fd.heeds.on(f); window.__heeds.push({ bang: h.bang, words: h.words, barring: !!f.barring, sh: f.shadowK, n: fd.heeds.count, st: f.state }); };
            gs.events.on('postupdate', window.__heedRec);
        }, spot.at);
        const seen = () => page.evaluate(() => { const l = window.__heeds; window.__heeds = []; return l; });
        expect((await seen()).some(h => h.bang || h.words), 'on the road, nothing over her').toBe(false);
        await standAt(page, spot.edge.x, spot.edge.y);
        await page.waitForTimeout(1200);
        const atEdge = await seen();
        expect(atEdge.some(h => h.bang), `a step into her trees: her "!" ${JSON.stringify(atEdge.filter((_, i) => i % 10 === 0))}`).toBe(true);
        expect(atEdge.some(h => h.words), 'but no words yet').toBe(false);
        await standAt(page, spot.dim.x, spot.dim.y);
        await expect.poll(() => guard(page, spot.at).then(g => g.barring), { timeout: 10000 }).toBe(true);
        await page.waitForTimeout(1000);
        const stopped = await seen();
        expect(stopped.find(h => h.words)?.words, 'stopping you, her words over her').toBe('No further!');
        await standAt(page, spot.road.x, spot.road.y);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.heeds.count), { timeout: 10000 }).toBe(0);
        const left = await seen();
        expect(left.slice(-5).some(h => h.bang || h.words), 'back on the road, gone').toBe(false);
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').events.off('postupdate', window.__heedRec));
    });

    test("walking on in where the wood darkens, the guard warns you once and holds her ground, not flickering between warning you and stepping back (the user's: they were still flashing)", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        // The first few posts by the road out of Riverhold, each with the road a few tiles off it
        const spots = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
            const { PACKS } = await import('/src/battle/FieldDemons.js');
            const open = (x, y) => !ow.boxBlocked(x - 9, y - 5, 18, 10), depth = (x, y) => ow.forest.depthAt(x, y);
            const out = [];
            for (const p of PACKS.filter(p => p.guard && p.woods && ow.zoneAt(...p.at)?.id === 33)) {      // (the road out of Riverhold's)
                const [gx, gy] = p.at;
                let road = null;
                for (let r = 64; r <= 192 && !road; r += 16) for (let a = 0; a < 16 && !road; a++) {
                    const x = gx + Math.cos(a * Math.PI / 8) * r, y = gy + Math.sin(a * Math.PI / 8) * r;
                    if (open(x, y) && !(depth(x, y) > 0)) road = { x, y };
                }
                if (road) out.push({ at: { x: gx, y: gy }, road });
                if (out.length === 4) break;
            }
            return out;
        });
        expect(spots.length).toBe(4);
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene');
            const log = window.__flick = { bars: [], said: 0 };
            const say = ui.notice.bind(ui);
            ui.notice = (text, ms) => { if (/blocks your way/.test(text)) log.said++; return say(text, ms); };
            window.__flickRec = () => log.bars.push(gs.fieldDemons.foes.some(f => f.barring) ? 1 : 0);
        });
        const runs = [];
        for (const spot of spots) {
            await standAt(page, spot.road.x, spot.road.y);
            await expect.poll(() => guard(page, spot.at).then(g => g?.ready), { timeout: 30000 }).toBe(true);
            await page.waitForTimeout(1500);
            await page.evaluate(() => {
                Object.assign(window.__flick, { bars: [], said: 0 });
                window.__PHASER_GAME.scene.getScene('GameScene').events.on('postupdate', window.__flickRec);
            });
            // Straight from the road at her post, and on (the keys nearest the way)
            const dx = spot.at.x - spot.road.x, dy = spot.at.y - spot.road.y, d = Math.hypot(dx, dy);
            const keys = [dx / d > 0.38 ? 'ArrowRight' : dx / d < -0.38 ? 'ArrowLeft' : null, dy / d > 0.38 ? 'ArrowDown' : dy / d < -0.38 ? 'ArrowUp' : null].filter(Boolean);
            for (const k of keys) await page.keyboard.down(k);
            await page.waitForTimeout(3000);
            for (const k of keys) await page.keyboard.up(k);
            runs.push(await page.evaluate(() => {
                window.__PHASER_GAME.scene.getScene('GameScene').events.off('postupdate', window.__flickRec);
                const { bars, said } = window.__flick;
                return { said, barred: bars.filter(Boolean).length, toggles: bars.filter((b, i) => i && b !== bars[i - 1]).length, bars: bars.join('') };
            }));
        }
        for (const run of runs) {
            expect(run.barred, `she bars your way: ${JSON.stringify(runs)}`).toBeGreaterThan(10);
            expect(run.toggles, `barring, then not, then barring again: ${JSON.stringify(runs)}`).toBeLessThanOrEqual(2);
            // (once at most: by Riverhold's north gate the next zone's guard holds the road, and has warned you already)
            expect(run.said, `warned once, not again and again: ${JSON.stringify(runs)}`).toBeLessThanOrEqual(1);
        }
    });

    test("struck, the guards stay hostile: the one you hit keeps after you, shooting from the trees as you stand on the road, and the others fight you too rather than warn you off, till you fall or go into a place (the user's: it fired back once and calmed down)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        const spot = await roadside(page);
        await standAt(page, spot.dim.x, spot.dim.y);
        await expect.poll(() => guard(page, spot.at).then(g => g?.barring), { timeout: 30000 }).toBe(true);
        // (her shots are the world's edge's, far past any hero: hit points enough for a few dozen)
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), stats = ui.inventory.stats;
            const most = 40 * Math.max(...gs.fieldDemons.foes.filter(f => f.guard).map(f => f.damage));
            Object.defineProperty(stats, 'hp', { value: { ...stats.hp, max: most }, configurable: true, writable: true });
            ui.hero.hp.max = ui.hero.hp.now = most;
        });
        // You strike her
        await page.evaluate(({ x, y }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            const f = fd.foes.find(f => f.post && Math.hypot(f.post.x - x, f.post.y - y) < 48);
            fd._strikeFoe(f, 1, { x: me.x, y: me.y + 23 });
        }, spot.at);
        // Back out on the road, she keeps after you, never stepping out of the trees, and shoots
        await standAt(page, spot.road.x, spot.road.y);
        const hurt0 = await hurt(page);
        for (let k = 0; k < 30; k++) {
            const g = await guard(page, spot.at);
            expect(g.state, 'still after you').toMatch(/chase|windup|recover/);
            expect(g.onRoad, 'never on the road').toBe(false);
            await page.waitForTimeout(200);
        }
        expect(await hurt(page), 'she shot you from the trees').toBeGreaterThan(hurt0);
        // Every guard's hostile now: back where the wood darkens, none warns you off, she fights
        await standAt(page, spot.dim.x, spot.dim.y);
        await page.waitForTimeout(2000);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.barring)), 'no warning now').toBe(false);
        // Fallen and come to, they forgive you: they warn again
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.forgive());
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.provoked)).toBe(false);
    });

    test("a guard not after you is never struck by your swing or your spell (the user's: a new mage cast a fireball as the tutorial asked, it flew at the elves, and they all came and killed them): your buttons do the world's own, by her post and as she bars you, and the wood stays at peace", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        // (the guards alone: by that wood the Market Fields' riders stand, to be fought)
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.only = (family) => family.startsWith('guards'); });
        await page.waitForFunction(() => window.__PHASER_GAME.scene.getScene('UIScene').spellbook, null, { timeout: 20000 });
        await page.evaluate(() => {
            const ui = window.__PHASER_GAME.scene.getScene('UIScene');
            ui.spellbook = new ui.spellbook.constructor({ spells: ui.inventory.catalogue.spells, heroClass: 'mage', saved: false });
            ui.spellbook.equip('fireball');
        });
        const spot = await roadside(page);
        const press = () => page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = gs.scene.get('UIScene');
            ui.hero.mp.now = ui.hero.mp.max = 1e6;
            ui.bottomControls.startCooldown(0);
            return { cast: fd.castEquipped(), swing: fd.attack(), targets: fd.standing.length, provoked: !!fd.provoked };
        });
        // On the road, her post in sight
        await standAt(page, spot.road.x, spot.road.y);
        await expect.poll(() => guard(page, spot.at).then(g => g?.ready), { timeout: 30000 }).toBe(true);
        expect(await press(), 'by her post').toEqual({ cast: false, swing: false, targets: 0, provoked: false });
        // Where the wood darkens, she stands before you barring the way: still no target
        await standAt(page, spot.dim.x, spot.dim.y);
        await expect.poll(() => guard(page, spot.at).then(g => g.barring && g.off < 64), { timeout: 10000 }).toBe(true);
        expect(await press(), 'as she bars you').toEqual({ cast: false, swing: false, targets: 0, provoked: false });
        await page.waitForTimeout(1500);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.provoked), 'nothing struck her').toBeFalsy();
    });

    test("dashing into the wood between two posts, a guard is there before you (the user's: they ran between them, past, to the wood's middle; harder now, not impossible)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        // Two neighbouring posts in the wood by the river road, and the road between them: the way in is straight
        // away from the road, between them
        const gap = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
            const { PACKS } = await import('/src/battle/FieldDemons.js');
            const open = (x, y) => !ow.boxBlocked(x - 9, y - 5, 18, 10), depth = (x, y) => ow.forest.depthAt(x, y);
            const posts = PACKS.filter(p => p.guard && p.woods && ow.zoneAt(...p.at)?.id === 33).map(p => p.at);      // (the road out of Riverhold's)
            for (const a of posts) for (const b of posts) {
                const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
                if (a === b || d < 120 || d > 200) continue;
                const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
                // the way into the wood across the gap, and a road spot back along it
                const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
                for (const s of [1, -1]) {
                    let road = null;
                    for (let r = 32; r < 200 && !road; r += 8) {
                        const x = mx - s * nx * r, y = my - s * ny * r;
                        if (open(x, y) && !(depth(x, y) > 0)) road = { x, y };
                    }
                    const deep = { x: mx + s * nx * 160, y: my + s * ny * 160 };
                    if (road && depth(deep.x, deep.y) > depth(mx, my)) return { road, way: { x: s * nx, y: s * ny }, posts: [a, b] };
                }
            }
            return null;
        });
        expect(gap).not.toBeNull();
        await standAt(page, gap.road.x, gap.road.y);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.guard && f.foe.ready).length), { timeout: 30000 }).toBeGreaterThan(1);
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite, log = window.__dash = [];
            window.__dashRec = () => log.push([Math.round(gs.overworld.forest.depthAt(me.x, me.y + 23) * 10) / 10, ...gs.fieldDemons.foes.filter(f => f.guard)
                .map(f => ({ f, d: Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23) })).sort((a, b) => a.d - b.d).slice(0, 2).map(({ f, d }) => `${f.state}${f.barring ? "+bar" : ""}@${Math.round(d)} p${Math.round(Math.hypot(f.foe.x - f.post.x, f.foe.y - f.post.y))} fd${gs.overworld.forest.depthAt(f.foe.x, f.foe.y)}`)]);
            gs.events.on('postupdate', window.__dashRec);
        });
        // Run straight in (the keys nearest the way)
        const keys = [gap.way.x > 0.38 ? 'ArrowRight' : gap.way.x < -0.38 ? 'ArrowLeft' : null, gap.way.y > 0.38 ? 'ArrowDown' : gap.way.y < -0.38 ? 'ArrowUp' : null].filter(Boolean);
        for (const k of keys) await page.keyboard.down(k);
        await page.waitForTimeout(3000);
        for (const k of keys) await page.keyboard.up(k);
        const deepest = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
            return gs.overworld.forest.depthAt(me.x, me.y + 23);
        });
        const { BAR_DEEP } = await page.evaluate(() => import('/src/battle/FieldDemons.js').then(m => ({ BAR_DEEP: m.BAR_DEEP })));
        const dash = await page.evaluate(() => window.__dash.filter((_, i) => i % 3 === 0));
        expect(deepest, `stopped where they warn, not let past: ${JSON.stringify(dash)}`).toBeLessThanOrEqual(BAR_DEEP);
    });

    test("over the bridge and up the bank, the guard there holds its whole zone, open ground and all, warning you off as you cross into it and fighting further in; and none stands in the Point", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const posts = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
            const { PACKS } = await import('/src/battle/FieldDemons.js');
            return PACKS.filter(p => p.guard).map(p => ({ at: p.at, woods: !!p.woods, zone: ow.zoneAt(...p.at)?.id }));
        });
        expect(posts.every(p => p.zone !== 35)).toBe(true);
        const bridge = posts.find(p => p.zone === 34);
        expect(bridge?.woods).toBe(false);
        // Two spots on its ground within its reach, more than BAR_DEEP tiles apart: crossing in at the first, it warns;
        // walked on to the second, it fights
        const spots = await page.evaluate(async ([x, y]) => {
            const ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld;
            const { BAR_DEEP } = await import('/src/battle/FieldDemons.js');
            const all = [];
            for (let r = 32; r <= 144; r += 16) for (let a = 0; a < 16; a++) {
                const px = x + Math.cos(a * Math.PI / 8) * r, py = y + Math.sin(a * Math.PI / 8) * r;
                if (!ow.boxBlocked(px - 9, py - 5, 18, 10) && ow.zoneAt(px, py)?.id === 34) all.push({ x: px, y: py });
            }
            for (const a of all) for (const b of all) if (Math.hypot(a.x - b.x, a.y - b.y) > (BAR_DEEP + 0.5) * 32) return [a, b];
            return null;
        }, bridge.at);
        expect(spots).not.toBeNull();
        const at = { x: bridge.at[0], y: bridge.at[1] };
        await standAt(page, spots[0].x, spots[0].y);
        await expect.poll(() => guard(page, at).then(g => g?.barring), { timeout: 30000 }).toBe(true);
        expect((await guard(page, at)).state).toBe('post');
        await standAt(page, spots[1].x, spots[1].y);
        await expect.poll(() => guard(page, at).then(g => g?.state), { timeout: 30000 }).toMatch(/chase|windup|recover/);
    });
});

test.describe("The wood's heart (the user's: past the guards a death run, its packs far too strong, and one prize for the quick)", () => {
    test("the wood past the guards is full of elves' packs far too strong for you, only those near you made; at its heart a chest, guarded, with an elven spear in it, once for each hero; carried, the spear sparkles, its picture let go once it's put away", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const heart = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
            const { PACKS } = await import('/src/battle/FieldDemons.js');
            const { HEART_CHEST } = await import('/src/battle/Bands.js');
            const packs = PACKS.filter(p => p.family.startsWith('heart'));
            const guards = PACKS.filter(p => p.guard).map(p => p.at);
            return {
                chest: HEART_CHEST, count: packs.length,
                // every one in the wood, in its zone, its band all elves, and well past where the guards stand
                inWood: packs.every(p => ow.forest.depthAt(...p.at) > 0 && ow.zoneAt(...p.at)?.id === 33),
                elves: [...new Set(packs.flatMap(p => p.band))].sort(),
                clear: Math.min(...packs.map(p => Math.min(...guards.map(g => Math.hypot(g[0] - p.at[0], g[1] - p.at[1]))))) / 32,
                chestDeep: ow.forest.depthAt(...HEART_CHEST),
            };
        });
        expect(heart.count, 'a lot of them (the user\'s)').toBeGreaterThan(20);
        expect(heart.inWood).toBe(true);
        expect(heart.elves).toEqual(['druid', 'enchantress', 'shaman', 'shyde', 'sorceress', 'sylph']);
        expect(heart.clear, 'none within reach of a guard\'s post').toBeGreaterThan(5);
        expect(heart.chestDeep, 'deep in the wood').toBeGreaterThan(10);

        // At the chest: its keepers about it, only the packs near made, every one far too strong
        await standAt(page, heart.chest[0] + 40, heart.chest[1] + 40);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.kind === 'sylph' && f.foe.ready)), { timeout: 30000 }).toBe(true);
        const about = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return { bodies: fd.foes.length, families: [...fd._up].filter(f => f.startsWith('heart')).length, weakest: Math.min(...fd.foes.map(f => f.maxHp)) };
        });
        expect(about.bodies, 'only the packs near you (weak phones)').toBeLessThan(30);
        expect(about.weakest).toBeGreaterThan(1e6);
        // Walk into the chest (they're held: this is about the chest): the spear's yours, and its glow over the chest went with it
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.only = (f) => false; });
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').chests.hoards.length), { timeout: 10000 }).toBe(1);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.textures.exists('elven-glow')), { timeout: 10000 }).toBe(true);
        await standAt(page, heart.chest[0], heart.chest[1]);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.bag.includes('elven-spear')), { timeout: 10000 }).toBe(true);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').progress.flags['heart-spear'])).toBe(true);
        // ...once: away and back, no chest
        await standAt(page, heart.chest[0] + 700, heart.chest[1]);
        await page.waitForTimeout(7000);
        await standAt(page, heart.chest[0] + 40, heart.chest[1] + 40);
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').chests.chests.length), 'no second chest').toBe(0);

        // Carried, it sparkles as it's swung: the faerie fire's stars coming off it
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.equip('elven-spear'));
        await sparklesAsSwung(page);
        const stats = await page.evaluate(() => { const inv = window.__PHASER_GAME.scene.getScene('UIScene').inventory; return { spear: inv.item('spear').attack, elven: inv.item('elven-spear').attack }; });
        expect(stats.elven, 'a look and nothing more (the user\'s)').toBe(stats.spear);
        // Put away: the glow goes, and its picture with it
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.unequip('weapon'));
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.textures.exists('elven-glow') || window.__PHASER_GAME.textures.exists('elven-cast')), { timeout: 30000 }).toBe(false);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').elvenGlow.lit.size)).toBe(0);
    });

    test("the column over the chest waits for its stars' pictures to be in (the user's, November 2026: the game froze in the wood by Riverhold, a star thrown before its animation was made)", async ({ page }) => {
        test.setTimeout(120000);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        // (the glow's second picture slow to come: the first is in, the animation made only once both are)
        await page.route('**/fx/elven-cast.png', async (route) => { await new Promise(r => setTimeout(r, 5000)); await route.continue(); });
        await enterWorld(page, '/', 'none');
        const chest = await page.evaluate(() => import('/src/battle/Bands.js').then(m => m.HEART_CHEST));
        await standAt(page, chest[0] + 40, chest[1] + 40);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.textures.exists('elven-glow')), { timeout: 30000 }).toBe(true);
        expect(await page.evaluate(() => window.__PHASER_GAME.textures.exists('elven-cast')), 'the second picture still coming').toBe(false);
        await page.waitForTimeout(1500);
        expect(errors).toEqual([]);
        // ...and once it's in, the column rises
        await expect.poll(() => page.evaluate(() => [...window.__PHASER_GAME.scene.getScene('GameScene').elvenGlow.lit.values()].some(em => em.getAliveParticleCount() > 0)), { timeout: 20000 }).toBe(true);
        expect(errors).toEqual([]);
    });

    test("zzlook", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const chest = await page.evaluate(async () => (await import('/src/battle/Bands.js')).HEART_CHEST);
        await standAt(page, chest[0] + 40, chest[1] + 40);
        await expect.poll(() => page.evaluate(() => new Set(window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.foe.ready).map(f => f.kind)).size), { timeout: 30000 }).toBeGreaterThanOrEqual(3);
        const kinds = await page.evaluate(() => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons; for (const f of fd.foes) f.stun = 1e9; return [...new Set(fd.foes.filter(f => f.foe.ready).map(f => f.kind))]; });
        for (const kind of kinds) {
            await page.evaluate((kind) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = window.__PHASER_GAME.scene.getScene('UIScene');
                ui.hero.hp.now = ui.hero.hp.max;
                const me = gs.localPlayer.sprite;
                const f = fd.foes.filter(o => o.kind === kind && o.foe.ready).sort((a, b) => Math.hypot(a.foe.x - me.x, a.foe.y - me.y) - Math.hypot(b.foe.x - me.x, b.foe.y - me.y))[0];
                if (!f) return;
                f.foe.sprite.x = me.x - 110; f.foe.sprite.y = me.y - 10;
                fd._foeSwing(f);
            }, kind);
            await page.waitForTimeout(200); await page.screenshot({ path: `tests/zzshots/zz-${kind}-a.png` });
            await page.waitForTimeout(180); await page.screenshot({ path: `tests/zzshots/zz-${kind}-b.png` });
            await page.waitForTimeout(1500);
        }
        await page.evaluate(() => { const gs = window.__PHASER_GAME.scene.getScene('GameScene'); gs.fieldDemons.only = () => false; for (const f of gs.fieldDemons.foes) f.foe.sprite.visible = false; });
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.bag.push('elven-spear'));
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.equip('elven-spear'));
        await page.waitForTimeout(6000);
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.playAttack());
        for (const t of [80, 200, 350]) { await page.waitForTimeout(t === 80 ? 80 : 130); await page.screenshot({ path: `tests/zzshots/zz-spear-${t}.png` }); }
        await page.waitForTimeout(1500);
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.playCast());
        for (const t of [150, 350]) { await page.waitForTimeout(t === 150 ? 150 : 200); await page.screenshot({ path: `tests/zzshots/zz-cast-${t}.png` }); }
    });

    test("the elves cast Wesnoth's own elf magic, seen only as they cast (the user's): faerie fire's starburst about the caster and its icy bolt, the nature glow and entangling vines or thorns; nothing about them between", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const chest = await page.evaluate(async () => (await import('/src/battle/Bands.js')).HEART_CHEST);
        await standAt(page, chest[0] + 40, chest[1] + 40);
        await expect.poll(() => page.evaluate(() => new Set(window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.foe.ready).map(f => f.kind)).size), { timeout: 30000 }).toBeGreaterThanOrEqual(3);
        // Wesnoth's own (data/core/units/elves): its halo about her as she casts, the bolt she throws
        const WESNOTH = { sorceress: ['faerie-halo', 'ice-missile'], enchantress: ['faerie-halo', 'ice-missile'], sylph: ['faerie-halo', 'ice-missile'],
                          shaman: ['nature-halo', 'entangle'], druid: ['nature-halo', 'thorns'], shyde: ['nature-halo', 'thorns'],
                          shamanguard: ['nature-halo', 'entangle'], druidguard: ['nature-halo', 'thorns'], enchantressguard: ['faerie-halo', 'ice-missile'] };
        const seen = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const here = new Set(fd.foes.map(f => f.family));
            fd.only = (family) => here.has(family);          // (no band summoned meanwhile, its elves shooting: only those here now)
            for (const f of fd.foes) { f.stun = 1e9; f.damage = 0; }          // (held: each cast by hand; harmless, as a bolt far up the climb fells you and the band goes)
            const ui = window.__PHASER_GAME.scene.getScene('UIScene');
            const playing = () => gs.children.list.filter(o => o.active && o.anims?.currentAnim).map(o => o.anims.currentAnim.key);
            const out = {};
            // (each bolt seen as it's launched, on the game's clock, however loaded the browser)
            let shot = null;
            const launch = fd._launch.bind(fd);
            fd._launch = (...args) => { launch(...args); const s = fd.shots[fd.shots.length - 1]; shot ??= { kind: s.kind, flying: s.sprite.anims?.currentAnim?.key ?? s.sprite.frame.name }; };
            for (const kind of [...new Set(fd.foes.filter(f => f.foe.ready && !f.family.startsWith('warden')).map(f => f.kind))]) {      // (the elves: a zone's warden by the wood isn't one)
                shot = null;
                for (const o of fd.foes) { o.stun = 1e9; o.damage = 0; }          // (any come since held too: a guard's band summoned meanwhile shot)
                const f = fd.foes.find(o => o.kind === kind && o.foe.ready);
                ui.hero.hp.now = ui.hero.hp.max;
                const before = playing().filter(k => /halo/.test(k));
                fd._foeSwing(f);
                const casting = playing().filter(k => /halo/.test(k));
                for (let t = 0; t < 100 && !shot; t++) await new Promise(r => setTimeout(r, 50));
                out[kind] = { before, casting, shot: shot?.kind, flying: shot?.flying };
                for (const s of fd.shots) { s.sprite.destroy(); s.glow?.destroy(); s.done = true; }
                fd.shots = [];
                await new Promise(r => setTimeout(r, 1500));
                out[kind].after = playing().filter(k => /halo/.test(k));
            }
            return out;
        });
        for (const [kind, s] of Object.entries(seen)) {
            const [halo, bolt] = WESNOTH[kind];
            expect(s.before, `${kind}: nothing about her before she casts`).toEqual([]);
            expect(s.casting, `${kind}: Wesnoth's halo as she casts`).toContain(`spell-fx-${halo}`);
            expect(s.shot, `${kind}: Wesnoth's own bolt`).toBe(bolt);
            expect(s.flying, `${kind}: drawn as it`).toMatch(new RegExp(bolt));
            expect(s.after, `${kind}: and it's gone once she's cast`).toEqual([]);
        }
    });

    test("past Highmarket the open ground's guards are its zones' own, not elves (the user's: the elves keep their forest): a White Mage in the Duskwood calls Wesnoth's beam of light down where you stood, its spot glowing as it gathers; stood in it you're struck, stepped out you're not", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page, '/', 'all');
        await keepUp(page);
        const kinds = await page.evaluate(async () => { const B = await import('/src/battle/Bands.js'); return Object.values(B.BANDS).flat().filter(p => p.guard).map(p => ({ at: p.at, kind: p.band[0], woods: p.woods })); });
        for (const p of kinds) if (p.woods) expect(['shamanguard', 'druidguard', 'sorceress', 'enchantressguard', 'marksman'], 'in the trees an elf').toContain(p.kind);
        expect(kinds.filter(p => p.kind === 'whitemage').length, 'the Duskwood mages').toBeGreaterThan(0);
        const post = kinds.find(p => p.kind === 'whitemage').at;
        await standAt(page, post[0], post[1] + 120);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.kind === 'whitemage' && f.foe.ready)), { timeout: 30000 }).toBe(true);
        const out = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ui = window.__PHASER_GAME.scene.getScene('UIScene');
            const f = fd.foes.find(o => o.kind === 'whitemage' && o.foe.ready);
            for (const o of fd.foes) o.stun = 1e9;
            f.damage = 1;
            const playing = () => gs.children.list.filter(o => o.active && o.anims?.currentAnim).map(o => o.anims.currentAnim.key);
            const me = gs.localPlayer.sprite, wait = ms => new Promise(r => setTimeout(r, ms));
            const res = {};
            ui.hero.hp.now = ui.hero.hp.max;
            let hp = ui.hero.hp.now;
            fd._foeSwing(f);
            res.halo = playing().includes('spell-fx-holy-halo');
            let beam = false;
            for (let t = 0; t < 60 && !beam; t++) { await wait(25); beam = playing().includes('spell-fx-light-beam'); }
            res.beam = beam;
            await wait(100);
            res.struck = ui.hero.hp.now < hp;
            await wait(1500);
            hp = ui.hero.hp.now = ui.hero.hp.max;
            f.state = 'stand'; f.cd = 0;
            fd._foeSwing(f);
            me.setPosition(me.x + 80, me.y); me.body?.reset(me.x, me.y);
            await wait(1200);
            res.dodged = ui.hero.hp.now === hp;
            return res;
        });
        expect(out.halo, 'the holy halo about her as she calls it').toBe(true);
        expect(out.beam, 'the beam falls').toBe(true);
        expect(out.struck, 'stood in it, struck').toBe(true);
        expect(out.dodged, 'stepped out, clear').toBe(true);
    });
});

test.describe("The world's zones (the user's: each like a level)", () => {
    test("crossing into another zone a card names it and its kingdom: Riverhold's wood where heroes start, the Saltmere Point below it (the home zone: no warning), and no warning for a zone with no foes yet; a foe never follows you over its zone's edge", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await mighty(page);
        const card = () => page.evaluate(() => {
            const c = window.__PHASER_GAME.scene.getScene('UIScene')._zoneCard;
            return c?.active ? { zone: c.zone, words: c.list.map(t => t.text) } : null;
        });
        // Where heroes start, below Riverhold: its wood
        await expect.poll(() => card().then(c => c?.words), { timeout: 15000 }).toEqual(['Kingdom of Dunmere', 'Fernwick Dales']);
        // Down to the Point: its card, no warning (it's home)
        await standAt(page, POINT.x, POINT.y);
        await expect.poll(() => card().then(c => c?.words), { timeout: 10000 }).toEqual(['Kingdom of Dunmere', 'The Saltmere Point']);
        // The first pack's rat, roused, and you just over the edge into the wood (open ground in 33 near it)
        await expect.poll(() => field(page).then(f => f.drawn), { timeout: 30000 }).toBeGreaterThan(0);
        const spot = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ow = gs.overworld;
            const f = fd.foes.find(o => o.pack === 0);
            for (let r = 96; r <= 480; r += 16) for (let a = 0; a < 32; a++) {
                const x = f.post.x + Math.cos(a * Math.PI / 16) * r, y = f.post.y + Math.sin(a * Math.PI / 16) * r;
                if (ow.zoneAt(x, y)?.id === 33 && fd._open(x, y)) return { x, y, i: f.i };
            }
            return null;
        });
        expect(spot).not.toBeNull();
        await page.evaluate((i) => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons; fd._rouse(fd.foes.find(f => f.i === i).pack); }, spot.i);
        await standAt(page, spot.x, spot.y);
        await expect.poll(() => card().then(c => c?.words), { timeout: 10000 }).toEqual(['Kingdom of Dunmere', 'Fernwick Dales']);
        const where = () => page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), f = gs.fieldDemons.foes.find(f => f.i === i);
            return f && { state: f.state, at: gs.overworld.zoneAt(f.foe.x, f.foe.y)?.id };
        }, spot.i);
        for (let k = 0; k < 15; k++) {
            expect((await where()).at, 'never over its edge').toBe(35);
            await page.waitForTimeout(200);
        }
        await expect.poll(() => where().then(w => w.state), { timeout: 10000 }).toMatch(/home|post/);
    });

    test("a pack keeps to one zone, its post's (struck from over a border, an orc on the far side went home and was mended at once)", async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page);
        const { PACKS } = await places(page);
        await atThePoint(page);
        const split = await page.evaluate((PACKS) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            return PACKS.map((p, i) => ({ i, post: gs.overworld.zoneAt(...p.at)?.id ?? null, theirs: [...new Set(fd.foes.filter(f => f.pack === i).map(f => f.zone))] }))
                .filter(p => p.theirs.length && (p.theirs.length > 1 || p.theirs[0] !== p.post));
        }, PACKS);
        expect(split).toEqual([]);
    });
});

test.describe("The land beyond, drawn darker (the user's: to see where a zone you can't go into begins)", () => {
    test("the Duskwood over the Market Fields' north edge is greyer and darker, the fields not (never barred); the people over it aren't, and its trees are as its ground", async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page, '/', 'all');
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.only = (f) => f.startsWith('guards'); });
        const HERE = { x: 8680, y: 8570 }, OVER = { x: 8680, y: 8350 };      // the fields, and the Duskwood over their edge
        await standAt(page, 8740, 8540);
        await expect.poll(() => field(page).then(f => f.drawn), { timeout: 30000 }).toBeGreaterThan(0);
        const look = () => page.evaluate(([a, b]) => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), cam = gs.cameras.main, by = gs.overworld.beyond;
            const out = { here: by.shadeAt(a.x, a.y), over: by.shadeAt(b.x, b.y), light: [] };
            // (the ground's brightness, a few px about each, as drawn: one snapshot of the strip between them, as only one is taken a frame)
            const x = Math.round(a.x - cam.scrollX) - 4, top = Math.round(b.y - cam.scrollY + cam.y) - 4, h = a.y - b.y + 8;
            gs.game.renderer.snapshotArea(x, top, 8, h, (img) => {
                const c = document.createElement('canvas');
                c.width = 8;
                c.height = h;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0);
                const light = (y0) => {
                    const d = ctx.getImageData(0, y0, 8, 8).data;
                    let sum = 0;
                    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
                    return sum / 64;
                };
                out.light = [light(h - 8), light(0)];
                done(out);
            });
        }), [HERE, OVER]);
        // A new hero: the Market Fields open (a zone is never barred, docs/zones/loop.md: its foes are what keep you
        // out), the Duskwood beyond the guards dark
        await expect.poll(() => look().then(l => [l.here, l.over])).toEqual([0, 1]);
        // Everyone over it: drawn above the shade (a guard of the wood, in it, as bright as ever), and the trees tinted as their ground
        const people = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), by = gs.overworld.beyond;
            const trees = gs.overworld.forest.pool.filter(t => t.visible);
            return {
                under: by.shade.depth,
                you: gs.localPlayer.sprite.depth,
                foes: gs.fieldDemons.foes.filter(f => f.foe.ready).map(f => ({ depth: f.foe.sprite.depth, closed: by.shadeAt(f.foe.x, f.foe.y), tint: f.foe.sprite.tintTopLeft })),
                trees: trees.map(t => ({ ok: t.tintTopLeft === by.tintAt(t.x, t.y), dark: by.shadeAt(t.x, t.y) > 0.5, white: t.tintTopLeft === 0xffffff })),
            };
        });
        expect(people.you).toBeGreaterThan(people.under);
        expect(people.foes.some(f => f.closed === 1), 'a guard stands in the Duskwood').toBe(true);
        for (const f of people.foes) expect(f.depth).toBeGreaterThan(people.under);
        expect(people.trees.every(t => t.ok)).toBe(true);
        expect(people.trees.filter(t => t.dark).every(t => !t.white)).toBe(true);
        // (in a place there's none, and it's let go: memory.spec.js "the land beyond's shade")
    });
});

test.describe('Explore mode (/?explore, the user\'s: to walk the whole world and see it)', () => {
    test('no foe comes out anywhere, you walk three times as fast, past the home zone nothing says its foes are too strong, and nothing is saved', async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page, '/?explore');
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').exploring?.text)).toBe('EXPLORE');
        // (and no land is drawn darker: none is closed to an explorer)
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').overworld.beyond)).toBeNull();
        // By the Point's first pack and its last: none comes out
        const posts = await places(page).then(({ PACKS }) => [PACKS[0].at, PACKS.at(-1).at]);
        for (const [x, y] of posts) {
            await standAt(page, x + 40, y);
            await page.waitForTimeout(2500);
            expect(await field(page).then(f => f.count)).toBe(0);
        }
        // Back in Riverhold's wood, its card without a warning
        await standAt(page, START.x, START.y);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene')._zoneCard?.list.map(t => t.text)), { timeout: 10000 }).toEqual(['Kingdom of Dunmere', 'Fernwick Dales']);
        // Three times a walk
        await standAt(page, ...posts[0]);
        await page.keyboard.down('ArrowRight');
        await page.waitForTimeout(800);
        const vx = await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.sprite.body.velocity.x);
        await page.keyboard.up('ArrowRight');
        expect(vx).toBeCloseTo(128 * 3, 0);
        // Nothing saved
        const gold = await page.evaluate(() => {
            const account = window.__ALKEMA_ACCOUNT;
            account.updateProgress({ gold: 123456 });
            return account.current?.data?.gold;
        });
        expect(gold).not.toBe(123456);
    });

    test("the wood's heart's chest is there to be had, no guard or elf on the way, so the elven spear can be tried on (the user's: they wanted to see it); and like everything there it isn't kept", async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page, '/?explore');
        const chest = await page.evaluate(() => import('/src/battle/Bands.js').then(m => m.HEART_CHEST));
        // (from where heroes start it's east, about 26 tiles, into the wood)
        expect(Math.round((chest[0] - START.x) / 32)).toBe(26);
        await standAt(page, chest[0] - 80, chest[1]);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').chests.hoards.length), { timeout: 10000 }).toBe(1);
        await page.keyboard.down('ArrowRight');
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.bag.includes('elven-spear')), { timeout: 5000 }).toBe(true);
        await page.keyboard.up('ArrowRight');
        expect(await field(page).then(f => f.count), 'nothing came out').toBe(0);
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').inventory.equip('elven-spear'));
        await sparklesAsSwung(page);
        expect(await page.evaluate(() => window.__ALKEMA_ACCOUNT.current?.data?.flags?.['heart-spear']), 'not kept: the real run is still to do').toBeFalsy();
    });
});

test.describe('The Goblin Rouser, a boss fight', () => {
    test("he isn't there till the rest of the Point is beaten, then comes into the world just out of sight and comes for you, a ring of mist closing round you both with no way out, his name up, his bar along the bottom; his slam strikes all round him and is dodged out of the red; at half he blows his horn and goblins come; you fall and he's gone, to come for you again; felled, the mist lifts and a chest (the user's, November 2026)", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        // Not there while any of the Point stands; the last of it felled, he comes ashore, alone on his ground
        const boss = await page.evaluate(async () => {
            const { PACKS, PLACES } = await import('/src/battle/FieldDemons.js');
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const before = !!fd.foes.find(f => f.kind === 'rouser');
            const rest = PLACES.filter(p => p.family === 'z35' && !p.lair);
            for (const p of rest.slice(1)) { fd.slain.add(p.i); fd.fell.add(p.i); }
            const last = fd.foes.find(f => f.i === rest[0].i);
            last.stun = 1e9;
            const me = window.__PHASER_GAME.scene.getScene('GameScene').localPlayer.sprite;
            me.setPosition(6450, 13000 - 23);       // (in his clearing)
            me.body.reset(me.x, me.y);
            await new Promise(r => setTimeout(r, 300));
            const stillOne = !!fd.foes.find(f => f.kind === 'rouser');
            fd._strikeFoe(last, 1e12, { x: last.foe.x, y: last.foe.y + 30 });
            const sheet = window.__PHASER_GAME.textures.exists('foe-rouser');        // (not loaded till he comes)
            for (let t = 0; t < 150 && !fd.foes.find(f => f.kind === 'rouser' && f.foe.ready && f.state !== 'post'); t++) await new Promise(r => setTimeout(r, 100));
            const f = fd.foes.find(f => f.kind === 'rouser');
            const cam = window.__PHASER_GAME.scene.getScene('GameScene').cameras.main.worldView;
            return { before, stillOne, sheet, i: f?.i, alone: PACKS[f.pack].band.length, lair: !!PACKS[f.pack].lair, after: f.state !== 'post',
                off: Math.hypot(f.post.x - me.x, f.post.y - me.y - 23), unseen: !cam.contains(f.post.x, f.post.y), zone: window.__PHASER_GAME.scene.getScene('GameScene').overworld.zoneAt(f.post.x, f.post.y)?.id };
        });
        expect(boss).toMatchObject({ before: false, stillOne: false, sheet: false, alone: 1, lair: true, after: true, unseen: true, zone: 35 });
        expect(boss.off).toBeGreaterThanOrEqual(300);       // (well off: the user's, just out of sight he was on them too fast)
        // He comes for you: his name up large, his bar along the bottom (none over his head)
        await expect.poll(() => page.evaluate(() => {
            const ui = window.__PHASER_GAME.scene.getScene('UIScene');
            return { bar: ui.bossBar.shown, name: ui.bossBar.name.text, card: !!ui._bossCard?.active };
        }), { timeout: 10000 }).toEqual({ bar: true, name: 'GOBLIN ROUSER', card: true });
        // ...and his own music, a boss's (the user's: the music should change)
        const mood = () => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene')._mood);
        await expect.poll(mood, { timeout: 3000 }).toBe('boss');
        // Mist walls off the whole clearing (the river road north shut off by a straight line from the wood's low point, the user's; the wood's curve; the corridor east), and there's no walking out of it
        // (the user's: no getting away, and the whole clearing his ground)
        const held = await page.evaluate(() => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ring = fd._arena, me = gs.localPlayer.sprite;
            const puffs = ring?.puffs.map(p => [p.x, p.y]) || [];
            const walled = (x0, y0, x1, y1) => puffs.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
            // (north, across the river road and up the line his zone meets the start's wood: none of his ground another zone's)
            const walls = { north: walled(6130, 12690, 6200, 12780) && walled(6240, 12620, 6400, 12790) && walled(6420, 12560, 6700, 12640), east: walled(6800, 13200, 6880, 13520), wood: walled(6700, 12600, 6880, 13100) };
            const tries = [[6180, 12600], [6900, 13350], [6900, 12900]], back = [];
            const step = (k) => {
                if (k === tries.length) return done({ walls, back, mist: gs.textures.exists('boss-mist') });
                me.setPosition(tries[k][0], tries[k][1] - fd.FEET);        // (a step out past a wall)
                me.body.reset(me.x, me.y);
                requestAnimationFrame(() => requestAnimationFrame(() => { back.push(fd._inArena(ring.pack, me.x, me.y + fd.FEET)); step(k + 1); }));
            };
            step(0);
        }));
        expect(held).toEqual({ walls: { north: true, east: true, wood: true }, back: [true, true, true], mist: true });
        // His bar follows his health
        const frac = await page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i);
            f.stun = 1e9;           // (held, so only what's asked of him happens)
            fd._strikeFoe(f, Math.round(f.maxHp * 0.2), { x: f.foe.x, y: f.foe.y + 30 });
            return f.hp / f.maxHp;
        }, boss.i);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bossBar.frac), { timeout: 3000 }).toBeCloseTo(frac, 2);
        // His slam: the ground marked red as he raises it; struck within it, dodged out of it
        const slam = async (r) => {
            await page.evaluate(([i, r]) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i), me = gs.localPlayer.sprite;
                gs.tweens.killTweensOf(me);
                me.setPosition(f.foe.x + r, f.foe.y - fd.FEET);
                me.body.reset(me.x, me.y);
                f.swings = f.spec.slam.every - 1;
                fd._windup(f);
                fd._slamMark(f);
                window.__slam = { slam: f.slam, marked: !!f.ring, hp: gs.scene.get('UIScene').hero.hp.now };
                fd.you.guard = 0;
                fd._slam(f);
            }, [boss.i, r]);
            await page.waitForTimeout(600);
            return page.evaluate((i) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), f = gs.fieldDemons.foes.find(f => f.i === i);
                const was = window.__slam, hp = gs.scene.get('UIScene').hero.hp;
                const out = { slam: was.slam, marked: was.marked, hurt: was.hp - hp.now, gone: !f.ring };
                hp.now = hp.max;
                return out;
            }, boss.i);
        };
        const inside = await slam(30), outside = await slam(140);
        expect(inside).toMatchObject({ slam: true, marked: true, gone: true });
        expect(inside.hurt).toBeGreaterThan(0);
        expect(outside.hurt).toBe(0);
        // At half his health, his war horn: three come ashore and come for you
        const called = await page.evaluate((i) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.i === i);
            fd._strikeFoe(f, f.hp - Math.floor(f.maxHp * 0.45), { x: f.foe.x, y: f.foe.y + 30 });
            return f.hp / f.maxHp;
        }, boss.i);
        expect(called).toBeLessThan(0.5);
        await expect.poll(() => page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return fd.foes.filter(f => f.called && f.hp > 0 && f.state !== 'post').map(f => f.kind).sort();
        }), { timeout: 3000 }).toEqual(['impaler', 'spearman', 'spearman']);
        // You get away (or fall): home and mended, his horn's goblins gone, his bar gone; it begins afresh next time
        await standAt(page, POINT.x, POINT.y);
        // You fall: the ring lets you go and he's gone, mended; back in his zone, he comes for you again
        const reset = await page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            fd.forgive();           // (as coming to after a fall does)
            return { there: fd.foes.some(f => f.i === i), ring: !!fd._arena, mist: gs.textures.exists('boss-mist'), called: fd.foes.filter(o => o.called).length };
        }, boss.i);
        expect(reset).toEqual({ there: false, ring: false, mist: false, called: 0 });
        await expect.poll(() => page.evaluate((i) => {
            const f = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.i === i);
            return f && { hp: f.hp === f.maxHp, met: !!f.met };
        }, boss.i), { timeout: 15000 }).toEqual({ hp: true, met: true });
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bossBar.shown), { timeout: 10000 }).toBe(true);
        const chests = await page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i);
            const before = gs.chests.chests.length;
            fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 });
            return gs.chests.chests.length - before;
        }, boss.i);
        expect(chests).toBe(1);
        // (beaten the first time: a blessing to choose, once the fight's over: upgrades.spec.js "A blessing")
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').upgrades.offer?.from)).toBe('z35');
        await expect.poll(() => page.evaluate(() => {
            const ui = window.__PHASER_GAME.scene.getScene('UIScene');
            return { bar: ui.bossBar.shown, dark: ui.textures.exists('boss-dark'), ring: !!window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._arena,
                mist: ui.textures.exists('boss-mist') };
        }), { timeout: 8000 }).toEqual({ bar: false, dark: false, ring: false, mist: false });
        await expect.poll(mood, { timeout: 10000 }).not.toBe('boss');
    });
});

test.describe("The Market Fields, the next zone north of Riverhold (the user's, November 2026)", () => {
    // Up the river road from Riverhold, just past where the elf once stood in the way: in the Market Fields
    const WAY_IN = { x: 6632, y: 10264 };
    const market = (page) => page.evaluate(() => import('/src/battle/FieldDemons.js').then(m => ({
        PLACES: m.PLACES.filter(p => p.family === 'z28'), PACKS: m.PACKS.map((p, k) => ({ ...p, k })).filter(p => p.family === 'z28') })));
    /** The hero who beat the Point: strong enough for the Market Fields' first pack (its strength the Point's eighth's). */
    const pastThePoint = (page) => page.evaluate(() => import('/src/battle/zones.js').then(({ strengthFor }) => {
        const stats = window.__PHASER_GAME.scene.getScene('UIScene').inventory.stats, need = strengthFor('z28', 0);
        Object.defineProperty(stats, 'attack', { value: Math.ceil(need / 2000), configurable: true, writable: true });
        Object.defineProperty(stats, 'hp', { value: { ...stats.hp, max: 2000, now: 2000 }, configurable: true, writable: true });
        window.__PHASER_GAME.scene.getScene('UIScene').hero.hp.max = window.__PHASER_GAME.scene.getScene('UIScene').hero.hp.now = 2000;
    }));
    const card = (page) => page.evaluate(() => {
        const c = window.__PHASER_GAME.scene.getScene('UIScene')._zoneCard;
        return c?.active ? c.list.map(t => t.text) : null;
    });

    test("no guard stands in the way up the river road (its wood the elves' still); crossing in, its card names it, warning a new hero off and not one who beat the Point; fourteen packs, more than twice the Point's foes, on Wesnoth's riders, the first coming as you near; no knight till they're beaten", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        const { PLACES, PACKS } = await market(page);
        expect(PACKS.filter(p => !p.lair)).toHaveLength(14);
        const point = await places(page);
        expect(PLACES.filter(p => !p.lair).length).toBeGreaterThanOrEqual(2 * point.PLACES.filter(p => !p.lair).length);
        expect([...new Set(PLACES.map(p => p.kind))].sort()).toEqual(['cavalryman', 'fencer', 'horseman', 'knight']);
        // (no guard on its open ground: those in it keep to its wood, the elves' still, the user's)
        const guards = await page.evaluate(async () => {
            const { PACKS } = await import('/src/battle/FieldDemons.js'), ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld;
            return PACKS.filter(p => p.guard && !p.until && ow.zoneAt(...p.at)?.id === 28).map(p => p.woods);     // (its wardens, `until`, hold its way in till the Point's cleared: "a zone's wardens keep you out")
        });
        expect(guards.length).toBeGreaterThan(0);
        expect(guards.every(Boolean)).toBe(true);
        // A new hero crossing in: its card names it (no warning: the user's, November 2026, they didn't like them)
        await standAt(page, WAY_IN.x, WAY_IN.y + 200);
        await page.waitForTimeout(500);
        await standAt(page, WAY_IN.x, WAY_IN.y);
        await expect.poll(() => card(page), { timeout: 10000 }).toEqual(['Kingdom of Dunmere', 'The Market Fields']);
        // One who beat the Point too
        await pastThePoint(page);
        await standAt(page, WAY_IN.x, WAY_IN.y + 200);
        await expect.poll(() => card(page).then(c => c?.[1]), { timeout: 10000 }).not.toBe('The Market Fields');
        await standAt(page, WAY_IN.x, WAY_IN.y);
        await expect.poll(() => card(page), { timeout: 10000 }).toEqual(['Kingdom of Dunmere', 'The Market Fields']);
        // Its packs come as you near them, drawn on the riders' sheets; no guard comes, and no knight
        const first = PACKS[0];
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, first.k), { timeout: 30000 }).toBe(first.band.length);
        const here = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            return { guards: fd.foes.filter(f => f.guard).length, knight: fd.foes.some(f => f.kind === 'knight'), sheets: window.__PHASER_GAME.textures.getTextureKeys().filter(k => /^foe-(fencer|cavalryman|horseman|knight)$/.test(k)).sort() };
        });
        expect(here.knight).toBe(false);
        expect(here.sheets).not.toContain('foe-knight');
        expect(here.sheets.length).toBeGreaterThan(0);
    });

    test("its foes keep out of the elves' wood (the user's, November 2026: followed in and swung at, a rider brought the sorceress on you): roused with you a step into the trees, none of them sets foot past the wood's edge", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z28');
        await keepUp(page);
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').progress.set('cleared-z35'));
        // The pack nearest the wood, and a spot a little way into the trees beside it
        const spot = await page.evaluate(async () => {
            const { PACKS } = await import('/src/battle/FieldDemons.js'), gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld;
            const closed = (x, y) => ow.zones.closed(Math.floor(x / 32), Math.floor(y / 32));
            let best = null;
            PACKS.forEach((p, k) => {
                if (p.family !== 'z28' || p.lair) return;
                for (let r = 160; r <= 320; r += 16) for (let a = 0; a < Math.PI * 2; a += 0.2) {
                    const x = p.at[0] + Math.cos(a) * r, y = p.at[1] + Math.sin(a) * r;
                    // (a little way into the trees, open ground most of the way there from its post: they have a way to come)
                    const deep = [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]].every(([u, v]) => closed(x + u, y + v))
                        && [0.2, 0.4, 0.6].every(t => !closed(p.at[0] + (x - p.at[0]) * t, p.at[1] + (y - p.at[1]) * t) && !ow.boxBlocked(p.at[0] + (x - p.at[0]) * t - 9, p.at[1] + (y - p.at[1]) * t - 5, 18, 10));
                    if (deep && !ow.boxBlocked(x - 9, y - 5, 18, 10) && (!best || r < best.r)) best = { k, x, y, r };
                }
            });
            return best;
        });
        expect(spot).not.toBeNull();
        const post = await page.evaluate(async (k) => (await import('/src/battle/FieldDemons.js')).PACKS[k].at, spot.k);
        await standAt(page, (post[0] + spot.x) / 2, (post[1] + spot.y) / 2 + 300);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, spot.k), { timeout: 30000 }).toBeGreaterThan(0);
        await standAt(page, spot.x, spot.y);
        await page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._rouse(k), spot.k);
        const into = [], states = new Set();
        let nearest = Infinity;
        for (let n = 0; n < 80; n++) {
            const now = await page.evaluate((k) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ow = gs.overworld, me = gs.localPlayer.sprite;
                const mine = gs.fieldDemons.foes.filter(f => f.pack === k && f.hp > 0);
                return {
                    into: gs.fieldDemons.foes.filter(f => f.family === 'z28' && f.hp > 0 && ow.zones.closed(Math.floor(f.foe.x / 32), Math.floor(f.foe.y / 32)))
                        .map(f => `${f.kind} ${f.i} at ${Math.round(f.foe.x)},${Math.round(f.foe.y)}`),
                    states: mine.map(f => f.state), near: Math.min(...mine.map(f => Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23))),
                };
            }, spot.k);
            into.push(...now.into);
            now.states.forEach(t => states.add(t));
            nearest = Math.min(nearest, now.near);
            await page.waitForTimeout(100);
        }
        // (they came for you, to the trees' edge, and fought from there: a step in, no going home mended at once)
        expect(nearest).toBeLessThan(spot.r * 0.6);
        expect(await page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.hp > 0).some(f => f.state !== 'post' && f.state !== 'home'), spot.k)).toBe(true);
        expect(into).toEqual([]);
    });

    test("a horseman charges: he stops and marks his lane red, then gallops down it; caught in it you're run down, stepped out of it you're not; ridden, he's winded a moment", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z28');
        await pastThePoint(page);
        await keepUp(page);
        const { PACKS } = await market(page);
        const pack = PACKS.find(p => p.band.includes('horseman') && !p.lair);
        await standAt(page, pack.at[0], pack.at[1] + 300);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, pack.k), { timeout: 30000 }).toBe(pack.band.length);
        const charge = (aside) => page.evaluate(async ([k, aside]) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite, ui = gs.scene.get('UIScene');
            const h = fd.foes.find(f => f.pack === k && f.kind === 'horseman' && f.hp > 0);
            for (const o of fd.foes) if (o !== h) o.stun = 1e9;          // (only he moves)
            fd._rouse(k);
            gs.tweens.killTweensOf(me);
            // You 150 px off him, on open ground his to ride (not the elves' wood: there he waits at its edge), his run on past you clear
            const ways = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
            const [ux, uy] = ways.find(([ux, uy]) => [...Array(16).keys()].every(n => {
                const x = h.foe.x + ux * n * 16, y = h.foe.y + uy * n * 16;
                return fd._open(x, y) && fd._mine(h, x, y);
            })) || ways[0];
            me.setPosition(h.foe.x + ux * 150, h.foe.y + uy * 150 - fd.FEET);
            me.body.reset(me.x, me.y);
            h.chargeT = 0;
            h.state = 'chase';
            h.cd = 0;
            fd.you.guard = 0;
            const hp = ui.hero.hp.now;
            const seen = { lane: false, rode: false, winded: false, from: { x: h.foe.x, y: h.foe.y } };
            // (till he marks it, on the game's clock: four browsers at once slow every frame, and 3 s of the wall's wasn't enough)
            for (let t = 0; t < 240 && !h.charging && h.state !== 'charge'; t++) await new Promise(r => setTimeout(r, 50));
            seen.lane = !!h.charging && !!h.lane;
            // Stepping out of the lane as it's marked
            if (aside) {
                const sx = fd._open(me.x - uy * 80, me.y + 23 + ux * 80) ? 1 : -1;     // (across his lane, onto open ground)
                me.setPosition(me.x - uy * 80 * sx, me.y + ux * 80 * sx);
                me.body.reset(me.x, me.y);
            }
            for (let t = 0; t < 80 && h.state !== 'charge'; t++) await new Promise(r => setTimeout(r, 25));
            seen.rode = h.state === 'charge';
            for (let t = 0; t < 80 && h.state === 'charge'; t++) await new Promise(r => setTimeout(r, 25));
            seen.winded = h.state === 'recover' && !h.lane;
            seen.went = Math.round(Math.hypot(h.foe.x - seen.from.x, h.foe.y - seen.from.y));
            seen.hurt = hp - ui.hero.hp.now;
            ui.hero.hp.now = ui.hero.hp.max;
            h.chargeT = 1e9;
            return seen;
        }, [pack.k, aside]);
        const caught = await charge(false);
        expect(caught).toMatchObject({ lane: true, rode: true, winded: true });
        expect(caught.went).toBeGreaterThan(150);
        expect(caught.hurt).toBeGreaterThan(0);
        await page.waitForTimeout(1500);
        const dodged = await charge(true);
        expect(dodged).toMatchObject({ lane: true, rode: true, winded: true, hurt: 0 });
    });

    test("felled packs come back a while after, you away from them, on their own step (to grind for its boss: the user's); the knight comes once every pack has fallen once, whether they've come back or not", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z28');
        await pastThePoint(page);
        await keepUp(page);
        const { PACKS, PLACES } = await market(page);
        const pack = PACKS[0];
        await standAt(page, pack.at[0], pack.at[1] + 120);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, pack.k), { timeout: 30000 }).toBe(pack.band.length);
        // (what you beat stays beaten till every pack has fallen once: docs/zones/loop.md)
        await page.evaluate((places) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const p of places) if (!p.lair) fd.fell.add(p.i);
        }, PLACES);
        const step = await page.evaluate((k) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            fd._rouse(k);
            for (const f of fd.foes.filter(f => f.pack === k)) fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 });
            return fd.order.get(k);
        }, pack.k);
        // Its time up but you by it: not yet. Away from it: back, on its step, full
        await page.evaluate((k) => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons; fd.fellAt.set(k, -1e9); fd._regrowT = -1e9; }, pack.k);
        await page.waitForTimeout(1500);
        const standing = () => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.hp > 0).map(f => ({ step: f.step, full: f.hp === f.maxHp })), pack.k);
        expect(await standing()).toEqual([]);
        await standAt(page, pack.at[0] + 15 * 32, pack.at[1] - 3 * 32);
        await expect.poll(standing, { timeout: 10000 }).toEqual(pack.band.map(() => ({ step, full: true })));
        // Every pack felled once (this one back since): the knight comes as you step onto his ground
        await page.evaluate((places) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const p of places) if (!p.lair) fd.fell.add(p.i);
        }, PLACES);
        const { lair, arena } = PACKS.find(p => p.lair);
        await standAt(page, (arena[0] + arena[2]) / 2 - 200, (arena[1] + arena[3]) / 2 + 150);
        await expect.poll(() => page.evaluate(() => !!window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.kind === 'knight')?.foe.ready), { timeout: 20000 }).toBe(true);
        expect(lair).toBeTruthy();
    });

    test("Sir Aldous, the Captain of the Duke's Riders, is a harder fight than the Rouser: made for a hero three packs past its last, on the bridge to Stonebridge; his lance charge marked and ridden across the field; no stepping into Highmarket out of it; at 60% he sounds the rally and three riders come; at 30% he's in a fury, quicker, his charges one on another; felled, the mist lifts and a chest", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page, '/', 'z28');
        await pastThePoint(page);
        await keepUp(page);
        const { PACKS, PLACES } = await market(page);
        await page.evaluate((places) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const p of places) if (!p.lair) { fd.fell.add(p.i); fd.slain.add(p.i); }
        }, PLACES);
        const { arena } = PACKS.find(p => p.lair);
        await standAt(page, (arena[0] + arena[2]) / 2 - 200, (arena[1] + arena[3]) / 2 + 150);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bossBar.shown && window.__PHASER_GAME.scene.getScene('UIScene').bossBar.name.text), { timeout: 20000 }).toBe('SIR ALDOUS');
        const knight = await page.evaluate(async () => {
            const { BOSS_STEP, strengthFor } = await import('/src/battle/zones.js');
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.kind === 'knight');
            return { i: f.i, step: f.step, want: BOSS_STEP.z28, ring: !!fd._arena, harder: strengthFor('z28', f.step) > strengthFor('z35', BOSS_STEP.z35) };
        });
        expect(knight).toMatchObject({ step: 16, want: 16, ring: true, harder: true });
        // His ground is the whole clearing (the user's: all of it closed off for his fight): every pack's place in the field
        // is in it, the road's corridor up to it isn't, nor the wood about it, the elves'; the mist stands round it all
        const ground = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, pack = fd._arena.pack, ow = gs.overworld;
            const [x0, y0, x1, y1] = pack.arena;
            let wood = 0, woodIn = 0;
            for (let y = y0; y <= y1; y += 32) for (let x = x0; x <= x1; x += 32) if (ow.forest.depthAt(x, y) > 1) { wood++; if (fd._inArena(pack, x, y)) woodIn++; }
            return { wood, woodIn, puffs: fd._arena.puffs.length, wide: (x1 - x0) / 32, tall: (y1 - y0) / 32 };
        });
        const inArena = (at) => page.evaluate((at) => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons; return fd._inArena(fd._arena.pack, at[0], at[1]); }, at);
        const field = PACKS.filter(p => !p.lair);
        const inside = [];
        for (const p of field) inside.push(await inArena(p.at));
        expect(inside.slice(0, 3)).toEqual([false, false, false]);           // (up the road's corridor)
        expect(inside.slice(3).every(Boolean)).toBe(true);                   // (the field's)
        expect(ground.wood).toBeGreaterThan(0);
        expect(ground.woodIn).toBe(0);
        expect(ground.wide).toBeGreaterThanOrEqual(40);
        expect(ground.puffs).toBeGreaterThan(50);
        // His charge: marked, ridden
        const rode = await page.evaluate(async (i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i), me = gs.localPlayer.sprite;
            // (him in the middle of his ground, you off him across it, not to be struck: his lance would fell any hero short of him)
            const [x0, y0, x1, y1] = fd._arena.pack.arena, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
            f.foe.sprite.setPosition(mx + 100, my - fd.FEET);
            gs.tweens.killTweensOf(me);
            me.setPosition(mx - 60, my - fd.FEET);
            me.body.reset(me.x, me.y);
            fd.you.guard = 1e9;
            f.state = 'chase'; f.chargeT = 0; f.stun = 0;
            const seen = {};
            for (let t = 0; t < 80 && !f.lane; t++) await new Promise(r => setTimeout(r, 25));
            seen.marked = !!f.lane && !!f.charging;
            const log = [];
            for (let t = 0; t < 120 && f.state !== 'charge'; t++) { log.push(`${f.state}:${Math.round(f.t)}`); await new Promise(r => setTimeout(r, 25)); }
            seen.log = log.filter((x, k) => k % 6 === 0).join(' ');
            seen.rode = f.state === 'charge';
            for (let t = 0; t < 120 && f.state === 'charge'; t++) await new Promise(r => setTimeout(r, 25));
            seen.winded = f.state === 'recover';
            f.stun = 1e9;           // (held now, so only what's asked of him happens)
            fd.you.guard = 0;
            return seen;
        }, knight.i);
        expect(rode, rode.log).toMatchObject({ marked: true, rode: true, winded: true });
        // Highmarket stands on his ground: its gate doesn't take you in out of his fight
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite, p = gs.world.places?.find?.(p => p.name === 'Highmarket');
            const [x, y, w, h] = p ? p.rect : [243, 269, 7, 6];
            gs.tweens.killTweensOf(me);
            me.setPosition((x + w / 2) * 32, (y + h) * 32 - 8 - gs.fieldDemons.FEET);
            me.body.reset(me.x, me.y);
        });
        await page.waitForTimeout(600);
        expect(await page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').enterPrompt.visible), 'no going into Highmarket mid-fight').toBe(false);
        // At 60%, the rally: three riders come for you
        await page.evaluate((i) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.i === i);
            fd._strikeFoe(f, f.hp - Math.floor(f.maxHp * 0.55), { x: f.foe.x, y: f.foe.y + 30 });
        }, knight.i);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.called && f.hp > 0).map(f => f.kind).sort()), { timeout: 5000 })
            .toEqual(['cavalryman', 'horseman', 'horseman']);
        // At 30%, a fury: quicker blows, and a charge ridden comes round again at once
        const fury = await page.evaluate((i) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.i === i);
            const calm = f.spec.windup;
            fd._strikeFoe(f, f.hp - Math.floor(f.maxHp * 0.25), { x: f.foe.x, y: f.foe.y + 30 });
            fd._windup(f);
            const quicker = f.t < calm;
            f.state = 'charge';
            f.run = { dx: 1, dy: 0, x: f.foe.x, y: f.foe.y, len: 0, left: 0, hit: true, dust: 0 };
            fd._ridden(f);
            return { furious: !!f.furious, quicker, again: f.chargeT === 0 && f.t < 500 };
        }, knight.i);
        expect(fury).toEqual({ furious: true, quicker: true, again: true });
        // Felled: a chest, the mist lifts, his bar goes
        const chests = await page.evaluate((i) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i);
            const before = gs.chests.chests.length;
            fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 });
            return gs.chests.chests.length - before;
        }, knight.i);
        expect(chests).toBe(1);
        // (his bar fades on the game's clock, which four browsers at once slow: 8 s of the wall's was too few)
        await expect.poll(() => page.evaluate(() => ({ bar: window.__PHASER_GAME.scene.getScene('UIScene').bossBar.shown, ring: !!window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._arena })), { timeout: 20000 })
            .toEqual({ bar: false, ring: false }).catch(async (e) => {
                const why = await page.evaluate(() => { const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, bb = gs.scene.get('UIScene').bossBar;
                    return { fps: Math.round(window.__PHASER_GAME.loop.actualFps), uiActive: gs.scene.isActive('UIScene'), uiSleeping: gs.scene.isSleeping('UIScene'), who: bb.who, fading: !!bb._fading, prog: bb._fading?.progress, elapsed: bb._fading?.elapsed, dur: bb._fading?.duration, state: bb._fading?.state, alpha: bb.box.alpha, ts: gs.scene.get('UIScene').tweens.timeScale, paused: bb._fading?.isPaused?.(), boss: fd.boss?.kind, fallen: fd.fallen, foes: fd.foes.filter(f => f.hp > 0).map(f => `${f.kind}:${f.state}`) }; });
                throw new Error('DEBUG ' + JSON.stringify(why));
            });
    });

    test("felled, his mist thins away and the game goes on, however far apart the game's clocks drift on a busy phone (the mist's picture let go as its last puff went, not on a timer: let go first, the next frame froze the game for good)", async ({ page }) => {
        test.setTimeout(150000);
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await enterWorld(page, '/', 'z28');
        await pastThePoint(page);
        await keepUp(page);
        const { PACKS, PLACES } = await market(page);
        await page.evaluate((places) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const p of places) if (!p.lair) { fd.fell.add(p.i); fd.slain.add(p.i); }
        }, PLACES);
        const { arena } = PACKS.find(p => p.lair);
        await standAt(page, (arena[0] + arena[2]) / 2 - 200, (arena[1] + arena[3]) / 2 + 150);
        await expect.poll(() => page.evaluate(() => !!window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons._arena), { timeout: 30000 }).toBe(true);
        await standAt(page, (arena[0] + arena[2]) / 2, arena[1] + 96);         // (by his mist, in sight of it)
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').children.list.some(o => o.texture?.key === 'boss-mist' && o.alpha > 0.5)), { timeout: 15000 }).toBe(true);
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.kind === 'knight');
            fd.you.guard = 1e12;
            fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 });
            gs.tweens.pauseAll();           // (the mist's thinning held, as a busy phone's tweens fall behind the scene's clock)
        });
        await page.waitForTimeout(2500);
        const held = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), puffs = gs.children.list.filter(o => o.texture?.key === 'boss-mist');
            return { puffs: puffs.length > 0, drawn: puffs.some(p => p.alpha > 0), mist: gs.textures.exists('boss-mist') };
        });
        expect(held).toEqual({ puffs: true, drawn: true, mist: true });
        await page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').tweens.resumeAll());
        await page.waitForTimeout(3000);
        const after = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            return { mist: gs.textures.exists('boss-mist'), puffs: gs.children.list.filter(o => o.texture?.key === 'boss-mist').length, ticking: Date.now() - gs.tweens.prevTime < 1000 };
        });
        expect(errors).toEqual([]);
        expect(after).toEqual({ mist: false, puffs: 0, ticking: true });
    });

    test("in a boss fight only he and his can be struck (the user's: the fight in the meadow, no hitting an elf by mistake and having them all on you): an elf by his ground, even on it, is no one's mark, a swing or a spell going past her", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page, '/', 'all');
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.only = (fam) => fam === 'z28' || fam.startsWith('guards'); });
        await pastThePoint(page);
        await keepUp(page);
        const { PACKS, PLACES } = await market(page);
        await page.evaluate((places) => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            for (const p of places) if (!p.lair) { fd.fell.add(p.i); fd.slain.add(p.i); }
        }, PLACES);
        const { arena } = PACKS.find(p => p.lair);
        // (by the bridge, an elf of the far bank's post at its end, in his ground)
        await standAt(page, 7760, 8800);
        await expect.poll(() => page.evaluate(() => { const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons; return !!fd._arena && fd.foes.some(f => f.guard && f.hp > 0); }), { timeout: 30000 }).toBe(true);
        const seen = await page.evaluate(async () => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, me = gs.localPlayer.sprite;
            fd.you.guard = 1e12;
            for (const f of fd.foes) f.stun = 1e12;
            const knight = fd.foes.find(f => f.kind === 'knight'), elf = fd.foes.find(f => f.guard && f.hp > 0);
            // (the elf right in front of you, the knight off across the field)
            knight.foe.sprite.setPosition(me.x + 220, me.y + 120);
            elf.foe.sprite.setPosition(me.x, me.y - 30);
            me.sprite?.setDirection?.('up');
            const aimed = fd._aim(fd.you, 999);
            const before = elf.hp;
            fd._swing(fd.you, true);
            await new Promise(r => setTimeout(r, 1500));
            return { standing: fd.standing.filter(f => f.guard).length, aimed: aimed?.kind, hit: elf.hp < before, provoked: !!fd.provoked, knightStands: fd.standing.includes(knight) };
        });
        expect(seen).toEqual({ standing: 0, aimed: 'knight', hit: false, provoked: false, knightStands: true });
    });
});

test.describe("The road on to Stonebridge: the Riverlands and the Meadowlands (the user's, November 2026: zones 20 and 19, two boss fights, a lot of levelling up)", () => {
    const ZONES = {
        z20: { id: 20, packs: 16, kinds: ['ancientogre', 'greatogre', 'ogre', 'youngogre'], boss: 'ancientogre', name: 'ANCIENT OGRE', sheet: 'ancientogre', call: ['greatogre', 'ogre', 'ogre'], at: 0.45 },
        z19: { id: 19, packs: 18, kinds: ['heavyinfantry', 'ironmauler', 'masterinfantryman', 'shocktrooper'], boss: 'masterinfantryman', name: 'MASTER INFANTRYMAN', sheet: 'masterinfantryman', call: ['heavyinfantry', 'heavyinfantry', 'shocktrooper'], at: 0.55 },
    };
    const zone = (page, fam) => page.evaluate((fam) => import('/src/battle/FieldDemons.js').then(m => ({
        PLACES: m.PLACES.filter(p => p.family === fam), PACKS: m.PACKS.map((p, k) => ({ ...p, k })).filter(p => p.family === fam) })), fam);
    /** A hero as strong as a zone's `step`th pack is made for (and the zones before it cleared). */
    const strongFor = (page, fam, step) => page.evaluate(([fam, step]) => import('/src/battle/zones.js').then(({ strengthFor }) => {
        const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), stats = ui.inventory.stats, need = strengthFor(fam, step);
        for (const z of ['z35', 'z28', 'z20']) gs.progress.flags[`cleared-${z}`] = true;
        Object.defineProperty(stats, 'attack', { value: Math.ceil(need / 2000), configurable: true, writable: true });
        Object.defineProperty(stats, 'hp', { value: { ...stats.hp, max: 2000, now: 2000 }, configurable: true, writable: true });
        ui.hero.hp.max = ui.hero.hp.now = 2000;
    }), [fam, step]);

    for (const [fam, z] of Object.entries(ZONES)) {
        test(`${fam}: its packs stand on its open ground, Grimhold's kingdom's own foes, no guard among them; its first pack comes as you near; its boss isn't there till they're all beaten`, async ({ page }) => {
            test.setTimeout(120000);
            await enterWorld(page, '/', fam);
            await keepUp(page);
            const { PLACES, PACKS } = await zone(page, fam);
            expect(PACKS.filter(p => !p.lair)).toHaveLength(z.packs);
            expect([...new Set(PLACES.map(p => p.kind))].sort()).toEqual(z.kinds);
            const where = await page.evaluate((packs) => {
                const ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld;
                return { zones: [...new Set(packs.map(p => ow.zoneAt(...p.at)?.id))], kingdom: ow.zoneAt(...packs[0].at)?.kingdom };
            }, PACKS);
            expect(where.zones).toEqual([z.id]);
            await strongFor(page, fam, 0);
            const first = PACKS.filter(p => !p.lair).sort((a, b) => a.step - b.step)[0];
            await standAt(page, first.at[0], first.at[1] + 260);
            await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, first.k), { timeout: 30000 }).toBe(first.band.length);
            expect(await page.evaluate((boss) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.kind === boss), z.boss)).toBe(false);
        });

        test(`${fam}: its boss is a boss fight, made for the hero three packs past its last, wearing his own unit's sheet grown; his slam marked red; at his call his band comes; felled, a chest and the zone cleared`, async ({ page }) => {
            test.setTimeout(150000);
            await enterWorld(page, '/', fam);
            const step = await page.evaluate((fam) => import('/src/battle/zones.js').then(({ BOSS_STEP }) => BOSS_STEP[fam]), fam);
            await strongFor(page, fam, step);
            await keepUp(page);
            const { PACKS, PLACES } = await zone(page, fam);
            await page.evaluate((places) => {
                const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
                for (const p of places) if (!p.lair) { fd.fell.add(p.i); fd.slain.add(p.i); }
            }, PLACES);
            const lair = PACKS.find(p => p.lair);
            await standAt(page, lair.at[0] + 150, lair.at[1] + 60);
            await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('UIScene').bossBar.shown && window.__PHASER_GAME.scene.getScene('UIScene').bossBar.name.text), { timeout: 30000 }).toBe(z.name);
            const boss = await page.evaluate((kind) => {
                const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.kind === kind);
                return { i: f.i, step: f.step, sheet: f.foe.kind, ring: !!fd._arena };
            }, z.boss);
            expect(boss).toMatchObject({ step, sheet: z.sheet, ring: true });
            // His slam: marked red as he raises it
            const slam = await page.evaluate((i) => {
                const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.i === i);
                f.met = true;
                for (let n = 0; n < f.spec.slam.every && !f.slam; n++) fd._windup(f);
                fd._slamMark(f);
                const marked = f.slam && !!f.ring;
                fd._unslam(f); f.slam = false; f.state = 'recover'; f.stun = 1e9;
                return marked;
            }, boss.i);
            expect(slam).toBe(true);
            // His call
            await page.evaluate(([i, at]) => {
                const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(f => f.i === i);
                fd._strikeFoe(f, f.hp - Math.floor(f.maxHp * at), { x: f.foe.x, y: f.foe.y + 30 });
            }, [boss.i, z.at]);
            await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.called && f.hp > 0).map(f => f.kind).sort()), { timeout: 5000 })
                .toEqual(z.call);
            // Felled: a chest, the zone cleared
            const out = await page.evaluate(([i, fam]) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, f = fd.foes.find(f => f.i === i);
                const before = gs.chests.chests.length;
                fd._strikeFoe(f, f.hp, { x: f.foe.x, y: f.foe.y + 30 });
                return { chests: gs.chests.chests.length - before, cleared: !!gs.progress.flags[`cleared-${fam}`] };
            }, [boss.i, fam]);
            expect(out).toEqual({ chests: 1, cleared: true });
        });
    }

    test("the red on the ground is a heavy blow (the user's, November 2026: swinging in the middle of them got through anything; when the red shows, get out of the way, and taken, it really hurts): more foes mark one, each three of its plain blows, a boss's four; an ogre in a pack slams, not only a boss on his ground", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z20');
        await keepUp(page);
        const kinds = await page.evaluate(() => import('/src/battle/Bands.js').then(({ BAND_KINDS, HEAVY, BOSS_HEAVY }) => {
            const out = {};
            for (const k of ['impaler', 'horseman', 'cavalryman', 'ogre', 'greatogre', 'shocktrooper', 'ironmauler', 'rouser', 'knight', 'ancientogre', 'masterinfantryman']) {
                const s = BAND_KINDS[k], marks = [s.charge, s.slam].filter(Boolean);
                out[k] = marks.length && marks.every(m => m.hurt === (s.boss ? BOSS_HEAVY : HEAVY));
            }
            return { out, HEAVY, BOSS_HEAVY };
        }));
        expect(kinds.HEAVY).toBeGreaterThanOrEqual(3);
        expect(kinds.BOSS_HEAVY).toBeGreaterThan(kinds.HEAVY);
        for (const [k, ok] of Object.entries(kinds.out)) expect(ok, k).toBe(true);
        // An ogre of a pack: its third blow a slam, the ground about it marked red, and coming down on you it's three of its blows
        const { PACKS } = await page.evaluate(() => import('/src/battle/FieldDemons.js').then(m => ({ PACKS: m.PACKS.map((p, k) => ({ ...p, k })).filter(p => p.family === 'z20' && !p.lair && p.band.includes('ogre')) })));
        const pack = PACKS[0];
        await standAt(page, pack.at[0], pack.at[1] + 200);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.kind === 'ogre' && f.foe.ready).length, pack.k), { timeout: 30000 }).toBeGreaterThan(0);
        const out = await page.evaluate((k) => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            for (const o of fd.foes) o.stun = 1e9;          // (held: only what's asked happens)
            const f = fd.foes.find(f => f.pack === k && f.kind === 'ogre');
            const me = gs.localPlayer.sprite;
            me.setPosition(f.foe.x + 20, f.foe.y - 23 + 10); me.body.reset(me.x, me.y);
            for (let n = 0; n < f.spec.slam.every && !f.slam; n++) fd._windup(f);
            fd._slamMark(f);
            const marked = !!f.slam && !!f.ring;
            const hurt = fd._hurt.bind(fd), took = [];
            fd._hurt = (m, damage, from) => { took.push(damage); };
            fd.you.guard = 0;
            fd._slam(f);
            setTimeout(() => { fd._hurt = hurt; done({ marked, took, damage: f.damage, hurt: f.spec.slam.hurt }); }, 600);
        }), pack.k);
        expect(out.marked).toBe(true);
        expect(out.took).toEqual([Math.round(out.damage * out.hurt)]);
    });

    test("a boss's ground is in his own zone (the user's, November 2026: fighting the Ancient Ogre they crossed into the Meadowlands): no point his mist holds you in is in another zone, every boss's", async ({ page }) => {
        test.setTimeout(90000);
        await enterWorld(page, '/', 'z20');
        const out = await page.evaluate(() => import('/src/battle/FieldDemons.js').then(({ PACKS }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ow = gs.overworld, res = {};
            for (const pack of PACKS.filter(p => p.lair)) {
                const own = ow.zoneAt(...pack.at)?.id, [x0, y0, x1, y1] = pack.arena;
                let inside = 0, other = 0;
                for (let y = y0; y <= y1; y += 16) for (let x = x0; x <= x1; x += 16) {
                    if (!fd._inArena(pack, x, y)) continue;
                    inside++;
                    const z = ow.zoneAt(x, y)?.id;
                    if (z !== undefined && z !== own) other++;
                }
                res[pack.family] = { inside: inside > 100, other };
            }
            return res;
        }));
        for (const fam of ['z35', 'z28', 'z20', 'z19']) expect(out[fam], fam).toEqual({ inside: true, other: 0 });
    });

    test("the Riverlands' ogres stand in your way on, not spread over the valley (the user's, November 2026: they had to be hunted for): every pack about the way from the bridge you came in by to the Meadowlands but one at the way in, and walking west from the bridge they come for you (the zone loop's hunt)", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'z20');
        await strongFor(page, 'z20', 0);
        await keepUp(page);
        await page.evaluate(() => { window.__PHASER_GAME.scene.getScene('GameScene').progress.flags['cleared-z20'] = false; });
        const { PACKS } = await zone(page, 'z20');
        const lair = PACKS.find(p => p.lair), road = PACKS.filter(p => !p.lair), bridge = { x: 7592, y: 8704 };
        // (all about the way from the bridge to the way on, not over the valley: within a few tiles of the line, the way
        // through curving a little; the user's, November 2026: hordes in the way of where you're going)
        const off = (p) => {
            const vx = lair.at[0] - bridge.x, vy = lair.at[1] - bridge.y, t = Math.max(0, Math.min(1, ((p.at[0] - bridge.x) * vx + (p.at[1] - bridge.y) * vy) / (vx * vx + vy * vy)));
            return Math.hypot(p.at[0] - bridge.x - t * vx, p.at[1] - bridge.y - t * vy) / 32;
        };
        expect(road.filter(p => off(p) <= 12).length, 'about the way through').toBeGreaterThanOrEqual(road.length - 1);
        // Stood 6.5 tiles off the first you'd meet coming from the bridge (beyond the Point's five), it comes for you:
        // the zone loop's hunt (docs/zones/loop.md)
        await hunting(page);
        const first = road.slice().sort((a, b) => Math.hypot(a.at[0] - bridge.x, a.at[1] - bridge.y) - Math.hypot(b.at[0] - bridge.x, b.at[1] - bridge.y))[0];
        const toward = Math.atan2(bridge.y - first.at[1], bridge.x - first.at[0]);
        await standAt(page, first.at[0] + Math.cos(toward) * 6.5 * 32, first.at[1] + Math.sin(toward) * 6.5 * 32);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && f.foe.ready).length, first.k), { timeout: 30000 }).toBeGreaterThan(0);
        await expect.poll(() => page.evaluate((k) => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.pack === k && !['post', 'home'].includes(f.state)).length, first.k), { timeout: 10000 }).toBeGreaterThan(0);
    });

    test("the Meadowlands, walked through as the user did (November 2026: they had to look for its foes, none came at them, and they walked on into Stonebridge past them all and its boss): walking the way from the Riverlands to Stonebridge's bridge, its foes come at you as the ogres do (Stonebridge's bridge then open: docs/zones/loop.md, the next test)", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page, '/', 'z19');
        await hunting(page);
        const { way } = JSON.parse(readFileSync(new URL('../../src/battle/road.json', import.meta.url))).z19;
        // (a hero far stronger than its boss is made for, as the user's was: he fell to a couple of blows; the Riverlands
        // and before cleared, the Meadowlands not, its boss never fought; the road's quest on the Meadowlands; never
        // falling: this is about whether you get by. Strong as he's made for counted the zone cleared, and nothing held
        // its edge or came for you from further off)
        await page.evaluate(() => import('/src/battle/zones.js').then(({ strengthFor, BOSS_STEP }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), stats = ui.inventory.stats;
            for (const z of ['z35', 'z28', 'z20']) gs.progress.set(`cleared-${z}`);
            const q = ui.quests;
            q.index = 2; q.done.add('wren'); q._render();
            Object.defineProperty(stats, 'attack', { value: Math.ceil(4 * strengthFor('z19', BOSS_STEP.z19) / 2000), configurable: true, writable: true });
            Object.defineProperty(stats, 'hp', { value: { ...stats.hp, max: 2000, now: 2000 }, configurable: true, writable: true });
            ui.hero.hp.max = ui.hero.hp.now = 2000;
            window.__mend = setInterval(() => { ui.hero.hp.now = ui.hero.hp.max; }, 50);
        }));
        await standAt(page, way[0][0], way[0][1]);
        // Walk the way, then on over the bridge to Stonebridge's gate, steering the pad's stick as a thumb would
        const out = await page.evaluate((way) => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), fd = gs.fieldDemons;
            const path = [...way, [4700, 8696], [4560, 8696]];
            let k = 0, came = 0, over = false;
            const t0 = Date.now(), seen = new Set();
            const tick = setInterval(() => {
                const me = gs.localPlayer.sprite, x = me.x, y = me.y + 23;
                while (k < path.length - 1 && Math.hypot(path[k][0] - x, path[k][1] - y) < 40) k++;
                const [tx, ty] = path[k], d = Math.hypot(tx - x, ty - y) || 1;
                ui.bottomControls.stick = { dx: (tx - x) / d, dy: (ty - y) / d };
                for (const f of fd.foes) if (f.family === 'z19' && !f.spec.boss && !['post', 'home'].includes(f.state)) seen.add(f.i);
                came = seen.size;
                // (over the bridge: off its far end onto Stonebridge's heath; a knock back from a charge can put you a
                // step over the zone's line at its near end, where they hold you, and that isn't getting by)
                if (x < 4700 && gs.overworld.zoneAt(x, y)?.id === 25) over = true;
                (window.__trace ??= []).push(`${Math.round(x)},${Math.round(y)} z${gs.overworld.zoneAt(x, y)?.id} bar${fd.foes.filter(f => f.barring).length} after${fd.foes.filter(f => f.family === 'z19' && !['post', 'home'].includes(f.state)).length} ${fd.foes.filter(f => f.family === 'z19' && Math.hypot(f.foe.x - x, f.foe.y - y) < 200).map(f => f.kind[0] + ':' + f.state + '@' + Math.round(f.foe.x)).join(' ')}`);
                if (window.__trace.length > 60) window.__trace.shift();
                if (over || Date.now() - t0 > 120000) {
                    clearInterval(tick); clearInterval(window.__mend);
                    ui.bottomControls.stick = null;
                    done({ came, over, at: [Math.round(x), Math.round(y)], k, of: path.length, trace: window.__trace.slice(-40) });
                }
            }, 50);
        }), way);
        expect(out.came, `foes that came at you on the way: ${JSON.stringify(out)}`).toBeGreaterThanOrEqual(6);
    });

    test("past them Stonebridge's heath is open, peopled as any zone is; the woods about the road are kept: every post by the plan's units for the zone it guards, the trees of the road's zones by the nearest forest's elves (the user's: not the south's elves); the Twin Rivers' red mages throw Wesnoth's own fireball", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page, '/', 'all');
        const posts = await page.evaluate(async () => {
            const { PACKS } = await import('/src/battle/FieldDemons.js'), ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld;
            return PACKS.filter(p => p.guard && !p.until).map(p => ({ zone: ow.zoneAt(...p.at)?.id, kind: p.band[0], at: p.at, woods: p.woods }));     // (the guards: a zone's wardens, `until`, aren't)
        });
        const of = (zone) => [...new Set(posts.filter(p => p.zone === zone).map(p => p.kind))];
        // (every post the plan's for the zone it guards, docs/WORLD.md: the user's, every border by the plan's units)
        expect(of(33)).toEqual(['shamanguard']);
        expect(of(34)).toEqual(['druidguard']);
        expect(of(27)).toEqual(['sorceress']);
        expect(of(26)).toEqual(['enchantressguard']);
        expect(of(13)).toEqual(['marksman']);
        expect(of(11)).toEqual(['maskedfighter']);
        expect(of(22)).toEqual(['whitemage']);
        expect(of(24)).toEqual(['noblelord']);
        expect(of(21)).toEqual(['redmage']);
        expect(posts.filter(p => [19, 20, 25].includes(p.zone) && !p.woods), 'no guard on the road zones\' open ground').toEqual([]);
        const heath = await page.evaluate(async () => { const { PACKS } = await import('/src/battle/FieldDemons.js'), ow = window.__PHASER_GAME.scene.getScene('GameScene').overworld; return PACKS.filter(p => !p.guard && !p.lair && ow.zoneAt(...p.at)?.id === 25).length; });
        expect(heath, "Stonebridge Heath's own outlaws (docs/zones/loop.md: a zone like any other)").toBe(16);
        // A red mage's fireball, Wesnoth's own, untinted
        const mage = posts.find(p => p.kind === 'redmage');
        await standAt(page, mage.at[0], mage.at[1] + 120);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.some(f => f.kind === 'redmage' && f.foe.ready)), { timeout: 30000 }).toBe(true);
        const shot = await page.evaluate(async () => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons, f = fd.foes.find(o => o.kind === 'redmage' && o.foe.ready);
            for (const o of fd.foes) o.stun = 1e9;
            f.damage = 0;
            fd._foeSwing(f);
            for (let t = 0; t < 40 && !fd.shots.length; t++) await new Promise(r => setTimeout(r, 25));
            const s = fd.shots[fd.shots.length - 1];
            return { kind: s?.kind, anim: s?.sprite.anims?.currentAnim?.key, tint: s?.sprite.tintTopLeft };
        });
        expect(shot).toEqual({ kind: 'fireball', anim: 'spell-fx-fireball', tint: 0xffffff });
    });
});

// The zone loop (docs/zones/loop.md; the user's, November 2026: too many rules per zone, a mess to manage; one loop,
// the same for every zone, the foes' ways their own): a zone is open, its packs come for you, one at a time
test.describe("The zone loop, the same for every zone", () => {
    // (the user's, November 2026, an archer: shot from the start's side of the line, the first rats were struck 10 or 20
    // times and never fell: they wouldn't cross out of their zone, went home and were mended, and again)
    test("a foe you strike from over its zone's line comes for you, and isn't mended", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        const spot = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const rat = fd.foes.find(f => f.kind === 'rat' && Math.hypot(f.post.x - 6328, f.post.y - 12904) < 64).post;     // (the rats' pack, by the start's wood)
            let best = null;
            for (let y = rat.y - 200; y <= rat.y + 200; y += 8) for (let x = rat.x - 200; x <= rat.x + 200; x += 8) {
                if (!fd._open(x, y) || gs.overworld.zoneAt(x, y)?.id !== 33) continue;
                const d = Math.hypot(x - rat.x, y - rat.y);
                if (d > 100 && (!best || d < best.d)) best = { x, y, d, beyond: fd._beyond(x, y) };
            }
            return best;
        });
        expect(spot).not.toBe(null);
        await keepUp(page);
        await standAt(page, spot.x, spot.y);
        const r = await page.evaluate(() => new Promise(resolve => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const f = fd.foes.find(f => f.kind === 'rat' && f.hp > 0 && Math.hypot(f.post.x - 6328, f.post.y - 12904) < 64);
            fd._strikeFoe(f, Math.floor(f.maxHp / 2), fd._feet(fd.you));
            const hp = f.hp, from = Math.hypot(f.foe.x - fd._feet(fd.you).x, f.foe.y - fd._feet(fd.you).y);
            setTimeout(() => {
                const me = fd._feet(fd.you);
                resolve({ hp, now: f.hp, state: f.state, from, to: Math.hypot(f.foe.x - me.x, f.foe.y - me.y) });
            }, 4000);
        }));
        expect(r.now, JSON.stringify(r)).toBe(r.hp);
        expect(r.state).not.toBe('post');
        expect(r.to).toBeLessThan(r.from - 20);
    });

    // (the user's, November 2026: at a few points too many charging them at once, gameplay reduced to button mashing;
    // they like to see what they're doing and have to think)
    test("hunting, one pack at a time comes for you, and the pack you strike first is the climb's first step", async ({ page }) => {
        test.setTimeout(120000);
        await enterWorld(page);
        await atThePoint(page);
        await keepUp(page);
        await hunting(page);
        const most = await page.evaluate(() => new Promise(resolve => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            let most = 0;
            const t = setInterval(() => {
                most = Math.max(most, new Set(fd.foes.filter(f => f.hp > 0 && !['post', 'home', 'dead'].includes(f.state)).map(f => f.pack)).size);
            }, 100);
            setTimeout(() => { clearInterval(t); resolve(most); }, 8000);
        }));
        expect(most).toBe(1);
        // A pack not hunting you, struck first: the climb's first step, its foes made for it
        const r = await page.evaluate(() => {
            const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
            const hunter = fd.foes.find(f => f.hp > 0 && f.state !== 'post' && f.state !== 'home').pack;
            const other = fd.foes.find(f => f.hp > 0 && f.pack !== hunter && f.state === 'post');
            fd._strikeFoe(other, 1, { x: other.foe.x, y: other.foe.y + 30 });
            return { step: fd.order.get(other.pack), mine: other.step };
        });
        expect(r).toEqual({ step: 0, mine: 0 });
    });

    for (const fam of ['z35', 'z19']) {
        test(`${fam}: stood in it far from every pack, its packs come for you, one at a time (the user's: they had to go looking for foes in the Meadowlands, and below Riverhold)`, async ({ page }) => {
            test.setTimeout(150000);
            await enterWorld(page, '/', fam);
            await hunting(page);
            await keepUp(page);
            await page.evaluate((fam) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene');
                for (const z of ['z35', 'z28', 'z20']) if (z !== fam) gs.progress.flags[`cleared-${z}`] = true;
                // (never struck: this is about their coming, not the fight)
                window.__mend = setInterval(() => { const ui = gs.scene.get('UIScene'); ui.hero.hp.now = ui.hero.hp.max; gs.fieldDemons.you.guard = 1e9; }, 100);
            }, fam);
            // Open ground in the zone more than 13 tiles from every pack (past any foe's sight), 26 at most from one
            const spot = await page.evaluate((fam) => import('/src/battle/FieldDemons.js').then(({ PACKS }) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons, ow = gs.overworld;
                const packs = PACKS.filter(p => p.family === fam && !p.lair), id = Number(fam.slice(1));
                let best = null;
                for (const p of packs) for (let r = 14; r <= 24 && !best; r += 2) for (let a = 0; a < Math.PI * 2 && !best; a += 0.2) {
                    const x = p.at[0] + Math.cos(a) * r * 32, y = p.at[1] + Math.sin(a) * r * 32;
                    const near = Math.min(...packs.map(o => Math.hypot(o.at[0] - x, o.at[1] - y)));
                    if (near > 13 * 32 && fd._open(x, y) && ow.zoneAt(x, y)?.id === id && !ow.forest?.depthAt?.(x, y)) best = { x, y, near };
                }
                return best;
            }), fam);
            expect(spot, 'a spot far from every pack').not.toBe(null);
            await standAt(page, spot.x, spot.y);
            const after = () => page.evaluate((fam) => {
                const fd = window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons;
                return [...new Set(fd.foes.filter(f => f.family === fam && f.hp > 0 && !f.spec.boss && !['post', 'home'].includes(f.state)).map(f => f.pack))];
            }, fam);
            await expect.poll(() => after().then(a => a.length), { timeout: 40000 }).toBeGreaterThan(0);
            let most = 0;
            for (let t = 0; t < 30; t++) {
                most = Math.max(most, (await after()).length);
                await page.waitForTimeout(500);
            }
            expect(most, 'packs after you at once').toBeLessThanOrEqual(1);
            // (and they get to you: the nearest within a few tiles)
            const near = () => page.evaluate((fam) => {
                const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
                const mine = gs.fieldDemons.foes.filter(f => f.family === fam && f.hp > 0).map(f => ({ kind: f.kind, state: f.state, hunts: !!f.hunts, d: Math.round(Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23)) }));
                return { d: Math.min(...mine.map(f => f.d)), after: mine.filter(f => !['post', 'home'].includes(f.state)) };
            }, fam);
            let got = await near();
            for (let t = 0; t < 40 && got.d >= 4 * 32; t++) { await page.waitForTimeout(1000); got = await near(); }
            expect(got.d, JSON.stringify(got)).toBeLessThan(4 * 32);
            await page.evaluate(() => clearInterval(window.__mend));
        });
    }

    test("a zone's last pack comes for you from wherever it stands in it, however far (the user's, November 2026: they still went looking for foes in the Meadowlands before its boss came)", async ({ page }) => {
        test.setTimeout(150000);
        await enterWorld(page, '/', 'z19');
        await hunting(page);
        await keepUp(page);
        const road = JSON.parse(readFileSync(new URL('../../src/battle/road.json', import.meta.url))).z19;
        const [sx, sy] = road.way[0];
        // (every pack beaten but the one furthest from the way in)
        const far = await page.evaluate(([sx, sy]) => import('/src/battle/FieldDemons.js').then(({ PACKS, PLACES }) => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            for (const z of ['z35', 'z28', 'z20']) gs.progress.flags[`cleared-${z}`] = true;
            const packs = PACKS.map((p, i) => ({ ...p, i })).filter(p => p.family === 'z19' && !p.lair);
            const last = packs.sort((a, b) => Math.hypot(b.at[0] - sx, b.at[1] - sy) - Math.hypot(a.at[0] - sx, a.at[1] - sy))[0];
            for (const p of PLACES) if (p.family === 'z19' && p.pack !== last.i) { fd.slain.add(p.i); fd.fell.add(p.i); }
            window.__mend = setInterval(() => { const ui = gs.scene.get('UIScene'); ui.hero.hp.now = ui.hero.hp.max; fd.you.guard = 1e9; }, 100);
            return Math.round(Math.hypot(last.at[0] - sx, last.at[1] - sy) / 32);
        }), [sx, sy]);
        expect(far, 'tiles off').toBeGreaterThan(30);
        await standAt(page, sx, sy);
        const d = () => page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), me = gs.localPlayer.sprite;
            return Math.min(Infinity, ...gs.fieldDemons.foes.filter(f => f.family === 'z19' && f.hp > 0).map(f => Math.hypot(f.foe.x - me.x, f.foe.y - me.y - 23)));
        });
        await expect.poll(d, { timeout: 60000, intervals: [1000] }).toBeLessThan(4 * 32);
        await page.evaluate(() => clearInterval(window.__mend));
    });

    test("a zone's wardens keep you out till the zone before is cleared (the user's, November 2026: past the Meadowlands' foes they ran over the bridge into Stonebridge; a foe far too strong should come up, warn you off, and pushing on, kill you): over Stonebridge's bridge with the Master Infantryman standing, the heath's own (the user's: the region's foes, no boss), far too strong, bar your way, say who to beat first and, pushed past, fight; and once he's felled, nothing stops you", async ({ page }) => {
        test.setTimeout(180000);
        await enterWorld(page, '/', 'z19');
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            gs.fieldDemons.only = (fam) => fam === 'warden-z25';
            for (const z of ['z35', 'z28', 'z20']) gs.progress.flags[`cleared-${z}`] = true;
        });
        await keepUp(page);
        const { lair } = JSON.parse(readFileSync(new URL('../../src/battle/road.json', import.meta.url))).z19;
        await standAt(page, lair[0] - 200, lair[1]);
        const walk = (ms) => page.evaluate((ms) => new Promise(done => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene');
            const t0 = Date.now();
            let deepest = 0;
            const tick = setInterval(() => {
                const me = gs.localPlayer.sprite, x = me.x, y = me.y + 23, [tx, ty] = [4400, 8696], d = Math.hypot(tx - x, ty - y) || 1;
                ui.bottomControls.stick = { dx: (tx - x) / d, dy: (ty - y) / d };
                const over = x < 4720 && gs.overworld.zoneAt(x, y)?.id === 25;      // (off the bridge, at Stonebridge's gate)
                const w = gs.fieldDemons.foes.find(f => f.family === 'warden-z25' && f.barring);
                if (w) deepest = Math.max(deepest, 1);
                if (over || Date.now() - t0 > ms) {
                    clearInterval(tick);
                    ui.bottomControls.stick = null;
                    done({ over, barred: deepest > 0, at: [Math.round(x), Math.round(y)], words: ui._notice?.text ?? '' });
                }
            }, 50);
        }), ms);
        // The Master Infantryman standing: the warden comes and bars the way, and you don't get over
        const held = await walk(20000);
        expect(held.over, JSON.stringify(held)).toBe(false);
        expect(held.barred).toBe(true);
        expect(held.words).toMatch(/^An? (Delinquent|Thief|Thug) .*Master Infantryman/);
        const w = await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), ui = gs.scene.get('UIScene'), f = gs.fieldDemons.foes.find(f => f.family === 'warden-z25');
            return { kinds: [...new Set(gs.fieldDemons.foes.filter(f => f.family === 'warden-z25').map(f => f.kind))].sort(), hits: f.damage / ui.hero.hp.max, scale: f.spec.scale ?? 1, boss: !!f.spec.boss };
        });
        expect(w.kinds, "the heath's own, one of each").toEqual(['delinquentwarden', 'thiefwarden', 'thugwarden']);
        expect(w, 'no boss, their own size').toMatchObject({ scale: 1, boss: false });
        expect(w.hits, 'a blow far more than your hit points').toBeGreaterThan(1);
        // Pushed past (deeper than where it warns), it fights
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene'), fd = gs.fieldDemons;
            const f = fd.foes.find(f => f.family === 'warden-z25');
            fd._strikeFoe(f, 1, { x: f.foe.x, y: f.foe.y });
        });
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.find(f => f.family === 'warden-z25')?.state), { timeout: 10000 }).toMatch(/chase|windup|recover/);
        // Felled, the Master Infantryman: no warden, and you walk on over
        await page.evaluate(() => {
            const gs = window.__PHASER_GAME.scene.getScene('GameScene');
            gs.fieldDemons.forgive();
            gs.progress.flags['cleared-z19'] = true;
        });
        await standAt(page, lair[0] - 200, lair[1]);
        await expect.poll(() => page.evaluate(() => window.__PHASER_GAME.scene.getScene('GameScene').fieldDemons.foes.filter(f => f.family === 'warden-z25').length), { timeout: 10000 }).toBe(0);
        const on = await walk(60000);
        expect(on.over, JSON.stringify(on)).toBe(true);
    });
});
