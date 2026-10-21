import { describe, expect, it } from 'vitest';
import { decide, rank, type Label } from './rank';
import cats from './categories.json';

const L = (id: string, group: Label['group'], vec: number[]): Label => ({ id, group, vec });
const labels = [
  L('forsythia', 'flower', [1, 0, 0]),
  L('ginkgo', 'tree', [0, 1, 0]),
  L('person', 'reject', [0, 0, 1]),
  L('o_animal', 'other', [0.6, 0, 0.8]),
];

describe('rank', () => {
  it('확률의 합이 1이고 높은 순으로 정렬된다', () => {
    const r = rank([1, 0, 0], labels);
    expect(r[0]?.id).toBe('forsythia');
    expect(r.reduce((s, x) => s + x.p, 0)).toBeCloseTo(1, 6);
    expect(r.every((x, i) => i === 0 || (r[i - 1]?.p ?? 0) >= x.p)).toBe(true);
  });
});

describe('decide', () => {
  it('사람이 1위면 발견으로 받지 않는다', () => {
    expect(decide(rank([0, 0, 1], labels))).toEqual({ kind: 'person' });
  });
  it('범주 밖이 1위면 힌트와 함께 모름으로 둔다', () => {
    expect(decide([{ id: 'o_animal', group: 'other', p: 0.9 }])).toEqual({ kind: 'unknown', hint: 'o_animal' });
  });
  it('확신이 낮으면 모름으로 둔다', () => {
    expect(decide([{ id: 'forsythia', group: 'flower', p: 0.2 }]).kind).toBe('unknown');
  });
  it('후보에는 사람 · 범주 밖을 넣지 않고 최대 셋만 준다', () => {
    const v = decide([
      { id: 'forsythia', group: 'flower', p: 0.4 },
      { id: 'person', group: 'reject', p: 0.3 },
      { id: 'ginkgo', group: 'tree', p: 0.1 },
      { id: 'o_food', group: 'other', p: 0.1 },
      { id: 'tulip', group: 'flower', p: 0.05 },
      { id: 'rose', group: 'flower', p: 0.05 },
    ]);
    expect(v).toEqual({
      kind: 'guess',
      confident: false,
      candidates: [
        { id: 'forsythia', group: 'flower', p: 0.4 },
        { id: 'ginkgo', group: 'tree', p: 0.1 },
        { id: 'tulip', group: 'flower', p: 0.05 },
      ],
    });
  });
});

describe('categories.json', () => {
  it('발견 범주는 50개이고 이름이 겹치지 않는다', () => {
    const ids = cats.categories.map((c) => c.id);
    expect(ids).toHaveLength(50);
    expect(new Set(ids).size).toBe(50);
  });
  it('모든 범주에 한국어 이름과 영어 설명이 있다', () => {
    for (const c of [...cats.categories, ...cats.reject, ...cats.other]) {
      expect(c.ko.trim()).not.toBe('');
      expect(c.en.trim()).not.toBe('');
    }
  });
});

describe('public/labels', () => {
  it('범주 임베딩 파일이 categories.json과 같은 범주를 같은 순서로 담는다', async () => {
    // 범주를 고치고 npm run labels를 잊으면 브라우저가 옛 범주로 판별하므로 여기서 막는다
    const { readFile } = await import('node:fs/promises');
    const file = JSON.parse(await readFile(new URL('../../public/labels/mobileclip_s0.json', import.meta.url), 'utf8')) as {
      labels: { id: string; group: string; vec: number[] }[];
    };
    const want = [...cats.categories, ...cats.reject, ...cats.other].map((c) => `${c.group}:${c.id}`);
    expect(file.labels.map((l) => `${l.group}:${l.id}`)).toEqual(want);
    expect(new Set(file.labels.map((l) => l.vec.length))).toEqual(new Set([512]));
  });
});
