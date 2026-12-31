import { Composing } from './composing';

describe('Composing', () => {
  it('lasts until after the key that ends the word, which WebKit tells of later', async () => {
    const composing = new Composing();
    expect(composing.isOn()).toBe(false);
    composing.start();
    expect(composing.isOn()).toBe(true);
    composing.end();
    expect(composing.isOn()).toBe(true);
    await vi.waitFor(() => expect(composing.isOn()).toBe(false));
  });

  it('goes on with a word that begins at once after another', async () => {
    const composing = new Composing();
    composing.start();
    composing.end();
    composing.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(composing.isOn()).toBe(true);
  });
});
