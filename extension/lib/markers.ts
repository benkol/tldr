/**
 * Floating markers: each badge lives in one fixed layer on <html>, outside the page's layout,
 * so it takes no space in the headline and no overflow:hidden container can clip it.
 * It is positioned right after the last character of the headline's last line, and hidden
 * when that spot isn't actually visible (scrolled out of a carousel, under a sticky header, …).
 */

const MARGIN = 2;
/** Marker size relative to the headline's font size, within these bounds (px). */
const SCALE = 0.8;
const MIN_SIZE = 14;
const MAX_SIZE = 28;

interface Marker {
  host: HTMLElement;
  anchor: HTMLAnchorElement;
  textEl: Element;
  onGone: () => void;
  near: boolean;
}

function important(el: HTMLElement, styles: Record<string, string>) {
  for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v, 'important');
}

/** The vertical span that `root`'s clipping ancestors (overflow, line-clamp) leave visible. */
function visibleSpan(root: Element): { top: number; bottom: number } {
  let top = -Infinity;
  let bottom = Infinity;
  for (let e: Element | null = root; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    if (getComputedStyle(e).overflowY === 'visible') continue;
    const r = e.getBoundingClientRect();
    if (!r.width && !r.height) continue; // inline or display: contents, doesn't clip
    top = Math.max(top, r.top);
    bottom = Math.min(bottom, r.bottom);
  }
  return { top, bottom };
}

/**
 * Box of the last visible line of `root`'s text: union of the rects on the lowest line.
 * Lines cut off by a line-clamp still have rects, below the box that hides them, so those are skipped.
 */
function lastLine(root: Element): DOMRect | null {
  const span = visibleSpan(root);
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let rects: DOMRect[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    const shown = [...range.getClientRects()].filter((r) => {
      const middle = r.top + r.height / 2;
      return r.width > 0 && r.height > 0 && middle > span.top && middle < span.bottom;
    });
    if (shown.length) rects = shown;
  }
  if (!rects.length) return null;
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const line = rects.filter((r) => r.bottom > bottom - 2);
  const left = Math.min(...line.map((r) => r.left));
  const right = Math.max(...line.map((r) => r.right));
  const top = Math.min(...line.map((r) => r.top));
  return new DOMRect(left, top, right - left, bottom - top);
}

export class MarkerLayer {
  private layer: HTMLElement | null = null;
  private markers = new Map<HTMLElement, Marker>();
  private byAnchor = new Map<Element, Marker>();
  private frame = 0;
  private interval: number | undefined;
  private io: IntersectionObserver;
  private ro: ResizeObserver;

  constructor(private hostAttr: string) {
    this.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const m = this.byAnchor.get(e.target);
          if (m) m.near = e.isIntersecting;
        }
        this.schedule();
      },
      { rootMargin: '200px' },
    );
    this.ro = new ResizeObserver(() => this.schedule());
    const schedule = () => this.schedule();
    // Capture catches scrolling inside any container, not just the window.
    addEventListener('scroll', schedule, { capture: true, passive: true });
    addEventListener('resize', schedule, { passive: true });
    addEventListener('transitionend', schedule, true);
    addEventListener('animationend', schedule, true);
    // Our own style writes would otherwise retrigger this forever.
    new MutationObserver((records) => {
      if (records.some((r) => !this.layer?.contains(r.target) && !(r.target as Element).closest?.(`[${hostAttr}]`))) schedule();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
  }

  add(anchor: HTMLAnchorElement, textEl: Element, host: HTMLElement, onGone: () => void) {
    const layer = this.ensureLayer();
    // Lets tests (and page debugging) find a marker by the nearest id around its link.
    const owner = anchor.closest('[id]')?.id;
    if (owner) host.setAttribute(`${this.hostAttr}-for`, owner);
    important(host, { position: 'absolute', top: '0', left: '0', 'pointer-events': 'auto', visibility: 'hidden', margin: '0' });
    layer.append(host);
    const m: Marker = { host, anchor, textEl, onGone, near: false };
    this.markers.set(host, m);
    this.byAnchor.set(anchor, m);
    this.io.observe(anchor);
    this.ro.observe(anchor);
    this.startInterval();
    this.schedule();
  }

  remove(host: HTMLElement) {
    const m = this.markers.get(host);
    host.remove();
    if (!m) return;
    this.markers.delete(host);
    this.byAnchor.delete(m.anchor);
    this.io.unobserve(m.anchor);
    this.ro.unobserve(m.anchor);
    if (!this.markers.size) clearInterval(this.interval), (this.interval = undefined);
  }

  private ensureLayer(): HTMLElement {
    if (this.layer?.isConnected) return this.layer;
    const layer = document.createElement('div');
    layer.setAttribute(this.hostAttr, 'layer');
    important(layer, {
      position: 'fixed', top: '0', left: '0', width: '0', height: '0', overflow: 'visible',
      'z-index': '2147483646', 'pointer-events': 'none', margin: '0', padding: '0', border: '0',
      transform: 'none', contain: 'none', display: 'block',
    });
    document.documentElement.append(layer);
    // A page that rewrites <html> (some SPAs) may drop it: re-attach existing markers.
    if (this.layer) layer.append(...this.layer.children);
    this.layer = layer;
    return layer;
  }

  /** Animations and carousels move things without events; a slow poll catches those. */
  private startInterval() {
    if (this.interval) return;
    this.interval = window.setInterval(() => !document.hidden && this.schedule(), 700);
  }

  private schedule() {
    if (this.frame || !this.markers.size) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  private update() {
    if (!this.layer?.isConnected) this.ensureLayer();
    const vw = document.documentElement.clientWidth;
    const vh = innerHeight;
    for (const m of [...this.markers.values()]) {
      if (!m.anchor.isConnected) {
        this.remove(m.host);
        m.onGone();
        continue;
      }
      const pos = m.near ? this.place(m, vw, vh) : null;
      if (!pos) {
        m.host.style.setProperty('visibility', 'hidden', 'important');
        continue;
      }
      m.host.style.setProperty('transform', `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px)`, 'important');
      m.host.style.setProperty('visibility', 'visible', 'important');
    }
  }

  private place(m: Marker, vw: number, vh: number): { x: number; y: number } | null {
    const line = lastLine(m.textEl);
    if (!line || line.bottom < 0 || line.top > vh || line.right < 0 || line.left > vw) return null;
    const style = getComputedStyle(m.textEl);
    const rtl = style.direction === 'rtl';

    // Is the end of the text really on screen? Covers overflow clipping, sticky headers and modals.
    const probeX = rtl ? line.left + 2 : line.right - 2;
    const probeY = line.top + line.height / 2;
    if (probeX < 0 || probeX >= vw || probeY < 0 || probeY >= vh) return null;
    const hit = document.elementFromPoint(probeX, probeY);
    if (!hit || !this.ours(hit, m.anchor)) return null;

    // Follow the headline's text size, so it reads as part of the line.
    const size = Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, (parseFloat(style.fontSize) || 16) * SCALE)));
    const px = `${size}px`;
    if (m.host.style.width !== px) {
      m.host.style.setProperty('width', px, 'important');
      m.host.style.setProperty('height', px, 'important');
    }
    const w = size;
    const h = size;
    const gap = Math.max(4, Math.round(size * 0.25));
    let x = rtl ? line.left - gap - w : line.right + gap;
    x = Math.max(MARGIN, Math.min(x, vw - w - MARGIN));
    const y = line.top + (line.height - h) / 2;
    return { x, y };
  }

  /** The probe hit our headline (or a link to the same article laid over it, as card layouts do). */
  private ours(hit: Element, anchor: HTMLAnchorElement): boolean {
    if (anchor.contains(hit)) return true;
    if (hit.closest(`[${this.hostAttr}]`)) return true;
    const link = hit.closest('a');
    return Boolean(link && link.href === anchor.href);
  }
}
