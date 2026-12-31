// What file.pdf has beside its page, which make-pdf.mjs writes and the contract tests expect.
export const FILE = {
  /** Three squares, one beside the other. */
  side: 200,
  layers: [
    { name: 'Red', color: [1, 0, 0], isHidden: false },
    { name: 'Green', color: [0, 0.5, 0], isHidden: false },
    { name: 'Blue', color: [0, 0, 1], isHidden: true },
  ],
  /** The title over the first two. The file does not say where the third goes. */
  group: 'Colours',
  attachments: [
    // Folders, and a letter that turns the ones after it.
    { file: '../../a\\no\u202Etes.txt', name: 'notes.txt', text: 'Remember the milk — è vero' },
    { file: 'table.csv', name: 'table.csv', text: 'a,b\n1,2\n', description: 'The numbers' },
  ],
};
