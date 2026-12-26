// Visual setup guide shared by Create and saved-project preparation.
// LTR diagram: base strings are anchored at the top, base 1 is on the left,
// and the first working thread crosses over it.
export function SetupDiagram({ baseCount, baseColor, workingColor, fa }: {
  baseCount: number;
  baseColor: string;
  workingColor: string;
  fa: boolean;
}) {
  const shown = Math.min(8, Math.max(4, baseCount));
  const hidden = Math.max(0, baseCount - shown);
  const x0 = 66, gap = 26, yTop = 44, yBottom = 126;
  const baseX = (i: number) => x0 + i * gap;
  const first = baseX(0);
  const lastX = baseX(shown - 1);
  const thread = `M${first - 38} ${yBottom - 26} C${first - 34} ${yBottom - 58}, ${first - 12} ${yBottom - 62}, ${first + 12} ${yBottom - 74} S${first + 28} ${yBottom - 98}, ${first + 8} ${yBottom - 108}`;
  return (
    <svg className="setup-diagram" viewBox="0 0 330 170" role="img"
      aria-label={fa ? 'راهنمای چیدمان: نخ‌های پایه از بالا ثابت شده‌اند و نخ ۱ سمت چپ است؛ نخ گره‌زن از روی نخ ۱ رد می‌شود.' : 'Setup guide: base strings are anchored at the top with base 1 on the left; the working thread crosses over base 1.'}>
      <rect x="22" y="12" width="286" height="26" rx="9" fill="var(--surface-2,#f3ead8)" stroke="var(--line,#d8c8b8)" />
      <rect x="132" y="5" width="66" height="16" rx="5" fill="var(--accent-soft,#ead8c8)" stroke="var(--accent,#9b5332)" />
      <text x="165" y="30" textAnchor="middle" className="setup-diagram-label">{fa ? 'ثابت و صاف' : 'Anchor straight'}</text>
      {Array.from({ length: shown }, (_, i) => {
        const x = baseX(i);
        return (
          <g key={i}>
            <line x1={x} y1={yTop} x2={x} y2={yBottom} stroke={baseColor} strokeWidth={i === 0 ? 5.5 : 4} strokeLinecap="round" />
            <line x1={x} y1={yTop} x2={x} y2={yBottom} stroke="rgba(255,255,255,.38)" strokeWidth="1" />
            <text x={x} y={yBottom + 17} textAnchor="middle" className={'setup-diagram-num' + (i === 0 ? ' first' : '')}>{i + 1}</text>
          </g>
        );
      })}
      {hidden > 0 && <text x={lastX + 29} y={yBottom + 17} textAnchor="middle" className="setup-diagram-more">+{hidden}</text>}
      <path d={thread} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="10" strokeLinecap="round" />
      <path d={thread} fill="none" stroke={workingColor} strokeWidth="6.5" strokeLinecap="round" />
      <path d={thread} fill="none" stroke="rgba(255,255,255,.42)" strokeWidth="1.5" strokeDasharray="4 5" strokeLinecap="round" />
      <path d={`M${first + 8} ${yBottom - 108} l-10 4 M${first + 8} ${yBottom - 108} l1 11`} stroke={workingColor} strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <text x={first + 20} y={yBottom - 111} className="setup-diagram-small">{fa ? 'نخ گره‌زن' : 'working thread'}</text>
      <text x={first} y={yBottom + 33} textAnchor="middle" className="setup-diagram-label">{fa ? 'نخ ۱ (چپ)' : 'Base 1 (left)'}</text>
    </svg>
  );
}
