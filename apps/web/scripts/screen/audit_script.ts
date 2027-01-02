// 화면 하나를 재는 잣대: 글자 대비 · 글자 크기 · 누르는 영역(44px) · 이름 · alt · 가로 넘침 · h1 하나.
// 잣대를 고치면 audit_selftest.ts 로 일부러 넣은 결함을 여전히 잡는지 본다.
// 브라우저 안에서 도는 글이다. 문제를 글자 배열로 돌려준다.
export const AUDIT = `(() => {
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const parse = (s) => { const m = s.match(/[\\d.]+/g); if (!m) return null; if (s.startsWith('color(srgb')) return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] === undefined ? 1 : +m[3]]; return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)); };
  const inOpenDialog = (el) => { const d = el.closest('dialog'); return d ? d.open : ![...document.querySelectorAll('dialog')].some((x) => x.open); };
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('.sr-only') && !el.closest('[class*="sr-only"]') && inOpenDialog(el) && r.bottom > 0 && r.top < innerHeight; };
  const bgOf = (el) => { let layers = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) break; } } let base = [243, 247, 239]; for (const c of layers.reverse()) base = over(c, base); return base; };
  const issues = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let node; (node = walker.nextNode()); ) {
    const el = node.parentElement; if (!node.textContent.trim() || !el || seen.has(el) || !visible(el)) continue; seen.add(el);
    const s = getComputedStyle(el); const fg = parse(s.color); if (!fg) continue;
    const bg = bgOf(el); const color = over(fg, bg);
    const l1 = lum(color), l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const size = parseFloat(s.fontSize); const large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    const disabled = el.closest('button:disabled');
    if (ratio < (large ? 3 : 4.5) && !disabled) issues.push('대비 ' + ratio.toFixed(2) + ' "' + node.textContent.trim().slice(0, 16) + '"');
    if (size < 12) issues.push('글자 ' + size + 'px "' + node.textContent.trim().slice(0, 16) + '"');
  }
  for (const el of document.querySelectorAll('a, button, textarea, input:not(.sr-only), label:has(input)')) {
    if (!visible(el) || el.closest('iframe')) continue;
    let r = el.getBoundingClientRect();
    const after = getComputedStyle(el, '::after');
    let w = r.width, h = r.height;
    if (after.content !== 'none' && after.position === 'absolute') { w += -2 * parseFloat(after.left || 0); h += -2 * parseFloat(after.top || 0); }
    if (w < 43.5 || h < 43.5) issues.push('누르는 영역 ' + Math.round(w) + 'x' + Math.round(h) + ' "' + (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 14) + '"');
    const name = (el.getAttribute('aria-label') || el.textContent || '').trim() || (el.id && document.querySelector('label[for="' + el.id + '"]')?.textContent) || (el.tagName === 'LABEL' && el.querySelector('input')?.getAttribute('aria-label'));
    if (!name) issues.push('이름 없음 <' + el.tagName.toLowerCase() + '>');
  }
  for (const img of document.querySelectorAll('img')) if (!img.hasAttribute('alt')) issues.push('alt 없음');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) issues.push('가로 넘침 ' + document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth);
  const h1 = [...document.querySelectorAll('h1')].filter((h) => h.checkVisibility()).length; if (h1 !== 1) issues.push('h1 ' + h1 + '개');
  return issues;
})()`;

// 긴 화면용: 화면 아래로 내려가 있는 것까지 본다(위의 AUDIT 는 지금 보이는 부분만 본다 — 대화방처럼 안에서 구르는 화면용).
export const AUDIT_PAGE = AUDIT.replace(" && r.bottom > 0 && r.top < innerHeight", "");
if (AUDIT_PAGE === AUDIT) throw new Error("AUDIT_PAGE: 바꿀 자리를 찾지 못했다");
