// Phone Photos: turns [📷 Photo: …], [📷 Selfie: …] and [📷 Screenshot: …] markers in character messages into
// real pictures, and on request shows what the user sees (POV). The prompt is written from the character cards
// and the scene; the picture is made with Kyrune (built in) or with whatever source is selected in SillyTavern's
// Image Generation extension.
import {
    FREQUENCIES,
    KINDS,
    POV_KEY,
    PROMPT_STYLES,
    SAFETY_NEGATIVE,
    STYLE_PRESETS,
    THROAT_NEGATIVE,
    addQualityTags,
    appendPhotoToMessage,
    buildBasePromptRequest,
    buildFallbackPrompt,
    buildNudge,
    buildPovRequest,
    povLeftBehind,
    povMovesNote,
    buildSentPhotoRequest,
    buildWriterRequest,
    chooseModel,
    chooseOrientation,
    chooseStyle,
    clip,
    ensureTags,
    escapeHtml,
    findLatestOutfit,
    findLatestPlace,
    findLoreEntries,
    findNamedPeople,
    splitAtMarker,
    takeIntentLine,
    textSentWith,
    findTrackerLooks,
    findTrackerOutfit,
    findTrackerValues,
    formatTracker,
    addPlace,
    findLatestShot,
    fillFromLooks,
    withCarriedFringe,
    findClothingNote,
    describeInSentence,
    fixTimeOfDay,
    withoutInventedMarks,
    withoutLooseClothes,
    withoutClothesLying,
    saysWhatsWorn,
    fixArmSupport,
    fixBodysuit,
    fixPovScene,
    looseHair,
    showsCharacter,
    takeSentenceLine,
    endWithSentence,
    getPhotoHour,
    dropTakenOff,
    fixCamera,
    kindTagsFor,
    croppedMan,
    countWomen,
    womenInPicture,
    shotPastHer,
    colorsFromMessage,
    fixLookTags,
    fixSelfiePhone,
    getDimensions,
    getLookGuards,
    getPeopleGuards,
    getNameVariants,
    getOwnTrackerValue,
    getStyleTags,
    getTrackerModules,
    guessGender,
    holderFraming,
    herViewOfHim,
    howNamed,
    leastFraming,
    refersToSender,
    speaksAsSender,
    getMarkGuards,
    getViewerGuards,
    addPovAngle,
    fixPovBody,
    fixPovEyes,
    fixLegLock,
    settleFaces,
    addSkinContrast,
    calmShyFace,
    showPussy,
    coveredByTop,
    towardRoom,
    shirtHem,
    suckingHard,
    restingFront,
    seatedRide,
    fixProneBone,
    bentOverEdge,
    herShotInSex,
    herShotSide,
    addCumshot,
    strokesTheBase,
    wetWithSpit,
    creampieLook,
    breastsFromBehind,
    wholeInFrame,
    fixOverEdgeView,
    asFrame,
    isVideoStill,
    isReplayedFootage,
    withMatchingBottom,
    looseCondoms,
    addSexHeat,
    sexFace,
    sexGaze,
    herExpression,
    addLighting,
    keepNippleTone,
    condomInMouth,
    roughSex,
    roughSexSkin,
    herRimming,
    herViewOral,
    mouthFinishFocus,
    takenFromBehind,
    fromHisPillow,
    eyesToLens,
    dropFramingLeaks,
    oralDepth,
    noGhostReflection,
    glassTags,
    hairShadeAsTagged,
    marksOutOfView,
    wetCock,
    penisSize,
    shoesOutOfView,
    knownTags,
    asideAsSaid,
    herOwnEyes,
    notHerView,
    oralIsNotSex,
    strayCondoms,
    findBodyState,
    carryBodyState,
    roomTellsStory,
    hisLooks,
    pinnedWrists,
    shadowMan,
    asksShadowMan,
    pinnedClose,
    addCondom,
    wornCondom,
    condomGuards,
    penisBesideFace,
    phoneSetDown,
    sceneForLoras,
    atTheBrink,
    onTheBedAsSaid,
    buildSendPhotoRequest,
    withoutViewerClause,
    withoutViewerName,
    reconcileNegative,
    withoutAskedFor,
    condomState,
    narratorPhotoSender,
    cardLoras,
    fixHerRide,
    handsAtWork,
    withoutViewerFace,
    withoutComicEffects,
    withoutCumRope,
    fixFlaccid,
    addBreastWeight,
    getRealismGuards,
    hasWriterLines,
    chooseLoras,
    findLoraPreset,
    presetLoras,
    updatePresetLoras,
    dropRetiredLoras, RETIRED_AT_FIRST, fixKinksSheet, KINKS_SHEET_FIX_NAME,
    relinkLoras,
    kyruneSampling,
    findSamplingPreset,
    mergeSampling,
    KYRUNE_SAMPLING_DEFAULTS,
    KYRUNE_MAX_LORAS,
    loraStrength,
    getTrackerNames,
    usesTrackerModule,
    withoutCameraTalk,
    hasRecentPhoto,
    insertPhotoInMessage,
    isAboutCharacter,
    mentionsName,
    namedOnlyAsOwner,
    mentionsSentPhoto,
    mergeBasePrompts,
    parseBasePromptReply,
    parseDescriptionReply,
    parseMarkers,
    parsePovReply,
    parseSentPhotoReply,
    parseWriterReply,
    ratePicture,
    rateForSafety,
    readCamera,
    readFraming,
    withoutLooks,
    readCarriedCast,
    pickLookForm,
    readCarriedLooks,
    readCardAvoid,
    cardAvoidApplies,
    keepOutCardAvoid,
    seenMarks,
    readCardHair,
    hairStateFor,
    wearHairState,
    withoutHairStates,
    findHairNote,
    sceneFacts,
    replaceMarkersInHtml,
    splitUndressedLooks,
    takeCameraLine,
    takeOutfitLines,
    takePlaceLine,
    takeRatingLine,
} from './lib.js';
import { generateKyruneImage, listKyruneLoras, listKyruneModels } from './kyrune.js';
import {
    CHAT_NOTES_KEY,
    FIELD_KINDS,
    LOOKS_SHEET,
    NEW_INDEX,
    NOTES_KEY,
    STARTER_SHEET,
    buildRecordForm,
    buildSheetInjection,
    buildSheetRequest,
    fieldsFromSchema,
    findNotes,
    getOwnNote,
    isBusyError,
    normalizeSheet,
    parseSheetReply,
    recordFromForm,
    renderSheetHtml,
    schemaFromFields,
    settleFields,
    sheetFromZTracker,
    updateLooksSheet,
} from './sheets.js';

const MODULE = 'phone_photos';
const LOG_PREFIX = '[Phone Photos]';
const TOAST_TITLE = 'Phone Photos';
const KIND_LABELS = { photo: 'Photo', selfie: 'Selfie', screenshot: 'Screenshot', frame: 'Frame', pov: 'POV' };
const SOURCES = { imagegen: 'Image Generation (its current source)', kyrune: 'Kyrune' };

const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    /** Make pictures as soon as a message arrives; off: tap each one, so nothing is made when something went wrong */
    autoGenerate: false,
    /**
     * When a new message from a character who sends photos on their own tells of sending one but has no marker
     * for it, have the prompt model write the marker into the message, where the photo is sent
     */
    catchPhotos: true,
    autoKinds: Object.freeze({ photo: true, selfie: true, screenshot: false, frame: true }),
    tags: Object.freeze({ photo: '', selfie: 'selfie, looking at viewer', screenshot: '', frame: '' }),
    maxPerMessage: 3,
    showCaptions: true,
    /** Pick portrait or landscape per picture; off uses Image Generation's width and height */
    autoOrientation: true,
    /** Kyrune makes the picture again at twice the size for sharper detail (2 credits): 'off', 'propped' (a phone set
     * down, where people are small in a whole-room shot) or 'all' */
    upscale: 'propped',
    /** Sides of the picture in pixels; portrait is short × long, landscape long × short */
    size: Object.freeze({ long: 1216, short: 832 }),
    /** Where pictures are made: 'kyrune', or 'imagegen' for Image Generation's current source */
    source: 'imagegen',
    /** Kyrune API key, used only when source is 'kyrune' */
    kyruneKey: '',
    /** Model ID for pictures; empty uses Image Generation's model, or Kyrune's default */
    model: '',
    /** Per-character model IDs, keyed by avatar file name; empty or missing uses `model` */
    characterModels: Object.freeze({}),
    /** Model type (prompt style) for pictures; see STYLE_PRESETS */
    promptStyle: 'illustrious',
    /** Per-character model types, keyed by avatar file name; empty or missing uses `promptStyle` */
    characterStyles: Object.freeze({}),
    /** Have a chat model write each picture's prompt from the cards and the scene */
    promptWriter: true,
    /** Connection profile that writes prompts and photo descriptions; empty uses the chat's connection */
    promptProfile: '',
    /** That profile's name, so settings shipped to another device find its own profile of the same name */
    promptProfileName: '',
    /** Give the prompt writer zTracker's scene notes, when the chat has them */
    useTracker: true,
    /** Which zTracker modules feed pictures, by module id; missing ones use usesTrackerModule's default */
    trackerModules: Object.freeze({}),
    /**
     * Cards added under Characters, by avatar file name: { name, prompts: { [model type]: base prompt }, auto? }.
     * A base prompt is how the character always looks, written from the card; '' when the card has no single character.
     * auto: added on its own (autoCards), not by hand, so it doesn't start sending photos on its own.
     */
    basePrompts: Object.freeze({}),
    /** The chat's own characters (the open card, or a group's members) are added when they're first in a picture */
    autoCards: true,
    /** Cards removed under Characters, by avatar file name, so they aren't added again on their own */
    removedCards: Object.freeze({}),
    /** Use the model type's quality tags and negative instead of Image Generation's common ones */
    styleQuality: true,
    /** Tags for every picture, after the quality tags, such as "semi-realistic" */
    styleTags: '',
    /** Put the model type's rating tag (general, sensitive, nsfw, explicit) in each picture, from what it shows */
    ratingTags: true,
    /** The user's own quality tags and negative prompt, by model type; missing ones use the defaults */
    styleOverrides: Object.freeze({}),
    /**
     * Kyrune LoRAs added under Pictures (lib.js LoraChoice): each goes into the pictures of models of its
     * architecture, every picture or only when the prompt has one of its tags, with its trigger words
     */
    loras: Object.freeze([]),
    /** Ids of LoRAs with a built-in use (lib.js LORA_PRESETS) taken out of `loras`: they aren't put back */
    lorasRemoved: Object.freeze([]),
    /** Whether the built-in LoRAs no longer added by themselves were taken out of `loras` once (lib.js dropRetiredLoras) */
    retiredLorasOut: false,
    /** How Kyrune draws with each model (steps, cfg, sampler, scheduler), by model id ('' for Kyrune's default model); empty fields keep Kyrune's defaults */
    samplingByModel: Object.freeze({}),
    /**
     * The built-in tracker (sheets, kept in `sheets`): enabled: write and use sheets; profile: the connection that
     * writes them, '' for the prompt model's (profileName: its name, as with promptProfileName); inject: the chat model
     * reads them, `depth` messages from the end
     */
    tracker: Object.freeze({ enabled: true, profile: '', profileName: '', inject: true, depth: 1 }),
    /** Sheets folded up in messages, by sheet id */
    sheetsFolded: Object.freeze({}),
});

/** Old default screenshot tags, which made the model draw a phone screen instead of the photo in it */
const OLD_SCREENSHOT_TAGS = 'phone screenshot, user interface';
/** How much of each source the prompt writer gets */
const LIMITS = { card: 3000, lore: 1000, persona: 1500, message: 700, photoMessage: 1500, recentMessages: 6, sentPhotoMessage: 4000, sentWith: 400, sheetMessage: 6000, sheetCard: 12000 };

/** Answer limits for the prompt model. Generous, because a reasoning model's thinking counts toward them */
// The prompt's room covers a thinking model's thoughts too: at 2000 one ran out before writing it
// (room for the model's thinking too: at 4000 DeepSeek V4 Flash sometimes spent all of it thinking and wrote no
// prompt, and the picture fell back to the bare description; eight times in the 22-chat test, once for good)
const ANSWER_TOKENS = { prompt: 12000, description: 4000, base: 4000 };

/** Warnings shown, so each shows once until what failed works again (see warnOnce, warnedFixed) */
const warned = new Set();

function getContext() {
    return SillyTavern.getContext();
}

/**
 * A warning, shown once while the same thing keeps failing: after a picture where it worked, the next failure warns
 * again (shown once a session, every later failure gave a bare-description prompt without a word).
 * @param {string} id
 * @param {string} text
 */
function warnOnce(id, text) {
    if (!warned.has(id)) {
        warned.add(id);
        toastr.warning(text, TOAST_TITLE);
    }
}

/**
 * What a warning was about works again: its next failure is shown.
 * @param {string} id
 */
function warnedFixed(id) {
    warned.delete(id);
}

/**
 * A connection profile's id on this device. Settings shipped from the PC carry the PC's profile ids, which another
 * device doesn't have, so a profile there with the same name is used instead.
 * @param {string} id the saved profile id
 * @param {string} name the saved profile name
 * @returns {string} the id to use: the saved one when it's here (or when nothing here has the name), else the named one's
 */
function localProfileId(id, name) {
    if (!id) {
        return '';
    }
    const profiles = getContext().extensionSettings.connectionManager?.profiles ?? [];
    if (profiles.some(profile => profile.id === id)) {
        return id;
    }
    return profiles.find(profile => name && profile.name === name)?.id ?? id;
}

/** @returns {string} the profile that writes prompts, on this device */
function promptProfileId() {
    const settings = getSettings();
    return localProfileId(settings.promptProfile, settings.promptProfileName);
}

/** @returns {string} the profile that writes the sheets, on this device ('' for the prompt model's) */
function trackerProfileId() {
    const settings = getSettings();
    return localProfileId(settings.tracker.profile, settings.tracker.profileName);
}

function getSettings() {
    const { extensionSettings } = getContext();
    if (!extensionSettings[MODULE] || typeof extensionSettings[MODULE] !== 'object') {
        extensionSettings[MODULE] = structuredClone(DEFAULT_SETTINGS);
    }
    const settings = extensionSettings[MODULE];
    // Before Kyrune was built in, it was a source in Image Generation; keep using it and its model
    if (settings.source === undefined && extensionSettings.sd?.source === 'kyrune') {
        settings.source = 'kyrune';
        settings.model ||= String(extensionSettings.sd.model ?? '');
    }
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        if (settings[key] === undefined) {
            settings[key] = structuredClone(value);
        } else if (value && typeof value === 'object') {
            for (const [innerKey, innerValue] of Object.entries(value)) {
                settings[key][innerKey] ??= innerValue;
            }
        }
    }
    // Pictures used to be made automatically by default; switched off once, then it's the user's choice again
    // Sheets replace zTracker: on once for settings saved while they were off by default, then the user's choice
    if (!settings.sheetsOnReset) {
        settings.tracker.enabled = true;
        settings.sheetsOnReset = true;
    }
    if (!settings.autoGenerateReset) {
        settings.autoGenerate = false;
        settings.autoGenerateReset = true;
    }
    if (!SOURCES[settings.source]) {
        settings.source = 'imagegen';
    }
    if (settings.tags.screenshot === OLD_SCREENSHOT_TAGS) {
        settings.tags.screenshot = '';
    }
    if (!Array.isArray(settings.loras)) {
        settings.loras = [];
    }
    if (!Array.isArray(settings.lorasRemoved)) {
        settings.lorasRemoved = [];
    }
    moveUndressedLooks(settings.basePrompts);
    if (!sheetsChecked) {
        sheetsChecked = true;
        settings.sheets = Array.isArray(settings.sheets)
            ? settings.sheets.map(normalizeSheet).filter(Boolean)
            : importZTrackerSheets(settings) ?? [normalizeSheet(STARTER_SHEET)];
        settings.sheets.forEach(updateLooksSheet);
    }
    // The Kinks sheet's question about a hand on her throat goes once (the user's rule); put back by hand afterwards, it stays.
    // Sheets that come in later are fixed as they come in, whatever this marker says: zTracker's modules
    // (importZTrackerSheets), the shipped settings (applySettingsSnapshot), a schema pasted as JSON (renderSheetFields)
    if (!Array.isArray(settings.sheetFixes)) {
        settings.sheetFixes = [];
    }
    if (!settings.sheetFixes.includes(KINKS_SHEET_FIX_NAME)) {
        settings.sheetFixes.push(KINKS_SHEET_FIX_NAME);
        const fixed = settings.sheets.map(fixKinksSheet);
        if (fixed.some(item => item.changed)) {
            settings.sheets = fixed.map(item => item.sheet);
            console.debug(LOG_PREFIX, 'Kinks sheet: the question about a hand on her throat taken out');
        }
        getContext().saveSettingsDebounced();
    }
    // The Looks sheet is added once; deleted, it stays gone until it's added again under Sheets
    if (!settings.looksSheetAdded) {
        settings.looksSheetAdded = true;
        addLooksSheet(settings);
    }
    return settings;
}

/** Whether the saved sheets were checked this session */
let sheetsChecked = false;

/**
 * Adds the Looks sheet, reading the other sheets (a body sheet has what a card leaves out); none when there's one.
 * @param {any} settings Phone Photos' settings
 * @returns {import('./sheets.js').Sheet | null} the sheet added
 */
function addLooksSheet(settings) {
    if (settings.sheets.some(sheet => sheet.role === 'looks')) {
        return null;
    }
    const taken = new Set(settings.sheets.map(sheet => sheet.id));
    const id = taken.has(LOOKS_SHEET.id) ? `${LOOKS_SHEET.id}-${Date.now().toString(36)}` : LOOKS_SHEET.id;
    const sheet = normalizeSheet({ ...structuredClone(LOOKS_SHEET), id, reads: [...taken] });
    if (sheet) {
        settings.sheets.push(sheet);
    }
    return sheet;
}

/**
 * Sheets made from zTracker's switched-on modules, keeping which ones pictures used; null when zTracker has none.
 * @param {any} settings Phone Photos' settings
 * @returns {import('./sheets.js').Sheet[] | null}
 */
function importZTrackerSheets(settings) {
    const modules = getContext().extensionSettings.zTracker?.modules;
    if (!Array.isArray(modules)) {
        return null;
    }
    // zTracker's saved modules still hold the Kinks sheet's old wording: what comes in from them is fixed every time
    // (the one-time marker in settings.sheetFixes is only about sheets already saved, which may have been edited by hand)
    const sheets = modules
        .filter(module => module && module.enabled !== false)
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
        .map(module => sheetFromZTracker(module, { pictures: usesTrackerModule({ id: module.id, name: String(module.name ?? module.id) }, settings.trackerModules) }))
        .filter(Boolean)
        .map(sheet => fixKinksSheet(sheet).sheet);
    return sheets.length ? sheets : null;
}

/**
 * Base prompts written before they had an Undressed line held those looks in the base prompt: moves them
 * there, once for each model type.
 * @param {Record<string, { prompts?: Record<string, string>, undressed?: Record<string, string> }>} basePrompts
 */
function moveUndressedLooks(basePrompts) {
    for (const entry of Object.values(basePrompts ?? {})) {
        for (const [style, prompt] of Object.entries(entry?.prompts ?? {})) {
            if (typeof entry.undressed?.[style] === 'string' || typeof prompt !== 'string' || STYLE_PRESETS[style]?.format === 'natural') {
                continue;
            }
            const split = splitUndressedLooks(prompt);
            entry.prompts[style] = split.dressed;
            entry.undressed ??= {};
            entry.undressed[style] = split.undressed;
        }
    }
}

/**
 * @param {any} message Chat message
 * @returns {Record<string, Picture & { kind: string, description: string, created: number, swipe?: number }>}
 */
function getPhotos(message) {
    const photos = message?.extra?.phone_photos;
    if (!photos || typeof photos !== 'object') {
        return {};
    }
    // A new swipe keeps the message's extra, pictures and all: only the shown swipe's own are its. One saved
    // before pictures carried their swipe, through the user's eyes on a swiped message, is the swipe's when
    // made after it began
    const swipe = Number(message.swipe_id) || 0;
    const started = Date.parse(String(message.gen_started ?? '')) || 0;
    /** @type {Record<string, any>} */
    const shown = {};
    for (const [key, entry] of Object.entries(photos)) {
        if (!entry || typeof entry !== 'object') {
            continue;
        }
        const otherSwipe = 'swipe' in entry
            ? (Number(entry.swipe) || 0) !== swipe
            : key === POV_KEY && (message.swipes?.length ?? 0) > 1 && started > 0 && Number(entry.created) < started;
        if (!otherSwipe) {
            shown[key] = entry;
        }
    }
    return shown;
}

// ---------------------------------------------------------------------------------------------------------
// Pictures being made, and what they're waiting on

/**
 * A picture being made: what it's doing now, and since when.
 * @typedef {{ id: number, stage: string, started: number }} Job
 */

/** Pictures being made right now, keyed by `${chatId}|${messageId}|${markerKey}` */
const pending = new Map();
let nextJobId = 1;
let statusTimer = null;

function getPendingKey(chatId, messageId, markerKey) {
    return `${chatId}|${messageId}|${markerKey}`;
}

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

// ---------------------------------------------------------------------------------------------------------
// Showing pictures in messages

/**
 * HTML shown in place of one marker, or under a message for what the user sees there (POV). Class names get
 * a `custom-` prefix from SillyTavern's sanitizer.
 * @param {import('./lib.js').Marker} marker
 * @param {{ url: string, prompt?: string, style?: string, intent?: string, doing?: string } | undefined} photo
 * @param {Job | undefined} job Set while the picture is being made
 * @param {boolean} canGenerate
 */
function renderMarker(marker, photo, job, canGenerate) {
    const settings = getSettings();
    const pov = marker.kind === 'pov';
    const label = KIND_LABELS[marker.kind];
    const key = escapeHtml(marker.key);
    const description = escapeHtml(marker.description);
    const icon = pov ? 'fa-eye' : 'fa-camera';
    const caption = pov
        ? (description ? `<span class="pp-caption">👁 You see: ${description}</span>` : '')
        : `<span class="pp-caption">📷 ${label}: ${description}</span>`;
    const isPending = !!job;
    const status = job ? `<span class="pp-status" data-pp-job="${job.id}">${escapeHtml(formatStatus(job))}</span>` : '';
    const kindClass = pov ? ' pp-pov' : '';

    if (photo?.url) {
        const url = escapeHtml(photo.url);
        const about = photo.prompt ? `Prompt (${STYLE_PRESETS[photo.style]?.label ?? 'unknown type'}): ${photo.prompt}` : `${label}: ${marker.description}`;
        const notes = pov
            ? `${photo.doing ? `You're doing: ${photo.doing}\n` : ''}You see: ${marker.description}\n\n`
            : photo.intent ? `Why it was sent: ${photo.intent}\n\n` : '';
        const tooltip = escapeHtml(`${notes}${about}`);
        // While it's being made again, the old picture stays, dimmed, under what's happening
        const overlay = isPending
            ? `<span class="pp-overlay"><span class="pp-overlay-title"><i class="fa-solid ${icon} fa-beat-fade"></i> ${pov ? 'Looking again' : 'Making it again'}</span>${status}</span>`
            : '';
        const again = pov
            ? 'Look again: what you\'re doing and seeing is written afresh from the scene as it is now, then the picture is made (spends a credit)'
            : 'Make this picture again, with a new prompt written from the scene as it is now (spends a credit)';
        return `<span class="pp-photo pp-ready${kindClass}${isPending ? ' pp-busy' : ''}">`
            + `<span class="pp-frame"><img class="pp-img" src="${url}" alt="${description}" title="${tooltip}" data-pp-key="${key}">${overlay}</span>`
            + `<span class="pp-bar">${settings.showCaptions && caption ? caption : '<span class="pp-spacer"></span>'}`
            + (canGenerate && !isPending
                ? `<button type="button" class="pp-edit" data-pp-key="${key}" title="See or change the prompt, then make the picture again (spends a credit)">✎</button>`
                + `<button type="button" class="pp-regen" data-pp-key="${key}" title="${again}">↻</button>`
                : '')
            + `</span></span>`;
    }

    if (isPending) {
        return `<span class="pp-photo pp-pending${kindClass}"><span class="pp-placeholder pp-working">`
            + `<span class="pp-overlay-title"><i class="fa-solid ${icon} fa-beat-fade"></i> ${pov ? 'Looking through your eyes' : `Sending ${label.toLowerCase()}`}</span>${status}`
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
    if (!settings.enabled || formatContext.isSystem || formatContext.isReasoning) {
        return html;
    }

    const context = getContext();
    const messageId = Number(formatContext.messageId);
    const message = Number.isInteger(messageId) && messageId >= 0 ? context.chat[messageId] : null;
    const chatId = context.getCurrentChatId();
    const photos = getPhotos(message);

    // What you see at this message goes under it: the text has no marker for it, so the story never reads it as sent
    const povPhoto = photos[POV_KEY];
    const povJob = message ? pending.get(getPendingKey(chatId, messageId, POV_KEY)) : undefined;
    const povHtml = povPhoto?.url || povJob
        ? renderMarker({ index: -1, kind: 'pov', description: String(povPhoto?.description ?? ''), key: POV_KEY }, povPhoto, povJob, !!message)
        : '';

    // Photo markers are the character's
    if (formatContext.isUser || !/📷|📸|🎬|🎥|📹/u.test(html)) {
        return html + povHtml;
    }
    return replaceMarkersInHtml(html, (marker) => {
        const job = message ? pending.get(getPendingKey(chatId, messageId, marker.key)) : undefined;
        return renderMarker(marker, photos[marker.key], job, !!message);
    }) + povHtml;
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
        if (message && (getPhotos(message)[POV_KEY] || (!message.is_user && parseMarkers(message.mes).length))) {
            refreshMessage(messageId, chatId);
        }
    });
}

/**
 * @typedef {{ url: string, prompt: string, negative: string, style: string, model: string, outfits?: Record<string, string>, intent?: string, doing?: string, place?: string, loras?: { id: string, strength: number }[], propped?: boolean, sideView?: boolean, bodyOf?: string }} Picture
 *   outfits: what each added character in it wears, by avatar; the next picture of them starts from it;
 *   intent: why it was sent, as the prompt writer saw it; doing: for a POV, what the user is doing;
 *   place: where it is, as tags; the next picture starts from it; bodyOf: the one woman whose body its tags show (what
 *   the story left on her goes on from it), '' for none
 */

/**
 * Saves a picture on the message, and on the swipe it was made for if the user has swiped since.
 * @param {any} message
 * @param {number} swipeId Swipe the marker belongs to
 * @param {import('./lib.js').Marker} marker
 * @param {Picture} picture
 */
function storePhoto(message, swipeId, marker, picture) {
    const entry = { ...picture, kind: marker.kind, description: marker.description, swipe: swipeId, created: Date.now() };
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

// ---------------------------------------------------------------------------------------------------------
// The chat model that writes prompts and photo descriptions

/**
 * Sends a one-off request to the connection profile chosen for prompts, or else to the chat's connection.
 * @param {string} systemPrompt
 * @param {string} prompt
 * @param {number} maxTokens
 * @returns {Promise<string>}
 */
function askPromptModel(systemPrompt, prompt, maxTokens, options = {}) {
    // One request at a time: some services (Kyrune) refuse a second one while the first is being written. options.when:
    // asked when the request's turn comes; false, and it gives way unsent (resolves to null)
    const run = modelQueue.then(() => (typeof options.when === 'function' && !options.when() ? null : askWhenFree(systemPrompt, prompt, maxTokens, options)));
    modelQueue = run.catch(() => {});
    return run;
}

/** The prompt model's requests, one after another */
let modelQueue = Promise.resolve();
/** Waits before asking again when the model is still busy with another reply, in ms */
const BUSY_WAITS = [5000, 10000, 20000, 30000, 45000, 60000];

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 */
function sleep(ms, signal) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve();
        }, { once: true });
    });
}

/**
 * askPromptModel's request, asked again after a wait while the model is busy with another reply.
 * @param {string} systemPrompt
 * @param {string} prompt
 * @param {number} maxTokens
 * @param {{ profileId?: string, signal?: AbortSignal, onWait?: (stage: string) => void }} options
 *   profileId: the connection profile, else the one chosen for prompts
 * @returns {Promise<string>}
 */
async function askWhenFree(systemPrompt, prompt, maxTokens, { profileId = promptProfileId(), signal, onWait = () => {} }) {
    for (let attempt = 0; ; attempt++) {
        if (signal?.aborted) {
            throw new DOMException('Stopped', 'AbortError');
        }
        try {
            return await sendToPromptModel(systemPrompt, prompt, maxTokens, profileId, signal);
        } catch (error) {
            if (signal?.aborted || !isBusyError(error) || attempt >= BUSY_WAITS.length) {
                throw error;
            }
            onWait(`The model is busy; asking again in ${BUSY_WAITS[attempt] / 1000}s…`);
            await sleep(BUSY_WAITS[attempt], signal);
        }
    }
}

/**
 * @param {string} systemPrompt
 * @param {string} prompt
 * @param {number} maxTokens
 * @param {string} profileId
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>}
 */
async function sendToPromptModel(systemPrompt, prompt, maxTokens, profileId, signal) {
    const context = getContext();
    const service = context.ConnectionManagerRequestService;
    if (profileId && service) {
        const exists = (context.extensionSettings.connectionManager?.profiles ?? []).some(profile => profile.id === profileId);
        if (exists && !context.extensionSettings.disabledExtensions?.includes('connection-manager')) {
            const messages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: prompt }];
            // Chat completion profiles take the messages; text completion ones get them in their instruct format
            const request = service.constructPrompt(messages, profileId);
            const result = await service.sendRequest(profileId, request, maxTokens, { signal });
            return typeof result === 'string' ? result : String(result?.content ?? '');
        }
        const name = getSettings().promptProfileName;
        warnOnce('missing-profile', `The connection profile${name ? ` "${name}"` : ''} chosen for picture prompts isn't on this device, so the chat's own model writes them, and pictures can come out worse. Make a connection profile${name ? ` named "${name}"` : ''} here, or pick one under Phone Photos.`);
    }
    return context.generateRaw({ systemPrompt, prompt, responseLength: maxTokens });
}

/**
 * The lorebook entries a card can use: its own book, and the lorebook linked to it.
 * @param {any} character
 * @returns {Promise<import('./lib.js').LoreEntry[]>}
 */
async function getLoreEntries(character) {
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
    return entries;
}

/**
 * zTracker's latest notes at a message, from the modules zTracker has on (a deleted or switched-off module
 * leaves its old notes in the chat) that are chosen for pictures, plus the photo module run for them.
 * @param {number} messageId
 * @returns {ReturnType<typeof findTrackerValues>}
 */
function findSceneTracker(messageId) {
    const context = getContext();
    const settings = getSettings();
    if (isSheetTrackerOn()) {
        return findNotes(context.chat, messageId, getSheets().filter(sheet => sheet.pictures), getChatNotes());
    }
    if (!settings.useTracker) {
        return null;
    }
    const modules = getTrackerModules(context.extensionSettings.zTracker)
        ?.filter(module => usesTrackerModule(module, settings.trackerModules)) ?? null;
    return findTrackerValues(context.chat, messageId, { modules });
}

/**
 * zTracker's notes as the prompt model reads them: each module's, headed by its name when there are several.
 * @param {ReturnType<typeof findTrackerValues>} found
 * @returns {string}
 */
function formatSceneTracker(found) {
    return found
        ? found.values
            .map(entry => ({ name: entry.name, text: formatTracker(entry.value) }))
            .filter(entry => entry.text)
            .map((entry, i, all) => (all.length > 1 ? `[${entry.name}]\n` : '') + entry.text)
            .join('\n\n')
        : '';
}

/**
 * What the prompt writer knows about a picture: how the people look (from the cards, lorebook and persona)
 * and what's happening (zTracker's scene notes and the latest messages).
 * @param {import('./lib.js').Marker | null} marker null: a photo added at the end of the message; kind 'pov':
 *   what the user sees at the end of the message
 * @param {any} message
 * @param {ReturnType<typeof getPhotoMoment>} [known] The photo's moment, when it was read already
 * @returns {Promise<{ characterName: string, sheets: { name: string, text: string }[], tracker: string,
 *   trackerWhen: 'latest' | 'before' | 'after', recent: string, sentWith: string, narrator: boolean }>} characterName: who takes the photo,
 *   or whose eyes a POV is (a woman of a narrator's story who texts her own selfie or photo, see narratorSender);
 *   narrator: the card is a story's narrator and the picture is its still (see isNarrator)
 */
async function getScene(marker, message, known = undefined) {
    const context = getContext();
    const pov = marker?.kind === 'pov';
    const character = findCharacter(message)?.character;
    const userName = context.name1;
    const narrator = isNarrator(character);
    // (a woman of a narrator's story texting her own selfie or photo: it's hers, a phone photo, not a still of the scene)
    const sentBy = narrator && !pov ? narratorSender(marker, message) : '';
    const characterName = pov ? userName : sentBy || message.name || context.name2;
    const messageId = context.chat.indexOf(message);
    const substitute = (text) => context.substituteParams(String(text ?? ''));

    // A POV has no marker in the message: it's at the end of it
    const moment = known ?? getPhotoMoment(pov ? null : marker, message, messageId);
    const trackerFound = moment.tracker;
    const tracker = formatSceneTracker(trackerFound);
    const present = trackerFound ? getTrackerNames(trackerFound.values) : [];

    const sheets = [];
    if (character?.description) {
        const label = narrator ? `${character.name} (the story's narrator and world, not a person: never in the picture)` : pov ? character.name : `${characterName} (sends the photo)`;
        sheets.push({ name: label, text: clip(substitute(character.description), LIMITS.card) });
    }
    const description = marker?.description ?? '';
    const lore = findLoreEntries(await getLoreEntries(character), { description, names: present.filter(name => name !== (sentBy ? message.name : characterName)) });
    for (const entry of lore) {
        sheets.push({ name: entry.title, text: clip(substitute(entry.content), LIMITS.lore) });
    }
    const persona = String(context.powerUserSettings?.persona_description ?? '').trim();
    if (persona && (pov || mentionsName(description, userName) || present.includes(userName))) {
        sheets.push({ name: pov ? `${userName} (the user: the view is through their eyes)` : `${userName} (the user)`, text: clip(substitute(persona), LIMITS.persona) });
    }

    // The photo's own message ends where the photo is sent, keeping the part closest to it
    const lead = moment.before.trim();
    const upToPhoto = lead.length > LIMITS.photoMessage ? `…${lead.slice(-(LIMITS.photoMessage - 1)).trimStart()}` : lead;
    const recent = context.chat.slice(Math.max(0, messageId - LIMITS.recentMessages + 1), messageId + 1)
        .filter(entry => entry && !entry.is_system)
        .map(entry => `${entry.name}: ${entry === message ? upToPhoto : clip(entry.mes, LIMITS.message)}`)
        .join('\n\n');

    // What they write right after it isn't in the photo, but often says why they send it
    const sentWith = textSentWith(moment.after, LIMITS.sentWith);

    return { characterName, sheets, tracker, trackerWhen: moment.when, recent, sentWith, narrator: narrator && !sentBy };
}

/**
 * The moment a photo is sent: its message up to the photo, and zTracker's notes for that moment. zTracker
 * writes its notes for the end of a message, so when the message goes on after the photo (she gets changed,
 * they move on, another photo), those notes could put later things into it. Then the notes from before the
 * message are used, and the writer reads what happened between them and the photo; only when there are
 * none, the later notes, marked as such.
 * @param {import('./lib.js').Marker | null} marker null: a photo added at the end of the message
 * @param {any} message
 * @param {number} messageId
 * @returns {{ before: string, after: string, when: 'latest' | 'before' | 'after', tracker: ReturnType<typeof findTrackerValues> }}
 *   before: the message up to the photo; after: the rest of it
 */
function getPhotoMoment(marker, message, messageId) {
    const { before, after } = marker ? splitAtMarker(message.mes, marker.key) : { before: String(message.mes ?? ''), after: '' };
    const latest = () => findSceneTracker(messageId);
    if (!after) {
        return { before, after, when: 'latest', tracker: latest() };
    }
    // Notes that run after each reply describe a moment; a body sheet run once holds for the whole chat
    const momentIds = new Set(getPictureModules().filter(module => module.auto).map(module => module.id));
    const earlier = messageId > 0 ? findSceneTracker(messageId - 1) : null;
    if (earlier?.values.some(entry => momentIds.has(entry.id))) {
        return { before, after, when: 'before', tracker: earlier };
    }
    const later = latest();
    return { before, after, when: later ? 'after' : 'latest', tracker: later };
}

/**
 * Has the prompt model turn a photo into a prompt for the model type, with an outfit for each person who
 * has a base prompt.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {string} style
 * @param {PictureBase[]} [bases]
 * @param {string} [place] The place tags of the latest picture before, for the writer to start from
 * @param {string} [lastShot] How the latest picture before was framed, for this one to be framed another way
 * @param {ReturnType<typeof getPhotoMoment>} [moment] The photo's moment, when it was read already (see getScene)
 * @returns {Promise<{ prompt: string, outfits: Record<string, string>, framing: Record<string, import('./lib.js').Framing>,
 *   rating: string, intent: string, camera: string, place: string, trouble: string }>} prompt '' if the model didn't write a usable one; outfits by name ('' when
 *   they aren't in it, or only their hand is); framing: how much of each one it shows, by name; rating: the
 *   writer's rating line, '' when it gave none; intent: why the photo is sent, as the writer saw it; camera:
 *   who holds the camera and how (see readCamera), '' when it didn't say; place: where it is, as tags; trouble: why
 *   it gave no usable prompt, '' when it did (returned, not kept aside: two pictures made at once overwrote each other's)
 */
async function writePrompt(marker, message, style, bases = [], place = '', lastShot = '', moment = undefined, footage = false) {
    let trouble = '';
    const scene = await getScene(marker, message, moment);
    const request = buildWriterRequest({
        marker, photographer: scene.characterName, sheets: scene.sheets, tracker: scene.tracker, trackerWhen: scene.trackerWhen,
        recent: scene.recent, sentWith: scene.sentWith, doing: String(marker.doing ?? ''), style, bases, place, lastShot, narrator: scene.narrator, footage,
    });
    try {
        /** @param {string} text */
        const readReply = (text) => {
            const why = takeIntentLine(text);
            const held = takeCameraLine(why.text);
            const where = takePlaceLine(held.text);
            const rated = takeRatingLine(where.text);
            const worn = takeOutfitLines(rated.text, bases.map(base => base.name));
            const closing = takeSentenceLine(worn.text);
            return { why, held, where, rated, worn, closing, prompt: parseWriterReply(closing.text, style) };
        };
        let reply = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.prompt);
        let parts = readReply(reply);
        // No prompt in it: the service's note (out of room thinking), or a reply cut off after its first lines. Once more
        if (!parts.prompt) {
            console.warn(LOG_PREFIX, 'The prompt model\'s reply had no prompt in it; asking again:', reply);
            const again = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.prompt);
            const next = readReply(again);
            if (next.prompt || !hasWriterLines(reply)) {
                reply = again;
                parts = next;
            }
        }
        const { why, held, where, rated, closing } = parts;
        const { outfits, others } = parts.worn;
        let prompt = parts.prompt;
        if (prompt && STYLE_PRESETS[style]?.format === 'hybrid') {
            prompt = endWithSentence(prompt, closing.sentence, marker);
        }
        if (!prompt) {
            trouble = `no usable prompt: ${String(reply ?? '').replace(/\s+/g, ' ').slice(0, 300)}`;
            console.warn(LOG_PREFIX, 'The prompt model wrote no usable prompt, using the description instead:', reply);
            // Its other lines still count: the outfit, place and camera it did write go with the description
            prompt = hasWriterLines(reply) ? describeInSentence(marker) : '';
        } else {
            // (it works again: its next failure is shown)
            warnedFixed('writer-failed');
        }
        /** @type {Record<string, string>} */
        const cleanOutfits = {};
        /** @type {Record<string, import('./lib.js').Framing>} */
        const framing = {};
        for (const [name, outfit] of Object.entries(outfits)) {
            // "not in picture", "hand only", "head out of frame": how much of them the camera sees
            const read = readFraming(outfit);
            framing[name] = read.framing;
            cleanOutfits[name] = read.outfit ? parseWriterReply(read.outfit, style) ?? '' : '';
        }
        // And for someone without a base prompt, how much of them it shows: the sender who isn't in their own photo
        for (const [name, shown] of Object.entries(others ?? {})) {
            framing[name] ??= shown;
        }
        return { prompt: prompt ?? '', outfits: cleanOutfits, framing, rating: rated.rating, intent: why.intent, camera: held.camera, place: where.place, trouble };
    } catch (error) {
        trouble = `failed: ${String(error?.cause?.message || error?.message || error).slice(0, 300)}`;
        console.warn(LOG_PREFIX, 'The prompt model could not write the prompt, using the description instead', error);
        warnOnce('writer-failed', `The prompt model failed (${error?.cause?.message || error?.message || error}), so the description was used as the prompt.`);
        return { prompt: '', outfits: {}, framing: {}, rating: '', intent: '', camera: '', place: '', trouble };
    }
}

// ---------------------------------------------------------------------------------------------------------
// Base prompts for cards added under Characters

/** Base prompts being written, by `${avatar}|${style}` */
const writingBase = new Map();

/**
 * The model type a card's pictures use: its own, or the one for everyone.
 * @param {string} avatar
 * @returns {string}
 */
function getCardStyle(avatar) {
    const settings = getSettings();
    return chooseStyle(settings.characterStyles[avatar] || '', settings.promptStyle);
}

/**
 * What a card says about its character, for writing the base prompt.
 * @param {any} character
 * @returns {string}
 */
function getCardText(character) {
    const name = String(character?.name ?? '');
    const text = [character?.description, character?.personality].map(part => String(part ?? '').trim()).filter(Boolean).join('\n\n');
    // {{char}} means this card's character, whichever chat is open
    return clip(getContext().substituteParams(text.replace(/\{\{char\}\}|<char>/gi, name)), LIMITS.card + LIMITS.persona);
}

/** Base prompt keys for people who aren't cards: you, by persona name, and a card's side characters */
const PERSONA_KEY = 'persona:';
const CAST_KEY = 'cast:';
/** Someone made up in the roleplay, known only from the Looks sheet: never kept in basePrompts */
const LOOK_KEY = 'look:';

/**
 * Someone a base prompt is kept for: a card's character, you, or a side character of a card; or someone made
 * up in the roleplay, whose looks only the Looks sheet keeps.
 * @typedef {{ key: string, name: string, text: string, looks?: unknown, kind?: 'persona' | 'cast' | 'look', owner?: string }} BaseSubject
 *   key: where basePrompts keeps them (a card's avatar, or a persona: or cast: key; a look: key is never kept);
 *   text: what the prompt model writes it from; looks: the picture tags their card carries for them
 *   (data.extensions.phone_photos.base, or .people by name for side characters), read by readCarriedLooks, and for a
 *   card's own character what stays out of her pictures (base.avoid, read by readCardAvoid);
 *   owner: a side character's card
 */

/**
 * @param {any} character
 * @returns {BaseSubject}
 */
function cardSubject(character) {
    return { key: character.avatar, name: character.name, text: getCardText(character), looks: character.data?.extensions?.[MODULE]?.base };
}

/**
 * A persona's avatar file, by its name; '' when there's none.
 * @param {string} name
 * @returns {string}
 */
function findPersonaAvatar(name) {
    const personas = getContext().powerUserSettings?.personas ?? {};
    return Object.entries(personas).find(([, personaName]) => personaName === name)?.[0] ?? '';
}

/**
 * You, as your persona: the open one, or the one by this name.
 * @param {string} [name]
 * @returns {BaseSubject | null}
 */
function personaSubject(name) {
    const context = getContext();
    const power = context.powerUserSettings ?? {};
    const own = String(name ?? context.name1 ?? '').trim();
    if (!own) {
        return null;
    }
    const text = own === context.name1 ? power.persona_description : power.persona_descriptions?.[findPersonaAvatar(own)]?.description;
    return { key: `${PERSONA_KEY}${own}`, name: own, text: clip(context.substituteParams(String(text ?? '')), LIMITS.persona).trim(), kind: 'persona' };
}

/**
 * The tags a card carries for its side characters: people, or cast in cards made for an earlier version.
 * @param {any} character
 * @returns {unknown}
 */
function carriedPeople(character) {
    const carried = character?.data?.extensions?.[MODULE];
    return carried?.people ?? carried?.cast;
}

/**
 * Whether a card is a story's narrator or a world, not a person (data.extensions.phone_photos.narrator): it's never
 * in a picture itself, only the people it tells of, and of its lorebook only the people it carries tags for count.
 * @param {any} character
 * @returns {boolean}
 */
function isNarrator(character) {
    return character?.data?.extensions?.[MODULE]?.narrator === true;
}

/**
 * Other names a card's side characters go by (a nickname, a disguise), by the name it carries their tags under.
 * @param {any} character
 * @returns {Record<string, string[]>}
 */
function carriedAliases(character) {
    const cast = readCarriedCast(carriedPeople(character));
    return Object.fromEntries(Object.entries(cast).map(([name, looks]) => {
        const names = /** @type {any} */ (looks)?.names;
        return [name, Array.isArray(names) ? names.map(String).filter(Boolean) : []];
    }));
}

/**
 * Whether someone a card carries tags for is never drawn nude or in sex (a child in the story, whatever their age).
 * @param {BaseSubject} subject
 * @returns {boolean}
 */
function neverExplicit(subject) {
    const looks = /** @type {any} */ (subject.looks);
    return !!looks && typeof looks === 'object' && looks.safe === true;
}

/**
 * Everyone the cards around a picture carry as never drawn nude or in sex (see neverExplicit) who is in it by the
 * texts given: the sender (in their own photo, named or not), any card the texts name, and the side characters
 * of those cards the texts name as themself or a part of them, in the form the texts show them in. Read from the
 * cards themselves, so it holds when their base prompt was removed, new people aren't added (autoCards off), or
 * an edited prompt brings someone back who was out of the picture.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {string[]} texts The description, and the prompt when it was edited
 * @returns {string[]} Their names
 */
function namedYoung(marker, message, texts) {
    const context = getContext();
    const sender = findCharacter(message)?.character;
    const added = Object.keys(getSettings().basePrompts).filter(key => !subjectKind(key)).map(avatar => context.characters?.find(x => x.avatar === avatar));
    const cards = [...new Set([sender, ...getChatCharacters(), ...added].filter(Boolean))];
    const named = (names) => texts.some((text) => {
        const how = howNamed(text, names);
        return how !== '' && how !== 'owner';
    });
    const found = [];
    for (const character of cards) {
        const own = character === sender && marker.kind !== 'pov';
        if (!isNarrator(character) && neverExplicit(cardSubject(character)) && (own || named(getNameVariants(character.name)))) {
            found.push(String(character.name));
        }
        for (const [name, usual] of Object.entries(readCarriedCast(carriedPeople(character)))) {
            const form = pickLookForm(usual, texts.join('\n'));
            const looks = /** @type {any} */ (form ? { .../** @type {object} */ (usual), ...form } : usual);
            const aliases = Array.isArray(looks?.names) ? looks.names.map(String) : [];
            if (looks && typeof looks === 'object' && looks.safe === true && named([name, ...aliases].flatMap(alias => getNameVariants(alias)))) {
                found.push(name);
            }
        }
    }
    return [...new Set(found)];
}

/**
 * Who of the people in a picture is a child in the story, by name: those given, and those namedYoung finds that
 * aren't among them (a side character in a form is named with it, "Renner (demon form)").
 * @param {string[]} given
 * @param {string[]} more
 * @returns {string[]}
 */
function joinYoung(given, more) {
    const plain = (name) => name.replace(/\s+\([^()]*\)$/, '').toLowerCase();
    const have = new Set(given.map(plain));
    return [...given, ...more.filter(name => !have.has(plain(name)))];
}

/**
 * A side character of a card: from their lorebook entry, with the tags the card carries for them, in the form the
 * picture shows them in (see pickLookForm): a form is kept apart from their usual look, as "Name (label)".
 * @param {any} character The card
 * @param {{ name: string, text: string }} person
 * @param {string} [description] What the picture shows, which says what form they're in
 * @param {string} [label] A form asked for by its label (a saved "Name (label)" written again)
 * @returns {BaseSubject}
 */
function castSubject(character, person, description = '', label = '') {
    const cast = readCarriedCast(carriedPeople(character));
    const usual = Object.entries(cast).find(([name]) => name.toLowerCase() === person.name.toLowerCase())?.[1];
    const form = pickLookForm(usual, description, label);
    const looks = form ? { .../** @type {object} */ (usual), ...form } : usual;
    const name = form ? `${person.name} (${String(form.label).trim()})` : person.name;
    // {{char}} in a card's lorebook means that card's character
    const text = person.text ? clip(getContext().substituteParams(person.text.replace(/\{\{char\}\}|<char>/gi, character.name)), LIMITS.lore).trim() : '';
    return { key: `${CAST_KEY}${character.avatar}:${name}`, name, text, looks, kind: 'cast', owner: character.avatar };
}

/**
 * Whether a base prompt is kept for you or a side character, not a card.
 * @param {string} key
 * @returns {'persona' | 'cast' | ''}
 */
function subjectKind(key) {
    return key.startsWith(PERSONA_KEY) ? 'persona' : key.startsWith(CAST_KEY) ? 'cast' : '';
}

/**
 * Who a saved base prompt is for, to write it again; null when they're gone (the card, or the persona).
 * @param {string} key
 * @param {any} entry
 * @returns {Promise<BaseSubject | null>}
 */
async function findSubject(key, entry) {
    const context = getContext();
    const kind = subjectKind(key);
    if (kind === 'persona') {
        const name = key.slice(PERSONA_KEY.length);
        return name === context.name1 || findPersonaAvatar(name) ? personaSubject(name) : null;
    }
    if (kind === 'cast') {
        const owner = context.characters.find(x => x.avatar === entry?.owner);
        if (!owner) {
            return null;
        }
        const name = String(entry.name ?? key.slice(key.lastIndexOf(':') + 1));
        const cast = Object.keys(readCarriedCast(carriedPeople(owner)));
        // Someone in one of their forms: "Renner (demon form)" is Renner, in that form
        const formed = name.match(/^(.+) \(([^()]+)\)$/);
        const plain = formed && cast.some(person => person.toLowerCase() === formed[1].toLowerCase()) ? formed[1] : name;
        const [person] = findNamedPeople(await getLoreEntries(owner), { description: plain, cast, max: 1 });
        return castSubject(owner, person ?? { name: plain, text: '' }, '', plain === name ? '' : formed?.[2] ?? '');
    }
    const character = context.characters.find(x => x.avatar === key);
    return character ? cardSubject(character) : null;
}

// ---------------------------------------------------------------------------------------------------------
// The Looks sheet: how everyone looks in a chat, which pictures follow over base prompts

/** People the Looks sheet was asked for this session, by `${chatId}|${name}`: left out, they aren't asked for again */
const looksAsked = new Set();

/**
 * The sheet pictures take everyone's looks from; null when there's none or sheets are off.
 * @returns {import('./sheets.js').Sheet | null}
 */
function getLooksSheet() {
    return isSheetTrackerOn() ? getSheets().find(sheet => sheet.role === 'looks') ?? null : null;
}

/**
 * The Looks sheet's record in the open chat, as findTrackerLooks reads it; [] when it has none.
 * @param {import('./sheets.js').Sheet | null} sheet
 * @returns {{ id: string, name: string, value: Record<string, any>, messageId: number }[]}
 */
function getChatLooks(sheet) {
    const { chat } = getContext();
    return sheet ? findNotes(chat, chat.length - 1, [sheet], getChatNotes())?.values ?? [] : [];
}

/** Where a chat keeps which version of each card its Looks sheet was written from, by avatar */
const LOOKS_CARDS_KEY = 'phone_photos_looks_cards';

/**
 * A short fingerprint of what a card says about its character, to tell when it's been changed.
 * @param {any} character
 * @returns {string}
 */
function cardPrint(character) {
    // (not the card's avoid list, which is no part of how she looks to the Looks sheet: adding one doesn't write her
    // entry afresh; a card without one has the same print as before)
    const base = character?.data?.extensions?.[MODULE]?.base;
    const looks = base && typeof base === 'object' && !Array.isArray(base) && 'avoid' in base ? Object.fromEntries(Object.entries(base).filter(([key]) => key !== 'avoid')) : base;
    const text = [character?.description, character?.personality, JSON.stringify(looks ?? '')].map(part => String(part ?? '')).join('\n');
    let hash = 5381;
    for (let i = 0; i < text.length; i++) {
        hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
    }
    return `${hash.toString(36)}.${text.length}`;
}

/** Notes the open chat's cards as the Looks sheet was just written from them (saved with the chat's metadata) */
function noteLooksCards() {
    const metadata = getContext().chatMetadata;
    metadata[LOOKS_CARDS_KEY] = { ...(metadata[LOOKS_CARDS_KEY] ?? {}) };
    for (const character of getChatCharacters()) {
        metadata[LOOKS_CARDS_KEY][character.avatar] = cardPrint(character);
    }
}

/**
 * Whether someone is a card's character whose card changed since the Looks sheet was written for this chat
 * (or the sheet was written before cards were noted).
 * @param {BaseSubject} subject
 * @returns {boolean}
 */
function cardChangedSinceLooks(subject) {
    const context = getContext();
    const character = subject.kind ? null : context.characters.find(x => x.avatar === subject.key);
    return !!character && context.chatMetadata?.[LOOKS_CARDS_KEY]?.[subject.key] !== cardPrint(character);
}

/**
 * Takes people's entries out of the open chat's Looks record, so they're written afresh.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {BaseSubject[]} subjects
 * @returns {boolean} whether any was there
 */
function dropLooks(sheet, subjects) {
    const record = getChatNotes()[sheet.id];
    let value = record?.value;
    for (const subject of subjects) {
        value = withoutLooks(value, getNameVariants(subject.name)) ?? value;
    }
    if (!record || value === record.value) {
        return false;
    }
    record.value = value;
    return true;
}

/**
 * Someone's looks in the open chat, in the model type's tags; null when the Looks sheet doesn't have them,
 * or the model type takes sentences.
 * @param {ReturnType<typeof getChatLooks>} chatLooks
 * @param {string} name
 * @param {string} style
 * @returns {{ base: string, undressed: string } | null}
 */
function readChatLooks(chatLooks, name, style) {
    const own = chatLooks.length ? findTrackerLooks(chatLooks, getNameVariants(name)) : null;
    return own ? readCarriedLooks({ tags: own.looks, undressed: own.undressed }, style) : null;
}

/**
 * The base prompts kept for the open chat's people, for the Looks sheet to start from: its cards' characters
 * (or the tags their cards carry), their side characters, and you. Tags only: a natural-language model
 * type's base prompts are sentences.
 * @returns {string}
 */
function describeKnownLooks() {
    const settings = getSettings();
    const lines = [];
    /**
     * @param {string} name
     * @param {string} key
     * @param {unknown} carried
     * @param {string} style
     */
    const add = (name, key, carried, style) => {
        if (STYLE_PRESETS[style]?.format === 'natural') {
            return;
        }
        const entry = settings.basePrompts[key];
        const kept = String(entry?.prompts?.[style] ?? '').trim();
        const known = kept ? { base: kept, undressed: String(entry.undressed?.[style] ?? '').trim() } : readCarriedLooks(carried, style);
        if (known?.base) {
            lines.push(`${name}: ${known.base}${known.undressed ? ` | undressed: ${known.undressed}` : ''}`);
        }
    };
    const cards = getChatCharacters();
    for (const character of cards) {
        const style = getCardStyle(character.avatar);
        add(character.name, character.avatar, character.data?.extensions?.[MODULE]?.base, style);
        const carried = readCarriedCast(carriedPeople(character));
        const cast = new Map(Object.keys(carried).map(name => [name.toLowerCase(), name]));
        for (const [key, entry] of Object.entries(settings.basePrompts)) {
            if (subjectKind(key) === 'cast' && entry?.owner === character.avatar && entry.name) {
                cast.set(String(entry.name).toLowerCase(), String(entry.name));
            }
        }
        for (const name of cast.values()) {
            const looks = Object.entries(carried).find(([own]) => own.toLowerCase() === name.toLowerCase())?.[1];
            add(name, `${CAST_KEY}${character.avatar}:${name}`, looks, style);
        }
    }
    const persona = personaSubject();
    if (persona) {
        add(persona.name, persona.key, null, cards[0] ? getCardStyle(cards[0].avatar) : chooseStyle('', settings.promptStyle));
    }
    return lines.length
        ? `Base prompts already kept (keep these tags word for word and add only what they leave out, such as chest size):\n${lines.join('\n')}`
        : '';
}

/**
 * Someone's base prompt for a model type, with what only shows undressed, saved: the tags their card
 * carries for them, word for word, or else written by the prompt model from what's known about them.
 * @param {BaseSubject} subject
 * @param {string} style
 * @returns {Promise<string>} the base prompt; '' when they aren't one person (a scenario, a place) or nothing
 *   describes them
 */
function writeBasePrompt(subject, style) {
    const key = `${subject.key}|${style}`;
    if (writingBase.has(key)) {
        return writingBase.get(key);
    }
    const job = (async () => {
        let written = readCarriedLooks(subject.looks, style);
        if (!written) {
            if (!subject.text.trim()) {
                return '';
            }
            const request = buildBasePromptRequest({ name: subject.name, text: subject.text, style, fill: subject.kind === 'cast' });
            const reply = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.base);
            written = parseBasePromptReply(reply, style);
            if (written === null) {
                console.warn(LOG_PREFIX, 'Unusable base prompt:', reply);
                throw new Error('the prompt model didn\'t write a usable base prompt');
            }
        }
        const entry = getSettings().basePrompts[subject.key];
        // Removed while it was being written: nothing to save
        if (entry) {
            entry.prompts ??= {};
            entry.prompts[style] = written.base;
            // (written, no longer typed by hand)
            delete entry.typed?.[style];
            entry.undressed ??= {};
            entry.undressed[style] = written.undressed;
            getContext().saveSettingsDebounced();
        }
        return written.base;
    })().finally(() => {
        writingBase.delete(key);
        renderCards();
    });
    writingBase.set(key, job);
    renderCards();
    return job;
}

/**
 * An added character in a picture: their base prompt, and the outfit from their latest picture before it.
 * undressed: what only shows undressed; framing: how much of them the description puts in the picture
 * (a hand, when it names only their hand), unless the writer's outfit line for them says; avoid: for a card's own
 * character, the tags her card keeps out of her pictures (readCardAvoid); hair: how she wears her hair, by state (readCardHair)
 * @typedef {{ avatar: string, name: string, prompt: string, undressed?: string, outfit: string, framing?: import('./lib.js').Framing, safe?: boolean, avoid?: string[], hair?: import('./lib.js').HairStates }} PictureBase
 */

/**
 * The outfit set for an added character in the open chat before any picture of them, under Characters.
 * @param {string} avatar
 * @returns {string}
 */
function getStartOutfit(avatar) {
    return String(getContext().chatMetadata?.phone_photos_outfits?.[avatar] ?? '');
}

/**
 * The base prompts of the people in a picture: added cards' characters (the sender when it shows them, a
 * selfie or a photo naming them, and anyone else whose name the description gives), you when it names you,
 * and the sender's side characters it names, from their card's lorebook or the tags their card carries.
 * Missing ones are written now. With a Looks sheet and a tag model type, it fills what someone's base prompt
 * leaves out (a chest size, what shows undressed) and never overrides it; people made up in the roleplay, who
 * have no base prompt, take their whole look from it when the photo names them; for anyone it lacks, it's
 * written now. "Daniel's neck" puts Daniel in the picture, "Daniel's hand" only his hand, and "John's
 * imagination" not John. Each comes with the outfit they wore in their latest picture before this one
 * in the chat, or the outfit a tracker keeps for them when that's newer.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {string} style
 * @param {(stage: string) => void} onStage
 * @returns {Promise<{ bases: PictureBase[], unnamedSender: { name: string, base: () => Promise<PictureBase | null> } | null }>}
 *   unnamedSender: the sender, when their own photo leaves them out, in case it turns out to be through their own eyes
 */
async function getPictureBases(marker, message, style, onStage) {
    const settings = getSettings();
    const context = getContext();
    const { characters, chat } = context;
    const messageId = chat.indexOf(message);
    const sender = findCharacter(message)?.character;
    // Named as themself or a part of them: "Daniel's neck" puts Daniel in the picture, "Daniel's hand" his hand,
    // "John's imagination" or "Daniel's shirt" (on her) not them
    const named = (name) => {
        const how = howNamed(marker.description, getNameVariants(name));
        return how !== '' && how !== 'owner';
    };
    // Notes from after the photo could dress them in what they wear later
    const moment = getPhotoMoment(marker, message, messageId);
    const trackerValues = moment.when === 'after' ? [] : moment.tracker?.values ?? [];
    const avatars = new Set(Object.keys(settings.basePrompts).filter(key => !subjectKind(key)));
    if (settings.autoCards) {
        for (const character of [sender, ...getChatCharacters()]) {
            if (character?.avatar && !settings.removedCards[character.avatar] && !isNarrator(character)) {
                avatars.add(character.avatar);
            }
        }
    }
    /** @type {BaseSubject[]} */
    const people = [];
    /** The sender, when the photo or frame doesn't name them: someone else may have taken it of them, or it's their video */
    let unnamedSender = null;
    for (const avatar of avatars) {
        const character = characters.find(x => x.avatar === avatar);
        // A narrator is no one in the picture
        if (!character || isNarrator(character)) {
            continue;
        }
        // A POV is through the user's eyes: whoever it names is in view
        const ownPhoto = character === sender && marker.kind !== 'pov';
        if (ownPhoto ? isAboutCharacter(marker, message.name || character.name) || named(character.name) : named(character.name)) {
            people.push(cardSubject(character));
        } else if (ownPhoto && (marker.kind === 'photo' || marker.kind === 'frame')) {
            unnamedSender = cardSubject(character);
        }
    }
    // You, when the photo shows you: a POV is through your eyes
    const persona = marker.kind === 'pov' ? null : personaSubject();
    const personaNamed = !!persona && named(persona.name);
    /** @type {BaseSubject[]} */
    let cast = [];
    if (sender?.avatar) {
        const cards = [sender, ...getChatCharacters()].map(character => character.name);
        const added = Object.entries(settings.basePrompts).filter(([key]) => !subjectKind(key)).map(([, entry]) => String(entry?.name ?? ''));
        const castNames = Object.keys(readCarriedCast(carriedPeople(sender)));
        const aliases = carriedAliases(sender);
        const lore = await getLoreEntries(sender);
        const exclude = [...cards, ...added, context.name1].filter(Boolean);
        const found = findNamedPeople(lore, { description: marker.description, cast: castNames, aliases, onlyCast: isNarrator(sender), exclude });
        const namesOf = (name) => [...getNameVariants(name), ...(aliases[name] ?? []).flatMap(alias => getNameVariants(alias))];
        cast = found.filter(person => !namedOnlyAsOwner(marker.description, namesOf(person.name))).map(person => castSubject(sender, person, marker.description));
        // A narrator's still or your own view that names no one ("she sinks onto you", or notes that came back empty):
        // the one the story named last is who's there (Albedo riding you was drawn as nobody in particular)
        if (!cast.length && isNarrator(sender)) {
            const recent = [...chat.slice(Math.max(0, messageId - 2), Math.max(0, messageId)).map(entry => String(entry?.mes ?? '')), moment.before].join('\n');
            const lastSeen = (person) => Math.max(...namesOf(person.name).map(name => recent.lastIndexOf(name)));
            const [latest] = findNamedPeople(lore, { description: recent, cast: castNames, aliases, onlyCast: true, exclude, max: 12 })
                .sort((a, b) => lastSeen(b) - lastSeen(a));
            if (latest) {
                cast = [castSubject(sender, latest, marker.description || recent)];
            }
        }
    }
    // The Looks sheet keeps how everyone looks in this chat; a tag model type follows it over base prompts
    const looksSheet = STYLE_PRESETS[style]?.format === 'natural' ? null : getLooksSheet();
    let chatLooks = getChatLooks(looksSheet);
    // Someone made up in the roleplay, whom the Looks sheet or the scene notes name: only the Looks sheet knows them
    /** @type {BaseSubject[]} */
    const madeUp = [];
    if (looksSheet) {
        const selfieBy = marker.kind === 'selfie' ? narratorSender(marker, message) : '';
        const known = new Set([...people, ...(unnamedSender ? [unnamedSender] : []), ...(persona ? [persona] : []), ...cast]
            .map(subject => subject.name)
            .concat(getChatCharacters().map(character => character.name), String(context.name1 ?? ''))
            .flatMap(name => getNameVariants(name)).map(name => name.toLowerCase()));
        const names = [...getTrackerNames(chatLooks), ...getTrackerNames(moment.tracker?.values ?? [])];
        for (const name of names) {
            const variants = getNameVariants(name);
            if (variants.some(variant => known.has(variant.toLowerCase())) || (!named(name) && !sameSender(name, selfieBy))) {
                continue;
            }
            variants.forEach(variant => known.add(variant.toLowerCase()));
            madeUp.push({ key: `${LOOK_KEY}${name}`, name, text: '', kind: 'look' });
        }
    }
    const mentioned = [...people, ...(personaNamed ? [persona] : []), ...cast];
    // (with autoCards off no one new is added, but you or a side character whose base prompt is saved, or typed in
    // by hand, still is)
    people.push(...mentioned.slice(people.length).filter(subject => settings.autoCards || settings.basePrompts[subject.key]));
    people.push(...madeUp);
    /**
     * Someone in the picture with their base prompt, written now when it's missing; null when they were removed.
     * @param {BaseSubject} subject
     * @returns {Promise<{ subject: BaseSubject, prompt: string, undressed: string, error: any } | null>}
     */
    const prepare = async (subject) => {
        if (settings.removedCards[subject.key]) {
            return null;
        }
        if (subject.kind === 'look') {
            return { subject, prompt: '', undressed: '', error: null };
        }
        let entry = settings.basePrompts[subject.key];
        if (!entry) {
            // In their first picture: added on their own
            entry = settings.basePrompts[subject.key] = {
                name: subject.name, prompts: {}, auto: true,
                ...(subject.kind ? { kind: subject.kind } : {}), ...(subject.owner ? { owner: subject.owner } : {}),
            };
            context.saveSettingsDebounced();
            renderCards();
            renderCardResults();
        }
        // Written even when the Looks sheet has them: it's where the Looks sheet starts, in any chat
        let prompt = entry.prompts?.[style];
        let error = null;
        if (typeof prompt !== 'string') {
            onStage(`Writing ${subject.name}'s base prompt…`);
            try {
                prompt = await writeBasePrompt(subject, style);
            } catch (failed) {
                console.warn(LOG_PREFIX, 'Base prompt failed', failed);
                prompt = '';
                error = failed;
            }
        }
        return { subject, prompt: prompt.trim(), undressed: String(entry.undressed?.[style] ?? '').trim(), error };
    };
    const found = [];
    for (const subject of people) {
        const item = await prepare(subject);
        if (item) {
            found.push(item);
        }
    }
    // Someone who may be in the picture whom the Looks sheet doesn't have yet: it's written now, once a session
    // for each. Before the sender's "her" is settled: it says whether the others are men or women
    if (looksSheet && messageId >= 0) {
        const chatId = context.getCurrentChatId();
        // Someone whose card changed since it was written: their entry is written afresh, from the card as it is now
        const changed = [...found.map(item => item.subject), ...(unnamedSender ? [unnamedSender] : [])].filter(subject => cardChangedSinceLooks(subject));
        if (changed.length && dropLooks(looksSheet, changed)) {
            changed.forEach(subject => looksAsked.delete(`${chatId}|${subject.name.toLowerCase()}`));
            await context.saveMetadata();
            chatLooks = getChatLooks(looksSheet);
        }
        const asked = (subject) => looksAsked.has(`${chatId}|${subject.name.toLowerCase()}`);
        const missing = [...found.map(item => item.subject), ...(unnamedSender && !settings.removedCards[unnamedSender.key] ? [unnamedSender] : [])]
            .filter(subject => !readChatLooks(chatLooks, subject.name, style) && !asked(subject));
        if (missing.length) {
            missing.forEach(subject => looksAsked.add(`${chatId}|${subject.name.toLowerCase()}`));
            onStage(`Writing ${looksSheet.name}…`);
            const result = await runSheet(looksSheet, messageId);
            if (!result.ok && !result.cancelled) {
                warnOnce(`looks-${chatId}`, `${looksSheet.name} couldn't be written (${result.error}), so base prompts were used. Write it again from the 👁 in the bar.`);
            } else if (result.ok) {
                warnedFixed(`looks-${chatId}`);
            }
            chatLooks = getChatLooks(looksSheet);
        }
    }
    // A photo someone else took of the sender often calls them her (or him), not by name
    if (unnamedSender) {
        /** @param {BaseSubject} subject */
        const genderOf = subject => guessGender(String(readChatLooks(chatLooks, subject.name, style)?.base ?? settings.basePrompts[subject.key]?.prompts?.[style]
            ?? readCarriedLooks(subject.looks, style)?.base ?? ''), subject.text);
        // ...or speaks as them: "my view looking down at him" is theirs, so they're in it
        if (speaksAsSender(marker.description) || refersToSender(marker.description, genderOf(unnamedSender), [...mentioned, ...madeUp].map(genderOf))) {
            const item = await prepare(unnamedSender);
            if (item) {
                found.unshift(item);
            }
        }
    }
    /**
     * Someone as the picture takes them: their looks, the Looks sheet filling the gaps, and what they wore last
     * @param {{ subject: BaseSubject, prompt: string, undressed: string, error: any }} item
     * @returns {PictureBase | null} null when there's nothing to go by
     */
    const toBase = ({ subject, prompt, undressed, error }) => {
        const own = readChatLooks(chatLooks, subject.name, style);
        if (!own && !prompt) {
            if (error) {
                warnOnce(`base-${subject.key}`, `${subject.name}'s base prompt couldn't be written (${error?.cause?.message || error?.message || error}), so their description was used instead.`);
            }
            return null;
        }
        if (prompt) {
            warnedFixed(`base-${subject.key}`);
        }
        const last = findLatestOutfit(chat, messageId, subject.key, { excludeKey: marker.key, start: getStartOutfit(subject.key) });
        const tracked = findTrackerOutfit(trackerValues, getNameVariants(subject.name));
        const outfit = tracked && (!last || tracked.messageId >= last.messageId) ? tracked.outfit : last?.outfit ?? '';
        // The base prompt is how they look, word for word: the Looks sheet only fills its gaps, or is all
        // there is for someone made up
        // (a base prompt written on its own before the card carried a fringe gets the card's: never one typed by hand)
        const entry = settings.basePrompts[subject.key];
        // (her hair states, base.hair, are no fringe of hers: neither the card's fringe nor the Looks sheet's pins one of
        // them into every picture; the hairState step puts in the one the scene has)
        const hair = subject.kind ? null : readCardHair(subject.looks);
        const unpinned = (/** @type {{ base: string, undressed: string } | null} */ given) => (hair && given ? withoutHairStates(given, hair) : given);
        const fringed = prompt && entry?.auto && !entry.typed?.[style] ? withCarriedFringe(prompt, unpinned(readCarriedLooks(subject.looks, style))) : prompt;
        const looks = prompt ? fillFromLooks(fringed, undressed, unpinned(own), style) : { base: own?.base ?? '', undressed: own?.undressed ?? '' };
        // Someone else the description names only by a part of them shows only that: their hand ("Daniel's
        // hand"), or their body without the face ("Daniel's neck"); the writer's outfit line can say otherwise
        const how = subject.key === sender?.avatar ? '' : howNamed(marker.description, getNameVariants(subject.name));
        const framing = how === 'hand' ? 'hand' : how === 'body' ? 'body' : '';
        // What a card's own character's card keeps out of her pictures (not a side character's, nor you)
        const avoid = subject.kind ? [] : readCardAvoid(subject.looks);
        return { avatar: subject.key, name: subject.name, prompt: looks.base, undressed: looks.undressed, outfit, ...(framing ? { framing } : {}), ...(neverExplicit(subject) ? { safe: true } : {}), ...(avoid.length ? { avoid } : {}), ...(hair ? { hair } : {}) };
    };
    const bases = found.map(toBase).filter(base => base !== null);
    // The sender, when her own photo neither names her nor speaks as her ("a small hand around his cock"): the writer's
    // camera line may still say it's through her own eyes, and then she's the one holding it (only then is she added)
    const aside = unnamedSender && !found.some(item => item.subject === unnamedSender) ? unnamedSender : null;
    return {
        bases,
        unnamedSender: aside ? { name: aside.name, base: async () => { const item = await prepare(aside); return item ? toBase(item) : null; } } : null,
    };
}

/**
 * The story up to a picture: the messages before it (as many as asked) and this one up to the picture, which is the
 * moment it shows (for the condom and how wet his cock is, both read here the same way)
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {number} count
 * @returns {string}
 */
function storyBefore(marker, message, count) {
    const chat = getContext().chat ?? [];
    const at = chat.indexOf(message);
    return [...chat.slice(Math.max(0, at - count), Math.max(0, at)).map(item => String(item?.mes ?? '')),
        splitAtMarker(String(message?.mes ?? ''), marker.key).before].join('\n');
}

/**
 * Who sends a selfie or photo in a narrator's message: a woman of the story who texts it to you (see
 * narratorPhotoSender); '' for a still of the scene, a POV, or a card that isn't a narrator.
 * @param {import('./lib.js').Marker | null} marker
 * @param {any} message
 * @returns {string}
 */
function narratorSender(marker, message) {
    if (!marker || marker.kind === 'pov' || !message || message.is_user) {
        return '';
    }
    const character = findCharacter(message)?.character;
    if (!isNarrator(character)) {
        return '';
    }
    const context = getContext();
    const chat = context.chat ?? [];
    const at = chat.indexOf(message);
    const { before } = splitAtMarker(String(message.mes ?? ''), marker.key);
    const recent = [...chat.slice(Math.max(0, at - 3), Math.max(0, at)).map(item => String(item?.mes ?? '')), before].join('\n');
    return narratorPhotoSender(marker, before, { exclude: [character?.name, message.name, context.name1], recent });
}

/** Whether a name is the sender's (any of its variants: "Klára" for "Klára Nováková") */
function sameSender(name, sender) {
    if (!name || !sender) {
        return false;
    }
    const theirs = new Set(getNameVariants(String(sender)).map(variant => variant.toLowerCase()));
    return getNameVariants(String(name)).some(variant => theirs.has(variant.toLowerCase()));
}

/**
 * Whether he wears a condom in this picture: the last word on it in the recent messages (this one up to the
 * picture, and the six before; bare said without the word counts), else tonight's plan in the story, else her card's
 * rules for a lover ("protection, always"); with you alone in it, only the messages and the plan count.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {any} character
 * @param {{ avatar: string }[]} bases
 * @returns {Promise<boolean>}
 */
async function wearsCondom(marker, message, character, bases) {
    const story = storyBefore(marker, message, 6).slice(-5000);
    const rules = character ? (await getLoreEntries(character)).filter(entry => /\brules?\b/i.test(String(entry?.comment ?? ''))).map(entry => String(entry?.content ?? '')).join('\n') : '';
    const men = bases.filter(base => !String(base.avatar).startsWith(PERSONA_KEY));
    const withUserOnly = bases.some(base => String(base.avatar).startsWith(PERSONA_KEY)) && men.length <= 1;
    // (tonight's plan in the story, when it's on and this is the newest message: bare or a condom on its sex beats, for
    // the man it's about, you or the other man; the words in the story still come first, and her rules only after it.
    // Bare sex that never said "condom" drew one from "protection, always", the user's "the condom is still on")
    let hint = null;
    try {
        hint = (getContext().chat ?? []).at(-1) === message ? storyPictureHint() : null;
    } catch (error) {
        console.debug(LOG_PREFIX, 'story hint', error);
    }
    // (the man in it is you with her alone, or in your own view)
    const yours = withUserOnly || marker.kind === 'pov';
    const planned = hint?.condom && hint.man && !!hint.man.persona === yours ? hint.condom === 'condom' : null;
    return condomState(story, { rules, withUserOnly, planned }) === true;
}

/**
 * Runs a picture's prompt through its steps in order (see preparePicture): a step gives the prompt back, or
 * { prompt, negative }, and null leaves it as it is; negatives go into avoid. At debug level each step that changed
 * the prompt is logged with what it added and took out, so a wrong picture can be traced to the step.
 * @param {string} body
 * @param {[string, (prompt: string) => string | { prompt: string, negative?: string | string[], why?: string[] } | null][]} steps
 * @param {string[]} avoid gathers the negatives
 * @returns {string}
 */
function runSteps(body, steps, avoid) {
    const trace = [];
    for (const [name, step] of steps) {
        const result = step(body);
        if (result === null || result === undefined) {
            continue;
        }
        const prompt = typeof result === 'string' ? result : String(result.prompt ?? body);
        const negative = typeof result === 'string' ? [] : [result.negative ?? []].flat().filter(Boolean);
        avoid.push(...negative);
        if (prompt !== body || negative.length) {
            const before = new Set(splitTagsLower(body));
            const after = new Set(splitTagsLower(prompt));
            // (and why, when the step says: seenMarks does, for each mark it lets in or leaves out)
            const why = typeof result === 'string' ? [] : [result.why ?? []].flat().filter(Boolean);
            trace.push({ step: name, added: [...after].filter(tag => !before.has(tag)), removed: [...before].filter(tag => !after.has(tag)), negative, ...(why.length ? { why } : {}) });
        }
        body = prompt;
    }
    if (trace.length) {
        console.debug(LOG_PREFIX, 'Prompt steps', trace);
    }
    return body;
}

/** @param {string} text */
function splitTagsLower(text) {
    return String(text ?? '').split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean);
}

/**
 * Works out a picture's prompt, negative prompt and model type, and the outfit of each added character in it.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {{ promptOverride?: string, onStage?: (stage: string) => void }} [options]
 *   promptOverride: use this prompt exactly (from the ✎ editor); otherwise a new one is written;
 *   onStage: told what's happening, for the status line
 * @returns {Promise<{ prompt: string, negative: string, style: string, outfits?: Record<string, string>, intent?: string, place?: string, propped?: boolean, sideView?: boolean, camera?: string, writerTrouble?: string, keepLoras?: { id: string, strength: number }[] }>}
 *   outfits: by avatar, saved with the picture so the next one starts from them; intent: why the photo is sent;
 *   place: where it is, saved so the next picture there starts from it; propped: the phone was set down somewhere, so it's landscape;
 *   camera: how the camera was held in the end (see CameraMode), which decides whether it's upright
 */
async function preparePicture(marker, message, { promptOverride = '', onStage = () => {} } = {}) {
    // A photo described as a still from a video is a frame: the camera was set down, and the sender can be in it
    marker = asFrame(marker);
    const settings = getSettings();
    const character = findCharacter(message)?.character;
    // (a woman of a narrator's story who texts her own selfie or photo: she sends it, not the narrator)
    const sentBy = narratorSender(marker, message);
    const style = chooseStyle(settings.characterStyles[character?.avatar ?? ''] || '', settings.promptStyle);
    const preset = STYLE_PRESETS[style];
    const styleTags = getStyleTags(style, settings.styleOverrides);
    const tagModel = preset.format !== 'natural';
    /**
     * @param {string} prompt
     * @param {Record<string, string> | undefined} outfits
     * @param {string[]} [avoid] More for the negative: no phone in an arm's-length selfie, nothing beyond the rating
     * @param {string} [intent]
     * @param {string} [place] Where it is, saved so the next picture there starts from it
     * @param {string} [guardsFrom] The prompt the guards are made from: the prompt as it was before a card's avoid list
     *   took its tags out of it (see the cardAvoid step), so the list never takes a guard out or changes one
     */
    const finish = (prompt, outfits, avoid = [], intent = '', place = '', guardsFrom = prompt) => {
        // Keep the hair as the prompt says: brown hair keeps red and orange out of the picture; and only the people it has
        const guards = tagModel ? [...getLookGuards(guardsFrom), ...getPeopleGuards(guardsFrom), ...getMarkGuards(guardsFrom)].join(', ') : '';
        const styleNegative = settings.styleQuality ? styleTags.negative.trim().replace(/,+$/, '') : '';
        // A tag model's prompt and negative made to agree: no tag in both (see reconcileNegative)
        const agreed = tagModel
            ? reconcileNegative(prompt, { style: [styleNegative], rules: [guards, ...avoid], safety: [SAFETY_NEGATIVE, THROAT_NEGATIVE] })
            : { prompt, negative: [styleNegative, guards, ...avoid, SAFETY_NEGATIVE, THROAT_NEGATIVE].filter(Boolean).join(', ') };
        return { prompt: agreed.prompt, negative: agreed.negative, style, ...(outfits && Object.keys(outfits).length ? { outfits } : {}), ...(intent ? { intent } : {}), ...(place ? { place } : {}) };
    };

    if (promptOverride.trim()) {
        // The same picture made again from its saved prompt, word for word: it keeps the outfits and reason saved with it
        const prompt = promptOverride.trim();
        const avoid = tagModel ? fixSelfiePhone(prompt, marker).negative : [];
        if (tagModel && settings.ratingTags) {
            avoid.push(ratePicture(prompt, { style }).negative);
        }
        const saved = getPhotos(message)[marker.key];
        // Someone who is a child in the story stays out of nude and sexual pictures, an edited prompt too, for every
        // model type: those saved with the picture, and those the cards carry whom the description or the edited
        // prompt names (a picture saved before the flag was, or someone who was out of it and is written back in)
        const young = joinYoung(Array.isArray(saved?.young) ? saved.young.map(String) : [], namedYoung(marker, message, [marker.description, prompt]));
        if (young.length && ['questionable', 'explicit'].includes(rateForSafety(prompt))) {
            throw new Error(`${young.join(' and ')} ${young.length > 1 ? 'are' : 'is'} never drawn nude or in sex, so this picture isn't made.`);
        }
        const made = finish(prompt, saved?.outfits, avoid, String(saved?.intent ?? ''), String(saved?.place ?? ''));
        // Unchanged, it's the same picture: its own negative and LoRAs (its prompt holds their trigger words, which
        // chose more of them), and either way its shape and set-down phone (with the hand at her throat kept out, as in
        // every picture, though it was saved before that was)
        const same = !!saved?.prompt && prompt === String(saved.prompt).trim();
        return {
            ...made,
            ...(same && saved.negative ? { negative: reconcileNegative('', { rules: [String(saved.negative)], safety: [THROAT_NEGATIVE] }).negative } : {}),
            ...(same && Array.isArray(saved.loras) ? { keepLoras: saved.loras } : {}),
            ...(typeof saved?.bodyOf === 'string' ? { bodyOf: saved.bodyOf } : {}),
            ...(saved?.propped ? { propped: true } : {}),
            ...(saved?.sideView ? { sideView: true } : {}),
            ...(saved?.camera ? { camera: String(saved.camera) } : {}),
            ...(young.length ? { young } : {}),
        };
    }

    // A POV always gets pov, the tag for a first-person view
    const kindTags = marker.kind === 'pov' ? 'pov' : String(settings.tags[marker.kind] ?? '');
    const { bases, unnamedSender } = await getPictureBases(marker, message, style, onStage);
    let body = '';
    let writerRating = '';
    /** Why the writer gave no usable prompt, kept on the picture */
    let writerTrouble = '';
    let intent = '';
    let camera = '';
    let place = '';
    /** How much of each one the writer's outfit lines show, by name, people without a base prompt too */
    let writerFraming = {};
    /** Outfits that go into this picture, by avatar */
    const wearing = {};
    /** How much of each one the picture shows, by avatar: the writer's outfit line, else what the description names of them */
    const framing = {};
    for (const base of bases) {
        framing[base.avatar] = base.framing ?? '';
    }
    // The moment the photo is sent (its message up to it, and the scene notes then), read once for the writer, the
    // clothes, the place and the light; and its hour, by the one reader of it (the stamp before the photo, am/pm too)
    const moment = getPhotoMoment(marker.kind === 'pov' ? null : marker, message, getContext().chat.indexOf(message));
    const notes = moment.when === 'after' ? [] : moment.tracker?.values ?? [];
    // A still from footage watched now shows when it was filmed: its clothes and body as its description says, not as
    // the scene notes, the message around it or the pictures before it have them now (see isReplayedFootage)
    const footage = isReplayedFootage(marker, moment.before);
    // (footage: not the hour it's watched; its opening still was drawn lamp-lit at night among four in daylight, 2026-12-25)
    const photoHour = footage ? -1 : getPhotoHour(moment.before, notes);
    // Where the latest picture before was, read once: the writer keeps it, and the room tells its story when it's the same
    const placeBefore = tagModel ? findLatestPlace(getContext().chat, getContext().chat.indexOf(message), { excludeKey: marker.key, sender: message?.is_user ? '' : String(message?.name ?? '') }) : '';
    if (settings.promptWriter) {
        onStage('Writing the prompt…');
        // Where the latest picture before was: the writer keeps it while they're still there, so the background stays
        const chat = getContext().chat;
        // (the same sender's: another character in a group chat is somewhere else; your own message's view takes any)
        const placeSoFar = placeBefore;
        // How the latest picture before was framed: this one is framed another way, or photos in a row look alike
        const shotSoFar = findLatestShot(chat, chat.indexOf(message), { excludeKey: marker.key, sender: message?.is_user ? '' : String(message?.name ?? '') });
        const reply = await writePrompt(marker, message, style, bases, placeSoFar, shotSoFar, moment, footage);
        body = reply.prompt;
        writerRating = reply.rating;
        writerTrouble = reply.trouble ?? '';
        intent = body ? reply.intent : '';
        camera = body ? reply.camera ?? '' : '';
        place = body && tagModel ? reply.place ?? '' : '';
        writerFraming = body ? reply.framing ?? {} : {};
        // Her own photo that doesn't name her, through her own eyes by the writer's camera line: she holds the camera,
        // so she's in it as its holder (her hand around his cock was drawn as his view instead, a woman's body behind
        // it, and without her looks or LoRA)
        if (body && unnamedSender) {
            const held = readCamera(camera, {
                kind: marker.kind, description: marker.description, prompt: body,
                photographer: sentBy || String(message?.name || character?.name || ''),
                people: [...bases.map(base => ({ name: base.name, framing: framing[base.avatar] })), { name: unnamedSender.name, framing: undefined }],
            });
            const holding = held.mode === 'pov' && held.holder === unnamedSender.name ? await unnamedSender.base() : null;
            if (holding) {
                bases.push(holding);
                framing[holding.avatar] = holding.framing ?? '';
            }
        }
        // Without a new outfit line, what they wore last carries over; so it does for someone not in it, or only their hand.
        // What the scene notes say came off is off, whatever the line kept
        // No clothes lying about in the place or the prompt, a screenshot's too: their tags are drawn worn
        place = withoutLooseClothes(place);
        body = body && tagModel ? withoutClothesLying(body) : body;
        // A photo sent at 21:34 shows the night outside, and one at 09:00 not last night's city lights
        if (place && marker.kind !== 'screenshot') {
            place = fixTimeOfDay(place, photoHour, marker.description);
            body = /(?:^|, )night(?:,|$)/i.test(place) ? fixTimeOfDay(body, 0, marker.description) : fixTimeOfDay(body, photoHour >= 8 && photoHour < 17 ? photoHour : -1, marker.description);
        }
        // (footage: only its description; "hoodie, no shorts" was what she wore watching it, and "panties off" in the
        // notes was after it was filmed)
        const said = footage ? String(marker.description ?? '') : [marker.description, moment.when === 'before' ? moment.before : ''].join('. ');
        for (const base of bases) {
            // (a piece the outfit line has lying somewhere, "black dress on floor around her feet", isn't worn)
            const outfit = tagModel ? withoutClothesLying(reply.outfits[base.name] || base.outfit || '') : reply.outfits[base.name] || base.outfit;
            const worn = tagModel && outfit ? dropTakenOff(outfit, footage ? '' : findClothingNote(notes, getNameVariants(base.name)), said) : outfit;
            // (a bra with nothing below it gets its panties: the model drew denim shorts under "dark red bra, lace bra")
            wearing[base.avatar] = body ? (tagModel ? withMatchingBottom(fixBodysuit(worn, `${said}. ${footage ? '' : base.outfit ?? ''}`), body) : worn) : '';
            if (body && typeof reply.framing?.[base.name] === 'string') {
                framing[base.avatar] = reply.framing[base.name];
            }
            // A frame, or any still from a video: no one is out of it as the one filming, the sender least of all
            // ...and her own selfie, or a photo that names her, never leaves her out either
            if ((marker.kind === 'frame' || marker.kind === 'selfie' || isVideoStill(marker) || showsCharacter(marker, String(character?.name ?? '')))
                && !speaksAsSender(marker.description) && framing[base.avatar] === 'out' && (base.avatar === character?.avatar || sameSender(base.name, sentBy))) {
                framing[base.avatar] = '';
            }
            // ...nor does what the user sees through their own eyes leave out anyone it names: its "my" is the user's
            // (the writer left Tsubame out of "Tsubame kneeling between my thighs", and her looks and LoRA with her)
            if (marker.kind === 'pov' && framing[base.avatar] === 'out' && showsCharacter(marker, String(base.name ?? ''))) {
                framing[base.avatar] = '';
            }
        }
        if (body && tagModel) {
            body = fixArmSupport(fixBodysuit(body, [said, ...Object.values(wearing)].join('. ')), said);
            body = withoutInventedMarks(body, `${said} ${moment.before} ${JSON.stringify(notes.map(entry => entry.value))}`);
        }
    }
    // Who holds the camera: the phone is in no one's hand in an arm's-length selfie; through someone's own eyes,
    // or in a photo someone else takes, the picture is their pov, with no more of them than their hands (their
    // body below the face in sex, or in the sender's own view of themself)
    const held = readCamera(camera, {
        kind: marker.kind, description: marker.description, prompt: body,
        photographer: sentBy || String(message?.name || character?.name || ''),
        people: bases.map(base => ({ name: base.name, framing: framing[base.avatar] })),
    });
    let cameraMode = held.mode;
    // "Taken from the pillow behind her" as she rides him: his own view lying down, whoever's phone it is. Decided here,
    // so the camera's steps follow it: a set-down phone's ban on pov undid it
    const pillow = !!body && tagModel && fromHisPillow(body, marker.description);
    if (pillow) {
        cameraMode = 'pov';
        for (const base of bases) {
            if (guessGender(base.prompt) === 'male' && framing[base.avatar] !== 'out') {
                framing[base.avatar] = 'pov';
            }
        }
    }
    const holder = held.holder && !pillow ? bases.find(base => base.name === held.holder) : null;
    if (holder && (cameraMode === 'pov' || cameraMode === 'other')) {
        framing[holder.avatar] = leastFraming(framing[holder.avatar], holderFraming(cameraMode, body, holder.avatar === character?.avatar, { female: guessGender(holder.prompt) === 'female', description: marker.description }));
        // Not in it at all: a plain photo, no one's hands
        cameraMode = framing[holder.avatar] === 'out' ? 'other' : 'pov';
    } else if (!holder && !pillow && held.self && cameraMode === 'pov') {
        // The sender's own view, though the writer leaves them out of it altogether: a plain photo
        const photographer = sentBy || String(message?.name || character?.name || '');
        const out = Object.entries(writerFraming).some(([name, shown]) => shown === 'out' && getNameVariants(photographer).some(variant => mentionsName(name, variant)));
        if (out) {
            cameraMode = 'other';
        }
    }
    // The phone set down (or on a timer): no one is only a hand, whoever touches someone in it is in it whole, face
    // hidden (a "man's hand coming in from the top edge" became cuffs, and him a painting on the wall)
    if (cameraMode === 'propped') {
        for (const base of bases) {
            if (framing[base.avatar] === 'hand') {
                framing[base.avatar] = 'body';
            }
        }
        body = wholeInFrame(body);
    }
    // Their hands with nothing to do in it are left out: the model otherwise finds them something (holding hers,
    // between her legs)
    const idleHands = !handsAtWork(body);
    if (holder && cameraMode === 'pov' && framing[holder.avatar] === 'hand' && idleHands) {
        framing[holder.avatar] = 'out';
    }
    // Her own camera on someone else, with nothing of her named in it: she isn't in the picture (her looks and female pov
    // drew the top of her head at the bottom of Leo's photo, 2026-12-17)
    if (holder && cameraMode === 'pov' && marker.kind !== 'pov' && !['hand', 'body'].includes(framing[holder.avatar]) && guessGender(holder.prompt) === 'female'
        // (with a word or two before the part: "her soft brown stomach", "her naked body", "her spread thighs" are hers,
        // and so is a view down at herself)
        && !/\b(?:her|my) (?:own )?(?:[\w-]+ ){0,2}(?:legs?|thighs?|knees?|feet|toes|breasts?|chest|cleavage|lap|stomach|belly|hands?|fingers?|arms?|body|nails|mouth|lips|tongue)\b|\b(?:at|down) (?:her|my)self\b/i.test(String(marker.description ?? ''))
        // (her mouth too: her own view of his cock in her mouth is hers, his body in front of her)
        // ...nor when the description names a part of her by her name ("one of Ayla's wrists"): her breast in his hand,
        // seen looking down, lost her own view with her taken out
        && !getNameVariants(holder.name).some(variant => new RegExp(`\\b${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['’]s\\s+(?:[\\w-]+\\s+){0,3}?(?:legs?|thighs?|knees?|feet|toes|breasts?|chest|lap|stomach|belly|hands?|fingers?|wrists?|arms?|body|nails)\\b`, 'i').test(String(marker.description ?? '')))) {
        framing[holder.avatar] = 'out';
        // ...so it's a plain photo of him, not a man's pov: his eyes on the camera stay (they were dropped as hers)
        cameraMode = 'other';
    }
    // How many women are in it, when the description and the writer's own words, or the base prompts, say more than one:
    // the count says so then, and no multiple girls in the negative takes one out (see womenInPicture)
    const women = !!body && tagModel ? womenInPicture({
        description: marker.description,
        prompt: body,
        names: bases.filter(base => guessGender(base.prompt) === 'female').flatMap(base => getNameVariants(String(base.name ?? ''))),
        inFrame: bases.filter(base => guessGender(base.prompt) === 'female' && ['', 'body'].includes(framing[base.avatar] ?? '')).length,
    }) : 0;
    // Her own photo of the others, taken back over her shoulder, another woman in it: not her eyes nor a man's, a plain
    // photo, and of her only her hair and skin at its edge, after the others (see shotPastHer). Before, her looks led as
    // the blonde woman's and its pov drew his view of one woman (Tash's photo of Amber, 2026-12-19)
    const pastHer = !!holder && !!body && tagModel && cameraMode === 'pov' && marker.kind !== 'pov' && guessGender(holder.prompt) === 'female'
        && framing[holder.avatar] !== 'out' && shotPastHer(marker.description, {
        women, prompt: body, named: !['', 'owner'].includes(howNamed(marker.description, getNameVariants(String(holder.name ?? '')))),
    });
    if (pastHer) {
        framing[holder.avatar] = 'back';
        cameraMode = 'other';
    }
    // Her own shot in sex she can't take from her own eyes or at arm's length (under him, held against the wall): it's
    // drawn from the side, both of them in it, his face out of it. Decided here, so the camera's steps follow it: they
    // made it her selfie or her view, then herShotInSex took that out again; her looks are whole, his face goes
    // (not her own Selfie: drawn from the side, it was someone else's photo, 2 of the user's 25 real ones, none right in
    // 8 redraws; it's her arm's-length shot, as she says)
    const sideShot = !!body && tagModel && marker.kind !== 'pov'
        && herShotSide(body, marker.description, {
            hers: (cameraMode === 'selfie' && marker.kind !== 'selfie') || (cameraMode === 'pov' && !!holder && guessGender(holder.prompt) === 'female'),
            man: bases.some(base => guessGender(base.prompt) === 'male' && framing[base.avatar] !== 'out'),
        });
    if (sideShot) {
        cameraMode = 'other';
        // (her view's and selfie's tags out before her looks go in: the writer's head out of frame took her face out of the
        // side shot)
        body = herShotInSex(body, marker.description, { hers: true, man: true }).prompt;
        for (const base of bases) {
            const gender = guessGender(base.prompt);
            if (gender === 'male') {
                framing[base.avatar] = 'body';
            } else if (gender === 'female' && base === holder) {
                framing[base.avatar] = '';
            }
        }
    }
    // A woman's own view, with something of her in it, is female pov; someone whose part in it isn't known only pov
    // (someone else in it besides the holder looks at the viewer, the holder: her own view of him licking her has his eyes)
    // (a hand of his in her view of her lap is no one looking: the writer's 1boy there is for the hand)
    const otherSex = !!holder && guessGender(holder.prompt) === 'female' ? 'male' : 'female';
    const company = !!holder && (bases.some(base => base !== holder && !['out', 'hand'].includes(framing[base.avatar] ?? ''))
        || (new RegExp(`(?:^|,)\\s*(?:\\d+\\s*${otherSex === 'male' ? 'boys?' : 'girls?'}|multiple ${otherSex === 'male' ? 'boys' : 'girls'})\\s*(?:,|$)`, 'i').test(body)
            && !bases.some(base => base !== holder && guessGender(base.prompt) === otherSex && framing[base.avatar] === 'hand')));
    const holderLooks = {
        female: !!holder && guessGender(holder.prompt) === 'female' && framing[holder.avatar] !== 'out',
        hands: !!holder && framing[holder.avatar] === 'hand',
        // The sender looking at themself, alone in it: they can't look at the viewer
        own: cameraMode === 'pov' && !!holder && holder.avatar === character?.avatar && framing[holder.avatar] !== 'out' && !company,
        // ...and the sender's own view with someone else in it too: looking down, it's still her own head above the frame
        self: cameraMode === 'pov' && !!holder && holder.avatar === character?.avatar && framing[holder.avatar] !== 'out',
    };
    const written = !!body;
    // A face that shows anyway brings its hair: everyone's when the phone is set down, or a smirk on someone alone
    const inIt = bases.filter(base => !['out', 'hand', 'back'].includes(framing[base.avatar] ?? ''));
    let alone = false;
    let sideView = false;
    let bigCock = false;
    if (written && tagModel && cameraMode !== 'pov' && marker.kind !== 'pov') {
        // A man the frame cuts off is in it, cropped: faceless male and counted, or her face showing took him out
        if (cameraMode !== 'propped') {
            body = croppedMan(body, marker.description, { selfie: cameraMode === 'selfie' });
        }
        const faces = settleFaces(body, { propped: cameraMode === 'propped', people: inIt.length, genders: inIt.map(base => guessGender(base.prompt)) });
        body = faces.prompt;
        alone = faces.alone;
        if (faces.shown) {
            for (const base of inIt) {
                framing[base.avatar] = '';
            }
        }
    }
    // Saved with the picture: the new outfits, or the last ones unchanged when the writer had nothing to say
    /** @type {Record<string, string>} */
    const outfits = {};
    for (const base of bases) {
        const outfit = wearing[base.avatar] || base.outfit;
        if (outfit) {
            outfits[base.avatar] = outfit;
        }
    }
    // Why the writer wrote nothing, kept on the picture
    // (also when its other lines came with the description standing in for the prompt)
    writerTrouble = settings.promptWriter ? writerTrouble || (!body ? 'no prompt' : '') : '';
    if (!body) {
        body = buildFallbackPrompt(marker, { kindTags, style });
    }
    /** @type {string[]} */
    const avoid = [];
    let rating = '';
    /** Whose body the prompt's tags are of (what the story left on her goes on from it): the one woman in it, else '' */
    let bodyOf = '';
    /** The prompt before a card's avoid list took its tags out of it (the cardAvoid step), which the guards are made from */
    let beforeCardAvoid = '';
    if (tagModel) {
        // Each base prompt and outfit goes in word for word, so the character looks and dresses the same from picture to
        // picture, and what only shows undressed when the picture shows it
        // and no more of it than the writer's rating says the picture shows. The same place keeps the same tags from
        // picture to picture (a mirror goes when it would show a faceless man's face)
        // (and the last outfit when the writer failed or is off, the clothes were made up; unless the description, then all
        // the prompt there is, says what she wears: "naked in bed" got her jeans)
        body = mergeBasePrompts(addPlace(body, place), bases.map(base => ({ looks: base.prompt, undressed: base.undressed, outfit: written || saysWhatsWorn(marker.description) ? wearing[base.avatar] : base.outfit, framing: framing[base.avatar] })),
            { rating: writerRating, hisSilhouette: asksShadowMan(marker.description) });
        const sheathed = await wearsCondom(marker, message, character, bases);
        const others = bases.filter(base => base !== holder && framing[base.avatar] !== 'out').map(base => guessGender(base.prompt));
        // (your own view: your persona's description, else your base prompt's count tag; a short persona said nothing)
        const persona = personaSubject();
        const viewer = marker.kind === 'pov' ? guessGender(String((persona && settings.basePrompts[persona.key]?.prompts?.[style]) ?? ''), persona?.text ?? '')
            : cameraMode === 'pov' && holder ? guessGender(holder.prompt) : '';
        const hisView = viewer === 'male' && !others.includes('male');
        // (not her at the edge of her own photo of the others: the story left on her stays on her)
        const hers = bases.filter(base => !['out', 'back'].includes(framing[base.avatar] ?? '') && guessGender(base.prompt) === 'female');
        // What her pictures before left on her, and who the man with her is (his looks, or yours when it's you): hers, the
        // one woman in it (not on a photo of him alone, a screenshot, or another woman of a group chat or a narrator's cast)
        const fullChat = getContext().chat ?? [];
        const inFrame = hers.filter(base => framing[base.avatar] !== 'hand');
        bodyOf = inFrame.length === 1 && marker.kind !== 'screenshot' ? inFrame[0].avatar : '';
        const bodyState = bodyOf ? findBodyState(fullChat, fullChat.indexOf(message), { excludeKey: marker.key, who: bodyOf, name: String(inFrame[0].name ?? ''), description: marker.description, footage }) : [];
        // (her clothes from before lie on this floor only when the picture before was in this same room)
        const roomWord = text => (String(text ?? '').toLowerCase().match(/\b(?:bedroom|hotel room|hotel|living room|bathroom|kitchen|office|studio)\b/) ?? [''])[0];
        const sameRoom = !!roomWord(place) && roomWord(place) === roomWord(placeBefore);
        const himBase = bases.find(base => guessGender(base.prompt) === 'male' && framing[base.avatar] !== 'out');
        const maleLooks = himBase?.prompt ?? ((marker.kind === 'pov' || /-bull\b/i.test(String(character?.avatar ?? ''))) ? String(personaSubject()?.text ?? '') : '');
        // The camera's negatives where fixCamera put them: a later step that changes the view (her ride from above, pinned
        // close) swaps them for its own, rather than adding its own beside them or taking out every negative of that name
        const view = { at: -1, negative: /** @type {string[]} */ ([]) };
        /**
         * @param {import('./lib.js').CameraMode} mode
         * @param {string[]} negative
         */
        const setView = (mode, negative) => {
            cameraMode = mode;
            if (view.at >= 0) {
                avoid.splice(view.at, view.negative.length, ...negative);
            }
            view.negative = negative;
        };
        // Whose eyes it is, for your own view as a man and for a man holding the camera alike
        const viewerName = marker.kind === 'pov' ? String(persona?.name ?? getContext().name1 ?? '') : String(holder?.name ?? '');
        // Everything a picture's prompt goes through, in order: each step a rule in lib.js that gives the prompt back,
        // or { prompt, negative }, whose negatives are gathered; null leaves it as it is. Logged at debug level: which
        // step added or took out what
        /** @type {[string, (prompt: string) => string | { prompt: string, negative?: string | string[], why?: string[] } | null][]} */
        const steps = [
            // A writer's note about someone's framing that leaked in as a tag ("john: silhouette"), first: "John with
            // clenched teeth" read as the start of the sentences, and every step before it took the tags after it for sentence
            ['dropFramingLeaks', prompt => dropFramingLeaks(prompt, [String(personaSubject()?.name ?? getContext().name1 ?? ''), ...bases.map(base => String(base.name ?? ''))])],
            // Every woman in it counted (2girls, a writer's 1other among them), before any step reads the count
            ['countWomen', prompt => countWomen(prompt, women)],
            // Her own view by the writer's sentence, without its tag: decided first, so the camera's steps follow it
            // (they made it her selfie, then this added her view beside it)
            ['herOwnEyes', (prompt) => {
                if (hisView || marker.kind === 'pov' || pastHer) {
                    return null;
                }
                const own = herOwnEyes(prompt);
                if (own === prompt) {
                    return null;
                }
                cameraMode = 'pov';
                holderLooks.female = true;
                holderLooks.own = !/(?:^|,)\s*(?:\d+\s*boys?|multiple boys)\s*(?:,|$)/i.test(prompt);
                holderLooks.self = true;
                return own;
            }],
            // The colours the message gives a garment win over her saved outfit's (a red stiletto, not the outfit's black heels)
            // (not his: his own clothes carry no "male", and her red jacket turned his black one red)
            ['colorsFromMessage', prompt => colorsFromMessage(prompt, marker.description, { his: bases.filter(base => guessGender(base.prompt) === 'male').flatMap(base => [wearing[base.avatar] ?? '', base.outfit ?? '']).join(', ') })],
            // Her hair down when the description says so, over the style her looks give
            ['looseHair', prompt => looseHair(prompt, marker.description)],
            // Her hair in the one of her card's states (base.hair) the scene has: from the description, her outfit line, her
            // hair in the scene notes or the picture's own hairstyle tags, else her card's default; its tags in, the other
            // states' and any other way of wearing it out. A hairstyle that is none of hers (a bun, a towel) stays as the
            // story has it. Only with no one else of her sex in it: a tag can't be aimed at one of two women
            ['hairState', (prompt) => {
                const drawn = (/** @type {PictureBase} */ base) => !['out', 'hand'].includes(framing[base.avatar] ?? '');
                const her = bases.find(base => base.hair && drawn(base));
                if (!her?.hair) {
                    return null;
                }
                const sex = guessGender(her.prompt) === 'male' ? 'male' : 'female';
                const counted = sex === 'male' ? /(?:^|,)\s*(?:[2-9]|\d{2,})\+?\s*boys\b|(?:^|,)\s*multiple boys\s*(?:,|$)/i : /(?:^|,)\s*(?:[2-9]|\d{2,})\+?\s*girls\b|(?:^|,)\s*multiple girls\s*(?:,|$)/i;
                if (bases.some(other => other !== her && drawn(other) && (guessGender(other.prompt) === 'male' ? 'male' : 'female') === sex) || counted.test(prompt) || (sex === 'female' && women >= 2)) {
                    return null;
                }
                const outfit = String((written || saysWhatsWorn(marker.description) ? wearing[her.avatar] : her.outfit) ?? '');
                const choice = hairStateFor(her.hair, { description: marker.description, outfit, note: findHairNote(notes, getNameVariants(String(her.name ?? ''))), prompt });
                const shown = framing[her.avatar] ?? '';
                // (her own view has her hair only where it shows: its colour or length already in it)
                const hairTags = splitTagsLower(her.prompt).filter(tag => /\bhair$/.test(tag));
                const add = ['', 'body', 'back'].includes(shown) || (shown === 'pov' && splitTagsLower(prompt).some(tag => hairTags.includes(tag)));
                const faceOut = shown !== '' || sceneFacts(prompt, marker.description).herFaceOut;
                return wearHairState(prompt, her.hair, choice, { own: [...splitTagsLower(her.prompt), ...splitTagsLower(outfit)], faceOut, add, name: String(her.name ?? '') });
            }],
            // ...without eyes on the camera when hers are closed or on him in a kiss (in the negative then)
            // (a selfie's own tags only when it's taken as one: someone else's photo, a set-down phone or her own eyes took
            // them out again)
            ['kindTags', (prompt) => {
                // (at a mirror, a mirror selfie: fixCamera made the selfie one)
                const own = kindTags.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean).filter(tag => ['selfie', 'mirror'].includes(cameraMode) || !/^(?:selfie|mirror selfie)$/.test(tag))
                    .map(tag => (cameraMode === 'mirror' && tag === 'selfie' ? 'mirror selfie' : tag));
                const kind = kindTagsFor(prompt, own, marker.description);
                return { prompt: ensureTags(prompt, kind.tags), negative: kind.negative };
            }],
            // The writer still slips in words like chestnut hair, which tag models draw orange, and "nothing explicit";
            // and a closing sentence about whoever takes the photo, which draws them in it
            ['fixLookTags', prompt => withoutCameraTalk(fixLookTags(prompt))],
            // A blowjob or her hands on him isn't sex (the writer's "sex" brought her juices in and her thong down a leg),
            // before any step reads the act (the side shot for her own view of sex took a blowjob for it)
            ['oralIsNotSex', prompt => oralIsNotSex(prompt)],
            // The moment before he pushes in isn't sex yet: the head of his cock at her opening
            ['atTheBrink', prompt => atTheBrink(prompt, marker.description)],
            // An arm's-length selfie is taken with the phone, so none shows in it and it's no one's eyes; someone
            // else's photo of them isn't a selfie, or the phone ends up in their hand
            ['fixCamera', (prompt) => {
                // (a phone set down sees from where it stands, the description's and the Camera line's words)
                const fixed = fixCamera(prompt, cameraMode, { ...holderLooks, alone, setDown: { description: marker.description, line: camera }, pastHer });
                // (runSteps puts its negatives at the end of avoid, right after this)
                view.at = avoid.length;
                view.negative = fixed.negative;
                return fixed;
            }],
            // Her own view of her hand or mouth on him: his body in front of her, the cock his
            ['herViewOfHim', prompt => herViewOfHim(prompt)],
            // Through a man's own eyes (yours, or the one holding the camera), with no other man in view: no beard tags
            // or "dark-haired man" in the sentence, which draw him in it, and male face in the negative
            // (and their name out of the sentence: "Yui walks ahead of John" can draw John)
            ['fixPovEyes', prompt => (marker.kind === 'pov' || hisView ? { prompt: withoutViewerName(fixPovEyes(prompt, { onlyOne: others.length === 1 }), viewerName, viewer || 'male'), negative: getViewerGuards(viewer, others) } : null)],
            // (and the sentence doesn't put him in as someone in it: "as a faceless man kneels behind her" drew him from the side)
            // Your own view as a man is never hers: the writer's "female pov" turned the his-view fixes off
            ['notHerView', prompt => (hisView ? notHerView(prompt) : null)],
            ['fixPovScene', prompt => (hisView ? fixPovScene(withoutViewerClause(withoutViewerFace(prompt)), { doing: String(marker.doing ?? ''), description: marker.description, looks: maleLooks }) : null)],
            // Her head over the bed's edge for his cock, or her held up against the wall, through his eyes: drawn from the
            // side instead, decided before his view's body and angle are (they took his faceless male out and gave it
            // straight-on, then this put the one back and took the other out)
            ['fixOverEdgeView', (prompt) => {
                const overEdge = fixOverEdgeView(prompt);
                sideView = overEdge.side;
                return overEdge.prompt;
            }],
            // A first-person view: its own hands only when they do something (as the prompt stands now: standing over
            // her, the step above gave him a hand on her head), her arms reaching to the viewer rather than around a
            // neck that isn't in it, and its angle, or it turns into a side view
            ['fixPovBody', prompt => addPovAngle(fixPovBody(prompt, { hands: !idleHands || handsAtWork(prompt), onlyMan: hisView }))],
            // Her own view down at him as she rides him: what she sees, or the model puts him on top of her. He may look
            // at the viewer, whose eyes are hers
            ['fixHerRide', (prompt) => {
                const ride = fixHerRide(prompt);
                if (!ride.changed) {
                    return null;
                }
                // (only her own view's ban on it goes, not another step's)
                setView(cameraMode, view.negative.filter(tag => tag !== 'looking at viewer'));
                return ride.prompt;
            }],
            ['fixProneBone', prompt => fixProneBone(prompt)],
            // Bent over the edge of the bed or a table she stands at it, not on all fours on it
            // (not in her own photo of the others past her shoulder: bent over the bed is her own pose there, as in her own view,
            // and the step took the other woman's kneeling out and put it in the negative)
            ['bentOverEdge', prompt => (pastHer ? null : bentOverEdge(prompt, marker.description))],
            // Her wrists held down above her head in the tags the model knows, before the leg lock reads them
            ['pinnedWrists', prompt => pinnedWrists(prompt)],
            ['fixLegLock', prompt => fixLegLock(prompt)],
            // From a phone set down her pinned wrists never held: that picture is taken close, from above, upright
            ['pinnedClose', (prompt) => {
                if (cameraMode !== 'propped') {
                    return null;
                }
                const close = pinnedClose(prompt);
                if (!close.changed) {
                    return null;
                }
                // Someone's photo now, close and upright: his hands holding her wrists reach in from where the camera is
                // (the set-down phone's ban on them put his hands on her hips, three of three), and it's close
                setView('other', ['holding phone', 'selfie', 'pov']);
                return close.prompt;
            }],
            // Her reflection outside a mirror picture drew a second her
            ['noGhostReflection', prompt => noGhostReflection(prompt)],
            // A shade on her hair in the sentence that her own tag doesn't have ("dark-blonde" drew black roots)
            ['hairShadeAsTagged', prompt => hairShadeAsTagged(prompt)],
            // Pressed to a window, in the tags the model knows
            ['glassTags', prompt => glassTags(prompt)],
            // A man asked as a dark silhouette, written one way: no skin, build or face of his from any step after it
            ['shadowMan', prompt => shadowMan(prompt, marker.description)],
            // The man with her, his skin and build as his looks give them, picture to picture (before the contrast between
            // them is said: after it, the persona's dark skin came too late for it)
            ['hisLooks', prompt => hisLooks(prompt, maleLooks)],
            ['addSkinContrast', prompt => addSkinContrast(prompt)],
            ['showPussy', prompt => showPussy(prompt)],
            // Her breasts stay in the top she has on, unless something bares them (her own outfit: his t-shirt doesn't cover her)
            ['coveredByTop', prompt => coveredByTop(prompt, marker.description, hers.length ? hers.map(base => wearing[base.avatar] ?? '').join(', ') : null)],
            // Walking away to another room: that room ahead of her, not the bed behind him
            ['towardRoom', prompt => towardRoom(prompt, marker.description, marker.kind === 'pov' ? String(marker.doing ?? '') : '')],
            ['shirtHem', prompt => shirtHem(prompt)],
            // "Taken from the pillow behind her": seen from behind, whichever other camera she faces
            ['takenFromBehind', prompt => takenFromBehind(prompt, marker.description)],
            // Her eyes on the lens while her head is turned away from it
            ['eyesToLens', prompt => eyesToLens(prompt, marker.description)],
            ['addSexHeat', prompt => addSexHeat(prompt, marker.description)],
            // Her face in sex with some range, as hot as it is; not posing for a phone set down
            // (her eyes on the camera or not, settled before roughSex picks her face for it)
            ['sexGaze', prompt => sexGaze(prompt, { posing: ['selfie', 'mirror', 'pov'].includes(cameraMode) || marker.kind === 'pov', description: marker.description })],
            // Rough sex that looks it: hard and deep, her body jolting, her face strained
            ['roughSex', prompt => roughSex(prompt, marker.description)],
            // (its LoRAs draw men brown and condoms green)
            ['roughSexSkin', prompt => roughSexSkin(prompt)],
            ['sexFace', prompt => sexFace(prompt, { posing: ['selfie', 'mirror', 'pov'].includes(cameraMode) || marker.kind === 'pov', description: marker.description })],
            ['restingFront', prompt => restingFront(prompt)],
            ['seatedRide', prompt => seatedRide(prompt)],
            ['strokesTheBase', prompt => strokesTheBase(prompt, marker.description)],
            // His mouth on her breast: sucking hard, his face buried in it, not a lick at the tip
            ['suckingHard', prompt => suckingHard(prompt)],
            // A condom he's wearing in any picture with his cock in it, sex or not (a used one once he's finished in it), and
            // in sex when the recent messages put one on him, or her card's rules make it the rule with a lover: the one
            // condom step (addCumshot takes it off for his finish), its guards with any condom in the picture (a condom
            // the writer already put on him needs them too: wrappers lay scattered on the sheet; not on a selfie after the
            // story only mentions one)
            ['wornCondom', (prompt) => {
                const worn = wornCondom(prompt, marker.description);
                const on = sheathed ? addCondom(worn) : worn;
                return { prompt: on, negative: condomGuards(on) };
            }],
            // Used condoms lying on her or the bed: loose and knotted, not tied with ribbon bows onto a string round her waist
            ['looseCondoms', prompt => looseCondoms(prompt, marker.description)],
            // His cock beside her face, not in her mouth
            ['penisBesideFace', prompt => penisBesideFace(prompt, marker.description)],
            // His finish caught as it happens: his cock and the ejaculation in it, the condom off for it
            // (only the result described, the result: what he does in his own view says whether he's coming now)
            ['addCumshot', prompt => addCumshot(prompt, marker.description, marker.kind === 'pov' ? String(marker.doing ?? '') : '')],
            // A used condom on her tongue as the model knows it: in her mouth, not her tongue made a condom
            ['condomInMouth', prompt => condomInMouth(prompt)],
            // Her tongue on his ass, not his cock
            ['herRimming', (prompt) => {
                const rim = herRimming(prompt, marker.description);
                sideView = sideView || rim.side;
                return rim.prompt;
            }],
            // His mouth on her thighs or pussy in her own view: drawn from the side, where her legs hold
            ['herViewOral', (prompt) => {
                const oral = herViewOral(prompt, marker.description);
                sideView = sideView || oral.side;
                return oral.prompt;
            }],
            // Her spit on him (after the finish: it adds her tongue under his tip, which wets him too)
            ['wetWithSpit', prompt => wetWithSpit(prompt)],
            // His cock wet whenever it's been in play, dry only before anything has happened: the one rule on it, after the
            // condom steps (this picture first, the story just before it only when the picture doesn't say)
            ['wetCock', prompt => wetCock(prompt, marker.description, storyBefore(marker, message, 2))],
            // A finish in her mouth or on her face is a picture of her face, not a creampie below it
            ['mouthFinishFocus', prompt => mouthFinishFocus(prompt, marker.description)],
            // What the story left on her (his cum, her mascara, a love bite) until she cleans up: after his finish is drawn,
            // or the cum carried in was taken for him coming now
            ['carryBodyState', prompt => carryBodyState(prompt, bodyState)],
            // Words the model doesn't know, as the tags it does (hoops, run mascara, lipstick on him, his own hand)
            ['knownTags', prompt => knownTags(prompt, marker.description)],
            // Panties pushed aside stay on her, aside, when nothing's inside her
            ['asideAsSaid', prompt => asideAsSaid(prompt, marker.description)],
            // Spanking or grip marks in a close picture that doesn't name them: drawn on whatever skin showed
            ['marksOutOfView', prompt => marksOutOfView(prompt, marker.description)],
            // Shoes in a picture that doesn't reach her feet drew them floating beside her
            ['shoesOutOfView', prompt => shoesOutOfView(prompt, marker.description)],
            // How much of him is in her mouth, by what the story says (the model draws only the tip)
            ['oralDepth', prompt => oralDepth(prompt, marker.description)],
            ['creampieLook', prompt => creampieLook(prompt)],
            ['breastsFromBehind', prompt => breastsFromBehind(prompt, marker.description)],
            ['calmShyFace', prompt => calmShyFace(prompt)],
            ['withoutComicEffects', prompt => withoutComicEffects(fixFlaccid(withoutCumRope(prompt)))],
            // His cock bigger where the words make him big, in any view, with the Penis Size Slider (after the steps that take his
            // cock out of the picture)
            ['penisSize', (prompt) => {
                const size = penisSize(prompt, { description: marker.description, looks: maleLooks });
                bigCock = size.big;
                return size.prompt;
            }],
            ['addBreastWeight', prompt => addBreastWeight(prompt)],
            // Her face with something on it once every other step has had its say: with no expression the model drew it blank
            ['herExpression', prompt => herExpression(prompt, marker.description)],
            // Lit like a film shot by the light the place already has (its lamp, neon, window, candles), from one side
            // On the bed when the description has her on it: no "on floor" tags to pull her down to the floorboards
            ['onTheBedAsSaid', prompt => onTheBedAsSaid(prompt, marker.description)],
            ['addLighting', prompt => addLighting(prompt, { hour: photoHour, message: moment.before })],
            // Her nipples as her looks give them: the scene's light darkened brown ones
            ['keepNippleTone', prompt => keepNippleTone(prompt)],
            // A condom named that isn't on him: no scraps of one scattered about
            ['strayCondoms', prompt => strayCondoms(prompt)],
            // The room tells what happened, in a picture that takes it in
            ['roomTellsStory', prompt => roomTellsStory(prompt, { outfitBefore: hers[0]?.outfit ?? '', message: String(message?.mes ?? ''), propped: cameraMode === 'propped', sameRoom })],
            // A mark or a thing worn on one part of someone (a navel piercing, a mole under her eye, black nails) only where
            // that part shows, once the view is settled: in where it's known to show, whichever of their lists has it, out
            // where it's known to be hidden, as it was where that isn't known (see seenMarks)
            ['seenMarks', prompt => seenMarks(prompt, bases.map(base => ({
                name: String(base.name ?? ''), looks: base.prompt, undressed: base.undressed ?? '', framing: framing[base.avatar] ?? '', gender: guessGender(base.prompt),
                outfit: (written || saysWhatsWorn(marker.description) ? wearing[base.avatar] : base.outfit) ?? '',
            })), { women })],
            ['ratePicture', (prompt) => {
                if (!settings.ratingTags) {
                    return null;
                }
                const rated = ratePicture(prompt, { style, rating: writerRating });
                rating = rated.tags;
                return rated;
            }],
            // The card's own word on what stays out of her pictures (base.avoid, see readCardAvoid), last: its tags go into
            // the negative, and out of the prompt wherever the writer, a sheet or a step put them, when she is drawn in it
            // (more of her than a hand). A negative can't be aimed at one person: with another woman in it the list stays
            // out (see cardAvoidApplies), so another woman's body is never changed by it. The guards are made from the
            // prompt as it was before this step (see finish), and the safety and throat terms stay last in the negative
            ['cardAvoid', (prompt) => {
                const drawn = (/** @type {PictureBase} */ base) => !['out', 'hand', 'back'].includes(framing[base.avatar] ?? '');
                const her = bases.find(base => !!base.avoid?.length && drawn(base) && cardAvoidApplies(prompt, {
                    gender: guessGender(base.prompt),
                    others: bases.filter(other => other !== base && drawn(other)).map(other => guessGender(other.prompt)),
                    women,
                }));
                if (!her?.avoid) {
                    return null;
                }
                beforeCardAvoid = prompt;
                return keepOutCardAvoid(prompt, her.avoid);
            }],
        ];
        body = runSteps(body, steps, avoid);
    } else if (bases.length && !written) {
        body = [...bases.map(base => base.prompt), body].join(' ');
    }
    // Someone who is a child in the story is never drawn nude or in sex, whatever the scene and the model type: no
    // picture then. In it: in the picture, holding its camera, or named by the description or the prompt (left out
    // of it by an outfit line, but the words still bring them in), and anyone the cards carry whom the description
    // names, though their base prompt was removed or new people aren't added. Rated from tags and sentences alike
    const young = joinYoung(
        bases.filter(base => base.safe && (framing[base.avatar] !== 'out' || base === holder
            || [marker.description, body].some(text => !['', 'owner'].includes(howNamed(text, getNameVariants(String(base.name ?? '')))))))
            .map(base => String(base.name)),
        namedYoung(marker, message, [marker.description]));
    if (young.length && ['questionable', 'explicit'].includes(rateForSafety(body, { rating: writerRating }))) {
        throw new Error(`${young.join(' and ')} ${young.length > 1 ? 'are' : 'is'} never drawn nude or in sex, so this picture isn't made.`);
    }
    // A phone set down somewhere takes the room in: the picture lies on its side
    // (and how the camera was held in the end, which decides whether it's upright; her own photo past her shoulder she
    // held up herself, as her own view: wide or upright as that is, not as someone else's photo)
    // (the guards from the prompt as it was before a card's avoid list took its tags out, with the same quality tags)
    const withQuality = (/** @type {string} */ text) => addQualityTags(text, settings.styleQuality ? styleTags.quality : '', settings.styleTags, rating);
    return { ...finish(withQuality(body), outfits, avoid, intent, place, beforeCardAvoid ? withQuality(beforeCardAvoid) : undefined), ...(cameraMode === 'propped' ? { propped: true } : {}), ...(sideView ? { sideView: true } : {}), ...(bigCock ? { bigCock: true } : {}), ...(cameraMode ? { camera: pastHer ? 'pov' : cameraMode } : {}), ...(writerTrouble ? { writerTrouble } : {}), ...(young.length ? { young } : {}), bodyOf };
}

// ---------------------------------------------------------------------------------------------------------
// Picture sources and models

/** Kyrune's models for the saved key; null until loaded */
let kyruneModels = null;
let kyruneModelsKey = '';
let kyruneModelsLoading = null;

/**
 * Loads Kyrune's model list for the saved key, once per key unless forced.
 * @param {boolean} [force]
 * @returns {Promise<{ value: string, text: string }[]>}
 */
async function loadKyruneModels(force = false) {
    const key = getSettings().kyruneKey.trim();
    if (!key) {
        kyruneModels = null;
        kyruneModelsKey = '';
        setKyruneStatus('Paste your Kyrune key.');
        return [];
    }
    if (!force && kyruneModels && kyruneModelsKey === key) {
        return kyruneModels;
    }
    kyruneModelsLoading ??= listKyruneModels(key)
        .then((models) => {
            kyruneModels = models;
            kyruneModelsKey = key;
            setKyruneStatus(`Connected: ${models.length} models.`);
            return models;
        })
        .catch((error) => {
            kyruneModels = null;
            setKyruneStatus(error?.message || String(error), true);
            throw error;
        })
        .finally(() => {
            kyruneModelsLoading = null;
        });
    return kyruneModelsLoading;
}

/** Kyrune's LoRAs for the saved key, and how many a picture takes; null until loaded */
let kyruneLoras = null;
let kyruneLorasKey = '';
let kyruneMaxLoras = 0;
let kyruneLorasLoading = null;

/**
 * Loads Kyrune's LoRA list for the saved key, once per key unless forced.
 * @param {boolean} [force]
 * @returns {Promise<{ id: string, name: string, architecture: string, category: string, strength: number, owned: boolean }[]>}
 */
async function loadKyruneLoras(force = false) {
    const key = getSettings().kyruneKey.trim();
    if (!key) {
        kyruneLoras = null;
        kyruneLorasKey = '';
        return [];
    }
    if (!force && kyruneLoras && kyruneLorasKey === key) {
        return kyruneLoras;
    }
    kyruneLorasLoading ??= listKyruneLoras(key)
        .then(({ loras, max }) => {
            kyruneLoras = loras;
            kyruneLorasKey = key;
            kyruneMaxLoras = max;
            addPresetLoras();
            return loras;
        })
        .catch((error) => {
            kyruneLoras = null;
            throw error;
        })
        .finally(() => {
            kyruneLorasLoading = null;
        });
    return kyruneLorasLoading;
}

/**
 * Puts the key's LoRAs that have a built-in use (lib.js LORA_PRESETS) in the LoRA list, ready to use: an upload
 * such as Female POV works once it's on Kyrune. One taken out of the list stays out.
 */
function addPresetLoras() {
    const settings = getSettings();
    // Another account's uploads: each points at this key's LoRA of the same name or use, its fields kept
    const { loras: linked, relinked } = relinkLoras(kyruneLoras, settings.loras);
    if (relinked.length) {
        settings.loras = linked;
        console.debug(LOG_PREFIX, 'LoRAs linked to this key\'s', relinked);
    }
    // A built-in LoRA still at a default since changed gets the new one
    const { loras: current, updated } = updatePresetLoras(settings.loras);
    // (kept when only marked as checked, too, so a value set back by hand later isn't moved again)
    if (updated.length || current.some((lora, i) => lora !== settings.loras[i])) {
        settings.loras = current;
        console.debug(LOG_PREFIX, 'LoRAs checked against their built-in values', updated);
    }
    // Those no longer added by themselves go, once each: one put back by hand afterwards stays
    const done = Array.isArray(settings.retiredOut) ? settings.retiredOut : settings.retiredLorasOut ? RETIRED_AT_FIRST : [];
    const { loras: kept, dropped, labels } = dropRetiredLoras(settings.loras, done);
    const first = labels.some(label => !done.includes(label));
    if (first) {
        settings.loras = kept;
        settings.retiredLorasOut = true;
        settings.retiredOut = labels;
        if (dropped.length) {
            console.debug(LOG_PREFIX, 'LoRAs no longer used, taken out', dropped);
        }
    }
    const found = presetLoras(kyruneLoras, settings.loras, settings.lorasRemoved);
    if (!found.length && !relinked.length && !updated.length && !first) {
        return;
    }
    settings.loras.push(...found);
    if (found.length) {
        console.debug(LOG_PREFIX, 'LoRAs added with their built-in use', found.map(lora => lora.name));
    }
    getContext().saveSettingsDebounced();
    if ($('#pp_lora_list').length) {
        renderLoraBlock();
    }
}

/**
 * The architecture of a Kyrune model (anima, illustrious, pony…), which its LoRAs must share; '' when the list
 * isn't loaded. No model is Kyrune's default, the first in its list.
 * @param {string} model
 * @returns {string}
 */
function getModelArchitecture(model) {
    const models = kyruneModels ?? [];
    return (model ? models.find(item => item.value === model) : models[0])?.architecture ?? '';
}

/**
 * A Kyrune model's entry in the list (no model is Kyrune's default, the first); null when the list isn't loaded.
 * @param {string} model
 * @returns {{ value: string, text: string, architecture: string } | null}
 */
function getModelInfo(model) {
    const models = kyruneModels ?? [];
    return (model ? models.find(item => item.value === model) : models[0]) ?? null;
}

/**
 * How Kyrune draws with a model: its built-in preset (by name), with what's typed for it over it.
 * @param {string} model
 * @returns {{ preset: { label: string, choice: import('./lib.js').SamplingChoice } | null, choice: import('./lib.js').SamplingChoice }}
 */
function getModelSamplingParts(model) {
    const info = getModelInfo(model);
    const preset = info ? findSamplingPreset(info.text, info.architecture) : null;
    return { preset, choice: mergeSampling(preset?.choice, getSettings().samplingByModel[model || '']) };
}

/**
 * @param {string} model
 * @returns {import('./lib.js').SamplingChoice}
 */
function getModelSampling(model) {
    return getModelSamplingParts(model).choice;
}

/**
 * @param {string} text
 * @param {boolean} [isError]
 */
function setKyruneStatus(text, isError = false) {
    $('#pp_kyrune_status').text(text).toggleClass('pp_error', isError);
}

/**
 * Models offered by the picture source.
 * @returns {{ value: string, text: string }[]}
 */
function getAvailableModels() {
    if (getSettings().source === 'kyrune') {
        return kyruneModels ?? [];
    }
    return Array.from(document.querySelectorAll('#sd_model option'))
        .map(option => ({ value: option.getAttribute('value') ?? '', text: option.textContent?.trim() ?? '' }))
        .filter(option => option.value);
}

/**
 * The model for a character's pictures: theirs, else the one set for all pictures, if the source has it.
 * @param {any} character
 * @returns {Promise<string>} Model ID, or '' for the source's own choice
 */
async function pickModel(character) {
    const settings = getSettings();
    const characterModel = settings.characterModels[character?.avatar ?? ''] || '';
    const wanted = characterModel || settings.model;
    if (!wanted) {
        return '';
    }
    if (settings.source === 'kyrune') {
        await loadKyruneModels().catch(() => null);
        // Without the list, let Kyrune itself say if the model is wrong
        if (!kyruneModels) {
            return wanted;
        }
    }
    const { model, missing } = chooseModel({ characterModel, defaultModel: settings.model, available: getAvailableModels().map(x => x.value) });
    if (missing) {
        const sourceName = settings.source === 'kyrune' ? 'Kyrune\'s model list' : 'Image Generation\'s model list for its current source';
        warnOnce(`model:${missing}`, `The model "${missing}" isn't in ${sourceName}, so the default model was used.`);
    }
    return model;
}

/**
 * Saves a picture to the character's folder in the gallery, as Image Generation does.
 * @param {string} image Base64 data
 * @param {string} format File extension
 * @param {string} characterName
 * @returns {Promise<string>} The picture's address
 */
async function saveToGallery(image, format, characterName) {
    const context = getContext();
    const response = await fetch('/api/images/upload', {
        method: 'POST',
        headers: context.getRequestHeaders(),
        body: JSON.stringify({
            image,
            format,
            ch_name: characterName,
            filename: `${characterName}_${context.humanizedDateTime()}_${Math.random().toString(36).slice(2, 6)}`.replace(/\./g, '_'),
        }),
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error || `Saving the picture failed (HTTP ${response.status})`);
    }
    return (await response.json()).path;
}

/**
 * Makes one picture with Kyrune and saves it to the gallery.
 */
async function makeWithKyrune({ prompt, negative, model, width, height, loras = [], characterName, onStage, upscale = false }) {
    const settings = getSettings();
    // The model's own settings: what's typed for it over its built-in preset (by its name, as ids are each owner's own)
    await loadKyruneModels().catch(() => null);
    // Upscaled, Kyrune draws it again at twice the size from the same picture: drawn bigger, the model made another
    // and worse one
    const sampling = { ...kyruneSampling(getModelSampling(model)), ...(upscale ? { upscale: true } : {}) };
    onStage('Sending to Kyrune…');
    const result = await generateKyruneImage({
        key: settings.kyruneKey.trim(),
        prompt,
        negative,
        model,
        width,
        height,
        loras,
        sampling,
        onStatus: status => onStage(status === 'queued' ? 'Waiting in Kyrune\'s queue…' : 'Drawing the picture…'),
    });
    if (result.lorasIgnored) {
        warnOnce(`loras-ignored:${model}`, `Kyrune left out ${result.lorasIgnored} of this picture's LoRAs: they aren't for this model's architecture.`);
    }
    if ('url' in result) {
        return result.url;
    }
    onStage('Saving…');
    return saveToGallery(result.image, result.format, characterName);
}

/**
 * Makes one picture with the Image Generation extension's /imagine command, without posting it as a message.
 */
async function makeWithImageGeneration({ command, prompt, negative, model, size }) {
    const context = getContext();
    const settings = getSettings();
    // extend/edit off: use the prompt as given, without another LLM rewrite or the prompt editor
    const args = { quiet: 'true', extend: 'false', edit: 'false' };
    if (negative) {
        args.negative = negative;
    }
    if (size) {
        args.width = String(size.width);
        args.height = String(size.height);
    }
    if (model) {
        args.model = model;
    }

    // The model type's quality tags replace Image Generation's common prefix and negative for this picture only
    const sd = context.extensionSettings.sd;
    const saved = settings.styleQuality && sd ? { prompt_prefix: sd.prompt_prefix, negative_prompt: sd.negative_prompt } : null;
    if (saved) {
        sd.prompt_prefix = '';
        sd.negative_prompt = '';
    }
    try {
        const result = await command.callback(args, prompt);
        return typeof result === 'string' ? result : '';
    } finally {
        if (saved) {
            Object.assign(sd, saved);
        }
    }
}

/**
 * Makes one picture for a marker. The picture is saved to the character's gallery.
 * @param {import('./lib.js').Marker} marker
 * @param {any} message
 * @param {{ promptOverride?: string, onStage?: (stage: string) => void }} [options]
 * @returns {Promise<Picture | null>} The picture, or null if none was made
 */
async function requestPicture(marker, message, options = {}) {
    const context = getContext();
    const settings = getSettings();
    const onStage = options.onStage ?? (() => {});
    const useKyrune = settings.source === 'kyrune';
    const command = context.SlashCommandParser.commands.imagine ?? context.SlashCommandParser.commands.sd;
    if (useKyrune && !settings.kyruneKey.trim()) {
        toastr.error('Paste your Kyrune key in Phone Photos settings first.', TOAST_TITLE);
        return null;
    }
    if (!useKyrune && !command) {
        toastr.error('Turn on the Image Generation extension, or choose Kyrune as the picture source.', TOAST_TITLE);
        return null;
    }

    const character = findCharacter(message)?.character;
    // A POV on one of your messages goes to the character's gallery too
    const characterName = message.is_user ? character?.name || context.name2 : message.name || context.name2;
    const { prompt, negative: written, style, outfits, intent, place, propped, sideView, bigCock, camera, writerTrouble, keepLoras, young, bodyOf } = await preparePicture(marker, message, { ...options, onStage });
    // (upright or not by how the camera was held in the end, not by the description's words)
    const orientation = settings.autoOrientation ? (propped || sideView ? 'landscape' : chooseOrientation(asFrame(marker), /** @type {any} */ (camera ?? ''))) : '';
    const size = orientation ? getDimensions(orientation, settings.size) : null;
    const model = await pickModel(character);
    if (useKyrune) {
        // The model's name and LoRAs (the list puts in those with a built-in use, such as Female POV)
        await Promise.all([loadKyruneModels().catch(() => null), loadKyruneLoras().catch(() => null)]);
    }
    // An anime model's picture stays drawn, not 2.5D, unless the prompt, style tags or model ask for that look
    const realism = STYLE_PRESETS[style]?.format === 'natural' ? []
        : getRealismGuards({ prompt, negative: written, styleTags: settings.styleTags, model: useKyrune ? getModelInfo(model)?.text ?? '' : model });
    let negative = [written, ...realism].filter(Boolean).join(', ');
    console.debug(LOG_PREFIX, { source: settings.source, prompt, negative, style, model: model || '(default)', size: size ? `${size.width}x${size.height} ${orientation}` : '(Image Generation\'s)' });

    let url = '';
    let sent = prompt;
    /** @type {{ id: string, strength: number }[]} */
    let loras = [];
    if (useKyrune) {
        const sd = context.extensionSettings.sd;
        const { width, height } = size ?? { width: Number(sd?.width) || settings.size.short, height: Number(sd?.height) || settings.size.long };
        // The LoRAs for this model and what the prompt shows, with their trigger words
        // The card's own LoRAs too, such as the one that draws its character
        const own = cardLoras(character, kyruneLorasKey === settings.kyruneKey.trim() ? kyruneLoras ?? [] : []);
        if (keepLoras) {
            loras = keepLoras;
        } else if (settings.loras.length || own.length) {
            let avoid;
            ({ prompt: sent, loras, negative: avoid } = chooseLoras(prompt, [...settings.loras.filter(lora => !own.some(item => item.id === lora.id)), ...own], {
                architecture: getModelArchitecture(model), max: kyruneMaxLoras || KYRUNE_MAX_LORAS,
                // One the key doesn't have (another account's) is left out, not sent
                available: kyruneLoras && kyruneLorasKey === settings.kyruneKey.trim() ? kyruneLoras.map(lora => lora.id) : null,
                // A phone set down takes the room in when the words ask for it (the Camera Distance Slider); lying flat on the floor or the bed, from low down.
                // And the moments the scene LoRAs are for, read from the description
                context: [...(propped ? phoneSetDown(marker.description) : []), ...sceneForLoras(prompt, marker.description), ...(bigCock ? ['his cock made bigger'] : [])],
            }));
            // What a chosen LoRA needs kept out of the picture
            const have = new Set(negative.split(',').map(tag => tag.trim().toLowerCase()));
            negative = [negative, ...(avoid ?? []).filter(tag => !have.has(tag.toLowerCase()))].filter(Boolean).join(', ');
            if (loras.length) {
                console.debug(LOG_PREFIX, 'LoRAs', loras);
            }
        }
        // The LoRAs' trigger words win over the negative: its guards were made before the LoRAs were chosen
        negative = withoutAskedFor(negative, sent);
        url = await makeWithKyrune({ prompt: sent, negative, model, width, height, loras, characterName, onStage,
            upscale: settings.upscale === 'all' || (settings.upscale === 'propped' && !!propped) });
    } else {
        onStage('Drawing the picture…');
        url = await makeWithImageGeneration({ command, prompt, negative, model, size });
    }
    return url ? { url, prompt: sent, negative, style, model, ...(loras.length ? { loras } : {}), ...(outfits ? { outfits } : {}), ...(intent ? { intent } : {}), ...(place ? { place } : {}), ...(propped ? { propped: true } : {}), ...(sideView ? { sideView: true } : {}), ...(camera ? { camera } : {}), ...(writerTrouble ? { writerTrouble } : {}), ...(young?.length ? { young } : {}), ...(typeof bodyOf === 'string' ? { bodyOf } : {}) } : null;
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
 * The open chat's own characters: the open card, or a group's members.
 * @returns {any[]}
 */
function getChatCharacters() {
    const { characters, characterId, groupId, groups } = getContext();
    if (groupId) {
        const group = groups?.find(x => x.id === groupId);
        return (group?.members ?? []).map(avatar => characters.find(x => x.avatar === avatar)).filter(Boolean);
    }
    return characterId !== undefined && characters[characterId] ? [characters[characterId]] : [];
}

// ---------------------------------------------------------------------------------------------------------
// Per-character settings

/**
 * How often the character sends photos on their own, saved on their card under data.extensions.phone_photos.
 * Characters added by hand under Characters send them when it fits ("sometimes") until their card says otherwise;
 * ones added on their own, from a picture, don't start to.
 * @param {any} character
 * @returns {string}
 */
function getCardFrequency(character) {
    const frequency = character?.data?.extensions?.[MODULE]?.frequency;
    if (FREQUENCIES.includes(frequency)) {
        return frequency;
    }
    const entry = character?.avatar ? getSettings().basePrompts[character.avatar] : null;
    return entry && !entry.auto ? 'sometimes' : 'off';
}

/** A reminder setting chosen in the panel but not yet saved, tied to the character it was chosen for */
let unsavedFrequency = null;

async function saveFrequencyNow() {
    const pendingChange = unsavedFrequency;
    unsavedFrequency = null;
    if (!pendingChange) {
        return;
    }
    const { characters, writeExtensionField } = getContext();
    const character = characters[pendingChange.index];
    // The character list can change order; only write if it is still the same character
    if (!character || character.avatar !== pendingChange.avatar) {
        console.warn(LOG_PREFIX, 'Character changed before their setting was saved', pendingChange.avatar);
        return;
    }
    const existing = character.data?.extensions?.[MODULE] ?? {};
    await writeExtensionField(pendingChange.index, MODULE, { ...existing, frequency: pendingChange.frequency });
}

function onFrequencyChange() {
    const { characterId, characters } = getContext();
    const character = characters[characterId];
    if (!character) {
        return;
    }
    const value = String($('#pp_frequency').val());
    unsavedFrequency = { index: Number(characterId), avatar: character.avatar, frequency: FREQUENCIES.includes(value) ? value : 'off' };
    saveFrequencyNow().catch(error => console.error(LOG_PREFIX, error));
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

/** How many cards a search lists */
const CARD_RESULTS = 20;

/**
 * @param {string} avatar
 * @returns {string}
 */
function getAvatarThumbnail(avatar) {
    const context = getContext();
    return typeof context.getThumbnailUrl === 'function'
        ? context.getThumbnailUrl('avatar', avatar)
        : `/thumbnail?type=avatar&file=${encodeURIComponent(avatar)}`;
}

/**
 * A card's picture and name, for the Characters lists; yours is your persona's picture, and a side
 * character, who has none, gets an icon.
 * @param {string} avatar A card's avatar, or a persona: or cast: key
 * @param {string} name
 */
function cardLabel(avatar, name) {
    const kind = subjectKind(avatar);
    const personaAvatar = kind === 'persona' ? findPersonaAvatar(name) : '';
    const thumbnail = getContext().getThumbnailUrl;
    const picture = kind === 'cast' || (kind === 'persona' && !personaAvatar)
        ? $('<i class="fa-solid fa-user pp_card_avatar pp_card_icon"></i>')
        : $('<img class="pp_card_avatar" alt="">').attr('src', kind === 'persona'
            ? (typeof thumbnail === 'function' ? thumbnail('persona', personaAvatar) : `/thumbnail?type=persona&file=${encodeURIComponent(personaAvatar)}`)
            : getAvatarThumbnail(avatar));
    return [picture, $('<span class="pp_card_name">').text(name)];
}

/** Lists the cards whose name matches the search box, to add under Characters. */
function renderCardResults() {
    const box = $('#pp_card_results').empty();
    const query = String($('#pp_card_search').val() ?? '').trim().toLowerCase();
    if (!query) {
        return;
    }
    const settings = getSettings();
    const found = getContext().characters
        .filter(character => character?.avatar && !settings.basePrompts[character.avatar] && String(character.name ?? '').toLowerCase().includes(query))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (!found.length) {
        box.append($('<small>').text('No card by that name that isn\'t added already.'));
        return;
    }
    for (const character of found.slice(0, CARD_RESULTS)) {
        const add = () => addCard(character.avatar);
        box.append($('<div class="pp_card_row pp_card_result" tabindex="0">')
            .attr('title', `Add ${character.name}`)
            .append(...cardLabel(character.avatar, character.name), $('<i class="fa-solid fa-plus"></i>'))
            .on('click', add)
            .on('keydown', (event) => {
                if (event.key === 'Enter') {
                    add();
                }
            }));
    }
    if (found.length > CARD_RESULTS) {
        box.append($('<small>').text(`And ${found.length - CARD_RESULTS} more: type more of the name.`));
    }
}

/**
 * Adds a card under Characters and writes its base prompt for its model type.
 * @param {string} avatar
 */
function addCard(avatar) {
    const settings = getSettings();
    const character = getContext().characters.find(x => x.avatar === avatar);
    if (!character || settings.basePrompts[avatar]) {
        return;
    }
    settings.basePrompts[avatar] = { name: character.name, prompts: {} };
    delete settings.removedCards[avatar];
    getContext().saveSettingsDebounced();
    $('#pp_card_search').val('');
    renderCardResults();
    renderCards();
    // Added characters send photos on their own, unless their card says otherwise
    onCardsChanged();
    writeBasePrompt(cardSubject(character), getCardStyle(avatar))
        .catch(error => toastr.error(`${character.name}'s base prompt wasn't written: ${error?.cause?.message || error?.message || error}`, TOAST_TITLE));
}

/** An added or removed card changes whether it sends photos on its own: show that, and use it for the next reply */
function onCardsChanged() {
    updateNudge();
    updateCharacterBlock().catch(error => console.error(LOG_PREFIX, error));
}

/** Shows the added cards, each with its base prompt for its model type. */
function renderCards() {
    const box = $('#pp_cards');
    if (!box.length) {
        return;
    }
    box.empty();
    const settings = getSettings();
    const { characters } = getContext();
    const entries = Object.entries(settings.basePrompts).sort(([, a], [, b]) => String(a?.name).localeCompare(String(b?.name)));
    for (const [avatar, entry] of entries) {
        const kind = subjectKind(avatar);
        const owner = kind === 'cast' ? characters.find(x => x.avatar === entry.owner) : null;
        const character = kind ? null : characters.find(x => x.avatar === avatar);
        const there = kind === 'persona' || !!(owner ?? character);
        // A side character's pictures are their card's; yours follow the card you're with, else the default
        const style = getCardStyle(kind === 'cast' ? String(entry.owner ?? '') : avatar);
        const writing = writingBase.has(`${avatar}|${style}`);
        const prompt = entry.prompts?.[style];
        const placeholder = writing ? 'Writing the base prompt…'
            : !there ? 'Their card isn\'t in your library anymore.'
                : prompt === '' && kind === 'cast' ? 'Their lorebook entry isn\'t one person (a place?), so pictures go without a base prompt. Type one to use one anyway.'
                    : prompt === '' ? 'This card has no single character (a scenario?), so its pictures use the card as before. Type a base prompt to use one anyway.'
                        : kind === 'persona' ? 'Not written for this model type yet: it will be with your next picture, from your persona\'s description, or press Write again.'
                            : 'Not written for this model type yet: it will be with their next picture, or press Write again.';
        const textarea = $('<textarea class="text_pole textarea_compact pp_card_prompt" rows="3"></textarea>')
            .val(writing ? '' : prompt ?? '')
            .attr('placeholder', placeholder)
            .prop('disabled', writing)
            .on('input', function () {
                entry.prompts ??= {};
                entry.prompts[style] = String($(this).val() ?? '');
                // (typed by hand: the card's fringe never goes into it, see withCarriedFringe)
                entry.typed = { ...entry.typed, [style]: true };
                getContext().saveSettingsDebounced();
            });
        // Natural-language prompts describe a person in sentences: no separate list of what shows undressed
        const undressed = STYLE_PRESETS[style].format === 'natural' ? [] : [
            $('<small class="pp_card_label"></small>').text('Undressed: added only when a picture shows that part'),
            $('<textarea class="text_pole textarea_compact pp_card_undressed" rows="2"></textarea>')
                .val(writing ? '' : entry.undressed?.[style] ?? '')
                .attr('placeholder', 'Genitals, pubic hair, nipples, and piercings or tattoos there. Empty: the picture decides.')
                .prop('disabled', writing)
                .on('input', function () {
                    entry.undressed ??= {};
                    entry.undressed[style] = String($(this).val() ?? '');
                    getContext().saveSettingsDebounced();
                }),
        ];
        const outfit = renderOutfit(avatar);
        const name = character?.name ?? entry.name ?? avatar;
        const again = $('<div class="menu_button"></div>').text(writing ? 'Writing…' : 'Write again')
            .attr('title', kind === 'persona' ? 'Write the base prompt again from your persona\'s description'
                : kind === 'cast' ? 'Write the base prompt again from the tags their card carries, or their lorebook entry'
                    : 'Write the base prompt again from the card (the tags it carries, if any)')
            .toggleClass('disabled', writing || !there)
            .on('click', () => {
                if (writing || !there) {
                    return;
                }
                findSubject(avatar, entry)
                    .then(subject => (subject ? writeBasePrompt(subject, style) : ''))
                    .then((written) => {
                        if (!written && kind) {
                            toastr.info(`Nothing describes ${name} to write it from.`, TOAST_TITLE);
                        }
                    })
                    .catch(error => toastr.error(`${name}'s base prompt wasn't written: ${error?.cause?.message || error?.message || error}`, TOAST_TITLE));
            });
        const remove = $('<div class="menu_button"></div>').text('Remove')
            .attr('title', kind ? 'Stop using a base prompt for them; they aren\'t added again on their own'
                : 'Stop using a base prompt for this character; they aren\'t added again on their own, only from the search')
            .on('click', () => {
                delete settings.basePrompts[avatar];
                settings.removedCards[avatar] = true;
                getContext().saveSettingsDebounced();
                renderCards();
                renderCardResults();
                onCardsChanged();
            });
        box.append($('<div class="pp_card"></div>').append(
            $('<div class="pp_card_row"></div>').append(...cardLabel(avatar, name),
                $('<small class="pp_card_type"></small>')
                    .text(kind === 'persona' ? `${STYLE_PRESETS[style].label} · you`
                        : kind === 'cast' ? `${STYLE_PRESETS[style].label} · ${owner?.name ?? 'a card'}'s lorebook`
                            : entry.auto ? `${STYLE_PRESETS[style].label} · added from a picture` : STYLE_PRESETS[style].label)
                    .attr('title', kind === 'persona' ? 'You, as your persona: added on its own when a picture first showed you'
                        : kind === 'cast' ? `A side character of ${owner?.name ?? 'a card'}: added on its own when a picture first named them`
                            : entry.auto ? 'Added on its own when they were first in a picture of their chat' : '')),
            textarea,
            ...undressed,
            ...outfit,
            $('<div class="pp_buttons"></div>').append(again, remove),
        ));
    }
}

/**
 * An added character's outfit in the open chat: from their latest picture, or set here before the first.
 * Editing it changes what their next picture starts from; emptying it lets the scene decide afresh.
 * @param {string} avatar
 */
function renderOutfit(avatar) {
    const context = getContext();
    if (!context.chat?.length && !context.getCurrentChatId?.()) {
        return [];
    }
    const latest = findLatestOutfit(context.chat ?? [], (context.chat?.length ?? 0) - 1, avatar, { start: getStartOutfit(avatar) });
    const label = latest && latest.messageId >= 0 ? `Outfit and hair in this chat (from their picture in message ${latest.messageId})` : 'Outfit and hair in this chat';
    const area = $('<textarea class="text_pole textarea_compact pp_card_outfit" rows="2"></textarea>')
        .val(latest?.outfit ?? '')
        .attr('placeholder', 'Nothing yet: written with their next picture in this chat, from the scene. Type one (clothes, then how the hair is worn) to start them in it.')
        .on('change', function () {
            saveOutfit(avatar, String($(this).val() ?? '').trim()).catch(error => console.error(LOG_PREFIX, error));
        });
    return [$('<small class="pp_card_label"></small>').text(label), area];
}

/**
 * Saves an outfit typed under Characters: on their latest picture in the open chat, or for the chat when
 * they have none yet.
 * @param {string} avatar
 * @param {string} outfit
 */
async function saveOutfit(avatar, outfit) {
    const context = getContext();
    const found = findLatestOutfit(context.chat, context.chat.length - 1, avatar);
    if (!found) {
        context.chatMetadata.phone_photos_outfits ??= {};
        context.chatMetadata.phone_photos_outfits[avatar] = outfit;
        await context.saveMetadata();
        return;
    }
    const message = context.chat[found.messageId];
    // The picture is saved on the message and on its swipe; after a reload those are separate copies
    const copies = [message.extra?.phone_photos?.[found.key], message.swipe_info?.[message.swipe_id ?? 0]?.extra?.phone_photos?.[found.key]];
    for (const photo of new Set(copies.filter(Boolean))) {
        photo.outfits ??= {};
        photo.outfits[avatar] = outfit;
    }
    await context.saveChat();
}

/**
 * Lists zTracker's switched-on modules as checkboxes: which of their notes the prompt writer gets.
 */
function renderTrackerModules() {
    const settings = getSettings();
    const box = $('#pp_tracker_modules').empty();
    const modules = getTrackerModules(getContext().extensionSettings.zTracker);
    if (!settings.useTracker || !modules?.length) {
        box.hide();
        return;
    }
    box.append($('<small>').text('Notes for pictures, from these zTracker modules:'));
    for (const module of modules) {
        const input = $('<input type="checkbox">')
            .prop('checked', usesTrackerModule(module, settings.trackerModules))
            .on('input', function () {
                settings.trackerModules[module.id] = !!$(this).prop('checked');
                getContext().saveSettingsDebounced();
            });
        const label = module.auto ? module.name : `${module.name} (run by hand: its latest notes count from any message)`;
        box.append($('<label class="checkbox_label">').append(input, $('<span>').text(label)));
    }
    box.show();
}

/** Shows the sheets' settings when they're on, zTracker's otherwise, and warns while both trackers are on. */
function updateTrackerBlock() {
    const on = isSheetTrackerOn();
    const both = on && isTrackerOn();
    $('#pp_tracker_block').toggle(on);
    $('#pp_ztracker_block').toggle(!on);
    $('#pp_tracker_warning_text').text(both ? 'zTracker is still on, so both write after every reply: twice the cost, and Kyrune busy.' : '');
    $('#pp_tracker_warning').toggle(both);
}

/**
 * Fills the sheet list and the fields of the chosen sheet; every change is saved as it's made.
 * @param {string} [selectId] Sheet to show; else the one shown, or the first
 */
function renderSheetFields(selectId) {
    const settings = getSettings();
    const save = () => getContext().saveSettingsDebounced();
    const select = $('#pp_sheet_select');
    const current = selectId ?? String(select.val() ?? '');
    select.empty();
    for (const sheet of settings.sheets) {
        select.append($('<option>').val(sheet.id).text(`${sheet.name} (${sheet.keep === 'chat' ? 'whole chat' : 'each reply'})`));
    }
    const sheet = getSheet(current) ?? settings.sheets[0];
    const box = $('#pp_sheet_fields').empty();
    $('#pp_sheet_delete').toggle(!!sheet);
    $('#pp_sheet_looks').toggle(!settings.sheets.some(item => item.role === 'looks'));
    if (!sheet) {
        box.append($('<small class="pp_help">').text('No sheets yet: add one, or import zTracker\'s modules.'));
        return;
    }
    select.val(sheet.id);

    /**
     * @param {string} label
     * @param {JQuery} input
     * @param {string} [help]
     */
    /** Where the next setting goes: the sheet's box, then More */
    let target = box;
    const field = (label, input, help) => {
        const id = `pp_sheet_${Math.random().toString(36).slice(2, 8)}`;
        input.attr('id', id);
        target.append($(`<label for="${id}">`).append($('<small>').text(label)), input);
        if (help) {
            target.append($('<small class="pp_help">').text(help));
        }
        return input;
    };
    const text = (label, key, help) => field(label, $('<input type="text" class="text_pole">').val(sheet[key]), help)
        .on('input', function () {
            sheet[key] = String($(this).val() ?? '');
            save();
            if (key === 'name') {
                select.find(`option[value="${CSS.escape(sheet.id)}"]`).text(`${sheet.name} (${sheet.keep === 'chat' ? 'whole chat' : 'each reply'})`);
            }
        });
    const area = (label, key, rows, help) => field(label, $(`<textarea class="text_pole textarea_compact" rows="${rows}">`).val(sheet[key]), help)
        .on('input', function () {
            sheet[key] = String($(this).val() ?? '');
            save();
        });
    const choice = (label, key, options) => {
        const input = $('<select class="text_pole">');
        for (const [value, name] of Object.entries(options)) {
            input.append($('<option>').val(value).text(name));
        }
        return field(label, input.val(sheet[key])).on('change', function () {
            sheet[key] = String($(this).val());
            save();
            renderSheetFields(sheet.id);
        });
    };
    const check = (label, key) => {
        const input = $('<input type="checkbox">').prop('checked', !!sheet[key]).on('input', function () {
            sheet[key] = !!$(this).prop('checked');
            save();
        });
        target.append($('<label class="checkbox_label">').append(input, $('<span>').text(label)));
        return input;
    };
    const number = (label, key, min, max) => field(label, $(`<input type="number" class="text_pole" min="${min}" max="${max}" step="1">`).val(sheet[key]))
        .on('input', function () {
            const value = Number($(this).val());
            if (Number.isFinite(value) && value >= min && value <= max) {
                sheet[key] = Math.round(value);
                save();
            }
        });

    text('Name', 'name').on('change', renderAllSheets);
    choice('Written', 'runs', { reply: 'After every reply from the character', ask: 'When I ask (from the 👁 in the bar, or ↻ on it in a message)' });
    choice('Kept', 'keep', { message: 'With each reply: how things are at that message', chat: 'For the whole chat, until written again' });
    check('Shown in its message', 'show').on('input', renderAllSheets);
    check('The chat model reads it', 'chatModel');
    check('Pictures use it', 'pictures');

    // The fields: what the model writes in it
    box.append($('<div class="pp_sheet_section">').text('Fields: what the model writes in it'));
    if (sheet.template.trim()) {
        box.append($('<small class="pp_help">').text('In messages it\'s shown in zTracker\'s layout (under More), which shows only the fields written into it. Empty the layout to show every field.'));
    }
    const fieldsBox = $('<div class="pp-fields">');
    box.append(fieldsBox);
    let fields = fieldsFromSchema(sheet.schema);
    const schemaText = $('<textarea class="text_pole textarea_compact" rows="10">').val(JSON.stringify(sheet.schema, null, 1));
    const commitFields = () => {
        sheet.schema = schemaFromFields(fields, sheet.schema);
        settleFields(fields, sheet.schema);
        save();
        if (!schemaText.is(':focus')) {
            schemaText.val(JSON.stringify(sheet.schema, null, 1));
        }
    };
    /** @returns {import('./sheets.js').SheetField} */
    const newField = (items, key = '') => {
        let name = key;
        for (let n = 1; !name || items.some(item => item.key === name); n++) {
            name = `${key || 'field'}${n}`;
        }
        return { key: name, kind: 'text', description: '', children: [], node: {}, oldKey: '' };
    };
    /**
     * @param {import('./sheets.js').SheetField[]} items
     * @returns {JQuery}
     */
    const fieldList = (items) => {
        const list = $('<div class="pp-fields-list">');
        items.forEach((item, index) => list.append(fieldRow(items, item, index)));
        list.append($('<div class="menu_button pp-fields-add" tabindex="0">').html('<i class="fa-solid fa-plus"></i> Add a field').on('click', () => {
            const added = newField(items);
            items.push(added);
            commitFields();
            drawFields();
            fieldsBox.find('.pp-fields-key').filter((_, input) => $(input).data('field') === added).trigger('focus').trigger('select');
        }));
        return list;
    };
    /**
     * @param {import('./sheets.js').SheetField[]} items
     * @param {import('./sheets.js').SheetField} item
     * @param {number} index
     * @returns {JQuery}
     */
    const fieldRow = (items, item, index) => {
        const row = $('<div class="pp-fields-row">');
        const key = $('<input type="text" class="text_pole pp-fields-key" placeholder="Name" title="Its name in the record (no spaces)">')
            .val(item.key)
            .data('field', item)
            .on('change', function () {
                item.key = String($(this).val() ?? '').trim().replace(/\s+/g, '_');
                $(this).val(item.key);
                commitFields();
            });
        const kind = $('<select class="text_pole pp-fields-kind" title="What kind of field it is">');
        for (const [value, label] of Object.entries(FIELD_KINDS)) {
            kind.append($('<option>').val(value).text(label));
        }
        kind.val(item.kind).on('change', function () {
            item.kind = /** @type {any} */ (String($(this).val()));
            if (item.kind === 'group' || item.kind === 'entries') {
                if (!item.children.length) {
                    item.children.push(newField(item.children, item.kind === 'entries' ? 'name' : ''));
                }
            } else {
                item.children = [];
            }
            commitFields();
            drawFields();
        });
        const tool = (icon, title, action, disabled = false) => $(`<i class="fa-solid ${icon} pp-fields-tool" tabindex="0"></i>`)
            .attr('title', title)
            .toggleClass('disabled', disabled)
            .on('click', () => {
                if (!disabled) {
                    action();
                }
            });
        const move = (to) => {
            items.splice(to, 0, items.splice(index, 1)[0]);
            commitFields();
            drawFields();
        };
        const remove = async () => {
            if (item.children.length) {
                const sure = await getContext().callGenericPopup(`Remove "${escapeHtml(item.key)}" and the ${item.children.length} fields in it?`, getContext().POPUP_TYPE.CONFIRM);
                if (!sure) {
                    return;
                }
            }
            items.splice(items.indexOf(item), 1);
            commitFields();
            drawFields();
        };
        const description = $('<input type="text" class="text_pole pp-fields-description" placeholder="What the model writes here (it reads this)">')
            .val(item.description)
            .on('input', function () {
                item.description = String($(this).val() ?? '');
                commitFields();
            });
        row.append(
            $('<div class="pp-fields-line">').append(
                key,
                kind,
                tool('fa-arrow-up', 'Move up', () => move(index - 1), index === 0),
                tool('fa-arrow-down', 'Move down', () => move(index + 1), index === items.length - 1),
                tool('fa-trash-can', 'Remove this field', () => remove().catch(error => console.error(LOG_PREFIX, error))),
            ),
            description,
        );
        if (item.kind === 'group' || item.kind === 'entries') {
            row.append($('<div class="pp-fields-children">')
                .append($('<small>').text(item.kind === 'entries' ? 'Each entry has:' : 'In it:'), fieldList(item.children)));
        }
        return row;
    };
    const drawFields = () => {
        fieldsBox.empty().append(fieldList(fields));
    };
    fieldsBox.on('keydown', '[tabindex]', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            $(this).trigger('click');
        }
    });
    drawFields();

    // The rest, folded away
    const more = $('<details class="pp_sheet_more"><summary>More: header, what it reads, prompts, layout, JSON</summary></details>');
    box.append(more);
    target = more;
    text('Header: what the chat model and other sheets see above it', 'header');
    number('Messages it reads (the latest ones)', 'messages', 1, 100);
    number('Longest answer (tokens; reasoning models need room to think)', 'maxTokens', 500, 64000);

    const others = settings.sheets.filter(item => item !== sheet);
    if (others.length) {
        more.append($('<small>').text('Sheets it reads:'));
        for (const other of others) {
            const input = $('<input type="checkbox">').prop('checked', sheet.reads.includes(other.id)).on('input', function () {
                sheet.reads = $(this).prop('checked') ? [...new Set([...sheet.reads, other.id])] : sheet.reads.filter(id => id !== other.id);
                save();
            });
            more.append($('<label class="checkbox_label">').append(input, $('<span>').text(other.name)));
        }
    }

    const loreText = sheet.lore.map(row => `${row.book}: ${row.uids.join(', ')}`).join('\n');
    field('Lorebook entries it reads each time, one book a line: "Book name: 0, 3, 4" (entry uids)', $('<textarea class="text_pole textarea_compact" rows="2">').val(loreText))
        .on('input', function () {
            sheet.lore = String($(this).val() ?? '').split('\n').map((line) => {
                const at = line.lastIndexOf(':');
                const book = (at > 0 ? line.slice(0, at) : line).trim();
                // ("Book: 3, 4" split into '', 3, 4, and '' made a uid 0)
                const uids = at > 0 ? line.slice(at + 1).split(/[\s,]+/).filter(Boolean).map(Number).filter(value => Number.isInteger(value)) : [];
                return { book, uids };
            }).filter(row => row.book);
            save();
        });
    area('Dice and switches (macros like {{random::a::b}} and {{roll:1d20}} come out new each time)', 'dice', 3);
    area('System prompt (empty: Phone Photos\' own)', 'systemPrompt', 4);
    area('Instructions ({{schema}} and {{example_response}} are filled in)', 'instructions', 8);
    area('Layout in messages (HTML: {{data.place}} for a field, {{join data.present ", "}}, {{#each data.characters as |c|}}…{{/each}}; empty: every field, laid out on its own)', 'template', 6)
        .on('change', renderAllSheets);
    const schemaError = $('<small class="pp_help pp_warning">').hide();
    const kinksFixed = $('<small class="pp_help">').text('The question about a hand on her throat was taken out of what you pasted (your rule).').hide();
    field('Fields as JSON (a JSON schema; the same as the fields above)', schemaText)
        .on('input', function (event) {
            try {
                let schema = JSON.parse(String($(this).val() ?? ''));
                if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
                    throw new Error('it has to be a JSON object');
                }
                // A schema pasted or dropped in is a sheet's definition coming in (an old copy of the Kinks sheet): fixed as
                // an import is. Typed by hand it stays, as a field reworded by hand does
                if (/^insertFrom(?:Paste|Drop)/.test(String(event?.originalEvent?.inputType ?? ''))) {
                    const fixed = fixKinksSheet({ ...sheet, schema });
                    if (fixed.changed) {
                        schema = fixed.sheet.schema;
                        $(this).val(JSON.stringify(schema, null, 1));
                        kinksFixed.show();
                    }
                }
                sheet.schema = schema;
                fields = fieldsFromSchema(schema);
                drawFields();
                schemaError.hide();
                save();
            } catch (error) {
                schemaError.text(`Not saved: ${error.message}`).show();
            }
        });
    more.append(schemaError, kinksFixed, $('<small class="pp_help">').text(`Id: ${sheet.id}${sheet.importFrom ? `; zTracker's ${sheet.importFrom} notes count as its own until it writes them` : ''}`));
}

/**
 * Refreshes the model dropdowns: Kyrune's list, or Image Generation's, which is followed once it exists
 * (it reloads when its source or key changes).
 */
function refreshModelLists() {
    if (getSettings().source === 'kyrune') {
        loadKyruneLists().finally(updateModelSelects);
        updateModelSelects();
        return;
    }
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
    const defaultLabel = settings.source === 'kyrune' ? 'Kyrune\'s default' : 'Same as Image Generation';
    fillModelSelect($('#pp_model'), defaultLabel, settings.model);
    // The model list loaded: the presets by model name can show now
    $('#pp_model').trigger('pp:models');

    const character = groupId ? null : characters[characterId];
    if (character) {
        fillModelSelect($('#pp_character_model'), 'Same as above', settings.characterModels[character.avatar] || '');
    }
    renderLoraBlock();
}

/**
 * Loads Kyrune's models and LoRAs for the saved key.
 * @param {boolean} [force] Load them again
 * @returns {Promise<void>}
 */
async function loadKyruneLists(force = false) {
    await Promise.all([loadKyruneModels(force).catch(() => null), loadKyruneLoras(force).catch(() => null)]);
}

/**
 * Fills the LoRA picker with Kyrune's LoRAs for the architecture of the model chosen above (yours first, then by
 * category), and lists the ones added, each with its strength, the tags that bring it in and its trigger words.
 */
function renderLoraBlock() {
    const settings = getSettings();
    const architecture = getModelArchitecture(settings.model);
    $('#pp_lora_arch').text(architecture ? `for ${architecture} models, like the one chosen below` : kyruneModels ? '' : '(they show once your key works)');
    const added = new Set(settings.loras.map(lora => lora.id));
    const offered = (kyruneLoras ?? []).filter(lora => !added.has(lora.id) && (!architecture || lora.architecture === architecture))
        .sort((a, b) => Number(b.owned) - Number(a.owned) || a.name.localeCompare(b.name));
    const pick = $('#pp_lora_pick').empty()
        .append($('<option>').val('').text(!kyruneLoras ? 'No LoRA list yet' : offered.length ? `Add a LoRA (${offered.length} to choose from)…` : 'No more LoRAs for this model'));
    /** @type {Map<string, JQuery>} */
    const groups = new Map();
    for (const lora of offered) {
        const group = lora.owned ? 'Yours' : lora.category || 'Other';
        if (!groups.has(group)) {
            groups.set(group, $('<optgroup>').attr('label', group));
        }
        groups.get(group)?.append($('<option>').val(lora.id).text(lora.name));
    }
    for (const group of [...groups.keys()].sort((a, b) => Number(b === 'Yours') - Number(a === 'Yours') || a.localeCompare(b))) {
        pick.append(groups.get(group) ?? []);
    }

    const list = $('#pp_lora_list').empty();
    settings.loras.forEach((lora, index) => {
        const fits = !architecture || !lora.architecture || lora.architecture === architecture;
        const field = (label, input) => $('<label class="pp_lora_field">').append($('<small>').text(label), input);
        list.append($('<div class="pp_lora_row">').attr('data-index', index).append(
            $('<div class="pp_lora_head">').append(
                $('<span class="pp_lora_name">').text(lora.name || lora.id),
                $('<small class="pp_lora_meta">').text([lora.architecture, lora.category].filter(Boolean).join(' · ') + (fits ? '' : ' · not for the model above')),
                $('<div class="pp_lora_remove menu_button fa-solid fa-xmark" title="Remove this LoRA">'),
            ),
            $('<div class="pp_lora_fields">').append(
                field('Strength', $('<input type="number" class="text_pole pp_lora_strength" step="0.05" min="-2" max="2">').val(loraStrength(lora.strength))),
                field('Use when the prompt has', $('<input type="text" class="text_pole pp_lora_when" placeholder="every picture; tags = strength sets its strength for those tags">').val(lora.when ?? '')),
                field('Add to the prompt', $('<input type="text" class="text_pole pp_lora_add" placeholder="its trigger words, if any; tags = triggers adds them only with those tags">').val(lora.add ?? '')),
            ),
        ));
    });
}

/** Shows the open character's settings, or hides that part in group chats and with no character. */
async function updateCharacterBlock() {
    // Save what was chosen for the previous character before showing the next one
    await saveFrequencyNow();

    const { characters, characterId, groupId } = getContext();
    const character = groupId ? null : characters[characterId];
    $('#pp_character_block').toggle(!!character);
    if (!character) {
        return;
    }

    $('#pp_character_title').text(`${character.name}'s pictures`);
    $('#pp_frequency').val(getCardFrequency(character));
    $('#pp_character_style').val(getSettings().characterStyles[character.avatar] || '');
    updateModelSelects();
}

// ---------------------------------------------------------------------------------------------------------
// Photo reminders and the camera button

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
    const text = skip ? '' : buildNudge(getCardFrequency(character), {
        characterName: character.name,
        userName: context.name1,
        recentPhoto: hasRecentPhoto(context.chat, NUDGE_LOOKBACK),
        narrator: isNarrator(character),
    });
    context.setExtensionPrompt(NUDGE_KEY, text, PROMPT_IN_CHAT, NUDGE_DEPTH, false, ROLE_SYSTEM);
}

/** Messages a photo is being added to right now */
const sendingPhoto = new Set();

/** Messages being checked for a photo they only tell of */
const catching = new Set();

/**
 * A character's message that tells of sending a photo but has no marker for it gets one: the prompt model
 * writes it from what the message says the photo shows, and it goes where the photo is sent. Its picture is
 * then made like any other: on tap, or automatically when that's on.
 * @param {number} messageId
 * @param {{ asked?: boolean }} [options] asked: the user asked for a photo (camera button), so it doesn't
 *   matter whether the character sends photos on their own
 * @returns {Promise<string | null>} the added photo's key; null when none was added
 */
async function catchSentPhoto(messageId, { asked = false } = {}) {
    const settings = getSettings();
    const context = getContext();
    const message = context.chat[messageId];
    if (!message || message.is_user || message.is_system || catching.has(messageId)) {
        return null;
    }
    const text = String(message.mes ?? '');
    // A story's narrator sends no photos (the people in its story have no phones to send them with)
    if (!mentionsSentPhoto(text) || isNarrator(findCharacter(message)?.character)) {
        return null;
    }
    if (!asked && (!settings.enabled || !settings.catchPhotos || getCardFrequency(findCharacter(message)?.character) === 'off')) {
        return null;
    }
    const chatId = context.getCurrentChatId();
    const characterName = message.name || context.name2;
    catching.add(messageId);
    let reply = '';
    try {
        const earlier = context.chat.slice(Math.max(0, messageId - 2), messageId)
            .filter(entry => entry && !entry.is_system)
            .map(entry => `${entry.name}: ${clip(entry.mes, LIMITS.message)}`)
            .join('\n\n');
        const request = buildSentPhotoRequest({
            characterName,
            userName: context.name1,
            text: clip(text, LIMITS.sentPhotoMessage),
            tracker: formatSceneTracker(findSceneTracker(messageId)),
            earlier,
        });
        reply = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.description);
    } catch (error) {
        console.warn(LOG_PREFIX, 'Looking for a photo the message tells of failed', error);
        return null;
    } finally {
        catching.delete(messageId);
    }

    const photo = parseSentPhotoReply(reply);
    const current = getContext();
    // Nothing changes if the user edited or swiped the message, or left the chat, meanwhile
    if (!photo || current.getCurrentChatId() !== chatId || current.chat[messageId] !== message || message.mes !== text) {
        return null;
    }
    message.mes = insertPhotoInMessage(text, photo, photo.after);
    if (Array.isArray(message.swipes)) {
        message.swipes[message.swipe_id ?? 0] = message.mes;
    }
    current.updateMessageBlock(messageId, message);
    await current.saveChat();
    console.info(LOG_PREFIX, `${characterName}'s message told of a photo without its marker; added it:`, photo);
    // The message had no marker before, so this is the one
    return parseMarkers(message.mes)[0]?.key ?? null;
}

/**
 * Has the character send a photo from the moment of one of their messages: the prompt model writes the
 * description, it's added to the message as a marker (so the story knows), and the picture is made. A
 * message that already tells of sending a photo without its marker gets that photo.
 * @param {number} messageId
 */
/**
 * A character sends a picture from the moment of their message: the prompt model writes it, it's added to the
 * message, and the picture is made.
 * @param {number} messageId
 * @param {{ kind?: string }} [options] kind: 'photo', 'selfie' or 'frame' (a wide still from a phone set down);
 *   '' lets the model choose a photo or selfie, and takes one the message already tells of
 */
async function sendPhotoForMessage(messageId, { kind = '' } = {}) {
    if (isSwitchedOff()) {
        return;
    }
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
    sendingPhoto.add(messageId);
    let toast = null;
    let reply = '';
    let caught = null;
    try {
        // The photo is written from zTracker's notes for this message: none without them
        let waitToast = null;
        const problem = await checkTrackerOnce(messageId, chatId, {
            onStage: (stage) => {
                if (waitToast) {
                    toastr.clear(waitToast);
                }
                waitToast = toastr.info(stage, TOAST_TITLE, { timeOut: 0, extendedTimeOut: 0 });
            },
        });
        if (waitToast) {
            toastr.clear(waitToast);
        }
        if (problem !== null) {
            if (problem) {
                toastr.warning(problem, TOAST_TITLE, { timeOut: 20000, extendedTimeOut: 10000 });
            }
            return;
        }
        const narrator = isNarrator(findCharacter(message)?.character);
        const what = kind === 'selfie' ? 'a selfie' : kind === 'frame' ? 'a still of the scene' : 'a photo';
        toast = toastr.info(narrator ? 'Writing a still of the scene…' : `${message.name || context.name2} is taking ${what}…`, TOAST_TITLE, { timeOut: 0, extendedTimeOut: 0 });
        // A photo the message already tells of is the one it sends (unless a kind is asked for)
        caught = kind ? null : await catchSentPhoto(messageId, { asked: true });
        if (!caught) {
            const scene = await getScene(null, message);
            const request = buildSendPhotoRequest({ kind, characterName: scene.characterName, tracker: scene.tracker, recent: scene.recent, narrator: scene.narrator });
            reply = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.description);
        }
    } catch (error) {
        console.error(LOG_PREFIX, 'Photo description failed', error);
        toastr.error(`The prompt model request failed: ${error?.cause?.message || error?.message || error}`, TOAST_TITLE);
        return;
    } finally {
        sendingPhoto.delete(messageId);
        if (toast) {
            toastr.clear(toast);
        }
    }

    if (caught) {
        await generatePhotos(messageId, { keys: [caught] });
        return;
    }
    const read = parseDescriptionReply(reply);
    // (the kind asked for, whatever marker the model wrote; a narrator's is always a still)
    const asked = isNarrator(findCharacter(message)?.character) ? 'frame' : kind;
    const photo = read && asked ? { ...read, kind: asked } : read;
    if (!photo) {
        console.warn(LOG_PREFIX, 'Unusable photo description:', reply);
        toastr.warning('The prompt model didn\'t write a usable photo description. Try again.', TOAST_TITLE);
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

// ---------------------------------------------------------------------------------------------------------
// POV: what you see, only when you ask

/**
 * The POV notes, Phone Photos' own tracker, run only when asked: what the user is doing and seeing at the
 * end of a message, from the cards, persona, zTracker's notes and the latest messages.
 * @param {any} message
 * @returns {Promise<{ doing: string, seeing: string } | null>} null when the prompt model gave nothing usable
 */
async function writePovNotes(message) {
    const scene = await getScene({ index: -1, kind: 'pov', description: '', key: POV_KEY }, message);
    // Their own message last, on its own: where it puts them is where they are
    const own = message?.is_user ? String(message.mes ?? '') : '';
    const request = buildPovRequest({ viewer: scene.characterName, sheets: scene.sheets, tracker: scene.tracker, recent: scene.recent, own });
    const reply = await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.description);
    let notes = parsePovReply(reply);
    // Their own message has them get up or follow her, but the notes left them sitting: asked once more, told so
    if (notes && povLeftBehind(own, notes.doing)) {
        console.info(LOG_PREFIX, 'POV notes left the viewer behind; asking again:', notes.doing);
        const again = parsePovReply(await askPromptModel(request.systemPrompt, `${request.prompt}\n\n${povMovesNote(scene.characterName, own)}`, ANSWER_TOKENS.description));
        notes = again ?? notes;
    }
    // A refusal or a reply with no notes in it: asked once more (the same prompt model wrote the next scene's fine)
    if (!notes) {
        console.warn(LOG_PREFIX, 'Unusable POV notes, asking again:', reply);
        notes = parsePovReply(await askPromptModel(request.systemPrompt, request.prompt, ANSWER_TOKENS.description));
    }
    if (!notes) {
        console.warn(LOG_PREFIX, 'Unusable POV notes again');
    }
    return notes;
}

/**
 * Shows what the user sees at a message, through their own eyes: writes the POV notes, then makes the
 * picture from them and keeps it under the message. The message text isn't changed, so the story never
 * reads it as a photo sent. Making it again writes the notes afresh, unless a prompt is given (✎).
 * @param {number} messageId
 * @param {{ promptOverride?: string }} [options] promptOverride: the same view, made with this prompt
 * @returns {Promise<boolean>} whether a picture was made and kept
 */
async function makePov(messageId, { promptOverride = '' } = {}) {
    if (isSwitchedOff()) {
        return false;
    }
    const context = getContext();
    const message = context.chat[messageId];
    if (!message || message.is_system) {
        toastr.warning('Pick a message to see from.', TOAST_TITLE);
        return false;
    }
    const chatId = context.getCurrentChatId();
    const swipeId = message.swipe_id ?? 0;
    const pendingKey = getPendingKey(chatId, messageId, POV_KEY);
    if (pending.has(pendingKey)) {
        return false;
    }
    const job = startJob(pendingKey);
    refreshMessage(messageId, chatId);
    const onStage = (/** @type {string} */ stage) => setStage(job, stage);

    /** @type {Picture | null} */
    let picture = null;
    let marker = null;
    try {
        const saved = getPhotos(message)[POV_KEY];
        if (promptOverride.trim() && saved) {
            // ✎: the same view, made with the prompt as given
            marker = { index: -1, kind: 'pov', key: POV_KEY, description: String(saved.description ?? ''), doing: String(saved.doing ?? '') };
        } else {
            // What you see follows the scene notes at this message, as a photo does
            const problem = await checkTrackerOnce(messageId, chatId, { onStage });
            if (problem !== null) {
                if (problem) {
                    toastr.warning(problem, TOAST_TITLE, { timeOut: 20000, extendedTimeOut: 10000 });
                }
            } else {
                onStage('Seeing what you see…');
                const notes = await writePovNotes(message);
                if (notes) {
                    marker = { index: -1, kind: 'pov', key: POV_KEY, description: notes.seeing, doing: notes.doing };
                } else {
                    toastr.warning('The prompt model didn\'t say what you see. Try again.', TOAST_TITLE);
                }
            }
        }
        if (marker) {
            picture = await requestPicture(marker, message, { promptOverride, onStage });
        }
    } catch (error) {
        console.error(LOG_PREFIX, 'POV failed', error);
        toastr.error(`What you see wasn't made: ${error?.cause?.message || error?.message || error}`, TOAST_TITLE);
    } finally {
        pending.delete(pendingKey);
    }

    const current = getContext();
    const stillThere = current.getCurrentChatId() === chatId && current.chat[messageId] === message;
    if (picture && marker && stillThere) {
        storePhoto(message, swipeId, marker, { ...picture, ...(marker.doing ? { doing: marker.doing } : {}) });
        await current.saveChat();
        if (picture.outfits) {
            renderCards();
        }
    } else if (picture) {
        toastr.info('The picture is in the character\'s gallery, but the chat changed before it could be attached.', TOAST_TITLE);
    }
    refreshMessage(messageId, chatId);
    return !!(picture && marker && stillThere);
}

/** @returns {number} The last message that isn't a system message, or -1 */
function findLastMessageId() {
    const { chat } = getContext();
    for (let i = chat.length - 1; i >= 0; i--) {
        if (chat[i] && !chat[i].is_system) {
            return i;
        }
    }
    return -1;
}

function onChatChanged() {
    closeEyeMenu();
    renderAllSheets();
    refreshModelLists();
    updateNudge();
    updateCharacterBlock().catch(error => console.error(LOG_PREFIX, error));
    // Outfits are kept per chat
    renderCards();
}

// ---------------------------------------------------------------------------------------------------------
// Sheets: the built-in tracker (the parts that don't need SillyTavern are in sheets.js)

const SHEET_PROMPT_KEY = 'phone_photos_sheets';
const ROLE_USER = 1; // extension_prompt_roles.USER
/** How long a reply waits for sheets still being written before it goes ahead with the ones it has, in ms */
const SHEET_WAIT_MAX = 3 * 60 * 1000;
/** Kinds of new messages that get the sheets written after every reply */
const SHEET_REPLY_TYPES = new Set(['normal', 'swipe', 'regenerate', 'continue']);

function isSheetTrackerOn() {
    return !!getSettings().tracker.enabled;
}

/** @returns {import('./sheets.js').Sheet[]} */
function getSheets() {
    return getSettings().sheets;
}

/**
 * @param {string} id
 * @returns {import('./sheets.js').Sheet | null}
 */
function getSheet(id) {
    return getSheets().find(sheet => sheet.id === id) ?? null;
}

/**
 * The chat's sheets kept for the whole chat, by sheet id.
 * @returns {Record<string, { value: Record<string, any>, messageId: number, created: number }>}
 */
function getChatNotes() {
    const notes = getContext().chatMetadata?.[CHAT_NOTES_KEY];
    return notes && typeof notes === 'object' ? notes : {};
}

/**
 * A sheet's header as the chat model and other sheets see it.
 * @param {{ id: string, name: string }} entry
 */
function sheetHeader(entry) {
    return getSheet(entry.id)?.header ?? `${entry.name}:`;
}

/**
 * Saves a sheet written for a message on it, and on the swipe it was written for.
 * @param {any} message
 * @param {number} swipeId
 * @param {string} sheetId
 * @param {Record<string, any>} value
 */
function storeNote(message, swipeId, sheetId, value) {
    const entry = { value, swipe: swipeId, created: Date.now() };
    const targets = [];
    if ((Number(message.swipe_id) || 0) === swipeId) {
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
        extra[NOTES_KEY] ??= {};
        extra[NOTES_KEY][sheetId] = structuredClone(entry);
    }
}

/**
 * Saves a sheet: with its message and swipe, or for the whole chat.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {number} messageId
 * @param {number} swipeId
 * @param {Record<string, any>} value
 */
async function saveSheetValue(sheet, messageId, swipeId, value) {
    const context = getContext();
    if (sheet.keep === 'chat') {
        context.chatMetadata[CHAT_NOTES_KEY] ??= {};
        context.chatMetadata[CHAT_NOTES_KEY][sheet.id] = { value, messageId, created: Date.now() };
        if (sheet.role === 'looks') {
            noteLooksCards();
        }
        await context.saveMetadata();
        renderAllSheets();
        return;
    }
    storeNote(context.chat[messageId], swipeId, sheet.id, value);
    await context.saveChat();
    renderMessageSheets(messageId);
}

/**
 * The lorebook entries a sheet reads each time (dice, switches) and its typed-in dice, with SillyTavern's
 * macros filled in, so {{random}} and {{roll}} come out new every time.
 * @param {import('./sheets.js').Sheet} sheet
 * @returns {Promise<string>}
 */
async function readSheetLore(sheet) {
    const context = getContext();
    const parts = [];
    for (const row of sheet.lore) {
        try {
            const book = await context.loadWorldInfo(row.book);
            const entries = Object.values(book?.entries ?? {});
            for (const uid of row.uids) {
                const entry = entries.find(item => Number(item?.uid) === uid);
                if (entry && !entry.disable && String(entry.content ?? '').trim()) {
                    parts.push(context.substituteParams(String(entry.content)));
                }
            }
        } catch (error) {
            console.warn(LOG_PREFIX, `${sheet.name}: couldn't read the lorebook ${row.book}`, error);
        }
    }
    if (sheet.dice.trim()) {
        parts.push(context.substituteParams(sheet.dice));
    }
    return parts.join('\n\n');
}

/**
 * The card text a sheet reads: description, personality and scenario.
 * @param {any} character
 * @returns {string}
 */
function getSheetCardText(character) {
    const name = String(character?.name ?? '');
    const text = [character?.description, character?.personality, character?.scenario].map(part => String(part ?? '').trim()).filter(Boolean).join('\n\n');
    return clip(getContext().substituteParams(text.replace(/\{\{char\}\}|<char>/gi, name)), LIMITS.sheetCard);
}

/**
 * A sheet being written: for which message, what it's doing, and how to stop it.
 * @typedef {{ sheet: import('./sheets.js').Sheet, messageId: number, chatId: string, stage: string, started: number,
 *   controller: AbortController, promise: Promise<SheetResult> }} SheetJob
 * @typedef {{ ok: boolean, error?: string, cancelled?: boolean }} SheetResult
 */

/** Sheets being written, by `${chatId}|${messageId}|${sheetId}` */
const sheetJobs = new Map();
let sheetTimer = null;

function sheetJobKey(chatId, messageId, sheetId) {
    return `${chatId}|${messageId}|${sheetId}`;
}

/**
 * @param {string} [chatId]
 * @returns {SheetJob[]}
 */
/** Sheets that failed to be written this session, by job key, with why: shown in their message */
const sheetFailures = new Map();

function getChatSheetJobs(chatId = getContext().getCurrentChatId()) {
    return [...sheetJobs.values()].filter(job => job.chatId === chatId);
}

/**
 * Has the prompt model write a sheet for a message (a sheet kept for the whole chat: from the chat up to it).
 * The same sheet asked again for the same message shares the run.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {number} messageId
 * @returns {Promise<SheetResult>}
 */
function runSheet(sheet, messageId) {
    const chatId = getContext().getCurrentChatId();
    const key = sheetJobKey(chatId, messageId, sheet.id);
    const running = sheetJobs.get(key);
    if (running) {
        return running.promise;
    }
    /** @type {SheetJob} */
    const job = { sheet, messageId, chatId, stage: 'Waiting for the model…', started: Date.now(), controller: new AbortController(), promise: null };
    job.promise = writeSheet(job)
        .catch((error) => {
            if (job.controller.signal.aborted || error?.name === 'AbortError') {
                return { ok: false, cancelled: true, error: 'stopped' };
            }
            console.error(LOG_PREFIX, `${sheet.name} wasn't written`, error);
            return { ok: false, error: String(error?.message || error) };
        })
        .then((result) => {
            if (result.ok) {
                sheetFailures.delete(key);
            } else if (!result.cancelled) {
                sheetFailures.set(key, result.error);
            }
            return result;
        })
        .finally(() => {
            sheetJobs.delete(key);
            if (getContext().getCurrentChatId() === chatId) {
                renderMessageSheets(messageId);
            }
            showSheetStatus();
        });
    sheetJobs.set(key, job);
    sheetTimer ??= setInterval(() => {
        if (!sheetJobs.size) {
            clearInterval(sheetTimer);
            sheetTimer = null;
        }
        showSheetStatus();
    }, 1000);
    showSheetStatus();
    return job.promise;
}

/**
 * @param {SheetJob} job
 * @returns {Promise<SheetResult>}
 */
async function writeSheet(job) {
    const { sheet, messageId, chatId, controller } = job;
    const context = getContext();
    const message = context.chat[messageId];
    if (!message) {
        return { ok: false, error: 'the message is gone' };
    }
    const swipeId = Number(message.swipe_id) || 0;
    const character = findCharacter(message.is_user ? undefined : message)?.character;
    const chatNotes = getChatNotes();

    const others = sheet.reads.map(getSheet).filter(Boolean);
    const readNotes = (findNotes(context.chat, messageId, others, chatNotes, { lookback: Infinity })?.values ?? [])
        .map(entry => ({ header: sheetHeader(entry), value: entry.value }));
    // What it said before: the chat's copy, or the latest one before this message
    const previous = (sheet.keep === 'chat'
        ? findNotes(context.chat, messageId, [sheet], chatNotes)
        : findNotes(context.chat, messageId - 1, [sheet], chatNotes, { lookback: Infinity }))?.values[0]?.value ?? null;
    const transcript = [];
    for (let i = Math.max(0, messageId - sheet.messages + 1); i <= messageId; i++) {
        const entry = context.chat[i];
        if (entry && !entry.is_system) {
            transcript.push({ id: i, name: String(entry.name ?? ''), text: clip(entry.mes, LIMITS.sheetMessage) });
        }
    }
    // Story: its part of the Scene sheet while a meeting runs (null when switched off)
    const storyAsk = storySheetAsk(sheet, messageId);
    const request = {
        sheet: storyAsk?.sheet ?? sheet,
        messageId,
        characterName: character?.name ?? message.name ?? context.name2,
        userName: context.name1,
        card: character ? getSheetCardText(character) : '',
        persona: clip(context.substituteParams(String(context.powerUserSettings?.persona_description ?? '')), LIMITS.persona * 2),
        lore: await readSheetLore(sheet),
        readNotes,
        previous,
        transcript,
        known: sheet.role === 'looks' ? describeKnownLooks() : '',
    };

    let error = '';
    for (const retry of [false, true]) {
        job.stage = retry ? `${sheet.name}: asking again for the record…` : `Writing ${sheet.name}…`;
        // Story: a reply that wasn't usable JSON is asked again without the Story part, so the sheet itself never fails for it
        const { systemPrompt, prompt } = buildSheetRequest({ ...request, ...(retry && storyAsk ? { sheet } : {}), retry });
        const reply = await askPromptModel(systemPrompt, prompt, sheet.maxTokens, {
            profileId: trackerProfileId() || promptProfileId(),
            signal: controller.signal,
            onWait: (stage) => {
                job.stage = stage;
            },
        });
        if (controller.signal.aborted) {
            return { ok: false, cancelled: true, error: 'stopped' };
        }
        let parsed = parseSheetReply(reply, { schema: sheet.schema, previous });
        // Story: a broken Story part never breaks the sheet: without it, the rest is read as it is
        if ('error' in parsed && storyAsk) parsed = storyRescue(reply, sheet, previous) ?? parsed;
        if ('value' in parsed) {
            const now = getContext();
            if (now.getCurrentChatId() !== chatId) {
                return { ok: false, cancelled: true, error: 'the chat changed' };
            }
            if (now.chat[messageId] !== message || (sheet.keep === 'message' && (Number(message.swipe_id) || 0) !== swipeId)) {
                return { ok: false, cancelled: true, error: 'the message changed' };
            }
            if (parsed.filled.length) {
                console.info(LOG_PREFIX, `${sheet.name}: carried over ${parsed.filled.join(', ')} from the last record`);
            }
            storyTakeSheet(storyAsk, message, swipeId, parsed.value);
            await saveSheetValue(sheet, messageId, swipeId, parsed.value);
            return { ok: true };
        }
        error = parsed.error;
        console.warn(LOG_PREFIX, `${sheet.name}: ${error}. The reply began:`, clip(String(reply ?? ''), 400));
    }
    return { ok: false, error };
}

/**
 * Writes the sheets that follow every reply, one after another so each can read the ones before it. A sheet
 * that fails leaves the last one standing, and says so.
 * @param {number} messageId
 */
async function runReplySheets(messageId) {
    const context = getContext();
    const chatId = context.getCurrentChatId();
    const message = context.chat[messageId];
    const swipeId = Number(message?.swipe_id) || 0;
    for (const sheet of getSheets().filter(item => item.runs === 'reply')) {
        const result = await runSheet(sheet, messageId);
        // Stopped, or the chat, message or swipe changed: the rest would be written from text that's gone or half there
        const now = getContext();
        if (result.cancelled || now.getCurrentChatId() !== chatId || now.chat[messageId] !== message || (Number(message?.swipe_id) || 0) !== swipeId) {
            return;
        }
        if (!result.ok && !result.cancelled) {
            toastr.warning(`${sheet.name} wasn't written for message #${messageId}: ${result.error}. The last one still counts; write it again with ↻ in the message.`, TOAST_TITLE, { timeOut: 15000 });
        }
    }
}

/**
 * Makes sure a character message has its sheets before a picture's prompt is written from them: waits for
 * those being written, and writes those it lacks. Without them the picture would follow another moment, so
 * if that fails none is made.
 * @param {number} messageId
 * @param {string} chatId
 * @param {{ onStage?: (stage: string) => void }} [options]
 * @returns {Promise<string | null>} null when pictures can go ahead; '' when the chat changed; otherwise why not
 */
async function checkSheets(messageId, chatId, { onStage = () => {} } = {}) {
    const message = getContext().chat[messageId];
    // Sheets are written after the character's replies, not after yours
    if (!message || message.is_user) {
        return null;
    }
    for (const sheet of getSheets().filter(item => item.pictures && item.runs === 'reply')) {
        const running = sheetJobs.has(sheetJobKey(chatId, messageId, sheet.id));
        if (!running && (sheet.keep === 'chat' || getOwnNote(message, sheet))) {
            continue;
        }
        onStage(running ? `Waiting for ${sheet.name}…` : `Writing ${sheet.name}…`);
        const result = await runSheet(sheet, messageId);
        if (getContext().getCurrentChatId() !== chatId) {
            return '';
        }
        if (!result.ok) {
            return result.cancelled ? '' : `${sheet.name} couldn't be written for this message (${result.error}), so no picture was made. Write it again with ↻ in the message, then try again.`;
        }
    }
    return null;
}

/**
 * Before each reply: waits for sheets still being written, then gives the chat model the latest ones.
 * SillyTavern calls it (manifest generate_interceptor) before it puts the prompt together.
 * @param {any[]} _chat
 * @param {number} _contextSize
 * @param {Function} _abort
 * @param {string} type
 */
async function onBeforeReply(_chat, _contextSize, _abort, type) {
    try {
        if (!getSettings().enabled || !isSheetTrackerOn()) {
            getContext().setExtensionPrompt(SHEET_PROMPT_KEY, '', PROMPT_IN_CHAT, 0);
            return;
        }
        if (type === 'quiet') {
            return;
        }
        // Only sheets the reply reads: a swipe replaces the last message, so its own aren't waited for
        const last = getContext().chat.length - (type === 'swipe' ? 2 : 1);
        const running = getChatSheetJobs().filter(job => job.messageId <= last);
        if (running.length) {
            toastr.info('Waiting for the sheets being written, so the reply can read them…', TOAST_TITLE, { timeOut: 5000 });
            const timeout = new AbortController();
            await Promise.race([Promise.allSettled(running.map(job => job.promise)), sleep(SHEET_WAIT_MAX, timeout.signal)]);
            timeout.abort();
        }
        updateSheetPrompt(type);
    } catch (error) {
        console.error(LOG_PREFIX, 'Sheets for the reply', error);
    } finally {
        // Story after the sheets it reads are written (it returns at once when switched off)
        await storyBeforeReply(type);
    }
}
globalThis.phonePhotosBeforeReply = onBeforeReply;

/**
 * Puts the latest sheets into the chat model's prompt, after the message they belong to.
 * @param {string} [type] The generation type: a swipe replaces the last message, so its sheets don't count
 */
function updateSheetPrompt(type) {
    const context = getContext();
    const settings = getSettings();
    if (!isSheetTrackerOn() || !settings.tracker.inject) {
        context.setExtensionPrompt(SHEET_PROMPT_KEY, '', PROMPT_IN_CHAT, 0);
        return;
    }
    const last = context.chat.length - (type === 'swipe' ? 2 : 1);
    const found = findNotes(context.chat, last, getSheets().filter(sheet => sheet.chatModel), getChatNotes(), { lookback: Infinity });
    const text = found ? buildSheetInjection(found.values.map(entry => ({ header: sheetHeader(entry), value: entry.value }))) : '';
    context.setExtensionPrompt(SHEET_PROMPT_KEY, text, PROMPT_IN_CHAT, Math.max(0, Number(settings.tracker.depth) || 0), false, ROLE_USER);
}

/** The 👁 in the bar under the chat, next to ☰ and the wand */
const EYE_ID = 'pp_eye_button';
const EYE_TITLE = 'Phone Photos: POV, send a photo, sheets';

/** SillyTavern's Handlebars, for zTracker's layouts, and DOMPurify, to clean what they make */
const LAYOUT_TOOLS = {
    get Handlebars() {
        return globalThis.Handlebars ?? null;
    },
    sanitize: html => (globalThis.DOMPurify ? globalThis.DOMPurify.sanitize(html) : html),
};

/**
 * Where a message shows its sheets: above its text, where zTracker showed its notes.
 * @param {Element} element A message (.mes)
 * @param {boolean} create Make the place when it isn't there yet
 * @returns {HTMLElement | null}
 */
function getSheetBox(element, create) {
    let box = /** @type {HTMLElement | null} */ (element.querySelector('.pp-sheets'));
    if (!box && create) {
        const text = element.querySelector('.mes_text');
        if (!text) {
            return null;
        }
        box = document.createElement('div');
        box.className = 'pp-sheets';
        box.innerHTML = '<div class="pp-sheets-list"></div><div class="pp-sheets-status"></div>';
        text.before(box);
    }
    return box;
}

/**
 * Where each sheet kept for the whole chat is shown: at the message it was written at, or, for zTracker's
 * carried-over notes, at its latest.
 * @returns {Record<string, number>} By sheet id
 */
function getChatSheetPlaces() {
    const { chat } = getContext();
    const notes = getChatNotes();
    /** @type {Record<string, number>} */
    const places = {};
    for (const sheet of getSheets().filter(item => item.keep === 'chat')) {
        if (notes[sheet.id]) {
            places[sheet.id] = Math.min(Number(notes[sheet.id].messageId) || 0, chat.length - 1);
        } else if (sheet.importFrom) {
            for (let i = chat.length - 1; i >= 0; i--) {
                if (getOwnTrackerValue(chat[i], sheet.importFrom)) {
                    places[sheet.id] = i;
                    break;
                }
            }
        }
    }
    return places;
}

/**
 * The sheets a message shows: each sheet's record kept with it, and those kept for the whole chat where they
 * were written. zTracker's notes carried over show once zTracker is off; until then zTracker shows them itself.
 * @param {number} messageId
 * @param {Record<string, number>} places From getChatSheetPlaces
 * @returns {{ sheet: import('./sheets.js').Sheet, value: Record<string, any>, carried: boolean }[]}
 */
function getMessageSheets(messageId, places) {
    const message = getContext().chat[messageId];
    if (!message || message.is_system) {
        return [];
    }
    const zTrackerShows = isTrackerOn();
    const shown = [];
    for (const sheet of getSheets().filter(item => item.show)) {
        if (sheet.keep === 'chat') {
            if (places[sheet.id] !== messageId) {
                continue;
            }
            const own = getChatNotes()[sheet.id]?.value;
            const value = own ?? (zTrackerShows ? null : getOwnTrackerValue(message, sheet.importFrom));
            if (value) {
                shown.push({ sheet, value, carried: !own });
            }
            continue;
        }
        const own = getOwnNote(message, { ...sheet, importFrom: '' });
        const carried = !own && sheet.importFrom && !zTrackerShows ? getOwnTrackerValue(message, sheet.importFrom) : null;
        if (own || carried) {
            shown.push({ sheet, value: own ?? carried, carried: !own });
        }
    }
    return shown;
}

/**
 * Shows a message's sheets in it, each in its own layout, with buttons to fold, rewrite, edit or delete it.
 * @param {Element} element A message (.mes)
 * @param {Record<string, number>} places From getChatSheetPlaces
 */
function renderSheetsIn(element, places) {
    storyStripIn(element);
    const messageId = Number(element.getAttribute('mesid'));
    const shown = getSettings().enabled && isSheetTrackerOn() ? getMessageSheets(messageId, places) : [];
    const chatId = getContext().getCurrentChatId();
    const failed = getSettings().enabled && isSheetTrackerOn()
        ? getSheets().map(sheet => ({ sheet, error: sheetFailures.get(sheetJobKey(chatId, messageId, sheet.id)) })).filter(item => item.error)
        : [];
    const box = getSheetBox(element, shown.length > 0 || failed.length > 0);
    if (!box) {
        return;
    }
    const folded = getSettings().sheetsFolded;
    box.querySelector('.pp-sheets-list').innerHTML = shown.map(({ sheet, value, carried }) => {
        const isFolded = !!folded[sheet.id];
        const redo = sheet.keep === 'chat' ? 'Update it from the chat as it is now' : 'Write it again for this message';
        return `<div class="pp-sheet${isFolded ? ' pp-folded' : ''}" data-sheet="${escapeHtml(sheet.id)}">`
            + '<div class="pp-sheet-bar">'
            + `<span class="pp-sheet-name" tabindex="0" title="Fold or unfold ${escapeHtml(sheet.name)} in every message"><i class="fa-solid fa-chevron-down fa-fw"></i>${escapeHtml(sheet.name)}`
            + `${carried ? ' <small>(zTracker\'s)</small>' : ''}${sheet.keep === 'chat' ? ' <small>(whole chat)</small>' : ''}</span>`
            + '<span class="pp-sheet-tools">'
            + `<i class="fa-solid fa-rotate pp-sheet-redo" tabindex="0" title="${redo}"></i>`
            + '<i class="fa-solid fa-pen pp-sheet-edit" tabindex="0" title="Edit"></i>'
            + (carried ? '' : '<i class="fa-solid fa-trash-can pp-sheet-delete" tabindex="0" title="Delete this record"></i>')
            + '</span></div>'
            + `<div class="pp-sheet-body">${renderSheetHtml(sheet, value, LAYOUT_TOOLS)}</div></div>`;
    }).join('') + failed.map(({ sheet, error }) => `<div class="pp-sheet pp-sheet-failed" data-sheet="${escapeHtml(sheet.id)}"><div class="pp-sheet-bar">`
        + `<span class="pp-sheet-problem"><i class="fa-solid fa-triangle-exclamation fa-fw"></i>${escapeHtml(sheet.name)} wasn't written: ${escapeHtml(clip(String(error), 200))}. The last one still counts.</span>`
        + `<span class="pp-sheet-tools"><i class="fa-solid fa-rotate pp-sheet-redo" tabindex="0" title="Write it again for this message"></i></span></div></div>`).join('');
}

/** @param {number} messageId */
function renderMessageSheets(messageId) {
    const element = document.querySelector(`#chat .mes[mesid="${messageId}"]`);
    if (element) {
        renderSheetsIn(element, getChatSheetPlaces());
    }
}

/** Shows every message's sheets, and what's being written. */
function renderAllSheets() {
    const places = getChatSheetPlaces();
    document.querySelectorAll('#chat .mes[mesid]').forEach(element => renderSheetsIn(element, places));
    showSheetStatus();
}

/** Shows what's being written in each message, with a stop button, and lets the 👁 pulse meanwhile. */
function showSheetStatus() {
    const jobs = getChatSheetJobs();
    const eye = document.getElementById(EYE_ID);
    if (eye) {
        eye.classList.toggle('fa-beat-fade', jobs.length > 0);
        eye.title = jobs.length ? `${EYE_TITLE}\n${jobs.map(job => `#${job.messageId}: ${job.stage}`).join('\n')}` : EYE_TITLE;
    }
    document.querySelectorAll('#chat .mes[mesid]').forEach((element) => {
        const messageId = Number(element.getAttribute('mesid'));
        const mine = jobs.filter(job => job.messageId === messageId);
        const status = getSheetBox(element, mine.length > 0)?.querySelector('.pp-sheets-status');
        if (!status) {
            return;
        }
        status.innerHTML = mine.length
            ? '<i class="fa-solid fa-spinner fa-spin fa-fw"></i> '
                + mine.map(job => `${escapeHtml(job.stage)} ${Math.floor((Date.now() - job.started) / 1000)}s`).join(' · ')
                + ' <span class="pp-sheet-stop fa-solid fa-xmark" title="Stop writing" tabindex="0"></span>'
            : '';
    });
}

/** @param {number} messageId */
function stopSheets(messageId) {
    getChatSheetJobs().filter(job => job.messageId === messageId).forEach(job => job.controller.abort());
}

/**
 * Writes a sheet again: one kept with each reply for its message, one kept for the whole chat from the chat as
 * it is now. Says how it went.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {number} messageId
 */
async function rewriteSheet(sheet, messageId) {
    const at = sheet.keep === 'chat' ? findLastMessageId() : messageId;
    if (at < 0) {
        return;
    }
    const outcome = await runSheet(sheet, at);
    if (outcome.ok) {
        toastr.success(`${sheet.name} written.`, TOAST_TITLE);
    } else if (!outcome.cancelled) {
        toastr.error(`${sheet.name} wasn't written: ${outcome.error}. What it said before still counts.`, TOAST_TITLE);
    }
}

/**
 * Deletes a sheet's record: this message's own, or the chat's. What was before it counts again.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {number} messageId
 */
async function deleteSheetRecord(sheet, messageId) {
    const context = getContext();
    const where = sheet.keep === 'chat' ? 'for the whole chat' : 'for this message';
    const confirmed = await context.callGenericPopup(`Delete ${escapeHtml(sheet.name)} ${where}? The one before it counts again.`, context.POPUP_TYPE.CONFIRM, '', { okButton: 'Delete', cancelButton: 'Keep it' });
    if (confirmed !== (context.POPUP_RESULT?.AFFIRMATIVE ?? 1)) {
        return;
    }
    if (sheet.keep === 'chat') {
        delete context.chatMetadata?.[CHAT_NOTES_KEY]?.[sheet.id];
        await context.saveMetadata();
    } else {
        const message = context.chat[messageId];
        delete message?.extra?.[NOTES_KEY]?.[sheet.id];
        delete message?.swipe_info?.[Number(message.swipe_id) || 0]?.extra?.[NOTES_KEY]?.[sheet.id];
        await context.saveChat();
    }
    renderAllSheets();
}

/**
 * Shows a sheet as it stands at a message, with buttons to write it again or edit it.
 * @param {string} sheetId
 * @param {number} messageId
 */
async function openSheetViewer(sheetId, messageId) {
    const sheet = getSheet(sheetId);
    const context = getContext();
    const message = context.chat[messageId];
    if (!sheet || !message) {
        return;
    }
    const chatNotes = getChatNotes();
    const found = findNotes(context.chat, messageId, [sheet], chatNotes, { lookback: Infinity })?.values[0] ?? null;
    const ownHere = sheet.keep === 'message' && !!getOwnNote(message, { id: sheet.id, importFrom: '' });
    let where;
    if (!found) {
        where = sheet.keep === 'chat' ? 'Not written yet for this chat.' : 'No message up to here has one yet.';
    } else if (sheet.keep === 'chat') {
        where = chatNotes[sheet.id]
            ? `Kept for the whole chat (written at message #${found.messageId}) until you write it again.`
            : `zTracker's, carried over (message #${found.messageId}); kept for the whole chat until you write it again.`;
    } else if (found.messageId === messageId) {
        where = ownHere ? `Written for message #${messageId}.` : `zTracker's, carried over, for message #${messageId}.`;
    } else {
        where = `Message #${messageId} has none of its own, so the one from message #${found.messageId} still counts.`;
    }
    const container = document.createElement('div');
    container.className = 'pp-notes';
    container.innerHTML = `<h3>${escapeHtml(sheet.name)}</h3><small class="pp-notes-where">${escapeHtml(where)}</small>`
        + `<div class="pp-sheet-body">${found ? renderSheetHtml(sheet, found.value, LAYOUT_TOOLS) : ''}</div>`;
    const write = sheet.keep === 'chat'
        ? (found ? 'Update from the chat' : 'Write it')
        : (found?.messageId === messageId ? 'Write again' : 'Write it now');
    const buttons = [write, ...(found ? ['Edit'] : [])];
    const result = await context.callGenericPopup(container, context.POPUP_TYPE.TEXT, '', {
        wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close', customButtons: buttons,
    });
    if (result === 2) {
        await rewriteSheet(sheet, messageId);
    } else if (result === 3 && found) {
        await editSheetRecord(sheet, sheet.keep === 'chat' ? found.messageId : messageId, found.value);
    }
}

/**
 * The record a form holds now.
 * @param {Element} root
 * @returns {Record<string, any>}
 */
function readRecordForm(root) {
    const entries = [...root.querySelectorAll('[data-path]')].map((element) => {
        const kind = element.getAttribute('data-kind') ?? 'text';
        const input = /** @type {HTMLInputElement} */ (element);
        return {
            path: JSON.parse(element.getAttribute('data-path') ?? '[]'),
            kind,
            value: kind === 'boolean' ? !!input.checked : input.value,
        };
    });
    return recordFromForm(entries);
}

/** Numbers new list entries in a form apart from those it came with */
let newEntryIndex = 100000;

/**
 * Gives a new list entry its number: the first placeholder in each of its boxes' paths, its own lists'
 * templates included.
 * @param {ParentNode} root
 * @param {number} index
 */
function numberNewEntry(root, index) {
    root.querySelectorAll('[data-path]').forEach((element) => {
        const path = JSON.parse(element.getAttribute('data-path') ?? '[]');
        const at = path.indexOf(NEW_INDEX);
        if (at >= 0) {
            path[at] = index;
            element.setAttribute('data-path', JSON.stringify(path));
        }
    });
    root.querySelectorAll('template').forEach(template => numberNewEntry(template.content, index));
}

/**
 * Makes a record form's buttons work: adding and removing entries, and naming an entry as its name is typed.
 * @param {HTMLElement} root
 */
function wireRecordForm(root) {
    /** @param {Element} target */
    const act = (target) => {
        const remove = target.closest('.pp-form-remove');
        if (remove) {
            remove.closest('.pp-form-entry')?.remove();
            return;
        }
        const add = target.closest('.pp-form-add');
        if (add) {
            const list = add.closest('.pp-form-entries');
            const template = /** @type {HTMLTemplateElement | null} */ (list?.querySelector(':scope > template.pp-form-new'));
            if (!template) {
                return;
            }
            const fragment = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
            numberNewEntry(fragment, newEntryIndex++);
            const entry = fragment.firstElementChild;
            list.querySelector(':scope > .pp-form-entry-list')?.append(fragment);
            /** @type {HTMLElement | null} */ (entry?.querySelector('textarea, input, select'))?.focus();
        }
    };
    root.addEventListener('click', event => act(/** @type {Element} */ (event.target)));
    root.addEventListener('keydown', (event) => {
        const target = /** @type {Element} */ (event.target);
        if ((event.key === 'Enter' || event.key === ' ') && target.closest('.pp-form-remove, .pp-form-add')) {
            event.preventDefault();
            act(target);
        }
    });
    root.addEventListener('input', (event) => {
        const target = /** @type {HTMLInputElement} */ (event.target);
        const path = target.getAttribute?.('data-path');
        if (path && JSON.parse(path).at(-1) === 'name') {
            const title = target.closest('.pp-form-entry')?.querySelector(':scope > .pp-form-entry-bar > b');
            if (title) {
                title.textContent = target.value || 'New';
            }
        }
    });
}

/**
 * Lets the user change a sheet's record in a form (or as JSON), saved as this message's own, or the chat's.
 * @param {import('./sheets.js').Sheet} sheet
 * @param {number} messageId
 * @param {Record<string, any>} value
 */
async function editSheetRecord(sheet, messageId, value) {
    const context = getContext();
    const chatId = context.getCurrentChatId();
    const message = context.chat[messageId];
    const swipeId = Number(message?.swipe_id) || 0;
    const container = document.createElement('div');
    container.className = 'pp-form';
    container.innerHTML = `<div class="pp-form-head"><h3>${escapeHtml(sheet.name)}</h3><span class="menu_button pp-form-mode" tabindex="0">Edit as JSON</span></div>`
        + `<small class="pp_help">${sheet.keep === 'chat' ? 'Kept for the whole chat.' : `For message #${messageId}.`} Hover a field's name for what goes in it. Once saved, it's what the chat model, pictures and the other sheets read.</small>`
        + `<div class="pp-form-body">${buildRecordForm(sheet.schema, value)}</div>`
        + '<textarea class="text_pole pp-form-raw" rows="24" hidden></textarea>';
    const body = /** @type {HTMLElement} */ (container.querySelector('.pp-form-body'));
    const raw = /** @type {HTMLTextAreaElement} */ (container.querySelector('.pp-form-raw'));
    const mode = /** @type {HTMLElement} */ (container.querySelector('.pp-form-mode'));
    wireRecordForm(body);
    let asJson = false;
    const switchMode = () => {
        if (!asJson) {
            raw.value = JSON.stringify(readRecordForm(body), null, 2);
        } else {
            let parsed;
            try {
                parsed = JSON.parse(raw.value);
            } catch (error) {
                toastr.error(`That isn't valid JSON yet: ${error.message}`, TOAST_TITLE);
                return;
            }
            body.innerHTML = buildRecordForm(sheet.schema, parsed);
        }
        asJson = !asJson;
        body.hidden = asJson;
        raw.hidden = !asJson;
        mode.textContent = asJson ? 'Edit as a form' : 'Edit as JSON';
    };
    mode.addEventListener('click', switchMode);
    mode.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            switchMode();
        }
    });
    const result = await context.callGenericPopup(container, context.POPUP_TYPE.CONFIRM, '', {
        wide: true, large: true, allowVerticalScrolling: true, okButton: 'Save', cancelButton: 'Cancel',
    });
    if (result !== (context.POPUP_RESULT?.AFFIRMATIVE ?? 1)) {
        return;
    }
    const now = getContext();
    if (now.getCurrentChatId() !== chatId || (sheet.keep === 'message' && (now.chat[messageId] !== message || (Number(message.swipe_id) || 0) !== swipeId))) {
        toastr.warning('The chat or the message changed meanwhile, so nothing was saved.', TOAST_TITLE);
        return;
    }
    let edited;
    if (asJson) {
        try {
            edited = JSON.parse(raw.value);
        } catch (error) {
            toastr.error(`That isn't valid JSON, so nothing was saved: ${error.message}`, TOAST_TITLE);
            return;
        }
        if (!edited || typeof edited !== 'object' || Array.isArray(edited)) {
            toastr.error('A sheet is a JSON object ({ … }), so nothing was saved.', TOAST_TITLE);
            return;
        }
    } else {
        edited = readRecordForm(body);
    }
    await saveSheetValue(sheet, messageId, swipeId, edited);
    toastr.success(`${sheet.name} saved.`, TOAST_TITLE);
}

/**
 * The record shown for a sheet in a message, for its buttons there.
 * @param {string} sheetId
 * @param {number} messageId
 */
function getShownSheet(sheetId, messageId) {
    return getMessageSheets(messageId, getChatSheetPlaces()).find(entry => entry.sheet.id === sheetId) ?? null;
}

/**
 * What a click on a sheet's bar in a message does: fold, write again, edit, delete or stop.
 * @param {Element} target
 */
function onSheetBarAction(target) {
    const element = target.closest('.mes');
    const messageId = Number(element?.getAttribute('mesid'));
    if (target.closest('.pp-sheet-stop')) {
        stopSheets(messageId);
        return;
    }
    const sheetId = target.closest('.pp-sheet')?.getAttribute('data-sheet') ?? '';
    const sheet = getSheet(sheetId);
    if (!sheet || !Number.isInteger(messageId)) {
        return;
    }
    if (target.closest('.pp-sheet-name')) {
        const settings = getSettings();
        settings.sheetsFolded[sheetId] = !settings.sheetsFolded[sheetId];
        getContext().saveSettingsDebounced();
        document.querySelectorAll(`#chat .pp-sheet[data-sheet="${CSS.escape(sheetId)}"]`).forEach(block => block.classList.toggle('pp-folded', !!settings.sheetsFolded[sheetId]));
    } else if (target.closest('.pp-sheet-redo')) {
        rewriteSheet(sheet, messageId).catch(error => console.error(LOG_PREFIX, error));
    } else if (target.closest('.pp-sheet-edit')) {
        const shown = getShownSheet(sheetId, messageId);
        if (shown) {
            editSheetRecord(sheet, messageId, shown.value).catch(error => console.error(LOG_PREFIX, error));
        }
    } else if (target.closest('.pp-sheet-delete')) {
        deleteSheetRecord(sheet, messageId).catch(error => console.error(LOG_PREFIX, error));
    }
}

// ---------------------------------------------------------------------------------------------------------
// zTracker: Phone Photos does its job, so it can be switched off

/** Asked this session whether to switch zTracker off */
let askedAboutZTracker = false;

/**
 * zTracker's name in SillyTavern's extension list, such as "third-party/SillyTavern-zTracker"; '' if not found.
 * @returns {Promise<string>}
 */
async function findZTrackerName() {
    try {
        const response = await fetch('/api/extensions/discover', { headers: getContext().getRequestHeaders() });
        const list = response.ok ? await response.json() : [];
        const found = (Array.isArray(list) ? list : []).find(item => /ztracker/i.test(String(item?.name ?? '')));
        return found ? String(found.name) : '';
    } catch (error) {
        console.warn(LOG_PREFIX, 'Couldn\'t list the extensions', error);
        return '';
    }
}

/** Switches zTracker off in SillyTavern's extension list; SillyTavern reloads. */
async function switchZTrackerOff() {
    const name = await findZTrackerName();
    if (!name) {
        toastr.warning('zTracker wasn\'t found in your extensions. Switch it off under Extensions → Manage extensions.', TOAST_TITLE);
        return;
    }
    await getContext().executeSlashCommandsWithOptions(`/extension-disable "${name.replace(/"/g, '\\"')}"`);
}

/** While sheets and zTracker are both on, offers once a session to switch zTracker off. */
async function offerToSwitchZTrackerOff() {
    if (askedAboutZTracker || !getSettings().enabled || !isSheetTrackerOn() || !isTrackerOn()) {
        return;
    }
    askedAboutZTracker = true;
    const context = getContext();
    const names = getSheets().map(sheet => sheet.name).join(', ');
    const result = await context.callGenericPopup(
        '<h3>Phone Photos keeps your trackers now</h3>'
        + `<p>They're sheets in Phone Photos (${escapeHtml(names)}): shown in each message, written after every reply, and read by the chat model and pictures, like zTracker's. zTracker's notes in your chats still count.</p>`
        + '<p>zTracker is still on, so it would write them a second time after every reply: twice the cost, and Kyrune busy. Switch zTracker off? SillyTavern reloads.</p>',
        context.POPUP_TYPE.CONFIRM, '', { okButton: 'Switch zTracker off', cancelButton: 'Not now' });
    if (result === (context.POPUP_RESULT?.AFFIRMATIVE ?? 1)) {
        await switchZTrackerOff();
    } else {
        toastr.info('Both write after every reply until zTracker is off. There\'s a button for it under Phone Photos → Sheets.', TOAST_TITLE, { timeOut: 10000 });
    }
}

// ---------------------------------------------------------------------------------------------------------
// The 👁 in the bar: POV, sending a photo, and the sheets, for the latest message

function addEyeButton() {
    if (document.getElementById(EYE_ID)) {
        return;
    }
    const bar = document.getElementById('leftSendForm');
    if (!bar) {
        return;
    }
    const eye = document.createElement('div');
    eye.id = EYE_ID;
    eye.className = 'fa-solid fa-eye interactable';
    eye.title = EYE_TITLE;
    eye.tabIndex = 0;
    bar.append(eye);
}

function closeEyeMenu() {
    document.querySelectorAll('.pp-menu').forEach(menu => menu.remove());
    document.removeEventListener('pointerdown', onPointerOutsideMenu, true);
    document.removeEventListener('keydown', onMenuKey, true);
}

/** @param {PointerEvent} event */
function onPointerOutsideMenu(event) {
    const target = /** @type {Element} */ (event.target);
    if (!target?.closest?.('.pp-menu') && !target?.closest?.(`#${EYE_ID}`)) {
        closeEyeMenu();
    }
}

/** @param {KeyboardEvent} event */
function onMenuKey(event) {
    if (event.key === 'Escape') {
        closeEyeMenu();
    }
}

/**
 * Opens the 👁 menu, for the latest message; a second press closes it.
 * @param {HTMLElement} eye
 */
function toggleEyeMenu(eye) {
    if (document.querySelector('.pp-menu')) {
        closeEyeMenu();
        return;
    }
    const settings = getSettings();
    const lastId = findLastMessageId();
    const replyId = findLastCharacterMessageId();
    /** @type {{ icon: string, text: string, title?: string, action?: () => unknown, header?: boolean }[]} */
    const items = [];
    // A picture of this moment: what you see, or one the character sends (each uses the prompt model and a credit)
    const who = replyId >= 0 ? String(getContext().chat[replyId]?.name || getContext().name2 || 'They') : '';
    if (settings.enabled && (lastId >= 0 || replyId >= 0)) {
        items.push({ icon: 'fa-image', text: 'Picture of this moment', header: true });
    }
    if (settings.enabled && lastId >= 0) {
        items.push({ icon: 'fa-eye', text: 'What you see', title: 'What you see at the latest message, through your own eyes', action: () => makePov(lastId) });
    }
    const narrator = replyId >= 0 && isNarrator(findCharacter(getContext().chat[replyId])?.character);
    if (settings.enabled && replyId >= 0 && narrator) {
        // A story's narrator has no one to send photos: a still of the scene is its picture
        items.push({ icon: 'fa-film', text: 'Scene still', title: 'A wide still of the whole scene, added to the narrator\'s latest message', action: () => sendPhotoForMessage(replyId, { kind: 'frame' }) });
    } else if (settings.enabled && replyId >= 0) {
        items.push(
            { icon: 'fa-camera', text: `${who} sends a photo`, title: 'A photo from their latest message, added to it', action: () => sendPhotoForMessage(replyId, { kind: 'photo' }) },
            { icon: 'fa-mobile-screen', text: `${who} sends a selfie`, title: 'A selfie from their latest message, added to it', action: () => sendPhotoForMessage(replyId, { kind: 'selfie' }) },
            { icon: 'fa-film', text: 'Scene still', title: 'The whole scene from a phone set down to film it, added to their latest message as a frame (wide, upscaled for free)', action: () => sendPhotoForMessage(replyId, { kind: 'frame' }) },
        );
    }
    if (settings.enabled && isSheetTrackerOn() && getSheets().length) {
        items.push({ icon: 'fa-table-list', text: 'Sheets', header: true });
        for (const sheet of getSheets()) {
            const at = sheet.keep === 'chat' ? lastId : (replyId >= 0 ? replyId : lastId);
            if (at < 0) {
                continue;
            }
            const writing = sheetJobs.has(sheetJobKey(getContext().getCurrentChatId(), at, sheet.id));
            items.push({
                icon: sheet.keep === 'chat' ? 'fa-book' : 'fa-clipboard-list',
                text: `${sheet.name}${writing ? ' (being written…)' : ''}`,
                title: sheet.keep === 'chat' ? 'Kept for the whole chat: see, update or edit it' : 'As it stands at the last reply: see, write again or edit it',
                action: () => openSheetViewer(sheet.id, at),
            });
        }
        if (replyId >= 0 && getSheets().some(sheet => sheet.runs === 'reply')) {
            items.push({ icon: 'fa-rotate', text: 'Write the last reply\'s sheets again', title: 'Every sheet written after each reply, for the latest reply', action: () => runReplySheets(replyId) });
        }
    }
    if (settings.enabled) {
        items.push({
            icon: isSheetTrackerOn() ? 'fa-toggle-on' : 'fa-toggle-off',
            // (it read as a state, though tapping it switches every sheet off)
            text: isSheetTrackerOn() ? 'Switch sheets off' : 'Switch sheets on',
            title: 'Phone Photos\' own tracker, in place of zTracker',
            action: () => setSheetTracker(!isSheetTrackerOn()),
        });
    } else {
        items.push({ icon: 'fa-power-off', text: 'Phone Photos is off (Extensions → Phone Photos)', header: true });
    }
    items.push(...storyMenuItems());
    const menu = document.createElement('div');
    menu.className = 'pp-menu';
    for (const item of items) {
        const row = document.createElement('div');
        row.className = item.header ? 'pp-menu-header' : 'pp-menu-item';
        row.title = item.title ?? '';
        row.innerHTML = `<i class="fa-solid ${item.icon} fa-fw"></i><span>${escapeHtml(item.text)}</span>`;
        if (item.action) {
            row.tabIndex = 0;
            const run = () => {
                closeEyeMenu();
                Promise.resolve().then(item.action).catch(error => console.error(LOG_PREFIX, error));
            };
            row.addEventListener('click', run);
            row.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    run();
                }
            });
        }
        menu.append(row);
    }
    document.body.append(menu);
    const rect = eye.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8));
    const below = rect.bottom + 4 + menu.offsetHeight <= window.innerHeight - 8;
    menu.style.left = `${left}px`;
    menu.style.top = `${below ? rect.bottom + 4 : Math.max(8, rect.top - menu.offsetHeight - 4)}px`;
    document.addEventListener('pointerdown', onPointerOutsideMenu, true);
    document.addEventListener('keydown', onMenuKey, true);
}

/**
 * Turns the sheets on or off, from the 👁 or the settings.
 * @param {boolean} on
 */
function setSheetTracker(on) {
    getSettings().tracker.enabled = on;
    getContext().saveSettingsDebounced();
    $('#pp_tracker_enabled').prop('checked', on);
    updateTrackerBlock();
    updateSheetPrompt();
    renderAllSheets();
    if (on) {
        offerToSwitchZTrackerOff().catch(error => console.error(LOG_PREFIX, error));
    }
}

// ---------------------------------------------------------------------------------------------------------
// Making pictures

/**
 * Whether zTracker is installed and switched on in SillyTavern's extension list. Its settings stay behind
 * when it's switched off, but then no notes come, so pictures don't wait for them.
 * @returns {boolean}
 */
function isTrackerOn() {
    const { extensionSettings } = getContext();
    const disabled = Array.isArray(extensionSettings.disabledExtensions) ? extensionSettings.disabledExtensions : [];
    return !!getTrackerModules(extensionSettings.zTracker) && !disabled.some(name => /ztracker/i.test(String(name)));
}

/**
 * The zTracker modules whose notes pictures use: none when zTracker's notes are turned off here or zTracker is off.
 * @returns {import('./lib.js').TrackerModule[]}
 */
function getPictureModules() {
    const settings = getSettings();
    if (isSheetTrackerOn()) {
        // A sheet kept with each reply describes a moment; one kept for the whole chat holds throughout
        return getSheets().filter(sheet => sheet.pictures)
            .map(sheet => ({ id: sheet.id, name: sheet.name, auto: sheet.keep === 'message', direction: 'responses', skipFirst: 0 }));
    }
    if (!settings.useTracker || !isTrackerOn()) {
        return [];
    }
    return getTrackerModules(getContext().extensionSettings.zTracker)?.filter(module => usesTrackerModule(module, settings.trackerModules)) ?? [];
}

/**
 * Makes sure a message's sheets are there before a picture's prompt is written from them (see checkSheets). With
 * sheets off, zTracker's notes are read as they are: Phone Photos no longer waits for zTracker or runs its modules.
 * @param {number} messageId
 * @param {string} chatId
 * @param {{ onStage?: (stage: string) => void }} [options]
 * @returns {Promise<string | null>} null when pictures can go ahead; '' when the chat changed; otherwise why not
 */
async function checkTracker(messageId, chatId, options = {}) {
    return isSheetTrackerOn() ? checkSheets(messageId, chatId, options) : null;
}

/** Tracker checks running, by chat and message: a picture tapped meanwhile shares the running check */
const checking = new Map();

/**
 * checkTracker, once at a time per message, so tapping two pictures in one message doesn't start zTracker twice.
 * @param {number} messageId
 * @param {string} chatId
 * @param {{ onStage?: (stage: string) => void }} [options]
 * @returns {Promise<string | null>}
 */
function checkTrackerOnce(messageId, chatId, options = {}) {
    const key = `${chatId}|${messageId}`;
    if (!checking.has(key)) {
        checking.set(key, checkTracker(messageId, chatId, options).finally(() => checking.delete(key)));
    } else {
        options.onStage?.('Waiting for the sheets…');
    }
    return checking.get(key);
}

/** Phone Photos switched off: nothing is drawn or written, whatever asks (a command, the wand); says so */
function isSwitchedOff() {
    if (getSettings().enabled) {
        return false;
    }
    toastr.info('Phone Photos is switched off: switch it on in its settings first.', TOAST_TITLE);
    return true;
}

/**
 * Makes pictures for a message's markers, one at a time.
 * @param {number} messageId
 * @param {{ keys?: string[] | null, kinds?: Record<string, boolean> | null, limit?: number, promptOverride?: string }} [options]
 *   keys: only these markers (made again even if they already have a picture);
 *   otherwise every marker without a picture, filtered by kinds and capped at limit.
 *   promptOverride: use this exact prompt (from the ✎ editor); otherwise a new prompt is written.
 * @returns {Promise<number>} How many pictures were attached
 */
async function generatePhotos(messageId, { keys = null, kinds = null, limit = Infinity, promptOverride = '' } = {}) {
    if (isSwitchedOff()) {
        return 0;
    }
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
    // An edited prompt (✎) is used as it is, so it doesn't need the notes
    let checked = !!promptOverride.trim();
    for (const marker of targets) {
        // Another chat, or the message gone or swiped: the rest of its markers aren't drawn (each costs a credit)
        const now = getContext();
        if (now.getCurrentChatId() !== chatId || now.chat[messageId] !== message || (message.swipe_id ?? 0) !== swipeId) {
            break;
        }
        const pendingKey = getPendingKey(chatId, messageId, marker.key);
        if (pending.has(pendingKey)) {
            continue;
        }
        const job = startJob(pendingKey);
        refreshMessage(messageId, chatId);

        let picture = null;
        let stop = false;
        try {
            // The prompt is written from zTracker's notes for this message: none is made without them
            if (!checked) {
                checked = true;
                const problem = await checkTrackerOnce(messageId, chatId, { onStage: stage => setStage(job, stage) });
                if (problem !== null) {
                    stop = true;
                    if (problem) {
                        toastr.warning(problem, TOAST_TITLE, { timeOut: 20000, extendedTimeOut: 10000 });
                    }
                }
            }
            if (!stop) {
                picture = await requestPicture(marker, message, { promptOverride, onStage: stage => setStage(job, stage) });
            }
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
            if (picture.outfits) {
                renderCards();
            }
        } else if (picture) {
            toastr.info('The picture is in the character\'s gallery, but the chat changed before it could be attached.', TOAST_TITLE);
        }

        refreshMessage(messageId, chatId);
        if (stop) {
            break;
        }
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
    // Greetings are skipped so opening or re-rolling a chat never spends credits or changes them on its own
    if (!settings.enabled || type === 'first_message') {
        return;
    }
    const id = Number(messageId);
    // The sheets that follow every reply start now; pictures and the next reply wait for them
    const message = getContext().chat[id];
    if (isSheetTrackerOn() && SHEET_REPLY_TYPES.has(type) && message && !message.is_user && !message.is_system) {
        if (isTrackerOn()) {
            warnOnce('both-trackers', 'zTracker is still on, so it and Phone Photos both write notes after each reply. Switch zTracker off under Extensions, or turn off Keep sheets in Phone Photos.');
        }
        runReplySheets(id).catch(error => console.error(LOG_PREFIX, error));
    }
    // Let SillyTavern finish rendering the message first
    setTimeout(async () => {
        try {
            // A photo the message only tells of gets its marker first, so it's made with the others
            await catchSentPhoto(id);
            if (settings.autoGenerate) {
                await generatePhotos(id, { kinds: settings.autoKinds, limit: Number(settings.maxPerMessage) || 0 });
            }
        } catch (error) {
            console.error(LOG_PREFIX, error);
        }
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
    // Generate and ↻ write a new prompt from the scene as it is now; ✎ is for keeping or changing the saved one
    const making = key === POV_KEY ? makePov(messageId) : generatePhotos(messageId, { keys: [key] });
    making.catch(error => console.error(LOG_PREFIX, error));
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
    const enlarged = document.createElement('img');
    enlarged.src = image.getAttribute('src') ?? '';
    enlarged.alt = image.getAttribute('alt') ?? '';
    enlarged.classList.add('img_enlarged');
    const holder = document.createElement('div');
    holder.classList.add('img_enlarged_holder');
    holder.append(enlarged);
    const container = document.createElement('div');
    container.classList.add('img_enlarged_container');
    // The picture alone: its description under it covered half the screen on a phone (the user's call); it's still
    // under the picture in the chat
    container.append(holder);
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
        + 'Click Make again to make a new picture with this prompt, as it is or changed (spends a credit). Clear it to have a new prompt written, as ↻ does.'
        + (photo?.intent ? `<br><small>Why it was sent: ${escapeHtml(photo.intent)}</small>` : '')
        + (photo?.kind === 'pov' && photo.doing ? `<br><small>You're doing: ${escapeHtml(photo.doing)}</small>` : '')
        + (photo?.kind === 'pov' ? `<br><small>You see: ${escapeHtml(photo.description ?? '')}</small>` : '')
        + (photo?.negative ? `<br><small>Negative: ${escapeHtml(photo.negative)}</small>` : '')
        + '</p>';
    const result = await context.callGenericPopup(intro, context.POPUP_TYPE.INPUT, photo?.prompt ?? '', { rows: 8, wide: true, leftAlign: true, okButton: 'Make again', cancelButton: 'Cancel' });
    if (result === null || result === false || result === undefined) {
        return;
    }
    if (key === POV_KEY) {
        await makePov(messageId, { promptOverride: String(result) });
        return;
    }
    await generatePhotos(messageId, { keys: [key], promptOverride: String(result) });
}

// ---------------------------------------------------------------------------------------------------------
// Settings panel

/**
 * A drawer-header click handler that runs only when the drawer opens: the panel's sections are drawers too, and
 * closing one needs nothing reloaded.
 * @param {() => unknown} handler
 */
function whenOpening(handler) {
    return function () {
        // SillyTavern flips the icon to "up" as the drawer opens; read it once that click has been handled
        setTimeout(() => {
            if ($(this).find('.inline-drawer-icon').first().hasClass('up')) {
                handler();
            }
        }, 0);
    };
}

function updateSourceBlock() {
    const isKyrune = getSettings().source === 'kyrune';
    $('#pp_kyrune_block').toggle(isKyrune);
    $('#pp_lora_block').toggle(isKyrune);
    $('#pp_upscale_block').toggle(isKyrune);
    $('#pp_sampling_block').toggle(isKyrune);
    $('#pp_imagegen_help').toggle(!isKyrune);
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
    const sourceOptions = Object.entries(SOURCES).map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('');

    const html = `
    <div class="phone-photos-settings">
        <div class="inline-drawer">
            <div id="pp_main_toggle" class="inline-drawer-toggle inline-drawer-header">
                <b>Phone Photos</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
        <div class="inline-drawer pp-section">
            <div class="inline-drawer-toggle inline-drawer-header pp-section-header">
                <b>General</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-up up"></div>
            </div>
            <div class="inline-drawer-content" style="display: block;">
                <label class="checkbox_label" for="pp_enabled" title="Off: no pictures, sheets, nudges or photo catching, and the 👁 and commands do nothing">
                    <input type="checkbox" id="pp_enabled" ${settings.enabled ? 'checked' : ''}>
                    <span>Phone Photos on: pictures in place of [📷 …] markers, sheets, and photos sent on their own</span>
                </label>
                <label class="checkbox_label" for="pp_auto">
                    <input type="checkbox" id="pp_auto" ${settings.autoGenerate ? 'checked' : ''}>
                    <span>Make pictures automatically for new messages</span>
                </label>
                <div class="pp_kinds">${kindCheckboxes}</div>
                <label for="pp_max"><small>Most pictures made automatically per message</small></label>
                <input type="number" id="pp_max" class="text_pole" min="0" max="20" step="1" value="${Number(settings.maxPerMessage)}">
                <label class="checkbox_label" for="pp_catch_photos" title="When a new message says a photo was sent but has no [📷 …] marker for it, the prompt model writes one where it's sent, from what the message says the photo shows">
                    <input type="checkbox" id="pp_catch_photos" ${settings.catchPhotos ? 'checked' : ''}>
                    <span>Add the photo when a message only tells of sending one (characters who send photos on their own)</span>
                </label>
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
            </div>
        </div>
        <div class="inline-drawer pp-section">
            <div class="inline-drawer-toggle inline-drawer-header pp-section-header">
                <b>Kyrune and model</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label for="pp_source"><small>Picture source</small></label>
                <select id="pp_source" class="text_pole">${sourceOptions}</select>
                <div id="pp_kyrune_block">
                    <label for="pp_kyrune_key"><small>Kyrune key</small></label>
                    <div class="pp_key_row">
                        <input type="password" id="pp_kyrune_key" class="text_pole" autocomplete="off" placeholder="kyr_…" value="${escapeHtml(settings.kyruneKey)}">
                        <div id="pp_kyrune_refresh" class="menu_button fa-solid fa-rotate" title="Reload Kyrune's model list"></div>
                    </div>
                    <small id="pp_kyrune_status" class="pp_help"></small>
                    <small class="pp_help">Saved in your SillyTavern settings and sent only to kyrune.red.</small>
                </div>
                <label for="pp_model"><small>Model</small></label>
                <select id="pp_model" class="text_pole"></select>
                <div id="pp_sampling_block">
                    <small class="pp_help">How Kyrune draws with the model above, as its page recommends; saved per model. Empty: Kyrune's default (${KYRUNE_SAMPLING_DEFAULTS.steps} steps, CFG ${KYRUNE_SAMPLING_DEFAULTS.cfg}, scheduler ${KYRUNE_SAMPLING_DEFAULTS.scheduler}).</small>
                    <div class="pp_sampling_fields">
                        <label class="pp_lora_field"><small>Steps</small><input type="number" id="pp_steps" class="text_pole pp_sampling" data-field="steps" min="1" max="100" step="1" placeholder="${KYRUNE_SAMPLING_DEFAULTS.steps}"></label>
                        <label class="pp_lora_field"><small>CFG</small><input type="number" id="pp_cfg" class="text_pole pp_sampling" data-field="cfg" min="0.5" max="30" step="0.1" placeholder="${KYRUNE_SAMPLING_DEFAULTS.cfg}"></label>
                        <label class="pp_lora_field"><small>Sampler</small><input type="text" id="pp_sampler" class="text_pole pp_sampling" data-field="sampler" list="pp_sampler_list" placeholder="Kyrune's"></label>
                        <label class="pp_lora_field"><small>Scheduler</small><input type="text" id="pp_scheduler" class="text_pole pp_sampling" data-field="scheduler" list="pp_scheduler_list" placeholder="${KYRUNE_SAMPLING_DEFAULTS.scheduler}"></label>
                    </div>
                    <small id="pp_sampling_preset" class="pp_help"></small>
                    <datalist id="pp_sampler_list">${['euler', 'euler_ancestral', 'er_sde', 'res_multistep', 'dpmpp_2m', 'dpmpp_2m_sde', 'dpmpp_sde', 'uni_pc', 'ddim'].map(name => `<option value="${name}"></option>`).join('')}</datalist>
                    <datalist id="pp_scheduler_list">${['simple', 'sgm_uniform', 'beta', 'normal', 'karras', 'exponential', 'linear_quadratic'].map(name => `<option value="${name}"></option>`).join('')}</datalist>
                </div>
                <label for="pp_style"><small>Model type: how prompts are written. Set it to match the model.</small></label>
                <select id="pp_style" class="text_pole">${styleOptions}</select>
                <div id="pp_lora_block">
                        <label for="pp_lora_pick"><small>LoRAs <span id="pp_lora_arch"></span></small></label>
                        <div class="pp_key_row">
                            <select id="pp_lora_pick" class="text_pole"></select>
                            <div id="pp_lora_add" class="menu_button fa-solid fa-plus" title="Add this LoRA"></div>
                        </div>
                        <div id="pp_lora_list"></div>
                        <small class="pp_help">A LoRA goes into every picture, or, with tags under "Use when the prompt has", only into those whose prompt has one of them (standing sex, against wall). Only those for the picture's model architecture are used, at most ${KYRUNE_MAX_LORAS} a picture. LoRAs you upload on kyrune.red show up here under Yours.</small>
                    </div>
                <div id="pp_upscale_block">
                <label for="pp_upscale"><small>Upscale with Kyrune (twice the size, sharper detail, 2 credits a picture)</small></label>
                <select id="pp_upscale" class="text_pole">
                    <option value="off" ${settings.upscale === 'off' ? 'selected' : ''}>Off</option>
                    <option value="propped" ${settings.upscale === 'propped' ? 'selected' : ''}>Photos from a phone set down (people small in the room)</option>
                    <option value="all" ${settings.upscale === 'all' ? 'selected' : ''}>Every picture</option>
                </select>
                </div>
                <label class="checkbox_label" for="pp_style_quality">
                    <input type="checkbox" id="pp_style_quality" ${settings.styleQuality ? 'checked' : ''}>
                    <span>Use the model type's quality tags and negative prompt</span>
                </label>
                <div id="pp_style_tags_block">
                    <label for="pp_quality"><small>Quality tags for <span class="pp_style_name"></span>: first in every prompt</small></label>
                    <input type="text" id="pp_quality" class="text_pole">
                    <label for="pp_negative"><small>Negative prompt for <span class="pp_style_name"></span></small></label>
                    <textarea id="pp_negative" class="text_pole textarea_compact" rows="3"></textarea>
                    <div class="pp_buttons">
                        <div id="pp_style_reset" class="menu_button" title="Put back this model type's default quality tags and negative prompt">Reset to defaults</div>
                    </div>
                </div>
                <label class="checkbox_label" for="pp_rating_tags">
                    <input type="checkbox" id="pp_rating_tags" ${settings.ratingTags ? 'checked' : ''}>
                    <span>Add a rating tag from what each picture shows (general, sensitive, nsfw, explicit), after the quality tags</span>
                </label>
                <label for="pp_style_tags"><small>Style tags: added to every picture, after the quality tags (e.g. semi-realistic, photorealistic)</small></label>
                <input type="text" id="pp_style_tags" class="text_pole" value="${escapeHtml(settings.styleTags)}">
                <small id="pp_imagegen_help" class="pp_help">Uses Image Generation's current source and settings. With the quality tags on, they replace its common prompt prefix and negative prompt for these pictures.</small>
            </div>
        </div>
        <div class="inline-drawer pp-section">
            <div class="inline-drawer-toggle inline-drawer-header pp-section-header">
                <b>Prompts</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label" for="pp_prompt_writer">
                    <input type="checkbox" id="pp_prompt_writer" ${settings.promptWriter ? 'checked' : ''}>
                    <span>Write each picture's prompt from the cards and the scene</span>
                </label>
                <label for="pp_prompt_profile"><small>Prompt model: the connection that writes prompts and photo descriptions</small></label>
                <select id="pp_prompt_profile" class="text_pole"></select>
                <div id="pp_ztracker_block">
                    <label class="checkbox_label" for="pp_use_tracker">
                        <input type="checkbox" id="pp_use_tracker" ${settings.useTracker ? 'checked' : ''}>
                        <span>Use zTracker's notes</span>
                    </label>
                    <div id="pp_tracker_modules" class="pp_tracker_modules"></div>
                </div>
                <small class="pp_help">
                    How people look comes from the character's card, the lorebook entries for anyone named or present, your persona, and a body sheet if you keep one.
                    Clothes, place, time, pose and expressions come from the photo's description, the latest sheets (or zTracker's notes) and the last ${LIMITS.recentMessages} messages.
                    While a message's sheets are being written, its pictures wait for them; if they don't come, no picture is made.
                    A photo shows only what happened up to it in its message.
                    Put anything that must stay the same in every picture (hair, eyes, build, chest, tattoos) in the card's description or the person's lorebook entry.
                </small>
${tagFields}
            </div>
        </div>
        <div class="inline-drawer pp-section">
            <div class="inline-drawer-toggle inline-drawer-header pp-section-header">
                <b>Sheets</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <label class="checkbox_label" for="pp_tracker_enabled">
                    <input type="checkbox" id="pp_tracker_enabled" ${settings.tracker.enabled ? 'checked' : ''}>
                    <span>Keep sheets: Phone Photos' own tracker, in place of zTracker. The model keeps notes on the scene and the people, shown in each message and read by the chat model and pictures</span>
                </label>
                <div id="pp_tracker_block">
                    <div id="pp_tracker_warning" class="pp_ztracker_warning">
                        <small id="pp_tracker_warning_text" class="pp_help pp_warning"></small>
                        <div id="pp_ztracker_off" class="menu_button" title="Switch zTracker off in SillyTavern's extensions; SillyTavern reloads">Switch zTracker off</div>
                    </div>
                    <label for="pp_tracker_profile"><small>Model that writes the sheets</small></label>
                    <select id="pp_tracker_profile" class="text_pole"></select>
                    <label class="checkbox_label" for="pp_tracker_inject">
                        <input type="checkbox" id="pp_tracker_inject" ${settings.tracker.inject ? 'checked' : ''}>
                        <span>The chat model reads the latest sheets, after the message they're for</span>
                    </label>
                    <label for="pp_tracker_depth"><small>How far up the chat they go: messages from the end (0: after the last one)</small></label>
                    <input type="number" id="pp_tracker_depth" class="text_pole" min="0" max="20" step="1" value="${Math.max(0, Number(settings.tracker.depth) || 0)}">
                    <label for="pp_sheet_select"><small>Sheet</small></label>
                    <div class="pp_key_row">
                        <select id="pp_sheet_select" class="text_pole"></select>
                        <div id="pp_sheet_add" class="menu_button fa-solid fa-plus" title="Add a sheet"></div>
                        <div id="pp_sheet_delete" class="menu_button fa-solid fa-trash-can" title="Delete this sheet (what it wrote stays in your chats)"></div>
                    </div>
                    <div id="pp_sheet_fields" class="pp_sheet_fields"></div>
                    <div class="pp_buttons">
                        <div id="pp_sheet_import" class="menu_button" title="Make sheets from zTracker's switched-on modules; a sheet made from the same module before is replaced">Import zTracker's modules</div>
                        <div id="pp_sheet_looks" class="menu_button" title="The sheet pictures take everyone's looks from, per chat">Add the Looks sheet</div>
                    </div>
                    <small class="pp_help">
                        A sheet written after every reply is kept with that reply (and its swipe), and the next reply waits for it.
                        A sheet kept for the whole chat, like a body sheet, is written when you ask, from the 👁 in the bar, and stays until you write it again.
                        The Looks sheet is also written when a picture needs someone it doesn't have yet, and pictures take everyone's looks from it.
                        Each message shows its sheets above its text: ↻ writes one again, ✎ edits it in a form, and its name folds it.
                        If writing one fails, the last one still counts. zTracker's notes in your chats count until a sheet writes its own.
                    </small>
                </div>
            </div>
        </div>
        <div class="inline-drawer pp-section">
            <div class="inline-drawer-toggle inline-drawer-header pp-section-header">
                <b>Characters</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <small class="pp_help">
                    A card added here gets a base prompt written from it: how that character always looks.
                    It goes into every picture they're in, word for word, so they look the same each time. Edit it if something's off.
                    A card can carry its own picture tags (data.extensions.phone_photos.base, and .people for its side characters), and then those are used as they are.
                    Its base can also have avoid, tags that go into the negative prompt (and out of the prompt) whenever that character is in a picture and no other woman is.
                    You get one too, from your persona, when a picture shows you; so do a card's side characters from its lorebook when a picture names them.
                    With the Looks sheet (under Sheets), each chat keeps everyone's looks in tags, starting from these base prompts and filling in what they leave out
                    (chest size from a body sheet, say). Pictures take from it only that: a base prompt is never overridden.
                    It also keeps people made up in the roleplay, who have no base prompt and take their whole look from it.
                    Their outfit is tracked per chat: each picture saves what they wear, and the next one starts from it, changing only what the story changes.
                </small>
                <label class="checkbox_label" for="pp_auto_cards">
                    <input type="checkbox" id="pp_auto_cards" ${settings.autoCards ? 'checked' : ''}>
                    <span>Add the people in pictures on their own, when they're first in one: the open card or a group's members, you, and the side characters in their lorebook</span>
                </label>
                <input type="search" id="pp_card_search" class="text_pole" placeholder="Search your cards to add one…" autocomplete="off">
                <div id="pp_card_results" class="pp_card_results"></div>
                <div id="pp_cards" class="pp_cards"></div>
                <div class="pp_buttons">
                    <div id="pp_cards_reset" class="menu_button" title="Forget every character's base prompt and Undressed looks, you and side characters included, and any you removed: each is written afresh from their card the next time a picture needs them">Remove every character</div>
                </div>

                <div id="pp_character_block" class="pp_character_block">
                    <h4 id="pp_character_title">This character's pictures</h4>
                    <label for="pp_frequency"><small>Sending photos on their own: they're told how to send one with each reply (saved on the card; characters you add above by hand start at Sometimes)</small></label>
                    <select id="pp_frequency" class="text_pole">
                        <option value="off">Off</option>
                        <option value="sometimes">Sometimes: when it fits, nudged when none of their last ${NUDGE_LOOKBACK} messages had one</option>
                        <option value="often">Often: whenever there's something to show</option>
                    </select>
                    <label for="pp_character_model"><small>Model</small></label>
                    <select id="pp_character_model" class="text_pole"></select>
                    <label for="pp_character_style"><small>Model type</small></label>
                    <select id="pp_character_style" class="text_pole"><option value="">Same as above</option>${styleOptions}</select>
                </div>
            </div>
        </div>
                <div id="pp_story_mount"></div>
                <small class="pp_help"><code>/phonephotos</code> makes the missing pictures in the last message; <code>/sendphoto kind=photo|selfie|frame</code> has the character send one; <code>/pov</code> shows what you see.</small>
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
    $('#pp_catch_photos').on('input', function () {
        settings.catchPhotos = !!$(this).prop('checked');
        save();
    });
    $('.pp_auto_kind').on('input', function () {
        settings.autoKinds[$(this).data('kind')] = !!$(this).prop('checked');
        save();
    });
    $('#pp_max').on('input', function () {
        // (an emptied field mid-edit saved 0, no pictures at all)
        if (String($(this).val() ?? '').trim() === '') {
            return;
        }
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

    $('#pp_source').val(settings.source).on('change', function () {
        settings.source = SOURCES[String($(this).val())] ? String($(this).val()) : 'imagegen';
        save();
        updateSourceBlock();
        refreshModelLists();
    });
    updateSourceBlock();
    let keyTimer = null;
    $('#pp_kyrune_key').on('input', function () {
        settings.kyruneKey = String($(this).val() ?? '').trim();
        save();
        clearTimeout(keyTimer);
        keyTimer = setTimeout(() => loadKyruneLists(true).finally(updateModelSelects), 800);
    });
    $('#pp_kyrune_refresh').on('click', () => loadKyruneLists(true).finally(updateModelSelects));
    $('#pp_model').on('change', function () {
        settings.model = String($(this).val() ?? '');
        save();
        renderLoraBlock();
        fillSamplingFields();
    });
    // Steps, CFG, sampler and scheduler for the model chosen above; a model with them all empty keeps no entry
    const fillSamplingFields = () => {
        const entry = settings.samplingByModel[settings.model || ''] ?? {};
        // An empty field shows what the picture gets: the model's preset, else Kyrune's default
        const { preset } = getModelSamplingParts(settings.model);
        $('.pp_sampling').each(function () {
            const field = $(this).data('field');
            $(this).val(String(entry[field] ?? ''));
            const fallback = preset?.choice[field] ?? KYRUNE_SAMPLING_DEFAULTS[field];
            $(this).attr('placeholder', String(fallback || 'Kyrune\'s'));
        });
        $('#pp_sampling_preset').text(preset
            ? `Preset for ${preset.label}: ${Object.entries(preset.choice).map(([key, value]) => `${key} ${value}`).join(', ')}. Type in a field to change it.`
            : '');
    };
    $('.pp_sampling').on('input', function () {
        const id = settings.model || '';
        const entry = { ...(settings.samplingByModel[id] ?? {}), [$(this).data('field')]: String($(this).val() ?? '').trim() };
        if (Object.values(entry).every(value => value === '')) {
            delete settings.samplingByModel[id];
        } else {
            settings.samplingByModel[id] = entry;
        }
        save();
    });
    fillSamplingFields();
    $('#pp_model').on('pp:models', fillSamplingFields);
    $('#pp_lora_add').on('click', () => {
        const lora = (kyruneLoras ?? []).find(item => item.id === String($('#pp_lora_pick').val() ?? ''));
        if (!lora || settings.loras.some(item => item.id === lora.id)) {
            return;
        }
        // One with a built-in use comes with it; the rest with Kyrune's strength, for every picture
        const preset = findLoraPreset(lora.name, lora.architecture);
        settings.loras.push({ id: lora.id, name: lora.name, architecture: lora.architecture, category: lora.category,
            strength: preset?.strength ?? lora.strength, when: preset?.when ?? '', add: preset?.add ?? '' });
        settings.lorasRemoved = settings.lorasRemoved.filter(id => id !== lora.id);
        save();
        renderLoraBlock();
    });
    $('#pp_lora_list').on('input', 'input', function () {
        const lora = settings.loras[Number($(this).closest('.pp_lora_row').attr('data-index'))];
        if (!lora) {
            return;
        }
        if ($(this).hasClass('pp_lora_strength')) {
            lora.strength = loraStrength($(this).val());
        } else if ($(this).hasClass('pp_lora_when')) {
            lora.when = String($(this).val() ?? '');
        } else if ($(this).hasClass('pp_lora_add')) {
            lora.add = String($(this).val() ?? '');
        }
        save();
    });
    $('#pp_lora_list').on('click', '.pp_lora_remove', function () {
        const [removed] = settings.loras.splice(Number($(this).closest('.pp_lora_row').attr('data-index')), 1);
        // One with a built-in use isn't put back by itself
        if (removed?.id && !settings.lorasRemoved.includes(removed.id)) {
            settings.lorasRemoved.push(removed.id);
        }
        save();
        renderLoraBlock();
    });
    // The quality and negative fields show the model type selected above
    const fillStyleFields = () => {
        const style = chooseStyle('', settings.promptStyle);
        const tags = getStyleTags(style, settings.styleOverrides);
        $('.phone-photos-settings .pp_style_name').text(STYLE_PRESETS[style].label);
        $('#pp_quality').val(tags.quality);
        $('#pp_negative').val(tags.negative);
        $('#pp_style_tags_block').toggle(!!settings.styleQuality);
    };
    const saveStyleFields = () => {
        const style = chooseStyle('', settings.promptStyle);
        settings.styleOverrides[style] = { quality: String($('#pp_quality').val() ?? ''), negative: String($('#pp_negative').val() ?? '') };
        save();
    };
    $('#pp_style').val(chooseStyle('', settings.promptStyle)).on('change', function () {
        settings.promptStyle = chooseStyle('', String($(this).val()));
        save();
        fillStyleFields();
        renderCards();
    });
    $('#pp_style_quality').on('input', function () {
        settings.styleQuality = !!$(this).prop('checked');
        save();
        fillStyleFields();
    });
    $('#pp_quality, #pp_negative').on('input', saveStyleFields);
    $('#pp_style_reset').on('click', () => {
        delete settings.styleOverrides[chooseStyle('', settings.promptStyle)];
        save();
        fillStyleFields();
    });
    fillStyleFields();
    $('#pp_style_tags').on('input', function () {
        settings.styleTags = String($(this).val() ?? '');
        save();
    });
    $('#pp_rating_tags').on('input', function () {
        settings.ratingTags = !!$(this).prop('checked');
        save();
    });

    $('#pp_prompt_writer').on('input', function () {
        settings.promptWriter = !!$(this).prop('checked');
        save();
    });
    $('#pp_use_tracker').on('input', function () {
        settings.useTracker = !!$(this).prop('checked');
        save();
        renderTrackerModules();
    });
    $('#pp_auto_cards').on('input', function () {
        settings.autoCards = !!$(this).prop('checked');
        save();
    });
    renderTrackerModules();
    try {
        getContext().ConnectionManagerRequestService.handleDropdown('#pp_prompt_profile', promptProfileId(), (profile) => {
            settings.promptProfile = profile?.id ?? '';
            settings.promptProfileName = profile?.name ?? '';
            save();
        });
        $('#pp_prompt_profile option[value=""]').text('Same as the chat').removeAttr('data-i18n');
    } catch (error) {
        // Connection Manager is turned off: only the chat's connection is available
        $('#pp_prompt_profile').empty().append($('<option>').val('').text('Same as the chat (turn on Connection Manager for more)')).prop('disabled', true);
    }
    try {
        getContext().ConnectionManagerRequestService.handleDropdown('#pp_tracker_profile', trackerProfileId(), (profile) => {
            settings.tracker.profile = profile?.id ?? '';
            settings.tracker.profileName = profile?.name ?? '';
            save();
        });
        $('#pp_tracker_profile option[value=""]').text('Same as the prompt model').removeAttr('data-i18n');
    } catch (error) {
        $('#pp_tracker_profile').empty().append($('<option>').val('').text('Same as the prompt model')).prop('disabled', true);
    }
    $('#pp_tracker_enabled').on('input', function () {
        setSheetTracker(!!$(this).prop('checked'));
    });
    $('#pp_ztracker_off').on('click', () => switchZTrackerOff().catch(error => console.error(LOG_PREFIX, error)));
    $('#pp_tracker_depth').on('input', function () {
        if (String($(this).val() ?? '').trim() === '') {
            return;
        }
        const value = Number($(this).val());
        settings.tracker.depth = Number.isFinite(value) ? Math.min(20, Math.max(0, Math.round(value))) : 1;
        save();
        updateSheetPrompt();
    });
    $('#pp_tracker_inject').on('input', function () {
        settings.tracker.inject = !!$(this).prop('checked');
        save();
        updateSheetPrompt();
    });
    $('#pp_sheet_select').on('change', () => renderSheetFields());
    $('#pp_sheet_add').on('click', () => {
        const sheet = normalizeSheet({ ...structuredClone(STARTER_SHEET), id: `sheet-${Date.now().toString(36)}`, name: 'New sheet', header: 'New sheet:' });
        settings.sheets.push(sheet);
        save();
        renderSheetFields(sheet.id);
        renderAllSheets();
    });
    $('#pp_sheet_delete').on('click', async () => {
        const sheet = getSheet(String($('#pp_sheet_select').val() ?? ''));
        if (!sheet) {
            return;
        }
        const sure = await getContext().callGenericPopup(`Delete the sheet "${escapeHtml(sheet.name)}"? What it wrote stays in your chats.`, getContext().POPUP_TYPE.CONFIRM);
        if (sure) {
            settings.sheets = settings.sheets.filter(item => item !== sheet);
            save();
            renderSheetFields();
            renderAllSheets();
        }
    });
    $('#pp_sheet_looks').on('click', () => {
        const sheet = addLooksSheet(settings);
        if (sheet) {
            save();
            renderSheetFields(sheet.id);
            renderAllSheets();
        }
    });
    $('#pp_sheet_import').on('click', async () => {
        const imported = importZTrackerSheets(settings);
        if (!imported) {
            toastr.warning('zTracker has no switched-on modules to import.', TOAST_TITLE);
            return;
        }
        // (it replaced sheets made from the same module before, edits and all, without asking)
        const replaced = imported.filter(sheet => settings.sheets.some(item => item.id === sheet.id)).map(sheet => sheet.name);
        if (replaced.length) {
            const context = getContext();
            const sure = await context.callGenericPopup(`<p>This replaces ${replaced.length === 1 ? 'a sheet' : 'sheets'} made from zTracker before, with any edits to ${replaced.length === 1 ? 'it' : 'them'}: ${escapeHtml(replaced.join(', '))}.</p>`,
                context.POPUP_TYPE.CONFIRM, '', { okButton: 'Replace', cancelButton: 'Cancel' });
            if (!sure) {
                return;
            }
        }
        for (const sheet of imported) {
            const at = settings.sheets.findIndex(item => item.id === sheet.id);
            if (at >= 0) {
                settings.sheets[at] = sheet;
            } else {
                settings.sheets.push(sheet);
            }
        }
        save();
        renderSheetFields(imported[0].id);
        renderAllSheets();
        toastr.success(`Imported ${imported.map(sheet => sheet.name).join(', ')}.`, TOAST_TITLE);
    });
    updateTrackerBlock();
    renderSheetFields();

    $('#pp_upscale').on('change', function () {
        settings.upscale = ['off', 'propped', 'all'].includes(String($(this).val())) ? String($(this).val()) : 'propped';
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

    $('#pp_frequency').on('change', onFrequencyChange);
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
        renderCards();
    });

    $('#pp_card_search').on('input', renderCardResults);
    // Every character forgotten at once, to have them written afresh from their cards (each is added again on its
    // own the next time a picture needs them, unlike one removed by hand)
    $('#pp_cards_reset').on('click', async () => {
        const count = Object.keys(settings.basePrompts).length;
        if (!count) {
            toastr.info('There are no characters to remove.', TOAST_TITLE);
            return;
        }
        const context = getContext();
        const sure = await context.callGenericPopup(`<p>Remove all ${count} characters (you and side characters included)? Each is written afresh from their card the next time a picture needs them. Each chat's Looks sheet stays: write it again with ↻ in a message for fresh looks there too.</p>`,
            context.POPUP_TYPE.CONFIRM, '', { okButton: 'Remove all', cancelButton: 'Cancel' });
        if (!sure) {
            return;
        }
        settings.basePrompts = {};
        settings.removedCards = {};
        context.saveSettingsDebounced();
        renderCards();
        renderCardResults();
        onCardsChanged();
        toastr.success(`Removed ${count} characters.`, TOAST_TITLE);
    });
    renderCards();
}

function registerCommand() {
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, SlashCommandNamedArgument, ARGUMENT_TYPE } = getContext();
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
        callback: async (args, value) => {
            const text = String(value ?? '').trim();
            const messageId = text === '' ? findLastCharacterMessageId() : Number(text);
            if (!Number.isInteger(messageId) || !getContext().chat[messageId]) {
                toastr.warning('No such message.', TOAST_TITLE);
                return '';
            }
            const kind = String(args?.kind ?? '').trim().toLowerCase();
            await sendPhotoForMessage(messageId, { kind: ['photo', 'selfie', 'frame'].includes(kind) ? kind : '' });
            return '';
        },
        ...(SlashCommandNamedArgument ? {
            namedArgumentList: [SlashCommandNamedArgument.fromProps({
                name: 'kind',
                description: 'photo, selfie or frame (a wide still of the whole scene from a phone set down); empty: the model chooses',
                typeList: [ARGUMENT_TYPE.STRING],
                enumList: ['photo', 'selfie', 'frame'],
                isRequired: false,
            })],
        } : {}),
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'message ID (default: the last character message)',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: false,
            }),
        ],
        helpString: 'The character sends a photo from the moment of a message: the prompt model writes the description, it is added to the message, and the picture is made.',
    }));

    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'pov',
        callback: async (_args, value) => {
            const text = String(value ?? '').trim();
            const messageId = text === '' ? findLastMessageId() : Number(text);
            if (!Number.isInteger(messageId) || !getContext().chat[messageId]) {
                toastr.warning('No such message.', TOAST_TITLE);
                return 'false';
            }
            return String(await makePov(messageId));
        },
        unnamedArgumentList: [
            SlashCommandArgument.fromProps({
                description: 'message ID (default: the last message)',
                typeList: [ARGUMENT_TYPE.NUMBER],
                isRequired: false,
            }),
        ],
        returns: 'true when the picture was made',
        helpString: 'Shows what you see right now, through your own eyes: the prompt model writes what you are doing and seeing at a message, '
            + 'then the picture is made and shown under the message. The message text is not changed.',
    }));
}

/** The wand menu item: what you see at the last message */
function addWandButton() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('pp_pov_wand')) {
        return;
    }
    const item = $(`
        <div id="pp_pov_wand" class="list-group-item flex-container flexGap5" title="See what you see right now, through your own eyes (uses the prompt model and a picture credit)">
            <div class="fa-solid fa-eye extensionsMenuExtensionButton"></div>
            <span>POV: what you see</span>
        </div>`);
    item.on('click', () => {
        const messageId = findLastMessageId();
        if (messageId < 0) {
            toastr.warning('There\'s no message to see from yet.', TOAST_TITLE);
            return;
        }
        makePov(messageId).catch(error => console.error(LOG_PREFIX, error));
    });
    $(menu).append(item);
}

/**
 * The settings shipped with the extension (my-settings.json, written by tools/export-settings.mjs on the PC), applied
 * once per version, so a new install (a phone) is set up as on the PC. The Kyrune key is never in it; this
 * install's own key stays. Nothing happens when the file is missing or this version was applied already.
 * @returns {Promise<boolean>} whether settings were applied
 */
async function applySettingsSnapshot() {
    try {
        const response = await fetch(new URL('my-settings.json', import.meta.url).href, { cache: 'no-store' });
        if (!response.ok) {
            return false;
        }
        const snapshot = await response.json();
        const settings = getSettings();
        if (!snapshot?.version || !snapshot.settings || settings.appliedSnapshot === snapshot.version) {
            return false;
        }
        // The install that wrote it has these settings already, and may have changed some since: it never takes its own
        if (snapshot.exportedFrom && snapshot.exportedFrom === settings.installId) {
            settings.appliedSnapshot = snapshot.version;
            getContext().saveSettingsDebounced();
            return false;
        }
        const { kyruneKey: _ignored, appliedSnapshot: _old, installId: _theirs, ...shipped } = snapshot.settings;
        for (const [key, value] of Object.entries(shipped)) {
            settings[key] = structuredClone(value);
        }
        settings.appliedSnapshot = snapshot.version;
        // (its sheets read as saved ones are, the Looks sheet kept up to date: they were taken raw, the check already done;
        // and they come in from outside, so the Kinks fix applies to them whatever this install's one-time marker says)
        if ('sheets' in shipped) {
            sheetsChecked = false;
            if (Array.isArray(settings.sheets)) {
                settings.sheets = settings.sheets.map(sheet => fixKinksSheet(sheet).sheet);
            }
        }
        getSettings();
        getContext().saveSettingsDebounced();
        console.info(LOG_PREFIX, 'Settings applied from my-settings.json', snapshot.version);
        return true;
    } catch (error) {
        console.debug(LOG_PREFIX, 'No shipped settings applied', error);
        return false;
    }
}

// ======================================================================================================== Story
// The story engine (story.js, story-deck.json, and the per-card facts in story-cards.local.json, kept on this PC): its
// own switch, off by default (settings.story.enabled). With it off, nothing here does anything: no note, no state, no
// menu lines, no part in any sheet; every listener returns at once. story.js is loaded here, guarded: if it, the deck or
// the cards file is missing or broken, you are told once and the rest of the extension works as before. Everything in
// one block for an easy merge, plus one-line hooks in onBeforeReply, writeSheet, the 👁 menu and the settings panel.
const STORY_NOTE_KEY = 'phone_photos_story_note';
/** On a message (and its swipe): the Story part of the Scene sheet written for it */
const STORY_SHEET_KEY = 'phone_photos_story_sheet';
let StoryModule = null;
let storyDeck = null;
let storyCards = null;
/** Why the local cards file could not be read ('' when it was, or was never needed) */
let storyCardsProblem = '';
/** Which source the open card's facts come from, or why there are none: for the status line and /ppstory show */
let storyFactsStatus = '';
/** Why Story can't run ('' when it can), and the last reason you were told, so you are told once */
let storyProblem = '';
let storyToldProblem = '';
/** The engine, once loaded (in tests a module can be handed in as Story) */
function story() {
    // eslint-disable-next-line no-undef
    return StoryModule ?? (typeof Story === 'object' && Story ? Story : null);
}
function storyOn() {
    const settings = getSettings();
    return !!story() && settings.enabled && settings.story?.enabled === true && !getContext().groupId;
}
function storyFileUrl(name) {
    return new URL(`./${name}`, import.meta.url);
}
/** The deck, checked: an older or broken one (cached or fetched) is refused */
async function loadStoryDeck() {
    if (storyDeck && !story().checkDeck(storyDeck)) {
        return storyDeck;
    }
    storyDeck = null;
    const deck = await (await fetch(storyFileUrl('story-deck.json'), { cache: 'no-store' })).json();
    const why = story().checkDeck(deck);
    if (why) {
        throw new Error(why);
    }
    storyDeck = deck;
    return deck;
}
/** The per-card facts (who is who, bare, her Rules as prose), from the file kept beside the extension */
async function loadStoryCards() {
    if (storyCards) {
        return storyCards;
    }
    const response = await fetch(storyFileUrl('story-cards.local.json'), { cache: 'no-store' });
    if (response?.ok === false) {
        throw new Error(`not found (${response.status})`);
    }
    const cards = await response.json();
    if (!cards || typeof cards !== 'object' || Array.isArray(cards)) {
        throw new Error('it is not a list of cards');
    }
    storyCards = cards;
    return cards;
}
/** story.js and the deck (the cards file only when a card needs it); when one is missing or unreadable you are told once */
async function storyLoad() {
    let problem = '';
    try {
        if (!story()) {
            problem = 'story.js could not be loaded';
        } else {
            try {
                await loadStoryDeck();
            } catch (error) {
                problem = `the story deck could not be loaded (${String(error?.message ?? error)})`;
            }
        }
    } catch (error) {
        problem = `story.js is broken (${String(error?.message ?? error)})`;
    }
    storyProblem = problem;
    if (problem && storyToldProblem !== problem) {
        storyToldProblem = problem;
        toastr.warning(`Story is switched on but can't run: ${problem}. Everything else works as before.`, TOAST_TITLE, { timeOut: 15000 });
    }
    storyShowStatus();
    return !problem;
}
/** The checkbox shows whether Story can run, and why not */
function storyShowStatus() {
    try {
        const on = getSettings().story?.enabled === true;
        $('#pp_story_enabled').prop('checked', on && !storyProblem);
        $('#pp_story_status').text(on && storyProblem ? `Story can't run: ${storyProblem}.` : (on ? storyFactsStatus : ''));
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/**
 * The open card as the story reads it. Its facts: the card's own (data.extensions.phone_photos.story) when present and
 * sound; else the local file story-cards.local.json; else none, with why (card.factsSource, card.factsWhy).
 */
function storyCard() {
    const context = getContext();
    const character = context.groupId ? null : context.characters[context.characterId];
    if (!character) return null;
    const picked = story().pickFacts(character, storyCards, character.avatar);
    const card = story().readCard(character, character.avatar, picked.facts);
    card.factsSource = picked.source;
    const own = story().cardOwnFacts(character).why;
    card.factsWhy = picked.facts || !storyCardsProblem ? picked.why : `${own || 'the card has no story facts of its own'}; ${storyCardsProblem}`;
    return card;
}
/** The local cards file is fetched only for a card without its own facts, once; the status line says which source is used */
async function storyEnsureFacts() {
    const context = getContext();
    const character = context.groupId ? null : context.characters[context.characterId];
    if (character && !storyCards && !storyCardsProblem && !story().cardOwnFacts(character).facts) {
        try {
            await loadStoryCards();
        } catch (error) {
            storyCardsProblem = `story-cards.local.json could not be loaded (${String(error?.message ?? error)})`;
        }
    }
    const card = storyCard();
    storyFactsStatus = !card ? '' : card.factsSource === 'card' ? `Story reads ${card.name}'s facts from the card itself.`
        : card.factsSource === 'file' ? `Story reads ${card.name}'s facts from story-cards.local.json${card.factsWhy ? ` (${card.factsWhy})` : ''}.` : `${story().whyNot(card)}`;
    storyShowStatus();
    return card;
}
/** The chat's state; a new one starts from the card, the greeting the chat began with, and a seed for its rolls */
function storyState(card) {
    const context = getContext();
    if (!context.chatMetadata[story().STORY_KEY]) {
        const greeting = Number(context.chat?.[0]?.swipe_id ?? -1);
        const seed = Math.floor(story().cryptoRandom() * 4294967296);
        context.chatMetadata[story().STORY_KEY] = story().freshState(storyDeck, card, { seed, greeting: Number.isInteger(greeting) ? greeting : -1, start: Math.max(1, (context.chat?.length ?? 1) - 1) });
    }
    return context.chatMetadata[story().STORY_KEY];
}
/** Runs on the library's cards (in the cards file, with their rolls), or on a card in the file switched on by hand */
function storyActiveFor(card, state) {
    return !!card?.facts && !!state && !state.off && (story().isLibraryCard(card) || state.forced === true);
}
function setStoryNote(text) {
    getContext().setExtensionPrompt(STORY_NOTE_KEY, text, PROMPT_IN_CHAT, 1, false, ROLE_SYSTEM);
}
function saveStory() {
    const context = getContext();
    (context.saveMetadataDebounced ?? context.saveMetadata)?.();
}
/** A short fingerprint of a message's text: a sheet written for other words (an edit) no longer counts */
function storyHash(text) {
    let h = 0x811c9dc5;
    for (const char of String(text ?? '')) {
        h = Math.imul(h ^ char.codePointAt(0), 0x01000193) >>> 0;
    }
    return h.toString(16);
}
/** The sheet the Story part rides on: the GF Scene and Mind sheet, else the first one written after every reply */
function storySheetTarget() {
    const sheets = getSheets().filter(sheet => sheet.runs === 'reply' && sheet.keep === 'message');
    return sheets.find(sheet => sheet.id === 'gf-scene-and-mind') ?? sheets[0] ?? null;
}
/** The Scene sheet's request with the Story part added: only with Story on, on a card it runs on, while a meeting runs */
function storySheetAsk(sheet, messageId) {
    try {
        if (!storyOn() || !storyDeck || !sheet || sheet.id !== storySheetTarget()?.id) {
            return null;
        }
        const context = getContext();
        const card = storyCard();
        const state = card?.facts ? context.chatMetadata?.[story().STORY_KEY] : null;
        if (!storyActiveFor(card, state) || context.chat[messageId]?.is_user) {
            return null;
        }
        // the state through this reply (a meeting that began with it counts); no meeting: only the small part that can start one
        story().sync(storyDeck, card, state, storyView(context.chat), messageId + 1, storyTurnOptions(card));
        const meeting = !!(state.plan && !state.plan.over && !state.home);
        const part = story().sheetPart(card, state, { userName: context.name1, meeting });
        const schema = sheet.schema && typeof sheet.schema === 'object' ? sheet.schema : { type: 'object', properties: {} };
        return { sheet: { ...sheet, instructions: `${sheet.instructions}\n\n${part.instructions}`, schema: { ...schema, properties: { ...(schema.properties ?? {}), story: part.schema } } } };
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
        return null;
    }
}
/** The Story part is taken out of the written sheet and kept on the message, for its swipe and its words */
function storyTakeSheet(ask, message, swipeId, value) {
    if (!ask || !message || !value || typeof value !== 'object') {
        return;
    }
    try {
        let part = value.story;
        delete value.story;
        // a Story part the model put inside another section is taken out too
        for (const section of Object.values(value)) {
            if (section && typeof section === 'object' && !Array.isArray(section) && 'story' in section) {
                part ??= section.story;
                delete section.story;
            }
        }
        const entry = { swipe: swipeId, mes: storyHash(message.mes), value: part && typeof part === 'object' && !Array.isArray(part) ? part : null, created: Date.now() };
        const targets = [];
        if ((Number(message.swipe_id) || 0) === swipeId) {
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
            extra[STORY_SHEET_KEY] = structuredClone(entry);
        }
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/** A sheet reply the Story part broke: the "story" member is cut out (by its braces) and the rest read; null when that fails too */
function storyRescue(reply, sheet, previous) {
    try {
        const text = String(reply ?? '');
        const at = text.search(/"story"\s*:\s*\{/);
        if (at < 0) return null;
        let i = text.indexOf('{', at);
        let depth = 0;
        let inString = false;
        // braces count only outside strings
        for (; i < text.length; i++) {
            const char = text[i];
            if (inString) {
                if (char === '\\') i++;
                else if (char === '"') inString = false;
                continue;
            }
            if (char === '"') inString = true;
            else if (char === '{') depth++;
            else if (char === '}' && --depth === 0) break;
        }
        if (depth !== 0) return null;
        const cut = `${text.slice(0, at).replace(/,\s*$/, '')}${text.slice(i + 1).replace(/^\s*,/, text.slice(0, at).trim().endsWith('{') ? '' : ',')}`;
        const parsed = parseSheetReply(cut, { schema: sheet.schema, previous });
        return 'error' in parsed ? null : parsed;
    } catch {
        return null;
    }
}
/** A reply's Story part, when it was written for the swipe shown and for the words it has now; else null */
function storyPartOf(message) {
    const record = message?.extra?.[STORY_SHEET_KEY];
    if (!record || (Number(record.swipe) || 0) !== (Number(message.swipe_id) || 0) || record.mes !== storyHash(message.mes)) {
        return null;
    }
    return record.value ?? null;
}
/** The chat as the story reads it: per message its words, swipe, Story part, and its Scene sheet's time and place */
function storyView(chat) {
    const target = storySheetTarget();
    const you = String(getContext().name1 ?? '').trim().toLowerCase();
    return chat.map((message) => {
        const text = String(message?.mes ?? '');
        const reply = !!message && !message.is_user && !message.is_system;
        const sheet = reply && target ? getOwnNote(message, { id: target.id, importFrom: '' }) : null;
        return { user: !!message?.is_user, system: !!message?.is_system, swipe: Number(message?.swipe_id) || 0, text, part: reply ? storyPartOf(message) : null,
            hour: reply ? getPhotoHour(text, sheet ? [{ value: sheet }] : []) : -1, time: String(sheet?.scene?.time ?? sheet?.time ?? ''),
            elapsed: String(sheet?.scene?.elapsed ?? ''), sheetPlace: String(sheet?.scene?.place ?? sheet?.place ?? ''),
            // the same sheet has her with you (its people): a sheet that says a meeting began is not taken then
            withUser: !!you && (Array.isArray(sheet?.present) ? sheet.present : []).some(name => String(name).trim().toLowerCase() === you) };
    });
}
/** What every turn of the replay reads besides the chat: the card's recent items (kept per meeting) and the pictures' place */
function storyTurnOptions(card) {
    const chat = getContext().chat;
    return { recent: getSettings().story?.recent?.[card.name] ?? [], placeAt: (slot) => findLatestPlace(chat, slot) };
}
/** The chat's Kinks and desire sheet, when one is kept for this chat, as text for the form's model only (no code reads it) */
function storyKinksText() {
    try {
        if (typeof getChatNotes !== 'function' || typeof findNotes !== 'function' || typeof buildSheetInjection !== 'function') return '';
        const context = getContext();
        // the Kinks sheet as fixKinksSheet knows it (its id, or imported from it); by its name only when neither is there
        const sheets = (getSheets() ?? []).filter(item => item?.keep === 'chat');
        const sheet = sheets.find(item => item.id === 'gf-kinks' || item.importFrom === 'gf-kinks') ?? sheets.find(item => /kink/i.test(`${item.id} ${item.name}`));
        const value = sheet ? findNotes(context.chat ?? [], (context.chat?.length ?? 1) - 1, [sheet], getChatNotes(), { lookback: Infinity })?.values?.[0]?.value : null;
        return value && typeof value === 'object' ? buildSheetInjection([{ header: '', value }]).trim().slice(0, 6000) : '';
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
        return '';
    }
}
/** An ask that never came back (the page was closed meanwhile) is asked again after this long */
const STORY_HER_STALE = 10 * 60 * 1000;
/** After a chat is opened, her card's form waits this long before it looks whether the chat is idle; then it looks again every STORY_HER_RECHECK */
const STORY_HER_SETTLE = 4000;
const STORY_HER_RECHECK = 3000;
/** The model was busy (most likely writing a reply): asked again after this long, at most this many times per chat and session */
const STORY_HER_BUSY_WAIT = 30 * 1000;
const STORY_HER_BUSY_TRIES = 3;
/** The longest a reply waits for her card's form when its request is already out; then the form is dropped and asked again later */
const STORY_HER_WAIT_MAX = 60 * 1000;
/** A start without SillyTavern's own mark on the page (body data-generating) counts this long (a slash command ends one with no end event) */
const STORY_GEN_MARK_WAIT = 15 * 1000;
/** When SillyTavern last started a generation (a reply, a swipe, a continue, a quiet one; not a dry run), 0 when it ended or stopped */
let storyGenStarted = 0;
/** Her card's form waiting for the chat to be idle: { chatId, force } (a second ask for the same chat joins it) */
let storyHerWanted = null;
/** Her card's form in the request queue or out: { chatId, force, controller, sentAt, promise } */
let storyHerOut = null;
let storyHerTimer = null;
/** Busy answers per chat this session */
const storyHerBusy = new Map();
/** The open panel's redraw when her card's answer comes (set while the panel is open) */
let storyPanelHerHook = null;
/** GENERATION_STARTED / ENDED / STOPPED: a form waiting for the chat to be idle looks again when one ends */
function storyOnGeneration(started, dryRun = false) {
    if (started) {
        if (!dryRun) storyGenStarted = Date.now();
        return;
    }
    storyGenStarted = 0;
    if (storyHerWanted) storyHerLater(STORY_HER_RECHECK);
}
/** Is a generation running: SillyTavern's own mark on the page, else (no page, or before the mark is set) a start not yet ended */
function storyGenerating() {
    const data = typeof document !== 'undefined' ? document.body?.dataset : undefined;
    if (data?.generating === 'true') return true;
    return storyGenStarted > 0 && (!data || Date.now() - storyGenStarted < STORY_GEN_MARK_WAIT);
}
/** The chat is not idle: a generation runs, or a reply's sheets are being written (they go before her card's form) */
function storyHerBlocked() {
    return storyGenerating() || (typeof getChatSheetJobs === 'function' && getChatSheetJobs().length > 0);
}
function storyHerLater(ms) {
    if (storyHerTimer) clearTimeout(storyHerTimer);
    storyHerTimer = setTimeout(() => {
        storyHerTimer = null;
        storyHerKick();
    }, ms);
}
/**
 * Her card is to be read for the open chat (force: you asked to read it again). Never sent at once and never beside a
 * reply: it waits until no generation runs and the reply's sheets are written, then goes into the request queue behind
 * them; at its turn there it gives way again if a generation has started meanwhile. Asked twice before it is sent or
 * while it is out: one request.
 */
function storyHerWant({ force = false, delay = 0 } = {}) {
    if (!storyOn()) return;
    const chatId = getContext().getCurrentChatId?.();
    if (storyHerOut && storyHerOut.chatId === chatId) {
        storyHerOut.force ||= force;
        return;
    }
    if (storyHerWanted && storyHerWanted.chatId === chatId) storyHerWanted.force ||= force;
    else storyHerWanted = { chatId, force };
    storyHerLater(delay);
}
function storyHerKick() {
    const want = storyHerWanted;
    if (!want || storyHerOut) return;
    // another chat by now: it is asked again when it is opened
    if (getContext().getCurrentChatId?.() !== want.chatId) {
        storyHerWanted = null;
        return;
    }
    if (storyHerBlocked()) {
        storyHerLater(STORY_HER_RECHECK);
        return;
    }
    storyHerWanted = null;
    storyHerSend(want.force);
}
/** A reply about to be generated (onBeforeReply) waits for her card's form when its request is out, at most STORY_HER_WAIT_MAX */
async function storyHerSettle() {
    const out = storyHerOut;
    if (!out?.sentAt || !out.promise) return;
    try {
        toastr.info('Waiting a moment: her card is being read…', TOAST_TITLE, { timeOut: 4000 });
        let timer = null;
        const back = await Promise.race([out.promise.then(() => true, () => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), STORY_HER_WAIT_MAX); })]);
        clearTimeout(timer);
        // too long: dropped (as if the model were busy), asked again later when the chat is idle
        if (!back) {
            out.busy = true;
            out.controller.abort();
        }
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/**
 * Her card, read once per chat with Story on (force: you asked to read it again): one fixed form, one model call in the
 * extension's request queue, sent only when the chat is idle (storyHerWant). The answer is checked strictly; refused or
 * missing, the rolled block stays as it is. Never throws.
 */
async function storyHerSend(force) {
    try {
        if (!storyOn() || !storyDeck || typeof askPromptModel !== 'function') return;
        const context = getContext();
        const card = storyCard();
        const state = card?.facts ? context.chatMetadata?.[story().STORY_KEY] : null;
        if (!storyActiveFor(card, state)) return;
        const her = story().ensureHer(storyDeck, card, state);
        const status = her?.card?.status;
        if (!her || (!force && !(status === 'none' || status === 'waiting' || (status === 'asked' && Date.now() - (Number(her.card.at) || 0) > STORY_HER_STALE)))) return;
        const character = context.groupId ? null : context.characters?.[context.characterId];
        if (!character) return;
        const chatId = context.getCurrentChatId?.();
        const before = her.card;
        const name = String(character.name ?? card.name ?? '');
        let text = [character.description, character.personality].map(part => String(part ?? '').trim()).filter(Boolean).join('\n\n').replace(/\{\{char\}\}|<char>/gi, name);
        if (typeof context.substituteParams === 'function') text = context.substituteParams(text);
        const request = story().herFormRequest(storyDeck, { name, card: text.slice(0, 12000), kinks: storyKinksText() });
        const out = { chatId, force, controller: new AbortController(), sentAt: 0, busy: false, promise: null };
        storyHerOut = out;
        let reply = null;
        let failed = '';
        try {
            const profileId = (typeof trackerProfileId === 'function' && trackerProfileId()) || (typeof promptProfileId === 'function' ? promptProfileId() : '');
            out.promise = askPromptModel(request.systemPrompt, request.prompt, request.maxTokens, {
                profileId,
                signal: out.controller.signal,
                // at its turn in the queue: a generation started meanwhile, or another chat is open: it gives way unsent
                when: () => {
                    if (storyHerBlocked() || getContext().getCurrentChatId?.() !== chatId) return false;
                    out.sentAt = Date.now();
                    her.card = { ...her.card, status: 'asked', at: out.sentAt };
                    saveStory();
                    storyPanelHerHook?.();
                    return true;
                },
                // the model is busy (most likely with a reply): not asked again here, later when the chat is idle
                onWait: () => {
                    out.busy = true;
                    out.controller.abort();
                },
            });
            reply = await out.promise;
        } catch (error) {
            failed = 'no model answered';
            if (!out.busy) console.warn(LOG_PREFIX, 'Story: her card could not be read', error);
        } finally {
            if (storyHerOut === out) storyHerOut = null;
        }
        // gave way unsent, or the model was busy: wanted again (a busy model a few times only)
        const busy = out.busy && (storyHerBusy.get(chatId) ?? 0) < STORY_HER_BUSY_TRIES;
        if ((reply === null && !failed) || busy) {
            if (out.busy) {
                storyHerBusy.set(chatId, (storyHerBusy.get(chatId) ?? 0) + 1);
                if (her.card.status === 'asked' && her.card.at === out.sentAt) her.card = before;
            }
            storyHerWant({ force: out.force, delay: out.busy ? STORY_HER_BUSY_WAIT : STORY_HER_RECHECK });
            return;
        }
        if (out.busy) failed = 'the model was busy';
        // another chat by now: nothing is taken (this one is asked again once it is open and the ask is old)
        const now = getContext();
        if (now.getCurrentChatId?.() !== chatId || now.chatMetadata?.[story().STORY_KEY] !== state) return;
        const read = failed ? { error: failed } : story().readHerForm(storyDeck, reply);
        const block = story().ensureHer(storyDeck, card, state);
        if (read.said) {
            story().applyHerForm(storyDeck, card, state, read.said, { force: out.force, at: Date.now() });
        } else if (block) {
            block.card = { ...block.card, status: 'failed', why: read.error, at: Date.now() };
            console.warn(LOG_PREFIX, `Story: her card's form was not taken (${read.detail ?? read.error})`);
        }
        saveStory();
        storyPanelHerHook?.();
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/** "Read her card again" (the panel, /ppstory readher): her block says it is waiting at once; the form goes when the chat is idle */
function storyHerAgain(card, state) {
    const her = story().ensureHer(storyDeck, card, state);
    if (!her) return;
    if (!storyHerOut || storyHerOut.chatId !== getContext().getCurrentChatId?.()) {
        her.card = { ...her.card, status: 'waiting' };
        saveStory();
    }
    storyHerWant({ force: true });
}
/** Brings the chat's state to the chat as it now reads (a swipe, an edit, a delete, another chat or branch); never awaited, never throws */
function storySync(upto = null) {
    if (!storyOn()) {
        return;
    }
    try {
        const context = getContext();
        if (!storyDeck || !context.chat) return;
        const card = storyCard();
        const state = card?.facts ? context.chatMetadata?.[story().STORY_KEY] : null;
        if (!storyActiveFor(card, state)) return;
        const result = story().sync(storyDeck, card, state, storyView(context.chat), upto ?? context.chat.length, storyTurnOptions(card));
        storyStripsAll();
        if (result.couldNot) {
            console.warn(LOG_PREFIX, 'Story: that change is further back than the snapshots; replaying the chat from the start, outside the reply');
            const chatId = context.getCurrentChatId?.();
            setTimeout(() => {
                try {
                    const now = getContext();
                    if (!storyOn() || now.getCurrentChatId?.() !== chatId || now.chatMetadata?.[story().STORY_KEY] !== state) return;
                    story().sync(storyDeck, card, state, storyView(now.chat), now.chat.length, { ...storyTurnOptions(card), unbounded: true, force: true });
                    saveStory();
                } catch (error) {
                    console.error(LOG_PREFIX, 'Story', error);
                }
            }, 0);
        }
        if (result.error) console.error(LOG_PREFIX, 'Story', result.error);
        saveStory();
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/** Before each reply (from onBeforeReply, after the sheets it reads are written): the state follows the chat up to this slot, then the note */
async function storyBeforeReply(type) {
    // her card's form, if its request is out now, comes back first: never two requests at once (Kyrune refuses the second)
    await storyHerSettle();
    const context = getContext();
    if (!storyOn() || type === 'quiet' || type === 'impersonate') {
        if (context.extensionPrompts?.[STORY_NOTE_KEY]?.value) setStoryNote('');
        return;
    }
    try {
        const card = (await storyLoad()) ? await storyEnsureFacts() : null;
        const state = card?.facts ? storyState(card) : null;
        if (!state || !storyActiveFor(card, state)) {
            setStoryNote('');
            return;
        }
        const chat = context.chat;
        // Regenerate, swipe, continue: the state as it was before that reply (the replay finds it by the chat's content)
        const slot = type === 'swipe' || type === 'continue' ? chat.length - 1 : chat.length;
        const note = story().liveNote(storyDeck, card, state, storyView(chat), slot, { continuing: type === 'continue', ...storyTurnOptions(card) });
        const rules = note && state.lastNote?.meeting ? story().rulesBlock(card) : '';
        setStoryNote(note ? `${note}${rules ? `\n${rules}` : ''}` : '');
        saveStory();
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
        setStoryNote('');
    }
}
/** After each reply: the echo is checked and logged (what happened is read from its sheet before the next reply) */
async function storyAfterReply(messageId) {
    if (!storyOn()) {
        return;
    }
    try {
        const context = getContext();
        const message = context.chat[messageId];
        if (!storyDeck || !message || message.is_user || message.is_system) {
            return;
        }
        const card = storyCard();
        const state = card?.facts ? context.chatMetadata[story().STORY_KEY] : null;
        if (!storyActiveFor(card, state)) {
            return;
        }
        // the turn is taken in: the note before it and the reply (the same note, replayed from the chat)
        story().sync(storyDeck, card, state, storyView(context.chat), messageId + 1, storyTurnOptions(card));
        storyStripsAll();
        // her card's form, when not read yet: after this reply's sheets, never ahead of them
        storyHerWant();
        if (state.reword) {
            console.info(LOG_PREFIX, 'Story: the reply repeated the note; it is reworded next time');
        }
        const settings = getSettings();
        const used = (state.plan?.beats ?? []).map(beat => beat.item?.id).filter(Boolean);
        settings.story.recent ??= {};
        settings.story.recent[card.name] = [...new Set([...used, ...(settings.story.recent[card.name] ?? [])])].slice(0, 30);
        context.saveSettingsDebounced();
        saveStory();
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/** What a picture step can read (wearsCondom reads its condom) */
function storyPictureHint() {
    if (!storyOn() || !storyDeck) return null;
    const state = getContext().chatMetadata?.[story().STORY_KEY];
    return state ? story().pictureHint(storyDeck, state) : null;
}
globalThis.phonePhotosStoryHint = storyPictureHint;
/**
 * /ppstory on|off|force|start [name|new]|end|reroll|rerollhim|rerollher|readher|skip|pin <words>|show|ledger <item> bf=yes other=no standing=yes man=<name> agreed=yes met=<name>
 * quiet: from the Story panel, which shows the change itself (its toast covered the switch at the top of the panel on a phone)
 */
async function storyCommand(text, { quiet = false } = {}) {
    const context = getContext();
    const [verb, ...rest] = String(text ?? '').trim().split(/\s+/);
    if (!story() || !getSettings().story?.enabled) {
        toastr.info('Story is off (Extensions → Phone Photos → Story).', TOAST_TITLE);
        return '';
    }
    if (!(await storyLoad())) {
        toastr.warning(`Story can't run: ${storyProblem}.`, TOAST_TITLE);
        return '';
    }
    const card = await storyEnsureFacts();
    if (!card) return '';
    if (!card.facts) {
        const why = story().whyNot(card);
        toastr.warning(why, TOAST_TITLE);
        return why;
    }
    const state = storyState(card);
    const words = rest.join(' ');
    // a command is kept with the chat's rolls, by the slot it was given at; it applies once, at the first turn at or after it
    const slot = context.chat.length;
    const command = (change) => {
        state.rolls.commands ??= {};
        const cmd = state.rolls.commands[slot] ?? {};
        state.rolls.commands[slot] = change(cmd) ?? cmd;
    };
    story().sync(storyDeck, card, state, storyView(context.chat), context.chat.length, storyTurnOptions(card));
    if (verb === 'off' || verb === 'on') state.off = verb === 'off';
    else if (verb === 'force') state.forced = true;
    else if (verb === 'start') {
        // with whom: the name you give (one of her men, or "new"); none given and more than one man possible: asked here
        let man = words.trim();
        const choices = [...new Set([...(card.men ?? []).map(m => m.name), ...Object.values(state.men ?? {}).map(m => m.name)].filter(Boolean))];
        if (!man && !card.bull && choices.length > 1) {
            const last = state.man?.name || '';
            const answer = await context.callGenericPopup(`Start a meeting with whom? ${choices.join(', ')}, or "new" for a new man.${last ? ` Empty: ${last}, the man of the last meeting.` : ''}`, context.POPUP_TYPE.INPUT, last);
            if (answer === null || answer === false || answer === undefined) return '';
            man = String(answer).trim();
        }
        command(cmd => ({ ...cmd, pins: { ...(cmd.pins ?? {}), start: true, ...(man ? { man } : {}) } }));
    }
    else if (verb === 'end') command(cmd => ({ ...cmd, end: true }));
    else if (verb === 'reroll') command(cmd => ({ ...cmd, reroll: true }));
    else if (verb === 'rerollhim' && state.man) {
        const key = story().manKey(state.man);
        delete state.rolls.men?.[key];
        state.rolls.menRerolls = { ...(state.rolls.menRerolls ?? {}), [key]: (state.rolls.menRerolls?.[key] ?? 0) + 1 };
        command(cmd => ({ ...cmd, rerollhim: true, reroll: true }));
    } else if ((verb === 'rerollher' || verb === 'readher') && !storyActiveFor(card, state)) return 'Story is off for this chat.';
    else if (verb === 'rerollher') story().rerollHer(storyDeck, card, state);
    else if (verb === 'readher') storyHerAgain(card, state);
    else if (verb === 'skip') command(cmd => ({ ...cmd, pins: { ...(cmd.pins ?? {}), skip: true } }));
    else if (verb === 'pin') command(cmd => ({ ...cmd, pins: { ...(cmd.pins ?? {}), ...(story().readPins(`(${words})`) ?? {}) } }));
    else if (verb === 'ledger') {
        // your own edit stands whatever is replayed: other= and standing= for one man (man=<name>, else the current or last
        // one), agreed= for every man, met=<name> (sex-bare: he met her own condition; you on a Bull card: met=you)
        const wrong = story().editLedger(state, rest[0], rest.slice(1), card);
        if (wrong) {
            toastr.warning(wrong, TOAST_TITLE);
            return '';
        }
    } else if (verb === 'show' || !verb) {
        await storyOpenPanel();
        return [story().describe(storyDeck, card, state), state.off ? '' : story().herSummary(storyDeck, state)].filter(Boolean).join(' · ');
    } else if (verb === 'raw') {
        const why = story().whyNot(card);
        const source = card.factsSource === 'card' ? 'Facts from the card itself.' : 'Facts from story-cards.local.json.';
        const edited = await context.callGenericPopup(`${why ? `${why} ` : ''}${source} Story for this chat (edit and save, or close):`, context.POPUP_TYPE.INPUT, JSON.stringify({ plan: state.plan, man: state.man, men: state.men, arc: state.arc, pins: state.pins, memory: state.memory, log: state.log }, null, 1), { rows: 20, wide: true });
        if (typeof edited === 'string' && edited.trim()) {
            let next = null;
            try { next = JSON.parse(edited); } catch { next = null; }
            const merged = next && typeof next === 'object' && !Array.isArray(next) && { ...state, ...next };
            if (merged && story().validState(merged)) {
                Object.assign(state, next);
                // your edit is where the story now begins: nothing before it is replayed over it
                story().rebase(state, context.chat.length, story().chainKeys(storyView(context.chat))[context.chat.length]);
            } else toastr.warning('That doesn\'t fit the story\'s shape; nothing changed.', TOAST_TITLE);
        }
    }
    saveStory();
    const line = story().describe(storyDeck, card, state);
    if (!quiet) toastr.info(line, TOAST_TITLE);
    return line;
}
/** The 👁 menu's Story lines (none with the switch off; never in the way of the rest of the menu) */
function storyMenuItems() {
    try {
        if (!storyOn()) return [];
        if (storyProblem) return [{ icon: 'fa-book-open', text: `Story can't run: ${storyProblem}`.slice(0, 140), header: true }];
        const card = storyDeck ? storyCard() : null;
        const state = card?.facts ? getContext().chatMetadata?.[story().STORY_KEY] : null;
        const line = !card ? 'Story starts with the next meeting' : story().whyNot(card) || (state ? story().describe(storyDeck, card, state) : 'Story starts with the next meeting');
        return [
            { icon: 'fa-book-open', text: 'Story', header: true },
            { icon: 'fa-circle-info', text: line.slice(0, 140), title: `${line}\nTap for the story details`, action: () => storyOpenPanel() },
            { icon: 'fa-thumbtack', text: 'Pin tonight…', title: 'just a kiss, only her mouth, slow, no twist, skip, no photos', action: async () => storyCommand(`pin ${await getContext().callGenericPopup('Pin tonight (for example: just a kiss, only her mouth, slow, no twist):', getContext().POPUP_TYPE.INPUT, '') || ''}`) },
            { icon: 'fa-dice', text: 'Reroll tonight', action: () => storyCommand('reroll') },
            { icon: 'fa-forward', text: 'Skip this part', action: () => storyCommand('skip') },
            { icon: 'fa-power-off', text: state?.off ? 'Story on for this chat' : 'Story off for this chat', action: () => storyCommand(state?.off ? 'on' : 'off') },
        ];
    } catch (error) {
        console.error(LOG_PREFIX, 'Story menu', error);
        return [];
    }
}
/** The line under one reply when its turn changed something (modelled on getSheetBox: a box before .mes_text); none with Story off */
function storyStripIn(element) {
    try {
        const old = element?.querySelector?.('.pp-story-strip');
        if (!storyOn() || getSettings().story?.strip === false || !storyDeck) {
            old?.remove();
            return;
        }
        const card = storyCard();
        const context = getContext();
        const kept = card?.facts ? context.chatMetadata?.[story().STORY_KEY] : null;
        const id = Number(element.getAttribute('mesid'));
        // her latest reply: as soon as its sheet is in, shown at once (taken in on a copy; the kept state is untouched)
        const state = kept && id === context.chat.length - 1 ? story().displayState(storyDeck, card, kept, storyView(context.chat), storyTurnOptions(card)).state : kept;
        const text = state ? story().stripText(card, state, id) : '';
        if (!text) {
            old?.remove();
            return;
        }
        const strip = old ?? document.createElement('div');
        if (!old) {
            strip.className = 'pp-story-strip';
            strip.setAttribute('role', 'button');
            strip.tabIndex = 0;
            element.querySelector('.mes_text')?.before(strip);
        }
        strip.textContent = text;
        strip.title = 'Tap for the story details';
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
function storyStripsAll() {
    try {
        if (typeof document === 'undefined') return;
        document.querySelectorAll('#chat .mes[mesid]').forEach(element => storyStripIn(element));
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
}
/**
 * The Story panel's HTML from the engine's plain data (story().panelModel). Her history is ONE table: a header row once
 * (the thing, her boyfriend's name, the other man's name, allowed with him, where it comes from), then a row per thing
 * with just the value in each tappable cell. style.css turns each row into a two-line block when the popup is narrow
 * (a container query at 600px, or 40em with a larger font); the short label before each value (shown only then) and
 * the title carry the meaning. Every button is type="button": nothing here may submit or close the popup.
 * A tap must not move what is under the finger: each set of buttons comes before the text it changes (the switch for
 * this chat at the top, Reroll her and Reroll him above what they reroll, the plan's buttons above the plan), and every
 * row keeps the room of its Undo button (an invisible stand-in, .pp-story-room) while it has none.
 */
function storyPanelHtml(model) {
    const e = (text) => escapeHtml(String(text ?? ''));
    const names = model.names ?? { bf: 'Her boyfriend', other: 'The other man' };
    const allowedHead = names.other === 'You' ? 'Allowed with you' : `Allowed with ${names.other}`;
    const columns = [['bf', names.bf, 'With'], ['other', names.other, 'With'], ['agreed', 'Allowed', allowedHead]];
    const value = (text) => String(text ?? '').replace(/^(yes) \(.*\)$/, '$1');
    const man = model.man ?? '';
    // where an Undo button can come: the room it takes, kept and invisible while there is none (it can't be tapped or focused)
    const room = '<button type="button" class="menu_button pp-story-room not_focusable" tabindex="-1" aria-hidden="true" disabled>Undo</button>';
    const rowHtml = (row) => {
        const cells = columns.map(([field, short, long]) => {
            const text = value(row[field === 'agreed' ? 'allowed' : field]);
            const said = field === 'agreed' ? `${long}: ${text}. Tap to change.` : `${long} ${short}: ${text}. Tap to change.`;
            return `<td class="pp-story-td${field === 'agreed' ? ' pp-story-agreedcell' : ''}"><button type="button" class="menu_button pp-story-cell" data-item="${e(row.item)}" data-field="${field}" data-man="${e(man)}" title="${e(said)}" aria-label="${e(said)}"><span class="pp-story-short">${e(short)}: </span>${e(text)}</button></td>`;
        }).join('');
        const condition = row.item === 'sex-bare' && model.condition ? `<tr class="pp-story-conditionrow"><td colspan="5" class="pp-story-line">${e(model.condition)}</td></tr>` : '';
        return `<tr class="pp-story-row${row.rolled ? ' pp-story-rolled' : ''}"><th scope="row" class="pp-story-item">${e(row.words)}${row.rolled ? ' <small>(rolled)</small>' : ''}</th>${cells}`
            + `<td class="pp-story-td pp-story-sourcecell">${row.yours ? `<button type="button" class="menu_button pp-story-undo" data-item="${e(row.item)}" data-man="${e(man)}" title="Undo your correction of ${e(row.words)}">Undo</button>` : room}<small class="pp-story-source">${e(row.source)}</small></td></tr>`
            + condition;
    };
    const head = `<thead><tr><th scope="col">The thing</th>${columns.map(([, short, long], i) => `<th scope="col" title="${e(i < 2 ? `${long} ${short}` : long)}">${e(i < 2 ? short : long)}</th>`).join('')}<th scope="col">Where it comes from</th></tr></thead>`;
    // the columns are fixed shares of the table (style.css): a value that changes moves no other column
    const cols = `<colgroup>${['item', 'bf', 'other', 'agreed', 'source'].map(c => `<col class="pp-story-col-${c}">`).join('')}</colgroup>`;
    // her history is per man: a small switch when the chat knows more than one
    const menSwitch = (model.men ?? []).length > 1
        ? `<div class="pp-story-buttons pp-story-men"><small>Her history with:</small> ${model.men.map(m => `<button type="button" class="menu_button pp-story-man${m.shown ? ' pp-story-now' : ''}" data-man="${e(m.key)}" aria-pressed="${m.shown ? 'true' : 'false'}">${e(m.name)}</button>`).join('')}</div>`
        : '';
    const rows = `${menSwitch}<div class="pp-story-history"><table class="pp-story-table">${cols}${head}<tbody>${model.rows.map(rowHtml).join('')}</tbody></table></div>`;
    const plan = model.plan.length
        ? model.plan.map(line => `<div class="pp-story-line${line.now ? ' pp-story-now' : ''}">${line.now ? '▶ ' : line.done ? '✓ ' : '· '}${e(line.text)}</div>`).join('')
        : '<div class="pp-story-line">No meeting is on.</div>';
    const buttons = ['pin', 'skip', 'reroll', 'end', 'start'].map(verb => `<button type="button" class="menu_button pp-story-verb" data-verb="${verb}">${({ pin: 'Pin…', skip: 'Skip', reroll: 'Reroll', end: 'End', start: 'Start' })[verb]}</button>`).join('');
    const notes = model.notes.map(n => `<div class="pp-story-line"><b>Before message ${e(n.message)}:</b> ${e(n.note)} <i>(${e(n.came)})</i></div>`).join('') || '<div class="pp-story-line">None yet.</div>';
    // her own preferences: one row per trait, each value a button (it cycles), where it comes from, Undo for yours
    const her = model.her;
    const herRow = (row) => `<div class="pp-story-herrow" role="group" aria-label="${e(row.words)}"><div class="pp-story-item">${e(row.words)}</div>`
        + `<div class="pp-story-buttons pp-story-hervalues">${row.values.map(v => `<button type="button" class="menu_button pp-story-her" data-slot="${e(v.slot)}" data-v="${e(v.id ?? '')}" title="${e(`${row.words}: ${v.text}. Tap to change.`)}" aria-label="${e(`${row.words}: ${v.text}. Tap to change.`)}">${e(v.text)}</button>`).join('')}</div>`
        + `<div class="pp-story-sourcecell">${row.yours ? `<button type="button" class="menu_button pp-story-undo pp-story-herundo" data-trait="${e(row.key)}" title="Undo your change of ${e(row.words.toLowerCase())}">Undo</button>` : room}<small class="pp-story-source">${e(row.source)}</small></div></div>`;
    const herHtml = her
        ? '<h4>Her</h4><div class="pp-story-tools"><button type="button" class="menu_button pp-story-verb" data-verb="rerollher">Reroll her</button><button type="button" class="menu_button pp-story-verb" data-verb="readher">Read her card again</button></div>'
            + `<div class="pp-story-line">${e(her.card)}</div><small>Tap a value to change it; what you set is kept and marked. ${e(her.note)}</small>`
            + `<div class="pp-story-history"><div class="pp-story-herrows">${her.rows.map(herRow).join('')}</div></div>`
        : '';
    // the switch for this chat, first, so nothing above it can move it; switched off, the panel says so and offers the way back
    const off = model.off === true;
    const switchLine = `<div class="pp-story-switch"><button type="button" class="menu_button pp-story-verb" data-verb="${off ? 'on' : 'off'}">${off ? 'On for this chat' : 'Off for this chat'}</button>`
        + `<div class="pp-story-line${off ? ' pp-story-now' : ''}">${off ? 'Story is off for this chat: no notes go to the model until you turn it on again.' : e(model.paused || 'Story is on for this chat.')}</div></div>`;

    return `<div class="pp-story-panel"><h3>Story</h3>${switchLine}`
        + `<h4>Now</h4>${model.now.map(line => `<div class="pp-story-line">${e(line)}</div>`).join('')}`
        + `<h4>Her history</h4>${model.unread ? '<div class="pp-story-line">Her last reply has not been read yet.</div>' : ''}<small>Tap a value to correct it; what you set is kept and marked.</small>${rows}`
        + herHtml
        + '<h4>Him</h4><div class="pp-story-tools"><button type="button" class="menu_button pp-story-verb" data-verb="rerollhim">Reroll him</button></div>'
        + `${model.him.map(line => `<div class="pp-story-line">${e(line)}</div>`).join('') || '<div class="pp-story-line">Not met yet.</div>'}`
        + `<details class="pp-story-section" data-section="plan"><summary class="menu_button">Show tonight's plan (spoilers)</summary><div class="pp-story-buttons">${buttons}</div>${plan}</details>`
        + `<details class="pp-story-section" data-section="notes"><summary class="menu_button">What the story told the model</summary>${notes}</details>`
        + '<small><a href="#" class="pp-story-raw">raw</a></small></div>';
}
/** What went wrong, in one short escaped line (the message and the top line of the stack, at most 300 characters); no state, no dumps */
function storyErrorText(error) {
    const message = String(error?.message ?? error ?? '').trim();
    const top = String(error?.stack ?? '').split('\n').map(line => line.trim()).find(line => line && !line.includes(message)) ?? '';
    return `${message}${top ? ` | ${top}` : ''}`.slice(0, 300);
}
/** The panel's content after a failed tap: the plain sentence, the reason in small muted text, and a way back (a phone has no console) */
function storyFailureHtml(error) {
    return `<p>Something went wrong in the story details; nothing was changed.</p><p><small class="pp-story-muted">${escapeHtml(storyErrorText(error))}</small></p>`
        + '<button type="button" class="menu_button pp-story-back">Back to the story details</button>';
}
/** Which control of the panel is which across a redraw: its kind and its data (Off and On are one switch); null for anything else */
function storyPanelKey(el) {
    const has = (name) => !!el?.classList?.contains?.(name);
    const d = el?.dataset ?? {};
    if (has('pp-story-cell')) return `cell|${d.item}|${d.field}`;
    if (has('pp-story-herundo')) return `herundo|${d.trait}`;
    if (has('pp-story-undo')) return `undo|${d.item}`;
    if (has('pp-story-her')) return `her|${d.slot}`;
    if (has('pp-story-man')) return `man|${d.man}`;
    if (has('pp-story-verb')) return `verb|${d.verb === 'on' ? 'off' : d.verb}`;
    if (has('pp-story-raw')) return 'raw';
    if (has('pp-story-back')) return 'back';
    if (el?.tagName === 'SUMMARY') return `summary|${el.parentElement?.dataset?.section ?? ''}`;
    return null;
}
/** The panel's control with that key nearest to where the mark was on the screen */
function storyPanelFind(container, mark) {
    let best = null;
    let far = Infinity;
    for (const el of container.querySelectorAll('button, summary, a')) {
        if (storyPanelKey(el) !== mark.key) continue;
        const r = el.getBoundingClientRect();
        const d = Math.hypot(r.left - (mark.left ?? r.left), r.top - (mark.top ?? r.top));
        if (d < far) {
            far = d;
            best = el;
        }
    }
    return best;
}
/**
 * Where the reader is before the panel is drawn again: the open sections, the scroll position, the focused control,
 * and a control to hold still on the screen: the one just tapped (gone with the redraw, as Undo is: another in its
 * row), else the first one in view. Nothing without a page (node).
 */
function storyPanelView(container, tapped) {
    if (typeof document === 'undefined' || typeof container?.querySelectorAll !== 'function') return null;
    const scroller = container.closest?.('.popup-content, .popup-body') ?? container.parentElement;
    const keyed = [...container.querySelectorAll('button, summary, a')].filter(el => storyPanelKey(el));
    let anchor = tapped && keyed.includes(tapped) ? tapped : null;
    const row = anchor?.closest?.('tr, .pp-story-herrow');
    const stand = row ? keyed.find(el => el !== anchor && row.contains(el)) ?? null : null;
    if (!anchor && scroller) {
        const top = scroller.getBoundingClientRect().top;
        anchor = keyed.find(el => el.getBoundingClientRect().bottom > top) ?? null;
    }
    const mark = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { key: storyPanelKey(el), left: r.left, top: r.top };
    };
    const active = document.activeElement;
    return {
        scroller,
        scrollTop: scroller?.scrollTop ?? 0,
        open: [...container.querySelectorAll('details[open]')].map(d => d.dataset?.section),
        focus: active && active !== container && container.contains(active) ? storyPanelKey(active) : null,
        anchor: mark(anchor),
        stand: mark(stand),
    };
}
/** Puts the reader back after the redraw (storyPanelView): the same sections open, the same scroll, the held control where it was, the focus on it */
function storyPanelRestore(container, view) {
    if (!view) return;
    for (const d of container.querySelectorAll('details[data-section]')) {
        if (view.open.includes(d.dataset.section)) d.open = true;
    }
    if (view.scroller) view.scroller.scrollTop = view.scrollTop;
    // (what changed above it, a line of Now or a longer source, is scrolled away: the control stays under the finger)
    for (const mark of [view.anchor, view.stand]) {
        const now = mark && storyPanelFind(container, mark);
        if (!now) continue;
        const moved = now.getBoundingClientRect().top - mark.top;
        if (view.scroller && Math.abs(moved) >= 0.5) view.scroller.scrollTop += moved;
        break;
    }
    // (the focused control gone, as an Undo is once used: the focus goes to its row's first control, not out of the panel)
    if (view.focus) (storyPanelFind(container, { key: view.focus }) ?? (view.stand && view.focus === view.anchor?.key ? storyPanelFind(container, view.stand) : null))?.focus?.({ preventScroll: true });
}
/** The Story panel (modelled on openSheetViewer: a container in callGenericPopup TEXT, wide, scrolling); a fault shows a plain message */
async function storyOpenPanel() {
    const context = getContext();
    try {
        if (!storyOn() || !(await storyLoad())) {
            toastr.info(storyProblem ? `Story can't run: ${storyProblem}.` : 'Story is off (Extensions → Phone Photos → Story).', TOAST_TITLE);
            return;
        }
        const card = await storyEnsureFacts();
        if (!card?.facts) {
            toastr.warning(card ? story().whyNot(card) : 'No single character is open.', TOAST_TITLE);
            return;
        }
        const state = storyState(card);
        story().sync(storyDeck, card, state, storyView(context.chat), context.chat.length, storyTurnOptions(card));
        if (storyActiveFor(card, state)) storyHerWant();
        const container = document.createElement('div');
        // which man's history the table shows (the switch); none picked: the man of the current or last meeting
        let shownMan = null;
        // the control just tapped: it is held where it was on the screen while the panel is drawn again
        let tapped = null;
        const render = () => {
            const shown = story().displayState(storyDeck, card, state, storyView(context.chat), storyTurnOptions(card));
            const model = story().panelModel(storyDeck, card, shown.state, { man: shownMan });
            if (shown.unread) model.unread = true;
            model.off = state.off === true;
            if (!model.off && !storyActiveFor(card, state)) model.paused = story().whyNot(card) || 'Story does not run for this card.';
            // in place, as the reader left it: the popup stays open (it is never closed or completed from here), open
            // sections stay open, the scroll and the focus stay, and the tapped control does not move on the screen
            const view = storyPanelView(container, tapped);
            container.innerHTML = storyPanelHtml(model);
            storyPanelRestore(container, view);
        };
        // a redraw nobody tapped for (her card's answer): a fault shows the plain message, never an empty panel
        const renderOrSay = () => {
            try {
                render();
            } catch (error) {
                console.error(LOG_PREFIX, 'Story panel', error);
                container.innerHTML = storyFailureHtml(error);
            }
        };
        render();
        // her card's answer (taken or refused) while the panel is open: drawn again in place, never under a finger mid-tap
        let pressing = false;
        let tapping = false;
        let behind = false;
        const redraw = () => {
            if (!container.isConnected) return;
            if (pressing || tapping) behind = true;
            else renderOrSay();
        };
        container.addEventListener('pointerdown', () => { pressing = true; });
        for (const type of ['pointerup', 'pointercancel']) {
            container.addEventListener(type, () => setTimeout(() => {
                pressing = false;
                if (behind && !tapping && container.isConnected) {
                    behind = false;
                    renderOrSay();
                }
            }, 400));
        }
        storyPanelHerHook = redraw;
        // Enter on a control: one press, one tap. SillyTavern's keyboard handling clicks a focused .menu_button on Enter and
        // the browser then clicks the focused button again for the same key; with the focus kept on the control after the
        // redraw, a value would change twice
        container.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.isComposing) return;
            const control = /** @type {HTMLElement} */ (event.target)?.closest?.('button, summary, a');
            if (!control || !container.contains(control)) return;
            event.preventDefault();
            event.stopPropagation();
            control.click();
        });
        container.addEventListener('click', async (event) => {
            const target = /** @type {HTMLElement} */ (event.target)?.closest?.('button, a');
            if (!target) return;
            event.preventDefault();
            event.stopPropagation();
            // (a second tap while the first is still being carried out, a Skip waiting on the model's queue: one is enough)
            if (target.disabled || tapping) return;
            // another chat was opened under the panel: a tap here would change that chat while this one is shown
            if (getContext().chatMetadata?.[story().STORY_KEY] !== state) {
                container.innerHTML = '<div class="pp-story-panel"><p>Another chat is open now; nothing was changed. Close this and open the story details again.</p></div>';
                return;
            }
            tapping = true;
            behind = false;
            tapped = target;
            const kept = structuredClone(state.overrides ?? null);
            const keptHer = structuredClone(state.rolls?.her ?? null);
            try {
                if (target.classList.contains('pp-story-back')) {
                    // nothing to do but draw the panel again from the kept state
                } else if (target.classList.contains('pp-story-her') || target.classList.contains('pp-story-herundo')) {
                    // her block: kept with the chat's rolls; it counts from her next meeting, so nothing is replayed. A value her
                    // card's answer changed under the finger (it came mid-tap) is not changed: it is only drawn again as it is now
                    const value = target.classList.contains('pp-story-her');
                    const stale = value && target.dataset.v !== undefined && (state.rolls?.her?.slots?.[target.dataset.slot]?.v ?? '') !== target.dataset.v;
                    if (value && !stale) story().cycleHer(storyDeck, card, state, target.dataset.slot);
                    else if (!value) story().undoHer(storyDeck, card, state, target.dataset.trait);
                    if (!stale) saveStory();
                } else if (target.classList.contains('pp-story-verb') && target.dataset.verb === 'readher') {
                    // the panel says it will be read; the answer is drawn in when it comes (if the panel is still open)
                    storyHerAgain(card, state);
                } else if (target.classList.contains('pp-story-man')) {
                    shownMan = target.dataset.man || null;
                } else if (target.classList.contains('pp-story-cell') || target.classList.contains('pp-story-undo')) {
                    if (target.classList.contains('pp-story-cell')) story().cycleCell(state, target.dataset.item, target.dataset.field, target.dataset.man || null, card);
                    else story().undoCell(state, target.dataset.item, target.dataset.man || null);
                    // the whole chat again from its start with your settings, so an undo brings back what was rolled or read
                    story().sync(storyDeck, card, state, storyView(context.chat), context.chat.length, { ...storyTurnOptions(card), unbounded: true, force: true, fromStart: true });
                    saveStory();
                    storyStripsAll();
                } else if (target.classList.contains('pp-story-verb')) {
                    await storyCommand(target.dataset.verb === 'pin' ? `pin ${await context.callGenericPopup('Pin tonight (for example: just a kiss, only her mouth, slow, no twist):', context.POPUP_TYPE.INPUT, '') || ''}` : target.dataset.verb, { quiet: true });
                } else if (target.classList.contains('pp-story-raw')) {
                    await storyCommand('raw', { quiet: true });
                }
                render();
            } catch (error) {
                console.error(LOG_PREFIX, 'Story panel', error);
                // the failed change is taken back: your kept settings as they were, the state replayed from them
                try {
                    if (kept) state.overrides = kept; else delete state.overrides;
                    if (keptHer && state.rolls) state.rolls.her = keptHer;
                    story().sync(storyDeck, card, state, storyView(context.chat), context.chat.length, { ...storyTurnOptions(card), unbounded: true, force: true, fromStart: true });
                } catch (again) {
                    console.error(LOG_PREFIX, 'Story panel, taking the change back', again);
                }
                container.innerHTML = storyFailureHtml(error);
            } finally {
                tapping = false;
                pressing = false;
                tapped = null;
            }
        });
        try {
            await context.callGenericPopup(container, context.POPUP_TYPE.TEXT, '', { wide: true, large: true, allowVerticalScrolling: true, okButton: 'Close' });
        } finally {
            if (storyPanelHerHook === redraw) storyPanelHerHook = null;
        }
    } catch (error) {
        console.error(LOG_PREFIX, 'Story panel', error);
        toastr.warning(`The story details could not be shown (${storyErrorText(error)}); everything else works as before.`, TOAST_TITLE);
    }
}
/** Called last at start-up, inside try/catch: loads story.js guarded, the switch, the listeners, /ppstory */
async function initStory() {
    const context = getContext();
    const settings = getSettings();
    try {
        StoryModule = await import('./story.js');
    } catch (error) {
        StoryModule = null;
        console.warn(LOG_PREFIX, 'Story could not be loaded; everything else works as before.', error);
    }
    $('#pp_story_mount').append(`
        <label class="checkbox_label" for="pp_story_enabled"><input type="checkbox" id="pp_story_enabled"><span>Story: plan meetings and firsts, one short note before each reply</span></label>
        <small class="pp_help" id="pp_story_status"></small>
        <label class="checkbox_label" for="pp_story_strip"><input type="checkbox" id="pp_story_strip"><span>Story: a line under her reply when that turn changed something</span></label>
        <small class="pp_help">Off by default. For the netorase library's cards: who is who comes from <code>story-cards.local.json</code> beside the extension (kept on this PC); a card not in it doesn't run. Asks before every first with each man, and from oral upward checks again until you say it's fine with him from now on; your answer is read by the chat model and recorded by the Scene sheet; your own message always wins. <code>/ppstory show|start|end|pin …|reroll|skip|off|on|force</code></small>`);
    $('#pp_story_enabled').prop('checked', settings.story?.enabled === true).on('input', async function () {
        settings.story = { ...(settings.story ?? {}), enabled: !!$(this).prop('checked') };
        if (!settings.story.enabled) setStoryNote('');
        context.saveSettingsDebounced();
        if (settings.story.enabled) await storyLoad();
        storyShowStatus();
    });
    $('#pp_story_strip').prop('checked', settings.story?.strip !== false).on('input', function () {
        settings.story = { ...(settings.story ?? {}), strip: !!$(this).prop('checked') };
        context.saveSettingsDebounced();
        storyStripsAll();
    });
    if (typeof document !== 'undefined') $(document).on('click', '#chat .pp-story-strip', () => { storyOpenPanel(); });
    context.eventSource.on(context.eventTypes.MESSAGE_RECEIVED, (messageId) => { storyAfterReply(Number(messageId)); });
    // the state follows the chat: a swipe, an edit, a delete, another chat or a branch (each returns at once when switched off)
    for (const eventName of ['MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_UPDATED', 'CHAT_CHANGED', 'CHAT_CREATED']) {
        if (context.eventTypes[eventName]) context.eventSource.on(context.eventTypes[eventName], () => storySync());
    }
    // a chat opened: her card's form when the chat is idle (never at once, never beside a reply)
    for (const eventName of ['CHAT_CHANGED', 'CHAT_CREATED']) {
        if (context.eventTypes[eventName]) context.eventSource.on(context.eventTypes[eventName], () => storyHerWant({ delay: STORY_HER_SETTLE }));
    }
    // a generation running: SillyTavern's start and end (her card's form waits for the end)
    if (context.eventTypes.GENERATION_STARTED) context.eventSource.on(context.eventTypes.GENERATION_STARTED, (_type, _options, dryRun) => storyOnGeneration(true, dryRun === true));
    for (const eventName of ['GENERATION_ENDED', 'GENERATION_STOPPED']) {
        if (context.eventTypes[eventName]) context.eventSource.on(context.eventTypes[eventName], () => storyOnGeneration(false));
    }
    const { SlashCommandParser, SlashCommand, SlashCommandArgument, ARGUMENT_TYPE } = context;
    SlashCommandParser?.addCommandObject?.(SlashCommand.fromProps({
        name: 'ppstory',
        callback: async (_args, value) => storyCommand(String(value ?? '')),
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'show, start [his name or new], end, pin <words>, reroll, rerollhim, rerollher, readher, skip, off, on, force, ledger <item> bf= other= standing= man= agreed= met=', typeList: [ARGUMENT_TYPE.STRING], isRequired: false })],
        helpString: 'Phone Photos Story: shows or changes tonight\'s plan and the couple\'s ledger for this chat.',
    }));
    // Switched on: story.js, the deck and the cards file are checked now, so a missing one is told at start-up, once
    if (settings.enabled && settings.story?.enabled === true) await storyLoad();
}
// ====================================================================================================== Story end

jQuery(async () => {
    const context = getContext();
    const settings = getSettings();
    // Which install this is, so the one that exports the shipped settings doesn't take them back (tools/export-settings.mjs)
    if (!settings.installId) {
        settings.installId = `pp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        context.saveSettingsDebounced();
    }
    // A new install (a phone) takes the settings shipped with the extension before its panel is drawn
    await applySettingsSnapshot();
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
    addWandButton();
    addEyeButton();
    $(document).on('click', `#${EYE_ID}`, function (event) {
        event.stopPropagation();
        toggleEyeMenu(this);
    });
    // (Enter is SillyTavern's: it clicks any .interactable, so handling it too opened the menu and shut it again)
    $(document).on('keydown', `#${EYE_ID}`, function (event) {
        if (event.key === ' ') {
            event.preventDefault();
            toggleEyeMenu(this);
        }
    });
    // A sheet's bar in a message: fold, write again, edit, delete, stop
    $(document).on('click', '#chat .pp-sheet-bar, #chat .pp-sheet-stop', function (event) {
        onSheetBarAction(/** @type {Element} */ (event.target));
    });
    $(document).on('keydown', '#chat .pp-sheet-bar [tabindex], #chat .pp-sheet-stop', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSheetBarAction(/** @type {Element} */ (event.target));
        }
    });
    // A message shown or changed shows its sheets; a list of them, every message's
    for (const eventName of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_SWIPED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED']) {
        if (context.eventTypes[eventName]) {
            context.eventSource.on(context.eventTypes[eventName], (messageId) => {
                if (Number.isInteger(Number(messageId)) && typeof messageId !== 'object') {
                    renderMessageSheets(Number(messageId));
                    showSheetStatus();
                } else {
                    renderAllSheets();
                }
            });
        }
    }
    for (const eventName of ['MORE_MESSAGES_LOADED', 'MESSAGE_DELETED']) {
        if (context.eventTypes[eventName]) {
            context.eventSource.on(context.eventTypes[eventName], () => renderAllSheets());
        }
    }
    // Once SillyTavern is up: offer to switch zTracker off while both keep trackers
    if (context.eventTypes.APP_READY) {
        context.eventSource.on(context.eventTypes.APP_READY, () => {
            offerToSwitchZTrackerOff().catch(error => console.error(LOG_PREFIX, error));
        });
    }
    $('.phone-photos-settings .inline-drawer-toggle').on('click', whenOpening(refreshModelLists));
    // zTracker's modules may have changed since the panel was built
    $('.phone-photos-settings .inline-drawer-toggle').on('click', whenOpening(renderTrackerModules));
    $('.phone-photos-settings .inline-drawer-toggle').on('click', whenOpening(updateTrackerBlock));
    // Cards may have loaded, been renamed or deleted since the panel was built
    $('.phone-photos-settings .inline-drawer-toggle').on('click', whenOpening(renderCards));
    onChatChanged();

    // Messages already on screen were rendered before the hook existed
    refreshAllMessages();
    // Story last, after every core listener, and guarded: nothing of it can stop the rest
    try {
        await initStory();
    } catch (error) {
        console.error(LOG_PREFIX, 'Story', error);
    }
});
