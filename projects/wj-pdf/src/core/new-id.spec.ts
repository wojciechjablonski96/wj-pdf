import { newId } from './new-id';

describe('newId', () => {
  it('is another one each time', () => {
    const ids = [newId(), newId(), newId()];
    expect(new Set(ids).size).toBe(3);
    ids.forEach((id) => expect(id).toMatch(/^[0-9a-f]{32}$/));
  });
});
