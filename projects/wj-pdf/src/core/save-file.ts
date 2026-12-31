/** Some browsers read the file after the click, when the reader has chosen where to put it. */
const TIME_TO_READ = 60_000;

/** Gives a file to the reader, as a download of the browser. */
export function saveFile(data: Uint8Array, name: string, type: string): void {
  // pdf.js never gives bytes that are shared between threads.
  const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), TIME_TO_READ);
}
