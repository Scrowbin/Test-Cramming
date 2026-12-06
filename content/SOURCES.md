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

## Syllabus coverage check (local study books, not in the repo)

The user supplied scanned PDFs in `mats/` (git-ignored, never published):
- 新完全マスター N2 文法 and 語彙. **Only the tables of contents and word lists were used, as a syllabus**:
  which grammar points and which word groups to cover. Every sentence, question, explanation and
  "why not" note in these files is newly written. No exercise, example sentence or answer from either
  book was copied.
  - `g06`–`g09`: 57 grammar points from the book's list that weren't covered yet, as contrast sets.
  - `v02`: similar-form groups (改正/改善/改良…, 休暇/休憩/休養…, 有効/有能/有望…).
  - `v03`: paraphrase (言い換え類義) pairs.
  - `c02`: body-part and 気 idioms.
  - `f02`: prefixes, suffixes, compound verbs, and adjective → verb pairs (早める/速める, 温める/暖める).
- 日本語500問 中級: looked at, **not used**. It's a question bank (so it can't be copied), and its
  sample content is mostly N3 basics (初級/復習, アイデア, 違う/間違える).

Questions whose answers differ only in kanji with the same reading (士/師, 署/所, 機/器, 早める/速める,
温める/暖める) have no `reading`, so they have to be typed in kanji. The hint says so.

## Money words and near-meaning groups

`f03_money_suffix`, `v04_money_words` and `v05_near_meaning` are original items written for this app:
料・費・代・賃・金・税, plus price, income, spending, saving and profit words, and near-meaning groups
(原因/理由/動機/根拠, 目的/目標/手段/手順, 経験/体験/経歴, 増加/上昇/拡大/低下, 確認/確保/確定/確信).

## Reference checks

Grammar meanings, formation and register were checked against general knowledge of standard
N2 grammar descriptions (e.g. 日本語能力試験 N2 grammar lists, 日本語NET, J-nihongo). Readings follow
standard dictionary readings. Items that need double-checking can be flagged with `"review": true`
in the JSON; the app then shows a caution badge.

## N1 grammar (g10–g13)

These points were chosen from a standard N1 grammar syllabus. The selection was checked against the
tables of contents of the user's N1 grammar books (新完全マスター N1 文法, 日本語総まとめ N1 文法) and
*A Dictionary of Advanced Japanese Grammar*. All of those are local PDFs in `mats/` and are not published.

Only the **lists of points** were used. Every sentence, explanation, accepted alternative and "why not"
note is newly written. No exercise, example sentence or answer was copied from any book.

The 52 points are grouped as contrast sets:
- が早いか / なり / そばから
- を限りに / をもって
- をよそに / をものともせず / を顧みず
- に堪えない / に足る / を禁じ得ない
- ずにはおかない / ずにはすまない
- までもない / までだ / には及ばない
- ずくめ / まみれ / めく
- …and others.

## N1 collocations and similar words (c03, v06)

The words come from a standard N1 vocabulary syllabus. The selection was checked against the word
lists of the user's N1 vocabulary books (新完全マスター N1 語彙, 日本語総まとめ N1 語彙). Only the
**choice of words** was used. Every sentence, explanation, accepted alternative and "why not" note
is newly written, and no exercise was copied.

- **Collocations (c03), 11 sets:** fixed noun + verb pairs that the exam tests, grouped by the
  verb or noun they share. Examples: 拍車・歯止め・輪・磨き をかける; 反感・ひんしゅく・歓心 を買う;
  汚名を返上 vs 名誉を挽回 (汚名挽回 is a classic mistake); 頭角を現す, 脚光を浴びる, 異彩を放つ;
  物議を醸す, 波紋を広げる, 一石を投じる; 釘を刺す, 念を押す, 水を差す, 匙を投げる; 危機に瀕する,
  窮地に陥る, 被害を被る.
- **Similar words (v06), 11 sets:** 補う/償う/賄う/繕う, 煩わしい/紛らわしい/嘆かわしい/忌まわしい,
  抜本的/画期的/飛躍的/致命的, ことごとく/くまなく/軒並み/一概に, 辛うじて/危うく/到底/依然として,
  漠然/歴然/整然/騒然, 手際/手腕/手配/手分け, 携わる/臨む/挑む, 円滑/円満/綿密/精密,
  打診/打開/打破/打算, てっきり/いかにも/あえて/さすが.

Where a second word is also natural in a sentence, it is listed as an accepted answer or as a nuance
answer, and it is never used as a multiple-choice distractor.

## N1 kanji readings, paraphrase and grammar part C (p02, v07, g14)

Chosen from a standard N1 syllabus and checked against the word and point lists of the user's N1
books (新完全マスター N1 語彙・文法, 日本語総まとめ N1 語彙・漢字・文法, Kanji master N1). Only the
**choice of words and points** was used. Every sentence and explanation is newly written.

- **Kanji readings (p02), 30 words, in the style of 問題1.** You give the exact kana. The wrong options
  are typical near-misses: voiced or unvoiced, long or short vowels, っ, and the word's other
  readings. Examples: 発作, 境内, 素性, 相殺, 出納, 会釈, 気配, 措置, 斡旋, 憤り, 培う, 阻む.
- **Paraphrase (v07), 19 questions, in the style of 問題3.** You recall the N1 word from an everyday
  synonym given in the hint. Adverbs: 終始, 極力, 断じて, とっさに, かねがね, おのずと, 唐突に, 目下.
  Other words: 打ち明ける, 怠る, ためらう, 乏しい, 著しい, 煩雑, 斬新 and others.
- **Grammar part C (g14), 26 points in 6 contrast sets:**
  - 限りだ / 極み / 始末だ / 羽目になる / ずじまい
  - にかこつけて / にかまけて / 手前 / ところを
  - であれ / といい〜といい / ようが / ようにも〜ない
  - ではあるまいし / ないまでも / ばこそ / たところで
  - にかたくない / てしかるべき / てはばからない / ではすまない / べからず
  - と相まって / にもまして / かたわら / ともなく

## Anki imports

Decks imported through **Anki → Import from Anki** are stored only in the user's browser, and in
their private sync gist if sync is turned on. They are never added to this repository.
