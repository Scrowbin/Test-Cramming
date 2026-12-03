# Content sources and vetting log

All explanations and most example sentences are original, written for this app.
No commercial question bank or textbook was copied.

## Earlier question set (pre-existing HTML file)

The file `JLPT_N2_Formation_and_Nuance_Exam.html` is **not** part of this repo
(it's listed in `.gitignore`). It was read only to extract individual questions.
Its design and code were not referenced or reused.

Every question from it was checked for accuracy, JLPT level, naturalness and topic fit.

**Adapted (kept, converted to free-recall cloze with a hint, alternatives and "why not" notes):**
these are marked in their explanation with
"Source: adapted from an earlier question set (vetted)". Grep for that phrase to list them.
That covers 93 questions across grammar (concession, cause, time, stance, viewpoint) and formation
(未/非/不/無, prefixes, 宛て/向け/発/別/済み, 料/費/代/賃, 性/化/率/風/制, がち/気味/っぽい/げ, compound verbs).

**Changed during adaptation:**
- Multiple-choice items were rewritten as free recall. Valid alternatives that the original
  scored as wrong are now accepted with a note (e.g. 知りながらも for 知りつつも, からには for 以上は).
- 「（　）向き」初心者 label item: dropped. The 向け/向き contrast in that sentence was too
  contrived. It was replaced with clearer original sentences (小学生向け / 南向き).
- Meta questions ("Which form is 見出せる?", "Which sentence expresses possibility?"): dropped or
  converted (the 得る item became an ordinary cloze).

**Not used:**
- The three passage-grammar texts (A/B/C), because they depend on long passages, which are out of scope.
- Voice/keigo form-identification items (見出せる, 読まれる, 書かせた, お持ちします, くださった, …).
  They're accurate, but they test conjugation labels rather than the user's stated weaknesses. They may be added later.

## Reference checks

Grammar meanings, formation and register were checked against general knowledge of standard
N2 grammar descriptions (e.g. 日本語能力試験 N2 grammar lists, 日本語NET, J-nihongo). Readings follow
standard dictionary readings. Items that need double-checking can be flagged with `"review": true`
in the JSON; the app then shows a caution badge.
