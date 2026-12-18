// Phone Photos: Story. Pure logic, no SillyTavern: it runs in node for the tests.
// Two layers. The couple's arc: what she has done with her boyfriend and with other men (the ledger), what the couple
// has agreed, and the firsts still ahead, each asked for in a real conversation and answered only by you (a normal
// card) or by her boyfriend's rolled answer (a "-Bull" card). Under it, each meeting is planned in code (real
// randomness, memory, cooldowns) from the card's own pools and the shared deck (story-deck.json), and before each reply
// the chat model gets one short note with the current moment only. Your own message always wins.
// A normal card: she is away with the other man and writes to you at home; you are never in the room or on a call.
// A "-Bull" card: you are the other man; nothing of yours (acts, words, feelings, body) is planned, only hers.
// It runs only on cards with the library's lorebook shape (her Rules and her rolls), unless switched on for a chat.

/**
 * What a picture can read (README, "Story"): the other man's rolled body, the photo due now, condom or bare, a first.
 * @typedef {{ man: { name: string, body: string, cock: string, fromCard: boolean, persona: boolean } | null,
 *   photoDue: { kind: 'selfie' | 'photo' | 'frame', when: string, what: string } | null,
 *   condom: 'condom' | 'bare' | null, first: string | null,
 *   place: { words: string, known: boolean, facts: Record<string, any> } | null }} StoryPictureHint
 */

export const STORY_KEY = 'phone_photos_story';
export const LOG_CAP = 200;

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
/** Is this one of the library's cards (her Rules and her rolls in her own lorebook)? */
export function isLibraryCard(card) {
    return !!(card?.rules && card?.pools?.howFar?.length && card?.pools?.finish?.length);
}
/** Is this entry a man (his own pronouns, an age or looks), not a woman, a friend or a place? */
function manEntry(text) {
    const he = (text.match(/\b(?:he|his|him|himself)\b/gi) ?? []).length;
    const she = (text.match(/\b(?:she|herself)\b/gi) ?? []).length;
    const place = /^\[?[^,.]{0,60}\b(?:bar|club|caf[eé]|gym|shop|street|flat|apartment|studio|hotel|restaurant|bakery|clinic|office|theatre|theater|pub|school|company|app)\b/i.test(text);
    return he >= 2 && he > she * 2 && !place && (/\bLooks?:/.test(text) || /^\[?[^,\n]{2,40}, \d{2}\b/.test(text));
}
/**
 * What the engine reads from a card: her name and age, the kind of card, her Rules, her pools (how far, finishes,
 * pictures, how she feels after), the men in her lorebook and, on a Bull card, her boyfriend now (never an ex).
 * Options that would put you in the room or on a call (normal), or that write your acts (Bull), are dropped.
 */
export function readCard(card, avatar = '') {
    const d = card?.data ?? card ?? {};
    const name = String(d.name ?? card?.name ?? 'She');
    const entries = d.character_book?.entries ?? [];
    const file = String(avatar || card?.avatar || '');
    const flag = d.extensions?.phone_photos?.story?.kind ?? d.extensions?.story?.kind;
    const bull = flag === 'bull' || (flag !== 'normal' && /-Bull\d*(?:\.png)?$/i.test(file));
    const pools = {};
    let rules = '';
    let progression = '';
    const keep = (o) => !UNSAFE.test(o) && !(bull ? /\b(?:he|his|him|himself)\b/i : PRESENT).test(o.replace(/\{\{random::[\s\S]*\}\}/g, ''));
    for (const e of entries) {
        const c = String(e.comment ?? e.name ?? '');
        const text = String(e.content ?? '');
        if (/\bThe Rules\b/i.test(c)) rules = text;
        if (/\bProgression\b/i.test(c)) progression = text;
        if (/\bFinish Roll\b/i.test(c)) pools.finish = (topGroups(text)[0]?.opts ?? []).filter(keep);
        if (!/\b(?:Meeting|After) Roll\b/i.test(c)) continue;
        for (const g of topGroups(text)) {
            const key = Object.keys(POOL_LABELS).find(k => POOL_LABELS[k].test(g.label) && !pools[k]);
            if (key) pools[key] = g.opts.filter(o => !UNSAFE.test(o) && !(bull ? false : PRESENT.test(o)));
        }
    }
    const partnerRx = /\{\{char\}\}'s (?:boyfriend|husband|fianc\w*|partner)\b(?![^.]{0,30}\b(?:ex|former|used to|until)\b)|her (?:boyfriend|husband|fianc\w*) of\b/i;
    const men = [];
    let partner = '';
    for (const e of entries) {
        const text = String(e.content ?? '');
        if (!manEntry(text)) continue;
        const who = String(e.comment ?? (e.keys ?? [])[0] ?? '').replace(/[^\p{L}' -]/gu, '').trim();
        if (!who || /\bex\b|\bformer\b/i.test(text.slice(0, 120))) continue;
        if (bull && partnerRx.test(text)) { partner ||= who; continue; }
        men.push({ name: who, looks: ((text.match(/Looks?:([^\]]*?)(?:\.\s|;\s|$)/) ?? [])[1] ?? '').trim() });
    }
    const description = String(d.description ?? '');
    const desires = (description.match(/Desires?:([^\n]*)/) ?? [])[1] ?? '';
    const age = Number((description.match(/\bis (\d{2})\b/) ?? [])[1] ?? 0);
    return { name, bull, age, rules: rules.trim(), progression, pools, men, partner, desires: desires.trim(), description };
}

// ---------------------------------------------------------------------------------------------------- her Rules
/**
 * Her Rules, cleaned for the model as their own block (during a meeting only): you are "you" (the macro, your persona's
 * name, and he/his/him in a sentence about you), no list labels, headings, rule numbers or codes; times of day stay.
 * The prohibition "no hands on her throat or neck" stays as a prohibition: it is your standing rule.
 */
export function cleanRules(card, userName = '') {
    if (!card?.rules) return '';
    let t = card.rules.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
    t = t.replace(/^[^\n:]{0,80}(?:Rules|rules)[^\n:]{0,80}:\s*/, '');
    const user = new RegExp(`\\{\\{user\\}\\}${userName ? `|\\b${esc(userName)}\\b` : ''}`, 'g');
    const lines = t.split(/\n+|\s+-\s+(?=[A-Z{])/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    const out = lines.map((line) => {
        let s = line.replace(/\{\{char\}\}/g, card.name);
        const aboutYou = user.test(s);
        user.lastIndex = 0;
        s = s.replace(user, 'you').replace(/\byou's\b/g, 'your');
        if (aboutYou) s = s.replace(/\bhimself\b/g, 'yourself').replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you').replace(/\bhe\b/g, 'you').replace(/\bHe\b/g, 'You').replace(/\byou is\b/g, 'you are').replace(/\byou has\b/g, 'you have').replace(/\byou says\b/g, 'you say').replace(/\byou doesn't\b/g, "you don't").replace(/\byou wants\b/g, 'you want').replace(/\byou knows\b/g, 'you know').replace(/\byou does\b/g, 'you do').replace(/\byou (need|decide|get|make|ask|keep|hear|read|tell|see|pay|choose|like|love|want|say)s\b/g, 'you $1');
        s = s.replace(/\b(rule|item|clause|question|section|point|page|number|no\.)\s*#?\d+\b/gi, (m, w) => `that ${/^no\.$/i.test(w) ? 'one' : w.toLowerCase()}`).replace(/\(\d+\)/g, '').replace(/\bn\s*=\s*\d+\b/g, 'none').replace(/:\s*\./g, '.');
        return /[.!?"'”)]$/.test(s) ? s : `${s}.`;
    });
    return out.join(' ').replace(/\s+/g, ' ').trim();
}
/** Kept name: the Rules block as it goes into the prompt */
export function rulesBlock(card, userName = '') {
    const r = cleanRules(card, userName);
    return r ? `[${card.name}'s own rules, as you both agreed them: ${r}]` : '';
}
/**
 * Is bare agreed for a man she isn't yet bare with? From her Rules, narrowly: false when a line says condoms always,
 * every time, never bare, with everyone but someone; true only from a plain positive line with no such word and no
 * condition; null (she asks) otherwise. A condition ("a clean test first") is kept as one.
 */
export function bareFromRules(rules) {
    const lines = String(rules ?? '').split(/\n+|(?<=\.)\s+(?=[A-Z-])/);
    const condomLines = lines.filter(l => /condom|\bbare\b|\braw\b/i.test(l));
    if (!condomLines.length) return { agreed: null, condition: '' };
    let agreed = null;
    let condition = '';
    for (const l of condomLines) {
        const never = /\b(?:always|every time|everytime|no exceptions|without exception|never bare|not bare|everyone but|everybody but|except|only with (?:you|\{\{user\}\})|only (?:for|with) her (?:boyfriend|husband))\b/i.test(l);
        const positive = /\b(?:goes bare|go bare|bare (?:is (?:fine|okay|ok|allowed)|with|for)|no condoms?\b(?! (?:with|for) (?:anyone|other))|without (?:a )?condoms?|skips? the condom|condoms? (?:are )?optional)/i.test(l);
        const cond = (l.match(/\b(?:after|once|with|if|when|unless|until|before)\b[^.;]{0,80}\b(?:test\w*|tested|clean|results?|paperwork)\b[^.;]{0,40}/i) ?? [])[0]
            ?? (/\b(?:test\w*|tested|results?|paperwork|on her terms|decides|mood)\b/i.test(l) ? (l.match(/[^.;]*\b(?:test\w*|tested|results?|paperwork|on her terms|decides|mood)\b[^.;]*/i) ?? [''])[0] : '');
        if (never) { agreed = false; continue; }
        if (positive && cond) { condition ||= cond.trim(); if (agreed !== false) agreed = null; continue; }
        if (positive && agreed !== false) agreed = /\b(?:mood|depends|sometimes|maybe|might)\b/i.test(l) ? null : true;
    }
    // her mood on the night, or anyone else deciding: she asks
    if (agreed === true && /\b(?:mood|depends|in the moment|decides|test\w*|tested|results?|paperwork)\b/i.test(String(rules))) {
        agreed = null;
        condition ||= (String(rules).match(/[^.;\n]*\b(?:test\w*|tested|results?|paperwork)\b[^.;\n]*/i) ?? [''])[0].replace(/^[\s-]+/, '');
    }
    return { agreed, condition };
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
const MOVE = /\b(?:go(?:es|ing)? (?:up|back|home|in)|come (?:up|in|over|back)|take (?:her|you|him) (?:home|back|up)|walk(?:ed|s)? (?:her|you|in|back)|arrive[ds]?|back at|up to|into (?:my|his|her|the)|we (?:go|went|got|get) (?:to|into|in|home|back)|let'?s go|head(?:ed|s)? (?:to|home|back|up))\b/i;
/** The place a text names last, in its own words, with its facts; null when it names none */
export function placeIn(text) {
    const t = String(text ?? '').replace(/\[(?:📷|🎬)[^\]]*\]/g, ' ');
    let best = null;
    const all = [];
    for (const [rx, facts] of PLACES) {
        const g = new RegExp(rx.source, 'gi');
        for (let m = g.exec(t); m; m = g.exec(t)) { all.push(facts); if (!best || m.index > best.at) best = { at: m.index, words: m[0].toLowerCase(), facts }; }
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
        if (p) return { ...p, from, known: true };
    }
    return { words: '', from: 'nothing', known: false, facts: F({ owner: 'unknown' }) };
}
/** Her own limits about places, from her Rules: no sex in your shared bed or home */
export function placeLimits(rules) {
    const r = String(rules ?? '');
    return {
        noSharedBed: /\b(?:not|never|no)\b[^.\n]{0,40}\b(?:our|their|your|\{\{user\}\}'s) bed\b|\bour bed (?:is|stays) ours\b|\bnot in (?:our|their) bed/i.test(r),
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

// ---------------------------------------------------------------------------------------------------- drawing
/**
 * A weighted draw from a deck table. Left out: items that don't fit the moment (when), were used too recently
 * (cooldown, in meetings of this chat), are unsafe, or name an act that isn't agreed or done (needs); items used in
 * the card's recent chats weigh a quarter.
 */
export function draw(items, { rng, ctx = {}, memory = {}, boost = {} }) {
    const used = memory.used ?? {};
    const meeting = memory.meeting ?? 0;
    const recent = new Set(memory.recent ?? []);
    const fits = (item) => {
        const w = item.when ?? {};
        if (UNSAFE.test(item.text ?? '') || UNSAFE.test(item.with ?? '')) return false;
        if (ctx.mode === 'with' && item.text && item.with === undefined && !w.mode) return false;
        for (const key of Object.keys(w)) if (!w[key].includes(ctx[key])) return false;
        if (item.needs?.some(n => !(ctx.allowed ?? []).includes(n))) return false;
        if (ctx.place && !fitsPlace(item, ctx.place, ctx.limits)) return false;
        return true;
    };
    const cool = (item) => used[item.id] === undefined || meeting - used[item.id] >= (item.cooldown ?? 0);
    let pool = (items ?? []).filter(i => fits(i) && cool(i));
    if (!pool.length) pool = (items ?? []).filter(fits);
    if (!pool.length) return null;
    const weight = (i) => (i.weight ?? 1) * (recent.has(i.id) ? 0.25 : 1) * (i.tags ?? []).reduce((m, t) => m * (boost[t] ?? 1), 1);
    const total = pool.reduce((s, i) => s + weight(i), 0);
    let r = rng() * total;
    for (const i of pool) {
        r -= weight(i);
        if (r < 0) return i;
    }
    return pool[pool.length - 1];
}
const item = (deck, table, id) => deck.tables[table]?.find(i => i.id === id) ?? null;

// ---------------------------------------------------------------------------------------------------- reading the text
export const ACT_RX = {
    kiss: /\bkiss(?:es|ed|ing)? (?:him|her|me|you|each other|my|his|your|me back|her back)\b|\b(?:made|make|making) out\b/i,
    undress: /\b(?:unzip|unbutton|undress|unhook)\w*|\b(?:naked|topless)\b/i,
    hands: /\bfinger(?:s|ed|ing)? (?:her|me|inside)|\bhandjob|\bstrok(?:e|es|ed|ing) (?:him|his|your|you)\b|\b(?:rub|rubs|rubbed) (?:her|my) clit/i,
    oral_she: /\bblow ?job|\bsuck(?:s|ed|ing)? (?:him|his|your|you|cock|dick)\b|\b(?:her|my) (?:mouth|lips) (?:on|around) (?:him|his|your|you|cock)|\b(?:go|goes|going|went) down on (?:him|you)\b/i,
    oral_him: /\beat(?:s|ing)? (?:her|me) out|\bate (?:her|me) out|\b(?:his|your) (?:mouth|tongue) (?:on|between|against) (?:her|my) (?:pussy|clit|thighs)|\b(?:go|goes|going|went) down on (?:her|me)\b|\blick(?:s|ed|ing)? (?:her|my) (?:pussy|clit)/i,
    penetration: /\b(?:cock|dick|he|you|him|i)\b(?![^.!?\n]{0,40}\bagainst\b)[^.!?\n]{0,40}\b(?:inside|into) (?:her|me)\b|\bfuck(?:s|ed|ing)? (?:her|me)\b|\b(?:rid(?:e|es|ing)|rode) (?:him|you|his cock|your cock)\b|\bthrust(?:s|ing)? (?:into|inside|deep)|\bslid(?:e|es|ing)? (?:in|inside|into) (?:her|me)\b|\bpenetrat\w*|\bbottom(?:s|ed)? out/i,
    finish: /\b(?:he|you|i|she) (?:came|comes|cum)\b(?! (?:back|over|out|into|in the|up|home|down|around|to|across|from|through|off|after|at|of|with|by|here|for))|\borgasm|\bclimax|\bfull condom|\bcum (?:on|in|over|inside|across)/i,
};
const ORDER = ['kiss', 'undress', 'hands', 'oral_she', 'oral_him', 'penetration', 'finish'];
export function actsIn(t) {
    const s = String(t ?? '').replace(/\[(?:📷|🎬)[^\]]*\]/g, ' ');
    return ORDER.filter(k => ACT_RX[k].test(s));
}
const NOT_DONE = /\b\w+'ll\b|\bi'd\b|\b(?:not|never|didn'?t|don'?t|won'?t|wasn'?t|weren'?t|haven'?t|hasn'?t|hadn'?t|no longer|instead of|refused|almost|nearly|will|would|could|should|might|maybe|going to|gonna|planning|plan to|tomorrow|next time|later|someday|one day|if|unless|when we|remember|last (?:week|time|month|year)|used to|wish|hope|imagine|picture|thinking|dream\w*|fantas\w*|asked (?:if|whether)|ask(?:s|ing)? (?:if|whether|you)|want(?:s|ed)?|wanting|would love|i'?d love|can i|may i|could i|still yes|is it okay)\b/i;
/** What a text tells as having happened: questions, asking, wishes, plans, negations and memories left out */
export function told(text) {
    return String(text ?? '').split(/\n+/)
        .flatMap(line => line.split(/(?<=[.!?…])\s+/))
        .filter(x => !/\?\s*["'”*)\]]*\s*$/.test(x) && !NOT_DONE.test(x))
        .join('\n');
}
/** Your own acts with her: sentences of yours, outside quotes, that start with I and aren't thoughts */
export function userActs(text) {
    const outside = String(text ?? '').replace(/"[^"]*"|“[^”]*”|'[^']{8,}'/g, ' ');
    const mine = outside.split(/\n+|(?<=[.!?…*])\s+/).filter(s => /^\s*\*?\s*I\b/.test(s) && !/\b(?:read|reading|imagine|picture|picturing|think|thinking|wonder|want|wish|hope|watch|watching|bet|guess|know|suppose|assume|bet)\b|\b(?:he|him)\b/i.test(s));
    return actsIn(told(mine.join('\n')));
}
/** Kept name: your message tells what you did with her (first person, outside quotes, no OOC) */
export function userDid(text) {
    return !/\bOOC\b/i.test(String(text ?? '')) && userActs(text).length > 0;
}

// ---------------------------------------------------------------------------------------------------- the ledger
export const LEDGER = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom', 'sex-bare', 'finish-inside', 'anal', 'toy', 'overnight', 'photos', 'second-man'];
const LEDGER_RX = {
    'anal': /\b(?:in (?:her|my) ass|anal sex)\b/i,
    'toy': /\b(?:used|uses|using) (?:a |the |her |his )?(?:vibrator|dildo|toy|wand|plug)\b|\b(?:vibrator|dildo|wand) (?:on|inside|against) (?:her|me)\b/i,
    'overnight': /\b(?:stayed the night (?:at|with) (?:his|him)|woke up (?:in|at|next to) (?:his|him))\b/i,
    'second-man': /\b(?:two men at once|both men (?:at once|together))\b/i,
};
export const BARE_RX = /\bbare\b|no condom|without (?:a )?condom|condom off|nothing between|raw\b/i;
const INSIDE_RX = /\b(?:came|cum|comes|finish(?:ed|es)?) (?:deep )?inside (?:her|me)\b|\bcreampie|\bfilled (?:her|me)\b/i;
/**
 * Her history: for each first, done with her boyfriend or not, done with another man or not, with whom first, and
 * whether the couple has agreed it for the other man (true, false, or null: she asks). From the card where it says
 * (her Rules, the greeting's place in the story), else rolled once with the deck's weights.
 */
export function seedLedger(deck, card, { rng, greeting = -1 }) {
    const L = {};
    for (const k of LEDGER) {
        const p = deck.ledgerSeed?.bf?.[k] ?? 0;
        const bf = k === 'second-man' ? false : rng() < p;
        L[k] = { bf, other: false, firstWith: bf ? 'bf' : null, agreed: null, source: 'rolled' };
    }
    if (!L['sex-bare'].bf) L['finish-inside'].bf = false;
    const otherDone = greeting >= 4 ? ['kiss', 'hands', 'her-mouth', 'sex-condom'] : greeting >= 2 ? ['kiss'] : [];
    for (const k of otherDone) Object.assign(L[k], { other: true, firstWith: L[k].firstWith ?? 'other', source: 'card' });
    const bare = bareFromRules(card.rules);
    Object.assign(L['sex-bare'], { agreed: bare.agreed, condition: bare.condition, source: 'card' });
    L['finish-inside'].agreed = bare.agreed === true ? null : bare.agreed;
    const r = String(card.rules ?? '');
    if (/no sleepovers?|home every night|comes? home every|never stays? the night/i.test(r)) Object.assign(L.overnight, { agreed: false, source: 'card' });
    if (/photo|picture|selfie/i.test(r) && !/no (?:photos|pictures)/i.test(r)) Object.assign(L.photos, { agreed: true, source: 'card' });
    return L;
}
/** The ledger item an act stands for (bare only when the plan has it asked and answered) */
export function ledgerItemOf(act, bare = false) {
    return { kiss: 'kiss', hands: 'hands', oral_she: 'her-mouth', oral_him: 'his-mouth', toy: 'toy', penetration: bare === true ? 'sex-bare' : 'sex-condom' }[act] ?? null;
}
/**
 * Her acts with the other man, from sentences of her reply that say they happened, while a meeting runs. Agreement
 * never comes from here. Sentences naming her boyfriend (Bull) are hers with him, not with you.
 */
export function noteActs(L, text, { withWho, bare = false, partner = '', normal = false }) {
    const changed = [];
    let t = told(text);
    if (normal) t = t.split('\n').filter(x => !/\b(?:you|your|yours)\b/i.test(x)).join('\n');
    if (partner) t = t.split('\n').filter(s => !new RegExp(`\\b${esc(partner)}\\b`, 'i').test(s)).join('\n');
    const items = new Set(actsIn(t).map(a => ledgerItemOf(a, bare)).filter(Boolean));
    if (bare && INSIDE_RX.test(t)) items.add('finish-inside');
    for (const [k, rx] of Object.entries(LEDGER_RX)) if (rx.test(t)) items.add(k);
    for (const k of items) {
        const e = L[k];
        if (!e || e[withWho]) continue;
        e[withWho] = true;
        e.firstWith ??= withWho;
        e.source = 'chat';
        changed.push(k);
    }
    return changed;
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
/** Every first a beat would cross, in order (kiss before the rest) */
export function firstsOf(beat, L, bare) {
    const tags = [beat.tag, beat.item?.act].filter(Boolean);
    const cand = [];
    if (['foreplay', 'her-mouth', 'his-mouth', 'act', 'position', 'redirect', 'twist'].includes(beat.kind)) cand.push('kiss');
    for (const a of tags) cand.push(ledgerItemOf(a, bare));
    if (beat.kind === 'finish' && bare && INSIDE_RX.test(beat.item?.text ?? '')) cand.push('finish-inside');
    return [...new Set(cand.filter(Boolean))].filter(k => weightOf(L, k) > 0 && L[k].agreed !== true);
}
/** Kept name: the first first a beat would cross */
export function firstOf(beat, L, bare) {
    return firstsOf(beat, L, bare)[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------- the other man
/**
 * Four independent pieces, set once per man per chat: who he is, what she is drawn to, how he compares with her
 * boyfriend for her (per aspect), and how much she likes him. On a Bull card he is you: nothing of yours is rolled.
 */
export function rollMan(deck, { rng, bull = false, name = '', cardLooks = '', memory = {}, herAge = 0 }) {
    const ctx = { mode: bull ? 'with' : 'away', herAge: herAge >= 30 ? 'thirty plus' : 'under thirty' };
    const d = (table) => draw(deck.tables[table], { rng, memory, ctx });
    const drawnTo = d('drawnTo');
    const compare = d('compare');
    const liking = d('liking');
    const aspects = deck.aspects ?? ['in bed', 'as company'];
    const aspectA = pick(aspects, rng);
    const aspectB = pick(aspects.filter(a => a !== aspectA), rng);
    const base = { name: bull ? 'you' : name, drawnTo: drawnTo.id, compare: compare.id, aspectA, aspectB, liking: liking.id };
    if (bull) return { ...base, persona: true, fromCard: false, body: null, cock: null, personality: null, bedStyle: null, stamina: null, skill: null, flaw: null, fit: null };
    const fromCard = /\b(?:slim|lean|lanky|wiry|slight|skinny|muscular|broad|built|stocky|heavy|soft|belly|tall|short|older|grey|plain)\b/i.test(cardLooks);
    const man = { ...base, persona: false, fromCard, body: fromCard ? `as his looks say: ${cardLooks.slice(0, 120)}` : d('body').id,
        cock: d('cock').id, personality: d('personality').id, bedStyle: d('bedStyle').id, stamina: d('stamina').id, skill: d('skill').id,
        flaw: rng() < 0.6 ? d('flaw').id : null };
    const his = ['body', 'personality', 'bedStyle', 'stamina', 'skill'].flatMap(k => item(deck, k, man[k])?.tags ?? []);
    man.fit = (drawnTo.tags ?? []).some(x => his.includes(x)) ? (man.flaw ? 'partly' : 'yes') : (rng() < 0.5 ? 'partly' : 'no');
    return man;
}
export function manBoost(deck, man) {
    const boost = {};
    for (const k of ['body', 'cock', 'personality', 'bedStyle', 'stamina', 'skill', 'flaw', 'drawnTo']) {
        for (const [tag, f] of Object.entries(item(deck, k, man?.[k])?.boost ?? {})) boost[tag] = (boost[tag] ?? 1) * f;
    }
    return boost;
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
/** What is agreed or already done with another man (twists that name an act need it) */
function allowedActs(arc, plan) {
    const L = arc.ledger;
    const ok = (k) => L[k]?.other || L[k]?.agreed === true || arc.yes?.[k] === 'yes';
    return [ok('his-mouth') && 'his-mouth', ok('her-mouth') && 'her-mouth', ok('hands') && 'hands', plan?.how === 'all' && 'condom'].filter(Boolean);
}
/**
 * A meeting: beats from how far it goes and the man; then an asking beat before every first it would cross (as many
 * as the meeting's pace allows; a beat crossing a first it may not reach is swapped or the plan ends there). Bare and
 * him finishing inside only when agreed or behind an asking beat about exactly that.
 */
export function buildPlan(deck, card, arc, { rng, man, memory = {}, pins = {}, midScene = false }) {
    const mode = card.bull ? 'with' : 'away';
    const L = arc.ledger;
    const ctx = { mode, familiar: L['sex-condom'].other ? 'known' : 'new' };
    const howOpt = pins.how ? null : pick(card.pools.howFar, rng);
    const how = pins.how ?? (howOpt ? howFarOf(howOpt) : (rng() < 0.3 ? 'kiss' : 'all'));
    const boost = { ...manBoost(deck, man), ...(pins.slow ? { slow: 3 } : {}) };
    const dr = (table, extra = {}) => draw(deck.tables[table], { rng, memory, boost, ctx: { ...ctx, how, ...extra } });
    const beats = [{ kind: 'arrive', item: dr('mood'), min: 1 }];
    const n = how === 'kiss' ? 2 : 1 + Math.floor(rng() * (pins.slow ? 3 : 2)) + (pins.slow ? 1 : 0);
    const seen = new Set();
    for (let i = 0, tries = 0; i < n && tries < 12; tries++) {
        const f = dr('foreplay');
        if (f && !seen.has(f.id)) { seen.add(f.id); beats.push({ kind: 'foreplay', item: f, min: 1, tag: f.act ?? null }); i++; }
    }
    if (how === 'mouth') beats.push({ kind: 'her-mouth', item: dr('act', { act: 'oral_she' }), min: 1, tag: 'oral_she' });
    if (how === 'his-mouth') beats.push({ kind: 'his-mouth', item: dr('act', { act: 'oral_him' }), min: 1, tag: 'oral_him' });
    const finishes = card.pools.finish ?? [];
    let fin = pick(finishes.filter(o => how === 'all' || (!/inside her/i.test(o) && !BARE_RX.test(o))), rng);
    const wantsBare = how === 'all' && !!fin && BARE_RX.test(fin);
    const bare = wantsBare && (L['sex-bare'].agreed === true || arc.yes?.['sex-bare'] === 'yes');
    let bareAsk = false;
    if (wantsBare && !bare && L['sex-bare'].agreed !== false && rng() < 0.6) { beats.push({ kind: 'bare', item: { id: 'bare', text: '' }, min: 1, tag: null }); bareAsk = true; }
    else if (!bare) fin = pick(finishes.filter(o => !BARE_RX.test(o) && !INSIDE_RX.test(o) && !/inside her/i.test(o) && (how === 'all' || true)), rng) ?? (BARE_RX.test(fin ?? '') ? null : fin);
    if (how === 'all') {
        beats.push({ kind: 'act', item: dr('position'), min: 1, tag: 'penetration' });
        const more = man?.stamina === 'rounds' ? 2 : Math.floor(rng() * 2);
        for (let i = 0; i < more; i++) beats.push({ kind: 'position', item: dr('position'), min: 1, tag: 'penetration' });
    }
    const allowed = allowedActs(arc, { how });
    if (how !== 'kiss' && !pins.noTwist && rng() < (deck.twistChance ?? 0.3)) {
        const tw = dr('twist', { allowed });
        if (tw) beats.splice(2 + Math.floor(rng() * Math.max(1, beats.length - 2)), 0, { kind: 'twist', item: tw, min: 1 });
    }
    if (rng() < (deck.herNoChance ?? 0.15) && beats.length > 2) {
        beats.splice(2 + Math.floor(rng() * Math.max(1, beats.length - 2)), 0, { kind: 'redirect', item: dr('herNo'), min: 1 });
    }
    const finText = fin ? resolveNested(fin, rng) : '';
    if (how !== 'kiss' && (bare || bareAsk) && (INSIDE_RX.test(finText) || /inside her/i.test(finText)) && L['finish-inside'].agreed !== true && arc.yes?.['finish-inside'] !== 'yes') beats.push({ kind: 'inside', item: { id: 'inside', text: '' }, min: 1, tag: null });
    if (how !== 'kiss') beats.push({ kind: 'finish', item: { id: 'card-finish', text: finText }, min: 1, tag: 'finish' });
    beats.push({ kind: 'after', item: dr('aftermath', { after: 'meeting' }), min: 1 });
    for (const b of beats) b.done = null;
    const pictures = pins.photos === false ? '' : resolveNested(pick(card.pools.pictures, rng) ?? '', rng);
    let photos = photoSlots(pictures);
    // photos of it only when photos are agreed or already sent; a selfie before is always hers to send
    if (!(L.photos?.agreed === true || L.photos?.other)) photos = {};
    const plan = { how, howText: howOpt ? resolveNested(howOpt, rng) : '', beats, at: 0, turns: 0, bare, firsts: [], pictures, photos, midScene };
    return insertAsks(deck, plan, arc, { rng, bull: card.bull, memory, midScene });
}
/**
 * An asking beat before each first (pace: how many new firsts this meeting may bring). A beat crossing a first the
 * meeting may not bring is swapped for one that doesn't, or the plan ends there. Who gets a never-done first is a
 * decision of its own, rolled and then asked. "Before" ways only for a kiss asked before she is with him.
 */
export function insertAsks(deck, plan, arc, { rng, bull, memory = {}, midScene = false }) {
    const L = arc.ledger;
    const pace = draw(deck.tables.pace, { rng, memory })?.n ?? 1;
    const out = [];
    let asks = 0;
    const asked = new Set();
    const mkAsk = (f) => {
        const w = weightOf(L, f);
        const early = f === 'kiss' && asks === 1 && !midScene && out.length <= 1;
        const way = draw(early ? deck.tables.askWay : deck.tables.askWay.filter(x => x.pos !== 'before'), { rng, ctx: { mode: bull ? 'with' : 'away' } });
        const who = L[f].bf ? 'may-i' : draw(deck.tables.whoFirst, { rng, memory, ctx: { mode: bull ? 'with' : 'away' } })?.id ?? 'may-i';
        const a = { kind: 'ask', first: f, weight: w, who, min: !bull && w >= 3 ? 2 : 1, done: null, answer: null, turns: 0, way,
            nerves: draw(deck.tables.nerves, { rng, ctx: { weight: w } }),
            partner: bull ? draw(deck.tables.partnerAnswer, { rng, ctx: { weight: w >= 3 ? 'heavy' : 'light' } }) : null };
        if (way?.pos === 'before' && early) { out.splice(0, 0, a); a.before = true; } else out.push(a);
        plan.firsts.push(f);
    };
    for (let i = 0; i < plan.beats.length; i++) {
        let b = plan.beats[i];
        if (b.kind === 'after') { out.push(b); continue; }
        let fs = b.kind === 'bare' ? ['sex-bare'] : b.kind === 'inside' ? ['finish-inside'] : firstsOf(b, L, plan.bare);
        if (arc.general) fs = fs.filter(f => weightOf(L, f) >= 3);
        fs = fs.filter(f => !asked.has(f) && arc.yes?.[f] !== 'yes');
        if (fs.length && asks + fs.length > pace) {
            // No room for these firsts tonight: swap a foreplay moment, or end the plan here
            const alt = b.kind === 'foreplay' ? draw(deck.tables.foreplay.filter(x => !firstsOf({ kind: 'foreplay', item: x, tag: x.act ?? null }, L, false).some(f => !asked.has(f) && arc.yes?.[f] !== 'yes') || false), { rng, memory, ctx: { mode: bull ? 'with' : 'away' } }) : null;
            const altFs = alt ? firstsOf({ kind: 'foreplay', item: alt, tag: alt.act ?? null }, L, false).filter(f => !asked.has(f) && arc.yes?.[f] !== 'yes') : ['x'];
            if (alt && !altFs.length) { out.push({ ...b, item: alt, tag: alt.act ?? null }); continue; }
            plan.capped = fs[0];
            out.push(plan.beats[plan.beats.length - 1]);
            break;
        }
        for (const f of fs) { asks++; asked.add(f); mkAsk(f); }
        if (b.kind !== 'bare' && b.kind !== 'inside') out.push(b);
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
    const notes = [...String(userText ?? '').matchAll(/\(([^)]{2,200})\)|\[([^\]📷🎬]{2,200})\]|\bOOC:\s*([^\n]{2,400})/gi)].map(m => (m[1] ?? m[2] ?? m[3]).toLowerCase());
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
    if (/\b(?:the (?:date|night|evening) ends|ends the (?:date|night)|goes? home|takes? a taxi home|heads? home|stop (?:here|now)|she leaves|skip to (?:the )?(?:morning|next day))\b/.test(n)) pins.end = true;
    return Object.keys(pins).length ? pins : null;
}
/**
 * Your answer to her asking, from your own message only, conservatively: a question or a negated yes is never a yes;
 * quoted speech, actions in asterisks, brackets and OOC are not answers; ok and sure count only as a short reply on
 * their own; when it isn't clear, it is not an answer (she asks again, plainly).
 */
export function readAnswer(userText) {
    const raw = String(userText ?? '').replace(/\bOOC:[^\n]*/gi, ' ').replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*|"[^"]*"|“[^”]*”/g, ' ');
    const t = ` ${raw.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim()} `;
    if (!t.trim()) return null;
    if (/\?/.test(t)) return null;
    if (/\b(?:not yet|not tonight|not now|let me think|give me (?:a|some) (?:minute|moment|day|time)|i need (?:a minute|time|to think)|another (?:time|night)|next time|maybe later|i'?m not ready|come home)\b/.test(t)) return 'notyet';
    if (/\b(?:with me first|me first|i want to be (?:the )?first|i'?ll be (?:the )?first)\b/.test(t) && !/\btell me first\b/.test(t)) return 'bf-first';
    if (/\bno+ way\b/.test(t) && /\b(?:go for it|go ahead|yes)\b/.test(t)) return null;
    const t2 = t.replace(/\bno (?:problem|worries|one)\b/g, ' ');
    const neg = /\b(?:of course not|absolutely not|no way|i'?d prefer not|i'?d rather (?:you )?not|i don'?t think so|please (?:don'?t|do not)|don'?t do it|do not do it|don'?t\.?$|i want you to stop|not ok(?:ay)?|i'?m not ok(?:ay)? with|i don'?t want (?:you to|that|this|it))\b|^\s*(?:no+|nope|nah|stop|don'?t)\b[.! ]*$|^\s*no[.,! ]|\byeah,? no\b|\bi mean,? no\b/;
    if (neg.test(t2)) return 'no';
    if (/\b(?:only if|as long as|on one condition)\b|\b(?:but|if) (?:you |he )?(?:use|wear|keep)s? (?:a |the )?condom/.test(t)) return 'only-if';
    const negated = /\b(?:not|never|didn'?t|don'?t|isn'?t|wasn'?t|won'?t|can'?t|no one|nobody|unsure|not sure)\b|\bno\b/.test(t2);
    const yes = /\b(?:yes|yeah|yep|yup|go ahead|go for it|you can do it|of course you can|you can (?:kiss|sleep|have|do|go|suck|fuck)|it'?s a yes|i want you to (?:kiss|sleep|have|do|go|suck|fuck|enjoy)|absolutely(?: yes)?|have fun|do it|enjoy it|i approve|you have my (?:yes|blessing|permission))\b/.test(t);
    if (yes && !negated && !/\byes but\b\s*$/.test(t)) return 'yes';
    if (/^\s*(?:(?:lol|haha|ha|mm|hm+)\s+)?(?:ok|okay|sure|sure thing|fine)[.! ]*$/.test(t)) return 'yes';
    return null;
}
/** An earlier go-ahead in your own words that names the act ("you can sleep with him", "go ahead and kiss him") */
export function goAheadFor(userText) {
    const t = String(userText ?? '').toLowerCase().replace(/"[^"]*"|\*[^*]*\*|\([^)]*\)/g, ' ');
    if (/\?|\b(?:not|never|don'?t|didn'?t|no)\b/.test(t)) return [];
    if (!/\b(?:you can|you may|go ahead|i want you to|you have my (?:yes|blessing)|i approve|i'?m okay with you|i'?m ok with you|feel free to)\b/.test(t)) return [];
    const out = [];
    if (/\bkiss\b/.test(t)) out.push('kiss');
    if (/\b(?:blow ?job|suck|go down on him|your mouth on him)\b/.test(t)) out.push('her-mouth');
    if (/\b(?:sleep with|have sex|fuck|go all the way)\b/.test(t)) out.push('sex-condom');
    return out;
}
/** You ask her for something: she may not just go along */
export function proposes(userText) {
    const t = String(userText ?? '').replace(/"[^"]*"|\*[^*]*\*/g, ' ');
    return /\b(?:can you|could you|will you|would you|i want you to|let'?s|why don'?t you|you should|send me|get on|turn around|on your knees|bend over)\b/i.test(t) && !/\b(?:stop|come home|be safe)\b/i.test(t);
}

// ---------------------------------------------------------------------------------------------------- moving on
const LEVEL = { arrive: 0, foreplay: 1, redirect: 1, twist: 1, 'her-mouth': 2, 'his-mouth': 2, act: 3, position: 3, finish: 4 };
const ACT_LEVEL = { kiss: 1, undress: 1, hands: 1, oral_she: 2, oral_him: 2, penetration: 3, finish: 4 };
const FIRST_ACT = { kiss: 'kiss', hands: 'hands', 'her-mouth': 'oral_she', 'his-mouth': 'oral_him', 'sex-condom': 'penetration', 'sex-bare': 'penetration', toy: 'toy' };
/**
 * Moves the plan to what has been written. An asking beat moves only on your own answer (normal card) or on the reply
 * in which her boyfriend answers (Bull card); nothing in your text or the Scene sheet passes it. Only her reply can
 * show that a first happened. Beats below what the story reached are done; a beat the story isn't reaching is let go.
 * @returns {{ outcome: string, acts: string[] }}
 */
export function advance(deck, plan, arc, { reply = '', user = '', sheetActs = '', messageId = null, rng = Math.random, bull = false }) {
    if (!plan || plan.over) return { outcome: 'none', acts: [] };
    const replyActs = actsIn(told(reply));
    const youActs = bull ? actsIn(told(user)) : [];
    const sheet = actsIn(String(sheetActs ?? '').split(/[.;]/)[0]);
    const acts = [...new Set([...youActs, ...sheet, ...replyActs])];
    const reached = Math.max(-1, ...acts.map(a => ACT_LEVEL[a] ?? -1));
    let outcome = 'stayed';
    for (let beat = plan.beats[plan.at]; beat?.kind === 'ask' && !beat.answer; beat = plan.beats[plan.at]) {
        if (bull) {
            if (!reply) return { outcome: 'waiting', acts };
            beat.answer = beat.partner?.answer ?? 'yes';
            break;
        }
        if (user && beat.turns >= 1) {
            const a = readAnswer(user);
            if (a) { beat.answer = a; break; }
            for (const f of goAheadFor(user)) if (f === beat.first) { beat.answer = 'yes'; break; }
            if (beat.answer) break;
        }
        if (!reply) return { outcome: 'waiting', acts };
        beat.turns++;
        const happened = FIRST_ACT[beat.first] && replyActs.includes(FIRST_ACT[beat.first]);
        if (happened) beat.happened = true;
        if (beat.turns >= 3) {
            // asked, and asked once more plainly; without your answer the first simply doesn't happen tonight
            setAside(deck, plan, arc, beat, messageId);
            return { outcome: happened ? 'contradicted, set aside' : 'set aside, no answer', acts };
        }
        return { outcome: happened ? 'contradicted' : 'waiting', acts };
    }
    const beat = plan.beats[plan.at];
    if (beat?.kind === 'ask') {
        const fixed = ['bf-first', 'stays-ours'].includes(beat.who) ? beat.who : null;
        let answer = beat.answer;
        // an only-if never makes it bare; for bare and finishing inside, keeping the condom is a no for tonight
        if (answer === 'only-if' && ['sex-bare', 'finish-inside'].includes(beat.first)) answer = 'no';
        if (fixed || ['no', 'notyet', 'bf-first'].includes(answer)) {
            branchOn(deck, plan, arc, beat, fixed ?? answer, rng, bull);
            beat.done = messageId;
            plan.at++;
            return { outcome: 'branch', acts };
        }
        if (!bull && reply) beat.turns++;
        if (!bull && beat.turns < beat.min) return { outcome: 'settling', acts };
        arc.yes[beat.first] = answer === 'only-if' ? 'only-if' : 'yes';
        if (answer === 'only-if') arc.conditions = [...(arc.conditions ?? []), beat.first];
        if (beat.first === 'sex-bare' && answer === 'yes') plan.bare = true;
        beat.done = messageId;
        plan.at++;
        plan.turns = 0;
        return { outcome: 'answered', acts };
    }
    const ask = plan.beats.findIndex((b, i) => i >= plan.at && b.kind === 'ask');
    const limit = ask < 0 ? plan.beats.length : ask;
    let last = -1;
    plan.beats.forEach((b, i) => { if (i >= plan.at && i < limit && LEVEL[b.kind] !== undefined && LEVEL[b.kind] < reached) last = i; });
    const firstTag = plan.beats.findIndex((b, i) => i >= plan.at && i < limit && b.tag && acts.includes(b.tag));
    last = Math.max(last, firstTag);
    if (last >= plan.at) {
        for (let i = plan.at; i <= last; i++) plan.beats[i].done ??= messageId;
        outcome = last > plan.at ? (youActs.length ? 'user' : 'skipped') : 'done';
        plan.at = last + 1;
        plan.turns = 0;
    } else if (beat && !beat.tag && reply && plan.turns + 1 >= beat.min) {
        beat.done = messageId;
        plan.at++;
        plan.turns = 0;
        outcome = 'done';
    } else if (reply) {
        plan.turns++;
        if (beat && plan.turns >= beat.min + 1) { beat.done = messageId; plan.at++; plan.turns = 0; }
    }
    return { outcome, acts };
}
/** No answer after asking twice: that first and everything past it is taken out; the night goes on inside what was agreed */
function setAside(deck, plan, arc, ask, messageId) {
    const at = plan.beats.indexOf(ask);
    ask.done = messageId;
    ask.answer = 'none';
    const crossing = (b) => b.kind !== 'after' && (firstsOf(b, arc.ledger, plan.bare).includes(ask.first) || (ask.first === 'sex-bare' && false));
    const rest = plan.beats.slice(at + 1);
    const cut = rest.findIndex(crossing);
    const keep = cut < 0 ? rest : rest.slice(0, cut).concat(rest.filter(b => b.kind === 'after'));
    plan.beats.splice(at + 1, plan.beats.length, ...keep);
    if (ask.first === 'sex-bare') plan.bare = false;
    plan.setAside = [...(plan.setAside ?? []), ask.first];
    plan.at = at + 1;
    plan.turns = 0;
}
/** A no, a not-yet, "with me first" or "it stays ours": the rest of tonight is its own branch, never a punishment */
function branchOn(deck, plan, arc, ask, answer, rng, bull) {
    const at = plan.beats.indexOf(ask);
    const kind = ['notyet', 'no', 'bf-first', 'stays-ours'].includes(answer) ? answer : 'no';
    arc.declined[ask.first] = (arc.declined[ask.first] ?? 0) + 1;
    if (kind === 'stays-ours' || kind === 'bf-first') arc.ledger[ask.first].agreed = false;
    const b = draw(deck.tables.answerBranch, { rng, ctx: { answer: kind, mode: bull ? 'with' : 'away' } });
    if (!['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom'].includes(ask.first)) {
        // Bare, inside, a toy: tonight goes on with what was agreed (a condom), nothing about it pretends otherwise
        plan.beats.splice(at + 1, 0, { kind: 'branch', item: b, min: 1, done: null });
        for (const x of plan.beats) if (x.kind === 'finish' && (BARE_RX.test(x.item?.text ?? '') || INSIDE_RX.test(x.item?.text ?? ''))) x.item = { id: 'card-finish', text: '' };
        plan.bare = false;
        return;
    }
    const keep = plan.beats.slice(at + 1).filter(x => !x.tag && x.kind === 'twist' && !(x.item?.needs?.length));
    plan.beats.splice(at + 1, plan.beats.length, ...keep, { kind: 'branch', item: b, min: 1, done: null },
        { kind: 'after', item: draw(deck.tables.aftermath, { rng, ctx: { after: 'branch', mode: bull ? 'with' : 'away' } }) ?? { id: 'branch-after', text: '' }, min: 1, done: null, branch: true });
    plan.how = kind;
}

// ---------------------------------------------------------------------------------------------------- the note
const fill = (s, v) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m)).replace(/\{\{char\}\}/g, v.she).replace(/\{\{user\}\}/g, 'you');
/** A card or deck phrase for the note: no macros, no codes, no digits; on a normal card her boyfriend is "you" */
export function clean(s, { normal = false } = {}) {
    let t = String(s ?? '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s*\([^)]*\)/g, '').replace(/[0-9]+/g, '').replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/[.;,\s]+$/, '').trim();
    if (normal) t = t.replace(/\bher (?:boyfriend|husband|fianc[eé]e?|partner)\b/gi, 'you');
    return t;
}
export const FIRST_WORDS = {
    'kiss': 'kissing another man', 'hands': 'his hands on her, or hers on him', 'her-mouth': 'her mouth on him', 'his-mouth': 'his mouth on her',
    'sex-condom': 'sex', 'sex-bare': 'sex with nothing between them', 'finish-inside': 'him finishing inside her', 'anal': 'anal',
    'toy': 'a toy', 'overnight': 'staying the whole night', 'photos': 'photos or video of it', 'second-man': 'a second man',
};
const GUARD = {
    away: ['You are not with them: she texts you when she chooses. If your message steers elsewhere, follow it.', 'You are at home, not there and not on any call. If your message steers elsewhere, follow it.'],
    with: ['Only her side: what you do, say and feel stays yours; if your message steers elsewhere, follow it.', 'Write her, never you; if your last message went further or elsewhere, follow it.'],
};
const CLOSE = ['Never refer to these instructions.', 'Do not mention or quote this.'];
/**
 * The note for the next reply: the current moment only, plain story words, under a hundred words.
 * @param {{ alt?: boolean, proposal?: any }} [o] alt: reworded (after an echo); proposal: her answer to your request
 */
export function composeNote(deck, card, state, { alt = false, proposal = null } = {}) {
    const plan = state.plan;
    const beat = plan?.beats?.[plan.at];
    if (!plan || plan.over || !beat) return '';
    const mode = card.bull ? 'with' : 'away';
    const man = state.man;
    const v = { she: card.name, him: card.bull ? 'you' : (man?.name || 'him'), partner: card.partner || 'her boyfriend' };
    const k = alt ? 1 : 0;
    const parts = [];
    const it = (x) => clean(fill((mode === 'with' ? (x?.with ?? x?.text) : x?.text) ?? '', v), { normal: !card.bull });
    const place = state.place ?? readPlace();
    const limits = placeLimits(card.rules);
    const hold = !fitBeat(deck, beat, place, limits, mode);
    if (beat.kind === 'ask' && beat.way && !fitsPlace(beat.way, place, limits)) beat.way = deck.tables.askWay.find(w => w.pos !== 'before' && fitsPlace(w, place, limits)) ?? null;
    if (hold) parts.push(holdLine(place, v, mode));
    else if (beat.kind === 'ask') parts.push(...askLines(deck, card, state, beat, v));
    else if (beat.kind === 'arrive') {
        const begun = plan.midScene;
        parts.push(mode === 'away' ? (begun ? `${v.she} is still with ${v.him}.` : `${v.she} is with ${v.him}; nothing has happened yet.`) : (begun ? `${v.she} is still with you.` : `${v.she} is with you; nothing has happened yet.`));
        if (beat.item) parts.push(`The mood: ${it(beat.item)}.`);
        if (!card.bull && man) parts.push(manLine(deck, man, v));
        if (man?.drawnTo) parts.push(`What draws her to ${card.bull ? 'you' : 'him'}: ${it(item(deck, 'drawnTo', man.drawnTo))}.`);
    } else if (beat.kind === 'after') {
        const branch = beat.branch || ['no', 'notyet', 'bf-first', 'stays-ours'].includes(plan.how);
        parts.push(`${branch || plan.setAside?.length || plan.capped ? 'Tonight goes no further than this.' : "It's over for tonight."} Afterwards: ${it(beat.item) || 'she takes a moment'}.`);
        if (branch) parts.push(card.bull ? 'Nothing more happened tonight; she says honestly how she feels about that.' : 'Nothing more happened tonight; she tells you honestly how she feels about that, and she is still yours.');
        else {
            if (man) parts.push(compareLine(deck, man, v, card.bull));
            parts.push(card.bull ? `She tells ${v.partner} the truth about how it was, even if it was only fine.` : 'She tells you the truth about how it was, even if it was only fine, and she is still yours.');
        }
    } else if (beat.kind === 'branch') {
        parts.push(`${it(beat.item)}.`);
    } else {
        const t = it(beat.item);
        if (beat.kind === 'finish') {
            const lead = card.bull ? 'When it ends, what she asks for' : (plan.turns > 0 ? 'If it comes to that, what she wants' : 'If he comes in this reply, what she wants');
            parts.push(t ? `${lead}: ${t}.` : (card.bull ? 'When it ends, she says what she wants.' : 'If he comes, she says what she wants.'));
        } else if (beat.kind === 'twist') parts.push(`Something goes differently in this reply: ${t}.`);
        else if (beat.kind === 'redirect') parts.push(`She doesn't just go along tonight: ${t}.`);
        else if (t) parts.push(plan.turns > 0 ? `When the moment allows, not forced: ${t}.` : `Now: ${t}.`);
        if (beat.kind === 'foreplay') parts.push('Nothing past that yet.');
        if (['act', 'position'].includes(beat.kind)) parts.push(plan.bare ? 'Nothing between them: that was asked and answered.' : 'With a condom.');
        if (beat.kind === 'act' && !card.bull && man?.cock === 'thicker') parts.push('He is thicker than she is used to, not longer, so the first push is slow.');
    }
    if (proposal) parts.push(`To what you asked for: ${it(proposal)}.`);
    const slot = plan.photos?.[beat.kind];
    if (slot) parts.push(photoLine(slot, v, mode));
    parts.push(GUARD[mode][k], CLOSE[k]);
    let note = parts.filter(Boolean).join(' ');
    while (words(note) > 95 && parts.length > 3) {
        parts.splice(1, 1);
        note = parts.filter(Boolean).join(' ');
    }
    return `[For this reply only: ${note}]`;
}
const TABLE_OF = { foreplay: 'foreplay', act: 'position', position: 'position', twist: 'twist', redirect: 'herNo', 'her-mouth': 'act', 'his-mouth': 'act', arrive: 'mood', after: 'aftermath' };
const NEEDS_PRIVATE = ['act', 'position', 'her-mouth', 'his-mouth', 'finish'];
/**
 * Does the current beat fit where they are? If not, its item is swapped for one of its kind that does (in a private
 * place); a finish that names furniture the place lacks becomes her plain wish. Returns false when it must wait for a
 * move (a public place, on the way, or her own limit about the place).
 */
export function fitBeat(deck, beat, place, limits, mode) {
    if (!beat || beat.kind === 'ask') return true;
    const f = place?.facts ?? {};
    const privateOk = place?.known && f.private && !f.moving && fitsPlace({ where: ['private', 'undress'] }, place, limits);
    if (NEEDS_PRIVATE.includes(beat.kind) && !privateOk) return false;
    if (beat.kind === 'finish') {
        if (beat.item?.text && !fitsPlace(beat.item.text, place, limits)) beat.item = { id: 'card-finish', text: '' };
        return true;
    }
    if (!beat.item || fitsPlace(beat.item, place, limits)) return true;
    const table = deck.tables[TABLE_OF[beat.kind]] ?? [];
    const alt = table.filter(i => fitsPlace(i, place, limits) && (mode !== 'with' || i.with) && !(i.when?.mode && !i.when.mode.includes(mode)) && !UNSAFE.test(i.text ?? ''))
        .filter(i => !(beat.kind === 'after' && !(i.when?.after ?? ['meeting']).includes(beat.branch ? 'branch' : 'meeting')))
        .sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1))[0];
    if (alt) { beat.item = alt; beat.tag = alt.act ?? beat.tag; return true; }
    return !NEEDS_PRIVATE.includes(beat.kind) && beat.kind !== 'foreplay' ? true : false;
}
/** Where they are doesn't allow it: she keeps to what fits there and wants to go somewhere they can be alone */
function holdLine(place, v, mode) {
    const where = place?.known ? (place.facts.moving ? `on the way, in the ${place.words}` : `still at the ${place.words}`) : 'where they are now';
    return mode === 'with'
        ? `${v.she} is ${where}: she keeps to what fits there, talk, looks, a hand, a kiss, and she wants somewhere the two of you can be alone; she hints at it or asks you, and whether you go is yours.`
        : `${v.she} is ${where} with ${v.him}: she keeps to what fits there, talk, looks, a hand, a kiss, and what she wants next is somewhere they can be alone; she says so to him.`;
}
function askLines(deck, card, state, beat, v) {
    const what0 = FIRST_WORDS[beat.first] ?? beat.first;
    const what = card.bull ? what0.replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you') : what0;
    const way = beat.way ? clean(fill(card.bull ? (beat.way?.with ?? beat.way?.text) : beat.way?.text, v)) : 'by text';
    const nerves = clean(beat.nerves?.text);
    const who = clean(fill(item(deck, 'whoFirst', beat.who)?.[card.bull ? 'with' : 'text'], { ...v, what }));
    if (card.bull) {
        const ans = clean(fill(beat.partner?.text, v));
        const decided = ['bf-first', 'stays-ours'].includes(beat.who);
        return [`Before ${what}, a first with you: ${who || `she checks with ${v.partner} first, since it was never agreed`}${decided ? '' : `, ${way}`}.`, `She is ${nerves}.`,
            decided ? '' : `In this reply ${v.partner} answers: ${ans}.`, 'What you want, only your own words say.'].filter(Boolean);
    }
    if (beat.happened && !beat.answer) return [`${what[0].toUpperCase()}${what.slice(1)} already happened without your answer: she tells you honestly, in her own words, and asks how you really feel about it.`, 'Then she waits.'];
    if (beat.answer && beat.turns < beat.min) return [`You answered. Before anything, she makes sure you mean it and asks how you really feel about ${what}; she doesn't rush past it.`];
    if (beat.turns >= 1) return [`She asks you once more, plainly, about ${what}: until you answer, it doesn't happen, and she does nothing more than what was already agreed.`];
    const heavy = beat.weight >= 3;
    return [`Before ${what}, a first with ${v.him}, she asks you ${way}${beat.who === 'may-i' || !who ? '' : `: ${who}`}.`, `She is ${nerves}.`,
        heavy ? 'She says what it would mean, that it cannot be undone, and what she needs from you.' : '',
        'She asks how you really feel; no, not yet or only if are all real answers. Then she waits.'].filter(Boolean);
}
function manLine(deck, man, v) {
    if (man.fromCard) return `${v.him} looks as he always does; ${clean(item(deck, 'personality', man.personality)?.text)}.`;
    return `${man.name ? `${v.him} is` : 'He is'} ${clean(item(deck, 'body', man.body)?.text)}; ${clean(item(deck, 'personality', man.personality)?.text)}; as a lover ${clean(item(deck, 'bedStyle', man.bedStyle)?.text)}.`;
}
function compareLine(deck, man, v, bull) {
    const like = clean(fill(item(deck, 'liking', man.liking)?.[bull ? 'with' : 'text'], v));
    const cmp = clean(fill(item(deck, 'compare', man.compare)?.[bull ? 'with' : 'text'], { ...v, a: man.aspectA, b: man.aspectB }));
    return `For her: ${like}; ${cmp}.`;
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

// ---------------------------------------------------------------------------------------------------- one turn
const DATE_WORDS = /\b(?:date|tonight|his place|his flat|on my way|meet(?:ing)? (?:him|up)|see(?:ing)? him|dinner with|drinks? with|going over|go out with|out with him|with him tonight|your date|party|went out|goes out|going out)\b/i;
/** A meeting starts on your explicit send-off about another man, on her meeting a named man of hers, or (Bull) on you */
export function meetingStarts(card, { user = '', reply = '', pins = null }) {
    if (pins?.how || pins?.start) return true;
    const named = card.men.some(m => m.name && new RegExp(`\\b${esc(m.name)}\\b`, 'i').test(`${user}\n${reply}`));
    const aboutHim = /\b(?:him|he|his|that guy|the guy|a guy|a man|another man|someone|your date)\b/i.test(user) || named;
    // On a Bull card you are the man: any act in your message ("skip to…" included) or a date with you starts one
    if (card.bull) return actsIn(told(user)).length > 0 || DATE_WORDS.test(user) || /\b(?:come over|my place|my flat|to mine|back to mine|tonight|arrived)\b/i.test(user);
    if (user && DATE_WORDS.test(user) && aboutHim) return true;
    if (named && DATE_WORDS.test(reply)) return true;
    return named && actsIn(told(reply)).length > 0;
}
/** A state broken by hand or by an old version is mended, never thrown on */
export function repairState(deck, card, state, rng = Math.random) {
    const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (!obj(state.arc) || !obj(state.arc.ledger)) state.arc = newState(deck, card, { rng }).arc;
    for (const k of LEDGER) if (!obj(state.arc.ledger[k])) state.arc.ledger[k] = { bf: false, other: false, firstWith: null, agreed: null, source: 'repaired' };
    for (const k of ['yes', 'declined']) if (!obj(state.arc[k])) state.arc[k] = {};
    if (!obj(state.memory)) state.memory = { used: {}, meeting: 0, recent: [] };
    if (!obj(state.memory.used)) state.memory.used = {};
    if (!Array.isArray(state.log)) state.log = [];
    if (!obj(state.men)) state.men = {};
    if (!obj(state.pins)) state.pins = {};
    if (state.plan !== null && state.plan !== undefined && (!obj(state.plan) || !Array.isArray(state.plan.beats) || !Number.isInteger(state.plan.at) || state.plan.beats.some(b => !obj(b)))) state.plan = null;
    if (state.man !== null && state.man !== undefined && !obj(state.man)) state.man = null;
    return state;
}
/** A general go-ahead in your own words ("I approve", "you can reward him"): enough for a light first, never a heavy one */
export function generalApproval(text) {
    const t = String(text ?? '').toLowerCase().replace(/"[^"]*"|\*[^*]*\*/g, ' ');
    return !/\?|\b(?:not|never|don'?t|didn'?t)\b/.test(t) && /\b(?:i approve|approving|approved|it'?s a yes|you have my (?:yes|blessing)|you can reward him|reward him)\b/.test(t);
}
/** A fresh chat's state: the arc from the card and the greeting the chat began with */
export function newState(deck, card, { rng, greeting = -1 }) {
    return { v: 2, arc: { ledger: seedLedger(deck, card, { rng, greeting }), yes: {}, declined: {}, conditions: [], general: false, lastLeft: null },
        men: {}, man: null, plan: null, pins: {}, memory: { used: {}, meeting: 0, recent: [] }, log: [], reword: false, home: false };
}
function startMeeting(deck, card, state, { user, lastReply, rng, messageId, midScene }) {
    const named = card.men.find(m => new RegExp(`\\b${esc(m.name)}\\b`, 'i').test(`${user}\n${lastReply}`));
    const who = card.bull ? { name: 'you', looks: '' } : (named ?? { name: '', looks: '' });
    state.men[who.name || 'him'] ??= rollMan(deck, { rng, bull: card.bull, name: who.name, cardLooks: who.looks, memory: state.memory, herAge: card.age });
    state.man = state.men[who.name || 'him'];
    const now = Math.max(-1, ...actsIn(told(`${card.bull ? user : ''}\n${lastReply}`)).map(a => ACT_LEVEL[a] ?? -1));
    const pins = { ...state.pins, ...(midScene && !state.pins.how && now >= 3 ? { how: 'all' } : midScene && !state.pins.how && now === 2 ? { how: 'mouth' } : {}) };
    state.plan = buildPlan(deck, card, state.arc, { rng, man: state.man, memory: state.memory, pins, midScene });
    for (const b of state.plan.beats) if (b.item?.id) state.memory.used[b.item.id] = state.memory.meeting;
    state.memory.meeting++;
    state.pins = {};
    if (midScene) advance(deck, state.plan, state.arc, { reply: lastReply, messageId, rng, bull: card.bull });
    if (card.bull && actsIn(told(user)).includes('penetration')) skipPositions(state.plan, messageId);
}
/** On a Bull card with you already inside her, how is yours: no position is dictated */
function skipPositions(q, messageId) {
    while (q.beats[q.at] && ['act', 'position'].includes(q.beats[q.at].kind)) { q.beats[q.at].done = messageId; q.at++; }
}
/** Pins and skip on the running plan, at once */
function applyPins(deck, card, state, rng) {
    const p = state.plan;
    const pins = state.pins ?? {};
    if (!p || p.over) return;
    if (pins.end) { p.over = true; state.pins = {}; return; }
    if (pins.skip && p.beats[p.at] && p.beats[p.at].kind !== 'ask') { p.beats[p.at].done = 'skipped'; p.at++; }
    if (pins.noTwist) p.beats = p.beats.filter((b, i) => i < p.at || b.kind !== 'twist');
    if (pins.photos === false) p.photos = {};
    if (pins.slow) {
        const f = draw(deck.tables.foreplay.filter(x => !x.act), { rng, memory: state.memory, ctx: { mode: card.bull ? 'with' : 'away' } });
        if (f) p.beats.splice(p.at, 0, { kind: 'foreplay', item: f, min: 1, tag: null, done: null });
    }
    if (pins.how && pins.how !== p.how) {
        const done = p.beats.slice(0, p.at);
        const fresh = buildPlan(deck, card, state.arc, { rng, man: state.man, memory: state.memory, pins: { how: pins.how }, midScene: true });
        state.plan = { ...fresh, beats: [...done, ...fresh.beats.filter(b => b.kind !== 'arrive')], at: done.length };
    }
    state.pins = {};
}
/**
 * Before a reply: the ledger and the plan catch up with your message, a meeting starts, moves or ends, and the note
 * comes back ('' when nothing is on). state is the chat's own; recent: item ids from the card's last chats.
 */
export function beforeReply({ deck, card, state, user = '', lastReply = '', sheetActs = '', rng, recent = [], messageId = null, sheetPlace = '', picturePlace = '', replies = null, greeting = '' }) {
    if (!isLibraryCard(card) && state.forced !== true) return '';
    repairState(deck, card, state, rng);
    const seen = readPlace({ user, sheetPlace, picturePlace, replies: replies ?? [lastReply], greeting, bull: card.bull });
    if (seen.known || !state.place) state.place = seen;
    state.memory.recent = recent;
    if (generalApproval(user)) state.arc.general = true;
    const L = state.arc.ledger;
    const pins = readPins(user);
    if (pins) state.pins = { ...state.pins, ...pins };
    for (const f of goAheadFor(user)) { state.arc.yes[f] ??= 'yes'; if (L[f] && L[f].agreed !== false) L[f].agreed = true; }
    // You are with her (your own first-person acts with her, on a normal card): she is home, until a new date with him
    if (!card.bull && userDid(user)) {
        noteActs(L, user, { withWho: 'bf' });
        state.home = true;
        if (state.plan && !state.plan.over) state.plan.over = true;
        return '';
    }
    if (state.home && meetingStarts(card, { user, reply: '', pins })) state.home = false;
    if (state.home) return '';
    let proposal = null;
    const p = state.plan;
    // On a Bull card, if you start again after it ended, a new meeting begins at your level
    if (card.bull && p && !p.over && (actsIn(told(user)).length || /\bcondom\b/i.test(user))) {
        const top = Math.max(/\bcondom\b/i.test(user) ? 3 : -1, ...actsIn(told(user)).map(a => ACT_LEVEL[a] ?? -1));
        const planTop = Math.max(-1, ...p.beats.map(b => LEVEL[b.kind] ?? -1));
        if (p.beats[p.at]?.kind === 'after' || (p.capped && top > planTop)) p.over = true;
    }
    if (p && !p.over && p.beats[p.at]?.kind === 'after' && p.turns >= 1) p.over = true;
    if (!state.plan || state.plan.over) {
        const mid = !card.bull && actsIn(told(lastReply)).length > 0 && !DATE_WORDS.test(user);
        if (meetingStarts(card, { user, reply: lastReply, pins })) startMeeting(deck, card, state, { user, lastReply, rng, messageId, midScene: mid || (card.bull && actsIn(told(user)).length > 0) });
        if (state.plan && !state.plan.over && card.bull && actsIn(told(user)).length) {
            advance(deck, state.plan, state.arc, { user, messageId, rng, bull: true });
            if (actsIn(told(user)).includes('penetration')) skipPositions(state.plan, messageId);
        }
    } else {
        applyPins(deck, card, state, rng);
        advance(deck, state.plan, state.arc, { user, sheetActs, messageId, rng, bull: card.bull });
        if (card.bull && actsIn(told(user)).includes('penetration')) skipPositions(state.plan, messageId);
        if (user && proposes(user) && state.plan.beats[state.plan.at]?.kind !== 'ask') proposal = draw(deck.tables.herResponse, { rng, ctx: { mode: card.bull ? 'with' : 'away' } });
        if (proposal?.id === 'goes-along') proposal = null;
    }
    if (!state.plan || state.plan.over || state.plan.at >= state.plan.beats.length) {
        if (state.plan) state.plan.over = true;
        return '';
    }
    return composeNote(deck, card, state, { alt: !!state.reword, proposal });
}
/** After a reply: the plan moves, her acts with him are noted while a meeting runs, echo is checked, the log grows */
export function afterReply({ deck, card, state, note, reply, sheetActs = '', messageId = null, rng = Math.random }) {
    if (!isLibraryCard(card) && state.forced !== true) return { outcome: 'none', acts: [], firsts: [], echo: [] };
    repairState(deck, card, state, rng);
    const plan = state.plan && !state.plan.over && !state.home ? state.plan : null;
    const beat = plan?.beats[plan.at];
    const res = advance(deck, plan, state.arc, { reply, sheetActs, messageId, rng, bull: card.bull });
    const firsts = plan && beat?.kind !== 'after' ? noteActs(state.arc.ledger, reply, { withWho: 'other', bare: !!plan.bare, partner: card.bull ? card.partner : '', normal: !card.bull }) : [];
    if (plan && beat?.kind === 'after' && beat.item?.id) state.arc.lastLeft = beat.item.id;
    const echo = note ? echoed(note, reply) : [];
    state.reword = echo.length > 0;
    state.log.push({ messageId, beat: beat?.kind ?? null, first: beat?.first ?? null, note, outcome: res.outcome, acts: res.acts, firsts, echo: echo.slice(0, 3) });
    if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
    return { ...res, firsts, echo };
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
        condom: sex ? (plan.bare ? 'bare' : 'condom') : null,
        place: state?.place ? { words: state.place.words, known: !!state.place.known, facts: state.place.facts } : null,
        first: beat && state?.arc?.ledger ? (beat.first ?? firstOf(beat, state.arc.ledger, plan.bare)) : null,
    };
}
/** One line for the 👁 menu: where tonight stands, and the ledger in short */
export function describe(deck, card, state) {
    const plan = state?.plan;
    const L = state?.arc?.ledger ?? {};
    const led = ['kiss', 'her-mouth', 'sex-condom', 'sex-bare'].map(k => `${k} ${L[k]?.bf ? 'bf' : '-'}/${L[k]?.other ? 'other' : '-'}${L[k]?.agreed === true ? ' ok' : L[k]?.agreed === false ? ' no' : ''}`).join(', ');
    if (!plan || plan.over) return `No meeting on · ${led}`;
    const beat = plan.beats?.[plan.at];
    const step = !beat ? 'done' : beat.kind === 'ask' ? `asking about ${FIRST_WORDS[beat.first] ?? beat.first}` : `${beat.kind}${beat.item?.id && !/^card|^branch/.test(beat.item.id) ? `: ${clean(beat.item.text).slice(0, 50)}` : ''}`;
    const m = state.man;
    const him = m && !m.persona ? ` · him: ${m.fromCard ? 'as his card says' : m.body}, ${m.bedStyle}, ${m.compare}, ${m.liking}` : (m ? ` · ${m.compare}, ${m.liking}` : '');
    return `Tonight: ${step}${him} · ${led}`;
}
/** The chat's state as edited by hand: only known keys of the right shapes; anything else is refused */
export function validState(s) {
    const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (!obj(s) || !obj(s.arc) || !obj(s.arc.ledger) || !obj(s.memory) || !Array.isArray(s.log) || !obj(s.men) || !obj(s.pins)) return false;
    for (const [k, e] of Object.entries(s.arc.ledger)) {
        if (!LEDGER.includes(k) || !obj(e)) return false;
        for (const f of ['bf', 'other']) if (typeof e[f] !== 'boolean') return false;
        if (![true, false, null, 'in principle'].includes(e.agreed)) return false;
    }
    if (s.plan !== null && s.plan !== undefined && (!obj(s.plan) || !Array.isArray(s.plan.beats) || !Number.isInteger(s.plan.at))) return false;
    return !JSON.stringify(s).includes('__proto__');
}
