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
// Profile ids differ per device: ship the names too, so another device uses its own profile of the same name
const profiles = all.extension_settings?.connectionManager?.profiles ?? [];
const nameOf = id => profiles.find(profile => profile.id === id)?.name ?? '';
if (settings.promptProfile) {
    settings.promptProfileName = nameOf(settings.promptProfile) || settings.promptProfileName || '';
}
if (settings.tracker?.profile) {
    settings.tracker.profileName = nameOf(settings.tracker.profile) || settings.tracker.profileName || '';
}
// Never shipped: the key, which snapshot this install already has, and which install this is (the snapshot names it,
// so this install doesn't take its own settings back)
const exportedFrom = settings.installId ?? '';
delete settings.kyruneKey;
delete settings.appliedSnapshot;
delete settings.installId;
const snapshot = { version: new Date().toISOString(), exportedFrom, note: 'Phone Photos settings without the Kyrune key. Applied once per version on any other install; paste your key in the panel.', settings };
fs.writeFileSync(path.resolve(here, '../my-settings.json'), JSON.stringify(snapshot, null, 1) + '\n');
console.log(`my-settings.json written (${Object.keys(settings).length} settings, version ${snapshot.version}); the Kyrune key left out${exportedFrom ? '' : '. This install has no id yet: reload SillyTavern once, then export again, or it will take these settings back'}`);
