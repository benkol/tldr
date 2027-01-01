/** Tiny hyperscript helper used by the extension UI and the website islands. */
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> & { style?: Partial<CSSStyleDeclaration> | string };

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(node.style, v);
      } else if (k === 'class') {
        node.className = String(v);
      } else if (k in node && typeof v !== 'string') {
        (node as unknown as Record<string, unknown>)[k] = v;
      } else {
        node.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : String(c));
  }
  return node;
}

export function clear(node: Element): void {
  while (node.firstChild) node.firstChild.remove();
}

const ICONS = {
  mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/>',
  key: '<circle cx="7" cy="12.5" r="3.5"/><path d="m9.5 10 6-6m-2 2 2 2m-4 0 1.5 1.5"/>',
  sparkle: '<path d="M8 4.5 9.6 9l4.4 1.5L9.6 12 8 16.5 6.4 12 2 10.5 6.4 9Z"/><path d="M15 2.5v5M12.5 5h5"/>',
  search: '<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/>',
} as const;

/** A small decorative line icon that follows the text colour. */
export function icon(name: keyof typeof ICONS): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}
