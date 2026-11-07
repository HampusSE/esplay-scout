export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}
