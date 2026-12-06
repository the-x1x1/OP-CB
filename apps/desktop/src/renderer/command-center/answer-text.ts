/**
 * A local model's answer, read as the few pieces of Markdown it writes (0.7.7): headings, bullet
 * and numbered lists, **bold**, *italic* and `code`. Shown as text in elements, never as HTML,
 * so nothing in an answer can become markup. 0.7.6 showed the marks themselves (“**Steps:**”).
 */

export type Inline = { kind: 'text' | 'strong' | 'em' | 'code'; text: string };
export type Block =
  | { kind: 'heading'; parts: Inline[] }
  | { kind: 'para'; parts: Inline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: Inline[][] };

/** `**a**`, `__a__`, `*a*`, `_a_` and `` `a` `` in one line. */
export function inlineParts(line: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*|__)(.+?)\1|`([^`]+)`|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])|(?<!\w)_(?!\s)([^_]+?)_(?!\w)/g;
  let at = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m.index > at) out.push({ kind: 'text', text: line.slice(at, m.index) });
    if (m[2] !== undefined) out.push({ kind: 'strong', text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: 'code', text: m[3] });
    else out.push({ kind: 'em', text: (m[4] ?? m[5])! });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ kind: 'text', text: line.slice(at) });
  return out;
}

export function answerBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: Extract<Block, { kind: 'list' }> | undefined;
  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'para', parts: inlineParts(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = undefined;
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^(\d{1,3})[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      flushList();
      blocks.push({ kind: 'heading', parts: inlineParts(heading[1]!) });
    } else if (bullet || numbered) {
      flushPara();
      const ordered = !!numbered;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { kind: 'list', ordered, start: numbered ? Number(numbered[1]) : 1, items: [] };
      }
      list.items.push(inlineParts((bullet ? bullet[1] : numbered![2])!));
    } else if (/^[-*_]{3,}$/.test(line)) {
      flushPara();
      flushList();
    } else {
      // A line on its own of bold text (“**Warnings:**”) reads as a heading.
      const whole = /^(\*\*|__)(.+?)\1:?$/.exec(line);
      if (whole && !para.length) {
        flushList();
        blocks.push({ kind: 'heading', parts: [{ kind: 'text', text: whole[2]!.replace(/:$/, '') }] });
      } else {
        flushList();
        para.push(line);
      }
    }
  }
  flushPara();
  flushList();
  return blocks;
}
