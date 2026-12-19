/** Approximate text metrics shared by element factories and SVG export. */
export const TEXT_LINE_HEIGHT = 1.3;
export const TEXT_PADDING = 4;
export const STICKY_PADDING = 14;
/** Horizontal breathing room kept between text and its containing shape. */
export const TEXT_CONTAINER_PADDING = 12;

/** Rough average glyph width factor for common sans-serif fonts. */
const CHAR_WIDTH_FACTOR = 0.56;

export function estimateTextHeight(text: string, fontSize: number, boxWidth: number): number {
  const lineHeight = fontSize * TEXT_LINE_HEIGHT;
  const usableWidth = Math.max(fontSize, boxWidth - TEXT_PADDING * 2);
  const charsPerLine = Math.max(1, Math.floor(usableWidth / (fontSize * CHAR_WIDTH_FACTOR)));
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    lines += Math.max(1, Math.ceil(paragraph.length / charsPerLine));
  }
  return Math.ceil(Math.max(lineHeight, lines * lineHeight) + TEXT_PADDING * 2);
}

/** Wraps text into lines that fit the given width, using the same estimate. */
export function wrapText(text: string, fontSize: number, maxWidth: number): string[] {
  const charsPerLine = Math.max(1, Math.floor(maxWidth / (fontSize * CHAR_WIDTH_FACTOR)));
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/(\s+)/);
    let current = "";
    for (const word of words) {
      if ((current + word).length <= charsPerLine) {
        current += word;
        continue;
      }
      if (current.trim().length > 0) {
        lines.push(current.trimEnd());
        current = "";
      }
      let remaining = word.trimStart();
      while (remaining.length > charsPerLine) {
        lines.push(remaining.slice(0, charsPerLine));
        remaining = remaining.slice(charsPerLine);
      }
      current = remaining;
    }
    lines.push(current.trimEnd());
  }
  return lines.length > 0 ? lines : [""];
}
