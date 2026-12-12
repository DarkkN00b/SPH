// Writes your Phone Photos settings into my-settings.json, which the extension applies on any install of it (a phone)
// that hasn't had this version yet. The Kyrune key is never written: paste it once on each device.
// node tools/export-settings.mjs [path to SillyTavern's settings.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = process.argv[2] ?? path.resolve(here, '../../../settings.json');
const all = JSON.parse(fs.readFileSync(source, 'utf8'));
const settings = structuredClone(all.extension_settings?.phone_photos ?? {});
// Never shipped: the key, and which snapshot this install already has
delete settings.kyruneKey;
delete settings.appliedSnapshot;
const snapshot = { version: new Date().toISOString(), note: 'Phone Photos settings without the Kyrune key. Applied once per version on any install; paste your key in the panel.', settings };
fs.writeFileSync(path.resolve(here, '../my-settings.json'), JSON.stringify(snapshot, null, 1) + '\n');
console.log(`my-settings.json written (${Object.keys(settings).length} settings, version ${snapshot.version}); the Kyrune key left out`);
