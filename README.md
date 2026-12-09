# Phone Photos

A SillyTavern extension for texting-style characters. When a character's message contains a photo marker such as

```
**[Elena 21:13]** [📷 Selfie: Elena at a dim bar table, a half-finished cocktail beside her, mouthing "hi" to the camera]
```

the marker is shown as a real picture in the chat, made with whatever source you use in SillyTavern's Image Generation extension.

## How it works

- **Markers:** `[📷 Photo: …]`, `[📷 Selfie: …]` and `[📷 Screenshot: …]` (📸 works too). The kind is not case-sensitive.
- **New messages:** pictures are made automatically, up to 3 per message by default. Photos and Selfies are on by default. Screenshots are off, because most are of chats or apps, which image models can't draw; when one shows a photo (a profile picture, say), **Generate** draws just that photo.
- **Greetings and older messages:** never made automatically, so opening a chat doesn't spend anything. Each of their markers shows a **Generate** button.
- **Viewing:** tap a picture to open it over the chat (tap it again to zoom, tap outside to close). Hovering a picture shows its prompt.
- **Making a picture again:** hover over it and click ↻ for the same prompt with a new seed, or ✎ to see and change the prompt first.
- **While a picture is being made**, it shows what's happening and for how long: *Writing the prompt* (the chat model) and then *Drawing the picture* (the image source). When remaking one, the old picture stays, dimmed, until the new one is ready.
- **The message text doesn't change:** the model keeps seeing the marker, not an image. Pictures are stored with the message (and the swipe they belong to) and saved to the character's gallery.
- **Prompts:** the chat model turns each description into a prompt for your **model type** (one small extra request per picture), using the saved looks of everyone in it. If it can't (it refuses, or the request fails), the looks, the kind's tags and the description are used as they are. Turn **Have the chat model write each picture's prompt** off to always do that.
- **Who is in a picture:** the character, in their selfies and in pictures that name them; and anyone from **Other people** whose name is in the description. People who aren't listed are drawn from the description alone.

## Keeping people consistent

With a character's chat open, the Phone Photos panel shows their settings, saved on their card (`data.extensions.phone_photos`) so they travel with it when you export or share it:

- **Looks:** Danbooru tags for what never changes, always in this order: people count (`1girl`, `1boy`), `adult woman` / `adult man`, hair colour, length and style, eye colour, skin, face details, build, breast size or physique, tattoos and piercings. No clothes: each photo dresses them for the moment. For tag-based model types, these tags are put at the start of every prompt they're in, in this order, even if the chat model dropped some.
- **Avoid:** tags for their negative prompt, such as anything that would make them look younger and traits opposite to their looks (`blonde hair` for a brunette). A tag is left out when the picture's prompt asks for it, for example someone else's black hair.
- **Other people:** one per line, `Name: looks`, for scenario cards and side characters.
- **Write from card:** the chat model fills in all three from the card's description and lorebook. Check the result: where the card says nothing (eye colour, say), the chat model picks something.

If Looks is empty, Image Generation's Character-specific prompt prefix is used instead.

## Model types

Different model families want different prompts. Set **Model type** to match the model you use; it isn't detected.

| Model type | Prompt | Quality tags added |
| --- | --- | --- |
| Illustrious | Danbooru tags | `masterpiece, best quality, amazing quality, very aesthetic, absurdres` |
| NoobAI | Danbooru tags | `masterpiece, best quality, newest, absurdres, highres` |
| Pony | Danbooru tags | `score_9, score_8_up, score_7_up` |
| Anima | Danbooru tags, then one sentence | `masterpiece, best quality` |
| Krea | 2 to 4 plain sentences; looks are turned into description | none |

Each type also has its own negative prompt. While **Use the model type's quality tags** is on, these replace Image Generation's common prompt prefix and negative prompt for Phone Photos pictures (other images are unaffected). Put style words you want on every picture, such as `semi-realistic`, in **Style tags**.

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
- **Model type**, **Have the chat model write each picture's prompt**, **Use the model type's quality tags** and **Style tags**: see above
- **[Character]'s pictures:** shown in a one-on-one chat. **Looks**, **Avoid**, **Other people** and **Photo reminders** are saved on the card. **Model** and **Model type** override the ones above for that character and are saved in your settings, because model names depend on your image source.
- Show the description under each picture
- Extra tags for each kind (default for selfies: `selfie, looking at viewer`), added to every picture of that kind

## Command

`/phonephotos [message id]` makes the missing pictures in a message (default: the last character message), for the kinds ticked in settings. It returns how many it made.

## Writing characters for it

Tell the model how to write photos, for example in the system prompt:

> Photos are written as [📷 Photo: description] and selfies as [📷 Selfie: description]. Describe what is visible: clothes, place, pose and framing.

Descriptions that say what can be seen make much better pictures than ones that only hint at what happened.

## Notes

- If you edit a marker's description, its old picture is no longer shown. Click **Generate** to make one for the new description.
- After changing someone's looks, ↻ still reuses each picture's saved prompt. Use ✎, clear the box and click **Make again** to have a new prompt written with the new looks.
- Every picture uses your image source's credits or quota.
