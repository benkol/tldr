/** CSS shared by the in-page shadow roots and the popup/options pages. */
export const TOKENS = `
  --tl-bronze: #8a6a42;
  --tl-bronze-dark: #5a4126;
  --tl-bg: #fbf9f5;
  --tl-surface: #ffffff;
  --tl-ink: #1d1a16;
  --tl-muted: #6b6258;
  --tl-line: #e6dfd4;
  --tl-misleading: #b3261e;
  --tl-focus: #2f6fd6;
  --tl-radius: 10px;
  --tl-font: "Heebo", "Assistant", "Segoe UI", system-ui, -apple-system, Arial, sans-serif;
`;

export const TOKENS_DARK = `
  --tl-bronze: #c49a63;
  --tl-bronze-dark: #a37b4a;
  --tl-bg: #1b1916;
  --tl-surface: #24211d;
  --tl-ink: #efe9e0;
  --tl-muted: #a89e91;
  --tl-line: #3a352e;
  --tl-misleading: #e5675c;
  --tl-focus: #7aa7ff;
`;

export const COMMENT_CSS = `
.tl-list { list-style: none; margin: 0; padding: 0; }
.tl-item { padding: 10px 0; border-top: 1px solid var(--tl-line); }
.tl-item:first-child { border-top: 0; }
.tl-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--tl-muted); margin-bottom: 4px; flex-wrap: wrap; }
.tl-chip { display: inline-block; font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px; color: #fff; background: var(--tl-bronze); }
.tl-ai { font-size: 11px; padding: 0 7px; border: 1px solid var(--tl-line); border-radius: 999px; }
.tl-body { font-size: 14px; line-height: 1.5; color: var(--tl-ink); margin: 0 0 6px; white-space: pre-wrap; overflow-wrap: anywhere; }
.tl-actions { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.tl-btn { font: inherit; font-size: 12px; display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px;
  border: 1px solid var(--tl-line); border-radius: 999px; background: var(--tl-surface); color: var(--tl-ink); cursor: pointer; }
.tl-btn:hover { border-color: var(--tl-bronze); }
.tl-btn:focus-visible { outline: 2px solid var(--tl-focus); outline-offset: 1px; }
.tl-btn[aria-pressed="true"] { background: var(--tl-bronze); border-color: var(--tl-bronze); color: #fff; }
.tl-btn[disabled] { opacity: .5; cursor: default; }
.tl-link { font: inherit; font-size: 12px; background: none; border: 0; padding: 0; color: var(--tl-muted); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.tl-link:hover { color: var(--tl-ink); }
.tl-spacer { flex: 1; }
.tl-note { font-size: 12px; color: var(--tl-muted); margin: 6px 0 0; }
.tl-select { font: inherit; font-size: 12px; padding: 2px 4px; border: 1px solid var(--tl-line); border-radius: 6px; background: var(--tl-surface); color: var(--tl-ink); }
`;

/** Icon gradients of the note types that have their own; every other type keeps the brand's bronze. */
const BRONZE = ['#a5814f', '#4f3820'] as const;
const TYPE_GRADIENTS: Record<string, readonly [string, string]> = { misleading: ['#d93a2f', '#86160f'] };

/** The semicolon mark from the logo, as inline SVG: white on bronze, or on the colour of a note type. */
export function logoSvg(size = 16, type?: string): string {
  const [from, to] = (type && TYPE_GRADIENTS[type]) || BRONZE;
  return `<svg width="${size}" height="${size}" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
<defs><linearGradient id="tlg" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="128" height="128" rx="18" fill="url(#tlg)"/>
<path d="M65 40.06Q64.6 40.06 63.96 39.74Q62.36 38.78 59.6 36.15Q56.85 33.51 55.41 31.75Q54.61 30.79 54.61 29.99Q54.61 29.19 55.09 28.87Q57.09 26.79 59.04 24.52Q61 22.24 62.12 20.64Q62.6 20 63.32 20Q63.96 20 64.68 20.56Q65.56 21.12 67.24 22.76Q68.92 24.4 70.59 25.95Q72.27 27.51 72.99 27.99Q74.11 28.79 74.11 29.67Q74.11 30.07 73.39 31.43Q72.99 32.23 71.55 33.99Q70.11 35.75 68.56 37.42Q67 39.1 65.96 39.74Q65.32 40.06 65 40.06ZM55.41 108Q54.93 108 54.41 107.8Q53.89 107.6 53.89 107.04Q53.89 106.32 54.85 102.76Q55.81 99.21 57.13 94.45Q58.45 89.7 59.4 85.3Q60.36 80.9 60.36 78.59Q60.36 75.07 59.64 72.39Q58.92 69.71 58.37 68.2Q58.29 67.88 58.21 67.64Q58.13 67.4 58.13 67.08Q58.13 66.44 58.52 65.8Q59.64 64.12 62.12 61Q64.6 57.89 66.52 55.65Q67.16 55.09 67.8 55.09Q68.6 55.09 68.92 55.81Q69.95 57.49 71.75 61.68Q73.55 65.88 73.55 70.35Q73.55 74.11 72.63 77.31Q71.71 80.5 70.83 82.58Q70.43 83.62 68.92 86.5Q67.4 89.38 65.36 93.01Q63.32 96.65 61.24 100.09Q59.16 103.52 57.57 105.76Q55.97 108 55.41 108Z" fill="#fff"/>
</svg>`;
}
