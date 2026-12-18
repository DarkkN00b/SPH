// Phone Photos: Story. Pure logic, no SillyTavern: it runs in node for the tests.
// Two layers. The couple's arc: what she has done with her boyfriend and with other men (the ledger), what the
// couple has agreed, and the firsts still ahead, each asked for in a real conversation and answered only by you (a
// normal card) or by her boyfriend's rolled answer (a "-Bull" card). Under it, each meeting is planned in code (real
// randomness, memory, cooldowns) from the card's own pools and the shared deck (story-deck.json), and before each
// reply the chat model gets one short note with the current moment only. Your own message always wins.
// A normal card: she is away with the other man and writes to you at home; you are never in the room or on a call.
// A "-Bull" card: you are the other man; nothing of yours (acts, words, feelings, body) is planned, only hers.

/**
 * What a picture can read (README, "Story"): the other man's rolled body, the photo due now, condom or bare, a first.
 * @typedef {{ man: { name: string, body: string, cock: string, fromCard: boolean, persona: boolean } | null,
 *   photoDue: { kind: 'selfie' | 'photo' | 'frame', when: string, what: string } | null,
 *   condom: 'condom' | 'bare' | null, first: string | null }} StoryPictureHint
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

/** Nothing on her neck or throat, ever */
export const UNSAFE = /\b(?:neck|throat|chok\w*|strangl\w*|breath ?play)\b/i;
const POOL_LABELS = {
    howFar: /how far/i, pictures: /pictures/i, feel: /how she feels/i,
};
/**
 * What the engine reads from a card: her name, the kind of card, her Rules, her pools (how far a meeting goes, her
 * finishes, her pictures, how she feels after), the men in her lorebook and her boyfriend there, her Desires.
 * @param {any} card A character (SillyTavern's object or the card JSON); avatar: its file name
 */
export function readCard(card, avatar = '') {
    const d = card?.data ?? card ?? {};
    const name = String(d.name ?? card?.name ?? 'She');
    const entries = d.character_book?.entries ?? [];
    const pools = {};
    let rules = '';
    let progression = '';
    for (const e of entries) {
        const c = String(e.comment ?? e.name ?? '');
        const text = String(e.content ?? '');
        if (/\bThe Rules\b/i.test(c)) rules = text;
        if (/\bProgression\b/i.test(c)) progression = text;
        if (/\bFinish Roll\b/i.test(c)) pools.finish = (topGroups(text)[0]?.opts ?? []).filter(o => !UNSAFE.test(o));
        if (!/\b(?:Meeting|After) Roll\b/i.test(c)) continue;
        for (const g of topGroups(text)) {
            const key = Object.keys(POOL_LABELS).find(k => POOL_LABELS[k].test(g.label) && !pools[k]);
            if (key) pools[key] = g.opts.filter(o => !UNSAFE.test(o));
        }
    }
    const partnerRx = /\{\{char\}\}'s (?:boyfriend|husband|fianc\w*|partner)\b|her (?:boyfriend|husband|fianc\w*) of\b/i;
    const men = [];
    let partner = '';
    for (const e of entries) {
        const text = String(e.content ?? '');
        if (!/\bLooks?:/.test(text) || (text.match(/\b(?:he|his|him)\b/gi) ?? []).length < 2) continue;
        const who = String(e.comment ?? (e.keys ?? [])[0] ?? '').replace(/[^\p{L}' -]/gu, '').trim();
        if (!who) continue;
        if (partnerRx.test(text)) { partner ||= who; continue; }
        men.push({ name: who, looks: ((text.match(/Looks?:([^\]]*?)(?:\.\s|;\s|$)/) ?? [])[1] ?? '').trim() });
    }
    const desires = (String(d.description ?? '').match(/Desires?:([^\n]*)/) ?? [])[1] ?? '';
    const bull = /-Bull(?:\.png)?$/i.test(String(avatar || card?.avatar || ''));
    return { name, bull, rules: rules.trim(), progression, pools, men, partner, desires: desires.trim(), description: String(d.description ?? '') };
}

// ---------------------------------------------------------------------------------------------------- drawing
/**
 * A weighted draw from a deck table. Left out: items that don't fit the moment (when), were used too recently
 * (cooldown, in meetings of this chat) or are unsafe; items used in the card's recent chats weigh a quarter.
 * @param {any[]} items @param {{ rng: () => number, ctx?: any, memory?: any, boost?: Record<string, number> }} o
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

/** What a text tells as done: questions, asking lines and wishes left out ("can I put my mouth on him? still yes?", "I want you inside me" do nothing) */
export function told(text) {
    return String(text ?? '').split(/\n+/)
        .filter(line => !(/\?/.test(line) && /\b(?:can i|may i|could i|still yes|is it (?:okay|ok|still)|i want(?: to)?|asking)\b/i.test(line)))
        .join('\n').split(/(?<=[.!?…])\s+/)
        .filter(x => !/\?\s*["'”*)\]]*\s*$/.test(x) && !/\b(?:i want(?:ed)?|i'?d (?:love|like)|i wish|wants? (?:you|him|it)|wanted (?:you|him|it)|would|maybe|if we|imagine|thinking about|dream(?:ed|t)? (?:of|about))\b/i.test(x)).join('\n');
}

// ---------------------------------------------------------------------------------------------------- the ledger
/** Everything that can be a first; acts in the text that count as each */
export const LEDGER = ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom', 'sex-bare', 'finish-inside', 'anal', 'toy', 'overnight', 'photos', 'second-man'];
const LEDGER_RX = {
    'anal': /\banal\b|\bin (?:her|my) ass\b/i,
    'toy': /\b(?:vibrator|dildo|toy|wand|plug)\b/i,
    'overnight': /\b(?:stayed the night|slept over|woke up (?:in|at|next to) (?:his|him)|the whole night at his)\b/i,
    'second-man': /\b(?:two men at once|both men (?:at once|together)|a threesome with (?:two men|another man))\b/i,
};
export const BARE_RX = /\bbare\b|no condom|without (?:a )?condom|condom off|nothing between|clean test|raw\b/i;
const INSIDE_RX = /\b(?:came|cum|comes|finish(?:ed|es)?) (?:deep )?inside (?:her|me)\b|\bcreampie|\bfilled (?:her|me)\b/i;
/**
 * Her history: for each first, done with her boyfriend or not, done with another man or not, with whom first, and
 * whether the couple has agreed it for the other man (true, false, or null: never talked about). From the card where
 * it says (her Rules, the chosen greeting's place in the story), else rolled once with the deck's weights.
 * @param {number} greeting which greeting the chat began with (library cards: 0-2 before her first time, 3 its night, 4+ after)
 */
export function seedLedger(deck, card, { rng, greeting = -1 }) {
    const L = {};
    const r = String(card.rules ?? '');
    const condomsAlways = /condom/i.test(r) && /every time|always|for now|no exceptions|first\b/i.test(r) && !/\bbare\b(?! is)/i.test(r.replace(/no bare/gi, ''));
    const bareOk = /\b(?:bare|no condom|without (?:a )?condom)\b/i.test(r) && !condomsAlways;
    for (const k of LEDGER) {
        const p = deck.ledgerSeed?.bf?.[k] ?? 0;
        const bf = k === 'second-man' ? false : rng() < p;
        L[k] = { bf, other: false, firstWith: bf ? 'bf' : null, agreed: null, source: 'rolled' };
    }
    if (!L['sex-bare'].bf) L['finish-inside'].bf = false;
    const otherDone = greeting >= 4 ? ['kiss', 'hands', 'her-mouth', 'sex-condom'] : greeting >= 2 ? ['kiss'] : [];
    for (const k of otherDone) Object.assign(L[k], { other: true, firstWith: L[k].firstWith ?? 'other', source: 'card' });
    for (const k of ['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom']) L[k].agreed = 'in principle';
    if (condomsAlways) { L['sex-bare'].agreed = false; L['finish-inside'].agreed = false; L['sex-bare'].source = 'card'; }
    if (bareOk) { L['sex-bare'].agreed = true; L['sex-bare'].source = 'card'; }
    if (/no sleepovers?|home every night|comes? home every|never stays? the night/i.test(r)) Object.assign(L.overnight, { agreed: false, source: 'card' });
    if (/photo|picture|selfie/i.test(r)) Object.assign(L.photos, { agreed: true, source: 'card' });
    return L;
}
/** The ledger item an act in the text stands for (bare when the words or the plan say so) */
export function ledgerItemOf(act, textOrBare) {
    if (act === 'kiss') return 'kiss';
    if (act === 'hands') return 'hands';
    if (act === 'oral_she') return 'her-mouth';
    if (act === 'oral_him') return 'his-mouth';
    if (act === 'penetration') return (textOrBare === true || BARE_RX.test(String(textOrBare ?? ''))) ? 'sex-bare' : 'sex-condom';
    return null;
}
/**
 * The ledger after something was written. acts with the other man come from the story (her replies on a normal card;
 * both sides on a Bull card, where you are him); acts with her boyfriend only from your own message on a normal card.
 * Agreement never comes from here: only from your answer (normal) or her boyfriend's rolled answer (Bull).
 */
export function noteActs(L, text, { withWho, bare = false }) {
    const changed = [];
    const t = told(text);
    const sentences = t.split(/(?<=[.!?…])\s+|\n+/);
    // bare only where one sentence tells both the sex and that nothing was between them
    const bareSaid = sentences.some(x => ACT_RX.penetration.test(x) && BARE_RX.test(x));
    const items = new Set(actsIn(t).map(a => ledgerItemOf(a, bare || bareSaid)).filter(Boolean));
    if (INSIDE_RX.test(t) && (bare || bareSaid)) items.add('finish-inside');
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
 * How big a step a first is, from the ledger: 4 the first time with another man at all, 3 something she has never
 * done with anyone (bare and him finishing inside are always at least 3), 2 a first with another man of something
 * the couple already does, 1 a small step. 0: not a first.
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
/** The first a beat would cross (null: none) */
export function firstOf(beat, L, bare) {
    const tags = [beat.tag, beat.item?.act].filter(Boolean);
    const cand = [];
    if (['foreplay', 'her-mouth', 'his-mouth', 'act', 'position', 'redirect'].includes(beat.kind)) cand.push('kiss');
    for (const a of tags) cand.push(ledgerItemOf(a, bare));
    if (beat.kind === 'finish' && bare && INSIDE_RX.test(beat.item?.text ?? '')) cand.push('finish-inside');
    return cand.filter(Boolean).find(k => weightOf(L, k) > 0 && L[k].agreed !== true) ?? null;
}

// ---------------------------------------------------------------------------------------------------- the other man
/**
 * Four independent pieces, set once per man per chat: who he is, what she is drawn to, how he compares with her
 * boyfriend for her (per aspect), and how much she likes him. The fit comes from the first two. On a Bull card he
 * is you: your body is your persona's and nothing of yours is rolled, only her side.
 */
export function rollMan(deck, { rng, bull = false, name = '', cardLooks = '', memory = {} }) {
    const ctx = { mode: bull ? 'with' : 'away' };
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
/** Weight factors his traits give the scene's draws (a patient man with a clever mouth makes his mouth on her likelier) */
export function manBoost(deck, man) {
    const boost = {};
    for (const k of ['body', 'cock', 'personality', 'bedStyle', 'stamina', 'skill', 'flaw', 'drawnTo']) {
        for (const [tag, f] of Object.entries(item(deck, k, man?.[k])?.boost ?? {})) boost[tag] = (boost[tag] ?? 1) * f;
    }
    return boost;
}

// ---------------------------------------------------------------------------------------------------- the plan
/** How far tonight goes, read from her own option's words */
export function howFarOf(option) {
    const o = String(option).toLowerCase();
    if (/all the way|more than one round|further than she planned|inside her/.test(o)) return 'all';
    if (/goes down on her|his mouth on her|his mouth tonight/.test(o)) return 'his-mouth';
    if (/her mouth|hands or|only hands|hands only/.test(o) && !/kissing and hands/.test(o)) return 'mouth';
    if (/kiss|a drink|wanting more|works for the rest/.test(o)) return 'kiss';
    return 'all';
}
/**
 * A meeting: beats from how far it goes and the man, then an asking beat before each first it would cross (as many
 * as the meeting's pace allows; a meeting may bring no new first) and her own no now and then. Bare only when the
 * ledger has it agreed, or behind an asking beat about exactly that.
 */
export function buildPlan(deck, card, arc, { rng, man, memory = {}, pins = {} }) {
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
    // Bare: agreed already, or her finish wants it and an asking beat about exactly that comes first
    const finishes = card.pools.finish ?? [];
    let fin = pick(finishes.filter(o => how === 'all' || !/inside her/i.test(o)), rng);
    const wantsBare = how === 'all' && fin && BARE_RX.test(fin);
    const bare = !!(wantsBare && (L['sex-bare'].agreed === true || L['sex-bare'].other));
    if (wantsBare && !bare && L['sex-bare'].agreed !== false && rng() < 0.6) beats.push({ kind: 'bare', item: { id: 'bare', text: '' }, min: 1, tag: null });
    else if (wantsBare && !bare) fin = pick(finishes.filter(o => !BARE_RX.test(o) && !/inside her/i.test(o)), rng);
    if (how === 'all') {
        beats.push({ kind: 'act', item: dr('position'), min: 1, tag: 'penetration' });
        const more = man?.stamina === 'rounds' ? 2 : Math.floor(rng() * 2);
        for (let i = 0; i < more; i++) beats.push({ kind: 'position', item: dr('position'), min: 1, tag: 'penetration' });
    }
    if (how !== 'kiss' && !pins.noTwist && rng() < (deck.twistChance ?? 0.3)) {
        const tw = dr('twist');
        if (tw) beats.splice(2 + Math.floor(rng() * Math.max(1, beats.length - 2)), 0, { kind: 'twist', item: tw, min: 1 });
    }
    if (rng() < (deck.herNoChance ?? 0.15) && beats.length > 2) {
        beats.splice(2 + Math.floor(rng() * Math.max(1, beats.length - 2)), 0, { kind: 'redirect', item: dr('herNo'), min: 1 });
    }
    if (how !== 'kiss') beats.push({ kind: 'finish', item: { id: 'card-finish', text: fin ? resolveNested(fin, rng) : '' }, min: 1, tag: 'finish' });
    beats.push({ kind: 'after', item: dr('aftermath'), min: 1 });
    for (const b of beats) b.done = null;
    const pictures = pins.photos === false ? '' : resolveNested(pick(card.pools.pictures, rng) ?? '', rng);
    const plan = { how, howText: howOpt ? resolveNested(howOpt, rng) : '', beats, at: 0, turns: 0, bare, firsts: [], pictures, photos: photoSlots(pictures) };
    return insertAsks(deck, plan, arc, { rng, bull: card.bull, memory });
}
/**
 * An asking beat before each first (pace: how many new firsts this meeting may bring); the plan is cut at a first it
 * may not reach yet. Who gets a never-done first is a decision of its own, rolled and then asked, never assumed.
 */
export function insertAsks(deck, plan, arc, { rng, bull, memory = {} }) {
    const L = arc.ledger;
    const pace = draw(deck.tables.pace, { rng, memory })?.n ?? 1;
    const out = [];
    let asks = 0;
    const seen = new Set();
    for (const b of plan.beats) {
        let f = b.kind === 'after' ? null : (b.kind === 'bare' ? 'sex-bare' : firstOf(b, L, plan.bare));
        if (f && (seen.has(f) || arc.yes?.[f])) f = null;
        if (f) {
            seen.add(f);
            if (asks >= pace) {
                // No new first tonight: a foreplay moment that crosses one is swapped for one that doesn't
                const alt = b.kind === 'foreplay' ? draw(deck.tables.foreplay.filter(x => !x.act || weightOf(L, ledgerItemOf(x.act)) === 0), { rng, memory, ctx: { mode: bull ? 'with' : 'away' } }) : null;
                if (alt) { out.push({ ...b, item: alt, tag: alt.act ?? null }); seen.delete(f); continue; }
                plan.capped = f;
                break;
            }
            asks++;
            const w = weightOf(L, f);
            const who = L[f].bf ? 'may-i' : draw(deck.tables.whoFirst, { rng, memory, ctx: { mode: bull ? 'with' : 'away' } })?.id ?? 'may-i';
            const early = f === 'kiss' && asks === 1;
            const ways = early ? deck.tables.askWay : deck.tables.askWay.filter(x => x.pos !== 'before');
            const way = draw(ways, { rng, ctx: { mode: bull ? 'with' : 'away' } });
            const at = way?.pos === 'before' && early ? 0 : out.length;
            out.splice(at, 0, { kind: 'ask', first: f, weight: w, who, min: !bull && w >= 3 ? 2 : 1, done: null, answer: null, turns: 0,
                way, nerves: draw(deck.tables.nerves, { rng, ctx: { weight: w } }),
                partner: bull ? draw(deck.tables.partnerAnswer, { rng, ctx: { weight: w >= 3 ? 'heavy' : 'light' } }) : null });
            if (at === 0) out[0].before = true;
            plan.firsts.push(f);
        }
        if (b.kind !== 'bare') out.push(b);
    }
    if (plan.capped) {
        out.push(plan.beats[plan.beats.length - 1]);
        plan.how = 'capped';
    }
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

// ---------------------------------------------------------------------------------------------------- reading the text
export const ACT_RX = {
    kiss: /\bkiss(?:es|ed|ing)?\b|\bmak(?:e|es|ing) out\b/i,
    undress: /\b(?:unzip|unbutton|undress|unhook)\w*|\b(?:naked|topless)\b/i,
    hands: /\bfinger(?:s|ed|ing)? (?:her|me|inside)|\bhandjob|\bstrok(?:e|es|ed|ing) (?:him|his|your|you)\b|\b(?:rub|rubs|rubbed) (?:her|my) clit/i,
    oral_she: /\bblow ?job|\bsuck(?:s|ed|ing)? (?:him|his|your|you|cock|dick)\b|\b(?:her|my) (?:mouth|lips) (?:on|around) (?:him|his|your|you|cock)|\bgo(?:es|ing)? down on (?:him|you)\b|\bwent down on (?:him|you)\b/i,
    oral_him: /\beat(?:s|ing)? (?:her|me) out|\bate (?:her|me) out|\b(?:his|your) (?:mouth|tongue) (?:on|between|against) (?:her|my) (?:pussy|clit|thighs)|\bgo(?:es|ing)? down on (?:her|me)\b|\bwent down on (?:her|me)\b|\blick(?:s|ed|ing)? (?:her|my) (?:pussy|clit)/i,
    penetration: /\b(?:cock|dick|he|you|him|i)\b(?![^.!?\n]{0,40}\bagainst\b)[^.!?\n]{0,40}\b(?:inside|into) (?:her|me)\b|\bfuck(?:s|ed|ing)? (?:her|me)\b|\b(?:rid(?:e|es|ing)|rode) (?:him|you|his cock|your cock)\b|\bthrust(?:s|ing)? (?:into|inside|deep)|\bslid(?:e|es|ing)? (?:in|inside|into) (?:her|me)\b|\bpenetrat\w*|\bbottom(?:s|ed)? out/i,
    finish: /\b(?:he|you|i|she) (?:came|comes|cum)\b(?! (?:back|over|out|into|in the|up|home|down|around|to|across|from|through|off|after|at|of|with|by|here|for))|\borgasm|\bclimax|\bfull condom|\bcum (?:on|in|over|inside|across)/i,
};
const ORDER = ['kiss', 'undress', 'hands', 'oral_she', 'oral_him', 'penetration', 'finish'];
export function actsIn(t) {
    const s = String(t ?? '').replace(/\[(?:📷|🎬)[^\]]*\]/g, ' ');
    return ORDER.filter(k => ACT_RX[k].test(s));
}
/** A bracket note or OOC line from the user that pins tonight: (tonight: just a kiss), [only her mouth], OOC: slow */
export function readPins(userText) {
    const notes = [...String(userText ?? '').matchAll(/\(([^)]{2,200})\)|\[([^\]📷🎬]{2,200})\]|\bOOC:\s*([^\n]{2,400})/gi)].map(m => (m[1] ?? m[2] ?? m[3]).toLowerCase());
    if (!notes.length) return null;
    const n = notes.join(' ');
    const pins = {};
    if (/just (?:a )?kiss|only (?:a )?kiss|no sex|kissing only/.test(n)) pins.how = 'kiss';
    else if (/only (?:her )?mouth|just (?:a )?blow ?job|only oral|just oral/.test(n)) pins.how = 'mouth';
    else if (/his mouth|he goes down|eats? her out/.test(n)) pins.how = 'his-mouth';
    else if (/all the way|full sex|go all/.test(n)) pins.how = 'all';
    if (/\bslow|take (?:it|her|your) time|long foreplay|lots of foreplay/.test(n)) pins.slow = true;
    if (/no twist|nothing goes wrong|smooth/.test(n)) pins.noTwist = true;
    if (/\bskip\b|skip ahead|next part/.test(n)) pins.skip = true;
    if (/no (?:photos|pictures|pics)/.test(n)) pins.photos = false;
    return Object.keys(pins).length ? pins : null;
}
/** Your answer to her asking, from your own message only (a reply the model wrote never counts) */
export function readAnswer(userText) {
    const t = ` ${String(userText ?? '').toLowerCase().replace(/\*[^*]*\*/g, ' ')} `;
    if (/\b(?:not yet|not tonight|not now|let me think|give me (?:a|some) (?:day|time|minute)|another (?:time|night)|next time|i need (?:time|to think)|i'?m not ready)\b/.test(t)) return 'notyet';
    if (/\b(?:with me first|me first|i want to be (?:the )?first|choose me|i'?ll be first)\b/.test(t)) return 'bf-first';
    if (/(?:^|[^a-z'])(?:no|nope|please don'?t|i'?d rather you didn'?t|not okay|i don'?t want (?:you|that|this))\b/.test(t) && !/\bno (?:problem|worries|doubt)\b/.test(t)) return 'no';
    if (/\b(?:only if|as long as|on one condition|but (?:use|keep|wear)|if you (?:use|keep|wear))\b/.test(t)) return 'only-if';
    if (/\b(?:yes|yeah|yep|yup|go ahead|go for it|do it|of course|sure|okay|ok|it'?s a yes|have fun|i want you to|you can do it|yes you can|you may|absolutely|with him)\b/.test(t)) return 'yes';
    return null;
}
/** You ask her for something (normal: a request by text; Bull: a move or a wish): she may not just go along */
export function proposes(userText) {
    return /\b(?:can you|could you|will you|would you|i want you to|let'?s|why don'?t you|you should|do it|send me|get on|turn around|on your knees|suck|ride|bend over)\b/i.test(String(userText ?? ''));
}

/**
 * Moves the plan to what has been written. An asking beat moves only on your own answer (normal card; the rolled
 * answer of her boyfriend on a Bull card), never on a reply. Otherwise: beats whose act shows are done; a later act
 * done skips the beats before it (logged); an act the plan doesn't have makes the plan follow the text.
 * @returns {{ outcome: string, acts: string[] }}
 */
export function advance(deck, plan, arc, { reply = '', user = '', sheetActs = '', messageId = null, rng = Math.random, bull = false }) {
    if (!plan || plan.over) return { outcome: 'none', acts: [] };
    const fromUser = user ? actsIn(user) : [];
    const acts = [...new Set([...fromUser, ...actsIn(sheetActs), ...actsIn(told(reply))])];
    const LEVEL = { arrive: 0, foreplay: 1, redirect: 1, twist: 1, 'her-mouth': 2, 'his-mouth': 2, act: 3, position: 3, finish: 4 };
    const reached = Math.max(-1, ...acts.map(a => ({ kiss: 1, undress: 1, hands: 1, oral_she: 2, oral_him: 2, penetration: 3, finish: 4 })[a] ?? -1));
    const FIRST_ACT = { kiss: 'kiss', hands: 'hands', 'her-mouth': 'oral_she', 'his-mouth': 'oral_him', 'sex-condom': 'penetration', 'sex-bare': 'penetration' };
    let outcome = 'stayed';
    // An asking beat the story went past: if its first happened without an answer, that is logged; if the story went
    // elsewhere, the chance has passed (the first stays ahead for another time). Either way the plan follows the text.
    for (let beat = plan.beats[plan.at]; beat?.kind === 'ask' && !beat.answer; beat = plan.beats[plan.at]) {
        // only once she has asked, in a reply: a yes from before doesn't cover a first
        if (user && !bull && beat.turns >= 1) {
            const a = readAnswer(user);
            if (a) { beat.answer = a; break; }
        }
        const crossing = plan.beats.slice(plan.at + 1).find(b => b.kind !== 'ask');
        const happened = FIRST_ACT[beat.first] && acts.includes(FIRST_ACT[beat.first]) && !(bull && fromUser.includes(FIRST_ACT[beat.first]) === false && false);
        if (bull && reply && !happened) { beat.answer = beat.partner?.answer ?? 'yes'; break; }
        if (happened) {
            // It happened without your answer: logged; the asking beat stays until you answer, and she owns it
            beat.happened = true;
            if (reply) beat.turns++;
            return { outcome: 'contradicted', acts };
        }
        if (crossing && LEVEL[crossing.kind] !== undefined && reached > LEVEL[crossing.kind]) {
            beat.done = messageId;
            beat.answer = 'passed';
            plan.at++;
            continue;
        }
        if (reply) beat.turns++;
        // Asked and asked again with no answer from you: without a yes it doesn't happen tonight
        if (reply && beat.turns >= 3 && !bull) {
            beat.answer = 'notyet';
            branchOn(deck, plan, arc, beat, 'notyet', rng, bull);
            beat.done = messageId;
            plan.at++;
            return { outcome: 'no answer: not tonight', acts };
        }
        return { outcome: 'waiting', acts };
    }
    const beat = plan.beats[plan.at];
    if (beat?.kind === 'ask') {
        const fixed = ['bf-first', 'stays-ours'].includes(beat.who) ? beat.who : null;
        if (fixed || ['no', 'notyet', 'bf-first'].includes(beat.answer)) {
            branchOn(deck, plan, arc, beat, fixed ?? beat.answer, rng, bull);
            beat.done = messageId;
            plan.at++;
            return { outcome: 'branch', acts };
        }
        if (reply) beat.turns++;
        if (beat.turns < beat.min) return { outcome: 'settling', acts };
        arc.yes[beat.first] = beat.answer;
        if (beat.first === 'sex-bare') plan.bare = true;
        beat.done = messageId;
        plan.at++;
        plan.turns = 0;
        return { outcome: 'answered', acts };
    }
    const ask = plan.beats.findIndex((b, i) => i >= plan.at && b.kind === 'ask');
    const limit = ask < 0 ? plan.beats.length : ask;
    let last = -1;
    plan.beats.forEach((b, i) => {
        if (i < plan.at || i >= limit) return;
        if (LEVEL[b.kind] !== undefined && LEVEL[b.kind] < reached) last = i;
    });
    const firstTag = plan.beats.findIndex((b, i) => i >= plan.at && i < limit && b.tag && acts.includes(b.tag));
    last = Math.max(last, firstTag);
    if (last >= plan.at) {
        for (let i = plan.at; i <= last; i++) plan.beats[i].done ??= messageId;
        if (outcome !== 'contradicted') outcome = last > plan.at ? (fromUser.length ? 'user' : 'skipped') : 'done';
        plan.at = last + 1;
        plan.turns = 0;
        // the next asking beat may be passed by the same text
        if (plan.beats[plan.at]?.kind === 'ask' && (reply || sheetActs)) {
            const again = advance(deck, plan, arc, { reply, sheetActs, messageId, rng, bull });
            if (again.outcome === 'contradicted') outcome = 'contradicted';
        }
    } else if (beat && !beat.tag && reply && plan.turns + 1 >= beat.min) {
        beat.done = messageId;
        plan.at++;
        plan.turns = 0;
        if (outcome !== 'contradicted') outcome = 'done';
    } else if (reply) {
        plan.turns++;
        if (beat && plan.turns >= beat.min + 1) { beat.done = messageId; plan.at++; plan.turns = 0; }
    }
    return { outcome, acts };
}
/** A no, a not-yet, "with me first" or "it stays ours": the rest of tonight is its own branch, never a punishment */
function branchOn(deck, plan, arc, ask, answer, rng, bull) {
    const at = plan.beats.indexOf(ask);
    if (!['kiss', 'hands', 'her-mouth', 'his-mouth', 'sex-condom'].includes(ask.first)) {
        // Bare, inside, a toy, the night: tonight goes on with what was agreed (a condom, home after)
        const b0 = draw(deck.tables.answerBranch, { rng, ctx: { answer: answer === 'no' ? 'no' : 'notyet', mode: bull ? 'with' : 'away' } });
        plan.beats.splice(at + 1, 0, { kind: 'branch', item: b0, min: 1, done: null });
        for (const b of plan.beats) if (b.kind === 'finish' && (BARE_RX.test(b.item?.text ?? '') || INSIDE_RX.test(b.item?.text ?? ''))) b.item = { id: 'card-finish', text: '' };
        plan.bare = false;
        arc.declined[ask.first] = (arc.declined[ask.first] ?? 0) + 1;
        if (['stays-ours', 'bf-first'].includes(answer)) arc.ledger[ask.first].agreed = false;
        return;
    }
    const kind = { notyet: 'notyet', no: 'no', 'bf-first': 'bf-first', 'stays-ours': 'stays-ours' }[answer] ?? 'no';
    const b = draw(deck.tables.answerBranch, { rng, ctx: { answer: kind, mode: bull ? 'with' : 'away' } });
    const keep = plan.beats.slice(at + 1).filter(x => !x.tag && ['arrive', 'twist'].includes(x.kind));
    plan.beats.splice(at + 1, plan.beats.length, ...keep, { kind: 'branch', item: b, min: 1, done: null },
        { kind: 'after', item: draw(deck.tables.aftermath, { rng, ctx: { after: 'branch' } }) ?? { id: 'branch-after', text: '' }, min: 1, done: null });
    arc.declined[ask.first] = (arc.declined[ask.first] ?? 0) + 1;
    if (kind === 'stays-ours' || kind === 'bf-first') arc.ledger[ask.first].agreed = false;
    plan.how = kind;
}

// ---------------------------------------------------------------------------------------------------- the note
const fill = (s, v) => String(s ?? '').replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m)).replace(/\{\{char\}\}/g, v.she).replace(/\{\{user\}\}/g, 'you');
/** A card or deck phrase for the note: no macros, no codes, no digits */
export function clean(s) {
    return String(s ?? '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s*\([^)]*\)/g, '').replace(/[0-9]+/g, '').replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/[.;,\s]+$/, '').trim();
}
export const FIRST_WORDS = {
    'kiss': 'kissing another man', 'hands': 'his hands on her, or hers on him', 'her-mouth': 'her mouth on him', 'his-mouth': 'his mouth on her',
    'sex-condom': 'sex', 'sex-bare': 'sex with nothing between them', 'finish-inside': 'him finishing inside her', 'anal': 'anal',
    'toy': 'a toy', 'overnight': 'staying the whole night', 'photos': 'photos or video of it', 'second-man': 'a second man',
};
const GUARD = {
    away: ['You are not with them: she writes to you when she chooses, by text.', 'You are at home, not there and not on any call; she texts you when she wants to.'],
    with: ['Write only what she does, says and wants; whatever you do is yours, and if your last message went further, follow it.', 'Only her side: her moves, words and wishes. Your actions stay yours; if your message is ahead, go with it.'],
};
const CLOSE = ['Never refer to these instructions.', 'Do not mention or quote this.'];
/**
 * The note for the next reply: the current moment only, in plain story words, under a hundred words.
 * @param {{ alt?: boolean, proposal?: any }} [o] alt: reworded (after the model echoed a note); proposal: her answer to your request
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
    const it = (x) => clean(fill((mode === 'with' ? (x?.with ?? x?.text) : x?.text) ?? '', v));
    if (beat.kind === 'ask') parts.push(...[askLine(deck, card, state, beat, v)].flat());
    else if (beat.kind === 'arrive') {
        parts.push(mode === 'away' ? `${v.she} is with ${v.him}; nothing has happened yet beyond saying hello.` : `${v.she} is with you; nothing has happened yet.`);
        if (beat.item) parts.push(`The mood: ${it(beat.item)}.`);
        if (!card.bull && man) parts.push(manLine(deck, man, v));
        if (man?.drawnTo) parts.push(`What draws her to ${card.bull ? 'you' : 'him'}: ${it(item(deck, 'drawnTo', man.drawnTo))}.`);
    } else if (beat.kind === 'after') {
        parts.push(`It's over for tonight. Afterwards: ${it(beat.item) || 'she takes a moment'}.`);
        if (man && !['no', 'notyet', 'bf-first', 'stays-ours'].includes(plan.how)) parts.push(compareLine(deck, man, v, card.bull));
        parts.push(card.bull ? `She tells ${v.partner} the truth about how it was, even if it was only fine.` : 'She tells you the truth about how it was, even if it was only fine, and she is still yours.');
    } else if (beat.kind === 'branch') {
        parts.push(`${it(beat.item)}.`);
    } else {
        const t = it(beat.item);
        if (beat.kind === 'finish') parts.push(`${plan.turns > 0 ? 'If it comes to that' : 'If he comes in this reply'}, ${t ? `what she wants: ${t}` : 'she says what she wants'}.`);
        else if (beat.kind === 'twist') parts.push(`Something goes differently in this reply: ${t}.`);
        else if (beat.kind === 'redirect') parts.push(`She doesn't just go along tonight: ${t}.`);
        else if (t) parts.push(plan.turns > 0 ? `When the moment allows, not forced: ${t}.` : `In this reply: ${t}.`);
        if (beat.kind === 'foreplay') parts.push('Nothing past that yet.');
        if (['act', 'position'].includes(beat.kind)) parts.push(plan.bare ? 'Nothing between them: that was asked and answered.' : 'With a condom.');
        if (beat.kind === 'act' && man?.cock === 'thicker') parts.push('He is thicker than she is used to, not longer, so the first push is slow.');
    }
    if (proposal) parts.push(`To what you asked for: ${it(proposal)}.`);
    const slot = plan.photos?.[beat.kind];
    if (slot) parts.push(photoLine(slot, v, mode));
    parts.push(beat.kind === 'ask' ? (mode === 'away' ? 'You are not with them.' : 'Only her side: what you do stays yours.') : GUARD[mode][k], CLOSE[k]);
    let note = parts.filter(Boolean).join(' ');
    while (words(note) > 95 && parts.length > 3) {
        parts.splice(parts.length > 4 ? 1 : 0, 1);
        note = parts.filter(Boolean).join(' ');
    }
    return `[For this reply only: ${note}]`;
}
function askLine(deck, card, state, beat, v) {
    const what0 = FIRST_WORDS[beat.first] ?? beat.first;
    const what = card.bull ? what0.replace(/\bhis\b/g, 'your').replace(/\bhim\b/g, 'you') : what0;
    const way = clean(fill(card.bull ? (beat.way?.with ?? beat.way?.text) : beat.way?.text, v));
    const nerves = clean(beat.nerves?.text);
    const who = clean(fill(item(deck, 'whoFirst', beat.who)?.[card.bull ? 'with' : 'text'], { ...v, what }));
    if (card.bull) {
        const ans = clean(fill(beat.partner?.text, v));
        const decided = ['bf-first', 'stays-ours'].includes(beat.who);
        return `Before ${what}, a first with you: ${who || `she checks with ${v.partner} first, since it was never agreed`}${decided ? '' : `, ${way}`}. She is ${nerves}.${decided ? '' : ` His answer: ${ans}.`} What you want, only your own words say.`;
    }
    const heavy = beat.weight >= 3;
    const waited = beat.turns > 0 && !beat.answer;
    if (beat.answer && beat.turns < beat.min) return `You answered. Before anything, she makes sure you mean it and asks how you really feel about ${what}; she doesn't rush past it.`;
    if (beat.happened && !beat.answer) return [`${what[0].toUpperCase()}${what.slice(1)} already happened without your answer: she tells you honestly, in her own words, and asks how you really feel about it.`, 'Then she waits.'];
    if (waited) return [`She still has no answer from you about ${what}; silence, a joke or a change of subject is not a yes. Until you answer it stays as it is; she waits, or asks again in her own words.`];
    return [`Before ${what}, a first with ${v.him}, she asks you ${way}${beat.who === 'may-i' || !who ? '' : `: ${who}`}.`,
        `She is ${nerves}.`, heavy ? 'She says what it would mean, that it cannot be undone, and what she needs from you.' : '',
        'She asks how you really feel; no, not yet or only if are all real answers. Then she waits.'].filter(Boolean);
}
function manLine(deck, man, v) {
    if (man.fromCard) return `${v.him} looks as he always does; ${clean(item(deck, 'personality', man.personality)?.text)}.`;
    return `${man.name ? `${v.him} is` : 'He is'} ${clean(item(deck, 'body', man.body)?.text)}; ${clean(item(deck, 'personality', man.personality)?.text)}; in bed ${clean(item(deck, 'bedStyle', man.bedStyle)?.text)}.`;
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
/** A meeting has started: a man of hers named with meeting words, intimacy in the text, or a pin */
export function meetingStarts(card, { user = '', reply = '', pins = null }) {
    if (pins?.how) return true;
    const t = `${user}\n${reply}`;
    // On a Bull card intimacy in the text means you are with her now; on a normal card only a date with him starts one
    if (card.bull && actsIn(told(t)).length) return true;
    if (!card.bull && actsIn(told(reply)).length) return true;
    const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const named = card.men.some(m => m.name && new RegExp(`\\b${esc(m.name)}\\b`, 'i').test(t));
    const words = /\b(?:date|tonight|his place|his flat|my place|your place|on my way|meet(?:ing)?|dinner|drinks?|come over|coming over|party|go(?:ing)? out|have fun)\b/i;
    // your send-off starts one; so does her saying she is meeting a man of hers
    return (user && words.test(user)) || ((named || card.bull) && words.test(t));
}
/** Your message tells what you did (first person, no OOC, no skip): only then do its acts count in the ledger */
export function userDid(text) {
    const t = String(text ?? '');
    return !!t && /(?:^|[\s*])I\b/.test(t) && !/\bOOC\b|\bskip\b|^\s*[([]/i.test(t);
}
/** A fresh chat's state: the arc from the card and the greeting the chat began with */
export function newState(deck, card, { rng, greeting = -1 }) {
    return { v: 1, arc: { ledger: seedLedger(deck, card, { rng, greeting }), yes: {}, declined: {}, lastLeft: null }, men: {}, man: null, plan: null, pins: {}, memory: { used: {}, meeting: 0, recent: [] }, log: [], reword: false };
}
/**
 * Before a reply: the ledger and the plan catch up with your message, a meeting starts, moves or ends, and the note
 * comes back ('' when nothing is on). state is the chat's own; recent: item ids from the card's last chats.
 */
export function beforeReply({ deck, card, state, user = '', lastReply = '', sheetActs = '', rng, recent = [], messageId = null }) {
    state.memory.recent = recent;
    const L = state.arc.ledger;
    // What you wrote you did with her counts (on a normal card you are her boyfriend; on a Bull card, the other man)
    if (userDid(user)) noteActs(L, user, { withWho: card.bull ? 'other' : 'bf' });
    const pins = readPins(user);
    if (pins) state.pins = { ...state.pins, ...pins };
    if (state.plan && !state.plan.over && state.plan.beats[state.plan.at]?.kind === 'after' && state.plan.turns >= 1) state.plan.over = true;
    let proposal = null;
    // You are with her (your own acts with her, on a normal card): she is home, until a new date with him begins
    if (!card.bull && userDid(user) && actsIn(user).length > 0) state.home = true;
    else if (state.home && meetingStarts(card, { user, reply: '', pins })) state.home = false;
    if (state.home) {
        // You are with her: on a normal card that means she is home, so any meeting with him is over
        if (state.plan && !state.plan.over) state.plan.over = true;
        return '';
    }
    if ((!state.plan || state.plan.over) && meetingStarts(card, { user, reply: lastReply, pins })) {
        const named = card.men.find(m => new RegExp(`\\b${m.name}\\b`, 'i').test(`${user}\n${lastReply}`));
        // a man of hers named in the text keeps his card; anyone else is a new man, rolled whole
        const who = card.bull ? { name: 'you', looks: '' } : (named ?? { name: '', looks: '' });
        state.men[who.name || 'him'] ??= rollMan(deck, { rng, bull: card.bull, name: who.name, cardLooks: who.looks, memory: state.memory });
        state.man = state.men[who.name || 'him'];
        state.plan = buildPlan(deck, card, state.arc, { rng, man: state.man, memory: state.memory, pins: state.pins });
        for (const b of state.plan.beats) if (b.item?.id) state.memory.used[b.item.id] = state.memory.meeting;
        state.memory.meeting++;
        state.pins = {};
        advance(deck, state.plan, state.arc, { user, messageId, rng, bull: card.bull });
    } else if (state.plan && !state.plan.over) {
        if (state.pins.skip && state.plan.beats[state.plan.at]?.kind !== 'ask') { state.plan.beats[state.plan.at].done = messageId; state.plan.at++; }
        delete state.pins.skip;
        if (user || sheetActs) advance(deck, state.plan, state.arc, { user, sheetActs, messageId, rng, bull: card.bull });
        if (user && proposes(user) && state.plan.beats[state.plan.at]?.kind !== 'ask') proposal = draw(deck.tables.herResponse, { rng, ctx: { mode: card.bull ? 'with' : 'away' } });
        if (proposal?.id === 'goes-along') proposal = null;
    }
    if (!state.plan || state.plan.over || state.plan.at >= state.plan.beats.length) {
        if (state.plan) state.plan.over = true;
        return '';
    }
    return composeNote(deck, card, state, { alt: !!state.reword, proposal });
}
/** After a reply: the ledger notes what she did with him, the plan moves, echo is checked, the log grows (capped) */
export function afterReply({ deck, card, state, note, reply, sheetActs = '', messageId = null, rng = Math.random }) {
    const plan = state.plan && !state.plan.over ? state.plan : null;
    const beat = plan?.beats[plan.at];
    const res = advance(deck, plan, state.arc, { reply, sheetActs, messageId, rng, bull: card.bull });
    // Her acts with the other man, from the story; never an agreement, and nothing of yours on a normal card
    const firsts = !state.home && beat?.kind !== 'after' ? noteActs(state.arc.ledger, reply, { withWho: 'other', bare: !!plan?.bare }) : [];
    if (plan && beat?.kind === 'after' && beat.item?.id) state.arc.lastLeft = beat.item.id;
    const echo = note ? echoed(note, reply) : [];
    state.reword = echo.length > 0;
    state.log.push({ messageId, beat: beat?.kind ?? null, first: beat?.first ?? null, note, outcome: res.outcome, acts: res.acts, firsts, echo: echo.slice(0, 3) });
    if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
    return { ...res, firsts, echo };
}
/** Her Rules from her card, added during a meeting (they reach the model in no turn otherwise) */
export function rulesBlock(card, userName = 'you') {
    return card.rules ? card.rules.replace(/\{\{char\}\}/g, card.name).replace(/\{\{user\}\}/g, userName) : '';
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
        first: beat ? (beat.first ?? firstOf(beat, state.arc.ledger, plan.bare)) : null,
    };
}
/** One line for the 👁 menu: where tonight stands, and the ledger in short */
export function describe(deck, card, state) {
    const plan = state?.plan;
    const L = state?.arc?.ledger ?? {};
    const led = ['kiss', 'her-mouth', 'sex-condom', 'sex-bare'].map(k => `${k} ${L[k]?.bf ? 'bf' : '-'}/${L[k]?.other ? 'other' : '-'}${L[k]?.agreed === true ? ' ok' : L[k]?.agreed === false ? ' no' : ''}`).join(', ');
    if (!plan || plan.over) return `No meeting on · ${led}`;
    const beat = plan.beats[plan.at];
    const step = !beat ? 'done' : beat.kind === 'ask' ? `asking about ${FIRST_WORDS[beat.first]}` : `${beat.kind}${beat.item?.id && !/^card|^branch/.test(beat.item.id) ? `: ${clean(beat.item.text).slice(0, 50)}` : ''}`;
    const m = state.man;
    const him = m && !m.persona ? ` · him: ${m.fromCard ? 'as his card says' : m.body}, ${m.bedStyle}, ${m.compare}, ${m.liking}` : (m ? ` · ${m.compare}, ${m.liking}` : '');
    return `Tonight: ${step}${him} · ${led}`;
}
