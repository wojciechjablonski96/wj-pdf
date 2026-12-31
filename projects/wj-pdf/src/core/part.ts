/**
 * A part of the library that is downloaded when it is needed. A download that fails is tried again at
 * the next use, and told only the first time: the browser may be without a network for long.
 */
export class Part<M> {
  private coming: Promise<M | null> | null = null;
  private isTold = false;

  constructor(
    private readonly load: () => Promise<M>,
    private readonly failed: (cause: unknown) => void,
  ) {}

  /** `null` when it does not come. */
  get(): Promise<M | null> {
    this.coming ??= this.load().catch((cause: unknown) => {
      this.coming = null;
      if (!this.isTold) {
        this.isTold = true;
        this.failed(cause);
      }
      return null;
    });
    return this.coming;
  }
}
