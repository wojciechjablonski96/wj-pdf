import { thinned } from './drawing-line';
import { startOf } from './note-style';
import type { ToolOptions } from './note-tools';
import type { WjPdfDrawing } from './note-types';
import type { WjPdfRotation } from './rotation';
import { isOnFrame, isOnNoteBar } from './selection';
import { authorOf, showCurrentLayer } from './tool-notes';

/** On the scroller while the reader can draw: the pointer does not find the text and the links. */
const DRAWING_CLASS = 'wj-pdf-drawing';

/**
 * How far the note may be from what was drawn, in pixels of the screen: less than half, also with its
 * places rounded.
 */
const TOLERANCE = 0.4;

/**
 * How many numbers a note may have and still get another line. Each line checks and paints the whole note
 * again, and the undo keeps the note of before: the next line of a long writing begins a new one.
 */
const FULL = 20_000;

/** A line that the pointer is making. */
interface Line {
  readonly pointerId: number;
  readonly pointerType: string;
  /** From 0. */
  readonly index: number;
  readonly host: HTMLElement;
  readonly turn: WjPdfRotation;
  /** Of the notes: a line does not go over others than those that it began on. */
  readonly origin: object | null;
  /** Of the page when it began, in pixels of the screen. */
  readonly width: number;
  readonly height: number;
  /** `x` and `y` in turn, from the corner of a page of that size: a zoom in the meantime does not matter. */
  readonly points: number[];
  readonly seen: SVGPolylineElement;
}

/** A line that is written, and whose note may not be painted yet. */
interface Written {
  readonly page: number;
  readonly id: string;
  /** How many lines the note has with this one. */
  readonly count: number;
}

function addTo(seen: SVGPolylineElement, x: number, y: number): void {
  const point = seen.ownerSVGElement!.createSVGPoint();
  point.x = x;
  point.y = y;
  seen.points.appendItem(point);
}

const within = (value: number, most: number) => Math.min(most, Math.max(0, value));

function add({ host, width, height, points, seen }: Line, events: readonly PointerEvent[]): void {
  const box = host.getBoundingClientRect();
  if (!box.width || !box.height) {
    return;
  }
  for (const { clientX, clientY } of events) {
    // Out of the page it goes along its edge.
    const x = within(((clientX - box.left) / box.width) * width, width);
    const y = within(((clientY - box.top) / box.height) * height, height);
    if (x !== points.at(-2) || y !== points.at(-1)) {
      points.push(x, y);
      addTo(seen, x, y);
    }
  }
}

/** The places in the file of a line, without those that nobody would miss. */
function placesOf({ index, host, width, height, points }: Line, { placeOn }: ToolOptions) {
  const box = host.getBoundingClientRect();
  const places: number[] = [];
  const thin = thinned(points, TOLERANCE);
  for (let at = 0; at < thin.length; at += 2) {
    const x = box.left + (thin[at] / width) * box.width;
    const y = box.top + (thin[at + 1] / height) * box.height;
    const place = placeOn(index, box, [x, y]);
    if (place && (place.x !== places.at(-2) || place.y !== places.at(-1))) {
      places.push(place.x, place.y);
    }
  }
  return places;
}

/** What the reader sees until the note is there. `null` when the page is not ready. */
function newSeen(
  index: number,
  host: HTMLElement,
  { placeOn, notes }: ToolOptions,
): SVGPolylineElement | null {
  const box = host.getBoundingClientRect();
  const [left, right] = [box.left, box.right].map((x) => placeOn(index, box, [x, box.top]));
  if (!left || !right) {
    return null;
  }
  const { color, opacity, thickness } = startOf('drawing', notes.style());
  // A page that is turned has its width along the other side of the file.
  const pixels = box.width / Math.hypot(right.x - left.x, right.y - left.y);
  const make = <K extends 'svg' | 'polyline'>(name: K) =>
    host.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name);
  const root = make('svg');
  root.setAttribute('class', 'wj-pdf-line');
  root.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  root.setAttribute('preserveAspectRatio', 'none');
  root.setAttribute('aria-hidden', 'true');
  const seen = root.appendChild(make('polyline'));
  Object.assign(seen.style, {
    stroke: color,
    strokeOpacity: String(opacity),
    strokeWidth: String(Number(thickness) * pixels),
  });
  host.append(root);
  return seen;
}

type WriteLine = (page: number, places: readonly number[]) => Written | null;

/**
 * Writes lines, each in the note of the one before when nothing has changed. Gives `null` when there is
 * no room.
 */
function lineWriter({ notes }: ToolOptions): WriteLine {
  /** The notes as this tool has written them: one that somebody has changed is another object. */
  const ours = new WeakSet<object>();
  let last: string | null = null;
  let style: unknown;
  let author: unknown;

  /** The note of the line before, if this one goes on with it. One line less, after an undo, is ours too. */
  const lastOn = (page: number): WjPdfDrawing | null => {
    const note = notes.notes().find(({ id }) => id === last);
    const isSame =
      note?.kind === 'drawing' &&
      ours.has(note) &&
      note.page === page &&
      note.layer === notes.currentLayer() &&
      style === notes.style() &&
      author === notes.author() &&
      note.lines.reduce((sum, one) => sum + one.length, 0) < FULL;
    return isSame ? note : null;
  };
  return (page, places) => {
    const old = lastOn(page);
    const isMore = !!old && notes.change(old.id, { lines: [...old.lines, places] });
    // Also when the note before has no room for more.
    const id = isMore
      ? old.id
      : notes.addAll([{ kind: 'drawing', page, lines: [places], ...authorOf(notes) }])?.[0];
    if (id === undefined) {
      return null;
    }
    ours.add(notes.notes().find((note) => note.id === id)!);
    last = id;
    style = notes.style();
    author = notes.author();
    showCurrentLayer(notes);
    return { page, id, count: isMore ? old.lines.length + 1 : 1 };
  };
}

/** Draws where the pen, the finger or the mouse goes, on the pages. */
export function startDrawing(options: ToolOptions): () => void {
  const { scroller, hosts, turnOf, drawn, notes, watch } = options;
  const stop = new AbortController();
  const write = lineWriter(options);
  let line: Line | null = null;
  /** Whether the last press was to draw: the clicks after it, also of a hand, are not for the page. */
  let isOurs = false;
  /** The lines whose notes are not on the page yet. */
  const waiting = new Map<Element, Written>();

  /** Of the line that the pointer is making. */
  let unwatch: (() => void) | null = null;

  const end = () => {
    unwatch?.();
    unwatch = null;
    line = null;
  };
  const drop = () => {
    line?.seen.ownerSVGElement?.remove();
    end();
  };
  const isLost = ({ host, index, turn, origin }: Line) =>
    !host.isConnected || turnOf(index) !== turn || notes.origin() !== origin;
  const keep = () => {
    if (!line || isLost(line)) {
      drop();
      return;
    }
    const written = write(line.index + 1, placesOf(line, options));
    if (written) {
      waiting.set(line.seen.ownerSVGElement!, written);
      end();
    } else {
      drop();
      notes.say('notDrawn');
    }
  };
  const begin = (event: PointerEvent, host: HTMLElement, index: number) => {
    const turn = turnOf(index);
    const seen = turn === null ? null : newSeen(index, host, options);
    if (turn === null || !seen) {
      return;
    }
    const { pointerId, pointerType } = event;
    const { width, height } = host.getBoundingClientRect();
    const mine: Line = {
      ...{ pointerId, pointerType, index, host, turn, width, height, seen },
      origin: notes.origin(),
      points: [],
    };
    line = mine;
    // The pages can turn, and the notes change, while the pointer stands still.
    unwatch = watch(
      () => isLost(mine),
      (is) => is && drop(),
    );
    add(mine, [event]);
    // Twice: a line of one point is not drawn.
    addTo(seen, mine.points[0], mine.points[1]);
    host.setPointerCapture(pointerId);
  };
  /** Whether what is being drawn lets this press begin a line. */
  const isFree = ({ pointerId, pointerType }: PointerEvent) => {
    if (!line) {
      return true;
    }
    // A menu can swallow the end of the last one.
    if (line.pointerId === pointerId) {
      keep();
      return true;
    }
    // The hand lies on the screen while the pen draws.
    if (line.pointerType === 'pen' && pointerType !== 'pen') {
      return false;
    }
    // A second finger moves the page. A pen that comes after the hand draws.
    drop();
    return pointerType === 'pen';
  };

  const down = (event: PointerEvent) => {
    if (!isFree(event)) {
      return;
    }
    isOurs = false;
    // In a shadow root, the `target` is only its host.
    const [target] = event.composedPath();
    const isOther = isOnFrame(target) || isOnNoteBar(target);
    const found = [...hosts].find(([host]) => target instanceof Node && host.contains(target));
    if (!found || isOther || !event.isPrimary || event.button !== 0) {
      return;
    }
    isOurs = true;
    // For `Escape` and the undo.
    scroller.focus({ preventScroll: true });
    notes.select(null);
    begin(event, ...found);
  };
  const move = (event: PointerEvent) => {
    if (!line || event.pointerId !== line.pointerId) {
      return;
    }
    if (isLost(line)) {
      drop();
    } else if (event.buttons & 1) {
      // Only with `https`, and empty for an event of a script.
      const all = event.getCoalescedEvents?.() ?? [];
      add(line, all.length ? all : [event]);
    } else {
      keep();
    }
  };
  const up = (event: PointerEvent) => {
    if (line && event.pointerId === line.pointerId) {
      add(line, [event]);
      keep();
    }
  };
  // After `pointerup` there is nothing left to throw away.
  const lost = ({ pointerId }: PointerEvent) => {
    if (pointerId === line?.pointerId) drop();
  };
  const pressed = (event: KeyboardEvent) => {
    if (line && event.key === 'Escape') {
      event.preventDefault();
      drop();
    }
  };
  const clicked = (event: MouseEvent) => {
    // Not a click of the keyboard, which may come later.
    if (isOurs && event.detail > 0) event.preventDefault();
  };
  const forget = (isDone: (one: Written) => boolean) => {
    for (const [seen, one] of waiting) {
      if (isDone(one)) {
        seen.remove();
        waiting.delete(seen);
      }
    }
  };
  const showed = (page: number) => forget((one) => one.page === page);
  // One that is undone at once is never painted.
  const stopWatch = watch(notes.notes, (all) => {
    forget(({ id, count }) => {
      const note = all.find((one) => one.id === id);
      return note?.kind !== 'drawing' || note.lines.length < count;
    });
  });

  // Before the app, which may stop them.
  const first = { capture: true, signal: stop.signal };
  document.addEventListener('pointerdown', down, first);
  document.addEventListener('pointermove', move, first);
  document.addEventListener('pointerup', up, first);
  document.addEventListener('pointercancel', lost, first);
  document.addEventListener('lostpointercapture', lost, first);
  document.addEventListener('keydown', pressed, first);
  // No text is selected from here, and a finger that waits opens no menu.
  scroller.addEventListener('mousedown', (event) => isOurs && event.preventDefault(), first);
  scroller.addEventListener('contextmenu', (event) => line && event.preventDefault(), first);
  scroller.addEventListener('click', clicked, first);
  drawn.add(showed);
  scroller.classList.add(DRAWING_CLASS);
  return () => {
    stop.abort();
    stopWatch();
    drop();
    forget(() => true);
    drawn.delete(showed);
    scroller.classList.remove(DRAWING_CLASS);
  };
}
