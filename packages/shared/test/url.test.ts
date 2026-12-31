import { describe, expect, it } from 'vitest';
import { bucketOf, expandShortLink, hashNormalized, normalizeUrl, sameSite, siteRuleFor } from '../src/url';
import { countryForHost } from '../src/country';

describe('normalizeUrl', () => {
  const same: Array<[string, string]> = [
    // scheme, www, fragment, trailing slash
    ['https://www.ynet.co.il/news/article/abc123', 'ynet.co.il/news/article/abc123'],
    ['http://ynet.co.il/news/article/abc123/', 'ynet.co.il/news/article/abc123'],
    ['https://www.ynet.co.il/news/article/abc123#autoplay', 'ynet.co.il/news/article/abc123'],
    ['HTTPS://WWW.YNET.CO.IL/news/article/abc123', 'ynet.co.il/news/article/abc123'],
    // known site: drop every param
    ['https://www.ynet.co.il/news/article/abc123?utm_source=fb&utm_medium=social&fbclid=IwAR0', 'ynet.co.il/news/article/abc123'],
    ['https://www.mako.co.il/news-military/2024_q1/Article-0123456789abcdef.htm?sCh=31750a2610f26110&pId=173113802', 'mako.co.il/news-military/2024_q1/Article-0123456789abcdef.htm'],
    ['https://news.walla.co.il/item/3712345?utm_source=whatsapp', 'news.walla.co.il/item/3712345'],
    ['https://www.maariv.co.il/news/israel/Article-1012345?from=homepage', 'maariv.co.il/news/israel/Article-1012345'],
    ['https://www.haaretz.co.il/news/politi/2024-05-01/ty-article/.premium/0000018f-aaaa?gift=abc&utm_campaign=x', 'haaretz.co.il/news/politi/2024-05-01/ty-article/.premium/0000018f-aaaa'],
    ['https://m.maariv.co.il/news/israel/Article-1012345', 'maariv.co.il/news/israel/Article-1012345'],
    // known site with an identifying param
    ['https://www.globes.co.il/news/article.aspx?did=1001480000&utm_source=fb', 'globes.co.il/news/article.aspx?did=1001480000'],
    ['https://www.sport5.co.il/articles.aspx?FolderID=64&docID=480000&lang=he', 'sport5.co.il/articles.aspx?docid=480000&folderid=64'],
    // unknown site: drop tracking, keep + sort the rest
    ['https://example.com/article.php?utm_source=x&id=5&b=2', 'example.com/article.php?b=2&id=5'],
    ['https://example.com/a?fbclid=1&gclid=2&igshid=3', 'example.com/a'],
    // redirect wrappers
    ['https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123%3Ffbclid%3D1&h=AT0', 'ynet.co.il/news/article/abc123'],
    ['https://www.google.com/url?q=https://www.ynet.co.il/news/article/abc123&sa=D', 'ynet.co.il/news/article/abc123'],
    ['https://lm.facebook.com/l.php?u=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123', 'ynet.co.il/news/article/abc123'],
    ['https://l.messenger.com/l.php?u=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&h=AT1', 'ynet.co.il/news/article/abc123'],
    ['https://l.instagram.com/?u=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&e=AT2', 'ynet.co.il/news/article/abc123'],
    ['https://l.threads.net/?u=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&e=AT3', 'ynet.co.il/news/article/abc123'],
    ['https://www.youtube.com/redirect?event=video_description&redir_token=x&q=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&v=abc', 'ynet.co.il/news/article/abc123'],
    ['https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&urlhash=x', 'ynet.co.il/news/article/abc123'],
    ['https://out.reddit.com/t3_abc?url=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&token=x', 'ynet.co.il/news/article/abc123'],
    ['https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&data=05%7C01&reserved=0', 'ynet.co.il/news/article/abc123'],
    ['https://vk.com/away.php?to=https%3A%2F%2Fwww.ynet.co.il%2Fnews%2Farticle%2Fabc123&cc_key=', 'ynet.co.il/news/article/abc123'],
    ['https://href.li/?https://www.ynet.co.il/news/article/abc123', 'ynet.co.il/news/article/abc123'],
    // nested wrappers: Outlook Safe Link around a Facebook link
    ['https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fwww.ynet.co.il%252Fnews%252Farticle%252Fabc123', 'ynet.co.il/news/article/abc123'],
    // ports and double slashes
    ['http://localhost:8788//fixtures//article.html', 'localhost:8788/fixtures/article.html'],
    ['https://example.com:443/x', 'example.com/x'],
    ['https://example.com', 'example.com/'],
    // Hebrew path stays percent-encoded consistently
    ['https://example.co.il/כתבה', 'example.co.il/%D7%9B%D7%AA%D7%91%D7%94'],
  ];
  it.each(same)('%s → %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it('resolves relative URLs against a base', () => {
    expect(normalizeUrl('/news/article/x?utm_source=a', 'https://www.ynet.co.il/home/0,7340,L-8,00.html')).toBe(
      'ynet.co.il/news/article/x',
    );
  });

  it('rejects non-http URLs', () => {
    for (const u of ['javascript:alert(1)', 'mailto:a@b.c', 'chrome://extensions', 'ftp://x.com/a', 'not a url']) {
      expect(normalizeUrl(u)).toBeNull();
    }
  });

  it('leaves look-alike URLs that are not wrappers alone', () => {
    expect(normalizeUrl('https://www.youtube.com/watch?v=abc&q=https://x.com')).toBe('youtube.com/watch?q=https%3A%2F%2Fx.com&v=abc');
    expect(normalizeUrl('https://www.linkedin.com/in/someone?url=https://x.com')).toBe('linkedin.com/in/someone?url=https%3A%2F%2Fx.com');
    expect(normalizeUrl('https://l.facebook.com/l.php')).toBe('l.facebook.com/l.php');
    expect(normalizeUrl('https://href.li/')).toBe('href.li/');
    expect(normalizeUrl('https://evil-vk.com/away.php?to=https://x.com/a')).not.toBe('x.com/a');
  });

  it('does not unwrap to a non-http destination', () => {
    expect(normalizeUrl('https://l.facebook.com/l.php?u=javascript%3Aalert(1)')).toBeNull();
  });

  it('does not strip a bare two-label domain like m.co', () => {
    expect(normalizeUrl('https://m.co/x')).toBe('m.co/x');
  });

  it('keeps different articles different', () => {
    expect(normalizeUrl('https://example.com/a?id=1')).not.toBe(normalizeUrl('https://example.com/a?id=2'));
    expect(normalizeUrl('https://www.globes.co.il/news/article.aspx?did=1')).not.toBe(
      normalizeUrl('https://www.globes.co.il/news/article.aspx?did=2'),
    );
  });
});

describe('expandShortLink', () => {
  const article = 'https://www.mako.co.il/news/Article-1.htm';

  it('uses the address in the tooltip of a shortened link', () => {
    expect(expandShortLink('https://t.co/nJ8BPpomsW', article)).toBe(article);
    expect(expandShortLink('https://www.bit.ly/abc', ` ${article} `)).toBe(article);
    expect(expandShortLink('https://l.facebook.com/l.php?u=https%3A%2F%2Fbit.ly%2Fabc', article)).toBe(article);
  });

  it('ignores tooltips that are not a full address', () => {
    for (const tip of [null, '', 'Read more', 'mako.co.il/news', 'https://www.mako.co.il/ne…', 'https://www.mako.co.il/ne...', `See ${article}`, 'javascript:alert(1)']) {
      expect(expandShortLink('https://t.co/abc', tip)).toBe('https://t.co/abc');
    }
  });

  it('ignores the tooltip of a link that is not shortened', () => {
    expect(expandShortLink('https://example.com/a', article)).toBe('https://example.com/a');
    expect(expandShortLink('https://not-t.co/a', article)).toBe('https://not-t.co/a');
  });
});

describe('helpers', () => {
  it('finds site rules for subdomains', () => {
    expect(siteRuleFor('news.walla.co.il')?.dropAllQuery).toBe(true);
    expect(siteRuleFor('ynet.co.il.localhost')?.dropAllQuery).toBe(true);
    expect(siteRuleFor('example.com')).toBeUndefined();
  });

  it('hashes to 64 hex chars, stable', async () => {
    const h = await hashNormalized('ynet.co.il/news/article/abc123');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashNormalized('ynet.co.il/news/article/abc123')).toBe(h);
    expect(bucketOf(h)).toBe(h.slice(0, 3));
  });

  it('sameSite', () => {
    expect(sameSite('www.ynet.co.il', 'ynet.co.il')).toBe(true);
    expect(sameSite('news.walla.co.il', 'walla.co.il')).toBe(true);
    expect(sameSite('ynet.co.il', 'mako.co.il')).toBe(false);
  });
});

describe('countryForHost', () => {
  it.each([
    ['ynet.co.il', 'IL'],
    ['www.mako.co.il', 'IL'],
    ['news.walla.co.il', 'IL'],
    ['timesofisrael.com', 'IL'],
    ['some-small-site.co.il', 'IL'],
    ['bbc.co.uk', 'GB'],
    ['cnn.com', 'US'],
    ['example.com', 'XX'],
    ['ynet.co.il.localhost:8788', 'IL'],
  ])('%s → %s', (host, c) => expect(countryForHost(host)).toBe(c));
});
