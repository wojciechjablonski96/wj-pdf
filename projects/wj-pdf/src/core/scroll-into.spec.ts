import { scrollInto } from './scroll-into';

let app: HTMLElement;
let list: HTMLElement;
let rows: HTMLElement[];

beforeEach(() => {
  app = document.createElement('div');
  app.style.cssText = 'block-size: 150px; overflow: auto; scroll-behavior: smooth';
  list = document.createElement('div');
  list.style.cssText =
    'block-size: 100px; overflow: auto; scroll-behavior: smooth; border: 5px solid; margin-block-end: 500px';
  rows = [30, 30, 30, 30, 30, 200].map((height) => {
    const row = document.createElement('div');
    row.style.blockSize = `${height}px`;
    return row;
  });
  list.append(...rows);
  app.append(list);
  document.body.append(app);
});

afterEach(() => app.remove());

const show = (index: number) => scrollInto(list, rows[index].getBoundingClientRect());

describe('scrollInto', () => {
  it('scrolls only as much as needed, at once, and not the app', () => {
    show(2);
    expect(list.scrollTop).toBe(0);
    show(4);
    expect(list.scrollTop).toBe(50);
    show(3);
    expect(list.scrollTop).toBe(50);
    show(1);
    expect(list.scrollTop).toBe(30);
    expect(app.scrollTop).toBe(0);
  });

  it('shows the top of a row that is higher than the list', () => {
    show(5);
    expect(list.scrollTop).toBe(150);
  });
});
