/** AlphaDroid triangle mark with the green → blue → purple gradient (Xiaomi 13 Ultra / OnePlus 13 palette). */
let n = 0;
const PATH =
  'M25.5508 1.07617C29.3887 -1.13945 34.2959 0.175799 36.5117 4.01367L67.6592 57.9609C69.8747 61.7988 68.5593 66.707 64.7217 68.9229C60.8839 71.1384 55.9766 69.823 53.7607 65.9854L29.5723 24.0908L14.9746 49.375C12.7589 53.2128 7.85155 54.5279 4.01367 52.3125C0.175837 50.0967 -1.13936 45.1895 1.07617 41.3516L22.3633 4.48047C23.0406 3.10165 24.1205 1.90197 25.5508 1.07617ZM28.875 0.709961C28.1907 0.70788 27.5022 0.774053 26.8213 0.916016L37.0762 18.6768C39.0455 22.0873 43.2639 23.3899 46.7764 21.793L45.8291 20.1523C43.223 21.2365 40.1543 20.2461 38.7051 17.7363L28.875 0.709961Z';

export function logoMark(cls = 'logo-mark', label = '') {
  const id = `adg${++n}`;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="${cls}" viewBox="0 0 69 70" ${a11y}><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--glow-a)"/><stop offset="0.55" stop-color="var(--glow-c)"/><stop offset="1" stop-color="var(--glow-b)"/></linearGradient></defs><path fill="url(#${id})" d="${PATH}"/></svg>`;
}
