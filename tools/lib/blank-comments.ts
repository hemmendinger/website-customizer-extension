const COMMENT = String.raw`\/\/.*|\/\*[\s\S]*?\*\/`;

/**
 * A slash starts a regular expression only after an operator or a keyword; otherwise it divides. That rule
 * misses rare cases such as `if (a) /b/.test(c)`, which are then read as ordinary code.
 */
const BEFORE_REGEX =
  String.raw`(?:^|[=(,:;!&|?{}[+\-*%~^<>]|\b(?:return|typeof|case|in|of|void|throw|else|await|yield))` +
  String.raw`(?:\s|${COMMENT})*`;

/**
 * The next thing in JavaScript code that matters for finding comments: a comment, something that may contain
 * `//` or `/*` without being one (a string, a regular expression, a template), or a brace.
 */
const NEXT_IN_CODE = [
  COMMENT,
  String.raw`"(?:\\[\s\S]|[^"\\\n])*"`,
  String.raw`'(?:\\[\s\S]|[^'\\\n])*'`,
  String.raw`\/(?<=${BEFORE_REGEX}\/)(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/`,
  '[`{}]',
].join('|');

/** The text of a template, up to its end or to the next `${`. */
const TEMPLATE_TEXT = String.raw`(?:\\[\s\S]|\$(?!\{)|[^\`\\$])*(?:\`|\$\{|$)`;

/** Replaces comments with spaces, so that every other character keeps its line and column. */
export function blankComments(code: string): string {
  const next = new RegExp(NEXT_IN_CODE, 'g');
  const templateText = new RegExp(TEMPLATE_TEXT, 'y');
  const openBraces: ('{' | '${')[] = [];
  let result = '';
  let copiedUpTo = 0;

  for (let match = next.exec(code); match; match = next.exec(code)) {
    const [text] = match;
    if (text.startsWith('//') || text.startsWith('/*')) {
      result += code.slice(copiedUpTo, match.index) + text.replace(/[^\n]/g, ' ');
      copiedUpTo = next.lastIndex;
    } else if (text === '{') {
      openBraces.push('{');
    } else if (text === '`' || (text === '}' && openBraces.pop() === '${')) {
      templateText.lastIndex = next.lastIndex;
      const rest = templateText.exec(code)?.[0] ?? '';
      next.lastIndex += rest.length;
      if (rest.endsWith('${')) openBraces.push('${');
    }
  }
  return result + code.slice(copiedUpTo);
}
