// Pure helpers for Phone Photos. No SillyTavern or DOM access here, so they can be tested in Node.

export const KINDS = ['photo', 'selfie', 'screenshot'];

/**
 * A photo marker as characters write it: [📷 Photo: description], [📷 Selfie: …], [📷 Screenshot: …].
 * In rendered HTML the description may contain tags such as <q> or <em>, which [^\]] still allows.
 * Use only through matchAll/replace, which handle the global flag's lastIndex.
 */
const MARKER = /\[\s*(?:📷|📸)️?\s*(photo|selfie|screenshot)\s*:\s*([^\]]+?)\s*\]/giu;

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
        const kind = match[1].toLowerCase();
        const description = match[2].trim();
        return { index, kind, description, key: makeKey(kind, description) };
    });
}

/**
 * Replaces each photo marker in rendered message HTML with what render returns.
 * @param {string} html Rendered message HTML
 * @param {(marker: Marker, original: string) => string} render
 * @returns {string}
 */
export function replaceMarkersInHtml(html, render) {
    let index = 0;
    return String(html).replace(MARKER, (original, kindText, descriptionHtml) => {
        const kind = kindText.toLowerCase();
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

export const FREQUENCIES = ['off', 'sometimes', 'often'];

/**
 * How each model family wants its prompt: tags, tags plus a sentence, or plain sentences,
 * and the quality tags it was trained with.
 */
export const STYLE_PRESETS = Object.freeze({
    illustrious: {
        label: 'Illustrious',
        format: 'tags',
        quality: 'masterpiece, best quality, amazing quality, very aesthetic, absurdres',
        negative: 'lowres, worst quality, bad quality, bad anatomy, bad hands, extra fingers, missing fingers, jpeg artifacts, signature, watermark, username, text',
    },
    noob: {
        label: 'NoobAI',
        format: 'tags',
        quality: 'masterpiece, best quality, newest, absurdres, highres',
        negative: 'worst quality, low quality, old, early, lowres, bad anatomy, bad hands, extra fingers, signature, username, logo, watermark, text',
    },
    pony: {
        label: 'Pony',
        format: 'tags',
        quality: 'score_9, score_8_up, score_7_up',
        negative: 'score_6, score_5, score_4, worst quality, low quality, bad anatomy, bad hands, watermark, text',
    },
    anima: {
        label: 'Anima',
        format: 'hybrid',
        quality: 'masterpiece, best quality',
        negative: 'worst quality, low quality, blurry, jpeg artifacts, bad anatomy, bad hands, watermark, text',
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

/**
 * Reads the "other people" box: one person per line, "Name: looks".
 * @param {string} text
 * @returns {{ name: string, looks: string }[]}
 */
export function parseCastText(text) {
    return String(text ?? '').split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .map(line => {
            const colon = line.indexOf(':');
            return colon > 0 ? { name: line.slice(0, colon).trim(), looks: line.slice(colon + 1).trim() } : null;
        })
        .filter(person => person && person.name && person.looks);
}

/**
 * @param {{ name: string, looks: string }[]} cast
 * @returns {string}
 */
export function formatCastText(cast) {
    return (Array.isArray(cast) ? cast : []).map(person => `${person.name}: ${person.looks}`).join('\n');
}

/**
 * The people whose looks a picture needs: the photographer for selfies or when named, and anyone else
 * from the cast whose name is in the description.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @param {{ characterName: string, looks: string, cast: { name: string, looks: string }[] }} people
 * @returns {{ name: string, looks: string }[]}
 */
export function getPeopleInPicture(marker, { characterName, looks, cast }) {
    const people = [];
    if (looks && isAboutCharacter(marker, characterName)) {
        people.push({ name: characterName, looks });
    }
    for (const person of cast ?? []) {
        if (person.name !== characterName && mentionsName(marker.description, person.name)) {
            people.push(person);
        }
    }
    return people;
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
 * Starts a tag prompt with the required tags, in their order, followed by the prompt's other tags.
 * Saved looks then always make it in, and always in the same place, even if the chat model
 * reworded, dropped or reordered some.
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

/**
 * The avoid tags that the prompt doesn't ask for. A character's avoid list can clash with someone else
 * in the same picture (her "black hair" against his), and the prompt should win.
 * @param {string} avoid Comma-separated tags
 * @param {string} prompt
 * @returns {string}
 */
export function dropConflictingTags(avoid, prompt) {
    return splitTags(avoid).filter(tag => !mentionsName(prompt, tag)).join(', ');
}

/**
 * Builds the request that asks the chat model to turn a photo description into an image prompt.
 * @param {{ marker: Pick<Marker, 'kind' | 'description'>, photographer: string, cast: { name: string, looks: string }[], style: string }} options
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildWriterRequest({ marker, photographer, cast, style }) {
    const format = STYLE_PRESETS[style]?.format ?? 'tags';
    const formatRules = {
        tags: 'Write comma-separated Danbooru tags. Start with the people count (1girl, 1boy, 1girl 1boy, 2girls, no humans), '
            + 'then each person\'s looks, clothes, pose and expression, then the setting, lighting and framing (selfie, upper body, full body, from above, from side).',
        hybrid: 'Write comma-separated Danbooru tags: the people count first (1girl, 1boy, no humans), then looks, clothes, pose, setting and framing. '
            + 'End with one short plain sentence describing the scene.',
        natural: 'Write 2 to 4 plain sentences describing a realistic smartphone photo: who is in it and how they look '
            + '(turn the cast\'s tag-style looks into natural description), clothes, pose, expression, setting, lighting and camera angle. No tags and no lists.',
    }[format];

    const systemPrompt = [
        'You write prompts for an image model from a photo described in a texting roleplay. Reply with the prompt only, with no explanations, quality tags, score tags or artist names.',
        formatRules,
        'Everyone is an adult.',
        'For each person in the photo who is in the cast list, use their looks exactly as given, without dropping or changing any of them. '
            + 'For anyone else, give their gender, adult age, hair and other visible traits from the description.',
        `Selfie: ${photographer} takes it of themself, holding the phone at arm's length or in a mirror. `
            + `Photo: taken by ${photographer}, who is not in it unless the description says so. `
            + 'Screenshot: show only the photo or picture inside it (such as a profile picture); no phone, no app screen, no text.',
    ].join('\n');

    const castLines = (cast ?? []).map(person => `- ${person.name}: ${person.looks}`).join('\n');
    const kindLabel = marker.kind[0].toUpperCase() + marker.kind.slice(1);
    const prompt = `Cast:\n${castLines || '(none)'}\n\nPhotographer: ${photographer}\nKind: ${kindLabel}\nDescription: ${marker.description}\n\nPrompt:`;
    return { systemPrompt, prompt };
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
    text = text.replace(/^prompt\s*:\s*/i, '').trim();
    if (format !== 'natural') {
        // Lines and commas both separate tags; drop the empty ones a trailing comma leaves
        text = text.split(/[\n,]/).map(tag => tag.trim()).filter(Boolean).join(', ');
    } else {
        text = text.replace(/\s*\n\s*/g, ' ');
    }
    text = text.replace(/^["'“]|["'”]$/g, '').trim();
    if (!text || text.length > 1500 || /^(i can(no|')?t|i'm sorry|sorry|i won'?t|i am unable|as an ai)/i.test(text)) {
        return null;
    }
    return text;
}

/**
 * The prompt used when the chat model doesn't write one: looks, the kind's tags and the description.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @param {{ people: { name: string, looks: string }[], kindTags?: string, style: string }} options
 * @returns {string}
 */
export function buildFallbackPrompt(marker, { people, kindTags = '', style }) {
    const format = STYLE_PRESETS[style]?.format ?? 'tags';
    if (format === 'natural') {
        const looks = people.map(person => `${person.name}: ${person.looks}.`).join(' ');
        return [`A smartphone photo. ${marker.description}.`, looks].filter(Boolean).join(' ').replace(/\.\./g, '.');
    }
    return [...people.map(person => person.looks), kindTags, marker.description]
        .map(part => String(part).trim().replace(/^,+|,+$/g, '').trim())
        .filter(Boolean)
        .join(', ');
}

/**
 * Puts the model family's quality tags, then the user's style tags, in front of a prompt.
 * @param {string} prompt
 * @param {string} style Model type, or '' for no quality tags
 * @param {string} [styleTags] Tags for every picture, such as "semi-realistic"
 * @returns {string}
 */
export function addQualityTags(prompt, style, styleTags = '') {
    const quality = STYLE_PRESETS[style]?.quality ?? '';
    return [quality, styleTags, prompt].map(part => String(part ?? '').trim().replace(/^,+|,+$/g, '').trim()).filter(Boolean).join(', ');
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
 * The reminder added to the prompt so the character sends photos on their own.
 * "sometimes" only reminds when no photo was sent recently; "often" always does.
 * @param {string} frequency One of FREQUENCIES
 * @param {{ characterName: string, userName: string, recentPhoto: boolean }} options
 * @returns {string} Empty when no reminder is needed
 */
export function buildNudge(frequency, { characterName, userName, recentPhoto }) {
    const howTo = 'as [📷 Selfie: description] or [📷 Photo: description], describing only what can be seen: clothes, place, pose, expression, framing.';
    if (frequency === 'often') {
        return `[Photos: ${characterName} loves sending photos. While texting ${userName}, whenever there is something to show (an outfit, a place, a moment), ${characterName} sends one ${howTo}]`;
    }
    if (frequency === 'sometimes' && !recentPhoto) {
        return `[Photos: ${characterName} hasn't sent ${userName} a photo in a while. If ${characterName} is texting and something is worth showing (an outfit, a place, a moment), ${characterName} can send one ${howTo}]`;
    }
    return '';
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
    const label = photo.kind === 'photo' ? 'Photo' : photo.kind === 'screenshot' ? 'Screenshot' : 'Selfie';
    const description = String(photo.description).replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
    const marker = `[📷 ${label}: ${description}]`;
    const body = String(text ?? '').replace(/\s+$/, '');

    const stamps = [...body.matchAll(/\*\*\[([^\]\n]+?) (\d{1,2}):(\d{2})\]\*\*/g)];
    const last = stamps.at(-1);
    if (!last) {
        return `${body}\n\n${marker}`;
    }

    const minutes = (Number(last[2]) * 60 + Number(last[3]) + 1) % (24 * 60);
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return `${body}\n\n**[${last[1]} ${time}]** ${marker}`;
}

/** Words that suggest a photo was taken upright: one person, an outfit, a mirror shot */
const PORTRAIT_HINTS = /\b(full[ -]?body|mirror|outfit|dress|standing|portrait|close[ -]?up|face)\b/i;

/** Words that suggest a wide photo: a view or a scene with room in it */
const LANDSCAPE_HINTS = /\b(panorama|panoramic|landscape|skyline|scenery|horizon|sunset|sunrise|beach|street|city|crowd|group|everyone|room|kitchen|table|plates|dinner|restaurant|view|wide[ -]?(shot|angle))\b/i;

/**
 * Whether a picture should be portrait or landscape. Selfies and screenshots are taken with the phone
 * upright; photos are too, unless the description suggests a wide scene.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @returns {'portrait' | 'landscape'}
 */
export function chooseOrientation(marker) {
    if (marker.kind !== 'photo') {
        return 'portrait';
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

/** The order looks are written in, so every picture of a person gets the same tags in the same place */
export const LOOKS_ORDER = 'people count (1girl or 1boy), adult woman or adult man (mature female or mature male if over 40), '
    + 'hair colour, hair length, hair style, eye colour, skin tone, face details (freckles, mole, glasses, beard, stubble), '
    + 'build and height, then for women breast size (small breasts, medium breasts, large breasts or huge breasts) and hips, '
    + 'for men physique (slim, toned, muscular, broad shoulders), then tattoos, piercings and scars';

/**
 * Builds the request that asks the chat model to write looks for a character and the people around them,
 * from the card's text.
 * @param {{ name: string, description?: string, personality?: string, scenario?: string, lore?: string }} card
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildLooksRequest({ name, description = '', personality = '', scenario = '', lore = '' }) {
    const systemPrompt = [
        'You turn a roleplay character card into Danbooru tags that an image model uses to draw the same people every time.',
        'Everyone is an adult. Use only what the text says or clearly implies (age, nationality, job, build); where the text says nothing, choose one plain, specific trait rather than leaving it out.',
        `Write looks in this order: ${LOOKS_ORDER}.`,
        'Looks are permanent features only: no clothes, accessories that come off, expressions, poses, places or quality tags.',
        'Reply in exactly this format and nothing else:',
        'Looks: <tags for the main character>',
        'Avoid: <tags the image model must not draw for the main character: anything that makes them look younger, and traits opposite to their looks>',
        'Other people:',
        '<Name>: <tags>  (one line for each other recurring person the text describes; write "none" if there are none)',
    ].join('\n');

    const sections = [
        ['Main character', name],
        ['Description', description],
        ['Personality', personality],
        ['Scenario', scenario],
        ['Lorebook', lore],
    ].filter(([, text]) => String(text ?? '').trim())
        .map(([title, text]) => `${title}:\n${String(text).trim()}`);
    return { systemPrompt, prompt: `${sections.join('\n\n')}\n\nTags:` };
}

/**
 * Reads the chat model's looks. Gives null if it didn't write any for the main character.
 * @param {string} reply
 * @returns {{ looks: string, avoid: string, cast: { name: string, looks: string }[] } | null}
 */
export function parseLooksReply(reply) {
    const lines = String(reply ?? '').replace(/```[a-z]*/gi, '').split('\n')
        .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim())
        .filter(Boolean);
    let looks = '';
    let avoid = '';
    const cast = [];
    let inCast = false;
    for (const line of lines) {
        const match = line.match(/^([^:]{1,60}):\s*(.*)$/);
        if (!match) {
            continue;
        }
        const label = match[1].trim();
        const value = match[2].trim().replace(/[.;]+$/, '');
        if (!inCast && /^looks$/i.test(label)) {
            looks = value;
        } else if (!inCast && /^avoid$/i.test(label)) {
            avoid = value;
        } else if (/^other people$/i.test(label)) {
            inCast = true;
        } else if (inCast && value && !/^none$/i.test(value)) {
            cast.push({ name: label, looks: value });
        }
    }
    return looks ? { looks, avoid, cast } : null;
}
