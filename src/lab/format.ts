// 화면에 숫자를 낼 때는 이 함수만 쓴다. 값이 없거나 이상하면 대시를 낸다
export const pct = (p: number) => (Number.isFinite(p) ? `${Math.round(p * 100)}%` : '—');
export const ms = (v: number) => (Number.isFinite(v) ? `${Math.round(v).toLocaleString('ko-KR')}ms` : '—');
export const sec = (v: number) => (Number.isFinite(v) ? `${(v / 1000).toFixed(1)}초` : '—');
