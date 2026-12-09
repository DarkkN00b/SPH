// Phone Photos: turns [📷 Photo: …] and [📷 Selfie: …] markers in character messages into real pictures,
// made with whatever source is selected in SillyTavern's Image Generation extension.
import { KINDS, buildPrompt, chooseModel, escapeHtml, parseMarkers, replaceMarkersInHtml } from './lib.js';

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
    const prompt = buildPrompt(marker, { characterName: message.name || name2, tags: settings.tags });

    // extend/edit off: use the description as written, without an LLM rewrite or the prompt editor
    const args = { quiet: 'true', extend: 'false', edit: 'false' };

    const { model, missing } = chooseModel({
        characterModel: settings.characterModels[getCharacterKey(message)] || '',
        defaultModel: settings.model,
        available: getAvailableModels().map(x => x.value),
    });
    if (model) {
        args.model = model;
    } else if (missing && !warnedModels.has(missing)) {
        warnedModels.add(missing);
        toastr.warning(`The model "${missing}" isn't in Image Generation's model list for its current source, so the model selected there was used.`, TOAST_TITLE);
    }

    console.debug(LOG_PREFIX, 'Prompt:', prompt, 'Model:', model || '(Image Generation\'s)');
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
 * Key for per-character settings: the character's avatar file name.
 * @param {any} [message] Use the character who wrote this message; otherwise the open character
 * @returns {string}
 */
function getCharacterKey(message) {
    const { characters, characterId } = getContext();
    if (typeof message?.original_avatar === 'string' && message.original_avatar) {
        return message.original_avatar;
    }
    return characterId !== undefined ? (characters[characterId]?.avatar ?? '') : '';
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
    $('#pp_character_model_block').toggle(!!character);
    if (character) {
        $('#pp_character_model_label').text(`Model for ${character.name}`);
        fillModelSelect($('#pp_character_model'), 'Same as above', settings.characterModels[character.avatar] || '');
    }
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
                <div id="pp_character_model_block">
                    <label for="pp_character_model"><small id="pp_character_model_label">Model for this character</small></label>
                    <select id="pp_character_model" class="text_pole"></select>
                </div>
                <label for="pp_max"><small>Most pictures made automatically per message</small></label>
                <input type="number" id="pp_max" class="text_pole" min="0" max="20" step="1" value="${Number(settings.maxPerMessage)}">
                <label class="checkbox_label" for="pp_captions">
                    <input type="checkbox" id="pp_captions" ${settings.showCaptions ? 'checked' : ''}>
                    <span>Show the description under each picture</span>
                </label>
                ${tagFields}
                <small class="pp_help">
                    Uses the source, size and style set in Image Generation, and its model unless one is chosen above.
                    The model list is the one Image Generation shows for its current source.
                    Selfies, and pictures that name the character, start with the character's prompt prefix
                    (Image Generation → Character-specific prompt prefix), so put the character's looks there.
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
    $('#pp_character_model').on('change', function () {
        const key = getCharacterKey();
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
}

jQuery(() => {
    const context = getContext();
    getSettings();
    renderSettings();
    registerCommand();

    context.messageFormatter.addHook(formatMessage, { stage: context.messageFormatter.stage.AFTER_MARKDOWN });
    context.eventSource.on(context.eventTypes.MESSAGE_RECEIVED, onMessageReceived);
    context.eventSource.on(context.eventTypes.CHAT_CHANGED, refreshModelLists);
    $(document).on('click', '#chat .custom-pp-generate, #chat .custom-pp-regen', onPictureButtonClick);
    $('.phone-photos-settings .inline-drawer-toggle').on('click', refreshModelLists);
    refreshModelLists();

    // Messages already on screen were rendered before the hook existed
    refreshAllMessages();
});
