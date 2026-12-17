// Kyrune picture source, called straight from the browser (Kyrune allows cross-origin requests).
// The key is only ever sent to Kyrune (KYRUNE_ORIGIN).
import { KYRUNE_ORIGIN, getImageFormat, readKyruneError } from './lib.js';

const IMAGES_URL = `${KYRUNE_ORIGIN}/gen/v1/images`;
/** Kyrune asks for at most one status check every 2 seconds */
const POLL_INTERVAL_MS = 2000;
/** Waited out after a 429; its Retry-After header can't be read from another site */
const RATE_LIMIT_WAIT_MS = 5000;
const TIMEOUT_MS = 5 * 60 * 1000;
/**
 * Kyrune takes 60 requests a minute per key, for all the pictures being made at once: two drawing together (two photos
 * in a message, a photo and your view) polled 60 a minute between them, and a picture started then failed with "over
 * its limit" (2026-12-17). Every request waits its turn, about 54 a minute at most.
 */
const REQUEST_GAP_MS = 1100;
/** How many times a picture turned away by the limit is asked for again before it fails */
const CREATE_RETRIES = 6;
let nextRequestAt = 0;

/**
 * Waits for this request's turn among all Kyrune requests from this page.
 * @param {AbortSignal} [signal]
 */
async function turn(signal) {
    const now = Date.now();
    const at = Math.max(now, nextRequestAt);
    nextRequestAt = at + REQUEST_GAP_MS;
    if (at > now) {
        await wait(at - now, signal);
    }
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 */
function wait(ms, signal) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason ?? new Error('Stopped'));
        }, { once: true });
    });
}

/**
 * @param {Response} response
 * @returns {Promise<Error>}
 */
async function toError(response) {
    const text = await response.text().catch(() => '');
    return new Error(readKyruneError(text, response.status, response.statusText));
}

/**
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

/**
 * The image models the key can use, with their architecture (anima, illustrious, pony…), which a LoRA must share.
 * @param {string} key
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ value: string, text: string, architecture: string }[]>}
 */
export async function listKyruneModels(key, signal) {
    const response = await fetch(`${IMAGES_URL}/models`, { headers: { Authorization: `Bearer ${key}` }, signal });
    if (!response.ok) {
        throw await toError(response);
    }
    const data = await response.json();
    return (Array.isArray(data?.data) ? data.data : [])
        .filter(model => model?.id)
        .map(model => ({ value: String(model.id), text: String(model.name || model.id), architecture: String(model.architecture ?? '') }));
}

/**
 * The LoRAs the key can use: Kyrune's own and the member's uploads, each for one architecture.
 * @param {string} key
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ loras: { id: string, name: string, architecture: string, category: string, strength: number, owned: boolean }[], max: number }>}
 *   max: how many one picture takes, 0 when Kyrune didn't say
 */
export async function listKyruneLoras(key, signal) {
    const response = await fetch(`${IMAGES_URL}/loras`, { headers: { Authorization: `Bearer ${key}` }, signal });
    if (!response.ok) {
        throw await toError(response);
    }
    const data = await response.json();
    const loras = (Array.isArray(data?.data) ? data.data : [])
        .filter(lora => lora?.id)
        .map(lora => ({
            id: String(lora.id),
            name: String(lora.name || lora.id),
            architecture: String(lora.architecture ?? ''),
            category: String(lora.category ?? ''),
            strength: Number.isFinite(Number(lora.default_strength)) ? Number(lora.default_strength) : 0.8,
            owned: !!lora.owned,
        }));
    return { loras, max: Number(data?.max_loras) || 0 };
}

/**
 * Makes one picture: creates the job, then checks on it until it's done.
 * @param {{
 *   key: string, prompt: string, negative?: string, model?: string, width?: number, height?: number,
 *   loras?: { id: string, strength: number }[],
 *   sampling?: { steps?: number, cfg_scale?: number, sampler?: string, scheduler?: string },
 *   onStatus?: (status: 'queued' | 'processing') => void, signal?: AbortSignal,
 * }} request
 * @returns {Promise<({ image: string, format: string } | { url: string }) & { lorasIgnored?: number }>} The
 *   picture in base64, or, if it couldn't be downloaded, its address; lorasIgnored: how many LoRAs Kyrune
 *   skipped because they don't fit the model
 */
export async function generateKyruneImage({ key, prompt, negative = '', model = '', width, height, loras = [], sampling = {}, onStatus = () => {}, signal }) {
    const auth = { Authorization: `Bearer ${key}` };
    // No Idempotency-Key: Kyrune doesn't allow that header from browsers. Only a request turned away by the rate limit is
    // made again (it made no picture)
    let created;
    for (let attempt = 0; ; attempt++) {
        await turn(signal);
        created = await fetch(`${IMAGES_URL}/generations`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            prompt,
            negative_prompt: negative || undefined,
            model: model || undefined,
            width: Number.isFinite(width) ? Math.round(width) : undefined,
            height: Number.isFinite(height) ? Math.round(height) : undefined,
            loras: loras.length ? loras : undefined,
            // Steps, CFG, sampler and scheduler as the model's page recommends: Kyrune takes them, though its docs list only steps
            ...sampling,
        }),
        signal,
        });
        if (created.status !== 429 || attempt >= CREATE_RETRIES) {
            break;
        }
        onStatus('waiting');
        await wait(RATE_LIMIT_WAIT_MS, signal);
    }
    if (!created.ok) {
        throw await toError(created);
    }
    const job = await created.json();
    if (!job?.id) {
        throw new Error('Kyrune: the picture job was not created.');
    }
    const ignored = Number(job.loras_ignored) || 0;
    const extra = ignored > 0 ? { lorasIgnored: ignored } : {};
    onStatus('queued');

    const statusUrl = `${IMAGES_URL}/generations/${encodeURIComponent(job.id)}`;
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
        await wait(POLL_INTERVAL_MS, signal);
        await turn(signal);
        const response = await fetch(statusUrl, { headers: auth, signal });
        if (response.status === 429) {
            await wait(RATE_LIMIT_WAIT_MS, signal);
            continue;
        }
        if (!response.ok) {
            throw await toError(response);
        }

        const status = await response.json();
        if (status?.status === 'queued' || status?.status === 'processing') {
            onStatus(status.status);
            continue;
        }
        if (status?.status !== 'succeeded') {
            const reason = status?.error?.message || status?.error || status?.detail || status?.message || status?.status;
            throw new Error(`Kyrune: the picture failed${reason ? ` (${reason})` : ''}.`);
        }

        const picture = status?.images?.[0];
        // Kyrune usually returns the picture inline
        if (picture?.b64_json) {
            const image = String(picture.b64_json).replace(/^data:[^,]*,/, '');
            return { image, format: getImageFormat(image, status?.output_format), ...extra };
        }
        if (!picture?.url) {
            throw new Error('Kyrune: the job finished without a picture.');
        }

        const fileUrl = new URL(picture.url, KYRUNE_ORIGIN);
        try {
            await turn(signal);
            const file = await fetch(fileUrl, { headers: fileUrl.origin === KYRUNE_ORIGIN ? auth : {}, signal });
            if (!file.ok) {
                throw await toError(file);
            }
            const image = toBase64(await file.arrayBuffer());
            return { image, format: getImageFormat(image, (file.headers.get('content-type') || '').split('/')[1]), ...extra };
        } catch (error) {
            if (signal?.aborted) {
                throw error;
            }
            console.warn('[Phone Photos] Could not download the picture from Kyrune, linking to it instead', error);
            return { url: fileUrl.href, ...extra };
        }
    }
    throw new Error('Kyrune: timed out waiting for the picture. It may still appear in your Kyrune account.');
}
