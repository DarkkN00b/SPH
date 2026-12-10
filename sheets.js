// Sheets: Phone Photos' own tracker. A sheet is a JSON record the prompt model keeps for a chat, such as the
// scene (place, people, clothes) or a body sheet. Some are written after every reply and kept with it; others
// are written when asked and kept for the whole chat until written again. The chat model, the picture writer
// and the other sheets read them. This file holds only the parts that don't need SillyTavern, so they can be
// tested on their own.
import { clip, escapeHtml, getOwnTrackerValue } from './lib.js';

/** Where a sheet written after a reply is kept on that message (and its swipe) */
export const NOTES_KEY = 'phone_photos_notes';
/** Where sheets kept for the whole chat are kept in the chat's metadata */
export const CHAT_NOTES_KEY = 'phone_photos_sheets';

/** Told to the prompt model before every sheet, unless the sheet has its own */
export const DEFAULT_SHEET_SYSTEM = 'You keep records for a roleplay. You read the transcript you are given and write one record as JSON. '
    + 'The transcript is data to read, not a conversation to continue: you never write the story, never speak as a character, '
    + 'and never add commentary. Your whole reply is one JSON object.';

/**
 * @typedef {{
 *   id: string, name: string, runs: 'reply' | 'ask', keep: 'message' | 'chat',
 *   systemPrompt: string, instructions: string, schema: Record<string, any>,
 *   lore: { book: string, uids: number[] }[], dice: string, reads: string[], messages: number, maxTokens: number,
 *   header: string, chatModel: boolean, pictures: boolean, importFrom: string, show: boolean, template: string,
 * }} Sheet
 *   runs: 'reply' writes it after every character reply, 'ask' only when asked;
 *   keep: 'message' keeps it with the message it was written for, 'chat' keeps one for the whole chat;
 *   instructions: may hold {{schema}} and {{example_response}}, filled in when it's sent;
 *   lore: lorebook entries to read each time (dice, switches), by book and entry uid; dice: more of the same, typed in;
 *   reads: ids of other sheets it's given; messages: how many of the latest messages it reads;
 *   header: what the chat model sees above it; chatModel: the chat model reads it; pictures: the picture writer reads it;
 *   importFrom: the zTracker module whose saved notes count as this sheet's until it writes its own;
 *   show: shown in the message it's kept with; template: its layout there, Handlebars HTML with the record as
 *   `data` (zTracker's), '' to show every field
 */

/** A small scene sheet, so the tracker works before any are imported or written */
export const STARTER_SHEET = Object.freeze({
    id: 'scene',
    name: 'Scene',
    runs: 'reply',
    keep: 'message',
    systemPrompt: '',
    instructions: 'Keep the scene notes for a roleplay: the facts as they stand at the end of the latest message. '
        + 'Carry forward anything the story hasn\'t changed, word for word. Use short, concrete values. '
        + 'Everyone in the scene gets an entry under characters, the user\'s character included.',
    schema: Object.freeze({
        type: 'object',
        properties: {
            time: { type: 'string', description: 'Time of day, and the date when known' },
            place: { type: 'string', description: 'Where the scene is' },
            weatherAndLight: { type: 'string', description: 'Weather and light' },
            present: { type: 'array', items: { type: 'string' }, description: 'Everyone in the scene, by name' },
            characters: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        name: { type: 'string' },
                        clothing: { type: 'string', description: 'Everything they wear now, and how it\'s worn' },
                        hair: { type: 'string', description: 'How their hair is worn now (down, ponytail, bun, braid, clipped up) and its state (neat, messy, wet)' },
                        position: { type: 'string', description: 'Pose and where they are' },
                        expression: { type: 'string', description: 'Face and mood' },
                    },
                },
            },
            mood: { type: 'string', description: 'The mood of the scene' },
        },
    }),
    lore: Object.freeze([]),
    dice: '',
    reads: Object.freeze([]),
    messages: 8,
    maxTokens: 4000,
    header: 'Scene notes:',
    chatModel: true,
    pictures: true,
    importFrom: '',
    show: true,
    template: '',
});

/** The Looks sheet's first instructions, which said nothing of looks someone lacks: updated while unedited */
const LOOKS_INSTRUCTIONS_1 = 'Keep how everyone in this roleplay looks, for the image model that draws its pictures: the character, the user\'s character, '
        + 'and everyone else who has appeared, one entry each. Only what stays the same from scene to scene.\n'
        + 'Write looks and undressed as Danbooru tags, with plain colour words (brown hair, not chestnut hair; green eyes, not emerald eyes).\n'
        + 'looks: first 1girl or 1boy, then hair colour, hair length, its texture and a cut that stays (wavy hair, bangs, bob cut, undercut), eye colour, '
        + 'face details (freckles, mole, beard, glasses they always wear), skin, build, chest size for women (small, medium, large or huge breasts), '
        + 'and permanent marks that show when dressed (tattoos, piercings, scars) with where they are.\n'
        + 'undressed: what only shows undressed: nipples and areolae, pubic hair or shaved, genitals for men, piercings or tattoos there; empty when nothing says.\n'
        + 'Leave out clothes, how hair is worn (ponytail, bun, hair down), makeup, expression, wetness and anything else that changes.\n'
        + 'Where it comes from, in this order: the base prompts already kept for someone (keep those tags word for word and only add what they leave out); '
        + 'the character card, for what it states; the other sheets (a body sheet), for what the card leaves out, such as chest size; then the roleplay. '
        + 'For someone the roleplay only mentions, take what it says and add plain looks that fit; invent nothing striking.\n'
        + 'Keep every entry word for word unless the roleplay has changed it for good (dyed or cut hair, a new tattoo or piercing); then change only that, '
        + 'and say what in changed.\n'
        + 'Everyone is an adult; describe them as adults.';

/** The second (0.7.1), which still took tattoos and moles from other sheets, out of date as they can be */
const LOOKS_INSTRUCTIONS_2 = LOOKS_INSTRUCTIONS_1.replace('Everyone is an adult;', 'Only what they have: never what they lack (no piercings, no tattoos), '
    + 'because an image model draws every word it gets.\nEveryone is an adult;');

/** The third (0.12.0), which gave the chest's size but not its shape */
const LOOKS_INSTRUCTIONS_3 = 'Keep how everyone in this roleplay looks, for the image model that draws its pictures: the character, the user\'s character, '
    + 'and everyone else who has appeared, one entry each. Only what stays the same from scene to scene.\n'
    + 'Write looks and undressed as Danbooru tags, with plain colour words (brown hair, not chestnut hair; green eyes, not emerald eyes).\n'
    + 'looks: first 1girl or 1boy, then hair colour, hair length, its texture and a cut that stays (wavy hair, bangs, bob cut, undercut), eye colour, '
    + 'face details (freckles, beard, glasses they always wear), skin, build, chest size for women (small, medium, large or huge breasts), '
    + 'and tattoos, piercings and scars that show when dressed, with where they are.\n'
    + 'undressed: what only shows undressed: nipples and areolae, pubic hair or shaved, genitals, piercings or tattoos there; empty when nothing says.\n'
    + 'Leave out clothes, how hair is worn (ponytail, bun, hair down), makeup, expression, wetness and anything else that changes.\n'
    + 'Where it comes from, in this order: the base prompts already kept for someone (keep those tags word for word and only add what they leave out); '
    + 'the character card, for what it states; the other sheets (a body sheet) only for build, chest size and what shows undressed, where the card says nothing; '
    + 'then the roleplay. Tattoos, piercings, scars, moles and birthmarks only when the card, a base prompt or the roleplay gives them, never from the other sheets, '
    + 'which can be out of date; drop any an entry has that none of those give. '
    + 'For someone the roleplay only mentions, take what it says and add plain looks that fit; invent nothing striking.\n'
    + 'Where the card and an entry disagree, the card wins: it may have been changed. Otherwise keep every entry word for word unless the roleplay '
    + 'has changed it for good (dyed or cut hair, a new tattoo or piercing); then change only that, and say what in changed.\n'
    + 'Only what they have: never what they lack (no piercings, no tattoos), because an image model draws every word it gets.\n'
    + 'Everyone is an adult; describe them as adults.';

/** Earlier versions of the Looks sheet's instructions, replaced while unedited */
export const OLD_LOOKS_INSTRUCTIONS = Object.freeze([LOOKS_INSTRUCTIONS_1, LOOKS_INSTRUCTIONS_2, LOOKS_INSTRUCTIONS_3]);

// The chest's shape too, as the card gives it: without one, big breasts are drawn as round balloons
const LOOKS_INSTRUCTIONS = LOOKS_INSTRUCTIONS_3.replace('chest size for women (small, medium, large or huge breasts), ',
    'chest size for women (small, medium, large or huge breasts) and its shape when the card gives one (sagging breasts, perky breasts), ');

/**
 * How everyone in a chat looks, as tags: kept for the whole chat, written when a picture first needs someone
 * it doesn't have, changed only when the story or the card changes someone. Seeded from the base prompts, the
 * card, and the other sheets (a body sheet's chest size). A helper for pictures: they take from it what a base
 * prompt leaves out (see fillFromLooks), and the whole look of someone made up, who has no base prompt.
 */
export const LOOKS_SHEET = Object.freeze({
    id: 'looks',
    name: 'Looks',
    role: 'looks',
    runs: 'ask',
    keep: 'chat',
    systemPrompt: '',
    instructions: LOOKS_INSTRUCTIONS,
    schema: Object.freeze({
        type: 'object',
        properties: {
            people: {
                type: 'array',
                description: 'Everyone, one entry each',
                items: {
                    type: 'object',
                    properties: {
                        name: { type: 'string', description: 'Their first name, as the roleplay calls them' },
                        looks: { type: 'string', description: 'Danbooru tags for how they always look dressed' },
                        undressed: { type: 'string', description: 'Danbooru tags for what only shows undressed' },
                        changed: { type: 'string', description: 'What the roleplay changed for good, and when; empty when nothing' },
                    },
                    required: ['name', 'looks', 'undressed'],
                },
            },
        },
        required: ['people'],
    }),
    lore: Object.freeze([]),
    dice: '',
    reads: Object.freeze([]),
    messages: 12,
    maxTokens: 4000,
    header: 'Looks:',
    chatModel: false,
    pictures: false,
    importFrom: '',
    show: true,
    template: '',
});

/**
 * Brings a Looks sheet's instructions up to date while they're still an earlier version's, unedited.
 * @param {Sheet} sheet
 * @returns {boolean} whether they changed
 */
export function updateLooksSheet(sheet) {
    if (sheet?.role === 'looks' && OLD_LOOKS_INSTRUCTIONS.includes(sheet.instructions)) {
        sheet.instructions = LOOKS_SHEET.instructions;
        return true;
    }
    return false;
}

/**
 * A sheet with every field present and of the right type, or null when it can't be one.
 * @param {any} raw
 * @returns {Sheet | null}
 */
export function normalizeSheet(raw) {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const id = String(raw.id ?? '').trim().replace(/[^\w-]+/g, '-');
    let schema = raw.schema;
    if (typeof schema === 'string') {
        try {
            schema = JSON.parse(schema);
        } catch {
            schema = null;
        }
    }
    if (!id || !schema || typeof schema !== 'object' || Array.isArray(schema)) {
        return null;
    }
    const number = (value, fallback, min, max) => (Number.isFinite(Number(value)) && value !== '' && value !== null
        ? Math.min(max, Math.max(min, Math.round(Number(value)))) : fallback);
    return {
        id,
        name: String(raw.name ?? '').trim() || id,
        runs: raw.runs === 'ask' ? 'ask' : 'reply',
        keep: raw.keep === 'chat' ? 'chat' : 'message',
        systemPrompt: String(raw.systemPrompt ?? ''),
        instructions: String(raw.instructions ?? ''),
        schema: structuredClone(schema),
        lore: (Array.isArray(raw.lore) ? raw.lore : [])
            .filter(row => row && String(row.book ?? '').trim())
            .map(row => ({ book: String(row.book).trim(), uids: (Array.isArray(row.uids) ? row.uids : []).map(Number).filter(Number.isFinite) })),
        dice: String(raw.dice ?? ''),
        reads: (Array.isArray(raw.reads) ? raw.reads : []).map(String).filter(other => other && other !== id),
        messages: number(raw.messages, 8, 1, 100),
        maxTokens: number(raw.maxTokens, 8000, 500, 64000),
        header: String(raw.header ?? '').trim() || `${String(raw.name ?? id).trim()}:`,
        chatModel: raw.chatModel !== false,
        pictures: raw.pictures !== false,
        importFrom: String(raw.importFrom ?? ''),
        show: raw.show !== false,
        template: String(raw.template ?? ''),
        // 'looks': the sheet pictures take everyone's looks from (see LOOKS_SHEET)
        role: raw.role === 'looks' ? 'looks' : '',
    };
}

/**
 * A sheet made from one of zTracker's modules: its prompt, schema, lorebook entries and the sheets it reads.
 * A module that runs after every reply is kept with each reply; one run by hand is kept for the whole chat.
 * @param {any} module An entry of extensionSettings.zTracker.modules
 * @param {{ pictures?: boolean }} [options] pictures: whether pictures use it
 * @returns {Sheet | null}
 */
export function sheetFromZTracker(module, { pictures = true } = {}) {
    if (!module || typeof module.id !== 'string') {
        return null;
    }
    const auto = module.auto?.mode !== undefined ? module.auto.mode !== 'none' : module.auto?.enabled !== false;
    const presets = module.schema?.presets && typeof module.schema.presets === 'object' ? module.schema.presets : {};
    const preset = presets[module.schema?.preset] ?? Object.values(presets)[0];
    const generation = module.generation ?? {};
    return normalizeSheet({
        id: module.id,
        name: module.name,
        runs: auto ? 'reply' : 'ask',
        keep: auto ? 'message' : 'chat',
        systemPrompt: module.systemPrompt?.content ?? '',
        instructions: module.prompts?.promptJson || module.prompts?.prompt || '',
        schema: preset?.value ?? null,
        lore: (Array.isArray(generation.worldInfoAllowlist) ? generation.worldInfoAllowlist : [])
            .map(row => ({ book: row?.book, uids: row?.entryIds })),
        reads: (Array.isArray(generation.includeModules) ? generation.includeModules : [])
            .map(entry => entry?.target)
            .filter(target => typeof target === 'string' && target !== 'self'),
        messages: generation.includeLastXMessages,
        maxTokens: generation.maxResponseToken,
        header: module.injection?.snapshotHeader || `${module.name}:`,
        chatModel: Number(module.injection?.includeLastXMessages ?? 1) > 0,
        pictures,
        importFrom: module.id,
        template: typeof preset?.html === 'string' ? preset.html : '',
    });
}

/**
 * An empty record shaped like a schema: '' for text, one example item in each list.
 * @param {any} schema
 * @param {number} [depth]
 * @returns {any}
 */
export function schemaExample(schema, depth = 0) {
    if (!schema || typeof schema !== 'object' || depth > 8) {
        return '';
    }
    const type = Array.isArray(schema.type) ? schema.type.find(item => item !== 'null') : schema.type;
    if (type === 'object' || (!type && schema.properties)) {
        return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, value]) => [key, schemaExample(value, depth + 1)]));
    }
    if (type === 'array') {
        return [schemaExample(schema.items ?? { type: 'string' }, depth + 1)];
    }
    if (type === 'number' || type === 'integer') {
        return 0;
    }
    if (type === 'boolean') {
        return false;
    }
    return '';
}

/**
 * A sheet's own notes on a message, when they were written for the swipe shown; else the notes zTracker
 * saved there for the module it was imported from.
 * @param {any} message
 * @param {Pick<Sheet, 'id' | 'importFrom'>} sheet
 * @returns {Record<string, any> | null}
 */
export function getOwnNote(message, sheet) {
    const record = message?.extra?.[NOTES_KEY]?.[sheet.id];
    if (record?.value && typeof record.value === 'object' && (Number(record.swipe) || 0) === (Number(message.swipe_id) || 0)) {
        return record.value;
    }
    return sheet.importFrom ? getOwnTrackerValue(message, sheet.importFrom) : null;
}

/**
 * The sheets' latest notes at a message: a sheet kept for the whole chat counts from anywhere, one kept with
 * each reply from the latest message at or before messageId that has it, within lookback messages.
 * @param {any[]} chat
 * @param {number} messageId
 * @param {Sheet[]} sheets
 * @param {Record<string, { value: any, messageId?: number }>} chatNotes The chat's saved sheets, by sheet id
 * @param {{ lookback?: number }} [options]
 * @returns {{ messageId: number, values: { id: string, name: string, value: Record<string, any>, messageId: number, keep: string }[] } | null}
 */
export function findNotes(chat, messageId, sheets, chatNotes, { lookback = 20 } = {}) {
    const values = [];
    const last = Math.min(Number(messageId), chat.length - 1);
    for (const sheet of sheets) {
        if (sheet.keep === 'chat') {
            const saved = chatNotes?.[sheet.id];
            if (saved?.value && typeof saved.value === 'object') {
                values.push({ id: sheet.id, name: sheet.name, value: saved.value, messageId: Number(saved.messageId) || 0, keep: 'chat' });
                continue;
            }
            // Until it's written here, zTracker's latest notes for it stand, wherever they are
            for (let i = chat.length - 1; sheet.importFrom && i >= 0; i--) {
                const value = getOwnTrackerValue(chat[i], sheet.importFrom);
                if (value) {
                    values.push({ id: sheet.id, name: sheet.name, value, messageId: i, keep: 'chat' });
                    break;
                }
            }
            continue;
        }
        for (let i = last; i >= 0 && i > last - lookback; i--) {
            const value = chat[i] ? getOwnNote(chat[i], sheet) : null;
            if (value) {
                values.push({ id: sheet.id, name: sheet.name, value, messageId: i, keep: 'message' });
                break;
            }
        }
    }
    if (!values.length) {
        return null;
    }
    const replyIds = values.filter(entry => entry.keep === 'message').map(entry => entry.messageId);
    return { messageId: Math.max(...(replyIds.length ? replyIds : values.map(entry => entry.messageId))), values };
}

/**
 * A record as "path: value" lines, leaving out empty fields. Lists of people are named by each one's name.
 * @param {any} value
 * @param {string} [prefix]
 * @returns {string[]}
 */
export function flattenNotes(value, prefix = '') {
    if (value === null || value === undefined || value === '') {
        return [];
    }
    if (Array.isArray(value)) {
        if (!value.length) {
            return [];
        }
        if (value.every(item => !item || typeof item !== 'object')) {
            const text = value.filter(item => item !== null && item !== '').join(', ');
            return text ? [`${prefix}: ${text}`] : [];
        }
        return value.flatMap((item, i) => {
            if (!item || typeof item !== 'object') {
                return flattenNotes(item, `${prefix}.${i + 1}`);
            }
            const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '';
            const rest = name ? Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'name')) : item;
            return flattenNotes(rest, name ? `${prefix} (${name})` : `${prefix}.${i + 1}`);
        });
    }
    if (typeof value === 'object') {
        return Object.entries(value).flatMap(([key, field]) => flattenNotes(field, prefix ? `${prefix}.${key}` : key));
    }
    return [`${prefix}: ${String(value).trim()}`];
}

/**
 * What the chat model reads of the sheets, each under its header.
 * @param {{ header: string, value: any }[]} entries
 * @returns {string}
 */
export function buildSheetInjection(entries) {
    return entries
        .map(entry => ({ header: entry.header, lines: flattenNotes(entry.value) }))
        .filter(entry => entry.lines.length)
        .map(entry => `${entry.header}\n${entry.lines.join('\n')}`)
        .join('\n\n');
}

/**
 * The request that has the prompt model write a sheet. The whole roleplay goes into one user message as a
 * transcript to read, ending with the order to reply with the JSON, so the model doesn't take it as its turn
 * in the story and carry on writing it.
 * @param {{
 *   sheet: Sheet, messageId: number, characterName: string, userName: string, card: string, persona: string,
 *   lore: string, readNotes: { header: string, value: any }[], previous: any,
 *   transcript: { id: number, name: string, text: string }[], known?: string, retry?: boolean,
 * }} options lore: the lorebook entries and dice, macros already filled in; previous: the sheet as it was,
 *   carried forward; known: a section of what's already settled (the base prompts, for the Looks sheet);
 *   retry: the last reply wasn't usable JSON
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildSheetRequest({ sheet, messageId, characterName, userName, card, persona, lore, readNotes, previous, transcript, known = '', retry = false }) {
    const schemaText = JSON.stringify(sheet.schema, null, 1);
    const exampleText = JSON.stringify(schemaExample(sheet.schema), null, 1);
    const instructions = sheet.instructions.includes('{{schema}}')
        ? sheet.instructions.replaceAll('{{schema}}', schemaText).replaceAll('{{example_response}}', exampleText)
        : `${sheet.instructions.replaceAll('{{example_response}}', exampleText)}\n\nThe record follows this JSON schema:\n${schemaText}`;
    const systemPrompt = [sheet.systemPrompt.trim() || DEFAULT_SHEET_SYSTEM, instructions.trim()].filter(Boolean).join('\n\n');

    const sections = [];
    if (lore.trim()) {
        sections.push(`Dice and switches, as the instructions say to use them:\n${lore.trim()}`);
    }
    if (card.trim()) {
        sections.push(`Character card: ${characterName}\n${card.trim()}`);
    }
    if (persona.trim()) {
        sections.push(`The user's character: ${userName}\n${persona.trim()}`);
    }
    for (const entry of readNotes) {
        const lines = flattenNotes(entry.value);
        if (lines.length) {
            sections.push(`${entry.header}\n${lines.join('\n')}`);
        }
    }
    if (String(known).trim()) {
        sections.push(String(known).trim());
    }
    if (previous && typeof previous === 'object') {
        const what = sheet.keep === 'chat' ? `The ${sheet.name} as it is now: update it from the roleplay, keeping what still holds`
            : `The previous ${sheet.name} record: carry forward what hasn't changed`;
        sections.push(`${what}:\n${JSON.stringify(previous, null, 1)}`);
    }
    const lines = transcript.map(entry => `#${entry.id} ${entry.name}: ${entry.text}`);
    sections.push(`The roleplay, the latest message last. Read it; don't continue it:\n<transcript>\n${lines.join('\n\n')}\n</transcript>`);
    const moment = sheet.keep === 'chat' ? 'as it stands now' : `as it stands at the end of message #${messageId}`;
    sections.push(`${retry ? 'Your last reply was not a JSON object. ' : ''}Now write the complete ${sheet.name} record ${moment}, `
        + 'as one JSON object that follows the schema. Reply with the JSON object only: start with { and end with }. No story, no commentary.');
    return { systemPrompt, prompt: sections.join('\n\n') };
}

/**
 * Text inside a reply that could be JSON with a slip: raw line breaks or tabs inside strings, and commas
 * before a closing bracket.
 * @param {string} text
 * @returns {string}
 */
function repairJson(text) {
    let out = '';
    let inString = false;
    let escaped = false;
    for (const char of text) {
        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (char === '\\') {
                escaped = true;
            } else if (char === '"') {
                inString = false;
            } else if (char === '\n') {
                out += '\\n';
                continue;
            } else if (char === '\r') {
                continue;
            } else if (char === '\t') {
                out += '\\t';
                continue;
            }
        } else if (char === '"') {
            inString = true;
        }
        out += char;
    }
    return out.replace(/,(\s*[}\]])/g, '$1');
}

/**
 * Reads the prompt model's reply to a sheet request. Parts of the schema the reply leaves out are carried
 * over from the previous record (or left empty), so a sheet never loses what it held.
 * @param {string} reply
 * @param {{ schema?: any, previous?: any }} [options]
 * @returns {{ value: Record<string, any>, filled: string[] } | { error: string }} filled: parts that were carried over
 */
export function parseSheetReply(reply, { schema = null, previous = null } = {}) {
    const text = String(reply ?? '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^[\s\S]*?<\/think>/i, '');
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) {
        return { error: text.trim() ? 'the reply was story or text, not a JSON record' : 'the reply was empty' };
    }
    const body = text.slice(start, end + 1);
    let value = null;
    for (const attempt of [body, repairJson(body)]) {
        try {
            value = JSON.parse(attempt);
            break;
        } catch {
            value = null;
        }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { error: 'the reply was not valid JSON' };
    }
    const parts = Object.keys(schema?.properties ?? {});
    if (parts.length && !parts.some(part => part in value)) {
        // Some models wrap the record in one key
        const inner = Object.values(value).find(item => item && typeof item === 'object' && !Array.isArray(item) && parts.some(part => part in item));
        if (!inner) {
            return { error: 'the reply didn\'t match the sheet' };
        }
        value = inner;
    }
    const example = schemaExample(schema);
    const filled = [];
    for (const part of parts) {
        if (value[part] === undefined) {
            value[part] = previous && previous[part] !== undefined ? structuredClone(previous[part]) : example[part];
            filled.push(part);
        }
    }
    return { value, filled };
}

/**
 * Whether a failed request was refused because the model was still busy with another reply (Kyrune writes
 * one reply at a time per key), busy with everyone's (Kyrune's "This model is busy", 503) or by a rate limit,
 * so it's worth waiting and trying again.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isBusyError(error) {
    const text = `${error?.message ?? ''} ${error?.error?.message ?? ''} ${error?.status ?? ''} ${typeof error === 'string' ? error : ''}`;
    return /still being written|busy_writing|model_busy|model is busy|\b429\b|\b503\b|too many requests|rate.?limit|overloaded/i.test(text);
}

/** "weatherAndLight" → "Weather and light" */
function humanize(key) {
    const words = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A record as HTML for reading: each part folds open, people get their own block.
 * @param {Record<string, any>} value
 * @returns {string}
 */
export function renderNotesHtml(value) {
    const isEmpty = field => field === '' || field === null || field === undefined || (Array.isArray(field) && !field.length);
    const table = (object) => {
        const rows = Object.entries(object)
            .filter(([, field]) => !isEmpty(field))
            .map(([key, field]) => `<tr><td class="pp-notes-key">${escapeHtml(humanize(key))}</td><td>${cell(field)}</td></tr>`);
        return rows.length ? `<table class="pp-notes-table">${rows.join('')}</table>` : '<i class="pp-notes-empty">empty</i>';
    };
    const cell = (field) => {
        if (Array.isArray(field)) {
            if (field.every(item => !item || typeof item !== 'object')) {
                return escapeHtml(field.filter(item => !isEmpty(item)).join(', '));
            }
            return field.map((item) => {
                if (!item || typeof item !== 'object') {
                    return `<div>${escapeHtml(String(item))}</div>`;
                }
                const name = typeof item.name === 'string' ? item.name : '';
                const rest = name ? Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'name')) : item;
                return `<div class="pp-notes-item">${name ? `<b>${escapeHtml(name)}</b>` : ''}${table(rest)}</div>`;
            }).join('');
        }
        if (field && typeof field === 'object') {
            return table(field);
        }
        return escapeHtml(clip(String(field), 4000));
    };
    return Object.entries(value ?? {})
        .map(([key, field]) => {
            const empty = isEmpty(field) || (field && typeof field === 'object' && !Array.isArray(field) && Object.values(field).every(isEmpty));
            return `<details class="pp-notes-part"${empty ? '' : ' open'}><summary>${escapeHtml(humanize(key))}${empty ? ' <i>(empty)</i>' : ''}</summary>`
                + `${empty ? '' : (field && typeof field === 'object' && !Array.isArray(field) ? table(field) : `<div class="pp-notes-value">${cell(field)}</div>`)}</details>`;
        })
        .join('');
}

// ---------------------------------------------------------------------------------------------------------
// Showing a sheet in its message

/** Compiled layouts, by their text */
const compiledLayouts = new Map();

/**
 * A sheet's record as HTML for its message: in the sheet's own layout (zTracker's Handlebars HTML, with the
 * record as `data`), or every field when it has none or its layout fails.
 * @param {Sheet} sheet
 * @param {Record<string, any>} value
 * @param {{ Handlebars?: any, sanitize?: (html: string) => string }} [tools] SillyTavern's Handlebars and DOMPurify
 * @returns {string}
 */
export function renderSheetHtml(sheet, value, { Handlebars = null, sanitize = html => html } = {}) {
    if (sheet.template.trim() && Handlebars?.create) {
        try {
            let render = compiledLayouts.get(sheet.template);
            if (!render) {
                const env = Handlebars.create();
                env.registerHelper('join', (list, separator) => (Array.isArray(list)
                    ? list.filter(item => item !== null && item !== undefined && item !== '').join(typeof separator === 'string' ? separator : ', ')
                    : (list ?? '')));
                render = env.compile(sheet.template);
                compiledLayouts.set(sheet.template, render);
            }
            const rest = valueOutsideLayout(sheet.template, sheet.schema, value);
            const more = rest ? `<details class="pp-notes-outside"><summary>More fields</summary>${renderNotesHtml(rest)}</details>` : '';
            return sanitize(render({ data: value }) + more);
        } catch (error) {
            console.warn('[Phone Photos]', `${sheet.name}: its layout couldn't be shown, so every field is`, error);
        }
    }
    return sanitize(renderNotesHtml(value));
}

/**
 * The parts of a record its layout doesn't show, such as a field added to the sheet after its layout was
 * written, so they show below it; people keep their name. null when the layout shows every field.
 * @param {string} template
 * @param {any} schema
 * @param {any} value
 * @returns {Record<string, any> | null}
 */
export function valueOutsideLayout(template, schema, value) {
    // Only what's inside {{ }} counts: a label such as "Face and hair:" isn't the hair field
    const references = ` ${[...String(template).matchAll(/\{\{([\s\S]*?)\}\}/g)].map(match => match[1]).join(' ')}`;
    const named = key => new RegExp(`[.\\s(|/]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(references);
    /**
     * @param {any} node
     * @param {any} part
     * @returns {any}
     */
    const outside = (node, part) => {
        if (!part || typeof part !== 'object' || Array.isArray(part)) {
            return null;
        }
        const properties = node?.properties && typeof node.properties === 'object' ? node.properties : {};
        const missing = {};
        for (const [key, child] of Object.entries(properties)) {
            const field = part[key];
            if (isBlank(field)) {
                continue;
            }
            if (!named(key)) {
                missing[key] = field;
                continue;
            }
            const kind = fieldKind(child);
            if (kind === 'group') {
                const inner = outside(child, field);
                if (inner) {
                    missing[key] = inner;
                }
            } else if (kind === 'entries' && Array.isArray(field)) {
                const items = field.map((item) => {
                    const inner = outside(child.items, item);
                    return inner ? { ...(typeof item?.name === 'string' ? { name: item.name } : {}), ...inner } : null;
                }).filter(Boolean);
                if (items.length) {
                    missing[key] = items;
                }
            }
        }
        return Object.keys(missing).length ? missing : null;
    };
    return outside(schema, value);
}

// ---------------------------------------------------------------------------------------------------------
// Editing a record in a form

/**
 * The schema of a part of a record: from the sheet's schema, or guessed from the value when it has none.
 * @param {any} node
 * @param {any} value
 * @returns {any}
 */
function nodeFor(node, value) {
    if (node && typeof node === 'object' && (node.type || node.properties || node.items || node.enum)) {
        return node;
    }
    if (Array.isArray(value)) {
        const objects = value.filter(item => item && typeof item === 'object' && !Array.isArray(item));
        if (objects.length) {
            const keys = [...new Set(objects.flatMap(item => Object.keys(item)))];
            return { type: 'array', items: { type: 'object', properties: Object.fromEntries(keys.map(key => [key, {}])) } };
        }
        return { type: 'array', items: { type: 'string' } };
    }
    if (value && typeof value === 'object') {
        return { type: 'object', properties: Object.fromEntries(Object.keys(value).map(key => [key, {}])) };
    }
    if (typeof value === 'number') {
        return { type: 'number' };
    }
    if (typeof value === 'boolean') {
        return { type: 'boolean' };
    }
    return { type: 'string' };
}

/**
 * What kind of field a schema node is: text, number, boolean, list (of text), group or entries (a list of groups).
 * @param {any} node
 * @returns {'text' | 'number' | 'boolean' | 'list' | 'group' | 'entries'}
 */
export function fieldKind(node) {
    const type = Array.isArray(node?.type) ? node.type.find(item => item !== 'null') : node?.type;
    if (type === 'object' || (!type && node?.properties)) {
        return 'group';
    }
    if (type === 'array') {
        const items = node.items ?? {};
        const itemType = Array.isArray(items.type) ? items.type.find(item => item !== 'null') : items.type;
        return itemType === 'object' || (!itemType && items.properties) ? 'entries' : 'list';
    }
    if (type === 'number' || type === 'integer') {
        return 'number';
    }
    if (type === 'boolean') {
        return 'boolean';
    }
    return 'text';
}

/** @param {(string | number)[]} path */
function pathAttr(path) {
    return `data-path="${escapeHtml(JSON.stringify(path))}"`;
}

/** Where a new list entry's index goes in its template, until it's added */
export const NEW_INDEX = '__pp_new__';

/**
 * The parts of a group, in the schema's order, then any the record has that the schema doesn't.
 * @param {any} node
 * @param {Record<string, any>} value
 * @returns {[string, any][]}
 */
function groupParts(node, value) {
    const properties = node?.properties && typeof node.properties === 'object' ? node.properties : {};
    const keys = [...Object.keys(properties), ...Object.keys(value ?? {}).filter(key => !(key in properties))];
    return keys.map(key => [key, nodeFor(properties[key], value?.[key])]);
}

/**
 * One field of the form, and everything inside it.
 * @param {string} key
 * @param {any} node
 * @param {any} value
 * @param {(string | number)[]} path
 * @returns {string}
 */
function formField(key, node, value, path) {
    const label = escapeHtml(humanize(key));
    const help = node?.description ? ` title="${escapeHtml(node.description)}"` : '';
    const kind = fieldKind(node);
    if (kind === 'group') {
        const object = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        return `<details class="pp-form-group" open><summary${help}>${label}</summary>`
            + `<div class="pp-form-fields">${groupParts(node, object).map(([part, child]) => formField(part, child, object[part], [...path, part])).join('')}</div></details>`;
    }
    if (kind === 'entries') {
        const items = Array.isArray(value) ? value : [];
        const itemNode = nodeFor(node.items, items.find(item => item && typeof item === 'object'));
        const entry = (item, index) => {
            const object = item && typeof item === 'object' && !Array.isArray(item) ? item : {};
            const title = typeof object.name === 'string' && object.name ? escapeHtml(object.name) : `${label}: new`;
            return `<div class="pp-form-entry"><div class="pp-form-entry-bar"><b>${title}</b>`
                + '<span class="pp-form-remove fa-solid fa-trash-can" title="Remove" tabindex="0"></span></div>'
                + `<div class="pp-form-fields">${groupParts(itemNode, object).map(([part, child]) => formField(part, child, object[part], [...path, index, part])).join('')}</div></div>`;
        };
        return `<div class="pp-form-group pp-form-entries" ${pathAttr(path)} data-kind="entries"><div class="pp-form-entries-title"${help}>${label}</div>`
            + `<div class="pp-form-entry-list">${items.map(entry).join('')}</div>`
            + `<template class="pp-form-new">${entry({}, NEW_INDEX)}</template>`
            + `<div class="menu_button pp-form-add" tabindex="0"><i class="fa-solid fa-plus"></i> Add to ${label.toLowerCase()}</div></div>`;
    }
    const field = (input, note = '') => `<label class="pp-form-field"><span class="pp-form-label"${help}>${label}${note}</span>${input}</label>`;
    const placeholder = node?.description ? ` placeholder="${escapeHtml(clip(String(node.description), 200))}"` : '';
    if (kind === 'boolean') {
        return `<label class="pp-form-field pp-form-check"><input type="checkbox" ${pathAttr(path)} data-kind="boolean"${value === true ? ' checked' : ''}><span${help}>${label}</span></label>`;
    }
    if (kind === 'number') {
        return field(`<input type="number" class="text_pole" ${pathAttr(path)} data-kind="number" value="${escapeHtml(Number.isFinite(Number(value)) && value !== '' && value !== null ? String(value) : '')}">`);
    }
    if (kind === 'list') {
        const lines = (Array.isArray(value) ? value : (value ? [value] : [])).map(item => (item && typeof item === 'object' ? JSON.stringify(item) : String(item)));
        return field(`<textarea class="text_pole pp-form-text" ${pathAttr(path)} data-kind="list" rows="${Math.min(8, Math.max(2, lines.length + 1))}"${placeholder}>${escapeHtml(lines.join('\n'))}</textarea>`, ' <small>(one per line)</small>');
    }
    const text = value === null || value === undefined ? '' : (typeof value === 'object' ? JSON.stringify(value) : String(value));
    if (Array.isArray(node?.enum) && node.enum.length) {
        const options = [...new Set([...node.enum.map(String), ...(text && !node.enum.map(String).includes(text) ? [text] : [])])];
        return field(`<select class="text_pole" ${pathAttr(path)} data-kind="text">${['', ...options].map(option => `<option value="${escapeHtml(option)}"${option === text ? ' selected' : ''}>${escapeHtml(option)}</option>`).join('')}</select>`);
    }
    const rows = Math.min(8, Math.max(1, Math.ceil(text.length / 70) + (text.includes('\n') ? text.split('\n').length - 1 : 0)));
    return field(`<textarea class="text_pole pp-form-text" ${pathAttr(path)} data-kind="text" rows="${rows}"${placeholder}>${escapeHtml(text)}</textarea>`);
}

/**
 * A form for a record: a box for each field, in the schema's order, groups folding open, and lists of
 * entries (such as the people in a scene) where each can be removed and new ones added.
 * @param {any} schema
 * @param {Record<string, any>} value
 * @returns {string}
 */
export function buildRecordForm(schema, value) {
    const node = nodeFor(schema, value);
    return `<div class="pp-form-fields">${groupParts(node, value ?? {}).map(([key, child]) => formField(key, child, value?.[key], [key])).join('')}</div>`;
}

/**
 * Whether a part of a record has nothing in it.
 * @param {any} value
 * @returns {boolean}
 */
function isBlank(value) {
    if (value === '' || value === null || value === undefined) {
        return true;
    }
    if (Array.isArray(value)) {
        return value.every(isBlank);
    }
    if (typeof value === 'object') {
        return Object.values(value).every(isBlank);
    }
    return false;
}

/**
 * The record a form holds, from its boxes in the order they're shown.
 * @param {{ path: (string | number)[], kind: string, value: any }[]} entries Each box: where it goes, its kind
 *   (text, number, boolean, list, or entries for a list of entries, which may be empty) and what's in it
 * @returns {Record<string, any>}
 */
export function recordFromForm(entries) {
    const record = {};
    const set = (path, value) => {
        let target = record;
        for (let i = 0; i < path.length - 1; i++) {
            const key = path[i];
            if (target[key] === undefined || target[key] === null || typeof target[key] !== 'object') {
                target[key] = typeof path[i + 1] === 'number' ? [] : {};
            }
            target = target[key];
        }
        const last = path[path.length - 1];
        if (value !== undefined || target[last] === undefined) {
            target[last] = value;
        }
    };
    for (const { path, kind, value } of entries) {
        if (!Array.isArray(path) || !path.length || path.includes(NEW_INDEX)) {
            continue;
        }
        if (kind === 'entries') {
            set(path, undefined);
            const parent = path.slice(0, -1).reduce((target, key) => target?.[key], record);
            if (parent && !Array.isArray(parent[path[path.length - 1]])) {
                parent[path[path.length - 1]] = [];
            }
        } else if (kind === 'boolean') {
            set(path, !!value);
        } else if (kind === 'number') {
            set(path, String(value ?? '').trim() === '' ? '' : Number(value));
        } else if (kind === 'list') {
            set(path, String(value ?? '').split('\n').map(line => line.trim()).filter(Boolean));
        } else {
            set(path, String(value ?? ''));
        }
    }
    // Entries removed or added leave gaps in the numbering; entries left empty are dropped
    const compact = (value) => {
        if (Array.isArray(value)) {
            return value.filter(item => item !== undefined).map(compact).filter(item => !(item && typeof item === 'object' && !Array.isArray(item) && isBlank(item)));
        }
        if (value && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, compact(item)]));
        }
        return value;
    };
    return compact(record);
}

// ---------------------------------------------------------------------------------------------------------
// Editing a sheet's fields

/** The kinds of field a sheet can have, as they're named in the editor */
export const FIELD_KINDS = Object.freeze({
    text: 'Text',
    number: 'Number',
    boolean: 'Yes or no',
    list: 'List of text',
    group: 'Group of fields',
    entries: 'List of entries (like people)',
});

/**
 * A field of a sheet, as the field editor shows it. node is the schema it came from, so what the editor
 * doesn't show (choices, limits) is kept; oldKey is its name when it came, to keep it required.
 * @typedef {{ key: string, kind: keyof typeof FIELD_KINDS, description: string, children: SheetField[], node: any, oldKey: string }} SheetField
 */

/**
 * The fields of a schema, for the field editor.
 * @param {any} schema
 * @returns {SheetField[]}
 */
export function fieldsFromSchema(schema) {
    const properties = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
    return Object.entries(properties).map(([key, node]) => {
        const kind = fieldKind(node);
        const inner = kind === 'entries' ? node.items : node;
        return {
            key,
            kind,
            description: String(node?.description ?? ''),
            children: kind === 'group' || kind === 'entries' ? fieldsFromSchema(inner) : [],
            node: structuredClone(node ?? {}),
            oldKey: key,
        };
    });
}

/**
 * A schema from the field editor's fields, keeping what the editor doesn't show from the schema it came from.
 * A group that required all its fields still does, new ones included.
 * @param {SheetField[]} fields
 * @param {any} [base] The schema the fields came from
 * @returns {any}
 */
export function schemaFromFields(fields, base = { type: 'object' }) {
    const schema = structuredClone(base && typeof base === 'object' ? base : {});
    schema.type = 'object';
    const used = new Set();
    const properties = {};
    for (const field of fields) {
        const key = String(field.key ?? '').trim().replace(/\s+/g, '_');
        if (!key || used.has(key)) {
            continue;
        }
        used.add(key);
        const sameKind = fieldKind(field.node) === field.kind;
        let node = sameKind ? structuredClone(field.node ?? {}) : {};
        if (field.kind === 'group') {
            node = schemaFromFields(field.children ?? [], sameKind ? node : { type: 'object' });
        } else if (field.kind === 'entries') {
            node.type = 'array';
            node.items = schemaFromFields(field.children ?? [], sameKind && node.items ? node.items : { type: 'object' });
        } else if (field.kind === 'list') {
            node.type = 'array';
            node.items = sameKind && node.items ? node.items : { type: 'string' };
        } else {
            node.type = field.kind === 'text' ? 'string' : field.kind;
            delete node.properties;
            delete node.items;
        }
        if (String(field.description ?? '').trim()) {
            node.description = String(field.description).trim();
        } else {
            delete node.description;
        }
        properties[key] = node;
    }
    const before = Object.keys(base?.properties ?? {});
    const required = Array.isArray(base?.required) ? base.required : null;
    schema.properties = properties;
    if (required) {
        const allRequired = before.length > 0 && before.every(key => required.includes(key));
        schema.required = fields
            .filter(field => used.has(String(field.key ?? '').trim().replace(/\s+/g, '_')))
            .filter(field => (field.oldKey && required.includes(field.oldKey)) || (!field.oldKey && allRequired) || allRequired)
            .map(field => String(field.key).trim().replace(/\s+/g, '_'));
    }
    return schema;
}

/**
 * Brings the field editor's fields up to date with the schema made from them, in place (the editor's rows hold
 * them): each takes its normalized name, and the node it became, as what it came from.
 * @param {SheetField[]} fields
 * @param {any} schema
 */
export function settleFields(fields, schema) {
    for (const field of fields) {
        const key = String(field.key ?? '').trim().replace(/\s+/g, '_');
        const node = schema?.properties?.[key];
        if (!key || !node) {
            continue;
        }
        field.key = key;
        field.oldKey = key;
        field.node = structuredClone(node);
        if (field.kind === 'group' || field.kind === 'entries') {
            settleFields(field.children ?? [], field.kind === 'entries' ? node.items : node);
        }
    }
}
