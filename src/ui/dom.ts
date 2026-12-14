// Tiny typed DOM helpers. Text is always set as text nodes, never HTML.
export type Child = Node | string | number | boolean | null | undefined | Child[];

type Props = Record<string, any> | null | undefined;

function apply(el: HTMLElement | SVGElement, props: Props, kids: Child[]): void {
  let value: string | undefined;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.setAttribute("class", String(v));
    else if (k === "style") el.style.cssText = String(v);
    else if (k === "value") value = String(v);
    else if (k === "checked") (el as unknown as HTMLInputElement).checked = true;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  const append = (c: Child): void => {
    if (c == null || c === false || c === true) return;
    if (Array.isArray(c)) { c.forEach(append); return; }
    el.append(c instanceof Node ? c : String(c));
  };
  kids.forEach(append);
  if (value !== undefined && "value" in el) (el as unknown as HTMLInputElement).value = value;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  apply(el, props, kids);
  return el;
}

export function s<K extends keyof SVGElementTagNameMap>(tag: K, props?: Props, ...kids: Child[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  apply(el, props, kids);
  return el;
}

export const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
