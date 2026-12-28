import { batch, computed, signal, untracked } from './signals';

describe('signals', () => {
  it('computes from the newest values', () => {
    const a = signal(1);
    const double = computed(() => a() * 2);
    expect(double()).toBe(2);
    a.set(4);
    expect(double()).toBe(8);
  });

  it('does not follow what is read untracked', () => {
    const a = signal(1);
    const b = signal(1);
    const sum = computed(() => a() + untracked(b));
    expect(sum()).toBe(2);
    b.set(5);
    expect(sum()).toBe(2);
    a.set(2);
    expect(sum()).toBe(7);
  });

  it('returns what the batch returns, with its writes done', () => {
    const a = signal(1);
    const b = signal(1);
    const sum = computed(() => a() + b());
    const inside = batch(() => {
      a.set(2);
      b.set(3);
      return sum();
    });
    expect(inside).toBe(5);
  });
});
