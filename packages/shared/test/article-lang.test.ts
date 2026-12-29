import { describe, expect, it } from 'vitest';
import { articleLang } from '../src';

describe('articleLang', () => {
  it.each([
    ['ynet.co.il/news/1', 'למה מפטרים מתכנתים?', 'he'],
    ['ynet.co.il/news/1', 'iPhone 18 Pro', 'he'],
    ['ynet.co.il/news/1', null, 'he'],
    ['ynetnews.com/article/1', 'Why are programmers being fired?', 'en'],
    ['example.com/post', 'למה AI מחליף מתכנתים', 'he'],
    ['example.com/post', 'Why AI replaces programmers', 'en'],
    ['example.com/post', null, 'und'],
    ['example.co.il/en/post', 'Why AI', 'en'],
    ['he.wikipedia.org/wiki/x', null, 'he'],
    ['lemonde.fr/a', 'Pourquoi les développeurs', 'fr'],
    ['bbc.com/arabic/1', 'لماذا يتم طرد المبرمجين', 'ar'],
    ['pravda.com.ua/news', 'Чому звільняють програмістів', 'uk'],
  ])('%s %s → %s', (url, title, lang) => expect(articleLang(url, title)).toBe(lang));
});
