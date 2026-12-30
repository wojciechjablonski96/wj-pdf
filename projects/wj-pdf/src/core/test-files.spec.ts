describe('The server of these tests', () => {
  it('gives the files of pdf.js', async () => {
    const response = await fetch('/wj-test/pdfjs/package.json');
    expect(await response.json()).toMatchObject({ name: 'pdfjs-dist' });
  });

  // One is there on Windows, the other on Linux and macOS.
  it.each(['pdfjs', 'old-pdfjs', 'eager-pdfjs', 'no-renderer'])(
    'gives no file outside the folder of pdf.js: %s',
    async (folder) => {
      for (const path of [
        '/Windows/win.ini',
        '/etc/hosts',
        '%2e%2e%2ftslib%2fpackage.json',
        '..min./tslib/package.json',
      ]) {
        const response = await fetch(`/wj-test/${folder}/${path}`);
        expect([path, response.status]).toEqual([path, 404]);
      }
    },
  );
});
