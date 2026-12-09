# Phone Photos

A SillyTavern extension for texting-style characters. When a character's message contains a photo marker such as

```
**[Elena 21:13]** [📷 Selfie: Elena at a dim bar table, a half-finished cocktail beside her, mouthing "hi" to the camera]
```

the marker is shown as a real picture in the chat, made with whatever source you use in SillyTavern's Image Generation extension.

## How it works

- **Markers:** `[📷 Photo: …]`, `[📷 Selfie: …]` and `[📷 Screenshot: …]` (📸 works too). The kind is not case-sensitive.
- **New messages:** pictures are made automatically, up to 3 per message by default. Photos and Selfies are on by default; Screenshots are off, because image models draw app screens poorly.
- **Greetings and older messages:** never made automatically, so opening a chat doesn't spend anything. Each of their markers shows a **Generate** button.
- **Making a picture again:** hover over it and click ↻.
- **The message text doesn't change:** the model keeps seeing the marker, not an image. Pictures are stored with the message (and the swipe they belong to) and saved to the character's gallery.
- **Prompts:** the marker's description is used as written. Selfies, and pictures that name the character, start with the character's prompt prefix from **Image Generation → Character-specific prompt prefix**. Put the character's looks there to keep them consistent.

## Install

In SillyTavern, open **Extensions → Install extension** and paste this repository's URL. **Image Generation** must be turned on, with a working source.

## Settings

Find them under **Extensions → Phone Photos**:

- Show pictures in place of markers
- Make pictures automatically for new messages, and for which kinds
- The most pictures made automatically per message
- **Model for pictures:** use a different model from the one Image Generation uses, chosen from its list for the current source (for example, your Kyrune models)
- **Model for [character]:** shown in a one-on-one chat, overrides the model above for that character
- Show the description under each picture
- Extra tags for each kind (default for selfies: `selfie, looking at viewer`)

## Command

`/phonephotos [message id]` makes the missing pictures in a message (default: the last character message), for the kinds ticked in settings. It returns how many it made.

## Writing characters for it

Tell the model how to write photos, for example in the system prompt:

> Photos are written as [📷 Photo: description] and selfies as [📷 Selfie: description]. Describe what is visible: clothes, place, pose and framing.

Descriptions that say what can be seen make much better pictures than ones that only hint at what happened.

## Notes

- If you edit a marker's description, its picture no longer matches it. Click **Generate** to make a new one.
- Every picture uses your image source's credits or quota.
