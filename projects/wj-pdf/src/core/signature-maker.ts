import { readPicture } from './picture-file';
import { computed, signal } from './signals';
import { SignaturePad } from './signature-pad';
import { drawnSignature, typedSignature } from './signature-picture';
import type { WjPdfTexts } from './texts';

export type SignatureWay = 'draw' | 'type' | 'load';

/** How a reader can make one, each with the text that names it. */
export const WAYS = [
  { way: 'draw', text: 'drawSignature' },
  { way: 'type', text: 'typeSignature' },
  { way: 'load', text: 'loadSignature' },
] as const satisfies readonly { way: SignatureWay; text: keyof WjPdfTexts }[];

/** The inks of a pen, each with the text that names it. */
export const INKS = [
  { text: 'black', color: '#000000' },
  { text: 'blue', color: '#1f3f9e' },
  { text: 'red', color: '#c92a2a' },
] as const satisfies readonly { text: keyof WjPdfTexts; color: string }[];

/** The rules of the window where the reader makes a signature, without a framework. */
export class SignatureMaker {
  readonly way = signal<SignatureWay>('draw');
  readonly color = signal<string>(INKS[0].color);
  readonly pad = new SignaturePad();
  readonly text = signal('');
  /** What the reader says it is, when it is not typed. */
  readonly name = signal('');

  private readonly file = signal<{ data: string | null; isWrong: boolean }>({
    data: null,
    isWrong: false,
  });
  private reading = 0;

  /** The picture that the reader has loaded. */
  readonly loaded = computed(() => this.file().data);
  /** The last file was not a picture that can be used. */
  readonly isWrong = computed(() => this.file().isWrong);
  readonly isReady = computed(() => {
    switch (this.way()) {
      case 'draw':
        return !this.pad.isEmpty();
      case 'type':
        return this.text().trim() !== '';
      case 'load':
        return this.loaded() !== null;
    }
  });

  choose(way: SignatureWay): void {
    // The pad goes away, also under a finger that is drawing.
    this.pad.stop();
    this.way.set(way);
  }

  /** The last file wins, also over a larger one that takes longer. */
  async load(file: Blob): Promise<void> {
    const reading = ++this.reading;
    // Or the one before could still be placed.
    this.file.set({ data: null, isWrong: false });
    // The file may be gone, and a browser may not know what is in it.
    const picture = await readPicture(file).catch(() => null);
    if (reading === this.reading) {
      this.file.set({ data: picture?.data ?? null, isWrong: !picture });
    }
  }

  /** What the reader has made. `usual` names one that has no name. */
  make(usual: string): { readonly name: string; readonly data: string } | null {
    const data = this.isReady() ? this.data() : null;
    const name = (this.way() === 'type' ? this.text() : this.name()).trim();
    return data === null ? null : { name: name || usual, data };
  }

  private data(): string | null {
    switch (this.way()) {
      case 'draw':
        return drawnSignature(this.pad, this.color());
      case 'type':
        return typedSignature(this.text().trim(), this.color());
      case 'load':
        return this.loaded();
    }
  }
}
