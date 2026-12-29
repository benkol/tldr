import { expect, it } from 'vitest';
import { mainSite } from '../src';

it.each([
  ['fashionforward.mako.co.il', 'mako.co.il'],
  ['pplus.ynet.co.il', 'ynet.co.il'],
  ['ynet.co.il', 'ynet.co.il'],
  ['kan.org.il', 'kan.org.il'],
  ['a.b.cnn.com', 'cnn.com'],
  ['i24news.tv', 'i24news.tv'],
  ['news.bbc.co.uk', 'bbc.co.uk'],
  ['someone.substack.com', 'someone.substack.com'],
  ['ynet.co.il.localhost', 'ynet.co.il.localhost'],
  ['192.168.1.10', '192.168.1.10'],
])('%s → %s', (host, site) => expect(mainSite(host)).toBe(site));
