// Processor-name comparison for clone detection ("My4004" vs "My 4004" vs "MY-4004").

const INVISIBLE = /[​-‍⁠﻿]/g
const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]/gu

/** NFKC-folded, lowercased name with spacing, punctuation and invisible characters removed. */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(NOT_LETTER_OR_DIGIT, '')
}
