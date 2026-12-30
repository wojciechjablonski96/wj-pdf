import { dataOf, type OpenFile } from './document-data';
import { computed, signal, untracked, type Signal } from './signals';

/** Some browsers read the file after the click, when the reader has chosen where to put it. */
const TIME_TO_READ = 60_000;

interface Running {
  readonly file: OpenFile;
  readonly result: Promise<boolean>;
}

/** The download of one viewer: one at a time for each document. */
export class Download {
  private readonly running = signal<Running | null>(null);

  readonly isRunning: Signal<boolean> = computed(() => this.running() !== null);

  /**
   * Gives the file to the reader. Resolves to whether it did: not when the document is closed before
   * the file is all here. While it is on its way, asking again changes nothing.
   */
  start(file: OpenFile, name: string): Promise<boolean> {
    const running = untracked(this.running);
    if (running?.file === file) {
      return running.result;
    }
    const result = this.give(file, name);
    this.running.set({ file, result });
    return result;
  }

  private async give(file: OpenFile, name: string): Promise<boolean> {
    try {
      const data = await dataOf(file);
      if (data) {
        saveFile(data, name);
      }
      return data !== null;
    } finally {
      if (untracked(this.running)?.file === file) {
        this.running.set(null);
      }
    }
  }
}

function saveFile(data: Uint8Array, name: string): void {
  // pdf.js never gives bytes that are shared between threads.
  const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), TIME_TO_READ);
}
