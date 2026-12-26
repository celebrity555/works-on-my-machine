// Every suffix is appended to "project". Only the final directory name changes.
export const cases = [
  '中文', ' test', '中文 (副本)', 'é', '🎄',
  '中文 练习 #1 (副本)🎄', '中文 练习 1 (副本)🎄', '#1', '1', '#',
];

export function valid(suffix) {
  return typeof suffix === 'string' && suffix.length > 0 && suffix.length <= 64 &&
    !/[<>:"/\\|?*\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]|[ .]$/u.test(suffix);
}

// Each accepted deletion restarts the scan. A complete pass establishes
// single-code-point minimality among valid suffixes, not global optimality.
export async function reduce(input, matches, limit = 24) {
  let chars = [...input];
  let probes = 0;
  for (let i = 0; i < chars.length && chars.length > 1;) {
    const next = chars.filter((_, j) => j !== i);
    const candidate = next.join('');
    if (!valid(candidate)) { i++; continue; }
    if (probes >= limit) return { suffix: chars.join(''), complete: false, probes };
    probes++;
    if (await matches(candidate)) {
      chars = next;
      i = 0;
    } else i++;
  }
  return { suffix: chars.join(''), complete: true, probes };
}
