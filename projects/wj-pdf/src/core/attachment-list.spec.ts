import { deferred } from '../../testing/deferred';
import { AttachmentList, type ViewerWithAttachments } from './attachment-list';
import type { WjPdfAttachment } from './attachments';
import { WjPdfError } from './errors';
import { signal } from './signals';
import { resolveTexts } from './texts';

const texts = resolveTexts();
const one: WjPdfAttachment = { id: '1', name: 'one.txt', description: null };
const two: WjPdfAttachment = { id: '2', name: 'two.txt', description: null };

function setUp(downloadAttachment: ViewerWithAttachments['downloadAttachment']) {
  const attachments = signal<readonly WjPdfAttachment[] | null>([one, two]);
  const download = vi.fn(downloadAttachment);
  const list = new AttachmentList(signal({ attachments, downloadAttachment: download }));
  return { list, attachments, download };
}

describe('AttachmentList', () => {
  it('asks for one at a time, each on its own', async () => {
    const answer = deferred<boolean>();
    const { list, download } = setUp(() => answer.promise);

    const downloads = [list.download(one), list.download(one), list.download(two)];
    expect(download.mock.calls).toEqual([['1'], ['2']]);
    expect([list.isRunning(one), list.isRunning(two)]).toEqual([true, true]);

    answer.resolve(true);
    await Promise.all(downloads);
    expect([list.isRunning(one), list.isRunning(two)]).toEqual([false, false]);
    expect(list.failureOf(one, texts)).toBeNull();
    expect(list.spoken(texts)).toBe('');
  });

  it.each([
    ['is not there', async () => false, texts.attachmentFailed],
    ['cannot be read', () => Promise.reject(new Error('broken')), texts.attachmentFailed],
    ['fails with nothing', () => Promise.reject(null), texts.attachmentFailed],
    [
      'needs a password',
      () => Promise.reject(new WjPdfError('password', 'locked')),
      texts.attachmentLocked,
    ],
  ])('says it of one that %s', async (_, download, expected) => {
    const { list } = setUp(download);

    await list.download(one);

    expect(list.failureOf(one, texts)).toBe(expected);
    expect(list.failureOf(two, texts)).toBeNull();
    expect(list.spoken(texts)).toBe(`one.txt: ${expected}`);
    expect(list.isRunning(one)).toBe(false);
  });

  it('says it again when it fails again', async () => {
    const answers = [deferred<boolean>(), deferred<boolean>()];
    const { list, download } = setUp(() => answers[download.mock.calls.length - 1].promise);
    answers[0].resolve(false);
    await list.download(one);

    const again = list.download(one);
    expect([list.failureOf(one, texts), list.spoken(texts)]).toEqual([null, '']);

    answers[1].resolve(false);
    await again;
    expect(list.spoken(texts)).not.toBe('');
  });

  it('forgets what it said with the document', async () => {
    const { list, attachments } = setUp(async () => false);
    await list.download(one);

    attachments.set([one]);

    expect(list.failureOf(one, texts)).toBeNull();
    expect(list.spoken(texts)).toBe('');
  });

  it('says nothing of a document that is closed', async () => {
    const answer = deferred<boolean>();
    const { list, attachments } = setUp(() => answer.promise);
    const download = list.download(one);

    attachments.set([one]);
    expect(list.isRunning(one)).toBe(false);
    answer.resolve(false);
    await download;

    expect(list.failureOf(one, texts)).toBeNull();
    expect(list.spoken(texts)).toBe('');
  });
});
