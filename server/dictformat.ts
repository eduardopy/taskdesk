// What happens to dictated text after speech to text, in code (no model, no wait), like Wispr Flow:
// spoken punctuation that cannot mean anything else ("neue Zeile", "Fragezeichen", "new paragraph", …) and snippets
// (a spoken cue becomes the person's saved text). Words that also have another meaning ("Komma", "Punkt", "period")
// are left to the clean-up model (DEFAULT_CLEANUP_PROMPT in speech/prefs.ts), which sees the sentence. Pure, tested.

type Mark = { re: RegExp; to: string };

// German and English names of marks. Each takes the space and a comma or period whisper put before it.
const word = (names: string) => new RegExp(`[ \\t]*[,.]?[ \\t]*\\b(?:${names})\\b[ \\t]*[,.]?`, 'giu');
const MARKS: Mark[] = [
  { re: word('neuer Absatz|neuen Absatz|new paragraph'), to: '\n\n' },
  { re: word('neue Zeile|nächste Zeile|new line|next line'), to: '\n' },
  { re: word('Fragezeichen|question mark'), to: '?' },
  { re: word('Ausrufezeichen|exclamation mark|exclamation point'), to: '!' },
  { re: word('Doppelpunkt'), to: ':' },
  { re: word('Semikolon|semicolon'), to: ';' },
  { re: word('Klammer auf|open bracket|open parenthesis'), to: ' (' },
  { re: word('Klammer zu|close bracket|close parenthesis'), to: ')' },
  { re: word('Anführungszeichen unten|Anführungszeichen auf'), to: ' „' },
  { re: word('Anführungszeichen oben|Anführungszeichen zu'), to: '“' },
];

/** Whether the text names a mark only the clean-up model can tell from a normal word. */
export const AMBIGUOUS_MARKS = /\b(komma|punkt|comma|period|full stop|bindestrich|dash|hyphen)\b/i;

/** Spoken marks that cannot mean anything else become the mark itself; the letter after a sentence end or a new line
 *  becomes a capital. */
export function spokenMarks(text: string): string {
  let out = text;
  for (const m of MARKS) out = out.replace(m.re, m.to);
  return (
    out
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\(\s+/g, '(')
      .replace(/([?!:;)“])(?=\p{L})/gu, '$1 ')
      .replace(/ {2,}/g, ' ')
      // A capital after a new line and after ? and !. Not at the start: the text may go on a sentence at the cursor.
      .replace(/(\n|[?!] )(\p{Ll})/gu, (_, a: string, c: string) => a + c.toUpperCase())
      .trim()
  );
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cueBody = (cue: string) => cue.trim().split(/[\s-]+/).filter(Boolean).map(esc).join('[\\s-]*');
/** A cue as a pattern: case and the space or hyphen between its words do not matter, nor marks around it. */
function cuePattern(cue: string) {
  return new RegExp(`^[\\s,.!?:;"„“]*${cueBody(cue)}[\\s,.!?:;"„“]*$`, 'iu');
}

/** Snippets: a dictation that is only a cue becomes its text; a cue inside a sentence is replaced where it stands.
 *  Longer cues first, so "mein Kalenderlink lang" wins over "mein Kalenderlink". All cues are replaced in one pass over
 *  the dictated text: a cue that shows up inside another snippet's text is left alone. */
export function applySnippets(text: string, snippets: { cue: string; text: string }[]): { text: string; used: string[] } {
  const list = [...snippets].filter((s) => s.cue.trim().length >= 2).sort((a, b) => b.cue.length - a.cue.length);
  for (const s of list) if (cuePattern(s.cue).test(text)) return { text: s.text, used: [s.cue] };
  if (!list.length) return { text, used: [] };
  const any = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map((s) => `(${cueBody(s.cue)})`).join('|')})(?![\\p{L}\\p{N}])[.!]?`, 'giu');
  const used = new Set<string>();
  const out = text.replace(any, (...m: unknown[]) => {
    const i = list.findIndex((_, k) => m[k + 1] !== undefined);
    used.add(list[i].cue);
    return list[i].text;
  });
  return { text: out, used: list.map((s) => s.cue).filter((c) => used.has(c)) };
}
