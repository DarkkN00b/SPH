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

/**
 * Builds the image prompt for a marker. Pictures of the character start with their looks, or, if none
 * are saved, with {{charPrefix}}, which Image Generation replaces with its character prompt prefix.
 * @param {Pick<Marker, 'kind' | 'description'>} marker
 * @param {{ characterName?: string, tags?: Record<string, string>, looks?: string }} options
 * @returns {string}
 */
export function buildPrompt(marker, { characterName = '', tags = {}, looks = '' } = {}) {
    const characterPart = isAboutCharacter(marker, characterName) ? (String(looks).trim() || '{{charPrefix}}') : '';
    return [characterPart, tags[marker.kind] ?? '', marker.description]
        .map(part => String(part).trim().replace(/^,+|,+$/g, '').trim())
        .filter(Boolean)
        .join(', ');
}
