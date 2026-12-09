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
- **Prompts:** the marker's description is used as written. Selfies, and pictures that name the character, start with the character's **Looks**, and add their **Avoid** list to the negative prompt. If Looks is empty, Image Generation's Character-specific prompt prefix is used instead.
- **Keeping a character consistent:** with a character's chat open, set their **Looks** in the Phone Photos panel. They're saved on the character's card (`data.extensions.phone_photos`), so they stay with the character when you export or share the card. Describe what never changes (hair, eyes, freckles, build), not clothes or hairstyle, which the descriptions cover.

## Getting more photos

A picture is only made when the character writes a marker. Two things help when they don't send many:

- **Photo reminders** (per character, saved on the card): **Sometimes** adds a short reminder to the prompt when none of their last 4 messages had a photo. **Often** adds it before every reply. The reminder only suggests sending a photo while texting, so in-person scenes aren't affected. It's never added to background requests, to writing as you, or in group chats.
- **Camera button** in a character message's ⋯ menu, or `/sendphoto [message id]`: the character sends a photo from that moment. The chat model writes the description (one small extra request), the marker is added to the end of the message so the story knows about it, and the picture is made. Texting-style messages get a new `**[Name HH:MM]**` line a minute after their last one.

## Install

In SillyTavern, open **Extensions → Install extension** and paste this repository's URL. **Image Generation** must be turned on, with a working source.

## Settings

Find them under **Extensions → Phone Photos**:

- Show pictures in place of markers
- Make pictures automatically for new messages, and for which kinds
- The most pictures made automatically per message
- **Portrait or landscape:** picked for each picture (default 832×1216 or 1216×832). Selfies and screenshots are portrait, because phones are held upright. Photos are portrait unless the description sounds like a wide scene: a view, skyline, street, beach, room, dinner table or group. Turn it off to use Image Generation's size.
- **Model for pictures:** use a different model from the one Image Generation uses, chosen from its list for the current source (for example, your Kyrune models)
- **[Character]'s pictures:** shown in a one-on-one chat. **Looks** and **Avoid** are saved on the card. **Model** overrides the model above for that character and is saved in your settings, because model names depend on your image source.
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
