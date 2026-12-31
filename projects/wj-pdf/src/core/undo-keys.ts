import { isField, isKeyOf } from './select-all';

/**
 * What the keys ask for: `Ctrl+Z`, and `Ctrl+Y` or `Ctrl+Shift+Z`, with `Cmd` on Apple. `Cmd+Y` belongs to
 * the browser. In a field they are for what is written there.
 */
export function undoKey(event: KeyboardEvent): 'undo' | 'redo' | null {
  const { ctrlKey, metaKey, altKey, shiftKey, isComposing, defaultPrevented } = event;
  const isOther = altKey || isComposing || defaultPrevented || !(ctrlKey || metaKey);
  // In a shadow root of the app, the `target` is only its host.
  if (isOther || isField(event.composedPath()[0])) return null;
  if (isKeyOf('Z', event)) return shiftKey ? 'redo' : 'undo';
  return isKeyOf('Y', event) && ctrlKey && !shiftKey ? 'redo' : null;
}
