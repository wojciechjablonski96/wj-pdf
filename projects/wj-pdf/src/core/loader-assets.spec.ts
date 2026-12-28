import { Loader } from './loader';

// Alone in its file: after this, pdf.js does not look for its worker again until a reload.
describe('Loader without the files of pdf.js', () => {
  it('fails, and says to the developer what to check', async () => {
    const warn = vi.fn();
    const loader = new Loader({ assets: '/wj-test/nowhere/', warn });
    const close = loader.load('/wj-test/small.pdf');
    await vi.waitFor(() => expect(loader.state().status).toBe('failed'), 10_000);
    expect(loader.state()).toMatchObject({ error: { kind: 'unknown' } });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('/wj-test/nowhere/'));
    close();
    expect(loader.state()).toEqual({ status: 'idle' });
  });
});
