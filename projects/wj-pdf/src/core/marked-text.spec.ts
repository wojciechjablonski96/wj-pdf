import type { PDFPageProxy } from 'pdfjs-dist';

import { MAX_MARKS, PageMarks, streamText, type TextContent } from './marked-text';

type Items = TextContent['items'];

const text = (str: string) => ({ str }) as Items[number];
const open = (id: string | null, tag = 'P') =>
  ({ type: 'beginMarkedContentProps', id, tag }) as unknown as Items[number];
const openPlain = (tag: string) =>
  ({ type: 'beginMarkedContent', tag }) as unknown as Items[number];
const end = { type: 'endMarkedContent' } as unknown as Items[number];

const ALL = () => true;

function marksOf(...items: Items): PageMarks {
  const marks = new PageMarks();
  marks.read(items);
  return marks;
}

describe('PageMarks', () => {
  it('takes the marks out of the text', () => {
    const marks = new PageMarks();
    expect(marks.read([open('a'), text('one'), end, text('two')])).toEqual([
      text('one'),
      text('two'),
    ]);
  });

  it('gives a piece to the innermost mark that is known', () => {
    const marks = marksOf(
      text('before'),
      open('a'),
      text('in a'),
      open('b'),
      text('in b'),
      openPlain('Span'),
      text('deeper'),
      end,
      end,
      text('in a again'),
      end,
      text('after'),
    );
    expect(marks.owners(ALL)).toEqual([null, 'a', 'b', 'b', 'a', null]);
    expect(marks.owners((id) => id === 'a')).toEqual([null, 'a', 'a', 'a', 'a', null]);
  });

  it('follows a mark from one part of the text to the next', () => {
    const marks = new PageMarks();
    marks.read([open('a'), text('one')]);
    marks.read([text('two'), end, text('three')]);
    expect(marks.owners(ALL)).toEqual(['a', 'a', null]);
  });

  it('gives nothing to an id that is there twice', () => {
    const marks = marksOf(open('a'), text('page'), end, open('a'), text('form'), end);
    expect(marks.isOne('a')).toBe(false);
    expect(marks.owners(ALL)).toEqual([null, null]);
  });

  it('knows the decoration, with all that is in it', () => {
    const marks = marksOf(
      open('a'),
      text('text'),
      openPlain('Artifact'),
      text('3'),
      open('b'),
      text('of 9'),
      end,
      end,
      text('more'),
      end,
    );
    expect(marks.decorations()).toEqual([false, true, true, false]);
    expect(marks.owners(ALL)).toEqual(['a', null, null, 'a']);
  });

  it('is not confused by a mark that ends before it begins', () => {
    const marks = marksOf(end, end, text('one'), open('a'), text('two'), end, end, text('three'));
    expect(marks.owners(ALL)).toEqual([null, 'a', null]);
  });

  it('has ids only when a mark has one', () => {
    expect(marksOf(text('one')).hasIds).toBe(false);
    expect(marksOf(openPlain('Span'), open(null), text('one'), end, end).hasIds).toBe(false);
    expect(marksOf(open('a'), end).hasIds).toBe(true);
  });

  it('gives up when the marks are too many', () => {
    const marks = marksOf(...Array.from({ length: MAX_MARKS }, (_, index) => open(`${index}`)));
    expect(marks.hasIds).toBe(true);
    expect(marks.read([open('more'), text('one'), end])).toEqual([text('one')]);
    expect(marks.hasIds).toBe(false);
  });
});

describe('streamText', () => {
  const styles = { a: { fontFamily: 'serif' } };

  function pageWith(...parts: object[]) {
    const cancel = vi.fn();
    const source = new ReadableStream({
      start: (controller) => parts.forEach((part) => controller.enqueue(part)),
      cancel,
    });
    const streamTextContent = vi.fn(() => source);
    return { page: { streamTextContent } as unknown as PDFPageProxy, streamTextContent, cancel };
  }

  it('passes on every part, also when only its styles are left', async () => {
    const { page, streamTextContent } = pageWith(
      { items: [open('a')], styles, lang: 'it' },
      { items: [text('one'), end], styles: {}, lang: 'it' },
    );
    const marks = new PageMarks();
    const reader = streamText(page, new AbortController().signal, marks).getReader();
    expect((await reader.read()).value).toEqual({ items: [], styles, lang: 'it' });
    expect((await reader.read()).value).toEqual({ items: [text('one')], styles: {}, lang: 'it' });
    expect(streamTextContent).toHaveBeenCalledExactlyOnceWith({ includeMarkedContent: true });
    expect(marks.lang).toBe('it');
    expect(marks.owners(ALL)).toEqual(['a']);
  });

  it('stops the text of the file with its signal', async () => {
    const { page, cancel } = pageWith();
    const stop = new AbortController();
    const reader = streamText(page, stop.signal).getReader();
    const reading = reader.read();
    stop.abort(new Error('enough'));
    await expect(reading).rejects.toThrow('enough');
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  });
});
