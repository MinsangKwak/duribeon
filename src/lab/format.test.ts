import { describe, expect, it } from 'vitest';
import { ms, pct, sec } from './format';

describe('표시 함수', () => {
  it('정상 값을 읽기 쉬운 글로 바꾼다', () => {
    expect(pct(0.684)).toBe('68%');
    expect(ms(1234.4)).toBe('1,234ms');
    expect(sec(2500)).toBe('2.5초');
  });
  it('NaN · Infinity는 대시로 낸다', () => {
    for (const f of [pct, ms, sec]) {
      expect(f(Number.NaN)).toBe('—');
      expect(f(Number.POSITIVE_INFINITY)).toBe('—');
    }
  });
});
