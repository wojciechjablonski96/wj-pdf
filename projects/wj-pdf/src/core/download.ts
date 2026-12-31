import { dataOf, type OpenFile } from './document-data';
import { computed, signal, untracked, type Signal } from './signals';

/** Some browsers read the file after the click, when the reader has chosen where to put it. */
const TIME_TO_READ = 60_000;

/** Makes the bytes to give, when they are not those of the file. */
type Write = () => Promise<Uint8Array | null>;

interface Running {
  readonly file: OpenFile;
  /** Whether it gives what somebody made, and not the file as it is. */
  readonly isMade: boolean;
  readonly result: Promise<boolean>;
}

/** The downloads of one viewer: for each document one of the file as it is, and one of what is made of it. */
export class Download {
  private readonly running = signal<readonly Running[]>([]);

  readonly isRunning: Signal<boolean> = computed(() => this.running().length > 0);

  /**
   * Gives the file to the reader. Resolves to whether it did: not when the document is closed before
   * the file is all here. While it is on its way, asking again changes nothing.
   */
  start(file: OpenFile, name: string, write?: Write): Promise<boolean> {
    const isMade = write !== undefined;
    const same = untracked(this.running).find((one) => one.file === file && one.isMade === isMade);
    if (same) {
      return same.result;
    }
    const result = this.give(write ?? (() => dataOf(file)), name).finally(() => {
      this.running.update((all) => all.filter((one) => one !== running));
    });
    const running: Running = { file, isMade, result };
    this.running.update((all) => [...all, running]);
    return result;
  }

  private async give(write: Write, name: string): Promise<boolean> {
    const data = await write();
    if (data) {
      saveFile(data, name);
    }
    return data !== null;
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
