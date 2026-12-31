import {
  MAX_DECLARED,
  MAX_ELEMENTS,
  StructTree,
  type FileElement,
  type StructElement,
} from './struct-tree';

type Child = FileElement | { type: string; id: string };

const piece = (id: string): Child => ({ type: 'content', id });
const annotation = (id: string): Child => ({ type: 'annotation', id: `pdfjs_internal_id_${id}` });

/** An element of the file. A text is the id of a piece. */
function el(role: string, ...children: (Child | string)[]): FileElement {
  return {
    role,
    children: children.map((child) => (typeof child === 'string' ? piece(child) : child)),
  };
}

/** Builds the tree of a page that has a text for every id, but for those `without`. */
function build(root: FileElement, without: { text?: string[]; mark?: string[] } = {}) {
  const { text = [], mark = [] } = without;
  return new StructTree(root).build({
    hasText: (id) => !text.includes(id) && !mark.includes(id),
    isMarked: (id) => !mark.includes(id),
  });
}

/** A short way to write what comes out: `role(children)`, with the ids of the pieces as they are. */
function write({ role, level, children }: StructElement): string {
  const inner = children.map((child) => (Array.isArray(child) ? child.join('+') : write(child)));
  return `${role ?? '-'}${level ?? ''}(${inner.join(' ')})`;
}

function written(root: FileElement, without?: Parameters<typeof build>[1]): string | null {
  const tree = build(root, without);
  return tree && write(tree);
}

/** The only child of the tree. */
const first = (root: FileElement, without?: Parameters<typeof build>[1]) =>
  build(root, without)?.children[0] as StructElement;

describe('StructTree, roles', () => {
  it.each([
    ['Title', 'heading1'],
    ['H', 'heading2'],
    ['H1', 'heading1'],
    ['H6', 'heading6'],
    ['P', 'paragraph'],
    ['BlockQuote', 'blockquote'],
    ['Code', 'code'],
    ['Note', 'note'],
    ['Em', 'emphasis'],
    ['Strong', 'strong'],
  ])('%s is a %s', (role, expected) => {
    expect(written(el('Root', el(role, 'a')))).toBe(`-(${expected}(a))`);
  });

  it.each(['Sect', 'Span', 'NonStruct', 'H7', 'button', 'constructor', '__proto__', ''])(
    'leaves out %j, and its children take its place',
    (role) => {
      expect(written(el('Root', el(role, 'a', el('P', 'b'), 'c')))).toBe('-(a paragraph(b) c)');
    },
  );

  it('puts together the pieces that follow each other', () => {
    expect(written(el('Root', el('P', 'a', el('Span', 'b'), 'c')))).toBe('-(paragraph(a+b+c))');
  });

  it('keeps a list in a list', () => {
    const inner = el('L', el('LI', el('Lbl', 'c'), el('LBody', 'd')));
    const list = el('L', el('LI', el('Lbl', 'a'), el('LBody', 'b', inner)));
    expect(written(el('Root', list))).toBe('-(list(listitem(a+b list(listitem(c+d)))))');
  });

  it('keeps a table, with its caption', () => {
    const table = el(
      'Table',
      el('Caption', 'a'),
      el('THead', el('TR', el('TH', 'b'), el('TH', 'c'))),
      el('TBody', el('TR', el('TH', 'd'), el('TD', 'e'))),
    );
    expect(written(el('Root', table))).toBe(
      '-(table(caption(a) rowgroup(row(columnheader(b) columnheader(c))) rowgroup(row(rowheader(d) cell(e)))))',
    );
  });

  it.each([
    ['Row', 'rowheader'],
    ['Column', 'columnheader'],
    ['Both', 'columnheader'],
  ])('a header with the scope %s is a %s', (scope, role) => {
    const header = { ...el('TH', 'a'), scope };
    expect(written(el('Root', el('Table', el('TR', header))))).toBe(`-(table(row(${role}(a))))`);
  });

  it('counts the spans of a cell, when they are good', () => {
    const spanOf = (rowSpan: unknown, colSpan: unknown) => {
      const cell = { ...el('TD', 'a'), rowSpan, colSpan };
      const table = first(el('Root', el('Table', el('TR', cell))));
      return (table.children[0] as StructElement).children[0];
    };
    expect(spanOf(2, 3)).toMatchObject({ rowSpan: 2, colSpan: 3 });
    expect(spanOf(1, 1e9)).toMatchObject({ rowSpan: undefined, colSpan: 1000 });
    expect(spanOf('2', -4)).toMatchObject({ rowSpan: undefined, colSpan: undefined });
    expect(spanOf(2.5, Number.NaN)).toMatchObject({ rowSpan: undefined, colSpan: undefined });
  });

  it.each([
    ['a cell without a row', el('Table', el('TD', 'a')), '-(-(a))'],
    ['a row without a table', el('TR', el('TD', 'a')), '-(a)'],
    ['an item without a list', el('LI', 'a'), '-(a)'],
    ['a list without items', el('L', 'a'), '-(-(a))'],
    ['a table without rows', el('Table', el('P', 'a')), '-(-(paragraph(a)))'],
    ['a table with only a caption', el('Table', el('Caption', 'a')), '-(-(-(a)))'],
    ['a row with a text of its own', el('Table', el('TR', 'a')), '-(-(-(a)))'],
    ['a caption on its own', el('Caption', 'a'), '-(a)'],
  ])('takes the role from %s, and leaves its text', (_, element, expected) => {
    expect(written(el('Root', element))).toBe(expected);
  });
});

describe('StructTree, what is of the page', () => {
  it('leaves out the rows of the other pages', () => {
    const row = (id: string) => el('TR', el('TD', id));
    const table = el('Table', el('TBody', row('a'), row('b')), el('TBody', row('c')));
    expect(written(el('Root', table), { mark: ['a', 'c'] })).toBe(
      '-(table(rowgroup(row(cell(b)))))',
    );
  });

  it('keeps the empty cells of a row that has something', () => {
    const table = el('Table', el('TR', el('TD'), el('TD', 'a'), el('TD', 'b')));
    expect(written(el('Root', table), { mark: ['b'] })).toBe(
      '-(table(row(cell() cell(a) cell())))',
    );
  });

  it('has nothing for a page that is not in it', () => {
    expect(build(el('Root', el('P', 'a')), { mark: ['a'] })).toBeNull();
    expect(build(el('Root'))).toBeNull();
  });

  it('gives to nobody what two elements claim', () => {
    const tree = new StructTree(el('Root', el('H1', 'a'), el('P', 'a', 'b')));
    expect(tree.isClaimed('a')).toBe(false);
    expect(tree.isClaimed('b')).toBe(true);
    expect(written(el('Root', el('H1', 'a'), el('P', 'a', 'b')))).toBe('-(paragraph(b))');
  });

  it('gives to nobody the text of an element that is twice in its parent', () => {
    const item = el('LI', 'a');
    expect(written(el('Root', el('L', item, item, el('LI', 'b'))))).toBe('-(list(listitem(b)))');
  });

  it('gives up when the elements of the page are too many', () => {
    const paragraphs = (count: number) =>
      el('Root', ...Array.from({ length: count }, (_, index) => el('P', `${index}`)));
    // The root is one of them.
    expect(build(paragraphs(MAX_ELEMENTS - 1))?.children).toHaveLength(MAX_ELEMENTS - 1);
    expect(build(paragraphs(MAX_ELEMENTS))).toBeNull();
  });

  it('reads nothing of a file whose elements are each twice in their parents', () => {
    let root = el('P', 'a');
    for (let depth = 0; 2 ** depth < MAX_DECLARED; depth += 1) {
      root = el('Sect', root, root);
    }
    const tree = new StructTree(root);
    expect(tree.isTooLarge).toBe(true);
    expect(tree.build({ hasText: () => true, isMarked: () => true })).toBeNull();
    expect(new StructTree(el('P', 'a')).isTooLarge).toBe(false);
  });

  it('reads a very deep tree', () => {
    let root = el('P', 'a');
    for (let depth = 0; depth < 4000; depth += 1) {
      root = el('Sect', root);
    }
    expect(written(root)).toBe('-(paragraph(a))');
  });
});

describe('StructTree, descriptions', () => {
  const figure = (alt: unknown, ...children: (Child | string)[]) => ({
    ...el('Figure', ...children),
    alt,
  });

  it('reads the description of a picture, that has no text', () => {
    expect(first(el('Root', figure(' A  boat ', 'a')), { text: ['a'] })).toEqual({
      role: 'img',
      label: 'A boat',
      lang: undefined,
      children: [],
    });
  });

  it('reads the text too, when there is one', () => {
    const tree = first(el('Root', figure('A chart', 'a', el('Caption', 'b'))));
    expect(write(tree)).toBe('figure(img() a caption(b))');
    expect(tree.children[0]).toMatchObject({ label: 'A chart' });
  });

  it.each([undefined, '', ' \n ', 7])('has none in %j', (alt) => {
    expect(written(el('Root', figure(alt, 'a'), el('P', 'b')), { text: ['a'] })).toBe(
      '-(paragraph(b))',
    );
  });

  it('cuts a long one', () => {
    const { label } = first(el('Root', figure('a'.repeat(5000), 'a')), { text: ['a'] });
    expect(label?.length).toBeLessThanOrEqual(1001);
  });

  it('never makes a picture of a text with another that replaces it', () => {
    expect(first(el('Root', { ...el('H1', 'a'), alt: 'Other' }))).toEqual({
      role: 'heading',
      level: 1,
      lang: undefined,
      children: [['a']],
    });
  });

  it('leaves out a picture of another page', () => {
    expect(written(el('Root', figure('A boat', 'a'), el('P', 'b')), { mark: ['a'] })).toBe(
      '-(paragraph(b))',
    );
  });
});

describe('StructTree, languages and links', () => {
  it('keeps the language of a part, also of one without a role', () => {
    const root = el('Root', { ...el('P', 'a'), lang: 'it-it' }, { ...el('Span', 'b'), lang: 'fr' });
    expect(build(root)?.children).toMatchObject([
      { role: 'paragraph', lang: 'it-IT' },
      { role: null, lang: 'fr', children: [['b']] },
    ]);
  });

  it('leaves out what is not a language', () => {
    expect(first(el('Root', { ...el('P', 'a'), lang: 'no language' })).lang).toBeUndefined();
  });

  it('knows the annotation of a link', () => {
    const link = el('Link', 'b', annotation('7R'));
    const paragraph = first(el('Root', el('P', 'a', link, 'c')));
    expect(paragraph.children).toEqual([
      ['a'],
      { role: null, lang: undefined, link: '7R', children: [['b']] },
      ['c'],
    ]);
  });

  it('keeps a link that has no text', () => {
    expect(first(el('Root', el('Link', annotation('7R'))))).toMatchObject({ link: '7R' });
  });

  it.each([
    ['two annotations', el('Link', 'a', annotation('7R'), annotation('8R'))],
    ['none', el('Link', 'a')],
    ['one that pdf.js did not write', el('Link', 'a', { type: 'annotation', id: '7R' })],
    ['one of something else', el('Form', 'a', annotation('7R'))],
  ])('a link with %s is only its text', (_, link) => {
    expect(build(el('Root', el('P', link)))?.children).toMatchObject([{ children: [['a']] }]);
  });

  it('gives to nobody an annotation that two links claim', () => {
    const link = (id: string) => el('Link', id, annotation('7R'));
    expect(written(el('Root', link('a'), link('b')))).toBe('-(a+b)');
  });
});
