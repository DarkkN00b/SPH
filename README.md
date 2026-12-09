# Phone Photos

A SillyTavern extension for texting-style characters. When a character's message contains a photo marker such as

```
**[Elena 21:13]** [📷 Selfie: Elena at a dim bar table, a half-finished cocktail beside her, mouthing "hi" to the camera]
```

the marker is shown as a real picture in the chat. The picture's prompt is written from the character cards and what's happening in the scene, and the picture is made with Kyrune or with whatever source you use in SillyTavern's Image Generation extension.

## How it works

- **Markers:** `[📷 Photo: …]`, `[📷 Selfie: …]` and `[📷 Screenshot: …]` (📸 works too). The kind is not case-sensitive.
- **Making pictures:** each marker shows a **Generate** button: tap it to make that picture, so a message with two photos gets two buttons. Nothing is made, or spent, until you tap. If you'd rather have new messages' pictures made as soon as they arrive, turn on **Make pictures automatically for new messages**: then up to 3 per message are made, for the kinds you tick (Photos and Selfies by default; Screenshots are off, because most are of chats or apps, which image models can't draw). Greetings are never made automatically.
- **Viewing:** tap a picture to open it over the chat (tap it again to zoom, tap outside to close). Hovering a picture shows its prompt.
- **Making a picture again:** hover over it and click ↻: a new prompt is written from the card and the scene as they are now, then the picture is made. To keep the prompt instead, click ✎: it opens the saved prompt, which you can change or leave as it is, then **Make again**.
- **While a picture is being made**, it shows what's happening and for how long: *Writing the prompt*, then *Waiting in Kyrune's queue* and *Drawing the picture*. When remaking one, the old picture stays, dimmed, until the new one is ready. If it fails, a message says why.
- **The message text doesn't change:** the model keeps seeing the marker, not an image. Pictures are stored with the message (and the swipe they belong to) and saved to the character's gallery.

## Prompts: from the cards and the scene

The **prompt model** writes each picture's prompt (one small extra request per picture). It gets:

- **How people look:** the base prompts of characters you've added (see below); the character's card description; the lorebook entries (from the card's own book and its linked lorebook) for anyone named in the photo's description or present in the scene; and your persona, when you're in the picture.
- **What's happening:** the photo's description, [zTracker](https://github.com/Zaakh/SillyTavern-zTracker)'s latest scene notes (time, place, light, who's there, what they wear, how they're positioned, their faces and the mood), and the last 6 messages. The description wins where they disagree. Notes a camera can't see, such as scent, breathing, cycle, trust or plans, are left out. Everyone whose face is in the picture gets an expression, and everyone is dressed exactly as the description and notes say right now, with each visible piece's colour and how it's worn (pulled up, open, off one shoulder), never with clothes added or taken off on the writer's own. Only modules zTracker has switched on are read, so a deleted module's old notes don't count. Under **Prompts** you choose which modules feed pictures. Modules about wants, story or thoughts (kinks, desire, plot, mind) start unticked, unless their name also says scene, photo, look or body: a merged "Scene and Mind" module starts ticked, and its mind, relationship and cast fields are left out anyway. A module you run by hand, such as a body sheet, counts from any earlier message, while one that runs after every reply counts only from the last 20. When a module that runs after every reply is ticked, a picture waits while zTracker writes that message's notes, so the prompt matches what just happened. The picture shows "Waiting for zTracker's scene notes…" until then.

**No notes, no picture.** A picture made without its message's notes would follow an older moment, so none is made, and a message says why, when zTracker is still busy after 5 minutes; when a ticked module that runs after every reply wrote no notes on the message (it failed, was stopped, or never ran there, as on messages from before you used it); or when the module set to run before each picture fails. Run zTracker on the message, then tap **Generate** again. Modules that run on your messages only, or skip the message under **Skip First X Messages**, aren't needed; neither is anything when zTracker is switched off in SillyTavern's extensions, or when **Use zTracker's notes** is off. A picture made again from a prompt you edited (✎) doesn't use the notes, so it's always made.

**A photo shows the moment it's sent.** The prompt model reads the photo's message only up to the photo, never what happens after it. zTracker writes its notes for the end of a message, so when the message goes on after the photo (she gets changed, they move on, or another photo follows), the notes from before that message are used instead, and the prompt model is told the message up to the photo happened after them. Only when there are no earlier notes does it get that message's own notes, marked as written after the photo, and then an added character's outfit isn't taken from them. A photo with nothing but a time stamp or emoji after it ends its message, so the message's own notes are used.

Choose the **Prompt model** from your connection profiles, so prompts can come from a different (cheaper, or less restricted) model than the chat; "Same as the chat" uses the chat's connection. If the prompt model refuses or fails, the description is used as the prompt.

### A photo module for zTracker (optional)

[`ztracker/gf-photo.json`](ztracker/gf-photo.json) is a zTracker module made for pictures, to go with the GF modules (GF Scene, or GF Scene and Mind, and GF Body sheet). Instead of prose it keeps what a camera would see of everyone in the scene as Danbooru tags: each person's outfit and how it's worn, how their hair is worn (never its colour or length), their expression, pose and visible marks, plus the place and light. It reads the latest scene record and body sheet, its own previous record and the last 2 messages, and copies unchanged tags word for word, so outfits and wording stay the same from picture to picture. It never goes into the roleplay's own prompt.

It costs a call only for messages with pictures:

1. In zTracker, import `gf-photo.json` with the module **Import** button. Give it the same connection as your other modules and leave its **Auto** off.
2. Keep it below GF Scene (or GF Scene and Mind) in zTracker's module order: a module reads only the modules above it.
3. In Phone Photos, under **Prompts**, set **Run before each picture** to GF Photo.

Before a message's pictures are written, Phone Photos waits for zTracker's own modules, then runs GF Photo on that message if it has no notes there yet (with zTracker's `/ztracker-generate`), and the prompt model gets its tags with the other notes. An added character's outfit starts from GF Photo's outfit for them when that's newer than their last picture's. If it fails, the pictures go ahead with the other notes, after one warning. For other tracker setups, change which modules it reads in zTracker; any module whose people have a `name` and an `outfit` field works the same way.

## Characters: base prompts

So that a character looks the same in every picture, add their card under **Characters**: search your cards by name and pick one. The prompt model then writes the card's **base prompt**, how they always look (hair colour, length and style, eyes, face, skin, build, chest, tattoos and piercings), from the card's description and personality, in the format of that card's model type. Hair words tag models don't know are fixed, as described under Model types.

Whenever that character is in a picture, their base prompt goes into the prompt word for word, after the people count and before the scene. A character is in a picture when it's their selfie, or the description names them, by the card name, the name without a subtitle (Lily for "Lily - Your Roommate"), or the first name. The prompt model is told not to describe their looks itself, only their clothes, pose, expression and what they're doing. When everyone in the picture has a base prompt, any hair colour, hair length, eye colour or chest size the prompt model writes anyway is dropped where a base prompt gives one.

**Outfits are tracked per chat.** Each picture saves what every added character in it is wearing, and their next picture in that chat starts from it, or from a photo module's outfit for them when that's newer (see above). The prompt model writes the outfit on its own line, changing only what the photo description, zTracker's notes or the latest messages say changed (a dress pulled up, a shirt taken off, a change of clothes), and the outfit goes into the prompt word for word after the base prompt. Making a picture again starts from the outfit before it, not its own. The Characters list shows each one's outfit in the open chat: edit it to change what their next picture starts from, type one before their first picture, or empty it to let the scene decide afresh.

Each model type gets its own base prompt, written the first time a picture needs it. You can edit a base prompt in the list, press **Write again** to have it rewritten from the card, or **Remove** the card. A card that is a scenario or describes several people gets no base prompt, and its pictures use the card as before. Characters you haven't added work as before too: the prompt model reads their card and is told to keep their looks exactly as it says.

## Model types

Different image model families want different prompts. Set **Model type** to match the model you use; it isn't detected.

| Model type | Prompt | Quality tags added |
| --- | --- | --- |
| Illustrious | Danbooru tags | `masterpiece, best quality, amazing quality, very aesthetic, absurdres` |
| NoobAI | Danbooru tags | `masterpiece, best quality, newest, absurdres, highres` |
| Pony | Danbooru tags | `score_9, score_8_up, score_7_up` |
| Anima | Danbooru tags, then one sentence | `masterpiece, best quality` |
| Krea | 2 to 4 plain sentences | none |

Each type also has its own negative prompt. Illustrious uses `worst quality, low quality, bad quality, lowres, blurry, ugly, bad anatomy, bad hands, missing fingers, extra fingers, watermark, signature, jpeg artifacts, text, sketch, artist name, username`. You can change the quality tags and negative prompt of the selected model type under **Pictures**, and **Reset to defaults** brings these back. Every picture's negative prompt also includes `child, loli, shota, aged down`, which can't be removed. For tag models, hair words they don't know become the Danbooru tag (`chestnut hair` becomes `brown hair`, shoulder-length becomes `medium hair`). The negative prompt also gets the hair those models drift to: `brown hair` adds `red hair, orange hair`, and `medium hair` adds `long hair, very long hair`, unless someone in the picture has that hair. Put style words you want on every picture, such as `semi-realistic`, in **Style tags**.

**Rating tags.** Tag models draw nudity and sex reliably only with a rating tag that allows it. The prompt model starts its reply with a rating (general, sensitive, questionable or explicit), the picture's tags are checked too (nude, nipples, pussy, sex, cum and so on), and the stronger of the two counts, so an explicit picture can't go out without its tag. The model type's tag for that rating goes right after the quality tags:

| Model type | general | sensitive | questionable | explicit |
| --- | --- | --- | --- | --- |
| Illustrious, NoobAI | `general` | `sensitive` | `nsfw` | `nsfw, explicit` |
| Anima | `safe` | `sensitive` | `nsfw` | `nsfw, explicit` |
| Pony | `rating_safe` | `rating_questionable` | `rating_questionable` | `rating_explicit` |

Krea gets none. So that tame pictures stay tame, a general picture adds `nsfw, explicit` to the negative prompt (Pony: `rating_explicit, rating_questionable`) and a sensitive one adds `explicit` (Pony: `rating_explicit`). Rating tags the prompt model puts in the prompt itself are replaced by these. Turn it off with **Add a rating tag** under **Pictures**.

**Selfies show no phone.** In a selfie that isn't a mirror selfie, the phone is the camera, so phone tags are taken out of the prompt and `holding phone, cellphone, smartphone` go into the negative prompt. Tag models otherwise tend to put a phone in the other hand.

## Picture source

- **Kyrune:** built in. Paste your Kyrune key (`kyr_…`, with the `images` permission); the model list loads from your account. Requests go from your browser straight to `kyrune.red`, and the key is saved in your SillyTavern settings and sent nowhere else.
- **Image Generation:** uses its current source, settings and model list. With **Use the model type's quality tags** on, those replace Image Generation's common prompt prefix and negative prompt for these pictures only.

## Getting more photos

A picture is only made when the character writes a marker. Two things help when they don't send many:

- **Photo reminders** (per character, saved on the card): **Sometimes** adds a short reminder to the prompt when none of their last 4 messages had a photo. **Often** adds it before every reply. The reminder only suggests sending a photo while texting, so in-person scenes aren't affected. It's never added to background requests, to writing as you, or in group chats.
- **Camera button** in a character message's ⋯ menu, or `/sendphoto [message id]`: the character sends a photo from that moment. The prompt model writes the description from the scene, the marker is added to the end of the message so the story knows about it, and the picture is made. Texting-style messages get a new `**[Name HH:MM]**` line a minute after their last one.

## Install

In SillyTavern, open **Extensions → Install extension** and paste this repository's URL. Then, under **Extensions → Phone Photos**, either choose **Kyrune** and paste your key, or turn on **Image Generation** with a working source. zTracker and Connection Manager are optional.

## Settings

Under **Extensions → Phone Photos**:

- Show pictures in place of markers; make them automatically for new messages (off by default), and for which kinds
- **Pictures:** source, Kyrune key, model, model type, quality tags and negative prompt for that type, rating tags, style tags
- **Prompts:** write prompts from the cards and the scene, prompt model, use zTracker's notes, which zTracker modules, and a zTracker module to run before each picture
- **Characters:** add cards; see, edit or rewrite each one's base prompt for its model type; see or edit their outfit in the open chat
- **[Character]'s pictures** (one-on-one chats): photo reminders (saved on the card), and a model and model type for just that character (saved in your settings, because model names depend on your source)
- **Layout:** most pictures per message; portrait or landscape for each picture (default 832×1216 or 1216×832: selfies and screenshots are portrait, photos are portrait unless the description sounds like a wide scene); descriptions under pictures; extra tags for each kind (default for selfies: `selfie, looking at viewer`)

## Commands

- `/phonephotos [message id]` makes the missing pictures in a message (default: the last character message), for the kinds ticked in settings. It returns how many it made.
- `/sendphoto [message id]` has the character send a photo from that moment.

## Writing characters for it

Tell the model how to write photos, for example in the system prompt:

> Photos are written as [📷 Photo: description] and selfies as [📷 Selfie: description]. Describe what is visible: clothes, place, pose and framing.

Descriptions that say what can be seen make much better pictures than ones that only hint at what happened.

## Notes

- If you edit a marker's description, its old picture is no longer shown. Click **Generate** to make one for the new description.
- Every picture uses your image source's credits or quota, and the prompt model's.
