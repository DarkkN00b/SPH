// Pure helpers for Phone Photos. No SillyTavern or DOM access here, so they can be tested in Node.

export const KINDS = ['photo', 'selfie', 'screenshot', 'frame'];

/**
 * A photo marker as characters write it: [📷 Photo: description], [📷 Selfie: …], [📷 Screenshot: …], or [🎬 Frame: …] for a still
 * from a video a camera that was set down recorded (a tripod, an action camera, a phone leaning on something).
 * In rendered HTML the description may contain tags such as <q> or <em>, which [^\]] still allows.
 * Use only through matchAll/replace, which handle the global flag's lastIndex.
 */
const STRICT_MARKER = String.raw`\[\s*(?:📷|📸|🎬|🎥|📹)️?\s*(photo|selfie|mirror selfie|screenshot|frame)\s*:\s*([^\]]+?)\s*\]`;
/**
 * A frame written like a text's time stamp, its description after it to the end of the line, as chat models
 * mix the two: **[🎬 Frame 11:55]** Filmed from the doorway… (groups 3 and 4). In rendered HTML the line ends at
 * a <br> or the paragraph's end, and inline tags (<em>) may sit in the description.
 */
const LOOSE_FRAME = String.raw`\*{0,2}\[\s*(?:🎬|🎥|📹)️?\s*(frame)(?:\s+\d{1,2}[:.]\d{2})?\s*\]\*{0,2}\s*([^\n\[]+?)\s*(?=\n|$)`;
const LOOSE_FRAME_HTML = String.raw`(?:<(?:strong|b)>)?\[\s*(?:🎬|🎥|📹)️?\s*(frame)(?:\s+\d{1,2}[:.]\d{2})?\s*\](?:<\/(?:strong|b)>)?\s*((?:[^\n\[<]|<(?!\/?(?:br|p|div)\b)[^>]*>)+?)\s*(?=<\/?(?:br|p|div)\b|\n|$)`;
/** A frame with no brackets at all, a line of its own: 🎬 **Frame:** The corner angle… (groups 5 and 6) */
const BARE_FRAME = String.raw`(?:🎬|🎥|📹)️?\s*\*{0,2}\s*(frame)\s*(?:\*{0,2}\s*:|:\s*\*{0,2})\s*\*{0,2}\s*([^\n\[]+?)\s*(?=\n|$)`;
const BARE_FRAME_HTML = String.raw`(?:🎬|🎥|📹)️?\s*(?:<(?:strong|b)>)?\s*(frame)\s*(?:<\/(?:strong|b)>\s*:|:\s*<\/(?:strong|b)>|:)\s*((?:[^\n\[<]|<(?!\/?(?:br|p|div)\b)[^>]*>)+?)\s*(?=<\/?(?:br|p|div)\b|\n|$)`;
const MARKER = new RegExp(`${STRICT_MARKER}|${LOOSE_FRAME}|${BARE_FRAME}`, 'giu');
const MARKER_HTML = new RegExp(`${STRICT_MARKER}|${LOOSE_FRAME_HTML}|${BARE_FRAME_HTML}`, 'giu');
/** A marker match's kind and description, whichever form it took */
const markerParts = (/** @type {RegExpMatchArray | string[]} */ match) => {
    const kind = String(match[1] ?? match[3] ?? match[5]).toLowerCase();
    // A mirror selfie is a selfie that says so
    return kind === 'mirror selfie' ? { kind: 'selfie', text: `in the mirror: ${String(match[2] ?? '')}` } : { kind, text: String(match[2] ?? match[4] ?? match[6] ?? '') };
};

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };

/**
 * Decodes the HTML entities that message rendering produces.
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
    return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
        if (entity[0] === '#') {
            const isHex = entity[1] === 'x' || entity[1] === 'X';
            const codePoint = parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
            return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
        }
        return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    });
}

/**
 * @param {string} text
 * @returns {string}
 */
export function escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
    return String(text).replace(/[&<>"']/g, c => map[c]);
}

/**
 * Reduces a description to a form that is the same in the raw message and in its rendered HTML,
 * where Markdown and quote styling have added tags and removed asterisks.
 * @param {string} description
 * @returns {string}
 */
export function normalizeDescription(description) {
    return decodeEntities(String(description))
        .replace(/<[^>]*>/g, '')
        .replace(/[*_`~"“”„«»「」『』＂'‘’]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

/**
 * @param {string} kind
 * @param {string} description
 * @returns {string} Key a picture is stored under
 */
export function makeKey(kind, description) {
    return `${kind}:${normalizeDescription(description)}`;
}

/**
 * @typedef {{ index: number, kind: string, description: string, key: string }} Marker
 */

/**
 * Finds the photo markers in a raw message.
 * @param {string} text Raw message text
 * @returns {Marker[]}
 */
export function parseMarkers(text) {
    return [...String(text ?? '').matchAll(MARKER)].map((match, index) => {
        const { kind, text: found } = markerParts(match);
        const description = found.trim();
        return { index, kind, description, key: makeKey(kind, description) };
    });
}

/** Time stamps texting-style messages put before each text, such as **[Elena 22:31]** */
const TIME_STAMP = /\*{0,2}\[[^\]\n]{0,40}\d{1,2}:\d{2}[^\]\n]{0,10}\]\*{0,2}/g;

/**
 * Splits a message where a photo is sent. A picture shows that moment, so what the message says after it
 * (she gets changed, they move on, another photo) must not reach its prompt.
 * @param {string} text Raw message text
 * @param {string} markerKey The photo's key (see makeKey)
 * @returns {{ before: string, after: string }} before: up to and with the marker; after: the rest, '' when
 *   nothing but time stamps, emoji or punctuation follows
 */
export function splitAtMarker(text, markerKey) {
    const source = String(text ?? '');
    for (const match of source.matchAll(MARKER)) {
        const parts = markerParts(match);
        if (makeKey(parts.kind, parts.text.trim()) !== markerKey) {
            continue;
        }
        const end = match.index + match[0].length;
        const rest = source.slice(end);
        const words = rest.replace(TIME_STAMP, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        return { before: source.slice(0, end), after: words ? rest.trim() : '' };
    }
    return { before: source, after: '' };
}

/**
 * The words texted right after a photo, which often say why it was sent ("Like it? 😏"): up to their next
 * text (its time stamp) or photo, without narration, since what they do next (*she peels the dress off*)
 * isn't in the photo.
 * @param {string} after The message after the photo (see splitAtMarker)
 * @param {number} max
 * @returns {string} '' when no words follow
 */
export function textSentWith(after, max) {
    let source = String(after ?? '');
    const next = source.search(new RegExp(MARKER.source, 'iu'));
    if (next >= 0) {
        source = source.slice(0, next);
    }
    // A time stamp right after the photo starts the text sent with it; the next one starts another
    source = source.replace(new RegExp(`^(?:\\s*${TIME_STAMP.source})+`), '');
    const stamp = source.search(new RegExp(TIME_STAMP.source));
    if (stamp >= 0) {
        source = source.slice(0, stamp);
    }
    const text = source.replace(/(?<![*\w])\*(?!\*)[^*\n]+\*(?!\*)/g, ' ').replace(/\s+/g, ' ').trim();
    return /[\p{L}\p{N}]/u.test(text) ? clip(text, max) : '';
}

/**
 * Replaces each photo marker in rendered message HTML with what render returns.
 * @param {string} html Rendered message HTML
 * @param {(marker: Marker, original: string) => string} render
 * @returns {string}
 */
export function replaceMarkersInHtml(html, render) {
    let index = 0;
    return String(html).replace(MARKER_HTML, (original, kindText, descriptionHtml, looseKind, looseHtml, bareKind, bareHtml) => {
        let kind = String(kindText ?? looseKind ?? bareKind).toLowerCase();
        descriptionHtml = descriptionHtml ?? looseHtml ?? bareHtml;
        if (kind === 'mirror selfie') {
            kind = 'selfie';
            descriptionHtml = `in the mirror: ${descriptionHtml}`;
        }
        const description = decodeEntities(descriptionHtml.replace(/<[^>]*>/g, '')).trim();
        return render({ index: index++, kind, description, key: makeKey(kind, description) }, original);
    });
}

/**
 * Whether the text names the character as a whole word (so "Elena's" counts, "Elenas" does not).
 * @param {string} text
 * @param {string} name
 * @returns {boolean}
 */
export function mentionsName(text, name) {
    const trimmed = String(name ?? '').trim();
    if (!trimmed) {
        return false;
    }
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(String(text));
}

/**
 * A part of someone that puts them in the picture when a text names it as theirs: a hand or arm (Daniel's
 * hand), their face (Daniel's smile), or the rest of their body (Daniel's neck)
 */
const OWN_BODY = /^\s+(?:[\p{L}-]+\s+){0,2}?(?:(hands?|fingers?|arms?|grip|palms?|wrists?|fists?|knuckles|view|pov|POV|perspective|point of view)|(face|smile|grin|mouth|lips|beard|eyes|gaze|head|hair|cheeks?|jaw|chin|forehead|ears?|nose|temple)|(?:neck|chest|shoulders?|back|lap|body|form|silhouette|shadow|hips?|thighs?|legs?|cock|dick|penis|knees?|skin|torso|abs|waist))(?![\p{L}\p{N}])/iu;

/**
 * How a text names someone: as themself (Daniel kisses her, Daniel's smile), by a part of their body below
 * the face (Daniel's neck), by their hand or arm only (Daniel's big hand; Daniel's view, whose hands hold the
 * camera), or only as the owner of something that isn't them (John's imagination, Daniel's shirt). The
 * plainest way counts.
 * @param {string} text
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {'' | 'self' | 'body' | 'hand' | 'owner'} '' when it doesn't name them at all
 */
export function howNamed(text, names) {
    // The longest name first, so "Elena Novak's" isn't read as "Elena" followed by more
    const alternatives = names.map(name => String(name ?? '').trim()).filter(Boolean)
        .sort((a, b) => b.length - a.length)
        .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!alternatives.length) {
        return '';
    }
    const order = ['', 'owner', 'hand', 'body', 'self'];
    let found = '';
    const source = String(text ?? '');
    for (const match of source.matchAll(new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])(['’]s(?![\\p{L}\\p{N}]))?`, 'giu'))) {
        if (!match[1]) {
            return 'self';
        }
        const part = source.slice(match.index + match[0].length).match(OWN_BODY);
        const how = !part ? 'owner' : part[1] ? 'hand' : part[2] ? 'self' : 'body';
        if (order.indexOf(how) > order.indexOf(found)) {
            found = how;
        }
    }
    return /** @type {'' | 'self' | 'body' | 'hand' | 'owner'} */ (found);
}

/**
 * Whether a text names someone only as the owner of something that isn't part of them (John's imagination,
 * Daniel's shirt), never as themself: then they aren't in the picture, as when it's sent to them.
 * @param {string} text
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {boolean} false when it doesn't name them at all
 */
export function namedOnlyAsOwner(text, names) {
    return howNamed(text, names) === 'owner';
}

export const FREQUENCIES = ['off', 'sometimes', 'often'];

/**
 * How each model family wants its prompt: tags, tags plus a sentence, or plain sentences,
 * and the quality tags it was trained with. ratings: its tag for each rating (see RATINGS);
 * ratingNegatives: what goes into the negative prompt at a rating, to keep a tamer picture tame.
 */
export const STYLE_PRESETS = Object.freeze({
    illustrious: {
        label: 'Illustrious',
        format: 'tags',
        quality: 'masterpiece, best quality, amazing quality, very aesthetic, absurdres',
        negative: 'worst quality, low quality, bad quality, lowres, blurry, ugly, bad anatomy, bad hands, missing fingers, extra fingers, watermark, signature, jpeg artifacts, text, sketch, artist name, username',
        ratings: { general: 'general', sensitive: 'sensitive', questionable: 'nsfw', explicit: 'nsfw, explicit' },
        ratingNegatives: { general: 'nsfw, explicit', sensitive: 'explicit' },
    },
    noob: {
        label: 'NoobAI',
        format: 'tags',
        quality: 'masterpiece, best quality, newest, absurdres, highres',
        negative: 'worst quality, low quality, old, early, lowres, bad anatomy, bad hands, extra fingers, signature, username, logo, watermark, text',
        ratings: { general: 'general', sensitive: 'sensitive', questionable: 'nsfw', explicit: 'nsfw, explicit' },
        ratingNegatives: { general: 'nsfw, explicit', sensitive: 'explicit' },
    },
    pony: {
        label: 'Pony',
        format: 'tags',
        quality: 'score_9, score_8_up, score_7_up',
        negative: 'score_6, score_5, score_4, worst quality, low quality, bad anatomy, bad hands, watermark, text',
        ratings: { general: 'rating_safe', sensitive: 'rating_questionable', questionable: 'rating_questionable', explicit: 'rating_explicit' },
        ratingNegatives: { general: 'rating_explicit, rating_questionable', sensitive: 'rating_explicit' },
    },
    anima: {
        label: 'Anima',
        format: 'hybrid',
        quality: 'masterpiece, best quality',
        negative: 'worst quality, low quality, blurry, jpeg artifacts, bad anatomy, bad hands, watermark, text',
        ratings: { general: 'safe', sensitive: 'sensitive', questionable: 'nsfw', explicit: 'nsfw, explicit' },
        ratingNegatives: { general: 'nsfw, explicit', sensitive: 'explicit' },
    },
    krea: {
        label: 'Krea (natural language)',
        format: 'natural',
        quality: '',
        negative: '',
    },
});

/** Model types the user can pick, in STYLE_PRESETS order */
export const PROMPT_STYLES = Object.keys(STYLE_PRESETS);

/**
 * The model type for a picture: the character's own, else the one set for all pictures.
 * @param {string} characterStyle
 * @param {string} defaultStyle
 * @returns {string}
 */
export function chooseStyle(characterStyle, defaultStyle) {
    if (characterStyle && STYLE_PRESETS[characterStyle]) {
        return characterStyle;
    }
    return STYLE_PRESETS[defaultStyle] ? defaultStyle : 'illustrious';
}

/** Added to every picture's negative prompt, whatever the card or scene says */
export const SAFETY_NEGATIVE = 'child, loli, shota, aged down';

/**
 * A prompt and negative that agree, put together once at the end: a step that negated a tag never took it out of the
 * prompt (prone bone's "doggystyle", her front's "from behind"), and nothing compared the two.
 * - what a rule or guard keeps out, and the safety terms, leave the prompt;
 * - what the prompt asks for leaves the model type's own negative;
 * - each negative tag goes in once, the model type's first, then the rules', then the safety terms.
 * The closing sentence is left as it is, but for a stray comma after its full stop.
 * @param {string} prompt
 * @param {{ style?: string[], rules?: string[], safety?: string[] }} parts negatives, each a list of comma-separated texts
 * @returns {{ prompt: string, negative: string }}
 */
export function reconcileNegative(prompt, { style = [], rules = [], safety = [] } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    const each = (/** @type {string[]} */ list) => list.flatMap(item => splitTags(item));
    // A tag that says what isn't there draws it ("not looking at viewer"): what it names goes to the negative instead.
    // Danbooru's own "no bra", "no humans" stay: the models know them
    const negated = tags.map(tag => tag.match(/^(?:not|without|never)\s+(.+)$/i)?.[1]).filter(Boolean);
    const strong = new Set([...each(rules), ...each(safety)].map(tag => tag.toLowerCase()));
    const kept = tags.filter(tag => !strong.has(tag.toLowerCase()) && !/^(?:not|without|never)\s+/i.test(tag));
    rules = [...rules, ...negated];
    const shown = new Set(kept.map(tag => tag.toLowerCase()));
    const seen = new Set();
    const negative = [...each(style).filter(tag => !shown.has(tag.toLowerCase())), ...each(rules), ...each(safety)].filter((tag) => {
        const key = tag.toLowerCase();
        return !seen.has(key) && seen.add(key);
    });
    return { prompt: [...kept, ...rest].join(', ').replace(/\.\s*,\s+(?=\p{Lu})/gu, '. '), negative: negative.join(', ') };
}

/**
 * A negative without what the prompt asks for, once the LoRAs have added their trigger words: each guard was made
 * before the LoRA was chosen (Cum Trail's "cum string" against the guard kept for cum without one). The safety
 * terms always stay.
 * @param {string} negative
 * @param {string} prompt
 * @returns {string}
 */
export function withoutAskedFor(negative, prompt) {
    const asked = new Set(splitTags(prompt).map(tag => tag.toLowerCase()));
    const safety = new Set(splitTags(SAFETY_NEGATIVE));
    return splitTags(negative).filter(tag => safety.has(tag.toLowerCase()) || !asked.has(tag.toLowerCase())).join(', ');
}

/**
 * Splits a tag prompt into tags.
 * @param {string} text
 * @returns {string[]}
 */
function splitTags(text) {
    return String(text ?? '').split(',').map(tag => tag.trim()).filter(Boolean);
}

/**
 * Whether a piece of a prompt is (part of) its closing sentence, not a tag: long, capitalised or ending in a full stop.
 * @param {string} tag
 * @returns {boolean}
 */
function isSentence(tag) {
    return tag.split(/\s+/).length > 6 || /\.\s*$/.test(tag) || (/^\p{Lu}[\p{Ll}\s]/u.test(tag) && /\s/.test(tag));
}

/**
 * Tags only, lower-cased: a capital is how a prompt's closing sentence is told from its tags, and "Brown hair" or
 * "Black lace bra" (a typed look, the writer's outfit) took everything after it for the sentence. A long piece stays.
 * @param {string} text
 * @returns {string}
 */
export function lowerTags(text) {
    return splitTags(text).map(tag => (tag.split(/\s+/).length > 6 || /\.\s*$/.test(tag) ? tag : tag.toLowerCase())).join(', ');
}

/**
 * Where a prompt's closing sentence starts, or -1: at its first long piece, or at the name it opens with. Split at its
 * commas, "Jade, a pink-haired woman, lies on her back…" starts with two short pieces, and the place's tags went in
 * between them and the rest.
 * @param {string[]} tags
 * @returns {number}
 */
function sentenceStart(tags) {
    const first = tags.findIndex(isSentence);
    if (first > 0 && !/^\p{Lu}/u.test(tags[first])) {
        for (let i = first - 1; i >= Math.max(0, first - 3); i--) {
            if (/^\p{Lu}[\p{Ll}'’-]+$/u.test(tags[i])) {
                return i;
            }
        }
    }
    return first;
}

/**
 * Tags without those a test picks out, leaving a closing sentence be: a tag joined to the sentence by a full
 * stop ("holding phone. A woman waves") goes alone, and the sentence stays.
 * @param {string[]} tags
 * @param {(tag: string) => boolean} drop
 * @returns {string[]}
 */
function dropTags(tags, drop) {
    return tags.flatMap((tag) => {
        const joined = tag.match(/^([^.]+?)\.\s+(\p{Lu}.*)$/su);
        if (joined && joined[1].trim().split(/\s+/).length <= 7) {
            return drop(joined[1].trim()) ? [joined[2]] : [tag];
        }
        return drop(tag) ? [] : [tag];
    });
}

/**
 * Starts a tag prompt with the required tags, in their order, followed by the prompt's other tags.
 * @param {string} prompt Comma-separated tags (a closing sentence is fine)
 * @param {string[]} required
 * @returns {string}
 */
export function ensureTags(prompt, required) {
    const seen = new Set();
    const result = [];
    for (const tag of [...required.map(x => String(x).trim()), ...splitTags(prompt)]) {
        const key = tag.toLowerCase();
        if (tag && !seen.has(key)) {
            seen.add(key);
            result.push(tag);
        }
    }
    return result.join(', ');
}

/** How much a picture shows, tamest first: Danbooru's ratings, which tag models were trained with */
export const RATINGS = ['general', 'sensitive', 'questionable', 'explicit'];

/** Words after nude or naked that make it a colour or a piece of clothing (nude heels, naked apron) */
const NOT_NUDE = 'heels|lipstick|lips|colou?r|makeup|stockings|pantyhose|tights|shoes|pumps|sandals|bra|panties|top|dress|tone|pink|beige|shirt|apron|towel|sweater|jacket|coat|cardigan|ribbon|bodysuit|filter|nails?|polish|leotard|swimsuit|bikini|lingerie|slip|gown|eye|sheet';

/** Signs of each rating in a tag, checked strongest first; the hybrid format's closing sentence is read the same way */
const RATING_SIGNS = [
    ['explicit', [
        new RegExp(`\\b(?:nude|naked)\\b(?!\\s+(?:${NOT_NUDE})\\b)`, 'i'),
        /\b(?:pussy|vulva|vagina|clitoris|labia|penis|cock|testicles|scrotum|erection|pubic hair|anus)\b/i,
        /\b(?:sex|vaginal|anal|oral|fellatio|blowjob|deepthroat|irrumatio|cunnilingus|anilingus|handjob|footjob|paizuri|titfuck|masturbation|fingering|tribadism|creampie|bukkake|squirting|missionary|doggystyle|cowgirl position|mating press|full nelson|spitroast)\b/i,
        /\b(?:cum|cumdrip|cumming|ejaculation|semen|precum)\b/i,
    ]],
    ['questionable', [
        /\b(?:nipples?|areolae?)\b/i,
        /\b(?:topless(?! male)|bottomless|no panties|bare breasts|breasts out|exposed breasts|nipple slip|naked apron|bulge|groping|breast grab|ass grab|undressing|partially undressed|panties aside|panty pull|clothing aside|bra pull|bra lift|breast sucking|sex toy|vibrator|dildo)\b/i,
    ]],
    ['sensitive', [
        /\b(?:underwear|lingerie|bra|panties|thong|g-string|bikini|swimsuit|leotard|cleavage|underboob|sideboob|see-through|wet clothes|towel|naked shirt|naked sheet|negligee|babydoll|garter belt|garter straps|pantyshot|upskirt|downblouse|ass|butt crack|spread legs|straddling|seductive|sexy|sultry|suggestive|dress pulled up|skirt lift|strap slip|hickey|kiss mark|bath|bathing|shower|bathtub|onsen|bondage|shibari|latex)\b/i,
    ]],
];

/** Nipples under clothes count as sensitive, not questionable */
const COVERED_NIPPLES = /\bcovered nipples?\b|\bnipples? (?:through|under|visible through)\b|\bpasties\b/i;

/** A tag that is itself a rating: the writer's own, or one left in an edited prompt */
const RATING_TAG = /^(?:general|sensitive|questionable|explicit|nsfw|sfw|safe|r-?18|rating[\s:_-]*(?:general|safe|sensitive|questionable|explicit|g|s|q|e))$/i;

/**
 * Reads a rating word: a rating's name, a model's rating tag, or a common synonym.
 * @param {string} word
 * @returns {number} Index in RATINGS, or -1 when it isn't one
 */
export function readRating(word) {
    const clean = String(word ?? '').toLowerCase().replace(/[*_"'.]/g, ' ').replace(/^\s*rating[\s:-]*/, '').trim();
    const names = { general: 0, g: 0, safe: 0, sfw: 0, sensitive: 1, s: 1, suggestive: 1, questionable: 2, q: 2, nsfw: 2, explicit: 3, e: 3, r18: 3, 'r-18': 3 };
    return names[clean] ?? -1;
}

/**
 * How much a prompt's tags show, from the strongest sign in any of them.
 * @param {string} prompt
 * @param {number} [nudeLevel] What nude or naked counts as: explicit, unless the framing keeps the genitals out of view
 * @returns {number} Index in RATINGS
 */
export function rateTags(prompt, nudeLevel = 3) {
    return Math.max(0, ...splitTags(prompt).map(tag => rateTag(tag, nudeLevel)));
}

/** Nude or naked: explicit only while the genitals are in view */
const NUDE_SIGN = RATING_SIGNS[0][1][0];

/**
 * @param {string} tag
 * @param {number} [nudeLevel] What nude or naked counts as
 * @returns {number} Index in RATINGS
 */
function rateTag(tag, nudeLevel = 3) {
    const covered = COVERED_NIPPLES.test(tag);
    let level = covered ? RATINGS.indexOf('sensitive') : 0;
    for (const [rating, signs] of RATING_SIGNS) {
        const index = RATINGS.indexOf(rating);
        if (index <= level || (covered && rating === 'questionable')) {
            continue;
        }
        for (const sign of signs) {
            if (sign.test(tag)) {
                level = Math.max(level, sign === NUDE_SIGN ? nudeLevel : index);
            }
        }
    }
    return level;
}

/** Sex told in a description's words, for a picture without the writer's rating */
const SEX_TOLD = /\b(?:riding (?:him|his|on (?:him|his|top of him)|the man)|rides him|on top of him|inside (?:her|me)|in her mouth|his (?:cock|dick|length|shaft)|fucking|fucked|having sex|thrust\w*|pounding|making love|(?:a|the) man(?:'s)? (?:\w+ ){0,3}(?:under|behind|inside) her)\b/i;

/**
 * Rates a picture: the stronger of what its tags show and what the prompt writer said, so a missing
 * explicit can't make a nude picture come out tame. Takes any rating tags out of the prompt, since the
 * model type's own tag for the rating goes in front.
 * @param {string} prompt
 * @param {{ style: string, rating?: string }} options rating: the writer's rating line, if any
 * @returns {{ prompt: string, rating: string, tags: string, negative: string }} tags and negative are '' for
 *   a model type without rating tags
 */
export function ratePicture(prompt, { style, rating = '' }) {
    const preset = STYLE_PRESETS[style];
    if (!preset?.ratings || preset.format === 'natural') {
        return { prompt, rating: '', tags: '', negative: '' };
    }
    const tags = splitTags(prompt);
    const own = tags.filter(tag => RATING_TAG.test(tag)).map(readRating);
    const view = tags.filter(tag => !RATING_TAG.test(tag));
    const rest = view.join(', ');
    // Men only: a bare chest is no more than general
    const counts = view.filter(tag => COUNT_TAG.test(tag)).join(' ');
    const menOnly = /\d+\s*boys?\b/i.test(counts) && !/\d+\s*girls?\b/i.test(counts);
    const rated = menOnly ? view.filter(tag => !/\b(?:topless|shirtless|nipples?|areolae?|bare chest|pectorals|no shirt)\b/i.test(tag)).join(', ') : rest;
    // Nudity framed so the genitals are out of view (close-up, upper body, from behind) is no more than
    // questionable, or what the writer rated it when it says less: cropped to nothing explicit is sensitive
    const writer = readRating(rating);
    const hidden = view.some(tag => OUT_OF_VIEW.lower.test(tag)) && !view.some(tag => BRINGS_INTO_VIEW.lower.test(tag));
    const nudeLevel = hidden ? (writer < 0 ? 2 : Math.min(Math.max(writer, 1), 2)) : 3;
    // Without the writer's rating, the description is all there is: a sex scene told in words ("riding him on the
    // bench", "his cock in her mouth") was guessed safe, and safe put nsfw in the negative
    const told = !rating && SEX_TOLD.test(rest) ? 3 : 0;
    const level = Math.max(writer, rateTags(rated, nudeLevel), told, ...own);
    const name = RATINGS[level];
    const nude = view.some(tag => NUDE_SIGN.test(tag));
    // What the framing keeps out stays out
    const keepOut = !nude || !hidden ? [] : level < 2 ? ['nipples', 'pussy', 'penis'] : level < 3 ? ['pussy', 'penis'] : [];
    // Anime models learned censor bars and scribbles from censored pictures: they paint them on bare skin
    const uncensored = nude || level >= 2 ? ['censored', 'bar censor', 'mosaic censoring', 'scribble censor'] : [];
    const negative = [preset.ratingNegatives?.[name] ?? '', ...keepOut, ...uncensored].filter(Boolean).join(', ');
    return { prompt: rest, rating: name, tags: preset.ratings[name] ?? '', negative };
}

/**
 * Takes the "Rating: …" line out of the prompt writer's reply.
 * @param {string} reply
 * @returns {{ text: string, rating: string }} rating: the word given, '' when there's none
 */
export function takeRatingLine(reply) {
    let rating = '';
    const rest = [];
    for (const line of String(reply ?? '').split('\n')) {
        const match = !rating && line.replace(/[*_]{1,3}/g, '').trim().match(/^rating\s*:\s*(.*)$/i);
        if (match) {
            rating = match[1].trim().split(/[\s,(]/)[0].replace(/[.]+$/, '');
            continue;
        }
        rest.push(line);
    }
    return { text: rest.join('\n'), rating };
}

/**
 * Takes the "Why: …" line out of the prompt writer's reply: why the photo is sent.
 * @param {string} reply
 * @returns {{ text: string, intent: string }} intent: '' when there's none
 */
export function takeIntentLine(reply) {
    let intent = '';
    let found = false;
    const rest = [];
    for (const line of String(reply ?? '').split('\n')) {
        const match = !found && line.replace(/[*_]{1,3}/g, '').trim().match(/^(?:why|intent(?:ion)?|purpose|reason)\s*:\s*(.*)$/i);
        if (match) {
            found = true;
            intent = clip(match[1].replace(/^["'“]|["'”]$/g, ''), 300);
            continue;
        }
        rest.push(line);
    }
    return { text: rest.join('\n'), intent };
}

/** Tags that put a phone in the picture */
const PHONE_TAG = /^(?:holding (?:a |her |his |their )?(?:phone|cellphone|smartphone|cell phone)|(?:cell |smart)?phone|cellphone|smartphone|phone screen)$/i;

/**
 * An arm's-length selfie is taken with the phone the picture is seen from, so no phone shows: tag models
 * often put one in the other hand. Takes phone tags out of such a selfie and gives tags for its negative.
 * A mirror selfie keeps its phone.
 * @param {string} prompt
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @returns {{ prompt: string, negative: string[] }}
 */
export function fixSelfiePhone(prompt, marker) {
    if (marker?.kind !== 'selfie' || /\bmirror\b/i.test(`${marker.description} ${prompt}`)) {
        return { prompt, negative: [] };
    }
    const tags = splitTags(prompt);
    return { prompt: tags.filter(tag => !PHONE_TAG.test(tag)).join(', '), negative: ['holding phone', 'cellphone', 'smartphone'] };
}

/** Tags for a photo someone takes of themself */
const SELFIE_TAG = /^(?:selfie|self shot|taking (?:a )?selfie|(?:at )?arm'?s length|arms length|selfie stick)$/i;

/**
 * Takes the "Camera: …" line out of the prompt writer's reply: who holds the camera, and how.
 * @param {string} reply
 * @returns {{ text: string, camera: string }} camera: '' when there's none
 */
export function takeCameraLine(reply) {
    let camera = '';
    let found = false;
    const rest = [];
    for (const line of String(reply ?? '').split('\n')) {
        const match = !found && line.replace(/[*_]{1,3}/g, '').trim().match(/^camera\s*:\s*(.*)$/i);
        if (match) {
            found = true;
            camera = clip(match[1].trim().replace(/[.]+$/, ''), 200);
            continue;
        }
        rest.push(line);
    }
    return { text: rest.join('\n'), camera };
}

/**
 * Takes the "Place: …" line out of the prompt writer's reply: where the picture is, as tags.
 * @param {string} reply
 * @returns {{ text: string, place: string }} place: '' when there's none
 */
export function takePlaceLine(reply) {
    let place = '';
    let found = false;
    const rest = [];
    for (const line of String(reply ?? '').split('\n')) {
        const match = !found && line.replace(/[*_]{1,3}/g, '').trim().match(/^(?:place|setting|location|background)\s*:\s*(.*)$/i);
        if (match) {
            found = true;
            place = splitTags(match[1].replace(/\.\s*$/, '')).filter(tag => tag.split(/\s+/).length <= 6).slice(0, 12).join(', ');
            continue;
        }
        rest.push(line);
    }
    return { text: rest.join('\n'), place };
}

/**
 * The place tags of the latest picture at or before a message, as saved with it, so the next picture there
 * starts from the same place.
 * @param {{ extra?: any }[]} chat
 * @param {number} messageId
 * @param {{ excludeKey?: string }} [options] excludeKey: the picture being made again, in messageId
 * @returns {string} '' when no picture before has one
 */
export function findLatestPlace(chat, messageId, { excludeKey = '' } = {}) {
    for (let i = Math.min(Number(messageId), chat.length - 1); i >= 0; i--) {
        const photos = chat[i]?.extra?.phone_photos;
        if (!photos || typeof photos !== 'object') {
            continue;
        }
        const latest = Object.entries(photos)
            .filter(([key, photo]) => !(i === messageId && key === excludeKey) && typeof photo?.place === 'string' && photo.place.trim())
            .sort(([, a], [, b]) => (b.created ?? 0) - (a.created ?? 0))[0];
        if (latest) {
            return latest[1].place.trim();
        }
    }
    return '';
}

/** How a picture is framed: its angle and distance, and whose eyes */
const SHOT_TAG = /^(?:from (?:above|below|side|behind|the side|outside)|straight-on|three-quarter view|high angle|low angle|dutch angle|dynamic angle|close-up|portrait|upper body|cowboy shot|full body|wide shot|lower body|selfie|mirror selfie|pov|female pov)$/i;

/**
 * How the latest picture at or before a message was framed, from its prompt, so the next one can be framed
 * another way: photos in a row came out alike.
 * @param {{ extra?: any }[]} chat
 * @param {number} messageId
 * @param {{ excludeKey?: string }} [options] excludeKey: the picture being made again, in messageId
 * @returns {string} '' when no picture before has a prompt
 */
export function findLatestShot(chat, messageId, { excludeKey = '' } = {}) {
    for (let i = Math.min(Number(messageId), chat.length - 1); i >= 0; i--) {
        const photos = chat[i]?.extra?.phone_photos;
        if (!photos || typeof photos !== 'object') {
            continue;
        }
        const latest = Object.entries(photos)
            .filter(([key, photo]) => !(i === messageId && key === excludeKey) && typeof photo?.prompt === 'string' && photo.prompt.trim())
            .sort(([, a], [, b]) => (b.created ?? 0) - (a.created ?? 0))[0];
        if (latest) {
            return [...new Set(splitTags(latest[1].prompt).filter(tag => SHOT_TAG.test(tag)).map(tag => tag.toLowerCase()))].join(', ');
        }
    }
    return '';
}

/** A time of day in a picture's tags that isn't night */
const NOT_NIGHT = /^(?:(?:late |early )?(?:evening|afternoon|morning|dusk|dawn|sunset|sunrise|twilight)(?: light| sky| sun)?|golden hour|day|daytime|daylight|sunlight|sunbeam|sunny|blue sky|noon)$/i;
/** A description that says when it is: it wins over the clock */
const SAYS_WHEN = /\b(?:sun(?:light|lit|rise|set|ny|beam)?|golden hour|daylight|dawn|dusk|twilight|morning|noon|afternoon|daytime|this evening|earlier today)\b/i;

/**
 * The hour a photo is sent: the last time the message gives before it ("**[Ayla 21:34]**"), else the scene notes'.
 * @param {string} before The message up to the photo
 * @param {{ value: Record<string, any> }[]} [values] From findTrackerValues
 * @returns {number} 0 to 23, or -1 when neither says
 */
export function getPhotoHour(before, values = []) {
    const read = (text) => {
        const last = [...String(text ?? '').matchAll(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/gi)].at(-1);
        if (!last || Number(last[1]) > 23 || Number(last[2]) > 59) {
            return -1;
        }
        const hour = Number(last[1]);
        return /pm/i.test(last[3] ?? '') && hour < 12 ? hour + 12 : /am/i.test(last[3] ?? '') && hour === 12 ? 0 : hour;
    };
    // Only a time at the start of a text message, not one it tells of ("see you at 8:00")
    const stamps = [...String(before ?? '').matchAll(/\[[^[\]\n]{0,40}?(\d{1,2}:\d{2}(?:\s*[ap]m)?)\]/gi)].map(match => match[1]);
    if (stamps.length) {
        return read(stamps.at(-1));
    }
    for (const { value } of values ?? []) {
        const time = value?.scene?.time ?? value?.time;
        if (typeof time === 'string' && read(time) >= 0) {
            return read(time);
        }
    }
    return -1;
}

/**
 * A picture made late at night is night: the writer's evening, at 21:34, put the sun in the window. What the
 * description says about the light wins.
 * @param {string} tags The prompt or the place tags
 * @param {number} hour From getPhotoHour
 * @param {string} [description]
 * @returns {string}
 */
export function fixTimeOfDay(tags, hour, description = '') {
    if (hour < 0 || (hour >= 5 && hour < 21) || SAYS_WHEN.test(description)) {
        return String(tags ?? '');
    }
    const all = splitTags(tags);
    if (!all.length || all.some(tag => /^screenshot$/i.test(tag))) {
        return String(tags ?? '');
    }
    const kept = all.filter(tag => !NOT_NIGHT.test(tag));
    if (!kept.some(tag => /^(?:late )?night(?: sky)?$/i.test(tag))) {
        const sentence = sentenceStart(kept);
        kept.splice(sentence < 0 ? kept.length : sentence, 0, 'night');
    }
    return kept.join(', ');
}

/**
 * Puts the place tags into a tag prompt, before its closing sentence, leaving out any it has already.
 * @param {string} prompt
 * @param {string} place
 * @returns {string}
 */
export function addPlace(prompt, place) {
    const tags = splitTags(prompt);
    const seen = new Set(tags.map(tag => tag.toLowerCase()));
    const missing = splitTags(lowerTags(place)).filter(tag => !seen.has(tag));
    const sentence = sentenceStart(tags);
    tags.splice(sentence < 0 ? tags.length : sentence, 0, ...missing);
    return tags.join(', ');
}

/**
 * How the camera is held, from the words after the holder's name
 * mirror: a mirror selfie, the phone in the picture; propped: set down or on a timer, no one holds it;
 * selfie: at arm's length, the phone being the camera
 */
const CAMERA_HOW = [
    ['mirror', /\bmirror\b/i],
    ['propped', /\b(?:propped|prop(?:s|ping)?|(?:self-)?timer|tripod|set (?:up|down)|(?:on a|phone) stand)\b/i],
    ['pov', /\b(?:pov|point of view|first[- ]person|own (?:view|eyes|perspective)|(?:his|her|their) (?:view|eyes|perspective)|through (?:his|her|their|my) (?:own )?eyes|looking down at (?:her|him|them)sel(?:f|ves))\b/i],
    ['selfie', /\b(?:arm'?s'? length|selfie|one[- ]handed|outstretched|held out|holds? (?:it|the phone) out|front camera|own hand)\b/i],
];

/** A description of someone's own view: "her own view", "through his eyes", "a POV" */
const POV_DESCRIPTION = /\b(?:pov|point of view|first[- ]person|own (?:view|eyes|perspective)|through (?:her|his|their|my) (?:own )?eyes|(?:from|in|through) (?:her|his|their|my) (?:view|perspective))\b|^\W*(?:my|her|his|their) (?:view|perspective)\b/i;
/** …or what they see of someone else, rather than themself: "from my pillow looking up at Daniel above me" */
const SEEN_BY_ME = /\blooking (?:up|down) at (?!(?:my|her|him|them)sel)[^,.;]*?\b(?:above|over|under|beneath|below|in front of) me\b/i;
/** …or someone's by name: "Daniel's view", "from Daniel's POV" */
const NAMED_POV = /\b(\p{Lu}[\p{L}-]*)['’]s (?:view|POV|pov|perspective|point of view)\b/u;

/** Words for the photographer themself, in place of their name */
const SELF_WORDS = /^(?:(?:her|him|them|my|your)sel(?:f|ves)|themself|self|me|i)$/i;

/**
 * @typedef {'' | 'selfie' | 'mirror' | 'propped' | 'pov' | 'other'} CameraMode
 *   selfie: held at arm's length by someone in it; mirror: a mirror selfie; propped: set down or on a timer;
 *   pov: through the eyes of whoever holds it, their hands or body in view but not their face;
 *   other: held by someone who isn't in it, but for a hand; '': nothing to go by
 */

/**
 * Who holds the camera and how, from the writer's Camera line ("Elena, arm's length", "Elena, mirror",
 * "Elena, propped up", "Daniel, pov", "Daniel"), or from the kind of picture when there's none. A description
 * of someone's own view ("her own view", "Daniel's view") makes it theirs, through their eyes. Only a name
 * is someone who isn't in it, unless it's the sender's own selfie, or a photo their outfit line puts them in.
 * @param {string} camera The Camera line; '' when there's none
 * @param {{ kind: string, description?: string, prompt?: string, photographer?: string,
 *   people?: { name: string, framing?: Framing }[] }} options people: those in the picture with an outfit
 *   line, and how much of them it shows
 * @returns {{ mode: CameraMode, holder: string, self: boolean }} holder: the name of the one in `people` who holds
 *   it, else ''; self: whether the sender holds it
 */
export function readCamera(camera, { kind, description = '', prompt = '', photographer = '', people = [] }) {
    // A frame from a video: the camera was set down, and no one holds it
    if (kind === 'frame') {
        return { mode: 'propped', holder: '', self: false };
    }
    if (kind !== 'photo' && kind !== 'selfie') {
        return { mode: '', holder: '', self: false };
    }
    const line = String(camera ?? '').trim();
    const comma = line.search(/[,(;:]|\s[—–-]\s/);
    const who = (comma < 0 ? line : line.slice(0, comma)).trim();
    const how = comma < 0 ? '' : line.slice(comma);
    const named = (name) => getNameVariants(name).some(variant => mentionsName(who, variant));
    const self = !!who && (SELF_WORDS.test(who) || (!!photographer && named(photographer)));
    const sender = () => people.find(item => getNameVariants(item.name).some(variant => getNameVariants(photographer).includes(variant)));
    const person = people.find(item => named(item.name)) ?? (self ? sender() : null);
    const holder = person?.name ?? '';
    const said = CAMERA_HOW.find(([, words]) => words.test(how) || (!how && words.test(who.replace(/^\S+\s*/, ''))));
    if (said?.[0] === 'mirror' || said?.[0] === 'propped') {
        return { mode: /** @type {CameraMode} */ (said[0]), holder, self: self || !who };
    }
    // Someone's own view, by the description: theirs, whatever the line says
    const povName = String(description).match(NAMED_POV)?.[1] ?? '';
    const seen = SEEN_BY_ME.test(description) && !/\b(?:selfie|mirror)\b/i.test(description);
    if (povName || POV_DESCRIPTION.test(description) || seen || said?.[0] === 'pov') {
        const own = povName ? people.find(item => getNameVariants(item.name).some(variant => mentionsName(povName, variant))) : null;
        // Whether it's the sender's own eyes: a woman's pov is female pov
        const senderPov = povName ? getNameVariants(photographer).some(variant => mentionsName(povName, variant)) : self || !who;
        return { mode: 'pov', holder: own?.name ?? (holder || (!who && !povName ? sender()?.name ?? '' : '')), self: senderPov };
    }
    if (said) {
        return { mode: /** @type {CameraMode} */ (said[0]), holder, self: self || !who };
    }
    const looksLike = /\bmirror\b/i.test(`${description} ${prompt}`) ? 'mirror' : 'selfie';
    if (!who) {
        // No line: a selfie is the sender's own, a photo someone else's, unless the description says otherwise
        if (kind === 'selfie' || /\b(?:selfie|arm'?s length)\b/i.test(description)) {
            return { mode: looksLike, holder: '', self: true };
        }
        return { mode: /\bmirror\b/i.test(description) ? 'mirror' : 'other', holder: '', self: false };
    }
    // Only a name: someone else took it; the sender, in a selfie or a photo they're in, took it of themself
    const inPicture = !!person && (person.framing === '' || person.framing === 'body' || person.framing === undefined);
    if (self && (kind === 'selfie' || inPicture)) {
        return { mode: looksLike, holder, self };
    }
    return { mode: 'other', holder, self };
}

/** Tags that make it a first-person view: a man's eyes, not a phone's */
const POV_TAG = /^(?:(?:fe)?male )?pov(?: hands)?$/i;

/** What she does to his body with her hands or mouth, seen through her own eyes: all of her it shows is her hands */
const TO_HIS_BODY = /^(?:handjob|two-handed handjob|holding penis|penis grab|hand on penis|fellatio|licking penis|deepthroat|irrumatio|penis on face|ball licking|licking testicles|testicle sucking|putting on condom)$/i;
/** ...unless it's sex, or her own body is in it after all */
const HER_BODY_IN_VIEW = /\b(?:sex|vaginal|anal|paizuri|titjob|cunnilingus|fingering|masturbation|pussy|vulva|vagina|cowgirl|missionary|straddling|breasts?|nipples?|areolae|cleavage)\b/i;
// (a knee or her tee's hem at the edge doesn't count, nor a stomach, mostly his: "a bare knee at the bottom edge"
// brought her whole body back in, and the cock grew out of her lap)
const HER_BODY_SAID = /\b(?:sex|fucks?|fucking|riding|rides|inside (?:her|me)|breasts?|tits|boobs|nipples?|cleavage|pussy)\b/i;

/** A top she wears; in her own view only its sleeves show */
const HER_TOP = /^(?:(\w+) )?(?:(\w+) )?(?:shirt|t-shirt|tee|tank top|hoodie|sweater|sweatshirt|cardigan|jacket|blouse|top|crop top|dress|coat|clothes)$/i;
const SLEEVE_COLOR = /^(?:black|white|grey|gray|red|blue|navy|pink|purple|green|yellow|orange|brown|beige|cream)$/i;

/**
 * Her own view of her hand or mouth on him, only her hands in it: his body in front of her, his cock coming from it.
 * Without his body the model put the cock on the viewer, rising from her own lap or from a second crotch at the
 * bottom; her shirt ended up on him; "from below" and "on bed" laid the viewer down on the bed (Tsubame putting a
 * condom on John: with this, eight of eight right).
 * @param {string} prompt With female pov and pov hands in it
 * @returns {{ prompt: string, negative: string[] } | null} null when it's something else
 */
export function herViewOfHim(prompt) {
    const tags = splitTags(prompt);
    const has = (pattern) => tags.some(tag => pattern.test(tag));
    if (!has(/^female pov$/i) || !has(/^pov hands$/i) || !has(TO_HIS_BODY) || has(HER_BODY_IN_VIEW) || !has(/^(?:1boy|faceless male)$/i)) {
        return null;
    }
    const start = sentenceStart(tags);
    const words = start < 0 ? tags : tags.slice(0, start);
    const said = start < 0 ? '' : tags.slice(start).join(', ');
    const standing = has(/^standing$/i) || /\bstand(?:s|ing)\b/i.test(said);
    // The sentence too: her hand at "the base of" his cock put the base at the camera, on the viewer; "from low on the
    // bed" laid the viewer down; her knee or her tee's hem at the bottom edge drew her lap (eight of eight right without)
    const sentence = said ? [said
        .replace(/\s+at the base\b|\bthe base of\s+/gi, '')
        .replace(/\bfrom low (?:on|in|against) the (?:bed|mattress|couch|sofa|floor)\b/gi, standing ? 'from below' : '$&')
        .replace(/(?:,\s*|\s+and\s+)her\b[^,.;]*?\b(?:knees?|thighs?|legs?|lap|hem)\b[^,.;]*/gi, '')
        .replace(/(?:,\s*|\s+and\s+)the hem of\b[^,.;]*/gi, '')] : [];
    const colors = new Set();
    const kept = words.filter((tag) => {
        // A man's pov, and her drawn whole
        if (/^(?:pov|1girl|solo focus)$/i.test(tag) || (standing && /^(?:from below|on bed)$/i.test(tag))) {
            return false;
        }
        // ...and nothing else of her: her knee or her tee's hem at the edge brought her body back, the cock out of her lap
        if (/\b(?:knees?|thighs?|legs?|lap|hem)\b/i.test(tag)) {
            // (her top's hem keeps its colour, as sleeves)
            if (/\b(?:shirt|t-shirt|tee|hoodie|sweater|top|dress)\s+hem\b/i.test(tag)) {
                tag.split(/\s+/).filter(word => SLEEVE_COLOR.test(word)).forEach(word => colors.add(word.toLowerCase()));
            }
            return false;
        }
        const top = tag.match(HER_TOP);
        if (top) {
            [top[1], top[2]].filter(word => word && SLEEVE_COLOR.test(word)).forEach(word => colors.add(word.toLowerCase()));
            return false;
        }
        return true;
    });
    const wanted = [
        ...[...colors].map(color => `${color} sleeves`),
        'male focus', 'abs', 'navel', 'stomach', 'head out of frame',
        ...(standing ? ['standing', 'straight-on'] : []),
    ];
    kept.push(...wanted.filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    return {
        prompt: [...kept, ...sentence].join(', '),
        negative: standing ? ['spread legs', 'on back', 'lying', 'sitting on person', 'girl on top'] : [],
    };
}

/**
 * How much of whoever holds the camera a picture through their eyes, or someone else's photo, can show:
 * what they'd see of themself in sex (his penis, her hand on it) or in the sender's own view of themself,
 * else only their hands. A woman's own view of her hand or mouth on him shows only her hands: her body down at
 * the bottom of it drew a second crotch his cock grew out of (Tsubame putting a condom on John).
 * @param {CameraMode} mode
 * @param {string} prompt The writer's tags
 * @param {boolean} sender Whether they sent the photo
 * @param {{ female?: boolean, description?: string }} [holder] Whether they're a woman, and what the picture shows
 * @returns {Framing} '' for a camera nobody holds out of view
 */
export function holderFraming(mode, prompt, sender, { female = false, description = '' } = {}) {
    if (mode !== 'pov' && mode !== 'other') {
        return '';
    }
    const tags = splitTags(prompt);
    if (mode === 'pov' && female && tags.some(tag => TO_HIS_BODY.test(tag)) && !tags.some(tag => HER_BODY_IN_VIEW.test(tag)) && !HER_BODY_SAID.test(description)) {
        return 'hand';
    }
    return tags.some(tag => BARING_ACT.test(tag)) || (mode === 'pov' && sender) ? 'pov' : 'hand';
}
/**
 * Tags with the first-person ones first (pov, female pov, pov hands), the rest in their order.
 * @param {string[]} tags
 * @returns {string[]}
 */
function povFirst(tags) {
    return [...tags.filter(tag => POV_TAG.test(tag)), ...tags.filter(tag => !POV_TAG.test(tag))];
}

/** A short tag that brings a phone into it (one arm out of frame holding phone); a longer one is a sentence */
const PHONE_WORD = /\b(?:phone|cellphone|smartphone|cell phone|iphone)\b/i;

/** The writer's words for eyes on the camera; Danbooru's eye contact is two people in the picture looking at each other */
const AT_CAMERA = /^(?:eye contact|looking at camera|looking into (?:the )?camera|looking at the camera)$/i;

/**
 * Eyes on whoever holds the camera: looking at viewer, the tag the models know for it. Looking up into it, they
 * stay open: with half-closed eyes she looked down on two seeds of four even with looking at viewer, and without
 * them up at the camera on all four.
 * @param {string[]} tags
 * @returns {string[]}
 */
function eyesOnCamera(tags) {
    const mapped = [...new Set(tags.map(tag => (AT_CAMERA.test(tag) ? 'looking at viewer' : tag)))];
    const up = mapped.some(tag => /^looking at viewer$/i.test(tag)) && mapped.some(tag => /^(?:looking up|from above)$/i.test(tag));
    return up ? mapped.filter(tag => !/^half-closed eyes$/i.test(tag)) : mapped;
}

/** Eyes on the other one, in the writer's words: in a view through someone's eyes with one person in it, that's the viewer */
const AT_EACH_OTHER = /^looking at (?:another|partner|him|his (?:face|eyes)|each other)$/i;

/**
 * Eyes in what the user sees (POV): someone looking at them looks at the viewer, and up at them with open eyes. The
 * writer's looking at another, with only her in view, turned her eyes off to someone outside the picture.
 * @param {string} prompt
 * @param {{ onlyOne: boolean }} options onlyOne: one person is in view besides the one whose eyes they are
 * @returns {string}
 */
export function fixPovEyes(prompt, { onlyOne }) {
    const tags = splitTags(prompt);
    // (seen from behind, she isn't looking at him unless she looks back)
    const away = tags.some(tag => /^(?:from behind|facing away|doggystyle|prone bone|reverse cowgirl position|sex from behind)$/i.test(tag)) && !tags.some(tag => /^looking back$/i.test(tag));
    const settled = !onlyOne ? tags : away ? tags.filter(tag => !AT_EACH_OTHER.test(tag)) : tags.map(tag => (AT_EACH_OTHER.test(tag) ? 'looking at viewer' : tag));
    return eyesOnCamera(settled).join(', ');
}

/** Her legs as her looks give them: long legs, thick thighs */
const LEG_LOOK = /^(?:(?:very )?(?:long|slender|slim|thin|toned|muscular|shapely|athletic) legs|(?:thick|plump|slender|toned) thighs|legs)$/i;
/** An arm raised to hold the phone up: in an arm's-length selfie that arm goes out of the frame, towards the viewer */
const PHONE_ARM_TAG = /^(?:one )?(?:arm (?:up|raised|extended|stretched(?: up| out)?)|(?:raised|stretched|extended) arm)$|^(?:spread|outstretched) arms$/i;
/** A selfie's sentence that says where the arm with the phone is, or that both hands are busy */
const FREE_ARM = /\barm['’]?s[- ]length\b|\barm\b[^,.]*\b(?:out of (?:the )?frame|outstretched|stretched|extended|reach\w*)|\boutstretched arm\b|\bboth (?:her |his )?(?:hands|arms)\b/i;
/** "looking up at her phone" in a sentence */
const EYES_ON_PHONE = /\b((?:look|smil|grin|smirk|gaz|star|glanc|pout|wink)\w*(?:\s+(?:up|down|back|straight|over|right|directly))?)\s+(?:in)?(?:to|at|toward|towards)\s+(?:(?:the|her|his|their|a)\s+)?(?:held\s+)?(?:cell\s?|smart)?phone(?:'s)?(?:\s+(?:screen|camera|lens))?\b/gi;
/** ...and "looking up into it", once the phone is gone */
const EYES_ON_IT = /\b((?:look|smil|grin|smirk|gaz|star|glanc|pout|wink)\w*(?:\s+(?:up|down|back|straight|over|right|directly))?)\s+(?:in)?(?:to|at|toward|towards)\s+it\b/gi;
/** Whoever holds the phone, up to the end of that part of the sentence or its "and" */
const HOLDS_PHONE = /\s*(?:\b(?:and|while|as (?:she|he|they))\s+)?(?:\b(?:hold|rais|lift|extend|stretch|reach|grip|aim|point|prop|with|using|tak)\w*\b(?:(?!\b(?:and|while)\b).)*?)?(?:\b(?:the|her|his|their|a)\s+)?\b(?:cell ?|smart|i)?phone\b(?:(?!\b(?:and|while|as)\b)[^.])*/i;
/** A part of the sentence about the arm or hand that holds it */
const PHONE_ARM = /^(?:(?:and|with)\s+)?(?:(?:her|his|their|one|an|the)\s+)(?:(?:[\p{L}-]+)\s+){0,2}?(?:arm|hand)\b/iu;

/**
 * Takes the phone out of a prompt's closing sentence too, when the picture is seen from that phone. Tags for it were
 * dropped, but "her arm stretched up holding the phone for a selfie" still drew it in her hand.
 * @param {string[]} tags
 * @param {boolean} selfie Taken at arm's length: the arm that holds it leaves the frame
 * @returns {string[]}
 */
function withoutPhoneInSentence(tags, selfie) {
    let gone = false;
    const kept = [];
    for (const tag of tags) {
        // (a short tag joined to the sentence by a full stop, "arm out holding phone. A woman…", is dropTags' to take)
        const joined = /^([^.]+?)\.\s+\p{Lu}/u.exec(tag);
        const isTag = /^\p{Ll}/u.test(tag) && !kept.some(isSentence);
        if (!PHONE_WORD.test(tag) || isTag || !(isSentence(tag) || tag.split(/\s+/).length > 7) || (joined && joined[1].trim().split(/\s+/).length <= 7)) {
            kept.push(gone ? tag.replace(EYES_ON_IT, '$1 at the viewer') : tag);
            continue;
        }
        const stop = /\.\s*$/.test(tag) ? '.' : '';
        let text = tag.replace(/\.\s*$/, '').replace(EYES_ON_PHONE, '$1 at the viewer');
        if (PHONE_WORD.test(text)) {
            const arm = PHONE_ARM.test(text);
            const [held] = text.match(HOLDS_PHONE) ?? [''];
            const rest = (arm ? text.slice(text.indexOf(held) + held.length) : text.replace(held, ' '))
                .replace(/\s+/g, ' ').replace(/^\s*(?:and|while)\s+/i, '').replace(/\s+(?:and|while|with)\s*$/i, '')
                .replace(/^(?:the|her|his|their) other(?: (?:hand|arm))?\b/i, 'one hand').trim();
            text = [arm && selfie ? 'one arm out of frame at arm\'s length' : '', rest].filter(Boolean).join(' and ');
            gone = true;
        }
        if (text) {
            kept.push(text + stop);
        } else if (stop && kept.length && isSentence(kept[kept.length - 1])) {
            kept[kept.length - 1] += stop;
        }
    }
    return kept;
}

/** Framing that crops her above the thighs; a close-up does so only with her face in it */
const ABOVE_THIGHS = /^(?:upper body|portrait|face focus|head shot|headshot|bust shot|upper torso)$/i;
/** Framing that takes her thighs in, or is about her lower body */
const TAKES_THIGHS = /^(?:cowboy shot|full body|wide shot|very wide shot|lower body|(?:thigh|thighs|leg|legs|ass|hip|hips|crotch|pussy|feet|foot) focus)$/i;
/** Her thighs, lap, knees or legs in the description or the sentence (thigh-highs are clothes, said of any shot) */
const THIGHS_SAID = /\b(?:thighs?(?![- ]?highs?\b)|laps?|knees?|legs?)\b/gi;
/** ...said to be out of the picture right after ("her legs out of frame") */
const THEN_OUT = /^[^.;!?]{0,40}?\b(?:out of (?:the )?(?:frame|shot|view|picture|photo)|outside (?:of )?the frame|below the (?:frame|shot|edge)|off[- ](?:frame|camera|screen)|cropped (?:out|off|away)|hidden|unseen)\b/i;
/** ...or before ("no legs", "without her knees") */
const BEFORE_NO = /\b(?:no|not|without|never)\s+(?:[\w'’-]+\s+){0,2}$/i;
/** The description asks for the tight framing itself */
const TIGHT_SAID = /\b(?:close-?ups?|upper body|portrait|(?:from|at) the (?:chest|waist|shoulders|neck) up|cropped (?:at|above) the (?:waist|chest|hips?|shoulders|neck)|head and shoulders|(?:just|only) (?:her|his|their) face)\b/i;
/** A touch or a hem at her thighs, in the tags */
const AT_HER_THIGHS = /^(?:hands? on (?:another's |own |his |her )?(?:thighs?|lap)|grabbing (?:another's |own |his |her )?thighs?|thigh grab|hand between (?:another's |own |her )?(?:legs|thighs)|hands? under (?:another's |her )?(?:skirt|dress)|(?:skirt|dress) lift|lifting (?:own |her )?(?:skirt|dress)|sitting on (?:another's |his )?lap|on lap|lap pillow)$/i;

/**
 * Whether a text puts thighs, a lap, knees or legs in the picture, and not out of it.
 * @param {string} text
 * @returns {boolean}
 */
function thighsInText(text) {
    const said = String(text ?? '');
    return [...said.matchAll(THIGHS_SAID)].some((match) => {
        const at = match.index ?? 0;
        return !THEN_OUT.test(said.slice(at + match[0].length)) && !BEFORE_NO.test(said.slice(Math.max(0, at - 30), at));
    });
}

/**
 * A picture of her whose description or sentence has her thighs, lap, knees or legs in it, or whose tags touch them
 * (a hand on her thigh, under her skirt), is framed to them: cowboy shot, in place of a framing that crops above them
 * (upper body, portrait; a close-up with her face in it), or added when there's none. Ayla's corridor selfie, a man's
 * hand pushed up under her hem high on her thigh and a heel dangling from her fingers, was tagged "upper body,
 * close-up". A framing on her lower body (thigh focus, lower body), or a description that asks for the close-up
 * itself, stays as it is.
 * @param {string} prompt
 * @param {string} [description] The photo's description
 * @param {{ selfie?: boolean }} [how] selfie: an arm's-length selfie, which always has her face in it
 * @returns {string}
 */
export function frameToThighs(prompt, description = '', { selfie = false } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    if (tags.some(tag => TAKES_THIGHS.test(tag)) || TIGHT_SAID.test(String(description ?? ''))) {
        return String(prompt ?? '');
    }
    if (!thighsInText(description) && !thighsInText(sentence.join(', ')) && !tags.some(tag => AT_HER_THIGHS.test(tag))) {
        return String(prompt ?? '');
    }
    const faceIn = selfie || tags.some(tag => FACE_SHOWN.test(tag)) || tags.some(tag => ABOVE_THIGHS.test(tag));
    const crops = tag => ABOVE_THIGHS.test(tag) || (faceIn && /^close-?up$/i.test(tag));
    const at = tags.findIndex(crops);
    // (a close-up of the thigh itself, with no face in it, is left as it is)
    if (at < 0 && tags.some(tag => /^close-?up$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !crops(tag));
    kept.splice(at < 0 ? kept.length : at, 0, 'cowboy shot');
    return [...kept, ...sentence].join(', ');
}

/** Eyes on the camera, in the kind's tags (a selfie's "looking at viewer") */
const AT_VIEWER = /^(?:looking at viewer|looking at (?:the )?camera|eye contact)$/i;
/** Her eyes shut, a kiss on the mouth, or her eyes on someone in it */
const EYES_ELSEWHERE = /^(?:closed eyes|eyes closed|sleeping|asleep|(?:french |deep |passionate )?kiss(?:ing)?|looking at (?:another|each other|him|partner)|looking away|looking to the side)$/i;
/** A kiss on his cheek, neck or jaw (not on his cock, which she can look up from): hers only when the description says so */
const PART_KISS = /^(?:kissing (?!(?:another's |his )?(?:penis|testicles|balls|cock)\b)[\w'’ -]+|(?:neck|cheek|forehead|jaw|chin|hand|shoulder) kiss)$/i;
/** ...her mouth on him ("mouth on the jaw of a man", "she kisses his neck"); his on her neck leaves her eyes free */
const HER_KISS_SAID = /\b\w+\s+(?:kiss(?:es|ing)|presses her (?:mouth|lips))\s+(?:on\s+|to\s+)?(?:his|him|the man|a man)\b|(?<!\b(?:his|man['’]s|guy['’]s)\s+)\b(?:mouth|lips)\s+(?:on|against|pressed (?:to|against)|to)\s+(?:his|him|the|a)\b/i;
/** ...or on the camera after all: the writer's own, or a wink at it */
const EYES_ON_CAMERA = /^(?:looking at viewer|looking (?:up|back|down) at viewer|eye contact|looking at (?:the )?camera|looking into (?:the )?camera|wink|one eye closed)$/i;

/**
 * The tags every picture of a kind gets (a selfie's "selfie, looking at viewer"), for this one: with her eyes closed,
 * her mouth on him in a kiss, or asleep, no eyes on the camera, which then go into the negative prompt (Ayla's corridor
 * kiss had "looking at viewer" next to "closed eyes" and her mouth on his jaw). Eyes the writer put on the camera stay,
 * and so does the default when it's him kissing her neck.
 * @param {string} prompt
 * @param {string[]} kindTags
 * @param {string} [description] The photo's description: whose kiss it is
 * @returns {{ tags: string[], negative: string[] }}
 */
export function kindTagsFor(prompt, kindTags, description = '') {
    const tags = splitTags(prompt);
    const away = tags.some(tag => EYES_ELSEWHERE.test(tag)) || (tags.some(tag => PART_KISS.test(tag)) && HER_KISS_SAID.test(String(description ?? '')));
    if (!away || tags.some(tag => EYES_ON_CAMERA.test(tag))) {
        return { tags: kindTags, negative: [] };
    }
    const kept = kindTags.filter(tag => !AT_VIEWER.test(tag));
    return { tags: kept, negative: kept.length < kindTags.length ? ['looking at viewer'] : [] };
}

/**
 * Makes the prompt match how the camera is held: in an arm's-length selfie the phone is the camera, so none
 * shows and it isn't anyone's eyes; through someone's own eyes it's their pov (female pov for a woman, pov
 * hands when their hands show), never a selfie; propped up, no one holds it; held by someone not in it, it's
 * no selfie.
 * @param {string} prompt
 * @param {CameraMode} mode
 * @param {{ female?: boolean, hands?: boolean, own?: boolean, alone?: boolean }} [holder] For a pov: whether whoever holds it is a
 *   woman, whether only their hands show, and whether it's the sender's view of themself; alone: only one person is
 *   in a picture no one holds the camera for, so it can be as close as the writer has it
 * @returns {{ prompt: string, negative: string[] }}
 */
export function fixCamera(prompt, mode, { female = false, hands = false, own = false, alone = false } = {}) {
    // Held by someone, eye contact is with them; propped up, it's between the two in it
    const tags = mode && mode !== 'propped' && !own ? eyesOnCamera(splitTags(prompt)) : splitTags(prompt);
    const shortPhone = tag => PHONE_WORD.test(tag) && tag.split(/\s+/).length <= 7;
    /** Puts tags in, before the closing sentence if there's one */
    const ensure = (kept, wanted) => {
        const missing = wanted.filter(tag => !kept.some(own => own.toLowerCase() === tag));
        const sentence = sentenceStart(kept);
        kept.splice(sentence < 0 ? kept.length : sentence, 0, ...missing);
        return kept;
    };
    if (mode === 'selfie') {
        // An arm doesn't reach far enough to take all of them: thighs up at most
        const kept = [...new Set(dropTags(withoutPhoneInSentence(tags, true), tag => shortPhone(tag) || POV_TAG.test(tag) || PHONE_ARM_TAG.test(tag)).map(tag => (/^(?:full body|wide shot|very wide shot)$/i.test(tag) ? 'cowboy shot' : tag)))];
        // Her legs from her looks pulled the camera back to all of her on a stool, both hands busy: no selfie
        // (one of six with "long legs", none of six without). Kept when it's framed to her thighs or her legs are what's shown.
        const legsShown = kept.some(tag => /^cowboy shot$/i.test(tag) || (isSentence(tag) && /\b(?:legs?|thighs?|knees?)\b/i.test(tag)));
        if (!legsShown) {
            kept.splice(0, kept.length, ...kept.filter(tag => !LEG_LOOK.test(tag)));
        }
        // With a glass in one hand, no arm of hers was left for the phone: the sentence says where the other one is
        const start = sentenceStart(kept);
        if (alone && start >= 0 && kept.slice(0, start).some(tag => /^holding (?!phone\b)/i.test(tag)) && !FREE_ARM.test(kept.slice(start).join(', '))) {
            kept.push(`${String(kept.pop()).replace(/[.!\s]+$/, '')}, the other arm out of frame at arm's length.`);
        }
        return { prompt: (kept.some(tag => /\bselfie\b/i.test(tag)) ? kept : ensure(kept, ['selfie'])).join(', '), negative: ['holding phone', 'cellphone', 'smartphone'] };
    }
    if (mode === 'pov') {
        // Through her own eyes, looking at herself, she can't look at the viewer: that would draw her face
        const kept = dropTags(withoutPhoneInSentence(tags, false), tag => shortPhone(tag) || SELFIE_TAG.test(tag) || /^mirror selfie$/i.test(tag) || (!female && /^female pov$/i.test(tag))
            || (own && /^(?:looking at viewer|eye contact|looking at camera)$/i.test(tag)));
        // ...and looking down at herself, her head is out of frame: without it the model drew a face, with no hair
        // tags to go by (a black-haired stranger)
        const atHerself = own && female && kept.some(tag => /^(?:looking down|from above)$/i.test(tag));
        // A man's pov of someone else: his face isn't in it
        const hisEyes = !female && !own && kept.some(tag => /^(?:1girl|\d+girls)\b/i.test(tag));
        return {
            // First, as a view through the user's own eyes has it: further back, after his body's tags, the model
            // sometimes drew the man standing in the scene as well
            prompt: povFirst(ensure(kept, ['pov', ...(female ? ['female pov'] : []), ...(hands ? ['pov hands'] : []), ...(atHerself ? ['head out of frame'] : [])])).join(', '),
            // (her own view showing only her hands has no crotch of the viewer's at the bottom: Danbooru's pov crotch)
            negative: ['selfie', 'holding phone', ...(own ? ['looking at viewer'] : []), ...(hisEyes ? ['male face'] : []), ...(female && hands ? ['pov crotch'] : [])],
        };
    }
    if (mode === 'mirror') {
        // The phone is the camera, held at the chest: the reflection is seen level, never from high above (a full-length
        // mirror shot came out looking down on her from the ceiling, with the phone at her face)
        // (and it shows: with a plain selfie tag and no phone, her arm reached out of the mirror instead)
        const kept = dropTags(tags, tag => POV_TAG.test(tag) || /^(?:from above|from below|high angle|low angle|dutch angle)$/i.test(tag))
            .map(tag => (/^selfie$/i.test(tag) ? 'mirror selfie' : tag));
        const shows = kept.some(shortPhone) ? ['mirror selfie'] : ['mirror selfie', 'holding phone'];
        return { prompt: [...new Set(ensure(kept, kept.some(tag => /^full body$/i.test(tag)) ? [...shows, 'straight-on'] : shows))].join(', '), negative: ['from above', 'from below'] };
    }
    if (mode === 'propped') {
        // Set down on the nightstand or the dresser, it takes the room in: a wide shot of everyone whole, from where it
        // stands, no one's eyes and no one holding it
        // (one person alone can be framed closer: "torso only" stays that)
        const close = alone && tags.some(tag => /^(?:close-up|portrait|upper body|torso|head out of frame|lower body)$/i.test(tag));
        const kept = dropTags(tags, tag => shortPhone(tag) || POV_TAG.test(tag) || SELFIE_TAG.test(tag) || /^mirror selfie$/i.test(tag)
            || (close ? /^(?:landscape|landscape orientation)$/i : /^(?:close-up|portrait|faceless male|faceless female|head out of frame|landscape|landscape orientation)$/i).test(tag));
        const framed = close || kept.some(tag => /^(?:wide shot|very wide shot|full body|cowboy shot)$/i.test(tag));
        return { prompt: (framed ? kept : ensure(kept, ['wide shot'])).join(', '), negative: ['holding phone', 'selfie', 'pov', 'pov hands', ...(close ? [] : ['close-up'])] };
    }
    if (mode === 'other') {
        // Whoever took it isn't in it: no selfie, and none of their own hands or body
        // (and not posed as one: a woman lying back, looking at the camera, otherwise reaches out to it as if holding it)
        return { prompt: dropTags(tags, tag => SELFIE_TAG.test(tag) || /^mirror selfie$/i.test(tag) || /^(?:female pov|pov hands)$/i.test(tag)).join(', '), negative: ['selfie'] };
    }
    return { prompt, negative: [] };
}

/**
 * Shortens text to a length, marking the cut.
 * @param {unknown} text
 * @param {number} max
 * @returns {string}
 */
export function clip(text, max) {
    const value = String(text ?? '').replace(/[ \t]+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…` : value;
}

/**
 * A zTracker module's notes on a message, when they were written for the swipe shown. SillyTavern starts a
 * new swipe with a copy of the one it came from, zTracker's notes included, so a swipe zTracker didn't run
 * on carries notes about another text: those count as none. Notes are the swipe's own unless an earlier
 * swipe with a different text has the very same ones.
 * @param {any} message
 * @param {string} id Module id
 * @returns {Record<string, any> | null}
 */
export function getOwnTrackerValue(message, id) {
    const value = message?.extra?.zTracker?.byId?.[id]?.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const swipes = Array.isArray(message.swipes) ? message.swipes : [];
    const info = Array.isArray(message.swipe_info) ? message.swipe_info : [];
    const current = Number(message.swipe_id) || 0;
    const text = String(swipes[current] ?? message.mes ?? '');
    const notes = JSON.stringify(value);
    for (let i = 0; i < Math.min(current, info.length); i++) {
        const earlier = info[i]?.extra?.zTracker?.byId?.[id]?.value;
        if (earlier && String(swipes[i] ?? '') !== text && JSON.stringify(earlier) === notes) {
            return null;
        }
    }
    return value;
}

/**
 * The latest notes each zTracker module saved at or before messageId. Notes from a module that runs after
 * every reply count only within lookback messages; a module run by hand (such as a body sheet) counts from
 * any distance. Given modules, only those are read, so a module that's off or deleted is ignored.
 * @param {{ extra?: any }[]} chat
 * @param {number} messageId
 * @param {number | { lookback?: number, modules?: { id: string, name: string, auto: boolean }[] | null }} [options]
 * @returns {{ messageId: number, values: { id: string, name: string, value: Record<string, any>, messageId: number }[] } | null}
 */
export function findTrackerValues(chat, messageId, options = {}) {
    const { lookback = 20, modules = null } = typeof options === 'number' ? { lookback: options } : options;
    const wanted = modules ? new Map(modules.map(module => [module.id, module])) : null;
    const keepLooking = Boolean(wanted) && modules.some(module => !module.auto);
    const start = Math.min(Number(messageId), chat.length - 1);
    /** @type {Map<string, { id: string, name: string, value: Record<string, any>, messageId: number }>} */
    const found = new Map();
    for (let i = start; i >= 0; i--) {
        const recent = i > start - lookback;
        if (!recent && !keepLooking) {
            break;
        }
        const data = chat[i]?.extra?.zTracker;
        if (!data || typeof data !== 'object') {
            continue;
        }
        // zTracker 2 keeps one record per module under byId; older versions kept a single value
        const byId = data.byId && typeof data.byId === 'object';
        const records = byId ? Object.entries(data.byId) : [['tracker', data]];
        for (const [id, record] of records) {
            // Notes a swipe only copied from another one are about another text
            const value = byId ? getOwnTrackerValue(chat[i], id) : record?.value;
            if (found.has(id) || !value || typeof value !== 'object' || Array.isArray(value)) {
                continue;
            }
            const module = wanted?.get(id);
            // A module that's off or gone left old notes behind; notes that run after every reply go stale
            if ((wanted && !module) || (!recent && module?.auto !== false)) {
                continue;
            }
            found.set(id, { id, name: module?.name ?? id, value, messageId: i });
        }
    }
    if (!found.size) {
        return null;
    }
    const values = [...found.values()];
    if (modules) {
        values.sort((a, b) => modules.findIndex(module => module.id === a.id) - modules.findIndex(module => module.id === b.id));
    }
    return { messageId: Math.max(...values.map(entry => entry.messageId)), values };
}

/** zTracker modules about wants, story or thoughts rather than what's seen: left out of pictures unless chosen */
const UNSEEN_MODULES = /kink|desire|plot|mind|memor|relationship/i;
/** Modules about what's seen, used by default even when they also hold thoughts (a "Scene and Mind" module) */
const SEEN_MODULES = /scene|photo|picture|look|appearance|outfit|body/i;

/**
 * Whether a zTracker module's notes go to the prompt writer: the user's choice, or by default every module
 * except those about wants, story or thoughts.
 * @param {{ id: string, name: string }} module
 * @param {Record<string, boolean>} [choices] settings.trackerModules
 * @returns {boolean}
 */
export function usesTrackerModule(module, choices = {}) {
    const own = choices?.[module.id];
    const label = `${module.id} ${module.name}`;
    return typeof own === 'boolean' ? own : !UNSEEN_MODULES.test(label) || SEEN_MODULES.test(label);
}

/**
 * The tracker modules zTracker has switched on, in its order. A module that doesn't run by itself after
 * each reply (auto off) is one you run when you choose, such as a body sheet: its latest notes stay valid.
 * @param {any} zTrackerSettings extensionSettings.zTracker
 * @returns {TrackerModule[] | null} null when zTracker keeps no module list
 */
export function getTrackerModules(zTrackerSettings) {
    const modules = zTrackerSettings?.modules;
    if (!Array.isArray(modules)) {
        return null;
    }
    return modules
        .filter(module => module && typeof module.id === 'string' && module.enabled !== false)
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
        .map(module => ({
            id: module.id,
            name: String(module.name || module.id),
            auto: module.auto?.mode !== undefined ? module.auto.mode !== 'none' : module.auto?.enabled !== false,
            // Older zTracker kept the direction in auto.mode
            direction: String((module.auto?.mode !== undefined ? module.auto.mode : module.auto?.direction) || 'both'),
            skipFirst: Number(module.generation?.skipFirstXMessages) || 0,
        }));
}

/**
 * @typedef {{ id: string, name: string, auto: boolean, direction: string, skipFirst: number }} TrackerModule
 *   direction: which messages it runs on by itself: 'responses' (the character's), 'inputs' (yours) or 'both';
 *   skipFirst: it doesn't run on messages before this index
 */

/** Tracker fields a picture needs most: read first, and shortened rather than left out */
const VISUAL_KEYS = /time|date|place|location|setting|scene|weather|light|present|character|people|cloth|outfit|wear|appearance|look|hair|face|expression|mood|stage|position|pose|object/i;

/** Tracker fields a camera can't see (smells, sounds, plans, feelings about the relationship): left out of a picture's notes */
const UNSEEN_KEYS = /scent|smell|sound|senses|breath|pulse|^condition|hunger|thirst|cycle|sore|orgasm|leaning|craving|desire|^need|agenda|unspoken|^next|trust|affection|memor|learned|agreement|thread|turning|offscreen|^view|relationship|^mind$|^cast$/i;

/**
 * An object's fields as "key: value; …", without the ones a camera can't see.
 * @param {Record<string, any>} item
 * @param {number} maxField
 * @returns {string}
 */
function describeObject(item, maxField) {
    return Object.entries(item)
        .filter(([key, v]) => v !== '' && v !== null && v !== undefined && !UNSEEN_KEYS.test(key))
        .map(([key, v]) => {
            if (v && typeof v === 'object' && !Array.isArray(v)) {
                return `${key}: { ${describeObject(v, maxField)} }`;
            }
            const text = Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? JSON.stringify(x) : x)).join(', ') : v;
            return `${key}: ${clip(text, maxField)}`;
        })
        .join('; ');
}

/**
 * @param {unknown} value
 * @param {number} maxField
 * @returns {string}
 */
function formatTrackerField(value, maxField) {
    if (Array.isArray(value)) {
        if (value.every(item => !item || typeof item !== 'object')) {
            return clip(value.filter(item => item !== null && item !== '').join(', '), maxField);
        }
        return value.map((item) => {
            if (!item || typeof item !== 'object') {
                return `\n  - ${clip(item, maxField)}`;
            }
            return `\n  - ${describeObject(item, maxField)}`;
        }).join('');
    }
    if (value && typeof value === 'object') {
        return describeObject(value, maxField);
    }
    return clip(value, maxField);
}

/**
 * Turns a tracker module's value into short "field: value" lines, visual fields first.
 * @param {Record<string, any>} value
 * @param {{ maxLength?: number, maxField?: number }} [limits]
 * @returns {string}
 */
export function formatTracker(value, { maxLength = 6000, maxField = 400 } = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return '';
    }
    const entries = Object.entries(value)
        .filter(([key, v]) => v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length) && !UNSEEN_KEYS.test(key));
    const visual = entries.filter(([key]) => VISUAL_KEYS.test(key));
    const other = entries.filter(([key]) => !VISUAL_KEYS.test(key));
    const lines = [];
    let length = 0;
    for (const [key, field] of [...visual, ...other]) {
        let line = `${key}: ${formatTrackerField(field, maxField)}`;
        const room = maxLength - length;
        if (line.length > room) {
            if (!VISUAL_KEYS.test(key) || room < 80) {
                continue;
            }
            line = clip(line, room);
        }
        lines.push(line);
        length += line.length + 1;
    }
    return lines.join('\n');
}

/**
 * The names a tracker lists as present or as characters.
 * @param {{ value: Record<string, any> }[]} values
 * @returns {string[]}
 */
export function getTrackerNames(values) {
    const names = new Set();
    for (const { value } of values ?? []) {
        for (const [key, field] of Object.entries(value ?? {})) {
            if (!Array.isArray(field) || !/present|character|people/i.test(key)) {
                continue;
            }
            for (const item of field) {
                const name = typeof item === 'string' ? item : item?.name;
                if (typeof name === 'string' && name.trim()) {
                    names.add(name.trim());
                }
            }
        }
    }
    return [...names];
}

/**
 * A person's current outfit from a tracker module that keeps one in tags, such as a photo module: any
 * entry with a name and an outfit field. The latest one wins.
 * @param {{ name: string, value: Record<string, any>, messageId: number }[]} values From findTrackerValues
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {{ outfit: string, messageId: number, module: string } | null}
 */
export function findTrackerOutfit(values, names) {
    const wanted = names.map(name => String(name).trim().toLowerCase()).filter(Boolean);
    const same = (name) => wanted.some(want => want === name || name.startsWith(`${want} `) || want.startsWith(`${name} `));
    /** @type {{ outfit: string, messageId: number, module: string } | null} */
    let best = null;
    const visit = (node, entry, depth) => {
        if (!node || typeof node !== 'object' || depth > 4) {
            return;
        }
        const name = typeof node.name === 'string' ? node.name.trim().toLowerCase() : '';
        const outfit = typeof node.outfit === 'string' ? node.outfit.trim() : '';
        if (name && outfit && same(name) && (!best || entry.messageId > best.messageId)) {
            best = { outfit, messageId: entry.messageId, module: entry.name };
        }
        for (const child of Object.values(node)) {
            visit(child, entry, depth + 1);
        }
    };
    for (const entry of values ?? []) {
        visit(entry.value, entry, 0);
    }
    return best;
}

/** Pieces of clothing, with the words the notes and the tags have for each */
const GARMENTS = [
    /\b(?:dress|gown|sundress|minidress)\b/i, /\b(?:bra|bralette)\b/i, /\b(?:panties|thong|knickers|underwear|g-string)\b/i, /\b(?:boxers?|boxer briefs|briefs|underpants)\b/i,
    /\b(?:jeans|trousers|pants|joggers|sweatpants)\b/i, /\bleggings\b/i, /\bshorts\b/i, /\bskirt\b/i, /\b(?:shirt|t-shirt|tee|blouse)\b/i, /\b(?:sweater|jumper|turtleneck|pullover)\b/i,
    /\bhoodie\b/i, /\b(?:tank top|crop top|top|camisole)\b/i, /\b(?:jacket|blazer|coat)\b/i, /\bbodysuit\b/i, /\b(?:robe|bathrobe)\b/i, /\btowel\b/i, /\b(?:heels|pumps|stilettos)\b/i,
    /\bboots\b/i, /\b(?:shoes|sneakers|trainers|sandals|clogs)\b/i, /\b(?:stockings|thighhighs|tights|pantyhose|fishnets)\b/i, /\b(?:socks|kneehighs)\b/i, /\bscrubs\b/i,
];
/** How someone looks, which a silhouette doesn't show */
const LOOKISH = /\b(?:hair|eyes|skin|freckles|breasts|nipples|areolae|lips|lipstick|makeup|blush|tattoos?|piercings?|beard|stubble|muscular|abs|pubic)\b/i;
/** Glasses, which someone has or hasn't, not sunglasses put on for the sun */
const EYEWEAR = /^(?!.*\bsunglasses\b)(?:[\w-]+ )*(?:glasses|eyeglasses|spectacles|eyewear)$/i;
/** Clothes in the plural: "wears jeans", not "a jeans" */
const PLURAL_CLOTHES = /s$/i;
/**
 * Clothes in words, for a sentence: one tag for each piece, the first (which has its colour).
 * @param {string[]} tags
 * @returns {string} "a blue shirt and black jeans"; empty without clothes
 */
function wearsWords(tags) {
    const seen = new Set();
    const pieces = tags.filter((tag) => {
        const piece = GARMENTS.findIndex(garment => garment.test(tag));
        return piece >= 0 && !seen.has(piece) && Boolean(seen.add(piece));
    }).map(tag => (PLURAL_CLOTHES.test(tag) && !/\b(?:dress|sundress|minidress)$/i.test(tag) ? tag : `${/^[aeiou]/i.test(tag) ? 'an' : 'a'} ${tag}`));
    return pieces.length > 1 ? `${pieces.slice(0, -1).join(', ')} and ${pieces.at(-1)}` : pieces[0] ?? '';
}
/** GARMENTS on the upper body (the rest are below the waist): dress, bra, shirt, sweater, hoodie, top, jacket, bodysuit, robe, towel */
const UPPER_PIECES = [0, 1, 8, 9, 10, 11, 12, 13, 14, 15];
/** A bare body, in view when someone looks down at themselves */
const WORN_IN_VIEW = /^(?:(?:completely )?nude|naked|topless|bottomless)$/i;
/** Clothes that lie somewhere ("green dress on floor") or that no one wears */
const LAID_DOWN = /\b(?:on|over|under|in|beside|off|unworn|discarded|hanging|pile|heap|rack|hanger)\b/i;

/**
 * Place tags without clothes named on their own: "chair, clothes on chair, black slip dress" drew her still half in
 * the dress, as a tag for clothes is worn by whoever is in the picture. Those with where they lie stay.
 * @param {string} place
 * @returns {string}
 */
export function withoutLooseClothes(place) {
    return splitTags(place).filter((tag) => {
        const last = tag.split(/\s+/).at(-1) ?? '';
        return LAID_DOWN.test(tag) || !GARMENTS.some(garment => garment.test(last));
    }).join(', ');
}

/** The notes say a piece is off her: pulled off, dropped, on the floor */
const TAKEN_OFF = /\boff\b(?![-‑])|\b(?:discarded|dropped|removed|gone|shed|tossed|abandoned|missing)\b|\b(?:on|across|over|beside|under) the (?:\w+ )?(?:floor|carpet|rug|chair|sofa|couch|bed|lamp|counter|armrest|tiles)\b/i;
/** ...unless it only hangs that way, or is still on */
const STILL_WORN = /\boff (?:one |her |his |the |a |both )*(?:shoulders?|hips?|arm)\b|\b(?:half|partly|partially|nearly|almost|hanging|not|coming|sliding|slipping) (?:\w+ )?off\b|\bstill (?:on|worn|wearing)\b|\b(?:put|pulled|back) (?:\w+ )?on\b|\b(?:a)?round (?:her|him)\b|\b(?:bunched|hiked up|riding up|rucked up)\b/i;
/** The notes say someone wears nothing */
const WEARS_NOTHING = /^\W*(?:(?:completely|fully|entirely|totally|stark|now)\s+)*(?:nude|naked|nothing(?: (?:at all|on|left))?|none|bare)\W*$/i;

/**
 * What someone wears now, from a sheet or tracker module about the scene: any entry with their name and a clothing
 * field. The latest one wins.
 * @param {{ value: Record<string, any>, messageId: number }[]} values From findTrackerValues
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {string} '' when the notes don't say
 */
export function findClothingNote(values, names) {
    const wanted = names.map(name => String(name).trim().toLowerCase()).filter(Boolean);
    let best = { text: '', messageId: -1 };
    const visit = (node, messageId, depth) => {
        if (!node || typeof node !== 'object' || depth > 4) {
            return;
        }
        const name = typeof node.name === 'string' ? node.name.trim().toLowerCase() : '';
        if (name && wanted.some(want => want === name || name.startsWith(`${want} `) || want.startsWith(`${name} `))) {
            const [, text] = Object.entries(node).find(([key, field]) => typeof field === 'string' && field.trim() && /^(?:clothing|clothes|attire|wearing|outfit)$/i.test(key)) ?? [];
            if (text && messageId > best.messageId) {
                best = { text: text.trim(), messageId };
            }
        }
        for (const child of Object.values(node)) {
            visit(child, messageId, depth + 1);
        }
    };
    for (const entry of values ?? []) {
        visit(entry.value, entry.messageId, 0);
    }
    return best.text;
}

/**
 * An outfit without what the scene notes say is off: the writer keeps the last picture's outfit line, so a dress
 * "pulled off over her head and dropped" stayed on her, bunched at the waist, in the next picture.
 * @param {string} outfit The writer's outfit tags
 * @param {string} clothing The notes' words for what they wear (see findClothingNote)
 * @param {string} [said] The photo's description, and what the message says before it: a piece put back on stays
 * @returns {string}
 */
export function dropTakenOff(outfit, clothing, said = '') {
    const clauses = text => String(text ?? '').split(/[;,.\n]|\s[—–-]\s|\bbut\b/).map(part => part.trim()).filter(Boolean);
    const isOff = clause => TAKEN_OFF.test(clause) && !STILL_WORN.test(clause);
    const notes = clauses(clothing);
    const worn = [...notes, ...clauses(said)].filter(clause => !isOff(clause)).join('; ');
    const off = notes.filter(isOff).join('; ');
    const gone = GARMENTS.filter(garment => garment.test(off) && !garment.test(worn));
    const bare = notes.length > 0 && WEARS_NOTHING.test(notes[0]) && !GARMENTS.some(garment => garment.test(worn));
    const tags = splitTags(outfit);
    if (bare && !tags.some(tag => /^(?:completely )?(?:nude|naked)$/i.test(tag))) {
        return ['nude', ...tags.filter(tag => !GARMENTS.some(garment => garment.test(tag)) && !/^(?:topless|bottomless)\b/i.test(tag))].join(', ');
    }
    const kept = tags.filter(tag => !gone.some(garment => garment.test(tag)));
    return kept.length === tags.length ? String(outfit ?? '') : kept.join(', ');
}

/**
 * A person's looks in this chat from a sheet that keeps them in tags, such as the Looks sheet: any entry with
 * a name and a looks field (and undressed). The latest one wins.
 * @param {{ name: string, value: Record<string, any>, messageId: number }[]} values
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {{ looks: string, undressed: string, messageId: number } | null}
 */
export function findTrackerLooks(values, names) {
    const wanted = names.map(name => String(name).trim().toLowerCase()).filter(Boolean);
    const same = (name) => wanted.some(want => want === name || name.startsWith(`${want} `) || want.startsWith(`${name} `));
    /** @type {{ looks: string, undressed: string, messageId: number } | null} */
    let best = null;
    const visit = (node, entry, depth) => {
        if (!node || typeof node !== 'object' || depth > 4) {
            return;
        }
        const name = typeof node.name === 'string' ? node.name.trim().toLowerCase() : '';
        const looks = typeof node.looks === 'string' ? node.looks.trim() : '';
        if (name && looks && same(name) && (!best || entry.messageId > best.messageId)) {
            best = { looks, undressed: typeof node.undressed === 'string' ? node.undressed.trim() : '', messageId: entry.messageId };
        }
        for (const child of Object.values(node)) {
            visit(child, entry, depth + 1);
        }
    };
    for (const entry of values ?? []) {
        visit(entry.value, entry, 0);
    }
    return best;
}

/**
 * A Looks record without a person's entry, so it's written afresh: when their card was changed.
 * @param {Record<string, any>} value The record, { people: [{ name, looks, undressed }] }
 * @param {string[]} names The person's names (see getNameVariants)
 * @returns {Record<string, any> | null} null when it has no entry for them
 */
export function withoutLooks(value, names) {
    const wanted = names.map(name => String(name).trim().toLowerCase()).filter(Boolean);
    const same = (name) => wanted.some(want => want === name || name.startsWith(`${want} `) || want.startsWith(`${name} `));
    const people = Array.isArray(value?.people) ? value.people : [];
    const kept = people.filter(person => !same(String(person?.name ?? '').trim().toLowerCase()));
    return kept.length === people.length ? null : { ...value, people: kept };
}

/**
 * @typedef {{ keys?: string[], key?: string[], comment?: string, content?: string, disable?: boolean, enabled?: boolean }} LoreEntry
 */

/**
 * The lorebook entries that a picture's description or the people in the scene trigger: an entry counts
 * when one of its keys is named in the description, or names someone present.
 * @param {LoreEntry[]} entries
 * @param {{ description: string, names?: string[], max?: number }} options
 * @returns {{ title: string, content: string }[]}
 */
export function findLoreEntries(entries, { description, names = [], max = 5 }) {
    const found = [];
    for (const entry of entries ?? []) {
        if (!entry || entry.disable || entry.enabled === false || !String(entry.content ?? '').trim()) {
            continue;
        }
        const keys = (Array.isArray(entry.keys) ? entry.keys : (Array.isArray(entry.key) ? entry.key : []))
            .map(key => String(key).trim())
            .filter(key => key.length > 1 && !key.startsWith('/'));
        const hit = keys.some(key => mentionsName(description, key) || names.some(name => mentionsName(name, key) || mentionsName(key, name)));
        if (hit) {
            found.push({ title: String(entry.comment || keys[0] || 'Lorebook'), content: String(entry.content).trim() });
        }
        if (found.length >= max) {
            break;
        }
    }
    return found;
}

/**
 * Whether the text names someone with their name as written, capital and all: "Julian" counts, and so does
 * "Julian's", but "the apartment" doesn't name a lorebook entry called The Apartment.
 * @param {string} text
 * @param {string} name
 * @returns {boolean}
 */
function namesExactly(text, name) {
    const trimmed = String(name ?? '').trim();
    if (!trimmed) {
        return false;
    }
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u').test(String(text));
}

/**
 * The side characters a picture's description names, from a card's lorebook and the cast tags the card
 * carries. A lorebook entry counts only when the description names it by its title (Julian), not by its
 * other keys ("match", "the bar"), so places and notes stay out.
 * @param {LoreEntry[]} entries
 * @param {{ description: string, cast?: string[], exclude?: string[], max?: number }} options
 *   cast: the names the card carries tags for; exclude: names that are someone else (the cards, you)
 * @returns {{ name: string, text: string }[]} name: as the cast, or else the entry's title, gives it;
 *   text: the entry, '' for cast tags without one
 */
export function findNamedPeople(entries, { description, cast = [], aliases = {}, onlyCast = false, exclude = [], max = 4 }) {
    const excluded = (name) => exclude.some(other => getNameVariants(other).some(variant => variant.toLowerCase() === name.toLowerCase()));
    // Each one the card carries tags for, by every name they go by (Narberal Gamma is also Nabe)
    const others = (name) => (Array.isArray(aliases?.[name]) ? aliases[name] : []).map(String).filter(Boolean);
    const namesOf = (name) => [...getNameVariants(name), ...others(name).flatMap(alias => getNameVariants(alias))];
    /** @type {Map<string, { name: string, text: string }>} */
    const found = new Map();
    for (const name of cast) {
        if (namesOf(name).some(variant => namesExactly(description, variant)) && !excluded(name)) {
            found.set(name.toLowerCase(), { name, text: '' });
        }
    }
    for (const entry of entries ?? []) {
        const content = String(entry?.content ?? '').trim();
        if (!entry || entry.disable || entry.enabled === false || !content) {
            continue;
        }
        const keys = (Array.isArray(entry.keys) ? entry.keys : (Array.isArray(entry.key) ? entry.key : [])).map(key => String(key).trim());
        const variants = getNameVariants(String(entry.comment || keys[0] || ''));
        const named = cast.find(name => [...variants, ...keys].some(word => namesOf(name).some(own => own.toLowerCase() === word.toLowerCase())));
        // A narrator's lorebook tells of places, peoples and magic as well as people: only the ones it carries tags
        // for are people, and their entry tells the writer about them when they're in it, by any of their names
        if (onlyCast) {
            const person = named ? found.get(named.toLowerCase()) : null;
            if (person && !person.text) {
                person.text = content;
            }
            continue;
        }
        // A title that joins things ("Phone & Apps", "Rules and Setting") is a topic, not someone: "Phone screenshot
        // of the chat" made a person called Phone
        if (!named && /\s(?:&|and|\+|\/)\s/i.test(String(entry.comment || keys[0] || ''))) {
            continue;
        }
        if (!variants.some(variant => namesExactly(description, variant))) {
            continue;
        }
        const name = named ?? variants[1] ?? variants[0];
        if (!excluded(name)) {
            found.set(name.toLowerCase(), { name, text: content });
        }
    }
    return [...found.values()].slice(0, max);
}

/**
 * The base prompt a card carries for someone, for a model type: tags for every tag model (a string, or
 * { tags, undressed }), or sentences for a natural-language one ({ natural }). Looks that only show
 * undressed are moved out of the tags, as with a written base prompt.
 * @param {unknown} looks
 * @param {string} style
 * @returns {{ base: string, undressed: string } | null} null when the card carries none for this kind of model
 */
export function readCarriedLooks(looks, style) {
    /** @type {any} */
    const given = typeof looks === 'string' ? { tags: looks } : (looks && typeof looks === 'object' && !Array.isArray(looks) ? looks : null);
    if (!given) {
        return null;
    }
    if (STYLE_PRESETS[style]?.format === 'natural') {
        const text = String(given.natural ?? '').trim();
        return text ? { base: text, undressed: '' } : null;
    }
    const tags = String(given.tags ?? '').trim();
    if (!tags) {
        return null;
    }
    const split = splitUndressedLooks(fixLookTags(tags));
    const undressed = [...new Set([...splitTags(fixLookTags(String(given.undressed ?? ''))), ...splitTags(split.undressed)])].join(', ');
    return { base: split.dressed, undressed };
}

/**
 * The form someone a card carries tags for is in (people.Name.forms: [{ label, when, tags, ... }], such as a demon form):
 * the one asked for by its label, or else the first whose words the description has; null for their usual look.
 * @param {unknown} looks What the card carries for them
 * @param {string} description
 * @param {string} [label] A form asked for by its label (from a saved "Name (label)")
 * @returns {{ label: string, [key: string]: unknown } | null}
 */
export function pickLookForm(looks, description, label = '') {
    /** @type {any[]} */
    const forms = looks && typeof looks === 'object' && Array.isArray(/** @type {any} */ (looks).forms) ? /** @type {any} */ (looks).forms : [];
    const usable = forms.filter(form => form && typeof form === 'object' && String(form.label ?? '').trim());
    if (label) {
        return usable.find(form => String(form.label).trim().toLowerCase() === label.trim().toLowerCase()) ?? null;
    }
    const text = String(description ?? '');
    return usable.find(form => splitTags(String(form.when ?? '')).some((word) => {
        const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text);
    })) ?? null;
}

/** A chest-size tag */
const CHEST_TAG = /^(?:flat chest|(?:small|medium|large|huge|gigantic)\s+breasts)$/i;

/**
 * Someone's look for a picture when they have a base prompt and the chat's Looks sheet has them too. The base
 * prompt is how they look, word for word: the Looks sheet only fills what it leaves out, a chest size and
 * what shows undressed, so their look stays as set whatever the sheet says about hair, eyes or skin.
 * @param {string} base The base prompt
 * @param {string} undressed The base prompt's own undressed looks
 * @param {{ base: string, undressed: string } | null} looks The Looks sheet's entry (see readCarriedLooks)
 * @param {string} style
 * @returns {{ base: string, undressed: string }}
 */
export function fillFromLooks(base, undressed, looks, style) {
    if (!looks || STYLE_PRESETS[style]?.format === 'natural') {
        return { base, undressed };
    }
    const tags = splitTags(base);
    const ownChest = tags.some(tag => CHEST_TAG.test(tag));
    const chest = ownChest ? '' : splitTags(looks.base).find(tag => CHEST_TAG.test(tag)) ?? '';
    // Its shape (sagging, perky) with it, unless the base prompt gives one or sizes the chest itself
    const shape = ownChest || tags.some(tag => BREAST_SHAPE.test(tag)) ? '' : splitTags(looks.base).find(tag => BREAST_SHAPE.test(tag)) ?? '';
    // Undressed looks it may add: those on a part of the body, not marks the card doesn't give (moles, scars)
    const bare = splitTags(undressed).length ? undressed : splitTags(looks.undressed).filter(tag => undressedPart(tag)).join(', ');
    const added = [chest, shape].filter(Boolean);
    if (added.length) {
        // Before a closing sentence, if the base prompt has one
        const sentence = sentenceStart(tags);
        tags.splice(sentence < 0 ? tags.length : sentence, 0, ...added);
    }
    return { base: added.length ? tags.join(', ') : base, undressed: bare };
}

/**
 * The side characters' looks a card carries, by name: "Name: tags" lines, or an object by name whose
 * values readCarriedLooks reads.
 * @param {unknown} cast
 * @returns {Record<string, unknown>}
 */
export function readCarriedCast(cast) {
    if (typeof cast === 'string') {
        /** @type {Record<string, unknown>} */
        const found = {};
        for (const line of cast.split(/\r?\n/)) {
            const match = line.match(/^\s*([^:\n]{1,60}?)\s*:\s*(\S.*)$/);
            if (match) {
                found[match[1]] = match[2].trim();
            }
        }
        return found;
    }
    return cast && typeof cast === 'object' && !Array.isArray(cast) ? { .../** @type {object} */ (cast) } : {};
}

/** Tag models only know real Danbooru tags: a fancy colour word such as chestnut gets drawn as the nearest thing it resembles. */
const DANBOORU_WORDS = 'Use only real Danbooru tags: write colours plainly (brown hair, not chestnut hair; blonde hair, not honey hair; green eyes, not jade eyes), '
    + 'and hair length as the character sheet gives it, in Danbooru\'s terms: short hair (above the shoulders), medium hair (shoulder-length, to the collarbones), '
    + 'long hair (down the back), very long hair (past the waist). Hair being loose or messy doesn\'t make it longer.';

/** Hair words tag models don't know, by the Danbooru tag they mean (Illustrious draws chestnut hair orange) */
const HAIR_WORDS = {
    'brown hair': ['chestnut', 'chestnut brown', 'chocolate', 'chocolate brown', 'caramel', 'mocha', 'coffee', 'hazel', 'hazelnut', 'walnut', 'cinnamon', 'brunette'],
    'blonde hair': ['honey', 'honey blonde', 'golden', 'golden blonde', 'sandy', 'sandy blonde', 'dirty blonde', 'wheat', 'ash blonde', 'blond'],
    'black hair': ['raven', 'raven black', 'jet black', 'ebony'],
    'orange hair': ['ginger', 'copper'],
};
const HAIR_FIXES = Object.entries(HAIR_WORDS).map(([tag, words]) => {
    const alternatives = [...words].sort((a, b) => b.length - a.length).map(word => word.replace(/ /g, '[ -]')).join('|');
    return /** @type {[RegExp, string]} */ ([new RegExp(`\\b(?:${alternatives})\\s+hair\\b`, 'gi'), tag]);
});
const SHOULDER_LENGTH = /\bshoulder[ -]length\s+(?:([a-z]+)\s+)?hair\b/gi;
/** Sex words that aren't Danbooru tags, by the tag they mean: a tag model draws nothing for a word it doesn't know (a "cumshot" with no cum) */
const ACT_WORDS = {
    ejaculation: ['cumshot', 'cum shot', 'cumming', 'ejaculating', 'money shot'],
    'cum in pussy': ['creampie', 'cream pie', 'cum inside', 'internal cumshot'],
    fellatio: ['blowjob', 'blow job', 'sucking cock', 'sucking dick'],
    paizuri: ['titjob', 'tit job', 'titfuck', 'tit fuck', 'boobjob', 'boob job'],
    irrumatio: ['face fucking', 'face fuck', 'facefuck', 'facefucking', 'throat fucking', 'throatfuck', 'mouth fucking'],
    anilingus: ['rimming', 'rimjob', 'rim job', 'ass licking', 'licking ass', 'licking anus', 'analingus', 'anallingus'],
    footjob: ['foot job', 'feetjob', 'feet job'],
    'testicle sucking': ['ball sucking', 'balls sucking', 'sucking balls', 'ball licking', 'licking balls', 'balls licking'],
    doggystyle: ['doggy style', 'doggy-style', 'doggy'],
    cum: ['semen', 'sperm', 'jizz'],
    facial: ['cum facial', 'facial cumshot'],
    // (a red nose is a clown's round one to a tag model; a cold or flushed one is nose blush)
    'nose blush': ['red nose', 'pink nose', 'cold nose'],
    // Kisses Danbooru has no tag for ("kissing jaw"), by the nearest one it has (a jaw with his face cropped off is his neck: see croppedMan)
    kiss: ['kissing lips', 'kissing mouth', 'lip kiss', 'mouth kiss', 'making out', 'mid-kiss', 'mid kiss'],
    'kissing cheek': ['cheek kiss', 'kissing jaw', 'kissing jawline', 'kissing chin', 'jaw kiss', 'chin kiss'],
    'kissing neck': ['neck kiss', 'neck kissing', 'kissing throat'],
    'kissing forehead': ['forehead kiss'],
};
const ACT_FIXES = new Map(Object.entries(ACT_WORDS).flatMap(([tag, words]) => words.map(word => [word, tag])));
/** A look someone doesn't have: tag models read "no piercings" as piercings, so such tags are dropped */
/** A field the writer left empty in its own words (a base prompt's "NONE"): no tag at all */
const PLACEHOLDER_TAG = /^(?:none|n\/a|na|null|undefined|unknown|nothing|empty|-+)$/i;
/** Who is on top, with no one named: next to missionary, "on top" put her on him (one picture of three; without it none) */
const ON_TOP_ALONE = /^(?:on top|(?:boy|man|guy|male) on top|on top of her|lying on top)$/i;
const ABSENT_LOOK = /^(?:no|without)\s+(?:visible\s+)?(?:piercings?|tattoos?|scars?|make-?up|freckles|moles?|glasses|eyewear|jewel(?:le)?ry|earrings?|marks?|blemishes|birthmarks?|beard|facial hair|body hair|accessories)$/i;
/** Something the writer says isn't shown ("no explicit nudity visible", "nothing explicit"), which the model draws anyway */
const ABSENT_SHOWING = /^(?:no|not|nothing|without|zero|non)\b.*\b(?:nud(?:e|ity)|naked|explicit|nsfw|nipples?|genitals?|pussy|penis|private parts)\b|\bnothing explicit\b|\b(?:not|never) (?:shown|visible)\b/i;

/** A bodysuit that does cover the legs, as Danbooru means it */
const CATSUIT = /\b(?:latex|leather|rubber|spandex|vinyl|pvc|full[- ]body|catsuit|plug ?suit|zip\w*|armou?r\w*|superhero\w*|sci-fi|stealth|diving|racing)\b/i;
/** What tells a bodysuit is worn as a top or as lingerie: what goes over it, its poppers, its fabric */
const TOP_BODYSUIT = /\b(?:jeans|skirt|shorts|trousers|pants|poppers|snaps|lace|lacy|sheer|mesh|satin|silk|lingerie|thong|bare legs|leotard)\b/i;

/**
 * A fashion bodysuit (worn with jeans or a skirt, closed with poppers, or lingerie) becomes a leotard, Danbooru's
 * word for it: its bodysuit covers the legs to the ankles, and with her jeans off the model drew a red catsuit.
 * @param {string} text Tags, a closing sentence, or an outfit
 * @param {string} [about] The photo's description, the message and what they wore before
 * @returns {string}
 */
export function fixBodysuit(text, about = '') {
    const written = String(text ?? '');
    return CATSUIT.test(written) || !TOP_BODYSUIT.test(`${written}. ${about}`) ? written : written.replace(/\bbodysuit\b/gi, 'leotard');
}

/** A hand or arm on something behind them holds them up; arm behind back is one held behind it, as if tied */
const PROPPED_ON_ARM = /\b(?:brac\w+|lean\w*(?: back)?|prop\w+|resting|planted|flat)\b[^.;,]{0,30}\b(?:on|behind)\b|\b(?:hands?|arms?|elbows?)\b[^.;,]{0,20}\b(?:braced|planted|flat|propped)\b/i;

/**
 * An arm braced behind them as arm support, not arm behind back.
 * @param {string} prompt
 * @param {string} about The photo's description or the message
 * @returns {string}
 */
export function fixArmSupport(prompt, about) {
    return PROPPED_ON_ARM.test(String(about ?? '')) ? splitTags(prompt).map(tag => (/^arms? behind back$/i.test(tag) ? 'arm support' : tag)).join(', ') : String(prompt ?? '');
}

/**
 * Turns hair words tag models don't know into the Danbooru tags they mean (chestnut hair → brown hair,
 * shoulder-length hair → medium hair) and sex words into theirs (cumshot → ejaculation), then drops repeated tags, looks someone doesn't have (no piercings)
 * and what the picture isn't to show (no explicit nudity): tag models draw every word they're given.
 * @param {string} prompt
 * @returns {string}
 */
export function fixLookTags(prompt) {
    let text = String(prompt ?? '').replace(SHOULDER_LENGTH, (_, colour) => (colour ? `medium hair, ${colour} hair` : 'medium hair'));
    for (const [pattern, tag] of HAIR_FIXES) {
        text = text.replace(pattern, tag);
    }
    const seen = new Set();
    // Two women, one on the other: she stays on top (without a tag for it they lay side by side)
    const counts = text.split(',').filter(part => COUNT_TAG.test(part.trim())).join(' ');
    if (/\b(?:[2-9]|\d\d)\+?girls\b/i.test(counts) && !/boy/i.test(counts)) {
        text = text.split(',').map(part => (/^(?:on top|on top of her|lying on top)$/i.test(part.trim()) ? ' girl on top, lying on person' : part)).join(',');
    }
    const parts = dropTags(text.split(',').map(part => part.trim()), part => ABSENT_LOOK.test(part) || ABSENT_SHOWING.test(part) || PLACEHOLDER_TAG.test(part) || ON_TOP_ALONE.test(part))
        .map(part => ACT_FIXES.get(part.toLowerCase()) ?? part);
    return parts.filter((part) => {
        const key = part.toLowerCase();
        if (!part || seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    }).join(', ');
}

/** What a model tends to drift to from each look, for the negative prompt */
const LOOK_GUARDS = [
    ['brown hair', ['red hair', 'orange hair']],
    ['blonde hair', ['orange hair']],
    ['medium hair', ['long hair', 'very long hair']],
    ['short hair', ['very long hair']],
    // Breasts grow: sagging breasts and the weight LoRAs, trained on big ones, drew large as huge
    ['flat chest', ['medium breasts', 'large breasts', 'huge breasts', 'gigantic breasts']],
    ['small breasts', ['large breasts', 'huge breasts', 'gigantic breasts']],
    ['medium breasts', ['large breasts', 'huge breasts', 'gigantic breasts']],
    ['large breasts', ['huge breasts', 'gigantic breasts']],
    ['huge breasts', ['gigantic breasts']],
];

/**
 * Negative tags that keep a picture's hair as the prompt says: brown hair keeps red and orange out, medium
 * hair keeps long hair out. A guard is skipped when someone in the picture does have that hair. Eyes get none:
 * eye colours in the negative prompt made models draw glowing, blank eyes.
 * @param {string} prompt
 * @returns {string[]}
 */
export function getLookGuards(prompt) {
    const text = String(prompt ?? '').toLowerCase();
    const has = tag => new RegExp(`(^|[^a-z])${tag}([^a-z]|$)`).test(text);
    const guards = [];
    const add = (tag) => {
        if (!has(tag) && !guards.includes(tag)) {
            guards.push(tag);
        }
    };
    for (const [look, avoid] of LOOK_GUARDS) {
        if (has(look)) {
            avoid.forEach(add);
        }
    }
    return guards;
}

/**
 * Negative tags for what the user sees through their own eyes: as a man, his own face isn't in it, unless
 * another man is in view (whose face would go too).
 * @param {'female' | 'male' | ''} viewer The user's gender, from their persona
 * @param {('female' | 'male' | '')[]} others The genders of the people in view
 * @returns {string[]}
 */
export function getViewerGuards(viewer, others) {
    return viewer === 'male' && !others.includes('male') ? ['male face'] : [];
}

/** A mark on someone's skin, by the words that tell of it in the story */
const MARK_WORDS = [
    [/^(?:red )?hand ?prints?(?: on \w+)?$/i, /\bhand ?prints?\b|\b(?:spank|slap|smack)\w*/i],
    [/^(?:hickeys?|love bites?|kiss marks?|neck marks?)$/i, /\bhickeys?\b|\blove bites?\b|\bmarks?\b|\bkiss(?:ed)? mark|\bsuck\w* (?:on |at )?(?:her|his|my|your) neck/i],
    [/^(?:bite ?marks?|teeth marks?)$/i, /\bbit\w*|\bteeth\b/i],
    [/^(?:bruis\w*|scratch(?:es)?|scratch marks?|nail marks?|red marks?|marks on skin)$/i, /\bbruis\w*|\bscratch\w*|\bnails?\b|\bmarks?\b|\bspank\w*|\bslap\w*/i],
];

/**
 * A prompt without marks the story doesn't have: the writer adds "handprint, bite mark" to a rough scene on its own,
 * told not to, and they show in that picture and never again.
 * @param {string} prompt
 * @param {string} about The description, the message and the scene notes
 * @returns {string}
 */
export function withoutInventedMarks(prompt, about) {
    const told = String(about ?? '');
    return dropTags(splitTags(prompt), tag => MARK_WORDS.some(([mark, words]) => mark.test(tag) && !words.test(told))).join(', ');
}

/**
 * Marks from spanking or gripping (a handprint, bruises, scratches) in a close or upper-body picture whose description
 * doesn't name them: they belong on her ass, hips, thighs or wrists, and the bare tag drew them on whatever skin was in
 * the frame (a handprint on Paula's chest, a bruise on her shoulder, 2026-12-17). A hickey stays: her neck is there.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function marksOutOfView(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^(?:upper body|close-up|portrait|face focus)$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const told = `${description ?? ''} ${(start < 0 ? [] : all.slice(start)).join(' ')}`;
    const mark = /^(?:(?:red )?hand ?prints?|spanked|bruis\w*|fingertip bruising|finger marks?|scratch(?:es)?|scratch marks?|nail marks?|red marks?|marks on skin)$/i;
    if (/\bhand ?prints?\b|\bbruis\w*|\bscratch\w*|\bmarks?\b|\bspank\w*|\bslap\w*/i.test(told) || !tags.some(tag => mark.test(tag))) {
        return String(prompt ?? '');
    }
    return [...tags.filter(tag => !mark.test(tag)), ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * Shoes in a picture that doesn't reach her feet: "silver high heels" in an upper-body shot from above drew two heels
 * floating either side of her (Tash, 2026-12-17). What isn't seen isn't there; a picture of her feet or legs keeps them.
 * @param {string} prompt
 * @returns {string}
 */
export function shoesOutOfView(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const close = tags.some(tag => /^(?:upper body|portrait|close-up|face focus)$/i.test(tag));
    const feet = tags.some(tag => /^(?:full body|feet|foot focus|soles|legs|thighs|cowboy shot|wide shot|shoe soles|feet up|toes|from below|kneeling on floor)$/i.test(tag));
    if (!close || feet) {
        return String(prompt ?? '');
    }
    const shoe = /^(?:[\w-]+ )*(?:high heels|heels|stilettos?|pumps|shoes|boots|sneakers|sandals|loafers|flats|footwear)$/i;
    if (!tags.some(tag => shoe.test(tag))) {
        return String(prompt ?? '');
    }
    return [...tags.filter(tag => !shoe.test(tag)), ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * Negative tags for marks the image model adds on its own: a red handprint where a hand holds her (on the
 * hips in sex from behind), unless the prompt asks for one.
 * @param {string} prompt
 * @returns {string[]}
 */
export function getMarkGuards(prompt) {
    const text = String(prompt ?? '');
    const guards = /\bhand ?prints?\b/i.test(text) ? [] : ['handprint'];
    // Cum as much as there'd be: anime models flood it, and pour a stream out of her that reads as squirting
    const cum = /\b(?:cum|cumdrip|facial|after vaginal)\b|(?<!female )\bejaculation\b/i.test(text);
    // (only cum inside her and running out: on her face or breasts, without it there was hardly any left to see)
    if (/\b(?:cum in pussy|cum in ass|cumdrip|after vaginal|after anal)\b/i.test(text) && !/\b(?:excess(?:ive)? cum|bukkake|cum bath|cum pool)\b/i.test(text)) {
        guards.push('excessive cum');
    }
    // ...and splashed where it landed, not one rope from his tip to her lips
    if (cum && !/\bcum (?:string|bridge)\b/i.test(text)) {
        guards.push('cum string');
    }
    // His finish on her: one rope at a time, thick and opaque, not a spray of streams or watery splashes, and his cock
    // clean (the user's call)
    if (/\b(?:facial|cum on (?:face|breasts?|chest|stomach|belly|body|tongue|hair)|cum in mouth)\b/i.test(text)) {
        // (not "translucent" or "droplets": its thin edges are see-through and its drips hang in drops)
        guards.push('cum splatter', 'spray', 'multiple streams', 'watery', 'projectile cum');
        if (!/\b(?:pulling out|cum on penis|used condom|ctrail_a|cum in pussy|cum in ass|fellatio|deepthroat|cum in mouth)\b/i.test(text)) {
            guards.push('cum on penis');
        }
    }
    if (/\b(?:pussy|vaginal|cumdrip|orgasm)\b/i.test(text) && !/\bfemale ejaculation\b/i.test(text)) {
        guards.push('female ejaculation');
    }
    // A soft penis stays soft
    if (/\bflaccid\b/i.test(text) && !/\berection\b/i.test(text)) {
        guards.push('erection');
    }
    return guards;
}

/** Acts that need her bare between the legs */
const BARE_ACT = /^(?:sex|vaginal|anal|cunnilingus|anilingus|facesitting|sitting on face|guided penetration|fingering|pussy|spread pussy|pussy juice|cum in pussy)$/i;
/** Underwear, and what's worn over it, that an act pulls aside or down; torn, aside, pulled or down already stays */
const UNDERWEAR = /^(?:[\w-]+ )*(?:panties|underwear|thong|knickers|g-string)$/i;
const OVER_UNDERWEAR = [
    [/^(?:[\w-]+ )*(?:pants|trousers|jeans|sweatpants|joggers|pajama bottoms|pajama pants|pyjama bottoms|pyjama pants|slacks)$/i, 'pants pull'],
    [/^(?:[\w-]+ )*shorts$/i, 'shorts pull'],
    [/^(?:[\w-]+ )*(?:leggings|pantyhose|tights)$/i, 'pantyhose pull'],
];
const MOVED = /\b(?:aside|pull|pulled|down|torn|lift|lifted|around|off|removed|no)\b/i;

/**
 * His mouth on her breast, sucking hard, not licking: the plain tags drew him barely touching it with his tongue, and
 * "his mouth sealed over her nipple" alone gave the breast to her own mouth. Naming his head, his face buried in it,
 * five of five were him digging in (Tsubame, MiaoMiao and Anima Flat, in his view and from above).
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function suckingHard(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^(?:breast sucking|nipple sucking|sucking nipple|sucking nipples)$/i.test(tag)) || !tags.some(tag => /^\d*boys?$|^1boy$/i.test(tag))
        || tags.some(tag => /^(?:self breast sucking|breastfeeding)$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const kept = tags.filter(tag => !/^(?:nipple licking|licking nipple|licking nipples|licking breast)$/i.test(tag));
    const said = "The man's head is at her breast, his face buried deep in it, his lips sealed around her nipple sucking hard, her soft breast squashed out around his face.";
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start)), said].join(', '), negative: ['self breast sucking', 'licking', 'tongue out'] };
}

/**
 * Resting on her side in his view, nothing going on: the model turned her ass and pussy to the camera every time (with
 * or without her wetness tags). Her upper body, facing him, four of four. Runs after the sex heat: her wetness goes.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function restingFront(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = (/** @type {RegExp} */ re) => tags.some(tag => re.test(tag));
    if (!has(/^pov$/i) || has(/^female pov$/i) || !has(/^(?:on side|lying on side)$/i) || has(REST_ACT) || has(/^(?:upper body|portrait|close-up)$/i)) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const kept = tags.filter(tag => !/^(?:pussy|pussy juice|wet pussy|pussy juice drip|pussy juice trail)$/i.test(tag));
    kept.push(...['upper body', 'facing viewer'].filter(tag => !kept.includes(tag)));
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start))].join(', '), negative: ['ass', 'ass focus', 'from behind'] };
}
/** What she's doing that needs more of her than her upper body */
const REST_ACT = /^(?:sex|vaginal|anal|penis|fellatio|handjob|paizuri|footjob|cunnilingus|fingering|masturbation|spread legs|spread pussy|ass|ass focus|cum in pussy|cumdrip)$/i;

/**
 * Riding him on a bench, chair or couch, seen from the side: "cowgirl position" laid him flat on the bench, four of four.
 * Him sitting up, her astride his lap, three of four.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function seatedRide(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = (/** @type {RegExp} */ re) => tags.some(tag => re.test(tag));
    const seat = tags.find(tag => /^(?:bench|park bench|chair|couch|sofa|armchair|stool)$/i.test(tag));
    if (!seat || has(/^(?:pov|female pov)$/i) || !has(/^(?:cowgirl position|straddling)$/i) || has(/^(?:reverse cowgirl position|reverse cowgirl|on back|lying|lying on back)$/i)) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const riding = has(/^cowgirl position$/i);
    const kept = tags.filter(tag => !/^cowgirl position$/i.test(tag));
    // (still sex without "cowgirl position": with no other act tag the condom went, Elena on the bench)
    kept.push(...['sitting on lap', 'upright straddle', ...(riding && !has(SEX_SHOWN) ? ['sex'] : [])].filter(tag => !kept.includes(tag)));
    const said = `He sits upright on the ${seat.replace(/^park /i, '')} with his back against it, and she straddles his lap facing him.`;
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start)), said].join(', '), negative: [`lying on ${seat.replace(/^park /i, '')}`, 'lying'] };
}

/** Where she's walking to, with her back to the camera, and what that room looks like ahead of her */
// (any wording that sends her there: "her legs carrying her toward the bathroom" had no walking verb near it)
const HEADING_TO = /\b(?:to|toward|towards|into|for)\s+(?:the |his |her |their )?(bathroom|shower|kitchen|hallway|hall|living room|lounge|balcony|front door|door|doorway)\b/i;
/** Him walking after her, in his own view */
const HE_WALKS = /\b(?:walk(?:s|ing)?|follow(?:s|ing)?|trail(?:s|ing)?|on (?:my|his) feet|step(?:s|ping)? (?:after|behind))\b/i;
const HER_BACK = /^(?:from behind|back|walking away|looking back|looking over shoulder|over shoulder|ass|back to viewer)$/i;
const ROOM_AHEAD = {
    bathroom: { tags: ['open door', 'bathroom', 'tile wall', 'tile floor'], said: 'Ahead of her the bathroom door stands open, white tiles and bright light beyond it.' },
    shower: { tags: ['open door', 'bathroom', 'shower', 'tile wall'], said: 'Ahead of her the bathroom door stands open, the shower and white tiles beyond it.' },
    kitchen: { tags: ['doorway', 'kitchen'], said: 'Ahead of her is the doorway to the kitchen.' },
    hallway: { tags: ['doorway', 'hallway'], said: 'Ahead of her is the doorway out to the hallway.' },
    'living room': { tags: ['doorway', 'living room'], said: 'Ahead of her is the doorway to the living room.' },
    balcony: { tags: ['balcony door', 'balcony'], said: 'Ahead of her is the door out to the balcony.' },
    door: { tags: ['door', 'doorway'], said: 'Ahead of her is the door.' },
};
const BEHIND_HIM = /^(?:bedroom|bed|on bed|bedspread|[\w-]+ bedspread|bed sheet|[\w-]+ bed sheets?|pillows?|headboard|blanket|[\w -]+ on (?:the )?bed|bedside|nightstand|bedside table)$/i;

/**
 * Walking away from the camera toward another room, that room is ahead of her and the one she's leaving is behind
 * him: the place carried over from the bed ("bedroom, bed, pillow, condom on bed") put the bed in front of her, and
 * she seemed to be walking into the bedroom on her way to the bathroom (the user's catch).
 * @param {string} prompt
 * @param {string} [description] the picture's own description
 * @returns {{ prompt: string, negative: string[] }}
 */
export function towardRoom(prompt, description = '', doing = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    const said = `${description ?? ''} ${doing ?? ''} ${rest.join(', ')}`;
    const room = said.match(HEADING_TO)?.[1]?.toLowerCase().replace(/^hall$/, 'hallway').replace(/^lounge$/, 'living room').replace(/^(?:front door|doorway)$/, 'door');
    const away = tags.some(tag => HER_BACK.test(tag)) || /\b(?:her back to (?:him|me|you|the camera)|walks? away from (?:him|me|you)|from behind)\b/i.test(said);
    if (!room || !ROOM_AHEAD[room] || !away) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const ahead = ROOM_AHEAD[room];
    const left = tags.some(tag => BEHIND_HIM.test(tag));
    const kept = tags.filter(tag => !BEHIND_HIM.test(tag));
    kept.push(...ahead.tags.filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    // Walking after her in his own view: his thighs at the bottom of the frame made him look seated. Only in the negative:
    // a word in the prompt gets drawn ("no lap or thighs of his" drew his knees, "he follows on his feet" drew his leg)
    const walking = tags.some(tag => /^(?:pov|male pov)$/i.test(tag)) && HE_WALKS.test(String(doing ?? ''));
    return {
        // (naming the bed, even as out of view, drew one in the bathroom: two of three; the negative keeps it out)
        prompt: [...kept, ...rest, ahead.said].join(', '),
        negative: [...(left ? ['bed', 'pillow', 'bedroom'] : []), ...(walking ? ['sitting', 'male thighs', 'lap'] : [])],
    };
}

/**
 * A shirt's tail is its hem: "the tail riding up over her bare ass" drew an animal tail on her (the user's chat). Not
 * when she has a tail of her own.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function shirtHem(prompt) {
    const text = String(prompt ?? '');
    if (splitTags(text).some(tag => /^(?:[\w-]+ )?tail$|^tail (?:raised|wagging|ornament)$/i.test(tag))) {
        return { prompt: text, negative: [] };
    }
    const fixed = text
        .replace(/\b(?:shirt|tee|t-shirt)[- ]?tails?\b/gi, 'hem')
        .replace(/\b(the|its|his|her|my) tails?\b(?= of (?:his|her|my|the|their) (?:shirt|tee|t-shirt|top|blouse)| (?:riding|rides|ridden|hiked|hitched|bunched|lifted|pulled|flapping|hanging|brushing|falling|swaying|tugged))/gi, '$1 hem');
    return fixed === text ? { prompt: text, negative: [] } : { prompt: fixed, negative: ['tail', 'animal tail'] };
}

/** A top she has on, and what bares her breasts anyway */
const TOP_WORN = /^(?:[\w-]+ )*(?:shirt|t-shirt|tee|tshirt|oversized shirt|hoodie|sweater|blouse|tank top|crop top|camisole|dress|sundress|nightgown|nightie|pajamas|pyjamas|cardigan|jersey|turtleneck|uniform|school uniform|serafuku|sweatshirt)$/i;
const TOP_OPENED = /^(?:breasts out|topless|shirt lift|clothes lift|shirt pull|clothes pull|open shirt|open clothes|unbuttoned|partially unbuttoned|undressing|off shoulder|bra pull|bra lift|naked shirt|shirt pulled up|dress pulled down|dress pulled up over breasts|breasts outside|one breast out|nipple slip|lifted by self|no shirt|shirt removed|topless female|downblouse|see-through|wet shirt|paizuri|titjob|titfuck|breast sucking|nipple sucking|licking nipple|nipple licking|nipple tweak|nipple pinch|cum on breasts|breast grab under clothes|grabbing own breast under clothes)$/i;
/** A top opened, said in the garment's own tag */
const OPENED_WORDS = /\b(?:open|opened|unbuttoned|unzipped|undone|pulled (?:up|down|open|aside)|lifted|rucked up|hiked up|off[- ]shoulder|falling open|slipping off)\b/i;
const BARE_BREAST_TAG = /^(?:bare breasts|nipples|(?:[\w-]+ )+nipples|areolae|(?:[\w-]+ )+areolae|exposed breasts)$/i;
const BREASTS_BARED_SAID = /\b(?:breasts?|tits?|boobs?|nipples?|chest)\b[^.]{0,40}\b(?:bare|out|exposed|spill(?:ing|s)?|free|naked|uncovered)\b|\b(?:shirt|tee|t-shirt|top|dress|hoodie|sweater|blouse|nightie|nightgown)\b[^.]{0,30}\b(?:pulled|rucked|hiked|lifted|shoved|bunched|up over|off|open|unbuttoned|down)\b|\b(?:topless|naked|nude|bare-chested)\b/i;

/**
 * Her breasts stay in the top she's wearing unless something bares them: the writer tagged "bare breasts, nipples" with
 * her in his oversized tee, and it drew her breasts out of the shirt (Tsubame, the user's catch). With a top on, nothing
 * opening it (a shirt lift, breasts out, an act on her breasts) and the description not saying they're out, the bare
 * tags go; no bra under it makes her nipples show through the fabric.
 * @param {string} prompt
 * @param {string} [description] the picture's own description
 * @returns {{ prompt: string, negative: string[] }}
 */
export function coveredByTop(prompt, description = '', herOutfit = null) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    const has = (/** @type {RegExp} */ re) => tags.some(tag => re.test(tag));
    // Her own top, when her outfit is known: his t-shirt over her open bathrobe covered her too
    const tops = herOutfit === null ? tags : splitTags(herOutfit);
    // ...and a top opened in its own words: "unbuttoned white shirt", "blouse pulled open"
    const opened = [...tags, ...tops].some(tag => TOP_OPENED.test(tag) || OPENED_WORDS.test(tag));
    if (!tops.some(tag => TOP_WORN.test(tag)) || !has(BARE_BREAST_TAG) || opened || has(/^(?:nude|completely nude|naked)$/i)
        || BREASTS_BARED_SAID.test(String(description ?? '')) || rest.some(piece => BREASTS_BARED_SAID.test(piece))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const kept = tags.filter(tag => !BARE_BREAST_TAG.test(tag));
    if (has(/^(?:no bra|braless)$/i) && !kept.includes('covered nipples')) {
        kept.push('covered nipples');
    }
    return { prompt: [...kept, ...rest].join(', '), negative: ['bare breasts', 'breasts out', 'topless', 'exposed breasts'] };
}

/** What already shows her pussy, or keeps it out of the picture */
const PUSSY_SHOWN = /^(?:pussy|sex|vaginal|anal|cunnilingus|fingering|spread pussy|pussy focus|cum in pussy|cumdrip|after vaginal|masturbation)$/i;
const PUSSY_HIDDEN = /^(?:upper body|portrait|close-up|face|bust|covering crotch|covering pussy|covering privates|hand on own crotch|hand between legs|partially submerged|in water|bathing|bathtub|bubble bath|towel|blanket|under covers|lying on stomach|on stomach|prone bone|face down|top-down bottom-up|legs together|crossed legs|against wall|pressed against wall|against glass|breasts on glass|breast press)$/i;

/**
 * Her pussy drawn when she's nude with her lower body in the picture: with only her look to go by ("shaved pussy"),
 * the model drew a smooth, blank mound; with "pussy" beside it, six of six showed it (Tsubame lying beside him, on
 * her back, his mouth on her breast; MiaoMiao and Anima Flat). Not where sex already shows it, or it's cropped out,
 * covered, under water, pressed to a wall or turned away from the camera.
 * @param {string} prompt
 * @returns {string}
 */
export function showPussy(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = (/** @type {RegExp} */ re) => tags.some(tag => re.test(tag));
    if (!has(/^(?:nude|completely nude|naked|bottomless|no panties)$/i) && !has(ON_ONE_LEG)) {
        return String(prompt ?? '');
    }
    // (a man alone, nude, got one)
    if (has(/^(?:1boy|2boys|3boys|multiple boys|male focus|solo male)$/i) && !has(/^(?:\d\+?girls?|1girl|multiple girls|female|futanari)$/i)) {
        return String(prompt ?? '');
    }
    if (has(PUSSY_SHOWN) || has(PUSSY_HIDDEN) || (has(BACK_VIEW) && !has(/^(?:all fours|on all fours|bent over|spread legs|doggystyle)$/i))) {
        return String(prompt ?? '');
    }
    const look = tags.findIndex(tag => /^(?:shaved pussy|hairy pussy|female pubic hair|pubic hair|trimmed pubic hair)$/i.test(tag));
    const at = look >= 0 ? look + 1 : tags.findIndex(tag => /^(?:nude|completely nude|naked|bottomless|no panties)$/i.test(tag)) + 1 || tags.length;
    tags.splice(at, 0, 'pussy');
    return [...tags, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/** Panties pulled aside, as the writer gives it: drawn, they stayed on her with his cock going in below them */
const PANTIES_ASIDE = /^(?:(?:[\w-]+ )*(?:panties|underwear|thong|knickers|g-string) (?:pulled )?aside|panties aside)$/i;
/** Panties already off her pussy, hanging off one leg */
const ON_ONE_LEG = /^(?:[\w-]+ )*(?:panties|underwear|thong|knickers|g-string) around (?:one )?(?:leg|ankle|thigh)$/i;

/**
 * Her panties out of the way of the act: still listed in sex, facesitting or his mouth on her, they stayed on with her
 * pussy drawn bare below them, and "panties aside" drew the same (Tsubame's clothed sex, every way it was put, two
 * seeds each). Hanging off one leg reads right (four of four, her own colour kept), so they go there, and the plain
 * tag goes, or a second pair stayed on her. Pulled down or torn stays. (Her trousers come off in mergeBasePrompts, on
 * her own clothes: a bare "pants pull" pulled his down.)
 * @param {string} prompt
 * @returns {string}
 */
export function bareForAct(prompt) {
    const tags = splitTags(prompt);
    const start = sentenceStart(tags);
    const own = start < 0 ? tags : tags.slice(0, start);
    // (wetness alone can be through her panties: wet panties stay on)
    if (!own.some(tag => BARE_ACT.test(tag) && !/^pussy juice$/i.test(tag)) || own.some(tag => /^(?:bottomless|no panties)$/i.test(tag) && !own.some(other => OVER_UNDERWEAR.some(([wear]) => wear.test(other))))) {
        return String(prompt ?? '');
    }
    const plain = own.filter(tag => UNDERWEAR.test(tag) && !MOVED.test(tag));
    const aside = own.filter(tag => PANTIES_ASIDE.test(tag));
    const leg = own.find(tag => ON_ONE_LEG.test(tag));
    // Pulled down, torn or off another way already: leave it (only a plain pair beside one on her leg goes)
    if (!leg && !aside.length && (!plain.length || own.some(tag => /^(?:panty pull|clothing aside)$/i.test(tag) || (UNDERWEAR.test(tag) && MOVED.test(tag))))) {
        return String(prompt ?? '');
    }
    if (!leg && !plain.length && !aside.length) {
        return String(prompt ?? '');
    }
    const gone = new Set([...plain, ...aside]);
    // (their colour goes with them: a plain pair beside a bare "panties around one leg" lends it its own)
    const kept = own.filter(tag => !gone.has(tag)).map(tag => (tag === leg && /^panties around/i.test(tag) && plain.length ? `${plain[0]} ${tag.replace(/^panties /i, '')}` : tag));
    if (!leg) {
        kept.push(plain.length ? `${plain[0]} around one leg` : 'panties around one leg');
    }
    return [...kept, ...(start < 0 ? [] : tags.slice(start))].join(', ');
}

/**
 * Her own clothes in an act that needs her bare between the legs: trousers, shorts and pajama bottoms off (left on,
 * they were drawn on her with her panties aside), plain tights torn; what's down, torn or aside already stays.
 * @param {string[]} outfit Her outfit tags
 * @returns {string[]}
 */
function bareOutfit(outfit) {
    const moved = (/** @type {RegExp} */ wear) => outfit.some(tag => new RegExp(wear.source.replace(/^\^\(\?:\[\\w-\]\+ \)\*/, '\\b').replace(/\$$/, '\\b'), 'i').test(tag) && MOVED.test(tag));
    const [pants, shorts, tights] = OVER_UNDERWEAR.map(([wear]) => wear);
    return outfit.flatMap((tag) => {
        if ((pants.test(tag) && !MOVED.test(tag) && !moved(pants)) || (shorts.test(tag) && !MOVED.test(tag) && !moved(shorts))) {
            return [];
        }
        return tights.test(tag) && !MOVED.test(tag) && !moved(tights) ? [tag, 'torn pantyhose'] : [tag];
    });
}

/** A shy or nervous face */
const SHY_FACE = /^(?:nervous smile|shy smile|nervous|shy|embarrassed|flustered|bashful|nervous laughter)$/i;
/** What turned a nervous face into a crazed one: wide eyes with a grin or a laugh */
const CRAZED_WITH_SHY = /^(?:wide eyes|laughing|laugh|grin|wide grin|evil grin|:d|teeth|smile with teeth|open-mouth smile)$/i;

/**
 * A shy or nervous face without what made it look crazed: the writer gave wide eyes, nervous smile, laughing for a
 * nervous first time, and the model drew a wide-eyed toothy grin on both seeds.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function calmShyFace(prompt) {
    const tags = splitTags(prompt);
    const shy = tags.some(tag => SHY_FACE.test(tag));
    // (a grin or a laugh keeps its own face, without wide eyes)
    const grin = tags.some(tag => /^(?:grin|wide grin|evil grin|laughing|laugh|:d)$/i.test(tag)) && tags.some(tag => /^wide eyes$/i.test(tag));
    if (!shy && !grin) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    return { prompt: dropTags(tags, tag => (shy ? CRAZED_WITH_SHY : /^wide eyes$/i).test(tag)).join(', '), negative: ['crazy smile', 'crazy eyes'] };
}

/** A breast shape the prompt gives (hanging breasts is one too: it has weight) */
// (and the writer's own: "swinging breasts" got sagging breasts on top, whose negative had hanging breasts)
const BREAST_SHAPE = /^(?:sagging|perky|pointy|hanging|swinging|heavy|drooping|pendulous) breasts$/i;

/**
 * Big breasts with weight: anime models draw large ones as round balloons that defy gravity, so with no shape
 * given (perky breasts in a base prompt keeps them perky) large, huge and gigantic breasts sag, and perky goes in
 * the negative.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function addBreastWeight(prompt) {
    const tags = splitTags(prompt);
    const size = tags.findIndex(tag => /^(?:large|huge|gigantic) breasts$/i.test(tag));
    if (size < 0 || tags.some(tag => BREAST_SHAPE.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    tags.splice(size + 1, 0, 'sagging breasts');
    return { prompt: tags.join(', '), negative: ['perky breasts'] };
}

/** Acts a penis is hard for */
const HARD_ACT = /^(?:sex|vaginal|anal|fellatio|irrumatio|deepthroat|handjob|paizuri|footjob|thigh sex|ejaculation|projectile cum|erection|cum in pussy|cum in ass)$/i;

/** Touching it, which it's hard for too */
const HARD_TOUCH = /^(?:holding (?:another's )?penis|penis grab|licking penis|kissing penis|penis (?:to|on|in|over|between) [\w' ]+|precum)$/i;

/**
 * A penis is soft out of an act: flaccid goes from sex, a blowjob, a handjob or his coming, which it'd turn
 * limp; and once he's done (after sex), a naked man in the picture gets it, or the model draws him still hard.
 * @param {string} prompt
 * @returns {string}
 */
export function fixFlaccid(prompt) {
    const tags = splitTags(prompt);
    const flaccid = (tag) => /^flaccid$/i.test(tag);
    if (tags.some(tag => HARD_ACT.test(tag) || HARD_TOUCH.test(tag))) {
        return tags.some(flaccid) ? dropTags(tags, flaccid).join(', ') : String(prompt ?? '');
    }
    // (through his own eyes only with his penis in view: cuddling after, it drew one into the picture)
    const own = tags.some(tag => /^(?:pov|male pov)$/i.test(tag));
    const done = tags.some(tag => /^after sex$/i.test(tag)) && tags.some(tag => /^\d\+?boys?$/i.test(tag))
        && tags.some(tag => (own ? /^penis$/i : /^(?:nude|completely nude|naked|penis)$/i).test(tag));
    if (!done || tags.some(flaccid)) {
        return String(prompt ?? '');
    }
    const sentence = sentenceStart(tags);
    tags.splice(sentence < 0 ? tags.length : sentence, 0, 'flaccid');
    return tags.join(', ');
}

/** Where cum lands on her face or chest, and where the shot itself belongs (inside her, on her stomach) */
const CUM_ON_HER = /^(?:facial|cum on face|cum in mouth|cum on tongue|cum on hair|cum on breasts|bukkake)$/i;

/**
 * Cum on her face or breasts as splashes where it landed: ejaculation draws one rope from his tip to her lips
 * on every model, so it goes when the prompt says where it landed. Inside her or on her stomach, it stays.
 * @param {string} prompt
 * @returns {string}
 */
export function withoutCumRope(prompt) {
    const tags = splitTags(prompt);
    // His finish caught as it happens (his cock in it): the user wants him coming on her, rope and all
    if (!tags.some(tag => CUM_ON_HER.test(tag)) || !tags.some(tag => /^ejaculation$/i.test(tag)) || tags.some(tag => /^penis$/i.test(tag))) {
        return String(prompt ?? '');
    }
    return dropTags(tags, tag => /^(?:ejaculation|projectile cum|cum string)$/i.test(tag)).join(', ');
}

/** Comic effects: they make a phone photo look like a manga panel. An orgasm keeps its trembling and motion lines */
const COMIC_EFFECT = /^(?:motion lines|motion blur|speed lines|emphasis lines|emanation(?: lines)?|trembling|dutch angle|steaming body|sound effects)$/i;
const ORGASM_EFFECT = /^(?:motion lines|trembling)$/i;

/**
 * A phone photo without comic effects (motion lines, emphasis lines, dutch angle…), which Anima-style models
 * otherwise add for a lively pose, and which keep it out of the negative prompt too; an orgasm keeps its trembling.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function withoutComicEffects(prompt) {
    // Cum "striped across" him or her drew white bars like a censor bar over his cock (Lena's test): streaks
    const tags = splitTags(prompt).map(tag => tag
        .replace(/\b(cum|come|semen)\b([^,.]{0,40}?)\bstrip(?:ed|ing)\b/gi, '$1$2streaked')
        .replace(/\bstripes\s+of\s+(?:his\s+)?(cum|come|semen)\b/gi, 'streaks of $1')
        .replace(/\bstripe\s+of\s+(?:his\s+)?(cum|come|semen)\b/gi, 'streak of $1')
        .replace(/\b(cum|come|semen)\s+stripes?\b/gi, '$1 streaks'));
    const orgasm = tags.some(tag => /^(?:orgasm|female orgasm|ahegao|squirting)$/i.test(tag));
    // (rough sex keeps its motion lines: the impact of each thrust, the user's call, 2026-12-17)
    const rough = tags.some(tag => /^rough sex$/i.test(tag));
    const kept = dropTags(tags, tag => COMIC_EFFECT.test(tag) && !(orgasm && ORGASM_EFFECT.test(tag)) && !(rough && /^motion lines$/i.test(tag)));
    return { prompt: kept.join(', '), negative: orgasm || rough ? ['emphasis lines'] : ['emphasis lines', 'motion lines'] };
}

/** A condom in what she wrote: on him, put on, "condom." */
const CONDOM_WORD = /\b(?:condoms?|rubbers?|protection)\b/i;
/** ...or not: none, off, forgotten, bare */
// (next to the condom: "rolled the condom on without a word" and "grabbed a condom off the nightstand" have one on him)
const NO_CONDOM = new RegExp([
    String.raw`\b(?:no|without|forgot|forgotten|forget|never|didn'?t|did not|don'?t|skipped|skip)\b(?:\s+[\w'’]+){0,2}?\s+(?:condoms?|rubbers?|protection)\b`,
    String.raw`\b(?:condoms?|rubbers?)\b(?:\s+(?:came|comes|slid|slips|slipped|is|was))?\s+off\b(?!\s+(?:the|a|an|her|his|my|their|of)\b)`,
    String.raw`\b(?:took|takes|take|pulled|pulls|pull|peeled|peels|tugged|tugs|rolled)\s+(?:it|the \w+|his \w+)\s+off\b(?!\s+(?:the|a|an|her|his|my|their|of)\b)`,
    String.raw`\bbareback\b|\b(?:go|goes|went|going|fuck(?:s|ed|ing)?|take|takes|took|taking|ride|rides|rode|riding)\s+(?:him\s+|her\s+|me\s+)?raw\b|\braw ?dog`,
    String.raw`\b(?:condom|rubber) (?:broke|split|tore)\b`,
].join('|'), 'i');

/** A card's rules that make a condom the rule: "Protection, always", "condoms every time, no exceptions" */
const CONDOM_RULE = /\b(?:protection|condoms?)\b[^.\n]{0,60}\b(?:always|every time|every single time|no exceptions|non-negotiable|without exception|mandatory)\b|\b(?:always|every time)\b[^.\n]{0,40}\b(?:protection|condoms?)\b|\b(?:protection|condoms?)\s+(?:with|for)\s+(?:everyone|everybody|every\s+\w+|all|them|lovers?)\b|(?:^|[\[\n]|\d[.)]\s*)\s*(?:protection|condoms?)\s*[.:;]/im;

/**
 * Whether he wears a condom in a sex picture: the story's last word on it (the recent messages up to the picture)
 * first, then her card's rules ("protection, always") for a lover; with {{user}} alone only the story counts.
 * @param {string} story The recent messages up to the picture
 * @param {{ rules?: string, withUserOnly?: boolean }} [options]
 * @returns {boolean | null} null when nothing says
 */
export function condomState(story, { rules = '', withUserOnly = false } = {}) {
    const sentences = String(story ?? '').split(/(?<=[.!?\n])\s+|\n+/).filter(part => CONDOM_WORD.test(part));
    const last = sentences.at(-1);
    if (last) {
        return !NO_CONDOM.test(last);
    }
    return !withUserOnly && CONDOM_RULE.test(String(rules ?? '')) ? true : null;
}

/**
 * Sex in a condom, as her story says: the condom on him, and no creampie; pulling out, a used one.
 * @param {string} prompt
 * @returns {string}
 */
export function addCondom(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!isSexAct(tags) || tags.some(tag => /condom/i.test(tag))) {
        return String(prompt ?? '');
    }
    const out = tags.some(tag => /^(?:pulling out|pulling out penis)$/i.test(tag));
    const kept = tags.filter(tag => !/^(?:cum in pussy|creampie|cumdrip|cum drip|cum string|after vaginal)$/i.test(tag));
    // ("condom on penis" alone: a plain "condom" drew a big pink balloon of one)
    kept.push(...(out ? ['used condom on penis'] : ['condom on penis', 'transparent condom']));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * A condom on him that shows as one: "condom on penis" alone was drawn skin-coloured, barely there; with
 * transparent condom it's clear latex with a rim (two of two).
 * @param {string} prompt
 * @returns {string}
 */
export function clearCondom(prompt) {
    // (and no plain "condom" beside it: that one is the big pink balloon, Sofia's test; nor his cum in or out of her
    // with a condom on him: Gina's filled condom came with cum running out of her, and the Cum Trail LoRA with it)
    const sheathed = splitTags(prompt).some(tag => /^(?:used )?condom on penis$/i.test(tag));
    const tags = splitTags(prompt).filter((tag, _, all) => !(/^condoms?$/i.test(tag) && all.some(own => /^condom on penis$/i.test(own))))
        .filter(tag => !(sheathed && /^(?:cum in pussy|creampie|cumdrip|cum drip|cum string|after vaginal|cum on pussy|cum overflow)$/i.test(tag)));
    if (!tags.some(tag => /^condom on penis$/i.test(tag)) || tags.some(tag => /^transparent condom$/i.test(tag))) {
        return tags.join(', ');
    }
    const at = tags.findIndex(tag => /^condom on penis$/i.test(tag));
    tags.splice(at + 1, 0, 'transparent condom');
    return tags.join(', ');
}

/**
 * What a picture with love bites keeps out: "a trail of love bites down her chest" drew red trickles like blood.
 * @param {string} prompt
 * @returns {string[]} negative tags
 */
export function markGuards(prompt) {
    return /\b(?:love ?bites?|hickeys?|bite marks?)\b/i.test(String(prompt ?? '')) ? ['blood', 'bleeding', 'blood drip', 'injury'] : [];
}

/** Sex in the picture, by the act: it gets sweat, wetness and movement */
const HEAT_ACT = /^(?:sex|vaginal|anal|sex from behind|doggystyle|missionary|cowgirl position|reverse cowgirl position|girl on top|mating press|prone bone|standing sex|spooning|suspended congress|piledriver \(sex\)|leg lock|full nelson|amazon position|lotus position)$/i;
/** Poses that are also how a couple cuddles or sleeps: sex only with sex in the picture (clothed spooning got sweat and a condom) */
const CUDDLE_POSE = /^(?:spooning|girl on top)$/i;
const SEX_SHOWN = /^(?:sex|vaginal|anal|penis|erection|penetration|imminent penetration|penis in pussy|cum in pussy|cum inside|sex from behind|hetero sex)$/i;

/**
 * Whether the tags show sex: an act, or a cuddling pose with sex in it.
 * @param {string[]} tags
 */
function isSexAct(tags) {
    return tags.some(tag => HEAT_ACT.test(tag) && !CUDDLE_POSE.test(tag)) || (tags.some(tag => CUDDLE_POSE.test(tag)) && tags.some(tag => SEX_SHOWN.test(tag)));
}

/** She's on top or taken from behind, breasts free: they move */
const BOUNCING = /^(?:cowgirl position|reverse cowgirl position|girl on top|doggystyle|sex from behind|missionary|standing sex|mating press|amazon position)$/i;
/** Breasts that can't bounce: pressed down, held, covered or flat */
const NO_BOUNCE = /^(?:lying on stomach|prone bone|on stomach|breasts squished|breast press|breast grab|grabbing another's breast|covering breasts|flat chest|small breasts)$/i;

/** How hot it is, by what the writer gave her: at the peak or taken hard, she's drenched */
const HEAT_PEAK = /^(?:orgasm|female orgasm|ahegao|rolling eyes|trembling|rough sex|spanking|spanked|hair pull|hair pulling|grabbing another's hair|pinned|pinned down|cum in pussy|cum on body|after sex|drooling|tongue out|exhausted|steaming body|squirting|female ejaculation)$/i;
/** ...and just starting, shy or slow, she's barely damp */
const HEAT_SOFT = /^(?:nervous|shy|embarrassed|gentle|gentle sex|slow sex|tender|kiss|kissing|first time|light blush|surprised|closed mouth)$/i;

/**
 * Sex that looks lived, not posed, as hot as the moment: a first slow time leaves her damp, most sex sweaty and
 * wet, the peak or rough sex drenched and dripping. Sweat and wetness, then motion lines, trembling at the peak,
 * breasts bouncing when she's on top or taken from behind. Without it the pictures came out clean and still
 * (2026-12-12: the same two scenes, two seeds each, drew sweat, sheen and movement with it). Only for vaginal or
 * anal sex in the picture; her pussy's wetness only when it isn't anal alone.
 * @param {string} prompt
 * @returns {string}
 */
export function addSexHeat(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    // Just after, too: his finish on her, or after sex, she's still sweaty and wet (the finish came out dry)
    const finish = tags.some(tag => /^(?:ejaculation|after sex|cum in pussy|cumdrip|facial|cum on (?:stomach|belly|breasts?|chest|body|face|ass|back|thighs?))$/i.test(tag));
    if (!isSexAct(tags) && !finish) {
        return String(prompt ?? '');
    }
    const level = finish || tags.some(tag => HEAT_PEAK.test(tag)) ? 'peak' : tags.some(tag => HEAT_SOFT.test(tag)) ? 'soft' : 'hot';
    // Her wetness only where her pussy is in it: a facial doesn't bring it into view
    // (her look, "shaved pussy", only where it's in view: kneeling for a facial, it put pussy juice on her)
    const shown = tags.some(tag => /^(?:pussy|spread pussy|pussy focus|spread legs|cum in pussy|cumdrip|fingering|cunnilingus|presenting)$/i.test(tag));
    const looked = tags.some(tag => /\bpussy\b/i.test(tag))
        && !tags.some(tag => PUSSY_HIDDEN.test(tag) || /^(?:kneeling|squatting|seiza|facial|cum on face|cum in mouth|fellatio|deepthroat|irrumatio|paizuri)$/i.test(tag));
    const pussy = isSexAct(tags) || shown || looked;
    const anal = !pussy || (tags.some(tag => /^anal$/i.test(tag)) && !tags.some(tag => /^(?:vaginal|pussy|cum in pussy)$/i.test(tag)));
    // (trembling only with her orgasm: at his finish it drew manga squiggles round her head)
    const coming = tags.some(tag => /^(?:orgasm|female orgasm|squirting|ahegao|trembling)$/i.test(tag));
    const sweat = { soft: ['sweat'], hot: ['sweat', 'sweaty', 'glistening skin', 'heavy breathing'], peak: ['sweat', 'very sweaty', 'glistening skin', 'heavy breathing', ...(coming ? ['trembling'] : [])] }[level];
    const wet = anal ? [] : { soft: ['pussy juice'], hot: ['pussy juice', 'wet pussy'], peak: ['pussy juice', 'wet pussy', 'pussy juice drip'] }[level];
    // (no motion lines: they drew white spark marks on her belly, 2026-12-12)
    const bounce = level !== 'soft' && tags.some(tag => BOUNCING.test(tag)) && !tags.some(tag => NO_BOUNCE.test(tag))
        && tags.some(tag => /^(?:nude|completely nude|topless|breasts out|nipples|bare breasts|breasts)$/i.test(tag)) ? ['bouncing breasts'] : [];
    // Him inside her where it shows: her lips stretched round him, his cock (or the condom on it) wet with her. In the
    // user's Ayla chat it sat beside her pussy, dry; these tags and this sentence drew both (2026-12-17)
    const pov = tags.some(tag => POV_TAG.test(tag));
    const inside = level !== 'soft' && !anal && tags.some(tag => /^(?:vaginal|sex|sex from behind|doggystyle|missionary|cowgirl position|reverse cowgirl position|mating press|prone bone|standing sex)$/i.test(tag))
        && (shown || (pov && tags.some(tag => BOUNCING.test(tag) || /^(?:prone bone|all fours|on all fours)$/i.test(tag))));
    const condom = tags.some(tag => /^condom on penis$/i.test(tag));
    const stretched = inside && !all.some(piece => /\bstretched\b[^.]*\baround\b/i.test(piece))
        ? [`Her pussy lips are stretched tight around his cock, ${condom ? 'the condom on it' : 'which is'} glistening wet with her juices.`] : [];
    // (and in his ass where it shows, her ring gripping him: the Pussy Grip LoRA's anal grip)
    const inAss = level !== 'soft' && anal && tags.some(tag => /^anal$/i.test(tag)) && pov && tags.some(tag => BACK_TO_HIM.test(tag));
    // A sex position with a man in it is sex, his cock in her: the writer's "doggystyle, sex from behind" with neither drew her
    // alone on all fours (the user's Ayla chat, 2026-12-17)
    const posed = tags.some(tag => /^(?:doggystyle|sex from behind|missionary|cowgirl position|reverse cowgirl position|girl on top|mating press|prone bone|standing sex|spooning|amazon position|full nelson|suspended congress|leg lock)$/i.test(tag))
        && tags.some(tag => /^(?:1boy|hetero|\d\+?boys|faceless male)$/i.test(tag)) && !tags.some(tag => /^(?:fellatio|deepthroat|paizuri|handjob|footjob|cunnilingus|anilingus|grinding|clothed sex|imminent penetration|after sex)$/i.test(tag));
    const act = posed && !tags.some(tag => /^(?:sex|vaginal|anal)$/i.test(tag)) ? ['sex', 'vaginal', 'penis'] : [];
    const extra = [...act, ...sweat, ...wet, ...bounce, ...(inside ? ['pussy juice on penis', 'vulva', 'pussy grip'] : []), ...(inAss ? ['anal grip'] : [])].filter(tag => !tags.some(own => own.toLowerCase() === tag));
    return [...tags, ...extra, ...(start < 0 ? [] : all.slice(start)), ...stretched].join(', ');
}

/**
 * A used condom on her tongue in the tags the model knows: "condom on tongue" with tongue out drew her tongue as a
 * condom (2026-12-17). It's in her mouth, its end between her fingers, hanging from her lips.
 * @param {string} prompt
 * @returns {string}
 */
export function condomInMouth(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const said = sentence.some(piece => /\bcondom\b[^.]{0,30}\b(?:on|across|over) her tongue\b|\bcondom\b[^.]{0,20}\bin her mouth\b/i.test(piece));
    if (!tags.some(tag => /^(?:condom on tongue|licking condom)$/i.test(tag)) && !said) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !/^(?:condom on tongue|tongue out|long tongue)$/i.test(tag));
    kept.push(...['condom in mouth', 'holding condom', 'used condom'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const plain = sentence.map(piece => piece.replace(/\b(?:resting|lying|draped|laid)?\s*(?:on|across|over) her tongue\b/gi, 'hanging from her lips, its knotted end pinched between her fingers'));
    return [...kept, ...plain].join(', ');
}

/** What makes sex rough, in the tags or the description's words */
const ROUGH_TAG = /^(?:rough sex|hair pull|hair pulling|grabbing another's hair|pinned|pinned down|wrist grab|holding another's wrists?|spanking|spanked|restrained|full nelson)$/i;
// (only what he does: "his hard cock" or "rock hard" isn't rough sex, so "hard" counts only after an act)
const ROUGH_SAID = /\b(?:harder|rough(?:ly|er)?|pound(?:s|ed|ing)?|slam(?:s|med|ming)?|ramm?(?:s|ed|ing)? (?:into|in)|brutal(?:ly)?|pinning|pinned|(?:fucks?|fucked|fucking|takes?|took|taking|thrusts?|thrusting|drives?|driving|goes|going|rides?|riding)\b[^.,]{0,20}\bhard\b)/i;

/**
 * Rough sex that looks it: the writer's "pinned" with her laughing into the pillow came out as a gentle lie-down (the
 * user's call, 2026-12-17). Taken hard and deep, her body jolting with each thrust, her fingers twisting in the sheets
 * (or his hands gripping her hips from behind), her face strained; the abstract happy and playful tags go, a grin may
 * stay.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function roughSex(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    if (!isSexAct(tags) || !(tags.some(tag => ROUGH_TAG.test(tag)) || ROUGH_SAID.test(String(description ?? '')))) {
        return String(prompt ?? '');
    }
    const lying = tags.some(tag => /^(?:lying|lying on stomach|on stomach|prone bone|lying on back|on back|missionary|mating press|face down|top-down bottom-up)$/i.test(tag));
    const behind = tags.some(tag => /^(?:doggystyle|sex from behind|all fours|on all fours|bent over|standing sex|prone bone)$/i.test(tag));
    // (a grin or a laugh led even with the rest added: rough sex shows on her face)
    // (him on her seen from the side with his head cut off came out as a headless torso across her: his head in it, his
    // face turned away, held one of two)
    const onHerSide = tags.some(tag => /^(?:lying on person|on top|prone bone)$/i.test(tag)) && !tags.some(tag => POV_TAG.test(tag));
    const kept = tags.filter(tag => !/^(?:happy|playful|laughing|cheerful|relaxed|peaceful|smile|light smile|grin|wide grin|smirk|closed mouth)$/i.test(tag) && !(onHerSide && /^head out of frame$/i.test(tag)));
    if (onHerSide && !kept.some(tag => /^face turned away$/i.test(tag))) {
        kept.push('face turned away');
    }
    const watching = kept.some(tag => /^looking at viewer$/i.test(tag));
    // (his hand in her hair is one of his two: with both on her hips too, a third hand appeared in her hair)
    const hairPull = tags.some(tag => /^(?:hair pull|hair pulling|grabbing another's hair|ponytail pull|ponytail pulled|hand in another's hair)$/i.test(tag));
    const add = ['rough sex', 'deep penetration', ...(lying ? ['sheet grab'] : []), ...(behind && !lying ? [hairPull ? "hand on another's hip" : "hands on another's hips"] : []),
        'moaning', 'mouth wide open', watching ? 'clenched teeth' : 'eyes squeezed shut', 'tears', 'very sweaty', 'motion lines'];
    // Her bottom to the camera: it ripples with each thrust (the Thrust Ripple LoRA's trigger for this view)
    const pov = tags.some(tag => POV_TAG.test(tag));
    const side = tags.some(tag => /^(?:from side|profile|side view)$/i.test(tag));
    const prone = tags.some(tag => /^(?:prone bone|lying on stomach|on stomach)$/i.test(tag));
    const ripple = tags.some(tag => /^reverse cowgirl position$/i.test(tag)) ? 'Ripple reverse cowgirl'
        : prone ? (pov && !side ? 'Ripple pronebone POV' : 'Ripple pronebone sideview')
            : behind && tags.some(tag => /^standing sex$/i.test(tag)) ? 'Ripple standing doggystyle'
                : behind ? (pov && !side ? 'Ripple doggystyle POV' : 'Ripple doggystyle sideview') : '';
    if (ripple && tags.some(tag => /^(?:nude|completely nude|naked|ass|bottomless|bare ass)$/i.test(tag))) {
        add.push('ass ripple', ripple);
    }
    const pov2 = tags.some(tag => POV_TAG.test(tag));
    // (in his own view the fist in her hair is on his arm, reaching up from the bottom of the frame, not from a corner)
    // (her face to the camera: the fist "near her head" covered it, Sofia's photo; at the back of her head it shows)
    const faceShows = tags.some(tag => /^(?:face turned toward viewer|looking at viewer|looking back|head turned toward viewer)$/i.test(tag));
    const grip = hairPull ? (pov2 ? `, his arm reaching up from the bottom of the frame to his fist wrapped in her hair ${faceShows ? 'at the back of her head, pulling it back so her face turns toward the camera' : 'near her head, pulling it back'}, his other hand gripping her hip`
        : ', one fist wrapped in her hair near her head pulling it back, his other hand gripping her hip')
        : lying ? ', her fingers twisting in the sheets' : behind ? ', his hands gripping her hips' : '';
    // (him lying on her seen from the side came out as a headless torso across her: his body said where it is)
    const onHer = tags.some(tag => /^(?:lying on person|on top|prone bone)$/i.test(tag)) && !tags.some(tag => POV_TAG.test(tag));
    const body = onHer ? ', his body pressed down along her back, his chest against her shoulders and his arms braced either side of her' : '';
    const line = `He takes her hard and deep, his hips slamming into her, her whole body jolting and her flesh rippling with the impact of each thrust${body}${grip}.`;
    return [...kept, ...add.filter(tag => !kept.some(own => own.toLowerCase() === tag)), ...sentence, line].join(', ');
}

/**
 * Her tongue on his ass, drawn as the Vacuum Rimjob LoRA learned it: from the side, him on his back with his knees
 * pulled to his chest, her face pressed between his buttocks. Through his own eyes it can't be drawn (his balls hide his
 * ass): her tongue went on his cock, or under his balls (the test set, 2026-12-17), so his view becomes the side shot
 * (the user's call: "we won't do pov"). Two of two showed it. Her hands hold the backs of his thighs: "her hand stroking his
 * cock" from behind him drew a second cock in her hand. Him on her is the Anilingus LoRA's.
 * @param {string} prompt
 * @returns {{ prompt: string, side: boolean }}
 */
export function herRimming(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^anilingus$/i.test(tag)) || !tags.some(tag => /^(?:penis|testicles|handjob)$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), side: false };
    }
    // His view's framing, her chest (pressed down, out of sight: her breasts' tags made her bottom loom behind her head),
    // and the writer's sentence of his view all go
    const kept = tags.filter(tag => !/^(?:pov|pov hands|female pov|from above|from below|foreshortening|upper body|close-up|looking at viewer|male torso|stomach|arm|between legs|legs up|spread legs|precum|licking penis|fellatio|tongue on penis|penis on tongue|tongue out|hanging breasts|sagging breasts|breasts|nipples|(?:small|medium|large|huge) breasts|head out of frame|kneeling|handjob|penis grab|holding penis|hand on penis)$/i.test(tag));
    const at = kept.findIndex(tag => /^(?:night|day|indoors|outdoors|bedroom|living room|bed|couch|sofa)$/i.test(tag));
    const act = ['sucking anus', 'rimming', 'tongue', 'piledriver variant', 'from side', 'on back', 'upside-down', 'faceless male'].filter(tag => !kept.some(own => own.toLowerCase() === tag));
    kept.splice(at < 0 ? kept.length : at, 0, ...act);
    const sentence = (start < 0 ? [] : all.slice(start)).filter(piece => !/\b(?:seen through|through his eyes|his view|toward the camera|towards the camera|up at the camera)\b/i.test(piece));
    return { prompt: [...kept, 'From the side, the man lies on his back with his knees pulled toward his chest, and she kneels behind him with her face pressed between his buttocks, licking his ass, her hands holding the backs of his thighs.', ...sentence.map(piece => piece.replace(/,?\s*(?:one|her) hand (?:wrapped around|stroking|on|around|pumping) his (?:cock|shaft|penis)[^,.]*/gi, ''))].join(', '), side: true };
}

/**
 * His mouth on her thighs or her pussy seen through her own eyes: the Female POV LoRA warped her legs, and without it the
 * view turned to the front anyway (the test set, 2026-12-17). Drawn from the side it held, two of two: her sitting on the
 * edge (or lying back) with her knees apart, him kneeling between them, his face turned into her (the user's call).
 * @param {string} prompt
 * @returns {{ prompt: string, side: boolean }}
 */
export function herViewOral(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const oral = tags.find(tag => /^(?:cunnilingus|licking pussy|kissing thigh|licking thigh|face between thighs|head between thighs|head between legs|thigh kiss)$/i.test(tag));
    if (!oral || !tags.some(tag => /^female pov$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), side: false };
    }
    const lying = tags.some(tag => /^(?:lying|lying on back|on back|spread legs on bed)$/i.test(tag)) && !tags.some(tag => /^sitting/i.test(tag));
    const surface = (tags.find(tag => /^sitting on (?:counter|kitchen counter|table|desk|bed|couch|sofa|chair|edge of bed)$/i.test(tag)) ?? '').replace(/^sitting on /i, '');
    const kept = tags.filter(tag => !/^(?:pov|female pov|female pov looking down her breasts|pov hands|looking down|from above|close-up|head out of frame|leaning forward|head down)$/i.test(tag));
    const at = kept.findIndex(tag => /^(?:night|day|indoors|outdoors|bedroom|kitchen|living room|apartment)$/i.test(tag));
    kept.splice(at < 0 ? kept.length : at, 0, ...['from side', 'faceless male'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const mouth = /cunnilingus|licking pussy/i.test(oral) ? 'his mouth on her pussy' : 'his face turned into her inner thigh, kissing it';
    const her = lying ? 'she lies back with her knees apart' : `she sits on the edge of the ${surface || 'bed'} with her knees apart`;
    const sentence = (start < 0 ? [] : all.slice(start)).filter(piece => !/\b(?:seen through her|her own eyes|her view|looking down at|down at him)\b/i.test(piece));
    return { prompt: [...kept, `From the side, ${her}, and he kneels between her thighs, ${mouth}, one hand on her knee.`, ...sentence].join(', '), side: true };
}

/**
 * A finish in her mouth or on her face is a picture of her face: the writer framed one whole from above, her looks
 * brought her pussy in, and the Cum Bubbles LoRA (cum in her mouth, but trained on creampies too) put cum dripping from
 * her pussy when he'd finished in her mouth (the user's Ayla chat, 2026-12-17). Unless the description names her lower
 * body, it's framed to her upper body and her pussy's tags go.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function mouthFinishFocus(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    // (read whole: a long tag the writer put early, "pink hand wraps on wrists tied to headboard", read as where the
    // sentences start, and hid "cum in mouth" after it)
    const has = re => all.some(piece => re.test(piece));
    const mouth = has(/^(?:cum in mouth|cum on tongue|facial|cum on face|cum on lips|cum in throat|swallowing)$/i);
    const lowerSaid = /\b(?:pussy|thighs?|legs?|hips|knees|creampie|dripping from her|between her legs|full body|whole body|lap|ass|bottom)\b/i.test(String(description ?? ''));
    const sexNow = has(/^(?:sex|vaginal|anal|cum in pussy|cumdrip|creampie)$/i);
    if (!mouth || lowerSaid || sexNow || has(/^(?:full body|wide shot|very wide shot)$/i)) {
        return String(prompt ?? '');
    }
    const lower = /^(?:pussy|shaved pussy|spread legs|pussy juice|wet pussy|pussy juice drip|cleft of venus|female pubic hair|pubic hair|navel|thighs)$/i;
    const kept = tags.filter(tag => !lower.test(tag));
    if (!has(/^(?:upper body|close-up|portrait|cowboy shot)$/i)) {
        kept.push('upper body');
    }
    return [...kept, ...(start < 0 ? [] : all.slice(start).filter(piece => !lower.test(piece)))].join(', ');
}

/**
 * "Taken from the pillow behind her": this photo's camera is behind her, whatever other camera she faces (her phone on
 * the dresser, filming). The writer read "facing the camera on the dresser" as facing this one and drew her from the
 * front (Sofia, 2026-12-17). From behind, riding him is reverse cowgirl from his place, her back to the viewer, and the
 * other camera is in the scene ahead of her.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function takenFromBehind(prompt, description = '') {
    const said = String(description ?? '');
    if (!/\btaken from (?:the |a |his |her )?(?:\w+ )?(?:\w+ )?behind her\b|\bfrom (?:right )?behind her\b(?![^.]{0,20}\bback\b)/i.test(said)) {
        return String(prompt ?? '');
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const riding = tags.some(tag => /^(?:cowgirl position|girl on top|straddling|riding|reverse cowgirl position)$/i.test(tag));
    const kept = tags.filter(tag => !/^(?:from front|looking at viewer|facing viewer|eye contact|straight-on)$/i.test(tag))
        .map(tag => (riding && /^cowgirl position$/i.test(tag) ? 'reverse cowgirl position' : tag));
    // (from the pillow, riding him, it's his own view lying down: from behind alone drew him half sitting up)
    const hisHead = riding && /\b(?:pillow|his head|where he lies|beneath her|under her)\b/i.test(said);
    kept.push(...['from behind', 'back', 'facing away', ...(riding ? ['reverse cowgirl position'] : []), ...(hisHead ? ['pov', 'lying on back', 'sex from behind', 'ass'] : [])]
        .filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const other = /\b(?:camera|phone)\b[^.,]{0,30}\b(?:on|against|propped on)\b[^.,]{0,10}\b(?:the )?(dresser|nightstand|shelf|desk|table|lamp|wall)\b/i.exec(said);
    const sentence = (start < 0 ? [] : all.slice(start)).map(piece => piece.replace(/\bfacing the camera\b/gi, 'facing away from the viewer'));
    const view = hisHead ? ['Seen from where his head lies on the pillow, looking down along his own body lying flat on his back on the bed, his chest at the bottom of the frame, as she rides him facing away.'] : [];
    return [...kept, ...view, ...sentence, ...(other ? [`Ahead of her, her phone stands on the ${other[1].toLowerCase()} filming her, its small red recording light on.`] : [])].join(', ');
}

/**
 * Her eyes on the lens while her head is in profile (turned to him, seen from the side): "looking at viewer" alone drew
 * her eyes on his cock (Sofia's frame, 2026-12-17). "sideways glance" (the eyes alone turned, not the head) up front,
 * with "looking at viewer" and a lead sentence, put her eyes on the lens on both test seeds; no closed eyes.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function eyesToLens(prompt, description = '') {
    const said = String(description ?? '');
    if (!/\b(?:eyes?|looks?|looking|gaze|gazing|staring|stares|glanc\w*)\b[^.]{0,30}\b(?:lens|camera|phone)\b/i.test(said)) {
        return String(prompt ?? '');
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^(?:from side|profile|in profile)$/i.test(tag)) && !/\bin profile\b|\bfrom the side\b/i.test(said)) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !/^(?:half-closed eyes|closed eyes|eyes closed|eyes squeezed shut|eyes rolled back|eyes turned to camera|looking at viewer|sideways glance|sidelong glance|looking at another|looking at penis|looking up)$/i.test(tag));
    let at = kept.length;
    kept.forEach((tag, index) => {
        if (/^(?:\d\+?(?:girls?|boys?)|solo|multiple (?:girls|boys))$/i.test(tag)) {
            at = index + 1;
        }
    });
    kept.splice(at, 0, 'looking at viewer', 'sideways glance');
    const oral = tags.some(tag => /^(?:fellatio|irrumatio|penis in mouth|deepthroat)$/i.test(tag));
    const lead = oral
        ? 'Her head stays turned to him with his cock in her mouth, but her eyes glance sideways straight into the camera.'
        : 'Her head stays turned where it is, but her eyes glance sideways straight into the camera.';
    return [...kept, lead, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * How much of him is in her mouth, by what the story says: the model draws a blowjob as the tip alone (Sofia's frame,
 * 2026-12-17). The tip when she teases, licks or kisses it; all of him when the story says deep or down her throat;
 * otherwise about half, which drew a third to a half on the test seeds.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function oralDepth(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sucking = tags.some(tag => /^(?:fellatio|irrumatio|penis in mouth)$/i.test(tag));
    const set = tags.some(tag => /^(?:deepthroat|licking penis|kissing penis|penis on tongue|tongue out|cum on tongue|cum in mouth|after fellatio)$/i.test(tag));
    const said = String(description ?? '');
    if (!sucking || set || /\b(?:tip|teas\w*|kiss\w*|lick\w*|flick\w*|swirl\w*|head of (?:his|the) (?:cock|dick|penis))\b/i.test(said)) {
        return String(prompt ?? '');
    }
    const rest = start < 0 ? [] : all.slice(start);
    if (/\b(?:deep ?throat\w*|down (?:her|the) throat|in(?:to)? her throat|all the way (?:in|down)|to the (?:base|root|hilt)|gag(?:s|ging|ged)?|whole (?:length|cock|thing)|balls[- ]deep|nose (?:against|pressed|buried))\b/i.test(said)) {
        return [...tags, 'deepthroat', ...rest, 'His whole length is down her throat, her lips pressed to the base of his cock.'].join(', ');
    }
    return [...tags, ...rest, 'Half his length is in her mouth, her lips stretched around his shaft and her cheeks hollowed as she sucks.'].join(', ');
}

/**
 * A writer's note about someone's framing that leaked into the tags ("john: silhouette"): words about the picture, not a
 * tag, and drawn as one. Tags of the form "name: words" go.
 * @param {string} prompt
 * @returns {string}
 */
export function dropFramingLeaks(prompt, names = []) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const leak = /^(?!score|rating|source|artist|style|year|quality)[a-z][a-z' -]{1,30}:\s+\S/i;
    // ...and "John with clenched teeth, John open mouth": a person's tags with their name in front, taken for the start
    // of the sentences, so the tags after them went in as sentences too (Ayla's frame, 2026-12-17). They go, and the
    // plain tags caught between them and the first real sentence go back to the tags.
    const rest = start < 0 ? [] : all.slice(start);
    const known = names.map(name => String(name ?? '').trim().split(/\s+/)[0]).filter(name => name.length > 1);
    // (tag-like after the name: "with clenched teeth", "open mouth"; "Elena in the mirror" is a sentence's start)
    const named = (/** @type {string} */ piece) => known.some(name => {
        const match = piece.match(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:with\\s+)?(\\p{Ll}[\\p{L}' -]*)$`, 'u'));
        return !!match && match[1].split(/\s+/).length <= 3 && !/\b(?:a|an|the|her|his|their|my|your|in|on|at|of|to|into|onto|from|by|behind|beside|under|over|and)\b/i.test(match[1]);
    });
    const real = rest.findIndex(piece => /\.\s*$/.test(piece) || piece.split(/\s+/).length >= 7);
    const lead = real > 0 ? rest.slice(0, real) : [];
    if (!tags.some(tag => leak.test(tag)) && !lead.some(named)) {
        return String(prompt ?? '');
    }
    const back = lead.some(named) ? lead.filter(piece => !named(piece) && /^[\p{Ll}@]/u.test(piece)) : [];
    const after = lead.some(named) ? rest.slice(real) : rest;
    return [...tags.filter(tag => !leak.test(tag)), ...back, ...after].join(', ');
}

/**
 * Sex seen from a phone set down: a wide shot of the room drew them small and the act lost (Ingrid at the window, "could
 * have better angle", 2026-12-17). Closer, from the thighs up with the room behind them; from the side when the writer
 * gave both side and behind. At a window her front stays flat on the glass: leaning forward drew her breasts hanging
 * free of it.
 * @param {string} prompt
 * @returns {{prompt: string, changed: boolean}}
 */
export function closerSex(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    const sex = tags.some(tag => /^(?:sex|vaginal|anal|standing sex|sex from behind|doggystyle|missionary|cowgirl position|reverse cowgirl position|prone bone|mating press|spooning)$/i.test(tag));
    const wide = tags.some(tag => /^(?:wide shot|very wide shot|full body)$/i.test(tag));
    if (!sex || !wide) {
        return { prompt: String(prompt ?? ''), changed: false };
    }
    const glass = tags.some(tag => /^(?:against glass|breasts on glass|hand on glass)$/i.test(tag));
    const behind = tags.some(tag => /^(?:standing sex|sex from behind|grabbing from behind|doggystyle)$/i.test(tag));
    let kept = tags.filter(tag => !/^(?:wide shot|very wide shot|full body)$/i.test(tag));
    if (kept.some(tag => /^from side$/i.test(tag))) {
        kept = kept.filter(tag => !/^from behind$/i.test(tag));
    }
    if (glass) {
        kept = kept.filter(tag => !/^(?:leaning forward|bent over)$/i.test(tag));
    }
    kept.push('cowboy shot');
    const lead = glass
        ? `Seen at waist height: she stands upright with her whole front pressed flat against the cold glass, her breasts squashed against it and her palms spread on it beside her face${behind ? ', the man pressed close behind her' : ''}.`
        : 'Seen at waist height, close enough that their bodies fill the picture, the room behind them.';
    return { prompt: [...kept, lead, ...rest].join(', '), changed: true };
}

/**
 * Her reflection in a window or water, outside a mirror picture: the tag drew a second her, in profile with her face on
 * the glass while she stood back from it (Ingrid's window selfie, 2026-12-17). Out of the tags, and "her reflection" in
 * the sentences becomes the glass. A mirror anywhere in it keeps it.
 * @param {string} prompt
 * @returns {string}
 */
export function noGhostReflection(prompt) {
    const all = splitTags(prompt);
    if (all.some(piece => /\bmirror/i.test(piece))) {
        return String(prompt ?? '');
    }
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const ghost = /^(?:reflection|reflections|reflection in glass|reflection in window|window reflection|her reflection|reflective glass)$/i;
    const said = /\b(?:her|his|their|its|a|the) (?:faint )?reflections?\b/i;
    const rest = start < 0 ? [] : all.slice(start);
    if (!tags.some(tag => ghost.test(tag)) && !rest.some(piece => said.test(piece))) {
        return String(prompt ?? '');
    }
    return [...tags.filter(tag => !ghost.test(tag)), ...rest.map(piece => piece.replace(new RegExp(said.source, 'gi'), 'the glass'))].join(', ');
}

/**
 * Her pressed to a window in the tags the model knows (Danbooru: against glass, hand on glass, breasts on glass): the
 * writer's "palm on glass", "breasts pressed against glass" went undrawn.
 * @param {string} prompt
 * @returns {string}
 */
export function glassTags(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const named = [
        [/^(?:palms?|hands?) (?:on|against|pressed (?:on|to|against)) (?:the )?(?:glass|window|windowpane)$/i, 'hand on glass'],
        [/^breasts? (?:press(?:ed)? )?(?:against|on|to) (?:the )?(?:glass|window|windowpane)$/i, 'breasts on glass'],
        [/^against (?:the )?(?:window|windowpane)$/i, 'against glass'],
    ];
    let changed = false;
    const out = [];
    for (const tag of tags) {
        const hit = named.find(([pattern]) => pattern.test(tag));
        const next = hit ? hit[1] : tag;
        changed ||= next !== tag;
        if (!out.some(own => own.toLowerCase() === next.toLowerCase())) {
            out.push(next);
        }
    }
    return changed ? [...out, ...(start < 0 ? [] : all.slice(start))].join(', ') : String(prompt ?? '');
}

/**
 * A shade the writer put on her hair in the sentence, when her own tag gives the colour plain: "a dark-blonde woman" with
 * "blonde hair" drew black roots on blonde (Paula, 2026-12-17). Her tag's colour, plain, in the sentence too.
 * @param {string} prompt
 * @returns {string}
 */
export function hairShadeAsTagged(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    if (start < 0) {
        return String(prompt ?? '');
    }
    const tags = all.slice(0, start);
    const SHADE = /\b(?:dark|dirty|ash|ashy|honey|golden|light|pale|strawberry|sandy|deep|bright|platinum)[- ](blonde?|brown|red|brunette)\b/gi;
    const plain = (/** @type {string} */ colour) => tags.some(tag => tag.toLowerCase() === `${colour.toLowerCase().replace(/^blond$/, 'blonde')} hair`);
    let changed = false;
    const rest = all.slice(start).map(piece => piece.replace(SHADE, (whole, colour) => {
        if (!plain(colour)) {
            return whole;
        }
        changed = true;
        return colour;
    }));
    return changed ? [...tags, ...rest].join(', ') : String(prompt ?? '');
}

/**
 * Words the writer tags with that the model doesn't know, as the tags it does (Ayla's chat, 2026-12-17): "big gold hoops"
 * drew small studs, "running mascara" nothing, "lipstick ring on penis" red blotches like a rash, "bra marks" red slashes
 * across her breasts, "red skin" a red man, "breathing through nose" snot, a bare "pubic hair" hair on her shaved pussy,
 * and his own hand round his cock ("hand on penis") switched off her own view's LoRA as if it were hers. Snot stays out
 * unless the story has it; so does her pubic hair when she's shaved; "cum" goes when nothing has come yet.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {{prompt: string, negative: string[]}}
 */
export function knownTags(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    let rest = start < 0 ? [] : all.slice(start);
    const said = `${description ?? ''} ${rest.join(' ')}`;
    const has = (/** @type {RegExp} */ pattern) => tags.some(tag => pattern.test(tag));
    const penis = has(/\b(?:penis|cock|fellatio|deepthroat|handjob)\b/i);
    const out = [];
    const push = (/** @type {string} */ tag) => {
        if (!out.some(own => own.toLowerCase() === tag.toLowerCase())) {
            out.push(tag);
        }
    };
    let underwire = false;
    for (const tag of tags) {
        const hoop = tag.match(/^(?:(?:big|large|huge|chunky|thin|small|little) )?(?:(gold|golden|silver) )?hoops?(?: earrings?)?$/i);
        if (hoop) {
            push('hoop earrings');
            if (hoop[1]) {
                push(`${hoop[1].toLowerCase().replace('golden', 'gold')} earrings`);
            }
        } else if (/^(?:running|run|smeared|smudged|streaked) mascara$|^mascara (?:running|streaks?|smeared|tracks)$|^mascara streaks?$/i.test(tag)) {
            push('runny makeup');
        } else if (/^lipstick (?:ring|stain|stains|smear|mark|marks)(?: on (?:penis|cock|shaft|him))?$/i.test(tag)) {
            // (no tag for it: "lipstick mark on penis" drew kiss prints on his belly, the rest red blotches like a rash)
        } else if (/^(?:bra|underwire|strap) (?:marks?|lines?|indents?)$/i.test(tag)) {
            underwire = true;
        } else if (/^(?:red skin|breathing through nose|nose breathing)$/i.test(tag)) {
            // (dropped)
        } else if (/^pubic hair$/i.test(tag) && has(/^(?:1boy|hetero|penis)$/i) && has(/^shaved pussy$/i)) {
            push('male pubic hair');
        } else if (/^(?:hand on penis|penis grab|holding penis)$/i.test(tag)
            && /\b(?:a man's|his) (?:own )?(?:hand|fist)\b[^.]{0,60}?\b(?:grips?|gripping|wrapped|round|around|strok\w*|pump\w*|holds?|holding)\b[^.]{0,25}?\bhis (?:own )?(?:bare )?(?:\w+ )?(?:cock|penis|shaft|dick)\b/i.test(said)) {
            push('male masturbation');
        } else if (/^cum$/i.test(tag) && !has(/^(?:ejaculation|facial|cumshot|after ejaculation|cum (?:on|in) \w+|cum on \w+ \w+)$/i)
            && !/\b(?:cum(?:s|ming)?|came|comes|finish\w*|spurt\w*|load)\b/i.test(String(description ?? ''))) {
            // (nothing has come yet: precum is its own tag)
        } else {
            push(tag);
        }
    }
    if (underwire && !rest.some(piece => /underwire|bra marks/i.test(piece))) {
        rest = [...rest, 'Faint pink lines curve under her breasts where the underwire pressed.'];
    }
    // ...and lipstick on his cock out of the sentences too: "with a red lipstick ring" drew a red band round it
    const LIP_ON_HIM = /,?\s*(?:with|and)\s+(?:a|its|the|her)\s+(?:[\w-]+\s+){0,2}lipstick\s+(?:ring|mark|smear|stain|smudge)s?\b(?:\s+(?:is\s+)?(?:visible\s+)?(?:round|around|on|along|at)\s+(?:the\s+)?(?:base\s+of\s+)?(?:his|the)\s+(?:cock|shaft|penis|dick)\b(?:\s+where[^,.]*)?)?/gi;
    const LIP_PIECE = /^(?:and\s+)?(?:a|its|the|her)\s+(?:[\w-]+\s+){0,2}lipstick\s+(?:ring|mark|smear|stain|smudge)s?\b[^.]*\b(?:cock|shaft|penis|dick)\b/i;
    if (penis) {
        const kept = [];
        rest.forEach((piece, index) => {
            if (LIP_PIECE.test(piece)) {
                // (only its own sentence goes; its full stop goes to the piece before, and what follows it stays)
                const end = piece.indexOf('.');
                if (end >= 0 && kept.length && !/[.!?]\s*$/.test(kept[kept.length - 1])) {
                    kept[kept.length - 1] += '.';
                }
                const after = end >= 0 ? piece.slice(end + 1).trim() : '';
                if (after) {
                    kept.push(after);
                }
                return;
            }
            kept.push(/\b(?:cock|shaft|penis|dick)\b/i.test(piece) || /\b(?:cock|shaft|penis|dick)\b/i.test(rest[index - 1] ?? '') ? piece.replace(LIP_ON_HIM, '') : piece);
        });
        rest = kept;
    }
    // (black: "runny makeup" alone ran red under her eyes, like blood, Ayla's replay)
    const runny = out.some(tag => /^runny makeup$/i.test(tag));
    if (runny && !rest.some(piece => /\bmascara\b/i.test(piece))) {
        rest = [...rest, 'Thin black streaks of mascara run down her cheeks from her eyes.'];
    }
    const negative = runny ? ['blood'] : [];
    // (where it comes: her mouth on him, gagging, tears)
    if (has(/^(?:fellatio|deepthroat|irrumatio|gagging|penis in mouth|face in crotch|tears|crying|streaming tears)$/i) && !/\b(?:snot|runny nose|sniffl\w*|nose running)\b/i.test(said)) {
        negative.push('snot');
    }
    if (has(/^shaved pussy$/i)) {
        negative.push('female pubic hair');
    }
    return { prompt: [...out, ...rest].join(', '), negative };
}

/**
 * Panties the description pushes aside, with nothing inside her: they stay on her, aside, not hanging off one leg (the
 * leg is for sex, where "aside" drew them still on her; Ayla touching herself, 2026-12-17).
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function asideAsSaid(prompt, description = '') {
    if (!/\b(?:pushed|pulled|tugged|moved|hooked|shoved|held|nudged)\s+(?:\w+\s+){0,2}aside\b|\baside\b/i.test(String(description ?? ''))) {
        return String(prompt ?? '');
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (tags.some(tag => /^(?:sex|vaginal|anal|penetration|imminent penetration)$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const leg = tags.find(tag => / around one leg$/i.test(tag));
    if (!leg) {
        return String(prompt ?? '');
    }
    const garment = leg.replace(/ around one leg$/i, '');
    const kept = tags.flatMap(tag => (tag === leg ? [garment, 'panties aside'] : [tag]));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * Her own view by the writer's own sentence ("Seen through her own eyes, looking down at her bare chest") without the
 * tag: drawn from in front, her face in it with someone else's short hair (Ayla's hallway photo, 2026-12-17).
 * @param {string} prompt
 * @returns {string}
 */
export function herOwnEyes(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    if (!rest.some(piece => /\bthrough her own eyes\b|\bher own (?:view|pov)\b/i.test(piece)) || tags.some(tag => /^female pov$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !/^(?:from side|from front|from behind|from below)$/i.test(tag));
    const at = Math.max(0, kept.findIndex(tag => /^(?:pov|1girl|solo)$/i.test(tag)));
    kept.splice(at, 0, ...['female pov', 'pov'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    return [...kept, ...rest].join(', ');
}

/**
 * "female pov" in the user's own view as a man: the writer's tag turned the his-view fixes off (the bed drawn behind her
 * while he sat on its edge, Ayla's 2026-12-17).
 * @param {string} prompt
 * @returns {string}
 */
export function notHerView(prompt) {
    const tags = splitTags(prompt);
    return tags.some(tag => /^female pov(?: looking down her breasts)?$/i.test(tag)) ? tags.filter(tag => !/^female pov(?: looking down her breasts)?$/i.test(tag)).join(', ') : String(prompt ?? '');
}

/**
 * Her own looks back in a picture that stopped being her own view (her shot in sex drawn from the side): her hair and
 * eyes had been left out as the camera's holder, and the side shot drew a stranger with short hair (Ayla, 2026-12-17;
 * her own view on her back drew two bodies instead).
 * @param {string} prompt
 * @param {string} base Her base prompt
 * @returns {string}
 */
export function looksBack(prompt, base) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const looks = splitTags(base).filter(tag => /\b(?:hair|eyes|bangs|fringe|ponytail|braids?|twintails|bun|sidelocks|ahoge|skin|freckles|mole)\b/i.test(tag) && !/\b(?:pubic|armpit|body) hair\b/i.test(tag))
        .filter(tag => !tags.some(own => own.toLowerCase() === tag.toLowerCase()));
    if (!looks.length) {
        return String(prompt ?? '');
    }
    const at = tags.findIndex(tag => /^1girl$/i.test(tag)) + 1;
    const kept = [...tags];
    kept.splice(at > 0 ? at : kept.length, 0, ...looks);
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * A blowjob or her hands on him isn't sex: the writer's "sex" tag on it brought her pussy juice and wetness in, made his
 * condom wet "with her juices", and took her thong down one leg though she still wore it (Ayla's replay, 2026-12-17).
 * @param {string} prompt
 * @returns {string}
 */
export function oralIsNotSex(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const oral = tags.some(tag => /^(?:fellatio|deepthroat|irrumatio|licking penis|handjob|paizuri|penis on tongue)$/i.test(tag));
    const inside = tags.some(tag => /^(?:vaginal|anal|penetration|missionary|doggystyle|cowgirl position|reverse cowgirl position|prone bone|standing sex|sex from behind|mating press|spooning|cunnilingus|fingering|69)$/i.test(tag));
    if (!oral || inside || !tags.some(tag => /^sex$/i.test(tag) || / around one leg$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !/^sex$/i.test(tag)).map(tag => tag.replace(/ around one leg$/i, ''));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/** A face that says something in sex (bland ones, blush, open mouth, a smile, don't count) */
const STRONG_FACE = /^(?:moaning|closed eyes|eyes closed|half-closed eyes|rolling eyes|eyes rolled back|ahegao|head back|tongue out|drooling|tears|crying|biting lip|biting own lip|clenched teeth|furrowed brow|eyes squeezed shut|panting|torogao|wince|pleasure face|wavy mouth|mouth wide open|parted lips)$/i;
const FACE_POOLS = {
    soft: ['parted lips', 'half-closed eyes', 'biting own lip', 'furrowed brow'],
    hot: ['half-closed eyes', 'head back', 'eyes closed', 'furrowed brow', 'biting own lip', 'panting'],
    peak: ['eyes rolled back', 'mouth wide open', 'tongue out', 'drooling', 'eyes squeezed shut', 'head back', 'clenched teeth', 'tears'],
};
const CLOSED_EYES = /^(?:eyes closed|closed eyes|eyes squeezed shut|eyes rolled back)$/i;

/**
 * Her face in sex with some range, as hot as the moment: a slow or shy time parted lips or a bitten lip, most sex
 * moaning with her eyes half-closed or her head back, the peak or rough sex her eyes rolled back or squeezed shut, her
 * mouth wide open, her tongue out. A new pick each time, only where her face is a bland one; what the writer gave her
 * mood stays. From a phone set down or someone else's camera she isn't posing: looking at viewer goes, unless the
 * description has her look at it. Frames had her staring into the lens mid-sex (the user's call, 2026-12-17).
 * @param {string} prompt
 * @param {{ propped?: boolean, posing?: boolean, description?: string, rand?: () => number }} [how] posing: her own
 *   selfie or his view, where looking at the camera is looking at him
 * @returns {{ prompt: string, negative: string[] } | null}
 */
export function sexFace(prompt, { posing = false, description = '', rand = Math.random } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    let tags = start < 0 ? all : all.slice(0, start);
    const oral = tags.some(tag => /^(?:fellatio|deepthroat|irrumatio|licking penis|cunnilingus|anilingus|paizuri)$/i.test(tag));
    if (!isSexAct(tags) || oral) {
        return null;
    }
    const negative = [];
    const looksAtIt = /\b(?:looks?|looking|stares?|staring|gazes?|eyes)\b[^.]{0,25}\b(?:camera|phone|lens)\b/i.test(String(description ?? ''));
    if (!posing && !looksAtIt && tags.some(tag => /^looking at viewer$/i.test(tag))) {
        tags = tags.filter(tag => !/^looking at viewer$/i.test(tag));
        negative.push('looking at viewer');
    }
    // (her face away from the camera with nothing turning it: nothing to give it)
    const back = tags.some(tag => /^(?:from behind|back|facing away|top-down bottom-up)$/i.test(tag)) && !tags.some(tag => /^(?:looking back|looking at viewer|from side|profile)$/i.test(tag));
    const strong = tags.filter(tag => STRONG_FACE.test(tag));
    if (back || strong.length >= 2) {
        return negative.length ? { prompt: [...tags, ...(start < 0 ? [] : all.slice(start))].join(', '), negative } : null;
    }
    const level = tags.some(tag => HEAT_PEAK.test(tag)) ? 'peak' : tags.some(tag => HEAT_SOFT.test(tag) || SHY_FACE.test(tag)) ? 'soft' : 'hot';
    const watching = tags.some(tag => /^looking at viewer$/i.test(tag));
    const pool = FACE_POOLS[level].filter(tag => !tags.some(own => own.toLowerCase() === tag) && !(watching && CLOSED_EYES.test(tag)));
    const picks = [];
    while (picks.length < (level === 'soft' ? 1 : 2) && pool.length) {
        picks.push(...pool.splice(Math.floor(rand() * pool.length), 1));
    }
    // (she moans in any sex past a shy start)
    const add = [...(level !== 'soft' && !tags.some(tag => /^moaning$/i.test(tag)) ? ['moaning'] : []), ...picks];
    return { prompt: [...tags, ...add, ...(start < 0 ? [] : all.slice(start))].join(', '), negative };
}

/** A colour named for a neon light, as the place says it */
const NEON_COLOUR = /\b(purple|pink|magenta|violet|blue|cyan|teal|red|green|orange|yellow|white)\s+neon\b|\bneon\s+(?:light\s+)?(?:in\s+)?(purple|pink|magenta|violet|blue|cyan|teal|red|green|orange|yellow|white)\b/i;
/** Inside somewhere, and what kind of room, for the light it would have at night */
const INDOOR = /\b(?:bedroom|bed|living room|sofa|couch|kitchen|bathroom|shower|bathtub|hotel|apartment|flat|room|office|indoors|hallway|corridor|elevator|lift|car|tram|train|bus|taxi|bar|pub|club|restaurant|cafe|café|studio|changing room|fitting room|locker room|booth)\b/i;
const OUTDOOR = /\b(?:street|outdoors|outside|park|beach|alley|garden|balcony|rooftop|parking|forest|pier|riverside|plaza|square|courtyard|bridge)\b/i;

/**
 * The hour a message is set at, from its last clock time ("**[Ayla 21:05]**", "at 23:40"): what tells night from
 * day when the place doesn't say. null when it gives none.
 * @param {string} text
 * @returns {number | null}
 */
export function messageHour(text) {
    const times = [...String(text ?? '').matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)];
    return times.length ? Number(times[times.length - 1][1]) : null;
}

/**
 * The scene lit the way a film shot is: by the light the place already has, named with where it falls. "Low warm
 * light, dim room" alone lit everything flat and even; a sheer curtain lit from behind by a lamp, or the city
 * lights behind a window, gave the user's favourite pictures (2026-12-17). Faces stay lit: the light is from one
 * side, a rim along her, the rest of the room in shadow. The place's own light first (a lamp, neon, candles, city
 * lights through a window, daylight or sunset, moonlight); when it names none, the hour does: at night a room gets
 * the lamp it would have (a bedside lamp, a floor lamp by the sofa, the light over the counter or above the mirror, a
 * bar's low lights, streetlights past a car window), a street its streetlights, and by day the window's daylight or
 * the sun. Rain or snow in the place or the message is seen. A flash photo, a silhouette scene and her wrists held
 * down (the light's line loosened his grip) keep their own.
 * @param {string} prompt
 * @param {{ hour?: number | null, message?: string }} [when] hour: the message's clock; message: its text, for the weather
 * @returns {string}
 */
export function addLighting(prompt, { hour = null, message = '' } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const text = all.join(', ');
    if (tags.some(tag => /^(?:flash|camera flash|silhouette|backlighting|no humans|scenery|holding another's wrists?)$/i.test(tag))
        || sentence.some(piece => /\b(?:the only light|lit from the side|rim of light)\b/i.test(piece))) {
        return String(prompt ?? '');
    }
    const late = hour !== null && hour !== undefined && (hour >= 19 || hour < 6);
    const early = hour !== null && hour !== undefined && hour >= 7 && hour < 18;
    const night = /\b(?:night|nighttime|midnight|dim room|dark room|late at night)\b/i.test(text) || (late && !/\b(?:daylight|daytime|sunlight|morning|afternoon)\b/i.test(text));
    const neon = NEON_COLOUR.exec(text);
    const indoor = INDOOR.test(text);
    /** @type {string} */
    let light = '';
    if (neon) {
        const colour = (neon[1] ?? neon[2]).toLowerCase();
        light = `The light is the ${colour} neon to one side, a bright ${colour} rim along her hair, cheek and shoulder, the rest falling into deep shadow.`;
    } else if (/\bneon\b/i.test(text)) {
        light = 'The light is the neon to one side, a bright coloured rim along her hair, cheek and shoulder, the rest falling into deep shadow.';
    } else if (/\bcandle(?:s|light|lit)?\b/i.test(text)) {
        light = 'The light is warm flickering candlelight low to one side, soft golden highlights on her skin, the room around in shadow.';
    } else if (/\b(?:city lights|cityscape|skyline|night city)\b/i.test(text)) {
        light = 'The city lights glow through the window behind, a cool rim of light along her outline, her front softly lit.';
    } else if (/\b(?:sunset|golden hour|dusk)\b/i.test(text)) {
        light = 'Low golden sunset light comes from the side, warm highlights along her skin and long soft shadows.';
    } else if (/\bmoonlight|moonlit\b/i.test(text)) {
        light = 'Pale moonlight falls from the window to one side, a silver rim along her skin, the rest in soft blue shadow.';
    } else if (/\b(?:lamp|lamplight|bedside light|low warm light|warm light|fairy lights|string lights)\b/i.test(text)) {
        light = 'The light comes from the warm lamp to one side, lighting her from the side with a soft rim of light along her body, the rest of the room falling into shadow.';
    } else if (!night && /\b(?:daylight|daytime|sunlight|sunlit|sunny|morning|afternoon|window light|bright room)\b/i.test(text)) {
        light = 'Soft daylight comes through the window to one side, warm highlights and gentle shadows across her.';
    } else if (night && indoor) {
        // (the place names no light: the one such a room has at night)
        const source = /\b(?:bathroom|shower|bathtub)\b/i.test(text) ? 'the warm light above the mirror'
            : /\bkitchen\b/i.test(text) ? 'the warm light over the counter'
                : /\b(?:bar|pub|club|restaurant|cafe|café|booth)\b/i.test(text) ? 'the low warm lights of the bar'
                    : /\b(?:car|tram|train|bus|taxi)\b/i.test(text) ? 'the streetlights sliding past the window'
                        : /\b(?:living room|sofa|couch)\b/i.test(text) ? 'a warm floor lamp'
                            // (a hallway has its own light, not a bedside lamp: one stood in Ayla's, 2026-12-17)
                            : /\b(?:hallway|hall|corridor|entryway|entrance|stairs|stairwell|landing|shoe rack)\b/i.test(text) ? 'the dim light from the hallway ceiling'
                                : /\b(?:bedroom|bed|bedside|nightstand)\b/i.test(text) ? 'a warm bedside lamp' : 'a warm lamp';
        light = `The light comes from ${source} to one side, lighting her from the side with a soft rim of light along her body, the rest falling into shadow.`;
    } else if (night && OUTDOOR.test(text)) {
        light = 'The warm glow of the streetlights falls from one side, a soft rim of light along her, the street behind in shadow.';
    } else if (early && indoor) {
        light = 'Soft daylight comes through the window to one side, warm highlights and gentle shadows across her.';
    } else if (early && OUTDOOR.test(text)) {
        light = 'Bright sunlight comes from one side, warm highlights on her skin and soft shadows.';
    }
    if (!light) {
        return String(prompt ?? '');
    }
    // Rain or snow, where the place or the message has it
    const weatherText = `${text} ${String(message ?? '')}`;
    const rain = /\b(?:raining|rainy|rain (?:outside|on the window|against|pours|falls|lashing)|downpour|thunderstorm|storm outside)\b/i.test(weatherText) || tags.some(tag => /^rain$/i.test(tag));
    const snow = /\b(?:snowing|snowfall|snow (?:outside|falls|falling)|blizzard)\b/i.test(weatherText) || tags.some(tag => /^snow(?:ing)?$/i.test(tag));
    const weather = rain ? (indoor ? 'Rain streaks the window behind her, its reflections on her skin.' : 'Rain falls, the ground wet and shining.')
        : snow ? (indoor ? 'Snow drifts past the window behind her.' : 'Snow falls softly around her.') : '';
    // ("cinematic", "rim" and "dramatic lighting" are no Danbooru tags, so they did little: the ones it knows, sidelighting
    // for a light from one side, dim lighting and chiaroscuro at night, made the room moodier on one test seed of two)
    const side = /\b(?:to one side|from the side|from one side|beside her|at her side)\b/i.test(light);
    const add = ['cinematic lighting', 'rim lighting', ...(side ? ['sidelighting'] : []), ...(night ? ['dramatic lighting', 'dim lighting', 'chiaroscuro'] : []), ...(rain ? ['rain'] : snow ? ['snow'] : [])]
        .filter(tag => !tags.some(own => own.toLowerCase() === tag));
    return [...tags, ...add, ...sentence, light, ...(weather ? [weather] : [])].join(', ');
}

/**
 * A condom the writer names that isn't on him ("his cock in his hand and the condom off") came out as pink scraps
 * scattered over the bed (2026-12-17): when no condom is in the tags, loose ones and wrappers are kept out.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] } | null}
 */
export function strayCondoms(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const said = (start < 0 ? [] : all.slice(start)).some(piece => /\bcondoms?\b/i.test(piece));
    if (!said || tags.some(tag => /\bcondom\b/i.test(tag))) {
        return null;
    }
    return { prompt: String(prompt ?? ''), negative: ['condom', 'condom wrapper', 'used condom', 'pink condom'] };
}

/**
 * The rough-sex LoRAs (Thrust Ripple, Fucked Senseless) draw men brown and condoms green: in rough sex, a man whose skin
 * isn't asked for stays out of dark-skinned, and the condom stays clear (2026-12-17).
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] } | null}
 */
export function roughSexSkin(prompt) {
    const tags = splitTags(prompt);
    if (!tags.some(tag => /^rough sex$/i.test(tag))) {
        return null;
    }
    const negative = [...(tags.some(tag => /^dark-skinned male$/i.test(tag)) ? [] : ['dark-skinned male']),
        ...(tags.some(tag => /\bcondom\b/i.test(tag)) ? ['green condom', 'blue condom', 'purple condom', 'pink condom', 'colored condom'] : [])];
    return negative.length ? { prompt: String(prompt ?? ''), negative } : null;
}

/** Her nipples' colour as her looks give it: the scene's light darkened brown ones nearly black (Ayla, 2026-12-17) */
export function keepNippleTone(prompt) {
    const tags = splitTags(prompt);
    const tone = tags.find(tag => /^(?:pink|light pink|pale pink|peach|light brown|brown|rosy) nipples$/i.test(tag));
    return tone ? { prompt: String(prompt ?? ''), negative: ['dark nipples', ...(/pink|peach|rosy/i.test(tone) ? ['brown nipples'] : [])] } : null;
}

/** What stays on her from one picture to the next, until she cleans up: tag, where it shows, how long it lasts */
const CARRIED = [
    [/^(?:facial|cum on face|cum on mouth|cum on lips|cum on eyelashes)$/i, 'cum on face', 'face', 'fluid'],
    [/^cum on hair$/i, 'cum on hair', 'face', 'fluid'],
    [/^(?:cum on breasts?|cum on chest|cum on nipples?|cum on collarbone|cum on cleavage)$/i, 'cum on breasts', 'chest', 'fluid'],
    [/^(?:cum on stomach|cum on belly|cum on navel)$/i, 'cum on stomach', 'chest', 'fluid'],
    [/^(?:cum on ass|cum on back|cum on lower back)$/i, 'cum on ass', 'back', 'fluid'],
    [/^cum on thighs?$/i, 'cum on thighs', 'legs', 'fluid'],
    [/^(?:running mascara|smeared mascara|smeared makeup|ruined makeup)$/i, 'running mascara', 'face', 'makeup'],
    [/^(?:smeared lipstick|lipstick smear|lipstick on chin)$/i, 'smeared lipstick', 'face', 'makeup'],
    [/^(?:messy hair|disheveled hair|tousled hair|bedhead|sex hair)$/i, 'messy hair', 'face', 'hair'],
    [/^(?:hickey|hickeys|love bite|love bites|bite mark|bite marks)$/i, 'hickey', 'face', 'mark'],
    [/^(?:handprint|red handprint|handprint on ass|spanked)$/i, 'handprint', 'back', 'mark'],
    [/^(?:very sweaty|sweaty)$/i, 'sweaty', 'body', 'sweat'],
];
/** How many messages each lasts without a word about it */
const CARRY_FOR = { fluid: 12, makeup: 12, hair: 12, mark: 40, sweat: 4 };
const CLEANED = /\b(?:shower(?:ed|s|ing)?|bath(?:ed|ing|s)?|(?:took|takes|having|had|run|ran|runs) a bath|wash(?:es|ed|ing)? (?:up|off|herself|her face|it off|her hair)|wip(?:e|es|ed|ing) (?:it |herself |her face |her chest |off|clean|away)|clean(?:s|ed|ing)? (?:up|off|herself|her face)|freshen(?:s|ed|ing)? up|towel(?:s|ed|led|ling)? (?:off|herself|dry)|makeup remover|tissues?)\b/i;
const HAIR_FIXED = /\b(?:brush(?:es|ed|ing)? (?:her|my) hair|fix(?:es|ed|ing)? (?:her|my) hair|(?:ties|tied|redoes|redid|puts|put) (?:her|my) hair (?:up|back)|(?:a )?fresh ponytail)\b/i;
const SLEPT = /\b(?:slept|woke up|wakes up|waking up|next morning|the morning after|good morning|overnight)\b/i;

/**
 * What the story left on her in the latest picture of her before this one (his cum on her face or breasts, her
 * mascara run, messy hair, a love bite, a handprint, the sweat), still on her now unless the messages since have her
 * clean up: a shower or a wipe takes the cum, the makeup and the sweat, a brush her hair, a night's sleep the cum and
 * sweat. Each lasts so many messages at most (sweat a few, cum and makeup a dozen, marks forty). A selfie at the
 * bathroom mirror right after a facial had a clean face (the user's call, 2026-12-17).
 * @param {{ name?: string, mes?: string, extra?: any }[]} chat
 * @param {number} messageId The message the picture is for
 * @param {{ excludeKey?: string, name?: string, description?: string }} [options] name: whose pictures (the sender)
 * @returns {{ tag: string, area: string, kind: string }[]}
 */
export function findBodyState(chat, messageId, { excludeKey = '', name = '', description = '' } = {}) {
    for (let i = Math.min(Number(messageId), chat.length - 1); i >= 0; i--) {
        if (name && chat[i]?.name && chat[i].name !== name) {
            continue;
        }
        const photos = chat[i]?.extra?.phone_photos;
        if (!photos || typeof photos !== 'object') {
            continue;
        }
        const latest = Object.entries(photos)
            .filter(([key, photo]) => !(i === messageId && key === excludeKey) && typeof photo?.prompt === 'string' && photo.kind !== 'screenshot')
            .sort(([, a], [, b]) => (b.created ?? 0) - (a.created ?? 0))[0];
        if (!latest) {
            continue;
        }
        const before = splitTags(latest[1].prompt);
        const tags = before.slice(0, Math.max(0, sentenceStart(before)) || before.length);
        // What came after it: the later messages, and this one's own words
        const since = [...chat.slice(i + 1, messageId + 1).map(entry => String(entry?.mes ?? '')), String(description ?? '')].join('\n');
        const gap = Number(messageId) - i;
        const cleaned = CLEANED.test(since);
        const slept = SLEPT.test(since);
        const found = [];
        for (const [pattern, tag, area, kind] of CARRIED) {
            if (!tags.some(own => pattern.test(own)) || found.some(item => item.tag === tag) || gap > CARRY_FOR[kind]) {
                continue;
            }
            if ((cleaned && ['fluid', 'makeup', 'sweat'].includes(kind)) || (cleaned && kind === 'hair' && /\bshower|bath|wash/i.test(since))
                || (kind === 'hair' && HAIR_FIXED.test(since)) || (slept && ['fluid', 'sweat'].includes(kind))) {
                continue;
            }
            found.push({ tag, area, kind });
        }
        return found;
    }
    return [];
}

/**
 * What's still on her (findBodyState) put in the picture, where it shows: her face and neck when her face is in it, her
 * breasts and stomach when her front is bare, her bottom from behind when it's bare, her thighs when they are. Said in
 * a sentence too, as left from before.
 * @param {string} prompt
 * @param {{ tag: string, area: string, kind: string }[]} state
 * @returns {string}
 */
export function carryBodyState(prompt, state) {
    if (!state?.length) {
        return String(prompt ?? '');
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = re => tags.some(tag => re.test(tag));
    const back = has(/^(?:from behind|back|back view|facing away|doggystyle|sex from behind|all fours|on all fours|bent over|top-down bottom-up|lying on stomach|prone bone|ass focus)$/i);
    const faceShows = !has(/^(?:head out of frame|faceless female|lower body)$/i) && (!back || has(/^(?:looking back|looking at viewer|looking over shoulder)$/i));
    const bareFront = !back && has(/^(?:nude|completely nude|naked|topless|bare breasts|breasts out|nipples|open shirt|breasts)$/i);
    const bareBack = back && has(/^(?:nude|completely nude|naked|bottomless|ass|bare ass|panties around legs|panty pull|skirt lift)$/i);
    const bareLegs = has(/^(?:nude|completely nude|naked|bottomless|thighs|spread legs|panties|bare legs)$/i);
    const shows = { face: faceShows, chest: bareFront, back: bareBack, legs: bareLegs, body: true };
    // (a finish in this picture is fresh cum, not what's left from before)
    const fresh = tags.some(tag => /^(?:ejaculation|cum|facial|cumshot|projectile cum|cum on \w+)$/i.test(tag));
    const kept = state.filter(item => shows[item.area] && !(fresh && item.kind === 'fluid') && !tags.some(own => own.toLowerCase() === item.tag));
    if (!kept.length) {
        return String(prompt ?? '');
    }
    const said = {
        'cum on face': 'his cum on her face', 'cum on hair': 'his cum in her hair', 'cum on breasts': 'his cum on her breasts',
        'cum on stomach': 'his cum on her stomach', 'cum on ass': 'his cum on her bottom', 'cum on thighs': 'his cum on her thighs',
        'running mascara': 'her mascara run', 'smeared lipstick': 'her lipstick smeared', 'messy hair': 'her hair a mess',
        hickey: 'a love bite on her neck', handprint: 'a red handprint on her bottom', sweaty: 'her skin still damp with sweat',
    };
    const words = kept.map(item => said[item.tag]).filter(Boolean);
    const line = `Still from earlier: ${words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]}.`;
    return [...tags, ...kept.map(item => item.tag), ...(start < 0 ? [] : all.slice(start)), line].join(', ');
}

/** Garments of an outfit, as they'd lie on the floor once off */
const GARMENT = /\b((?:\w+\s+){0,2}(?:dress|skirt|blouse|shirt|top|jeans|trousers|pants|shorts|sweater|jumper|hoodie|cardigan|jacket|bra|panties|thong|lingerie|bodysuit|stockings|tights|heels|pumps))\b/gi;

/**
 * The room tells what happened, in a picture that takes the room in (a phone set down, a wide or full-body shot): her
 * clothes from before on the floor once she's out of them, the bed rumpled after sex, wine glasses after a date. Small
 * and in the background, from what's known: the outfit she had on in the picture before, the act, the message.
 * @param {string} prompt
 * @param {{ outfitBefore?: string, message?: string, propped?: boolean, sameRoom?: boolean }} [known] sameRoom: the
 *   picture before was in this same room, so what she had on then is on its floor
 * @returns {string}
 */
export function roomTellsStory(prompt, { outfitBefore = '', message = '', propped = false, sameRoom = false } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = re => tags.some(tag => re.test(tag));
    const wide = propped || has(/^(?:wide shot|very wide shot|full body|fixed perspective view|side perspective view)$/i);
    const room = /\b(?:bedroom|bed|hotel|living room|sofa|couch|apartment|flat)\b/i.test(all.join(', '));
    if (!wide || !room) {
        return String(prompt ?? '');
    }
    const props = [];
    const add = [];
    const undressed = has(/^(?:nude|completely nude|naked|topless|bottomless)$/i);
    // (only where she took them off: the picture before was in this same room)
    if (undressed && outfitBefore && sameRoom) {
        const worn = all.join(', ').toLowerCase();
        const seen = new Set();
        const off = [...String(outfitBefore).matchAll(GARMENT)].map(m => m[1].trim().toLowerCase())
            .filter(garment => !worn.includes(garment.split(/\s+/).pop()))
            .filter((garment) => { const noun = garment.split(/\s+/).pop(); if (seen.has(noun)) { return false; } seen.add(noun); return true; })
            .slice(0, 2);
        if (off.length) {
            props.push(`her ${off.join(' and her ')} lying where they were dropped on the floor`);
            add.push('clothes on floor');
        }
    }
    const sex = has(/^(?:sex|vaginal|anal|after sex|missionary|cowgirl position|doggystyle|sex from behind|prone bone|mating press)$/i);
    if (sex && /\bbed\b/i.test(all.join(', '))) {
        props.push('the sheets rumpled and pulled loose');
    }
    // (wine being poured or drunk here and now, not a wine bar mentioned)
    if (/\b(?:glass(?:es)? of (?:red |white )?wine|wine ?glass(?:es)?|pour(?:s|ed|ing)? (?:(?:the|some|more|us|me|him|her|them|another|a|glass|of)\s+){0,4}wine|bottle of wine|sip(?:s|ped|ping)? (?:her |my |the )?wine|drinking wine)\b/i.test(String(message ?? '')) && !/\bwine\b/i.test(all.join(', '))) {
        props.push('two half-empty wine glasses on the nightstand');
    }
    if (!props.length) {
        return String(prompt ?? '');
    }
    const line = `In the background, ${props.join(', ')}.`;
    return [...tags, ...add.filter(tag => !tags.some(own => own.toLowerCase() === tag)), ...(start < 0 ? [] : all.slice(start)), line].join(', ');
}

/**
 * The man with her drawn the same from picture to picture: his skin and build from his looks (his base prompt, or
 * yours when it's you), even with his face out of the picture. Unnamed, he drifted: a silhouette drew him dark-skinned
 * (the user's Ayla chat). Fair or pale skin keeps a dark-skinned man out; dark or brown skin asks for it.
 * @param {string} prompt
 * @param {string} looks His looks, as his base prompt or persona gives them
 * @returns {{ prompt: string, negative: string[] } | null}
 */
export function hisLooks(prompt, looks) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const man = tags.some(tag => /^(?:\d\+?boys?|1boy|multiple boys|hetero|faceless male|pov hands|male focus)$/i.test(tag));
    const text = String(looks ?? '');
    if (!man || !text.trim()) {
        return null;
    }
    const add = [];
    const negative = [];
    if (/\b(?:dark|black|brown|ebony|deep brown|dark brown)\b[^,.;\]]{0,15}\bskin\b|\bdark-skinned\b/i.test(text)) {
        add.push('dark-skinned male');
    } else if (/\b(?:pale|fair|light|white|porcelain|light-skinned)\b[^,.;\]]{0,15}\bskin\b/i.test(text)) {
        // (asked for too: the negative alone barely held against the rough-sex LoRAs' brown men)
        add.push('light-skinned male');
        negative.push('dark-skinned male');
    }
    if (/\b(?:muscular|broad[- ]shouldered|bulky|burly|built)\b/i.test(text)) {
        add.push('muscular male');
    } else if (/\b(?:lean|athletic|toned|fit|wiry)\b/i.test(text)) {
        add.push('toned male');
    }
    const extra = add.filter(tag => !tags.some(own => own.toLowerCase() === tag));
    if (!extra.length && !negative.length) {
        return null;
    }
    const at = tags.findIndex(tag => /^(?:\d\+?boys?|1boy|multiple boys)$/i.test(tag));
    const kept = [...tags];
    kept.splice(at < 0 ? kept.length : at + 1, 0, ...extra);
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start))].join(', '), negative };
}

/** Framings close enough for a phone camera's soft background, and those that take everything in */
const CLOSE_SHOT =/^(?:selfie|mirror selfie|close-up|portrait|upper body|cowboy shot|pov|female pov|face focus|breast focus|ass focus|food focus)$/i;
const WIDE_SHOT = /^(?:wide shot|very wide shot|full body|scenery|landscape|cityscape|panorama|no humans)$/i;

/**
 * Depth of field for a close phone shot (a selfie, a close-up, someone's own view): the background falls soft, as
 * a phone camera makes it. A wide shot, or a phone propped up to take the room in, stays sharp throughout.
 * @param {string} prompt
 * @param {{ propped?: boolean }} [options]
 * @returns {string}
 */
export function addDepthOfField(prompt, { propped = false } = {}) {
    const tags = splitTags(prompt);
    if (propped || !tags.some(tag => CLOSE_SHOT.test(tag)) || tags.some(tag => WIDE_SHOT.test(tag) || /^(?:depth of field|blurry background)$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const at = sentenceStart(tags);
    tags.splice(at < 0 ? tags.length : at, 0, 'depth of field');
    return tags.join(', ');
}

/** A first-person view's camera angle, and the poses that give it when the writer names none */
const POV_ANGLE = /^(?:from (?:above|below|side|behind)|straight-on|high angle|low angle|dutch angle|from the side)$/i;
const SEEN_FROM_BELOW = /^(?:girl on top|cowgirl position|reverse cowgirl position|straddling|upright straddle|facesitting|standing over)$/i;
const SEEN_FROM_ABOVE = /^(?:on back|lying|kneeling|on stomach|all fours|on all fours|doggystyle|prone bone|missionary|squatting|fellatio|paizuri)$/i;
const SEEN_LEVEL = /^(?:standing sex|standing missionary|standing split|suspended congress|against wall)$/i;

/**
 * Gives a first-person view its angle from the pose in view when the writer gave none: someone lying, kneeling
 * or on all fours is seen from above, someone on top from below. Without one the model picks a side view, and
 * it's no one's eyes. A woman's own view is left as written (looking down at herself, or up from her pillow).
 * @param {string} prompt
 * @returns {string}
 */
export function addPovAngle(prompt) {
    let tags = splitTags(prompt);
    if (!tags.some(tag => /^pov$/i.test(tag)) || tags.some(tag => /^female pov$/i.test(tag))) {
        return String(prompt ?? '');
    }
    // Standing up together, his eyes are level with her: from above tips her over as if she lay on a bed
    if (tags.some(tag => SEEN_LEVEL.test(tag))) {
        tags = dropTags(tags, tag => /^(?:from above|from below|high angle|low angle)$/i.test(tag));
        if (!tags.some(tag => POV_ANGLE.test(tag) || /^straight-on$/i.test(tag))) {
            const at = sentenceStart(tags);
            tags.splice(at < 0 ? tags.length : at, 0, 'straight-on');
        }
        return tags.join(', ');
    }
    if (tags.some(tag => POV_ANGLE.test(tag))) {
        return String(prompt ?? '');
    }
    const angle = tags.some(tag => SEEN_FROM_BELOW.test(tag)) ? 'from below' : tags.some(tag => SEEN_FROM_ABOVE.test(tag)) ? 'from above' : '';
    if (!angle) {
        return String(prompt ?? '');
    }
    const sentence = sentenceStart(tags);
    tags.splice(sentence < 0 ? tags.length : sentence, 0, angle);
    return tags.join(', ');
}

/**
 * Negative tags that keep a picture to the people its count tags give: no second man in the background, no
 * man at all in a picture of women with nothing of a man in it, no second panel; and a man's dark skin off a
 * woman who hasn't any, and the other way round.
 * @param {string} prompt
 * @returns {string[]}
 */
export function getPeopleGuards(prompt) {
    const text = String(prompt ?? '').toLowerCase();
    const has = tag => new RegExp(`(^|[^a-z])${tag}([^a-z]|$)`).test(text);
    const guards = [];
    const add = (tag) => {
        if (!has(tag) && !guards.includes(tag)) {
            guards.push(tag);
        }
    };
    // As many people as the count tags say: one man means no second one
    const counts = splitTags(prompt).filter(tag => COUNT_TAG.test(tag)).join(' ');
    const count = word => [...counts.matchAll(new RegExp(`(\\d+)\\+?\\s*${word}s?\\b`, 'gi'))].reduce((n, match) => n + Number(match[1]), 0);
    const girls = count('girl');
    const boys = count('boy');
    if (boys === 1) {
        add('multiple boys');
    }
    if (girls === 1) {
        add('multiple girls');
    }
    if (girls + boys > 0) {
        add('multiple views');
    }
    // Women only, and nothing of a man in it: no man in the background either
    if (girls > 0 && boys === 0 && !/\b(?:male|man|men|boy|penis|cock|hetero|pov hands)\b/.test(text)) {
        add('1boy');
    }
    for (const [own, other] of [['male', 'female'], ['female', 'male']]) {
        if ((has(`dark-skinned ${own}`) || has(`tanned ${own}`) || new RegExp(`(?:tanned|dark-skinned) ${own} hand`).test(text)) && !has(`dark-skinned ${other}`) && !has(`tanned ${other}`) && count(other === 'female' ? 'girl' : 'boy') > 0) {
            add(`dark-skinned ${other}`);
            if (other === 'female') {
                add('tanlines');
            }
        }
    }
    return guards;
}

// ---------------------------------------------------------------------------------------------------------
// Base prompts: how an added card's character always looks, written once from the card

/**
 * Builds the request that asks the prompt model for a card's base prompt: only what never changes about
 * how the character looks, in the model type's format.
 * @param {{ name: string, text: string, style: string, fill?: boolean }} options text: the card's description and
 *   personality; fill: a side character, whose entry often tells little of their looks, gets the rest chosen once
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildBasePromptRequest({ name, text, style, fill = false }) {
    const natural = (STYLE_PRESETS[style]?.format ?? 'tags') === 'natural';
    const formatRules = natural
        ? ['Write one or two plain sentences on how they look: hair (colour, length, texture), eyes, face, skin, build, chest and permanent marks such as tattoos. '
            + 'Leave out how the hair is worn (ponytail, bun, braid, down): that changes from scene to scene. No tags and no lists.',
            'Reply with the base prompt only: no explanations, quality tags or artist names.']
        : ['Reply with two lines and nothing else: no explanations, quality tags or artist names.',
            'Base: comma-separated Danbooru tags for how they look dressed: first 1girl, 1boy or 1other, then hair colour, hair length, its texture and a cut that stays '
                + '(wavy hair, curly hair, bangs, bob cut), eye colour, face details (freckles, mole, glasses, beard), skin, build, chest size, '
                + 'and permanent marks that show when dressed (tattoos, piercings, scars) with where they are. '
                + 'Leave out how the hair is worn (ponytail, hair bun, braid, twintails, hair down): that changes from scene to scene and is kept with their outfit. '
                + DANBOORU_WORDS,
            'Undressed: Danbooru tags for what only shows undressed, used only in pictures that show it: genitals and pubic hair (shaved pussy, pubic hair, large penis), '
                + 'nipples and areolae (puffy nipples, large areolae), and piercings or tattoos there (nipple piercing, pubic tattoo). NONE when the card says nothing about them.'];
    const systemPrompt = [
        'You write the base prompt an image model uses for one character in every picture of them: only how they always look.',
        ...formatRules,
        'They are an adult; describe them as an adult.',
        'Take it only from the character card. Leave out clothes, pose, expression, place, mood and anything else that changes from scene to scene, '
            + (fill
                ? 'and keep every trait the card gives. What it leaves open, choose once: plain looks that fit their name, origin, age and work. Always give hair colour, hair length, '
                    + 'eye colour, skin and build: every picture of them uses these, so without them they\'d look different each time.'
                : 'and don\'t invent traits the card doesn\'t give.'),
        'If the card is a scenario or describes several people rather than one character, reply NONE.',
    ].join('\n');
    return { systemPrompt, prompt: `Character card: ${name}\n\n${String(text ?? '').trim()}\n\n${natural ? 'Base prompt:' : 'Base:'}` };
}

/**
 * Reads the prompt model's base prompt: the Base line, and for tag models the Undressed line. Undressed looks
 * that slip into the Base line are moved to it, and a reply without labels counts as the Base line.
 * @param {string} reply
 * @param {string} style
 * @returns {{ base: string, undressed: string } | null} both '' when the card has no single character (NONE);
 *   null for an empty reply, a refusal or something far too long
 */
export function parseBasePromptReply(reply, style) {
    const text = String(reply ?? '').trim().replace(/^```[a-z]*\s*|\s*```$/gi, '').trim()
        // **Base:** and **Undressed**: as plain labels
        .replace(/^([ \t]*)[*_]{1,3}\s*(base(?: prompt)?|undressed)\s*[*_]{0,3}\s*:\s*[*_]{0,3}/gim, '$1$2: ')
        .replace(/^base(?: prompt)?\s*:\s*/i, '');
    if (/^["'“*]*none\b/i.test(text)) {
        return { base: '', undressed: '' };
    }
    if (STYLE_PRESETS[style]?.format === 'natural') {
        const prompt = parseWriterReply(text, style);
        return prompt === null || prompt.length > 800 ? null : { base: prompt, undressed: '' };
    }
    const [basePart, undressedPart = ''] = text.split(/^\s*undressed\s*:\s*/im);
    const prompt = parseWriterReply(basePart, style);
    if (prompt === null || prompt.length > 800) {
        return null;
    }
    const split = splitUndressedLooks(fixLookTags(prompt));
    const written = /^["'“*]*none\b/i.test(undressedPart.trim()) ? '' : parseWriterReply(undressedPart, style) ?? '';
    const undressed = [...new Set([...splitTags(written), ...splitTags(split.undressed)])].join(', ');
    return { base: split.dressed, undressed: undressed.length > 400 ? '' : undressed };
}

/** Words before a name that don't name anyone on their own */
const NAME_STOP_WORDS = new Set(['the', 'a', 'an', 'my', 'your', 'mr', 'mrs', 'ms', 'miss', 'dr', 'sir', 'lady', 'lord', 'princess', 'prince', 'queen', 'king']);

/**
 * What a photo description might call a card's character: the card name, the name without a subtitle
 * ("Lily - Your Roommate" gives Lily - Your Roommate, Lily), and its first word when that is a name.
 * @param {string} name
 * @returns {string[]}
 */
export function getNameVariants(name) {
    const full = String(name ?? '').trim();
    const plain = full.split(/\s+[-–—|:]\s+|\s*[([{,]/)[0].trim();
    const first = plain.split(/\s+/)[0] ?? '';
    const variants = [full, plain];
    if (first !== plain && /^\p{Lu}\p{L}{2,}$/u.test(first) && !NAME_STOP_WORDS.has(first.toLowerCase())) {
        variants.push(first);
    }
    return [...new Set(variants.filter(Boolean))];
}

/** People-count tags: 1girl, 2boys, 1girl 1boy, solo, no humans */
const COUNT_TAG = /^(?:(?:\d+\+?\s*(?:girls?|boys?|others?)\s*)+|solo|no humans)$/i;

/** Looks a base prompt settles for its character; the writer's own tags of these kinds are dropped when everyone in the picture has one */
const LOOK_KINDS = [
    /^(?:(?:light|dark)\s+)?(?:black|brown|blonde|blond|red|orange|pink|purple|blue|green|white|grey|gray|silver|aqua)\s+hair$/i,
    /^(?:short|medium|long|very long|absurdly long)\s+hair$/i,
    /^(?:(?:light|dark)\s+)?(?:black|brown|blue|green|grey|gray|red|pink|purple|yellow|orange|aqua|hazel|amber|golden|silver)\s+eyes$/i,
    /^(?:flat chest|(?:small|medium|large|huge|gigantic)\s+breasts)$/i,
];

/** How hair is worn at the moment, which the outfit line carries and a base prompt's own gives way to */
const HAIRSTYLE = /^(?:(?:high|low|side|short|long|messy|loose|tight)\s+)?(?:ponytail|twintails|pigtails|braids?|twin braids|french braid|crown braid|single braid|side braid|hair bun|single hair bun|double bun|bun|updo|half updo|hair up|hair down|loose hair|tied hair|hair tied|hair over shoulder|hair over one shoulder|messy hair|wet hair|bedhead|disheveled hair|hair in a towel|towel on head)$/i;

/**
 * How many people a prompt's count tags say are in the picture, or null when it has none.
 * @param {string[]} tags
 * @returns {number | null}
 */
function countPeople(tags) {
    let total = null;
    for (const tag of tags) {
        if (!COUNT_TAG.test(tag)) {
            continue;
        }
        const numbers = [...tag.matchAll(/(\d+)/g)].map(match => Number(match[1]));
        const people = /no humans/i.test(tag) ? 0 : /solo/i.test(tag) ? 1 : numbers.reduce((sum, n) => sum + n, 0);
        total = Math.max(total ?? 0, people);
    }
    return total;
}

/** Looks a base prompt may hold that only show undressed, by the part of the body they're on */
const UNDRESSED_LOOKS = {
    lower: /\b(?:pussy|vulva|vagina|labia|clit|clitoris|pubic|landing strip|bush|penis|cock|dick|testicles|balls|scrotum|foreskin|glans|anus)\b/i,
    upper: /\b(?:nipples?|areolae?|areolas|nipple piercings?)\b/i,
};

/** Tags that show those parts */
const SHOWS_PART = {
    lower: new RegExp(`\\b(?:nude|naked)\\b(?!\\s+(?:${NOT_NUDE})\\b)|\\b(?:bottomless|no panties|pussy|vulva|vagina|penis|panties aside|panty pull|pants pull|clothing aside|crotchless|sex|vaginal|anal)\\b`, 'i'),
    upper: new RegExp(`\\b(?:nude|naked)\\b(?!\\s+(?:${NOT_NUDE})\\b)|\\b(?:topless(?! male)|nipples?|areolae?|bare breasts|breasts out|exposed breasts|nipple slip|bra lift|bra pull)\\b`, 'i'),
};

/**
 * Framing that keeps a part out of view: from behind, the genitals and nipples face away; an upper-body
 * shot leaves the genitals out of frame. Whole tags only, so "looking back" or "arched back" don't count.
 */
const OUT_OF_VIEW = {
    lower: /^(?:from behind|facing away|back view|rear view|back focus|back|upper body|portrait|close-up|face focus|breast focus|head out of frame|under (?:the )?(?:covers|blankets?|sheets?)|covered by (?:a |the )?(?:sheet|blanket|towel)|naked (?:sheet|towel)|towel|sheet|blanket|covering crotch|censored by steam)$/i,
    upper: /^(?:from behind|facing away|back view|rear view|back focus|back|lower body|ass focus|feet focus|foot focus|legs focus|crotch focus)$/i,
};

/** Tags that bring a part into view whatever the framing: sex, spreading, presenting, bending over; breasts in frame */
const BRINGS_INTO_VIEW = {
    lower: /\b(?:pussy|vulva|vagina|labia|clitoris|penis|testicles|anus|spread legs|spread pussy|spread ass|spreading|presenting|bent over|bending over|top-down bottom-up|all fours|ass up|sex|vaginal|anal|fingering|masturbation|cunnilingus|fellatio|handjob|crotch focus|pussy juice)\b/i,
    upper: /\b(?:nipples?|areolae?|breasts?|sideboob|underboob)\b/i,
};

/**
 * Whether a picture shows a part of the body undressed: its tags show it bare (topless the chest, bottomless
 * the rest, nude both), and its framing has it in view, unless the picture brings it into view anyway.
 * @param {'lower' | 'upper'} part
 * @param {string} shown The picture's tags with the outfits
 * @param {string[]} [view] The picture's own tags (the writer's), for its framing; none: framing isn't checked
 * @param {{ upper: boolean, lower: boolean } | null} [allow] What the writer's rating lets show; null: no rating
 * @returns {boolean}
 */
function showsPart(part, shown, view = [], allow = null) {
    if ((allow && !allow[part]) || !SHOWS_PART[part].test(shown)) {
        return false;
    }
    return !view.some(tag => OUT_OF_VIEW[part].test(tag)) || view.some(tag => BRINGS_INTO_VIEW[part].test(tag));
}

/**
 * Which part of the body a base prompt's tag describes when it only shows undressed.
 * @param {string} tag
 * @returns {'lower' | 'upper' | ''}
 */
function undressedPart(tag) {
    return UNDRESSED_LOOKS.lower.test(tag) ? 'lower' : UNDRESSED_LOOKS.upper.test(tag) ? 'upper' : '';
}

/**
 * A tag base prompt without the looks that only show undressed (genitals, nipples, pubic hair), unless
 * `shown`, the rest of the picture's tags, shows that part. A card's "shaved pussy" would otherwise
 * undress every picture of them, and earn it an explicit rating.
 * @param {string} prompt
 * @param {string} [shown]
 * @param {string[]} [view] The picture's own tags, for its framing (see showsPart)
 * @returns {string}
 */
export function withoutUndressedLooks(prompt, shown = '', view = [], allow = null) {
    return splitTags(prompt).filter(tag => {
        const part = undressedPart(tag);
        return !part || showsPart(part, shown, view, allow);
    }).join(', ');
}

/**
 * What a writer's rating lets show undressed: nothing for general or sensitive, the chest for questionable
 * (bare breasts, genitals out of view), everything for explicit.
 * @param {string} rating The writer's rating line; '' or unknown: no limit
 * @returns {{ upper: boolean, lower: boolean } | null}
 */
function allowedByRating(rating) {
    const level = readRating(rating);
    return level < 0 ? null : { upper: level >= 2, lower: level >= 3 };
}

/**
 * Splits a tag base prompt into how they look dressed and what only shows undressed.
 * @param {string} prompt
 * @returns {{ dressed: string, undressed: string }}
 */
export function splitUndressedLooks(prompt) {
    const tags = splitTags(prompt);
    return {
        dressed: tags.filter(tag => !undressedPart(tag)).join(', '),
        undressed: tags.filter(tag => undressedPart(tag)).join(', '),
    };
}

/**
 * The undressed looks a picture shows: each one when the picture shows its part (topless the chest,
 * bottomless the rest, nude both) and has it in view, and those on no particular part (tan lines) when it
 * shows either. What isn't seen isn't there: a nude back view gets no genitals unless it's sex or spreading.
 * @param {string} undressed
 * @param {string} shown The rest of the picture's tags
 * @param {string[]} [view] The picture's own tags, for its framing
 * @returns {string[]}
 */
function showUndressedLooks(undressed, shown, view = [], allow = null) {
    const lower = showsPart('lower', shown, view, allow);
    const upper = showsPart('upper', shown, view, allow);
    return splitTags(undressed).filter(tag => {
        const part = undressedPart(tag);
        return part === 'lower' ? lower : part === 'upper' ? upper : lower || upper;
    });
}

/**
 * @typedef {{ looks: string, undressed?: string, outfit?: string, framing?: Framing }} PictureBase
 *   looks: the base prompt; undressed: what only shows undressed; outfit: what they wear in this picture;
 *   framing: how much of them the picture shows (see readFraming)
 * @typedef {'' | 'body' | 'pov' | 'hand' | 'out'} Framing '': all of them; body: their face is out of frame;
 *   pov: it's through their eyes, so only what they'd see of themself shows (their skin, a woman's chest, and
 *   what shows undressed); hand: only their hand or arm; out: they aren't in it
 */

/** What the writer puts on someone's outfit line for how much of them the picture shows */
const FRAMING_TAGS = {
    out: /^(?:not in (?:the )?(?:picture|photo|frame|shot)|out of (?:the )?(?:picture|photo|frame|shot)|off[- ]?(?:camera|screen|frame)|absent)$/i,
    hand: /^(?:(?:only )(?:(?:his|her|their) )?(?:hands?|arms?)|(?:(?:his|her|their) )?(?:hands?|arms?) only)$/i,
    body: /^(?:head out of frame|face out of frame|faceless(?: male| female)?|cropped (?:at|below|above) (?:the )?(?:chin|neck|shoulders|mouth|nose|eyes))$/i,
};

/**
 * How much of someone the writer's outfit line says is in the picture, and the outfit without saying so.
 * @param {string} outfit
 * @returns {{ framing: Framing, outfit: string }} outfit: '' when they aren't in it or only their hand is
 */
export function readFraming(outfit) {
    // A tag the writer was unsure of ("not in picture? — no") is no tag, nor is one about what isn't in it ("hair not in picture")
    const tags = splitTags(String(outfit ?? '').replace(/\.\s*$/, '')).filter(tag => !tag.includes('?'))
        .filter(tag => FRAMING_TAGS.out.test(tag) || !/\bnot in (?:the )?(?:picture|photo|frame|shot)\b/i.test(tag));
    if (tags.some(tag => FRAMING_TAGS.out.test(tag))) {
        return { framing: 'out', outfit: '' };
    }
    if (tags.some(tag => FRAMING_TAGS.hand.test(tag))) {
        return { framing: 'hand', outfit: '' };
    }
    const body = tags.some(tag => FRAMING_TAGS.body.test(tag));
    return { framing: body ? 'body' : '', outfit: tags.filter(tag => !FRAMING_TAGS.body.test(tag)).join(', ') };
}

/**
 * The framing that shows the least of someone: not in it, then a hand, then a body without the face, then all of them.
 * @param {...(Framing | undefined)} framings
 * @returns {Framing}
 */
export function leastFraming(...framings) {
    /** @type {Framing[]} */
    const order = ['', 'body', 'pov', 'hand', 'out'];
    return order[Math.max(0, ...framings.map(framing => order.indexOf(framing ?? '')))];
}

/** Looks that are in someone's face or hair: left out when their face isn't in the picture, or they'd go to someone else's */
const FACE_LOOK = /\b(?:eyes|eyebrows?|eyelashes|beard|stubble|mustache|moustache|goatee|sideburns|glasses|freckles|lips|makeup|lipstick|eyeshadow|clean-shaven|bangs|sidelocks|ahoge|bob cut|undercut|buzz cut|crew cut|pixie cut|hime cut|face|facial)\b|(?<!\b(?:body|chest|pubic|arm|leg|armpit|underarm|back|stomach)\s)\bhair\b/i;
/** Looks a hand shows */
const HAND_LOOK = /\b(?:skin|tan|tanned|dark-skinned|pale|hairy arms?|tattooed (?:arms?|forearms?|hands?))\b/i;
/** Tags that leave a face out of the picture */
const FACE_OUT = /^(?:head out of frame|face out of frame|faceless(?: male| female)?)$/i;
/** Tags only a face in the picture has */
const FACE_SHOWN = /^(?:looking (?:at viewer|up|back|away|to the side|at another)|(?:(?:light|slight|soft|small|wide|open|closed|seductive|tired|smug|evil|crooked|lopsided|faint|happy|half)[- ])*(?:smile|smirk|grin|frown|pout)|smug|(?:parted|biting|licking|glossy) lips?|lip biting|biting own lip|(?:open|closed) (?:mouth|eyes)|half-closed eyes|one eye closed|wink|tongue out|raised eyebrows?|ahegao|rolling eyes|naughty face|bedroom eyes|fucked silly|crying|tears|expressionless|bored|annoyed|embarrassed|nervous smile|glaring|puffed cheeks)$/i;

/**
 * Settles whether a face the writer left out of a picture ("torso only, the edge of a smirk") is out of it. A
 * phone set down takes a couple whole, and a smirk or eyes at the camera draw a face: with "head out of frame"
 * gone or ignored and her hair left out with it, the model drew a stranger (a black-haired woman came out silver).
 * A woman with a man the frame cuts off ("1girl, 1boy, faceless male") isn't alone, though only she has a base prompt:
 * her closed eyes took his faceless male out (a writer's reply for Ayla kissing a cropped man's jaw lost it so).
 * @param {string} prompt The writer's tags
 * @param {{ propped?: boolean, people?: number, genders?: string[] }} how propped: no one holds the camera; people: how
 *   many with a base prompt are in it, but for a hand; genders: theirs, when known
 * @returns {{ prompt: string, shown: boolean, alone: boolean }} shown: the face is in it after all, and the tags that
 *   left it out are gone; alone: only one person is in it
 */
export function settleFaces(prompt, { propped = false, people = 1, genders = [] }) {
    const tags = splitTags(prompt);
    // (a faceless man where the only one with looks is a woman is someone else, with no base prompt of his own)
    // (or a man who is only a silhouette: the kiss with a man whose face is hidden)
    const someoneElse = tags.some(tag => FACELESS_MAN.test(tag) || /^(?:silhouette|male silhouette|silhouette male)$/i.test(tag)) && genders.length > 0 && !genders.includes('male');
    const alone = people <= 1 && !someoneElse && (countPeople(tags) ?? 1) <= 1;
    const shown = alone ? tags.some(tag => FACE_SHOWN.test(tag)) : propped;
    return { prompt: shown && tags.some(tag => FACE_OUT.test(tag)) ? tags.filter(tag => !FACE_OUT.test(tag)).join(', ') : prompt, shown, alone };
}

/** A man the frame cuts off, so part of him is in it: "a man cut off by the edge of the frame", "a man whose face is
 * cropped out above the jaw" (one only "out of frame", or "taken by a man out of frame", isn't in it at all) */
const CROPPED_MAN = /\b(?:a|the|another)\s+(?:[\w-]+\s+){0,2}?(?:man|guy|stranger|boyfriend|husband|lover)\b(?!['’]s)(?:(?!\b(?:her|hers|she|herself)\b)[^.;:!?]){0,40}?\b(?:cut off|cropped|faceless|(?:face|head)\s+(?:is\s+)?(?:out of (?:the )?(?:frame|shot|picture)|hidden|blurred)|(?:by|at|past) the (?:(?:top|upper|bottom|lower|left|right|side) )?(?:edge|border)s?|by the frame)\b/i;
/** ...or his face or head said to be out of it ("his face out of frame", "a man's head cut off by the top edge"), or him faceless */
const CROPPED_FACE = /\b(?:his|whose|(?:a|the) (?:man|guy)['’]s)\s+(?:face|head)\s+(?:is\s+|was\s+)?(?:cut off|cropped|hidden|blurred|out of (?:the )?(?:frame|shot|picture)|out of focus|above the (?:frame|edge))\b|\bfaceless (?:man|guy|stranger)\b/i;
/** Only his hand or arm is in it: "the man out of frame except his hand and wrist" */
const ONLY_HAND_SAID = /\b(?:except|but|save|apart from|other than|only|just)\s+(?:for\s+)?(?:his|a|the|one)?\s*(?:[\w-]+\s+)?(?:hands?|arms?|wrists?|fingers?|forearms?)\b/i;
/** ...unless more of him is: her mouth on him, his jaw, his chest */
const MORE_OF_HIM = /\bkiss(?:es|ing|ed)?\b|\b(?:mouth|lips) (?:on|against|pressed to)\b|\b(?:his|a man['’]s|the man['’]s)\s+(?:[\w-]+\s+){0,2}?(?:jaw|jawline|chin|mouth|lips|neck|throat|chest|shoulders?|torso|body|back|collar|shirt)\b/i;
/** Her mouth on his jaw or chin, which Danbooru has no tag for */
const JAW_KISS = /^(?:kissing (?:another's |his )?(?:jaw|jawline|chin)|(?:jaw|chin) kiss)$/i;
/** His face lost in shadow, or him only a silhouette: hidden, the way that works in a kiss */
const SHADOW_MAN = /\b(?:a|the)\s+(?:(?:dark|backlit|black)\s+)*silhouette\b|\b(?:man|guy)\s+(?:who\s+is\s+)?(?:only\s+)?(?:as\s+)?a\s+(?:(?:dark|backlit|black)\s+)*silhouette\b|\b(?:his|whose)\s+face\s+(?:is\s+)?(?:lost\s+)?in\s+(?:deep\s+)?shadow\b/i;
/** A kiss in the picture: the description's, her mouth on him, or a kiss tag */
const KISS_SAID = /\bkiss(?:es|ing|ed)?\b|\b(?:mouth|lips)\s+(?:on|against|pressed to|to)\s+(?:(?:the\s+)?(?:dark\s+)?(?:blurred\s+)?(?:jaw|mouth|lips|cheek|neck)\s+of\s+)?(?:his|him|a man|the man|a man['’]s|the man['’]s)\b/i;
const KISS_TAG = /^(?:kiss|kissing|french kiss|deep kiss|kissing (?:another's )?(?:cheek|neck))$/i;
/** What his hand holds ("his large hand holding her red heels"): his, though a holding tag would put it in her hand */
const HIS_HOLD = /\b(?:his|the man['’]s|a man['’]s)\s+(?:(?:large|big|other|free|left|right|masculine)\s+)*hands?\s+(?:is\s+|are\s+)?(?:holding|holds|carrying|carries|dangling|dangles)\s+((?:her|a|the|his|two|one)\s+[^,.;]{2,50}?)(?=\s*(?:[,.;]|$|\band\b|\bwhile\b|\bby\b|\bat\b))/i;
/** Thigh-grab tags, which pulled a cropped man down to her leg instead of her mouth */
const THIGH_GRAB = /^(?:thigh grab|grabbing another's thigh|fingers[_ ]sinking[_ ]in[_ ]thigh|thigh[_ ]grab[_ ]skindentation)$/i;

/**
 * A man the description has the frame cut off ("her mouth on the jaw of a man cut off by the edge of the frame") is in
 * the picture, cropped: the man counted, faceless male and head out of frame (his head beyond the frame's edge). Ayla's
 * corridor kiss had none of them: two of two drew her alone against the wall, a hand on her thigh from nowhere.
 *
 * In a kiss his head can't be out of the frame: the kiss went with it (his mouth near her cheek, or him kneeling at her
 * thigh). Hidden the way that worked, he is a dark backlit silhouette with no face (silhouette, backlighting, and a
 * sentence saying so), kissing her for real; in a selfie her arm reaches to the camera (reaching towards viewer), or it
 * turned into someone's photo of the couple. Of rim light, her hair over his face and the silhouette, only the
 * silhouette hid his face, two of two (and a faceless male tag drew his face anyway). The thigh-grab tags go then: they
 * pulled him down to her leg. A man also seen as a silhouette or with his face in shadow in the description counts.
 *
 * What the description puts in his hand ("his hand holding her heels") is said to be his in the sentence, and a
 * holding tag for it goes: holding high heels drew them in her hand, three of four.
 *
 * Only his hand in it ("the man out of frame except his hand") stays as it is: faceless male would ask for his body.
 * @param {string} prompt The writer's tags, before the base prompts go in
 * @param {string} description The photo's description
 * @param {{ selfie?: boolean }} [how] selfie: an arm's-length selfie
 * @returns {string}
 */
export function croppedMan(prompt, description = '', { selfie = false } = {}) {
    const said = String(description ?? '');
    if (!(CROPPED_MAN.test(said) || CROPPED_FACE.test(said) || SHADOW_MAN.test(said)) || (ONLY_HAND_SAID.test(said) && !MORE_OF_HIM.test(said))) {
        return String(prompt ?? '');
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    // (and with a man in it, she isn't solo)
    let tags = (start < 0 ? all : all.slice(0, start)).filter(tag => !/^solo$/i.test(tag));
    const sentence = start < 0 ? [] : all.slice(start);
    const kiss = KISS_SAID.test(said) || tags.some(tag => KISS_TAG.test(tag) || JAW_KISS.test(tag));
    const counts = tags.map((tag, i) => (COUNT_TAG.test(tag) ? i : -1)).filter(i => i >= 0);
    if (!counts.some(i => /boy/i.test(tags[i]))) {
        tags.splice(counts.length ? counts[counts.length - 1] + 1 : 0, 0, '1boy');
    }
    /** @type {string[]} */
    const said2 = [];
    let wanted;
    if (kiss) {
        tags = tags.filter(tag => !/^(?:faceless male|head out of frame|head back)$/i.test(tag) && !THIGH_GRAB.test(tag)).map(tag => (JAW_KISS.test(tag) ? 'kissing' : tag));
        wanted = ['silhouette', 'backlighting', ...(selfie ? ['reaching towards viewer'] : []), ...(tags.some(tag => /^(?:kiss|kissing|french kiss|deep kiss)$/i.test(tag)) ? [] : ['kissing'])];
        said2.push('The man is only a dark backlit silhouette with no visible face.');
        // (the writer's "cropped by the frame edge" would cut his head off again)
        for (let i = 0; i < sentence.length; i++) {
            sentence[i] = sentence[i].replace(/\b(?:cropped|cut off)\s+(?:out\s+)?(?:by|at)\s+(?:the\s+)?(?:(?:top|upper)\s+)?(?:edge\s+of\s+the\s+)?(?:frame|picture|shot)(?:['’]s)?(?:\s+edge)?\b/gi, 'lost in shadow');
        }
    } else {
        wanted = ['faceless male', 'head out of frame'];
    }
    const hold = HIS_HOLD.exec(said);
    if (hold) {
        const object = hold[1].trim();
        const noun = object.split(/\s+/).pop().toLowerCase().replace(/(?:es|s)$/, '');
        const about = new RegExp(`\\b${noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
        const alike = /^(?:heel|stiletto|pump|shoe)$/.test(noun) ? /\b(?:heels?|stilettos?|pumps?|shoes?)\b/i : about;
        tags = tags.filter(tag => !(alike.test(tag) && /\bholding\b|\bin (?:her )?hands?\b/i.test(tag)));
        said2.push(`His large masculine hand holds ${object}.`);
    }
    // (right after the count, the first of the scene's tags, not at the end among the place's)
    const missing = wanted.filter(tag => !tags.some(own => own.toLowerCase() === tag));
    tags.splice(tags.findLastIndex(tag => COUNT_TAG.test(tag)) + 1, 0, ...missing);
    if (said2.length) {
        if (sentence.length) {
            const last = sentence.length - 1;
            sentence[last] = `${sentence[last].replace(/\s+$/, '')}${/[.!?]$/.test(sentence[last].trim()) ? ' ' : '. '}${said2.join(' ')}`;
        } else {
            sentence.push(said2.join(' '));
        }
    }
    return [...tags, ...sentence].join(', ');
}

/** A man whose face the writer left out of the picture ("head out of frame" could be anyone's) */
const FACELESS_MAN = /^faceless male$/i;
/** Tan or dark skin: a tag model puts it on everyone in the picture unless it says whose */
const TAN_SKIN = /^(?:(?:(?:warm|light|deep|golden|olive|sun-?kissed|bronzed?)\s+)?(?:tanned|tan|dark|brown)\s+skin|tan|tanned|dark-skinned(?: male| female)?)$/i;
/**
 * Tan or dark: a tan man tagged dark-skinned came out far too dark next to a pale woman.
 * @param {string} tag A tag TAN_SKIN picks out
 * @returns {'tanned' | 'dark-skinned'}
 */
function skinShade(tag) {
    return /\b(?:dark|brown|dark-skinned)\b/i.test(tag) && !/\btan(?:ned)?\b/i.test(tag) ? 'dark-skinned' : 'tanned';
}
/** Face looks of a man: the writer's own are dropped when no man's face is in the picture */
const MALE_FACE = /^(?:(?:short |full |thick |dark |light )?beard|stubble|mustache|moustache|goatee|sideburns|facial hair)$/i;
/** A man's body hair: a tag model puts it on the woman too, unless it says it's his */
const MALE_BODY_HAIR = /^(?:hairy (?:chest|body|torso)|(?:dark |thick )?(?:chest|body) hair|dark body hair)$/i;
/** Small marks on someone's body, which a tag model puts on whoever is most in view */
const SMALL_MARK = /\b(?:moles?|scars?|birthmarks?|beauty marks?)\b/i;
/** What shows a man's face in a picture that shouldn't: a mirror behind them */
const MIRROR_TAG = /^(?:(?:bathroom |fogged |steamy |steam-fogged )?mirror|reflection|mirror reflection)$/i;

/**
 * The people-count tags for people of these genders: 1girl, 1boy; 2girls.
 * @param {('female' | 'male' | '')[]} genders
 * @returns {string[]}
 */
function peopleCount(genders) {
    const girls = genders.filter(gender => gender === 'female').length;
    const boys = genders.filter(gender => gender === 'male').length;
    return [girls ? `${girls}girl${girls > 1 ? 's' : ''}` : '', boys ? `${boys}boy${boys > 1 ? 's' : ''}` : ''].filter(Boolean);
}

/**
 * The tag for someone's hand when only their hand is in the picture: whose it is and its skin, so the skin
 * stays on the hand (a bare "tanned skin" tans everyone).
 * @param {string} looks Their base prompt
 * @returns {string} tanned male hand, pale female hand, male hand…
 */
function handTag(looks) {
    const tags = splitTags(looks);
    const skin = tags.some(tag => /\bdark-skinned\b|\bdark skin\b|\bbrown skin\b/i.test(tag)) ? 'dark-skinned '
        : tags.some(tag => /\btan(?:ned)?\b/i.test(tag)) ? 'tanned '
            : tags.some(tag => /\b(?:pale|fair)\b/i.test(tag) && HAND_LOOK.test(tag)) ? 'pale ' : '';
    const gender = guessGender(tags.join(', '));
    return `${skin}${gender ? `${gender} ` : ''}hand`;
}

/**
 * What a closing sentence says about whoever takes the photo, who isn't in it: "at the bearded man photographing
 * her from the bed", "as Daniel takes the photo". A tag model draws them, camera and all.
 */
const CAMERA_TALK = /,?\s*(?:(?:as|while|when)\s+[\p{L}'’ -]{1,40}?\s+(?:takes?|taking|snaps?|snapping|shoots?|shooting)\s+(?:the|this|a|his|her|their)\s+(?:photo|picture|shot|pic)\b[^,.]*|(?:at|to|toward|towards|for)\s+(?:the|a|an)\s+(?:[\p{L}-]+\s+){0,3}?(?:man|woman|guy|boyfriend|girlfriend|photographer|person)\s+(?:photographing|filming|taking|snapping|shooting)\b[^,.]*|\s+(?:from\s+)?behind the camera\b)/giu;

/**
 * A prompt whose closing sentence doesn't tell of whoever takes the photo (see CAMERA_TALK).
 * @param {string} prompt
 * @returns {string}
 */
export function withoutCameraTalk(prompt) {
    return splitTags(prompt).map(tag => (tag.split(/\s+/).length > 6 ? tag.replace(CAMERA_TALK, '').trim() : tag)).filter(tag => !/^[\s.,;:]*$/.test(tag)).join(', ');
}

/**
 * A closing sentence without the hair and beard of a man whose face is out of frame (a dark-haired bearded
 * man → a man), which would draw his face anyway.
 * @param {string} tag
 * @returns {string}
 */
function withoutMaleFace(tag) {
    if (tag.split(/\s+/).length <= 6) {
        return tag;
    }
    return tag.replace(/\b(?:(?:[a-z]+-haired|bearded|stubbled|clean-shaven|dark-bearded|blond|brown-haired),?\s+)+(?=(?:man|men|male|guy)\b)/gi, '');
}

/**
 * Through a man's own eyes, with no other man in view: the writer's beard tags go, and the closing sentence's
 * "a dark-haired man above her" becomes "a man": either would draw him in the picture, head and all.
 * @param {string} prompt
 * @returns {string}
 */
export function withoutViewerFace(prompt) {
    return splitTags(prompt).filter(tag => !MALE_FACE.test(tag)).map(withoutMaleFace).join(', ');
}

/** What hands do, in the writer's tags: without any, a pov's own hands find something to do (hold hers, go between her legs) */
const HANDS_AT_WORK = /\b(?:hands?|fingers?|fingering|handjob|holding|grab\w*|grop\w*|spread(?:ing)? (?:pussy|ass|anus|labia)|squeez\w*|cupping|pinch\w*|strok\w*|caress\w*)\b/i;

/**
 * Whether the writer gives the hands in a picture something to do: their own tag (pov hands, a hand tag) aside.
 * @param {string} prompt
 * @returns {boolean}
 */
export function handsAtWork(prompt) {
    // (her own hands are hers: "hand on own hip" kept his hand in a photo he takes)
    return splitTags(prompt).some(tag => !/^(?:pov hands|(?:[\w-]+ )?(?:male |female )?hands?)$/i.test(tag) && !/\bown\b/i.test(tag) && !isSentence(tag) && HANDS_AT_WORK.test(tag));
}

/**
 * A first-person view without its own hands: pov hands goes. And her arms around the neck of whoever sees it
 * reach towards the viewer, since that neck isn't in the picture: tagged as it is, the model drew the man too.
 * Through a man's own eyes with no other man in it, faceless male goes: it asks for a man's body with his face
 * cropped off, and the model drew one standing in the scene besides the view's own penis and hands.
 * @param {string} prompt
 * @param {{ hands: boolean, onlyMan?: boolean }} options hands: whether their hands are in it; onlyMan: it's a
 *   man's view and no other man is in it
 * @returns {string}
 */
export function fixPovBody(prompt, { hands, onlyMan = false }) {
    const tags = splitTags(prompt);
    if (!tags.some(tag => /^pov$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const hisView = !tags.some(tag => /^female pov$/i.test(tag));
    // Lying on her back facing him, she looks at him: looking up or her head back is towards the headboard, and the
    // model turns her face upside down
    // (her head over the edge of the bed for his cock in her mouth stays upside down)
    const lyingBack = hisView && tags.some(tag => /^(?:on back|lying on back|missionary|mating press)$/i.test(tag)) && !tags.some(tag => /^(?:fellatio|irrumatio|deepthroat)$/i.test(tag));
    // Her own view lying on her back, him on his stomach between her legs: both tags turned her over
    const herBack = !hisView && tags.some(tag => /^(?:on back|lying on back)$/i.test(tag));
    const hersOnHim = /\bher (?:hands?|nails|fingers|arms?)\b[^.]{0,20}\b(?:on|in|around|gripping|clutching|digging into)\s+(?:his|my)\s+(?:shoulders?|back|neck)\b/i.test(tags.filter(isSentence).join(' '));
    // Her ankles crossed behind the viewer's back aren't in his view: the model crossed her legs in front of her
    const kept = dropTags(tags, tag => (!hands && /^pov hands$/i.test(tag)) || (herBack && /^(?:lying )?on stomach$/i.test(tag)) || /^crossed ankles$/i.test(tag) || (onlyMan && hisView && FACELESS_MAN.test(tag))
        || (lyingBack && /^(?:looking up|head back|head tilt|upside-down)$/i.test(tag)))
        .map(tag => (hisView && /^(?:arms around (?:another's )?neck|arm around (?:another's )?neck)$/i.test(tag) ? 'reaching towards viewer' : tag))
        // ...and her hands on his shoulders or back, which aren't in his view either: tagged, they became his hands on hers
        .map(tag => (hisView && hersOnHim && /^(?:hands? on another's (?:shoulders?|back|neck)|grabbing another's shoulders?)$/i.test(tag) ? 'reaching towards viewer' : tag))
        // His own body comes in at the bottom, nearest his eyes: "his hips at the top of the frame" turned her upside down
        .map(tag => (hisView && isSentence(tag) ? tag.replace(HIS_BODY_AT_TOP, '$1$2bottom $3') : tag));
    return [...new Set(kept)].join(', ');
}
/** Going down on her, and what needs the head doing it in the picture */
const ORAL_ON_HER = /^(?:cunnilingus|oral|licking pussy|(?:face|head) between (?:thighs|legs)|hands? (?:in|on) another's (?:hair|head)|(?:grabbing another's )?thigh grab|grabbing another's thighs?)$/i;
const HIS_HEAD = /\b(?:his|my|your|the (?:man|viewer)'s)\s+(?:own\s+)?(?:mouth|tongue|lips|head|face|chin|hair|shoulders?)\b/i;
const LEGS_ON_SHOULDERS = /\bher\s+(?:\w+\s+)?(?:thighs|legs|knees)\s+(?:\w+\s+)?(?:over|on|around)\s+(?:his|my|your)\s+(?:shoulders?|head|face)\b/gi;
/** Where he sits: behind the camera then, and under it */
const HIS_SEAT = /\b(?:sit(?:s|ting)?|sat|lean(?:s|ing|ed)?|leant|loung\w+|slouch\w*|sprawl\w*|settl\w+)\b(?:(?!\bshe\b)[^.;]){0,40}?\b(couch|sofa|armchair|chair|stool|bench|edge of (?:\w+ )?(?:bed|mattress))\b/i;
const SEAT_TAG = /\b(?:couch|sofa|armchair|chair|stool|bench)(?:es|s)?\b/i;
const BED_TAG = /\b(?:bed|beds|bed sheets?|bedsheets?|bedspreads?|bedding|duvets?|comforters?|quilts?|blankets?|pillows?|headboard|mattress)\b/i;
const ON_HIM = /^(?:girl on top|(?:reverse )?cowgirl position|straddling|upright straddle|sitting on (?:lap|person)|lap sitting)$/i;
const BEFORE_HIM = /^(?:kneeling|on knees|squatting|between legs)$/i;
/** Her hand on his cock, in the writer's words */
const HER_HAND_ON_IT = /^(?:one |her )?hands? (?:on|around|wrapped around) (?:another's |his )?(?:cock|penis|shaft)$/i;
/** His cock against her face, in the writer's words */
const ON_HER_FACE = /^(?:holding )?(?:penis|cock) (?:against|on|pressed (?:to|against)) (?:her |own )?(?:cheek|face|lips)$|^holding (?:penis|cock) (?:against|to) (?:her |own )?(?:cheek|face|lips)$/i;
/** Her mouth or hands on his cock */
const ORAL_BEFORE_HIM = /^(?:fellatio|deepthroat|irrumatio|oral|licking penis|penis on face|penis on cheek|holding penis|handjob|paizuri|cum in mouth|facial|cum on face|cum on breasts|cum on tongue)$|^(?:one |her )?hands? (?:on|around|wrapped around) (?:another's |his )?(?:cock|penis|shaft)$|^(?:holding )?(?:penis|cock) (?:against|on|pressed (?:to|against)) (?:her |own )?(?:cheek|face|lips)$|^holding (?:penis|cock) (?:against|to) (?:her |own )?(?:cheek|face|lips)$/i;
/** Her kneeling on what he sits on */
const KNEELS_UP_THERE = /\bkneel\w*\s+(?:\w+\s+){0,3}?on\s+(?:the |our |his |her |my )?(?:couch|sofa|bed|chair|mattress)\b/i;

/** His cock in her mouth, in a closing sentence */
const IN_HER_MOUTH = /\b(?:his|the man's|a man's|the viewer's|the)\s+(?:(?:hard|thick|big|long|erect)\s+)*(?:cock|penis|dick)(?:\s+(?:is|deep|halfway|half))?\s+in(?:side)?\s+her\s+mouth\b|\bher (?:mouth|lips)\s+(?:(?:is|are|wrapped|closed|stretched|sealed)\s+)*around\s+(?:his|the man's|a man's|the viewer's|the)\s+(?:(?:hard|thick|big|long|erect)\s+)*(?:cock|penis|dick)\b/i;

/** Her hair let down, in the description ("her long brown hair is loose and messy", "hair down") */
const HAIR_LOOSE = /\b(?:hair\s+(?:is\s+|now\s+|falls?\s+|falling\s+|spills?\s+|spilling\s+|hangs?\s+|hanging\s+|all\s+)?(?:loose|down|unbound|undone)|(?:loose|unbound|let-down|undone)\s+(?:\w+\s+){0,3}hair|let\s+(?:her|my)\s+hair\s+down|hair\s+(?:out\s+of|free\s+of)\s+(?:its|her|the|my)\s+(?:twintails|ponytail|braids?|buns?))\b/i;
/** How hair is tied, not its state (messy hair stays) */
const TIED_HAIR = /^(?:(?:high|low|side|tight)\s+)?(?:ponytail|twintails|pigtails|braids?|twin braids|french braid|crown braid|single braid|side braid|hair bun|single hair bun|double bun|bun|updo|half updo|hair up|tied hair|hair tied)$/i;

/** Colours a garment can have in a description or a tag */
const COLOUR_WORD = '(?:wine-red|wine red|dark red|deep red|cherry red|red|black|white|hot pink|pale pink|pink|navy|light blue|baby blue|blue|emerald|green|purple|lavender|grey|gray|silver|gold|golden|beige|nude|brown|yellow|orange|burgundy|cream|ivory|teal|maroon|champagne)';
/** Garments by kind: a red stiletto in the message and black high heels in her outfit are the same shoes */
const GARMENT_KINDS = [['heels', 'high heels', 'stiletto', 'stilettos', 'pumps', 'shoes'], ['dress'], ['skirt'], ['panties', 'knickers', 'thong'], ['bra'], ['stockings', 'thighhighs', 'thigh-highs', 'tights'], ['lipstick'], ['nails', 'nail polish'], ['blouse', 'top'], ['coat', 'jacket']];

/**
 * The colour the message gives a garment wins over her saved outfit's: "a red stiletto dangling from her fingers" and
 * the outfit's "black high heels in hand" drew black heels, in most of ten pictures. Only when the description gives
 * that kind of garment one colour, and not for a tag that is a man's.
 * @param {string} prompt
 * @param {string} description The photo's description
 * @returns {string}
 */
export function colorsFromMessage(prompt, description = '') {
    const said = String(description ?? '');
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const end = start < 0 ? all.length : start;
    let changed = false;
    for (const kind of GARMENT_KINDS) {
        const nouns = kind.map(noun => noun.replace(/-/g, '[- ]?')).join('|');
        const inText = new RegExp(`\\b(${COLOUR_WORD})(?:[\\s-]+(?:satin|lace|lacy|silk|leather|patent|velvet|sequin(?:ed)?|sheer|strappy|little|mini|slip|wrap|high))*\\s+(?:${nouns})\\b`, 'gi');
        const colours = [...new Set([...said.matchAll(inText)].map(m => m[1].toLowerCase().replace(' ', '-')))];
        if (colours.length !== 1) {
            continue;
        }
        const want = colours[0];
        const inTag = new RegExp(`^(.*?)\\b(${COLOUR_WORD})(\\b(?:[\\s-]+[\\w-]+){0,3}?\\s+(?:${nouns})\\b.*)$`, 'i');
        for (let i = 0; i < end; i++) {
            if (/\b(?:male|his|man['’]s|boy)\b/i.test(all[i])) {
                continue;
            }
            const m = inTag.exec(all[i]);
            if (m && m[2].toLowerCase().replace(' ', '-') !== want) {
                all[i] = `${m[1]}${want}${m[3]}`;
                changed = true;
            }
        }
    }
    return changed ? all.join(', ') : String(prompt ?? '');
}

/**
 * Her hair down when the description says so, over the twintails or ponytail her looks give: the base prompt wins
 * over the writer, so "her long brown hair is loose" still came out in twintails. Only with one woman in the picture.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {{ prompt: string, negative: string[] }}
 */
export function looseHair(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const women = tags.find(tag => /^\d\+?girls?$/i.test(tag));
    const tied = tags.filter(tag => TIED_HAIR.test(tag));
    if (!HAIR_LOOSE.test(String(description ?? '')) || (women && !/^1girl$/i.test(women)) || !tied.length) {
        // ...and "hair down" beside her tied hair, with nothing saying it's loose, goes: both came out of one
        // picture (Tsubame in twintails, hair down from the chat's outfit line)
        if (tied.length && !HAIR_LOOSE.test(String(description ?? '')) && tags.some(tag => /^(?:hair down|loose hair)$/i.test(tag))) {
            return { prompt: [...tags.filter(tag => !/^(?:hair down|loose hair)$/i.test(tag)), ...(start < 0 ? [] : all.slice(start))].join(', '), negative: [] };
        }
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const at = tags.findIndex(tag => TIED_HAIR.test(tag));
    const kept = tags.filter(tag => !TIED_HAIR.test(tag));
    if (!kept.some(tag => /^(?:hair down|loose hair)$/i.test(tag))) {
        kept.splice(at, 0, 'hair down');
    }
    // ...and out of the sentence: "a woman with loose twintails" drew them, with twintails in the negative
    const styles = tied.map(tag => tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const tiedSaid = new RegExp(`\\s*\\b(?:with\\s+)?(?:(?:her|loose|messy|undone|half-undone|falling|long|brown|black|blonde|dark)\\s+)*(?:${styles})\\b`, 'gi');
    const sentence = (start < 0 ? [] : all.slice(start)).map(piece => piece.replace(tiedSaid, '').replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
    return { prompt: [...kept, ...sentence].join(', '), negative: tied };
}

/**
 * Through someone's own eyes, the sentence doesn't name them: "Yui walks ahead of John" can draw John. Their name
 * becomes him or her (his, her for "John's").
 * @param {string} prompt
 * @param {string} name The viewer's name
 * @param {'male' | 'female' | ''} gender
 * @returns {string}
 */
export function withoutViewerName(prompt, name, gender = 'male') {
    const first = String(name ?? '').trim().split(/\s+/)[0];
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    if (!first || start < 0) {
        return String(prompt ?? '');
    }
    const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const [obj, poss] = gender === 'female' ? ['her', 'her'] : ['him', 'his'];
    const said = all.slice(start).join(', ')
        .replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?:'s|’s)(?![\\p{L}\\p{N}_])`, 'gu'), poss)
        .replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'), obj);
    return [...all.slice(0, start), said].join(', ');
}

/**
 * Through a man's own eyes, the sentence doesn't describe him as someone in it: the writer's "as a faceless man kneels
 * behind her with his hands on her hips" drew him from the side, a whole man, in landscape (Tsubame, the user's catch).
 * What shows of him stays ("his hands on her hips and his cock in her").
 * @param {string} prompt
 * @returns {string}
 */
export function withoutViewerClause(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    if (start < 0) {
        return String(prompt ?? '');
    }
    const man = String.raw`(?:a|the)\s+(?:(?:faceless|unseen|headless|nameless|naked|nude|bare|shirtless)\s+)*(?:man|guy|male)`;
    const said = all.slice(start).join(', ')
        .replace(new RegExp(String.raw`\b${man}'s\b`, 'gi'), 'his')
        .replace(new RegExp(String.raw`,?\s*\b(?:as|while|and|with)\s+${man}\b[^.;]*?\bwith\s+`, 'gi'), ', ')
        .replace(new RegExp(String.raw`,?\s*\b(?:as|while|and)\s+${man}\b[^,.;]*`, 'gi'), '')
        // ...nor his pose as "he": "as he kneels upright behind her" (his hands, his cock in her stay)
        .replace(/,?\s*\b(?:as|while|and)\s+he\s+(?:is\s+)?(?:kneels|kneeling|stands|standing|lies|lying|sits|sitting|leans|leaning|crouches|crouching|squats|squatting|reclines|reclining)\b[^,.;]*/gi, '')
        .replace(/\s+([,.])/g, '$1');
    return [...all.slice(0, start), said].join(', ');
}

/**
 * What a man sees through his own eyes, and only that. Going down on her, the act's tags drew his own head between
 * her legs in nine pictures of nine; without them, seen from between her thighs, in none of three. The couch he sits
 * on as she kneels before him or sits on his lap was drawn behind her; and with her on top of him on the bed, its
 * headboard, which is behind him. His hand in her hair and hers on his penis, too, each as the one it is.
 * @param {string} prompt With pov in it, no other man in view
 * @param {{ doing?: string, description?: string }} options doing: what he is doing, as the view says
 * @returns {{ prompt: string, negative: string[] }}
 */
export function fixPovScene(prompt, { doing = '', description = '' } = {}) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    let tags = start < 0 ? all : all.slice(0, start);
    let sentence = start < 0 ? [] : all.slice(start);
    if (!tags.some(tag => /^pov$/i.test(tag)) || tags.some(tag => /^female pov$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const about = `${doing}. ${description}`;
    const negative = [];
    const has = (/** @type {RegExp} */ pattern) => tags.some(tag => pattern.test(tag));
    // On his back is his own pose with her on top of him or lying on his chest: tagged, she was drawn on hers
    if (has(/^(?:cowgirl position|reverse cowgirl position|girl on top|straddling|head on chest|cheek on chest|lying on person|on top of male)$/i)
        && !has(/^(?:missionary|mating press|leg lock)$/i)) {
        tags = tags.filter(tag => !/^(?:on back|lying on back)$/i.test(tag));
    }

    if (has(/^cunnilingus$/i) && !has(/^(?:69|sixty-nine)$/i)) {
        tags = tags.filter(tag => !ORAL_ON_HER.test(tag));
        tags.push(...['spread legs', 'pussy', 'from below'].filter(tag => !tags.some(own => own.toLowerCase() === tag)));
        const closing = sentence.map(piece => piece.replace(LEGS_ON_SHOULDERS, 'her legs spread wide')).filter(piece => !HIS_HEAD.test(piece));
        sentence = [...closing.slice(0, -1), ...closing.slice(-1).map(piece => piece.replace(/[\s.]+$/, '')),
            `${closing.length ? 'seen' : 'Seen'} from between her spread thighs, looking up past her belly at her face.`,
            // ...and his head there at the bottom, her fingers in his hair: without it nothing said he was licking her
            // (four of four; his tongue alone came out as a stray pink shape)
            'His dark hair fills the bottom edge of the frame between her thighs, her fingers tangled in it, holding his head to her pussy.'];
        negative.push('cunnilingus', '1boy', 'head between thighs');
    }

    // Lying on his chest, "on stomach" turned her round: her back and ass to him, four of four. Her cheek on his chest,
    // her face up to him, four of four
    if (has(/^lying on person$/i) && has(/^(?:head on chest|on stomach|lying on stomach)$/i) && !has(/^(?:sex|vaginal|anal|penis)$/i)) {
        tags = tags.filter(tag => !/^(?:on stomach|lying on stomach)$/i.test(tag));
        sentence = [...sentence, 'Her cheek rests on his bare chest at the bottom of the frame, her face turned up toward him, her arm across his chest.'];
        negative.push('ass', 'from behind');
    }

    // His mouth on her ass: from behind her, the model put him inside her instead
    if (has(/^anilingus$/i) && !has(/\b(?:sex|vaginal|anal|penis|handjob|fellatio)\b/i)) {
        negative.push('penis', 'sex', 'vaginal', 'anal');
    }

    if (has(/^(?:fellatio|handjob|deepthroat)$/i)) {
        tags = tags.map(tag => (/^hand on penis$/i.test(tag) ? 'holding penis' : /^hand in another's hair$/i.test(tag) ? 'hand on another\'s head' : tag));
    }

    // In her mouth, its tip isn't seen: with the plain words it only rested on her lips. Holding penis drew a second one
    // then; her hand around it in the sentence is enough
    if (has(/^(?:fellatio|deepthroat)$/i) && sentence.some(piece => IN_HER_MOUTH.test(piece))) {
        sentence = sentence.map(piece => piece.replace(IN_HER_MOUTH, 'half of his cock inside her mouth, her lips stretched around the shaft'));
        const deep = has(/^deepthroat$/i);
        tags = tags.filter(tag => !/^holding penis$/i.test(tag)).flatMap(tag => (/^fellatio$/i.test(tag) && !deep ? [tag, 'deepthroat'] : [tag]));
    }

    // (kneeling before him with a bed in the place and no other seat named: he sits on its edge; the bed was drawn
    // behind her, Ayla's 2026-12-17)
    const seat = about.match(HIS_SEAT)?.[1]
        ?? (has(BEFORE_HIM) && !/\b(?:couch|sofa|armchair|chair|stool|bench|car|floor)\b/i.test(about) && has(BED_TAG) && !KNEELS_UP_THERE.test(about) ? 'edge of bed' : '');
    if (seat && (has(ON_HIM) || (has(BEFORE_HIM) && !KNEELS_UP_THERE.test(about)))) {
        const unseen = /bed|mattress/i.test(seat) ? BED_TAG : SEAT_TAG;
        tags = tags.filter(tag => !unseen.test(tag));
        // On her knees in front of him on the bed's edge: the bed is under and behind him, out of his view (the scene's
        // "dark bedspread" drew it behind her)
        if (unseen === BED_TAG && has(BEFORE_HIM)) {
            negative.push('bed', 'pillow');
        }
    }
    // Her mouth or hands on him as she kneels in front of him, in the writer's own words too ("holding penis against
    // cheek", "one hand on another's cock"): as plain tags. "Cheek press" drew a hand at her jaw, her hand on his
    // thigh brought in the thigh-grab LoRA (a hand squeezing her throat), and his own pose (sitting, hands at sides) is
    // out of his view
    if (has(BEFORE_HIM) && has(ORAL_BEFORE_HIM)) {
        tags = [...new Set(tags.flatMap((tag) => {
            if (HER_HAND_ON_IT.test(tag)) return ['holding penis'];
            if (ON_HER_FACE.test(tag)) return ['holding penis', 'penis on face'];
            if (/^cheek press$/i.test(tag)) return [];
            if (/^(?:hand|hands) on another's thighs?$|^grabbing another's thigh$/i.test(tag)) return ['hand on another\'s knee'];
            if (/^(?:sitting|hands at sides|arms at sides|hands on hips)$/i.test(tag)) return [];
            return [tag];
        }))];
    }
    // Then her whole body in it made his cock rise from between her thighs as if it were hers (three seeds of four);
    // her upper body only, it came from him (four of four)
    // ...unless he stands over her: then her whole body kneels down on the floor, his leg at the edge, seen from high
    // above (cropped to her chest, it looked as if he sat; the user's call, Ayla's test)
    // (what he's doing is his own: "Standing in front of her"; in the description, he has to be the one standing)
    const standingOver = has(/^(?:standing|standing male)$/i) || /\b(?:stands?|standing|stood)\b/i.test(String(doing ?? ''))
        || /\b(?:he|i'm|i am|you)\b[^.]{0,30}\b(?:stands?|standing|stood)\b/i.test(String(description ?? ''));
    // ...but kneeling on the bed as he stands at its side, her face is level with his crotch: the floor view put her down
    // between his feet, his cock far from her lips (Tsubame "kneeling on the bed", the user's catch)
    const herOnBed = has(/^(?:on bed|kneeling on bed)$/i)
        || /\b(?:kneel(?:s|ing)?|on (?:her|my) knees)\b[^.]{0,30}\bon (?:the |his |her )?bed\b/i.test(String(description ?? ''));
    const overFloor = standingOver && !herOnBed;
    // His hands where the message puts them (on his hips): no hand of his on her head then
    const hisHandsBusy = /\bhands? (?:on|resting on|planted on) (?:his )?hips\b/i.test(`${doing ?? ''} ${description ?? ''}`);
    // His feet on the floor either side of her knees and his hand down on her head are what make it read as him standing
    // (without them his thighs filled the bottom of the frame as if he sat: two of two right with them, the blowjob and
    // the facial)
    if (has(BEFORE_HIM) && has(ORAL_BEFORE_HIM) && overFloor) {
        tags = tags.filter(tag => !/^(?:upper body|cowboy shot|close-up|between legs|spread legs|sitting|legs|hand on another's (?:thigh|knee)|hands on another's (?:thighs|knees))$/i.test(tag));
        const his = hisHandsBusy ? [] : ['pov hands', "hand on another's head"];
        tags.push(...['standing', 'full body', 'high angle', 'from above', 'on floor', 'male feet', ...his].filter(tag => !has(new RegExp(`^${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'))));
        sentence = [...sentence, hisHandsBusy
            ? 'His feet stand on the floor at the bottom of the frame either side of her knees, the floor all around her, as he stands over her.'
            : 'His feet stand on the floor at the bottom of the frame either side of her knees, the floor all around her, his hand resting on top of her head as he stands over her.'];
        // ...and his cock from his own crotch at the bottom edge, his belly just in it: without it, it hung from her
        // mouth down onto her chest, from no one (the user's call; with it, eight of eight came from him)
        if (!has(/^pov crotch$/i)) {
            tags.push('pov crotch');
        }
        if (has(/^(?:fellatio|deepthroat|irrumatio|oral|licking penis)$/i) && !has(HIS_CUM_ON_HER)) {
            sentence = [...sentence, has(/^licking penis$/i) && !has(/^(?:fellatio|deepthroat|irrumatio)$/i)
                ? 'His cock juts out from his own crotch at the bottom edge of the frame, the shaft reaching forward from it to the tip on her tongue.'
                : 'His cock juts out from his own crotch at the bottom edge of the frame, his bare belly just in view there, the shaft reaching forward and down from it straight into her mouth.'];
        }
        negative.push('sitting', 'futanari', 'male thighs', 'thighs', 'lap', 'chair', 'sitting on bed');
    } else if (has(BEFORE_HIM) && has(ORAL_BEFORE_HIM) && !has(/^(?:full body|cowboy shot|wide shot|feet)$/i)) {
        tags = tags.filter(tag => !/^(?:pussy|shaved pussy|pubic hair|female pubic hair|cleft of venus)$/i.test(tag));
        // He stands at the bed and she kneels on it: up close, his cock from his own crotch at her face, her standing
        // tag gone (it's his), nothing of his feet or the floor
        if (standingOver) {
            tags = tags.filter(tag => !/^(?:standing|standing male|on floor|male feet|full body|high angle)$/i.test(tag));
            if (!has(/^pov crotch$/i)) {
                tags.push('pov crotch');
            }
            const inMouth = has(/^(?:fellatio|deepthroat|irrumatio|oral)$/i);
            // Not yet in her mouth, it sat at her chest (four of four); her face bent down to it brought the tip to her
            // lips in two of six, never worse
            if (!inMouth) {
                const at = tags.findIndex(tag => /^pov crotch$/i.test(tag)) + 1;
                tags.splice(at, 0, ...['penis awe', 'leaning forward'].filter(tag => !has(new RegExp(`^${tag}$`, 'i'))));
            }
            sentence = [...sentence, inMouth
                ? 'She kneels at the edge of the bed with her face level with his crotch, his cock jutting out from his own crotch at the bottom edge of the frame straight into her mouth.'
                : 'She kneels at the edge of the bed with her face level with his crotch, his cock jutting out from his own crotch at the bottom edge of the frame, her face bent down to it, its tip an inch from her parted lips.'];
            negative.push('on floor', 'male feet', 'standing');
        }
        if (!has(/^(?:upper body|portrait|close-up)$/i)) {
            tags.push('upper body');
        }
        negative.push('pussy', 'futanari');
        // His cock in her mouth in words that don't put it there ("all the way down her throat"): nothing of him was drawn,
        // or it came in from the side. Rising from his own crotch at the bottom edge, four of four came from him (Tsubame,
        // MiaoMiao and Anima Flat, two seeds each); "half of his cock" in her mouth already does
        // ...and her face pressed into his crotch, his pubic hair at her lips, none of the shaft out: the closest it came to
        // all the way down (it still shows some of him; the balls-deep LoRA, if uploaded, does the rest)
        // (not with her fist round the base: her lips meet her fist, the rest in her mouth; the face in his crotch left only
        // the tip in her mouth above her fist, Ayla's 2026-12-17)
        const fist = has(/^(?:fist at base|hand at base|hand on base)$/i) || /\b(?:up|down) to her (?:own )?fist\b|\bher (?:own )?fist (?:at|round|around|on) the (?:base|root)\b|\blips? (?:meet|met|meeting|touch\w*) her (?:own )?fist\b/i.test(about);
        if (has(/^deepthroat$/i) && fist && !has(HIS_CUM_ON_HER)) {
            tags = tags.filter(tag => !/^(?:face in crotch|fist at base|hand at base|hand on base)$/i.test(tag));
            sentence = [...sentence, 'Her lips are stretched down his shaft to meet her own fist wrapped round the base of his cock, everything above her fist inside her mouth.'];
        } else if (has(/^deepthroat$/i) && !has(HIS_CUM_ON_HER) && !sentence.some(piece => /\bhalf of his cock\b/i.test(piece))) {
            tags.push(...['pov crotch', 'face in crotch', 'male pubic hair', 'from above', 'looking up'].filter(tag => !has(new RegExp(`^${tag}$`, 'i'))));
            sentence = [...sentence, 'Her face is pressed flat against his crotch at the bottom of the frame, her lips sealed around the root of his cock in his pubic hair, her nose against his belly, her throat full.'];
            negative.push('penis between breasts');
        }
        // A titjob as she kneels: half the time his cock wasn't drawn; rising from the bottom edge between her breasts, its
        // tip out of her cleavage, four of four
        if (has(/^(?:paizuri|titjob|titfuck)$/i) && !has(HIS_CUM_ON_HER)) {
            sentence = [...sentence, 'His cock rises from the bottom edge of the frame up between her squeezed breasts, its tip poking out of her cleavage.'];
        }
    }
    if (has(/\bbed\b/i) && (has(ON_HIM) || (has(/^(?:fellatio|paizuri|handjob)$/i) && /\b(?:lying|lies|lay|on his back|headboard)\b/i.test(doing)))) {
        const behindHim = /\b(?:headboard|pillows?)\b/i;
        tags = tags.filter(tag => !behindHim.test(tag));
        sentence = sentence.filter((piece, i) => !i || !behindHim.test(piece));
        negative.push('headboard', 'pillow');
    }
    return { prompt: [...new Set(tags), ...sentence].join(', '), negative };
}

/**
 * Her mouth on his cock: his shaft wet with her spit, strings of it between her lips and him (the user's call; dry before,
 * four of four glistening with it)
 * @param {string} prompt
 * @returns {string}
 */
export function wetWithSpit(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    // (and his cock on her tongue or lips for the finish, her hand pumping it: dry in the user's Ayla chat)
    if (!tags.some(tag => /^(?:fellatio|deepthroat|irrumatio|licking penis|blowjob|penis on tongue|tongue on penis|penis in mouth|penis on lips|kissing penis|penis to mouth)$/i.test(tag))) {
        return String(prompt ?? '');
    }
    const add = ['saliva', 'saliva trail', 'saliva on penis'].filter(tag => !tags.some(own => own.toLowerCase() === tag));
    return [...tags, ...add, ...sentence, 'His shaft glistens wet with her spit, strings of saliva stretching between her lips and his cock.'].join(', ');
}

/**
 * His cock wet whenever it's been in play: in her, in her mouth, coming, or after sex, and dry only before anything
 * has happened (the user's rule, 2026-12-17: "cock is dry! Make it general rule… except for before sex"). "saliva on
 * penis" and "glistens wet with her spit" alone still drew it matte (Paula, Tash), and shine wasn't enough ("not slick
 * yet"): `lube` and a visible layer of it said early (a clear wet film over the shaft, white streaks, strings, drops)
 * drew the coat on all four test seeds, no bottle. Her
 * spit after oral, her juices after sex, or the condom slick. No "cum on penis": finishes keep it out (it turned his
 * cock white).
 * @param {string} prompt
 * @param {string} [scene] The description and the story just before the photo
 * @returns {{prompt: string, negative: string[]}}
 */
export function wetCock(prompt, scene = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const rest = start < 0 ? [] : all.slice(start);
    const has = (/** @type {RegExp} */ pattern) => tags.some(tag => pattern.test(tag));
    const shows = has(/^(?:penis|erection|hard penis|large penis|huge penis|veiny penis|uncensored penis|penis on (?:face|tongue|breasts|stomach|body|lips)|penis in mouth|fellatio|deepthroat|irrumatio|handjob|paizuri|footjob|penis grab|holding penis)$/i);
    const done = rest.some(piece => /\bvisible layer of\b/i.test(piece));
    if (!shows || done) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const said = String(scene ?? '');
    const oralTags = has(/^(?:fellatio|deepthroat|irrumatio|blowjob|penis in mouth|after fellatio|after oral|licking penis|saliva on penis|penis on tongue)$/i);
    const sexTags = has(/^(?:sex|vaginal|anal|after sex|after vaginal|after anal|cumdrip|sex from behind|doggystyle|missionary|cowgirl position|reverse cowgirl position|prone bone|standing sex|mating press|spooning|pussy juice on penis)$/i);
    const finish = has(/^(?:ejaculation|cum|facial|cum on \w+|cum in \w+|after ejaculation)$/i);
    const oralSaid = /\b(?:suck(?:s|ed|ing)? (?:him|you|his|your|it)|blowjob|deep ?throat\w*|(?:his|your) cock (?:in|out of) her mouth)\b/i.test(said);
    const sexSaid = /\b(?:fucked|fucking (?:her|me|you)|came (?:in|inside|on|hard)|inside (?:her|me|you)|pull(?:s|ed|ing)? out|(?:pulls?|tugs?|peels?|rolls?|pulled|tugged) the condom off|condom (?:off|comes off)|after sex|rid(?:es|ing) (?:him|you|me)|rode (?:him|you|me)|thrust\w*)\b/i.test(said);
    if (!oralTags && !sexTags && !finish && !oralSaid && !sexSaid) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const condom = has(/^(?:condom on penis|condom|wearing condom)$/i);
    const anal = has(/^(?:anal|after anal)$/i) && !has(/^(?:vaginal|after vaginal)$/i);
    const spit = !condom && (oralTags || oralSaid && !sexSaid && !sexTags);
    const own = condom || anal ? '' : spit ? 'saliva on penis' : 'pussy juice on penis';
    const add = [own, 'lube'].filter(tag => tag && !has(new RegExp(`^${tag}$`, 'i')));
    // (a visible coat, the user asked: "a layer of slick", not shine alone; it showed on all four test seeds)
    const line = condom
        ? `The condom on his cock is coated in a visible layer of clear glossy slick, a thick wet film over it with ${oralTags ? 'frothy white streaks of her spit' : 'creamy white streaks of her juices'}, drops dripping down.`
        : spit ? 'His cock is coated in a visible layer of her glossy spit, a thick wet film over the whole shaft with frothy white streaks and bubbles of it, strings of it stretching off and drops dripping down.'
            : anal ? 'His cock is coated in a visible layer of clear glossy slick, a thick wet film over the whole shaft, strings of it stretching off and drops dripping down.'
                : 'His cock is coated in a visible layer of clear glossy slick, a thick wet film over the whole shaft with creamy white streaks of her juices on it, strings of it stretching off and drops dripping down.';
    // ...said early, after the first sentence (the test put it there)
    const end = rest.findIndex(piece => /\.\s*$/.test(piece));
    const sentences = end < 0 ? [...rest, line] : [...rest.slice(0, end + 1), line, ...rest.slice(end + 1)];
    const bottle = /\bbottles?\b/i.test(all.join(' '));
    return { prompt: [...tags, ...add, ...sentences].join(', '), negative: bottle ? [] : ['bottle'] };
}

/**
 * Both her eyes shut when the description says so: an eye colour tag, "looking up" or "squinting" kept one open, and a
 * finish winked (Paula, three seeds of four). Her eye colour isn't seen with them shut, so it goes too.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {{prompt: string, negative: string[]}}
 */
export function eyesShut(prompt, description = '') {
    const told = String(description ?? '');
    const said = told.match(/(\b\w+\s+)?\beyes?\b([^.,]{0,25})\b(?:shut|closed)\b/i);
    const plain = said && !/^his\s/i.test(said[1] ?? '') && !/half|barely|nearly/i.test(`${said[1] ?? ''}${said[2] ?? ''}`);
    const verb = /\b(?:shuts?|closes?|closing|squeez\w*) (?:her|both) eyes\b/i.test(told);
    if (/\bone eye\b|\bwink/i.test(told) || !plain && !verb) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const EYE_COLOUR = /^(?:(?:light|dark|pale|bright|deep|ice) )?(?:blue|grey|gray|green|brown|red|purple|violet|golden|gold|yellow|amber|hazel|aqua|pink|orange|black|silver|teal|cyan)(?:[- ](?:blue|grey|gray|green|brown))? eyes$|^heterochromia$/i;
    const GAZE = /^(?:looking at viewer|looking up|looking down|looking at another|looking to the side|looking away|eye contact|squinting|half-closed eyes|one eye closed|wink|open eyes|eyes open)$/i;
    const kept = tags.filter(tag => !EYE_COLOUR.test(tag) && !GAZE.test(tag));
    if (!kept.some(tag => /^(?:closed eyes|eyes closed)$/i.test(tag))) {
        kept.push('closed eyes');
    }
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start))].join(', '), negative: ['one eye closed', 'wink', 'looking at viewer'] };
}

/**
 * His cum inside her, the real look: from behind, oozing out of her and running down her inner thighs (barely any
 * before); while he's still in her, overflowing around the base of his shaft. Pulling out keeps the cum trail LoRA's own
 * look, and lying back after it is left as it was (the plain words drew a white plug there; still being tried).
 * @param {string} prompt
 * @returns {string}
 */
export function creampieLook(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const has = (/** @type {RegExp} */ re) => tags.some(tag => re.test(tag));
    if (!has(/^(?:cum in pussy|creampie|cumdrip|cum drip|after vaginal|cum overflow)$/i) || has(/^(?:pulling out|pulling out penis|condom on penis|used condom|used condom on penis)$/i)) {
        return String(prompt ?? '');
    }
    // (any sex act, from the one list of them: its own copy left out reverse cowgirl, standing sex, girl on top...)
    const inside = has(/^penis$/i) && isSexAct(tags) && !has(/^anal$/i);
    const behind = has(/^(?:from behind|all fours|on all fours|doggystyle|bent over|top-down bottom-up|ass focus)$/i);
    const said = inside ? CREAMPIE_INSIDE : behind ? CREAMPIE_BEHIND : '';
    return said ? `${String(prompt ?? '')}, ${said}` : String(prompt ?? '');
}
const CREAMPIE_INSIDE = 'Thick, gooey white cum overflows out of her around the base of his shaft, creamy white and see-through where it thins, running down onto the sheets.';
const CREAMPIE_BEHIND = 'Thick, gooey white cum oozes out of her pussy in a slow heavy drip, creamy white in the middle and see-through where it thins, running down her inner thighs, her pussy lips puffy, flushed and slick.';

/** Her hands already doing something in a blowjob, or held: then they stay as the writer gave them */
const HER_HANDS_GIVEN = /^(?:irrumatio|handjob|penis grab|holding penis|paizuri|titjob|hands behind back|arms behind back|no hands|bound|bound wrists|restrained|hands on own face|hands on own cheeks|v|peace sign|hand on another's (?:thigh|knee|hip|stomach|leg)|hands on another's (?:thighs|knees|hips|legs)|holding phone|selfie)$/i;

/**
 * In a blowjob with her hands free, half the time her fist is wrapped round the base of his shaft, stroking what doesn't
 * fit in her mouth (the user's call: read right in his standing view, two of two). Picked from the picture's own words,
 * so a redraw keeps it; the writer's own hands (on his thighs, behind her back, a deepthroat) stay as they are.
 * @param {string} prompt
 * @returns {string}
 */
export function strokesTheBase(prompt) {
    const all = splitTags(prompt);
    // (the sentence starts at "Seen through his eyes" or the first long piece)
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const said = sentence.join(' ');
    // (a real deepthroat leaves nothing to stroke; the deepthroat tag that only sinks half of it into her mouth does)
    const deep = tags.some(tag => /^deepthroat$/i.test(tag)) && !/\bhalf of his cock\b/i.test(said);
    if (!tags.some(tag => /^(?:fellatio|blowjob|deepthroat)$/i.test(tag)) || tags.some(tag => HER_HANDS_GIVEN.test(tag) || HIS_CUM_ON_HER.test(tag))) {
        return String(prompt ?? '');
    }
    // All the way down, her hands brace on his thighs, and big breasts press against them (the user's call; four of four)
    const big = tags.some(tag => /^(?:large|huge|gigantic) breasts$/i.test(tag));
    // (him standing over her: his thighs are kept out of that view, which reads as him sitting, so his hips)
    const stands = tags.some(tag => /^(?:male feet|on floor)$/i.test(tag)) && tags.some(tag => /^standing$/i.test(tag));
    if (deep && stands) {
        return [...tags, ...sentence, 'Her hands grip his hips as she takes him all the way down.'].join(', ');
    }
    if (deep) {
        return [...tags, ...sentence, big
            ? 'Her hands are braced on his thighs, and as she takes him all the way down her heavy breasts press against his thighs, squashed between her and him.'
            : 'Her hands are braced on his thighs as she takes him all the way down.'].join(', ');
    }
    const herHand = /\b(?:her|she)\b[^.]{0,40}\b(?:hand|hands|fist|fingers)\b[^.]{0,30}\b(?:around|on|stroking|pumping|wrapped|grips?|holds?)\b[^.]{0,20}\b(?:cock|penis|shaft|base|dick)\b/i.test(said);
    // (the writer already put her hands somewhere: "her hands braced on his thighs" got "her hands grip his hips" too)
    if (/\b(?:her|both(?: of her)?|one of her|one|each) (?:hands?|fingers|palms?)\b[^.]{0,25}\b(?:on|braced|gripping|grip|holding|resting|clutching|dug)\b/i.test(said) && !herHand) {
        return String(prompt ?? '');
    }
    const pick = [...String(prompt ?? '')].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 11) % 2;
    // The other half, her hands brace on his thighs to hold herself up (the user's call; four of four)
    if (!herHand && pick) {
        return [...tags, ...sentence, stands ? 'Her hands grip his hips, holding on as she sucks.' : 'Her hands are braced on his thighs on either side, holding herself up as she sucks.'].join(', ');
    }
    return [...tags, 'handjob', 'penis grab', ...sentence, 'Her fist is wrapped around the base of his shaft, stroking what doesn\'t fit in her mouth.'].join(', ');
}

/** A body part reaching in from the edge of the frame, in the writer's sentence */
const FROM_THE_EDGE = /\s*\b(?:coming|reaching|entering|poking)\s+in(?:to (?:the )?(?:frame|shot|picture))?\s+from\s+(?:the\s+)?(?:top|bottom|left|right|side|upper|lower)(?:\s+(?:left|right))?\s*(?:edge|of the frame|of the picture|corner)?\b/gi;

/** "the man only a hand at her wrists out of frame", "the rest of him out of frame" */
const ONLY_HIS_HAND = /,?\s*\b(?:(?:the|a) (?:man|guy)|him|his body|the rest of him)\b[^,.]{0,30}?\b(?:(?:only|just) (?:a |his )?(?:hand|hands|arm|arms)\b[^,.]*|out of (?:frame|shot|the picture))/gi;

/**
 * With the phone set down, someone's hand "coming in from the top edge" is a whole person in the frame: the writer's
 * hand-only words (for a photo taken by hand) drew his hand as cuffs and him as a painting on the wall.
 * @param {string} prompt
 * @returns {string}
 */
export function wholeInFrame(prompt) {
    return String(prompt ?? '').replace(FROM_THE_EDGE, '').replace(ONLY_HIS_HAND, '').replace(/,\s*,/g, ',');
}

/**
 * How he comes: one solid rope at a time, not a burst of several streams at once, and what lands on her thick and
 * opaque with volume, not watery (the user's call; read right on her face, tits and stomach). His cock stays clean:
 * "like thick cream" coated it in cum.
 */
// (only what's there: "not a spray of several streams" named the spray; the negative keeps it out)
const ONE_ROPE = 'a single thick rope of cum shooting from his tip as one solid unbroken string, one at a time.';
/**
 * The cum on her body: a few finger-thick ropes in separate lines where each one landed, standing off her skin (the
 * user's call: "globs" piled into one waxy blob, plain "lines" went thin and watery; six of six right like this)
 * @param {string} where
 */
// (and like real cum, solid white down the middle thinning to a see-through film at the edges, with gradients between
// and drips: the user's reference; flat opaque tubes before)
const cumVolume = (/** @type {string} */ where) => `Three or four thick ropes of cum lie in long separate lines across ${where} where each one landed, each rope as thick as a finger: solid creamy white down the middle, shading off to a glossy see-through film at its edges and where it has thinned out, with soft gradients between, heavy drips running down off the ropes with drops hanging at their ends, each rope apart from the next. His cock itself stays clean and skin-coloured.`;

const MOUTH_CUM = 'Her mouth is full of thick, gooey white cum pooling on her tongue and spilling over her lips, long sticky strands hanging from her tongue and chin, sticky strings stretching between the tip of his cock and her lips; creamy white, see-through where it thins.';
const FACE_CUM = 'The cum on her face is solid creamy white where it is thick, shading off to a glossy see-through film at the edges and where it has thinned out, with soft gradients between, drips running down her cheeks and chin with drops hanging off.';

/** His cum on her body or face, or in her mouth: his finish */
const HIS_CUM_ON_HER = /^(?:cum on (?:stomach|belly|breasts?|chest|face|body|upper body|lower body|back|ass|butt|hair|tongue|thighs?|feet|glasses|hands?)|facial|cum in mouth|cum on tongue|bukkake)$/i;
/** Said of the cum when it's from before: drying, wiped */
const AFTERMATH_SAID = /\bcum\b[^.;]{0,40}\b(?:drying|dried|crusted|crusting|tacky|cooling|wiped|smeared off|left over|from earlier)\b|\b(?:drying|dried|crusted|wiped|leftover|cooling)\b[^.;]{0,20}\bcum\b/i;
/** She's moving away from him */
const AWAY_SAID = /\b(?:(?:a few |some |two |three )?steps? away|across the room|walk(?:s|ing)? (?:away|off|out|ahead|to|toward|towards|into)|ahead of (?:him|me|you)|heading (?:to|for|toward|towards|off)|(?:toward|towards) the (?:bathroom|shower|door|doorway|hall|kitchen)|turned (?:away|toward|towards) the (?:door|bathroom|shower|hall)|on (?:her|the) way to|leaving the (?:room|bed))\b/i;
/** ...or tagged so */
const AWAY_TAG = /^(?:walking|walking away|leaving|walking toward door)$/i;
/** He's coming right now */
const FINISHING_SAID = /\b(?:he|his cock|him|i'?m|i am|you)\b[^.;]{0,40}\b(?:comes|cums|cumming|ejaculat\w+|shoots|spurts|finishes|finishing|erupts)\b(?!\s+(?:back|over|in|into|out|up|to|toward|towards|home|around|closer|down|through)\b)|\b(?:mid-?(?:orgasm|finish)|cumshot|spurting|shooting (?:his )?(?:load|cum)|first (?:rope|stripe|spurt))\b/i;
/** Something going on between them as he comes */
const ACT_ON_HIM = /^(?:sex|vaginal|anal|fellatio|deepthroat|irrumatio|handjob|paizuri|titjob|titfuck|footjob|holding penis|penis grab|male masturbation|grinding|thigh sex|buttjob)$/i;

/** His cock in view */
const HIS_PENIS_TAG = /^(?:(?:large |huge |small |uncut |circumcised |erect |veiny |half-erect |soft |flaccid )?penis|erection|veins on penis|penis on face|condom on penis)$/i;
/** A condom that isn't on him: held, in her mouth, tied off somewhere */
const CONDOM_ELSEWHERE = /^(?:holding (?:used )?condom|condom in mouth|condom on tongue|drinking from condom|condom left inside|multiple condoms|condom wrapper|condom belt|used condoms?)$/i;
/** A condom he has finished in */
const CONDOM_FILLED = /\b(?:full|filled|cum-filled|heavy|swollen|ballooned|bulging|loaded)\b[^.;]{0,40}\b(?:tip|condom|latex|reservoir)\b|\b(?:condom|latex|tip)\b[^.;]{0,40}\b(?:full|filled|heavy with|swollen|ballooned|bulging)\b|\bused condom\b/i;

/**
 * A condom he is wearing, in any picture with his cock in it, sex or not (the description's "condom-covered cock" just
 * after drew a bare one: the writer's "condom, used condom" read as one lying about, the user's catch): condom on penis,
 * or used condom on penis when he has finished in it, which the Used Condom LoRA draws. One held, in her mouth or
 * lying somewhere stays as it is.
 * @param {string} prompt
 * @param {string} [description]
 * @returns {string}
 */
export function wornCondom(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const said = String(description ?? '');
    if (!tags.some(tag => HIS_PENIS_TAG.test(tag)) || tags.some(tag => /^used condom on penis$/i.test(tag)) || tags.some(tag => CONDOM_ELSEWHERE.test(tag) && !/^used condoms?$/i.test(tag))) {
        return String(prompt ?? '');
    }
    // On him already, and full: the used one (the writer's own "condom on penis" for "full at the tip")
    if (tags.some(tag => /^condom on penis$/i.test(tag))) {
        if (!CONDOM_FILLED.test(said)) {
            return String(prompt ?? '');
        }
        const swapped = tags.map(tag => (/^condom on penis$/i.test(tag) ? 'used condom on penis' : tag));
        return [...swapped, ...(start < 0 ? [] : all.slice(start))].join(', ');
    }
    const tagged = tags.some(tag => /^(?:condoms?|used condom|filled condom)$/i.test(tag));
    // (or only the description puts it on him: "condom-covered cock", "in a condom", "wearing a condom")
    const onHim = /\b(?:condom-(?:covered|clad|sheathed|wrapped)|in (?:a|the|his) condom|wearing (?:a|the) condom|condom (?:still )?on (?:him|his|it))\b/i.test(said);
    if (!tagged && !onHim) {
        return String(prompt ?? '');
    }
    const filled = tags.some(tag => /^(?:used condom|filled condom)$/i.test(tag)) || CONDOM_FILLED.test(said);
    const kept = tags.filter(tag => !/^(?:condoms?|used condom|filled condom)$/i.test(tag));
    kept.push(...(filled ? ['used condom on penis'] : ['condom on penis', 'transparent condom']));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/** His cock laid beside, against or on her cheek or face, said in words */
const BESIDE_FACE = /\b(?:cock|penis|dick|shaft|length)\b[^.;]{0,60}\b(?:next to|beside|against|on|by|resting on|laid on|along|across|pressed to)\s+(?:her\s+)?(?:[\p{L}'’-]+\s+)?(?:cheek|face)\b/iu;

/**
 * His cock beside her face, not in her mouth: said so and no oral act in it, it rests on her cheek (penis on face) and
 * the mouth stays out of it (next to Tsubame's cheek was drawn at her lips, the user's catch).
 * @param {string} prompt
 * @param {string} [description]
 * @returns {{ prompt: string, negative: string[] } | null}
 */
export function penisBesideFace(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!BESIDE_FACE.test(String(description ?? '')) || !tags.some(tag => HIS_PENIS_TAG.test(tag))
        || tags.some(tag => /^(?:fellatio|deepthroat|irrumatio|oral|licking penis|penis in mouth|tongue on penis|kissing penis|cum in mouth|facial)$/i.test(tag))) {
        return null;
    }
    const kept = tags.some(tag => /^penis on face$/i.test(tag)) ? tags : [...tags, 'penis on face'];
    return { prompt: [...kept, ...(start < 0 ? [] : all.slice(start))].join(', '), negative: ['fellatio', 'penis in mouth', 'oral', 'licking penis'] };
}

/** The full condom instead: his finish is in it */
const IN_THE_CONDOM = /^(?:used condom|used condom on penis|holding condom|holding used condom|filled condom)$/i;

/**
 * His finish caught as it happens: with his cum on her and him in the picture (or his own view), his cock and the
 * ejaculation are in it, not her alone afterwards. The condom came off for it. Two of two showed him coming on her
 * stomach; without these, she lay there with it on her and him beside her (the user's picture).
 * @param {string} prompt
 * @returns {string}
 */
export function addCumshot(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    // ...but not when it's plainly afterwards: the cum drying on her, or her walking away from him with nothing going on
    // between them (cum drying on her breast as she headed to the bathroom drew him coming on her, the user's catch)
    const said = `${description ?? ''} ${start < 0 ? '' : all.slice(start).join(', ')}`;
    const finishing = FINISHING_SAID.test(said);
    const acting = tags.some(tag => ACT_ON_HIM.test(tag));
    if (!finishing && (AFTERMATH_SAID.test(said) || ((AWAY_SAID.test(said) || tags.some(tag => AWAY_TAG.test(tag))) && !acting))) {
        return String(prompt ?? '');
    }
    const him = tags.some(tag => /^(?:\d\+?boys?|pov|male pov|faceless male)$/i.test(tag));
    // (not through her own eyes looking down at herself: his cock below her pointed the shot at his own chest, Ayla's and
    // Valentina's tests)
    const hers = tags.some(tag => /^female pov$/i.test(tag));
    if (!him || hers || !tags.some(tag => HIS_CUM_ON_HER.test(tag)) || tags.some(tag => IN_THE_CONDOM.test(tag))) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !/^(?:after sex|condom on penis|condom|flaccid|soft penis|half-erect penis)$/i.test(tag));
    kept.push(...['penis', 'erection', 'ejaculation', 'cum'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    // A hand on it as he comes, or it shoots from a cock hanging in the air (the user's call): hers when she faces him,
    // his own fist when she's turned away from him
    const away = kept.some(tag => /^(?:from behind|doggystyle|sex from behind|all fours|on all fours|bent over|top-down bottom-up|lying on stomach|on stomach|prone bone)$/i.test(tag));
    // (a handjob the writer gave still gets the grip: handjob alone was her fingertips on it)
    const busy = kept.some(tag => /^(?:holding penis|male masturbation|penis grab|fellatio|paizuri|titjob|deepthroat|irrumatio)$/i.test(tag));
    // (facing him, her hand, his own view too: Ayla jerking him onto her tits, stomach, face and tongue read right,
    // eight of eight; his own fist only with her turned away)
    const his = away;
    if (!busy) {
        // (penis grab with it: handjob alone was her fingertips resting on it, the user's call)
        kept.push(...(his ? ['holding penis', 'penis grab', 'male masturbation'] : ['handjob', 'penis grab']).filter(tag => !kept.some(own => own.toLowerCase() === tag)));
        if (his && kept.some(tag => /^(?:pov|male pov)$/i.test(tag)) && !kept.some(tag => /^pov hands$/i.test(tag))) {
            kept.push('pov hands');
        }
    }
    // Through his eyes, framed from her chest or stomach up: with her lap in it, his cock rose from between her
    // thighs as if it were hers or still inside her, and on her face the cum flew up from a cock down in her lap
    // (on her stomach: framed from her stomach up, his cock laid along her belly, not rising from down at her pussy;
    // her fist on it, the user's call, Lena's test)
    const pov = kept.some(tag => /^(?:pov|male pov)$/i.test(tag));
    const low = kept.some(tag => /^cum on (?:stomach|belly|body|lower body)$/i.test(tag)) && !kept.some(tag => /^(?:facial|cum on face|cum on tongue|cum in mouth|cum on breasts)$/i.test(tag));
    // He stands over her kneeling: her whole body down on the floor, his leg at the edge, from high above (the user's
    // call: cropped to her chest it looked as if he sat)
    const standing = pov && kept.some(tag => /^(?:standing|standing male)$/i.test(tag)) && kept.some(tag => /^(?:kneeling|on knees|seiza)$/i.test(tag));
    if (standing) {
        for (let i = kept.length - 1; i >= 0; i--) {
            if (/^(?:upper body|cowboy shot|close-up|portrait|between legs|spread legs)$/i.test(kept[i])) {
                kept.splice(i, 1);
            }
        }
        for (let i = kept.length - 1; i >= 0; i--) {
            if (/^legs$/i.test(kept[i])) {
                kept.splice(i, 1);
            }
        }
        // (his hand not put back on her head when the scene has his hands on his hips)
        const onHips = /\bhands? (?:on|resting on|planted on) (?:his )?hips\b/i.test(`${prompt} ${description}`);
        kept.push(...['full body', 'high angle', 'from above', 'on floor', 'male feet', ...(onHips ? [] : ['pov hands', "hand on another's head"])].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    }
    if (pov && !standing) {
        for (let i = kept.length - 1; i >= 0; i--) {
            if (/^(?:pussy|shaved pussy|pubic hair|female pubic hair|spread legs|cleft of venus|pussy juice|wet pussy|pussy juice drip|full body|wide shot)$/i.test(kept[i])) {
                kept.splice(i, 1);
            }
        }
        if (!kept.some(tag => /^(?:upper body|cowboy shot|close-up|portrait)$/i.test(tag))) {
            kept.push(low ? 'cowboy shot' : 'upper body');
        }
    }
    // The tip right where it lands, not long-range spurts from afar (Ayla's test: two of two close each), him standing
    // too (there his cock stayed down at her lap, spurting up to her tits or mouth)
    if (pov && !low) {
        const at = kept.some(tag => /^(?:cum on tongue|cum in mouth)$/i.test(tag)) ? 'penis on tongue'
            : kept.some(tag => /^(?:facial|cum on face)$/i.test(tag)) ? 'penis on face'
                : kept.some(tag => /^cum on breasts$/i.test(tag)) ? 'penis on breasts' : '';
        if (at && !kept.some(tag => /^penis (?:on|near) (?:face|tongue|breasts)$/i.test(tag))) {
            kept.push(at);
        }
        for (let i = kept.length - 1; i >= 0; i--) {
            if (/^(?:breasts apart|projectile cum)$/i.test(kept[i])) {
                kept.splice(i, 1);
            }
        }
    }
    // On her face, when she's into it: tongue out, head tilted up, one eye squeezed shut where it lands and the other
    // open on him (the user's call; two of two read right). Upset or annoyed, her face stays as the writer gave it
    // Her mood gives the face: shy, she squeezes her eyes shut and blushes; smug, she smirks and licks her lips; dazed
    // after a hard round, half-lidded with her tongue out, drooling; otherwise, into it, the face above
    const facial = kept.some(tag => /^(?:facial|cum on face)$/i.test(tag));
    const unwilling = kept.some(tag => /^(?:frown|annoyed|angry|disgust|disgusted|crying|tears|sad|upset|scared|glaring|grimace)$/i.test(tag));
    const moodOf = () => kept.some(tag => /^(?:shy|embarrassed|nervous|flustered|averting eyes|looking away)$/i.test(tag)) ? 'shy'
        : kept.some(tag => /^(?:smug|smirk|teasing|naughty face|seductive smile|evil smile)$/i.test(tag)) ? 'smug'
            : kept.some(tag => /^(?:ahegao|dazed|exhausted|fucked silly|rolling eyes|half-closed eyes|empty eyes|drooling)$/i.test(tag)) ? 'dazed' : 'into it';
    // ...each with the hit itself: in her bangs and lashes, splattering, dripping, her squinting from it (without it
    // her face sat still as a statue under the cum, the user's call)
    // (thick ropes and globs that cling, not a splatter: the user's call, the splatter read as an explosion)
    // ("cum drip" is the tag for cum running out of her, so it's left out)
    const HIT = ['cum on hair', 'cum on eyelashes'];
    // Into it, never the same face twice (the user's call): her tongue stretched out under the head of his cock, or her
    // mouth wide open with it all the way out; one eye shut, both squeezed shut, or both open on him. Both tongues read
    // right on Tsubame and Ayla. Picked from the picture's own words, so a redraw keeps its face
    const pick = (/** @type {number} */ n) => [...String(prompt ?? '')].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % n;
    const TONGUES = [
        { tags: ['penis on tongue', 'tongue out', 'open mouth', 'head back'], said: 'her tongue stretched far out under the head of his cock' },
        { tags: ['wide open mouth', 'tongue out', 'long tongue', 'head back'], said: 'her head tipped back, mouth wide open, tongue stuck all the way out' },
    ];
    const EYES = [
        { tags: ['one eye closed', 'squinting'], said: 'one eye squeezed shut where it lands, the other open on him' },
        { tags: ['closed eyes', 'squinting'], said: 'both eyes squeezed shut as it hits' },
        { tags: ['looking up'], said: 'her eyes open, looking up at him through it' },
    ];
    // ...but what the description gives her face wins: "eyes squeezed shut, a stubborn little smile" drew a wink and her
    // tongue out under his cock (Paula, 2026-12-17)
    const told = String(description ?? '');
    // (both shut is shut: "squinting" and "looking up" left one eye open on all four test pictures)
    const SHUT = { tags: ['closed eyes'], said: 'both eyes squeezed shut as it hits' };
    const toldEyes = /\bone eye\b|\bwink/i.test(told) ? EYES[0]
        : /\beyes?\b[^.,]{0,25}\b(?:shut|closed)\b|\b(?:shuts?|closes?|closing|squeez\w*) (?:her|both) eyes\b/i.test(told) ? SHUT
            : /\beyes?\b[^.,]{0,25}\b(?:open|on (?:him|the (?:camera|lens|phone))|up at)\b|\blooking up\b/i.test(told) ? EYES[2] : null;
    const toldMouth = !/\btongue\b|\bmouth (?:wide )?open\b|\bopen mouth\b|\bopen-mouthed\b/i.test(told)
        && /\b(?:smil\w*|smirk\w*|grin\w*|lips? (?:closed|pressed|together|sealed)|closed mouth|mouth closed)\b/i.test(told)
        ? { tags: [], said: 'her lips closed in a little smile' } : null;
    const tongue = toldMouth ?? TONGUES[pick(TONGUES.length)];
    const eyes = toldEyes ?? EYES[pick(EYES.length * TONGUES.length) % EYES.length];
    const FACES = {
        'into it': { tags: [...eyes.tags, ...tongue.tags, ...(eyes === SHUT ? [] : ['looking up']), ...HIT], said: `Thick heavy ropes and globs of cum cling across her face, bangs and lashes as she flinches, ${tongue.said}, ${eyes.said}.` },
        shy: { tags: ['closed eyes', 'heavy blush', 'embarrassed', 'open mouth', 'flinch', ...HIT], said: 'She squeezes her eyes shut and flinches as thick ropes of cum land across her face and cling in her bangs, blushing hard.' },
        smug: { tags: ['one eye closed', 'smirk', 'licking lips', 'looking up', ...HIT], said: 'A thick rope of cum clings across her closed eye and bangs; she looks up at him with the other, smirking, licking it from her lips.' },
        dazed: { tags: ['half-closed eyes', 'tongue out', 'drooling', 'open mouth', 'looking up', ...HIT], said: 'Thick ropes of cum cling across her face and bangs; she looks up at him half-lidded and dazed, tongue out, drooling.' },
    };
    // (her face as the description gives it is the face she's into it with, whatever her mood tags)
    const face = FACES[toldEyes || toldMouth ? 'into it' : moodOf()];
    if (facial && !unwilling) {
        for (let i = kept.length - 1; i >= 0; i--) {
            if (/^(?:closed eyes|eyes closed|closed mouth|one eye closed|smile|grin)$/i.test(kept[i]) && !face.tags.includes(kept[i].toLowerCase())
                && !(toldMouth && /^(?:closed mouth|smile|grin)$/i.test(kept[i]))
                || toldEyes === SHUT && /^(?:looking up|squinting|one eye closed|wink|half-closed eyes|looking at viewer|eye contact)$/i.test(kept[i])) {
                kept.splice(i, 1);
            }
        }
        kept.push(...face.tags.filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    }
    // ...and hard in the sentence too ("his half-soft slick cock" bent it)
    const sentence = (start < 0 ? [] : all.slice(start)).map(piece => piece.replace(/\b(?:half-soft|half soft|half-hard|softening|soft|limp|spent)\s+(?=(?:[\w-]+\s+){0,2}(?:cock|dick|penis|shaft)\b)/gi, 'hard '));
    if (!busy) {
        sentence.push(his ? 'His fist is wrapped tight around his shaft, pumping it as he comes on her.' : 'Her fist is wrapped tight around his shaft, pumping it as he comes on her.');
    }
    if (standing) {
        if (!sentence.some(piece => /his feet stand on the floor/i.test(piece))) {
            sentence.push('Seen from high above as he stands over her, she kneels on the floor, his feet at the bottom of the frame either side of her knees, his hand on top of her head.');
        }
        sentence.push(`His cock reaches right to where it lands, its tip pressed there, ${ONE_ROPE}`);
    } else if (pov && !low) {
        sentence.push(`His cock comes in from the bottom edge of the frame, from him, its tip pressed right where it lands, ${ONE_ROPE}`);
    }
    // On her stomach: his cock laid along her belly, the tip just above her navel, not shooting up from down at her
    // pussy (the user's call, Lena's test)
    if (pov && low && !standing) {
        if (!kept.some(tag => /^penis on (?:stomach|body)$/i.test(tag))) {
            kept.push('penis on stomach');
        }
        sentence.push(`His cock lies along her belly, the tip just above her navel, ${ONE_ROPE}`);
    }
    if (facial && !unwilling) {
        sentence.push(face.said);
    }
    // ...and on her face the same real look, white where it's thick, a see-through film where it thinned (his cock
    // stayed pink, six of six)
    if (facial) {
        sentence.push(FACE_CUM);
    }
    // Into her mouth: it fills her mouth and spills over, strands hanging from her tongue and chin and strings from his
    // tip to her lips (the user's examples; only a dab on her tongue before, five of five like this)
    if (kept.some(tag => /^(?:cum in mouth|cum on tongue)$/i.test(tag))) {
        kept.push(...['cum string', 'drooling'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
        sentence.push(MOUTH_CUM);
    }
    // (on her body only: with her face or mouth in it, the words coated his cock in cum instead, two of two)
    if (!kept.some(tag => /^(?:facial|cum on face|cum in mouth|cum on tongue)$/i.test(tag))) {
        const breasts = kept.some(tag => /^cum on (?:breasts?|chest)$/i.test(tag));
        const belly = kept.some(tag => /^cum on (?:stomach|belly)$/i.test(tag));
        sentence.push(cumVolume(breasts && belly ? 'her breasts and stomach' : breasts ? 'her breasts and chest' : belly ? 'her stomach' : 'her body'));
    }
    return [...kept, ...sentence].join(', ');
}

/** Seen from behind her: the camera at her back */
const BACK_VIEW = /^(?:from behind|back|back view|facing away|from below behind)$/i;
/** Her back to him in his own view (riding him facing away too: with her nipples in, the model swung a breast out
 * sideways past her back, Tsubame and Ayla, two seeds each; without them they stayed in front of her, four of four) */
const BACK_TO_HIM = /^(?:doggystyle|sex from behind|all fours|on all fours|prone bone|bent over|top-down bottom-up|lying on stomach|on stomach|reverse cowgirl position|reverse cowgirl|reverse upright straddle)$/i;
/** Upright on him facing away: her breasts don't hang under her there */
const RIDING_AWAY = /^(?:reverse cowgirl position|reverse cowgirl|reverse upright straddle|girl on top|straddling)$/i;
/** Standing up against a wall or window: her breasts press there or stay up, they don't hang (a standing window
 * shot got hanging breasts and its LoRA, and one swung out past her back) */
const STANDING_UP = /^(?:standing sex|standing|against wall|against glass|against window|breasts on glass|breast press|breasts against glass)$/i;
/** Turned so her front shows anyway */
const FRONT_SHOWS = /^(?:from side|side view|profile|twisted torso|turning around|upper body twisted|from front|from below|mirror|reflection)$/i;
/** Her nipples and bare-breast words */
const NIPPLE_WORDS = /^(?:(?:pink|dark|brown|light brown|puffy|hard|erect|inverted|large|small|big|perky) )?(?:nipples?|areolae?)$|^(?:breasts out|bare breasts|exposed breasts|breasts apart|nipple piercing|nipple slip|bouncing breasts)$/i;

/**
 * Her breasts from behind: with her back to the camera they hang under her, their sides at most in view. With
 * nipples in the prompt, the model twisted them out sideways to show them anyway (doggystyle, from behind, her
 * not even turning round). Turned to the side, or in a mirror, they stay.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function breastsFromBehind(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const pov = tags.some(tag => /^(?:pov|male pov)$/i.test(tag)) && !tags.some(tag => /^female pov$/i.test(tag));
    const back = tags.some(tag => BACK_VIEW.test(tag)) || (pov && tags.some(tag => BACK_TO_HIM.test(tag)));
    if (!back || tags.some(tag => FRONT_SHOWS.test(tag) && !/^from below$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const negative = [];
    let kept = tags;
    // Seen from behind her she can't be looking down at herself: female pov there put breasts on his chest
    if (kept.some(tag => /^female pov$/i.test(tag)) && kept.some(tag => BACK_VIEW.test(tag))) {
        kept = kept.filter(tag => !/^female pov$/i.test(tag));
        negative.push('female pov');
    }
    if (kept.some(tag => NIPPLE_WORDS.test(tag))) {
        kept = kept.filter(tag => !NIPPLE_WORDS.test(tag));
        negative.push('nipples', 'areolae');
    }
    // Looking into the camera with her back to it, the model twisted her shoulders round: she may turn her head
    // (looking back), not her body
    if (kept.some(tag => /^looking at viewer$/i.test(tag))) {
        kept = kept.filter(tag => !/^looking at viewer$/i.test(tag));
        negative.push('looking at viewer');
    }
    negative.push('twisted torso');
    // Down on her forearms with her cheek on the bed, as the description says, not up on all fours
    if (FOREARMS.test(String(description ?? '')) && !kept.some(tag => /^(?:top-down bottom-up|face down|lying on stomach|prone bone)$/i.test(tag))) {
        kept = kept.flatMap(tag => (/^(?:all fours|on all fours)$/i.test(tag) ? ['top-down bottom-up', 'face down', 'head on bed'] : [tag]));
        if (!kept.includes('top-down bottom-up')) {
            kept.push('top-down bottom-up', 'face down');
        }
    }
    // Up on her hands is not chest down: "all fours" with the writer's "top-down bottom-up" too (her ponytail pulled,
    // her head back) got her breasts squashed out at her sides (the user's Ayla chat). Unless the description puts her
    // down on her forearms or her cheek to the bed (above), all fours wins and her breasts hang
    if (!FOREARMS.test(String(description ?? '')) && kept.some(tag => /^(?:all fours|on all fours)$/i.test(tag))) {
        kept = kept.filter(tag => !/^(?:top-down bottom-up|face down|head on bed|breasts squished)$/i.test(tag));
    }
    // Her chest down on the bed: her breasts squash under her, they don't hang or push out sideways
    if (kept.some(tag => /^(?:top-down bottom-up|face down|lying on stomach|on stomach|prone bone)$/i.test(tag))) {
        kept = kept.filter(tag => !/^(?:hanging breasts|breasts apart|bouncing breasts)$/i.test(tag));
        if (!kept.some(tag => /^breasts squished$/i.test(tag)) && kept.some(tag => /^(?:medium|large|huge|gigantic) breasts$/i.test(tag))) {
            kept.push('breasts squished');
        }
        negative.push('hanging breasts');
    } else if (kept.some(tag => /^(?:all fours|on all fours|doggystyle|sex from behind|bent over|kneeling)$/i.test(tag))
        && !kept.some(tag => RIDING_AWAY.test(tag)) && !(kept.some(tag => STANDING_UP.test(tag)) && !kept.some(tag => /^(?:bent over|all fours|on all fours)$/i.test(tag)))
        && kept.some(tag => /^(?:medium|large|huge|gigantic) breasts$/i.test(tag))) {
        // Up on all fours from behind: they hang under her with their weight, not round at her sides (Tsubame's test:
        // the Hanging Breasts LoRA, without sideboob, gave them their weight)
        if (!kept.some(tag => /^hanging breasts$/i.test(tag))) {
            kept.push('hanging breasts');
        }
        negative.push('sideboob');
    }
    // Upright and walking or standing with her back to the camera, nothing is going on at her front: what's on her front
    // can't show, and named (one breast out, cum on her breasts, in the tags or the sentence) the model turned her to
    // face the camera or drew her twice to show it (walking off to the bathroom, the user's chat)
    let rest = start < 0 ? [] : all.slice(start);
    const upright = kept.some(tag => /^(?:walking|walking away|standing|staggering|wobbly legs|swaying hips|leaving)$/i.test(tag))
        && !kept.some(tag => /^(?:all fours|on all fours|doggystyle|sex from behind|bent over|top-down bottom-up|kneeling|lying on stomach|on stomach|prone bone|sex|vaginal|anal|standing sex|against wall|against glass|against window)$/i.test(tag));
    if (upright) {
        const frontOnly = /^(?:one breast out|breast out|cleavage|hanging breasts|heavy breasts|breasts apart|bouncing breasts|cum on (?:breasts?|nipples?|chest|collarbone|stomach|belly)|cum on body)$/i;
        kept = kept.filter(tag => !frontOnly.test(tag));
        // (and the sentence's words about her breasts, from the clause that brings them in: a word in the prompt gets
        // drawn; "walks to the door in his tee pulled off one shoulder so one bare breast shows" keeps its walking)
        const cut = rest.map((piece) => {
            const at = piece.search(/\b(?:breasts?|nipples?|cleavage|tits?)\b/i);
            if (at < 0) {
                return piece;
            }
            const before = piece.slice(0, at);
            const opener = Math.max(...[...before.matchAll(/\s(?:so|with|to bare|baring|and|showing|exposing|revealing|her bare|one bare)\b/gi)].map(m => m.index ?? -1), -1);
            return opener > 0 ? piece.slice(0, opener).replace(/(?:\s+(?:so|with|and|to|showing|exposing|revealing|baring))+$/i, '') : '';
        });
        const ended = /[.!?]$/.test(String(rest[rest.length - 1] ?? ''));
        rest = cut.filter(Boolean);
        if (rest.length && ended && !/[.!?]$/.test(rest[rest.length - 1])) {
            rest[rest.length - 1] = `${rest[rest.length - 1]}.`;
        }
        negative.push('cleavage', 'from front', 'multiple views');
    }
    return { prompt: [...kept, ...rest].join(', '), negative };
}

/** Her head down on the bed, in the description ("on her forearms and cheek", "face down in the pillow") */
const FOREARMS = /\b(?:on (?:her|my) (?:forearms|elbows)|(?:cheek|face|chest)\b[^.;]{0,25}?\b(?:on|in|into|against|to) (?:the|his|her|a) (?:bed|pillow|sheets?|mattress|duvet)|face(?:-| )down (?:in|on|into)|head down (?:on|in))\b/i;

/** Glasses taken off, in the description */
const GLASSES_OFF = /\b(?:glasses (?:off|gone|removed|taken off|discarded|on the (?:nightstand|table|floor|dresser|bedside))|(?:took|takes|taking|pulled|pulls) (?:her |his |my )?glasses off|(?:without|no) (?:her |his |my )?glasses)\b/i;

/**
 * Glasses off when the description says so ("glasses off, dark eyes wide"): the looks kept them on (Mina's test).
 * @param {string} prompt
 * @param {string} [description]
 * @returns {{ prompt: string, negative: string[] }}
 */
export function glassesOff(prompt, description = '') {
    if (!GLASSES_OFF.test(String(description ?? ''))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const tags = splitTags(prompt);
    const start = sentenceStart(tags);
    const kept = tags.filter((tag, index) => (start >= 0 && index >= start) || !EYEWEAR.test(tag));
    return { prompt: kept.join(', '), negative: ['glasses'] };
}

/** Sex she can't photograph from her own eyes or at arm's length, unless she's on top */
const SEX_SHE_CANT_SHOOT = /^(?:sex|vaginal|anal|standing sex|suspended congress|doggystyle|prone bone|sex from behind|missionary|mating press|spooning|leg lock|legs around waist|full nelson)$/i;
const ON_TOP = /^(?:cowgirl position|reverse cowgirl position|girl on top|straddling|upright straddle|riding)$/i;
const HER_ANGLE = /^(?:female pov|pov|pov hands|selfie|mirror selfie|looking down|head out of frame|from above|over shoulder|arm up|outstretched arm|reaching towards viewer)$/i;

/**
 * Her own photo in sex she can't shoot from her own eyes or at arm's length (held against the wall, face down
 * under him, from behind): the model drew her upside down under a standing man, or him lying across her (Kiki's
 * test). It's drawn from the side instead, both of them in it, his face out of it. Her own view of riding him,
 * and her own view with no sex in it, stay.
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function herShotInSex(prompt, description = '') {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const hers = tags.some(tag => /^(?:female pov|selfie|mirror selfie)$/i.test(tag));
    const him = tags.some(tag => /^\d\+?boys?$/i.test(tag));
    if (!hers || !him || !tags.some(tag => SEX_SHE_CANT_SHOOT.test(tag)) || tags.some(tag => ON_TOP.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const kept = tags.filter(tag => !HER_ANGLE.test(tag));
    kept.push(...['from side', 'faceless male', ...(kept.some(tag => /^prone bone$/i.test(tag)) ? ['lying on person'] : [])].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    // (her own eyes in the sentence go too: "seen from above through Kiki's own eyes")
    const sentence = (start < 0 ? [] : all.slice(start)).map(piece => piece.replace(/\b(?:seen )?(?:from above )?through (?:\w+'s|her) own eyes(?: over her shoulder)?,?\s*/gi, ''));
    return { prompt: [...kept, ...sentence].join(', '), negative: ['female pov', 'selfie', 'outstretched arm'] };
}

/** Doggystyle words that lift her onto her knees in prone bone */
const NOT_PRONE = /^(?:sex from behind|grabbing another's hips|hands on another's hips|hand on another's hip|grabbing another's waist|ass up|hips up|raised hips|top-down bottom-up|all fours|on all fours|bent over|kneeling)$/i;

/**
 * Prone bone: her flat on her stomach, him on her. The writer's doggystyle words beside it ("sex from behind", his
 * hands on her hips) put her on her knees, her ass up, in his own view (the user's picture); without them she lay flat,
 * head on the pillow (four of four).
 * @param {string} prompt
 * @returns {{ prompt: string, negative: string[] }}
 */
export function fixProneBone(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^prone bone$/i.test(tag))) {
        return { prompt: String(prompt ?? ''), negative: [] };
    }
    const kept = tags.filter(tag => !NOT_PRONE.test(tag) && !/^ass$/i.test(tag));
    kept.push(...['lying on stomach', 'legs together', 'straight legs'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const pov = kept.some(tag => /^(?:pov|male pov)$/i.test(tag));
    return {
        prompt: [...kept, ...(start < 0 ? [] : all.slice(start))].join(', '),
        negative: ['doggystyle', 'all fours', 'top-down bottom-up', 'ass up', 'bent over', ...(pov ? ['kneeling'] : [])],
    };
}

/** Tags that are his in reverse cowgirl, or that turn her round to face him */
const NOT_REVERSE = /^(?:on back|lying|lying on back|straddling|kneeling|from below)$/i;

/**
 * Reverse cowgirl seen from in front of her, outside her own view: the writer's tags for him (on back, lying) and
 * straddling turned her round to face him, every time; without them, with sex from behind, she faced the camera with
 * his head behind her on two seeds of two.
 * @param {string} prompt
 * @returns {string}
 */
export function fixReverseCowgirl(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => /^reverse cowgirl position$/i.test(tag)) || tags.some(tag => POV_TAG.test(tag))) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !NOT_REVERSE.test(tag));
    kept.push(...['sex from behind', 'spread legs'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/** Her head over the edge of the bed, in the writer's tags */
const OVER_EDGE = /^(?:upside-down|upside down|upside-down head|head off edge of bed|head over edge of bed|head off bed|hanging head)$/i;
/** What makes a first-person view from above, gone in the side view */
const VIEW_FROM_ABOVE = /^(?:(?:male )?pov(?: hands| crotch)?|first-person view|from above|looking at viewer|looking up at viewer)$/i;

/**
 * Her head over the edge of the bed for his cock, through his own eyes: no model draws her upside-down face from
 * above (his cock went into her forehead or between her eyes, her mouth empty: 0 of 18 on MiaoMiao and three other
 * Anima checkpoints, the Over the Edge LoRA's own recipe included). From the side it works with that LoRA (2 of 2),
 * so the picture is drawn from the side, landscape, his face out of it.
 * @param {string} prompt
 * @returns {{ prompt: string, side: boolean }}
 */
export function fixOverEdgeView(prompt) {
    const text = String(prompt ?? '');
    const all = splitTags(text);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const his = tags.some(tag => /^(?:male )?pov$/i.test(tag)) && !tags.some(tag => /^female pov$/i.test(tag));
    const overEdge = tags.some(tag => OVER_EDGE.test(tag)) && tags.some(tag => /^(?:fellatio|irrumatio|deepthroat)$/i.test(tag));
    // ...and standing sex, her held up against the wall: from his eyes she came out seated on him every time (Mina's,
    // Yui's and Kiki's tests, the Suspended Congress POV LoRA too); from the side it read right
    const standing = tags.some(tag => /^(?:standing sex|suspended congress)$/i.test(tag))
        || (tags.some(tag => /^against wall$/i.test(tag)) && tags.some(tag => /^(?:leg lock|legs around waist|legs wrapped around)$/i.test(tag)));
    if (!his || !(overEdge || standing)) {
        return { prompt: text, side: false };
    }
    const kept = tags.filter(tag => !VIEW_FROM_ABOVE.test(tag));
    // (and not straight-on, which his view's angle gave standing sex)
    for (let i = kept.length - 1; i >= 0; i--) {
        if (/^straight-on$/i.test(kept[i])) {
            kept.splice(i, 1);
        }
    }
    kept.push(...['from side', 'faceless male'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const sentence = (start < 0 ? [] : all.slice(start)).join(', ')
        .replace(/\b(?:seen )?(?:from above )?through (?:his|the man's|your) (?:own )?eyes(?: from above)?\b/i, 'Seen from the side')
        .replace(/\bseen from above\b/i, 'Seen from the side');
    return { prompt: [...kept, ...(sentence ? [sentence] : [])].join(', '), side: true };
}

/** Her legs around his waist in the writer's words: Danbooru's leg lock */
const LEGS_AROUND = /^(?:her )?legs? (?:wrapped |locked )?around (?:his |the man's |another's |partner's )?(?:waist|hips|back)$/i;
/** What holds him up off her: with it he kneeled upright and her legs went up in the air */
const HELD_UP = /^(?:leaning forward|hands on bed|arm support|arms support|straight arms)$/i;
const PINNED_WRISTS = /^(?:pinned|pinned wrists|pinned down|wrists held above head|arms held above head|hand on another's wrists?|holding another's wrists?|grabbing another's wrists?|restrained|arms pinned)$/i;
/** The writer's own words for her wrists held down: not tags the model knows */
const PINNED_WORDS = /^(?:pinned wrists|wrists pinned|wrists held above head|arms held above head|arms pinned|wrists pinned above head|pinned down)$/i;
/** A shot that takes in the room: wide or from the side, the phone set down */
const ROOM_SHOT = /^(?:from side|full body|wide shot|very wide shot|from slightly above|fixed perspective view|side perspective view)$/i;

/**
 * Her wrists held down above her head, in the tags the model knows: arms above head, holding another's wrists,
 * pinned. The writer's "pinned wrists" or "wrists held above head" drew her arms down at her sides, five of five
 * (the user's Ayla chat, 2026-12-17)
 * @param {string} prompt
 * @returns {string}
 */
export function pinnedWrists(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    if (!tags.some(tag => PINNED_WORDS.test(tag))) {
        return String(prompt ?? '');
    }
    const at = tags.findIndex(tag => PINNED_WORDS.test(tag));
    const kept = tags.filter(tag => !PINNED_WORDS.test(tag) && !/^hand on another's wrists?$/i.test(tag));
    kept.splice(Math.min(at, kept.length), 0, ...['arms above head', 'holding another\'s wrists', 'pinned'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    return [...kept, ...(start < 0 ? [] : all.slice(start))].join(', ');
}

/**
 * A man hidden as a silhouette outside a kiss: the tag drew him dark-skinned, or not at all (only his cock in the
 * picture), five of five on her phone set down (the user's Ayla chat). He's hidden the way that holds, his face out
 * of the picture (faceless male, head out of frame), and the sentence's "only a dark silhouette" goes with it. In a
 * kiss the silhouette is what hides him (croppedMan), so it stays.
 * @param {string} prompt
 * @returns {string}
 */
export function noShadowMan(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const kiss = tags.some(tag => KISS_TAG.test(tag));
    const man = tags.some(tag => /^(?:\d\+?boys?|1boy|multiple boys|hetero)$/i.test(tag));
    // ("dark silhouetted man", "dark silhouette": Sofia's frame kept a separate dark man)
    const said = sentence.some(piece => /\bsilhouett/i.test(piece));
    // (both of them dark shapes against a lit curtain or window is a silhouette scene, not him hidden: it stays)
    // ("both wrists pinned… a man who is only a dark silhouette" is him hidden, not the two of them: it took a plural)
    const both = sentence.some(piece => /\bsilhouettes\b|\btheir (?:dark )?silhouettes?\b|\bboth (?:of them )?(?:as |are |only )?(?:dark )?silhouett|\bsilhouetted together\b/i.test(piece))
        || (tags.some(tag => /^backlighting$/i.test(tag)) && tags.some(tag => /^(?:curtains|see-through curtains|window|shoji|sliding doors?|against glass)$/i.test(tag)));
    const shadowTag = /^(?:(?:dark|black|backlit) )?silhouett(?:e|ed)(?: man)?$/i;
    if (kiss || both || !man || !(tags.some(tag => shadowTag.test(tag)) || said)) {
        return String(prompt ?? '');
    }
    const kept = tags.filter(tag => !shadowTag.test(tag) && !/^backlighting$/i.test(tag));
    kept.push(...['faceless male', 'head out of frame'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    const plain = sentence.map(piece => piece
        .replace(/,?\s*(?:who is |he is )?only (?:as )?a (?:(?:dark|backlit|black|shadowy)\s+)*silhouette(?: over her| above her)?/gi, '')
        .replace(/\ba (?:(?:dark|backlit|black|shadowy)\s+)*silhouetted man\b/gi, 'a man')
        .replace(/\ba (?:(?:dark|backlit|black|shadowy)\s+)*silhouette(?: of a man)?\b/gi, 'a man whose face is out of the picture')
        .replace(/\s{2,}/g, ' '));
    return [...kept, ...plain].join(', ');
}

/**
 * Sex on her back with her wrists held down, from a phone set down: from across the room it never held, her wrists
 * free and him gone or hugging her (five of five). Close from above it did, three of three: his hands holding her
 * wrists above her head, his face out of the picture. So that picture is taken close, from above, and it's no longer
 * a set-down view of the room (no Fixed View, upright).
 * @param {string} prompt
 * @returns {{ prompt: string, changed: boolean }}
 */
export function pinnedClose(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const pinned = tags.some(tag => /^holding another's wrists?$/i.test(tag)) && tags.some(tag => /^(?:arms above head|pinned)$/i.test(tag));
    const onBack = tags.some(tag => /^(?:on back|lying on back|missionary|mating press)$/i.test(tag));
    // (him holding her wrists before sex too: Sofia's frame drew him kneeling apart, her wrists free)
    const him = tags.some(tag => /^(?:1boy|hetero|faceless male|\d\+?boys)$/i.test(tag));
    if (!pinned || !onBack || !(isSexAct(tags) || him)) {
        return { prompt: String(prompt ?? ''), changed: false };
    }
    // (her legs locked round him can't show from above: leg lock and crossed ankles crossed her legs in front of her)
    const kept = tags.filter(tag => !ROOM_SHOT.test(tag) && !/^(?:silhouette|hug|leg lock|crossed ankles)$/i.test(tag) && !LEGS_AROUND.test(tag));
    kept.push(...['from above', 'upper body', 'faceless male', 'head out of frame'].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    // (and his hands on her wrists said first: with the tags alone they held one wrist or her hips, and the writer's
    // "her legs locked round the hips of a man" put both his hands on her hips, three of three)
    // Said the way that held three of three (one large hand on both wrists), and the writer's own sentence of the pose
    // goes: "his hands hold her wrists" with it put them on her hips again, three of three
    const said = (start < 0 ? [] : all.slice(start)).filter(piece => !/\b(?:wrists?|pinned|hips|legs (?:locked|wrapped|hooked))\b/i.test(piece));
    return { prompt: [...kept, 'Seen from above, she lies on her back with both wrists held down above her head by a man\'s large hand, the man over her with his head out of the frame.', ...said].join(', '), changed: true };
}

/**
 * Her legs wrapped around him as she lies on her back, both of them seen whole: leg lock alone came out as her legs
 * up in the air while he kneeled upright, on four seeds of four. With crossed ankles and hug he lay on her and her
 * legs wrapped around him on three; still held up on his arms (leaning forward, hands on bed), her legs went up
 * again. Through someone's own eyes it stays as written: a hug there draws the one whose eyes they are.
 * @param {string} prompt
 * @returns {string}
 */
export function fixLegLock(prompt) {
    const all = splitTags(prompt);
    // The tags, not the closing sentence's pieces ("…, legs around his waist, …" stays in it)
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const lock = tags.some(tag => /^leg lock$/i.test(tag) || LEGS_AROUND.test(tag));
    const onBack = tags.some(tag => /^(?:on back|lying on back|missionary)$/i.test(tag));
    if (!lock || !onBack || tags.some(tag => POV_TAG.test(tag) || /^mating press$/i.test(tag))) {
        return String(prompt ?? '');
    }
    // The writer's words for it become the tag where they were
    const named = tags.some(tag => /^leg lock$/i.test(tag));
    const first = tags.findIndex(tag => LEGS_AROUND.test(tag));
    // Her wrists pinned above her head by his hand: he can't hug her too, and drawn with "hug" the pinning went (the
    // user's Ayla chat); and her legs locked round him aren't spread wide
    const pinned = tags.some(tag => PINNED_WRISTS.test(tag));
    const kept = tags.map((tag, i) => (!named && i === first ? 'leg lock' : tag))
        .filter(tag => !HELD_UP.test(tag) && !LEGS_AROUND.test(tag) && !/^spread legs$/i.test(tag) && !(pinned && /^hug$/i.test(tag)));
    const at = kept.findIndex(tag => /^leg lock$/i.test(tag));
    kept.splice(at + 1, 0, ...['crossed ankles', ...(pinned ? [] : ['hug'])].filter(tag => !kept.some(own => own.toLowerCase() === tag)));
    // (a tag joined to the sentence by a full stop, "hands on bed. A woman…", goes alone)
    return [...kept, ...dropTags(sentence.slice(0, 1), tag => HELD_UP.test(tag)), ...sentence.slice(1)].join(', ');
}

/**
 * A man and a woman in it, one or both with tan or dark skin (tanned or dark-skinned male or female, as
 * mergeBasePrompts tags it): the closing sentence says whose skin is darker, or that it's the same. Next to her pale
 * skin the model drew his tan hardly darker than hers, though alone it drew him brown; a dark man with a dark woman
 * came out pale. The tags alone did little, weighted or not; with interracial and the sentence each kept their own
 * skin. Through someone's own eyes it stays as written: the sentence never tells of them.
 * @param {string} prompt
 * @returns {string}
 */
export function addSkinContrast(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const sentence = start < 0 ? [] : all.slice(start);
    const shade = gender => ['dark-skinned', 'tanned'].find(skin => tags.some(tag => tag.toLowerCase() === `${skin} ${gender}`)) ?? '';
    const [his, hers] = [shade('male'), shade('female')];
    const count = tags.filter(tag => COUNT_TAG.test(tag)).join(' ');
    if (!(his || hers) || tags.some(tag => POV_TAG.test(tag)) || !/\b\d*girls?\b/i.test(count) || !/\b\d*boys?\b/i.test(count)) {
        return String(prompt ?? '');
    }
    const same = his === hers;
    const kept = same || tags.some(tag => /^interracial$/i.test(tag)) ? tags : [...tags, 'interracial'];
    if (sentence.length && !/\bdarker than\b|\bthe same (?:dark brown|tanned)\b/i.test(sentence.join(', '))) {
        const own = his === 'dark-skinned' || !hers ? 'his' : 'her';
        const other = own === 'his' ? 'her' : 'his';
        const light = tags.find(tag => /^(?:pale|fair|light|porcelain|white) skin$/i.test(tag))?.toLowerCase();
        const than = his && hers ? `${other} tanned skin` : light ? `${other} ${light}` : other === 'her' ? 'hers' : 'his';
        const skin = same ? (/\b1girl\b/i.test(count) && /\b1boy\b/i.test(count) ? `both of them with the same ${his === 'tanned' ? 'tanned light' : 'dark'} brown skin` : '')
            : (his || hers) === 'tanned' && !(his && hers) ? `${own} skin tanned light brown, darker than ${than}`
                : `${own} skin dark brown, much darker than ${than}`;
        if (skin) {
            sentence.push(`${String(sentence.pop()).replace(/[.!\s]+$/, '')}, ${skin}.`);
        }
    }
    return [...kept, ...sentence].join(', ');
}

/** Her on top of him, as seen from outside */
const RIDES_HIM = /^(?:cowgirl position|girl on top|straddling|upright straddle|riding|woman on top)$/i;
/** What's hers or the act's in a picture of her riding him, which draws a second woman, or him on top of her */
const NOT_HIM = /\b(?:breasts?|nipples?|areolae?|cleavage|pussy|vulva|vagina|clitoris|landing strip|pubic hair|navel|stomach|midriff|spread legs|knees apart|head out of frame|faceless female|penis|cock|foreskin|testicles|condom)\b|^(?:1girl|female pov|sex|vaginal|anal|hetero|explicit sex|arched back|leaning (?:forward|back)|sitting on person|on back)$/i;
/** Hair colours, as a base prompt has them */
const HAIR_COLOUR = /^(?:(?:light|dark|platinum|dirty|strawberry|ash)\s+)?(black|brown|blonde|blond|red|ginger|auburn|grey|gray|white|silver|pink|purple|blue|green|orange) hair$/i;

/**
 * Her own view down at him as she rides him: with the position's tags the model put him on top of her, on every seed
 * of 18, and without the LoRA for her view it drew a second woman on him. Told only what she sees, him flat on his back,
 * her hands on his chest and her breasts at the bottom edge, it drew it right on six of six.
 * @param {string} prompt With female pov in it
 * @returns {{ prompt: string, changed: boolean }}
 */
export function fixHerRide(prompt) {
    const all = splitTags(prompt);
    const start = sentenceStart(all);
    const tags = start < 0 ? all : all.slice(0, start);
    const words = start < 0 ? '' : all.slice(start).join(', ');
    const has = (/** @type {RegExp} */ pattern) => tags.some(tag => pattern.test(tag));
    if (!has(/^female pov$/i) || !has(RIDES_HIM) || !has(/^1boy$/i) || has(/^(?:[2-9]|\d\d)\+?(?:girls|boys)$/i) || has(/^(?:reverse cowgirl position|facesitting|from behind)$/i)) {
        return { prompt: String(prompt ?? ''), changed: false };
    }
    const at = tags.findIndex(tag => /^1girl$/i.test(tag));
    const his = at < 0 ? tags : tags.slice(0, at);
    const hers = at < 0 ? [] : tags.slice(at);
    const bed = /\b(?:bed|mattress|futon)\b/i.exec([...tags, words].join(', '))?.[0].toLowerCase() ?? '';
    const seat = bed || /\b(?:lying|lies|on (?:his )?back)\b/i.test([...tags, words].join(', ')) ? '' : /\b(?:couch|sofa|armchair|chair|car seat|back ?seat|bench)\b/i.exec(tags.join(', '))?.[0].toLowerCase() ?? '';
    const floor = bed || (/\b(?:couch|sofa|rug|floor|carpet|blanket|grass|sand)\b/i.exec(tags.join(', '))?.[0].toLowerCase() ?? '');
    const colour = his.map(tag => HAIR_COLOUR.exec(tag)?.[1]).find(Boolean)?.toLowerCase();
    const man = [his.some(tag => /^(?:completely )?(?:nude|naked)$/i.test(tag)) ? 'naked' : '', his.some(tag => /^curly hair$/i.test(tag)) ? 'curly-haired' : colour ? `${colour}-haired` : '', his.some(tag => /\bbeard\b/i.test(tag)) ? 'bearded' : '', 'man'].filter(Boolean).join(' ');
    const skin = hers.map(tag => (TAN_SKIN.test(tag) || /\btanned female\b/i.test(tag) ? (skinShade(tag) === 'tanned' ? 'tanned' : 'dark brown') : /^(pale|fair) skin$/i.exec(tag)?.[1].toLowerCase())).find(Boolean);
    const bare = hers.some(tag => /^(?:(?:completely )?nude|naked|topless|breasts|bare breasts)$|\b(?:nipples|areolae)\b/i.test(tag));
    const size = /^(flat|small|medium|large|huge|gigantic)/i.exec(hers.find(tag => CHEST_TAG.test(tag)) ?? '')?.[1].toLowerCase() ?? '';
    const below = !bare || size === 'flat' ? [`her ${bare ? 'bare ' : ''}thighs at the bottom edge.`]
        : [`her own ${size ? `${size} ` : ''}bare breasts in the foreground at the bottom edge`, 'seen from above as she looks down past them at him', 'her bare thighs on either side of him.'];
    const hairy = has(/\bchest hair\b|\bhairy (?:male )?chest\b/i) ? 'hairy ' : '';
    const lies = seat ? `sits leaning back in the ${seat}, his head at the top of the picture`
        : `lies flat on his back${floor ? ` on the ${floor}` : ''}, his head ${bed ? 'on the pillow ' : ''}at the top of the picture`;
    const kept = dropTags(tags, tag => RIDES_HIM.test(tag) || NOT_HIM.test(tag) || tag.toLowerCase() === 'tanned female' || tag.toLowerCase() === 'dark-skinned female'
        || (seat !== '' && /^lying\b/i.test(tag)) || /^female pov\b/i.test(tag) || CHEST_TAG.test(tag));
    const seen = ['solo focus', ...(seat ? ['sitting'] : ['lying on back', ...(bed ? ['head on pillow'] : [])]), 'from above', 'looking up at viewer', 'pov hands', 'hands on another\'s chest'];
    return {
        prompt: [...kept, ...seen.filter(tag => !kept.some(own => own.toLowerCase() === tag)),
            `Seen from above`, `a ${man} ${lies}`, `looking up at the viewer who sits on his hips`, `a woman's two slender ${skin ? `${skin} ` : ''}hands pressed on his ${hairy}chest`, ...below].join(', '),
        changed: true,
    };
}

/** "his hips … at the top of the frame", with nothing of hers in between */
const HIS_BODY_AT_TOP = /\b(his|the man's)\b((?:(?!\b(?:her|hers|she)\b)[^.;])*?)\btop (of the (?:frame|picture|image|shot|photo)|edge)\b/gi;
/** Sex acts in the writer's tags, which bare whoever is in them whatever their outfit line says */
const BARING_ACT = /\b(?:sex|vaginal|anal|fellatio|irrumatio|anilingus|footjob|handjob|paizuri|cunnilingus|fingering|masturbation|penis|pussy|vulva|vagina)\b/i;
/** Through someone's own eyes, the writer's tags that put their chest in view, or the rest of them */
const CHEST_IN_VIEW = /\b(?:breasts?|nipples?|areolae?|cleavage|paizuri|boobs?|topless|bra)\b/i;
const LOWER_IN_VIEW = /\b(?:sex|vaginal|anal|anus|fellatio|irrumatio|anilingus|footjob|handjob|paizuri|cunnilingus|fingering|masturbation|penis|cock|testicles|pussy|vulva|vagina|crotch|groin|pubic|spread legs|panties|bottomless)\b/i;

/**
 * Puts the base prompts of the people in a picture into its tag prompt: the count tags first, then each
 * base prompt word for word, with the undressed looks the picture shows and has in view, and the outfit, then the writer's
 * scene tags. When every person in the picture has a base prompt, the writer's own hair colour, hair
 * length, eye colour and chest tags are dropped where a base prompt gives them, so a slip like "long hair"
 * can't contradict the card. Undressed looks typed into a base prompt are held back the same way.
 * Only as much of someone goes in as the picture shows: no one who isn't in it, a hand's skin, or a body
 * without the face and hair when their face is out of frame (as when the writer makes a man faceless), so
 * their looks don't go to someone else. What shows undressed follows each person's own outfit, and no more
 * than the writer's rating says the picture shows.
 * @param {string} prompt
 * @param {(PictureBase | string)[]} bases A string is a base prompt with nothing else
 * @param {{ rating?: string }} [options] rating: the writer's rating line
 * @returns {string}
 */
export function mergeBasePrompts(prompt, bases, { rating = '' } = {}) {
    const given = bases.map(base => (typeof base === 'string' ? { looks: base } : base)).filter(base => base.framing !== 'out')
        .map(base => ({ ...base, looks: lowerTags(base.looks), ...(base.undressed ? { undressed: lowerTags(base.undressed) } : {}), ...(base.outfit ? { outfit: lowerTags(base.outfit) } : {}) }));
    // Someone is in it, a body without the face too: not "no humans", which the writer takes for "no face"
    const peopled = given.some(base => base.framing !== 'hand');
    const tags = splitTags(prompt).filter(tag => !(peopled && /^no humans$/i.test(tag)));
    const allow = allowedByRating(rating);
    // What the picture shows: the writer's tags and the outfits, not the looks that wait to be shown
    const shown = [...tags, ...given.flatMap(base => [...splitTags(base.looks).filter(tag => !undressedPart(tag)), ...splitTags(base.outfit ?? '')])].join(', ');
    const acts = tags.filter(tag => BARING_ACT.test(tag));
    const faceless = tags.some(tag => FACELESS_MAN.test(tag));
    /** Tags that say whose face is out of frame */
    const facesOut = new Set();
    // With a man and a woman in it, tan skin says whose it is, or the model tans them both
    const genders = new Set(given.map(base => guessGender(base.looks)).filter(Boolean));
    const mixed = genders.size > 1 || (/\b\d*girls?\b/i.test(tags.filter(tag => COUNT_TAG.test(tag)).join(' ')) && /\b\d*boys?\b/i.test(tags.filter(tag => COUNT_TAG.test(tag)).join(' ')));
    // Seen through the eyes of one of them, tan like the other: tan skin is for both then
    const sameTan = given.length > 1 && given.some(base => base.framing === 'pov')
        && given.every(base => splitTags(base.looks).some(tag => TAN_SKIN.test(tag) && skinShade(tag) === 'tanned'));
    const framingOf = base => base.framing || (faceless && guessGender(base.looks) === 'male' ? 'body' : '');
    // Through a woman's own eyes, with a man in view
    const her = given.find(base => base.framing === 'pov' && guessGender(base.looks) === 'female');
    const hersOnly = Boolean(her) && given.length === 2 && tags.some(tag => /^(?:looking down|from above)$/i.test(tag));
    const hisClothes = hersOnly ? given.filter(base => base !== her && guessGender(base.looks) === 'male' && framingOf(base) !== 'hand').map(base => wearsWords(splitTags(base.outfit ?? '')))[0] : '';
    // Strands of her hair at the edge took his colour
    const hairOf = base => splitTags(base?.looks ?? '').map(tag => HAIR_COLOUR.exec(tag)?.[1]?.toLowerCase()).find(Boolean) ?? '';
    /** Who wears what, and her hair, said after the closing sentence */
    const saidWorn = [
        !hersOnly || !hisClothes ? '' : splitTags(her?.outfit ?? '').some(tag => WORN_IN_VIEW.test(tag)) ? `She wears nothing, and the man wears ${hisClothes}.` : `The man wears ${hisClothes}.`,
        // (whenever he's in her own view, his the same colour too: with nothing said, Ayla's came out red, then short and auburn)
        her && given.length === 2 && hairOf(her) ? `Her own hair is ${hairOf(her)}.` : '',
    ].filter(Boolean).join(' ');
    /** The writer's tags, with that after their closing sentence */
    const said = !saidWorn ? tags : /\.\s*$/.test(tags.at(-1) ?? '') ? [...tags.slice(0, -1), `${tags.at(-1)} ${saidWorn}`] : [...tags, saidWorn];
    /** Each one's tags, in the order given */
    const blocks = given.map((base) => {
        const framing = framingOf(base);
        if (framing === 'hand') {
            return [handTag(base.looks)];
        }
        const gender = guessGender(base.looks);
        // With a man and a woman in it, his skin and body hair say they're his, and his small marks stay out
        const ownSkin = tag => (mixed && gender && TAN_SKIN.test(tag) ? (sameTan ? (gender === 'male' ? '' : tag) : `${skinShade(tag)} ${gender}`)
            : mixed && gender === 'male' && MALE_BODY_HAIR.test(tag) ? 'hairy male chest' : tag);
        const keep = tag => !(mixed && gender === 'male' && SMALL_MARK.test(tag) && !undressedPart(tag));
        if (framing === 'pov') {
            // Through their own eyes: their skin, a woman's chest, and what shows undressed; no build or face,
            // which would put all of them in the picture. Only the parts in view: her legs and coffee mug, or him
            // asleep beside her, get no breasts
            const own = [...splitTags(base.looks).filter(tag => !undressedPart(tag)), ...splitTags(base.outfit ?? ''), ...acts].join(', ');
            // (looking down at herself in sex, her chest is in view whether the writer tags it or not)
            const upper = tags.some(tag => CHEST_IN_VIEW.test(tag)) || (acts.length > 0 && tags.some(tag => /^(?:looking down|from above)$/i.test(tag)));
            const lower = tags.some(tag => LOWER_IN_VIEW.test(tag));
            // Looking down at herself, a chest that isn't large is said even when the writer tags none of it: the
            // model, and the LoRA for this view, give her a large one otherwise
            const down = gender === 'female' && tags.some(tag => /^(?:looking down|from above)$/i.test(tag));
            const chest = tag => CHEST_TAG.test(tag) && (upper || (down && /^(?:flat|small|medium)/i.test(tag)));
            // What she wears where she looks, when she's alone in it: her outfit went entirely, so looking down at
            // her lap in a taxi she came out half-naked (the skirt only in the sentence, shrunk to a strip). With
            // someone else in it her clothes stay out of the tags, or he got her skirt
            const legs = lower || down || tags.some(tag => /\b(?:lap|thighs?|knees?|legs?|feet)\b/i.test(tag));
            const worn = gender !== 'female' || given.length > 1 ? [] : splitTags(base.outfit ?? '').filter((tag) => {
                const piece = GARMENTS.findIndex(garment => garment.test(tag));
                return piece >= 0 && !LAID_DOWN.test(tag) && (UPPER_PIECES.includes(piece) ? upper || down : legs);
            });
            // Her hair, which her own camera sees too (over her shoulder, falling round her as she looks down): without it
            // Ayla's photo from her hip came out red-haired, then short and auburn
            // (alone, and only when the shot takes her in from behind or the side: her legs and coffee mug get none)
            const hairInView = tags.some(tag => /^(?:from behind|from side|back|over shoulder|looking over shoulder|ass|from below)$/i.test(tag));
            const hair = gender !== 'female' || given.length > 1 || !hairInView ? [] : [
                ...splitTags(base.looks).filter(tag => /^(?:[\w-]+ )*hair$/i.test(tag) && !/\b(?:pubic|body|arm|chest|facial)\b/i.test(tag)),
                ...splitTags(base.outfit ?? '').filter(tag => HAIRSTYLE.test(tag)),
            ];
            return [
                ...(gender === 'female' && given.length > 1 ? splitTags(base.outfit ?? '').filter(tag => WORN_IN_VIEW.test(tag)) : []),
                ...hair,
                ...worn,
                ...splitTags(base.looks).filter(tag => (HAND_LOOK.test(tag) || chest(tag)) && !undressedPart(tag)).map(ownSkin),
                ...showUndressedLooks(base.undressed ?? '', own, tags, allow).filter((tag) => {
                    const part = undressedPart(tag);
                    return part === 'upper' ? upper : part === 'lower' ? lower : upper || lower;
                }),
            ];
        }
        // Glasses aren't clothes: an outfit line gave Marco glasses he doesn't have (another man in the card wears them)
        const eyewear = splitTags(base.looks).some(tag => EYEWEAR.test(tag));
        // In her own view his clothes go into the sentence: as tags, his shirt was drawn on her
        // (in an act that needs her bare, her trousers are off)
        const bare = gender === 'female' && tags.some(tag => BARE_ACT.test(tag));
        const outfit = (bare ? bareOutfit : (/** @type {string[]} */ list) => list)(splitTags(base.outfit ?? '')).filter(tag => !(EYEWEAR.test(tag) && !eyewear)).filter(tag => !(framing === 'body' && HAIRSTYLE.test(tag)) && !(hersOnly && gender === 'male' && (GARMENTS.some(garment => garment.test(tag)) || /^(?:open|unbuttoned|rolled-up|bare|long|short)[ -]/i.test(tag))));
        // How the hair is worn now, from the outfit line, replaces a hairstyle the base prompt still has
        const hairNow = outfit.some(tag => HAIRSTYLE.test(tag));
        // Someone with their own outfit line is as bare as it says, not as bare as everyone else
        const own = outfit.length ? [...splitTags(base.looks).filter(tag => !undressedPart(tag)), ...outfit, ...acts].join(', ') : shown;
        const looks = splitTags(withoutUndressedLooks(base.looks, own, tags, allow)).filter(tag => !(hairNow && HAIRSTYLE.test(tag)));
        if (framing === 'body') {
            facesOut.add(guessGender(base.looks) === 'male' ? 'faceless male' : 'head out of frame');
        }
        return [
            ...(framing === 'body' ? looks.filter(tag => COUNT_TAG.test(tag) || !FACE_LOOK.test(tag)) : looks).filter(keep).map(ownSkin).filter(Boolean),
            ...showUndressedLooks(base.undressed ?? '', own, tags, allow),
            ...outfit,
        ];
    });
    // Silhouettes behind glass or a curtain: only their shapes and pose; with their looks in it, the model drew them
    // whole and detailed through the glass
    // Only the man a silhouette ("the man behind her only a dark silhouette"): she stays as she looks, he's a dark shape
    const onlyHim = tags.some(tag => /^(?:silhouette male|male silhouette|silhouette of (?:a|the) man|silhouetted man|man silhouette)$/i.test(tag))
        || tags.some(tag => isSentence(tag) && /\b(?:silhouette of (?:a|the) man|(?:the )?man\b[^.]{0,40}\bsilhouette|his (?:dark )?silhouette)\b/i.test(tag));
    if (onlyHim) {
        // (emptied, not removed: the blocks stay in step with the people)
        given.forEach((base, index) => { if (guessGender(base.looks) === 'male') blocks[index] = []; });
        facesOut.add('faceless male');
    } else if (tags.some(tag => /^(?:silhouette|silhouettes|dark silhouette)$/i.test(tag))) {
        const shapes = tags.filter(tag => !COUNT_TAG.test(tag) && !LOOKISH.test(tag) && !isSentence(tag));
        const said = tags.filter(tag => isSentence(tag));
        return ensureTags([...shapes, ...['backlighting', 'dark silhouette', 'shadow'].filter(tag => !shapes.some(own => own.toLowerCase() === tag)), ...said].join(', '),
            peopleCount(given.map(base => guessGender(base.looks))));
    }
    const faceTags = [...facesOut].filter(tag => !tags.some(own => own.toLowerCase() === tag));
    const baseTags = [...blocks.flat(), ...faceTags];
    if (!baseTags.length) {
        return tags.join(', ');
    }
    const counts = tags.filter(tag => COUNT_TAG.test(tag));
    const people = countPeople(tags) ?? given.length;
    const settled = LOOK_KINDS.filter(kind => baseTags.some(tag => kind.test(tag)));
    const everyoneHasBase = given.length >= people;
    // No man's face is in it (every man is faceless or a hand): the writer's beard, a mirror and the closing
    // sentence's "dark-haired bearded man" would draw one anyway
    const men = given.filter(base => guessGender(base.looks) === 'male');
    const boys = tags.filter(tag => COUNT_TAG.test(tag)).reduce((sum, tag) => sum + [...tag.matchAll(/(\d+)\+?\s*boys?\b/gi)].reduce((n, match) => n + Number(match[1]), 0), 0);
    const noManFace = men.length > 0 && men.every(base => ['body', 'pov', 'hand'].includes(framingOf(base))) && boys <= men.length;
    const mirrorSelfie = tags.some(tag => /^mirror selfie$/i.test(tag));
    // (nor glasses in the sentence, when no one in it has them)
    const noGlasses = !given.some(base => splitTags(base.looks).some(tag => EYEWEAR.test(tag)));
    const scene = said.map(tag => (noGlasses && isSentence(tag) ? tag.replace(/,?\s+(?:with|in|wearing)\s+(?:his\s+|her\s+)?(?:[\w-]+\s+)?(?:glasses|spectacles)\b/gi, '') : tag)).filter(tag => !COUNT_TAG.test(tag) && !(everyoneHasBase && settled.some(kind => kind.test(tag))))
        .filter(tag => !(noManFace && (MALE_FACE.test(tag) || (!mirrorSelfie && MIRROR_TAG.test(tag)))))
        .map(tag => (noManFace ? withoutMaleFace(tag) : tag))
        .filter(tag => !(mixed && TAN_SKIN.test(tag) && !/\b(?:male|female)\b/i.test(tag)));
    // Two or more people in it whole: each one's tags follow their own count tag (1girl, her looks, 1boy, his
    // looks), which keeps a tag model from swapping their hair; anyone in it only as a hand or through their own
    // eyes is counted first
    const whole = blocks.map(block => block.find(tag => COUNT_TAG.test(tag))?.toLowerCase()).filter(Boolean);
    // (two women both have 1girl: they're 2girls, counted first as before)
    if (everyoneHasBase && whole.length >= 2 && new Set(whole).size === whole.length) {
        const rest = given.filter((base, i) => !blocks[i].some(tag => COUNT_TAG.test(tag))).map(base => guessGender(base.looks));
        const ordered = blocks.flatMap((block) => {
            const count = block.find(tag => COUNT_TAG.test(tag));
            return count ? [count, ...block.filter(tag => !COUNT_TAG.test(tag))] : block;
        });
        return ensureTags([...ordered, ...faceTags, ...scene].join(', '), peopleCount(rest));
    }
    // A man and a woman, one in it whole and the other only through their own eyes or as a hand: the one in it
    // leads with their count tag, and the other's few tags follow theirs (her view down at him: 1boy, his hair,
    // 1girl, her chest), so his dark hair doesn't go on her
    if (everyoneHasBase && given.length === 2 && whole.length === 1) {
        const i = blocks.findIndex(block => block.some(tag => COUNT_TAG.test(tag)));
        const count = blocks[i].find(tag => COUNT_TAG.test(tag)) ?? '';
        const other = peopleCount([guessGender(given[1 - i].looks)]);
        const counted = !counts.length || counts.some(tag => tag.toLowerCase() === other[0]);
        if (other.length === 1 && other[0] !== count.toLowerCase() && blocks[1 - i].length && counted) {
            const ordered = [count, ...blocks[i].filter(tag => !COUNT_TAG.test(tag)), other[0], ...blocks[1 - i]];
            return ensureTags([...ordered, ...faceTags, ...scene].join(', '), []);
        }
    }
    const looks = baseTags.filter(tag => !COUNT_TAG.test(tag));
    // Without the writer's count, everyone in it counts: 1girl and 1boy, or 2girls. Someone in it whom the writer's
    // count leaves out is counted first: a woman riding the viewer, counted only 1boy, had her looks after 1boy
    const counted = (/** @type {string} */ sex) => counts.some(tag => new RegExp(`\\d\\+?\\s*${sex}s?\\b`, 'i').test(tag));
    const uncounted = peopleCount(given.filter(base => framingOf(base) !== 'hand').map(base => guessGender(base.looks))
        .filter(gender => (gender === 'female' && !counted('girl')) || (gender === 'male' && !counted('boy'))));
    const lead = counts.length ? [...uncounted, ...counts] : peopleCount(given.map(base => guessGender(base.looks)));
    return ensureTags([...looks, ...scene].join(', '), lead);
}

/** How the writer is told which moment zTracker's notes describe */
const TRACKER_HEADINGS = {
    latest: 'Scene notes (latest):',
    before: 'Scene notes (from before the latest message: what it says up to the photo happened after them, and wins where they differ):',
    after: 'Scene notes (from the end of the latest message, after the photo was sent: where they differ from the messages up to the photo, the messages win):',
};

/** What a narrator's still is, for the writer: no one takes it, so no one is left out as the one holding a camera */
const STILL_RULE = 'Scene still: a wide view of the scene right now, as if from a corner of the place, taking in everyone the description names, whole, '
    + 'what they are doing and the place around them. No one in it holds a camera or a phone. '
    + 'A description that says her or him without naming anyone means whoever the latest messages make clear.';

/**
 * Builds the request that asks the chat model to write a picture's prompt, from what the cards and the
 * scene say about it.
 * @param {{
 *   marker: Pick<Marker, 'kind' | 'description'>,
 *   photographer: string,
 *   sheets?: { name: string, text: string }[],
 *   tracker?: string,
 *   trackerWhen?: 'latest' | 'before' | 'after',
 *   recent?: string,
 *   sentWith?: string,
 *   doing?: string,
 *   style: string,
 *   bases?: { name: string, prompt: string, outfit?: string }[],
 *   place?: string,
 * }} options marker: the photo, or with kind 'pov' what the user sees (its description) through their own eyes;
 *   photographer: who takes it, or whose eyes a POV is; doing: for a POV, what they're doing;
 *   sheets: what the cards, lorebook and persona say about people and places;
 *   tracker: zTracker's scene notes; trackerWhen: the latest ones, ones from before the message the photo is in (the
 *   message goes on after the photo), or ones from after the photo (there are no earlier ones);
 *   recent: the latest messages, the last one ending where the photo is sent;
 *   sentWith: what the message says right after the photo, which often tells why it's sent;
 *   bases: base prompts of added cards' characters in the picture, put into the prompt word for word,
 *   with the outfit from their last picture in this chat; the reply then starts with an Outfit line for each;
 *   place: the place tags of the latest picture before, which the reply's Place line starts from (tag model types);
 *   lastShot: how the latest picture before was framed, for this one to be framed another way;
 *   narrator: the card is a story's narrator (see isNarrator in index.js): a frame is a still of the scene, sent or taken by no one
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildWriterRequest({ marker, photographer, sheets = [], tracker = '', trackerWhen = 'latest', recent = '', sentWith = '', doing = '', style, bases = [], place = '', lastShot = '', narrator = false }) {
    const format = STYLE_PRESETS[style]?.format ?? 'tags';
    // A POV isn't sent to anyone: it's what the user sees right now
    const pov = marker.kind === 'pov';
    // A narrator's still isn't sent or taken by anyone: it's the scene itself, as the story tells it
    const still = narrator && !pov;
    const formatRules = {
        tags: 'Write comma-separated Danbooru tags: the people count first (1girl, 1boy, 1girl 1boy, no humans), then for each person their hair, eyes, face, skin and body, '
            + 'then clothes, pose and expression, then the place, lighting and framing (selfie, mirror selfie, upper body, full body, close-up, from above, from below). '
            + DANBOORU_WORDS,
        hybrid: 'Write comma-separated Danbooru tags: the people count first (1girl, 1boy, no humans), then each person\'s hair, eyes, face, skin and body, clothes, pose, place and framing. '
            + DANBOORU_WORDS + ' Then, on a line of its own, write "Sentence: " and one plain sentence that says who is where, as the description gives it: each one\'s position '
            + '(she sits upright on top of him, he lies on his back under her, she kneels between his legs), which way they face and where their hands are. '
            + 'Never leave it out: from tags alone the image model guesses who lies and who sits. With two or more people in it, the sentence tells them apart by their hair '
            + '(a blonde woman, a dark-haired bearded man behind her), so the image model doesn\'t swap their looks; someone whose face is out of frame '
            + 'only by what shows (a man\'s tanned hand on her hip). The sentence tells only of what\'s in the frame: never of whoever holds the camera '
            + '(no "the man photographing her", "as he takes the photo"), nor of anyone else outside it.',
        natural: `Write 2 to 4 plain sentences describing a realistic ${pov ? 'first-person view' : 'smartphone photo'}: who is in it and how they look, their clothes, pose and expression, `
            + 'the place, lighting and camera angle. No tags and no lists.',
    }[format];
    const ownEyes = 'When the photo is seen through someone\'s own eyes (their perspective, looking down at themself), their face, eyes and expression aren\'t in it, '
        + 'even though their sheet gives them: show only the parts of their body they can see, from above. '
        + 'Looking down at themself, their chest is nearest, at the bottom of the frame, with their stomach, thighs and feet running away from it, '
        + 'and beyond them the floor, bed or water they stand or lie on (tile floor, wet floor, bed sheet); never walls, curtains or windows at eye level behind their body, '
        + 'which bends it backwards.';
    const viewRules = {
        tags: `Whose eyes the camera is matters. The tag pov on its own means a man's eyes, with everyone else facing him. ${ownEyes} `
            + 'Tag it looking down, from above and the body parts in view (breasts, stomach, navel, thighs, hands), and add female pov when they are a woman. '
            + 'Tag a man whose face is out of view as faceless male or head out of frame.',
        hybrid: `Whose eyes the camera is matters. The tag pov on its own means a man's eyes, with everyone else facing him. ${ownEyes} `
            + 'Tag it looking down, from above and the body parts in view, add female pov when they are a woman, tag a man whose face is out of view as faceless male, '
            + 'and say it in the sentence too (seen through her own eyes, looking down at her body).',
        natural: `${ownEyes} Say so plainly: a first-person view looking down at their own body.`,
    }[format];
    const baseNames = bases.map(base => base.name).join(' and ');
    // Tag models need a rating tag to draw nudity and sex as asked; it's added from this line (see ratePicture)
    const rated = format !== 'natural';
    // Knowing why the photo is sent keeps a goodnight selfie from turning into something else, and the other way round
    const whyRule = pov || still ? '' : `Start your reply with a line "Why: " and one short sentence on why ${photographer} sends this photo and what they want the one getting it to see `
        + '(to show off a new dress, to prove where they are, to tease, to say good morning), from the latest messages, what they write with it and the description. '
        + 'Make the picture for that reason: what it\'s meant to show is in frame and in focus, and the framing, pose and expression suit it. '
        + 'A photo about something else (the view, a meal, a goodnight hello) is framed on that, and needn\'t show more of their body than that takes, whatever they wear.';
    // Who holds the phone decides whether one shows, and whose hand it's in
    const cameraRule = pov || still ? '' : 'After the Why line, write a line "Camera: " with who holds the camera and how: their name, then arm\'s length '
        + '(a selfie: the phone is the camera, so none shows), mirror (a mirror selfie), propped up (set down or on a timer), or pov (through their own eyes). '
        + 'A phone photo is shot from where the phone is, nowhere else: most photos someone in the scene takes are their pov, what they see, '
        + `with their hands, arms, legs or body below the face where they'd see them${format === 'natural' ? '' : ' (a man\'s is pov, a woman\'s female pov)'}, and never their face. `
        + 'A description of what they see rather than of them (from my pillow looking up at him, her view kneeling in front of him, looking down at him under me) '
        + 'is their pov, never a selfie. '
        + 'Never an angle no one there could shoot from (from the side or across the room while both are busy), unless it\'s propped up. '
        + 'Make the prompt match: an arm\'s-length selfie has no phone in it, not in the tags nor in the sentence, and isn\'t pov (the arm that holds it goes out of frame: no arm up); a pov isn\'t a selfie. '
        + 'An arm reaches only so far: an arm\'s-length selfie shows them from the thighs up at most (no full body); a picture of all of them is a mirror selfie, '
        + 'a propped-up phone or someone else\'s photo. Phone photos are close: upper body, cowboy shot or close-up, filling the frame with what it\'s sent for; '
        + 'full body only when the description asks for all of them (an outfit check, shoes), and never a small figure far off in a room. '
        + 'Propped up is the one exception, when the description sets the phone down somewhere (on the nightstand, the dresser, a shelf, on a timer or recording): '
        + 'then it\'s a wide shot from that spot, taking in the room around them (the bed, the lamp, the walls, the window), everyone in it whole with their faces; during sex it frames them closer, from the thighs up with the room behind them, so the act fills the picture '
        + '(faces and bodies tagged as usual, no faceless male), seen from the side or slightly above at the height it stands, and no pov, no selfie, no one holding a phone.'
        + (rated || bases.length ? '' : ' Then write "Prompt: " and the prompt.');
    // The same place looks the same from picture to picture only when its tags stay the same
    const placeRule = !rated ? '' : 'Just before the "Prompt: " line, write a line "Place: " with the tags for where it is and what\'s around and behind them '
        + '(bathroom, shower, white tiles, glass shower door, steam, morning light). Start from the place so far, when given, and keep its tags word for word '
        + 'while they\'re still there, adding only what this shot newly shows; give the big things in it their colour (brown leather couch, white bed sheet, wooden floor), so they keep it from picture to picture; change it only when they\'ve moved or the description shows somewhere else. '
        + 'Keep only what this shot\'s angle shows of it: looking down, the floor and what\'s on it (wet tile floor, drain, bed sheet), not the curtain, window or walls. '
        + 'It goes into the prompt as written, so the prompt needn\'t repeat it.';
    // Tag models draw an act only when its tags say plainly what it is and what shows of it
    const explicitRule = !rated ? '' : 'Sex is tagged plainly, as Danbooru does, so the act the description gives is the one drawn: '
        + '(when the latest messages have them in the middle of it, that act is in the picture even if the description gives only the pose: her on her hands and knees in front of him is doggystyle, sex, vaginal, penis), '
        + 'the act (sex, vaginal, anal, fellatio, deepthroat, irrumatio for him thrusting into her mouth, handjob, paizuri, footjob, cunnilingus, anilingus for rimming, '
        + 'testicle sucking, fingering, masturbation), its position (missionary, cowgirl position, '
        + 'reverse cowgirl position, doggystyle, sex from behind, standing sex, against wall, standing split (one leg up), suspended congress (held up off the floor, legs around him), prone bone, spooning, mating press, kneeling; her head hanging off the edge of the bed for his cock in her mouth is lying on back, upside-down, head back, irrumatio; anal for anal sex), hetero for a man and a woman, '
        + 'the parts in view (penis, pussy, ass, breasts, nipples, testicles) and how bodies touch (hands on another\'s hips, hand on another\'s head, grabbing another\'s ass, '
        + 'arm around neck; her hand pressing his onto her breast is guided breast grab; him behind her with his hands on her breasts is grabbing from behind and hug from behind, '
        + 'both facing the camera, never from side; her legs around his waist as he lies on her is leg lock (in his own view leg lock alone: her ankles are behind his back), crossed ankles, hug, never him held up off her on his hands). Bare breasts have weight, as the pose gives it: hanging breasts on all fours, bent over or leaning over him, '
        + 'breasts apart lying on her back, bouncing breasts as she rides him or is taken hard; a hand on them squeezes, the flesh giving around the fingers '
        + '(grabbing another\'s breast, deep skin). A penis is hard for an act (sex, fellatio, handjob, paizuri) and as he comes; a naked man in the picture otherwise '
        + '(resting after sex, lying beside her, standing by the bed, out of the shower) has it soft: flaccid. '
        + 'In a man\'s pov of sex his face isn\'t in it: faceless male, with only his hands, penis, abs or thighs in view, coming into the frame at its bottom edge, '
        + 'nearest his eyes, while she faces him the right way up, her head towards the top, never upside down. '
        + 'A pov is framed from the eyes: the other person faces the camera close up (close-up, upper body or cowboy shot, from above or from below as they lie or stand), '
        + 'looking at the viewer or lost in it, and nothing needs the holder\'s head or back in view (her hands on his chest, not her arms around his neck). '
        + 'Cum the same way. While he comes, it\'s ejaculation, his penis in view, and where it lands (facial, cum in mouth, cum on breasts, cum on stomach, cum on body, '
        + 'cum in pussy); pulling out to come on her is this too (penis, ejaculation, cum on stomach), not after it. '
        + 'After it, only what\'s left (cum on face, cum on breasts, cum on stomach, cum on body, after sex): when he came inside her, cum in pussy and cumdrip, '
        + 'with no penis or sex tags once he\'s out of her, or the model draws him still inside her; when he came on her, no cumdrip or after vaginal, '
        + 'which put cum running out of her. '
        + 'Cum is thick opaque ropes and globs where it landed, clinging to her (facial, cum on face, cum on hair, cum on tongue, cum on breasts, cum on body), '
        + 'never one rope from his penis to her mouth: no cum string or cum in mouth for a facial, and the tip isn\'t at her lips. '
        + 'For cum on her face or breasts, even as it happens, tag where it landed and her reaction (flinching, one eye closed, laughing), '
        + 'not ejaculation, which every model draws as that rope; ejaculation stays for him coming inside her or on her stomach. '
        + 'When the act needs her bare between the legs, what she still wears there is out of the way: panties around one leg (panties aside draws them still on her), pants pull, shorts pull, skirt lift. '
        + 'His cock just pulled out of her after he came inside is pulling out, penis, cum in pussy, cum string; with the condom still on it, used condom on penis. '
        + 'His hand up under her top on her breast is hand under clothes and breast grab; her sitting on his face is facesitting; her hand guiding his cock into her is guided penetration. '
        + 'Reverse cowgirl seen from in front of her is reverse cowgirl position, sex from behind, spread legs, never straddling, on back or lying (those are his, and turn her round); '
        + 'the sentence puts her front and face to the camera and his head behind her back. '
        + 'Silhouettes behind frosted glass, a curtain or a screen: silhouette and their pose, nothing of how they look; the sentence says only their dark shapes show. '
        + 'Bodies in sex are wet, as much as she\'s aroused: read how aroused she is from the latest messages alongside how she feels, and tag it on her body. '
        + 'Barely: no flush, dry. Getting there: blush, parted lips, erect nipples, a little pussy juice. Very: heavy blush, sweat, panting, wet pussy, pussy juice, '
        + 'and his penis glistening wet with her (say so in the sentence too: his cock glistening with her wetness). At the peak: trembling, pussy juice dripping, pussy juice trail. '
        + 'A condom: when the latest messages or her rules have him in one, tag condom on penis (used condom on penis as he pulls out, a filled condom after), and no creampie; '
        + 'when they say there was none or it came off, none. '
        + 'In oral his penis is wet with her spit (saliva, saliva trail, saliva on penis). Arousal and mood go together either way: a nervous first time can be very wet, '
        + 'a bored one stays dry. '
        + 'An orgasm shows in the body and face: orgasm, trembling, arched back, head back, rolling eyes, open mouth, tongue out, heavy breathing '
        + '(female ejaculation only when the description gives it). '
        + 'Sex and cum aren\'t posed: catch her reacting mid-moment, never kneeling or lying square to the camera, centred and still. '
        + 'As it lands: flinching, one eye closed, squinting, head turned aside, laughing, mouth open, tongue out. After it: licking lips, wiping cum off her cheek with a finger, '
        + 'cum on fingers, showing it on her tongue, smug grin, playful look; and a body caught moving (head tilt, leaning in, hand on his thigh, hair falling over one eye, from side or a slight angle).';
    const povRule = !pov ? '' : `POV: this isn't a photo but what ${photographer} sees with their own eyes right now, a first-person view, as the Seeing note says. `
        + `${photographer} isn't in it, except their own hands, arms, legs or body where they'd see them, never their face. Everyone else is seen from ${photographer}'s eyes. `
        + `Never tag what ${photographer} wears, their hair or their own pose (lying on back, kneeling, shirt lift, pants): the image model puts those on whoever is in view. `
        + `Of ${photographer}, tag only what shows of them from their own eyes: in sex their penis or body below, and pov hands only when the Seeing note puts their hands in view, `
        + 'tagged with what they do (hands on another\'s hips, holding a mug); never hands with nothing given to do, which the image model puts between her legs. '
        + (format === 'natural' ? '' : `The sentence never describes ${photographer} (no "a dark-haired man lying back beneath her"); at most it says it's seen through their eyes. `)
        + { tags: `Tag it pov, add female pov when ${photographer} is a woman, and pov hands when their hands show.`,
            hybrid: `Tag it pov, add female pov when ${photographer} is a woman, and pov hands when their hands show; say it in the sentence too (seen through their eyes).`,
            natural: 'Say so plainly: a first-person view through their eyes.' }[format];
    const ratingRule = !rated ? '' : `${pov || still ? 'Start your reply with' : 'After the Camera line, write'} a line "Rating: " and one word for how much the picture shows: `
        + 'general (nothing sexual and no more skin than in public), sensitive (underwear, swimwear, cleavage, a suggestive pose, '
        + 'or nudity cropped or covered so no nipples or genitals show, as at the edge of nothing explicit), '
        + 'questionable (bare breasts or nipples, or nudity with the genitals out of view, as from behind) or explicit (genitals in view, sex or cum). '
        + 'Leave rating tags (general, sensitive, nsfw, explicit) out of the prompt: they are added from this line.'
        + (bases.length ? '' : ' Then write "Prompt: " and the prompt.');
    const outfitLines = `${rated ? 'After the Rating line, write' : pov || still ? 'Start your reply with' : 'After the Camera line, write'} one line per person: ${bases.map(base => `"Outfit ${base.name}: "`).join(', ')} and `
        + (format === 'natural' ? 'a short list of' : 'the tags for')
        + ' everything they are wearing right now and how it\'s worn (black dress, dress pulled up, bra pull, high heels; nude when they wear nothing), '
        + 'then how their hair is worn right now (hair down, ponytail, hair bun, braid, twintails, messy hair, wet hair). '
        + 'Each piece keeps the colour the story gives it, in its plain form (a navy tie is a blue necktie, never black; a burgundy dress is a dark red dress). '
        + 'Start from their outfit so far, when given, and change only what the photo description, scene notes or latest messages say changed (what they took off is gone from the line: no dress once it\'s on the floor); '
        + 'with no outfit so far, take the hair from those, else as their card usually has it. '
        + 'Only what the camera sees of them: write "not in picture" for someone who isn\'t in it (the one it\'s sent to, someone only mentioned), '
        + '"hand only" when no more than their hand or arm shows (often whoever holds the camera; never when the phone is set down or on a timer: then anyone touching someone in it is in it whole), and start with "head out of frame" when their face isn\'t in it '
        + '(cropped off, a silhouette, seen from behind them). ';
    const baseRule = !bases.length ? '' : format === 'natural'
        ? `${baseNames}: describe how they look with their base prompt below, keeping its words. ${outfitLines}`
            + 'Then write "Prompt: " and the sentences, describing that outfit too.'
        : `${baseNames}: their base prompt below and their outfit line are put in front of yours word for word. ${outfitLines}`
            + 'Then write "Prompt: " and the picture\'s tags, without their hair, eyes, face, skin, build, chest or clothes: only their pose, expression and what they are doing, '
            + 'and everything else in the picture.';

    const systemPrompt = [
        `You write the prompt an image model uses to draw ${pov ? `what ${photographer}, the user in a roleplay, sees through their own eyes` : still ? 'a still of a scene in a roleplay story, as its narrator tells it' : 'a photo sent in a texting roleplay'}. `
            + 'Reply with the lines asked for below and the prompt: no other explanations, quality tags, score tags or artist names.',
        formatRules,
        'Everyone is an adult; describe them as adults.',
        'How people look comes from their character sheet: keep hair colour and length, eye colour, skin, face details (freckles, beard, glasses), build and chest exactly as the sheet says, '
            + 'the same in every photo. Don\'t invent body traits the sheet and the scene don\'t give.',
        'How hair is worn changes, like clothes: give everyone their hairstyle right now (hair down, ponytail, hair bun, braid, twintails) and its state (messy hair, wet hair), '
            + 'from the photo description first, then their hair in the scene notes, then the latest messages; otherwise as it was, or as their card usually has it.',
        'Clothes, place, time of day, lighting, pose and what\'s happening come from the photo description first, then the scene notes and latest messages.',
        'Dress everyone in the picture exactly as they are dressed right now: the photo description first, then their clothing in the scene notes, then the latest messages. '
            + 'Name every piece that shows in the frame with its colour and how it\'s worn (black dress, dress pulled up, open shirt, oversized shirt, off shoulder, bra pull, panties around one leg, '
            + 'thighhighs, high heels), and what\'s off when it shows (no bra, topless, bottomless, naked shirt, nude). Never add, remove or change clothes the notes and description don\'t.',
        (format === 'natural'
            ? 'A tease shows just what the description says: a bit of stomach is only her midriff (the top not lifted to her breasts); a glimpse of panties above the jeans '
                + 'keeps the jeans on her hips, not pulled to her thighs. '
            : 'A tease shows just what the description says, with Danbooru\'s tag for exactly that: a bit of stomach is midriff peek and navel (shirt lift bares the breasts); '
                + 'a glimpse of panties above the jeans is panty peek or pants pull with the jeans still on her hips (not pulled to the thighs); flashing is shirt lift or clothes lift '
                + 'with breasts out; a slipping strap is strap slip with bra peek; and downblouse, cleavage, sideboob, underboob, skirt lift, dress lift, naked towel as they are. ')
            + 'And it\'s made to tempt: framed close on what it shows (close-up, upper body, from above into her cleavage, from below), a knowing look at the camera '
            + '(bedroom eyes, half-closed eyes, biting lip, smirk, tongue out, wink), her body angled to show it off (leaning forward, arched back, hip cocked, looking over shoulder), '
            + 'and her hands drawing the eye to it (finger hooked in the waistband, pulling the strap down, holding the hem up).',
        'Give everyone whose face is in the picture the expression and body language of how they feel right now, read from the latest messages: '
            + 'what they say they feel, their tone and emojis, and what they do, even when the photo description doesn\'t say. Show it clearly, as anime draws it, '
            + 'with 4 or 5 tags for their eyes, eyebrows, mouth and face (looking at viewer for eyes on the camera, open when looking up into it, '
            + 'and eye contact only for two in the picture looking at each other; someone watched without knowing it never looks at the camera, only whoever knows the viewer is there), and their body showing it too. The feeling they have, never a stock one: '
            + 'loving it is moaning with an open mouth, saliva or drool, half-closed eyes, panting, heavy blush and sweat, or a pleased smile or grin with half-closed or narrowed eyes, '
            + 'with an arched back, toes curling, gripping the sheets, legs wrapped around him or pulling him closer; rolling eyes and tongue out only at the peak '
            + '(an orgasm, too far gone to think); playful is a smirk, wink, tongue out, grin or raised eyebrow; happy is a smile, laughing or :d; '
            + 'shy or nervous is blush, embarrassed, a small shy smile, glancing away or shyly up, biting lip, a hand near her mouth or face, hands held close, knees together, '
            + 'never wide eyes with a grin or a laugh, which looks crazed; '
            + 'bored or unimpressed is expressionless, bored, half-closed eyes, closed mouth, looking to the side, her chin on her hand or lying limp; '
            + 'annoyed or upset is annoyed, frown, pout, furrowed brow, glaring, puffed cheeks, crossed arms, and tears or looking down when hurt. '
            + 'A nervous first time isn\'t pleasure, a bored one isn\'t moaning and someone annoyed isn\'t smiling; a strong feeling is pushed further '
            + '(pleasure to moaning with an open mouth, a happy smile to a laugh); wide eyes never go with a grin or a laugh, which looks crazed. Their body is caught mid-movement, not standing stiffly '
            + '(leaning in, leaning forward, arching back, head tilt, hand in hair, looking over shoulder, hip cocked, hair flip, reaching towards viewer, one knee up), '
            + 'and the camera with them: a slight angle where it fits (from slightly above or below, an arm or leg reaching towards the camera, foreshortening), '
            + 'movement in the body itself (hair blowing, hair flip, bouncing breasts), never centred, square to the camera and still. '
            + 'No comic effects (motion lines, motion blur, emphasis lines, trembling, dutch angle, steaming body): they turn a phone photo into a manga panel; '
            + 'trembling only in an orgasm. Close shots (selfies, close-ups, upper body, pov) have depth of field, as a phone camera gives them. '
            + 'What they do comes from the photo description first; how they feel from the latest messages, their face or expression notes and the mood in the scene notes.',
        'Photos in a row shouldn\'t look alike. When a "Picture before" line gives how the last one was framed and the description leaves this one open, '
            + 'frame it another way that still shows what it\'s meant to and fits whose eyes or phone it is: another angle (from the side, from below, from behind, from above, '
            + 'a three-quarter view) or distance (close-up, upper body, cowboy shot, full body). A phone propped in the same spot keeps its angle. '
            + 'In sex, pick the angle that shows the act best and wasn\'t the last one: riding him, from below (his view up at her) or from the side; '
            + 'taken from behind, from above, over his shoulder, or her face in a mirror beside them; on her back, from above or from the side at the level of the bed; '
            + 'oral, from above (his view down) or from the side. Her face shows what she feels, as hot as it is: not the same look in every picture. '
            + 'A camera the description names that isn\'t taking this photo (her phone on the dresser filming, a mirror) is part of the scene, not the viewpoint: '
            + '"taken from the pillow behind her" puts this camera behind her, so she\'s seen from behind even while she faces the other one.',
        'Only what a camera sees: no sounds, smells, thoughts, feelings or backstory.',
        'No marks on anyone (handprints, bruises, hickeys, bite marks, scratches) unless the photo description, scene notes or latest messages give them. '
            + 'A touch is a pose (finger on stomach, hand on chest), never the shape it traces (circles, lines), which the image model draws on the skin.',
        'Never write what isn\'t in the picture (no nudity, nothing explicit, not visible, no phone): image models draw every word they get. '
            + 'Keep things out by the framing (close-up, upper body, from behind, cropped at the chest, steam, an arm across her breasts) and the rating.',
        still ? STILL_RULE : `Selfie: ${photographer} takes it of themself, at arm's length or in a mirror. Photo: ${photographer} sends it, and took it unless the latest messages or what they write after it `
            + 'show someone else holding the camera (a date, a friend). Whoever takes a photo isn\'t in it, but for what they\'d see of themself '
            + '(their hands, their body below the face), unless the description says so (a mirror). '
            + `A description that says her or him without naming anyone means ${photographer}, and so does one that says I, me or my (my view, from my pillow). `
            + 'A photo someone else takes is never a selfie: no selfie, mirror selfie or arm\'s length; it\'s their pov, from where they are (from behind, from above, from below). '
            + 'Screenshot: show only the picture inside it (such as a profile photo), with no phone, app screen or text. '
            + 'Frame: a far still from a video recorded by a camera set down across the room (a tripod, an action camera, a phone leaning on something): '
            + 'the whole scene from where it stands, everyone in it whole, no one holding a camera or a phone. '
            + `Whoever the description names, or calls her or him, is in a frame, ${photographer} too: never left out as the one who filmed it.`,
        'One picture is one shot. When the description tells of several (a second shot, another one, then one from lower), draw only the first: '
            + 'its angle, framing, pose and what it shows, with nothing from the others.',
        viewRules,
        povRule,
        whyRule,
        cameraRule,
        ratingRule,
        explicitRule,
        baseRule,
        placeRule,
    ].filter(Boolean).join('\n');

    const kindLabel = marker.kind[0].toUpperCase() + marker.kind.slice(1);
    const sections = [];
    if (sheets.length) {
        sections.push(`Character sheets:\n\n${sheets.map(sheet => `## ${sheet.name}\n${String(sheet.text).trim()}`).join('\n\n')}`);
    }
    if (bases.length) {
        // Looks that only show undressed would read as nudity, so the writer doesn't see them
        const looks = base => (format === 'natural' ? base.prompt : withoutUndressedLooks(base.prompt));
        const describe = base => `## ${base.name}\n${looks(base)}${base.outfit ? `\nOutfit so far: ${base.outfit}` : ''}`;
        sections.push(`Base prompts:\n\n${bases.map(describe).join('\n\n')}`);
    }
    if (tracker) {
        sections.push(`${TRACKER_HEADINGS[trackerWhen] ?? TRACKER_HEADINGS.latest}\n${tracker}`);
    }
    if (recent) {
        sections.push(pov
            ? `Latest messages (what ${photographer} sees is at the end of the last one):\n${recent}`
            : `Latest messages (the last one ends where the ${still ? 'still is' : 'photo is sent'}: nothing after it is in the ${still ? 'still' : 'photo'}):\n${recent}`);
    }
    if (sentWith && !pov && !still) {
        sections.push(`What ${photographer} writes right after sending it (not in the photo, but it can tell why they send it):\n${sentWith}`);
    }
    const placeSoFar = (rated && place ? `\nPlace so far: ${place}` : '') + (lastShot ? `\nPicture before: ${lastShot}` : '');
    sections.push(pov
        ? `The view:\nSeen by: ${photographer}, through their own eyes\n${doing ? `Doing: ${doing}\n` : ''}Seeing: ${marker.description}${placeSoFar}`
        : still ? `The still:\nKind: Scene still\nDescription: ${marker.description}${placeSoFar}`
        : `The photo:\nKind: ${kindLabel}\n${marker.kind === 'photo' || marker.kind === 'frame' ? 'Sent' : 'Taken'} by: ${photographer}\nDescription: ${marker.description}${placeSoFar}`);
    const replyLines = [pov || still ? '' : 'Why: …', pov || still ? '' : 'Camera: …', rated ? 'Rating: …' : '', ...bases.map(base => `Outfit ${base.name}: …`), rated ? 'Place: …' : '', 'Prompt: …', format === 'hybrid' ? 'Sentence: …' : ''].filter(Boolean);
    return { systemPrompt, prompt: `${sections.join('\n\n')}\n\nReply with these lines:\n${replyLines.join('\n')}` };
}

/**
 * Takes the "Outfit Name: …" lines out of the prompt writer's reply. A line for someone not listed keeps
 * its clothes in the prompt, unless it says they aren't in it or only their hand is.
 * @param {string} reply
 * @param {string[]} names
 * @returns {{ text: string, outfits: Record<string, string>, others: Record<string, Framing> }} text: the rest
 *   of the reply; others: how much of each one not listed the picture shows, by the name the line gives
 */
export function takeOutfitLines(reply, names) {
    /** @type {Record<string, string>} */
    const outfits = {};
    /** @type {Record<string, Framing>} */
    const others = {};
    const rest = [];
    for (const line of String(reply ?? '').split('\n')) {
        const clean = line.replace(/[*_]{1,3}/g, '').trim();
        const match = clean.match(/^(?:outfit(?:\s+(?:of|for))?(?:\s*[-–(]\s*|\s+)(.+?)\)?|(.+?)['’]s\s+outfit|outfit)\s*:\s*(.*)$/i);
        if (!match) {
            rest.push(line);
            continue;
        }
        const who = (match[1] ?? match[2] ?? '').trim().toLowerCase();
        // "Outfit: …" with no name can only be about the one person who has a base prompt
        const sameName = (n) => {
            const listed = n.toLowerCase();
            return listed === who || who.startsWith(`${listed} `) || listed.startsWith(`${who} `);
        };
        const name = who ? names.find(n => n.toLowerCase() === who) ?? names.find(sameName) : (names.length === 1 ? names[0] : undefined);
        const clothes = match[3].trim().replace(/^["'“]|["'”]$/g, '').replace(/[\s,.]+$/, '');
        if (name) {
            outfits[name] = clothes;
        } else if (clothes) {
            // Someone not listed: their clothes stay in the prompt, unless they aren't in it or only their hand is
            const read = readFraming(clothes);
            others[(match[1] ?? match[2] ?? '').trim()] = read.framing;
            if (read.framing !== 'out' && read.framing !== 'hand' && read.outfit) {
                rest.push(read.outfit);
            }
        }
    }
    return { text: rest.join('\n'), outfits, others };
}

/**
 * The outfit an added character wore in their latest picture at or before a message, as saved with that
 * picture; else the outfit set for the chat before any picture.
 * @param {{ extra?: any }[]} chat
 * @param {number} messageId
 * @param {string} avatar
 * @param {{ excludeKey?: string, start?: string }} [options] excludeKey: the picture being made again, in messageId;
 *   start: the outfit set for the chat
 * @returns {{ outfit: string, messageId: number, key: string } | null} messageId -1 for the chat's starting outfit
 */
export function findLatestOutfit(chat, messageId, avatar, { excludeKey = '', start = '' } = {}) {
    for (let i = Math.min(Number(messageId), chat.length - 1); i >= 0; i--) {
        const photos = chat[i]?.extra?.phone_photos;
        if (!photos || typeof photos !== 'object') {
            continue;
        }
        let best = null;
        for (const [key, photo] of Object.entries(photos)) {
            if ((i === messageId && key === excludeKey) || typeof photo?.outfits?.[avatar] !== 'string') {
                continue;
            }
            if (!best || (photo.created ?? 0) > (best.photo.created ?? 0)) {
                best = { key, photo };
            }
        }
        if (best) {
            return { outfit: best.photo.outfits[avatar], messageId: i, key: best.key };
        }
    }
    return start.trim() ? { outfit: start.trim(), messageId: -1, key: '' } : null;
}

/**
 * Reads the chat model's image prompt. Gives null for an empty reply, a refusal or something far too long.
 * @param {string} reply
 * @param {string} style
 * @returns {string | null}
 */
export function parseWriterReply(reply, style) {
    const format = STYLE_PRESETS[style]?.format ?? 'tags';
    let text = String(reply ?? '').trim().replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
    // The "Prompt:" label, wherever the line it starts is
    text = text.replace(/^[*_]{0,3}prompt[*_]{0,3}\s*:[*_]{0,3}\s*/gim, '').trim();
    if (format !== 'natural') {
        // Lines and commas both separate tags; drop the empty ones a trailing comma leaves. A last tag joined to
        // the closing sentence by its full stop ("upper body. A woman…") is a tag of its own, so its framing counts
        // Count tags run together ("1girl 1boy") are each their own, so each person's tags can follow theirs
        // (or by a dash, "warm lighting — A flushed, grinning woman…", which put the place tags into the sentence's middle)
        const parts = text.split(/[\n,]/).map(tag => tag.trim()).filter(Boolean).flatMap((tag) => {
            const joined = tag.match(/^([^.]+?)\.\s+(\p{Lu}.*)$/su) ?? tag.match(/^([^—–]+?)\s+(?:[—–]|--?)\s+(\p{Lu}.*)$/su);
            return joined && joined[1].trim().split(/\s+/).length <= 7 ? [joined[1].trim(), joined[2]] : [tag];
        }).flatMap(tag => (/^(?:\d+\+?(?:girls?|boys?|others?)\s+)+\d+\+?(?:girls?|boys?|others?)$/i.test(tag) ? tag.split(/\s+/) : [tag]));
        // A tag's own full stop goes ("arched back."); the sentence keeps its. A short capitalised piece starts the
        // sentence only with the sentence right after it ("Seen through his eyes, she…"); otherwise it's a tag
        // ("Black lace bra"), lower-cased so no later step takes it for the sentence
        const long = part => part.split(/\s+/).length > 6;
        const capped = part => /^\p{Lu}[\p{Ll}\s]/u.test(part) && /\s/.test(part);
        const opener = /^(?:a|an|the|she|he|her|his|their|they|it|we|i|seen|through|from|in|on|at|with|as|while|under|over|inside|outside|behind|beside|up|close|here|there|this|that)\b/i;
        const ends = part => long(part) || /\.\s*$/.test(part);
        const sentence = parts.findIndex((part, i) => long(part)
            || (capped(part) && (part.split(/\s+/).length > 3 || /\.\s*$/.test(part) || (opener.test(part) && parts.slice(i + 1, i + 4).some(ends)))));
        text = parts.map((part, i) => (sentence >= 0 && i >= sentence ? part : capped(part) ? part.replace(/\.+$/, '').toLowerCase() : part.replace(/\.+$/, ''))).join(', ');
    } else {
        text = text.replace(/\s*\n\s*/g, ' ');
    }
    text = text.replace(/^["'“]|["'”]$/g, '').trim();
    if (!text || text.length > 1500 || /^(i can(no|')?t|i'm sorry|sorry|i won'?t|i am unable|as an ai)/i.test(text) || WRITER_TROUBLE.test(text)) {
        return null;
    }
    return text;
}

/**
 * Takes the "Sentence: …" line out of the prompt writer's reply: who is where, in plain words.
 * @param {string} reply
 * @returns {{ text: string, sentence: string }} text: the rest of the reply
 */
export function takeSentenceLine(reply) {
    let sentence = '';
    const rest = String(reply ?? '').split('\n').filter((line) => {
        const match = line.match(/^\s*[*_#]{0,3}\s*(?:closing )?sentence[*_]{0,3}\s*:[*_]{0,3}\s*(.*)$/i);
        sentence ||= match?.[1].trim().replace(/^["'“]|["'”]$/g, '') ?? '';
        return !match;
    });
    return { text: rest.join('\n'), sentence };
}

/** The most words of a description that go into a prompt as its sentence */
const SENTENCE_WORDS = 60;

/**
 * A photo's own description as a prompt's closing sentence: without quoted words, which the model writes into the
 * picture, or the phone in it, cut at a comma when it's long. What the user sees gives its first sentence, as the
 * rest tells of the user too.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @returns {string} '' for a screenshot, which shows only the picture inside it
 */
export function describeInSentence({ kind, description }) {
    if (kind === 'screenshot') {
        return '';
    }
    let text = String(description ?? '').replace(/\s*["“][^"”]*["”]/g, '').replace(/\s+/g, ' ').trim();
    if (kind === 'pov') {
        text = text.split(/(?<=[.!?])\s+|;\s+/)[0] ?? '';
    }
    const pieces = text.replace(/;/g, ',').split(',').map(piece => piece.trim()).filter(piece => piece && (/\bmirror\b/i.test(text) || !PHONE_WORD.test(piece)));
    const kept = [];
    let words = 0;
    for (const piece of pieces) {
        words += piece.split(/\s+/).length;
        if (kept.length && words > SENTENCE_WORDS) {
            break;
        }
        kept.push(piece);
    }
    text = kept.join(', ').replace(/[\s.,:–—-]+$/, '');
    return text ? `${text[0].toUpperCase()}${text.slice(1)}.` : '';
}

/**
 * A prompt that ends with a sentence saying who is where. Without one, tags alone left the model to guess: a woman
 * riding a man lay back on him in six pictures of six, and with the photo's own description as the sentence she sat
 * up on him in three of three. The writer left it out of most of its prompts.
 * @param {string} prompt
 * @param {string} sentence The writer's "Sentence: " line, '' when it gave none
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @returns {string}
 */
export function endWithSentence(prompt, sentence, marker) {
    const tags = splitTags(prompt);
    const long = tag => tag.split(/\s+/).length > 6 || (/\.$/.test(tag) && /\s/.test(tag));
    const said = String(sentence ?? '').replace(/\s+/g, ' ').trim();
    // The writer's own sentence line goes in, and a long phrase among its tags, which says the same, goes: taken for
    // the sentence, it had the real one dropped ("standing" with it), and the tags after it counted as sentence (a
    // sentence it wrote into the prompt itself, ending in a full stop, stays instead)
    if (tags.length && said.split(' ').length > 3 && !tags.some(tag => /\.$/.test(tag))) {
        return [...tags.filter(tag => !long(tag)), `${said[0].toUpperCase()}${said.slice(1).replace(/[\s.]+$/, '')}.`].join(', ');
    }
    if (!tags.length || tags.some(long)) {
        return String(prompt ?? '');
    }
    const closing = describeInSentence(marker);
    return [...tags, ...(closing ? [closing] : [])].join(', ');
}

/** A service's own note in place of the reply: the model ran out of room thinking, or the reply was cut */
const WRITER_TROUBLE = /\b(?:whole response length|raise (?:the )?max(?:imum)? tokens|turn (?:off )?thinking(?: off)?|max(?:imum)? tokens reached|ran out of tokens)\b/i;

/**
 * Whether a writer's reply has any of the lines asked for (Why, Camera, Rating, Outfit, Place, Prompt): a
 * reply without one is a service's note or a cut-off thought, not a prompt.
 * @param {string} reply
 * @returns {boolean}
 */
export function hasWriterLines(reply) {
    return /^\s*[*_#]{0,3}\s*(?:why|camera|rating|outfit\b[^:\n]{0,60}|place|prompt)[*_]{0,3}\s*:/im.test(String(reply ?? ''));
}

/**
 * The prompt used when the chat model doesn't write one: the kind's tags and the description.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @param {{ kindTags?: string, style: string }} options
 * @returns {string}
 */
export function buildFallbackPrompt(marker, { kindTags = '', style }) {
    const format = STYLE_PRESETS[style]?.format ?? 'tags';
    if (format === 'natural') {
        return `A smartphone photo. ${marker.description.replace(/\.*$/, '')}.`;
    }
    return [kindTags, marker.description]
        .map(part => String(part).trim().replace(/^,+|,+$/g, '').trim())
        .filter(Boolean)
        .join(', ');
}

/**
 * A model type's quality tags and negative prompt: the user's own if they've changed them, else the defaults.
 * @param {string} style Model type
 * @param {Record<string, { quality?: string, negative?: string }>} [overrides] The user's changes, by model type
 * @returns {{ quality: string, negative: string }}
 */
export function getStyleTags(style, overrides = {}) {
    const preset = STYLE_PRESETS[style] ?? STYLE_PRESETS.illustrious;
    const own = overrides?.[style] ?? {};
    return {
        quality: typeof own.quality === 'string' ? own.quality : preset.quality,
        negative: typeof own.negative === 'string' ? own.negative : preset.negative,
    };
}

/**
 * Puts the quality tags, then the rating tag, then the user's style tags, in front of a prompt.
 * @param {string} prompt
 * @param {string} quality Quality tags, or '' for none
 * @param {string} [styleTags] Tags for every picture, such as "semi-realistic"
 * @param {string} [rating] The model type's tag for the picture's rating (see ratePicture)
 * @returns {string}
 */
export function addQualityTags(prompt, quality, styleTags = '', rating = '') {
    return [quality, rating, styleTags, prompt].map(part => String(part ?? '').trim().replace(/^,+|,+$/g, '').trim()).filter(Boolean).join(', ');
}

/**
 * Whether any of the character's last few messages already sent a picture.
 * @param {{ mes?: string, is_user?: boolean, is_system?: boolean }[]} chat
 * @param {number} lookback How many of the character's messages to look at
 * @returns {boolean}
 */
export function hasRecentPhoto(chat, lookback = 4) {
    let seen = 0;
    for (let i = chat.length - 1; i >= 0 && seen < lookback; i--) {
        const message = chat[i];
        if (!message || message.is_user || message.is_system) {
            continue;
        }
        seen++;
        if (parseMarkers(message.mes).length) {
            return true;
        }
    }
    return false;
}

/**
 * What's added to the prompt so the character sends photos on their own. Every level but "off" says how a
 * photo is written, so one is never only told of: a photo without its marker gets no picture. "sometimes"
 * sends one when it fits, with a nudge when no photo was sent recently; "often" sends one whenever it can.
 * @param {string} frequency One of FREQUENCIES
 * @param {{ characterName: string, userName: string, recentPhoto: boolean }} options
 * @returns {string} Empty when off
 */
export function buildNudge(frequency, { characterName, userName, recentPhoto, narrator = false }) {
    if (frequency !== 'sometimes' && frequency !== 'often') {
        return '';
    }
    if (narrator) {
        // A story's narrator sends no photos: it can show a moment of the scene as a still
        const when = frequency === 'often'
            ? 'Whenever a scene reaches a moment worth seeing (someone arriving, a reveal, a place first seen, a fight, an intimate moment), the narrator shows it'
            : recentPhoto
                ? 'Now and then, when a scene reaches a moment worth seeing (someone arriving, a reveal, a place first seen, a fight, an intimate moment), the narrator can show it'
                : 'No moment has been shown in a while. When the scene reaches one worth seeing (someone arriving, a reveal, a place first seen, a fight, an intimate moment), the narrator can show it';
        return `[Pictures: ${when} as a still, written as [🎬 Frame: description] (the word Frame, a colon, the description, all inside the brackets) at that point in the text. `
            + `The description says only what can be seen in one or two sentences: who is there (by name), what they wear, their pose and expression, and the place, never ${userName}'s face or thoughts. `
            + 'At most one still in a reply. Everyone in a still that shows nudity or sex is an adult.]';
    }
    const when = frequency === 'often'
        ? `${characterName} loves sending photos. While texting ${userName}, whenever there is something to show (an outfit, a place, a moment), ${characterName} sends one.`
        : recentPhoto
            ? `${characterName} sends ${userName} a photo when it fits: when asked for one, or when there's something worth showing while texting.`
            : `${characterName} hasn't sent ${userName} a photo in a while. If ${characterName} is texting and something is worth showing (an outfit, a place, a moment), ${characterName} can send one.`;
    return `[Photos: ${when} A photo ${characterName} sends is written as [📷 Selfie: description] when ${characterName} takes it of themself (in a mirror too), `
        + 'or [📷 Photo: description] otherwise, right where it\'s sent, describing only what can be seen: clothes, place, pose, expression, framing. '
        + `A still from a video ${characterName} recorded with the camera set down (a tripod, an action camera, the phone propped up) is [🎬 Frame: description] (the word Frame, a colon, the description, all inside the brackets, never a time) only when it's a far shot of the whole scene from a camera set down across the room, and only when the story has set that camera down to record (never one nobody put there); a close still from a video is a [📷 Photo: …]. A [📷 Screenshot: …] lists its messages in the order they were sent, each reply under what it answers. `
        + 'A photo during sex is taken while it happens and shows it: the position, him in it (no face needed), and whether he wears a condom; not her alone a moment before. '
        + 'A photo of his finish catches him coming: his cock in it and his cum landing on her (face, breasts, stomach, back, or in her mouth), not her alone afterwards. '
        + `What ${userName} says he has done has already happened when ${characterName} answers (if he's already inside her, he's inside her in the photo); never replay it or move it later. Never only tell of sending a photo: write its marker.]`;
}

/** Each kind of picture the 👁 menu has a character send now, as the prompt model is asked for it */
const SEND_KINDS = {
    '': { line: '[📷 Selfie: description] when the character photographs themself, or [📷 Photo: description] otherwise', what: 'The photo' },
    photo: { line: '[📷 Photo: description]: a photo the character takes right now, or one someone with them takes of them', what: 'The photo' },
    selfie: { line: '[📷 Selfie: description]: the character photographs themself right now, at arm\'s length or in a mirror, '
        + 'or with the phone propped close by when both hands are busy', what: 'The selfie' },
    frame: { line: '[🎬 Frame: description]: a still from the phone set down to film them right now (propped on a dresser, a shelf, '
        + 'the nightstand), taking in the whole scene: everyone in it, what they are doing, and the room around them; say where the phone stands',
    what: 'The still' },
};

/**
 * The request for a picture a character sends now, from the 👁 menu or /sendphoto: a photo or selfie as the model
 * judges (kind ''), or the kind asked for; a frame is a wide still from a phone set down (free upscale, Fixed View).
 * @param {{ kind?: string, characterName: string, tracker?: string, recent?: string }} options
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildSendPhotoRequest({ kind = '', characterName, tracker = '', recent = '', narrator = false }) {
    if (narrator) {
        // A story's narrator: a still of the scene, the only kind it has
        const systemPrompt = 'You write a still of the scene in a roleplay story. Reply with one line only: '
            + '[🎬 Frame: description]: a wide view of the scene right now, as if from a corner of the place: everyone in it by name, what they wear, what they are doing, '
            + 'and the place around them. The description says only what can be seen, in one or two sentences, and fits the scene notes and the latest messages. No other text.';
        const prompt = `${tracker ? `Scene notes (latest):\n${tracker}\n\n` : ''}Latest messages:\n\n${recent}\n\nThe still of the scene now:`;
        return { systemPrompt, prompt };
    }
    const ask = SEND_KINDS[kind] ?? SEND_KINDS[''];
    const systemPrompt = 'You write the photo a character sends in a texting roleplay. Reply with one line only: '
        + `${ask.line}. `
        + 'The description says only what can be seen (clothes, place, pose, expression, framing) in one or two sentences, '
        + 'and fits the scene notes and the latest messages. No other text.';
    const prompt = `${tracker ? `Scene notes (latest):\n${tracker}\n\n` : ''}Latest messages:\n\n${recent}\n\n${ask.what} ${characterName} sends now:`;
    return { systemPrompt, prompt };
}

/**
 * Reads the photo the chat model wrote. Accepts a proper marker, or a short bare description (taken as a
 * selfie). Anything else, such as a refusal or a long reply, gives null.
 * @param {string} reply
 * @returns {{ kind: string, description: string } | null}
 */
export function parseDescriptionReply(reply) {
    const text = String(reply ?? '').trim();
    const [marker] = parseMarkers(text);
    if (marker) {
        return { kind: marker.kind, description: marker.description };
    }
    const bare = text.replace(/^["'“]|["'”]$/g, '').replace(/^(selfie|photo)\s*:\s*/i, '').trim();
    if (!bare || bare.length > 300 || bare.includes('\n') || bare.includes('[') || bare.includes(']')) {
        return null;
    }
    const kind = /^photo\s*:/i.test(text) ? 'photo' : 'selfie';
    return { kind, description: bare };
}

/**
 * Adds a photo to the end of a message. Texting-style messages (**[Name HH:MM]** lines) get a new line
 * from the same sender, a minute after their last one; other messages get the marker on its own line.
 * @param {string} text Message text
 * @param {{ kind: string, description: string }} photo
 * @returns {string}
 */
export function appendPhotoToMessage(text, photo) {
    const marker = formatMarker(photo);
    const body = String(text ?? '').replace(/\s+$/, '');

    const last = [...body.matchAll(SENDER_STAMP)].at(-1);
    if (!last) {
        return `${body}\n\n${marker}`;
    }

    const minutes = (Number(last[2]) * 60 + Number(last[3]) + 1) % (24 * 60);
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return `${body}\n\n**[${last[1]} ${time}]** ${marker}`;
}

/** A texting-style line's time stamp, such as **[Elena 22:31]**: sender, hours, minutes */
const SENDER_STAMP = /\*\*\[([^\]\n]+?) (\d{1,2}):(\d{2})\]\*\*/g;

/**
 * A photo as a marker: [📷 Selfie: description].
 * @param {{ kind: string, description: string }} photo
 * @returns {string}
 */
function formatMarker(photo) {
    const label = photo.kind === 'photo' ? 'Photo' : photo.kind === 'screenshot' ? 'Screenshot' : photo.kind === 'frame' ? 'Frame' : 'Selfie';
    const description = String(photo.description).replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
    return `[${photo.kind === 'frame' ? '🎬' : '📷'} ${label}: ${description}]`;
}

/**
 * Where words copied from a message end in it, matched without regard to case, spacing, or straight and
 * curly quotes.
 * @param {string} text
 * @param {string} phrase
 * @returns {number} -1 when they aren't there, or are too few to place anything by
 */
function findPhraseEnd(text, phrase) {
    const words = String(phrase ?? '')
        .replace(/^[\s"'“”‘’*_…]+|[\s"'“”‘’*_….!?,;:]+$/g, '')
        .split(/\s+/)
        .filter(Boolean);
    if (words.join(' ').length < 8) {
        return -1;
    }
    const pattern = words
        .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['‘’]/g, '[\'‘’]').replace(/["“”]/g, '["“”]'))
        .join('\\s+');
    const match = new RegExp(pattern, 'i').exec(String(text ?? ''));
    return match ? match.index + match[0].length : -1;
}

/**
 * Puts a photo into a message where it's sent: on its own line after the paragraph that holds `after`
 * (words copied from the message), or at the end when they aren't found or are in its last paragraph.
 * @param {string} text Message text
 * @param {{ kind: string, description: string }} photo
 * @param {string} [after]
 * @returns {string}
 */
export function insertPhotoInMessage(text, photo, after = '') {
    const body = String(text ?? '').replace(/\s+$/, '');
    const end = findPhraseEnd(body, after);
    const lineEnd = end < 0 ? -1 : body.indexOf('\n', end);
    if (lineEnd < 0) {
        return appendPhotoToMessage(body, photo);
    }
    // In a texting-style message it's a line from the sender, at the time of the text it follows
    const stamp = [...body.slice(0, lineEnd).matchAll(SENDER_STAMP)].at(-1);
    const line = stamp ? `${stamp[0]} ${formatMarker(photo)}` : formatMarker(photo);
    return `${body.slice(0, lineEnd)}\n\n${line}\n\n${body.slice(lineEnd).replace(/^\n+/, '')}`;
}

/** Words for a photo, and for sending one: a message with both may tell of a photo it has no marker for */
const PHOTO_WORDS = /\b(photos?|pics?|pictures?|selfies?|shots?|nudes?)\b/i;
const SENDING_WORDS = /\b(hit send|sen[dt]s?|sending|attach(?:es|ed|ing)?|snap(?:s|ped|ping)?|forward(?:s|ed|ing)?|shar(?:e|es|ed|ing))\b/i;

/**
 * Whether a message may tell of sending a photo without writing its marker: it has no marker, and it speaks
 * of a photo and of sending. The prompt model decides whether one is really sent (buildSentPhotoRequest).
 * @param {string} text
 * @returns {boolean}
 */
export function mentionsSentPhoto(text) {
    const source = String(text ?? '');
    return !parseMarkers(source).length && PHOTO_WORDS.test(source) && SENDING_WORDS.test(source);
}

/**
 * Asks the prompt model whether a character's message sends a photo it only tells of, and what it shows.
 * @param {{ characterName: string, userName: string, text: string, tracker?: string, earlier?: string }} options
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildSentPhotoRequest({ characterName, userName, text, tracker = '', earlier = '' }) {
    const systemPrompt = [
        `You read a message from ${characterName} in a roleplay and say whether ${characterName} sends ${userName} a photo in it: one `
        + `${characterName} sends in this message, just taken or picked from their phone. A photo that's only talked about, promised, `
        + 'asked for, or sent by someone else doesn\'t count.',
        'If none is sent, reply NONE. If one is, reply with these two lines and nothing else:',
        `[📷 Selfie: description] when ${characterName} took it of themself (in a mirror too), or [📷 Photo: description] otherwise`,
        'After: a few words copied exactly from the message, the end of the sentence in which the photo is sent',
        'The description says what the photo shows, in one or two sentences: first what the message says about it, then the scene '
        + 'notes for what it leaves out. Only what can be seen: clothes, place, pose, expression, framing. If the message sends more '
        + 'than one photo, give the first.',
    ].join('\n');
    const prompt = [
        tracker ? `Scene notes:\n${tracker}` : '',
        earlier ? `Earlier messages:\n\n${earlier}` : '',
        `${characterName}'s message:\n\n${text}`,
    ].filter(Boolean).join('\n\n');
    return { systemPrompt, prompt };
}

/**
 * Reads the prompt model's answer to buildSentPhotoRequest.
 * @param {string} reply
 * @returns {{ kind: string, description: string, after: string } | null} null when no photo is sent
 */
export function parseSentPhotoReply(reply) {
    const text = String(reply ?? '').trim();
    const [marker] = parseMarkers(text);
    if (!marker || !marker.description || /^none\b/i.test(text)) {
        return null;
    }
    const after = text.match(/^\s*after\s*:\s*(.+)$/im)?.[1].trim() ?? '';
    return { kind: marker.kind, description: marker.description, after };
}

// ---------------------------------------------------------------------------------------------------------
// POV: what the user sees right now, through their own eyes

/** Where a POV picture is kept among a message's pictures: no marker in the text has this key */
export const POV_KEY = 'pov';

/**
 * Builds the request for the POV notes: what the user is doing and seeing at the end of the latest message.
 * They're written only when asked for, and become the description of a picture seen through the user's eyes.
 * @param {{ viewer: string, sheets?: { name: string, text: string }[], tracker?: string, recent?: string }} options
 *   viewer: the user's name; sheets: the persona and cards; tracker: zTracker's notes; recent: the latest messages
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildPovRequest({ viewer, sheets = [], tracker = '', recent = '', own = '' }) {
    const systemPrompt = [
        `You keep track of what ${viewer}, the user in a roleplay, is doing and seeing right now, for a picture seen through ${viewer}'s own eyes.`,
        'Work it out from the scene notes and the latest messages, as things are at the end of the last message: where they are, who is with them and what is happening.',
        `The last message wins over the scene notes, which can be a step behind. When it is ${viewer}'s own, what it says ${viewer} does and looks at is what they are doing and seeing now, not where the notes last left them: getting up and following her is standing and walking behind her, with what they look at (her back, her ass) in the middle of the view.`,
        'Reply with these two lines and nothing else:',
        `Doing: what ${viewer} is doing right now, in one short sentence: their pose, and what their hands and body are doing.`,
        `Seeing: what is in front of ${viewer}'s eyes, as a camera at their eyes would show it, in one to three sentences: who is in view, by name, `
            + 'with what they wear, their pose, what they are doing and their expression; '
            + `${viewer}'s own hands, arms or body where they can see them; the place, the light and the angle (looking down at her, across the table). `
            + 'Only what can be seen: no sounds, smells, thoughts or feelings, and nothing the notes and messages don\'t give (no handprints, bruises or other marks of your own).',
        `When ${viewer} isn't with the others (they're texting), ${viewer} sees their own surroundings, such as the phone in their hand.`,
        'Everyone is an adult; describe them as adults.',
    ].join('\n');
    const sections = [];
    if (sheets.length) {
        sections.push(`Character sheets:\n\n${sheets.map(sheet => `## ${sheet.name}\n${String(sheet.text).trim()}`).join('\n\n')}`);
    }
    if (tracker) {
        sections.push(`Scene notes (latest):\n${tracker}`);
    }
    if (recent) {
        sections.push(`Latest messages:\n${recent}`);
    }
    // The viewer's own message last, on its own: what it has them do is where they are now (the notes kept him sitting
    // on the bed after "I looked at her ass as I followed", the user's catch)
    if (String(own ?? '').trim()) {
        sections.push(`${viewer}'s own last message, the latest thing that happened (what it has ${viewer} do is what ${viewer} is doing now):\n${String(own).trim()}`);
    }
    return { systemPrompt, prompt: [...sections, `What ${viewer} is doing and seeing now:`].join('\n\n') };
}

/** The viewer's own message moving them: getting up, following her, walking after her */
const OWN_MOVES = /\b(?:follow(?:ed|s|ing)?|got up|gets? up|getting up|stood up|stands? up|standing up|rose|climb(?:ed|s|ing)? (?:off|out|up)|walk(?:ed|s|ing)?|went (?:after|with|in|over|to)|go(?:es)? (?:after|with)|head(?:ed|s|ing)? (?:after|to|for|toward|towards)|chas(?:e|ed|es|ing)|trail(?:ed|s|ing)? (?:after|behind)|step(?:ped|s)? (?:after|behind|toward|towards|in|into|out))\b/i;
/** ...and notes that leave them where they were */
const STAYS_PUT = /\b(?:sitting|sits|seated|lying|lies|laying|propped|reclin\w*|lounging|still on the (?:bed|couch|sofa))\b/i;

/**
 * Whether POV notes leave the viewer sitting or lying though their own last message has them get up or go after her.
 * @param {string} own the viewer's own last message ('' when the message isn't theirs)
 * @param {string} doing the notes' Doing line
 * @returns {boolean}
 */
export function povLeftBehind(own, doing) {
    const text = String(own ?? '').replace(/"[^"]*"|“[^”]*”/g, ' ');
    return OWN_MOVES.test(text) && STAYS_PUT.test(String(doing ?? ''));
}

/**
 * What the POV notes are asked again with, when they left the viewer behind.
 * @param {string} viewer
 * @param {string} own
 * @returns {string}
 */
export function povMovesNote(viewer, own) {
    return `Your notes left ${viewer} sitting or lying where they were, but ${viewer}'s own last message moves them: "${String(own ?? '').trim()}". `
        + `They are up and moving now (getting up, following her, walking after her), standing or walking, with what they look at in the middle of the view. Write both lines again so.`;
}

/**
 * Reads the POV notes. A reply without the Seeing label is taken as what they see.
 * @param {string} reply
 * @returns {{ doing: string, seeing: string } | null} null for an empty reply or a refusal
 */
export function parsePovReply(reply) {
    const text = String(reply ?? '').trim().replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
    if (!text || /^(i can(no|')?t|i'm sorry|sorry|i won'?t|i am unable|as an ai)/i.test(text)) {
        return null;
    }
    let doing = '';
    const seeing = [];
    /** The label the lines are under: a label alone on its line ("Doing:") gives the next line */
    let section = '';
    for (const line of text.split('\n')) {
        const clean = line.replace(/[*_]{1,3}/g, '').trim();
        const label = clean.match(/^(doing|seeing|sees?|view)\s*:\s*(.*)$/i);
        if (label) {
            section = /^doing$/i.test(label[1]) ? 'doing' : 'seeing';
            if (section === 'seeing') {
                seeing.push(label[2]);
            } else {
                doing = label[2];
            }
        } else if (clean && section === 'doing' && !doing) {
            doing = clean;
        } else if (clean && section !== 'doing') {
            seeing.push(clean);
        }
    }
    const view = clip(seeing.join(' ').trim(), 700);
    return view ? { doing: clip(doing, 300), seeing: view } : null;
}

/** Words that suggest a photo was taken upright: one person, an outfit, a mirror shot */
const PORTRAIT_HINTS = /\b(full[ -]?body|mirror|outfit|dress|standing|portrait|close[ -]?up|face)\b/i;

/** A first-person view that's truly wide: a skyline, a crowd, a wide shot */
const POV_WIDE = /\b(?:panorama|panoramic|skyline|scenery|horizon|cityscape|crowd|everyone|wide[ -]?(?:shot|angle))\b/i;

/** Words that suggest a wide photo: a view or a scene with room in it */
const LANDSCAPE_HINTS = /\b(panorama|panoramic|landscape|skyline|scenery|horizon|sunset|sunrise|beach|street|city|crowd|group|everyone|room|kitchen|table|plates|dinner|restaurant|view|wide[ -]?(shot|angle))\b/i;
/** Words for a phone set down somewhere to take the picture by itself */
const PROPPED_HINTS = /\b(?:propped|prop(?:ped|ping)? (?:it|the phone|my phone)|nightstand|night stand|bedside table|dresser|tripod|(?:self-)?timer|set (?:it|the phone|my phone) (?:up|down)|phone stand|leaning against the lamp|recording|filming)\b/i;

/** A photo the character describes as a still from a video: a frame */
const VIDEO_STILL = /\b(?:video frame|video still|still from (?:the|a|my|his|her) (?:video|clip|recording|footage)|frame from (?:the|a|my|his|her) (?:video|clip|recording|footage)|screenshot (?:of|from) (?:the|a|my|his|her) (?:video|clip|recording)|from the (?:action )?cam(?:era)? footage)\b/i;

/**
 * A photo the character describes as a far still from a video ("video frame — the whole bed from the tripod") is a
 * frame: the camera was set down far off, and whoever sends it can be in it. A close one stays a photo. Other markers stay as they are.
 * @template {{ kind: string, description: string }} T
 * @param {T} marker
 * @returns {T}
 */
export function asFrame(marker) {
    return marker?.kind === 'photo' && isVideoStill(marker) && !CLOSE_STILL.test(String(marker.description ?? '')) ? { ...marker, kind: 'frame' } : marker;
}

/** A close shot: a frame is a far one, so a close still from a video stays a photo */
const CLOSE_STILL = /\b(?:close-?up|close crop|closer crop|tight crop|tight shot|cropped|close on|extreme close|macro|just (?:her|his) face|face only)\b/i;

/**
 * Whether a photo is described as a still from a video ("video frame — …"): whoever sends it can be in it,
 * as it was filmed, not taken by them.
 * @param {{ kind: string, description: string }} marker
 * @returns {boolean}
 */
export function isVideoStill(marker) {
    return (marker?.kind === 'photo' || marker?.kind === 'frame') && VIDEO_STILL.test(String(marker.description ?? ''));
}

/**
 * Whether a picture should be portrait or landscape. Selfies and screenshots are taken with the phone
 * upright; photos are too, unless the description suggests a wide scene.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @returns {'portrait' | 'landscape'}
 */
export function chooseOrientation(marker) {
    // A frame from a video a set-down camera recorded takes the room in, like a phone set down
    if (marker.kind === 'frame') {
        return 'landscape';
    }
    // A phone set down somewhere (on the nightstand, on a timer) takes the room in, lying on its side
    if ((marker.kind === 'photo' || marker.kind === 'selfie') && PROPPED_HINTS.test(marker.description) && !/\bmirror\b/i.test(marker.description)) {
        return 'landscape';
    }
    if (marker.kind !== 'photo' && marker.kind !== 'pov') {
        return 'portrait';
    }
    // What you see through your own eyes is upright, someone close in front of you, unless it's truly wide: every view
    // says "view" or "room", which put Tsubame on all fours in landscape, and the wide frame drew it from the side
    if (marker.kind === 'pov') {
        return POV_WIDE.test(marker.description) ? 'landscape' : 'portrait';
    }
    if (PORTRAIT_HINTS.test(marker.description)) {
        return 'portrait';
    }
    return LANDSCAPE_HINTS.test(marker.description) ? 'landscape' : 'portrait';
}

/**
 * Picture size for an orientation, from its long and short sides (rounded to multiples of 8).
 * @param {'portrait' | 'landscape'} orientation
 * @param {{ long?: number, short?: number }} [size]
 * @returns {{ width: number, height: number }}
 */
export function getDimensions(orientation, { long = 1216, short = 832 } = {}) {
    const round = (/** @type {number} */ value, /** @type {number} */ fallback) => {
        const number = Number(value);
        return Number.isFinite(number) && number >= 256 ? Math.round(number / 8) * 8 : fallback;
    };
    const longSide = round(long, 1216);
    const shortSide = Math.min(round(short, 832), longSide);
    return orientation === 'landscape' ? { width: longSide, height: shortSide } : { width: shortSide, height: longSide };
}

/**
 * Chooses the model for a picture: the character's own, else the one set for Phone Photos,
 * else none (Image Generation's selected model is used). A model that isn't in the current
 * source's list is reported as missing instead of used.
 * @param {{ characterModel?: string, defaultModel?: string, available?: string[] }} options
 * @returns {{ model: string, missing: string }}
 */
export function chooseModel({ characterModel = '', defaultModel = '', available = [] } = {}) {
    const wanted = characterModel || defaultModel;
    if (!wanted) {
        return { model: '', missing: '' };
    }
    return available.includes(wanted) ? { model: wanted, missing: '' } : { model: '', missing: wanted };
}

/**
 * Whether a picture shows the character: every selfie, and any picture whose description names them.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @param {string} characterName
 * @returns {boolean}
 */
export function isAboutCharacter(marker, characterName) {
    return marker.kind === 'selfie' || mentionsName(marker.description, characterName);
}

/** Her body, after her name's possessive ("Gina's thighs"): she's in it */
const HER_PART = /^(?:face|body|hair|back|breasts?|chest|legs?|hands?|arms?|ass|arse|bum|thighs?|hips?|stomach|belly|eyes?|mouth|lips|neck|shoulders?|feet|foot|skin|cheeks?|knees?|waist|nipples?|pussy|reflection|silhouette|own)\b/i;

/**
 * Whether a photo shows her, not only names her: "Gina's black wrap dress draped over a bedpost" in an empty room
 * is her dress, not her (her body and the Female POV LoRA's breasts went into an empty-room shot). Her own selfie
 * shows her; so does her name as someone in it, or her name with a part of her ("Gina's thighs").
 * @param {{ kind: string, description: string }} marker
 * @param {string} characterName
 * @returns {boolean}
 */
export function showsCharacter(marker, characterName) {
    const text = String(marker?.description ?? '');
    if (marker?.kind === 'selfie') {
        return true;
    }
    if (/\b(?:no one|nobody|no people|empty room|no one in (?:the )?frame|nobody in (?:the )?frame)\b/i.test(text)) {
        return false;
    }
    const name = String(characterName ?? '').trim().split(/\s+/)[0];
    if (!name) {
        return false;
    }
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // "Tsubame's back", and "Tsubame's bare back" or "Tsubame's large round breasts": a part of her within
    // three words of her name (not "Tsubame's phone screen", which doesn't show her)
    // (her name as a name, capitalised: "a single rose" isn't Rose; and letter-aware, or Zoë never matched)
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])('s|’s)?((?:\\s+[\\p{L}\\p{N}_-]+){0,3})`, 'gu'))) {
        if (!match[1] || match[2].trim().split(/\s+/).some(word => HER_PART.test(word))) {
            return true;
        }
    }
    return false;
}

/** A persona in shorthand ("28, adult man, clean-shaven") has no pronouns: what it calls them, and their body */
const GENDER_WORDS = {
    female: /\b(?:female|woman|girl|lady|pussy|vagina|vulva|breasts?|boobs?|cleavage)\b/i,
    male: /\b(?:male|man|boy|guy|bloke|dude|cock|dick|penis|testicles|balls|beard|bearded|stubble|clean-shaven|facial hair)\b/i,
};
const PRONOUNS = { female: /\b(?:she|her|hers|herself)\b/i, male: /\b(?:he|him|his|himself)\b/i };

/**
 * Whether someone is a woman or a man: by their tags (1girl, 1boy) when there are some, else by the
 * pronouns their description uses most, else by what it calls them.
 * @param {string} tags A base prompt, or ''
 * @param {string} [text] Their card, persona or lorebook entry
 * @returns {'female' | 'male' | ''}
 */
export function guessGender(tags, text = '') {
    if (/(?:^|,)\s*1girl\b/i.test(String(tags ?? ''))) {
        return 'female';
    }
    if (/(?:^|,)\s*1boy\b/i.test(String(tags ?? ''))) {
        return 'male';
    }
    const count = (pattern) => (String(text ?? '').match(new RegExp(pattern.source, 'gi')) ?? []).length;
    for (const words of [PRONOUNS, GENDER_WORDS]) {
        const female = count(words.female);
        const male = count(words.male);
        if (female > male * 1.5 || male > female * 1.5) {
            return female > male ? 'female' : 'male';
        }
    }
    return '';
}

/**
 * Whether a photo the character sends is of them without naming them, as when someone else took it
 * ("closer this time, her pressed to the tiles"): it calls someone her (him, for a man), and no one else
 * it names could be meant.
 * @param {string} description
 * @param {'female' | 'male' | ''} gender The sender's
 * @param {('female' | 'male' | '')[]} [others] The genders of the other people it names; '' when unknown
 * @returns {boolean}
 */
export function refersToSender(description, gender, others = []) {
    return !!gender && PRONOUNS[gender].test(String(description ?? '')) && !others.some(other => other === gender || other === '');
}

/**
 * Whether a photo's description speaks as the one who sends it ("my view looking down at him", "from my
 * pillow", "looking down at myself"): then they're in it, through their own eyes at least. Quoted words
 * (a sign, a caption) don't count.
 * @param {string} description
 * @returns {boolean}
 */
export function speaksAsSender(description) {
    const text = String(description ?? '').replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, ' ');
    return /\b(?:me|my|myself|mine)\b/i.test(text) || /(?:^|[^\p{L}'’])I(?![\p{L}'’])/u.test(text);
}

/** kyrune.red: the same account and API as kyrune.com, without kyrune.com's content filter */
export const KYRUNE_ORIGIN = 'https://kyrune.red';

/** How many LoRAs Kyrune takes in one picture, when its list hasn't said */
export const KYRUNE_MAX_LORAS = 7;

/** What Kyrune uses when a picture doesn't say (measured: the same seed gave the same picture with and without these) */
export const KYRUNE_SAMPLING_DEFAULTS = Object.freeze({ steps: 20, cfg: 5, sampler: '', scheduler: 'simple' });

/**
 * @typedef {{ steps?: number | string, cfg?: number | string, sampler?: string, scheduler?: string }} SamplingChoice
 *   How Kyrune draws with one model, as its page recommends; an empty field leaves Kyrune's default
 */

/**
 * Settings that drew better than Kyrune's defaults on Kyrune, as each model's page recommends them, for
 * models known by their name (a Kyrune upload's id is its owner's own). Steps stay at Kyrune's 20 unless
 * the model is made for fewer. Tested side by side with the same seed (2026-12-10).
 * @type {{ label: string, match: RegExp, architecture: string, choice: SamplingChoice }[]}
 */
export const SAMPLING_PRESETS = [
    // A turbo merge: CFG 1 and 8 steps, or the hair and eyes come out the wrong colours
    { label: 'BAS:NSFW', match: /\bBAS\b\s*[:+]?\s*NSFW|Better Anime Style for NSFW/i, architecture: 'anima', choice: { cfg: 1, steps: 8, sampler: 'euler' } },
    { label: 'MiaoMiao Harem', match: /miao\s*miao\s*harem/i, architecture: 'anima', choice: { cfg: 4.5, sampler: 'euler', scheduler: 'normal' } },
    { label: 'Nova Anime', match: /nova\s*anime/i, architecture: 'anima', choice: { cfg: 5, sampler: 'euler_ancestral', scheduler: 'normal' } },
    { label: 'DaSiWa', match: /dasiwa/i, architecture: 'anima', choice: { cfg: 5, sampler: 'er_sde', scheduler: 'simple' } },
    { label: 'Hassaku', match: /^(?!.*\bwai\b).*hassaku/i, architecture: 'anima', choice: { cfg: 3.5, sampler: 'er_sde' } },
    { label: 'Unholy Desire Mix', match: /unholy\s*desire/i, architecture: 'anima', choice: { cfg: 2 } },
];

/**
 * The built-in settings for a model, by its name and architecture; null when there are none.
 * @param {string} name A Kyrune model's name
 * @param {string} [architecture] Its architecture, when known
 * @returns {{ label: string, choice: SamplingChoice } | null}
 */
export function findSamplingPreset(name, architecture = '') {
    const found = SAMPLING_PRESETS.find(preset => preset.match.test(String(name ?? '')) && (!architecture || preset.architecture === architecture));
    return found ? { label: found.label, choice: { ...found.choice } } : null;
}

/**
 * A model's settings: what's typed for it, field by field, over its built-in preset.
 * @param {SamplingChoice | null | undefined} preset
 * @param {SamplingChoice | null | undefined} own
 * @returns {SamplingChoice}
 */
export function mergeSampling(preset, own) {
    const out = { ...(preset ?? {}) };
    for (const [field, value] of Object.entries(own ?? {})) {
        if (String(value ?? '').trim() !== '') {
            out[field] = value;
        }
    }
    return out;
}

/**
 * The sampling fields Kyrune's generation call takes (steps, cfg_scale, sampler, scheduler; undocumented but
 * honoured), from what's saved for a model: only those filled in, steps 1 to 100, CFG 0.5 to 30, names as typed.
 * @param {SamplingChoice | null | undefined} choice
 * @returns {{ steps?: number, cfg_scale?: number, sampler?: string, scheduler?: string }}
 */
export function kyruneSampling(choice) {
    const out = {};
    const number = (value) => (String(value ?? '').trim() === '' ? NaN : Number(value));
    const steps = number(choice?.steps);
    if (Number.isFinite(steps) && steps > 0) {
        out.steps = Math.min(100, Math.max(1, Math.round(steps)));
    }
    const cfg = number(choice?.cfg);
    if (Number.isFinite(cfg) && cfg > 0) {
        out.cfg_scale = Math.min(30, Math.max(0.5, Math.round(cfg * 10) / 10));
    }
    const name = (value) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9_+.-]/g, '');
    if (name(choice?.sampler)) {
        out.sampler = name(choice?.sampler);
    }
    if (name(choice?.scheduler)) {
        out.scheduler = name(choice?.scheduler);
    }
    return out;
}

/**
 * @typedef {{ id: string, name?: string, architecture?: string, category?: string, strength?: number, when?: string, add?: string }} LoraChoice
 *   A LoRA added in the settings: id: Kyrune's; architecture: the models it fits (anima, illustrious…);
 *   strength: how strongly it's applied; when: the tags that bring it in, '' for every picture; add: its trigger
 *   words, put into the prompt when it's used
 */

/**
 * How strongly a LoRA is applied: its own number, else Kyrune's usual 0.8.
 * @param {unknown} value
 * @returns {number}
 */
export function loraStrength(value) {
    const number = Number(value);
    return Number.isFinite(number) && String(value ?? '').trim() !== '' ? Math.min(2, Math.max(-2, Math.round(number * 100) / 100)) : 0.8;
}

/**
 * A card's own LoRAs, such as the one that draws its character: data.extensions.phone_photos.loras, each
 * { name or id, strength, when, add } with "when" and "add" as in the LoRA list (a tag only its character's picture
 * tags carry, such as a LoRA's trigger, keeps it to pictures with her in them). Each is looked up in the key's
 * LoRAs by id or name; one the key doesn't have is left out.
 * @param {any} card
 * @param {{ id: string, name?: string, architecture?: string }[]} [known] the key's LoRAs
 * @returns {LoraChoice[]}
 */
export function cardLoras(card, known = []) {
    const own = card?.data?.extensions?.phone_photos?.loras;
    if (!Array.isArray(own)) {
        return [];
    }
    const name = (/** @type {any} */ value) => String(value ?? '').trim().toLowerCase();
    return own.flatMap((item) => {
        const found = (Array.isArray(known) ? known : []).find(lora => (item?.id && lora.id === item.id) || (item?.name && name(lora.name) === name(item.name)));
        if (!found) {
            return [];
        }
        const strength = Number(item?.strength);
        return [{ id: found.id, name: found.name ?? String(item?.name ?? found.id), architecture: found.architecture ?? '',
            when: String(item?.when ?? ''), add: String(item?.add ?? ''), strength: Number.isFinite(strength) && strength > 0 ? strength : 0.8 }];
    });
}

/**
 * The LoRAs a picture gets: each added one that fits the model and whose tags the prompt has (every picture,
 * when it has none), in the order added; past `max`, your own and the presets that matter most stay (loraRank).
 * And the prompt with their trigger words, before the closing sentence. A standing-sex LoRA comes in only when
 * the writer tags standing sex.
 * @param {string} prompt
 * @param {LoraChoice[]} loras
 * @param {{ architecture?: string, max?: number, available?: string[] | null }} [options] architecture: the model's;
 *   '' when it isn't known, and then none is left out for it (Kyrune skips those that don't fit); available: the
 *   ids the key has, when its list is loaded: one it doesn't have (another account's upload) is left out; context: what
 *   the extension knows of the picture beyond its tags (phone set down), which a LoRA's "Use when" can name
 * @returns {{ prompt: string, loras: { id: string, strength: number }[] }}
 */
export function chooseLoras(prompt, loras, { architecture = '', max = KYRUNE_MAX_LORAS, available = null, context = [] } = {}) {
    // (the context counts as tags for choosing them, but isn't put in the prompt)
    const tags = [...splitTags(prompt), ...(Array.isArray(context) ? context : [])].map(tag => String(tag).toLowerCase());
    const have = Array.isArray(available) ? new Set(available.map(String)) : null;
    let chosen = (Array.isArray(loras) ? loras : []).flatMap((lora) => {
        if (!lora?.id || (architecture && lora.architecture && lora.architecture !== architecture) || (have && !have.has(String(lora.id)))) {
            return [];
        }
        const strength = loraUse(lora, tags);
        return strength === null ? [] : [{ ...lora, strength }];
    });
    // Her body's LoRAs need a woman in it: Owen alone in bed got Sagging Breasts, and breasts with it
    const woman = tags.some(tag => /^(?:\d\+?girls?|female pov|multiple girls|yuri)$/.test(tag));
    if (!woman) {
        chosen = chosen.filter(lora => !HERS_ONLY.has(findLoraPreset(lora?.name, lora?.architecture)?.label ?? ''));
    }
    // A LoRA for the scene leads: with one in it, the built-in ones for body details run at half strength. Stacked at full
    // strength they drew Elena's medium breasts large and round in every scene; at half her shape stayed nearer her own,
    // and the scene held either way (four scenes, two seeds, 2026-12-11)
    const role = (/** @type {any} */ lora) => LORA_ROLES[findLoraPreset(lora?.name, lora?.architecture)?.label ?? ''] ?? '';
    if (chosen.some(lora => role(lora) === 'scene')) {
        chosen = chosen.map(lora => (role(lora) === 'body' ? { ...lora, strength: Math.round(lora.strength * 50) / 100 } : lora));
    }
    // More than Kyrune takes: the lowest-ranked go, the rest stay in the list's order
    const room = Math.max(0, max);
    if (chosen.length > room) {
        const keep = new Set(chosen.map((lora, index) => ({ index, rank: loraRank(lora) }))
            .sort((a, b) => a.rank - b.rank || a.index - b.index).slice(0, room).map(item => item.index));
        chosen = chosen.filter((_, index) => keep.has(index));
    }
    const kept = splitTags(prompt);
    const extra = [];
    for (const lora of chosen) {
        for (const tag of loraTriggers(lora.add, tags)) {
            if (![...kept, ...extra].some(own => own.toLowerCase() === tag.toLowerCase())) {
                extra.push(tag);
            }
        }
    }
    const sentence = sentenceStart(kept);
    kept.splice(sentence < 0 ? kept.length : sentence, 0, ...extra);
    return { prompt: extra.length ? kept.join(', ') : String(prompt ?? ''), loras: chosen.map(lora => ({ id: lora.id, strength: lora.strength })) };
}

/**
 * How strongly a LoRA is applied to a prompt, from its "Use when" field; null when it isn't used. Parts split by
 * ";": it's used when the prompt has one of a part's tags, and a part written "tags = number" sets the strength
 * for those tags (a slider: smaller breasts below 0, bigger above), else its own strength. The first part the
 * prompt has decides; a field with no tags is every picture. A strength of 0 leaves it out.
 * @param {LoraChoice} lora
 * @param {string[]} promptTags The prompt's tags
 * @returns {number | null}
 */
export function loraUse(lora, promptTags) {
    const has = new Set((promptTags ?? []).map(tag => String(tag).toLowerCase()));
    const parts = String(lora?.when ?? '').split(';').map((part) => {
        const equals = part.lastIndexOf('=');
        const value = equals < 0 ? '' : part.slice(equals + 1).trim();
        const set = value !== '' && Number.isFinite(Number(value));
        return { tags: splitTags(set ? part.slice(0, equals) : part).map(tag => tag.toLowerCase()), strength: loraStrength(set ? value : lora?.strength) };
    }).filter(part => part.tags.length);
    if (!parts.length) {
        return loraStrength(lora?.strength) || null;
    }
    // "a + b" asks for both tags (athletic build + ass: only with her bottom in view)
    const part = parts.find(({ tags }) => tags.some(tag => tag.split('+').map(word => word.trim()).filter(Boolean).every(word => has.has(word))));
    return part?.strength || null;
}

/**
 * Where a LoRA stands when a picture calls for more than Kyrune takes: your own LoRAs first, then those with a
 * built-in use in LORA_PRESETS' order (the ones that changed pictures the most).
 * @param {LoraChoice} lora
 * @returns {number}
 */
function loraRank(lora) {
    const label = findLoraPreset(lora?.name, lora?.architecture)?.label;
    return label ? LORA_PRESETS.findIndex(preset => preset.label === label) : -1;
}

/**
 * A LoRA's trigger words for a prompt, from its "Add to the prompt" field: parts split by ";", each added always,
 * or, written "tags = triggers", only when the prompt has one of those tags (a grab of her breast gets the breast's
 * trigger, of her ass the ass's).
 * @param {string | undefined} add
 * @param {string[]} promptTags The prompt's tags
 * @returns {string[]}
 */
export function loraTriggers(add, promptTags) {
    const has = new Set((promptTags ?? []).map(tag => String(tag).toLowerCase()));
    return String(add ?? '').split(';').flatMap((part) => {
        const equals = part.indexOf('=');
        if (equals < 0) {
            return splitTags(part);
        }
        return splitTags(part.slice(0, equals)).some(tag => has.has(tag.toLowerCase())) ? splitTags(part.slice(equals + 1)) : [];
    });
}

/** Tags that bare her breasts: the weight LoRAs are only for bare ones, or her bra came off for them */
const BARE_CHEST = ['nude', 'completely nude', 'topless', 'nipples', 'bare breasts', 'breasts out'];
/**
 * A LoRA's "Use when" tags for these poses with her breasts bare: nude + on back, topless + on back…
 * @param {string[]} poses
 * @returns {string}
 */
function whenBare(poses) {
    return poses.flatMap(pose => BARE_CHEST.map(bare => `${bare} + ${pose}`)).join(', ');
}

/** Grabs of each part, as the prompt model tags them, and the Squishy LoRA's triggers for that part */
const SQUISHY_PARTS = [
    ['grabbing another\'s breast, grabbing another\'s breasts, grabbing own breast, grabbing own breasts, hand on another\'s breast, hands on another\'s breast, '
        + 'hands on another\'s breasts, hand on breast, hands on breasts, breast grab, breast hold, groping, guided breast grab, grabbing from behind', 'breast grab, fingers_sinking_in_breast, breast_grab_skindentation'],
    ['grabbing another\'s ass, grabbing own ass, hand on another\'s ass, hands on another\'s ass, ass grab', 'ass grab, fingers_sinking_in_ass, ass_grab_skindentation'],
    ['grabbing another\'s thigh, grabbing own thigh, hand on another\'s thigh, hands on another\'s thighs, thigh grab', 'thigh grab, fingers_sinking_in_thigh, thigh_grab_skindentation'],
];

/**
 * LoRAs known by their name on Kyrune (an upload's id is made from its file) and how they're used: when the key
 * has one, it's put in the LoRA list with these, ready to use. In the order they keep their place when a picture
 * calls for more than Kyrune takes: each was taken out of the full set in turn on 8 scenes with 2 seeds
 * (MiaoMiao Harem 1.6, 2026-12-10), and the ones that changed the most come first. Kyrune caps a strength at ±2.
 * Those `retired` aren't put in the list any more.
 * @type {{ label: string, match: RegExp, architecture: string, when: string, add: string, strength: number, was?: number[], wasWhen?: string[], retired?: boolean }[]}
 */
/** A phone lying flat (on the floor, the bed), not standing up: Fixed View takes it from low down */
const PHONE_LYING = /\b(?:lying|laid|lies|flat|face up)\b[^.]{0,40}\b(?:floor|ground|bed|mattress|carpet|rug)\b/i;
/** A phone set down right by them: Fixed View takes them close, not the room */
const PHONE_NEAR = /\b(?:night ?stand|bedside(?: table)?|foot of the bed|end of the bed|on the bed|coffee table|armrest|(?:beside|next to) (?:us|them|the bed|the couch|the sofa))\b/i;

/**
 * Where the phone itself is: the parts of a description that name it ("Phone propped on the nightstand, Elena lying on
 * the bed" read her lying as the phone, from low down).
 * @param {string} description
 * @returns {string}
 */
function phoneWords(description) {
    return String(description ?? '').split(/[,;.]|\s[—–-]\s/).filter(part => /\b(?:phone|camera|cellphone|smartphone|tripod)\b/i.test(part)).join('. ');
}

/**
 * What the extension knows of a phone set down, for the LoRAs that read it (Fixed View): set down, and lying flat
 * (from low down) or right by them (close).
 * @param {string} description
 * @returns {string[]}
 */
export function phoneSetDown(description) {
    const phone = phoneWords(description);
    return ['phone set down', ...(PHONE_LYING.test(phone) ? ['phone on floor'] : PHONE_NEAR.test(phone) ? ['phone near'] : [])];
}

export const LORA_PRESETS = [
    // Her own view down her body (civitai.com/models/427349, its Anima version): its trigger is the whole phrase,
    // at the strength of the author's examples. Without it, her view of riding him had a second woman on him
    // ...not her view of her hand or mouth on him, where only her hands show: it drew her body at the bottom, and his
    // cock grew out of its crotch (Tsubame putting a condom on John, four of four; without it, four of four right)
    { label: 'Female POV', match: /^fem(?:ale)?[\s_-]*pov/i, architecture: 'anima', strength: 0.7, add: 'female pov looking down her breasts',
        when: 'female pov + handjob, female pov + holding penis, female pov + penis grab, female pov + hand on penis, female pov + fellatio, female pov + licking penis, female pov + deepthroat, female pov + ball licking = 0; female pov',
        wasWhen: ['female pov'] },
    // Fingers sinking into what they grab (civitai.com/models/894348, vAnima): each part has its own triggers. At 0.8
    // the hair drifted greenish; 0.6 squeezed as well
    { label: 'Squishy', match: /squish/i, architecture: 'anima',
        when: SQUISHY_PARTS.map(([tags]) => tags).join(', '), add: SQUISHY_PARTS.map(([tags, triggers]) => `${tags} = ${triggers}`).join('; '), strength: 0.6,
        wasWhen: ['grabbing another\'s breast, grabbing another\'s breasts, grabbing own breast, grabbing own breasts, hand on another\'s breast, hands on another\'s breast, hands on another\'s breasts, hand on breast, hands on breasts, breast grab, breast hold, groping, grabbing another\'s ass, grabbing own ass, hand on another\'s ass, hands on another\'s ass, ass grab, grabbing another\'s thigh, grabbing own thigh, hand on another\'s thigh, hands on another\'s thighs, thigh grab'] },
    // Breasts sagging apart with their weight (civitai.com/models/139131, anima-v4.1, by Hanging Breasts' author).
    // The only one that spread them to the sides when she lies on her back, so it's used lying down. Elsewhere it
    // stretched them bigger (leaning over him they went round as balloons), and in her own view it drew a man in
    // front of her or two pairs (solo focus and pov hands: it's him lying there, under her). At 0.5 they spread as well as at 0.8 and grew less
    { label: 'Sagging Breasts', match: /^sagging[\s_-]*breasts/i, architecture: 'anima',
        // (nor with her chest pressed down: face down, top-down bottom-up)
        when: `flat chest, small breasts, female pov, solo focus + pov hands, prone bone, lying on stomach, on stomach, face down, top-down bottom-up, breasts squished, cum on breasts, penis on breasts, paizuri = 0; ${whenBare(['lying on back', 'on back', 'lying on side', 'on side', 'lying', 'missionary', 'mating press'])}, breasts apart`,
        add: 'sagging breasts, breasts apart', strength: 0.5, was: [0.8],
        wasWhen: [`flat chest, small breasts, female pov, solo focus + pov hands, prone bone, lying on stomach, on stomach, cum on breasts, penis on breasts, paizuri = 0; ${whenBare(['lying on back', 'on back', 'lying on side', 'on side', 'lying', 'missionary', 'mating press'])}, breasts apart`, `flat chest, small breasts, female pov, solo focus + pov hands, prone bone, lying on stomach, on stomach = 0; ${whenBare(['lying on back', 'on back', 'lying on side', 'on side', 'lying', 'missionary', 'mating press'])}, breasts apart`, 'female pov, prone bone, lying on stomach, on stomach = 0; lying on back, on back, lying on side, on side, lying, missionary, mating press, breasts apart',
            'flat chest, small breasts, female pov, solo focus + pov hands, prone bone, lying on stomach, on stomach = 0; lying on back, on back, lying on side, on side, lying, missionary, mating press, breasts apart'] },
    // A slider, perky (below 0) to sagging (civitai.com/models/2533936, its Anima version): breasts with weight,
    // wherever they show; its trigger is breasts. At 1 it hardly showed on MiaoMiao; 2 is the most. Without it,
    // leaning over him her breasts went round as balloons (one seed of two). It draws small ones large, so with
    // them it stays out, as Sagging Breasts does. At 1 instead of 2 nothing came back round on three scenes (on her back,
    // riding, on all fours) and medium breasts stayed nearer medium; the user chose 1 (2026-12-11). Only bare breasts get it (the user's choice, 2026-12-11): dressed, the
    // sagging breasts tag gives large ones their weight. Face down it made them hang instead of squashing against the bed
    { label: 'Breast Gravity', match: /breasts?[\s_-]*gravity|gravity[\s_-]*slider|perky[\s_-]*sagging/i, architecture: 'anima',
        when: 'flat chest, small breasts, prone bone, lying on stomach, on stomach, top-down bottom-up, face down, breasts squished = 0; nipples, areolae, topless, bare breasts, breasts out, exposed breasts, 1girl + nude, 2girls + nude, 1girl + completely nude, 2girls + completely nude', add: 'breasts', strength: 1, was: [2],
        wasWhen: ['flat chest, small breasts, prone bone, lying on stomach, on stomach = 0; nipples, areolae, topless, bare breasts, breasts out, exposed breasts, 1girl + nude, 2girls + nude, 1girl + completely nude, 2girls + completely nude', 'breasts, nipples, cleavage, topless, nude, completely nude, large breasts, huge breasts, gigantic breasts',
            'flat chest, small breasts = 0; nipples, areolae, topless, bare breasts, breasts out, exposed breasts, 1girl + nude, 2girls + nude, 1girl + completely nude, 2girls + completely nude',
            'flat chest, small breasts = 0; breasts, nipples, cleavage, topless, 1girl + nude, 2girls + nude, 1girl + completely nude, 2girls + completely nude, large breasts, huge breasts, gigantic breasts'] },
    // Breasts hanging with their weight on all fours or bent over (civitai.com/models/2558725, anima-v4.1); little
    // style drift (trained by block weight). Without it, leaning over him they went round (one seed of two)
    { label: 'Hanging Breasts', match: /hanging[\s_-]*breasts/i, architecture: 'anima',
        // (not with her chest down on the bed: they pushed out sideways from under her, Bella's test)
        // (nor small breasts, which it made heavy)
        when: `small breasts, flat chest, top-down bottom-up, face down, head on bed, breasts squished, lying on stomach, on stomach, prone bone = 0; hanging breasts, ${whenBare(['all fours', 'doggystyle', 'bent over'])}`, add: 'hanging breasts', strength: 0.8,
        wasWhen: ['hanging breasts, all fours, doggystyle, bent over, top-down bottom-up', `hanging breasts, ${whenBare(['all fours', 'doggystyle', 'bent over', 'top-down bottom-up'])}`,
            `top-down bottom-up, face down, head on bed, breasts squished, lying on stomach, on stomach, prone bone = 0; hanging breasts, ${whenBare(['all fours', 'doggystyle', 'bent over'])}`] },
    // Situational, each only for its own moment; tested on two seeds with and without (2026-12-11, MiaoMiao Harem 1.6).
    // A phone set down takes the room in (civitai.com/models/2923342, V3, made for MiaoMiao 1.6): from where it stands, at
    // furniture height, the act whole; in a side view of prone bone he lay on her instead of hovering above her. On ten
    // set-down scenes 0.5 kept the act big and readable with the room; 0.8 pulled back and centred, but only it gave a
    // phone lying flat on the floor its low angle. Its strength is the distance: 0.3 close to them (the nightstand, the
    // foot of the bed, the coffee table), 0.5 the room, 0.8 far; framing tags hardly moved it. "phone set down", "phone
    // near" and "phone on floor" aren't prompt tags: they're what the extension knows of the camera
    { label: 'Fixed View', match: /fixed[\s_-]*(?:perspective|view)|\bfpv\b/i, architecture: 'anima',
        when: 'phone on floor = 0.8; phone near = 0.3; phone set down', add: 'fixed perspective view; from side = side perspective view', strength: 0.5 },
    // Pulling out right after he came inside her (civitai.com/models/467896, AnimaV5): a string of cum from her to his tip;
    // without it cum only dripped out of her (2 seeds of 2). Its triggers as its page gives them: ctrail_a, pulling out
    // penis, cum string for all, then vtp_a from her pussy, atp_a from her ass, mtp_a from her mouth; 0.8 to 1
    { label: 'Cum Trail', match: /cum[\s_-]*trail|ctrail/i, architecture: 'anima',
        when: ['pulling out', 'pulling out penis'].flatMap(out => ['cum in pussy', 'cumdrip', 'cum string', 'cum in ass', 'cum in mouth'].map(cum => `${out} + ${cum}`)).join(', '),
        add: 'ctrail_a, pulling out penis, penis, cum string; cum in pussy, cumdrip = vtp_a, after sex; cum in ass = atp_a, after anal; cum in mouth = mtp_a, after oral',
        strength: 0.9 },
    // Her wetness (civitai.com/models/540855, v1.0 anima): the tag alone barely showed; with it her pussy glistened and
    // flushed (two scenes, two seeds, 2026-12-12). Not "Pussy Juice Extraction", another upload. It also blows her
    // breasts up, even at 0.35 (Ayla and Sofia riding him, two seeds each), so only where her pussy is the picture
    // Better pussy and anus (civitai.com/models/2441235, v2.0 Anima; the user's upload is "PS1"): no trigger, 0.7 to 1
    // by its author and lower beside other LoRAs, helped by "vulva" in the prompt. Where her pussy is in the picture:
    // in the doggy test (2026-12-17) at 0.6 and 0.7 her lips wrapped round him instead of sitting beside him
    // Ass ripple (civitai.com/models/2634049, Anima 1.0; the user's upload "SSRipple"): her bottom rippling with the impact
    // of his thrust, trained on stills, with a trigger per view that roughSex adds (Ripple doggystyle POV / sideview,
    // Ripple pronebone POV / sideview, Ripple reverse cowgirl, Ripple standing doggystyle). Not the retired one (2625147),
    // which showed nothing in a still. For rough sex: the user wanted the impact of each thrust (2026-12-17). With
    // Fucked Senseless it turned the man brown and her greyer at 0.8 (his hands 0.64 bright without, 0.38 with): 0.6
    { label: 'Thrust Ripple', match: /\bss[\s_-]*ripple\b|^ass[\s_-]*ripple[\s_-]*$/i, architecture: 'anima',
        when: 'ass ripple', strength: 0.6, was: [0.8] },
    // Rough Sex / Fucked Senseless (civitai.com/models/1332917, Anima version; the user's upload "Fsenseless"): the
    // pounded look of rough sex; FSSV1 its trigger. 0.5: higher, it browned him, greyed her and tinted condoms green
    { label: 'Fucked Senseless', match: /fsenseless|fucked[\s_-]*sens(?:e)?less|fucked[\s_-]*silly/i, architecture: 'anima',
        when: 'rough sex', add: 'FSSV1, fucked senseless', strength: 0.5, was: [0.8] },
    // Vacuum Rimjob (civitai.com/models/2753299, Anima; the user's upload "Anning"): her mouth on his ass, him on his back
    // with his knees up or bent forward; "rimming, tongue" shows her tongue, about 1 by its author. Him on her is the
    // Anilingus one. 6 of its 104 training images are tagged shota: the child negatives stay
    { label: 'Her Rimming', match: /^anning$|vacuum[\s_-]*(?:anilingus|rimjob)/i, architecture: 'anima',
        when: 'sucking anus, anilingus + penis, anilingus + testicles, anilingus + handjob', add: 'sucking anus, rimming, tongue', strength: 1 },
    // Pussy grip and anal grip (civitai.com/models/2631313, v1.0 Anima; the user's upload "PA Grip"): her flesh clinging
    // round his cock as he's inside her, where it shows; its triggers are the tags (pussy grip, anal grip; "extremely"
    // for puffier). At 0.8 on the doggy test (2026-12-17) it gripped him where PS1 only wrapped. About 14 of its ~230
    // training images are tagged loli: the pictures came out as the same adult women, and the child negatives stay
    { label: 'Pussy Grip', match: /pussy[\s_-]*grip|anal[\s_-]*grip|^pa[\s_-]*grip$/i, architecture: 'anima',
        when: 'pussy grip, anal grip, extremely pussy grip, extremely anal grip', strength: 0.8 },
    // Silhouette Sex (civitai.com/models/830722, v1.0 Anima; the user's upload "Silouhette s 2"): the two of them as dark
    // shapes against a lit curtain or window. The plain model already did the lamp-lit curtain; against a night window it
    // made the couple whole and clean where the plain one drew a giant man reaching in (2026-12-17). Its author: 0.6 to
    // 1; at 0.8 it softened the act toward an embrace, so 0.7
    { label: 'Silhouette Sex', match: /silouhette|silhouette[\s_-]*sex/i, architecture: 'anima',
        when: 'silhouette + sex, silhouette + vaginal, silhouette + standing sex, silhouette + sex from behind, silhouette + cowgirl position, silhouette + fellatio', strength: 0.7 },
    // Anilingus, anal licking (civitai.com/models/1585875; the user's upload "Anningulus Male POV Anima"): him licking her,
    // AnilingusSP its trigger; its author: no "anal" or "anus" in the prompt, or his tongue drifts off. Her on him (his
    // cock or her hand on it in the picture) isn't this one
    { label: 'Anilingus', match: /ann?ing?ulus|anilingus|rim[\s_-]*job/i, architecture: 'anima',
        when: 'handjob, fellatio, penis, testicles, licking penis = 0; anilingus', add: 'AnilingusSP', strength: 0.8 },
    // (its author says it can garble limbs in sex, so with him inside her Pussy Grip takes over)
    { label: 'Better Pussy', match: /^ps1$|better[\s_-]*pussy|pussy[\s_-]*(?:and|&)[\s_-]*anus/i, architecture: 'anima',
        when: 'pussy grip, anal grip = 0; pussy, spread pussy, pussy focus, vulva, cum in pussy, cumdrip, anus, spread anus, presenting', add: 'vulva', strength: 0.7,
        wasWhen: ['pussy, spread pussy, pussy focus, vulva, pussy juice on penis, cum in pussy, cumdrip, anus, presenting',
            'pussy grip, anal grip = 0; pussy, spread pussy, pussy focus, vulva, cum in pussy, cumdrip, anus, presenting'] },
    { label: 'Pussy Juice', match: /^p(?:ussy)?[\s_-]*juice(?![\s_-]*extraction)/i, architecture: 'anima',
        when: 'spread pussy, pussy focus', add: 'pussy juice', strength: 0.6, was: [1, 0.7],
        wasWhen: ['pussy juice, wet pussy, pussy juice trail, pussy juice drip', 'pussy juice drip, pussy juice trail = 0.85; wet pussy = 0.7; pussy juice = 0.5'] },
    // Sweat (civitai.com/models/1335716, v8.0 Anima): a real sheen over her whole body in sex, which the tags alone
    // barely gave (the same test); its trigger is @sweat. Not a sweater
    { label: 'Sweat', match: /\bsweat(?!er)|steamy|musky/i, architecture: 'anima',
        when: 'very sweaty = 0.8; sweaty = 0.6; sweat = 0.35', add: '@sweat; sweaty = sweaty; very sweaty = very sweaty', strength: 0.6,
        was: [0.8], wasWhen: ['very sweaty = 1; sweat, sweaty, glistening skin'], wasAdd: ['@sweat, sweaty'] },
    // The used condom still on his cock as he pulls out (civitai.com/models/2238596): without it condoms lay around the bed
    { label: 'Used Condom', match: /used[\s_-]*condom/i, architecture: 'anima',
        when: 'used condom on penis, condom on penis + used condom', add: 'used condom on penis', strength: 0.8 },
    // Cum bubbles (the user's upload "Cbubble Anima", trigger cum bubbles): few bubbles as such, but the cum comes out
    // glossier and see-through where it thins, the user's call (in her mouth, on her face and creampies, MiaoMiao at 1.0,
    // two women and two seeds each; at 1.3 no better). Not a scene of its own, so the body ones keep their strength;
    // not as he pulls out, where Cum Trail leads and a gooier look broke the scene
    { label: 'Cum Bubbles', match: /^c(?:um)?[\s_-]*bubbles?(?![a-z])/i, architecture: 'anima',
        when: 'pulling out, pulling out penis = 0; cum in mouth, cum on tongue, facial, cum on face, cum in pussy, creampie, cumdrip, cum overflow',
        add: 'cum bubbles', strength: 1 },
    // Footjob in his view (civitai.com/models/1607171): without it his cock rose from between her thighs, her legs impossible
    { label: 'Footjob POV', match: /footjob/i, architecture: 'anima', when: 'female pov = 0; pov + footjob', add: 'footjob, male pov', strength: 1 },
    // His hand up under her top on her breast (civitai.com/models/1452533): without it his hand stayed on the sweater
    { label: 'Hand Under', match: /hand[\s_-]*under|under[\s_-]*clothes/i, architecture: 'anima',
        when: 'hand under clothes, hand under shirt, groping under clothes', add: 'breast grab, hand under clothes', strength: 1 },
    // Her sitting on his face, seen from below (civitai.com/models/1392895, v4.0 Anima): closer, her thighs either side
    { label: 'Facesit POV', match: /face[\s_-]*sit/i, architecture: 'anima',
        when: 'female pov = 0; pov + facesitting, pov + sitting on face', add: '@facesittingpov, from below, looking down at viewer', strength: 1 },
    // Her hand pressing his onto her breast, through his eyes (civitai.com/models/853272): her hand over his on 2 of 2;
    // in a wider photo it didn't show
    { label: 'Guided Grab', match: /guided[\s_-]*(?:breast[\s_-]*)?grab/i, architecture: 'anima', when: 'pov + guided breast grab', add: 'guided breast grab', strength: 0.8 },
    // Her head over the edge of the bed for his cock (civitai.com/models/461245): from the side, in her mouth on 2 of 2 (1
    // without); through his eyes it put him at her forehead either way, so not there
    { label: 'Over the Edge', match: /over[\s_-]*(?:the[\s_-]*)?edge/i, architecture: 'anima',
        when: `pov = 0; ${['upside-down', 'upside down'].flatMap(down => ['fellatio', 'irrumatio', 'deepthroat'].map(act => `${down} + ${act}`)).join(', ')}`,
        add: 'upside-down head, head off edge of bed', strength: 0.7 },
    // Her tongue on his balls (civitai.com/models/2440417): from the side 2 of 2; through his eyes she licked the tip 6 of 6,
    // with or without it
    { label: 'Ball Lick', match: /ball[\s_-]*lick/i, architecture: 'anima', when: 'pov = 0; licking testicles, testicle sucking', add: 'balllicking, penis on face', strength: 1 },
    // Her hand guiding his cock into her (civitai.com/models/619646): 2 of 2, none without it
    { label: 'Guided Pen', match: /guided[\s_-]*pen/i, architecture: 'anima', when: 'guided penetration', add: 'guided penetration, penis', strength: 0.8 },
    // What reaches towards the camera, near and big (civitai.com/models/2837463, v0.0.1): its trigger is foreshortening.
    // A glass held out to the viewer was set down on the bed without it (two seeds of two), though the writer tagged
    // reaching towards viewer and foreshortening; with it at 0.8 it was held out. Plain selfies and his view of sex hardly
    // changed; in her own view her breasts grew with it, and his view of her on her back turned her round. So it's only
    // for something reaching out or a dramatic angle, as the user chose (2026-12-11, MiaoMiao Harem 1.6)
    { label: 'Foreshortening', match: /foreshorten/i, architecture: 'anima',
        when: 'female pov, on back, lying on back, missionary, lying = 0; reaching towards viewer, outstretched arm, outstretched hand, reaching out, hand towards viewer, '
            + 'incoming hug, foreshortening, fisheye, perspective, low angle, high angle, dynamic angle, extreme angle, worm\'s-eye view, dutch angle',
        add: 'foreshortening', strength: 0.8 },
    // No longer added by themselves (2026-12-11, taken out one at a time of real chat scenes, then all six at once): the
    // pictures were as good or better without them. With Ripple and Ass Grab her bottom came out huge and her face out
    // of frame; the others changed next to nothing. Added by hand, they still come with their fields
    // A hand grabbing her bottom (civitai.com/models/2906062, V1): its trigger is Grab_butt; its author saw glitches
    // near 1. With Squishy, his view from behind came straight on with both hands on her, not from the side;
    // her face still showed when she looked back, and without it her bottom swelled
    { label: 'Ass Grab', match: /ass[\s_-]*grab|grab[\s_-]*butt/i, architecture: 'anima', retired: true,
        when: SQUISHY_PARTS[1][0], add: 'Grab_butt', strength: 0.5 },
    // A slider for pubic hair (civitai.com/models/2521709, its Anima version); no trigger. At 1 a full bush, at -1
    // none at all; 0.5 drew the same as the tag alone, so trimmed hair is left to the prompt
    { label: 'Pubic hair slider', match: /^p[\s_-]*hair|pubic[\s_-]*hair/i, architecture: 'anima', retired: true,
        when: 'excessive pubic hair, hairy pussy, bushy pubic hair, thick pubic hair = 1; shaved pussy, hairless pussy, no pubic hair = -1', add: '', strength: 0 },
    // A slider for breast size (civitai.com/models/2100839, its Anima version), smaller below 0; no trigger. The
    // breast LoRAs together drew large as huge: -1.2 brought it back to the model's own large (-2 hardly further).
    // Medium a little; small breasts came out small without it
    { label: 'Breast size slider', match: /^b[\s_-]*slider|breasts?[\s_-]*(?:size[\s_-]*)?slider/i, architecture: 'anima', retired: true,
        when: 'large breasts = -1.2; medium breasts = -0.7', add: '', strength: 0 },
    // A slider for the size of her bottom (civitai.com/models/2524206, AnimaV2), flatter below 0; no trigger. The
    // LoRAs together made a slim woman's bottom huge in prone bone: -1 brought it back; from behind or bent over it
    // changed little. Only with her bottom in view (tag + ass)
    { label: 'Butt slider', match: /(?:butt|ass|booty)[\s_-]*slider/i, architecture: 'anima', retired: true,
        when: 'flat ass + ass, small ass + ass = -2; athletic build + ass, slim + ass, toned + ass, petite + ass, skinny + ass = -1; large ass + ass, huge ass + ass = 1',
        add: '', strength: 0 },
    // Nipples drawn in detail (civitai.com/models/2385403, AnimaB1-NP52i): its trigger is nipples, wherever they
    // show. A little more defined; standing, it gave her breasts about as much weight as Breast Gravity alone
    { label: 'Nipple', match: /nipple/i, architecture: 'anima', retired: true,
        when: 'nipples, areolae, large areolae, puffy nipples, nipple tweak, breasts out, topless', add: 'nipples', strength: 0.6 },
    // Her bottom pressed up and rippling as he thrusts from behind (civitai.com/models/2625147, v0.2.3): ar_v02 is
    // its trigger for one ripple. No ripple showed in a still picture, so it goes first when there's no room
    { label: 'Ass Ripple', match: /(?:ass|butt)[\s_-]*ripple/i, architecture: 'anima', retired: true,
        when: 'doggystyle, sex from behind, prone bone, reverse cowgirl position, ass ripple', add: 'ass ripple, ar_v02', strength: 0.8 },
];

/** What each built-in LoRA does: sets the scene (an act, a moment), or shapes a body detail */
/** Built-in LoRAs for a woman's body, left out of a picture with no woman in it */
const HERS_ONLY = new Set(['Breast Gravity', 'Sagging Breasts', 'Hanging Breasts', 'Pussy Juice', 'Female POV', 'Breast size slider', 'Nipple', 'Pubic hair slider']);

const LORA_ROLES = {
    'Cum Trail': 'scene', 'Used Condom': 'scene', 'Footjob POV': 'scene', 'Hand Under': 'scene', 'Facesit POV': 'scene', 'Guided Grab': 'scene',
    'Over the Edge': 'scene', 'Ball Lick': 'scene', 'Guided Pen': 'scene',
    'Breast Gravity': 'body', 'Sagging Breasts': 'body', 'Hanging Breasts': 'body', 'Squishy': 'body',
};

/**
 * A LoRA's built-in use, by its name and architecture; null when there's none.
 * @param {string} name A Kyrune LoRA's name
 * @param {string} [architecture] Its architecture, when known
 * @returns {{ label: string, when: string, add: string, strength: number } | null}
 */
export function findLoraPreset(name, architecture = '') {
    const found = LORA_PRESETS.find(preset => preset.match.test(String(name ?? '').trim()) && (!architecture || preset.architecture === architecture));
    return found ? { label: found.label, when: found.when, add: found.add, strength: found.strength } : null;
}

/**
 * The LoRA list on another key (a new Kyrune account): an entry whose id the key doesn't have is pointed at the
 * key's LoRA of the same name, else the one with the same built-in use, keeping its own strength, tags and
 * triggers. An upload's id comes from its file, so the same file keeps its id on any account; this is for
 * another version or file of it.
 * @param {{ id: string, name: string, architecture?: string }[] | null | undefined} available Kyrune's list for the key
 * @param {LoraChoice[] | null | undefined} added The LoRA list
 * @returns {{ loras: LoraChoice[], relinked: string[] }} relinked: the names now used
 */
export function relinkLoras(available, added) {
    const list = Array.isArray(available) ? available.filter(lora => lora?.id) : [];
    const loras = Array.isArray(added) ? added : [];
    const ids = new Set(list.map(lora => String(lora.id)));
    if (!list.length || loras.every(lora => !lora?.id || ids.has(String(lora.id)))) {
        return { loras, relinked: [] };
    }
    const taken = new Set(loras.map(lora => String(lora?.id ?? '')).filter(id => ids.has(id)));
    const fits = (lora, item) => !taken.has(String(item.id)) && (!lora.architecture || !item.architecture || item.architecture === lora.architecture);
    const nameOf = value => String(value ?? '').trim().toLowerCase();
    const relinked = [];
    return {
        loras: loras.map((lora) => {
            if (!lora?.id || ids.has(String(lora.id))) {
                return lora;
            }
            const label = findLoraPreset(lora.name, lora.architecture)?.label;
            const match = list.find(item => fits(lora, item) && nameOf(lora.name) && nameOf(item.name) === nameOf(lora.name))
                ?? (label ? list.find(item => fits(lora, item) && findLoraPreset(item.name, item.architecture)?.label === label) : undefined);
            if (!match) {
                return lora;
            }
            taken.add(String(match.id));
            relinked.push(match.name);
            return { ...lora, id: String(match.id), name: match.name };
        }),
        relinked,
    };
}

/** Whether a built-in LoRA isn't put in the list any more */
function isRetired(label) {
    return LORA_PRESETS.some(preset => preset.label === label && preset.retired);
}

/**
 * The list without the built-in LoRAs that aren't added any more, when they still are as they were put in: one whose
 * fields someone changed stays.
 * @param {any[]} added The LoRAs in the list
 * @returns {{ loras: any[], dropped: string[] }} dropped: the names of those taken out
 */
export function dropRetiredLoras(added) {
    const dropped = [];
    const loras = (Array.isArray(added) ? added : []).filter((lora) => {
        const preset = findLoraPreset(lora?.name, lora?.architecture);
        const untouched = preset && isRetired(preset.label) && lora.when === preset.when && lora.add === preset.add && Number(lora.strength) === preset.strength;
        if (untouched) {
            dropped.push(lora.name);
        }
        return !untouched;
    });
    return { loras, dropped };
}

/**
 * The key's LoRAs with a built-in use that aren't in the list yet, as list entries; none that was taken out of it.
 * @param {{ id: string, name: string, architecture?: string, category?: string }[] | null | undefined} available Kyrune's list for the key
 * @param {LoraChoice[] | null | undefined} added The LoRA list
 * @param {string[]} [removed] Ids taken out of the list, which stay out
 * @returns {LoraChoice[]}
 */
export function presetLoras(available, added, removed = []) {
    const skip = new Set([...(Array.isArray(added) ? added : []).map(lora => String(lora?.id ?? '')), ...(Array.isArray(removed) ? removed : []).map(String)]);
    const found = [];
    for (const lora of Array.isArray(available) ? available : []) {
        const preset = lora?.id && !skip.has(String(lora.id)) ? findLoraPreset(lora.name, lora.architecture) : null;
        if (preset && !isRetired(preset.label)) {
            skip.add(String(lora.id));
            found.push({ id: String(lora.id), name: lora.name, architecture: lora.architecture ?? '', category: lora.category ?? '', strength: preset.strength, when: preset.when, add: preset.add });
        }
    }
    return found;
}

/**
 * Built-in LoRAs whose strength is still a default the preset has since changed (Sagging Breasts was added at 0.8,
 * then lowered to 0.5) get the new one, and those whose "Use when" still is an earlier default get the new tags; what
 * someone set themselves stays.
 * @param {any[]} added The LoRAs in the list
 * @returns {{ loras: any[], updated: string[] }} updated: the names of those changed
 */
export function updatePresetLoras(added) {
    const updated = [];
    const loras = (Array.isArray(added) ? added : []).map((lora) => {
        const label = findLoraPreset(lora?.name, lora?.architecture)?.label;
        const preset = LORA_PRESETS.find(item => item.label === label);
        if (!preset) {
            return lora;
        }
        // Each entry is looked at once for each set of built-in values: one set back to an old value by hand stays
        const checked = `${preset.strength}|${preset.when ?? ''}|${preset.add ?? ''}`;
        if (lora.presetChecked === checked) {
            return lora;
        }
        const old = Number(lora?.strength);
        const stronger = preset.was?.includes(old) && old !== preset.strength;
        const when = preset.wasWhen?.includes(String(lora?.when ?? '').trim());
        const add = preset.wasAdd?.includes(String(lora?.add ?? '').trim());
        if (stronger || when || add) {
            updated.push(lora.name);
        }
        return { ...lora, ...(stronger ? { strength: preset.strength } : {}), ...(when ? { when: preset.when } : {}), ...(add ? { add: preset.add } : {}), presetChecked: checked };
    });
    return { loras, updated };
}

/** Words that ask for a photo or 2.5D look, in a prompt, the style tags or a model's name ("RealSkin", "3D") */
const REAL_LOOK = /(?:^|[^a-z])(?:real|photo|3d|2\.5d|semi-real)/i;

/**
 * Negative tags that keep an anime model's picture drawn: with no face in it (her own view) or a hairy, bearded
 * man, it drifts into a 2.5D, half-photo look. None when the prompt, the style tags or the model ask for that look,
 * or the negative already has them.
 * @param {{ prompt?: string, negative?: string, styleTags?: string, model?: string }} picture model: the model's name
 * @returns {string[]}
 */
export function getRealismGuards({ prompt = '', negative = '', styleTags = '', model = '' } = {}) {
    if ([prompt, styleTags, model].some(text => REAL_LOOK.test(String(text ?? '')))) {
        return [];
    }
    const own = splitTags(negative).map(tag => tag.toLowerCase());
    return ['realistic', 'photorealistic', '3d'].filter(tag => !own.includes(tag));
}

/**
 * Works out a picture's file format from its first bytes, falling back to what the source reported.
 * @param {string} base64 Picture data in base64
 * @param {string} [fallback] Format reported by the source
 * @returns {string} File extension
 */
export function getImageFormat(base64, fallback) {
    if (base64.startsWith('iVBORw0KGgo')) return 'png';
    if (base64.startsWith('/9j/')) return 'jpg';
    if (base64.startsWith('UklGR')) return 'webp';
    const reported = String(fallback || '').toLowerCase().replace('jpeg', 'jpg');
    return ['png', 'jpg', 'webp'].includes(reported) ? reported : 'png';
}

/**
 * A readable message from a Kyrune error response (RFC 9457 problem or { error, message }).
 * @param {string} text Response body
 * @param {number} status HTTP status
 * @param {string} [statusText]
 * @returns {string}
 */
export function readKyruneError(text, status, statusText = '') {
    let data = null;
    try {
        data = JSON.parse(text);
    } catch {
        // Not JSON; use the text
    }
    const message = data?.detail || data?.message || data?.title || data?.error || String(text ?? '').slice(0, 300) || statusText || `HTTP ${status}`;
    const details = [data?.code, data?.permission].filter(Boolean).join(': ');
    const hint = status === 401 ? ' Check the Kyrune key in Phone Photos settings.' : '';
    return `Kyrune: ${message}${details ? ` (${details})` : ''}.${hint}`.replace(/\.\./g, '.');
}
