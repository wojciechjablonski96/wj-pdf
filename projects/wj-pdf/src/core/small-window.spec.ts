import { SmallWindow } from './small-window';

describe('SmallWindow', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.body.appendChild(document.createElement('div'));
  });

  afterEach(() => root.remove());

  function windowIn(place: HTMLElement | ShadowRoot) {
    place.innerHTML =
      '<button>from</button><button>other</button><div popover="manual"><button>first</button></div>';
    const [from, other, first] = place.querySelectorAll('button');
    const element = place.querySelector<HTMLElement>('[popover]')!;
    const isOpen = () => element.matches(':popover-open');
    return { from, other, first, element, isOpen, small: new SmallWindow(element) };
  }

  it('takes the focus, and gives it back', () => {
    const { from, first, isOpen, small } = windowIn(root);
    from.focus();
    small.open(first);
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(first);
    small.close();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(from);
  });

  it('does not move who is elsewhere by then', () => {
    const { from, other, first, small } = windowIn(root);
    from.focus();
    small.open(first);
    other.focus();
    // It is already open: the focus stays there.
    small.open(first);
    small.close();
    expect(document.activeElement).toBe(other);
    small.close();
    expect(document.activeElement).toBe(other);
  });

  it('works in a shadow root', () => {
    const { from, first, small } = windowIn(root.attachShadow({ mode: 'open' }));
    from.focus();
    small.open(first);
    expect(root.shadowRoot!.activeElement).toBe(first);
    small.close();
    expect(root.shadowRoot!.activeElement).toBe(from);
  });
});
