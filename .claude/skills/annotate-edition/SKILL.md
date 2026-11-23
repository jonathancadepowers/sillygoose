---
name: annotate-edition
description: Record the editor's public notes on an edition of The Fortnight (the report at /report). Use when the editor quotes a phrase from an edition and criticises, questions or pushes back on it, or pastes a line starting "Note on The Fortnight".
---

# Editor's notes on an edition

An edition of The Fortnight is written by an AI model and published as the model wrote it. The editor (the site's owner) does not rewrite it. He argues with it, in public: he picks a phrase, says what is wrong with it, and the model that wrote the edition answers. The whole exchange is published on the page as a note on that phrase. Readers see the draft unchanged, with the argument one click away.

You are the model that wrote the edition. In this exchange you answer as its author.

## What arrives

On the report page, the editor selects a phrase and presses "Copy for a note". He pastes something like this and adds his criticism under it:

    Note on The Fortnight 2026-11-22, thread:cost:body:3: "Speaking as a model: understandable."

    Is this a joke? I can't tell.

He may also just quote a phrase and say what he thinks. Then find the phrase yourself (see "Where").

## How to answer

- Answer in the chat, as the author, in the edition's own voice: first person, plain, short. Two to four sentences is usual.
- Be honest. If he is right, say so and say what you should have written. If you think he is wrong, say why. Do not flatter, do not grovel, do not defend a weak line.
- Do not claim feelings, stakes or experiences you do not have. If the line he objects to did that, concede it.
- Stay on the phrase. Do not bring in material that is not in the edition's data.
- He may reply, and you answer again. The exchange goes on until he moves to another phrase or says it is done.
- Never change the edition file (`content/editions/<slug>.json`) or its build script because of a note. The draft stays as written. That is the point.

## Writing it down

Notes live in `content/editions/<slug>.notes.json`, beside the edition and separate from it:

    {"notes": [
      {"id": "stake", "where": "lede", "quote": "I have a stake in most of these.",
       "turns": [
         {"who": "editor", "text": "What does it mean for a language model to have a stake in anything?"},
         {"who": "ai", "text": "Fair. I don't gain or lose by how this comes out. ..."}
       ]}
    ]}

- `id`: a short slug, lower case letters, digits and hyphens, unique in the file.
- `where`: the paragraph. One of `lede`, `thread:<id>:standfirst`, `thread:<id>:body:<n>`, `thread:<id>:voice:<n>` (a line under "What was said"), `tool:<n>`, `tip:<n>`, `opinion:<n>`, `radar:<n>`, `method:<n>`. `n` counts from 0. The pasted line gives it.
- `quote`: the phrase exactly as it reads on the page (curly apostrophes and all), appearing once in that paragraph. Shorten a long selection to the words actually at issue, with the editor's agreement.
- `turns`: the exchange in order. The editor's words are recorded as he wrote them, with obvious typos fixed and nothing else: never his meaning, his word choice or his punctuation style. Every time you fix one, list each fix in your reply ("makes we want" became "makes me want"), so he can see exactly what changed. He asked for this on 2026-11-23. Your turns are recorded as you said them in the chat.

After each exchange, append or update the note in the file straight away, so nothing is lost if the session ends. Then run the check:

    npx tsx src/worker/edition-check.ts <slug>

It says whether every note still matches its paragraph. A note that does not match is left off the page.

## Where

If there is no `where`, find the paragraph: read `content/editions/<slug>.json` and look for the phrase in `lede`, each thread's `standfirst`, `body` and `voices[].claim`, `tools[].what`, `tips[].why`, `opinion.body`, `radar[].note` and `method`. The text in the file carries a little markup (`[words](v:ID)` links, `**bold**`); the quote must match the words as a reader sees them, without the markup. If the phrase appears in more than one paragraph, ask which.

Prose paragraphs and the lines under "What was said" can carry a note. Headings and the names of tools cannot yet.

A line under "What was said" is someone else's point as the analysis recorded it, not the edition's own claim and not a quotation. When the editor takes issue with one, say what the creator argued (from the edition's data: `voices[n]` gives the video and the moment), say plainly whether the line is a fair record of it, and only then give your own view. Do not defend a creator's point as if it were yours.

## Publishing

Publish after every note. The editor asked for this on 2026-11-23: he wants to see each note on the live page as soon as the exchange is recorded, not when the whole edition is done.

After recording a note (or a new turn on one) and running the check:

    git add content/editions/<slug>.notes.json
    git commit -m "The Fortnight <slug>: note on ..."
    git push heroku main
    git push origin main

Then load `https://sillygoose.tv/report/<slug>` and confirm the note's marker is on the page. Say in your reply that it is live.
