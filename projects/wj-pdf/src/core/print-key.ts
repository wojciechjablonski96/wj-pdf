import { isField, isKeyOf } from './select-all';

/** On Apple, `Ctrl+P` in a field goes to the line above. */
const isApple = () => navigator.userAgent.includes('Mac OS X');

/** `Ctrl+P`, or `Cmd+P` on Apple. It is not for what is written in a field, so it works there too. */
export function isPrintKey(event: KeyboardEvent): boolean {
  const { ctrlKey, metaKey, altKey, shiftKey, isComposing, defaultPrevented } = event;
  const isOther = altKey || shiftKey || isComposing || defaultPrevented;
  if (isOther || !(ctrlKey || metaKey) || !isKeyOf('P', event)) {
    return false;
  }
  return metaKey || !isField(event.composedPath()[0]) || !isApple();
}

/**
 * Hears the key in the whole document, because the focus may be in the pages. `print` says whether the
 * key is ours: then the browser does not print by itself. Returns what stops it.
 */
export function followPrintKey(print: (event: KeyboardEvent) => boolean): () => void {
  const press = (event: KeyboardEvent) => {
    if (isPrintKey(event) && print(event)) {
      event.preventDefault();
    }
  };
  document.addEventListener('keydown', press);
  return () => document.removeEventListener('keydown', press);
}
