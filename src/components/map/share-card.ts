// The map as a picture to send: the trip's name, dates and places over the
// map exactly as it is on screen (the chart or the globe, turned and zoomed
// as the traveler left it), in the theme it is shown in, the way up the phone
// is held. Drawn on a canvas from the page's own colours and fonts.

export interface CardText {
  title: string;
  dates: string;
  places: string;
  /** "18,312 km · 7 legs". */
  stats: string;
}

const PORTRAIT = { width: 1080, height: 1350 };
const LANDSCAPE = { width: 1600, height: 1000 };
const PAD = 72;

// The mark, on its 108-unit grid (docs/icon.svg).
const MARK = {
  sun: 'M40,68 A14,14 0 0 1 68,68 Z',
  horizon: 'M25.6,67 L82.4,67 A1.6,1.6 0 0 1 82.4,70.2 L25.6,70.2 A1.6,1.6 0 0 1 25.6,67 Z',
  route:
    'M28,68 A26,26 0 0 1 28.79,61.64 M30.4,57.09 A26,26 0 0 1 33.79,51.65 M37.15,48.2 A26,26 0 0 1 42.51,44.68 M80,68 A26,26 0 0 0 79.21,61.64 M77.6,57.09 A26,26 0 0 0 74.21,51.65 M70.85,48.2 A26,26 0 0 0 65.49,44.68',
  diamond: 'M54,35 L60.44,42 L54,49 L47.56,42 Z'
};

function tokens() {
  const css = getComputedStyle(document.documentElement);
  // The page always carries the theme's tokens; a fallback is only for the fonts.
  const v = (name: string, fallback = '') => css.getPropertyValue(name).trim() || fallback;
  return {
    top: v('--bg-grad-top'),
    bottom: v('--bg-grad-bot'),
    heading: v('--text-heading'),
    dim: v('--text-dim'),
    amber: v('--accent-amber'),
    water: v('--map-water'),
    serif: v('--font-serif', 'Georgia, serif'),
    mono: v('--font-mono', 'monospace')
  };
}

/** [color] (#rgb or #rrggbb) at [alpha]; anything else as it is. */
function alpha(color: string, a: number): string {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** [text] cut to fit [width], with an ellipsis when it had to be. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  let at = x;
  for (const ch of text) {
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + spacing;
  }
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The card, drawn from [map] (the map's own canvas, as on screen). */
export function drawShareCard(map: HTMLCanvasElement, text: CardText, portrait: boolean): HTMLCanvasElement {
  const size = portrait ? PORTRAIT : LANDSCAPE;
  const card = document.createElement('canvas');
  card.width = size.width;
  card.height = size.height;
  const ctx = card.getContext('2d')!;
  const t = tokens();

  // The page's background, warmed behind the title as the page is behind its glows.
  const bg = ctx.createLinearGradient(0, 0, 0, size.height);
  bg.addColorStop(0, t.top);
  bg.addColorStop(1, t.bottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size.width, size.height);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size.width * 0.9);
  glow.addColorStop(0, alpha(t.amber, 0.22));
  glow.addColorStop(1, alpha(t.amber, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size.width, size.height);

  // The mark and the wordmark.
  const markSize = 64;
  ctx.save();
  ctx.translate(PAD - 10, PAD - 18);
  ctx.scale(markSize / 72, markSize / 72);
  ctx.translate(-18, -18);
  ctx.fillStyle = t.amber;
  ctx.fill(new Path2D(MARK.sun));
  ctx.fillStyle = t.heading;
  ctx.fill(new Path2D(MARK.horizon));
  ctx.fill(new Path2D(MARK.diamond));
  ctx.strokeStyle = t.heading;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke(new Path2D(MARK.route));
  ctx.restore();
  ctx.fillStyle = t.amber;
  ctx.font = `500 24px ${t.mono}`;
  ctx.textBaseline = 'middle';
  spaced(ctx, 'WAYMARK', PAD + markSize + 8, PAD + 14, 6);

  // The trip.
  const width = size.width - 2 * PAD;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = t.heading;
  ctx.font = `400 ${portrait ? 76 : 68}px ${t.serif}`;
  const titleY = PAD + 150;
  ctx.fillText(fit(ctx, text.title, width), PAD, titleY);
  ctx.fillStyle = t.dim;
  ctx.font = `400 28px ${t.mono}`;
  ctx.fillText(fit(ctx, text.dates, width), PAD, titleY + 56);
  let mapTop = titleY + 90;
  if (text.places) {
    ctx.fillStyle = t.heading;
    ctx.font = `italic 400 34px ${t.serif}`;
    ctx.fillText(fit(ctx, text.places, width), PAD, titleY + 108);
    mapTop = titleY + 150;
  }

  // The map, as on screen, cut to fill its frame from the middle.
  const footer = 110;
  const frame = { x: PAD, y: mapTop, w: width, h: size.height - mapTop - footer };
  ctx.save();
  roundedRect(ctx, frame.x, frame.y, frame.w, frame.h, 28);
  ctx.fillStyle = t.water;
  ctx.fill();
  ctx.clip();
  const scale = Math.max(frame.w / map.width, frame.h / map.height);
  const w = map.width * scale;
  const h = map.height * scale;
  ctx.drawImage(map, frame.x + (frame.w - w) / 2, frame.y + (frame.h - h) / 2, w, h);
  ctx.restore();
  ctx.strokeStyle = alpha(t.heading, 0.14);
  ctx.lineWidth = 2;
  roundedRect(ctx, frame.x, frame.y, frame.w, frame.h, 28);
  ctx.stroke();

  // What it adds up to.
  ctx.fillStyle = t.heading;
  ctx.font = `400 30px ${t.mono}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(fit(ctx, text.stats, width), PAD, size.height - footer / 2);
  return card;
}

/** The card as base64 PNG, for the share sheet. */
export function cardData(card: HTMLCanvasElement): string {
  return card.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}
