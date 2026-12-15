/**
 * One question about the page you actually read.
 *
 * Every other number in a session is about time and pages: how long, how many,
 * how fast. None of them can tell a reader from a fast scroller. This can, and it
 * is the cheapest of the checks — one sentence, one blank, three choices.
 *
 * The rule that makes it honest is *where the sentence comes from*: a page this
 * reader photographed, stored on the server as a transcript, so the question is
 * about words that were genuinely in front of them. The answer never leaves the
 * server except inside a signed token (`issueQuestionToken`), so a client cannot
 * read the key out of the response and a phone cannot be talked into passing.
 *
 * Everything here is deterministic given the same text and the same random
 * source, so the rules can be tested and the smoke suite can replay them.
 */

export interface ComprehensionQuestion {
  prompt: string;
  options: string[];
  /** Where the answer sits in `options`. Server-side only. */
  correctIndex: number;
  explanation: string;
  /** The page the sentence was cut from, when the caller knows it. */
  page: number | null;
}

/** Words that carry no meaning for a test: blanking them proves nothing. */
const FILLER = new Set([
  'because',
  'between',
  'however',
  'without',
  'through',
  'another',
  'themselves',
  'something',
  'nothing',
  'anything',
  'everything',
  'therefore',
  'although',
  'before',
  'after',
  'during',
  'against',
  'around',
  'within',
  'would',
  'should',
  'could',
  'their',
  'there',
  'these',
  'those',
  'which',
  'while',
  'where',
  'about',
  'other',
  'being',
  'every',
]);

/** Fallbacks used only when a page has too few distinct long words of its own. */
const SPARE_OPTIONS = ['apprenticeship', 'meridian', 'threshold', 'caravan'];

function words(sentence: string): string[] {
  return sentence.split(/\s+/).filter(Boolean);
}

/** Letters only, lowercased: the same word on a page and in an option. */
function bare(word: string): string {
  return word.replace(/[^A-Za-z0-9-]/g, '').toLowerCase();
}

function readable(word: string): boolean {
  const clean = bare(word);
  return clean.length >= 6 && clean.length <= 18 && !FILLER.has(clean);
}

/** Deterministic shuffle driven by the caller's random source. */
function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Cut a cloze question out of a passage.
 *
 * Returns null when the text cannot carry one — shorter than a sentence, or with
 * no distinctive word to blank. A caller must treat null as "no question", never
 * as "a question with no right answer", or a sealed session would be punished for
 * a page that simply had nothing to test.
 */
export function buildComprehensionQuestion(
  text: string,
  opts: { page?: number | null; random?: () => number } = {}
): ComprehensionQuestion | null {
  const random = opts.random ?? Math.random;
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length < 80) return null;

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 60 && words(s).length >= 10);
  if (sentences.length === 0) return null;

  // Prefer a sentence from the middle of the page: the first line is often a
  // running head, and the last one is often cut off by the photograph.
  const target = sentences[Math.min(sentences.length - 1, Math.floor(sentences.length / 2))];
  const tokens = words(target);
  const candidates = tokens
    .map((word, index) => ({ word, index }))
    .filter(({ word, index }) => index >= 2 && readable(word));
  if (candidates.length === 0) return null;

  const chosen = candidates[Math.floor(random() * candidates.length)];
  const answer = bare(chosen.word);
  const blanked = tokens
    .map((word, index) => (index === chosen.index ? '________' : word))
    .join(' ');

  // Distractors come from the same page where possible: same register, same
  // subject matter, so a guesser cannot pick the odd word out.
  const pageWords = Array.from(
    new Set(
      clean
        .split(/\s+/)
        .map(bare)
        .filter((w) => readable(w) && w !== answer)
    )
  );
  const distractors = shuffled(pageWords, random).slice(0, 2);
  for (const spare of SPARE_OPTIONS) {
    if (distractors.length >= 2) break;
    if (!distractors.includes(spare) && spare !== answer) distractors.push(spare);
  }

  const options = shuffled([answer, ...distractors.slice(0, 2)], random);

  return {
    prompt: `Complete the sentence from the page you read: "${blanked}"`,
    options,
    correctIndex: options.indexOf(answer),
    explanation: `From the page itself: "${target.slice(0, 220)}"`,
    page: typeof opts.page === 'number' && opts.page > 0 ? opts.page : null,
  };
}

/** Did this choice answer the question? The server is the only caller. */
export function judgeComprehension(
  question: Pick<ComprehensionQuestion, 'correctIndex'>,
  chosenIndex: unknown
): boolean {
  return (
    typeof chosenIndex === 'number' &&
    Number.isInteger(chosenIndex) &&
    chosenIndex === question.correctIndex
  );
}
