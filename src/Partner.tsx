type Props = { size?: number; look?: 'left' | 'right' };

// 파트너 번이. 눈동자 방향으로 '두리번거리는' 모습을 표현한다
export function Partner({ size = 120, look = 'right' }: Props) {
  const dx = look === 'right' ? 3 : -3;
  return (
    <svg className="partner" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="파트너 번이">
      <ellipse cx="32" cy="38" rx="20" ry="17" fill="var(--partner)" />
      <path d="M22 23 Q26 10 31 22 M33 22 Q39 9 42 23" stroke="var(--partner)" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="26" cy="36" r="6" fill="#fff" />
      <circle cx="40" cy="36" r="6" fill="#fff" />
      <circle cx={26 + dx} cy="35" r="3" fill="var(--ink-on-partner)" />
      <circle cx={40 + dx} cy="35" r="3" fill="var(--ink-on-partner)" />
      <path d="M30 45 Q33 47 36 45" stroke="var(--ink-on-partner)" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
