// Phone Photos: turns [📷 Photo: …] and [📷 Selfie: …] markers in character messages into real pictures,
// made with whatever source is selected in SillyTavern's Image Generation extension.
import {
    FREQUENCIES,
    KINDS,
    appendPhotoToMessage,
    buildNudge,
    buildPrompt,
    chooseModel,
    chooseOrientation,
    escapeHtml,
    getDimensions,
    hasRecentPhoto,
    isAboutCharacter,
    parseDescriptionReply,
    parseMarkers,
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
    tags: Object.freeze({ photo: '', selfie: 'selfie, looking at viewer', screenshot: 'phone screenshot, user interface' }),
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
});

/** Pictures being made right now, as `${chatId}|${messageId}|${markerKey}` */
const pending = new Set();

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
 * @param {boolean} isPending
 * @param {boolean} canGenerate
 */
function renderMarker(marker, photo, isPending, canGenerate) {
    const settings = getSettings();
    const label = KIND_LABELS[marker.kind];
    const key = escapeHtml(marker.key);
    const description = escapeHtml(marker.description);
    const caption = `<span class="pp-caption">📷 ${label}: ${description}</span>`;

    if (photo?.url) {
        const url = escapeHtml(photo.url);
        return `<span class="pp-photo pp-ready">`
            + `<a href="${url}" target="_blank"><img src="${url}" alt="${description}" title="${label}: ${description}"></a>`
            + `<span class="pp-bar">${settings.showCaptions ? caption : '<span class="pp-spacer"></span>'}`
            + (canGenerate ? `<button type="button" class="pp-regen" data-pp-key="${key}" title="Make this picture again (spends a credit)">↻</button>` : '')
            + `</span></span>`;
    }

    if (isPending) {
        return `<span class="pp-photo pp-pending"><span class="pp-placeholder"><i class="fa-solid fa-camera fa-beat-fade"></i> Sending ${label.toLowerCase()}…</span>${caption}</span>`;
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
        const isPending = !!message && pending.has(getPendingKey(chatId, messageId, marker.key));
        return renderMarker(marker, photos[marker.key], isPending, !!message);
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
 * Saves a picture on the message, and on the swipe it was made for if the user has swiped since.
 * @param {any} message
 * @param {number} swipeId Swipe the marker belongs to
 * @param {import('./lib.js').Marker} marker
 * @param {string} url
 */
function storePhoto(message, swipeId, marker, url) {
    const entry = { url, kind: marker.kind, description: marker.description, created: Date.now() };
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
 * Asks the Image Generation extension for one picture, without posting it as a message.
 * The picture is saved to the character's gallery.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @returns {Promise<string>} Picture URL, or '' if none was made
 */
async function requestPicture(marker, message) {
    const { SlashCommandParser, name2 } = getContext();
    const command = SlashCommandParser.commands.imagine ?? SlashCommandParser.commands.sd;
    if (!command) {
        toastr.error('Turn on the Image Generation extension first.', TOAST_TITLE);
        return '';
    }

    const settings = getSettings();
    const character = findCharacter(message)?.character;
    const { looks, avoid } = getCardLooks(character);
    const characterName = message.name || name2;
    const prompt = buildPrompt(marker, { characterName, tags: settings.tags, looks });

    // extend/edit off: use the description as written, without an LLM rewrite or the prompt editor
    const args = { quiet: 'true', extend: 'false', edit: 'false' };

    // Added to Image Generation's common negative prompt
    if (avoid && isAboutCharacter(marker, characterName)) {
        args.negative = avoid;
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

    console.debug(LOG_PREFIX, 'Prompt:', prompt, 'Model:', model || '(Image Generation\'s)', 'Size:', orientation ? `${args.width}x${args.height} ${orientation}` : '(Image Generation\'s)');
    const result = await command.callback(args, prompt);
    return typeof result === 'string' ? result : '';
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
 * @param {any} character
 * @returns {{ looks: string, avoid: string, frequency: string }}
 */
function getCardLooks(character) {
    const data = character?.data?.extensions?.[MODULE];
    const frequency = FREQUENCIES.includes(data?.frequency) ? data.frequency : 'off';
    return { looks: String(data?.looks ?? '').trim(), avoid: String(data?.avoid ?? '').trim(), frequency };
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

    const { looks, avoid, frequency } = getCardLooks(character);
    $('#pp_character_title').text(`${character.name}'s pictures`);
    $('#pp_looks').val(looks);
    $('#pp_avoid').val(avoid);
    $('#pp_frequency').val(frequency);
    updateModelSelects();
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
 * @param {{ keys?: string[] | null, kinds?: Record<string, boolean> | null, limit?: number }} [options]
 *   keys: only these markers (made again even if they already have a picture);
 *   otherwise every marker without a picture, filtered by kinds and capped at limit.
 * @returns {Promise<number>} How many pictures were attached
 */
async function generatePhotos(messageId, { keys = null, kinds = null, limit = Infinity } = {}) {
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

        pending.add(pendingKey);
        refreshMessage(messageId, chatId);

        let url = '';
        try {
            url = await requestPicture(marker, message);
        } catch (error) {
            console.error(LOG_PREFIX, 'Picture generation failed', error);
        } finally {
            pending.delete(pendingKey);
        }

        const current = getContext();
        const messageStillThere = current.getCurrentChatId() === chatId && current.chat[messageId] === message;
        if (url && messageStillThere) {
            storePhoto(message, swipeId, marker, url);
            await current.saveChat();
            made++;
        } else if (url) {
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
    generatePhotos(messageId, { keys: [key] }).catch(error => console.error(LOG_PREFIX, error));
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
                <div id="pp_character_block" class="pp_character_block">
                    <h4 id="pp_character_title">This character's pictures</h4>
                    <label for="pp_looks"><small>Looks: added at the start of their selfies, and of pictures that name them</small></label>
                    <textarea id="pp_looks" class="text_pole textarea_compact" rows="3" placeholder="1girl, adult, chestnut hair, shoulder-length hair, hazel eyes, freckles"></textarea>
                    <label for="pp_avoid"><small>Avoid: added to the negative prompt for those pictures</small></label>
                    <textarea id="pp_avoid" class="text_pole textarea_compact" rows="2" placeholder="child, aged down"></textarea>
                    <small class="pp_help">Saved on the character's card, so it travels with it. If Looks is empty, Image Generation's Character-specific prompt prefix is used.</small>
                    <label for="pp_frequency"><small>Photo reminders: nudge them to send photos on their own</small></label>
                    <select id="pp_frequency" class="text_pole">
                        <option value="off">Off</option>
                        <option value="sometimes">Sometimes: when none of their last ${NUDGE_LOOKBACK} messages had one</option>
                        <option value="often">Often: before every reply</option>
                    </select>
                    <label for="pp_character_model"><small>Model</small></label>
                    <select id="pp_character_model" class="text_pole"></select>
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
                    Uses the source, size and style set in Image Generation, and its model unless one is chosen above.
                    The model list is the one Image Generation shows for its current source.
                    Selfies, and pictures that name the character, start with the character's Looks (open their chat to edit them).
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
    $('#pp_looks, #pp_avoid').on('input', onLooksInput);
    $('#pp_frequency').on('change', onLooksInput);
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
    addMessageButton();
    $(document).on('click', '#chat .pp_send_photo', onSendPhotoClick);
    $('.phone-photos-settings .inline-drawer-toggle').on('click', refreshModelLists);
    onChatChanged();

    // Messages already on screen were rendered before the hook existed
    refreshAllMessages();
});
