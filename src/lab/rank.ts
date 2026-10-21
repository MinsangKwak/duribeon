// 판별 점수 계산과 판정. 브라우저와 Node 평가 스크립트가 같은 파일을 쓴다
// Node가 타입만 지우고 바로 실행하므로 다른 .ts를 불러오지 않는다

export type Group = 'flower' | 'tree' | 'object' | 'reject' | 'other';
export type Label = { id: string; group: Group; vec: number[] };
export type Scored = { id: string; group: Group; p: number };

export type Verdict =
  | { kind: 'person' }
  | { kind: 'unknown'; hint: string | null }
  | { kind: 'guess'; confident: boolean; candidates: Scored[] };

// 첫 평가(2026-10-21)에서 범주 안 정답은 거의 모두 0.3 이상이었다
// 0.5 이상이면 '이거 맞죠?', 그 아래는 '이 중에 뭐예요?'로 말을 바꾼다
export const FLOOR = 0.3;
export const CONFIDENT = 0.5;

// 코사인 유사도에 CLIP 기본 온도(100)를 곱해 소프트맥스로 확률을 낸다
export function rank(imageVec: number[], labels: Label[]): Scored[] {
  const logits = labels.map((l) => 100 * l.vec.reduce((s, x, i) => s + x * (imageVec[i] ?? 0), 0));
  const max = Math.max(...logits);
  const exps = logits.map((x) => Math.exp(x - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return labels
    .map((l, i) => ({ id: l.id, group: l.group, p: (exps[i] ?? 0) / sum }))
    .sort((a, b) => b.p - a.p);
}

const isFind = (s: Scored) => s.group !== 'reject' && s.group !== 'other';

export function decide(ranked: Scored[]): Verdict {
  const top = ranked[0];
  if (!top) return { kind: 'unknown', hint: null };
  if (top.group === 'reject') return { kind: 'person' };
  if (top.group === 'other') return { kind: 'unknown', hint: top.id };
  if (top.p < FLOOR) return { kind: 'unknown', hint: null };
  return { kind: 'guess', confident: top.p >= CONFIDENT, candidates: ranked.filter(isFind).slice(0, 3) };
}
