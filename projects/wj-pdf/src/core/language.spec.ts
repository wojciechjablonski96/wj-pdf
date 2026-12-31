import { languageOf } from './language';

describe('languageOf', () => {
  it.each([
    ['en', 'en'],
    ['EN-us', 'en-US'],
    [' it ', 'it'],
    ['zh-Hant-TW', 'zh-Hant-TW'],
  ])('reads %j', (value, language) => {
    expect(languageOf(value)).toBe(language);
  });

  it.each([
    '',
    'not a language',
    'en_US',
    '"><img src=x>',
    `en-${'a'.repeat(200)}`,
    null,
    undefined,
    7,
    ['en'],
    { toString: () => 'en' },
  ])('has none in %j', (value) => {
    expect(languageOf(value)).toBe('');
  });
});
