import { reversed, type LayerSpot, type NoteMove, type NoteStore } from './note-store';
import { NoteTrial, type Step } from './note-trial';
import type { WjPdfNoteLayer } from './note-types';

export const MAX_STEPS = 100;

/** The place in the list of the last step that can be made, or -1. */
function lastPossible(steps: readonly Step[], store: NoteStore): number {
  let index = steps.length - 1;
  while (index >= 0 && !new NoteTrial(store).isPossible(steps[index])) index--;
  return index;
}

/** Whether something in the step is one of these layers, or in it. */
export function touches(step: Step, layers: ReadonlySet<string>): boolean {
  return step.some((move) => {
    const ids =
      move.of === 'note'
        ? [move.from?.value.layer, move.to?.value.layer]
        : [move.from?.value.id, move.to?.value.id];
    return ids.some((id) => id !== undefined && layers.has(id));
  });
}

/**
 * The steps that the reader can undo. One that touches a locked layer, or something that was changed
 * since in another way, is passed over, and stays for when it can be undone again.
 */
export class NoteHistory {
  /** The moves that undo each step. */
  private back: Step[] = [];
  /** The moves that make it again. */
  private forth: Step[] = [];

  record(step: Step): void {
    if (step.length > 0) {
      this.back = [...this.back, reversed(step)].slice(-MAX_STEPS);
      this.forth = [];
    }
  }

  /** As a part of the last step, if that is a change of the same note, which nothing has touched since. */
  recordMore(step: Step): void {
    const last = this.back.at(-1) ?? [];
    const [[undo], [move]] = [last, step];
    if (last.length === 1 && undo.to && undo.from?.value === move.from?.value) {
      this.back.pop();
      this.record([{ ...move, from: undo.to } as NoteMove]);
    } else {
      this.record(step);
    }
  }

  canUndo(store: NoteStore): boolean {
    return lastPossible(this.back, store) >= 0;
  }

  canRedo(store: NoteStore): boolean {
    return lastPossible(this.forth, store) >= 0;
  }

  undo(store: NoteStore): boolean {
    return this.move(this.back, this.forth, store);
  }

  redo(store: NoteStore): boolean {
    return this.move(this.forth, this.back, store);
  }

  /** Those that touch one of these layers. */
  forget(layers: ReadonlySet<string>): void {
    const isOther = (step: Step) => !touches(step, layers);
    this.back = this.back.filter(isOther);
    this.forth = this.forth.filter(isOther);
  }

  private move(steps: Step[], others: Step[], store: NoteStore): boolean {
    const index = lastPossible(steps, store);
    if (index < 0) return false;
    const [step] = steps.splice(index, 1);
    others.push(reversed(store.make(this.asNow(step, store))));
    return true;
  }

  /** A layer keeps what is not in the steps, also while it is away: whether it is seen and is open. */
  private asNow(step: Step, store: NoteStore): NoteMove[] {
    const layers = new Map<string, WjPdfNoteLayer>();
    const now = (spot: LayerSpot | null): LayerSpot | null => {
      if (!spot) return null;
      const { id, name } = spot.value;
      const last = layers.get(id) ?? store.layer(id) ?? spot.value;
      const value = Object.freeze({ ...last, name });
      layers.set(id, value);
      return { ...spot, value };
    };
    return step.map((move) =>
      move.of === 'layer' ? { ...move, from: now(move.from), to: now(move.to) } : move,
    );
  }
}
