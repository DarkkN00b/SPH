// Phone Photos: turns [📷 Photo: …] and [📷 Selfie: …] markers in character messages into real pictures,
// made with whatever source is selected in SillyTavern's Image Generation extension.
import {
    FREQUENCIES,
    KINDS,
    LOOKS_ORDER,
    PROMPT_STYLES,
    STYLE_PRESETS,
    addQualityTags,
    appendPhotoToMessage,
    buildFallbackPrompt,
    buildLooksRequest,
    buildNudge,
    buildWriterRequest,
    chooseModel,
    chooseOrientation,
    chooseStyle,
    dropConflictingTags,
    ensureTags,
    escapeHtml,
    formatCastText,
    getDimensions,
    getPeopleInPicture,
    hasRecentPhoto,
    isAboutCharacter,
    parseCastText,
    parseDescriptionReply,
    parseLooksReply,
    parseMarkers,
    parseWriterReply,
    replaceMarkersInHtml,
} from './lib.js';

const MODULE = 'phone_photos';
const LOG_PREFIX = '[Phone Photos]';
const TOAST_TITLE = 'Phone Photos';
const KIND_LABELS = { photo: 'Photo', selfie: 'Selfie', screenshot: 'Screenshot' };

const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    autoGenerate: true,
    autoKinds: Object.freeze({ photo: true, selfie: true, screenshot: false }),
    tags: Object.freeze({ photo: '', selfie: 'selfie, looking at viewer', screenshot: '' }),
    maxPerMessage: 3,
    showCaptions: true,
    /** Pick portrait or landscape per picture; off uses Image Generation's width and height */
    autoOrientation: true,
    /** Sides of the picture in pixels; portrait is short × long, landscape long × short */
    size: Object.freeze({ long: 1216, short: 832 }),
    /** Model ID for pictures; empty uses the model selected in Image Generation */
    model: '',
    /** Per-character model IDs, keyed by avatar file name; empty or missing uses `model` */
    characterModels: Object.freeze({}),
    /** Model type (prompt style) for pictures; see STYLE_PRESETS */
    promptStyle: 'illustrious',
    /** Per-character model types, keyed by avatar file name; empty or missing uses `promptStyle` */
    characterStyles: Object.freeze({}),
    /** Have the chat model turn each description into a prompt for the model type */
    promptWriter: true,
    /** Use the model type's quality tags and negative instead of Image Generation's common ones */
    styleQuality: true,
    /** Tags for every picture, after the quality tags, such as "semi-realistic" */
    styleTags: '',
});

/** Old default screenshot tags, which made the model draw a phone screen instead of the photo in it */
const OLD_SCREENSHOT_TAGS = 'phone screenshot, user interface';

/**
 * A picture being made: what it's doing now, and since when.
 * @typedef {{ id: number, stage: string, started: number }} Job
 */

/** Pictures being made right now, keyed by `${chatId}|${messageId}|${markerKey}` */
const pending = new Map();
let nextJobId = 1;
let statusTimer = null;

/** @param {Job} job */
function formatStatus(job) {
    const seconds = Math.max(0, Math.floor((Date.now() - job.started) / 1000));
    return `${job.stage} ${seconds}s`;
}

/** Updates a job's status line on screen, without re-rendering the message. */
function showStatus(job) {
    document.querySelectorAll(`#chat .custom-pp-status[data-pp-job="${job.id}"]`).forEach((element) => {
        element.textContent = formatStatus(job);
    });
}

/**
 * Starts tracking a picture being made; its status line counts the seconds until it's done.
 * @param {string} pendingKey
 * @returns {Job}
 */
function startJob(pendingKey) {
    const job = { id: nextJobId++, stage: 'Getting ready…', started: Date.now() };
    pending.set(pendingKey, job);
    statusTimer ??= setInterval(() => {
        if (!pending.size) {
            clearInterval(statusTimer);
            statusTimer = null;
            return;
        }
        pending.forEach(showStatus);
    }, 1000);
    return job;
}

/**
 * @param {Job} job
 * @param {string} stage
 */
function setStage(job, stage) {
    job.stage = stage;
    showStatus(job);
}

/** Models already warned about this session, so the warning shows once */
const warnedModels = new Set();

function getContext() {
    return SillyTavern.getContext();
}

function getSettings() {
    const { extensionSettings } = getContext();
    if (!extensionSettings[MODULE] || typeof extensionSettings[MODULE] !== 'object') {
        extensionSettings[MODULE] = structuredClone(DEFAULT_SETTINGS);
    }
    const settings = extensionSettings[MODULE];
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (settings[key] === undefined) {
            settings[key] = structuredClone(value);
        } else if (value && typeof value === 'object') {
            for (const [innerKey, innerValue] of Object.entries(value)) {
                settings[key][innerKey] ??= innerValue;
            }
        }
    }
    if (settings.tags.screenshot === OLD_SCREENSHOT_TAGS) {
        settings.tags.screenshot = '';
    }
    return settings;
}

/**
 * @param {any} message Chat message
 * @returns {Record<string, { url: string, kind: string, description: string, created: number }>}
 */
function getPhotos(message) {
    const photos = message?.extra?.phone_photos;
    return photos && typeof photos === 'object' ? photos : {};
}

function getPendingKey(chatId, messageId, markerKey) {
    return `${chatId}|${messageId}|${markerKey}`;
}

/**
 * HTML shown in place of one marker. Class names get a `custom-` prefix from SillyTavern's sanitizer.
 * @param {import('./lib.js').Marker} marker
 * @param {{ url: string } | undefined} photo
 * @param {Job | undefined} job Set while the picture is being made
 * @param {boolean} canGenerate
 */
function renderMarker(marker, photo, job, canGenerate) {
    const settings = getSettings();
    const label = KIND_LABELS[marker.kind];
    const key = escapeHtml(marker.key);
    const description = escapeHtml(marker.description);
    const caption = `<span class="pp-caption">📷 ${label}: ${description}</span>`;
    const isPending = !!job;
    const status = job ? `<span class="pp-status" data-pp-job="${job.id}">${escapeHtml(formatStatus(job))}</span>` : '';

    if (photo?.url) {
        const url = escapeHtml(photo.url);
        const tooltip = escapeHtml(photo.prompt ? `Prompt (${STYLE_PRESETS[photo.style]?.label ?? 'unknown type'}): ${photo.prompt}` : `${label}: ${marker.description}`);
        // While it's being made again, the old picture stays, dimmed, under what's happening
        const overlay = isPending
            ? `<span class="pp-overlay"><span class="pp-overlay-title"><i class="fa-solid fa-camera fa-beat-fade"></i> Making it again</span>${status}</span>`
            : '';
        return `<span class="pp-photo pp-ready${isPending ? ' pp-busy' : ''}">`
            + `<span class="pp-frame"><img class="pp-img" src="${url}" alt="${description}" title="${tooltip}" data-pp-key="${key}">${overlay}</span>`
            + `<span class="pp-bar">${settings.showCaptions ? caption : '<span class="pp-spacer"></span>'}`
            + (canGenerate && !isPending
                ? `<button type="button" class="pp-edit" data-pp-key="${key}" title="See or change the prompt, then make the picture again (spends a credit)">✎</button>`
                + `<button type="button" class="pp-regen" data-pp-key="${key}" title="Make this picture again with the same prompt (spends a credit)">↻</button>`
                : '')
            + `</span></span>`;
    }

    if (isPending) {
        return `<span class="pp-photo pp-pending"><span class="pp-placeholder pp-working">`
            + `<span class="pp-overlay-title"><i class="fa-solid fa-camera fa-beat-fade"></i> Sending ${label.toLowerCase()}</span>${status}`
            + `</span>${caption}</span>`;
    }

    return `<span class="pp-photo pp-missing"><span class="pp-placeholder">`
        + (canGenerate ? `<button type="button" class="pp-generate" data-pp-key="${key}" title="Make this picture (spends a credit)"><i class="fa-solid fa-camera"></i> Generate</button>` : `<i class="fa-solid fa-camera"></i>`)
        + `</span>${caption}</span>`;
}

/**
 * Message formatting hook: runs on the rendered HTML of every message.
 * @param {string} html
 * @param {{ messageId: number, isUser: boolean, isSystem: boolean, isReasoning: boolean }} formatContext
 */
function formatMessage(html, formatContext) {
    const settings = getSettings();
    if (!settings.enabled || formatContext.isUser || formatContext.isSystem || formatContext.isReasoning) {
        return html;
    }
    if (!/📷|📸/u.test(html)) {
        return html;
    }

    const context = getContext();
    const messageId = Number(formatContext.messageId);
    const message = Number.isInteger(messageId) && messageId >= 0 ? context.chat[messageId] : null;
    const chatId = context.getCurrentChatId();
    const photos = getPhotos(message);

    return replaceMarkersInHtml(html, (marker) => {
        const job = message ? pending.get(getPendingKey(chatId, messageId, marker.key)) : undefined;
        return renderMarker(marker, photos[marker.key], job, !!message);
    });
}

/**
 * Re-renders one message if it is on screen in the same chat and not being edited.
 * @param {number} messageId
 * @param {string} chatId
 */
function refreshMessage(messageId, chatId) {
    const context = getContext();
    if (context.getCurrentChatId() !== chatId || !context.chat[messageId]) {
        return;
    }
    const element = document.querySelector(`#chat .mes[mesid="${messageId}"]`);
    if (!element || element.querySelector('.edit_textarea')) {
        return;
    }
    context.updateMessageBlock(messageId, context.chat[messageId]);
}

function refreshAllMessages() {
    const context = getContext();
    const chatId = context.getCurrentChatId();
    document.querySelectorAll('#chat .mes[mesid]').forEach((element) => {
        const messageId = Number(element.getAttribute('mesid'));
        const message = context.chat[messageId];
        if (message && !message.is_user && parseMarkers(message.mes).length) {
            refreshMessage(messageId, chatId);
        }
    });
}

/**
 * @typedef {{ url: string, prompt: string, negative: string, style: string, model: string }} Picture
 */

/**
 * Saves a picture on the message, and on the swipe it was made for if the user has swiped since.
 * @param {any} message
 * @param {number} swipeId Swipe the marker belongs to
 * @param {import('./lib.js').Marker} marker
 * @param {Picture} picture
 */
function storePhoto(message, swipeId, marker, picture) {
    const entry = { ...picture, kind: marker.kind, description: marker.description, created: Date.now() };
    const targets = [];

    if ((message.swipe_id ?? 0) === swipeId) {
        message.extra ??= {};
        targets.push(message.extra);
    }

    const swipeInfo = message.swipe_info?.[swipeId];
    if (swipeInfo && typeof swipeInfo === 'object') {
        swipeInfo.extra ??= {};
        if (!targets.includes(swipeInfo.extra)) {
            targets.push(swipeInfo.extra);
        }
    }

    for (const extra of targets) {
        extra.phone_photos ??= {};
        extra.phone_photos[marker.key] = entry;
    }
}

/**
 * The looks and avoid list for the character who sent a picture: from their card, or else from
 * Image Generation's Character-specific prompt prefix.
 * @param {any} character
 * @returns {{ looks: string, avoid: string, cast: { name: string, looks: string }[] }}
 */
function getLooksForPictures(character) {
    const card = getCardLooks(character);
    const sd = getContext().extensionSettings.sd ?? {};
    const key = String(character?.avatar ?? '').replace(/\.[^/.]+$/, '');
    return {
        looks: card.looks || String(sd.character_prompts?.[key] ?? '').trim(),
        avoid: card.avoid || String(sd.character_negative_prompts?.[key] ?? '').trim(),
        cast: card.cast,
    };
}

/**
 * Has the chat model turn a photo description into a prompt for the model type.
 * @returns {Promise<string>} The prompt, or '' if the model didn't write a usable one
 */
async function writePrompt(marker, characterName, people, style) {
    const everyone = [...(people.looks ? [{ name: characterName, looks: people.looks }] : []), ...people.cast.filter(x => x.name !== characterName)];
    // Scenario cards can list many people; then only send those named, plus the photographer
    const cast = everyone.length > 8
        ? everyone.filter(x => x.name === characterName || marker.description.toLowerCase().includes(x.name.toLowerCase()))
        : everyone;
    const request = buildWriterRequest({ marker, photographer: characterName, cast, style });
    try {
        const reply = await getContext().generateRaw({ systemPrompt: request.systemPrompt, prompt: request.prompt, responseLength: 400 });
        const prompt = parseWriterReply(reply, style);
        if (!prompt) {
            console.warn(LOG_PREFIX, 'The chat model wrote no usable prompt, using the description instead:', reply);
        }
        return prompt ?? '';
    } catch (error) {
        console.warn(LOG_PREFIX, 'The chat model could not write the prompt, using the description instead', error);
        return '';
    }
}

/**
 * Works out a picture's prompt, negative prompt and model type.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {{ promptOverride?: string, reusePrompt?: boolean, onStage?: (stage: string) => void }} [options]
 *   promptOverride: use this prompt exactly (from the ✎ editor);
 *   reusePrompt: use the picture's saved prompt if it was written for the same model type (↻);
 *   onStage: told what's happening, for the status line
 */
async function preparePicture(marker, message, { promptOverride = '', reusePrompt = false, onStage = () => {} } = {}) {
    const context = getContext();
    const settings = getSettings();
    const character = findCharacter(message)?.character;
    const characterName = message.name || context.name2;
    const people = getLooksForPictures(character);
    const style = chooseStyle(settings.characterStyles[character?.avatar ?? ''] || '', settings.promptStyle);
    const preset = STYLE_PRESETS[style];
    const inPicture = getPeopleInPicture(marker, { characterName, looks: people.looks, cast: people.cast });
    const avoid = isAboutCharacter(marker, characterName) ? people.avoid : '';
    const finish = (prompt) => ({
        prompt,
        negative: [settings.styleQuality ? preset.negative : '', dropConflictingTags(avoid, prompt)].filter(Boolean).join(', '),
        style,
    });

    if (promptOverride.trim()) {
        return finish(promptOverride.trim());
    }
    const saved = reusePrompt ? getPhotos(message)[marker.key] : null;
    if (saved?.prompt && saved.style === style) {
        return finish(saved.prompt);
    }

    const kindTags = String(settings.tags[marker.kind] ?? '');
    let body = '';
    if (settings.promptWriter) {
        onStage('Writing the prompt…');
        body = await writePrompt(marker, characterName, people, style);
    }
    if (body && preset.format !== 'natural') {
        // Saved looks and the kind's tags always make it in, even if the chat model reworded or dropped some
        const required = [...inPicture.map(person => person.looks), kindTags].flatMap(text => text.split(',').map(tag => tag.trim()).filter(Boolean));
        body = ensureTags(body, required);
    }
    if (!body) {
        body = buildFallbackPrompt(marker, { people: inPicture, kindTags, style });
    }

    return finish(addQualityTags(body, settings.styleQuality ? style : '', settings.styleTags));
}

/**
 * Asks the Image Generation extension for one picture, without posting it as a message.
 * The picture is saved to the character's gallery.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {{ promptOverride?: string, reusePrompt?: boolean, onStage?: (stage: string) => void }} [options]
 * @returns {Promise<Picture | null>} The picture, or null if none was made
 */
async function requestPicture(marker, message, options = {}) {
    const context = getContext();
    const command = context.SlashCommandParser.commands.imagine ?? context.SlashCommandParser.commands.sd;
    if (!command) {
        toastr.error('Turn on the Image Generation extension first.', TOAST_TITLE);
        return null;
    }

    const settings = getSettings();
    const character = findCharacter(message)?.character;
    const { prompt, negative, style } = await preparePicture(marker, message, options);

    // extend/edit off: use the prompt as given, without another LLM rewrite or the prompt editor
    const args = { quiet: 'true', extend: 'false', edit: 'false' };
    if (negative) {
        args.negative = negative;
    }

    let orientation = '';
    if (settings.autoOrientation) {
        orientation = chooseOrientation(marker);
        const { width, height } = getDimensions(orientation, settings.size);
        args.width = String(width);
        args.height = String(height);
    }

    const { model, missing } = chooseModel({
        characterModel: settings.characterModels[character?.avatar ?? ''] || '',
        defaultModel: settings.model,
        available: getAvailableModels().map(x => x.value),
    });
    if (model) {
        args.model = model;
    } else if (missing && !warnedModels.has(missing)) {
        warnedModels.add(missing);
        toastr.warning(`The model "${missing}" isn't in Image Generation's model list for its current source, so the model selected there was used.`, TOAST_TITLE);
    }

    console.debug(LOG_PREFIX, { prompt, negative, style, model: model || '(Image Generation\'s)', size: orientation ? `${args.width}x${args.height} ${orientation}` : '(Image Generation\'s)' });

    // The model type's quality tags replace Image Generation's common prefix and negative for this picture only
    const sd = context.extensionSettings.sd;
    const saved = settings.styleQuality && sd ? { prompt_prefix: sd.prompt_prefix, negative_prompt: sd.negative_prompt } : null;
    if (saved) {
        sd.prompt_prefix = '';
        sd.negative_prompt = '';
    }
    options.onStage?.('Drawing the picture…');
    let result;
    try {
        result = await command.callback(args, prompt);
    } finally {
        if (saved) {
            Object.assign(sd, saved);
        }
    }

    const url = typeof result === 'string' ? result : '';
    return url ? { url, prompt, negative, style, model: model || '' } : null;
}

/**
 * Models offered by the Image Generation extension for its current source.
 * @returns {{ value: string, text: string }[]}
 */
function getAvailableModels() {
    return Array.from(document.querySelectorAll('#sd_model option'))
        .map(option => ({ value: option.getAttribute('value') ?? '', text: option.textContent?.trim() ?? '' }))
        .filter(option => option.value);
}

/**
 * The character who wrote a message (group chats record it per message), or else the open character.
 * @param {any} [message]
 * @returns {{ index: number, character: any } | null}
 */
function findCharacter(message) {
    const { characters, characterId } = getContext();
    if (typeof message?.original_avatar === 'string' && message.original_avatar) {
        const index = characters.findIndex(x => x.avatar === message.original_avatar);
        return index >= 0 ? { index, character: characters[index] } : null;
    }
    if (characterId !== undefined && characters[characterId]) {
        return { index: Number(characterId), character: characters[characterId] };
    }
    return null;
}

/**
 * The character's picture settings, saved on their card under data.extensions.phone_photos.
 * The other people are saved as text ("Name: looks" lines), so a card merge never mixes old and new lists.
 * @param {any} character
 * @returns {{ looks: string, avoid: string, frequency: string, castText: string, cast: { name: string, looks: string }[] }}
 */
function getCardLooks(character) {
    const data = character?.data?.extensions?.[MODULE];
    const frequency = FREQUENCIES.includes(data?.frequency) ? data.frequency : 'off';
    const castText = Array.isArray(data?.cast) ? formatCastText(data.cast) : String(data?.cast ?? '').trim();
    return {
        looks: String(data?.looks ?? '').trim(),
        avoid: String(data?.avoid ?? '').trim(),
        frequency,
        castText,
        cast: parseCastText(castText),
    };
}

/** Looks typed into the panel but not yet saved, tied to the character they were typed for */
let unsavedLooks = null;
let unsavedLooksTimer = null;

async function saveLooksNow() {
    clearTimeout(unsavedLooksTimer);
    const pendingLooks = unsavedLooks;
    unsavedLooks = null;
    if (!pendingLooks) {
        return;
    }
    const { characters, writeExtensionField } = getContext();
    const character = characters[pendingLooks.index];
    // The character list can change order; only write if it is still the same character
    if (!character || character.avatar !== pendingLooks.avatar) {
        console.warn(LOG_PREFIX, 'Character changed before their looks were saved', pendingLooks.avatar);
        return;
    }
    const existing = character.data?.extensions?.[MODULE] ?? {};
    await writeExtensionField(pendingLooks.index, MODULE, {
        ...existing,
        looks: pendingLooks.looks,
        avoid: pendingLooks.avoid,
        frequency: pendingLooks.frequency,
        cast: pendingLooks.cast,
    });
}

function onLooksInput() {
    const { characterId, characters } = getContext();
    const character = characters[characterId];
    if (!character) {
        return;
    }
    unsavedLooks = {
        index: Number(characterId),
        avatar: character.avatar,
        looks: String($('#pp_looks').val() ?? '').trim(),
        avoid: String($('#pp_avoid').val() ?? '').trim(),
        frequency: FREQUENCIES.includes(String($('#pp_frequency').val())) ? String($('#pp_frequency').val()) : 'off',
        cast: String($('#pp_cast').val() ?? '').trim(),
    };
    clearTimeout(unsavedLooksTimer);
    unsavedLooksTimer = setTimeout(() => saveLooksNow().catch(error => console.error(LOG_PREFIX, error)), 800);
}

/**
 * Fills a model dropdown, keeping a saved model that the current source doesn't list.
 * @param {JQuery<HTMLSelectElement>} select
 * @param {string} firstLabel Label of the empty "inherit" option
 * @param {string} selected Saved model ID
 */
function fillModelSelect(select, firstLabel, selected) {
    const models = getAvailableModels();
    select.empty().append($('<option>').val('').text(firstLabel));
    if (selected && !models.some(x => x.value === selected)) {
        select.append($('<option>').val(selected).text(`${selected} (not in the current list)`));
    }
    for (const model of models) {
        select.append($('<option>').val(model.value).text(model.text || model.value));
    }
    select.val(selected || '');
}

let watchingSdModels = false;

/**
 * Refreshes the model dropdowns, and starts following Image Generation's model list once it exists
 * (it reloads when its source or key changes).
 */
function refreshModelLists() {
    const sdModelSelect = document.getElementById('sd_model');
    if (sdModelSelect && !watchingSdModels) {
        new MutationObserver(() => updateModelSelects()).observe(sdModelSelect, { childList: true });
        watchingSdModels = true;
    }
    updateModelSelects();
}

function updateModelSelects() {
    const settings = getSettings();
    const { characters, characterId, groupId } = getContext();
    fillModelSelect($('#pp_model'), 'Same as Image Generation', settings.model);

    const character = groupId ? null : characters[characterId];
    if (character) {
        fillModelSelect($('#pp_character_model'), 'Same as above', settings.characterModels[character.avatar] || '');
    }
}

/** Shows the open character's looks and model, or hides that part in group chats and with no character. */
async function updateCharacterBlock() {
    // Save what was typed for the previous character before showing the next one
    await saveLooksNow();

    const { characters, characterId, groupId } = getContext();
    const character = groupId ? null : characters[characterId];
    $('#pp_character_block').toggle(!!character);
    if (!character) {
        return;
    }

    const { looks, avoid, frequency, castText } = getCardLooks(character);
    $('#pp_character_title').text(`${character.name}'s pictures`);
    $('#pp_looks').val(looks);
    $('#pp_avoid').val(avoid);
    $('#pp_cast').val(castText);
    $('#pp_frequency').val(frequency);
    $('#pp_character_style').val(getSettings().characterStyles[character.avatar] || '');
    updateModelSelects();
}

/**
 * The card's lorebook text for the looks writer: its own book, and the lorebook linked to it.
 * @param {any} character
 * @returns {Promise<string>}
 */
async function getLoreText(character) {
    const entries = [...(character?.data?.character_book?.entries ?? [])];
    const linked = character?.data?.extensions?.world;
    if (linked) {
        try {
            const book = await getContext().loadWorldInfo(linked);
            entries.push(...Object.values(book?.entries ?? {}));
        } catch (error) {
            console.warn(LOG_PREFIX, 'Could not read the linked lorebook', linked, error);
        }
    }
    const text = entries
        .filter(entry => entry && !entry.disable && entry.enabled !== false && String(entry.content ?? '').trim())
        .map(entry => {
            const keys = Array.isArray(entry.keys) ? entry.keys : (Array.isArray(entry.key) ? entry.key : []);
            return `[${entry.comment || keys.join(', ') || 'entry'}] ${String(entry.content).trim()}`;
        })
        .join('\n');
    return text.slice(0, 12000);
}

/** Has the chat model write the open character's looks, and the other people's, from the card. */
async function suggestLooks() {
    const context = getContext();
    const found = context.groupId ? null : findCharacter();
    if (!found) {
        return;
    }
    const { character } = found;
    const hasText = ['#pp_looks', '#pp_avoid', '#pp_cast'].some(id => String($(id).val() ?? '').trim());
    if (hasText) {
        const confirmed = await context.callGenericPopup(
            `Replace ${escapeHtml(character.name)}'s Looks, Avoid and Other people with ones written from the card?`,
            context.POPUP_TYPE.CONFIRM,
        );
        if (confirmed !== context.POPUP_RESULT.AFFIRMATIVE) {
            return;
        }
    }

    const substitute = (text) => context.substituteParams(String(text ?? ''));
    const request = buildLooksRequest({
        name: character.name,
        description: substitute(character.description),
        personality: substitute(character.personality),
        scenario: substitute(character.scenario),
        lore: substitute(await getLoreText(character)),
    });

    const button = $('#pp_suggest_looks');
    button.addClass('disabled');
    const toast = toastr.info(`Reading ${character.name}'s card…`, TOAST_TITLE, { timeOut: 0, extendedTimeOut: 0 });
    let reply = '';
    try {
        reply = await context.generateRaw({ systemPrompt: request.systemPrompt, prompt: request.prompt, responseLength: 800 });
    } catch (error) {
        console.error(LOG_PREFIX, 'Looks suggestion failed', error);
        toastr.error(`The chat model request failed: ${error?.message || error}`, TOAST_TITLE);
        return;
    } finally {
        button.removeClass('disabled');
        toastr.clear(toast);
    }

    const suggestion = parseLooksReply(reply);
    if (!suggestion) {
        console.warn(LOG_PREFIX, 'Unusable looks suggestion:', reply);
        toastr.warning('The chat model didn\'t write usable looks. Try again, or write them yourself.', TOAST_TITLE);
        return;
    }
    // Only fill the panel if it still shows the same character
    if (findCharacter()?.character !== character) {
        return;
    }
    $('#pp_looks').val(suggestion.looks);
    $('#pp_avoid').val(suggestion.avoid);
    $('#pp_cast').val(formatCastText(suggestion.cast));
    onLooksInput();
    toastr.success('Looks written from the card and saved on it. Check them: anything the card doesn\'t say was chosen by the chat model.', TOAST_TITLE);
}

const NUDGE_KEY = 'phone_photos_nudge';
const PROMPT_IN_CHAT = 1; // extension_prompt_types.IN_CHAT
const ROLE_SYSTEM = 0; // extension_prompt_roles.SYSTEM
const NUDGE_DEPTH = 1;
const NUDGE_LOOKBACK = 4;

/**
 * Sets or clears the photo reminder just before a reply is written, for the open character.
 * @param {string} [type] Generation type
 */
function updateNudge(type) {
    const context = getContext();
    const settings = getSettings();
    const character = context.groupId ? null : context.characters[context.characterId];
    // No reminder for background requests, for writing as the user, or in group chats
    const skip = !settings.enabled || !character || type === 'quiet' || type === 'impersonate';
    const { frequency } = getCardLooks(character);
    const text = skip ? '' : buildNudge(frequency, {
        characterName: character.name,
        userName: context.name1,
        recentPhoto: hasRecentPhoto(context.chat, NUDGE_LOOKBACK),
    });
    context.setExtensionPrompt(NUDGE_KEY, text, PROMPT_IN_CHAT, NUDGE_DEPTH, false, ROLE_SYSTEM);
}

/** Messages a photo is being added to right now */
const sendingPhoto = new Set();

/**
 * Has the character send a photo from the moment of one of their messages: the chat model writes the
 * description, it's added to the message as a marker (so the story knows), and the picture is made.
 * @param {number} messageId
 */
async function sendPhotoForMessage(messageId) {
    const context = getContext();
    const message = context.chat[messageId];
    if (!message || message.is_user || message.is_system) {
        toastr.warning('Pick one of the character\'s messages.', TOAST_TITLE);
        return;
    }
    if (sendingPhoto.has(messageId)) {
        return;
    }

    const chatId = context.getCurrentChatId();
    const characterName = message.name || context.name2;
    const recent = context.chat.slice(Math.max(0, messageId - 7), messageId + 1)
        .filter(x => !x.is_system)
        .map(x => `${x.name}: ${String(x.mes).slice(0, 800)}`)
        .join('\n\n');

    sendingPhoto.add(messageId);
    const toast = toastr.info(`${characterName} is taking a photo…`, TOAST_TITLE, { timeOut: 0, extendedTimeOut: 0 });
    let reply = '';
    try {
        reply = await context.generateRaw({
            systemPrompt: 'You write the photo a character sends in a texting roleplay. Reply with one line only: '
                + '[📷 Selfie: description] when the character photographs themself, or [📷 Photo: description] otherwise. '
                + 'The description says only what can be seen (clothes, place, pose, expression, framing) in one or two sentences, '
                + 'and fits the latest messages. No other text.',
            prompt: `Latest messages:\n\n${recent}\n\nThe photo ${characterName} sends now:`,
            responseLength: 200,
        });
    } catch (error) {
        console.error(LOG_PREFIX, 'Photo description failed', error);
        toastr.error(`The chat model request failed: ${error?.message || error}`, TOAST_TITLE);
        return;
    } finally {
        sendingPhoto.delete(messageId);
        toastr.clear(toast);
    }

    const photo = parseDescriptionReply(reply);
    if (!photo) {
        console.warn(LOG_PREFIX, 'Unusable photo description:', reply);
        toastr.warning('The chat model didn\'t write a usable photo description. Try again.', TOAST_TITLE);
        return;
    }

    const current = getContext();
    if (current.getCurrentChatId() !== chatId || current.chat[messageId] !== message) {
        return;
    }

    message.mes = appendPhotoToMessage(message.mes, photo);
    if (Array.isArray(message.swipes)) {
        message.swipes[message.swipe_id ?? 0] = message.mes;
    }
    current.updateMessageBlock(messageId, message);
    await current.saveChat();

    const added = parseMarkers(message.mes).at(-1);
    if (added) {
        await generatePhotos(messageId, { keys: [added.key] });
    }
}

function onChatChanged() {
    refreshModelLists();
    updateNudge();
    updateCharacterBlock().catch(error => console.error(LOG_PREFIX, error));
}

/**
 * Makes pictures for a message's markers, one at a time.
 * @param {number} messageId
 * @param {{ keys?: string[] | null, kinds?: Record<string, boolean> | null, limit?: number, promptOverride?: string, reusePrompt?: boolean }} [options]
 *   keys: only these markers (made again even if they already have a picture);
 *   otherwise every marker without a picture, filtered by kinds and capped at limit.
 *   promptOverride: use this exact prompt (from the ✎ editor);
 *   reusePrompt: use each picture's saved prompt (↻).
 * @returns {Promise<number>} How many pictures were attached
 */
async function generatePhotos(messageId, { keys = null, kinds = null, limit = Infinity, promptOverride = '', reusePrompt = false } = {}) {
    const context = getContext();
    const message = context.chat[messageId];
    if (!message || message.is_user || message.is_system) {
        return 0;
    }

    const chatId = context.getCurrentChatId();
    const swipeId = message.swipe_id ?? 0;
    const photos = getPhotos(message);

    let targets = parseMarkers(message.mes).filter((marker, i, all) => all.findIndex(x => x.key === marker.key) === i);
    if (keys) {
        targets = targets.filter(marker => keys.includes(marker.key));
    } else {
        targets = targets.filter(marker => !photos[marker.key]);
        if (kinds) {
            targets = targets.filter(marker => kinds[marker.kind]);
        }
        targets = targets.slice(0, Math.max(0, limit));
    }

    let made = 0;
    for (const marker of targets) {
        const pendingKey = getPendingKey(chatId, messageId, marker.key);
        if (pending.has(pendingKey)) {
            continue;
        }
        const job = startJob(pendingKey);

        refreshMessage(messageId, chatId);

        let picture = null;
        try {
            picture = await requestPicture(marker, message, { promptOverride, reusePrompt, onStage: stage => setStage(job, stage) });
        } catch (error) {
            console.error(LOG_PREFIX, 'Picture generation failed', error);
            toastr.error(`The ${KIND_LABELS[marker.kind].toLowerCase()} wasn't made: ${error?.message || error}`, TOAST_TITLE);
        } finally {
            pending.delete(pendingKey);
        }

        const current = getContext();
        const messageStillThere = current.getCurrentChatId() === chatId && current.chat[messageId] === message;
        if (picture && messageStillThere) {
            storePhoto(message, swipeId, marker, picture);
            await current.saveChat();
            made++;
        } else if (picture) {
            toastr.info('The picture is in the character\'s gallery, but the chat changed before it could be attached.', TOAST_TITLE);
        }

        refreshMessage(messageId, chatId);
    }

    return made;
}

function findLastCharacterMessageId() {
    const { chat } = getContext();
    for (let i = chat.length - 1; i >= 0; i--) {
        if (!chat[i].is_user && !chat[i].is_system) {
            return i;
        }
    }
    return -1;
}

function onMessageReceived(messageId, type) {
    const settings = getSettings();
    // Greetings are skipped so opening or re-rolling a chat never spends credits on its own
    if (!settings.enabled || !settings.autoGenerate || type === 'first_message') {
        return;
    }
    const id = Number(messageId);
    // Let SillyTavern finish rendering the message first
    setTimeout(() => {
        generatePhotos(id, { kinds: settings.autoKinds, limit: Number(settings.maxPerMessage) || 0 })
            .catch(error => console.error(LOG_PREFIX, error));
    }, 0);
}

function onPictureButtonClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const button = event.currentTarget;
    const messageId = Number(button.closest('.mes')?.getAttribute('mesid'));
    const key = button.getAttribute('data-pp-key');
    if (!Number.isInteger(messageId) || !key) {
        return;
    }
    // ↻ keeps the prompt and only changes the seed; ✎ is for a new prompt
    const reusePrompt = button.classList.contains('custom-pp-regen');
    generatePhotos(messageId, { keys: [key], reusePrompt }).catch(error => console.error(LOG_PREFIX, error));
}

/**
 * Tapping a picture opens it in SillyTavern's image viewer, over the chat. Tap again to zoom; tap outside to close.
 * @param {JQuery.ClickEvent} event
 */
function onPictureClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const image = event.currentTarget;
    if (image.closest('.custom-pp-busy')) {
        return;
    }
    const context = getContext();
    const messageId = Number(image.closest('.mes')?.getAttribute('mesid'));
    const photo = getPhotos(context.chat[messageId])[image.getAttribute('data-pp-key') ?? ''];

    const enlarged = document.createElement('img');
    enlarged.src = image.getAttribute('src') ?? '';
    enlarged.alt = image.getAttribute('alt') ?? '';
    enlarged.classList.add('img_enlarged');
    const holder = document.createElement('div');
    holder.classList.add('img_enlarged_holder');
    holder.append(enlarged);
    const container = document.createElement('div');
    container.classList.add('img_enlarged_container');
    container.append(holder);
    if (photo?.description) {
        const caption = document.createElement('div');
        caption.classList.add('pp_viewer_caption');
        caption.textContent = `📷 ${KIND_LABELS[photo.kind] ?? 'Photo'}: ${photo.description}`;
        caption.addEventListener('click', e => e.stopPropagation());
        container.append(caption);
    }
    enlarged.addEventListener('click', (e) => {
        enlarged.classList.toggle('zoomed');
        e.stopPropagation();
    });

    const popup = new context.Popup(container, context.POPUP_TYPE.DISPLAY, '', { large: true, transparent: true, animation: 'fast' });
    popup.dlg.style.width = 'unset';
    popup.dlg.style.height = 'unset';
    popup.dlg.addEventListener('click', () => popup.completeCancelled());
    popup.show();
}

/**
 * ✎ on a picture: shows its prompt to change, then makes the picture again with the new prompt.
 * Clearing the box has the prompt written afresh.
 */
async function onEditPromptClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const button = event.currentTarget;
    const messageId = Number(button.closest('.mes')?.getAttribute('mesid'));
    const key = button.getAttribute('data-pp-key');
    const context = getContext();
    const message = context.chat[messageId];
    if (!Number.isInteger(messageId) || !key || !message) {
        return;
    }

    const photo = getPhotos(message)[key];
    const typeLabel = STYLE_PRESETS[photo?.style]?.label;
    const intro = `<h3>Picture prompt</h3><p>${typeLabel ? `Written for ${escapeHtml(typeLabel)}. ` : ''}`
        + 'Change it and click Make again to make the picture with it (spends a credit). Clear it to have a new prompt written.'
        + (photo?.negative ? `<br><small>Negative: ${escapeHtml(photo.negative)}</small>` : '')
        + '</p>';
    const result = await context.callGenericPopup(intro, context.POPUP_TYPE.INPUT, photo?.prompt ?? '', { rows: 8, wide: true, leftAlign: true, okButton: 'Make again', cancelButton: 'Cancel' });
    if (result === null || result === false || result === undefined) {
        return;
    }
    await generatePhotos(messageId, { keys: [key], promptOverride: String(result) });
}

function renderSettings() {
    const settings = getSettings();
    const kindCheckboxes = KINDS.map(kind => `
        <label class="checkbox_label" for="pp_auto_${kind}">
            <input type="checkbox" id="pp_auto_${kind}" data-kind="${kind}" class="pp_auto_kind" ${settings.autoKinds[kind] ? 'checked' : ''}>
            <span>${KIND_LABELS[kind]}s</span>
        </label>`).join('');
    const tagFields = KINDS.map(kind => `
        <label for="pp_tags_${kind}"><small>Tags added to ${KIND_LABELS[kind].toLowerCase()}s</small></label>
        <input type="text" id="pp_tags_${kind}" data-kind="${kind}" class="text_pole pp_tags" value="${escapeHtml(settings.tags[kind])}">`).join('');
    const styleOptions = PROMPT_STYLES.map(style => `<option value="${style}">${escapeHtml(STYLE_PRESETS[style].label)}</option>`).join('');

    const html = `
    <div class="phone-photos-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Phone Photos</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label" for="pp_enabled">
                    <input type="checkbox" id="pp_enabled" ${settings.enabled ? 'checked' : ''}>
                    <span>Show pictures in place of [📷 …] markers</span>
                </label>
                <label class="checkbox_label" for="pp_auto">
                    <input type="checkbox" id="pp_auto" ${settings.autoGenerate ? 'checked' : ''}>
                    <span>Make pictures automatically for new messages</span>
                </label>
                <div class="pp_kinds">${kindCheckboxes}</div>
                <label for="pp_model"><small>Model for pictures</small></label>
                <select id="pp_model" class="text_pole"></select>
                <label for="pp_style"><small>Model type: how prompts are written. Set it to match the model.</small></label>
                <select id="pp_style" class="text_pole">${styleOptions}</select>
                <label class="checkbox_label" for="pp_prompt_writer">
                    <input type="checkbox" id="pp_prompt_writer" ${settings.promptWriter ? 'checked' : ''}>
                    <span>Have the chat model write each picture's prompt</span>
                </label>
                <label class="checkbox_label" for="pp_style_quality">
                    <input type="checkbox" id="pp_style_quality" ${settings.styleQuality ? 'checked' : ''}>
                    <span>Use the model type's quality tags and negative prompt instead of Image Generation's common ones</span>
                </label>
                <label for="pp_style_tags"><small>Style tags: added to every picture, after the quality tags (e.g. semi-realistic, photorealistic)</small></label>
                <input type="text" id="pp_style_tags" class="text_pole" value="${escapeHtml(settings.styleTags)}">
                <div id="pp_character_block" class="pp_character_block">
                    <h4 id="pp_character_title">This character's pictures</h4>
                    <label for="pp_looks"><small>Looks: used for their selfies, and for pictures that name them</small></label>
                    <textarea id="pp_looks" class="text_pole textarea_compact" rows="3" placeholder="1girl, adult woman, chestnut hair, shoulder-length hair, hazel eyes, freckles, slim, medium breasts"></textarea>
                    <label for="pp_avoid"><small>Avoid: added to the negative prompt for those pictures</small></label>
                    <textarea id="pp_avoid" class="text_pole textarea_compact" rows="2" placeholder="child, aged down"></textarea>
                    <label for="pp_cast"><small>Other people: one per line, "Name: looks". Used when a picture's description names them.</small></label>
                    <textarea id="pp_cast" class="text_pole textarea_compact" rows="4" placeholder="Marco: 1boy, adult man, black hair, short hair, brown eyes, stubble, tall, muscular"></textarea>
                    <div class="pp_buttons">
                        <div id="pp_suggest_looks" class="menu_button menu_button_icon" title="Have the chat model write Looks, Avoid and Other people from the card's description and lorebook">
                            <i class="fa-solid fa-wand-magic-sparkles"></i><span>Write from card</span>
                        </div>
                    </div>
                    <small class="pp_help">
                        Danbooru tags, in this order: ${escapeHtml(LOOKS_ORDER)}. No clothes, so each photo can dress them for the moment.
                        The same tags in the same order every time keep a person looking the same; for Krea they're turned into sentences.
                        Saved on the character's card, so they travel with it. If Looks is empty, Image Generation's Character-specific prompt prefix is used.
                    </small>
                    <label for="pp_frequency"><small>Photo reminders: nudge them to send photos on their own</small></label>
                    <select id="pp_frequency" class="text_pole">
                        <option value="off">Off</option>
                        <option value="sometimes">Sometimes: when none of their last ${NUDGE_LOOKBACK} messages had one</option>
                        <option value="often">Often: before every reply</option>
                    </select>
                    <label for="pp_character_model"><small>Model</small></label>
                    <select id="pp_character_model" class="text_pole"></select>
                    <label for="pp_character_style"><small>Model type</small></label>
                    <select id="pp_character_style" class="text_pole"><option value="">Same as above</option>${styleOptions}</select>
                </div>
                <label for="pp_max"><small>Most pictures made automatically per message</small></label>
                <input type="number" id="pp_max" class="text_pole" min="0" max="20" step="1" value="${Number(settings.maxPerMessage)}">
                <label class="checkbox_label" for="pp_auto_orientation">
                    <input type="checkbox" id="pp_auto_orientation" ${settings.autoOrientation ? 'checked' : ''}>
                    <span>Pick portrait or landscape for each picture</span>
                </label>
                <div class="pp_size">
                    <div>
                        <label for="pp_size_long"><small>Long side (px)</small></label>
                        <input type="number" id="pp_size_long" class="text_pole" min="256" max="2048" step="64" value="${Number(settings.size.long)}">
                    </div>
                    <div>
                        <label for="pp_size_short"><small>Short side (px)</small></label>
                        <input type="number" id="pp_size_short" class="text_pole" min="256" max="2048" step="64" value="${Number(settings.size.short)}">
                    </div>
                </div>
                <small class="pp_help">Selfies and screenshots are portrait. Photos are portrait unless the description sounds like a wide scene (a view, street, beach, room, table, group). Off: Image Generation's size is used.</small>
                <label class="checkbox_label" for="pp_captions">
                    <input type="checkbox" id="pp_captions" ${settings.showCaptions ? 'checked' : ''}>
                    <span>Show the description under each picture</span>
                </label>
                ${tagFields}
                <small class="pp_help">
                    Uses the source set in Image Generation, and its model unless one is chosen above.
                    The model list is the one Image Generation shows for its current source.
                    The chat model writes each prompt for the model type from the description and the saved looks; if it can't, the looks and description are used as they are.
                    Hover a picture to see its prompt; ✎ changes it.
                    <code>/phonephotos</code> makes the missing pictures in the last message.
                </small>
            </div>
        </div>
    </div>`;

    $('#extensions_settings2').append(html);

    const save = () => getContext().saveSettingsDebounced();
    $('#pp_enabled').on('input', function () {
        settings.enabled = !!$(this).prop('checked');
        save();
        refreshAllMessages();
    });
    $('#pp_auto').on('input', function () {
        settings.autoGenerate = !!$(this).prop('checked');
        save();
    });
    $('.pp_auto_kind').on('input', function () {
        settings.autoKinds[$(this).data('kind')] = !!$(this).prop('checked');
        save();
    });
    $('#pp_max').on('input', function () {
        const value = Number($(this).val());
        settings.maxPerMessage = Number.isFinite(value) ? Math.max(0, Math.round(value)) : DEFAULT_SETTINGS.maxPerMessage;
        save();
    });
    $('#pp_captions').on('input', function () {
        settings.showCaptions = !!$(this).prop('checked');
        save();
        refreshAllMessages();
    });
    $('.pp_tags').on('input', function () {
        settings.tags[$(this).data('kind')] = String($(this).val());
        save();
    });
    $('#pp_model').on('change', function () {
        settings.model = String($(this).val() ?? '');
        save();
    });
    $('#pp_auto_orientation').on('input', function () {
        settings.autoOrientation = !!$(this).prop('checked');
        $('.phone-photos-settings .pp_size').toggle(settings.autoOrientation);
        save();
    });
    $('.phone-photos-settings .pp_size').toggle(!!settings.autoOrientation);
    $('#pp_size_long, #pp_size_short').on('input', function () {
        const side = this.id === 'pp_size_long' ? 'long' : 'short';
        const value = Number($(this).val());
        if (Number.isFinite(value) && value >= 256) {
            settings.size[side] = Math.round(value);
            save();
        }
    });
    $('#pp_looks, #pp_avoid, #pp_cast').on('input', onLooksInput);
    $('#pp_frequency').on('change', onLooksInput);
    $('#pp_suggest_looks').on('click', function () {
        if (!$(this).hasClass('disabled')) {
            suggestLooks().catch(error => console.error(LOG_PREFIX, error));
        }
    });
    $('#pp_style').val(chooseStyle('', settings.promptStyle)).on('change', function () {
        settings.promptStyle = chooseStyle('', String($(this).val()));
        save();
    });
    $('#pp_prompt_writer').on('input', function () {
        settings.promptWriter = !!$(this).prop('checked');
        save();
    });
    $('#pp_style_quality').on('input', function () {
        settings.styleQuality = !!$(this).prop('checked');
        save();
    });
    $('#pp_style_tags').on('input', function () {
        settings.styleTags = String($(this).val() ?? '');
        save();
    });
    $('#pp_character_style').on('change', function () {
        const key = findCharacter()?.character?.avatar;
        if (!key) {
            return;
        }
        const value = String($(this).val() ?? '');
        if (STYLE_PRESETS[value]) {
            settings.characterStyles[key] = value;
        } else {
            delete settings.characterStyles[key];
        }
        save();
    });
    $('#pp_character_model').on('change', function () {
        const key = findCharacter()?.character?.avatar;
        if (!key) {
            return;
        }
        const value = String($(this).val() ?? '');
        if (value) {
            settings.characterModels[key] = value;
        } else {
            delete settings.characterModels[key];
        }
        save();
    });
}

function registerCommand() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = getContext();
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'phonephotos',
        callback: async (_args, value) => {
            const text = String(value ?? '').trim();
            const messageId = text === '' ? findLastCharacterMessageId() : Number(text);
            if (!Number.isInteger(messageId) || !getContext().chat[messageId]) {
                toastr.warning('No such message.', TOAST_TITLE);
                return '0';
            }
            const made = await generatePhotos(messageId, { kinds: getSettings().autoKinds });
            return String(made);
        },
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'message ID (default: the last character message)',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: false,
            }),
        ],
        returns: 'number of pictures made',
        helpString: 'Makes the missing pictures for the [📷 Photo: …] and [📷 Selfie: …] markers in a message, for the kinds ticked in Phone Photos settings.',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'sendphoto',
        callback: async (_args, value) => {
            const text = String(value ?? '').trim();
            const messageId = text === '' ? findLastCharacterMessageId() : Number(text);
            if (!Number.isInteger(messageId) || !getContext().chat[messageId]) {
                toastr.warning('No such message.', TOAST_TITLE);
                return '';
            }
            await sendPhotoForMessage(messageId);
            return '';
        },
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'message ID (default: the last character message)',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: false,
            }),
        ],
        helpString: 'The character sends a photo from the moment of a message: the chat model writes the description, it is added to the message, and the picture is made.',
    }));
}

function addMessageButton() {
    const buttons = document.querySelector('#message_template .mes_buttons .extraMesButtons');
    if (!buttons || buttons.querySelector('.pp_send_photo')) {
        return;
    }
    const button = document.createElement('div');
    button.className = 'mes_button pp_send_photo fa-solid fa-camera';
    button.title = 'Send a photo from this moment (uses the chat model and a picture credit)';
    buttons.prepend(button);
}

function onSendPhotoClick(event) {
    const messageId = Number(event.currentTarget.closest('.mes')?.getAttribute('mesid'));
    if (Number.isInteger(messageId)) {
        sendPhotoForMessage(messageId).catch(error => console.error(LOG_PREFIX, error));
    }
}

jQuery(() => {
    const context = getContext();
    getSettings();
    renderSettings();
    registerCommand();

    context.messageFormatter.addHook(formatMessage, { stage: context.messageFormatter.stage.AFTER_MARKDOWN });
    context.eventSource.on(context.eventTypes.MESSAGE_RECEIVED, onMessageReceived);
    context.eventSource.on(context.eventTypes.CHAT_CHANGED, onChatChanged);
    // Set right before each reply's prompt is put together
    context.eventSource.on(context.eventTypes.GENERATION_AFTER_COMMANDS, (type) => updateNudge(type));
    $(document).on('click', '#chat .custom-pp-generate, #chat .custom-pp-regen', onPictureButtonClick);
    $(document).on('click', '#chat .custom-pp-img', onPictureClick);
    $(document).on('click', '#chat .custom-pp-edit', (event) => onEditPromptClick(event).catch(error => console.error(LOG_PREFIX, error)));
    addMessageButton();
    $(document).on('click', '#chat .pp_send_photo', onSendPhotoClick);
    $('.phone-photos-settings .inline-drawer-toggle').on('click', refreshModelLists);
    onChatChanged();

    // Messages already on screen were rendered before the hook existed
    refreshAllMessages();
});
