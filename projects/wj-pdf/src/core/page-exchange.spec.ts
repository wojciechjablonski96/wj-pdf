import { PageExchange } from './page-exchange';

let exchange: PageExchange;

beforeEach(() => {
  exchange = new PageExchange();
});

it('knows no page at first, and takes the first one for a request', () => {
  expect(exchange.known()).toBeNull();
  expect(exchange.received(5)).toBe(true);
  expect(exchange.known()).toBe(5);
});

it('takes no page twice for a request', () => {
  exchange.received(5);
  expect(exchange.received(5)).toBe(false);
  exchange.received(NaN);
  expect(exchange.received(NaN)).toBe(false);
});

it('does not take an echo for a request', () => {
  exchange.received(5);
  exchange.announced(7);
  expect(exchange.known()).toBe(7);
  expect(exchange.received(7)).toBe(false);
  expect(exchange.received(8)).toBe(true);
  expect(exchange.received(7)).toBe(true);
});

it('ignores the page of an app that never updates it, until the app changes it', () => {
  exchange.received(5);
  exchange.announced(7);
  expect(exchange.received(5)).toBe(false);
  expect(exchange.known()).toBe(7);
  expect(exchange.received(6)).toBe(true);
});

it('takes a late echo for a request', () => {
  exchange.received(5);
  exchange.announced(7);
  exchange.announced(8);
  expect(exchange.received(7)).toBe(true);
  expect(exchange.received(8)).toBe(true);
});

it('takes every change for a request after a document was left', () => {
  exchange.received(5);
  exchange.announced(7);
  exchange.left();
  expect(exchange.known()).toBe(5);
  expect(exchange.received(5)).toBe(false);
  expect(exchange.received(7)).toBe(true);
});

it('forgets both pages', () => {
  exchange.received(5);
  exchange.forget();
  expect(exchange.known()).toBeNull();
  expect(exchange.received(5)).toBe(true);
});
