# Phone Photos

A SillyTavern extension for texting-style characters. When a character's message contains a photo marker such as

```
**[Elena 21:13]** [📷 Selfie: Elena at a dim bar table, a half-finished cocktail beside her, mouthing "hi" to the camera]
```

the marker is shown as a real picture in the chat. The picture's prompt is written from the character cards and what's happening in the scene, and the picture is made with Kyrune or with whatever source you use in SillyTavern's Image Generation extension.

## How it works

- **Markers:** `[📷 Photo: …]`, `[📷 Selfie: …]` and `[📷 Screenshot: …]` (📸 works too). The kind is not case-sensitive.
- **Making pictures:** each marker shows a **Generate** button: tap it to make that picture, so a message with two photos gets two buttons. Nothing is made, or spent, until you tap. If you'd rather have new messages' pictures made as soon as they arrive, turn on **Make pictures automatically for new messages**: then up to 3 per message are made, for the kinds you tick (Photos and Selfies by default; Screenshots are off, because most are of chats or apps, which image models can't draw). Greetings are never made automatically.
- **Viewing:** tap a picture to open it over the chat (tap it again to zoom, tap outside to close). Hovering a picture shows why it was sent, as the prompt model read it, and its prompt.
- **Making a picture again:** hover over it and click ↻: a new prompt is written from the card and the scene as they are now, then the picture is made. To keep the prompt instead, click ✎: it opens the saved prompt, which you can change or leave as it is, then **Make again**.
- **While a picture is being made**, it shows what's happening and for how long: *Writing the prompt*, then *Waiting in Kyrune's queue* and *Drawing the picture*. When remaking one, the old picture stays, dimmed, until the new one is ready. If it fails, a message says why.
- **The message text doesn't change:** the model keeps seeing the marker, not an image. Pictures are stored with the message (and the swipe they belong to) and saved to the character's gallery.
- **The 👁 in the bar** (next to ☰ and the wand under the chat): **POV: what you see now**, **Send a photo now**, each sheet as it stands, writing the last reply's sheets again, and **Keep sheets** on or off. It acts on the latest message, and pulses while sheets are being written.

## Prompts: from the cards and the scene

The **prompt model** writes each picture's prompt (one small extra request per picture). It gets:

- **How people look:** the base prompts of the people in the picture (characters, you and side characters; see below); the character's card description; the lorebook entries (from the card's own book and its linked lorebook) for anyone named in the photo's description or present in the scene; and your persona, when you're in the picture.
- **What's happening:** the photo's description, [zTracker](https://github.com/Zaakh/SillyTavern-zTracker)'s latest scene notes (time, place, light, who's there, what they wear, how they're positioned, their faces and the mood), and the last 6 messages. The description wins where they disagree. Notes a camera can't see, such as scent, breathing, cycle, trust or plans, are left out. Everyone whose face is in the picture gets an expression, and everyone is dressed exactly as the description and notes say right now, with each visible piece's colour and how it's worn (pulled up, open, off one shoulder), never with clothes added or taken off on the writer's own. Only modules zTracker has switched on are read, so a deleted module's old notes don't count. Under **Prompts** you choose which modules feed pictures. Modules about wants, story or thoughts (kinks, desire, plot, mind) start unticked, unless their name also says scene, photo, look or body: a merged "Scene and Mind" module starts ticked, and its mind, relationship and cast fields are left out anyway. A module you run by hand, such as a body sheet, counts from any earlier message, while one that runs after every reply counts only from the last 20. When a module that runs after every reply is ticked, a picture waits while zTracker writes that message's notes, so the prompt matches what just happened. The picture shows "Waiting for zTracker's scene notes…" until then.

**Notes are made when a picture needs them.** A picture made without its message's notes would follow another moment. So when you tap **Generate**, Phone Photos first waits while zTracker writes the message's notes, then has zTracker write the ones still missing (with its `/ztracker-generate` command): a ticked module that runs after every reply but wrote no notes there (it failed, was stopped, or never ran there, as on messages from before you used it), and the module set to run before each picture. A swipe zTracker didn't run on counts as having no notes: SillyTavern starts a new swipe with a copy of the previous swipe's notes, which are about a different reply. If zTracker is still busy after 5 minutes, or a module fails, no picture is made, and a message says why. Modules that run on your messages only, or skip the message under **Skip First X Messages**, aren't needed; neither is anything when zTracker is switched off in SillyTavern's extensions, or when **Use zTracker's notes** is off. A picture made again from a prompt you edited (✎) doesn't use the notes, so it's always made.

**Why the photo is sent comes first.** Before the prompt, the prompt model writes one line on why the character sends the photo and what they want you to see (to show off a dress, to prove where they are, to tease, to say goodnight), from the messages, the description and what they text right after the photo. The picture is then made for that reason: what it's meant to show is in frame, and a photo about something else (the view, a meal, a goodnight hello) is framed on that, without showing more of them than it takes. The reason is saved with the picture: hover it, or open ✎, to see it. A picture made again from ✎ keeps its reason.

**A photo shows the moment it's sent.** The prompt model reads the photo's message only up to the photo, never what happens after it. The one exception is the words texted right after the photo, up to their next text or photo: they're given apart, marked as not in the photo, because they often say why it was sent ("Like it? 😏"). Narration after the photo (*she peels the dress off*) is left out. zTracker writes its notes for the end of a message, so when the message goes on after the photo (she gets changed, they move on, or another photo follows), the notes from before that message are used instead, and the prompt model is told the message up to the photo happened after them. Only when there are no earlier notes does it get that message's own notes, marked as written after the photo, and then an added character's outfit isn't taken from them. A photo with nothing but a time stamp or emoji after it ends its message, so the message's own notes are used.

**Run before each picture** (under **Prompts**) is for a zTracker module you'd rather run only for pictures: turn its **Auto** off in zTracker and choose it here. It then runs on a message when you tap **Generate**, if the message has no notes of its own from it, and costs a call only for messages with pictures. Its notes are only as fresh as the last picture, though, so a module the roleplay itself reads (such as a scene tracker that's also put into the chat's prompt) won't be updated between pictures. If it fails, no picture is made.

Choose the **Prompt model** from your connection profiles, so prompts can come from a different (cheaper, or less restricted) model than the chat; "Same as the chat" uses the chat's connection. If the prompt model refuses or fails, the description is used as the prompt.

With **Keep sheets** on (see below), pictures read the sheets ticked **Pictures use it** in place of zTracker's notes, and the paragraphs above about zTracker apply to those sheets: a picture waits while its message's sheets are written, and writes the ones it needs that are missing.

## Sheets: notes on the scene

Sheets are Phone Photos' own tracker, in place of zTracker. A sheet is a record the model keeps, such as the scene (time, place, light, who's there, what they wear, how their hair is worn, their pose and faces, the mood) or a body sheet. Each message shows its sheets above its text, the chat model reads the latest ones, and so do pictures. **Keep sheets** is on by default; switch it off under **Extensions → Phone Photos → Sheets**, or from the 👁.

- **Written after every reply** (most sheets): after each reply from the character, the sheet is written for that message and kept with it, and with its swipe. A new swipe gets its own; going back to an old swipe brings its sheet back. The next reply waits for sheets still being written, so it always reads the latest.
- **Kept for the whole chat** (a body sheet, say): written only when you ask, from the 👁 in the bar, and it stays until you write it again. It's shown in the message it was written at.
- **A sheet stays until it's written again.** If writing one fails, or the model writes story instead of the record, the last one still counts and a message says so. Nothing is lost by a bad reply.
- **The chat model reads them** just after the message they're for, under each sheet's header. Turn off **The chat model reads the latest sheets** to keep them for pictures only, or untick **The chat model reads it** on one sheet.
- **One request at a time.** Sheets, prompts and POV notes go to the model one after another, because some services (Kyrune's roleplay API among them) write one reply at a time per key. A busy reply is retried after 5, 10 and 20 seconds.

**The model writes JSON, not story.** Each sheet is asked for once, in a single message: its instructions and schema, then the card, persona, lorebook entries, the sheets it reads and its last record, with the latest messages last, inside a transcript. If the reply is story anyway, it's asked once more. A reply with a missing part keeps that part from the last record.

**zTracker's notes carry over.** The first time Phone Photos loads with sheets, it makes a sheet from each module switched on in zTracker, with its prompt, schema, layout, lorebook entries and dice. **Import zTracker's modules** does it again. Until a sheet writes its own record, zTracker's notes in your chats count as the sheet's, and show in your messages as before: on each message for sheets written after every reply, and the latest one in the chat for sheets kept for the whole chat. With no zTracker settings, you start with a plain **Scene** sheet. While zTracker is still on, Phone Photos offers once a session to switch it off (SillyTavern reloads); otherwise both write after every reply. **Switch zTracker off** under **Sheets** does the same.

**In each message**, every sheet kept with it shows above the text, in its layout (zTracker's, or every field when it has none; fields the layout doesn't show are under **More fields**). Its name folds it in every message. **↻** writes it again (a sheet kept for the whole chat, from the chat as it is now), **✎** opens it in a form, and **🗑** deletes this message's record, so the one before it counts again. While sheets are being written, the message says which one and for how long, with ✕ to stop, and the 👁 pulses. A sheet that couldn't be written says so in its message, with ↻ to try again.

**The form** has a box for each field, with what goes in it when you hover its name; groups fold, and lists of entries (such as the people in the scene) have **Add** and a bin on each. **Edit as JSON** switches to the record's JSON and back. Saved, it's that message's own record (or the chat's), which the chat model, pictures and the other sheets read.

**The fields** of each sheet are edited under **Sheets → Fields**: a name, a kind (text, number, yes or no, list of text, group of fields, or list of entries like people) and what the model writes there, which it reads. Fields can be added, moved and removed, and groups and entries have fields of their own. Under **More** are its header, how many of the latest messages it reads, the longest answer (reasoning models need room to think), which other sheets it reads, lorebook entries it always reads, dice and switches (`{{random::a::b}}`, `{{roll:1d20}}`), its system prompt and instructions, its layout in messages (HTML with `{{data.place}}`, `{{join data.present ", "}}` and `{{#each data.characters as |c|}}`), and its fields as JSON. **Shown in its message** hides a sheet from messages but keeps it. **Model that writes the sheets** picks a connection profile; "Same as the prompt model" uses that one.

## Characters: base prompts

So that a character looks the same in every picture, each gets a **base prompt** from their card. The chat's own characters (the open card, or a group's members) are added under **Characters** on their own, the first time they're in a picture, and so are you and the card's side characters (below); turn that off with **Add the people in pictures on their own**. To add another card, or one before its first picture, search your cards by name and pick one. A card you **Remove** isn't added again on its own, only from the search. The prompt model writes the card's **base prompt**, how they always look (hair colour, length and texture, eyes, face, skin, build, chest, tattoos and piercings), from the card's description and personality, in the format of that card's model type. Hair words tag models don't know are fixed, as described under Model types.

Whenever that character is in a picture, their base prompt goes into the prompt word for word, after the people count and before the scene. A character is in a picture when it's their selfie, or the description names them, by the card name, the name without a subtitle (Lily for "Lily - Your Roommate"), or the first name. Named by a part of them, only that part is: "Daniel's hand on her hip" puts only his hand in, "her arm around Daniel's neck" his body without his face, unless the prompt model's outfit line for him says otherwise. Named only as the owner of something else ("left to John's imagination", "in Daniel's shirt"), they aren't in it. A photo they send counts as of them too when it calls someone her (or him) and names no one else that could mean, as when a date took it of them ("closer this time, her pressed to the tiles"). The prompt model is told who sends a photo and that they took it unless the messages show someone else holding the camera; whoever takes it isn't in it, unless they hold it out at arm's length, in a mirror or propped up (see **Who holds the camera** under Model types). A description that tells of several shots is drawn as the first one only. The prompt model is told not to describe their looks itself, only their clothes, pose, expression and what they're doing. When everyone in the picture has a base prompt, any hair colour, hair length, eye colour or chest size the prompt model writes anyway is dropped where a base prompt gives one.

**Only as much of someone as the camera sees.** On each person's outfit line the prompt model says when they're "not in picture" (the one it's sent to, someone only mentioned), "hand only" (often whoever holds the camera) or "head out of frame". Then only that much of their base prompt goes in: nothing; their skin, for the hand; or their body without their face and hair (and "faceless male" for a man). A man the prompt model makes faceless on its own is treated the same. Otherwise one person's hair, eyes and clothes go to another: tag models don't know whose tags are whose. For Anima and other hybrid types, the closing sentence also tells people apart by their hair.

**Undressed** is a second box under each tag-format base prompt, for what only shows undressed: genitals, pubic hair, nipples and areolae, and piercings or tattoos there. The prompt model writes it from the card along with the base prompt (empty when the card says nothing). Each part goes into a picture only when the picture shows it: nipples when it's topless, the rest when it's bottomless, everything when it's nude, so the base prompt never undresses a picture or makes it explicit, and the prompt model doesn't see these. And only when it's in view, because what isn't seen isn't there: a back view (from behind, facing away) gets no genitals unless it's sex, spreading, presenting or bending over, and no nipples unless the breasts are in frame; an upper-body shot gets no genitals. And no more than the prompt model's rating for the picture: a sensitive one (nudity cropped or covered, "nothing explicit") shows none of it, a questionable one only the chest, an explicit one all of it. Each person's Undressed follows their own outfit line, so a dressed man in a picture with a nude woman stays dressed, unless it's sex. What changes from moment to moment (wet, flushed, marks) isn't kept here: it comes from the scene, through zTracker's notes and the messages. Base prompts from before this box existed have such looks moved into it the first time Phone Photos loads. Natural-language model types have no Undressed box; their sentences are used as they are.

**Outfits and hair are tracked per chat.** How hair is worn (down, ponytail, bun, braid, wet, messy) changes like clothes, so it isn't in the base prompt: it goes on the outfit line, after the clothes, and a hairstyle an older base prompt still has gives way to it. Each picture saves what every added character in it is wearing and how their hair is, and their next picture in that chat starts from it, or from a zTracker module's outfit for them when that's newer (any module whose people have a `name` and an `outfit` field). The prompt model writes the outfit on its own line, changing only what the photo description, zTracker's notes or the latest messages say changed (a dress pulled up, a shirt taken off, a change of clothes), and the outfit goes into the prompt word for word after the base prompt. Making a picture again starts from the outfit before it, not its own. The Characters list shows each one's outfit in the open chat: edit it to change what their next picture starts from, type one before their first picture, or empty it to let the scene decide afresh.

Each model type gets its own base prompt, written the first time a picture needs it. You can edit a base prompt in the list, press **Write again** to have it rewritten from the card, or **Remove** the card. A card that is a scenario or describes several people gets no base prompt, and its pictures use the card as before. Characters you haven't added work as before too: the prompt model reads their card and is told to keep their looks exactly as it says.

**You and side characters.** You get a base prompt too, written from your persona's description the first time a picture shows you (a photo whose description names you; never a POV, which is through your eyes), so you look the same in every couple photo. So does a side character from the card's lorebook, the first time a photo names them: the date, the trainer, the best friend. A lorebook entry counts only when the description names it by its title, written as a name (Julian), not by its other keys ("match", "the bar"), so places and notes stay out; an entry that turns out not to be one person (a place) is asked about once and then left alone. They're listed under **Characters** with the card they belong to, with their own outfit per chat, and can be edited, written again or removed like a card.

**Cards that carry their own tags.** A card can bring the tags for its pictures, so they need no writing and its pictures match how its maker drew it (its avatar, say). Put them in the card's `data.extensions.phone_photos`:

```json
"phone_photos": {
  "base": { "tags": "1girl, brown hair, long hair, green eyes, freckles, medium breasts", "undressed": "pink nipples, pubic hair" },
  "people": { "Julian": "1boy, dark brown hair, wavy hair, glasses, slim" }
}
```

`base` is for the card's character; `people` for side characters, by name (a string of tags, or `{ "tags", "undressed" }`; plain `Name: tags` lines work too). The tags go to every tag model type; for a natural-language model type, add `"natural": "one or two sentences"`, or the prompt model writes one. Looks that only show undressed are moved to Undressed, and hair words tag models don't know are fixed, as with a written base prompt. **Write again** goes back to the card's tags.

## The Looks sheet: everyone's looks, per chat

A base prompt is written from the card, so it only knows what the card says: a card that gives no chest size makes the model guess one in every picture, and someone made up in the roleplay (her date, a coworker, a neighbour) has no base prompt at all. The **Looks** sheet keeps how everyone in a chat looks, as tags. It's a helper: pictures take from it only what a base prompt leaves out, and someone with no base prompt takes their whole look from it. A base prompt is never overridden: it's how they look.

- **One entry per person:** the character, you, side characters, and anyone the roleplay made up. Each has **looks** (1girl or 1boy, hair colour, length and cut, eyes, face, skin, build, chest size, tattoos and piercings that show dressed) and **undressed** (what only shows undressed), plus **changed**, for what the story changed for good.
- **Where it comes from:** the base prompts already kept, word for word, with only what they leave out added; then the card; then the other sheets (a body sheet), only for build, chest size and what shows undressed where the card says nothing; then the roleplay. Tattoos, piercings, scars and moles come only from the card, a base prompt or the roleplay, never from other sheets, which can be out of date. Clothes, how hair is worn, makeup and expression stay out: they come from the scene, as before. Only what someone has goes in: a tag model reads "no piercings" as piercings, so such tags are dropped wherever they turn up.
- **When it's written:** the first time a picture needs someone it doesn't have yet, before that picture's prompt is written. Someone it still leaves out isn't asked for again that session. It's kept for the whole chat, shown in the message it was written at, and can be written again with ↻, or from the 👁, or edited in its form like any sheet. Change an entry there and every later picture follows it, as far as it's used (below). When a card is changed (its description, personality or carried tags), that character's entry is written afresh at their next picture, from the card as it is now; so is an entry written before Phone Photos 0.7.2, once.
- **How pictures use it:** for a tag model type, someone with a base prompt keeps it word for word: from their Looks entry they get only a chest size, when the base prompt gives none, and its undressed tags on a part of the body (nipples, genitals, pubic hair), when their own Undressed box is empty. Hair, eyes, skin, marks and everything else stay as the base prompt says, whatever the entry says; to change how they look, edit the base prompt under **Characters** (a chest size typed there wins too). Someone made up in the roleplay is in a picture when its description names them and the Looks sheet or the scene notes know them; they get no base prompt and aren't listed under **Characters**, so their whole Looks entry is used, and their outfit is tracked per chat like everyone's. Natural-language model types use base prompts only.

It's added once, on its own, reading every sheet you had. Delete it to go back to base prompts only; **Add the Looks sheet** under **Sheets** brings it back.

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

Nude counts as explicit only when the genitals are in view. Framed so they aren't (close-up, upper body, from behind, unless it's sex, spreading or bending over), it's questionable, or sensitive when the prompt model rates it so (cropped to "nothing explicit"), and what the framing keeps out goes into the negative prompt: `pussy, penis`, and `nipples` too for a sensitive picture. The prompt model is told never to write what isn't shown ("no nudity", "nothing explicit"), since tag models draw every word, and such tags are taken out if it does.

**Who holds the camera.** The prompt model says on a Camera line who holds the camera and how: at arm's length, in a mirror, propped up, or only the name of whoever else takes it. In an arm's-length selfie the phone is the camera, so phone tags and `pov` are taken out of the prompt, `selfie` goes in, and `holding phone, cellphone, smartphone` go into the negative prompt; tag models otherwise put a phone in the other hand. Propped up, no one holds it. Taken by someone else, it's no selfie (selfie and arm's length tags are taken out), and that person shows no more than a hand. Without a Camera line, a selfie is the sender's own at arm's length (or a mirror selfie, when it says mirror), and a photo is someone else's, unless its description says selfie.

## Picture source

- **Kyrune:** built in. Paste your Kyrune key (`kyr_…`, with the `images` permission); the model list loads from your account. Requests go from your browser straight to `kyrune.red`, and the key is saved in your SillyTavern settings and sent nowhere else.
- **Image Generation:** uses its current source, settings and model list. With **Use the model type's quality tags** on, those replace Image Generation's common prompt prefix and negative prompt for these pictures only.

## Getting more photos

A picture is only made when the character writes a marker. Three things make sure they do:

- **Sending photos on their own** (per character, saved on the card; characters you've added by hand under **Characters** start at **Sometimes**, others at **Off**, including those added on their own from a picture). With each reply, the character is told how a photo is written, as a marker right where it's sent, so one is never only told of. **Sometimes** sends one when it fits: when you ask for one, or when there's something worth showing while texting, with a nudge when none of their last 4 messages had a photo. **Often** sends one whenever there's something to show. It never goes into background requests, writing as you, or group chats.
- **Photos only told of:** when a new message says the character sent a photo but has no marker for it ("I found a decent shot and hit send"), the prompt model writes the marker from what the message says the photo shows, and it goes in where the photo is sent. The picture is then made like any other, when you tap **Generate**. It's only for characters who send photos on their own, costs one prompt-model request for messages that speak of a photo and of sending, and never changes greetings or a message you edited meanwhile. Turn it off with **Add the photo when a message only tells of sending one**.
- **Send a photo now** in the 👁 menu in the bar (from the character's latest message), or `/sendphoto [message id]`: the character sends a photo from that moment, and the picture is made. A message that already tells of sending a photo gets that photo; otherwise the prompt model writes the description from the scene, and the marker is added to the end of the message so the story knows about it. Texting-style messages get a new `**[Name HH:MM]**` line a minute after their last one.

## POV: what you see

POV shows the scene through your own eyes, at a message: what you're doing and what's in front of you, as you'd see it. It's only made when you ask for it: **POV: what you see now** in the 👁 menu in the bar, or in the wand menu (for the last message), or `/pov [message id]`.

First Phone Photos writes two notes, from your persona, the character's card, the sheets (or zTracker's notes) and the latest messages, as things are at the end of that message: **Doing** (what you're doing right now, your pose and hands) and **Seeing** (what's in front of your eyes: who's in view and what they wear and do, your own hands or body where you'd see them, the place and the light). This tracker runs only for POV, never on its own. The picture is then made from those notes like any other: a first-person view (`pov`, `female pov` when your persona is a woman, `pov hands` when your hands show), with the base prompts, Undressed looks and outfits of the added characters it names, and the same ratings and guards. A character's outfit in it carries on to their next photo, as with photos.

The picture is shown under the message, with the notes when you hover it. The message text isn't changed, so the character never reads it as a photo you sent. ↻ looks again, writing the notes afresh from the scene as it is now; ✎ makes the same view with a prompt you change. One POV is kept per message, made from a character's message or your own, and saved to the character's gallery.

## Install

In SillyTavern, open **Extensions → Install extension** and paste this repository's URL. Then, under **Extensions → Phone Photos**, either choose **Kyrune** and paste your key, or turn on **Image Generation** with a working source. Connection Manager is optional, and so is zTracker: sheets do its job.

## Settings

Under **Extensions → Phone Photos**:

- Show pictures in place of markers; make them automatically for new messages (off by default), and for which kinds; add the photo when a message only tells of sending one
- **Pictures:** source, Kyrune key, model, model type, quality tags and negative prompt for that type, rating tags, style tags
- **Prompts:** write prompts from the cards and the scene, prompt model; with sheets off: use zTracker's notes, which zTracker modules, and a zTracker module to run before each picture
- **Sheets:** keep sheets, switch zTracker off, the model that writes them, whether the chat model reads them, each sheet's fields and settings, add, delete, import zTracker's modules, and add the Looks sheet back
- **Characters:** add the people in pictures on their own (the chat's characters, you, and their side characters); add cards; see, edit or rewrite each one's base prompt and Undressed looks for its model type; see or edit their outfit and hair in the open chat
- **[Character]'s pictures** (one-on-one chats): sending photos on their own (saved on the card), and a model and model type for just that character (saved in your settings, because model names depend on your source)
- **Layout:** most pictures per message; portrait or landscape for each picture (default 832×1216 or 1216×832: selfies and screenshots are portrait, photos are portrait unless the description sounds like a wide scene); descriptions under pictures; extra tags for each kind (default for selfies: `selfie, looking at viewer`)

## Commands

- `/phonephotos [message id]` makes the missing pictures in a message (default: the last character message), for the kinds ticked in settings. It returns how many it made.
- `/sendphoto [message id]` has the character send a photo from that moment.
- `/pov [message id]` shows what you see at a message, through your own eyes (default: the last message). It returns `true` when the picture was made.

## Writing characters for it

Characters who send photos on their own are told how to write them with each reply. For others, or to say more, tell the model in the system prompt, for example:

> Photos are written as [📷 Photo: description] and selfies as [📷 Selfie: description]. Describe what is visible: clothes, place, pose and framing.

Descriptions that say what can be seen make much better pictures than ones that only hint at what happened.

## Notes

- If you edit a marker's description, its old picture is no longer shown. Click **Generate** to make one for the new description.
- Every picture uses your image source's credits or quota, and the prompt model's.
