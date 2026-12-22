// Phone Photos: Story. Pure logic, no SillyTavern: it runs in node for the tests.
// Two layers. The couple's arc: what she has done with her boyfriend and with other men (the ledger), what the couple
// has agreed, and the firsts still ahead, each asked for in a real conversation and answered only by you (a normal
// card) or by her boyfriend's rolled answer (a "-Bull" card). Under it, each meeting is planned in code (real
// randomness, memory, cooldowns) from the card's own pools and the shared deck (story-deck.json), and before each reply
// the chat model gets one short note with the current moment only. Your own message always wins.
// A normal card: she is away with the other man and writes to you at home; you are never in the room or on a call.
// A "-Bull" card: you are the other man; nothing of yours (acts, words, feelings, body) is planned, only hers.
// Who is who on a card (her boyfriend, the men she may meet, whether bare can come up, her Rules as plain prose) comes
// from the cards file (story-cards.local.json, kept on this PC); a card missing from it does not run.
// Code never reads your answers or what happened out of free text: the writing model judges your answer at an asking
// beat, and the Scene sheet written after each reply records what she asked, your answer as the story took it (with
// your own words quoted, checked against your message), what actually happened, where she is, and whether she is still
// with him. With no sheet for a reply nothing is assumed. The one reader left is a backstop: a short no, stop or don't.

/**
 * What a picture can read (README, "Story"): the other man's rolled body, the photo due now, condom or bare, a first.
 * @typedef {{ man: { name: string, body: string, cock: string, fromCard: boolean, persona: boolean } | null,
 *   photoDue: { kind: 'selfie' | 'photo' | 'frame', when: string, what: string } | null,
 *   condom: 'condom' | 'bare' | null, first: string | null,
 *   place: { words: string, known: boolean, facts: Record<string, any> } | null }} StoryPictureHint
 */

export const STORY_KEY = 'phone_photos_story';
export const LOG_CAP = 200;
/** The deck this code reads: an older one (cached or left over) is refused */
export const DECK_VERSION = 6;
/** The per-card facts, in the extension's folder, never in the public repository */
export const CARDS_FILE = 'story-cards.local.json';

// ---------------------------------------------------------------------------------------------------- randomness
/** A seeded source for tests (mulberry32) */
export function seededRandom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** Real randomness for play */
export function cryptoRandom() {
    const one = new Uint32Array(1);
    globalThis.crypto.getRandomValues(one);
    return one[0] / 4294967296;
}
const pick = (list, rng) => (list?.length ? list[Math.floor(rng() * list.length)] : null);
const words = (s) => String(s).split(/\s+/).filter(Boolean).length;
const esc = (n) => String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const cap = (s) => (s ? `${s[0].toUpperCase()}${s.slice(1)}` : s);

// ---------------------------------------------------------------------------------------------------- the card
/** Options of the {{random::a::b}} starting at i, nesting kept; and where it ends */
export function parseRandom(text, i) {
    let j = i + '{{random::'.length;
    let depth = 0;
    let cur = j;
    const opts = [];
    while (j < text.length) {
        if (text.startsWith('{{', j)) { depth++; j += 2; continue; }
        if (text.startsWith('}}', j)) {
            if (depth === 0) { opts.push(text.slice(cur, j)); return { opts, end: j + 2 }; }
            depth--; j += 2; continue;
        }
        if (depth === 0 && text.startsWith('::', j)) { opts.push(text.slice(cur, j)); j += 2; cur = j; continue; }
        j++;
    }
    return { opts, end: text.length };
}
/** The top-level random groups of a text, each with the words just before it */
export function topGroups(text) {
    const out = [];
    for (let i = text.indexOf('{{random::'); i >= 0; i = text.indexOf('{{random::', i)) {
        const { opts, end } = parseRandom(text, i);
        out.push({ label: text.slice(Math.max(0, i - 60), i), opts });
        i = end;
    }
    return out;
}
/** One option with its nested choices made */
export function resolveNested(text, rng) {
    let s = String(text ?? '');
    for (let guard = 0; guard < 100; guard++) {
        const i = s.indexOf('{{random::');
        if (i < 0) break;
        const { opts, end } = parseRandom(s, i);
        s = s.slice(0, i) + (opts.length ? opts[Math.floor(rng() * opts.length)] : '') + s.slice(end);
    }
    return s.replace(/\s+/g, ' ').trim();
}

/**
 * Nothing that HAS a hand at her neck or throat, ever. Act words such as deepthroat are whole words of their own and
 * are not matched (no hold on her neck in them); the prohibition sentence in her Rules is the one place the word stays.
 */
export const UNSAFE = /\b(?:neck|throat|chok\w*|strangl\w*|breath ?play|collar(?:ed|s)? her)\b/i;
/** A card option that puts you in the room or on a call while she is with him (normal cards) */
const PRESENT = /\b(?:on (?:a|the) (?:call|line)|video[- ]?call|facetime|on speaker|live call|voice call|while (?:you|\{\{user\}\}) (?:watch|listen)\w*|(?:you|\{\{user\}\}) (?:watch|watches|listen|listens|is in the room|are in the room)|in the (?:same )?room with (?:you|\{\{user\}\}))\b/i;
const POOL_LABELS = { howFar: /how far/i, pictures: /pictures/i, feel: /how she feels/i };
/** The cards file's key for a card: its file name without the extension */
export function cardKey(avatar) {
    return String(avatar ?? '').replace(/^.*[\\/]/, '').replace(/\.(?:png|json|webp|jpe?g)$/i, '');
}
/** What is wrong with one card's facts ('' when they are sound): the same check for the card's own object and the file */
export function factsProblem(f) {
    if (!obj(f)) return 'they are not an object';
    if (!['normal', 'bull'].includes(f.kind)) return 'kind is not "normal" or "bull"';
    if (typeof f.her !== 'string' || !f.her.trim()) return 'her name is missing';
    if (typeof f.boyfriend !== 'string' || !f.boyfriend.trim()) return 'her boyfriend is missing';
    if (f.kind === 'bull' && f.boyfriend === '{{user}}') return 'on a Bull card her boyfriend cannot be you';
    if (!Array.isArray(f.otherMen) || !f.otherMen.every(n => typeof n === 'string')) return 'otherMen is not a list of names';
    if (f.notMen !== undefined && (!Array.isArray(f.notMen) || !f.notMen.every(n => obj(n) && typeof n.name === 'string'))) return 'notMen is not a list of {name, what}';
    if (!['no', 'ask', 'agreed-if'].includes(f.bare)) return 'bare is not "no", "ask" or "agreed-if"';
    if (!(f.bareCondition === null || f.bareCondition === undefined || typeof f.bareCondition === 'string')) return 'bareCondition is not text';
    if (f.bare === 'agreed-if' && !String(f.bareCondition ?? '').trim()) return '"agreed-if" needs her condition';
    if (typeof f.rulesClean !== 'string' || !f.rulesClean.trim()) return 'her Rules are missing';
    return '';
}
/** One card's facts as the cards file must give them; anything else is refused (and the card does not run) */
export function validFacts(f) {
    return !factsProblem(f);
}
/** The facts a card carries itself, at data.extensions.phone_photos.story (v 1; rules is her Rules as plain prose) */
export function cardOwnFacts(card) {
    const o = (card?.data ?? card)?.extensions?.phone_photos?.story;
    if (o === undefined || o === null) return { facts: null, why: '' };
    if (!obj(o)) return { facts: null, why: 'the card\'s own story facts are not an object' };
    if (o.v !== 1) return { facts: null, why: `the card's own story facts are version ${JSON.stringify(o.v ?? null)}, not 1` };
    const f = { kind: o.kind, her: o.her, boyfriend: o.boyfriend, otherMen: o.otherMen, notMen: o.notMen ?? [], bare: o.bare, bareCondition: o.bareCondition ?? null, rulesClean: o.rules };
    const why = factsProblem(f);
    return why ? { facts: null, why: `the card's own story facts are refused: ${why}` } : { facts: f, why: '' };
}
/**
 * Where a card's facts come from: its own object when present and sound; else the local file; else none, with why.
 * @returns {{ facts: object | null, source: 'card' | 'file' | '', why: string }}
 */
export function pickFacts(character, file, avatar) {
    const own = cardOwnFacts(character);
    if (own.facts) return { facts: own.facts, source: 'card', why: '' };
    const f = factsFor(file, avatar);
    if (f) return { facts: f, source: 'file', why: own.why };
    const notFile = file ? `it is not in ${CARDS_FILE}` : `there is no ${CARDS_FILE}`;
    return { facts: null, source: '', why: own.why ? `${own.why}; ${notFile}` : `the card has no story facts of its own and ${notFile}` };
}
/** The card's object for data.extensions.phone_photos.story, from a cards-file entry (the smallest form) */
export function cardPayload(f) {
    return { v: 1, kind: f.kind, her: f.her, boyfriend: f.boyfriend, otherMen: f.otherMen, notMen: (f.notMen ?? []).map(n => ({ name: n.name, what: n.what })), bare: f.bare, bareCondition: f.bareCondition ?? null, rules: f.rulesClean };
}
/** The facts of the card with this file name, from the loaded cards file; null when it isn't there or isn't sound */
export function factsFor(file, avatar) {
    const all = obj(file) ? (obj(file.cards) ? file.cards : file) : null;
    const key = cardKey(avatar);
    const f = all && key && Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
    return validFacts(f) ? f : null;
}
/** A man's looks from her lorebook, by his name (the cards file says who is a man; the lorebook only how he looks) */
function looksOf(entries, name) {
    const rx = new RegExp(`\\b${esc(name)}\\b`, 'i');
    for (const e of entries) {
        const label = `${e.comment ?? ''} ${(e.keys ?? []).join(' ')}`;
        if (!rx.test(label)) continue;
        const m = String(e.content ?? '').match(/Looks?:([^\]]*?)(?:\.\s|;\s|$)/);
        if (m) return m[1].trim();
    }
    return '';
}
/**
 * What the engine reads from a card: her pools from her lorebook (how far, finishes, pictures, how she feels after),
 * and from the cards file (facts) everything about who is who: the kind of card, her name, her boyfriend, the men she
 * may meet, whether bare can come up and her Rules as plain prose. Without facts the card does not run.
 * Options that would put you in the room or on a call (normal), or that write your acts (Bull), are dropped.
 */
export function readCard(card, avatar = '', facts = null) {
    const d = card?.data ?? card ?? {};
    const f = validFacts(facts) ? facts : null;
    const name = String(f?.her ?? d.name ?? card?.name ?? 'She');
    const entries = d.character_book?.entries ?? [];
    const bull = f?.kind === 'bull';
    const pools = {};
    let progression = '';
    const keep = (o) => !UNSAFE.test(o) && !(bull ? /\b(?:he|his|him|himself)\b/i : PRESENT).test(o.replace(/\{\{random::[\s\S]*\}\}/g, ''));
    for (const e of entries) {
        const c = String(e.comment ?? e.name ?? '');
        const text = String(e.content ?? '');
        if (/\bProgression\b/i.test(c)) progression = text;
        if (/\bFinish Roll\b/i.test(c)) pools.finish = (topGroups(text)[0]?.opts ?? []).filter(keep);
        if (!/\b(?:Meeting|After) Roll\b/i.test(c)) continue;
        for (const g of topGroups(text)) {
            const key = Object.keys(POOL_LABELS).find(k => POOL_LABELS[k].test(g.label) && !pools[k]);
            if (key) pools[key] = g.opts.filter(o => !UNSAFE.test(o) && !(bull ? false : PRESENT.test(o)));
        }
    }
    const men = f ? f.otherMen.filter(n => n.trim() && n !== '{{user}}').map(n => ({ name: n.trim(), looks: looksOf(entries, n.trim()) })) : [];
    const description = String(d.description ?? '');
    const desires = (description.match(/Desires?:([^\n]*)/) ?? [])[1] ?? '';
    const age = Number((description.match(/\bis (\d{2})\b/) ?? [])[1] ?? 0);
    return { name, bull, age, facts: f, key: cardKey(avatar || card?.avatar), rules: f ? f.rulesClean.trim() : '', rulesOriginal: f ? String(f.rulesOriginal ?? '') : '',
        progression, pools, men, partner: bull ? f.boyfriend.trim() : '', notMen: f ? (f.notMen ?? []).map(n => n.name) : [],
        bare: f ? f.bare : 'no', bareCondition: f && f.bare !== 'no' ? String(f.bareCondition ?? '').trim() : '',
        desires: desires.trim(), description };
}
/** Does Story run on this card: its facts in the cards file, her Rules and her rolls */
export function isLibraryCard(card) {
    return !!(card?.facts && card?.rules && card?.pools?.howFar?.length && card?.pools?.finish?.length);
}
/** Why Story does not run on a card, in plain words ('' when it does) */
export function whyNot(card) {
    if (!card) return 'No single character is open.';
    if (!card.facts) return `Story does not run on ${card.name}: ${card.factsWhy || `${card.name} is not in ${CARDS_FILE}`}.`;
    if (!card.pools?.howFar?.length || !card.pools?.finish?.length) return `${card.name}'s lorebook has no meeting and finish rolls, so Story does not run on this card.`;
    return '';
}
/** Her Rules as their own block for the prompt (during a meeting only): the cards file's plain prose, as it is */
export function rulesBlock(card) {
    return card?.rules ? `[${card.name}'s own rules, as you both agreed them: ${card.rules}]` : '';
}

// ---------------------------------------------------------------------------------------------------- where they are
const F = (o) => ({ private: false, public: false, moving: false, bed: false, sofa: false, floor: false, wall: false, carSeat: false, shower: false, door: false, undress: false, loud: false, ...o });
/** Places in the story's words and what they allow; the last one named in a text is where they are */
const PLACES = [
    [/\b(?:taxi|cab|uber|tram|train|bus|metro|subway|tube)\b/i, F({ public: true, moving: true })],
    [/\b(?:car|back ?seat|passenger seat|front seat|parked)\b/i, F({ private: true, carSeat: true, door: true, undress: true })],
    [/\b(?:bar|club|karaoke|restaurant|pub|caf[eé]|party|street|park|beach|cinema|concert|gig|gallery|museum|shop|tesco|market|stairwell|lift|elevator|corridor|lobby|platform|station|dance ?floor|booth)\b/i, F({ public: true, wall: true })],
    [/\b(?:dinner service|the pass|service|work|clinic|office|studio|salon|backstage|dressing room|her kitchen at work|the bakery|the shop floor)\b/i, F({ public: true, wall: true, floor: true })],
    [/\b(?:hotel room|hotel|suite|motel|airbnb)\b/i, F({ private: true, bed: true, floor: true, wall: true, shower: true, door: true, undress: true, loud: true })],
    [/\b(?:shower|bathroom|bath\b|tub)\b/i, F({ private: true, shower: true, wall: true, floor: true, door: true, undress: true, loud: true })],
    [/\b(?:bedroom|bed|duvet|sheets|pillow|mattress|(?:my|his|her|your) room)\b/i, F({ private: true, bed: true, floor: true, wall: true, door: true, undress: true, loud: true })],
    [/\b(?:sofa|couch|living room|lounge)\b/i, F({ private: true, sofa: true, floor: true, wall: true, door: true, undress: true, loud: true })],
    [/\b(?:kitchen|counter|hallway|landing|front door|flat|apartment|his place|her place|my place|your place|at mine|back at mine|at his|at hers|home|house)\b/i, F({ private: true, floor: true, wall: true, door: true, undress: true, loud: true })],
];
const MOVE = /\b(?:go(?:es|ing)? (?:up|back|home|in)|come (?:up|in|over|back)|(?:take|took|takes|get|got|gets|carr(?:y|ied|ies)|lead|led|pull(?:ed|s)?) (?:her|you|him|me|us) (?:home|back|up|out|in|inside|outside)|walk(?:ed|s)? (?:her|you|in|out|back)|arrive[ds]?|back at|up to|into (?:my|his|her|the)|out of the|we (?:go|went|got|get) (?:to|into|in|out|home|back)|let'?s go|head(?:ed|s)? (?:to|home|back|up|out))\b/i;
/** A place named only as where they are going ("on the way to his flat") or leaving ("out of the bar") is not where they are */
const BOUND_FOR = /\b(?:heading|headed|bound|on (?:the|our|their|her|his|my) way|towards?|out of|leaving|left)\s+(?:to\s+|for\s+)?(?:(?:his|her|my|your|the|their|our|a|\p{L}+['’]s)\s+)?(?:\p{L}+\s+)?$/iu;
/** The place a text names last, in its own words, with its facts; null when it names none */
export function placeIn(text) {
    const t = String(text ?? '').replace(/\[(?:📷|🎬)[^\]]*\]/g, ' ');
    let best = null;
    const all = [];
    for (const [rx, facts] of PLACES) {
        const g = new RegExp(rx.source, 'gi');
        for (let m = g.exec(t); m; m = g.exec(t)) {
            if (BOUND_FOR.test(t.slice(Math.max(0, m.index - 40), m.index))) continue;
            all.push(facts);
            if (!best || m.index > best.at) best = { at: m.index, words: m[0].toLowerCase(), facts };
        }
    }
    if (!best) return null;
    // a private place named with its furniture ("in our bed at home") keeps the furniture
    if (best.facts.private && all.every(f => f.private && !f.moving)) {
        const merged = { ...best.facts };
        for (const f of all) for (const k of ['bed', 'sofa', 'floor', 'wall', 'shower', 'door', 'carSeat']) merged[k] ||= f[k];
        best = { ...best, facts: merged };
    }
    const near = t.slice(Math.max(0, best.at - 25), best.at + best.words.length + 5).toLowerCase();
    const owner = best.facts.public ? 'public' : /\bhotel|suite|motel|airbnb/.test(best.words) ? 'hotel' : /\b(?:his|him)\b/.test(near) ? 'his' : /\b(?:her|hers)\b/.test(near) ? 'hers' : /\b(?:my|mine|our|your)\b/.test(near) ? 'yours' : 'unknown';
    return { words: best.words, facts: { ...best.facts, owner } };
}
/**
 * Where they are now, from what exists, freshest first: your own message when it moves them; the Scene sheet of the
 * latest reply; the latest picture's place (the extension's own findLatestPlace, passed in); her latest replies; the
 * greeting. Unknown when nothing says: the engine then offers nothing that needs furniture.
 */
export function readPlace({ user = '', sheetPlace = '', picturePlace = '', replies = [], greeting = '', bull = false } = {}) {
    const sources = [];
    // your message counts when it moves them; on a Bull card (you are there) also when it says where you are
    if (MOVE.test(user) || bull) sources.push(['your message', user]);
    sources.push(['the Scene sheet', sheetPlace], ['the latest picture', picturePlace]);
    for (const r of replies) sources.push(['her reply', r]);
    sources.push(['the greeting', greeting]);
    for (const [from, text] of sources) {
        const p = placeIn(text);
        if (p && bull && ['the Scene sheet', 'the greeting'].includes(from) && p.facts.owner === 'yours' && yourWord(text, p.words)) return { ...p, facts: { ...p.facts, owner: 'his' }, from, known: true };
        if (p) return { ...p, from, known: true };
    }
    return { words: '', from: 'nothing', known: false, facts: F({ owner: 'unknown' }) };
}
/** The place's own words in a text come with "your" just before them (second person: the man the text speaks to) */
function yourWord(text, words) {
    const t = String(text ?? '').toLowerCase();
    const at = t.lastIndexOf(String(words ?? '').toLowerCase());
    return at >= 0 && /\byour\b/.test(t.slice(Math.max(0, at - 25), at + String(words).length + 5)) && !/\b(?:my|our|mine)\b/.test(t.slice(Math.max(0, at - 25), at));
}
/** Her own limits about places, from her Rules: no sex in your shared bed or home */
export function placeLimits(rules) {
    const r = String(rules ?? '');
    return {
        noSharedBed: /\b(?:not|never|no)\b[^.\n]{0,40}\b(?:our|their|your|\{\{user\}\}'s) bed\b|\bour bed (?:is|stays) ours\b|\bnot in (?:our|their) bed|\bnever the bed (?:she shares|you share)\b|\b(?:our|their|your) bed\b[^.\n]{0,30}\bstays? (?:ours|theirs|yours)\b/i.test(r),
        noHome: /\b(?:not|never|no)\b[^.\n]{0,30}\b(?:at home|in our (?:flat|home|apartment|place)|in their (?:flat|home|apartment))/i.test(r),
    };
}
/** What a deck item or a card option needs of the place, from its own words and its where field */
export function placeNeeds(it) {
    const text = typeof it === 'string' ? it : `${it?.text ?? ''} ${it?.with ?? ''}`;
    const needs = new Set(typeof it === 'object' ? (it?.where ?? []) : []);
    for (const [k, rx] of [['bed', /\bbed\b|\bduvet\b|\bsheets\b|\bpillow\b|\bmattress\b/i], ['sofa', /\bsofa\b|\bcouch\b/i], ['shower', /\bshower\b|\bbathroom\b|\bbath\b/i], ['carSeat', /\bcar\b|\bback ?seat\b/i], ['door', /\bdoor\b/i], ['wall', /\bwall\b/i], ['floor', /\bfloor\b|\brug\b/i]]) if (rx.test(text)) needs.add(k);
    if (/\b(?:undress\w*|naked|nude|bra|zip|strip\w*|clothes off|topless|condom|inside her|on top|from behind|her back|her stomach|her breasts|swallow\w*|her mouth on|his mouth on|her face|edge of)\b/i.test(text)) { needs.add('undress'); needs.add('private'); }
    if (/\b(?:loud|yell\w*|scream\w*|HARDER)\b/.test(text)) needs.add('loud');
    return [...needs];
}
/** Does an item fit where they are? Unknown: anything but furniture. Her place limits win. */
export function fitsPlace(it, place, limits = {}) {
    const needs = placeNeeds(it);
    if (!needs.length) return true;
    const f = place?.facts ?? F({});
    if (place?.known && (limits.noSharedBed && f.owner === 'yours' && f.bed)) return false;
    if (place?.known && limits.noHome && f.owner === 'yours') return false;
    return needs.every(n => (place?.known ? f[n] === true : !['bed', 'sofa', 'shower', 'carSeat', 'door', 'wall', 'floor'].includes(n)) && !(n === 'private' && f.moving));
}
/** A deck item's fits.place: the kind of place it needs, known (unknown fits none) */
export function placeIs(kind, place) {
    const f = place?.facts ?? {};
    if (!place?.known) return false;
    const is = { bed: f.bed, flat: f.private && !f.moving && !f.carSeat && f.owner !== 'hotel', hotel: f.owner === 'hotel', car: f.carSeat, 'small room': f.carSeat || f.shower, public: f.public, home: f.owner === 'yours' && !f.public };
    return is[kind] === true;
}

// ---------------------------------------------------------------------------------------------------- drawing
/**
 * Does a deck item's fits allow it now: the stage of the night (arriving, foreplay, during, after), the place, a first
 * meeting with this man only, a condom on. A missing context fits nothing that asks for it.
 */
export function fitsNow(item, ctx = {}) {
    const f = item?.fits ?? {};
    if (f.stage && !f.stage.includes(ctx.stage)) return false;
    if (f.place && !f.place.some(k => placeIs(k, ctx.place))) return false;
    if (f.first === true && ctx.first !== true) return false;
    if (f.condom === true && ctx.condom !== true) return false;
    return true;
}
/**
 * A weighted draw from a deck table. Left out: items that don't fit the moment (when, fits), were used too recently
 * (cooldown, in meetings of this chat), are unsafe, or name an act that isn't agreed or done (needs); items used in
 * the card's recent chats weigh a quarter. prefer (her block): her favourites, her aftermath and her curiosity weigh more; what she
 * avoids is left out while anything else fits.
 */
export function draw(items, { rng, ctx = {}, memory = {}, boost = {}, prefer = null }) {
    const used = memory.used ?? {};
    const meeting = memory.meeting ?? 0;
    const recent = new Set(memory.recent ?? []);
    const fits = (item) => {
        const w = item.when ?? {};
        if (UNSAFE.test(item.text ?? '') || UNSAFE.test(item.with ?? '')) return false;
        if (ctx.mode === 'with' && item.text && item.with === undefined && !w.mode) return false;
        for (const key of Object.keys(w)) if (!w[key].includes(ctx[key])) return false;
        if (item.needs?.some(n => !(ctx.allowed ?? []).includes(n))) return false;
        if (item.fits && !fitsNow(item, ctx)) return false;
        if (ctx.place && !fitsPlace(item, ctx.place, ctx.limits)) return false;
        if (ctx.kissOnly && !item.kissNight) return false;
        return true;
    };
    const cool = (item) => used[item.id] === undefined || meeting - used[item.id] >= (item.cooldown ?? 0);
    let pool;
    if (prefer) {
        const all = (items ?? []).filter(fits);
        const ok = all.filter(i => !prefer.avoid?.has(i.id));
        // what would go against her lead-in, her tone or what she needs afterwards gives way first; what she avoids last
        const best = ok.filter(i => !prefer.clash?.has(i.id));
        pool = best.filter(cool);
        if (!pool.length) pool = best;
        if (!pool.length) pool = ok.filter(cool);
        if (!pool.length) pool = ok;
        if (!pool.length) pool = all.filter(cool);
        if (!pool.length) pool = all;
    } else {
        pool = (items ?? []).filter(i => fits(i) && cool(i));
        if (!pool.length) pool = (items ?? []).filter(fits);
    }
    if (!pool.length) return null;
    const her = (i) => (prefer.fav?.has(i.id) ? HER_WEIGHT.fav : 1) * (prefer.after?.has(i.id) ? HER_WEIGHT.after : 1) * (prefer.curious && i.act && ledgerItemOf(i.act) === prefer.curious ? HER_WEIGHT.curious : 1);
    const weight = (i) => (i.weight ?? 1) * (recent.has(i.id) ? 0.25 : 1) * (i.tags ?? []).reduce((m, t) => m * (boost[t] ?? 1), 1) * (prefer ? her(i) : 1);
    const total = pool.reduce((s, i) => s + weight(i), 0);
    let r = rng() * total;
    for (const i of pool) {
        r -= weight(i);
        if (r < 0) return i;
    }
    return pool[pool.length - 1];
}
const item = (deck, table, id) => deck.tables[table]?.find(i => i.id === id) ?? null;

// ---------------------------------------------------------------------------------------------------- the ledger
export const LEDGER = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom', 'sex-bare', 'finish-inside', 'anal', 'toy', 'overnight', 'photos', 'second-man'];
/** Card and deck finishes that are bare, inside her, or name a toy (the plan's own texts, not the chat) */
export const BARE_RX = /\bbare\b|no condom|without (?:a )?condom|condom off|nothing between|raw\b/i;
export const INSIDE_RX = /\b(?:came|cum|comes|finish(?:ed|es)?) (?:deep )?inside (?:her|me)\b|\bcreampie|\bfilled (?:her|me)\b|\binside her\b/i;
export const TOY_RX = /\b(?:toy|vibrator|dildo|wand|plug)s?\b/i;
/** Card and deck finishes in her mouth or on her tongue (her mouth on him) */
export const MOUTH_RX = /\b(?:in|into|on) her (?:mouth|tongue)\b|\bswallow\w*|\bwith her mouth\b/i;
/**
 * Bare with this man under her own standing arrangement ("agreed-if": with a man who meets her condition): only when
 * the ledger says he has met it, which only you set (the 👁 editor, /ppstory ledger sex-bare met=<name>, or on a Bull
 * card your own answer when she asks you once).
 */
export function metCondition(L, who) {
    return Array.isArray(L?.['sex-bare']?.met) && L['sex-bare'].met.includes(who);
}
/**
 * The library's greetings are in story order. For each greeting index (0 is the first greeting): what is already done
 * with the other man before it (her history), and how far the first meeting of the chat may go.
 * 0, 1: before anything; the first meeting as rolled.
 * 2: they have kissed; the first meeting as rolled.
 * 3 (the fourth greeting): the night of their first time; they have kissed; the first meeting may go as far as the first
 *    time (not capped below it; every first on the way is still asked, and what you write still wins).
 * 4 and later: after their first time (kiss, hands, her mouth, sex with a condom done); the first meeting as rolled.
 */
export const GREETING_STAGES = [
    { done: [], firstNight: false }, { done: [], firstNight: false }, { done: ['kiss'], firstNight: false },
    { done: ['kiss'], firstNight: true, words: 'the night of their first time' },
];
const AFTER_FIRST = { done: ['kiss', 'hands', 'her-mouth', 'sex-condom'], firstNight: false, words: 'after their first time' };
export function greetingStage(card, index) {
    // >>> A per-greeting stage carried by the card itself would win here (card.facts.greetingStages[index], not defined yet).
    const own = card?.facts?.greetingStages?.[index];
    if (obj(own) && Array.isArray(own.done)) return { done: own.done.filter(k => LEDGER.includes(k)), firstNight: own.firstNight === true, words: typeof own.words === 'string' ? own.words : '' };
    if (!Number.isInteger(index) || index < 0) return GREETING_STAGES[0];
    return index >= GREETING_STAGES.length ? AFTER_FIRST : GREETING_STAGES[index];
}
/**
 * Her history: for each first, done with her boyfriend or not, done with another man or not, with whom first, and
 * whether the couple has agreed it for the other man (true, false, or null: she asks). Bare from the cards file (no:
 * never; ask: only as the cards file allows), else rolled once with the deck's weights.
 */
export function seedLedger(deck, card, { rng, greeting = -1 }) {
    const L = {};
    for (const k of LEDGER) {
        const p = deck.ledgerSeed?.bf?.[k] ?? 0;
        const bf = k === 'second-man' ? false : rng() < p;
        L[k] = { bf, other: false, firstWith: bf ? 'bf' : null, agreed: null, source: 'rolled', men: {} };
    }
    if (!L['sex-bare'].bf) L['finish-inside'].bf = false;
    // the history before the greeting the chat began with (see GREETING_STAGES)
    const otherDone = greetingStage(card, greeting).done;
    // (before: with the man of the greeting's story, his once he is the man of a meeting; until then only the weight)
    for (const k of otherDone) Object.assign(L[k], { other: true, firstWith: L[k].firstWith ?? 'other', source: 'greeting', before: true });
    const never = card.bare === 'no';
    // (a Bull card whose own rule is bare once her condition is met: past their first time, that time was without a condom)
    if (card.bull && card.bare === 'agreed-if' && otherDone.includes('sex-condom') && !otherDone.includes('sex-bare')) Object.assign(L['sex-bare'], { other: true, firstWith: L['sex-bare'].firstWith ?? 'other', source: 'greeting', before: true });
    Object.assign(L['sex-bare'], { agreed: never ? false : null, condition: card.bareCondition ?? '', met: [] });
    if (never || card.bareCondition) L['sex-bare'].source = 'rules';
    L['finish-inside'].agreed = never ? false : null;
    const r = String(card.rules ?? '');
    if (/no sleepovers?|home every night|comes? home every|never stays? the night/i.test(r)) Object.assign(L.overnight, { agreed: false, source: 'rules' });
    if (/photo|picture|selfie/i.test(r) && !/no (?:photos|pictures)/i.test(r)) Object.assign(L.photos, { agreed: true, source: 'rules' });
    return L;
}
/** The ledger item an act stands for (bare only when the plan has it asked and answered) */
export function ledgerItemOf(act, bare = false) {
    return { kiss: 'kiss', hands: 'hands', oral_she: 'her-mouth', oral_him: 'his-mouth', toy: 'toy', penetration: bare === true ? 'sex-bare' : 'sex-condom' }[act] ?? null;
}
/**
 * How big a step a first is: 4 the first time with another man at all, 3 something she has never done with anyone
 * (bare and him finishing inside are always at least 3), 2 a first with another man of something the couple already
 * does, 1 a small step. 0: not a first.
 */
export function weightOf(L, k) {
    const e = L[k];
    if (!e || e.other) return 0;
    const anyOtherSex = ['hands', 'her-mouth', 'his-mouth', 'sex-condom', 'sex-bare'].some(x => L[x]?.other);
    let w = e.bf ? 2 : 3;
    if (k === 'sex-bare' || k === 'finish-inside') w = Math.max(w, 3);
    if (k === 'kiss' && !L.kiss.other) w = Math.max(w, 3);
    if (['sex-condom', 'sex-bare'].includes(k) && !L['sex-condom'].other && !L['sex-bare'].other) w = 4;
    if (!anyOtherSex && ['hands', 'her-mouth', 'his-mouth'].includes(k)) w = Math.max(w, 3);
    if (['photos', 'toy'].includes(k) && e.bf) w = 1;
    return w;
}
/** Every ledger item a beat would cross, whether or not it is still a first */
export function crossesOf(beat, bare) {
    const tags = [beat.tag, beat.item?.act].filter(Boolean);
    const cand = [];
    if (beat.kind === 'bare') return ['sex-bare'];
    if (beat.kind === 'inside') return ['finish-inside'];
    if (['foreplay', 'her-mouth', 'his-mouth', 'act', 'position', 'redirect', 'twist'].includes(beat.kind)) cand.push('kiss');
    for (const a of tags) cand.push(ledgerItemOf(a, bare));
    if (beat.kind === 'finish' && bare && INSIDE_RX.test(beat.item?.text ?? '')) cand.push('finish-inside');
    // a finish of her card's that is in her mouth or on her tongue is her mouth on him too (asked before it, or kept plain)
    if (beat.kind === 'finish' && MOUTH_RX.test(beat.item?.text ?? '')) cand.push('her-mouth');
    if (beat.kind === 'later' && beat.item?.overnight) cand.push('overnight');
    if (['finish', 'foreplay', 'act', 'position'].includes(beat.kind) && TOY_RX.test(`${beat.item?.text ?? ''} ${beat.item?.with ?? ''}`)) cand.push('toy');
    return [...new Set(cand.filter(Boolean))];
}
/**
 * The name a man goes by in her history and in state.men: his name, "you" on a Bull card; a new man with no name is his
 * own man for each meeting ("new-3": the one of the third meeting), so nothing passes between two of them ("him": kept
 * from chats before this)
 */
export function manKey(man) {
    return obj(man) ? (man.key || man.name || 'him') : null;
}
/** Acts she checks again with a man she has already done them with, until there is a standing yes for him: from oral upward */
export const CHECK_AGAIN = ['her-mouth', 'his-mouth', 'sex-condom', 'sex-bare', 'finish-inside', 'anal', 'toy', 'overnight', 'second-man'];
/** Her history with one man for one act ({ done, standing: true, false or null, by, source, at, meeting }), or null */
/** A man's key that can be a property name of its own (never one of an object's built-in names) */
const goodKey = (key) => typeof key === 'string' && !!key && !/^(?:__proto__|constructor|prototype)$/.test(key);
export function withMan(L, k, key) {
    if (!goodKey(key) || !LEDGER.includes(k) || !obj(L?.[k]?.men) || !Object.hasOwn(L[k].men, key)) return null;
    const m = L[k].men[key];
    return obj(m) ? m : null;
}
function manEntry(L, k, key) {
    if (!goodKey(key) || !LEDGER.includes(k)) return { done: false, standing: null };
    const e = L[k];
    if (!obj(e.men)) e.men = {};
    if (!Object.hasOwn(e.men, key) || !obj(e.men[key])) e.men[key] = { done: false, standing: null };
    return e.men[key];
}
/**
 * What she did before this chat (its greeting's story) is the greeting's man's: given to him when he is the man of a
 * meeting (called only then). Until then, and for history no man can be named for, it only makes a first lighter.
 */
export function assignHistory(L, key, card = null) {
    const got = [];
    if (!goodKey(key)) return got;
    for (const k of LEDGER) {
        const e = L[k];
        if (!obj(e) || !e.before) continue;
        delete e.before;
        if (withMan(L, k, key)?.done) continue;
        Object.assign(manEntry(L, k, key), { done: true, source: 'greeting', wellMeetings: 1, meetings: 1 });
        got.push(k);
    }
    // (a Bull card whose own rule is bare once her condition is met: the greeting's man met it, as their history says)
    if (card?.bull && card.bare === 'agreed-if' && got.includes('sex-bare')) L['sex-bare'].met = [...new Set([...(Array.isArray(L['sex-bare'].met) ? L['sex-bare'].met : []), key])];
    return got;
}
/**
 * Settled with him: an act done with this man that needs no new question of its own: asked and answered yes with him
 * (asked 'yes'; a chat kept before this was recorded: it happened with him in a meeting after a yes that night), behind
 * them by the greeting's story, set by you, or fine from now on; never while your no to it with him stands (no). An act
 * that only happened (the writer ran ahead, a sloppy sheet, the reply that began a meeting) is not settled: she asks
 * before it happens again.
 */
export function settledWith(m) {
    if (!obj(m) || m.done !== true || obj(m.no)) return false;
    // ('told': a Bull card, done as her own call and told to her boyfriend after, and he took it well)
    if (m.standing === true || m.asked === 'yes' || m.asked === 'told' || m.source === 'greeting' || m.source === 'you') return true;
    if (m.asked !== undefined) return false;
    // a record from before this was kept: from a sheet only when it happened in a meeting after a yes that night
    return m.source !== 'sheet' || (m.yesMeetings ?? 0) > 0;
}
/** How big a step an act is with this man: 0 when settled with him; as weightOf when never with another man; lighter after another man (never below a first for bare and finishing inside that only happened) */
export function weightFor(L, k, key) {
    const e = L[k];
    const m = withMan(L, k, key);
    if (!e || settledWith(m)) return 0;
    if (!e.other) return weightOf(L, k);
    if (m?.done && ['sex-bare', 'finish-inside'].includes(k)) return 3;
    return ['sex-bare', 'finish-inside', 'anal', 'second-man'].includes(k) ? 2 : 1;
}
/**
 * Before an act with this man: 'first' (not settled with him: never done with him, done only without his answer, or your
 * no to it with him stands from an earlier night: she asks, whatever else is set; a new man starts fresh), 'again' (settled
 * with him, from oral upward, no standing yes for him: she checks again, lightly), 'closed' (a no that stands: her card's
 * own no to bare, her own decision, yours, or your no to it tonight), or null (nothing to ask: tonight's yes, a standing
 * yes for him, your own setting, her arrangement with a man who met her condition, or a kiss or hands settled with him).
 * Your setting for him wins over everything but a first: a standing yes never skips one.
 */
export function askNeed(arc, k, key, { card = null } = {}) {
    const L = arc?.ledger ?? {};
    const e = L[k];
    if (!obj(e)) return null;
    if (['sex-bare', 'finish-inside'].includes(k) && card?.bare === 'no') return 'closed';
    const m = withMan(L, k, key);
    if (m?.by === 'you' && m.standing === false) return 'closed';
    if (m?.by !== 'you' && (e.agreed === false || m?.standing === false)) return 'closed';
    // your no to it tonight (to her question, or your short no): not again tonight
    if (obj(arc?.no) && arc.no[k] === true) return 'closed';
    if (arc.yes?.[k] === 'yes') return null;
    if (!m?.done || !settledWith(m)) return 'first';
    if (m.standing === true || e.agreed === true) return null;
    if (k === 'sex-bare' && card?.bare === 'agreed-if' && metCondition(L, key)) return null;
    return CHECK_AGAIN.includes(k) ? 'again' : null;
}
/**
 * Your no (or not yet) to an act with this man (to her question, read from the form, or your short no at it): kept for
 * him (no) until her next question about it gets a clear yes, and closed for the rest of tonight (arc.no). An act that was
 * settled with him is no longer: she asks again before it.
 */
export function noteRefusal(arc, k, key, { is = 'no', at = null, meeting = null, by = null } = {}) {
    if (!LEDGER.includes(k) || !obj(arc?.ledger?.[k])) return;
    arc.no = { ...(obj(arc.no) ? arc.no : {}), [k]: true };
    if (!goodKey(key)) return;
    // (by: whose no, kept on a Bull card's meetings planned with its leeway: 'bf' her boyfriend's, 'you' yours)
    const m = manEntry(arc.ledger, k, key);
    const no = { is: is === 'notyet' ? 'notyet' : 'no', at: Number.isInteger(at) ? at : null, meeting: Number.isInteger(meeting) ? meeting : null, ...(by ? { by } : {}) };
    // (his no never takes the place of yours: it waits behind it, and counts once yours is lifted by your own yes)
    if (by === 'bf' && m.no?.by === 'you') m.hisNo = no;
    else m.no = no;
}
/** Her question about an act with this man answered yes (tonight, on a condition, or from now on): your earlier no to it is lifted, and once it is done with him it is settled */
function noteYes(L, k, key) {
    const m = withMan(L, k, key);
    if (!m) return;
    // (a Bull card: your own no is lifted only by your own yes, never by his)
    if (m.no?.by !== 'you') delete m.no;
    if (m.done && !obj(m.no)) m.asked = 'yes';
}
/** What a beat needs asked with this man: { k, need } for each act it crosses that needs anything, in order (kiss first) */
export function needsOf(beat, arc, bare, key, opts = {}) {
    return crossesOf(beat, bare).map(k => ({ k, need: askNeed(arc, k, key, opts) })).filter(x => x.need);
}
/** Every first with this man a beat would cross, in order (kiss before the rest) */
export function firstsOf(beat, L, bare, key = null) {
    return needsOf(beat, { ledger: L, yes: {} }, bare, key).filter(x => x.need === 'first').map(x => x.k);
}
/** Kept name: the first first with this man a beat would cross */
export function firstOf(beat, L, bare, key = null) {
    return firstsOf(beat, L, bare, key)[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------- the other man
/**
 * Four independent pieces, set once per man per chat: who he is, what she is drawn to, how he compares with her
 * boyfriend for her (per aspect), and how much she likes him. On a Bull card he is you: nothing of yours is rolled.
 * her (the block's values): after all of that, what draws her and her liking lean toward what she likes (herOnMan).
 */
export function rollMan(deck, { rng, bull = false, name = '', cardLooks = '', memory = {}, herAge = 0, her = null }) {
    const man = rollManBase(deck, { rng, bull, name, cardLooks, memory, herAge });
    if (!herValuesOk(her) || (!her.likes.length && !herClashes(deck, 'herLead', her.lead, 'drawnTo', man.drawnTo))) return man;
    return herOnMan(deck, man, her, seededRandom(Math.floor(rng() * 4294967296)), { bull, memory, ctx: { mode: bull ? 'with' : 'away', herAge: herAge >= 30 ? 'thirty plus' : 'under thirty' } });
}
function rollManBase(deck, { rng, bull = false, name = '', cardLooks = '', memory = {}, herAge = 0 }) {
    const ctx = { mode: bull ? 'with' : 'away', herAge: herAge >= 30 ? 'thirty plus' : 'under thirty' };
    const d = (table) => draw(deck.tables[table], { rng, memory, ctx });
    // (an item only for her block, herOnly, is never drawn blind: a man rolled without it comes out as he always did)
    const drawnTo = draw(deck.tables.drawnTo.filter(i => !i.herOnly), { rng, memory, ctx });
    const compare = d('compare');
    const liking = d('liking');
    const aspects = deck.aspects ?? ['in bed', 'as company'];
    const aspectA = pick(aspects, rng);
    const aspectB = pick(aspects.filter(a => a !== aspectA), rng);
    const base = { name: bull ? 'you' : name, drawnTo: drawnTo?.id ?? null, compare: compare?.id ?? null, aspectA, aspectB, liking: liking?.id ?? null, meetings: 0 };
    if (bull) return { ...base, persona: true, fromCard: false, body: null, cock: null, personality: null, bedStyle: null, stamina: null, skill: null, flaw: null, fit: null };
    const fromCard = /\b(?:slim|lean|lanky|wiry|slight|skinny|muscular|broad|built|stocky|heavy|soft|belly|tall|short|older|grey|plain)\b/i.test(cardLooks);
    const man = { ...base, persona: false, fromCard, body: fromCard ? `as his looks say: ${cardLooks.slice(0, 120)}` : d('body')?.id ?? null,
        cock: d('cock')?.id ?? null, personality: d('personality')?.id ?? null, bedStyle: d('bedStyle')?.id ?? null, stamina: d('stamina')?.id ?? null, skill: d('skill')?.id ?? null,
        flaw: rng() < 0.6 ? d('flaw')?.id ?? null : null };
    const his = ['body', 'personality', 'bedStyle', 'stamina', 'skill'].flatMap(k => item(deck, k, man[k])?.tags ?? []);
    man.fit = (drawnTo?.tags ?? []).some(x => his.includes(x)) ? (man.flaw ? 'partly' : 'yes') : (rng() < 0.5 ? 'partly' : 'no');
    return man;
}
export function manBoost(deck, man) {
    const boost = {};
    for (const k of ['body', 'cock', 'personality', 'bedStyle', 'stamina', 'skill', 'flaw', 'drawnTo']) {
        for (const [tag, f] of Object.entries(item(deck, k, man?.[k])?.boost ?? {})) boost[tag] = (boost[tag] ?? 1) * f;
    }
    return boost;
}

// ---------------------------------------------------------------------------------------------------- her own preferences
/**
 * Her block: what she likes, per chat, as slots of the deck's her tables. Each slot keeps where it came from: rolled (the
 * chat's seed), her card (a fixed form a model filled, checked strictly) or you (the panel). Kept with the chat's rolls,
 * outside the replay; each meeting keeps a copy as it was when the meeting was first planned, so nothing already planned
 * or played changes when the block does, and a chat from before the block replays as it did.
 */
export const HER_TRAITS = [
    { key: 'likes', table: 'herLikes', slots: ['like1', 'like2'], words: 'What she likes in a man' },
    { key: 'leadIn', table: 'herLeadIn', slots: ['leadIn'], words: 'How much lead-in she needs' },
    { key: 'lead', table: 'herLead', slots: ['lead'], words: 'Who leads' },
    { key: 'tone', table: 'herTone', slots: ['tone'], words: 'How she likes it' },
    { key: 'favourites', table: 'herFavourite', slots: ['fav1', 'fav2', 'fav3'], words: 'Her favourites' },
    { key: 'notForHer', table: 'herFavourite', slots: ['favNot'], words: "What she isn't keen on", avoid: true },
    { key: 'positions', table: 'herPosition', slots: ['pos1', 'pos2'], words: 'Her favourite positions' },
    { key: 'avoidsPosition', table: 'herPosition', slots: ['posNot'], words: 'The position she avoids', avoid: true },
    { key: 'finish', table: 'herFinish', slots: ['finish'], words: 'How she likes it to end' },
    { key: 'voice', table: 'herVoice', slots: ['voice'], words: 'How she sounds' },
    { key: 'afterwards', table: 'herAfter', slots: ['after'], words: 'What she needs afterwards' },
    { key: 'curious', table: 'herCurious', slots: ['curious'], words: 'What she is curious to try' },
];
export const HER_TABLES = ['herLikes', 'herLeadIn', 'herLead', 'herTone', 'herFavourite', 'herPosition', 'herFinish', 'herVoice', 'herAfter', 'herCurious'];
export const HER_SLOTS = HER_TRAITS.flatMap(t => t.slots);
/** How much likelier a favourite, her aftermath, and the act she is curious about (while untried) are in a rolled plan */
export const HER_WEIGHT = { fav: 2.5, after: 2, curious: 1.6 };
const HER_FROM = ['rolled', 'card', 'you'];
const traitOf = (slot) => HER_TRAITS.find(t => t.slots.includes(slot)) ?? null;
/** Slots whose values must differ: her two likes; her favourites and what she does not care for; the positions */
const familyOf = (slot) => HER_TRAITS.filter(t => t.table === traitOf(slot)?.table).flatMap(t => t.slots);
function wpick(items, rng, w) {
    const total = items.reduce((s, i) => s + w(i), 0);
    if (!(total > 0)) return null;
    let r = rng() * total;
    for (const i of items) {
        r -= w(i);
        if (r < 0) return i;
    }
    return items[items.length - 1];
}
/**
 * The choices for one slot. With base (her history as the chat began), what may be rolled: a favourite only of something
 * she has done, curious only about something she has done with nobody. You and her card may choose any.
 */
export function herOptions(deck, slot, { base = null } = {}) {
    const t = traitOf(slot);
    if (!t) return [];
    let items = (deck?.tables?.[t.table] ?? []).filter(i => obj(i) && typeof i.id === 'string');
    if (t.avoid) items = items.filter(i => i.avoid === true);
    if (t.table === 'herFavourite' || t.table === 'herPosition') items = items.filter(i => item(deck, i.table, i.id));
    if (t.table === 'herCurious') items = items.filter(i => i.id === 'nothing' || LEDGER.includes(i.id));
    if (obj(base)) {
        const did = (k) => !!(base[k]?.bf || base[k]?.other);
        if (t.table === 'herFavourite' && !t.avoid) items = items.filter(i => { const k = ledgerItemOf(item(deck, i.table, i.id)?.act); return !k || did(k); });
        if (t.table === 'herCurious') items = items.filter(i => i.id === 'nothing' || !did(i.id));
    }
    return items;
}
/** The block as plain values (what a meeting keeps): ids, or null where nothing is set */
export function herValues(her) {
    const v = (s) => (obj(her?.slots?.[s]) && typeof her.slots[s].v === 'string' ? her.slots[s].v : null);
    return { likes: [v('like1'), v('like2')].filter(Boolean), leadIn: v('leadIn'), lead: v('lead'), tone: v('tone'), fav: [v('fav1'), v('fav2'), v('fav3')].filter(Boolean),
        favNot: v('favNot'), pos: [v('pos1'), v('pos2')].filter(Boolean), posNot: v('posNot'), finish: v('finish'), voice: v('voice'), after: v('after'), curious: v('curious') };
}
/** Is a meeting's copy of her block of the right shape: three lists of text, the rest text or null */
export function herValuesOk(v) {
    if (!obj(v)) return false;
    const list = (x) => Array.isArray(x) && x.length <= 3 && x.every(y => typeof y === 'string');
    const one = (x) => x === null || typeof x === 'string';
    return list(v.likes) && list(v.fav) && list(v.pos) && ['leadIn', 'lead', 'tone', 'favNot', 'posNot', 'finish', 'voice', 'after', 'curious'].every(k => one(v[k]));
}
/** Her lead-in, lead and tone as tag weights for a night's draws */
export function herBoost(deck, her) {
    const boost = {};
    for (const [t, id] of [['herLeadIn', her?.leadIn], ['herLead', her?.lead], ['herTone', her?.tone]]) {
        for (const [tag, f] of Object.entries(item(deck, t, id)?.boost ?? {})) if (typeof f === 'number' && f > 0) boost[tag] = (boost[tag] ?? 1) * f;
    }
    return boost;
}
/** What her block does to a draw: favourites likelier, what she avoids left out, her aftermath likelier, her curiosity a little likelier while she has done it with nobody */
function herPrefer(deck, her, L = {}) {
    const k = her.curious && her.curious !== 'nothing' && !(L?.[her.curious]?.bf || L?.[her.curious]?.other) ? her.curious : null;
    const fav = new Set([...(her.fav ?? []), ...(her.pos ?? [])]);
    // what goes against her lead-in (a hungry mood), her tone (a slow position) or what she needs afterwards: left out of a
    // night planned with her block (a favourite of hers stays in: then the note leaves out the line it goes against)
    const clash = new Set();
    for (const [t, id, kinds] of [['herLeadIn', her.leadIn, ['mood']], ['herTone', her.tone, ['position', 'act']], ['herAfter', her.after, ['aftermath']]]) {
        const c = item(deck, t, id)?.clash;
        for (const kind of kinds) for (const x of (Array.isArray(c?.[kind]) ? c[kind] : [])) if (typeof x === 'string' && !fav.has(x)) clash.add(x);
    }
    return { fav, avoid: new Set([her.favNot, her.posNot].filter(Boolean)), clash, after: new Set(item(deck, 'herAfter', her.after)?.aftermath ?? []), curious: k };
}
/** Her history as the chat began (what she has done decides what may be rolled as a favourite or a curiosity) */
function herBase(deck, card, seed, greeting) {
    try {
        return seedLedger(deck, card, { rng: seededRandom(hash32(`${seed >>> 0}|ledger`)), greeting: Number.isInteger(greeting) ? greeting : -1 });
    } catch {
        return null;
    }
}
/** Rolls the given slots, the others kept: in slot order (her lead and tone before her favourites, which lean their way) */
function rollSlots(deck, her, slots, rng, base) {
    const order = HER_SLOTS.filter(s => slots.includes(s));
    for (const s of order) her.slots[s] = { v: null, from: 'rolled' };
    for (const s of order) {
        const t = traitOf(s);
        const taken = new Set(familyOf(s).filter(x => x !== s).map(x => her.slots[x]?.v).filter(Boolean));
        const lean = herBoost(deck, herValues(her));
        const w = (i) => (i.weight ?? 1) * (!t.avoid && (t.table === 'herFavourite' || t.table === 'herPosition') ? (item(deck, i.table, i.id)?.tags ?? []).reduce((m, g) => m * (lean[g] ?? 1), 1) : 1);
        her.slots[s] = { v: wpick(herOptions(deck, s, { base }).filter(i => !taken.has(i.id)), rng, w)?.id ?? null, from: 'rolled' };
    }
}
/** A chat's block, rolled from its seed */
export function rollHer(deck, card, { seed, greeting = -1, rerolls = 0 } = {}) {
    const her = { v: 1, rerolls, slots: {}, used: {}, card: { status: 'none' } };
    rollSlots(deck, her, HER_SLOTS, seededRandom(hash32(`${seed >>> 0}|her|${rerolls}`)), herBase(deck, card, seed, greeting));
    return her;
}
/** Is a kept block sound: every slot there, values text or null, sources known. Anything else and it is made again */
export function validHer(h) {
    if (!obj(h) || h.v !== 1 || !obj(h.slots) || !obj(h.used) || !obj(h.card) || !Number.isInteger(h.rerolls)) return false;
    if (BAD_KEYS.test(JSON.stringify(h))) return false;
    if (!Object.keys(h.slots).every(s => HER_SLOTS.includes(s)) || !Object.values(h.used).every(x => typeof x === 'boolean')) return false;
    const good = (x) => obj(x) && (x.v === null || typeof x.v === 'string') && HER_FROM.includes(x.from);
    return HER_SLOTS.every(s => good(h.slots[s]) && (h.slots[s].prev === undefined || good(h.slots[s].prev)));
}
/**
 * The chat's block: made when missing or broken (a chat from before the block: on its first load; no meeting already
 * planned uses it). A value the deck no longer has is rolled again. null when the chat keeps no rolls or the deck has no her tables.
 */
export function ensureHer(deck, card, state) {
    if (!obj(state?.rolls) || !HER_TABLES.every(t => Array.isArray(deck?.tables?.[t]))) return null;
    if (!validHer(state.rolls.her)) state.rolls.her = rollHer(deck, card, { seed: state.seed, greeting: state.greeting });
    const her = state.rolls.her;
    const bad = HER_SLOTS.filter(s => her.slots[s].v !== null && !herOptions(deck, s).some(i => i.id === her.slots[s].v));
    if (bad.length) rollSlots(deck, her, bad, seededRandom(hash32(`${state.seed}|her|${her.rerolls}|fix`)), herBase(deck, card, state.seed, state.greeting));
    return her;
}
function markHer(her, slots) {
    for (const s of slots) her.used[s] = true;
}
/** The families whose values must differ, as the form's check wants: her two likes; her favourites and what she does not care for; her positions and the one she avoids */
const HER_FAMILIES = [...new Set(HER_TRAITS.map(t => t.table))].map(tb => HER_TRAITS.filter(t => t.table === tb).flatMap(t => t.slots)).filter(f => f.length > 1);
/**
 * After every change (a tap, Undo, Reroll her, her card's form): each value once in its family. Of two slots with the
 * same value, the one that ranks lower is rolled again (rolled, then her card, then yours: your value always stays); of
 * two that rank the same, the one just brought back (changed), else the later one. Rolled again means marked rolled.
 */
function settleHer(deck, card, state, her, also = [], changed = []) {
    const again = [...also];
    const rank = (s) => HER_FROM.indexOf(her.slots[s].from);
    for (const fam of HER_FAMILIES) {
        for (let i = 0; i < fam.length; i++) {
            for (let j = i + 1; j < fam.length; j++) {
                const a = fam[i]; const b = fam[j];
                if (again.includes(a) || again.includes(b) || !her.slots[a].v || her.slots[a].v !== her.slots[b].v) continue;
                again.push(rank(a) !== rank(b) ? (rank(a) < rank(b) ? a : b) : (changed.includes(a) && !changed.includes(b) ? a : b));
            }
        }
    }
    if (again.length) rollSlots(deck, her, again, seededRandom(hash32(`${state.seed}|her|settle|${her.rerolls}|${again.join(',')}`)), herBase(deck, card, state.seed, state.greeting));
    for (const s of again) her.used[s] = false;
    return again;
}
/** "Reroll her": only the rolled values (yours and her card's stay) */
export function rerollHer(deck, card, state) {
    const her = ensureHer(deck, card, state);
    if (!her) return [];
    her.rerolls++;
    const slots = HER_SLOTS.filter(s => her.slots[s].from === 'rolled');
    rollSlots(deck, her, slots, seededRandom(hash32(`${state.seed}|her|${her.rerolls}`)), herBase(deck, card, state.seed, state.greeting));
    for (const s of slots) her.used[s] = false;
    settleHer(deck, card, state, her);
    return slots;
}
/** Your tap on one value: the next choice that doesn't repeat another in its family; kept as yours (undo brings back what was there) */
export function cycleHer(deck, card, state, slot) {
    const her = ensureHer(deck, card, state);
    if (!her || !HER_SLOTS.includes(slot)) return null;
    const opts = herOptions(deck, slot);
    const cur = her.slots[slot];
    const taken = new Set(familyOf(slot).filter(x => x !== slot).map(x => her.slots[x].v).filter(Boolean));
    const at = opts.findIndex(i => i.id === cur.v);
    let next = null;
    for (let k = 1; k <= opts.length && next === null; k++) {
        const o = opts[(at + k + opts.length) % opts.length];
        if (o && !taken.has(o.id) && o.id !== cur.v) next = o.id;
    }
    if (next === null) return null;
    her.slots[slot] = cur.from === 'you' ? { ...cur, v: next } : { v: next, from: 'you', prev: { v: cur.v, from: cur.from } };
    settleHer(deck, card, state, her, [], [slot]);
    return next;
}
/** Undo your values of one trait: what was there before comes back (a rolled value that now clashes is rolled again) */
export function undoHer(deck, card, state, key) {
    const her = ensureHer(deck, card, state);
    const t = HER_TRAITS.find(x => x.key === key);
    if (!her || !t) return false;
    const back = [];
    for (const s of t.slots) {
        const x = her.slots[s];
        if (x.from === 'you' && obj(x.prev)) {
            her.slots[s] = { v: x.prev.v, from: x.prev.from };
            back.push(s);
        }
    }
    // what comes back and clashes with a value of yours gives way: yours stays, the other is rolled again
    if (back.length) settleHer(deck, card, state, her, [], back);
    return back.length > 0;
}
/**
 * Her card's form, taken in: a value from the card replaces a rolled one only where that slot has not been used in a plan
 * or a note yet (force, when you asked to read her card again: any rolled one), and never one of yours. What the card says
 * is kept either way, for the panel. Returns the slots that changed.
 */
export function applyHerForm(deck, card, state, said, { force = false, at = 0 } = {}) {
    const her = ensureHer(deck, card, state);
    if (!her || !obj(said)) return [];
    const before = JSON.stringify(her.slots);
    const kept = (s) => her.slots[s].from === 'you' || (her.slots[s].from === 'rolled' && her.used[s] === true && !force);
    const again = [];
    const changed = new Set();
    for (const t of HER_TRAITS) {
        const held = new Set(familyOf(t.slots[0]).filter(kept).map(s => her.slots[s].v));
        const vals = t.slots.map(s => said[s]).filter(x => typeof x === 'string' && herOptions(deck, t.slots[0]).some(i => i.id === x) && !held.has(x));
        for (const s of t.slots.filter(x => !kept(x))) {
            const c = vals.shift();
            if (c !== undefined) {
                if (her.slots[s].v !== c || her.slots[s].from !== 'card') changed.add(s);
                her.slots[s] = { v: c, from: 'card' };
                her.used[s] = false;
            } else if (her.slots[s].from === 'card') again.push(s);
        }
    }
    settleHer(deck, card, state, her, again);
    her.card = { status: 'done', at: Number(at) || 0, said: Object.fromEntries(HER_SLOTS.map(s => [s, typeof said[s] === 'string' ? said[s] : null])) };
    const after = her.slots;
    const old = JSON.parse(before);
    return HER_SLOTS.filter(s => changed.has(s) || JSON.stringify(old[s]) !== JSON.stringify(after[s]));
}
/** The longest form answer that is read at all, in characters (the request allows 4000 tokens: a model that always thinks first needs the room) */
export const HER_FORM_MAX = 8000;
/** The form's request: her card (and the chat's Kinks and desire sheet, as text), every trait with its listed choices */
export function herFormRequest(deck, { name = 'her', card = '', kinks = '' } = {}) {
    const lines = HER_TRAITS.map((t) => {
        const opts = herOptions(deck, t.slots[0]).filter(i => i.id !== 'nothing');
        const how = t.slots.length > 1 ? `a list of up to ${t.slots.length} different ids from these, [] when it does not say` : 'one id from these, or "none" when it does not say';
        return `"${t.key}", ${t.words.toLowerCase()}: ${how}\n${opts.map(i => `  ${i.id} = ${i.label}`).join('\n')}`;
    });
    const systemPrompt = 'You fill in a fixed form about one adult character in an adult roleplay, from what her character card says. Your entire reply is one JSON object: no story, no commentary, no reasoning.';
    const prompt = [
        `Character card: ${name}\n${String(card).trim()}`,
        kinks ? `Her Kinks and desire sheet in this chat:\n${String(kinks).trim()}` : '',
        `The form. For each key, pick only what the card${kinks ? ' or the sheet' : ''} states or plainly shows about ${name}. Do not guess: where it does not say, write "none", or [] for a list.`,
        lines.join('\n\n'),
        `"notForHer" may not repeat one of "favourites", and "avoidsPosition" may not repeat one of "positions". Use only the ids listed. Reply with exactly these ${HER_TRAITS.length} keys and nothing else: ${HER_TRAITS.map(t => t.key).join(', ')}. Start with { and end with }.`,
    ].filter(Boolean).join('\n\n');
    return { systemPrompt, prompt, maxTokens: 4000 };
}
/**
 * Her card's form as the model returned it, checked strictly: one JSON object and nothing else (a code fence around it is
 * allowed), exactly the form's keys, every value one of its listed choices ("none" or [] where the card does not say).
 * Anything else is refused whole: { error, detail }. Accepted: { said } per slot (null: the card does not say).
 */
export function readHerForm(deck, reply) {
    const no = (detail) => ({ error: 'the answer did not follow the form', detail });
    // capped first (a full answer is under two thousand characters; the think-stripping below is slow on a long unclosed one)
    let text = String(reply ?? '').slice(0, HER_FORM_MAX).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const fence = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n?```$/i.exec(text);
    if (fence) text = fence[1].trim();
    if (!text) return { error: 'no answer came', detail: 'empty' };
    if (!text.startsWith('{') || !text.endsWith('}')) return no('not one JSON object');
    if (BAD_KEYS.test(text)) return no('a forbidden key');
    let v = null;
    try {
        v = JSON.parse(text);
    } catch {
        return no('not valid JSON');
    }
    if (!obj(v)) return no('not an object');
    const want = HER_TRAITS.map(t => t.key);
    if (Object.keys(v).some(k => !want.includes(k))) return no('a field the form does not have');
    if (want.some(k => !Object.prototype.hasOwnProperty.call(v, k))) return no('part of the form left out');
    const said = {};
    for (const t of HER_TRAITS) {
        const ids = new Set(herOptions(deck, t.slots[0]).filter(i => i.id !== 'nothing').map(i => i.id));
        const x = v[t.key];
        if (t.slots.length > 1) {
            if (!Array.isArray(x) || x.length > t.slots.length || !x.every(y => typeof y === 'string' && ids.has(y)) || new Set(x).size !== x.length) return no(`${t.key}: not a list of its choices`);
            t.slots.forEach((s, i) => { said[s] = x[i] ?? null; });
        } else {
            if (typeof x !== 'string' || !(x === 'none' || ids.has(x))) return no(`${t.key}: not one of its choices`);
            said[t.slots[0]] = x === 'none' ? null : x;
        }
    }
    if (said.favNot && [said.fav1, said.fav2, said.fav3].includes(said.favNot)) return no('notForHer repeats a favourite');
    if (said.posNot && [said.pos1, said.pos2].includes(said.posNot)) return no('avoidsPosition repeats a position');
    return { said };
}
/**
 * A man rolled with her block. A like of hers matches when one of his rolled traits is in its match and none in its unless
 * (a man who finishes early sometimes is no man who lasts). What draws her leans toward his traits that match what she
 * likes, and never goes against who she likes to lead (drawn again when it would). An item only for her block (herOnly:
 * how long he lasts) only where she likes it and he has it, never on a Bull card (nothing of you is rolled or stated), and
 * kept apart as drawnLater: she can only know it from bed, so it is said only once she has been with him (drawnNow).
 * Two matches may lift her liking one step, at even odds; one match does not.
 */
function herOnMan(deck, man, her, rng, { bull, memory, ctx }) {
    const likes = (her.likes ?? []).map(id => item(deck, 'herLikes', id)).filter(Boolean);
    const has = (spec) => Object.entries(obj(spec) ? spec : {}).some(([k, ids]) => Array.isArray(ids) && ids.includes(man[k]));
    const matched = bull ? [] : likes.filter(l => has(l.match) && !has(l.unless));
    const out = { ...man, herMatch: matched.map(l => l.id) };
    // on a Bull card you are the man and nothing of you is rolled: her likes only lean what draws her to you
    const toward = new Set((bull ? likes : matched).flatMap(l => (Array.isArray(l.drawnTo) ? l.drawnTo : [])));
    const later = new Set(bull ? [] : matched.flatMap(l => (Array.isArray(l.drawnTo) ? l.drawnTo : [])).filter(id => item(deck, 'drawnTo', id)?.herOnly === true));
    const clash = (i) => herClashes(deck, 'herLead', her.lead, 'drawnTo', i.id);
    if (toward.size || clash({ id: man.drawnTo })) {
        const pool = deck.tables.drawnTo.filter(i => (!i.herOnly || later.has(i.id)) && !clash(i)).map(i => (toward.has(i.id) ? { ...i, weight: (i.weight ?? 1) * 4 } : i));
        let d = draw(pool, { rng, memory, ctx });
        if (d?.herOnly) {
            out.drawnLater = d.id;
            d = draw(pool.filter(i => !i.herOnly), { rng, memory, ctx });
        }
        if (d) {
            out.drawnTo = d.id;
            if (!bull) {
                const his = ['body', 'personality', 'bedStyle', 'stamina', 'skill'].flatMap(k => item(deck, k, man[k])?.tags ?? []);
                out.fit = (d.tags ?? []).some(x => his.includes(x)) ? (man.flaw ? 'partly' : 'yes') : (rng() < 0.5 ? 'partly' : 'no');
            }
        }
    }
    if (matched.length >= 2 && rng() < 1 / 2) {
        const levels = deck.tables.liking.map(i => i.id);
        const at = levels.indexOf(out.liking);
        if (at >= 0 && at < levels.length - 1) out.liking = levels[at + 1];
    }
    return out;
}

/** Does her value of one her table (lead-in, lead, tone) clash with this item of another table (its deck clash list) */
export function herClashes(deck, table, id, kind, other) {
    const c = item(deck, table, id)?.clash?.[kind];
    return Array.isArray(c) && typeof other === 'string' && c.includes(other);
}
/** What draws her to him as the note and the panel say it now: what she can only know from bed (drawnLater) once she has been with him */
export function drawnNow(man, L) {
    const key = manKey(man);
    const been = ['sex-condom', 'sex-bare'].some(k => withMan(L ?? {}, k, key)?.done === true);
    return typeof man?.drawnLater === 'string' && been ? man.drawnLater : man?.drawnTo ?? null;
}

// ---------------------------------------------------------------------------------------------------- the plan
export function howFarOf(option) {
    const o = String(option).toLowerCase();
    if (/all the way|more than one round|further than she planned|inside her/.test(o)) return 'all';
    if (/goes down on her|his mouth on her|his mouth tonight/.test(o)) return 'his-mouth';
    if (/her mouth|hands or|only hands|hands only/.test(o) && !/kissing and hands/.test(o)) return 'mouth';
    if (/kiss|a drink|wanting more|works for the rest/.test(o)) return 'kiss';
    return 'all';
}
/** What is agreed, yes tonight or settled with this man (twists that name an act need it): never what only happened, nor what you said no to */
function allowedActs(arc, plan, key = null) {
    const L = arc.ledger;
    const ok = (k) => { const m = withMan(L, k, key); return !(obj(arc.no) && arc.no[k] === true) && (settledWith(m) || m?.standing === true || (L[k]?.agreed === true && !obj(m?.no)) || arc.yes?.[k] === 'yes'); };
    return [ok('his-mouth') && 'his-mouth', ok('her-mouth') && 'her-mouth', ok('hands') && 'hands', plan?.how === 'all' && !plan?.bare && 'condom'].filter(Boolean);
}
/** The stage of the night just after a beat of this kind (where a twist or a redirect lands) */
const STAGE_AFTER = { arrive: 'arriving', foreplay: 'foreplay', 'her-mouth': 'foreplay', 'his-mouth': 'foreplay', bare: 'foreplay', act: 'during', position: 'during', inside: 'during', finish: 'after' };
/** May bare come up on its own in a plan? Only on a card where she asks with no condition of her own, and rarely */
export function bareMayRoll(card) {
    return card.bare === 'ask' && !card.bareCondition;
}
// ---------------------------------------------------------------------------------------------------- a Bull card's leeway
// (meetings planned since deck version 6; a meeting planned before keeps its stored plan and the rules it was planned with)
/** The steps she mostly decides herself on a Bull card and tells her boyfriend after: up to sex with a condom, and the lighter extras */
export const LEEWAY_ACTS = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom', 'toy', 'overnight', 'photos'];
/** Without a condom, and you finishing inside her: her own call only rarely, one decision a night for both */
export const BARE_PAIR = ['sex-bare', 'finish-inside'];
/** Does this deck carry the leeway (a Bull card's meetings are planned with it)? */
export const leewayOn = (deck) => obj(deck?.bullLeeway) && ['bullPace', 'bullAnswer', 'bfReaction'].every(t => Array.isArray(deck?.tables?.[t]) && deck.tables[t].length > 0);
/** One of the deck's leeway shares (bullLeeway), within 0 and 1 */
const LEE = (deck, k, d) => { const x = Number(deck?.bullLeeway?.[k]); return Number.isFinite(x) && x >= 0 && x <= 1 ? x : d; };
/**
 * One step of a leeway night (a: the asking beat makeAsk rolled for it): 'own' (she decides herself and tells her boyfriend
 * after), 'behind' (behind a no of his from an earlier night, as rolled when he said it), 'bare' (going without a condom or you
 * finishing inside her, not cleared with him: rarely), 'again' (an act done with you before: no check tonight), or null (she
 * asks him first, as before). Never past her own decision (with him first, it stays theirs), your no, her own rule or her
 * own condition; a step he wants asked first is asked; anal and a second man are always asked.
 */
function leewayHow(deck, card, plan, L, f, key, a, rng) {
    if (['bf-first', 'stays-ours'].includes(a?.who)) return null;
    // your own no stands (only your own yes lifts it): going without is not planned at all tonight; anything else, she asks you
    if (BARE_PAIR.some(x => withMan(L, x, key)?.no?.by === 'you') && BARE_PAIR.includes(f)) return 'skip';
    if (withMan(L, f, key)?.no?.by === 'you') return 'askYou';
    if (BARE_PAIR.includes(f)) {
        if (plan.bareBend === undefined) plan.bareBend = bareBend(deck, card, plan, L, key, rng);
        return plan.bareBend ? 'bare' : null;
    }
    if (!LEEWAY_ACTS.includes(f)) return null;
    const m = withMan(L, f, key);
    if (obj(m?.no)) return m.no.by === 'bf' && m.no.bend === true && earlierNight(m.no, plan) ? 'behind' : null;
    if (m?.askFirst === true) return null;
    return rng() < LEE(deck, 'askFirst', 0.2) ? null : (a?.again ? 'again' : 'own');
}
/**
 * Her own call to go without a condom (and to let you finish inside her) tonight, not cleared with her boyfriend: rarely, never
 * at the first meeting with you, only when she likes you or has a crush on you, never past her own rule (no), never before her
 * own condition is met (agreed-if: once you met it; ask with a condition: the note keeps the condition); behind a no of his
 * only as rolled when he said it (both rarities)
 */
function bareBend(deck, card, plan, L, key, rng) {
    if (!card?.bull || !plan?.leeway || plan.firstWithYou || !['likes', 'crush'].includes(plan.liking) || card.bare === 'no') return false;
    if (!(card.bare === 'ask' || (card.bare === 'agreed-if' && metCondition(L, key)))) return false;
    // (her own condition involves her boyfriend: going without is never "not cleared with him")
    if (conditionNamesHim(card)) return false;
    // (he wanted her to ask him first about it: she asks)
    if (BARE_PAIR.some(k => withMan(L, k, key)?.askFirst === true)) return false;
    const no = BARE_PAIR.map(k => withMan(L, k, key)?.no).find(obj);
    if (no) return no.by === 'bf' && no.bend === true && earlierNight(no, plan);
    return rng() < LEE(deck, 'bareBend', 0.1);
}
/** A leeway night after a no (yours or his): what was still to come as her own call tonight goes; tonight stays at what was agreed */
function holdBackTonight(plan) {
    if (!plan?.leeway || !obj(plan.own)) return;
    for (const [k, how] of Object.entries(plan.own)) {
        if (!['own', 'behind', 'bare'].includes(how) || shown(plan, k)) continue;
        dropCrossing(plan, k, plan.at);
        delete plan.own[k];
    }
}
/** Her question to you, a leeway night: your own no to this stands from before, and only your own yes lifts it */
const yourNoAsk = (a) => ({ ...a, toUser: true, yourNo: true, partner: null, who: 'may-i' });
/**
 * A Bull card's leeway night: before anything says she stays, she asks you whether she may stay the night. Your answer comes
 * through the form like her other questions to you (the answer field, your own words quoted, read strictly)
 */
const stayAsk = (a) => ({ ...a, toUser: true, stay: true, partner: null, who: 'may-i', again: false });
/** Her stay question, a line a later beat can carry when your answer was anything but a clear yes */
const STAY_NO = { id: 'l-stay-no', text: 'she takes the answer without sulking, does not stay the night, and gets ready to go home', with: 'she takes your answer without sulking, doesn\'t stay the night, and gets ready to go home', where: ['private'] };
/**
 * Her question whether she may stay, answered: only your clear yes lets her stay. A no or not yet in the form (or your short no)
 * is kept as your no; anything else (a vague answer, none) is tonight's only. Either way she doesn't stay and goes home.
 */
function stayAnswered(plan, arc, beat, answer, { messageId }) {
    beat.answer = answer;
    beat.done = messageId;
    plan.at = plan.beats.indexOf(beat) + 1;
    plan.turns = 0;
    if (answer === 'yes') { plan.stayYes = messageId; return 'answered'; }
    if (['no', 'notyet'].includes(answer)) noteRefusal(arc, 'overnight', plan.manKey ?? null, { is: answer, at: messageId, meeting: plan.n ?? null, by: 'you' });
    else arc.no = { ...(obj(arc.no) ? arc.no : {}), overnight: true };
    dropCrossing(plan, 'overnight', plan.at);
    if (obj(plan.own)) delete plan.own.overnight;
    plan.beats.splice(plan.at, 0, { kind: 'later', item: STAY_NO, min: 1, done: null, tag: null });
    return 'branch';
}
/** Her question to you about your earlier no, answered (your clear yes lifts it; then his part as on any step), or not */
function yourNoAnswered(deck, plan, arc, beat, answer, { rng, messageId }) {
    const k = beat.first;
    const key = plan.manKey ?? null;
    const m = withMan(arc.ledger, k, key);
    if (answer === 'yes') {
        if (m && m.no?.by === 'you') { delete m.no; if (obj(m.hisNo)) { m.no = m.hisNo; delete m.hisNo; } }
        // his part, as on any step of a leeway night: behind his no only as rolled when he said it, else she asks him first
        // (his no, his "ask me first", or about one step in five), else her own call
        if (obj(m?.no) && m.no.by === 'bf' && m.no.bend === true && earlierNight(m.no, plan)) plan.own = { ...(obj(plan.own) ? plan.own : {}), [k]: 'behind' };
        else if (obj(m?.no) || m?.askFirst === true || rng() < LEE(deck, 'askFirst', 0.2)) plan.beats.splice(plan.at, 0, makeAsk(deck, arc.ledger, k, { rng, bull: true, key, leeway: true }));
        else plan.own = { ...(obj(plan.own) ? plan.own : {}), [k]: 'own' };
        return 'answered';
    }
    // anything else: your no stands; tonight it does not happen
    noteRefusal(arc, k, key, { is: answer === 'notyet' ? 'notyet' : 'no', at: messageId, meeting: plan.n ?? null, by: 'you' });
    dropCrossing(plan, k, plan.at);
    return 'branch';
}
/** Her own condition for going without names her boyfriend (he reads, decides, meets the man, hears of it): it involves him */
function conditionNamesHim(card) {
    const c = String(card?.bareCondition ?? '');
    const p = String(card?.partner ?? '').trim();
    return !!c && ((p && new RegExp(`\\b${esc(p)}\\b`, 'i').test(c)) || /\b(?:her )?(?:boyfriend|husband|fianc[eé]e?|partner)\b/i.test(c));
}
/**
 * A no of his from an earlier night than tonight (never the night he said it, also not after a new meeting the same evening):
 * by the story's clock, the day it was said; where no usable clock was read, a later meeting that began a long stretch of
 * replies after his no (a meeting begun within the same stretch is the same night; when unsure, it is)
 */
const NIGHT_GAP = 40;
const earlierNight = (no, plan) => {
    if (Number.isInteger(no?.day) && Number.isInteger(plan?.clockDay)) return no.day < plan.clockDay;
    const start = Number.isInteger(plan?.startAt) ? plan.startAt : plan?.started;
    return Number.isInteger(no?.meeting) && Number.isInteger(plan?.n) && no.meeting < plan.n && Number.isInteger(no?.at) && Number.isInteger(start) && start - no.at >= NIGHT_GAP;
};
/** The story's day, where its clock has been read (else null) */
const clockDayOf = (clock) => (obj(clock) && clock.from !== 'start' && Number.isInteger(clock.day) ? clock.day : null);
/**
 * A meeting: beats from how far it goes and the man; then an asking beat before every first it would cross (as many
 * as the meeting's pace allows; a beat crossing a first it may not reach is swapped or the plan ends there). Bare and
 * him finishing inside only when agreed or behind an asking beat about exactly that; on a card with a condition of
 * her own, only when you raised it.
 */
export function buildPlan(deck, card, arc, { rng, man, memory = {}, pins = {}, midScene = false, place = null, her = null, leeway = false, meetingN = null, rerolledFirst = false, clockDay = null, startAt = null }) {
    const mode = card.bull ? 'with' : 'away';
    const L = arc.ledger;
    const key = manKey(man);
    const first = (man?.meetings ?? 0) === 0;
    // familiar: she and this man have had sex before
    const ctx = { mode, familiar: withMan(L, 'sex-condom', key)?.done ? 'known' : 'new', first };
    const howOpt = pins.how ? null : pick(card.pools.howFar, rng);
    const how = pins.how ?? (howOpt ? howFarOf(howOpt) : (rng() < 0.3 ? 'kiss' : 'all'));
    const kissOnly = how === 'kiss';
    // her block (a meeting planned since it exists): her lead-in, lead and tone weigh on the draws; your pins still win
    if (her !== null && !herValuesOk(her)) her = null;
    const H = her ? herPrefer(deck, her, L) : null;
    const boost0 = manBoost(deck, man);
    if (H) for (const [tag, f] of Object.entries(herBoost(deck, her))) boost0[tag] = (boost0[tag] ?? 1) * f;
    const boost = { ...boost0, ...(pins.slow ? { slow: 3 } : {}) };
    const dr = (table, extra = {}) => draw(deck.tables[table], { rng, memory, boost, ctx: { ...ctx, how, ...extra }, ...(H ? { prefer: H } : {}) });
    // your pin of how far tonight goes (not the first night's own reach): its act is drawn as without her block, except that a
    // way of it she avoids gives its weight to the other ways of the same act, so your pin is never narrowed toward something
    // else (her hands in place of her mouth) and comes as often as without her block; nothing else fitting, what she avoids
    // may come (marked, the note may say it is not her favourite)
    const yours = H && !!pins.how && !pins.firstNight;
    const drAct = (extra) => {
        if (!yours) return dr('act', extra);
        const all = deck.tables.act;
        const gone = all.filter(i => H.avoid.has(i.id));
        const kept = all.filter(i => !H.avoid.has(i.id)).map((i) => {
            const add = gone.filter(g => g.act && g.act === i.act).reduce((s, g) => s + (g.weight ?? 1) / all.filter(x => !H.avoid.has(x.id) && x.act === g.act).length, 0);
            return add ? { ...i, weight: (i.weight ?? 1) + add } : i;
        });
        const o = { rng, memory, boost: { ...manBoost(deck, man), ...(pins.slow ? { slow: 3 } : {}) }, ctx: { ...ctx, how, ...extra } };
        return draw(kept, o) ?? draw(all, o);
    };
    const beats = [{ kind: 'arrive', item: dr('mood'), min: 1 }];
    let n = kissOnly ? 2 : 1 + Math.floor(rng() * (pins.slow ? 3 : 2)) + (pins.slow ? 1 : 0);
    if (H && !kissOnly && !pins.slow) n = Math.max(1, Math.min(4, n + (Number(item(deck, 'herLeadIn', her.leadIn)?.n) || 0)));
    const seen = new Set();
    for (let i = 0, tries = 0; i < n && tries < 12; tries++) {
        const f = dr('foreplay', { kissOnly });
        if (f && !seen.has(f.id)) { seen.add(f.id); beats.push({ kind: 'foreplay', item: f, min: 1, tag: f.act ?? null }); i++; }
    }
    if (how === 'mouth') beats.push({ kind: 'her-mouth', item: drAct({ act: 'oral_she' }), min: 1, tag: 'oral_she' });
    if (how === 'his-mouth') beats.push({ kind: 'his-mouth', item: drAct({ act: 'oral_him' }), min: 1, tag: 'oral_him' });
    // the finish: bare or inside her only where bare may come up on its own (rarely, and always asked), was raised by you,
    // or is fine with him from now on
    const finishes = card.pools.finish ?? [];
    // her standing arrangement with a man who met her condition: bare is theirs, asked only as a first with him
    const met = card.bare === 'agreed-if' && metCondition(L, key);
    const bareNeed = askNeed(arc, 'sex-bare', key, { card });
    const bareClosed = bareNeed === 'closed' || (card.bare === 'agreed-if' && !met);
    // without asking tonight: tonight's yes, a standing yes for him, your own setting, or her arrangement with him
    const bareFree = !bareClosed && bareNeed === null;
    const raised = arc.bareRaised === true && (card.bare === 'ask' || met) && !bareClosed;
    const bareOk = !bareClosed && (card.bare === 'ask' ? (bareMayRoll(card) ? rng() < 0.25 : (raised || bareFree)) : met);
    const plain = (o) => !BARE_RX.test(o) && !INSIDE_RX.test(o);
    let fin = pick(finishes.filter(o => how === 'all' ? (bareOk || plain(o)) : plain(o)), rng);
    const wantsBare = how === 'all' && !!fin && (BARE_RX.test(fin) || INSIDE_RX.test(fin));
    // allowed with him and raised by you: tonight is without, whatever finish she wants
    // (a Bull card's leeway night: never past your own no to going without)
    const yourNoBare = leeway && card.bull && withMan(L, 'sex-bare', key)?.no?.by === 'you';
    const bare = how === 'all' && bareFree && !yourNoBare && (wantsBare || raised || (leeway && card.bull && met));
    let bareAsk = false;
    if (how === 'all' && !bare && !bareClosed && !yourNoBare && (raised || wantsBare)) bareAsk = true;
    if (bareAsk) beats.push({ kind: 'bare', item: { id: 'bare', text: '' }, min: 1, tag: null });
    if (!bare && !bareAsk && fin && !plain(fin)) fin = pick(finishes.filter(plain), rng);
    if (how === 'all') {
        beats.push({ kind: 'act', item: dr('position'), min: 1, tag: 'penetration' });
        const more = man?.stamina === 'rounds' ? 2 : Math.floor(rng() * 2);
        for (let i = 0; i < more; i++) beats.push({ kind: 'position', item: dr('position'), min: 1, tag: 'penetration' });
    }
    const finText = fin ? resolveNested(fin, rng) : '';
    const insideNeed = askNeed(arc, 'finish-inside', key, { card });
    if (how !== 'kiss' && (bare || bareAsk) && INSIDE_RX.test(finText) && insideNeed && insideNeed !== 'closed') beats.push({ kind: 'inside', item: { id: 'inside', text: '' }, min: 1, tag: null });
    if (how !== 'kiss') beats.push({ kind: 'finish', item: { id: 'card-finish', text: (bare || bareAsk || plain(finText)) ? finText : '' }, min: 1, tag: 'finish' });
    // a twist or her own redirect lands at a stage it fits (fits.stage); her stop or "just talk" ends the night there
    const stageAt = (at) => { for (let i = at - 1; i >= 0; i--) if (STAGE_AFTER[beats[i].kind]) return STAGE_AFTER[beats[i].kind]; return 'arriving'; };
    const stageCtx = (at) => ({ stage: stageAt(at), place, first, condom: how === 'all' && !bare && !bareAsk });
    const allowed = allowedActs(arc, { how, bare: bare || bareAsk }, key);
    if (how !== 'kiss' && !pins.noTwist && rng() < (deck.twistChance ?? 0.3)) {
        const at = 2 + Math.floor(rng() * Math.max(1, beats.length - 1));
        const tw = dr('twist', { allowed, ...stageCtx(at) });
        if (tw) beats.splice(at, 0, { kind: 'twist', item: tw, min: 1, stage: stageCtx(at).stage });
    }
    let stopped = false;
    if (rng() < (deck.herNoChance ?? 0.15) && beats.length > 2) {
        const at = 2 + Math.floor(rng() * Math.max(1, beats.length - 2));
        const rd = dr('herNo', { allowed, ...stageCtx(at) });
        if (rd) {
            beats.splice(at, 0, { kind: 'redirect', item: rd, min: 1, stage: stageCtx(at).stage });
            if (['stop', 'talk'].includes(rd.follow)) { beats.splice(at + 1); stopped = true; }
        }
    }
    beats.push(stopped
        ? { kind: 'after', item: dr('aftermath', { after: 'branch' }) ?? { id: 'branch-after', text: '' }, min: 1, branch: true }
        : { kind: 'after', item: dr('aftermath', { after: 'meeting' }), min: 1 });
    for (const b of beats) b.done = null;
    const pictures = pins.photos === false ? '' : resolveNested(pick(card.pools.pictures, rng) ?? '', rng);
    let photos = photoSlots(pictures);
    // photos of it only when photos are agreed or already sent; a selfie before is always hers to send
    if (!(L.photos?.agreed === true || L.photos?.other)) photos = {};
    const plan = { how: stopped ? 'stopped' : how, howText: howOpt ? resolveNested(howOpt, rng) : '', beats, at: 0, turns: 0, bare, firsts: [], pictures, photos, midScene, kissOnly, seen: [], tellAfter: [] };
    if (H) {
        plan.her = structuredClone(her);
        // what she avoids came in only because nothing else fitted: the note may say it is not her favourite
        for (const b of beats) if (b.item?.id && H.avoid.has(b.item.id)) b.notFav = true;
    }
    if (raised) arc.bareRaised = false;
    plan.bareMet = met;
    plan.manKey = key;
    // tonight without as you said is fine with him from now on (no question tonight); her own condition still holds
    plan.bareStanding = bare && arc.yes?.['sex-bare'] !== 'yes' && !met;
    if (plan.bareStanding && card.bare === 'ask' && card.bareCondition) plan.bareCondition = card.bareCondition;
    // a Bull card's meeting planned with its leeway: how far tonight goes follows how much she likes you, and each step she
    // decides herself (told after) or asks first (insertAsks)
    if (leeway && card.bull) Object.assign(plan, { leeway: true, liking: man?.liking ?? null, firstWithYou: first || rerolledFirst === true, own: {}, ...(Number.isInteger(meetingN) ? { n: meetingN } : {}), ...(Number.isInteger(clockDay) ? { clockDay } : {}), ...(Number.isInteger(startAt) ? { startAt } : {}) });
    return insertAsks(deck, plan, arc, { rng, bull: card.bull, memory, midScene, place, card, paceUp: pins.firstNight ? 9 : 0, key });
}
/**
 * One asking beat (who decides, how she asks, her nerves; on a Bull card her boyfriend's answer, rolled). again: she checks
 * again about an act done with him before (light, one clear yes); follow: she asks whether it should just be fine from now on.
 * Who goes first is her own decision only for an act she has done with nobody yet.
 */
function makeAsk(deck, L, f, { rng, bull, memory = {}, place = null, early = false, card = null, key = null, again = false, follow = false, leeway = false }) {
    const w = again || follow ? 1 : weightFor(L, f, key);
    const ways = deck.tables.askWay.filter(x => early ? true : x.pos !== 'before');
    const way = draw(ways, { rng, ctx: { mode: bull ? 'with' : 'away', place } }) ?? draw(deck.tables.askWay.filter(x => x.pos !== 'before'), { rng, ctx: { mode: bull ? 'with' : 'away' } });
    // (sex with her boyfriend without a condom is sex with him: no "with you first" or "it stays ours" for sex with a condom then)
    const withBf = L[f].bf || (f === 'sex-condom' && L['sex-bare']?.bf);
    const who = again || follow || withBf || L[f].other || f === 'sex-bare' || f === 'finish-inside' ? 'may-i' : draw(deck.tables.whoFirst, { rng, memory, ctx: { mode: bull ? 'with' : 'away' } })?.id ?? 'may-i';
    // (a Bull card's leeway: when she does ask him first about a step up to sex with a condom, he refuses far less often)
    const easy = bull && leeway && !again && !follow && LEEWAY_ACTS.includes(f) && Array.isArray(deck.tables.bullAnswer) && deck.tables.bullAnswer.length;
    const table = follow ? (deck.tables.followAnswer ?? []) : again && deck.tables.checkAnswer?.length ? deck.tables.checkAnswer : easy ? deck.tables.bullAnswer : deck.tables.partnerAnswer;
    const level = ['sex-bare', 'finish-inside'].includes(f) ? 'heaviest' : ['overnight', 'anal', 'second-man'].includes(f) ? 'more' : 'ordinary';
    let partner = bull ? (draw(table, { rng, ctx: follow ? { level } : { weight: w >= 3 ? 'heavy' : 'light' } }) ?? { id: 'pa-none', answer: 'notyet', text: 'not this time' }) : null;
    // his not yet becomes a yes the next time she asks about that act
    if (easy && withMan(L, f, key)?.no?.is === 'notyet' && withMan(L, f, key).no.by === 'bf') partner = deck.tables.bullAnswer.find(i => obj(i) && i.answer === 'yes' && i.when?.after?.includes('notyet')) ?? partner;
    return { kind: 'ask', first: f, weight: w, who, min: 1, done: null, answer: null, turns: 0, asked: null, way,
        nerves: draw(deck.tables.nerves, { rng, ctx: { weight: w } }), partner, condition: f === 'sex-bare' && card?.bare === 'ask' ? (card?.bareCondition ?? '') : '',
        ...(again ? { again: true } : {}), ...(follow ? { follow: true } : {}) };
}
/**
 * An asking beat before each first with this man (pace: how many new firsts this meeting may bring), and before each act
 * done with him from oral upward without a standing yes for him (a light check, outside the pace). A beat crossing a first
 * the meeting may not bring, or an act that is closed (her card's no to bare, her own decision, yours), is swapped for one
 * that doesn't, or the plan ends there (a finish that would cross one is kept plain). Who gets a never-done first is a
 * decision of its own, rolled and then asked. "Before" ways only for a kiss asked before she is with him.
 */
export function insertAsks(deck, plan, arc, { rng, bull, memory = {}, midScene = false, place = null, card = null, paceUp = 0, key = plan.manKey ?? null }) {
    const L = arc.ledger;
    const beats0 = plan.beats.slice();
    const firsts0 = plan.firsts.slice();
    const lee = !!plan.leeway && !!bull;
    const own0 = lee ? { ...(obj(plan.own) ? plan.own : {}) } : null;
    // a Bull card's leeway: how many new steps tonight may bring follows how much she likes you (deck bullPace)
    // (drawn once a night: a night with nothing on it gets exactly one step more)
    if (lee && !Number.isInteger(plan.paceN)) plan.paceN = Array.isArray(deck.tables.bullPace) && deck.tables.bullPace.length ? (draw(deck.tables.bullPace, { rng, ctx: { liking: plan.liking ?? 'mild' } })?.n ?? 1) : 1;
    const pace = lee ? plan.paceN + paceUp : (draw(deck.tables.pace, { rng, memory })?.n ?? 1) + paceUp;
    const out = [];
    let asks = 0;
    const asked = new Set();
    const mkAsk = (f, again) => {
        const early = !again && f === 'kiss' && asks === 1 && !midScene && out.length <= 1;
        const a = makeAsk(deck, L, f, { rng, bull, memory, place, early, card, key, again, leeway: lee });
        // a Bull card's leeway: her own call (no question; she tells him after), or she asks him first
        const how = lee ? leewayHow(deck, card, plan, L, f, key, a, rng) : null;
        if (how === 'skip') return;
        if (how === 'askYou') { out.push(yourNoAsk(a)); plan.firsts.push(f); return; }
        if (how) {
            plan.own[f] = how;
            if (!again) plan.firsts.push(f);
            return;
        }
        if (a.way?.pos === 'before' && early) { out.splice(0, 0, a); a.before = true; } else out.push(a);
        plan.firsts.push(f);
    };
    // a finish after her question about going without is read as without (finishing inside is its own question)
    const open = (b) => needsOf(b, arc, b.kind === 'finish' ? (plan.bare || asked.has('sex-bare')) : plan.bare, key, { card }).filter(x => !asked.has(x.k));
    for (let i = 0; i < plan.beats.length; i++) {
        const b = plan.beats[i];
        if (b.kind === 'after') { out.push(b); continue; }
        const need = open(b);
        const closed = need.find(x => x.need === 'closed')?.k ?? null;
        const fs = need.filter(x => x.need === 'first').map(x => x.k);
        const again = need.filter(x => x.need === 'again').map(x => x.k);
        // sex with him, asked as without a condom and then as with one, is one step of the night
        const steps = fs.filter(f => !(f === 'sex-condom' && asked.has('sex-bare'))).length;
        if (closed || (steps && asks + steps > pace)) {
            // A no that stands, or no room for these firsts tonight: a finish stays plain, a foreplay moment is swapped, or the plan ends here
            if (b.kind === 'finish') { out.push({ ...b, item: { id: 'card-finish', text: '' } }); continue; }
            if (b.kind === 'bare') { plan.bare = false; continue; }
            if (b.kind === 'inside') continue;
            const alt = b.kind === 'foreplay' ? draw(deck.tables.foreplay.filter(x => !open({ kind: 'foreplay', item: x, tag: x.act ?? null }).length), { rng, memory, ctx: { mode: bull ? 'with' : 'away', kissOnly: plan.kissOnly }, ...(herValuesOk(plan.her) ? { prefer: herPrefer(deck, plan.her, L) } : {}) }) : null;
            if (alt) { out.push({ ...b, item: alt, tag: alt.act ?? null, ...(herValuesOk(plan.her) ? { notFav: alt.id === plan.her.favNot } : {}) }); continue; }
            plan.capped = closed ?? fs[0];
            out.push(plan.beats[plan.beats.length - 1]);
            break;
        }
        for (const f of fs) { if (!(f === 'sex-condom' && asked.has('sex-bare'))) asks++; asked.add(f); mkAsk(f, false); }
        for (const f of again) { asked.add(f); mkAsk(f, true); }
        if (b.kind !== 'bare' && b.kind !== 'inside') out.push(b);
    }
    // the bare and inside finishes stay only behind their own asking beat (or, a leeway night, as her own wish she voices)
    if (!out.some(b => b.kind === 'ask' && b.first === 'sex-bare') && !plan.bare && !(lee && plan.own?.['sex-bare'] === 'bare')) for (const b of out) if (b.kind === 'finish' && (BARE_RX.test(b.item?.text ?? '') || INSIDE_RX.test(b.item?.text ?? ''))) b.item = { id: 'card-finish', text: '' };
    // a night with nothing on it (capped at its very first step): one more first may come, so a date is an evening
    if (plan.capped && paceUp < 2 && !out.some(b => !['arrive', 'after', 'ask', 'redirect', 'twist'].includes(b.kind))) {
        delete plan.capped;
        plan.beats = beats0;
        plan.firsts = firsts0;
        if (lee) { plan.own = own0; delete plan.bareBend; }
        return insertAsks(deck, plan, arc, { rng, bull, memory, midScene, place, card, paceUp: paceUp + 1, key });
    }
    // (her own mood, on a Bull card's leeway night: what capped it was the night's pace, not a no that stands)
    // ('pace': her own mood tonight; 'her': a no of her own (her rule, her own decision); 'you': your own setting)
    if (lee && plan.capped && !out.some(b => b.kind === 'ask' && b.first === plan.capped)) {
        const mc = withMan(L, plan.capped, key);
        plan.capBy = askNeed(arc, plan.capped, key, { card }) !== 'closed' ? 'pace' : (mc?.by === 'you' && mc.standing === false) || L[plan.capped]?.source === 'you' ? 'you' : 'her';
    }
    if (plan.capped) plan.how = 'capped';
    plan.beats = out;
    return plan;
}
/** Which beats get a photo, from her Pictures option's words (never more than one in a reply) */
export function photoSlots(option) {
    const o = String(option).toLowerCase();
    if (!o || /^none/.test(o)) return {};
    const kind = /propped|set down|on (?:his|the) dresser|tripod/.test(o) ? 'frame' : /selfie|mirror/.test(o) ? 'selfie' : 'photo';
    const slots = {};
    if (/\bbefore\b/.test(o)) slots.arrive = /selfie|mirror/.test(o) ? 'selfie' : kind;
    if (/\bduring\b|his view|propped/.test(o)) slots.act = kind;
    if (/\bafter\b/.test(o)) slots.after = /selfie/.test(o) ? 'selfie' : 'photo';
    if (!Object.keys(slots).length) slots.act = kind;
    return slots;
}

// ---------------------------------------------------------------------------------------------------- your words
/** A bracket note or OOC line that pins tonight: (tonight: just a kiss), [only her mouth], OOC: slow */
export function readPins(userText) {
    const PIN_START = /^\s*(?:tonight\b|slow\b|she meets\b|no (?:photos|pictures|pics|twists?|sex)\b|end\b|start\b|skip\b|just\b|only\b|all the way\b|kissing only\b|full sex\b|his mouth\b|she goes home\b|she comes home\b|the (?:date|night|evening) (?:ends|starts|begins)\b|nothing goes wrong\b|smooth\b|take (?:it|her|your) time\b|long foreplay\b|lots of foreplay\b)/;
    const notes = [...String(userText ?? '').matchAll(/\(([^)]{2,200})\)|\[([^\]📷🎬]{2,200})\]|\bOOC:\s*([^\n]{2,400})/gi)]
        .filter(m => m[3] !== undefined || PIN_START.test((m[1] ?? m[2]).toLowerCase())).map(m => (m[1] ?? m[2] ?? m[3]).toLowerCase());
    if (!notes.length) return null;
    const n = notes.join(' ');
    const pins = {};
    if (/just (?:a )?kiss|only (?:a )?kiss|no sex|kissing only/.test(n)) pins.how = 'kiss';
    else if (/only (?:her )?mouth|just (?:a )?blow ?job|only oral|just oral/.test(n)) pins.how = 'mouth';
    else if (/his mouth|he goes down|eats? her out/.test(n)) pins.how = 'his-mouth';
    else if (/all the way|full sex|go all|positions/.test(n)) pins.how = 'all';
    if (/\bslow|take (?:it|her|your) time|long foreplay|lots of foreplay/.test(n)) pins.slow = true;
    if (/no twist|nothing goes wrong|smooth/.test(n)) pins.noTwist = true;
    if (/\bskip\b|skip ahead|next part/.test(n)) pins.skip = true;
    if (/no (?:photos|pictures|pics)/.test(n)) pins.photos = false;
    if (/\b(?:start(?: the (?:date|night|meeting))?|the (?:date|night|meeting) (?:starts|begins)|she meets (?:him|\w+) now)\b/.test(n)) pins.start = true;
    // with whom: "(start with Marco)", "(she meets Marco now)", "(start: new)"
    const who = n.match(/\bstart(?: the (?:date|night|meeting))?(?: with|:)? (a new man|someone new|[a-z][a-z'-]+)\b|\bshe meets (a new man|someone new|[a-z][a-z'-]+) now\b/);
    const whoName = who ? (who[1] ?? who[2]) : '';
    if (pins.start && whoName && !/^(?:him|the|a|now|tonight|it|with)$/.test(whoName)) pins.man = whoName;
    if (/^\s*end\b|\b(?:the (?:date|night|evening) ends|ends the (?:date|night)|goes? home|comes? home|takes? a taxi home|heads? home|stop (?:here|now)|she leaves|skip to (?:the )?(?:morning|next day))\b/.test(n)) pins.end = true;
    return Object.keys(pins).length ? pins : null;
}
const REFUSE_STOP = /^(?:stop|please stop|pls stop|stop it|stop now|stop please|please don'?t|pls don'?t|plz don'?t|don'?t|do not|don'?t do it|wait stop)$/;
const REFUSE_NO = /^(?:no+(?: no+)*|nope|nah|no way|no thanks|no thank you|hell no|hard no|absolutely not|of course not|please no|pls no|not ok(?:ay)?|i said no|not that(?: one)?)$/;
const REFUSE_NOTYET = /^(?:not yet|not tonight|not now|not this time|maybe later|another time)$/;
const FILLER = /\b(?:hmm+|mm+|um+|uh+|babe|baby|love|honey|hun|lol|sorry|oh|ah|well|haha)\b/g;
/** A short refusal in one stretch of your words: 'stop', 'no', 'notyet', 'yes' (a yes beside it: not a refusal), or null */
function refusalIn(text) {
    const clauses = String(text ?? '').split(/[.,!?;:\n…]+/).map(c => c.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}' ]+/gu, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!clauses.length || words(clauses.join(' ')) > 8 || /\?/.test(String(text))) return null;
    // "No way! That is amazing": surprise, not a refusal
    if (clauses.length > 1 && clauses.some(c => /^no way$/.test(c))) return null;
    if (/!/.test(String(text)) && clauses.some(c => /\b(?:amazing|wow|crazy|insane|omg|really|seriously|hot|cute|wild|great)\b/.test(c))) return null;
    if (clauses.some(c => /^(?:yes|yeah|yep|sure|ok|okay|go ahead|do it|go for it|fine|of course)\b/.test(c))) return 'yes';
    let r = null;
    for (const c of clauses) {
        if (words(c) > 4) return null;
        if (REFUSE_STOP.test(c)) r = 'stop';
        else if (REFUSE_NO.test(c) && r !== 'stop') r = 'no';
        else if (REFUSE_NOTYET.test(c) && !r) r = 'notyet';
    }
    return r;
}
/**
 * The one reader of your words left in code, a backstop: a short refusal, a no, stop or don't (or not yet), in your own
 * words: outside actions and brackets, and on a normal card also inside quotes (your texts to her are quoted). 'stop',
 * 'no', 'notyet', or null. Short only: anything longer, or with a yes beside it, is the writing model's to judge.
 */
export function refusal(userText, { normal = false } = {}) {
    const raw = String(userText ?? '').replace(/\bOOC:[^\n]*/gi, ' ').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
    const quotes = normal ? [...raw.matchAll(/"([^"]*)"|“([^”]*)”/g)].map(m => m[1] ?? m[2]) : [];
    const outside = raw.replace(/\*[^*]*\*|"[^"]*"|“[^”]*”/g, ' ');
    let found = null;
    for (const c of [outside, ...quotes]) {
        const r = refusalIn(c);
        if (r === 'yes') return null;
        if (r && (!found || r === 'stop' || (r === 'no' && found === 'notyet'))) found = r;
    }
    return found;
}

// ---------------------------------------------------------------------------------------------------- the Scene sheet
/** What the Scene sheet's Story part names, from a fixed list (the ledger's items, and how far it went) */
export const SHEET_ITEMS = ['kiss', 'undressed', 'hands', 'her-mouth', 'his-mouth', 'toy', 'sex-condom', 'sex-bare', 'anal', 'finished', 'finish-inside', 'overnight', 'photos', 'second-man'];
const ANSWERS = { 'yes': 'yes', 'no': 'no', 'not yet': 'notyet', 'only if': 'only-if' };
const WITH_HIM = ['not yet with him', 'with him', 'left him'];
/** What each item of the sheet's lists means, in plain words, with what does not count where a model would read too much */
const ITEM_SENSE = {
    'kiss': 'mouth on mouth; not a peck on cheek or forehead',
    'undressed': 'naked or in underwear',
    'hands': 'sexual touching by hand, over or under clothes: his on her breasts or between her legs, hers on his cock; not a hand on her waist, back, hip, thigh, face or hair, nor holding hands',
    'her-mouth': 'her mouth on his cock',
    'his-mouth': 'his mouth between her legs',
    'toy': 'a sex toy used',
    'sex-condom': 'sex with a condom, or the reply does not say',
    'sex-bare': 'sex shown or said to be without a condom',
    'anal': 'anal sex',
    'finished': 'he came',
    'finish-inside': 'he came inside her, no condom',
    'overnight': 'she slept there till morning; not just planned',
    'photos': 'a photo or video of them together or of her undressed, actually taken or sent; not an ordinary selfie',
    'second-man': 'another man joined in',
};
/** What "happened" means, in every part */
const HAPPENED_RULE = '"happened" means it actually happened in that exchange, not talked about, asked about, remembered, wished or planned.';
/** The sheet's one item rule: the list with each item's sense, and what "happened" means */
const itemsRule = (list) => `Items only from this list, each only as defined: ${list.map(k => `${k} (${ITEM_SENSE[k]})`).join('; ')}. ${HAPPENED_RULE}`;
const ITEMS_RULE = itemsRule(SHEET_ITEMS);
/** The small part on a normal card: the items its fields can name (what she asks you, what you did together at home, your words about from now on; "happened" only a kiss or hands) */
const SMALL_RULE = itemsRule(SHEET_ITEMS.filter(k => !['undressed', 'finished'].includes(k)));
/** The small part's "happened": only what a meeting takes from the reply that began it (a kiss or hands) */
const BEGUN_RULE = `"happened" names only ${['kiss', 'hands'].map(k => `${k} (${ITEM_SENSE[k]})`).join(' or ')}. ${HAPPENED_RULE}`;
/**
 * The Story part of the Scene sheet: while a meeting runs, the schema of its "story" field and a few lines for the
 * sheet's writer (your answer only on a normal card; on a Bull card her boyfriend's is rolled). With no meeting running,
 * the small part: whether one has begun, and, when it has in this reply, what happened in it (normal cards also what she
 * asked you), and where she is.
 */
export function sheetPart(card, state, { userName = '', meeting = true } = {}) {
    const you = String(userName || 'the user');
    if (!meeting) {
        // no meeting running: whether one has begun (a few lines), and what the reply that began it already brought
        const names = (card.men ?? []).map(m => m.name).filter(Boolean);
        const properties = card.bull
            ? { meeting: { type: 'string', enum: MEETING_VALUES.bull, description: `Is ${card.name} with ${you} now, or on her way to ${you}, at the end of the latest message?` } }
            : { meeting: { type: 'string', enum: MEETING_VALUES.normal, description: `At the end of the latest message, is ${card.name} with a man other than ${you}, or on her way to one?` },
                man: { type: 'string', description: `Which man: ${names.length ? `${names.join(', ')}, or ` : ''}"a new man"; "" if none` },
                withYou: { type: 'string', description: `Items that happened between her and ${you}; comma-separated, "" if none` } };
        // (whose acts: on a normal card the man named in "man", never you, whose acts are "withYou")
        properties.happened = { type: 'array', items: { type: 'string', enum: BEGUN_ITEMS }, description: card.bull ? `A kiss or hands that happened between her and ${you}` : `Only a kiss or hands that happened between her and the man in "man", never ${you}` };
        if (!card.bull) properties.asked = { type: 'string', description: `The item she asks ${you} a yes for, with that man; else ""` };
        properties.where = { type: 'string', description: 'Where she is' };
        // after a meeting (normal card): your words at home that seem to say "from now on" about the last man (only a trigger
        // for her question, two short fields)
        const last = !card.bull && state?.man ? (state.man.name || 'the last man she met') : '';
        if (last) {
            properties.fromNowOn = { type: 'string', description: `An item from that list ${you}'s own words say is fine with ${last} from now on, no asking each time; "" if none` };
            properties.fromNowOnQuote = { type: 'string', description: `${you}'s exact words for it` };
        }
        return { schema: { type: 'object', description: 'For the story engine, about the latest message only', properties },
            instructions: `Also fill "story" about the latest exchange only, never copied from an earlier record; "happened"${card.bull ? '' : ', "asked"'} and "where" only when she is with ${card.bull ? you : 'that man'} or on her way, else empty. ${card.bull ? BEGUN_RULE : SMALL_RULE}` };
    }
    const him = card.bull ? you : (state?.man?.name || 'the other man');
    const bf = card.bull ? (card.partner || 'her boyfriend') : you;
    const toUser = card.bull && state?.plan?.beats?.[state.plan.at]?.toUser === true;
    // (a Bull card, her question to you: the one she asks is you)
    const asks = card.bull && !toUser ? bf : you;
    const properties = {
        asked: { type: 'string', description: `If in the latest message she asks ${asks} for a yes to something with ${him} (new with him, again tonight, or from now on): that item; else ""` },
    };
    if (!card.bull || toUser) {
        const longTerm = !card.bull && state?.plan?.beats?.[state.plan.at]?.follow === true;
        properties.answer = { type: 'object', properties: {
            about: { type: 'string', description: 'The item her earlier question was about; "" if none' },
            is: longTerm
                ? { type: 'string', enum: ['from now on', 'tonight only', 'no', 'unclear'], description: `${you}'s answer to her question whether it is fine from now on: "from now on" only for a plain long-term yes; a yes limited to tonight, a time, a condition, or said as a joke is not; when in doubt "unclear"` }
                : { type: 'string', enum: ['yes', 'no', 'not yet', 'only if', 'none'], description: `${you}'s answer to it in ${you}'s last message, as the story took it; none unless ${you}'s own words give it` },
            ...(longTerm ? {} : { condition: { type: 'string', description: `For only if: ${you}'s condition` } }),
            quote: { type: 'string', description: `${you}'s exact words that give it, copied from ${you}'s last message, without quotation marks` },
        } };
    }
    if (!card.bull) properties.standing = standingSchema(you, him);
    properties.happened = { type: 'array', items: { type: 'string' }, description: `Items that actually happened between her and ${him} in ${you}'s last message or the latest message` };
    properties.withBoyfriend = { type: 'array', items: { type: 'string' }, description: `The same, between her and ${bf}` };
    properties.bareRaised = { type: 'string', enum: ['yes', 'no'], description: `yes only if ${you}'s last message asks for or proposes sex without a condom (a no to it is "no")${card.bare === 'ask' && card.bareCondition ? `, or the story has plainly reached her own condition for it (${card.bareCondition.split(/;/)[0]})` : ''}` };
    // (a Bull card: whether your own message went there, apart from her condition being reached)
    if (card.bull) properties.bareYou = { type: 'string', enum: ['yes', 'no'], description: `yes only if ${you}'s own last message asks for or proposes sex without a condom; her wish, her condition being reached or anything else is "no"` };
    properties.where = { type: 'string', description: 'Where she is now, in a few words' };
    properties.withHim = { type: 'string', enum: WITH_HIM, description: `Where she stands with ${him} at the end of the latest message` };
    const schema = { type: 'object', description: 'For the story engine: the latest exchange only, never carried forward', properties };
    const instructions = `Also fill "story", about the latest exchange only (${you}'s last message and the latest message); never copy it from an earlier record. `
        + `${ITEMS_RULE} `
        + (card.bull && !toUser ? '' : `Never invent an answer: "none" unless ${you}'s own words in ${you}'s last message give it, quoted exactly; a question back, a joke, another subject or a request for ${you} himself is "none".`)
        + (card.bull ? '' : ` ${STANDING_RULE(you)}`);
    return { schema, instructions };
}
/** The sheet's field for your standing yes about one act with one man (normal cards) */
function standingSchema(you, him) {
    return { type: 'object', description: `Only if ${you}'s words say an item with ${him} is fine from now on (yes) or no longer (no)`, properties: {
        about: { type: 'string' }, is: { type: 'string', enum: ['yes', 'no', 'none'] }, quote: { type: 'string' } } };
}
const STANDING_RULE = (you) => `"standing": quote ${you}'s exact words; a yes for tonight only is "none".`;
/** What can happen between her and you at home (the no-meeting part of the sheet, normal cards) */
const HOME_ITEMS = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom', 'sex-bare', 'finish-inside', 'anal', 'toy'];
const QNORM = (s) => ` ${String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim()} `;
/**
 * The quote is in your own last message, as whole words (spacing, case, punctuation and quote marks aside), at least two
 * words unless it is the whole message. For a yes (yes: true), neither the quote nor the sentence it sits in may hold
 * no, not, don't, never, stop or wait, or be a question.
 */
/** A yes in your own words, from a closed list */
export const AFFIRM = /\b(?:yes|yeah|yea|yep|yup|ya|ok|okay|okk|sure|go ahead|go for it|go on|do it|you can|you may|i'?m fine with|i'?m ok(?:ay)? with|fine by me|i don'?t mind|of course|ofc|please do|absolutely|definitely|alright|all right)\b/;
export function quoted(quote, user, { yes = false, onlyIf = false } = {}) {
    const q = QNORM(quote).trim();
    const u = QNORM(user);
    if (!q || !/\p{L}/u.test(q) || !u.includes(` ${q} `)) return false;
    if (q.split(' ').length < 2) {
        // one word: your whole message, a whole text of yours in quotes, or all your words outside an *action*
        const raw = String(user ?? '');
        const spans = [raw, ...[...raw.matchAll(/"([^"]*)"|“([^”]*)”/g)].map(m => m[1] ?? m[2]), raw.replace(/\*[^*]*\*/g, ' ')];
        if (!spans.some(x => QNORM(x).trim() === q)) return false;
    }
    if (onlyIf && !AFFIRM.test(q) && !/\b(?:only if|as long as|on (?:one|the|a) condition|but only)\b/.test(q)) return false;
    // a yes on a condition is a yes too: not when it is hedged, a joke, or plainly about something else
    if (onlyIf) { const whole = QNORM(String(user ?? '').replace(/\*[^*]*\*/g, ' ')); if (YES_HEDGE.test(whole) || JOKE.test(String(user ?? '')) || OFF_TOPIC.test(whole)) return false; }
    if (yes) {
        // a yes: an affirmative word in the quote itself, nothing in it or its sentence saying no, wait or asking
        // ("you don't have to ask", "no need to ask" and the like are not a no)
        if (!AFFIRM.test(q)) return false;
        const sentence = sentenceOf(q, user);
        if (/\?/.test(sentence) || NO_WORD.test(` ${q} ${QNORM(sentence)} `.replace(NOT_A_NO, ' '))) return false;
        // a hedge, a joke, or a yes plainly about something else ("yes I saw the pic") is no yes to her question
        const whole = QNORM(String(user ?? '').replace(/\*[^*]*\*/g, ' '));
        if (YES_HEDGE.test(whole) || JOKE.test(String(user ?? '')) || OFF_TOPIC.test(whole)) return false;
    }
    return true;
}
const YES_HEDGE = /\b(?:maybe|perhaps|possibly|probably|might|i guess|i suppose|i'?ll think|think about it|whatever|not sure|we'?ll see|let me think|kind of|sort of)\b/;
/** A yes that is plainly about something else, or put off: "yes I saw the pic", "I'm at work, talk later" */
const OFF_TOPIC = /\b(?:i saw (?:your|the)|saw (?:your|the) (?:text|message|pic|photo|picture)|got (?:your|the) (?:text|message|pic|photo)|i'?m at work|at work|talk later|gotta go|got to go|busy (?:right )?now|brb|ttyl|in a meeting|call you later)\b/;
/** The sentence of your message a quote sits in (the whole message when it spans more than one) */
function sentenceOf(q, user) {
    return String(user ?? '').split(/(?<=[.!?…\n])/).find(x => QNORM(x).includes(` ${q} `)) ?? String(user ?? '');
}
const NO_WORD = /\b(?:no|not|don'?t|dont|never|stop|wait|nope|nah)\b/;
/** Words that hold a no-word but are no no: "I don't mind", "you don't have to ask", "no need to ask", "stop asking" */
const NOT_A_NO = /\b(?:i )?don'?t mind\b|\bno problem\b|\bwhy not\b|\bnot a problem\b|\b(?:don'?t|dont|do not|won'?t|will not|never) (?:even |ever )?(?:have|need|got) to (?:ask|check)\b|\bno need to (?:ask|check)\b|\bneedn'?t (?:ask|check)\b|\bdon'?t (?:even )?bother (?:asking|checking)\b|\bno more asking\b|\bstop asking\b|\bno questions asked\b|\bnot have to (?:ask|check)\b/g;
/**
 * Your words that SEEM to make one act with one man fine from now on (or to take that back): never a permission, only the
 * trigger for her to ask you plainly, naming the act and the man (a wrong reading costs one question). From a closed list
 * of long-term words ("from now on", "any time", "always fine", "you don't have to ask", "no need to ask", "whenever you
 * want", "anymore", "until I say otherwise" ...), the quote in your own last message, the act named in it (or, for an act
 * other than bare and finishing inside, her question this reply answers was about exactly it and the quote names no other
 * act), none of her other men named, and nothing that makes it something else: a no-word, a question, a joke, a hedge, a
 * condition, a time limit, reported words, an act with you.
 */
export const LONG_TERM = /\b(?:from now on|from here on(?: out)?|from this point on|going forward|from today on|any ?time(?: you (?:want|like))?|whenever|(?:don'?t|dont|do not|doesn'?t|does not|won'?t|will not|never) (?:even |ever )?(?:have|need|has|needs) to (?:ask|check)|no need to (?:ask|check)|needn'?t (?:ask|check)|don'?t (?:even )?bother (?:asking|checking)|without (?:asking|checking)|stop asking|no more asking|always (?:fine|ok|okay|allowed|a yes|yes|good)|(?:is|are|it'?s|they'?re) always (?:fine|ok|okay|allowed|good)|(?:fine|ok|okay|allowed|good) (?:every|each) time|every time|for good|permanently|until (?:i say otherwise|further notice)|(?:a )?(?:standing|blanket|open) (?:yes|permission)|my permission|(?:it'?s|that'?s|it is|that is) fine with him|no questions asked|any ?more)\b/;
const NOT_A_NO_LONG = /\b(?:i )?don'?t mind\b|\bno problem\b|\bnot a problem\b|\b(?:don'?t|dont|do not|doesn'?t|does not|won'?t|will not|never) (?:even |ever )?(?:have|need|has|needs|got) to (?:ask|check|wear a condom)\b|\bno need to (?:ask|check)\b|\bneedn'?t (?:ask|check)\b|\bdon'?t (?:even )?bother (?:asking|checking)\b|\bno more asking\b|\bstop asking\b|\bno questions asked\b|\bno (?:more )?condoms?\b|\b(?:just|but) not (?:bare(?:back)?|raw|anal|inside|without a condom)\b|\bunless i say otherwise\b/g;
const TRIGGER_NO = /\b(?:no|not|don'?t|dont|never|stop|wait|nope|nah|can'?t|cannot|won'?t|shouldn'?t|haven'?t)\b/;
const ONLY_NOW = /\b(?:just|only) (?:tonight|this once|this time|once|today|for tonight)\b|\bfor (?:tonight|now|today)\b|\bthis (?:one )?time only\b|\bone time\b|\bjust once\b|\bthis once\b|\b(?:for|just for|only for) (?:this|the next|the rest of the|a|one) (?:week|month|weekend|night|few days|days)\b|\bthis (?:week|month|weekend)\b/;
const HEDGE = /\b(?:maybe|perhaps|possibly|might|could|probably|i guess|i suppose|we'?ll see|not sure|let me think|think about|sleep on it|i'?d say|we'?ll talk)\b/;
const IF_RX = /\b(?:if|unless|as long as|provided|only when|on (?:one|the|a) condition|once (?:you|he|she|i|we|they))\b/;
const JOKE = /\b(?:lol|lmao|rofl|haha+|hehe+|jk|just kidding|kidding|joking|yeah right|as if|in your dreams|nice try|in my fantas(?:y|ies))\b|😂|🤣|😜|🙄|\/s\b/i;
const REPORTED = /\b(?:she|he|they|you) (?:said|says|wrote|writes|told|tells|texted|claims?)\b|\bi (?:laughed|remind(?:ed)?)\b|\bremember when\b/;
const WITH_YOU = /\b(?:give|gives|giving|blow|blows|suck|sucks|fuck|fucks|kiss|kisses) me\b|\bask (?:me )?to\b/;
const BARE_WORDS = /\b(?:bare(?:back)?|raw|no (?:more )?condoms?|without (?:a )?condoms?|condom ?less|condom off|unprotected|without protection|skin to skin|nothing between|(?:need|needs|have|has) to wear a condom)\b/;
const INSIDE_WORDS = /\b(?:inside(?: her| you| me)?|creampie|fill(?:s|ing)? her|cum in|come in(?:side)? her|finish(?:es|ing)? in)\b/;
/** The words that name each act in your own message (a trigger names its act, or answers her question about it) */
const ITEM_WORDS = {
    'kiss': /\bkiss(?:es|ing)?\b|\bmaking out\b|\bmake out\b/, 'hands': /\bhands?\b|\btouch(?:ing)?\b|\bhandjob\b|\bfinger(?:s|ing)?\b/,
    'her-mouth': /\bblow ?jobs?\b|\bblow him\b|\bsuck(?:ing)?\b|\boral\b|\bher mouth\b|\bgo(?:ing)? down on him\b|\bbj\b|\bhead\b/,
    'his-mouth': /\boral\b|\bhis mouth\b|\bgo(?:ing|es)? down on (?:her|you)\b|\beat(?:s|ing)? (?:her|you) out\b|\blick(?:s|ing)?\b/,
    'sex-condom': /\bsex\b|\bfuck(?:ing)?\b|\bsleep(?:ing)? with\b|\bcondoms?\b|\bgo(?:ing)? all the way\b/, 'sex-bare': BARE_WORDS, 'finish-inside': INSIDE_WORDS,
    'anal': /\banal\b|\bass\b|\bbutt\b/, 'toy': /\btoys?\b|\bvibrator\b|\bdildo\b|\bwand\b|\bplug\b/,
    'overnight': /\bovernights?\b|\b(?:stay|staying|spend|spending|sleep|sleeping) (?:the night|over)\b|\bsleepovers?\b/,
    'photos': /\bphotos?\b|\bpictures?\b|\bpics?\b|\bvideos?\b|\bselfies?\b/, 'second-man': /\b(?:second|another|other) (?:man|guy)\b|\bthreesome\b|\btwo (?:men|guys)\b/,
};
const namesAct = (q) => Object.values(ITEM_WORDS).some(rx => rx.test(q));
/** A sentence of your message that is only a no, a joke or a take-back ("Not.", "Kidding.") */
const LONE_NO = /^(?:not|no|nope|nah|not really|kidding|just kidding|jk|lol|not at all)$/;
export function standingTrigger(quote, user, { item = '', askedAbout = '', others = [] } = {}) {
    if (typeof quote !== 'string' || !quoted(quote, user)) return false;
    const q = QNORM(quote).trim();
    const sentence = sentenceOf(q, user);
    const all = ` ${q} ${QNORM(sentence)} `;
    const raw = String(user ?? '');
    if (/\?/.test(sentence) || JOKE.test(raw) || REPORTED.test(QNORM(raw))) return false;
    if (raw.split(/(?<=[.!?…\n])/).some(x => LONE_NO.test(QNORM(x).trim()))) return false;
    if (!LONG_TERM.test(q)) return false;
    const rest = all.replace(NOT_A_NO_LONG, ' ');
    if (TRIGGER_NO.test(rest) || ONLY_NOW.test(all) || HEDGE.test(all) || IF_RX.test(rest) || WITH_YOU.test(all)) return false;
    if (others.some(n => n && new RegExp(`\\b${esc(String(n).toLowerCase())}\\b`).test(all))) return false;
    if (ITEM_WORDS[item]?.test(q)) return true;
    // her question this reply answers was about exactly that act, and your words name no other (never bare or inside)
    return askedAbout === item && !['sex-bare', 'finish-inside'].includes(item) && !namesAct(q);
}
/** Kept name (the reviewer's scripts): the trigger */
export const standingQuote = standingTrigger;
/** For a standing yes, words that limit it to now or a time, hedge it, attach a condition, make a joke of it or take it back */
const STRICT_NOW = /\b(?:tonight|today|this (?:time|once|week|weekend|month)|just once|for now|next time|for (?:the )?(?:next|rest of the) (?:week|month|weekend|few days|night|days)|for (?:a|one) (?:week|month|night))\b/;
const STRICT_IF = /\b(?:if|as long as|provided|only with|only when|only if|once (?:you|he|she|i|we|they)|on (?:one|the|a) condition|but only|unless)\b/;
const STRICT_BACK = /\bask (?:me )?(?:again|first|next time|before|each time|every time)\b|\bnot any ?more\b|\bno longer\b|\bchanged my mind\b|\bcheck with me (?:first|again)\b|\bstill ask\b/;
/** A yes in the words of an answer to her question about from now on (a closed list: no long-term word needed, she asked it) */
const STANDING_AFFIRM = new RegExp(`${AFFIRM.source}|\\b(?:fine|allowed|permission|correct|that'?s right|exactly|i meant it|standing yes|blanket|good with (?:it|that)|cool with (?:it|that)|no need to (?:ask|check)|(?:don'?t|dont|do not|doesn'?t|never|won'?t) (?:even |ever )?(?:have|need) to (?:ask|check|wear a condom)|don'?t (?:even )?bother (?:asking|checking)|stop asking|no questions asked|without asking|whenever|any ?time|permanently|for good|he can)\\b`);
/**
 * The strictest check in the engine, for a standing yes (your answer to her question whether it is fine from now on): the
 * quote in your own last message with a yes from a closed list in it, and nowhere in your message (outside *actions*) a
 * limit to now or a time, a hedge, a condition, a joke, a take-back, a no-word, a question, reported words, an act with you,
 * one of her other men, an act other than the one she asked about (bare: no "with a condom"; inside: no "on you"), or a
 * yes plainly about something else.
 */
export function standingAnswer(quote, user, { item = '', others = [] } = {}) {
    if (typeof quote !== 'string' || !quoted(quote, user)) return false;
    const q = QNORM(quote).trim();
    const raw = String(user ?? '').replace(/\*[^*]*\*/g, ' ');
    const all = ` ${QNORM(raw)} `;
    if (!STANDING_AFFIRM.test(q)) return false;
    const sentences = raw.split(/(?<=[.!?…\n])/).filter(x => x.trim());
    // a question about it ("from now on?") is no answer; "Blowjobs? From now on, yes." is
    if (/\?/.test(sentenceOf(q, raw)) || sentences.some(x => /\?/.test(x) && (LONG_TERM.test(QNORM(x)) || STANDING_AFFIRM.test(QNORM(x)) || NO_WORD.test(QNORM(x))))) return false;
    if (JOKE.test(raw) || REPORTED.test(all) || WITH_YOU.test(all) || OFF_TOPIC.test(all)) return false;
    if (sentences.some(x => LONE_NO.test(QNORM(x).trim()))) return false;
    const rest = all.replace(NOT_A_NO_LONG, ' ');
    if (TRIGGER_NO.test(rest) || STRICT_NOW.test(all) || HEDGE.test(all) || YES_HEDGE.test(all) || STRICT_IF.test(rest)) return false;
    // "ask me again" and the like: only where it is plainly about another act ("Blowjobs are fine. Sex, still ask me.")
    if (sentences.some(x => { const t = ` ${QNORM(x)} `; if (!STRICT_BACK.test(t)) return false; const acts = Object.entries(ITEM_WORDS).filter(([, rx]) => rx.test(t)).map(([k]) => k); return !acts.length || acts.includes(item); })) return false;
    if (others.some(n => n && new RegExp(`\\b${esc(String(n).toLowerCase())}\\b`).test(all))) return false;
    const named = Object.entries(ITEM_WORDS).filter(([, rx]) => rx.test(all)).map(([k]) => k);
    if (named.length && !named.includes(item)) return false;
    if (item === 'finish-inside' && /\b(?:on (?:you|her|your)|outside|pull(?:s|ing)? out)\b/.test(all)) return false;
    if (item === 'sex-bare' && /\b(?:with (?:a )?condoms?|condom on)\b/.test(all)) return false;
    return true;
}
/** Your words that seem to take a standing yes back ("not any more", "ask me first again"): only a trigger for her question too */
const TAKE_BACK = /\b(?:not any ?more|no longer|ask (?:me )?(?:first|again|before)|check with me (?:first|again)|changed my mind|take (?:it|that) back|ask (?:me )?(?:each|every) time|back to asking)\b/;
export function takeBackQuote(quote, user) {
    if (typeof quote !== 'string' || !quoted(quote, user)) return false;
    const q = QNORM(quote).trim();
    return TAKE_BACK.test(q) || NO_WORD.test(` ${q} `.replace(NOT_A_NO, ' '));
}
/**
 * The Story part of one reply's sheet, checked: items only from the list; your answer only with its quote found in
 * your own last message (else none); on a Bull card there is no answer of yours. null when there is no sheet.
 */
export function readOutcome(part, { user = '', bull = false, toUser = false, askedAbout = '', others = [], follow = false } = {}) {
    if (!obj(part)) return null;
    const str = (x) => (typeof x === 'string' ? x.trim().toLowerCase() : '');
    const one = (x) => { const s = str(x); return SHEET_ITEMS.includes(s) ? s : ''; };
    const items = (x) => [...new Set((Array.isArray(x) ? x : []).map(one).filter(Boolean))];
    let answer = null;
    if (!bull && follow && obj(part.answer)) {
        // her question whether it is fine from now on: only "from now on" can make it standing, and only past the strictest
        // check; a yes for tonight is tonight's yes; anything else is nothing
        const kind = str(part.answer.is);
        const about = one(part.answer.about);
        const q = typeof part.answer.quote === 'string' ? part.answer.quote : '';
        let is = null;
        if (about && q) {
            if (['from now on', 'yes'].includes(kind) && standingAnswer(q, user, { item: LEDGER_OF[about] ?? about, others })) is = 'standing';
            else if (['from now on', 'yes', 'tonight only'].includes(kind) && quoted(q, user, { yes: true })) is = 'yes';
            else if (kind === 'no' && quoted(q, user)) is = 'no';
        }
        if (is) answer = { about, is, condition: '', quote: q.slice(0, 300) };
    } else if ((!bull || toUser) && obj(part.answer)) {
        const is = ANSWERS[str(part.answer.is)];
        const about = one(part.answer.about);
        if (is && about && typeof part.answer.quote === 'string' && quoted(part.answer.quote, user, { yes: is === 'yes', onlyIf: is === 'only-if' })) answer = { about, is, condition: typeof part.answer.condition === 'string' ? part.answer.condition.slice(0, 200) : '', quote: part.answer.quote.slice(0, 300) };
    }
    // a standing yes for one act with him, or your taking one back: your own words, checked (never on a Bull card, where
    // her boyfriend's answer is rolled)
    let standing = null;
    // (at home the same trigger comes as two short fields: the item and your words)
    const st0 = obj(part.standing) ? part.standing : typeof part.fromNowOn === 'string' && part.fromNowOn.trim() ? { about: part.fromNowOn, is: 'yes', quote: part.fromNowOnQuote } : null;
    if (!bull && st0) {
        const about = one(st0.about);
        const is = str(st0.is);
        const q = typeof st0.quote === 'string' ? st0.quote : '';
        if (about && LEDGER_OF[about] && q && (is === 'yes' ? standingTrigger(q, user, { item: LEDGER_OF[about], askedAbout, others }) : is === 'no' ? takeBackQuote(q, user) : false)) standing = { about: LEDGER_OF[about], is, quote: q.slice(0, 300) };
    }
    const w = str(part.withHim);
    const m = str(part.meeting);
    const meeting = ['on her way', 'on her way to him'].includes(m) ? 'way' : ['with him', 'with you'].includes(m) ? 'with' : m === 'no' ? 'no' : '';
    return { asked: one(part.asked), answer, standing, happened: items(part.happened), withBoyfriend: items(part.withBoyfriend), withYou: bull ? [] : items(typeof part.withYou === 'string' ? part.withYou.split(/[,;]/) : part.withYou).filter(k => HOME_ITEMS.includes(k)),
        bareRaised: str(part.bareRaised) === 'yes', where: typeof part.where === 'string' ? part.where.slice(0, 200) : '', withHim: WITH_HIM.includes(w) ? w : '',
        meeting, man: typeof part.man === 'string' ? part.man.trim().slice(0, 60) : '', ...(bull ? { bareYou: str(part.bareYou) === 'yes' } : {}) };
}
const LEDGER_OF = { kiss: 'kiss', hands: 'hands', 'her-mouth': 'her-mouth', 'his-mouth': 'his-mouth', toy: 'toy', 'sex-condom': 'sex-condom', 'sex-bare': 'sex-bare', anal: 'anal', 'finish-inside': 'finish-inside', overnight: 'overnight', photos: 'photos', 'second-man': 'second-man' };
/** The ledger takes what the sheet says actually happened: with him (other) and with her boyfriend (bf). Never agreement. */
/**
 * What happened, from the sheet: with the man of this meeting (key) or with her boyfriend. Returns what is new: a first
 * with this man (or with her boyfriend). meeting: this meeting's number; at: the message.
 */
export function noteHappened(L, outcome, key = null, { meeting = null, at = null, yes = {} } = {}) {
    const changed = [];
    const list = outcome?.happened ?? [];
    for (const i of list) {
        const k = LEDGER_OF[i];
        const e = k ? L[k] : null;
        if (!e) continue;
        if (key) {
            const m = manEntry(L, k, key);
            // how many meetings it happened in with him, and in how many after a yes that night (her own question about
            // bare or finishing inside from now on waits for two of those)
            if (Number.isInteger(meeting) && m.seen !== meeting) {
                m.seen = meeting;
                m.meetings = (m.meetings ?? 0) + 1;
                if (yes?.[k] === 'yes') m.yesMeetings = (m.yesMeetings ?? 0) + 1;
            }
            if (m.done) continue;
            // asked and answered: only when nothing needed asking then (a yes tonight, fine from now on, agreed, her arrangement
            // with a man who met her condition); else it only happened, and she asks before it happens again
            const free = (x) => ['yes', 'only-if'].includes(yes?.[x]) || withMan(L, x, key)?.standing === true || L[x]?.agreed === true || (x === 'sex-bare' && metCondition(L, key));
            Object.assign(m, { done: true, source: 'sheet', asked: free(k) ? 'yes' : 'none' }, Number.isInteger(meeting) ? { meeting } : {}, Number.isInteger(at) ? { at } : {});
            // sex without a condom with him is sex with him: next time sex is no first with him (never the other way round)
            if (k === 'sex-bare' && !list.includes('sex-condom')) {
                const c = manEntry(L, 'sex-condom', key);
                if (!c.done) Object.assign(c, { done: true, source: 'sheet', asked: free('sex-bare') || free('sex-condom') ? 'yes' : 'none' }, Number.isInteger(meeting) ? { meeting } : {}, Number.isInteger(at) ? { at } : {});
                L['sex-condom'].other = true;
            }
        } else if (e.other) continue;
        if (!e.other) {
            e.other = true;
            e.firstWith ??= 'other';
            e.source = 'sheet';
        }
        changed.push(k);
    }
    for (const i of outcome?.withBoyfriend ?? []) {
        const k = LEDGER_OF[i];
        const e = k ? L[k] : null;
        if (!e || e.bf) continue;
        e.bf = true;
        e.firstWith ??= 'bf';
        e.source = 'sheet';
        // "with you first": once it has happened with you, it is open again
        if (e.closedBy === 'bf-first') { e.agreed = null; delete e.closedBy; }
        changed.push(k);
    }
    return changed;
}

// ---------------------------------------------------------------------------------------------------- moving on
const LEVEL = { arrive: 0, foreplay: 1, redirect: 1, twist: 1, 'her-mouth': 2, 'his-mouth': 2, act: 3, position: 3, finish: 4 };
/** The beats that bring them closer (a reply at one of them, or at a beat that waited, is the meeting coming close) */
const CLOSER_KINDS = ['foreplay', 'her-mouth', 'his-mouth', 'act', 'position'];
const ITEM_LEVEL = { kiss: 1, undressed: 1, hands: 1, toy: 1, 'her-mouth': 2, 'his-mouth': 2, 'sex-condom': 3, 'sex-bare': 3, anal: 3, finished: 4, 'finish-inside': 4 };
const ITEM_TAG = { kiss: 'kiss', undressed: 'undress', hands: 'hands', toy: 'toy', 'her-mouth': 'oral_she', 'his-mouth': 'oral_him', 'sex-condom': 'penetration', 'sex-bare': 'penetration', anal: 'penetration', finished: 'finish', 'finish-inside': 'finish' };
/** The sheet items that show a first happened */
const SHOWS = { kiss: ['kiss'], hands: ['hands'], 'her-mouth': ['her-mouth'], 'his-mouth': ['his-mouth'], 'sex-condom': ['sex-condom', 'sex-bare'], 'sex-bare': ['sex-bare'], 'finish-inside': ['finish-inside'], anal: ['anal'], toy: ['toy'], overnight: ['overnight'], photos: ['photos'], 'second-man': ['second-man'] };
const MAIN = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom'];
/** Replies at an asking beat without an answer before that first simply doesn't happen tonight */
export const SET_ASIDE = 4;
const shown = (plan, first) => (SHOWS[first] ?? []).some(a => (plan.seen ?? []).includes(a));
/**
 * Moves the plan by one reply, from that reply's sheet (outcome; null: no sheet, nothing assumed). An asking beat moves
 * only on your answer as the sheet took it, quoted from your own message, after she has asked (normal card), or on the
 * reply in which she asks her boyfriend, his answer rolled (Bull card). Beats below what the story reached are done;
 * other beats move on after their turns.
 * @returns {{ outcome: string }}
 */
export function advance(deck, plan, arc, { outcome = null, messageId = null, rng = Math.random, bull = false, clock = null } = {}) {
    if (!plan || plan.over) return { outcome: 'none' };
    const happened = outcome?.happened ?? [];
    plan.seen = [...new Set([...(plan.seen ?? []), ...happened])];
    if (!bull) for (const b of plan.beats) if (b.kind === 'ask' && !b.again && !b.follow && b.done === null && shown(plan, b.first)) b.happened = true;
    const reached = Math.max(-1, ...happened.map(a => ITEM_LEVEL[a] ?? -1));
    const tags = happened.map(a => ITEM_TAG[a]).filter(Boolean);
    let res = 'stayed';
    const atAsk = plan.beats[plan.at]?.kind === 'ask';
    // (a meeting planned since her asks wait for the moment) a reply at a closer beat, or at one that waited, brings them closer
    if (plan.moment && (plan.heldAt === plan.at || CLOSER_KINDS.includes(plan.beats[plan.at]?.kind))) plan.closer = (plan.closer ?? 0) + 1;
    // her question held for the moment or the place: the reply doesn't count as asked; what the story went to still counts
    const heldAsk = atAsk && plan.heldAt === plan.at ? plan.beats[plan.at] : null;
    if (heldAsk) {
        plan.heldAt = null;
        res = 'held';
        // (a Bull card's leeway night: held a few notes with nothing reported, the night winds down; nothing is assumed)
        if (bull && plan.leeway && reached < 0 && (plan.holdCount ?? 0) >= holdCap(plan)) { windDown(plan, messageId); return { outcome: 'wound down' }; }
    } else if (atAsk) {
        res = askStep(deck, plan, arc, plan.beats[plan.at], { outcome, messageId, rng, bull, clock });
        if (res !== 'answered' && res !== 'told') return { outcome: res };
    }
    // Bull: what you already went to is not held back; asking about it becomes her telling her boyfriend afterwards,
    // and every lower beat is done (an asking beat that nothing ahead crosses any more goes with them)
    if (bull) {
        crossAsks(plan, messageId);
        if (reached >= 0) {
            const rest = plan.beats.slice(plan.at).filter(b => ['ask', 'after', 'branch', 'bare', 'inside'].includes(b.kind) || !((LEVEL[b.kind] ?? 99) < reached));
            const kept = rest.filter((b, i) => b.kind !== 'ask' || (i === 0 && b !== heldAsk) || !MAIN.concat('toy').includes(b.first) || rest.slice(i + 1).some(x => !['ask', 'after', 'branch'].includes(x.kind) && crossesOf(x, plan.bare).includes(b.first)));
            for (const b of plan.beats.slice(plan.at)) if (!kept.includes(b)) b.done ??= messageId;
            if (kept.length !== plan.beats.length - plan.at) { plan.beats.splice(plan.at, plan.beats.length, ...kept); plan.turns = 0; res = res === 'stayed' ? 'done' : res; }
        }
        if (heldAsk?.answer === 'crossed') res = 'told';
    }
    const ask = plan.beats.findIndex((b, i) => i >= plan.at && b.kind === 'ask');
    const limit = ask < 0 ? plan.beats.length : ask;
    let last = -1;
    for (let i = plan.at; i < limit; i++) {
        const b = plan.beats[i];
        if ((LEVEL[b.kind] ?? 99) < reached || (b.tag && tags.includes(b.tag))) last = i;
    }
    if (last >= plan.at) {
        for (let i = plan.at; i <= last; i++) plan.beats[i].done ??= messageId;
        plan.at = last + 1;
        plan.turns = 0;
        return { outcome: res === 'stayed' ? 'done' : res };
    }
    const b = plan.beats[plan.at];
    if (!atAsk && b && b.kind !== 'ask') {
        // a reply at a beat held for the place doesn't count; otherwise it moves on after its turns (an act gets one more)
        if (plan.heldAt === plan.at) {
            plan.heldAt = null;
            if (bull && plan.leeway && (plan.holdCount ?? 0) >= holdCap(plan)) { windDown(plan, messageId); return { outcome: 'wound down' }; }
            return { outcome: 'held' };
        }
        plan.turns++;
        if (plan.turns >= (b.tag ? (b.min ?? 1) + 1 : (b.min ?? 1))) { b.done = messageId; plan.at++; plan.turns = 0; res = 'done'; }
    }
    return { outcome: res };
}
/**
 * A Bull card's leeway night: held notes in a row one beat may take before the night winds down: three while her own step waits
 * for something to have happened tonight, eight while she waits for somewhere the two of you can be alone
 */
const HOLD_CAP = 3;
const HOLD_CAP_PLACE = 8;
const holdCap = (plan) => (plan.heldFor === 'closer' ? HOLD_CAP : HOLD_CAP_PLACE);
/**
 * A Bull card's leeway night held at one beat for that many notes with nothing reported: nothing is assumed to have happened;
 * what was still to come tonight goes (steps of her own included, so nothing of it is owed him), and the night winds down
 * to its end as one that went no further, said as her own choice
 */
function windDown(plan, messageId) {
    // (later moments that would still bring something, staying the night or another round, go with the rest)
    for (let i = plan.beats.length - 1; i >= plan.at; i--) {
        const b = plan.beats[i];
        if (!['after', 'branch', 'later'].includes(b.kind) || (b.kind === 'later' && crossesOf(b, plan.bare).length)) plan.beats.splice(i, 1);
    }
    if (obj(plan.own)) for (const k of Object.keys(plan.own)) if (!shown(plan, k)) delete plan.own[k];
    plan.capped ??= 'tonight';
    plan.capBy ??= 'pace';
    if (plan.how === 'all') plan.how = 'capped';
    Object.assign(plan, { woundDown: messageId, turns: 0, heldAt: null, holdCount: 0 });
}
/**
 * Staying the night is asked before the night: once it is morning or a later day, that question is gone; and any question
 * of the night is gone by the next morning
 */
function nightPast(plan, beat, clock) {
    if (!clock || clock.from === 'start' || beat?.kind !== 'ask') return false;
    const later = Number.isInteger(plan.day) && clock.day > plan.day;
    return (later && clock.part === 'morning') || (beat.first === 'overnight' && (clock.part === 'morning' || later));
}
/** One reply at an asking beat */
function askStep(deck, plan, arc, beat, { outcome, messageId, rng, bull, clock = null }) {
    const earlier = beat.turns ?? 0;
    if (nightPast(plan, beat, clock)) {
        setAside(deck, plan, arc, beat, messageId);
        return 'set aside, the night is past';
    }
    beat.turns = earlier + 1;
    // (her question about going without a condom, him finishing inside, or whether she understood you about one: your yes
    // counts only when she had asked in an earlier reply, never words of yours written before her question)
    const askedBefore = beat.asked === true;
    if (outcome?.asked === beat.first) beat.asked = true;
    else if (outcome && earlier === 0) beat.asked = false;
    // Bull: she asked him in this reply and his answer, given in the note, is a no or not yet: kept as every no is (below),
    // even when the act was already seen tonight; never passed as crossed or told
    const bullNo = bull && !beat.toUser && !beat.follow && outcome?.asked === beat.first && ['no', 'notyet'].includes(heldAnswer(beat.first, beat.partner?.answer ?? 'notyet'));
    if (beat.again && shown(plan, beat.first) && outcome?.answer?.about !== beat.first && !bullNo) {
        // it happened again before she checked: nothing to confess, it was not new with him; passed as crossed
        beat.answer = 'crossed';
        beat.done = messageId;
        plan.at = plan.beats.indexOf(beat) + 1;
        plan.turns = 0;
        return 'told';
    }
    if (beat.follow) return followStep(plan, arc, beat, { outcome, messageId, bull, earlier, askedBefore });
    const fixed = ['bf-first', 'stays-ours'].includes(beat.who) ? beat.who : null;
    if (fixed) {
        // her own decision, told in that reply: the first stays closed tonight
        branchOn(deck, plan, arc, beat, fixed, rng, bull);
        // (a leeway night: tonight stays at what was agreed, by her own decision: nothing new of her own, no staying, no move)
        if (bull && plan.leeway) { holdBackTonight(plan); plan.stopBy ??= 'her'; }
        beat.done = messageId;
        plan.at = plan.beats.indexOf(beat) + 1;
        plan.turns = 0;
        return 'branch';
    }
    let answer = null;
    if (bull && !beat.toUser) {
        if (shown(plan, beat.first) && !bullNo) { tell(plan, beat, messageId); return 'told'; }
        // (already seen when she asked: her telling you once she is with you is not owed for it, as when it was passed as told)
        if (shown(plan, beat.first)) beat.wasSeen = true;
        if (outcome?.asked === beat.first) answer = beat.partner?.answer ?? 'notyet';
    } else {
        // your own answer, after she has asked (the sheet said so), about exactly that; for the heaviest questions only once
        // she had asked in an earlier reply
        const a = outcome?.answer;
        const heavy = ['sex-bare', 'finish-inside'].includes(beat.first) || beat.toUser;
        if (a && a.about === beat.first && earlier >= 1 && beat.asked === true && (!heavy || askedBefore)) answer = a.is;
        // your standing yes for him came in this reply: her question is answered
        if (!answer && !beat.toUser && withMan(arc.ledger, beat.first, plan.manKey)?.standing === true) answer = 'yes';
        // it already happened before she asked: she tells you honestly and asks how you feel about it; the question stays
        // open until your own answer comes through the form, as any other (never passed by itself)
        if (!answer && shown(plan, beat.first)) beat.happened = true;
    }
    if (beat.toUser && beat.stay) {
        // (her question whether she may stay: your words before it never count; after it, a clear yes about it in the form, or she
        // goes home)
        if (earlier < 1) return 'waiting';
        const a = outcome?.answer;
        const said = a?.about === 'overnight' ? a.is : null;
        return stayAnswered(plan, arc, beat, said === 'yes' ? 'yes' : ['no', 'notyet'].includes(said) ? said : 'none', { messageId });
    }
    if (beat.toUser) {
        // on a Bull card, whether you met her condition: your own yes marks it in the ledger; anything else, a condom
        beat.answer = answer ?? (beat.turns >= SET_ASIDE ? 'none' : null);
        if (!beat.answer) return 'waiting';
        beat.done = messageId;
        plan.at = plan.beats.indexOf(beat) + 1;
        plan.turns = 0;
        // (a leeway night: her question to you about your earlier no)
        if (beat.yourNo) return yourNoAnswered(deck, plan, arc, beat, answer, { rng, messageId });
        if (answer === 'yes') {
            // you said you met it: kept for the chat (only your own words can say so); bare with you is then her arrangement,
            // still asked as a first with you (her boyfriend's answer, rolled), then hers to plan
            const L = arc.ledger;
            plan.bareMet = true;
            L['sex-bare'].met = [...new Set([...(Array.isArray(L['sex-bare'].met) ? L['sex-bare'].met : []), 'you'])];
            L['sex-bare'].metAt = messageId;
            const need = askNeed(arc, 'sex-bare', 'you', { card: { bare: 'agreed-if' } });
            if (need === null) plan.bare = true;
            // (a leeway night: rarely her own call, not cleared with him; you raised it, so tonight is without)
            else if (need !== 'closed' && plan.leeway && plan.bareYou === true && bareBend(deck, { bull: true, bare: 'agreed-if', partner: beat.bfName ?? '', bareCondition: beat.condition ?? '' }, plan, L, 'you', rng)) Object.assign(plan, { bare: true, bareBent: true, own: { ...(plan.own ?? {}), 'sex-bare': 'bare' } });
            else if (need !== 'closed') plan.beats.splice(plan.at, 0, makeAsk(deck, L, 'sex-bare', { rng, bull: true, memory: {}, place: null, card: null, key: 'you', again: need === 'again', leeway: !!plan.leeway }));
        }
        return answer === 'yes' ? 'answered' : 'branch';
    }
    // a standing yes comes only from the answer to her own question about it (followStep): anything else here is a yes
    if (answer === 'standing') answer = 'yes';
    if (answer === 'only-if' && ['sex-bare', 'finish-inside'].includes(beat.first)) answer = 'no';
    // (a leeway night: a step her boyfriend wanted asked first is asked once; whatever he answers, that is done)
    const lee = bull && !!plan.leeway && !beat.toUser && !beat.follow;
    if (lee && ['no', 'notyet', 'yes', 'only-if'].includes(answer)) { const m0 = withMan(arc.ledger, beat.first, plan.manKey ?? null); if (m0) delete m0.askFirst; }
    if (answer === 'no' || answer === 'notyet') {
        beat.answer = answer;
        // kept for him: no note offers or directs it, nor calls it fine, until her next question about it gets a clear yes
        noteRefusal(arc, beat.first, plan.manKey ?? null, { is: answer, at: messageId, meeting: plan.n ?? null, by: lee ? 'bf' : null });
        branchOn(deck, plan, arc, beat, answer, rng, bull, bull ? 'bf' : null);
        // (a leeway night: after his no, tonight stays at what was agreed; she starts nothing new of her own)
        if (lee) holdBackTonight(plan);
        // a leeway night: whether she later goes behind this no of his (never tonight), rolled once now
        if (lee) {
            const m = withMan(arc.ledger, beat.first, plan.manKey ?? null);
            if (obj(m?.no)) {
                m.no.bend = rng() < LEE(deck, 'behindNo', 0.125) * (BARE_PAIR.includes(beat.first) ? LEE(deck, 'bareBend', 0.1) : 1);
                // (the night he said it, by the clock)
                if (clockDayOf(clock) !== null) m.no.day = clockDayOf(clock);
            }
        }
        beat.done = messageId;
        plan.at = plan.beats.indexOf(beat) + 1;
        plan.turns = 0;
        return 'branch';
    }
    if (answer === 'yes' || answer === 'only-if') {
        beat.answer = answer;
        noteYes(arc.ledger, beat.first, plan.manKey ?? null);
        arc.yes[beat.first] = answer;
        if (answer === 'only-if') arc.conditions = [...(arc.conditions ?? []), { first: beat.first, condition: bull ? '' : (outcome?.answer?.condition ?? '') }];
        // (his yes never goes past your own no to going without: the night stays with a condom)
        if (beat.first === 'sex-bare' && answer === 'yes' && !(bull && withMan(arc.ledger, 'sex-bare', plan.manKey ?? null)?.no?.by === 'you')) { plan.bare = true; plan.bareCondition = beat.condition ?? ''; }
        beat.done = messageId;
        plan.at = plan.beats.indexOf(beat) + 1;
        plan.turns = 0;
        plan.yesFor = bull ? null : beat.first;
        return 'answered';
    }
    if (beat.turns >= SET_ASIDE) {
        setAside(deck, plan, arc, beat, messageId);
        return beat.happened ? 'contradicted, set aside' : 'set aside, no answer';
    }
    return beat.happened ? 'contradicted' : 'waiting';
}
/**
 * Her own question whether an act with one man should just be fine from now on (her follow-up, or her check that she
 * understood your words): your answer read like every other one (the sheet's answer, your words quoted, a strict yes,
 * after she asked, about exactly that), or her boyfriend's rolled one on a Bull card. A yes is a standing yes for that act
 * and that man (and, if it is no first with him, tonight's yes); a no keeps her asking, takes back a standing yes, and she
 * never raises it again for that act and man; anything else changes nothing. Nothing about tonight branches on it.
 */
function followStep(plan, arc, beat, { outcome, messageId, bull, earlier, askedBefore = true }) {
    let answer = null;
    if (bull) {
        if (outcome?.asked === beat.first) answer = beat.partner?.answer ?? 'notyet';
    } else {
        // (only once she had asked in an earlier reply: never words of yours written before her question)
        const a = outcome?.answer;
        if (a && a.about === beat.first && earlier >= 1 && beat.asked === true && askedBefore) answer = a.is;
    }
    if (!answer && beat.turns < SET_ASIDE) return 'waiting';
    settleFollow(plan, arc, beat, answer ?? 'none', messageId, { bull, quote: outcome?.answer?.quote ?? '' });
    return answer ? 'answered' : 'set aside, no answer';
}
/** What her question about from now on comes to (also for your short no to it, read in your own message) */
function settleFollow(plan, arc, beat, answer, messageId, { bull = false, quote = '' } = {}) {
    const L = arc.ledger;
    const key = beat.man ?? plan.manKey ?? null;
    beat.answer = answer;
    beat.done = messageId;
    plan.at = plan.beats.indexOf(beat) + 1;
    plan.turns = 0;
    const m = key ? manEntry(L, beat.first, key) : null;
    if (!m || m.by === 'you') return;
    // sex without a condom and finishing inside: your long-term yes is asked once more, in her next reply, before it stands
    if (answer === 'standing' && !bull && ['sex-bare', 'finish-inside'].includes(beat.first) && !beat.second && m.standing !== true) {
        plan.beats.splice(plan.at, 0, { ...structuredClone(beat), done: null, answer: null, turns: 0, asked: null, second: true, _seen: undefined });
        return;
    }
    // a yes of any kind to her question about it with him: your earlier no to it is lifted, and done with him it is settled
    if (answer === 'yes' || answer === 'standing') noteYes(L, beat.first, key);
    if (answer === 'yes' && !bull) {
        // a yes for tonight only: tonight's yes (if it is no first with him), and she keeps checking
        if (m.done && key === plan.manKey) {
            arc.yes[beat.first] = 'yes';
            plan.beats = plan.beats.filter((b, i) => i < plan.at || !(b.kind === 'ask' && b.again && b.first === beat.first && b.done === null));
        }
        if (m.offered !== 'no') m.offered = 'later';
        return;
    }
    if (answer === 'yes' || answer === 'standing') {
        if (m.standing !== true) {
            Object.assign(m, { standing: true, by: bull ? 'rolled' : 'sheet', standingAt: messageId }, bull ? {} : { quote: String(quote).slice(0, 300) });
            plan.lastStanding = { about: beat.first, is: 'yes', man: key };
        }
        m.offered = 'yes';
        // done with him before: tonight's yes too, and her light check later tonight goes (a first with him is still asked)
        if (m.done && key === plan.manKey) {
            arc.yes[beat.first] = 'yes';
            plan.beats = plan.beats.filter((b, i) => i < plan.at || !(b.kind === 'ask' && b.again && b.first === beat.first && b.done === null));
        }
    } else if (answer === 'no') {
        if (m.standing === true) { Object.assign(m, { standing: null, by: null, standingAt: messageId }); plan.lastStanding = { about: beat.first, is: 'no', man: key }; }
        m.offered = 'no';
    } else if (answer !== 'none') m.offered = m.offered === 'no' ? 'no' : 'later';
}
/** Bull: an asking beat for a first you already went to is done; she tells her boyfriend honestly afterwards */
function tell(plan, beat, messageId) {
    beat.done = messageId;
    beat.answer = 'crossed';
    if (!beat.again) plan.tellAfter = [...new Set([...(plan.tellAfter ?? []), beat.first])];
    plan.at = plan.beats.indexOf(beat) + 1;
    plan.turns = 0;
}
function crossAsks(plan, messageId) {
    for (let i = plan.beats.length - 1; i >= plan.at; i--) {
        const b = plan.beats[i];
        if (b.kind !== 'ask' || b.follow || b.done !== null || !shown(plan, b.first)) continue;
        if (i === plan.at) tell(plan, b, messageId);
        else { plan.beats.splice(i, 1); if (!b.again) plan.tellAfter = [...new Set([...(plan.tellAfter ?? []), b.first])]; }
    }
}
/** Every later beat that crosses this first goes (a finish stays, plain); the rest of tonight goes on */
function dropCrossing(plan, first, from) {
    for (let i = plan.beats.length - 1; i >= from; i--) {
        const b = plan.beats[i];
        if (['after', 'branch', 'arrive'].includes(b.kind)) continue;
        const hit = b.kind === 'ask' ? b.first === first : crossesOf(b, plan.bare).includes(first) || (first === 'sex-bare' && b.kind === 'inside');
        if (!hit) continue;
        if (b.kind === 'finish') b.item = { id: 'card-finish', text: '' };
        else plan.beats.splice(i, 1);
    }
    if (first === 'sex-bare' || first === 'finish-inside') {
        if (first === 'sex-bare') plan.bare = false;
        for (const b of plan.beats) if (b.kind === 'finish' && (BARE_RX.test(b.item?.text ?? '') || INSIDE_RX.test(b.item?.text ?? ''))) b.item = { id: 'card-finish', text: '' };
    }
}
/** No answer after asking: that first and everything crossing it is taken out; the night goes on inside what was agreed */
function setAside(deck, plan, arc, ask, messageId) {
    const at = plan.beats.indexOf(ask);
    ask.done = messageId;
    ask.answer = 'none';
    if (MAIN.includes(ask.first) && !ask.again) {
        const rest = plan.beats.slice(at + 1);
        const cut = rest.findIndex(b => b.kind !== 'after' && crossesOf(b, plan.bare).includes(ask.first));
        const keep = cut < 0 ? rest : rest.slice(0, cut).concat(rest.filter(b => b.kind === 'after'));
        plan.beats.splice(at + 1, plan.beats.length, ...keep);
    } else dropCrossing(plan, ask.first, at + 1);
    plan.setAside = [...(plan.setAside ?? []), ask.first];
    plan.at = at + 1;
    plan.turns = 0;
}
/** The branches a card draws from: a normal card all of them as before; a Bull card, with a deck that has its own (each saying whose no it was), only those */
function branchItems(deck, bull) {
    const all = deck.tables.answerBranch ?? [];
    const own = bull ? all.filter(x => x?.when?.mode?.includes('with')) : [];
    return own.length ? own : all;
}
/** A no, a not-yet, "with me first" or "it stays ours": the rest of tonight is its own branch, never a punishment */
function branchOn(deck, plan, arc, ask, answer, rng, bull, whose = null) {
    const at = plan.beats.indexOf(ask);
    const kind = ['notyet', 'no', 'bf-first', 'stays-ours'].includes(answer) ? answer : 'no';
    arc.declined[ask.first] = (arc.declined[ask.first] ?? 0) + 1;
    // (a leeway night: whose no turned it, for the notes after it)
    if (plan.leeway && whose) plan.stopBy = whose;
    // her own decision: a no that stands (it stays theirs; or with her boyfriend first: open again once it has happened
    // with him, which on a Bull card her boyfriend's roll says, a few meetings later)
    if (kind === 'stays-ours' || kind === 'bf-first') Object.assign(arc.ledger[ask.first], { agreed: false, closedBy: kind, source: 'her' }, kind === 'bf-first' && bull ? { reopenAt: (plan.n ?? 0) + 1 + Math.floor(rng() * 3) } : {});
    // a no to her light check about something done with him before: only that is off tonight, the night goes on
    // (a Bull card: whose no it was, so the note always says so; her own decisions are hers)
    const b = draw(branchItems(deck, bull).filter(x => !ask.again || !x.home), { rng, ctx: { answer: kind, mode: bull ? 'with' : 'away', ...(bull && whose ? { whose } : {}) } }) ?? { id: 'branch', text: '' };
    const branch = { kind: 'branch', item: b, min: 1, done: null };
    if ((MAIN.includes(ask.first) && !ask.again) || b.home) {
        // tonight goes no further: the branch, and its own aftermath (she comes home: nothing after it but that); her check
        // whether she understood your words about from now on waits for the next meeting with him
        plan.carry = [...(plan.carry ?? []), ...plan.beats.slice(at + 1).filter(x => x.confirm && x.done === null).map(x => ({ about: x.first, is: x.wants, man: x.man }))];
        plan.beats.splice(at + 1, plan.beats.length, branch,
            { kind: 'after', item: draw(deck.tables.aftermath, { rng, ctx: { after: 'branch', mode: bull ? 'with' : 'away' } }) ?? { id: 'branch-after', text: '' }, min: 1, done: null, branch: true, home: !!b.home });
        plan.how = kind;
        return;
    }
    // bare, inside her, a toy, anal: every later beat that crosses it is dropped; tonight goes on with what was agreed
    plan.beats.splice(at + 1, 0, branch);
    dropCrossing(plan, ask.first, at + 2);
}
/** Your short no or stop with no question pending: the night stops where it is, as its own branch */
function stopNight(deck, plan, arc, kind, rng, bull) {
    // (your no or stop: on a Bull card the note says it was yours)
    const b = draw(branchItems(deck, bull), { rng, ctx: { answer: kind, mode: bull ? 'with' : 'away', ...(bull ? { whose: 'you' } : {}) } }) ?? { id: 'branch', text: '' };
    plan.beats.splice(plan.at, plan.beats.length, { kind: 'branch', item: b, min: 1, done: null },
        { kind: 'after', item: draw(deck.tables.aftermath, { rng, ctx: { after: 'branch', mode: bull ? 'with' : 'away' } }) ?? { id: 'branch-after', text: '' }, min: 1, done: null, branch: true, home: !!b.home });
    plan.how = kind;
    plan.turns = 0;
    if (plan.leeway) plan.stopBy = 'you';
}
/**
 * You raised bare in a running meeting (or the sheet saw her condition reached). Allowed with him without asking (a
 * standing yes for him, your own setting, tonight's yes, her arrangement with a man who met her condition): tonight is
 * without. Else an asking beat about exactly that, next: a first with him, or her light check again.
 */
function askBare(deck, card, state, rng) {
    const p = state.plan;
    const L = state.arc.ledger;
    const key = manKey(state.man);
    const need = askNeed(state.arc, 'sex-bare', key, { card });
    if (!p || p.over || p.bare || need === 'closed') return false;
    // (a Bull card: your own no to going without stands, from tonight or an earlier night: she asks nobody about it, and the
    // night stays with a condom; only your own yes, or your own message going there, lifts it)
    if (card.bull && withMan(L, 'sex-bare', key)?.no?.by === 'you') return false;
    if (!['all', 'capped'].includes(p.how) || p.beats.some((b, i) => i >= p.at && b.kind === 'ask' && b.first === 'sex-bare')) return false;
    if (!p.beats.some((b, i) => i >= p.at && ['act', 'position', 'finish'].includes(b.kind))) return false;
    const met = card.bare === 'agreed-if' && metCondition(L, key);
    if (need === null && (card.bare === 'ask' || met)) {
        p.bare = true;
        p.bareStanding = state.arc.yes?.['sex-bare'] !== 'yes' && !met;
        p.bareMet = p.bareMet || met;
        if (p.bareStanding && card.bare === 'ask' && card.bareCondition) p.bareCondition = card.bareCondition;
        return true;
    }
    // a Bull card's leeway night: rarely her own call, not cleared with him (decided once a night); your message raised it, so
    // tonight is without (her own condition, if she has one, still holds in the note)
    if (card.bull && p.leeway && (card.bare === 'ask' || met)) {
        // (only once your own message went there; her condition being reached alone is her question to him, as before)
        if (p.bareBend === undefined && p.bareYou === true) p.bareBend = bareBend(deck, card, p, L, key, rng);
        if (p.bareBend && p.bareYou === true) {
            Object.assign(p, { bare: true, bareBent: true, own: { ...(obj(p.own) ? p.own : {}), 'sex-bare': 'bare' } });
            if (card.bare === 'ask' && card.bareCondition) p.bareCondition = card.bareCondition;
            return true;
        }
        // her own wish tonight, not cleared with him: it waits for your own message, a condom until then
        if (p.bareBend) return false;
    }
    let a = null;
    if (card.bare === 'ask' || met) a = makeAsk(deck, L, 'sex-bare', { rng, bull: card.bull, memory: state.memory, place: state.place, card, key, again: need === 'again', leeway: !!p.leeway });
    else if (card.bare === 'agreed-if' && card.bull && !p.metAsked) {
        // her standing arrangement: whether you met her condition is asked of you, in her words, never assumed (once a meeting)
        a = { ...makeAsk(deck, L, 'sex-bare', { rng, bull: true, memory: state.memory, place: state.place, card, key }), toUser: true, condition: card.bareCondition, partner: null, who: 'may-i', ...(p.leeway ? { bfName: card.partner || '' } : {}) };
        p.metAsked = true;
    }
    if (!a) return false;
    a.raised = true;
    const cur = p.beats[p.at];
    p.beats.splice(cur?.kind === 'ask' ? p.at + 1 : p.at, 0, a);
    if (cur?.kind !== 'ask') p.turns = 0;
    p.firsts.push('sex-bare');
    return true;
}

// ---------------------------------------------------------------------------------------------------- the note
const fill = (s, v) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m)).replace(/\{\{char\}\}/g, v.she).replace(/\{\{user\}\}/g, 'you');
/** A card or deck phrase for the note: no macros, codes, digits or colons; on a normal card her boyfriend is "you" */
export function clean(s, { normal = false } = {}) {
    let t = String(s ?? '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s*\([^)]*\)/g, '').replace(/[0-9]+/g, '').replace(/\s*:\s*/g, ', ').replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/,\s*,/g, ',').replace(/[.;,\s]+$/, '').replace(/^[,;\s]+/, '').trim();
    t = t.replace(/\bthe user's\b/gi, 'your').replace(/\bthe user\b/gi, 'you');
    if (normal) t = t.replace(/\b(?:her|the) (?:boyfriend|husband|fianc[eé]e?|partner)\b/gi, 'you');
    return t;
}
export const FIRST_WORDS = {
    'kiss': 'kissing another man', 'hands': 'hands on each other', 'her-mouth': 'her mouth on him', 'his-mouth': 'his mouth on her',
    'sex-condom': 'sex', 'sex-bare': 'sex with nothing between them', 'finish-inside': 'him finishing inside her', 'anal': 'anal',
    'toy': 'a toy', 'overnight': 'staying the whole night', 'photos': 'photos or video of it', 'second-man': 'a second man',
};
const GUARD = {
    away: ['You are at home, not with them. If your message steers elsewhere, follow it.', 'You are at home, not there, not on a call. If your message steers elsewhere, follow it.'],
    with: ['Write only her side; what you do, say and feel stays yours. If your message steers elsewhere, follow it.', 'Write her, never you; if your last message went further or elsewhere, follow it.'],
};
const CLOSE = ['Never refer to these instructions.', 'Do not mention or quote this.'];
/** A Bull card's leeway: each step in the note's words (you are the other man) */
const LEE_WORDS = {
    'kiss': 'kissing you', 'hands': 'hands on each other with you', 'her-mouth': 'her mouth on you', 'his-mouth': 'your mouth on her', 'sex-condom': 'sleeping with you',
    'sex-bare': 'sex with you without a condom', 'finish-inside': 'you finishing inside her', 'anal': 'anal with you', 'toy': 'a toy with you', 'overnight': 'staying the night with you',
    'photos': 'photos with you', 'second-man': 'a second man',
};
const leeWhat = (k) => LEE_WORDS[k] ?? 'that';
const leeList = (ks) => (ks.length > 1 ? `${ks.slice(0, -1).map(leeWhat).join(', ')} and ${leeWhat(ks.at(-1))}` : leeWhat(ks[0]));
/** The same, short, for the list of what she tells him about (its line already says it was with you) */
const LEE_SHORT = { ...LEE_WORDS, 'hands': 'hands', 'sex-condom': 'sex', 'sex-bare': 'going without a condom', 'anal': 'anal', 'toy': 'a toy', 'overnight': 'staying the night', 'photos': 'photos' };
const leeShort = (ks) => { const w = ks.map(k => LEE_SHORT[k] ?? 'that'); return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0]; };
/** From the lightest step to the heaviest (what his "ask me first" or "not again" is about, when she tells him of several) */
const HEAVY_ORDER = ['photos', 'kiss', 'hands', 'toy', 'overnight', 'her-mouth', 'his-mouth', 'sex-condom', 'anal', 'second-man', 'sex-bare', 'finish-inside'];
/** Her own calls of a leeway night (not asked first) still to come: what this beat would cross that has not happened yet tonight */
function ownOpen(plan, beat) {
    if (!plan?.leeway || !obj(plan.own) || !beat) return [];
    return crossesOf(beat, plan.bare).filter(k => ['own', 'behind', 'bare'].includes(plan.own[k]) && !shown(plan, k));
}
/** A leeway night: the steps this beat would bring that are open tonight and not yet happened (her own call, or his yes tonight) */
function stepsOpen(state, beat) {
    const plan = state.plan;
    if (!plan?.leeway || !beat) return [];
    return crossesOf(beat, plan.bare).filter(k => !shown(plan, k) && (['own', 'behind', 'bare'].includes(plan.own?.[k]) || (['yes', 'only-if'].includes(state.arc?.yes?.[k]) && !withMan(state.arc.ledger, k, plan.manKey)?.done)));
}
/** Her own move toward a step open tonight, from the deck's herMove (her side only; you stay free to answer) */
function herMoveLine(deck, k, v) {
    const all = (Array.isArray(deck.tables.herMove) ? deck.tables.herMove : []).filter(i => obj(i) && typeof i.with === 'string');
    const m = all.find(i => i.first === k) ?? all.find(i => !i.first);
    return m ? `${cap(clean(fill(m.with, v)))}.` : '';
}
/**
 * A Bull card's leeway: what she did without clearing it with her boyfriend first, told to him (where: 'night', the same night
 * while with you; 'arrive', by text before a later meeting with you; 'home' or 'between', at home). His reaction is rolled
 * (deck bfReaction; harder after going behind his no or without a condom), its own roll per telling. A reaction that holds
 * something back ("ask me first next time", "not again") is about the heaviest step told and is always told to you in a full
 * sentence naming him; otherwise, with you, she tells you what he said or keeps it to herself (askTell's told). null when
 * nothing is owed. commit(): kept as told (only once its lines are in a note), what he said kept for each step.
 */
function owedTelling(deck, card, state, { where = 'home', messageId = null, max = 3 } = {}) {
    if (!card?.bull || !Array.isArray(state?.arc?.owed) || !state.arc.owed.length) return null;
    // (what you corrected away, "with you: no", is no longer owed him)
    state.arc.owed = state.arc.owed.filter(e => !obj(e) || withMan(state.arc.ledger, e.k, 'you')?.done === true);
    const owed = state.arc.owed;
    if (!owed.length) return null;
    const plan = state.plan && !state.plan.over ? state.plan : null;
    // (with you, never about a step that got a no tonight, yours or his: that she tells him at home)
    const closedTonight = (k) => (where === 'night' || where === 'arrive') && obj(state.arc?.no) && state.arc.no[k] === true;
    // (at most three steps at a time, the oldest first, fewer where a note has less room: a telling stays short; the rest comes next)
    const due = owed.filter(e => obj(e) && LEDGER.includes(e.k) && !closedTonight(e.k) && (where === 'night' ? !!plan && e.n === (plan.n ?? null) : where === 'arrive' ? !!plan && e.n !== (plan.n ?? null) : true)).slice(0, Math.max(1, max));
    if (!due.length) return null;
    const P = card.partner || 'her boyfriend';
    const v = { she: card.name, partner: P, him: 'you' };
    const hard = (e) => e.how === 'behind' || e.how === 'bare' || BARE_PAIR.includes(e.k);
    const bend = due.some(hard);
    const e0 = due[0];
    const rng = seededRandom(hash32(`${state.seed}|told|${e0.n}|${e0.k}|${e0.at}`));
    const r = draw((deck.tables.bfReaction ?? []).filter(obj), { rng, ctx: { lean: bend ? 'bend' : 'plain' } }) ?? { id: 'r-default', effect: 'settle', with: '{partner} takes it calmly and says it is fine' };
    const pool = bend ? due.filter(hard) : due;
    const heavy = pool.reduce((a, e) => (HEAVY_ORDER.indexOf(e.k) > HEAVY_ORDER.indexOf(a.k) ? e : a), pool[0]);
    const restrict = ['askFirst', 'notAgain'].includes(r.effect);
    const ks = [...new Set(due.map(e => e.k))].sort((a, b) => HEAVY_ORDER.indexOf(a) - HEAVY_ORDER.indexOf(b));
    const how = due.every(e => e.how === 'behind') ? 'done behind his no' : due.some(e => e.how === 'behind') ? 'not cleared with him before, part of it behind his no' : 'not cleared with him before';
    const lead = where === 'night' ? `She texts ${P} now about ${leeShort(ks)}, ${how}.`
        : where === 'arrive' ? `First she texts ${P} about ${leeShort(ks)}, ${how}.`
            : `She tells ${P} about ${leeShort(ks)}, ${how}.`;
    const what = LEE_SHORT[heavy.k] ?? leeWhat(heavy.k);
    const withYou = where === 'night' || where === 'arrive';
    // what holds you two back she always tells you, naming him (in the same sentence as his reaction); the rest, with you, she
    // tells or keeps (its own roll)
    const reaction = `${cap(clean(fill(r.with ?? r.text ?? '', { ...v, what })))}${restrict ? `, and she ${withYou ? 'tells' : 'texts'} you so plainly, naming ${P}` : ''}.`;
    const keepRoll = draw((Array.isArray(deck.tables.askTell) ? deck.tables.askTell : []).filter(i => obj(i) && typeof i.told === 'string'), { rng });
    const you = !restrict && withYou && keepRoll ? `${cap(clean(fill(keepRoll.told, v)))}.` : '';
    const lines = { tell: `${lead} ${reaction}`, you };
    const commit = () => {
        const L = state.arc.ledger;
        for (const e of due) {
            const m = manEntry(L, e.k, 'you');
            const hit = restrict && e === heavy;
            m.told = { r: r.id, at: Number.isInteger(messageId) ? messageId : null, n: Number.isInteger(e.n) ? e.n : null };
            if (!hit) {
                if (m.done) m.asked = 'told';
                if (obj(m.no) && m.no.by === 'bf') delete m.no;
                delete m.askFirst;
                // (sex without a condom with you is sex with you: that is told with it)
                if (e.k === 'sex-bare') { const c = withMan(L, 'sex-condom', 'you'); if (c?.done && !settledWith(c) && !obj(c.no)) c.asked = 'told'; }
            } else if (r.effect === 'askFirst') {
                m.askFirst = true;
                if (obj(m.no) && m.no.by === 'bf') delete m.no;
            } else {
                const his = { is: 'no', at: Number.isInteger(messageId) ? messageId : null, meeting: Number.isInteger(e.n) ? e.n : null, by: 'bf', bend: rng() < LEE(deck, 'behindNo', 0.125) * (BARE_PAIR.includes(e.k) ? LEE(deck, 'bareBend', 0.1) : 1), ...(clockDayOf(state.clock) !== null ? { day: clockDayOf(state.clock) } : {}) };
                // (your own no stands as it is; his waits behind it and counts once yours is lifted by your own yes)
                if (obj(m.no) && m.no.by !== 'bf') m.hisNo = his;
                else m.no = his;
                delete m.askFirst;
            }
        }
        state.arc.owed = owed.filter(e => !due.includes(e));
        // tonight, with you: what he held back is not her own call any more. Told at the start of a meeting, "ask me first" means
        // she asks him first tonight before it (if tonight comes to it); "not again", or anything the same night, is off tonight
        if (restrict && plan && (where === 'night' || where === 'arrive')) {
            const k = heavy.k;
            if (obj(plan.own)) delete plan.own[k];
            const ahead = plan.beats.findIndex((b, i) => i > plan.at && b.kind !== 'ask' && !['after', 'branch', 'arrive'].includes(b.kind) && crossesOf(b, plan.bare).includes(k));
            const asking = plan.beats.some((b, i) => i >= plan.at && b.kind === 'ask' && b.first === k && b.done === null);
            if (where === 'arrive' && r.effect === 'askFirst' && ahead >= 0 && !asking) {
                plan.beats.splice(ahead, 0, makeAsk(deck, L, k, { rng, bull: true, memory: state.memory, place: state.place, card, key: 'you', leeway: true }));
                plan.firsts.push(k);
            } else if (!(where === 'arrive' && r.effect === 'askFirst')) {
                state.arc.no = { ...(obj(state.arc.no) ? state.arc.no : {}), [k]: true };
                // (also the same night: nothing later tonight brings it, a second round included)
                dropCrossing(plan, k, plan.at + 1);
            }
        }
    };
    return { lines, commit, restrict, reaction: r.id, ks };
}
/**
 * A Bull card: her condition's first clause whole, never cut mid-phrase: up to its first semicolon outside brackets;
 * a clause too long for a note points to her rules, where all of it is
 */
function condWhole(cond) {
    const COND_WORDS = 28;
    const s = String(cond ?? '');
    let depth = 0;
    let end = s.length;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        else if (ch === ';' && depth === 0) { end = i; break; }
    }
    const c = clean(s.slice(0, end)).replace(/[,.\s]+$/, '');
    const w = c.split(/\s+/).filter(Boolean);
    return w.length && w.length <= COND_WORDS && (c.match(/\(/g) ?? []).length === (c.match(/\)/g) ?? []).length ? c : 'as her rules say it';
}
const condFor = (card, cond) => (card?.bull ? condWhole(cond) : condShort(cond));
/** Her condition for the note, in her words, at most about twelve of them (all of it is in her Rules block) */
function condShort(cond) {
    const c = clean(String(cond ?? '').split(';')[0]);
    const w = c.split(/\s+/);
    return w.length <= 12 ? c : w.slice(0, 12).join(' ').replace(/[,;]$/, '');
}
/** What the cards file or the couple ruled out: never stated as fact, never agreement */
function forbidden(card, state, f) {
    const L = state.arc?.ledger ?? {};
    if (['sex-bare', 'finish-inside'].includes(f)) return card.bare === 'no' || (card.bare === 'agreed-if' && !state.plan?.bareMet && L['sex-bare']?.agreed !== true && state.arc?.yes?.['sex-bare'] !== 'yes');
    if (f === 'overnight') return L.overnight?.agreed === false;
    return false;
}
/** The note for the next reply: the current moment only, plain story words, under a hundred words, no labels */
export function composeNote(deck, card, state, { alt = false, noNow = false } = {}) {
    const plan = state.plan;
    const beat = plan?.beats?.[plan.at];
    if (!plan || plan.over || !beat) return '';
    // (set again below when this note carries her honest telling; a note that returns early carries none)
    plan.tellUsed = false;
    const mode = card.bull ? 'with' : 'away';
    const man = state.man;
    const v = { she: card.name, him: card.bull ? 'you' : (man?.name || 'him'), partner: card.partner || 'her boyfriend' };
    const k = alt ? 1 : 0;
    const parts = [];
    const it = (x) => clean(fill((mode === 'with' ? (x?.with ?? x?.text) : x?.text) ?? '', v), { normal: !card.bull });
    const place = state.place ?? readPlace();
    const limits = placeLimits(`${card.rules ?? ''}\n${card.rulesOriginal ?? ''}`);
    // (a meeting planned since her asks wait for the moment) her question waits as its act would: for the place, and for
    // the moment (see askWaits)
    const waits = plan.moment ? askWaits(deck, card, state, beat, place) : '';
    // a Bull card's leeway night: her own step beyond a kiss or hands comes only once something has actually happened between
    // you tonight (a kiss at least), and, as her question would, once a closer moment was played or more than a kiss happened;
    // until then it builds slowly, and she moves herself after
    const tonight = plan.seen ?? [];
    const readyNow = tonight.length > 0 && ((plan.closer ?? 0) > 0 || tonight.some(a => a !== 'kiss'));
    const ownWait = !waits && card.bull && plan.leeway && ['her-mouth', 'his-mouth', 'act', 'position'].includes(beat.kind)
        && ownOpen(plan, beat).some(x => !['kiss', 'hands'].includes(x)) && !readyNow;
    const hold = !!waits || ownWait || !fitBeat(deck, beat, place, limits, mode, plan);
    // the line that names this beat's own item (a favourite of hers is then said right after it, without naming it again)
    let beatLine = null;
    // a Bull card's leeway night: her own calls this beat brings (no question first; she tells him after), and the steps open
    // tonight that she moves toward herself
    const lee = card.bull && !!plan.leeway;
    const ownNow = lee ? ownOpen(plan, beat) : [];
    // (her own move toward it, also after his yes tonight: past a kiss or hands only once it is ready by what happened tonight;
    // after your no or stop tonight she starts nothing herself)
    const openNow = lee && plan.noTonight !== true && !plan.stopBy ? stepsOpen(state, beat).filter(k => readyNow || ['kiss', 'hands'].includes(k)) : [];
    // a beat held for the place doesn't count a turn
    plan.heldAt = hold ? plan.at : null;
    if (waits === 'closer' || ownWait) plan.heldFor = 'closer';
    else delete plan.heldFor;
    if (beat.kind === 'ask' && beat.way && !wayFits(beat.way, place, limits, mode)) beat.way = deck.tables.askWay.find(w => w.pos !== 'before' && wayFits(w, place, limits, mode)) ?? null;
    // a beat whose own words name an act you said no to with him (her mouth through his clothes after your no to her mouth)
    // takes another of its kind that does not, or none
    if (!hold) steerClear(deck, beat, refusedRx(state), place, limits, mode, plan);
    plan.holdCount = hold ? (plan.holdBeat === plan.at ? (plan.holdCount ?? 0) + 1 : 1) : 0;
    plan.holdBeat = hold ? plan.at : null;
    // while her question waits, every note says she asks before that act (never the guard alone)
    // (said so that it is no cue to ask now: only that the act waits for her question)
    const waitLine = waits ? `${cap(askWhat(card, beat))} comes only after she has asked ${card.bull && !beat.toUser ? v.partner : 'you'}, once it gets there.` : '';
    // (a Bull card's leeway night: what can release it is said in every held note, until the night winds down)
    if (hold && (plan.holdCount <= 3 || (lee && plan.holdCount <= holdCap(plan)))) {
        // what fits meanwhile names a kiss or a hand only where that is fine with him now (never what only happened, nor
        // what you said no to)
        parts.push(waits === 'closer' || ownWait ? closerLine(v, mode, nearOf(card, state, false)) : { must: holdLine(place, v, mode, nearOf(card, state, true)), short: holdLine(place, v, mode, '', true) });
        // (a leeway night held for her own step: what can release it is offered, her own first kiss where a kiss is her own call
        // tonight; she moves on her side, and what you do stays yours)
        if (ownWait && lee && plan.noTonight !== true && !plan.stopBy && !shown(plan, 'kiss') && ['own', 'behind'].includes(plan.own?.kiss) && !fineNow(card, state, 'kiss')) {
            parts.push({ must: plan.own.kiss === 'own' ? `Tonight kissing you is her own call; she doesn't ask ${v.partner} first, and she tells ${v.partner} after.` : `Tonight she goes behind ${v.partner}'s no on kissing you, knowing she is breaking it, and she tells ${v.partner} after.` });
            const mv = herMoveLine(deck, 'kiss', v);
            if (mv) parts.push({ keep: mv });
        }
        if (waitLine) parts.push({ must: waitLine });
        // your message still wins: her question's own line for that
        if (waits && card.bull && !beat.toUser) parts.push({ steer: `If your message already goes further, she goes with you${beat.again ? '' : ` and tells ${v.partner} afterwards`}.` });
    } else if (hold && waitLine) {
        // waited long: only that she asks first (and your steering), no more holding lines
        const steer = card.bull && !beat.toUser ? ` If your message already goes further, she goes with you${beat.again ? '' : ` and tells ${v.partner} afterwards`}.` : '';
        return `[For this reply only: ${waitLine}${steer} ${GUARD[mode][k]} ${CLOSE[k]}]`;
    } else if (hold) return `[For this reply only: ${GUARD[mode][k]} ${CLOSE[k]}]`;
    else if (beat.kind === 'ask') parts.push(...askLines(deck, card, state, beat, v));
    else if (beat.kind === 'arrive') {
        parts.push(card.bull ? `Tonight ${v.she} is with you.` : `Tonight ${v.she} sees ${v.him}.`);
        if (card.bull && plan.bfDone?.length) parts.push({ keep: `She tells you that ${plan.bfDone.map(f => { const w0 = FIRST_WORDS[f] ?? f; return /\b(?:him|his)\b/.test(w0) ? w0.replace(/\bhim\b/g, v.partner).replace(/\bhis\b/g, `${v.partner}'s`) : `${w0} with ${v.partner}`; }).join(' and ')} has happened by now.` });
        if (beat.item) parts.push({ drop: `The mood is ${it(beat.item)}.` });
        if (!card.bull && man) parts.push({ drop: manLine(deck, man, v) });
        const drawn = man ? drawnNow(man, state.arc?.ledger) : null;
        if (drawn) parts.push({ drop: `What draws her to ${card.bull ? 'you' : 'him'} is ${it(item(deck, 'drawnTo', drawn))}.` });
    } else if (beat.kind === 'after') {
        const branch = beat.branch || ['no', 'notyet', 'bf-first', 'stays-ours', 'stopped'].includes(plan.how) || (!!plan.capped && !(plan.seen ?? []).length);
        const morning = state.clock?.part === 'morning';
        // a closing that says nothing more happened takes no aftermath that says otherwise
        const fitsBranch = !branch || (beat.item?.when?.after ?? []).includes('branch');
        // (a leeway night held back by its own pace: that is her own choice, said as hers, never his)
        const ownStop = lee && plan.capped && plan.capBy === 'pace' && !['no', 'notyet', 'bf-first', 'stays-ours', 'stopped'].includes(plan.how);
        // (and on a leeway night, after a no, whose it was: his, yours, or her own)
        const whose = !lee ? '' : plan.stopBy === 'bf' ? `, after ${v.partner}'s no` : plan.stopBy === 'you' || plan.noLater === true ? ', after your no'
            : plan.capBy === 'you' ? ', as you set it' : `, by her own choice, not ${v.partner}'s`;
        const stopWords = ownStop && plan.liking === 'no-click' ? `She isn't in the mood for more with you tonight; that is her own choice, not ${v.partner}'s, and she says so as her own. `
            : `${morning ? 'It goes' : 'Tonight goes'} no further than this${whose}. `;
        // (a leeway night: no aftermath that says otherwise than tonight's own end, nor that she is glad she asked when she did not)
        const clash = lee && (((ownStop || plan.capped) && ['am-more', 'am-glow'].includes(beat.item?.id)) || (beat.item?.id === 'am-branch-glad' && !plan.beats.some(b => b.kind === 'ask' && !b.toUser && b.answer && b.answer !== 'none')));
        parts.push(`${branch || plan.setAside?.length || plan.capped ? stopWords : ''}Afterwards, ${(fitsBranch && !clash && it(beat.item)) || 'she takes a moment'}.`);
        // (a leeway night: what she did without asking him first is told as owed, below)
        if (card.bull && !lee && plan.tellAfter?.length) parts.push(`She tells ${v.partner} honestly about ${plan.tellAfter.map(f => (FIRST_WORDS[f] ?? f).replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you')).join(' and ')}, which she never asked about first.`);
        if (branch) parts.push(card.bull ? `Nothing more happened${morning ? '' : ' tonight'}; she says honestly how she feels about that.` : `Nothing more happened${morning ? '' : ' tonight'}; she tells you honestly how she feels about that, and she is still yours.`);
        else if (!(plan.seen ?? []).length) {
            // nothing the sheet saw: no claim about a night that may not have happened
            parts.push(card.bull ? `She tells ${v.partner} honestly how it went.` : 'She tells you honestly how the evening went, and she is still yours.');
        } else {
            if (man) parts.push({ drop: compareLine(deck, man, v, card.bull) });
            parts.push(card.bull ? `She tells ${v.partner} the truth about how it was, even if it was only fine.` : 'She tells you the truth about how it was, even if it was only fine, and she is still yours.');
        }
    } else if (beat.kind === 'branch') {
        const t = it(beat.item);
        parts.push(t ? `${cap(t)}.` : 'She stops there, and tonight goes no further.');
    } else if (beat.kind === 'later') {
        const t = it(beat.item);
        if (t) parts.push(`${cap(t)}.`);
        if (beat.item?.act && !card.bull) parts.push(plan.bare ? 'Nothing between them only as was asked and answered.' : 'With a condom.');
    } else {
        let t = it(beat.item);
        if (beat.kind === 'finish') {
            if (lee && !plan.bare && plan.own?.['sex-bare'] === 'bare' && (BARE_RX.test(t) || INSIDE_RX.test(t))) t = '';
            // (you finishing inside her as her own call: only once your own message went there, as going without; until then her
            // finish asks for nothing of it)
            if (lee && plan.own?.['finish-inside'] === 'bare' && plan.bareYou !== true && INSIDE_RX.test(t)) t = '';
            const lead = card.bull ? 'When it ends, what she asks for is' : (plan.turns > 0 ? 'If it comes to that, what she wants is' : 'If he comes in this reply, what she wants is');
            parts.push(t ? `${lead} ${t}.` : (card.bull ? 'When it ends, she says what she wants.' : 'If he comes, she says what she wants.'));
            if (lee && plan.bare && t && INSIDE_RX.test(t) && plan.own?.['finish-inside'] === 'bare' && plan.bareYou === true && !shown(plan, 'finish-inside')) parts.push({ must: `Asking for that is her own call tonight, not cleared with ${v.partner}; whether it happens is yours.`, rank: 2 });
        } else if (beat.kind === 'twist') { if (t) parts.push(`In this reply something goes differently. ${cap(t)}.`); }
        else if (beat.kind === 'redirect') { if (t) parts.push(card.bull ? `She doesn't just go along tonight, by her own choice; ${t}.` : `She doesn't just go along tonight. ${cap(t)}.`); }
        else if (t) {
            // (a leeway night, a step open tonight: she moves toward it herself, never waiting on your message to lead there)
            beatLine = plan.turns > 0 ? (openNow.length ? `Now, from her side, ${t}.` : `When the moment allows, not forced, ${t}.`) : `Next, when it fits, ${t}.`;
            parts.push(beatLine);
        }
        if (beat.kind === 'foreplay' && !card.bull) parts.push('Nothing past that yet.');
        if (['act', 'position'].includes(beat.kind)) {
            // (how it is done tonight is never cut under the word cap)
            // (a leeway night where going without is her own wish, not cleared with him: she says so; it happens only once your
            // own message goes there, until then with a condom)
            const wish = lee && !plan.bare && plan.own?.['sex-bare'] === 'bare' && !shown(plan, 'sex-bare');
            if (wish) parts.push({ must: `She wants it without a condom tonight and says so; going without would be her own call, not cleared with ${v.partner}, and it happens only if your own message goes there, until then with a condom.`, rank: 1 });
            else if (!plan.bare) parts.push({ must: 'With a condom.', rank: 1 });
            else if (lee && plan.bareBent) parts.push({ must: plan.bareCondition ? `Nothing between them only if her own condition is met, ${condFor(card, plan.bareCondition)}; otherwise with a condom. It is her own call, not cleared with ${v.partner}, and she tells ${v.partner} after.`
                : `Nothing between them, since your message went there; it is her own call tonight, not cleared with ${v.partner}, and she tells ${v.partner} after.`, rank: 1 });
            else parts.push({ must: plan.bareCondition ? `Nothing between them only if her own condition is met, ${condFor(card, plan.bareCondition)}; otherwise with a condom.` : plan.bareMet ? 'Nothing between them, as she and you arranged with a man who met her condition.'
                : plan.bareStanding ? (card.bull ? `Nothing between them, as ${v.partner} said is fine from now on.` : 'Nothing between them, as you said is fine with him from now on.') : 'Nothing between them, as was asked and answered.', rank: 1 });
        }
        if (beat.kind === 'act' && !card.bull && man?.cock === 'thicker') parts.push({ drop: 'He is thicker than she is used to, not longer, so the first push is slow.' });
    }
    if (lee && !hold && ['foreplay', 'her-mouth', 'his-mouth', 'act', 'position', 'later', 'finish'].includes(beat.kind)) {
        // the mode in plain words each time it matters (an older card line about asking first must not pull her back)
        const mine = ownNow.filter(x => plan.own[x] === 'own');
        const behind = ownNow.filter(x => plan.own[x] === 'behind');
        // (kept as how it is done tonight is kept: an older card line about asking first must never win over it)
        if (mine.length) parts.push({ must: `Tonight ${leeList(mine)} ${mine.length > 1 ? 'are' : 'is'} her own call; she doesn't ask ${v.partner} first, and she tells ${v.partner} after.`, rank: 1 });
        if (behind.length) parts.push({ must: `Tonight she goes behind ${v.partner}'s no on ${leeList(behind)}, knowing she is breaking it, and she tells ${v.partner} after.`, rank: 1 });
        // her own move toward a step open tonight: she never waits on your message to lead there (later in the night the moment
        // itself is her asking to stay; no move line beside a line that already says it happens)
        const mv = openNow.length && !['finish', 'later'].includes(beat.kind) ? herMoveLine(deck, openNow.find(x => x !== 'kiss') ?? openNow[0], v) : '';
        if (mv) parts.push({ keep: mv });
    }
    // asked before she was with you (in the taxi, at your door): she tells you in the first note after it, once, never cut
    const toldNow = card.bull ? arrivalTell(deck, card, state, v) : '';
    if (toldNow) parts.splice(1, 0, { must: toldNow });
    // a Bull card's leeway: what she still owed her boyfriend from an earlier meeting, told before tonight (in the first note
    // with you that has room for it); and, the nights she tells him the same night, once tonight's steps are through, what
    // she did tonight without asking him first (it counts as told only when its lines are in the note)
    // (never in the note that takes a no, nor right after your no or stop, nor on a night a no stopped: those wait for home)
    // (once she doesn't want to give him details yet, nothing of tonight is told him the same night)
    if (lee && beat.kind === 'after' && beat.item?.id === 'am-no-details') plan.noDetails = true;
    const quiet = noNow || beat.kind === 'branch' || !!plan.stopBy || plan.noLater === true || plan.noTonight === true || plan.noDetails === true || ['no', 'notyet'].includes(plan.how)
        || (beat.kind === 'after' && beat.item?.id === 'am-no-details');
    const carryNow = lee && !quiet ? owedTelling(deck, card, state, { where: 'arrive', messageId: Number.isInteger(state.appliedReply) ? state.appliedReply : null }) : null;
    if (carryNow) parts.splice(1, 0, { must: carryNow.lines.tell, rank: 3, carry: true }, ...(carryNow.lines.you ? [{ keep: carryNow.lines.you, owedYou: true }] : []));
    // (never in the middle of a second round)
    const owedNow = lee && !quiet && plan.tellNight && !hold && ['after', 'later'].includes(beat.kind) && beat.item?.id !== 'l-second' ? owedTelling(deck, card, state, { where: 'night', messageId: Number.isInteger(state.appliedReply) ? state.appliedReply : null }) : null;
    if (owedNow) parts.push({ must: owedNow.lines.tell, rank: 2, owed: true }, ...(owedNow.lines.you ? [{ keep: owedNow.lines.you, owedYou: true }] : []));
    if (!hold && plan.yesFor && beat.kind !== 'ask' && !card.bull) parts.push({ keep: 'She stops at once if your last message does not mean it.' });
    // what happened before she asked: told once, honestly; never beside a question about another first; what was never
    // agreed (bare where her rule says no, a night she was not to stay) only as "if it happened"
    const tellable = !card.bull && plan.tellNow?.length && !(beat.kind === 'ask' && !beat.happened && !hold);
    if (tellable && !(beat.kind === 'ask' && beat.happened)) {
        const forbid = plan.tellNow.filter(f => forbidden(card, state, f));
        const told = plan.tellNow.filter(f => !forbidden(card, state, f));
        const told1 = told.length ? `She tells you honestly about ${told.map(f => FIRST_WORDS[f] ?? f).join(' and ')}, which happened before she asked you` : '';
        const forbid1 = forbid.length ? `if ${forbid.map(f => FIRST_WORDS[f] ?? f).join(' or ')} happened, she says so ${told1 ? 'too' : 'honestly'}; it was never agreed` : '';
        parts.splice(1, 0, { keep: `${cap([told1, forbid1].filter(Boolean).join('; '))}.`, honest: true });
    }
    // you raised going without a condom (the sheet saw it): where her rule says no, or he hasn't met her condition, she holds to it
    if (state.arc?.bareRaisedNow && (card.bare === 'no' || (card.bare === 'agreed-if' && !card.bull && !plan.bareMet))) {
        parts.push({ must: card.bare === 'no' ? 'Going without a condom is not on for her; she holds to her own rule.' : `Going without a condom only with a man who met her condition, ${condShort(card.bareCondition)}; with him, a condom.` });
    }
    if (!hold) {
        for (const h of herLines(deck, card, state, beat, v, mode, place, limits, beatLine !== null)) {
            const at = h.next && beatLine !== null ? parts.indexOf(beatLine) : -1;
            if (at >= 0) parts.splice(at + 1, 0, { drop: h.drop });
            else parts.push({ drop: h.drop });
        }
    }
    const slot = plan.photos?.[beat.kind];
    if (slot && !hold) parts.push(photoLine(slot, v, mode));
    // a colour line that names an act you said no to with him (tonight, or before and not asked again since) is left out,
    // wherever it sits: also first, where it stands when the beat has no line of its own (only colour lines ever go here;
    // the guard and the close always follow, so the note is never empty)
    const refused = refusedRx(state);
    if (refused) for (let i = parts.length - 1; i >= 0; i--) if (parts[i]?.drop !== undefined && refused.test(parts[i].drop)) parts.splice(i, 1);
    // under the word cap, what goes first: the colour lines (nerves, favourites, him; last first), then tonight's plain lines,
    // then the kept lines (the wait, what is no answer, what she tells). Kept in full: the first line (the beat or her
    // question), what must stay (his answer, her own condition, how it is done tonight), the line that keeps your steering,
    // and the guard (in either of its full wordings); only a note holding more than fits gives way, as below
    let guard = GUARD[mode][k];
    const text = () => [...parts.map(x => (typeof x === 'string' ? x : x?.drop ?? x?.keep ?? x?.must ?? x?.steer)), guard, CLOSE[k]].filter(Boolean).join(' ');
    let note = text();
    // first what loses nothing: the guard's other full wording when it is the shorter (only her side, never you, your steering)
    if (words(note) > 94 && words(GUARD[mode][1 - k]) < words(guard)) { guard = GUARD[mode][1 - k]; note = text(); }
    for (let i = parts.length - 1; words(note) > 94 && i >= 1; i--) if (parts[i]?.drop !== undefined) { parts.splice(i, 1); note = text(); }
    for (let i = parts.length - 1; words(note) > 94 && i >= 1; i--) if (typeof parts[i] === 'string') { parts.splice(i, 1); note = text(); }
    // (a Bull card's leeway: what she tells her boyfriend, when the note is full, waits for the next one, at home at the latest)
    for (let i = parts.length - 1; words(note) > 94 && i >= 1; i--) if (parts[i]?.owed === true || parts[i]?.carry === true || parts[i]?.owedYou === true) { parts.splice(i, 1); note = text(); }
    for (let i = parts.length - 1; words(note) > 94 && i >= 1; i--) if (parts[i]?.keep !== undefined) { parts.splice(i, 1); note = text(); }
    // a note that must hold more than usual (his answer, her condition, her rule, your steering), in this order: a condition
    // his no makes moot tonight; the first line without how she asks or what fits meanwhile; her telling a yes; only then the
    // Bull guard in its shortest form (still only her side, still your steering); last, the lines that must stay, from the end
    // (her telling a no, her rule, the wait; then his answer and how it is done tonight). Never the first line or your steering
    const cut = (r) => { for (let i = parts.length - 1; words(note) > 94 && i >= 1; i--) if (parts[i]?.must !== undefined && (parts[i].rank ?? 2) === r) { parts.splice(i, 1); note = text(); } };
    cut(4);
    if (words(note) > 94 && typeof parts[0]?.short === 'string') { parts[0] = { must: parts[0].short }; note = text(); }
    cut(3);
    if (words(note) > 94 && mode === 'with') { guard = 'Write only her side. If your message steers elsewhere, follow it.'; note = text(); }
    cut(2); cut(1);
    // what she must tell honestly counts as told only when its line is in the note (cut for room, it waits for the next one)
    // (her question about what already happened tells it with the rest: its first line names them)
    plan.tellUsed = !!tellable && (parts.some(x => x?.honest === true) || (beat.kind === 'ask' && !!beat.happened && !hold));
    if (carryNow && parts.some(x => x?.carry === true)) carryNow.commit();
    if (owedNow && parts.some(x => x?.owed === true)) owedNow.commit();
    return `[For this reply only: ${note}]`;
}
/** A favourite of hers said right after the beat's own line, which already names it (chosen by the beat, no roll) */
const HER_FAV_SHORT = {
    thing: ['This is one of her favourite things.', 'She loves this.', 'It is one of her favourites.'],
    way: ['This is one of her favourite positions.', 'She loves it this way.', 'It is one of her favourites.'],
    not: ["She isn't keen on this, and she may say so.", 'It is not really her thing, and she may say so.'],
};
/**
 * At most two short lines from her block (the copy this meeting keeps), only what bears on this beat: her lead-in and who
 * leads on the way in; a favourite of hers, and how she likes it or how she sounds, during sex; how she likes it to end
 * (only what tonight already allows); what she needs afterwards; at her question about a first she has never done, that
 * she has been curious about it (never about what her card, her own decision or an earlier no has closed). A line that
 * would go against the rest of the note (its deck clash list: a slow start beside a hungry mood, being led beside being
 * drawn to leading, a rough tone beside a slow position) is left out. No favourite, and no "isn't keen on", at a first
 * she has never had with anyone: she cannot know yet. named: the beat's own line names its item, so a favourite is said
 * right after it without naming it again (next); and where that line has her making the move herself (it starts with
 * "she": she asks for it, she gets on top), nothing is said about her not being keen on it, which would contradict it.
 * Colour lines: the first cut under the word cap.
 */
function herLines(deck, card, state, beat, v, mode, place, limits, named = false) {
    const plan = state.plan;
    const her = plan?.her;
    if (!herValuesOk(her) || !beat) return [];
    const pick = (x) => (x ? clean(fill(mode === 'with' ? (x.with ?? x.text) : x.text, v), { normal: !card.bull }) : '');
    // (the favourites, positions and curiosities are worded to follow "She loves", "She isn't keen on", "curious about")
    const say = (table, id) => pick(item(deck, table, id));
    const line = (s) => (s ? `${cap(s)}.` : '');
    const out = [];
    const L = state.arc?.ledger ?? {};
    const id = beat.item?.id;
    // what else this note says, by table: her own line is left out where it would go against it
    const shown = [[TABLE_OF[beat.kind], id], ['drawnTo', beat.kind === 'arrive' && state.man ? drawnNow(state.man, L) : null]];
    const fits = (table, x) => !!x && !shown.some(([t, y]) => t && y && herClashes(deck, table, x, t, y));
    const posBeat = ['act', 'position'].includes(beat.kind);
    const sex = ['act', 'position', 'her-mouth', 'his-mouth'].includes(beat.kind);
    const fav = posBeat ? 'herPosition' : 'herFavourite';
    const never = crossesOf(beat, plan.bare).some(k => obj(L[k]) && !L[k].bf && !L[k].other);
    const short = (list) => ({ drop: list[hash32(`${plan.n ?? 0}|${plan.at}|${id}`) % list.length], next: true });
    if (id && (sex || beat.kind === 'foreplay') && !never) {
        const w = say(fav, id);
        if (beat.notFav) {
            if (named && !/^she\b/i.test(pick(beat.item))) out.push(short(HER_FAV_SHORT.not));
            else if (!named && w) out.push(`She isn't keen on ${w}, and she may say so.`);
        } else if ([...(her.fav ?? []), ...(her.pos ?? [])].includes(id)) {
            if (named) out.push(short(posBeat ? HER_FAV_SHORT.way : HER_FAV_SHORT.thing));
            else if (w) out.push(`She loves ${w}.`);
        }
    }
    if (beat.kind === 'arrive') {
        if (fits('herLeadIn', her.leadIn)) out.push(line(say('herLeadIn', her.leadIn)));
        if (fits('herLead', her.lead)) out.push(line(say('herLead', her.lead)));
    } else if (beat.kind === 'foreplay') {
        if (plan.beats.find(b => b.kind === 'foreplay') === beat && fits('herLeadIn', her.leadIn)) out.push(line(say('herLeadIn', her.leadIn)));
    } else if (sex) {
        const voice = item(deck, 'herVoice', her.voice);
        const vc = voice && fitsPlace(voice, place, limits) && fits('herVoice', her.voice) ? say('herVoice', her.voice) : '';
        const tn = fits('herTone', her.tone) ? say('herTone', her.tone) : '';
        out.push(line(plan.at % 2 ? (vc || tn) : (tn || vc)));
    } else if (beat.kind === 'finish') {
        const f = item(deck, 'herFinish', her.finish);
        const condom = !plan.bare && plan.beats.some(b => b.kind === 'act') && !plan.beats.some(b => b.kind === 'ask' && ['sex-bare', 'finish-inside'].includes(b.first));
        const ok = !!f && (!f.where || !beat.item?.text) && (f.needs !== 'condom' || condom) && (f.needs !== 'her-mouth' || allowedActs(state.arc, plan, plan.manKey ?? null).includes('her-mouth'));
        if (ok) out.push(line(say('herFinish', her.finish)));
    } else if (beat.kind === 'after') {
        if (!beat.branch && !['no', 'notyet', 'bf-first', 'stays-ours', 'stopped'].includes(plan.how) && fits('herAfter', her.after)) out.push(line(say('herAfter', her.after)));
    } else if (beat.kind === 'ask' && !beat.again && !beat.follow && beat.first === her.curious) {
        const k = her.curious;
        const c = say('herCurious', k);
        // closed by her card, her own decision tonight or before (with him first, stays theirs), or an earlier no: no curiosity
        const closed = ['bf-first', 'stays-ours'].includes(beat.who) || L[k]?.agreed === false || !!L[k]?.closedBy || forbidden(card, state, k);
        if (c && !L[k]?.bf && !L[k]?.other && !closed) out.push(`She has long been curious about ${c}.`);
    }
    return out.filter(Boolean).slice(0, 2).map(s => (typeof s === 'string' ? { drop: s } : s));
}
const TABLE_OF = { foreplay: 'foreplay', act: 'position', position: 'position', twist: 'twist', redirect: 'herNo', 'her-mouth': 'act', 'his-mouth': 'act', arrive: 'mood', after: 'aftermath' };
/** A beat of tonight whose words name an act you said no to with him: another item of its kind that fits and does not, or none (a foreplay moment then goes plain) */
function steerClear(deck, beat, refused, place, limits, mode, plan) {
    if (!refused || !beat?.item || !['foreplay', 'twist', 'redirect', 'after'].includes(beat.kind)) return;
    const words0 = (i) => `${i?.text ?? ''} ${i?.with ?? ''}`;
    if (!refused.test(words0(beat.item))) return;
    const alt = (deck.tables[TABLE_OF[beat.kind]] ?? []).filter(i => !refused.test(words0(i)) && (mode !== 'with' || i.with) && !(i.when?.mode && !i.when.mode.includes(mode)) && !UNSAFE.test(words0(i)) && !i.needs?.length && fitsPlace(i, place, limits)
        && (beat.kind !== 'foreplay' || ((i.act ?? null) === (beat.tag ?? null) && (!plan.kissOnly || i.kissNight))) && !(beat.kind === 'after' && !(i.when?.after ?? ['meeting']).includes(beat.branch ? 'branch' : 'meeting')) && !(beat.kind === 'redirect' && ['stop', 'talk'].includes(i.follow)));
    beat.item = alt.sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1))[0] ?? (beat.kind === 'foreplay' || beat.kind === 'after' ? { id: 'plain', text: '' } : null);
}
const NEEDS_PRIVATE = ['act', 'position', 'her-mouth', 'his-mouth', 'finish'];
/** May she ask this way where she is (in person only at home with you, before she leaves) */
function wayFits(way, place, limits, mode) {
    return fitsPlace(way, place, limits) && (!way.fits || fitsNow(way, { place })) && !(way.when?.mode && !way.when.mode.includes(mode));
}
/**
 * Does the current beat fit where they are and the night as it stands? If not, its item is swapped for one of its kind
 * that does (a twist or a redirect that fits nothing goes quiet); a finish that names furniture the place lacks becomes
 * her plain wish. Returns false when it must wait for a move (a public place, on the way, or her own limit).
 */
export function fitBeat(deck, beat, place, limits, mode, plan = {}) {
    if (!beat || beat.kind === 'ask') return true;
    const f = place?.facts ?? {};
    const privateOk = place?.known && f.private && !f.moving && fitsPlace({ where: ['private', 'undress'] }, place, limits);
    if (NEEDS_PRIVATE.includes(beat.kind) && !privateOk) return false;
    if (beat.kind === 'later' && (beat.item?.where ?? []).includes('private') && !privateOk) return false;
    if (beat.kind === 'later') return true;
    if (beat.kind === 'finish') {
        if (beat.item?.text && !fitsPlace(beat.item.text, place, limits)) beat.item = { id: 'card-finish', text: '' };
        return true;
    }
    const ctx = { stage: beat.stage, place, first: plan.firstMeeting, condom: plan.how === 'all' && !plan.bare };
    const ok = (i) => fitsPlace(i, place, limits) && (!i.fits || fitsNow(i, ctx)) && (!plan.kissOnly || beat.kind !== 'foreplay' || i.kissNight);
    if (!beat.item || ok(beat.item)) return true;
    const table = deck.tables[TABLE_OF[beat.kind]] ?? [];
    const fits = table.filter(i => ok(i) && (mode !== 'with' || i.with) && !(i.when?.mode && !i.when.mode.includes(mode)) && !UNSAFE.test(i.text ?? '') && !i.needs?.length)
        .filter(i => !(beat.kind === 'after' && !(i.when?.after ?? ['meeting']).includes(beat.branch ? 'branch' : 'meeting')))
        .filter(i => !(beat.kind === 'redirect' && ['stop', 'talk'].includes(i.follow)) && !(['foreplay'].includes(beat.kind) && (i.act ?? null) !== (beat.tag ?? null)));
    // her block: what she avoids only when nothing else fits; a favourite of hers first among equals
    const H = herValuesOk(plan.her) ? plan.her : null;
    const avoid = H ? [H.favNot, H.posNot] : [];
    const fav = H ? [...(H.fav ?? []), ...(H.pos ?? [])] : [];
    const clash = H ? herPrefer(deck, H).clash : new Set();
    const kept = H && fits.some(i => !avoid.includes(i.id)) ? fits.filter(i => !avoid.includes(i.id)) : fits;
    const pool = kept.some(i => !clash.has(i.id)) ? kept.filter(i => !clash.has(i.id)) : kept;
    const w = (i) => (i.weight ?? 1) * (fav.includes(i.id) ? HER_WEIGHT.fav : 1);
    const alt = pool.sort((a, b) => (H ? w(b) - w(a) : (b.weight ?? 1) - (a.weight ?? 1)))[0];
    if (alt) { beat.item = alt; if (H) beat.notFav = avoid.includes(alt.id); return true; }
    if (beat.kind === 'twist' || beat.kind === 'redirect') { beat.item = null; return true; }
    return !NEEDS_PRIVATE.includes(beat.kind) && beat.kind !== 'foreplay';
}
/** Her questions whose act needs them somewhere private (as the act itself waits for it): her mouth, his mouth, a toy, sex and beyond */
const PRIVATE_ASKS = ['her-mouth', 'his-mouth', 'toy', 'sex-condom', 'sex-bare', 'finish-inside', 'anal'];
/**
 * She asks at the moment, not ahead of it (a meeting planned since this rule). Why her question in the scene waits:
 * 'place' (it is about her mouth, his mouth, a toy, sex or beyond and they are somewhere known to be public, or on the way;
 * a place the reader cannot name counts as private enough to ask, while the act itself still waits for a private place), 'closer' (nothing closer has been played since she arrived: no reply at a closer beat or at
 * one that waited, nothing more than a kiss on any sheet tonight), or '' (she asks now). Never for a kiss, her question
 * whether it can be fine from now on, her check of your words, a question asked before she is with him, one she has
 * put already, or what already happened. Nothing is dropped: the reply at a waiting question doesn't count as asked
 * (advance); only a question whose act the story has already gone past goes, as any later question does.
 */
function askWaits(deck, card, state, beat, place) {
    const plan = state.plan;
    if (beat?.kind !== 'ask' || beat.first === 'kiss' || beat.follow || beat.confirm || beat.way?.pos === 'before' || (beat.turns ?? 0) > 0 || beat.happened) return '';
    // (only a place known to be public, or on the way, holds it: a place the reader cannot name counts as private enough to ask)
    if (PRIVATE_ASKS.includes(beat.first) && !!place?.known && !place.unread && (place.facts?.public === true || place.facts?.moving === true)) return 'place';
    return (plan.closer ?? 0) > 0 || (plan.seen ?? []).some(a => a !== 'kiss') ? '' : 'closer';
}
/** A kiss with him is fine tonight (asked and answered, or done with him): the lines of a waiting question may name it */
const fineNow = (card, state, k) => !(obj(state.arc?.no) && state.arc.no[k] === true) && (['yes', 'only-if'].includes(state.arc?.yes?.[k]) || askNeed(state.arc, k, state.plan?.manKey ?? null, { card }) === null);
/** What fits while she waits: talk and looks, and a hand (a hold only) or a kiss only where each is fine with him now */
const nearOf = (card, state, hand) => ['talk', 'looks', hand && fineNow(card, state, 'hands') ? 'a hand' : '', fineNow(card, state, 'kiss') ? 'a kiss' : ''].filter(Boolean).join(', ');
/** Nothing closer yet since she arrived: that comes first (her question waits; the reply counts as getting closer) */
function closerLine(v, mode, near = 'talk, looks, a kiss') {
    return mode === 'with'
        ? `${v.she} is with you; for now it builds slowly between you, ${near}, and she takes her time before anything more.`
        : `${v.she} is with ${v.him}; for now it builds slowly between them, ${near}, and she takes her time before anything more.`;
}
/** Where they are doesn't allow it: she keeps to what fits there and wants to go somewhere they can be alone */
function holdLine(place, v, mode, near = 'talk, looks, a hand, a kiss', short = false) {
    const at = /^(?:street|platform|dance ?floor|beach|stairwell)$/.test(place?.words ?? '') ? 'on' : /^(?:corridor|lift|elevator|lobby|booth|park|cinema|gallery|museum|shop|market|tesco|kitchen|hallway|car|back ?seat)$/.test(place?.words ?? '') ? 'in' : 'at';
    const where = place?.known ? (place.facts.moving ? `on the way, in the ${place.words}` : `still ${at} the ${place.words}`) : 'where they are now';
    // (short: when a note must hold more than usual; whether you go stays yours)
    if (short) return mode === 'with' ? `${v.she} is ${where} and wants somewhere the two of you can be alone; whether you go is yours.` : `${v.she} is ${where} with ${v.him}; what she wants next is somewhere they can be alone.`;
    return mode === 'with'
        ? `${v.she} is ${where}; she keeps to what fits there, ${near}, and she wants somewhere the two of you can be alone. She hints at it or asks you, and whether you go is yours.`
        : `${v.she} is ${where} with ${v.him}; she keeps to what fits there, ${near}, and what she wants next is somewhere they can be alone. She says so to him.`;
}
/** Her telling you, when the deck has no askTell table (an older deck): she tells you */
const TELL_DEFAULT = {
    id: 't-tells', panel: 'she tells you',
    text: 'She tells you what she asked {partner}, naming it, and what he said',
    no: 'She tells you what she asked {partner} and that {partner} said not tonight',
    before: 'Once with you, she tells you what she asked {partner}, naming it, and what he said',
    beforeNo: 'Once with you, she tells you what she asked {partner} and that {partner} said not tonight',
    now: 'Unless she already has, she tells you now what she asked {partner}, naming it, and what he said',
    nowNo: 'Unless she already has, she tells you now what she asked {partner} and that {partner} said not tonight',
    opening: 'If she asks, she tells you what she asked {partner} and his answer, a no as {partner}\'s not tonight',
    told: 'She tells you what {partner} said',
};
/**
 * Bull: her boyfriend's rolled answer as the engine keeps it. His "yes, on one condition" (a condition of his, about how she
 * tells him afterwards) is a yes for a first or a light check; for going without a condom or him finishing inside only a
 * plain yes counts, so there it is his no for tonight (askStep); to her question about from now on it changes nothing, as
 * not yet (settleFollow).
 */
const heldAnswer = (first, answer, follow = false) => (answer !== 'only-if' ? answer : follow ? 'notyet' : ['sex-bare', 'finish-inside'].includes(first) ? 'no' : answer);
/** How a note says his "yes, on one condition", as the engine keeps it (the deck's partnerCondition; these for a deck without it) */
const CONDITION_WORDS = {
    text: 'yes, on one condition {partner} names, about telling him afterwards',
    no: 'no, not tonight; he wants to talk it through first, and she accepts it',
    notYet: 'not yet; for now she keeps asking him each time',
};
/** His answer in the note's words, always the answer the engine keeps */
function answerWords(deck, beat, v, none) {
    const p = beat.partner;
    if (p?.answer !== 'only-if') return clean(fill(p?.text, v)) || none;
    const held = heldAnswer(beat.first, p.answer, beat.follow);
    const field = held === 'no' ? 'no' : held === 'notyet' ? 'notYet' : 'text';
    const own = obj(deck?.partnerCondition) && typeof deck.partnerCondition[field] === 'string' ? deck.partnerCondition[field] : CONDITION_WORDS[field];
    return clean(fill(own, v)) || none;
}
/**
 * A Bull card, an ask she puts to her boyfriend: whether she tells you what she asked him and what he said, or keeps it
 * to herself (the deck's askTell). Its own roll per ask, from the chat's seed, the meeting and the ask, so no other roll
 * moves and it stays the same every turn of that ask. null where she asks him nothing (her question to you, her own
 * decision).
 */
export function askTell(deck, card, state, beat) {
    if (!card?.bull || beat?.kind !== 'ask' || beat.toUser || beat.second || beat.confirm) return null;
    if (!beat.again && !beat.follow && ['bf-first', 'stays-ours'].includes(beat.who)) return null;
    const n = state?.plan?.n ?? 0;
    const rng = seededRandom(hash32(`${state?.seed}|tell|${n}|${state?.rolls?.meetings?.[n]?.reroll ?? 0}|${beat.first}|${beat.follow ? 'follow' : beat.again ? 'again' : 'first'}`));
    const table = (Array.isArray(deck?.tables?.askTell) ? deck.tables.askTell : []).filter(i => obj(i) && typeof i.id === 'string' && typeof i.text === 'string');
    return draw(table, { rng }) ?? TELL_DEFAULT;
}
/** His no or not yet to a first or a light check: tonight it does not happen, and she always tells you so (a no to her question about from now on changes nothing tonight) */
const tellNo = (beat) => !beat.follow && ['no', 'notyet'].includes(heldAnswer(beat.first, beat.partner?.answer ?? 'notyet'));
/** The line after his answer: she tells you, or keeps it to herself; asked before she is with you, she tells you once she is */
function tellLine(deck, card, state, beat, v) {
    const no = tellNo(beat);
    const before = beat.way?.pos === 'before';
    const of = (t) => (no ? (before ? t.beforeNo ?? t.no : t.no) : (before ? t.before ?? t.text : t.text));
    return `${cap(clean(fill(of(askTell(deck, card, state, beat)) ?? of(TELL_DEFAULT), v)))}.`;
}
/**
 * Asked before she was with you (in the taxi, at your door) and answered by him: the first note after it, the first in
 * which the plan has her with you, carries her telling, once (her askTell roll; his no or not yet she always tells); a
 * note at another question of hers waits for the next one. '' when nothing is owed, or she keeps a yes to herself.
 */
function arrivalTell(deck, card, state, v) {
    const plan = state.plan;
    const b = plan.beats.find((x, i) => i < plan.at && x.kind === 'ask' && x.way?.pos === 'before' && x.asked === true && !x.toldYou && !x.wasSeen && ['yes', 'only-if', 'no', 'notyet'].includes(x.answer));
    // she asks him about it again tonight (your pin planned the night anew): that ask is what she tells; nothing is carried
    if (b && plan.beats.some((x, i) => i >= plan.at && x.kind === 'ask' && x.first === b.first && x.done === null)) { b.toldYou = true; return ''; }
    if (plan.beats[plan.at]?.kind === 'ask' && plan.heldAt !== plan.at) return '';
    // her choice as that ask's note had it (a night planned anew by your pin has lost its meeting number: this meeting's)
    const n = plan.n ?? (Number.isInteger(state.memory?.meeting) ? state.memory.meeting - 1 : 0);
    const t = b ? askTell(deck, card, { ...state, plan: { ...plan, n } }, b) : null;
    const s = t ? (['no', 'notyet'].includes(b.answer) ? t.nowNo ?? t.beforeNo ?? t.no : t.now ?? t.before) : '';
    if (!s) return '';
    b.toldYou = true;
    return `${cap(clean(fill(s, v)))}.`;
}
/** What her question is about, in the note's words (on a Bull card his is yours) */
const askWhat = (card, beat) => { const w = String(FIRST_WORDS[beat?.first] ?? beat?.first ?? 'that'); return card.bull ? w.replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you') : w; };
/**
 * His answer and her telling, as the note's lines that must stay: his answer above all; her telling a no (always told) next;
 * her telling a yes after that (see composeNote's last cut, by rank)
 */
function answerParts(deck, card, state, beat, v, ans) {
    return [{ must: `${v.partner}'s answer, in this reply, is ${ans}.`, rank: 1 }, { must: tellLine(deck, card, state, beat, v), rank: tellNo(beat) ? 2 : 3 }];
}
function askLines(deck, card, state, beat, v) {
    const what0 = String(FIRST_WORDS[beat.first] ?? beat.first ?? 'that');
    const what = card.bull ? what0.replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you') : what0;
    const way = beat.way ? clean(fill(card.bull ? (beat.way?.with ?? beat.way?.text) : beat.way?.text, v)) : 'by text';
    const nerves = clean(beat.nerves?.text) || 'nervous but sure';
    const who = clean(fill(item(deck, 'whoFirst', beat.who)?.[card.bull ? 'with' : 'text'], { ...v, what }));
    const cond = beat.first === 'sex-bare' && beat.condition && !beat.toUser ? `Her own condition for it holds, ${condFor(card, beat.condition)}; without it, no.` : '';
    if (beat.toUser && beat.stay) {
        // (a Bull card's leeway night) whether she may stay: only your clear yes; she says how it stands with him
        const how = state.plan?.own?.overnight;
        const mode = how === 'own' ? ` Staying would be her own call; she doesn't ask ${v.partner} first, and she tells ${v.partner} after.`
            : how === 'behind' ? ` Staying would go behind ${v.partner}'s no, and she knows it; she tells ${v.partner} after.` : '';
        if ((beat.turns ?? 0) >= 1) return ['She has asked you whether she may stay the night.', { must: `Only your own clear yes lets her stay; after any other answer of yours she takes your answer without sulking and gets ready to go home tonight.${mode}` }];
        return ['She says she would like to stay the night with you, asks you plainly, and waits for your answer.', { must: `Only your own clear yes lets her stay; after anything else she takes your answer and goes home tonight.${mode}` }];
    }
    if (beat.toUser && beat.yourNo) {
        // your own no from before: she asks you, plainly, once; only your own clear yes lifts it (the step by its plain name, as
        // the panel has it: "your no to a kiss", never "your no to kissing you")
        const w = (PANEL_WORDS.items[beat.first] ?? leeWhat(beat.first)).replace(/\bhim\b/g, 'you').replace(/\bhis\b/g, 'your');
        if (beat.turns >= 1 && beat.asked !== false) return [`She has asked you whether ${w} is a yes from you now, after your no last time.`, { must: 'Only a clear yes in your own words counts; anything else and tonight it does not happen.' }, { keep: 'Then she waits.' }];
        return [`Last time it was your no to ${w}; before it again she asks you plainly, once, in her own words, whether it is a yes from you now.`, { keep: 'Only your own clear yes counts; after anything else, tonight it does not happen.' }, { keep: 'Then she waits.' }];
    }
    if (beat.toUser) {
        return [`Before going without a condom, she asks you once, in her own words, whether you have met her own condition for it, ${condFor(card, beat.condition)}.`,
            { keep: 'Only your own clear yes counts; until then, and after anything else, a condom.' }, { keep: 'Then she waits.' }];
    }
    if (beat.follow && beat.second) {
        // the two heaviest acts: your long-term yes, asked once more before it stands
        if (beat.turns >= 1 && beat.asked !== false) return [`She has asked you once more whether ${what} with ${v.him} is fine from now on, without asking you each time.`, { must: 'Only a clear yes in your own words counts; anything else and she keeps asking each time.' }, { keep: 'Then she waits.' }];
        return [`She asks you once more, plainly, to be sure, whether ${what} with ${v.him} is really fine from now on, without asking you each time.`, cond ? { keep: cond } : '', { keep: 'Only your clear yes makes it so; then she waits.' }].filter(Boolean);
    }
    if (beat.follow && beat.confirm) {
        // your words seemed to say it: she checks she understood, plainly, naming the act and him
        if (beat.turns >= 1 && beat.asked !== false) return [`She has asked you whether ${what} with ${v.him} is fine from now on, without asking you each time.`, { must: 'Only a clear yes in your own words counts; anything else and she keeps asking each time.' }, { keep: 'Then she waits.' }];
        return [beat.wants === 'no'
            ? `She asks you, ${way}, plainly and once, whether ${what} with ${v.him} is still fine from now on without asking you each time.`
            : `She asks you, ${way}, plainly and once, whether she understood you right that ${what} with ${v.him} is fine from now on, without asking you each time.`,
        cond ? { keep: cond } : '', { keep: 'Only your clear yes makes it so; then she waits.' }].filter(Boolean);
    }
    if (beat.follow) {
        // her own question, some meetings after it went well with him: whether it should just be fine from now on
        if (card.bull) {
            const ans = answerWords(deck, beat, v, 'not yet');
            return [{ must: `She asks, ${way}, whether ${what}${/\byou\b/.test(what) ? '' : ' with you'} could just be fine from now on, without asking each time.`, short: `She asks whether ${what}${/\byou\b/.test(what) ? '' : ' with you'} could just be fine from now on.` }, ...answerParts(deck, card, state, beat, v, ans)];
        }
        if (beat.turns >= 1 && beat.asked !== false) return [`She has asked you whether ${what} with ${v.him} should just be fine from now on, without asking you each time.`, { must: 'Only a clear yes in your own words counts; anything else and she keeps asking each time.' }, { keep: 'Then she waits.' }];
        return [`Since ${what} with ${v.him} went well, she asks you, ${way}, whether it should just be fine from now on, without asking you each time.`, cond ? { keep: cond } : '', { keep: 'It is a real question, and no is a real answer. Then she waits.' }].filter(Boolean);
    }
    if (beat.again) {
        // an act done with him before, no standing yes: one light check, one clear yes
        if (card.bull) {
            const ans = answerWords(deck, beat, v, 'not this time');
            return [{ must: `Before ${what} again, not new with you, she checks, lightly, ${way}.`, short: `Before ${what} again, not new with you, she checks, lightly.` }, cond ? { must: cond, rank: tellNo(beat) ? 4 : 2 } : '', ...answerParts(deck, card, state, beat, v, ans), { steer: 'If your message already went there, she goes with you.' }].filter(Boolean);
        }
        if (beat.turns >= 1 && beat.asked !== false) return [`She has checked with you about ${what} with ${v.him} again tonight.`, cond ? { keep: cond } : '', { must: 'One clear yes in your own words is enough; a no or not yet she takes at once, and tonight it does not happen.' }, { keep: 'Anything else is no answer; she waits or asks once more.' }].filter(Boolean);
        return [`Before ${what} with ${v.him} again tonight, she checks with you, lightly, ${way}; it is not new with him.`, cond ? { keep: cond } : '', { keep: 'One clear yes is enough; a no or not yet she takes at once. Then she waits.' }].filter(Boolean);
    }
    if (card.bull) {
        const ans = answerWords(deck, beat, v, 'not this time');
        const decided = ['bf-first', 'stays-ours'].includes(beat.who);
        const priorB = priorOf(state, beat);
        const lead = `${priorB && withMan(state.arc?.ledger ?? {}, beat.first, 'you')?.done ? `Before ${what} with you again,` : `Before ${what}, a first with you,`} ${who || `she checks with ${v.partner} first, since it was never agreed`}`;
        // (whose no it was, where the engine knows: his or yours; a step he wanted asked first, said so)
        const mB = withMan(state.arc?.ledger ?? {}, beat.first, 'you');
        const priorLine = priorB && ['no', 'notyet'].includes(priorB) && ['bf', 'you'].includes(mB?.no?.by)
            ? `Last time it was ${mB.no.by === 'bf' ? `${v.partner}'s` : 'your'} ${priorB === 'no' ? 'no' : 'not yet'}.`
            : mB?.askFirst === true ? `${v.partner} wanted to be asked first this time, so she asks.` : priorB ? PRIOR_BULL[priorB] : '';
        // (how she asks him is the first thing that goes when a note must hold more than usual)
        return [{ must: `${lead}${decided ? '' : `, ${way}`}.`, short: `${lead}.` }, priorLine ? { keep: priorLine } : '', cond ? { must: cond, rank: tellNo(beat) ? 4 : 2 } : '', { drop: `She is ${nerves}.` },
            ...(decided ? [] : answerParts(deck, card, state, beat, v, ans)), { steer: `If your message already went there, she goes with you and tells ${v.partner} afterwards.` }].filter(Boolean);
    }
    if (beat.happened && !beat.answer) {
        // it happened before she asked: told once, honestly, as her question; it stays open until your own answer
        if (beat.toldOnce && beat.turns >= 1 && beat.asked !== false) {
            return [`She has told you that ${what} with ${v.him} happened without your answer, and asked how you really feel about it and whether it is all right with you.`, cond ? { keep: cond } : '',
                { must: 'Only a clear yes in your own words counts; a no or not yet she takes at once, and tonight it does not happen again.' },
                { keep: 'Anything else is no answer; she waits or asks once more.' }].filter(Boolean);
        }
        beat.toldOnce = true;
        const also = (state.plan?.tellNow ?? []).filter(f => f !== beat.first && !forbidden(card, state, f)).map(f => FIRST_WORDS[f] ?? f);
        return [`${cap([what, ...also].join(' and '))} already happened without your answer. She tells you honestly, in her own words, and asks how you really feel about it and whether it is all right with you.`, cond ? { keep: cond } : '',
            { keep: 'Only a clear yes in your own words counts. Then she waits.' }].filter(Boolean);
    }
    // never settled with him: it happened before without your answer, or your no to it stands from an earlier night ("again"
    // only for what did happen with him)
    const prior = priorOf(state, beat);
    const before = prior && withMan(state.arc?.ledger ?? {}, beat.first, state.plan?.manKey ?? null)?.done ? `Before ${what} with ${v.him} again` : `Before ${what}, a first with ${v.him},`;
    if (beat.turns >= 1 && beat.asked !== false) {
        const heavy = beat.weight >= 3;
        return [`She has asked you, or asks now, about ${what}${prior ? ` with ${v.him}` : `, a first with ${v.him}`}.`, cond ? { keep: cond } : '',
            { must: `She judges your last message strictly; only a clear yes in your own words to exactly that counts${heavy && !cond ? ', and then she makes sure you mean it' : ''}.` },
            { keep: cond ? 'A no or not yet she takes at once.' : 'A no or not yet she takes at once; tonight it does not happen.' },
            { keep: cond ? 'Anything else is no answer; she waits or asks once more.' : 'A question, a joke, another subject or something about yourself is no answer; she waits or asks once more.' }].filter(Boolean);
    }
    const heavy = beat.weight >= 3;
    if (['bf-first', 'stays-ours'].includes(beat.who) && who) return [`${before} ${who}, ${way}.`, { drop: `She is ${nerves}.` }, 'She tells you how she feels about it; tonight goes on without it.'];
    return [`${before} she asks you ${way}${beat.who === 'may-i' || !who ? '' : `; ${who}`}.`, prior ? { keep: PRIOR_WORDS[prior] } : '', cond ? { keep: cond } : '', { drop: `She is ${nerves}.` },
        heavy && !cond && !prior ? { drop: 'She says what it would mean, that it cannot be undone, and what she needs from you.' } : '',
        { keep: 'She asks how you really feel; no, not yet or only if are all real answers. Then she waits.' }].filter(Boolean);
}
/** The same on a Bull card (her boyfriend's answer) */
const PRIOR_BULL = {
    unasked: 'It happened with you once before, without his answer.',
    no: 'Last time it was a no.',
    notyet: 'Last time it was a not yet.',
    open: 'It is not settled yet.',
};
/** Words in the note's own lines (the deck's and her block's) that name an act */
const ACT_WORDS = { kiss: /\bkiss\w*/i, hands: /\bhands?\b|\btouch\w*/i, 'her-mouth': /\bher mouth\b|\bgoes down on (?:him|you)\b/i, 'his-mouth': /\bhis mouth\b|\byour mouth\b|\bgoes down on her\b/i, toy: TOY_RX, anal: /\banal\b/i, overnight: /\bthe (?:whole )?night\b|\bfalls? asleep\b/i };
/** Acts you said no to with the man of this meeting (tonight, or before and not asked again since): their words, or null */
function refusedRx(state) {
    const key = state?.plan?.manKey ?? manKey(state?.man);
    const L = state?.arc?.ledger ?? {};
    // (a leeway night: what she goes behind his no on tonight is no refused act tonight)
    const acts = Object.keys(ACT_WORDS).filter(k => (obj(state?.arc?.no) && state.arc.no[k] === true) || (obj(withMan(L, k, key)?.no) && state?.plan?.own?.[k] !== 'behind'));
    return acts.length ? new RegExp(acts.map(k => ACT_WORDS[k].source).join('|'), 'i') : null;
}
/** Why a question about an act done with him before is asked as a real question: in words for the note */
const PRIOR_WORDS = {
    unasked: 'It happened with him once before, without your answer.',
    no: 'Last time it was a no; a no again she takes at once.',
    notyet: 'Last time it was a not yet; a no or not yet she takes at once.',
    open: 'It is not settled with him yet.',
};
/** An asking beat about an act already done with this man, not settled with him: why ('unasked', 'no', 'notyet', 'open'), or '' */
function priorOf(state, beat) {
    if (beat?.kind !== 'ask' || beat.again || beat.follow) return '';
    const m = withMan(state?.arc?.ledger ?? {}, beat.first, state?.plan?.manKey ?? manKey(state?.man));
    if (obj(m?.no)) return m.no.is === 'notyet' ? 'notyet' : 'no';
    if (!m?.done || settledWith(m)) return '';
    return m.asked === 'none' ? 'unasked' : 'open';
}
function manLine(deck, man, v) {
    if (man.fromCard) return `${v.him} looks as he always does; ${clean(item(deck, 'personality', man.personality)?.text)}.`;
    return `${man.name ? `${v.him} is` : 'He is'} ${clean(item(deck, 'body', man.body)?.text)}; ${clean(item(deck, 'personality', man.personality)?.text)}; as a lover ${clean(item(deck, 'bedStyle', man.bedStyle)?.text)}.`;
}
function compareLine(deck, man, v, bull) {
    const like = clean(fill(item(deck, 'liking', man.liking)?.[bull ? 'with' : 'text'], v));
    const cmp = clean(fill(item(deck, 'compare', man.compare)?.[bull ? 'with' : 'text'], { ...v, a: man.aspectA, b: man.aspectB }));
    return like && cmp ? `${cap(like)}; ${cmp}.` : '';
}
function photoLine(kind, v, mode) {
    const to = mode === 'away' ? 'you' : v.partner;
    if (kind === 'frame') return `She sends ${to} one still from her phone, set down where it can see them.`;
    if (kind === 'selfie') return `She sends ${to} one selfie in this reply.`;
    return `She sends ${to} one photo in this reply.`;
}
/** Runs of six or more words the reply took from the note */
export function echoed(note, reply) {
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
    const n = norm(String(note).replace(/^\[For this reply only:|\]$/g, ''));
    const r = ` ${norm(reply).join(' ')} `;
    const hits = [];
    for (let i = 0; i + 6 <= n.length; i++) {
        const run = n.slice(i, i + 6).join(' ');
        if (r.includes(` ${run} `)) hits.push(run);
    }
    return hits;
}

// ---------------------------------------------------------------------------------------------------- the clock
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Morning (5 to 11), evening (12 to 20) or night (21 to 4) */
export function partOf(hour) {
    if (!Number.isInteger(hour) || hour < 0) return null;
    return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 21 ? 'evening' : 'night';
}
/** Time words, for a reply with no sheet or your own message: the next morning, later that night, an hour later, days later */
export function timeWords(text) {
    const t = String(text ?? '').replace(/\[(?:📷|🎬)[^\]]*\]/g, ' ');
    if (/\b(?:days|a week|weeks) later\b|\bthe (?:next|following) (?:week|weekend)\b|\bdays (?:went|passed) by\b/i.test(t)) return { days: 2, part: null };
    if (/\b(?:the )?next (?:morning|day)\b|\bthe (?:following|day after|morning after)\b|\bwhen (?:i|she|we|you|they) wo(?:ke|ken)\b|\b(?:wakes?|woke|waking) up\b|\bskip to (?:the )?(?:next )?morning\b/i.test(t)) return { days: 1, part: 'morning' };
    if (/\blater (?:that|this) night\b|\bthat night\b|\bafter midnight\b/i.test(t)) return { days: 0, part: 'night' };
    const h = t.match(/\b(an?|one|two|three|four|five|six|\d{1,2}) hours? later\b/i);
    if (h) return { days: 0, part: null, hours: ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 })[h[1].toLowerCase()] ?? Number(h[1]) };
    return null;
}
/**
 * The clock moves by one reply: from its Scene sheet's time (an hour, from the extension's getPhotoHour, and a weekday)
 * when there is one, else from time words. A new day starts when a morning follows the night; a jump of days by the
 * weekday or the words. No real-world clock.
 */
export function tickClock(clock, { hour = -1, time = '', elapsed = '', text = '', from = '' } = {}) {
    const c = { day: 0, part: 'evening', hour: null, weekday: null, from: 'start', ...(obj(clock) ? clock : {}) };
    const wd = WEEKDAYS.findIndex(d => new RegExp(`\\b${d}\\b`, 'i').test(String(time)));
    // "afternoon, around 1:05" is 13:05
    if (Number.isInteger(hour) && hour >= 1 && hour < 12 && /\b(?:afternoon|evening|pm)\b/i.test(String(time))) hour += 12;
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) {
        let days = 0;
        const jump = wd >= 0 && c.weekday !== null ? (wd - c.weekday + 7) % 7 : 0;
        if (jump >= 2) days = jump;
        else if (c.hour !== null && hour >= 5 && (c.hour < 5 || c.hour > hour + 2)) days = 1;
        else if (/\b(\d+) days?\b/i.test(String(elapsed))) days = Number(String(elapsed).match(/\b(\d+) days?\b/i)[1]);
        return { day: c.day + days, part: partOf(hour), hour, weekday: wd >= 0 ? wd : (c.weekday !== null ? (c.weekday + days) % 7 : null), from: from || 'the Scene sheet' };
    }
    // a reply's own words count only where it sets its scene, at its start; "woke up" in a morning is no new day
    const w = timeWords(`${elapsed} ${String(text).slice(0, 300)}`);
    if (!w) return c;
    if (w.days === 1 && c.part === 'morning' && !/\bnext (?:morning|day)\b|\bthe (?:following|day after|morning after)\b|\bskip to\b/i.test(`${elapsed} ${String(text).slice(0, 300)}`)) return c;
    const out = { ...c, day: c.day + (w.days ?? 0), from: from || 'time words' };
    if (w.part) { out.part = w.part; out.hour = w.part === 'morning' ? 8 : 23; }
    if (w.hours && c.hour !== null) { const h = c.hour + w.hours; out.hour = h % 24; out.part = partOf(out.hour); if (h >= 24 + 5) out.day++; }
    if (out.weekday !== null && w.days) out.weekday = (out.weekday + w.days) % 7;
    return out;
}
/** On a Bull card, your own plain message that she has left (she leaves, she went home): the meeting ends there */
export function leftYou(card, user) {
    if (!card.bull) return false;
    const t = String(user ?? '').replace(/"[^"]*"|“[^”]*”/g, ' ');
    return /\bshe (?:leaves|left|has left|is gone|goes home|went home|heads home|headed home)(?:\s+(?:for home|home|my (?:place|flat|apartment|house)|the (?:flat|apartment|building|house)))?\s*(?:[.!…*,;]|$)/im.test(t);
}
/**
 * The plan is used up while she is still with him: what comes later, from the deck's later table, each once. Staying the
 * night is a first, asked before the night gets there; not agreed, she goes home, as her wish. false: nothing more
 * (she is on her way home, or came home in a branch): the meeting ends.
 */
function extendLater(deck, card, state, rng) {
    const p = state.plan;
    const L = state.arc.ledger;
    // her own question whether it can be fine from now on, set aside for afterwards: now, the plan is through
    if (followNow(deck, card, state)) return true;
    const table = deck.tables.later ?? [];
    const used = new Set(p.beats.filter(b => b.kind === 'later').map(b => b.item?.id));
    const add = (...ids) => { for (const id of ids) { const it = table.find(i => i.id === id); if (it && (!used.has(id) || id === 'l-still')) { p.beats.push({ kind: 'later', item: it, min: 1, done: null, tag: null }); used.add(id); } } };
    // nothing more is planned after your stop, or a branch in which she comes home: the meeting itself ends only on the
    // sheet's "left him", your pin or /ppstory end
    if (p.noLater || p.beats.some(b => b.home)) return true;
    if (used.has('l-way-home')) {
        // once in each part of the day; between them no note at all (never "it's over" while she is with him)
        const now = `${state.clock?.day ?? 0}/${state.clock?.part ?? ''}`;
        if (p.stillAt !== now || p.tellNow?.length) { add('l-still'); p.stillAt = now; }
        return true;
    }
    if (p.laterStarted) return true;
    // the evening isn't over yet (the clock knows): no goodbye yet; once per part of the day, a plain line
    const key = manKey(state.man);
    const night = askNeed(state.arc, 'overnight', key, { card });
    const stay0 = night === null;
    if (!stay0 && state.clock?.from !== 'start' && state.clock?.part === 'evening' && state.withHim !== 'left him') {
        const now = `${state.clock.day}/evening`;
        if (p.stillAt !== now) { add('l-still'); p.stillAt = now; p.beats.at(-1).early = true; }
        return true;
    }
    p.laterStarted = true;
    // a night that stopped, was cut short or brought nothing: no second round, no night together
    const branch = ['no', 'notyet', 'bf-first', 'stays-ours', 'stopped'].includes(p.how) || p.beats.some(b => b.kind === 'after' && b.branch) || (!!p.capped && !(p.seen ?? []).length)
        || (card.bull && !!p.leeway && (!!p.capped || !!p.setAside?.length || p.noTonight === true || !!p.stopBy));
    const sexTonight = (p.seen ?? []).some(a => ['sex-condom', 'sex-bare'].includes(a)) || state.arc.yes?.['sex-condom'] === 'yes' || L['sex-condom'].agreed === true;
    const second = table.find(i => i.id === 'l-second');
    // (a Bull card's leeway night: not after he said tonight he wants to be asked first, or no, about what it brings; without a
    // condom it is sex with you all the same)
    const heldBack = (k) => card.bull && !!p.leeway && (withMan(L, k, key)?.askFirst === true || obj(withMan(L, k, key)?.no));
    if (!branch && sexTonight && rng() < 0.3 && second && !needsOf({ kind: 'later', item: second }, state.arc, p.bare, key, { card }).length && ![...crossesOf({ kind: 'later', item: second }, p.bare), ...crossesOf({ kind: 'later', item: second }, false)].some(heldBack)) add('l-second');
    const stayOk = askNeed(state.arc, 'overnight', key, { card }) === null;
    const ask = ['first', 'again'].includes(askNeed(state.arc, 'overnight', key, { card }));
    const morning = state.clock?.part === 'morning';
    // (a Bull card's leeway night: before she sleeps there, she asks you; only your clear yes lets her stay)
    if (!branch && stayOk && card.bull && p.leeway && !morning) {
        p.beats.push(stayAsk(makeAsk(deck, L, 'overnight', { rng, bull: true, memory: state.memory, place: state.place, card, key, again: false, leeway: true })));
        add('l-sleep', 'l-wake', 'l-breakfast');
    } else if (!branch && stayOk) add(...(morning ? [] : ['l-sleep']), 'l-wake', 'l-breakfast');
    else if (!branch && !morning && ask && (state.lastActs ?? []).length) {
        // the story is still in the middle of it: the question waits for a quieter reply
        p.laterStarted = false;
        return true;
    } else if (!branch && !morning && ask) {
        const a = makeAsk(deck, L, 'overnight', { rng, bull: card.bull, memory: state.memory, place: state.place, card, key, again: askNeed(state.arc, 'overnight', key, { card }) === 'again', leeway: !!p.leeway });
        // (a Bull card's leeway night: staying is mostly her own call, told after)
        const how = card.bull && p.leeway ? leewayHow(deck, card, p, L, 'overnight', key, a, rng) : null;
        const own = how && !['askYou', 'skip'].includes(how);
        if (own) p.own = { ...(obj(p.own) ? p.own : {}), overnight: how };
        else p.beats.push(how === 'askYou' ? yourNoAsk(a) : a);
        p.firsts.push('overnight');
        // (a Bull card's leeway night, whether it is her own call or she asked him: before anything says she stays, she asks
        // you plainly and waits for your answer, read from the form; after your no from before, her question about it is that)
        if (card.bull && p.leeway && how !== 'askYou') p.beats.push(stayAsk(a));
        add('l-sleep', 'l-wake', 'l-breakfast');
    } else if (!morning) add('l-not-staying');
    add('l-goodbye', 'l-way-home');
    return true;
}
/** She is home: the meeting is over; what follows at home comes from the deck's home table, each once */
function endMeeting(state, why = '') {
    const p = state.plan;
    if (p && !p.over) {
        p.over = true;
        // her check about your words that she did not get to ask tonight: at the next meeting with him
        const carry = [...(p.carry ?? []), ...p.beats.filter(x => x.confirm && x.done === null).map(x => ({ about: x.first, is: x.wants, man: x.man }))];
        if (carry.length) state.pendingConfirm = [...(Array.isArray(state.pendingConfirm) ? state.pendingConfirm : []), ...carry].filter((x, i, all) => all.findIndex(y => y.about === x.about && y.man === x.man) === i).slice(-6);
        // what was new with him tonight went well, unless the night stopped or turned on a no (her own question waits for that)
        const bad = ['no', 'notyet', 'stopped', 'stop', 'bf-first', 'stays-ours'].includes(p.how);
        const n = state.memory.meeting - 1;
        for (const k of LEDGER) {
            const m = withMan(state.arc.ledger, k, p.manKey);
            if (m?.done && m.meeting === n && m.well === undefined) m.well = !bad;
            // meetings it happened in with him and went well (on a Bull card, her question to her boyfriend waits for two): a
            // night that ended on an answer to something else still went well for what happened; your stop or hers did not
            if (m?.seen === n && !['stopped', 'stop'].includes(p.how) && !p.beats.some(b => b.kind === 'redirect' && ['stop'].includes(b.item?.follow))) m.wellMeetings = (m.wellMeetings ?? 0) + 1;
        }
    }
    if (state.home) return;
    state.home = true;
    state.homeTrack = { day: state.clock?.day ?? 0, part: state.clock?.part ?? null, done: [], why };
}
const HOME_STEPS = ['home', 'morning', 'days'];
/** At home after a meeting: that night, the next morning, days later, each once, as the clock reaches it */
function homeNote(deck, card, state, rng, alt = false) {
    const h = state.homeTrack;
    if (!obj(h) || !Array.isArray(h.done)) return '';
    const c = state.clock ?? {};
    const due = (c.day ?? 0) >= (h.day ?? 0) + 2 ? 'days' : (c.day ?? 0) >= (h.day ?? 0) + 1 ? 'morning' : 'home';
    if (h.done.includes(due)) return '';
    for (const s of HOME_STEPS.slice(0, HOME_STEPS.indexOf(due))) if (!h.done.includes(s)) h.done.push(s);
    h.done.push(due);
    const usedHome = Array.isArray(state.arc.homeUsed) ? state.arc.homeUsed : [];
    const it = draw((deck.tables.home ?? []).filter(i => !usedHome.includes(i.id)), { rng, ctx: { home: due, mode: card.bull ? 'with' : 'away' } });
    if (!it) return '';
    state.arc.homeUsed = [...usedHome, it.id].slice(-30);
    const v = { she: card.name, partner: card.partner || 'her boyfriend' };
    const t = clean(fill(card.bull ? (it.with ?? it.text) : it.text, v), { normal: !card.bull });
    const lead = due === 'days' ? 'Days later' : due === 'morning' ? 'The next morning' : (['night', 'evening'].includes(h.part) ? 'That night' : 'Back home that day');
    const where = card.bull ? `${v.she} is home with ${v.partner}` : `${v.she} is home with you`;
    const guard = card.bull ? GUARD.with[alt ? 1 : 0] : 'Write her; your words, acts and feelings stay yours. If your message steers elsewhere, follow it.';
    // a Bull card's leeway: what she still owes him she tells him now, at home (under a hundred words: the home moment gives way
    // to it; a telling that still does not fit waits for the next note at home)
    const mk = (item, tell) => `[For this reply only: ${lead}, ${where}${item ? `; ${t}` : ''}.${tell ? ` ${tell}` : ''} ${guard} ${CLOSE[alt ? 1 : 0]}]`;
    for (const max of card.bull ? [3, 2, 1] : []) {
        const owed = owedTelling(deck, card, state, { where: 'home', messageId: Number.isInteger(state.appliedReply) ? state.appliedReply : null, max });
        if (!owed) break;
        const fit = [mk(true, owed.lines.tell), mk(false, owed.lines.tell)].find(x => words(x) <= 94);
        if (fit) { owed.commit(); return fit; }
    }
    return mk(true, '');
}
/**
 * Her telling you in the opening note, in short (the deck's askTell item's "opening"): the same choice, a no always told
 * plainly. An item without it (an older deck) says it in its own two full lines.
 */
function openingTell(deck, card, st, first, v) {
    const t = askTell(deck, card, st, { kind: 'ask', first, partner: { answer: 'yes' } }) ?? TELL_DEFAULT;
    if (typeof t.opening === 'string' && t.opening.trim()) return `${cap(clean(fill(t.opening, v)))}.`;
    const line = (answer) => tellLine(deck, card, st, { kind: 'ask', first, partner: { answer } }, v);
    const lc = (s) => `${s[0].toLowerCase()}${s.slice(1)}`;
    return `If she asks, ${lc(line('yes')).replace(/\.$/, '')}; on a no or not yet, ${lc(line('no'))}`;
}
/**
 * Before her first meeting in this chat (a meeting starts from the Scene sheet of the reply that brought it, so that reply
 * has no meeting yet): a short note from what is known without reading any text, so it is not written from the card
 * alone. What is already behind her with the man of the greeting's story (on a Bull card, you); that before anything new
 * she asks (her boyfriend on a Bull card, you on a normal one), only once the scene has come to it; on a Bull card
 * whether she tells you what she asked him or keeps it to herself (the askTell roll for the first she would ask next, the
 * same choice as the meeting's ask note about it). All of it conditional: no place, man or act assumed; bare and finishing
 * inside never named. It draws nothing and changes nothing.
 * between: the same note between meetings (at home after one, the home notes used up for now): what is behind her with
 * each man of hers she has met (the last one first), what is fine with him from now on, and the rest as above.
 */
function openingNote(deck, card, state, { greeting = '', user = '', alt = false, between = false } = {}) {
    const v = { she: card.name, partner: card.partner || 'her boyfriend' };
    const k = alt ? 1 : 0;
    const asks = card.bull ? v.partner : 'you';
    // the guard in full and the line that keeps your steering: never cut
    let guard = card.bull ? GUARD.with[k] : 'Write her; your words, acts and feelings stay yours. If your message steers elsewhere, follow it.';
    const steer = card.bull ? `If your message already went there, she goes with you and tells ${v.partner} afterwards.` : '';
    // (a Bull card, its meetings planned with the leeway: whether she asks him first or tells him after is her own call each time)
    const lee = card.bull && leewayOn(deck);
    if (between) {
        // between meetings: nothing is planned, nothing is recited, no question is pending; only that anything new with
        // another man is asked first, and only where the scene itself leads there
        const rule = lee ? `Nothing is planned. If the scene itself leads you two to something new, she asks ${v.partner} first or tells him after, her call.`
            : card.bull ? `Nothing is planned. Only if the scene itself leads you two to something new, she asks ${v.partner} first.`
                : 'Nothing is planned. Only if the scene itself turns to another man, anything new with him she asks you first, and only a clear yes in your own words counts.';
        // what she still owes him from the last meeting she tells him now (a call, a text)
        const mk = (tell) => `[For this reply only: ${[rule, tell, steer, guard, CLOSE[k]].filter(Boolean).join(' ')}]`;
        // (only where it fits under a hundred words, three steps, two or one; else it waits)
        for (const max of lee ? [3, 2, 1] : []) {
            const owed = owedTelling(deck, card, state, { where: 'between', messageId: Number.isInteger(state.appliedReply) ? state.appliedReply : null, max });
            if (!owed) break;
            if (words(mk(owed.lines.tell)) <= 95) { owed.commit(); return mk(owed.lines.tell); }
        }
        return mk('');
    }
    // the man of the greeting's story: you on a Bull card; on a normal card the one man of hers the greeting names, if any;
    // her history with him as it stands once he is the man of a meeting (the greeting's story is his then), on a copy
    const named = (card.men ?? []).map(m => m.name).filter(x => x && new RegExp(`\\b${esc(x)}\\b`).test(String(greeting ?? '')));
    const key = card.bull ? 'you' : (named.length === 1 ? named[0] : null);
    const L = structuredClone(state.arc.ledger);
    if (key) assignHistory(L, key, card);
    // whom she would ask about: the one man of hers your message names, else the greeting's man unless your message names
    // another of hers; else no name rather than the wrong one
    const inYours = card.bull ? [] : (card.men ?? []).map(m => m.name).filter(x => x && new RegExp(`\\b${esc(x)}\\b`, 'i').test(String(user ?? '')));
    const him = card.bull ? 'you' : inYours.length === 1 ? inYours[0] : (!inYours.length && key) ? key : 'another man';
    // as the next meeting will see it: a yes was for one night, and a new meeting starts with none
    const arc = { ...state.arc, ledger: L, yes: {} };
    const need = (x, kk) => askNeed(arc, x, kk, { card });
    // (a Bull card whose own rule is bare with a man who met her condition, and you did: sex, not sex with a condom)
    const said = (x) => { const w = x === 'sex-condom' && card.bull && card.bare === 'agreed-if' && key && metCondition(L, key) ? 'sex' : (W.items[x] ?? x); return card.bull ? w.replace(/\bhim\b/g, 'you').replace(/\bhis\b/g, 'your') : w; };
    const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
    const isAre = (xs) => (xs.length > 1 ? 'are' : 'is');
    // what the greeting's story put behind her with him: settled (no need to ask), fine from now on, or a light check (never
    // bare or finishing inside)
    const h = key ? (() => {
        const done = LEDGER.filter(x => !['sex-bare', 'finish-inside'].includes(x) && withMan(L, x, key)?.done);
        const fine = (x) => CHECK_AGAIN.includes(x) && (withMan(L, x, key)?.standing === true || L[x]?.agreed === true);
        return { name: card.bull ? 'you' : key, free: done.filter(x => need(x, key) === null && !fine(x)).map(said), fine: done.filter(x => need(x, key) === null && fine(x)).map(said),
            light: done.filter(x => need(x, key) === 'again').map(said), short: false };
    })() : null;
    let tell = '';
    if (card.bull) {
        const first = MAIN.find(x => need(x, 'you') === 'first') ?? 'opening';
        tell = openingTell(deck, card, { seed: state.seed, rolls: state.rolls, plan: { n: state.memory?.meeting ?? 0 } }, first, v);
    }
    const lines = () => (!h ? [] : [
        h.free.length ? `With ${h.name}, ${list(h.free)} already happened${h.fine.length ? `, and ${list(h.fine)} ${isAre(h.fine)} ${W.allowed.yes}` : ''}; no need to ask.`
            : h.fine.length ? `With ${h.name}, ${list(h.fine)} ${isAre(h.fine)} ${W.allowed.yes}; no need to ask.` : '',
        h.light.length ? `${cap(list(h.light))}${h.short ? ', at most a light check.' : ` ${isAre(h.light)} not new with ${h.name}; at most a light check with ${asks}.`}` : '']);
    let but = 'but ';
    const text = () => [
        ...lines(),
        lee ? `Anything new, once the scene leads there, she asks ${asks} first or tells him after, her call.`
            : `Before anything new with ${him} she asks ${asks}, ${but}only once the scene leads ${card.bull ? 'you two' : 'them'} to it.`,
        steer,
        card.bull ? tell : 'Only a clear yes in your own words counts.',
        guard, CLOSE[k]].filter(Boolean).join(' ');
    // under a hundred words: first what loses nothing (a light check right after the line that names him does not name him
    // or her boyfriend again; the guard's other full wording when it is the shorter; the asking line without its "but"),
    // then what is behind them from the end, then her telling; never the asking line, your steering or the guard
    if (h && words(text()) > 95 && (h.free.length || h.fine.length)) h.short = true;
    if (words(text()) > 95 && words(GUARD.with[1 - k]) < words(guard) && card.bull) guard = GUARD.with[1 - k];
    if (words(text()) > 95) but = '';
    if (h) for (const f of ['light', 'fine', 'free']) while (words(text()) > 95 && h[f].length) h[f] = h[f].slice(0, -1);
    if (words(text()) > 95) tell = '';
    return `[For this reply only: ${text()}]`;
}
/**
 * A meeting that runs on with nothing left in its plan (it ends only on the sheet's "left him", your pin or command):
 * only what holds at every step of a meeting, no direction of its own. The reply follows your message; nothing new with
 * him starts unless she asks first (on a Bull card: if your message already went there, she goes with you and tells her
 * boyfriend afterwards); the guard. It draws nothing and changes nothing.
 */
function runOnNote(card, state, alt = false, deck = null) {
    const k = alt ? 1 : 0;
    const v = { him: card.bull ? 'you' : (state.man?.name || 'him'), partner: card.partner || 'her boyfriend' };
    // a night that turned on your no or stop, or on her own no: nothing new starts tonight, and nothing invites a new question
    const p = state.plan;
    // (a Bull card's leeway night: also after your plain no tonight)
    const stopped = !!p && (p.noLater === true || ['no', 'notyet', 'stop', 'stopped', 'bf-first', 'stays-ours'].includes(p.how) || (p.beats ?? []).some(b => b.kind === 'ask' && ['no', 'notyet'].includes(b.answer)) || (card.bull && !!p.leeway && p.noTonight === true));
    // a Bull card's leeway night: nothing new starts from her side tonight, said as her own choice (after a no, whose it was)
    const lee = card.bull && !!p?.leeway;
    const whose = !lee || !stopped ? '' : p.noLater === true || p.stopBy === 'you' || p.noTonight === true ? ' after your no' : p.stopBy === 'bf' ? ` after ${v.partner}'s no` : ' by her own choice';
    const ask = lee ? `${stopped ? `nothing new starts tonight${whose}` : `she starts nothing new tonight, her own choice, not ${v.partner}'s`}, and if your message already went there, she goes with you and tells ${v.partner} after`
        : stopped ? (card.bull ? `nothing new starts tonight, and if your message already went there, she goes with you and tells ${v.partner} afterwards` : `nothing new with ${v.him} starts tonight`)
            : card.bull ? `nothing new with you starts unless she asks ${v.partner} first, and if your message already went there, she goes with you and tells ${v.partner} afterwards`
                : `nothing new with ${v.him} starts unless she asks you first, and only a clear yes in your own words counts`;
    // the nights she tells him the same night: what she still owes him from tonight
    const note = (tell) => `[For this reply only: The reply carries on from your message; ${ask}.${tell} ${GUARD[card.bull ? 'with' : 'away'][k]} ${CLOSE[k]}]`;
    // (her telling only where it fits under a hundred words, with or without what she tells you, three steps, two or one; else it
    // waits, at home at the latest)
    for (const max of lee && p.tellNight && deck && !stopped && p.noTonight !== true && p.noDetails !== true ? [3, 2, 1] : []) {
        const owed = owedTelling(deck, card, state, { where: 'night', messageId: Number.isInteger(state.appliedReply) ? state.appliedReply : null, max });
        if (!owed) break;
        const full = [` ${owed.lines.tell}${owed.lines.you ? ` ${owed.lines.you}` : ''}`, ` ${owed.lines.tell}`].find(x => words(note(x)) <= 94);
        if (full !== undefined) { owed.commit(); return note(full); }
    }
    return note('');
}

// ---------------------------------------------------------------------------------------------------- one turn
/** A state broken by hand or by an old version is mended, never thrown on */
export function repairState(deck, card, state, rng = Math.random) {
    if (!obj(state.arc) || !obj(state.arc.ledger)) state.arc = newState(deck, card, { rng }).arc;
    for (const k of LEDGER) if (!obj(state.arc.ledger[k])) state.arc.ledger[k] = { bf: false, other: false, firstWith: null, agreed: null, source: 'repaired' };
    for (const k of ['yes', 'declined']) if (!obj(state.arc[k])) state.arc[k] = {};
    if (!Array.isArray(state.arc.conditions)) state.arc.conditions = [];
    // (a Bull card's leeway: what she still owes her boyfriend; anything broken in it goes)
    if (state.arc.owed !== undefined) state.arc.owed = Array.isArray(state.arc.owed) ? state.arc.owed.filter(e => obj(e) && LEDGER.includes(e.k) && typeof e.how === 'string') : [];
    if (!obj(state.memory)) state.memory = { used: {}, meeting: 0, recent: [] };
    if (!obj(state.memory.used)) state.memory.used = {};
    if (!Number.isInteger(state.memory.meeting) || state.memory.meeting < 0) state.memory.meeting = 0;
    if (!Array.isArray(state.log)) state.log = [];
    if (!obj(state.men)) state.men = {};
    if (!obj(state.pins)) state.pins = {};
    if (!Number.isInteger(state.appliedReply)) state.appliedReply = -1;
    if (!obj(state.clock) || !Number.isInteger(state.clock.day)) state.clock = { day: 0, part: 'evening', hour: null, weekday: null, from: 'start' };
    if (state.homeTrack !== null && state.homeTrack !== undefined && (!obj(state.homeTrack) || !Array.isArray(state.homeTrack.done))) state.homeTrack = null;
    if (state.home && !state.homeTrack) state.homeTrack = { day: state.clock.day, part: state.clock.part, done: ['home', 'morning', 'days'], why: 'repaired' };
    if (state.plan !== null && state.plan !== undefined && !validPlan(state.plan)) state.plan = null;
    if (state.man !== null && state.man !== undefined && !obj(state.man)) state.man = null;
    // her history per man; a chat kept before it was: what was done with another man goes to the chat's first man
    for (const k of LEDGER) {
        const e = state.arc.ledger[k];
        if (!obj(e.men)) e.men = {};
        for (const [key, m] of Object.entries(e.men)) if (!obj(m) || typeof m.done !== 'boolean') delete e.men[key];
    }
    if ((Number(state.v) || 3) < 4) {
        // a chat kept before her history was per man, with no chat to rebuild it from: which man cannot be known, so nobody's
        // (only the weight); every man is asked his firsts
        for (const k of LEDGER) { const e = state.arc.ledger[k]; if (e.other && !Object.values(e.men).some(m => m?.done)) e.before = true; }
        state.v = 4;
    }
    return state;
}
/** A fresh chat's state: the arc from the card and the greeting the chat began with */
export function newState(deck, card, { rng, greeting = -1 }) {
    return { v: 4, greeting, arc: { ledger: seedLedger(deck, card, { rng, greeting }), yes: {}, declined: {}, conditions: [], lastLeft: null, bareRaised: false },
        men: {}, man: null, plan: null, pins: {}, memory: { used: {}, meeting: 0, recent: [] }, log: [], reword: false, home: false, homeTrack: null, appliedReply: -1,
        clock: { day: 0, part: 'evening', hour: null, weekday: null, from: 'start' }, withHim: '' };
}
function startMeeting(deck, card, state, { rng, messageId, midScene, recent = [], manName = '', guessed = false, greetingMan = null }) {
    const named = (card.men ?? []).find(m => m.name && manName && m.name.toLowerCase() === manName.toLowerCase());
    const who = card.bull ? { name: 'you', looks: '' } : (named ?? { name: '', looks: '' });
    const n = state.memory.meeting;
    const key = who.name || `new-${n + 1}`;
    // the rolls are kept for the chat (state.rolls, never rewound): the same man and the same night come back on a replay
    const rolls = obj(state.rolls) ? state.rolls : null;
    if (rolls) {
        rolls.men ??= {};
        rolls.meetings ??= {};
        // her block: a meeting planned for the first time keeps a copy of it as it is now; one planned before the block keeps none
        const her = rolls.meetings[n] ? null : ensureHer(deck, card, state);
        // (moment: planned since her asks wait for the moment; a meeting rolled before keeps the timing it was played with)
        // (leeway: a Bull card's meeting planned since deck version 6; one rolled before keeps the rules it was played with)
        rolls.meetings[n] ??= { recent: [...(recent ?? [])].slice(0, 30), reroll: 0, moment: 1, ...(card.bull && leewayOn(deck) ? { leeway: 1 } : {}) };
        if (her) {
            rolls.meetings[n].her = herValues(her);
            markHer(her, HER_SLOTS.filter(s => !s.startsWith('like')));
        }
        state.memory.recent = rolls.meetings[n].recent;
        if (!state.men[key]) {
            if (!rolls.men[key]) {
                const likes = herValuesOk(rolls.meetings[n].her) ? rolls.meetings[n].her : null;
                rolls.men[key] = rollMan(deck, { rng: seededRandom(hash32(`${state.seed}|man|${key}|${rolls.menRerolls?.[key] ?? 0}`)), bull: card.bull, name: who.name, cardLooks: who.looks, memory: state.memory, herAge: card.age, her: likes });
                if (likes && validHer(rolls.her)) markHer(rolls.her, ['like1', 'like2']);
            }
            state.men[key] = { ...structuredClone(rolls.men[key]), meetings: 0 };
        }
    } else {
        state.memory.recent = recent ?? [];
        state.men[key] ??= rollMan(deck, { rng, bull: card.bull, name: who.name, cardLooks: who.looks, memory: state.memory, herAge: card.age });
    }
    state.men[key].key = key;
    state.man = state.men[key];
    // what she did with another man before the chat (its greeting) is his only when he is the man of the greeting's story
    // (on a Bull card, you); otherwise it only makes a first lighter
    if (greetingMan && key === greetingMan) assignHistory(state.arc.ledger, key, card);
    // a yes is for tonight, and so is your raising bare: a new meeting starts with neither (your no to an act stays with
    // that man, in her history, until her next question about it gets a clear yes; only tonight's closing of it goes)
    state.arc.yes = {};
    delete state.arc.no;
    // a Bull card: her "with my boyfriend first" happens with him a rolled number of meetings later; she tells you so
    const bfDone = [];
    for (const k of LEDGER) {
        const e = state.arc.ledger[k];
        if (card.bull && e?.closedBy === 'bf-first' && Number.isInteger(e.reopenAt) && n >= e.reopenAt) {
            Object.assign(e, { bf: true, agreed: null, source: 'her' });
            delete e.closedBy; delete e.reopenAt;
            bfDone.push(k);
        }
    }
    state.arc.conditions = [];
    state.arc.bareRaised = false;
    const planRng = rolls ? seededRandom(hash32(`${state.seed}|meeting|${n}|${rolls.meetings[n].reroll ?? 0}`)) : rng;
    // the chat began at the night of their first time (GREETING_STAGES): its first meeting may go as far as that
    const firstNight = n === 0 && greetingStage(card, state.greeting).firstNight;
    const pins0 = firstNight ? { ...state.pins, how: state.pins?.how ?? 'all', firstNight: true } : state.pins;
    const leeway = card.bull && rolls?.meetings?.[n]?.leeway === 1 && leewayOn(deck);
    state.plan = buildPlan(deck, card, state.arc, { rng: planRng, man: state.man, memory: state.memory, pins: pins0, midScene, place: state.place, her: herValuesOk(rolls?.meetings?.[n]?.her) ? rolls.meetings[n].her : null, leeway, meetingN: n, rerolledFirst: state.rerollFirst === true, clockDay: clockDayOf(state.clock), startAt: Number.isInteger(messageId) ? messageId : null });
    delete state.rerollFirst;
    if (rolls?.meetings?.[n]?.moment === 1) state.plan.moment = true;
    if (state.plan.leeway) {
        // whether she tells him the same night (from your place, on the way home) or once home: its own roll, nothing else moves
        state.plan.tellNight = seededRandom(hash32(`${state.seed}|tellnight|${n}|${rolls.meetings[n].reroll ?? 0}`))() < LEE(deck, 'sameNight', 0.5);
    }
    if (firstNight) state.plan.firstNight = true;
    state.plan.n = n;
    if (bfDone.length) state.plan.bfDone = bfDone;
    if (guessed) state.plan.guessedMan = true;
    const askRng = rolls ? seededRandom(hash32(`${state.seed}|follow|${n}|${rolls.meetings[n].reroll ?? 0}`)) : rng;
    // her check that she understood your words at home about him, early tonight; else, now and then, her own question
    const pend = (Array.isArray(state.pendingConfirm) ? state.pendingConfirm : []).filter(x => x.man === key);
    if (pend.length) {
        state.pendingConfirm = state.pendingConfirm.filter(x => x.man !== key);
        const at = state.plan.beats.findIndex(b => b.kind === 'arrive') + 1;
        for (const ask of pend) {
            const m = withMan(state.arc.ledger, ask.about, key);
            if (m?.by === 'you' || (ask.is === 'yes' ? m?.standing === true : m?.standing !== true)) continue;
            insertConfirm(deck, card, state, state.plan, ask, askRng, at);
        }
    }
    if (!state.plan.beats.some(b => b.kind === 'ask' && b.follow)) followUp(deck, card, state, askRng, n);
    state.plan.firstMeeting = (state.man.meetings ?? 0) === 0;
    state.plan.started = messageId;
    state.plan.day = state.clock?.day ?? 0;
    state.man.meetings = (state.man.meetings ?? 0) + 1;
    for (const b of state.plan.beats) if (b.item?.id) state.memory.used[b.item.id] = state.memory.meeting;
    state.memory.meeting++;
    state.pins = {};
}
/**
 * At the start of a meeting, now and then (the deck's followUp): for one act from oral upward she has done with him, that
 * went well, some meetings ago, with no standing yes for him and no no to this question before, she asks whether it should
 * just be fine with him from now on, early in the night. Never over your own setting or a no that stands.
 */
function followUp(deck, card, state, rng, n) {
    const f = deck.followUp;
    const p = state.plan;
    const key = manKey(state.man);
    if (!obj(f) || !obj(f.acts) || !p || !key || !Array.isArray(p.beats)) return;
    // a Bull card: once it has happened with you on two meetings that went well, she asks her boyfriend with good odds
    if (rng() >= (Number(card.bull ? f.bullChance ?? f.chance : f.chance) || 0)) return;
    // never in the same night as a heavy first
    if (p.beats.some(b => b.kind === 'ask' && !b.again && !b.follow && (b.weight ?? 0) >= 3)) return;
    const L = state.arc.ledger;
    const cands = Object.entries(f.acts).filter(([k, w]) => {
        const m = withMan(L, k, key);
        if (!(Number(w) > 0 && CHECK_AGAIN.includes(k) && !!m?.done && m.standing !== true && m.by !== 'you' && m.offered !== 'no' && (m.followed ?? 0) < (Number(f.times) || 2) && askNeed(state.arc, k, key, { card }) === 'again')) return false;
        // sex without a condom and finishing inside: never by herself unless it happened with him on two meetings, after a yes each time
        if (['sex-bare', 'finish-inside'].includes(k) && (m.yesMeetings ?? 0) < 2) return false;
        if (card.bull) return (m.wellMeetings ?? 0) >= (Number(f.bullAfter) || 2);
        return m.well !== false && Number.isInteger(m.meeting) && n - m.meeting >= (Number(f.after) || 2);
    });
    if (!cands.length) return;
    // a Bull card: an act she checks with him tonight anyway first, her question just before that check (a yes answers it)
    const tonight = card.bull ? cands.filter(([k]) => p.beats.some(b => b.kind === 'ask' && b.again && b.first === k)) : [];
    const pool = tonight.length ? tonight : cands;
    let r = rng() * pool.reduce((s, [, w]) => s + Number(w), 0);
    const k = (pool.find(([, w]) => (r -= Number(w)) < 0) ?? pool[pool.length - 1])[0];
    const a = makeAsk(deck, L, k, { rng, bull: card.bull, memory: state.memory, place: state.place, card, key, follow: true });
    const check = p.beats.findIndex(b => b.kind === 'ask' && b.again && b.first === k);
    const at = card.bull && check >= 0 ? check : p.beats.findIndex(b => b.kind === 'arrive') + 1;
    // a meeting planned since it waits for a calm moment: afterwards, once tonight's plan is through (extendLater), never
    // in the middle of getting closer
    if (p.moment) { p.followAfter = a; return; }
    p.beats.splice(at, 0, a);
    manEntry(L, k, key).followed = (withMan(L, k, key)?.followed ?? 0) + 1;
}
/**
 * Her own question set aside for afterwards (a meeting planned since it waits for a calm moment): it comes once tonight's
 * acts are through, just before the night's aftermath or when the plan is used up, and counts as raised (deck
 * followUp.times) only then. A night that stopped or turned on a no (yours or his, or to that very act tonight), or after
 * which nothing more is planned (your stop), is no calm moment: it is not asked then, nor counted, and may come another
 * night; nor is it asked when it no longer fits (fine from now on already, or your own setting).
 */
function followNow(deck, card, state) {
    const p = state.plan;
    const a = p?.followAfter;
    if (!a || !(p.at >= p.beats.length || p.beats[p.at]?.kind === 'after')) return false;
    delete p.followAfter;
    const m0 = withMan(state.arc.ledger, a.first, p.manKey);
    if (!obj(a) || a.kind !== 'ask' || !LEDGER.includes(a.first) || m0?.standing === true || m0?.by === 'you' || p.noLater
        || ['no', 'notyet', 'stopped', 'stop', 'bf-first', 'stays-ours'].includes(p.how)
        || p.beats.some(b => b.kind === 'ask' && b.first === a.first && ['no', 'notyet'].includes(b.answer))) return false;
    a.way = deck.tables.askWay.find(w => w.pos !== 'before' && wayFits(w, state.place ?? readPlace(), placeLimits(`${card.rules ?? ''}\n${card.rulesOriginal ?? ''}`), card.bull ? 'with' : 'away')) ?? a.way;
    p.beats.splice(p.at, 0, a);
    p.turns = 0;
    const m = manEntry(state.arc.ledger, a.first, p.manKey);
    m.followed = (m.followed ?? 0) + 1;
    return true;
}
/** Pins and skip on the running plan, at once */
function applyPins(deck, card, state, rng) {
    const p = state.plan;
    const pins = state.pins ?? {};
    if (!p || p.over) return;
    if (pins.end) { endMeeting(state, 'your note'); state.pins = {}; return; }
    if (pins.skip && p.beats[p.at] && p.beats[p.at].kind !== 'ask') { p.beats[p.at].done = 'skipped'; p.at++; p.turns = 0; }
    if (pins.noTwist) p.beats = p.beats.filter((b, i) => i < p.at || b.kind !== 'twist');
    if (pins.photos === false) p.photos = {};
    if (pins.slow) {
        // more time before the next step, never before the kiss is asked
        const f = draw(deck.tables.foreplay.filter(x => !x.act && (!p.kissOnly || x.kissNight)), { rng, memory: state.memory, ctx: { mode: card.bull ? 'with' : 'away', kissOnly: p.kissOnly }, ...(herValuesOk(p.her) ? { prefer: herPrefer(deck, p.her, state.arc.ledger) } : {}) });
        if (f) {
            const beat = { kind: 'foreplay', item: f, min: 1, tag: null, done: null };
            const needs = needsOf(beat, state.arc, p.bare, manKey(state.man), { card });
            const fs = needs.map(x => x.k);
            let at = p.at;
            if (needs.some(x => x.need === 'closed')) at = -1;
            else if (fs.length) {
                const ask = p.beats.findIndex((b, i) => i >= p.at && b.kind === 'ask' && fs.includes(b.first));
                at = ask >= 0 ? ask + 1 : -1;
            } else if (p.beats[p.at]?.kind === 'ask') at = p.at + 1;
            if (at >= 0 && at <= p.beats.length - 1) p.beats.splice(at, 0, beat);
        }
    }
    if (pins.how && pins.how !== p.how) {
        // your pin plans the night anew: what was closed tonight by a no may be asked once more (a question, never assumed:
        // your no stays with him in her history until a clear yes)
        delete state.arc.no;
        const done = p.beats.slice(0, p.at);
        const fresh = buildPlan(deck, card, state.arc, { rng, man: state.man, memory: state.memory, pins: { how: pins.how }, midScene: true, place: state.place, her: herValuesOk(p.her) ? p.her : null, leeway: !!p.leeway, meetingN: p.leeway ? p.n : null, clockDay: p.leeway ? (p.clockDay ?? null) : null, startAt: p.leeway ? (p.startAt ?? p.started ?? null) : null });
        state.plan = { ...fresh, beats: [...done, ...fresh.beats.filter(b => b.kind !== 'arrive')], at: done.length, firstMeeting: p.firstMeeting, started: p.started, seen: p.seen ?? [], tellAfter: p.tellAfter ?? [] };
        if (p.moment) Object.assign(state.plan, { moment: true, closer: p.closer ?? 0 }, p.followAfter ? { followAfter: p.followAfter } : {});
        // (a leeway night keeps its meeting, its first-with-you, whether she tells him tonight, and what she has yet to tell you)
        if (p.leeway) Object.assign(state.plan, { n: p.n, firstWithYou: p.firstWithYou, tellNight: p.tellNight });
    }
    state.pins = {};
}
/**
 * One reply since the last note, with its sheet's Story part (part; null when there is none): the ledger takes what
 * actually happened, the plan moves, and she is still with him or not. Nothing is assumed without a sheet.
 */
export function applyReply(deck, card, state, { id = null, user = '', part = null, hour = -1, time = '', elapsed = '', text = '', withUser = false } = {}, rng = Math.random, slot = null) {
    if (Number.isInteger(id)) state.appliedReply = id;
    state.clock = tickClock(state.clock, { hour, time, elapsed, text });
    const plan = state.plan && !state.plan.over && !state.home ? state.plan : null;
    // no meeting running: a small part whose "meeting" is not one of this card kind's own values (a normal card never says
    // "with you", a Bull card never "with him") is refused as a whole: nothing in it is read
    const wrongKind = !plan && obj(part) && Object.hasOwn(part, 'meeting') && !MEETING_VALUES[card.bull ? 'bull' : 'normal'].includes(typeof part.meeting === 'string' ? part.meeting.trim().toLowerCase() : '');
    const outcome = wrongKind ? null : readMeetingPart(card, state, plan, part, user);
    state.arc.bareRaisedNow = false;
    if (!plan) {
        // no meeting: the Scene sheet's small part says whether she is with a man of hers, or on her way to one; only one of
        // her men by name, or a new man; never while that sheet has her with you (normal card)
        if (outcome?.meeting === 'no') state.endedByYou = false;
        const named = (card.men ?? []).find(m => m.name && m.name.toLowerCase() === outcome?.man?.toLowerCase());
        const manOk = card.bull || named || /^a new man$/i.test(outcome?.man ?? '');
        if (outcome && ['way', 'with'].includes(outcome.meeting) && manOk && !(withUser && !card.bull)) {
            state.startFromSheet = { man: named?.name ?? '', already: outcome.meeting === 'with' };
            // the reply that began it: what the same record says happened in it (and on a normal card what she asked you) is
            // taken in once the meeting has started (takeBegun); where she is counts for this turn's place, as a meeting's does
            const begun = beganWith(card, part);
            if (begun) state.startFromSheet.reply = { id, user, part: begun };
            if (outcome.where) state.sheetWhere = outcome.where;
        }
        // at home (normal card): what happened between her and you, and your words that seem to say "from now on" about
        // the last man she met (her question about it waits for the next meeting with him)
        const home = !card.bull && outcome ? noteHappened(state.arc.ledger, { withBoyfriend: outcome.withYou ?? [] }) : [];
        for (const k of home) state.arc.ledger[k].at = id;
        if (home.length) applyOverrides(state);
        const trigger = noteTrigger(deck, card, state, outcome, { id, rng });
        if (home.length || trigger) {
            state.log.push({ messageId: id, turn: slot, taken: true, sheet: true, firsts: [], withYou: home, ...(trigger ? { trigger } : {}) });
            if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
        }
        return outcome;
    }
    state.log.push(takeMeetingReply(deck, card, state, plan, outcome, { id, rng, slot }));
    if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
    return outcome;
}
/** A reply's Story part as a running meeting reads it: the step it is taken at decides which answer may be read (the one strict reader) */
function readMeetingPart(card, state, plan, part, user) {
    const beat0 = plan?.beats?.[plan.at];
    // her other men by name: words about one of them never make her ask about the man of this meeting
    const others = (card.men ?? []).map(m => m.name).filter(n => n && n !== state.man?.name);
    return readOutcome(part, { user, bull: card.bull, toUser: beat0?.toUser === true, askedAbout: beat0?.kind === 'ask' && beat0.asked === true ? beat0.first : '', others, follow: beat0?.kind === 'ask' && beat0.follow === true });
}
/**
 * The fields of a small part (no meeting running) that a meeting reads from the reply that began it: what happened, and on
 * a normal card what she asked you. Only these, never an answer, a standing yes, "left him" or anything else a sheet put
 * there; null when it carries none of them (a stored chat's parts never do).
 */
/** What a meeting takes from the reply that began it: at most a kiss or hands (as only happened) */
const BEGUN_ITEMS = ['kiss', 'hands'];
/** The small part's "meeting" values, per card kind: a part with any other value (the other kind's, or none of the form's) is refused as a whole */
const MEETING_VALUES = { normal: ['no', 'on her way to him', 'with him'], bull: ['no', 'on her way', 'with you'] };
function beganWith(card, part) {
    if (!obj(part)) return null;
    const keys = card.bull ? ['happened'] : ['happened', 'asked'];
    const got = Object.fromEntries(keys.filter(k => k in part).map(k => [k, part[k]]));
    return Object.keys(got).length ? structuredClone(got) : null;
}
/**
 * The reply that began this meeting (its sheet's small part said so): what the same record says happened in it, and on a
 * normal card what she asked you, taken in now that the meeting has started, by the one path every meeting reply takes
 * (read at the meeting's first step, then the ledger, the plan and that reply's log line). Nothing valid in it: nothing
 * is taken and the meeting starts as before. On a Bull card a question to her boyfriend in that reply is not read: his
 * answer is never read from a reply but rolled and given in the note before the reply she asks in, and that reply had none.
 */
function takeBegun(deck, card, state, begun, rng, slot) {
    const plan = state.plan && !state.plan.over && !state.home ? state.plan : null;
    if (!plan || !obj(begun?.part)) return;
    const outcome = readMeetingPart(card, state, plan, begun.part, begun.user);
    // from the reply that began it at most a kiss or hands, as acts that only happened (never asked or answered there);
    // nothing further is taken from that one sheet, never sex, never without a condom, never inside her
    if (outcome) outcome.happened = outcome.happened.filter(a => BEGUN_ITEMS.includes(a));
    // only when the meeting would take something from it: what happened, or her question where the plan asks it first
    // (a question anywhere else a meeting never reads; that reply then only counts as before)
    if (!outcome || (!outcome.happened.length && !(outcome.asked && plan.beats[plan.at]?.kind === 'ask'))) return;
    const line = takeMeetingReply(deck, card, state, plan, outcome, { id: begun.id, rng, slot });
    // one line per reply: the small part's own (what happened between her and you at home) and the meeting's, as one
    const prior = state.log.find(e => e.taken && e.messageId === begun.id);
    if (prior) Object.assign(prior, { ...line, withYou: prior.withYou ?? [], ...(prior.trigger ? { trigger: prior.trigger } : {}) });
    else state.log.push(line);
    if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
}
/**
 * One reply of a running meeting, its sheet's Story part read (outcome; null without a sheet): the ledger takes what
 * actually happened, the plan moves, she is still with him or not. Returns that reply's log line.
 */
function takeMeetingReply(deck, card, state, plan, outcome, { id = null, rng = Math.random, slot = null } = {}) {
    state.lastActs = (outcome?.happened ?? []).filter(a => (ITEM_LEVEL[a] ?? 0) >= 2);
    // whether she is still with him stays as the last sheet said it (a reply with no sheet changes nothing)
    if (outcome?.withHim) state.withHim = outcome.withHim;
    const yes = { ...state.arc.yes };
    const key = manKey(state.man);
    // (acts that happened with him before, never settled with him, seen for the first time tonight in this reply)
    const seen0 = new Set(plan.seen ?? []);
    const unsettled0 = [...new Set((outcome?.happened ?? []).filter(a => !seen0.has(a)).map(a => LEDGER_OF[a]).filter(k => k && withMan(state.arc.ledger, k, key)?.done && !settledWith(withMan(state.arc.ledger, k, key))))];
    const firsts = outcome ? noteHappened(state.arc.ledger, outcome, key, { meeting: state.memory.meeting - 1, at: id, yes }) : [];
    for (const k of firsts) state.arc.ledger[k].at = id;
    // what you set yourself is never overwritten by the sheet
    applyOverrides(state);
    // a Bull card's leeway night: what happened with you without her boyfriend's yes (her own call, behind his no, going
    // without, or where your message or the story went first) is owed him: she tells him after, and nothing is forgotten
    if (card.bull && plan.leeway && outcome) oweTelling(state, plan, outcome, { seen0, firsts, unsettled0, yes, key, id });
    // a first with him that happened before she asked, or again an act that only ever happened without your answer (normal
    // card): she tells you honestly, in the next reply
    const pendingAsk = plan.beats[plan.at]?.kind === 'ask' ? plan.beats[plan.at].first : null;
    if (!card.bull) plan.tellNow = [...new Set([...(plan.tellNow ?? []), ...firsts.filter(k => (outcome?.happened ?? []).some(a => LEDGER_OF[a] === k) && yes[k] !== 'yes' && state.arc.ledger[k].agreed !== true && withMan(state.arc.ledger, k, key)?.standing !== true && k !== pendingAsk && k !== 'photos'),
        ...unsettled0.filter(k => !firsts.includes(k) && yes[k] !== 'yes' && k !== pendingAsk && k !== 'photos')])];
    const beat = plan.beats[plan.at];
    const yesBefore = plan.yesFor;
    const res = advance(deck, plan, state.arc, { outcome, messageId: id, rng, bull: card.bull, clock: state.clock });
    if (yesBefore && plan.yesFor === yesBefore) plan.yesFor = null;
    if (beat?.kind === 'after' && beat.item?.id) state.arc.lastLeft = beat.item.id;
    if (outcome?.bareRaised) { state.arc.bareRaised = true; state.arc.bareRaisedNow = true; }
    // (a Bull card's leeway night: your own message proposed going without; your earlier no to it is then your own to lift)
    if (card.bull && plan.leeway && outcome?.bareYou) {
        plan.bareYou = true;
        state.arc.bareRaised = true;
        const mb = withMan(state.arc.ledger, 'sex-bare', key);
        if (mb?.no?.by === 'you') { delete mb.no; if (obj(mb.hisNo)) { mb.no = mb.hisNo; delete mb.hisNo; } }
    }
    if (outcome?.where) state.sheetWhere = outcome.where;
    // your words that seem to say "from now on" (or to take it back): her question about it comes next, naming him
    const trigger = noteTrigger(deck, card, state, outcome, { id, rng });
    // the meeting ends when the story has her leave him or come home, never because the beats ran out or midnight passed
    if (outcome?.withHim === 'left him') { endMeeting(state, 'the Scene sheet'); state.endedByYou = false; }
    // what the reply did, logged by the turn that took it in (a rewind drops the turns after its point, and their lines)
    const settled = plan.lastStanding ?? null;
    delete plan.lastStanding;
    return { messageId: id, turn: slot, taken: true, beat: beat?.kind ?? null, first: beat?.first ?? null, outcome: res.outcome, sheet: !!outcome, firsts, answer: outcome?.answer ? `${outcome.answer.about} ${outcome.answer.is}` : null,
        asked: card.bull && outcome?.asked && beat?.kind === 'ask' && beat.first === outcome.asked ? { first: beat.first, answer: beat.partner?.answer ?? null } : null, ended: !!state.home && !!plan.over,
        ...(settled ? { standing: settled } : {}), ...(trigger ? { trigger } : {}) };
}
/**
 * Your words that seem to make one act with the man of this meeting (or the last one) fine from now on, or to take that back
 * (the sheet's "standing", only a trigger): she checks she understood, plainly, naming the act and the man, in her next
 * reply (at home: early in the next meeting with him); only your clear yes to that question makes it standing. Not on a
 * Bull card; never for bare or finishing inside where her rule says no or with a man who has not met her condition; not
 * after your no to that question; not over your own setting or her own no; not when nothing would change.
 * Returns what it did ({ about, is, man, asked | refused }), or null.
 */
function noteTrigger(deck, card, state, outcome, { id = null, rng = Math.random } = {}) {
    const s = outcome?.standing;
    const key = manKey(state.man);
    if (!s || card.bull || !key) return null;
    const L = state.arc.ledger;
    const k = s.about;
    if (!obj(L[k])) return null;
    const m = withMan(L, k, key);
    const out = { about: k, is: s.is, man: key };
    if (m?.by === 'you') return { ...out, refused: 'your own setting' };
    if (s.is === 'yes' ? m?.standing === true : m?.standing !== true) return null;
    if (s.is === 'yes' && m?.offered === 'no') return { ...out, refused: 'your no to her question' };
    if (['sex-bare', 'finish-inside'].includes(k) && (card.bare === 'no' || (card.bare === 'agreed-if' && !metCondition(L, key)))) return { ...out, refused: 'her rule' };
    if (L[k].agreed === false) return { ...out, refused: 'closed' };
    const plan = state.plan && !state.plan.over && !state.home && state.plan.manKey === key ? state.plan : null;
    const ask = { about: k, is: s.is, man: key, at: id };
    if (plan) insertConfirm(deck, card, state, plan, ask, rng);
    else state.pendingConfirm = [...(Array.isArray(state.pendingConfirm) ? state.pendingConfirm : []).filter(x => !(x.about === k && x.man === key)), ask].slice(-6);
    return { ...out, asked: true };
}
/** Her question whether she understood you: one act, one man, from now on; next (after a question she is waiting on) */
function insertConfirm(deck, card, state, plan, ask, rng, at = null) {
    if (plan.beats.some((b, i) => i >= plan.at && b.kind === 'ask' && b.follow && b.first === ask.about && b.done === null)) return false;
    const a = { ...makeAsk(deck, state.arc.ledger, ask.about, { rng, bull: false, memory: state.memory, place: state.place, card, key: ask.man, follow: true }), confirm: true, man: ask.man, wants: ask.is };
    const cur = plan.beats[plan.at];
    const where = at ?? (cur?.kind === 'ask' && (cur.turns ?? 0) >= 1 ? plan.at + 1 : plan.at);
    plan.beats.splice(where, 0, a);
    if (where === plan.at) plan.turns = 0;
    return true;
}
/** A leeway night's reply: each step with you it brought for the first time tonight that her boyfriend has not said yes to is owed him */
function oweTelling(state, plan, outcome, { seen0, firsts, unsettled0, yes, key, id }) {
    const L = state.arc.ledger;
    const now = [...new Set((outcome.happened ?? []).filter(a => !seen0.has(a)).map(a => LEDGER_OF[a]).filter(Boolean))];
    for (const k of now) {
        const m = withMan(L, k, key);
        const own = plan.own?.[k];
        // (his yes tonight, his standing yes or an agreement of theirs; never your own setting in the panel, which says nothing
        // of what he knows)
        if (['yes', 'only-if'].includes(yes[k]) || (m?.standing === true && m.by !== 'you') || (L[k]?.agreed === true && L[k].source !== 'you')) continue;
        if (!(firsts.includes(k) || unsettled0.includes(k) || ['own', 'behind', 'bare'].includes(own))) continue;
        if ((state.arc.owed ?? []).some(e => obj(e) && e.k === k)) continue;
        const how = own === 'behind' || (obj(m?.no) && m.no.by === 'bf') ? 'behind' : own === 'bare' || BARE_PAIR.includes(k) ? 'bare' : own === 'own' ? 'own' : 'crossed';
        state.arc.owed = [...(Array.isArray(state.arc.owed) ? state.arc.owed : []), { k, how, n: Number.isInteger(plan.n) ? plan.n : null, at: Number.isInteger(id) ? id : null }].slice(-24);
    }
}
/** Your no during an act: a standing yes for it with him is taken back (she asks again next time); not your own setting */
function takeBackOn(state, acts) {
    const key = manKey(state.man);
    const took = [];
    for (const k of acts) {
        const m = withMan(state.arc.ledger, k, key);
        if (m?.standing === true && m.by !== 'you') { Object.assign(m, { standing: null, by: null }); took.push(k); }
    }
    return took.length ? took.map(about => ({ about, is: 'no', man: key })) : null;
}
/**
 * Before a reply: the replies since the last note are taken in (pending: each with its id, the user message before it
 * and its sheet's Story part), your short no or stop is honoured, a meeting starts, moves or ends, and the note comes
 * back ('' when nothing is on). state is the chat's own; recent: item ids from the card's last chats.
 */
export function beforeReply({ deck, card, state, user = '', lastReply = '', rng, recent = [], messageId = null, sheetPlace = '', picturePlace = '', replies = null, greeting = '', pending = [], afterPending = null }) {
    if (!card?.facts || (!isLibraryCard(card) && state.forced !== true)) return '';
    repairState(deck, card, state, rng);
    state.sheetWhere = '';
    for (const p of (Array.isArray(pending) ? pending : []).slice(-20)) applyReply(deck, card, state, p, rng, messageId);
    // (your reroll: applied once the replies before it are in; your short no or stop in the same turn is your no to the night that
    // was running, taken first, and the night planned anew then does not start this turn)
    const noFirst = typeof afterPending === 'function' && !!refusal(user, { normal: !card.bull }) && !!state.plan && !state.plan.over;
    if (typeof afterPending === 'function' && !noFirst) afterPending();
    const seen = readPlace({ user, sheetPlace: state.sheetWhere || sheetPlace, picturePlace, replies: replies ?? [lastReply], greeting, bull: card.bull });
    if (seen.known || !state.place) state.place = seen;
    // the Scene sheet names where she is now in words the reader cannot classify ("the cabin"): the place kept from older
    // words is marked unread, so it never holds her question as if they were still somewhere public
    const fresh = String(state.sheetWhere || sheetPlace || '').trim();
    if (fresh && !placeIn(fresh) && seen.from !== 'your message') state.place = { ...state.place, unread: true };
    else if (state.place?.unread) { state.place = { ...state.place }; delete state.place.unread; }
    if (timeWords(user)) state.clock = tickClock(state.clock, { text: user, from: 'your message' });
    const pins = readPins(user);
    if (pins) state.pins = { ...state.pins, ...pins };
    // your pins, from your message and your commands, as one
    const P = state.pins ?? {};
    const no = refusal(user, { normal: !card.bull });
    let live = state.plan && !state.plan.over ? state.plan : null;
    if (no && live) {
        const b = live.beats[live.at];
        const kind = no === 'notyet' ? 'notyet' : 'no';
        if (b?.kind === 'ask' && b.follow && (b.turns ?? 0) >= 1) {
            // a no to her question about from now on: kept; tonight goes on as it was
            settleFollow(live, state.arc, b, kind, messageId, { bull: card.bull });
        } else if (b?.kind === 'ask' && b.stay && (b.turns ?? 0) >= 1) {
            // (her question whether she may stay: your short no, read as a second net to the form)
            stayAnswered(live, state.arc, b, kind, { messageId });
        } else if (b?.kind === 'ask' && (b.turns ?? 0) >= 1) {
            b.answer = kind;
            noteRefusal(state.arc, b.first, live.manKey ?? null, { is: kind, at: messageId, meeting: live.n ?? null, by: card.bull && live.leeway ? 'you' : null });
            branchOn(deck, live, state.arc, b, kind, rng, card.bull, card.bull ? 'you' : null);
            b.done = messageId;
            live.at = live.beats.indexOf(b) + 1;
            live.turns = 0;
        } else if (b && (['foreplay', 'her-mouth', 'his-mouth', 'act', 'position', 'finish', 'twist', 'redirect'].includes(b.kind) || (no === 'stop' && ['ask', 'arrive'].includes(b.kind)))) {
            // (a stop as she arrives stops the night there too)
            // a no or a stop to an act in progress or just proposed: the night stops where it is, and a standing yes for it
            // with him is taken back (your no is stronger than any sheet); the act the moment was about is kept as refused with him
            if (!card.bull && b.kind !== 'ask') state.tookBack = takeBackOn(state, crossesOf(b, live.bare));
            if (b.kind !== 'ask') for (const k of new Set([b.tag, b.item?.act].map(a => ledgerItemOf(a, live.bare)).filter(Boolean))) noteRefusal(state.arc, k, live.manKey ?? null, { is: kind, at: messageId, meeting: live.n ?? null, by: card.bull && live.leeway ? 'you' : null });
            stopNight(deck, live, state.arc, 'no', rng, card.bull);
        } else if (card.bull && live.leeway && no !== 'stop' && b?.kind === 'later' && crossesOf(b, live.bare).length) {
            // (a Bull card's leeway night) your plain no at a later moment that would bring something (staying the night, another
            // round): that is off for the night, kept as your no; nothing after it says otherwise
            for (const k of crossesOf(b, live.bare)) {
                noteRefusal(state.arc, k, live.manKey ?? null, { is: kind, at: messageId, meeting: live.n ?? null, by: 'you' });
                dropCrossing(live, k, live.at);
                if (obj(live.own)) delete live.own[k];
            }
            live.turns = 0;
        } else if (no === 'stop') {
            // stop: nothing more is planned; a night together, a second round, an open question about it go
            live.noLater = true;
            live.beats = live.beats.filter((x, i) => i < live.at || !((x.kind === 'later' && (x.item?.where ?? []).includes('private')) || (x.kind === 'ask' && x.first === 'overnight')));
            if (card.bull && live.leeway && obj(live.own)) delete live.own.overnight;
        }
        // anywhere else a plain no ends nothing: only the sheet's "left him", your pin or /ppstory end end a meeting
        live.yesFor = null;
        // (a Bull card's leeway night: after a no or stop of yours, what she tells her boyfriend waits until she is home, and she
        // starts nothing new of her own tonight)
        if (card.bull && live.leeway) { live.noTonight = true; holdBackTonight(live); }
    }
    if (noFirst) { afterPending(); live = null; }
    if (live && !live.over && (P.end || leftYou(card, user))) { endMeeting(state, 'your message'); state.endedByYou = true; }
    if (live && !live.over && live.at >= live.beats.length) extendLater(deck, card, state, rng);
    // a meeting starts from the Scene sheet (she is with, or on her way to, a man of hers; on a Bull card with you), or your
    // pin or command; after you ended one, the sheet starts nothing until it has once said she is not with him
    if (state.endedByYou && state.startFromSheet) state.startFromSheet = null;
    if (P.how || P.start) state.endedByYou = false;
    const start = !no && !!(P.how || P.start || state.startFromSheet);
    if (state.home && start) { state.home = false; state.homeTrack = null; }
    // at home after a meeting: that night, the next morning, days later, each once; when none is due, the note between
    // meetings (what is behind her, that she asks before anything new), never a push to go anywhere
    if (state.home) { state.startFromSheet = null; state.pins = {}; return no ? '' : (homeNote(deck, card, state, rng, !!state.reword) || openingNote(deck, card, state, { alt: !!state.reword, between: true })); }
    if (!state.plan || state.plan.over) {
        if (start) {
            // which man: the sheet's, or the one your pin or command names (a man of hers, or "new"); else the man of the last
            // meeting (or her first man), and the line under her reply says so
            const pinned = typeof P.man === 'string' ? (/^(?:new|a new man|someone new)$/i.test(P.man.trim()) ? '' : P.man.trim()) : null;
            let manName = state.startFromSheet ? state.startFromSheet.man : pinned;
            let guessed = false;
            if (manName === null || manName === undefined) {
                manName = card.bull ? '' : (state.man?.name || card.men?.[0]?.name || '');
                guessed = !card.bull && new Set([...(card.men ?? []).map(m => m.name), ...Object.keys(state.men ?? {})].filter(Boolean)).size > 1;
            }
            const names = (card.men ?? []).map(m => m.name).filter(x => x && new RegExp(`\\b${esc(x)}\\b`).test(String(greeting ?? '')));
            const greetingMan = card.bull ? 'you' : (names.length === 1 ? names[0] : null);
            const begun = state.startFromSheet?.reply ?? null;
            startMeeting(deck, card, state, { rng, messageId, midScene: !!state.startFromSheet?.already, recent, manName, guessed, greetingMan });
            // the reply that began it counts: what its sheet says happened there, read as a meeting reads its replies
            if (begun) takeBegun(deck, card, state, begun, rng, messageId);
        }
        else state.pins = {};
        state.startFromSheet = null;
    } else applyPins(deck, card, state, rng);
    if (state.arc.bareRaised && askBare(deck, card, state, rng)) state.arc.bareRaised = false;
    // no meeting yet in this chat: the opening note (whatever the last sheet said of where she is); after one, its form
    // between meetings
    if (!state.plan || state.plan.over) return state.memory.meeting === 0 ? openingNote(deck, card, state, { greeting, user, alt: !!state.reword }) : (no ? '' : openingNote(deck, card, state, { alt: !!state.reword, between: true }));
    // a question of the night your message has already moved past (it is the next morning): set aside now, as her reply would
    // set it aside, so no note states an answer (on a Bull card his rolled one) that the engine then drops
    for (let cur = state.plan.beats[state.plan.at]; cur?.kind === 'ask' && nightPast(state.plan, cur, state.clock); cur = state.plan.beats[state.plan.at]) setAside(deck, state.plan, state.arc, cur, messageId);
    if (state.plan.at >= state.plan.beats.length && !extendLater(deck, card, state, rng)) {
        endMeeting(state, 'she went home');
        return homeNote(deck, card, state, rng, !!state.reword);
    }
    followNow(deck, card, state);
    const note = composeNote(deck, card, state, { alt: !!state.reword, noNow: !!no });
    if (state.plan.tellUsed) state.plan.tellNow = [];
    // nothing left in the plan while she is still with him: only what holds at every step, no direction of its own
    return note || runOnNote(card, state, !!state.reword, deck);
}
/** After a reply: the echo is checked and the log grows (what happened is read from its sheet before the next reply) */
export function afterReply({ deck, card, state, note, reply, messageId = null, rng = Math.random }) {
    if (!card?.facts || (!isLibraryCard(card) && state.forced !== true)) return { echo: [] };
    repairState(deck, card, state, rng);
    const plan = state.plan && !state.plan.over && !state.home ? state.plan : null;
    const beat = plan?.beats[plan.at];
    const echo = note ? echoed(note, reply) : [];
    state.reword = echo.length > 0;
    state.log.push({ messageId, turn: messageId, beat: beat?.kind ?? null, first: beat?.first ?? null, note, echo: echo.slice(0, 3), started: !!plan && plan.started === messageId, held: !!plan && plan.heldAt === plan.at && plan.heldAt !== null && (plan.heldFor === 'closer' ? 'closer' : true),
        ...(plan && plan.started === messageId ? { man: plan.manKey ?? null, ...(plan.guessedMan ? { guessed: true } : {}) } : {}), ...(state.tookBack ? { tookBack: state.tookBack } : {}) });
    state.tookBack = null;
    if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
    return { echo };
}
/** @returns {StoryPictureHint} */
export function pictureHint(deck, state) {
    const plan = state?.plan;
    const beat = plan && !plan.over ? plan.beats[plan.at] : null;
    const man = state?.man;
    const kind = beat ? plan.photos?.[beat.kind] : null;
    const sex = beat && ['act', 'position', 'finish'].includes(beat.kind);
    return {
        man: man ? { name: man.name, body: man.persona ? '' : (man.fromCard ? man.body : (item(deck, 'body', man.body)?.tags ?? []).join(', ')),
            cock: man.persona ? '' : (man.cock ?? ''), fromCard: !!man.fromCard, persona: !!man.persona } : null,
        photoDue: kind ? { kind, when: beat.kind, what: clean(beat.item?.text ?? '') } : null,
        condom: sex ? (plan.bare && !(plan.leeway && plan.bareBent && plan.bareCondition) ? 'bare' : 'condom') : null,
        place: state?.place ? { words: state.place.words, known: !!state.place.known, facts: state.place.facts } : null,
        first: beat && state?.arc?.ledger ? (beat.first ?? firstOf(beat, state.arc.ledger, plan.bare, manKey(man))) : null,
    };
}
/** One line for the 👁 menu: where tonight stands, and the ledger in short */
export function describe(deck, card, state) {
    const plan = state?.plan;
    const L = state?.arc?.ledger ?? {};
    const led = ['kiss', 'her-mouth', 'sex-condom', 'sex-bare'].map(k => `${k} ${L[k]?.bf ? 'bf' : '-'}/${L[k]?.other ? 'other' : '-'}${L[k]?.agreed === true ? ' ok' : L[k]?.agreed === false ? ' no' : ''}`).join(', ');
    const why = whyNot(card);
    if (why) return why;
    if (!plan || plan.over) return `No meeting on · ${led}`;
    const beat = plan.beats?.[plan.at];
    const step = !beat ? 'done' : beat.kind === 'ask' ? `asking about ${FIRST_WORDS[beat.first] ?? beat.first}` : `${beat.kind}${beat.item?.id && !/^card|^branch/.test(beat.item.id) ? `: ${clean(beat.item.text).slice(0, 50)}` : ''}`;
    const m = state.man;
    const him = m && !m.persona ? ` · him: ${m.fromCard ? 'as his card says' : m.body}, ${m.bedStyle}, ${m.compare}, ${m.liking}` : (m ? ` · ${m.compare}, ${m.liking}` : '');
    return `Tonight: ${step}${him} · ${led}`;
}
const KINDS = ['arrive', 'foreplay', 'her-mouth', 'his-mouth', 'bare', 'inside', 'act', 'position', 'twist', 'redirect', 'finish', 'after', 'branch', 'ask', 'later'];
const BAD_KEYS = /"(?:__proto__|constructor|prototype)"\s*:/;
/** A plan of the right shape: every beat known, an asking beat complete, numbers in range */
function validPlan(p) {
    const int0 = (x) => Number.isInteger(x) && x >= 0;
    if (!obj(p) || !Array.isArray(p.beats) || p.beats.length > 80 || !int0(p.at) || p.at > p.beats.length) return false;
    if (p.turns !== undefined && !int0(p.turns)) return false;
    for (const b of p.beats) {
        if (!obj(b) || !KINDS.includes(b.kind)) return false;
        if (b.item !== null && b.item !== undefined && (!obj(b.item) || (b.item.text !== undefined && typeof b.item.text !== 'string') || (b.item.with !== undefined && typeof b.item.with !== 'string'))) return false;
        if (b.tag !== undefined && b.tag !== null && typeof b.tag !== 'string') return false;
        if (b.min !== undefined && !int0(b.min)) return false;
        if (b.kind === 'ask') {
            if (!LEDGER.includes(b.first) || typeof b.who !== 'string' || !int0(b.turns) || !int0(b.min) || typeof b.weight !== 'number') return false;
            if (b.answer !== null && b.answer !== undefined && typeof b.answer !== 'string') return false;
            for (const k of ['way', 'nerves', 'partner']) if (b[k] !== null && b[k] !== undefined && (!obj(b[k]) || (b[k].text !== undefined && typeof b[k].text !== 'string'))) return false;
        }
    }
    for (const k of ['photos']) if (p[k] !== undefined && !obj(p[k])) return false;
    if (p.own !== undefined && (!obj(p.own) || !Object.entries(p.own).every(([k, x]) => LEDGER.includes(k) && typeof x === 'string'))) return false;
    if (p.her !== undefined && !herValuesOk(p.her)) return false;
    for (const k of ['seen', 'tellAfter', 'tellNow', 'firsts', 'setAside']) if (p[k] !== undefined && (!Array.isArray(p[k]) || !p[k].every(x => typeof x === 'string'))) return false;
    return true;
}
/** The chat's state as edited by hand: only known keys of the right shapes and ranges; anything else is refused */
export function validState(s) {
    if (!obj(s) || !obj(s.arc) || !obj(s.arc.ledger) || !obj(s.memory) || !Array.isArray(s.log) || !obj(s.men) || !obj(s.pins)) return false;
    if (BAD_KEYS.test(JSON.stringify(s))) return false;
    for (const [k, e] of Object.entries(s.arc.ledger)) {
        if (!LEDGER.includes(k) || !obj(e)) return false;
        for (const f of ['bf', 'other']) if (typeof e[f] !== 'boolean') return false;
        if (![true, false, null].includes(e.agreed)) return false;
        if (e.firstWith !== undefined && ![null, 'bf', 'other'].includes(e.firstWith)) return false;
        if (e.met !== undefined && (!Array.isArray(e.met) || !e.met.every(x => typeof x === 'string'))) return false;
        if (e.men !== undefined && (!obj(e.men) || !Object.values(e.men).every(m => obj(m) && typeof m.done === 'boolean' && [true, false, null, undefined].includes(m.standing)))) return false;
    }
    for (const k of ['yes', 'declined']) if (s.arc[k] !== undefined && !obj(s.arc[k])) return false;
    if (s.arc.yes && !Object.entries(s.arc.yes).every(([k, x]) => LEDGER.includes(k) && ['yes', 'only-if'].includes(x))) return false;
    if (s.arc.declined && !Object.values(s.arc.declined).every(x => Number.isInteger(x) && x >= 0)) return false;
    if (!obj(s.memory.used) && s.memory.used !== undefined) return false;
    if (s.memory.meeting !== undefined && !(Number.isInteger(s.memory.meeting) && s.memory.meeting >= 0)) return false;
    if (s.plan !== null && s.plan !== undefined && !validPlan(s.plan)) return false;
    for (const m of [s.man, ...Object.values(s.men)]) {
        if (m === null || m === undefined) continue;
        if (!obj(m) || typeof m.name !== 'string') return false;
        for (const k of ['body', 'cock', 'personality', 'bedStyle', 'stamina', 'skill', 'flaw', 'drawnTo', 'drawnLater', 'compare', 'liking']) if (m[k] !== null && m[k] !== undefined && typeof m[k] !== 'string') return false;
    }
    return true;
}
/** Is this deck one this code can read: its version, and every table it draws from, each item with an id. '' when sound */
export function checkDeck(deck) {
    if (!obj(deck) || !obj(deck.tables)) return 'the story deck is not a deck';
    if (!(Number(deck.version) >= DECK_VERSION)) return `the story deck is an older version (${deck.version ?? 'none'}; this needs ${DECK_VERSION})`;
    for (const t of ['mood', 'foreplay', 'act', 'position', 'twist', 'herNo', 'aftermath', 'body', 'cock', 'personality', 'bedStyle', 'stamina', 'skill', 'flaw', 'drawnTo', 'compare', 'liking', 'pace', 'whoFirst', 'askWay', 'nerves', 'partnerAnswer', 'checkAnswer', 'followAnswer', 'answerBranch', 'later', 'home', 'bullPace', 'bullAnswer', 'bfReaction', 'herMove', ...HER_TABLES]) {
        if (!Array.isArray(deck.tables[t]) || !deck.tables[t].length || !deck.tables[t].every(i => obj(i) && typeof i.id === 'string')) return `the story deck's table ${t} is missing or broken`;
    }
    // her tables: words for the panel, and favourites and positions that are the deck's own items
    for (const t of HER_TABLES) if (!deck.tables[t].every(i => typeof i.label === 'string' && (t === 'herLikes' || typeof i.text === 'string'))) return `the story deck's table ${t} is missing or broken`;
    if (!['herFavourite', 'herPosition'].every(t => deck.tables[t].every(i => item(deck, i.table, i.id)))) return 'the story deck\'s her favourites name items it does not have';
    if (!HER_SLOTS.every(s => herOptions(deck, s).length >= traitOf(s).slots.length + 1)) return 'the story deck\'s her tables have too few choices';
    // a Bull card's leeway: its shares, each answer a known one, each reaction a known effect, a pace for every liking
    if (!obj(deck.bullLeeway) || !['askFirst', 'bareBend', 'behindNo', 'sameNight'].every(k => Number.isFinite(Number(deck.bullLeeway[k])))) return 'the story deck\'s bullLeeway is missing or broken';
    if (!deck.tables.bullAnswer.every(i => ['yes', 'only-if', 'notyet', 'no'].includes(i.answer)) || !deck.tables.bfReaction.every(i => ['settle', 'askFirst', 'notAgain'].includes(i.effect) && typeof i.with === 'string')) return 'the story deck\'s bullAnswer or bfReaction is broken';
    if (!deck.tables.liking.every(l => deck.tables.bullPace.some(p => Number.isInteger(p.n) && p.when?.liking?.includes(l.id)))) return 'the story deck\'s bullPace is missing a liking';
    return '';
}

// ---------------------------------------------------------------------------------------------------- the state follows the chat
// The state is a replay of the chat as it stands. Every turn (the note before a reply, and the reply taken in) is a
// function of the messages before it, the chat's seed and its kept rolls (the men, each meeting's draws, your commands),
// so it comes out the same however often it runs. Snapshots are keyed by the content of the chat up to their point (a
// chain of fingerprints: text, swipe, the Story part and the time of each message), not by an index; after a swipe, an
// edit or a delete the newest snapshot still on the chat is restored and the turns after it are replayed as they now read.
export const REPLAY_MAX = 40;
export const SNAP_MAX = 12;
export const SNAP_BYTES = 64 * 1024;
/** Kept outside the replay: the seed, the rolls, your commands and edits, the snapshots, the switches, the last note, the log */
const OUTSIDE = ['seed', 'start', 'rolls', 'snaps', 'at', 'off', 'forced', 'lastNote', 'overrides', 'baseJson', 'log', 'snapshots'];
/** A 32-bit hash (FNV-1a) as text */
export function hash32(text) {
    let h = 0x811c9dc5;
    const s = String(text ?? '');
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    return h >>> 0;
}
/**
 * One message as the story reads it: { user, system, swipe, text, part (its Story part, null when none or stale), hour,
 * time, elapsed, sheetPlace }. Its fingerprint changes with anything the story reads of it.
 */
export function fingerprint(m) {
    return hash32(JSON.stringify([!!m?.user, !!m?.system, m?.swipe ?? 0, String(m?.text ?? ''), m?.part ?? null, m?.hour ?? -1, m?.time ?? '', m?.elapsed ?? '', m?.sheetPlace ?? ''])).toString(36);
}
/** keys[k]: the chat's content up to message k (not included); keys[0] is the empty chat */
export function chainKeys(view, upto = view.length) {
    const keys = ['0'];
    for (let i = 0; i < upto && i < view.length; i++) keys.push(hash32(`${keys[i]}|${fingerprint(view[i])}`).toString(36));
    return keys;
}
const replayable = (state) => Object.fromEntries(Object.entries(state).filter(([k]) => !OUTSIDE.includes(k)));
/** Your own edits (the panel, /ppstory ledger) stand whatever is replayed: for every man (agreed), or for one man (men) */
function applyOverrides(state) {
    for (const [k, e] of Object.entries(state.overrides?.ledger ?? {})) {
        const L = state.arc?.ledger;
        if (!LEDGER.includes(k) || !obj(L?.[k]) || !obj(e)) continue;
        const own = Object.fromEntries(Object.entries(e).filter(([f]) => ['bf', 'other', 'agreed', 'met'].includes(f)));
        if (Object.keys(own).length) Object.assign(L[k], own, { source: 'you', at: null });
        let done = false;
        for (const [key, o] of Object.entries(obj(e.men) ? e.men : {})) {
            if (!obj(o) || !goodKey(key)) continue;
            const m = manEntry(L, k, key);
            if (typeof o.done === 'boolean') { Object.assign(m, { done: o.done, source: 'you', at: null }); done = true; }
            if ([true, false, null].includes(o.standing)) Object.assign(m, { standing: o.standing, by: 'you' });
        }
        if (done) L[k].other = Object.values(L[k].men).some(m => m?.done) || e.other === true;
    }
}
function restoreFrom(state, json) {
    for (const k of Object.keys(state)) if (!OUTSIDE.includes(k)) delete state[k];
    Object.assign(state, JSON.parse(json));
    applyOverrides(state);
}
/** A new chat's state: its seed (the rolls come from it), where the story begins, nothing rolled yet */
export function freshState(deck, card, { seed, greeting = -1, start = 1 }) {
    const s = { ...newState(deck, card, { rng: seededRandom(hash32(`${seed}|ledger`)), greeting }), seed: seed >>> 0, start, rolls: { men: {}, meetings: {}, commands: {}, menRerolls: {} }, snaps: [], at: null, overrides: { ledger: {} } };
    s.at = { len: start, key: null };
    ensureHer(deck, card, s);
    return s;
}
/** The state where the story begins (the edited one after a /ppstory show edit) */
function resetToBase(deck, card, state, view) {
    if (typeof state.baseJson === 'string') { restoreFrom(state, state.baseJson); return; }
    const fresh = freshState(deck, card, { seed: state.seed, greeting: Number(view[0]?.swipe ?? -1), start: state.start });
    restoreFrom(state, JSON.stringify(replayable(fresh)));
}
/** Older snapshots kept sparsely: the one at each meeting's start (at most this many) */
export const PIN_MAX = 8;
function takeSnapshot(state, len, key) {
    const json = JSON.stringify(replayable(state));
    if (json.length > SNAP_BYTES) return;
    const all = [...(state.snaps ?? []).filter(s => s.len !== len), { len, key, json }].sort((a, b) => a.len - b.len);
    const pinned = all.filter(s => s.pin).slice(-PIN_MAX);
    const recent = all.filter(s => !s.pin).slice(-SNAP_MAX);
    state.snaps = [...pinned, ...recent].sort((a, b) => a.len - b.len);
}
function pinSnapshot(state, len) {
    const s = (state.snaps ?? []).find(x => x.len === len);
    if (s) s.pin = true;
}
/** The user message just before message i (none when a reply comes before it) */
function userBefore(view, i) {
    for (let j = i - 1; j >= 0; j--) {
        if (view[j]?.system) continue;
        return view[j]?.user ? String(view[j].text ?? '') : '';
    }
    return '';
}
const isReply = (m) => !!m && !m.user && !m.system;
/** The note before message R (the reply slot), from the messages before it; your commands for that slot apply first */
export function turnBefore(deck, card, state, view, R, { recent = [], placeAt = null } = {}) {
    // your commands (/ppstory, the 👁 menu): each applies once, at the first turn at or after the slot it was given for
    state.cmdDone = Array.isArray(state.cmdDone) ? state.cmdDone : [];
    const due = [];
    for (const [key, cmd] of Object.entries(state.rolls?.commands ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]))) {
        if (Number(key) > R || state.cmdDone.includes(key) || !obj(cmd)) continue;
        state.cmdDone.push(key);
        due.push(cmd);
    }
    // (the night running when this turn began: a reroll is about it, also if a reply before the reroll just ended it)
    const running0 = state.plan && !state.plan.over ? state.plan : null;
    const commands = () => {
        for (const cmd of due) {
            if (cmd.rerollhim && state.man) { const k = manKey(state.man); delete state.men[k]; state.man = null; }
            if (cmd.reroll || cmd.rerollhim) {
                // (a Bull card: tonight planned anew is still the first meeting with you if it was; a plan made before the leeway
                // knows it as the chat's first meeting)
                const p0 = state.plan && !state.plan.over ? state.plan : running0;
                if (card.bull && p0 && (p0.leeway ? p0.firstWithYou === true : (p0.firstMeeting === true || p0.n === 0))) state.rerollFirst = true;
                if (state.plan && !state.plan.over) state.plan = null;
                state.pins = { ...state.pins, start: true };
            }
            if (cmd.end) state.pins = { ...state.pins, end: true };
            if (obj(cmd.pins)) state.pins = { ...state.pins, ...cmd.pins };
        }
    };
    // a reroll throws tonight's plan away: the replies before it are taken in first, by the meeting they belong to
    const reroll = due.some(cmd => cmd.reroll || cmd.rerollhim);
    if (!reroll) commands();
    const pending = [];
    for (let i = Math.max(1, (state.appliedReply ?? -1) + 1, R - 20); i < R; i++) {
        const m = view[i];
        if (isReply(m)) pending.push({ id: i, user: userBefore(view, i), part: m.part ?? null, hour: m.hour ?? -1, time: m.time ?? '', elapsed: m.elapsed ?? '', text: m.text ?? '', withUser: !!m.withUser });
    }
    let last = -1;
    for (let i = R - 1; i >= 1; i--) if (isReply(view[i])) { last = i; break; }
    const replies = [];
    for (let i = R - 1; i >= 1 && replies.length < 3; i--) if (isReply(view[i])) replies.push(String(view[i].text ?? ''));
    let picturePlace = '';
    try { picturePlace = placeAt ? String(placeAt(R) ?? '') : ''; } catch { picturePlace = ''; }
    return beforeReply({ deck, card, state, user: view[R - 1]?.user ? String(view[R - 1].text ?? '') : '', lastReply: last > 0 ? String(view[last].text ?? '') : '',
        rng: seededRandom(hash32(`${state.seed}|step|${R}`)), recent, messageId: R, sheetPlace: last > 0 ? String(view[last].sheetPlace ?? '') : '', picturePlace, replies, greeting: String(view[0]?.text ?? ''), pending, ...(reroll ? { afterPending: commands } : {}) });
}
/**
 * Brings the state to the chat as it now reads, up to message `target` (not included): from where it is when nothing
 * before has changed, else from the newest snapshot still on the chat (or the start), replaying the turns after it.
 * A change further back than the snapshots and the replay window: the state is kept and "could not rewind" is logged.
 * Never throws; returns what it did.
 */
export function sync(deck, card, state, view, target, opts = {}) {
    const out = { replayed: 0, rewound: false, couldNot: false };
    try {
        if (!Array.isArray(view) || target < 0) return out;
        // her block, made on the first load of a chat with Story on for it (off for the chat: nothing is written)
        if (!state.off) ensureHer(deck, card, state);
        // a chat kept by an older version (her history not per man): rebuilt once from the chat itself, whose sheets name
        // each meeting's man; its old snapshots go
        if ((Number(state.v) || 3) < 4 && !opts.fromStart) { opts = { ...opts, force: true, fromStart: true, unbounded: true }; state.snaps = []; out.upgraded = true; }
        target = Math.min(target, view.length);
        const keys = chainKeys(view, target);
        if (!Array.isArray(state.snaps)) state.snaps = [];
        // a command kept for a slot past the chat's end (its messages deleted) goes
        if (target === view.length) for (const k of Object.keys(state.rolls?.commands ?? {})) if (Number(k) > view.length) delete state.rolls.commands[k];
        const start = Math.min(Math.max(1, Number(state.start) || 1), Math.max(1, target));
        let from = null;
        if (!opts.force && obj(state.at) && Number.isInteger(state.at.len) && state.at.len >= start && state.at.len <= target && (state.at.key === keys[state.at.len] || (state.at.key === null && state.at.len === start))) from = state.at.len;
        if (from === null) {
            out.rewound = true;
            // from the start (your correction or its undo): no snapshot, which may hold the value before it
            const snap = opts.fromStart ? null : state.snaps.filter(s => s.len >= start && s.len <= target && keys[s.len] === s.key).sort((a, b) => b.len - a.len)[0];
            const len = snap ? snap.len : start;
            // snapshots no longer on the chat (at or after the change) are dropped
            state.snaps = state.snaps.filter(s => s.len <= target && keys[s.len] === s.key);
            if (target - len > REPLAY_MAX && !opts.unbounded) {
                state.log = [...(state.log ?? []), { messageId: target, turn: target, key: keys[target], note: '', outcome: 'could not rewind' }].slice(-LOG_CAP);
                state.at = { len: target, key: keys[target] };
                out.couldNot = true;
                return out;
            }
            if (snap) restoreFrom(state, snap.json); else resetToBase(deck, card, state, view);
            // the log keeps only the lines of turns still on the chat as it now reads
            state.log = (state.log ?? []).filter(e => Number.isInteger(e.turn) && e.turn < len && e.key === keys[e.turn + 1]);
            from = len;
        }
        if (target - from > REPLAY_MAX && !out.rewound && !opts.unbounded) {
            // too far to catch up (the story was off for a long stretch): it begins again from here
            state.start = target; state.at = { len: target, key: keys[target] };
            return out;
        }
        for (let R = from; R < target; R++) {
            if (!isReply(view[R])) continue;
            takeSnapshot(state, R, keys[R]);
            const note = turnBefore(deck, card, state, view, R, opts);
            if (state.plan?.started === R) pinSnapshot(state, R);
            afterReply({ deck, card, state, note, reply: String(view[R].text ?? ''), messageId: R });
            for (const e of state.log) if (e.turn === R && e.key === undefined) e.key = keys[R + 1];
            out.replayed++;
        }
        state.at = { len: target, key: keys[target] };
    } catch (error) {
        out.error = String(error?.message ?? error);
    }
    return out;
}
/**
 * The note for the reply about to be written at `slot`: the state is brought to the chat up to it, then the turn runs on
 * a copy (the reply isn't there yet; the state takes the turn in once it is). Continue reuses the last note.
 */
export function liveNote(deck, card, state, view, slot, { continuing = false, ...opts } = {}) {
    sync(deck, card, state, view, slot, opts);
    const key = chainKeys(view, slot)[slot];
    if (continuing && state.lastNote?.slot === slot && state.lastNote?.key === key) return state.lastNote.note;
    const work = { ...structuredClone(replayable(state)), seed: state.seed, start: state.start, rolls: state.rolls, overrides: state.overrides, off: state.off, forced: state.forced, log: [] };
    const note = turnBefore(deck, card, work, view, slot, opts);
    state.lastNote = { slot, key, note, meeting: !!(work.plan && !work.plan.over) };
    return note;
}
/** Your hand edit of the state (/ppstory show): the story now begins there; earlier snapshots no longer apply */
export function rebase(state, len, key) {
    state.baseJson = JSON.stringify(replayable(state));
    state.start = len;
    state.snaps = [];
    state.at = { len, key };
}

// ---------------------------------------------------------------------------------------------------- the panel and the strip
/** Every plain word the panel and the strip use: one table (a test checks every item and every source has one) */
export const PANEL_WORDS = {
    items: { 'kiss': 'a kiss', 'hands': 'hands', 'her-mouth': 'her mouth on him', 'his-mouth': 'his mouth on her', 'sex-condom': 'sex with a condom',
        'sex-bare': 'sex without a condom', 'finish-inside': 'finishing inside', 'anal': 'anal', 'toy': 'a toy', 'overnight': 'staying overnight', 'photos': 'photos', 'second-man': 'a second man' },
    sources: { rolled: 'rolled when this chat began', greeting: 'her card (the story before this greeting)', rules: 'her card\'s rules', sheet: 'this chat', you: 'you set it', repaired: 'reset (the saved story was broken)', card: 'her card',
        her: 'her own decision', migrated: 'from before her history was kept per man' },
    her: { rolled: 'rolled', card: 'her card', you: 'you set it' },
    allowed: { yes: 'fine from now on', tonight: 'asked: yes for tonight', no: 'no', null: 'not asked yet', condition: 'under her condition', again: 'she checks each time', done: 'no need to ask',
        unasked: 'it happened without your yes; she asks first', refused: 'your no stands; she asks first', unaskedBull: 'it happened without {bf}\'s yes; she asks him first', refusedBull: 'a no stands; she asks {bf} first',
        owedBull: 'done; {bf} doesn\'t know yet', behindBull: 'done behind {bf}\'s no; he doesn\'t know yet', toldBull: 'done; told {bf} after', askFirstBull: '{bf}: ask first next time',
        hisNoBull: '{bf} said no; she asks him first', yourNoBull: 'your no stands; she asks you first' },
    told: '{bf} was told after, message {at}',
    leeway: { own: 'she decides herself; tells {bf} after', behind: 'behind {bf}\'s no; tells him after', bare: 'without a condom only if your message goes there; tells {bf} after', again: 'no check tonight', asks: 'she asks {bf} first', asksYou: 'she asks you first (your no stands)' },
    standing: { sheet: 'fine from now on: your yes to her question', rolled: 'fine from now on: {bf}\'s answer to her question', you: 'you set it' },
    beats: { arrive: 'she arrives', foreplay: 'closer', 'her-mouth': 'her mouth on him', 'his-mouth': 'his mouth on her', act: 'sex', position: 'another position', twist: 'something goes differently', redirect: 'she says what she wants', finish: 'the finish', after: 'afterwards', branch: 'after an answer', later: 'later', ask: 'a question' },
    asks: { first: 'a question', again: 'a check, again tonight', follow: 'her question, whether it can be fine from now on' },
    answers: { yes: 'yes', 'only-if': 'yes, on one condition', no: 'no', notyet: 'not yet', none: 'no answer', crossed: 'it already happened', standing: 'yes, and fine from now on' },
    strip: { standing: 'from now on she needn\'t ask about {what} with {him}', back: 'she asks about {what} with {him} again' },
};
const W = PANEL_WORDS;
/** The words for who is who on this card */
function who(card, state) {
    const him = card.bull ? 'you' : (state?.man ? manName(manKey(state.man)) : (card.men?.[0]?.name ?? 'the other man'));
    const bf = card.bull ? (card.partner || 'her boyfriend') : 'you';
    return { him, bf };
}
/** A man of hers as the panel names him: by name; "you" on a Bull card; a new man with no name by his meeting */
function manName(key) {
    const n = /^new-(\d+)$/.exec(String(key ?? ''));
    return n ? `a new man, meeting ${n[1]}` : key === 'him' ? 'the new man' : key;
}
/** Every man of hers this chat knows: met, or named in her history; the one of the current or last meeting first */
export function menOf(card, state) {
    if (card.bull) return ['you'];
    const keys = new Set();
    const cur = manKey(state?.man);
    if (cur) keys.add(cur);
    for (const k of Object.keys(state?.men ?? {})) keys.add(k);
    for (const e of Object.values(state?.arc?.ledger ?? {})) for (const k of Object.keys(obj(e?.men) ? e.men : {})) keys.add(k);
    if (!keys.size) keys.add(card.men?.[0]?.name || 'him');
    return [...keys];
}
/** "Allowed with him" for one act and one man, in plain words: the real state */
function allowedWords(card, state, k, key) {
    const L = state?.arc?.ledger ?? {};
    const e = L[k] ?? {};
    const m = withMan(L, k, key);
    const need = askNeed(state?.arc ?? { ledger: L }, k, key, { card });
    if (need === 'closed') return W.allowed.no;
    if (k === 'sex-bare' && card.bare === 'agreed-if' && !metCondition(L, key) && m?.standing !== true) return W.allowed.condition;
    if (m?.standing === true || e.agreed === true || (k === 'sex-bare' && card.bare === 'agreed-if' && m?.done)) return W.allowed.yes;
    if (state?.arc?.yes?.[k] === 'yes' && manKey(state?.man) === key) return W.allowed.tonight;
    if (k === 'sex-bare' && card.bareCondition && !m?.done) return W.allowed.condition;
    // a Bull card's leeway: what she still owes him, his "ask me first", whose no it was, and what she told him after
    if (card.bull) {
        const bf = card.partner || 'her boyfriend';
        const owe = (Array.isArray(state?.arc?.owed) ? state.arc.owed : []).find(e => obj(e) && e.k === k && m?.done === true);
        if (owe && m?.done) return fill(owe.how === 'behind' ? W.allowed.behindBull : W.allowed.owedBull, { bf });
        if (m?.askFirst === true) return fill(W.allowed.askFirstBull, { bf });
        if (obj(m?.no) && ['bf', 'you'].includes(m.no.by)) return fill(m.no.by === 'bf' ? W.allowed.hisNoBull : W.allowed.yourNoBull, { bf });
        if (m?.done && m.asked === 'told' && settledWith(m)) return fill(W.allowed.toldBull, { bf });
    }
    // your no with him stands until her next question gets a clear yes; what only happened, without your yes, is asked first
    if (obj(m?.no)) return card.bull ? fill(W.allowed.refusedBull, { bf: card.partner || 'her boyfriend' }) : W.allowed.refused;
    if (m?.done && !settledWith(m)) return card.bull ? fill(W.allowed.unaskedBull, { bf: card.partner || 'her boyfriend' }) : W.allowed.unasked;
    if (m?.done) return CHECK_AGAIN.includes(k) ? W.allowed.again : W.allowed.done;
    return W.allowed.null;
}
/**
 * The Story panel as plain data: Now, her history (one row per first, with where each came from), him, tonight's plan
 * and the last notes. Pure (it runs in node); index.js only renders it.
 */
export function panelModel(deck, card, state, { man = null } = {}) {
    const { him: cur, bf } = who(card, state);
    const men = menOf(card, state);
    // her history is shown for one man: the one you picked, else the man of the current or last meeting
    const shownKey = men.includes(man) ? man : men[0];
    const him = card.bull ? 'you' : manName(shownKey);
    const L = state?.arc?.ledger ?? {};
    const plan = state?.plan && !state.plan.over ? state.plan : null;
    const now = [card.bull ? `${card.name}'s card: you are the other man; her boyfriend is ${bf}.` : `${card.name}'s card: you are her boyfriend.`];
    const stage = greetingStage(card, state?.greeting);
    if (Number.isInteger(state?.greeting) && state.greeting >= 0) now.push(`This chat began at greeting ${state.greeting + 1}${stage.words ? `: ${stage.words}` : ''}.`);
    if (plan) now.push(`She is with ${card.bull ? 'you' : cur} now${state.place?.known ? `, ${state.place.words}` : ''}${state.clock?.part ? `, ${state.clock.part === 'evening' ? 'in the evening' : state.clock.part === 'night' ? 'at night' : 'in the morning'}` : ''}.`);
    else now.push(state?.home ? 'She is home; no meeting is on.' : 'No meeting is on.');
    const beat = plan?.beats?.[plan.at];
    if (beat?.kind === 'ask') {
        const what = `${W.items[beat.first] ?? beat.first}${beat.again ? ' again tonight' : beat.follow ? ', whether it can be fine from now on' : ''}`;
        if (card.bull && !beat.toUser) now.push(`A question is waiting: ${what}, put to ${bf}. ${beat.answer ? `${bf} answered ${W.answers[beat.answer] ?? beat.answer}.` : `${bf}'s answer will be ${W.answers[heldAnswer(beat.first, beat.partner?.answer, beat.follow)] ?? 'no'}.`}`);
        else now.push(`A question is waiting: ${what}, put to you. ${beat.asked ? 'She has asked; waiting for your answer.' : 'She is about to ask.'}`);
    }
    if (card.bull) {
        const items = (ks) => [...new Set(ks)].map(k => W.items[k] ?? k).join(', ');
        if (plan?.leeway) {
            // (each step with its own words: her own call, behind his no, going without; she asks him first; she asks you)
            const own = Object.entries(obj(plan.own) ? plan.own : {}).filter(([, x]) => x !== 'again');
            const byHow = ['own', 'behind', 'bare'].map(h => [h, own.filter(([, x]) => x === h).map(([k]) => k)]).filter(([, ks]) => ks.length);
            const asked = plan.beats.filter(b => b.kind === 'ask' && !b.again && !b.follow && !b.toUser).map(b => b.first);
            const yours = plan.beats.filter(b => b.kind === 'ask' && b.yourNo).map(b => b.first);
            const parts0 = [...byHow.map(([h, ks]) => `${items(ks)}, ${fill(W.leeway[h], { bf })}`), asked.length ? `${items(asked)}, ${fill(W.leeway.asks, { bf })}` : '', yours.length ? `${items(yours)}, ${W.leeway.asksYou}` : ''].filter(Boolean);
            if (parts0.length) now.push(`Tonight's new steps with you: ${parts0.join('; ')}.`);
        }
        // (what she owes him for something you corrected away is no longer owed)
        const owed = (Array.isArray(state?.arc?.owed) ? state.arc.owed : []).filter(e => obj(e) && LEDGER.includes(e.k) && withMan(L, e.k, 'you')?.done === true);
        if (owed.length) now.push(`${bf} doesn't know yet about ${items(owed.map(e => e.k))}; she tells him after.`);
    }
    const own = state?.overrides?.ledger ?? {};
    const rows = LEDGER.map((k) => {
        const e = L[k] ?? {};
        const m = withMan(L, k, shownKey);
        const unassigned = !!e.before || (e.other && !Object.values(obj(e.men) ? e.men : {}).some(x => x?.done));
        const others = Object.entries(obj(e.men) ? e.men : {}).filter(([key, x]) => key !== shownKey && x?.done).map(([key]) => manName(key));
        const src = m?.done ? (m.source ?? 'sheet') : (e.source ?? 'rolled');
        const at = m?.done ? m.at : e.at;
        const parts = [`${W.sources[src] ?? W.sources.rolled}${src === 'sheet' && Number.isInteger(at) ? `, message ${at}` : ''}`];
        if (m?.standing === true && m.by) parts.push(`${fill(W.standing[m.by] ?? W.standing.sheet, { bf })}${m.by !== 'you' && Number.isInteger(m.standingAt) ? `, message ${m.standingAt}` : ''}`);
        if (card.bull && obj(m?.told) && Number.isInteger(m.told.at)) parts.push(fill(W.told, { bf, at: m.told.at }));
        if (!m?.done && others.length) parts.push(`done with ${others.join(', ')}`);
        if (!m?.done && unassigned) parts.push('before this chat, with another man');
        const yours = src === 'you' || e.source === 'you' || obj(own[k]?.men?.[shownKey]);
        return { item: k, words: W.items[k], bf: e.bf ? `yes (${bf})` : 'no', other: m?.done ? `yes (${him})` : 'no', allowed: allowedWords(card, state ?? {}, k, shownKey),
            source: parts.join('; '), rolled: src === 'rolled', yours, at: Number.isInteger(at) ? at : null, man: shownKey };
    });
    const met = Array.isArray(L['sex-bare']?.met) ? L['sex-bare'].met : [];
    const condition = card.bare !== 'no' && card.bareCondition ? `Her condition for sex without a condom, in her words: ${card.bareCondition}${met.length ? ` (met by ${met.join(', ')})` : ' (nobody has met it yet)'}.` : (card.bare === 'no' ? 'Sex without a condom: never, by her rules.' : '');
    const m = state?.man;
    const himLines = [];
    if (m) {
        if (!card.bull) himLines.push(m.fromCard ? `${cur}: as his card describes him; ${clean(item(deck, 'personality', m.personality)?.text)}.` : `${cur}: ${clean(item(deck, 'body', m.body)?.text)}; ${clean(item(deck, 'personality', m.personality)?.text)}; as a lover ${clean(item(deck, 'bedStyle', m.bedStyle)?.text)}.`);
        const v = { she: card.name, him: card.bull ? 'you' : cur, partner: card.partner || 'her boyfriend' };
        himLines.push(`What draws her: ${clean(fill(item(deck, 'drawnTo', drawnNow(m, L))?.[card.bull ? 'with' : 'text'], v))}.`);
        const match = (Array.isArray(m.herMatch) ? m.herMatch : []).map(id => item(deck, 'herLikes', id)?.label).filter(Boolean);
        if (match.length) himLines.push(`He matches what she likes in a man: ${match.join(' and ')}.`);
        himLines.push(`${cap(clean(fill(item(deck, 'liking', m.liking)?.[card.bull ? 'with' : 'text'], v)))}; ${clean(fill(item(deck, 'compare', m.compare)?.[card.bull ? 'with' : 'text'], { ...v, a: m.aspectA, b: m.aspectB }))}.`);
    }
    // (a Bull card's leeway night: which steps she decides herself and tells him after, and which she asks him first)
    const lee = card.bull && !!plan?.leeway;
    const planLines = (plan?.beats ?? []).map((b, i) => {
        const told = b.kind === 'ask' ? askTell(deck, card, state, b) : null;
        const ownHere = lee && b.kind !== 'ask' && obj(plan.own) ? crossesOf(b, plan.bare).filter(k => plan.own[k] && plan.own[k] !== 'again') : [];
        const leeText = ownHere.length ? `; ${ownHere.map(k => `${W.items[k] ?? k}: ${fill(W.leeway[plan.own[k]] ?? W.leeway.own, { bf })}`).join('; ')}` : '';
        const asksText = lee && b.kind === 'ask' && !b.toUser && !b.follow && !b.again ? ` (${fill(W.leeway.asks, { bf })})` : '';
        const what = b.kind === 'ask' ? `${W.asks[b.follow ? 'follow' : b.again ? 'again' : 'first']}: ${W.items[b.first] ?? b.first}${card.bull && !b.toUser ? `, to ${bf}${asksText}${told ? `; ${(tellNo(b) && told.panelNo) || told.panel || 'she tells you'}` : ''}` : ', to you'}` : `${W.beats[b.kind] ?? b.kind}${b.item?.text ? `: ${clean(fill(card.bull ? (b.item.with ?? b.item.text) : b.item.text, { she: card.name, him: cur, partner: bf }), { normal: !card.bull })}` : ''}${leeText}`;
        const held = i === plan.at && plan.heldAt === plan.at ? (plan.heldFor === 'closer' ? ' (waits until it gets closer)' : ' (waits until you are somewhere private)') : (i === plan.at && b.kind === 'ask' && card.bull && !b.toUser ? ` (waits for ${bf}'s answer)` : (i === plan.at && b.kind === 'ask' ? ' (waits for your answer)' : ''));
        return { text: `${cap(what)}${held}`, now: i === plan.at, done: b.done !== null && b.done !== undefined };
    });
    const notes = (state?.log ?? []).filter(e => !e.taken && e.note).slice(-10).reverse().map(e => {
        const taken = (state.log ?? []).find(x => x.taken && x.messageId === e.messageId);
        return { message: e.messageId, note: String(e.note).replace(/^\[For this reply only: /, '').replace(/\]$/, ''), came: taken ? (taken.firsts?.length ? `${taken.firsts.map(f => W.items[f]).join(', ')} happened` : taken.answer ? `your answer was read` : 'nothing new') : 'not taken in yet' };
    });
    return { now, rows, condition, him: himLines, plan: planLines, notes, names: { bf: cap(bf), other: cap(him) }, man: shownKey, men: men.map(key => ({ key, name: cap(card.bull ? 'you' : manName(key)), shown: key === shownKey })), her: herModel(deck, card, state) };
}
/** The panel's Her section: one row per trait (its values, each tappable, and where they come from), and how her card was read */
export function herModel(deck, card, state) {
    const her = state?.rolls?.her;
    if (state?.off || !validHer(her)) return null;
    const said = obj(her.card?.said) ? her.card.said : {};
    // on a "-Bull" card you are the man: "your mouth on her first", not "his"
    const label = (t, id) => { const x = id ? item(deck, t.table, id) : null; return (x && (card?.bull ? x.withLabel ?? x.label : x.label)) || ''; };
    const rows = HER_TRAITS.map((t) => {
        const values = t.slots.map(s => ({ slot: s, id: her.slots[s].v ?? '', text: label(t, her.slots[s].v) || 'nothing set', from: her.slots[s].from }));
        const src = [...new Set(t.slots.map(s => W.her[her.slots[s].from]))];
        const has = new Set(t.slots.map(s => her.slots[s].v));
        const differs = [...new Set(t.slots.map(s => said[s]).filter(x => typeof x === 'string' && !has.has(x)))];
        if (differs.length && t.slots.some(s => her.slots[s].from === 'rolled' && her.used[s])) src.push(`her card says ${differs.map(x => label(t, x)).filter(Boolean).join(' and ')}, but the rolled one was already in play`);
        return { key: t.key, words: t.words, values, source: src.join('; '), yours: t.slots.some(s => her.slots[s].from === 'you' && obj(her.slots[s].prev)) };
    });
    const some = HER_SLOTS.some(s => typeof said[s] === 'string');
    const st = her.card?.status;
    const why = typeof her.card?.why === 'string' ? her.card.why : '';
    const cardLine = st === 'done' ? (some ? 'Her card was read: what it says is used where nothing was in play yet; the rest is rolled or set by you.' : 'Her card was read; it says none of these, so they are rolled or set by you.')
        : st === 'asked' ? 'Her card is being read; until then these are rolled.' : st === 'waiting' ? 'Her card will be read again in a moment, once no reply is being written; until then these stay as they are.' : st === 'failed' ? `Her card could not be read${why ? ` (${why})` : ''}; these are rolled or set by you.` : 'Her card has not been read yet; these are rolled.';
    return { rows, card: cardLine, note: 'A change counts from her next meeting on.' };
}
/** Her block in one short line (/ppstory show) */
export function herSummary(deck, state) {
    const v = validHer(state?.rolls?.her) ? herValues(state.rolls.her) : null;
    if (!v) return '';
    const l = (t, id) => item(deck, t, id)?.label ?? '';
    const likes = v.likes.map(id => l('herLikes', id)).filter(Boolean).join(' and ');
    return `Her: ${likes ? `likes ${likes} in a man` : 'nothing set for what she likes in a man'}; likes it ${l('herTone', v.tone) || 'any way'}; who leads: ${l('herLead', v.lead) || 'not set'}`;
}

/** The one line under her reply when that turn changed something ('' when it changed nothing); from the log, so it follows the chat */
export function stripText(card, state, messageId) {
    const { him, bf } = who(card, state);
    const log = state?.log ?? [];
    const taken = log.find(e => e.taken && e.messageId === messageId);
    const turn = log.find(e => !e.taken && e.turn === messageId);
    const parts = [];
    if (turn?.started) parts.push(card.bull ? 'a meeting with you began' : `a meeting with ${turn.man ? manName(turn.man) : him} began${turn.guessed ? ' (no man was named, so the man of the last meeting, or her first; for another: /ppstory start and his name)' : ''}`);
    for (const f of taken?.withYou ?? []) parts.push(`${W.items[f]} with you`);
    for (const f of taken?.firsts ?? []) parts.push(`${W.items[f]}, a first with ${card.bull ? 'you' : him}`);
    if (taken?.asked) parts.push(`she asked ${bf} about ${W.items[taken.asked.first]}: ${W.answers[heldAnswer(taken.asked.first, taken.asked.answer)] ?? 'no answer'}`);
    if (taken?.answer) { const [about, is] = taken.answer.split(' '); parts.push(`your answer about ${W.items[about] ?? about}: ${W.answers[is] ?? is}`); }
    for (const s of [taken?.standing, ...(turn?.tookBack ?? [])]) {
        if (!obj(s) || s.refused || !W.items[s.about]) continue;
        parts.push(fill(s.is === 'yes' ? W.strip.standing : W.strip.back, { what: W.items[s.about], him: card.bull ? 'you' : manName(s.man ?? him) }));
    }
    if (taken?.ended) parts.push('the meeting ended; she is home');
    if (turn?.held) parts.push(turn.held === 'closer' ? 'her question waits until it gets closer' : 'waiting until you are somewhere private');
    return parts.length ? `Story: ${parts.join('; ')}` : '';
}
/**
 * Your correction of one cell of her history (cycling its values), kept as your own setting; undo removes it. With her
 * boyfriend: for the chat. With the other man, and allowed with him: for that man (man; else the current or last one).
 * Allowed cycles not set, fine from now on, no.
 */
export function cycleCell(state, item, field, man = null, card = null) {
    const L = LEDGER.includes(item) ? state?.arc?.ledger?.[item] : null;
    if (!obj(L) || !['bf', 'other', 'agreed'].includes(field) || (man !== null && !goodKey(man))) return null;
    state.overrides ??= { ledger: {} };
    const own = { ...(state.overrides.ledger?.[item] ?? {}) };
    let next;
    if (field === 'bf') {
        next = !L.bf;
        own.bf = next;
        Object.assign(L, { bf: next, source: 'you' });
    } else {
        const key = man || (card ? menOf(card, state)[0] : null) || manKey(state.man) || Object.keys(state.men ?? {})[0] || 'him';
        const m = manEntry(state.arc.ledger, item, key);
        const o = { ...(obj(own.men?.[key]) ? own.men[key] : {}) };
        if (field === 'other') {
            next = !m.done;
            o.done = next;
            Object.assign(m, { done: next, source: 'you', at: null });
            L.other = Object.values(L.men).some(x => x?.done);
        } else {
            next = m.standing === null || m.standing === undefined ? true : m.standing === true ? false : null;
            o.standing = next;
            Object.assign(m, { standing: next, by: 'you' });
        }
        own.men = { ...(obj(own.men) ? own.men : {}), [key]: o };
    }
    state.overrides.ledger = { ...(state.overrides.ledger ?? {}), [item]: own };
    return next;
}
/** Undo your corrections of one row: for that man (and the row's own for the chat), or all of it without a man */
export function undoCell(state, item, man = null) {
    const own = LEDGER.includes(item) ? state?.overrides?.ledger?.[item] : null;
    if (!obj(own)) return;
    if (goodKey(man) && obj(own.men)) {
        delete own.men[man];
        for (const f of ['bf', 'other', 'agreed', 'met']) delete own[f];
        if (!Object.keys(own.men).length) delete own.men;
        if (Object.keys(own).length) return;
    }
    delete state.overrides.ledger[item];
}
/**
 * /ppstory ledger <item> field=value …: bf=yes|no (with her boyfriend), other=yes|no and standing=yes|no|ask (with one
 * man: man=<name>, else the current or last one), agreed=yes|no|ask (with every man), met=<name> (sex-bare: he met her
 * condition). Kept as your own settings. Returns '' or what is wrong.
 */
export function editLedger(state, item, pairs, card = null) {
    const L = state?.arc?.ledger;
    if (!LEDGER.includes(item) || !obj(L?.[item])) return `Unknown ledger item. Known: ${LEDGER.join(', ')}`;
    state.overrides ??= { ledger: {} };
    const own = { ...(state.overrides.ledger?.[item] ?? {}) };
    const kv = Object.fromEntries((pairs ?? []).map(p => String(p).split('=')).filter(([k, v]) => ['bf', 'other', 'agreed', 'standing', 'man', 'met'].includes(k) && v !== undefined));
    const key = kv.man || (card ? menOf(card, state)[0] : null) || manKey(state.man) || Object.keys(state.men ?? {})[0] || 'him';
    if (!goodKey(key) || (kv.met !== undefined && !goodKey(kv.met))) return 'That name cannot be used.';
    const val = (v) => (v === 'yes' ? true : v === 'no' ? false : null);
    if ('bf' in kv) own.bf = val(kv.bf) === true;
    if ('agreed' in kv) own.agreed = val(kv.agreed);
    if (kv.met && item === 'sex-bare') own.met = [...new Set([...(own.met ?? L[item].met ?? []), kv.met])];
    if ('other' in kv || 'standing' in kv) {
        const o = { ...(obj(own.men?.[key]) ? own.men[key] : {}) };
        if ('other' in kv) o.done = val(kv.other) === true;
        if ('standing' in kv) o.standing = val(kv.standing);
        own.men = { ...(obj(own.men) ? own.men : {}), [key]: o };
    }
    state.overrides.ledger = { ...(state.overrides.ledger ?? {}), [item]: own };
    applyOverrides(state);
    return '';
}
/**
 * What the panel and the line under her reply show: the kept state, plus her latest reply taken in on a copy as soon as
 * its Scene sheet is there (the kept state, the replay and the next note are untouched). unread: her latest reply has
 * no sheet yet (still being written, sheets off, or it failed): nothing is assumed from it.
 */
export function displayState(deck, card, state, view, opts = {}) {
    const last = view.length - 1;
    const reply = last >= 1 && !view[last]?.user && !view[last]?.system;
    if (!reply || last <= (state.appliedReply ?? -1)) return { state, unread: false };
    if (!view[last].part) return { state, unread: true };
    const work = { ...structuredClone(replayable(state)), seed: state.seed, start: state.start, rolls: structuredClone(state.rolls ?? {}), overrides: structuredClone(state.overrides ?? {}), off: state.off, forced: state.forced, log: structuredClone(state.log ?? []) };
    turnBefore(deck, card, work, view, view.length, opts);
    return { state: work, unread: false };
}
