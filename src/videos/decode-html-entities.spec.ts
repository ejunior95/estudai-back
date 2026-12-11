import { decodeHtmlEntities } from './decode-html-entities.js';

describe('decodeHtmlEntities', () => {
  it('decodifica entidades com nome e numéricas', () => {
    expect(
      decodeHtmlEntities('&quot;A&quot; &amp; B &lt;C&gt; d&#39;água &#x263A;'),
    ).toBe('"A" & B <C> d\'água ☺');
  });

  it('mantém entidades desconhecidas ou fora do Unicode', () => {
    expect(decodeHtmlEntities('&foo; &#99999999; &')).toBe(
      '&foo; &#99999999; &',
    );
  });
});
