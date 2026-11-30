import { describe, expect, it } from 'vitest';
import { BloomFilter } from '../src/bloom';
import { hashNormalized } from '../src/url';
import { sortComments } from '../src/sort';
import type { PublicComment } from '../src/types';

describe('BloomFilter', () => {
  it('has no false negatives and a low false-positive rate', async () => {
    const f = BloomFilter.create(2000, 0.01);
    const members: string[] = [];
    for (let i = 0; i < 2000; i++) members.push(await hashNormalized(`example.com/a/${i}`));
    members.forEach((h) => f.add(h));
    expect(members.every((h) => f.has(h))).toBe(true);

    let fp = 0;
    for (let i = 0; i < 5000; i++) if (f.has(await hashNormalized(`other.com/b/${i}`))) fp++;
    expect(fp / 5000).toBeLessThan(0.03);
  });

  it('round-trips through serialization', async () => {
    const f = BloomFilter.create(10);
    const h = await hashNormalized('ynet.co.il/x');
    f.add(h);
    const g = BloomFilter.deserialize(f.serialize());
    expect(g.m).toBe(f.m);
    expect(g.k).toBe(f.k);
    expect(g.n).toBe(1);
    expect(g.has(h)).toBe(true);
  });

  it('rejects garbage', () => {
    expect(() => BloomFilter.deserialize(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe('sortComments', () => {
  const c = (id: string, score: number, createdAt: number): PublicComment => ({
    id, score, createdAt, type: 'clickbait', body: id, up: Math.max(score, 0), down: 0, author: null,
  });

  it('sorts by score desc, then newest first', () => {
    const sorted = sortComments([c('a', 1, 100), c('b', 5, 50), c('c', 1, 200), c('d', -2, 300)]);
    expect(sorted.map((x) => x.id)).toEqual(['b', 'c', 'a', 'd']);
  });
});
