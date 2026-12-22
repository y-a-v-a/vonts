/** Sets the largest font size (within limits) at which an element's text fits its box on one line. */
export function fitText(el: HTMLElement, min: number, max: number): void {
  const room = el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight);
  if (room <= 0) return;
  const probe = document.createRange();
  probe.selectNodeContents(el);
  el.style.fontSize = '100px';
  el.style.whiteSpace = 'nowrap';
  const natural = probe.getBoundingClientRect().width;
  el.style.whiteSpace = '';
  el.style.fontSize = natural > 0 ? `${Math.max(min, Math.min(max, (room / natural) * 97))}px` : '';
}

/** Sets the largest font size (within limits) at which wrapped text still fits the height its box already has. */
export function fillText(el: HTMLElement, min: number, max: number): void {
  const text = document.createRange();
  text.selectNodeContents(el);
  const style = getComputedStyle(el);
  el.style.fontSize = `${min}px`;
  const room = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  let [lo, hi] = [min, max];
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    el.style.fontSize = `${mid}px`;
    if (text.getBoundingClientRect().height <= room) lo = mid;
    else hi = mid;
  }
  el.style.fontSize = `${lo}px`;
}
