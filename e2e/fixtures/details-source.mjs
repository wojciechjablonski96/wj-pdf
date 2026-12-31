// What details.pdf says of itself, which make-pdf.mjs writes and the contract tests expect.
export const DETAILS = {
  properties: {
    title: 'The rules of the house',
    author: 'Jane Doe',
    subject: 'What to do in the kitchen',
    keywords: 'kitchen, rules',
    program: 'A typewriter',
    producer: 'wj-pdf',
    created: new Date('2024-01-31T12:00:00Z'),
    modified: new Date('2024-02-01T08:30:00Z'),
  },
  pageLabels: ['i', 'ii', 'A-1', 'A-2'],
  signature: {
    name: 'Jane Doe',
    reason: 'I agree',
    location: 'Milan',
    date: new Date('2024-02-01T08:00:00Z'),
  },
};
