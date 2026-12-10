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
 *   header: string, chatModel: boolean, pictures: boolean, importFrom: string,
 * }} Sheet
 *   runs: 'reply' writes it after every character reply, 'ask' only when asked;
 *   keep: 'message' keeps it with the message it was written for, 'chat' keeps one for the whole chat;
 *   instructions: may hold {{schema}} and {{example_response}}, filled in when it's sent;
 *   lore: lorebook entries to read each time (dice, switches), by book and entry uid; dice: more of the same, typed in;
 *   reads: ids of other sheets it's given; messages: how many of the latest messages it reads;
 *   header: what the chat model sees above it; chatModel: the chat model reads it; pictures: the picture writer reads it;
 *   importFrom: the zTracker module whose saved notes count as this sheet's until it writes its own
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
                        clothing: { type: 'string', description: 'Everything they wear now' },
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
});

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
 *   transcript: { id: number, name: string, text: string }[], retry?: boolean,
 * }} options lore: the lorebook entries and dice, macros already filled in; previous: the sheet as it was,
 *   carried forward; retry: the last reply wasn't usable JSON
 * @returns {{ systemPrompt: string, prompt: string }}
 */
export function buildSheetRequest({ sheet, messageId, characterName, userName, card, persona, lore, readNotes, previous, transcript, retry = false }) {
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
 * one reply at a time per key) or by a rate limit, so it's worth waiting and trying again.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isBusyError(error) {
    const text = `${error?.message ?? ''} ${error?.error?.message ?? ''} ${error?.status ?? ''} ${typeof error === 'string' ? error : ''}`;
    return /still being written|busy_writing|\b429\b|too many requests|rate.?limit/i.test(text);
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
