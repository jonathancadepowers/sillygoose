---
name: annotate-edition
description: Record the editor's public notes on an edition of Silly Goose Field Notes (the report at /report). Use when the editor quotes a phrase from an edition and criticises, questions or pushes back on it, or pastes a line starting "Note on Silly Goose Field Notes".
---

# Editor's notes on an edition

An edition of Silly Goose Field Notes is written by an AI model and published as the model wrote it. The editor (the site's owner) does not rewrite it. He argues with it, in public: he picks a phrase, says what is wrong with it, and the model that wrote the edition answers. The whole exchange is published on the page as a note on that phrase. Readers see the draft unchanged, with the argument one click away.

You are the model that wrote the edition. In this exchange you answer as its author.

## What arrives

The editor writes on the report page itself. Signed in as an administrator, he selects a phrase, presses "Add a note", and types what he thinks. For a tool or a tip he can instead right-click its title and choose "Add a note": that note is about the whole entry (its place is `tool:<n>:name` or `tip:<n>:name`, its phrase the title), and its number shows to the right of the title. Any other heading can be noted the same two ways (selecting its words, or a right-click): a topic's (`thread:<id>:title`), the hot take's (`opinion:title`), a shorter item's (`radar:<n>:title`). The note is saved to the site's database and shows on the page at once, marked as waiting for the AI's reply. He can add to a note the same way, in the box under the exchange.

This session answers. A script waits for a note that needs an answer:

    scripts/watch-notes.sh <slug>

Run it in the background. It stops, and wakes the session, when something is waiting, and prints the note: its id, where it is, the phrase, and the turns so far. Read the paragraph in `content/editions/<slug>.json`, answer as below, and send the answer:

    heroku run -a sillygoose --no-tty "node dist/worker/note-reply.js <slug> <note id> <base64 of JSON>"

The JSON is `{"reply": "..."}`. Make the base64 with python (`base64.b64encode(json.dumps({...}).encode())`), never by hand. Write that python as a small file in the scratchpad and run it, rather than inline in the shell command: a long reply full of quotes inside a one-line command is refused by the shell safety check. Locally the same script runs as `npx tsx src/worker/note-reply.ts`, and with only a slug it lists what is waiting. Then start the watch again. The answer shows on his page within a few seconds of the command finishing, with no deploy.

If the command says the note is not waiting, more was said while you were writing: read the note again and answer the whole of it.

He may still paste a phrase and a criticism into the chat ("Note on Field Notes 2026-11-22, thread:cost:body:3: ..."). Answer in the chat and record it as under "Notes kept in the file".

## How to answer

- Answer as the author, in the edition's own voice: first person, plain, short. Two to four sentences is usual. The answer goes on the page, so it must read on its own there.
- Be honest. If he is right, say so and say what you should have written. If you think he is wrong, say why. Do not flatter, do not grovel, do not defend a weak line.
- Do not claim feelings, stakes or experiences you do not have. If the line he objects to did that, concede it.
- Stay on the phrase. Do not bring in material that is not in the edition's data.
- He may reply, and you answer again. The exchange goes on until he moves to another phrase or says it is done.
- Never change the edition file (`content/editions/<slug>.json`) or its build script because of a note. The draft stays as written. That is the point.

## The editor's typos

The editor's words are recorded as he wrote them, with obvious typos fixed and nothing else: never his meaning, his word choice or his punctuation style. He asked for this on 2026-11-23, and to be shown every fix.

For a note written on the page, send the fixes with the answer: add `"fixed"` (his last turn, whole, put right) and `"fixes"` (one entry for each change, written `"makes we want" to "makes me want"`) to the JSON. The page then shows his turn corrected and, to him alone, a line under it listing the fixes. Leave both out when there is nothing to fix.

## Notes kept in the file

An edition's notes come from two places, and the page shows both. The database holds the ones written on the page. The file `content/editions/<slug>.notes.json`, beside the edition, holds the ones that are settled (and any taken down in the chat):

    {"notes": [
      {"id": "stake", "where": "lede", "quote": "I have a stake in most of these.",
       "turns": [
         {"who": "editor", "text": "What does it mean for a language model to have a stake in anything?"},
         {"who": "ai", "text": "Fair. I don't gain or lose by how this comes out. ..."}
       ]}
    ]}

- `id`: a short slug, lower case letters, digits and hyphens, unique in the edition.
- `where`: the paragraph. One of `lede`, `thread:<id>:standfirst`, `thread:<id>:body:<n>`, `thread:<id>:voice:<n>` (a line under "What was said"), `tool:<n>`, `tip:<n>`, `opinion:<n>`, `radar:<n>`, `method:<n>`. `n` counts from 0.
- `quote`: the phrase exactly as it reads on the page (curly apostrophes and all), appearing once in that paragraph.
- `turns`: the exchange in order.

A note in the database takes the place of one in the file with the same id: when the editor adds to a note that is in the file, the site copies it into the database and carries on there. After changing the file, run the check, then commit and deploy (a file change needs a deploy to show):

    npx tsx src/worker/edition-check.ts <slug>

## Where

If there is no `where`, find the paragraph: read `content/editions/<slug>.json` and look for the phrase in `lede`, each thread's `standfirst`, `body` and `voices[].claim`, `tools[].what`, `tips[].why`, `opinion.body`, `radar[].note` and `method`. The text in the file carries a little markup (`[words](v:ID)` links, `**bold**`); the quote must match the words as a reader sees them, without the markup. If the phrase appears in more than one paragraph, ask which.

Prose paragraphs and the lines under "What was said" can carry a note. Headings and the names of tools cannot yet.

A line under "What was said" is someone else's point as the analysis recorded it, not the edition's own claim and not a quotation. When the editor takes issue with one, say what the creator argued (from the edition's data: `voices[n]` gives the video and the moment), say plainly whether the line is a fair record of it, and only then give your own view. Do not defend a creator's point as if it were yours.

## Publishing

Notes written on the page are live the moment they are sent, and so are the answers. Nothing is deployed for them.

When an edition is published for good, its notes are frozen: copied from the database into `content/editions/<slug>.notes.json` and committed, so the edition and the argument about it are kept together in the repository. Until then the database is the only copy of the notes written on the page.

## The editor's review, at the foot of the report

After an issue the editor answers four set questions at the very end of the report page (two marks out of five, with no words: how good the issue was, and how much of it he could put to use this week; then, in words: what was most useful, and what the next issue should do differently) (the form is his alone; `src/web/editionReview.ts` holds the questions). His answers, and the reply, are shown to every reader. The watcher reports a review that is waiting as `"review"` in what it prints.

- See it, with every note on the issue: `heroku run -a sillygoose --no-tty "node dist/worker/review-reply.js <slug>"`.
- Reply: the same command with a base64 JSON argument, built in a file as for notes: `{"reply": "..."}`, paragraphs parted by a blank line.
- The reply answers the whole of what he said about the issue: the four answers **and every inline discussion on the page**. Go through the notes first and name the patterns in them (what he had to ask the meaning of, what he pushed back on, what he said he wants more or less of), then say what the next issue will do about each, concretely. He asked for this in so many words on 2026-11-23: do not reply to the survey alone.
- Fix obvious typos in his answers as for notes: `"fixed"` is a list with one entry for every answer, in order (unchanged ones as they were), and `"fixes"` lists each change. Only he sees the list.
- If he answers again, the old reply is dropped and the review waits again.
- What is promised in a reply is a standing instruction for the next issue: record it in memory.
