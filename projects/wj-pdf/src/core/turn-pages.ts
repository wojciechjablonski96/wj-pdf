import { isField } from './select-all';
import { rangeOf, type PageHosts } from './selected-pages';
import { isOnFrame, isOnLink, isOnNoteBar } from './selection';
import type { Signal } from './signals';
import type { Watch } from './watch';
import { WheelGesture } from './wheel-gesture';

/** On the scroller while a finger that goes to the side turns the pages: the browser leaves it to us. */
export const SWIPING_CLASS = 'wj-pdf-swiping';

/** In pixels: how far to the side a finger goes to turn a page. */
const SWIPE = 48;
/** In pixels, for the browsers that count the wheel in lines. */
const LINE = 20;

export type TurnStep = 1 | -1;

export interface TurnOptions {
  readonly hosts: PageHosts;
  /** Whether the reader sees one band at a time. */
  readonly isOn: Signal<boolean>;
  /** Whether nothing of the band is out of the window at its sides. Only while `isOn`. */
  readonly isWhole: Signal<boolean>;
  /** Whether the window is at the start of the band, for -1, or at its end. */
  isAtEdge(step: TurnStep): boolean;
  /**
   * Goes to the start of the band after or before, or to the end of it. Returns whether there was one.
   */
  turn(step: TurnStep, isToEnd?: boolean): boolean;
  /** Goes to the first page, for -1, or to the last one. */
  goToEdge(step: TurnStep): void;
  /** Whether a finger is for a tool of the notes. */
  hasTool(): boolean;
}

/** A finger on the pages. */
interface Touch {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  /** What was selected before it. */
  readonly selected: Range | null;
}

/** What a key does. The first two scroll like the browser, as long as there is something to scroll. */
const SCROLL_KEYS: Readonly<Record<string, TurnStep>> = { PageDown: 1, PageUp: -1 };
const SIDE_KEYS: Readonly<Record<string, TurnStep>> = { ArrowRight: 1, ArrowLeft: -1 };
const EDGE_KEYS: Readonly<Record<string, TurnStep>> = { End: 1, Home: -1 };

/** In a shadow root, the `target` of an event is only its host. */
function targetOf(event: Event): EventTarget {
  return event.composedPath()[0];
}

/** Down to the start of the band after, up to the end of the band before: as a scroll goes on. */
function goOn(options: TurnOptions, step: TurnStep): boolean {
  return options.turn(step, step < 0);
}

/** Whether the key has turned the pages. */
function takeKey({ key, shiftKey }: KeyboardEvent, options: TurnOptions): boolean {
  const isSpace = key === ' ';
  const spaceStep = shiftKey ? -1 : 1;
  const scroll = isSpace ? spaceStep : SCROLL_KEYS[key];
  if (scroll && (isSpace || !shiftKey)) {
    return options.isAtEdge(scroll) && goOn(options, scroll);
  }
  if (shiftKey) {
    return false;
  }
  if (SIDE_KEYS[key]) {
    return options.isWhole() && options.turn(SIDE_KEYS[key]);
  }
  if (EDGE_KEYS[key]) {
    options.goToEdge(EDGE_KEYS[key]);
    return true;
  }
  return false;
}

function followKeys(scroller: HTMLElement, options: TurnOptions, signal: AbortSignal): void {
  const pressed = (event: KeyboardEvent) => {
    const target = targetOf(event);
    const isOurs =
      target === scroller || options.hosts.has(target as HTMLElement) || isOnLink(target);
    const isPlain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.defaultPrevented;
    if (isOurs && isPlain && takeKey(event, options)) {
      event.preventDefault();
    }
  };
  scroller.addEventListener('keydown', pressed, { signal });
}

function pixelsOf({ deltaMode, deltaY }: WheelEvent, scroller: HTMLElement): number {
  if (deltaMode === WheelEvent.DOM_DELTA_PIXEL) {
    return deltaY;
  }
  return deltaY * (deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : scroller.clientHeight);
}

/** A gesture that begins at the end of a band turns once. One that has scrolled does not turn. */
function followWheel(scroller: HTMLElement, options: TurnOptions, signal: AbortSignal): void {
  const gesture = new WheelGesture();
  let hasTurned = false;
  const moved = (event: WheelEvent) => {
    const { ctrlKey, shiftKey, deltaX, deltaY, timeStamp } = event;
    if (ctrlKey || shiftKey || Math.abs(deltaY) <= Math.abs(deltaX)) {
      return;
    }
    const isFree = !event.defaultPrevented && !isField(targetOf(event));
    const step = deltaY > 0 ? 1 : -1;
    if (gesture.begins({ delta: pixelsOf(event, scroller), time: timeStamp })) {
      hasTurned = isFree && options.isAtEdge(step) && goOn(options, step);
    }
    // Once a movement has scrolled, the browser may let nobody stop the rest: it goes on in the next band.
    if (hasTurned && event.cancelable) {
      event.preventDefault();
    }
  };
  scroller.addEventListener('wheel', moved, { passive: false, signal });
}

/** Then a finger moves the page of the app in its window. */
function isZoomedByBrowser(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1;
}

/** Whether a finger there can turn the pages. */
function canSwipe(event: PointerEvent, options: TurnOptions): boolean {
  const target = targetOf(event);
  return (
    event.pointerType === 'touch' &&
    event.isPrimary &&
    options.isWhole() &&
    !options.hasTool() &&
    !isZoomedByBrowser() &&
    !isOnFrame(target) &&
    !isOnNoteBar(target) &&
    !isField(target)
  );
}

/** Whether a text is selected that was not before. */
function isNewSelection(before: Range | null): boolean {
  const now = rangeOf(document.getSelection());
  return (
    now?.collapsed === false &&
    (now.startContainer !== before?.startContainer ||
      now.startOffset !== before.startOffset ||
      now.endContainer !== before.endContainer ||
      now.endOffset !== before.endOffset)
  );
}

function followFinger(scroller: HTMLElement, options: TurnOptions, signal: AbortSignal): void {
  let touch: Touch | null = null;
  const pressed = (event: PointerEvent) => {
    // With a second finger it is a pinch.
    touch = canSwipe(event, options)
      ? {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          selected: rangeOf(document.getSelection()),
        }
      : null;
  };
  const released = (event: PointerEvent) => {
    const start = touch;
    if (event.pointerId !== start?.pointerId) {
      return;
    }
    touch = null;
    const [across, down] = [event.clientX - start.x, event.clientY - start.y];
    const isSwipe = Math.abs(across) >= SWIPE && Math.abs(across) >= 2 * Math.abs(down);
    // A finger that stays before it moves selects the text.
    if (isSwipe && !isNewSelection(start.selected) && options.isWhole()) {
      options.turn(across < 0 ? 1 : -1);
    }
  };
  scroller.addEventListener('pointerdown', pressed, { signal });
  scroller.addEventListener('pointerup', released, { signal });
  // The browser has taken it, to scroll.
  scroller.addEventListener('pointercancel', () => (touch = null), { signal });
}

/**
 * Turns the pages with the keys, the wheel and the finger while the reader sees one band at a time, where
 * the browser goes no further than the end of the band. Returns what stops it.
 */
export function followTurns(scroller: HTMLElement, options: TurnOptions, watch: Watch): () => void {
  let stop = new AbortController();
  const showSwiping = (isWhole: boolean) =>
    scroller.classList.toggle(SWIPING_CLASS, isWhole && !isZoomedByBrowser());
  // Not in the other scrolls: the browser waits for who can stop the wheel.
  const stopOn = watch(options.isOn, (isOn) => {
    stop.abort();
    stop = new AbortController();
    if (isOn) {
      followKeys(scroller, options, stop.signal);
      followWheel(scroller, options, stop.signal);
      followFinger(scroller, options, stop.signal);
      const zoomed = () => showSwiping(options.isWhole());
      window.visualViewport?.addEventListener('resize', zoomed, { signal: stop.signal });
    }
  });
  const stopClass = watch(options.isWhole, showSwiping);
  return () => {
    stopOn();
    stop.abort();
    stopClass();
    scroller.classList.remove(SWIPING_CLASS);
  };
}
