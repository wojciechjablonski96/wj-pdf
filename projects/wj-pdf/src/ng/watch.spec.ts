import { effect, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { Watch } from '../core/watch';
import { watchIn } from './watch';

describe('watchIn', () => {
  const value = signal(0);
  let watch: Watch;

  beforeEach(() => {
    value.set(1);
    watch = watchIn(TestBed.inject(Injector));
  });

  it('acts once soon, and then at each change', () => {
    const act = vi.fn();
    watch(value, act);
    expect(act).not.toHaveBeenCalled();
    TestBed.tick();
    value.set(2);
    TestBed.tick();
    expect(act.mock.calls).toEqual([[1], [2]]);
  });

  it('does not act when what it reads is the same', () => {
    const act = vi.fn();
    watch(() => value() > 0, act);
    TestBed.tick();
    value.set(2);
    TestBed.tick();
    expect(act.mock.calls).toEqual([[true]]);
  });

  it('does not follow what the act reads', () => {
    const act = vi.fn(() => value());
    watch(() => 'the same', act);
    TestBed.tick();
    value.set(2);
    TestBed.tick();
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('does not act after it was stopped', () => {
    const act = vi.fn();
    watch(value, act)();
    TestBed.tick();
    expect(act).not.toHaveBeenCalled();
  });

  it('may be called in an effect of the app', () => {
    const act = vi.fn();
    TestBed.runInInjectionContext(() => effect(() => void watch(value, act)));
    TestBed.tick();
    TestBed.tick();
    expect(act.mock.calls).toEqual([[1]]);
  });
});
