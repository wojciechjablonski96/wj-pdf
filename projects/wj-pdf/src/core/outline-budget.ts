import { safeAddress, shortText } from './addresses';

/** Of a title, in characters. */
const MAX_TITLE = 500;
/** Of all the titles together. The ones after them are cut much shorter. */
export const MAX_TITLES = 1_000_000;
const SHORT_TITLE = 80;
/** Of all the addresses together. The entries after them have none. */
export const MAX_ADDRESSES = 2_000_000;

/**
 * The texts of one outline, checked and counted: thousands of entries can share one long text, in a
 * file that stays small.
 */
export class OutlineBudget {
  private titles = 0;
  private addresses = 0;

  title(title: unknown): string {
    const text = shortText(title, this.areTitlesLong ? SHORT_TITLE : MAX_TITLE);
    this.titles += text.length;
    return text;
  }

  address(url: unknown): string | null {
    const address = this.areAddressesLong ? null : safeAddress(url);
    this.addresses += address?.length ?? 0;
    return address;
  }

  /** The limit is reached: a title that comes now is cut. */
  get areTitlesLong(): boolean {
    return this.titles >= MAX_TITLES;
  }

  get areAddressesLong(): boolean {
    return this.addresses >= MAX_ADDRESSES;
  }
}
