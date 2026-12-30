import { useMemo } from 'react';
import encodeQR from 'qr';

/** Always dark on white with a clear edge, because that is what cameras read best. */
export function QrCode({ text, label, className }) {
  const { size, path } = useMemo(() => {
    const cells = encodeQR(text, 'raw', { ecc: 'medium', border: 3 });
    // One run of dark squares is one piece, so no hairlines show between them
    const path = cells.map((row, y) => row.reduce((made, dark, x) => {
      if (!dark || row[x - 1]) return made;
      const end = row.indexOf(false, x);
      return `${made}M${x} ${y}h${(end < 0 ? row.length : end) - x}v1H${x}z`;
    }, '')).join('');
    return { size: cells.length, path };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
      <path d={path} fill="#111" />
    </svg>
  );
}
