const LIGHT = '#FFFFFF';
const DARK = '#0D2459';

function luminance(hex: string): number {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** لون النص (أبيض أو كحلي) الأعلى تباينًا فوق خلفية معينة */
export function onColor(background: string): typeof LIGHT | typeof DARK {
  const bg = luminance(background);
  return contrast(bg, luminance(LIGHT)) >= contrast(bg, luminance(DARK)) ? LIGHT : DARK;
}
