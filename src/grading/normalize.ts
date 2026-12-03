/**
 * Normalization removes only harmless formatting differences.
 * It never changes vowel length (ー/う/い), small kana (っ/ゃ...) or voicing.
 */
const STRIP = /[\s　。、．，.,・!！?？「」『』（）()［］\[\]〈〉【】〜～~…‥:：;；"'“”‘’]/g

export function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/** Formatting-level normalization; keeps script (kanji/kana) distinctions. */
export function normalize(s: string): string {
  return (s ?? '').normalize('NFKC').replace(STRIP, '').trim()
}

/** Comparison key: normalized + katakana folded to hiragana. */
export function key(s: string): string {
  return kataToHira(normalize(s))
}
