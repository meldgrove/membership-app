/** Characters of the PDF's built-in fonts beyond Latin-1. */
const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const REPLACE: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "↔": "<->",
  "⇒": "=>",
  "≥": ">=",
  "≤": "<=",
  "≠": "!=",
  "≈": "~",
  "−": "–",
  "‐": "-",
  "‑": "-",
  "✓": "•",
  "‣": "•",
  ł: "l",
  Ł: "L",
  đ: "d",
  Đ: "D",
  ı: "i",
  ẞ: "SS",
};
const known = (char: string) => /^[ -~¡-¬®-ÿ\n]$/.test(char) || EXTRA.includes(char);

/**
 * A text with only the characters the built-in fonts have. Letters lose an
 * accent the fonts lack, other alphabets become "?", emoji disappear.
 */
export function printable(text: string): string {
  return [...text.normalize("NFC").replace(/\r\n?/g, "\n")]
    .map((char) => {
      if (known(char)) return char;
      if (REPLACE[char]) return REPLACE[char];
      if (/\s/.test(char)) return " ";
      const plain = char.normalize("NFKD").replace(/\p{M}/gu, "");
      if (plain && [...plain].every(known)) return plain;
      return /\p{L}|\p{N}/u.test(char) ? "?" : "";
    })
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
}
