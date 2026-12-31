import type { WjPdfAttachment } from './attachments';
import { linkedSignal, untracked, type Signal } from './signals';
import type { WjPdfTexts } from './texts';

/** Why an attachment was not given: it needs a password, or anything else. */
type Failure = 'attachmentLocked' | 'attachmentFailed';

/** What the list uses of a viewer. */
export interface ViewerWithAttachments {
  readonly attachments: Signal<readonly WjPdfAttachment[] | null>;
  downloadAttachment(id: string): Promise<boolean>;
}

interface State {
  readonly running: ReadonlySet<string>;
  readonly failures: ReadonlyMap<string, Failure>;
  /** The last failure, until something else is asked for. */
  readonly last: { readonly name: string; readonly failure: Failure } | null;
}

const NOTHING: State = { running: new Set(), failures: new Map(), last: null };

/** What the list of the attachments says of each one, for the components of every framework. */
export class AttachmentList {
  /** It begins again with each document, whose ids can be the same. */
  private readonly state = linkedSignal<readonly WjPdfAttachment[] | null, State>({
    source: () => this.viewer().attachments(),
    computation: () => NOTHING,
  });

  constructor(private readonly viewer: Signal<ViewerWithAttachments>) {}

  isRunning({ id }: WjPdfAttachment): boolean {
    return this.state().running.has(id);
  }

  failureOf({ id }: WjPdfAttachment, texts: WjPdfTexts): string | null {
    const failure = this.state().failures.get(id);
    return failure ? texts[failure] : null;
  }

  /** The last failure, for screen readers. */
  spoken(texts: WjPdfTexts): string {
    const { last } = this.state();
    return last ? `${last.name}: ${texts[last.failure]}` : '';
  }

  async download(attachment: WjPdfAttachment): Promise<void> {
    const { id } = attachment;
    const viewer = untracked(this.viewer);
    const list = untracked(viewer.attachments);
    if (untracked(this.state).running.has(id)) {
      return;
    }
    this.change(attachment, true, null);
    const failure = await download(viewer, id);
    // The list of another document has nothing to say of it.
    if (untracked(this.viewer) === viewer && untracked(viewer.attachments) === list) {
      this.change(attachment, false, failure);
    }
  }

  private change({ id, name }: WjPdfAttachment, isRunning: boolean, failure: Failure | null): void {
    this.state.update((state) => {
      const running = new Set(state.running);
      const failures = new Map(state.failures);
      running.delete(id);
      failures.delete(id);
      if (isRunning) {
        running.add(id);
      }
      if (failure) {
        failures.set(id, failure);
      }
      // Without the one before, or the same words, a second time, would not be said.
      return { running, failures, last: failure && { name, failure } };
    });
  }
}

async function download(viewer: ViewerWithAttachments, id: string): Promise<Failure | null> {
  try {
    return (await viewer.downloadAttachment(id)) ? null : 'attachmentFailed';
  } catch (error) {
    const isLocked = (error as { readonly kind?: unknown } | null)?.kind === 'password';
    return isLocked ? 'attachmentLocked' : 'attachmentFailed';
  }
}
