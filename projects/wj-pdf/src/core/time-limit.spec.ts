import { startTimeLimit } from './time-limit';

describe('startTimeLimit', () => {
  let isHidden: boolean;
  let expired: ReturnType<typeof vi.fn<() => void>>;

  function hide(value: boolean): void {
    isHidden = value;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    isHidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => isHidden);
    expired = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ends once, after the time', () => {
    const stop = startTimeLimit(1000, expired);
    vi.advanceTimersByTime(999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    hide(true);
    hide(false);
    vi.advanceTimersByTime(5000);
    expect(expired).toHaveBeenCalledOnce();
    stop();
  });

  it('does not end when it was stopped, also if the tab is shown again', () => {
    startTimeLimit(1000, expired)();
    hide(true);
    hide(false);
    vi.advanceTimersByTime(5000);
    expect(expired).not.toHaveBeenCalled();
  });

  it('does not count in a hidden tab, and starts again when it is shown', () => {
    const stop = startTimeLimit(1000, expired);
    vi.advanceTimersByTime(900);
    hide(true);
    vi.advanceTimersByTime(5000);
    hide(false);
    vi.advanceTimersByTime(999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledOnce();
    stop();
  });

  it('does not count when it starts in a hidden tab', () => {
    isHidden = true;
    const stop = startTimeLimit(1000, expired);
    vi.advanceTimersByTime(5000);
    expect(expired).not.toHaveBeenCalled();
    stop();
  });
});
