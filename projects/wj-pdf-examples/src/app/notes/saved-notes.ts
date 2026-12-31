import type { WjPdfNotesData } from '@wojciechjablonski/pdf-viewer-angular';

/** In the place of your server, which also takes its time. */
const answer = () => new Promise((resolve) => setTimeout(resolve, 300));

/** What is kept under a key, or `null`. `apply()` checks it: here it can be anything. */
export async function readNotes(key: string): Promise<unknown> {
  await answer();
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    // Not notes. `apply()` refuses it, so that nothing is written over it.
    return 'unreadable';
  }
}

/** Says whether the notes are safe. The browser can refuse, as when there is no more room. */
export async function keepNotes(key: string, data: WjPdfNotesData): Promise<boolean> {
  await answer();
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
