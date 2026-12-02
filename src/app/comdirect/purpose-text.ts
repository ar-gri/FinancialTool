/**
 * Cleans the purpose text (`remittanceInfo`) of a comdirect booking. Keep in step with
 * `electron/purpose-text.js`.
 *
 * Banks number the lines of a SEPA purpose (`01`-`10`, with an `E` in front of some, as in
 * `E03`), sometimes on one line. Digits count as a marker only when the text starts with one,
 * so a plain `Rechnung 01` stays whole, and only in rising order.
 */
const MARKER = /(^|\s)E?(0[1-9]|10)(?!\d)/g;
const STARTS_WITH_MARKER = /^\s*E?(0[1-9]|10)(?!\d)/;
const REFERENCE_LABEL =
  /\s+(?=(?:EREF|MREF|CRED|End-to-End-Ref|Mandatsref(?:erenz)?|Gl[äa]ubiger-?ID|Kundenreferenz)\b\s*[.:+])/gi;

/** The non-empty fields of the purpose text: marked fields, or else its lines. */
export function purposeFields(raw: string): string[] {
  const text = raw.trim();
  if (!STARTS_WITH_MARKER.test(text)) {
    return text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }
  const cuts: { start: number; end: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(MARKER)) {
    const number = Number(m[2]);
    if (number <= last) continue;
    last = number;
    cuts.push({ start: m.index, end: m.index + m[0].length });
  }
  return cuts
    .map((cut, i) =>
      text
        .slice(cut.end, cuts[i + 1]?.start ?? text.length)
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
}

/** Joins fields into one readable line; mandate reference and creditor ID start a new part after ` · `. */
export function joinPurpose(fields: readonly string[]): string {
  return fields.join(' ').replace(/\s+/g, ' ').replace(REFERENCE_LABEL, ' · ').trim();
}
