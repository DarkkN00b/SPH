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
 * The image models the key can use.
 * @param {string} key
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ value: string, text: string }[]>}
 */
export async function listKyruneModels(key, signal) {
    const response = await fetch(`${IMAGES_URL}/models`, { headers: { Authorization: `Bearer ${key}` }, signal });
    if (!response.ok) {
        throw await toError(response);
    }
    const data = await response.json();
    return (Array.isArray(data?.data) ? data.data : [])
        .filter(model => model?.id)
        .map(model => ({ value: String(model.id), text: String(model.name || model.id) }));
}

/**
 * Makes one picture: creates the job, then checks on it until it's done.
 * @param {{
 *   key: string, prompt: string, negative?: string, model?: string, width?: number, height?: number,
 *   onStatus?: (status: 'queued' | 'processing') => void, signal?: AbortSignal,
 * }} request
 * @returns {Promise<{ image: string, format: string } | { url: string }>} The picture in base64, or, if it
 *   couldn't be downloaded, its address
 */
export async function generateKyruneImage({ key, prompt, negative = '', model = '', width, height, onStatus = () => {}, signal }) {
    const auth = { Authorization: `Bearer ${key}` };
    // No Idempotency-Key: Kyrune doesn't allow that header from browsers, and the request is never retried
    const created = await fetch(`${IMAGES_URL}/generations`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            prompt,
            negative_prompt: negative || undefined,
            model: model || undefined,
            width: Number.isFinite(width) ? Math.round(width) : undefined,
            height: Number.isFinite(height) ? Math.round(height) : undefined,
        }),
        signal,
    });
    if (!created.ok) {
        throw await toError(created);
    }
    const job = await created.json();
    if (!job?.id) {
        throw new Error('Kyrune: the picture job was not created.');
    }
    onStatus('queued');

    const statusUrl = `${IMAGES_URL}/generations/${encodeURIComponent(job.id)}`;
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
        await wait(POLL_INTERVAL_MS, signal);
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
            return { image, format: getImageFormat(image, status?.output_format) };
        }
        if (!picture?.url) {
            throw new Error('Kyrune: the job finished without a picture.');
        }

        const fileUrl = new URL(picture.url, KYRUNE_ORIGIN);
        try {
            const file = await fetch(fileUrl, { headers: fileUrl.origin === KYRUNE_ORIGIN ? auth : {}, signal });
            if (!file.ok) {
                throw await toError(file);
            }
            const image = toBase64(await file.arrayBuffer());
            return { image, format: getImageFormat(image, (file.headers.get('content-type') || '').split('/')[1]) };
        } catch (error) {
            if (signal?.aborted) {
                throw error;
            }
            console.warn('[Phone Photos] Could not download the picture from Kyrune, linking to it instead', error);
            return { url: fileUrl.href };
        }
    }
    throw new Error('Kyrune: timed out waiting for the picture. It may still appear in your Kyrune account.');
}
