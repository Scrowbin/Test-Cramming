# JLPT Cram: personal JLPT revision app (N2 done, now N1)

A mobile-first study app (it can also be installed as an offline web app):

- **Review**: active recall. You see a sentence with a gap, type the answer, then reveal it.
  The answer is graded, explained (including why similar patterns don't fit), and scheduled
  with **FSRS** ([ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs)).
- **Test**: exam-style quizzes. Choose the number of questions, categories, levels, difficulty,
  format (free recall / multiple choice / mixed), random or **weak spots**, and an optional timer.
- **Stats**: accuracy by category, most-missed items, "what you confuse" pairs, and the last 7 days.
- **Browse**: every grammar point, collocation and word, with comparisons.
- **Add**: your own vocabulary, grammar, notes, examples and confusable pairs. They join Review and Tests.

## Content (in `/content`, separate from the app code)

| Category | Items | Questions |
|---|---|---|
| Grammar (contrast sets) | 142 | 212 |
| Collocations and idioms | 51 | 97 |
| Similar words, homophones, paraphrase pairs, money words | 43 | 159 |
| Long/short vowels, っ, spelling | 48 | 48 |
| Word formation | 20 | 158 |

Each `content/*.json` file is an array of items. **New files are picked up automatically.**
`npm run validate-content` checks ids, gap markers and cross-references, and runs on every build.
See `src/types.ts` for the schema, and `content/SOURCES.md` for where content came from.

## Anki decks (the Anki tab)

**Anki → Import from Anki** (also linked from Settings) reads an `.apkg` export in the browser. It uses
SQLite compiled to WebAssembly (`sql.js`) and handles both the old and the new
(`collection.anki21b`, zstd) formats. Nothing is uploaded. The parsing is pure code in `src/anki/`:

- `apkg.ts` turns the file's bytes into notes, cards and the review log.
- `convert.ts` turns each note into a flashcard: the word on the front; the reading, meaning and
  example sentence (word highlighted) on the back.

Imported decks stay **flashcards**: they are studied only in the Anki tab (show answer, then
Again / Hard / Good / Easy). They don't appear in Review, Test, the Exam, Browse or the weakness stats.

Scheduling uses the app's FSRS (`ts-fsrs`), with Anki-style learning steps (1 min, 10 min). FSRS is
the algorithm current Anki versions offer in place of the older SM-2, and it predicts forgetting
better. Your Anki review history is replayed through it, so cards you already know aren't new
here. Easy on a card that hasn't graduated yet (new, or on a learning step) schedules it 4 days out,
as in Anki; plain FSRS would start it at about 8 weeks. New flashcards per day is a separate setting (default 20), adjustable with − / + on the
Anki tab itself or in Settings.

Removing cards: **Remove card** on a flashcard while studying, or **Decks → Edit** to search a deck,
tick cards and remove them in one go. Removed cards and their progress are deleted from this app
(and from your other devices through sync); Anki itself is untouched.

Fields are mapped by name, and you can change the mapping before importing. Imported cards are
stored as your own entries, never in this public repo. You can delete a whole deck again later.

## Sync between phone and laptop

**Settings → Sync between devices.** Paste a GitHub token that has only the `gist` scope, and use the
same token on each device. The app then keeps one private gist, `jlpt-cram-sync.json`, in your account.
It syncs when the app opens, when you leave it, and when you tap **Sync now**.

Merging never loses study:
- Answers are combined from both devices.
- Each card keeps the schedule with more reviews.
- For your own entries, the newer copy wins. A deletion sticks unless the entry was added again later.
- Settings and the exam state come from whichever device changed them last.

The token stays in that browser's local storage and isn't included in backup files.

## How grading works

1. The answer is normalized: full-width/half-width, spaces, punctuation and 〜 are ignored, and katakana is folded to hiragana.
   **Vowel length, っ and voicing are never loosened.**
2. Matched against the expected answer, or its kana reading → **Correct**.
3. Matched against listed valid alternatives → **Correct (alternative)**, with a note.
4. Matched against a "valid but different nuance" answer → shown in purple with an explanation.
5. Matched against a known wrong answer (usually a similar pattern) → **Incorrect**, with "why not".
   It's also logged as a confusion.
6. Anything else → **"not in the answer key"**. You compare it with the explanation and judge it yourself.
   The app doesn't pretend to grade everything objectively.

Pronunciation items (`strict: true`) accept only the exact kana reading.

## Scheduling

FSRS with learning steps (1 min, 10 min) and relearning (10 min). **Exam cap:** no interval is longer than
the number of days left until the exam date in Settings (6 Dec 2026), so everything comes back
before the exam. Turn the cap off in Settings after the exam.

- Wrong answers in **Tests** are sent to FSRS as "Again", which pulls the card back into Review.
- Correct test answers don't change the schedule.
- Due cards are ordered by a weakness score: lapses, recent mistakes and confusions.
- New cards are introduced in your weakness order: grammar → collocations → similar words → vowels → formation.

## Your data: read this

- Progress is stored **only in the browser you use** (IndexedDB). **Phone and computer have separate
  progress. Nothing syncs.**
- To move or back up progress, use **Settings → Export backup**. Import it on the other device
  (this *replaces* that device's data).
- Clearing the browser's site data deletes progress. Export now and then.
- **iPhone:** add the app to the Home Screen (Share → Add to Home Screen). Safari may delete storage for
  websites that haven't been used for a few weeks; Home Screen apps are exempt.

## Offline

After the first visit, the app (with all built-in content) works offline. Updates download
automatically the next time you're online.

## Develop

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests (grader, scheduler)
npx playwright install chromium   # once
npm run build && npm run e2e      # mobile-viewport end-to-end tests (390×844)
npm run preview      # serve the build on your LAN — open http://<PC-IP>:4173 on your phone
```

## Deploy (GitHub Pages, free)

1. Create an **empty** repository on github.com, e.g. `jlpt-n2-cram`. It can be private
   only on a paid plan; public is fine because there are no personal data in the repo.
2. From this folder:
   ```bash
   git remote add origin https://github.com/<you>/jlpt-n2-cram.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` runs the tests, builds and publishes.
   The site appears at `https://<you>.github.io/jlpt-n2-cram/`. Every push to `main` redeploys.

## Limitations

- No cross-device sync. Export/import is manual.
- The answer key isn't exhaustive. Unlisted valid answers fall back to self-judgement.
- Content covers the N2 grammar points of a standard N2 syllabus and the main vocabulary trap groups, but it isn't exhaustive. Add your own items via **Add**,
  or add JSON files to `/content`.
