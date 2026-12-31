/** Whether the reader composes a word in a field, as in Japanese: the keys are of that window then. */
export class Composing {
  private isComposing = false;
  private ending: ReturnType<typeof setTimeout> | undefined;

  isOn(): boolean {
    return this.isComposing;
  }

  start(): void {
    clearTimeout(this.ending);
    this.isComposing = true;
  }

  end(): void {
    // WebKit tells of the key that ends the word after this event.
    this.ending = setTimeout(() => (this.isComposing = false));
  }
}
