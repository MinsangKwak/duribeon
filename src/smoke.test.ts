import { describe, expect, it } from 'vitest';
import pkg from '../package.json';

describe('프로젝트 기본값', () => {
  it('패키지 이름이 duribeon이다', () => {
    expect(pkg.name).toBe('duribeon');
  });
});
