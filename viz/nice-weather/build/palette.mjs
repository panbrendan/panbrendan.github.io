// Derive the chart colors in OKLCH and print them as hex, so the palette is computed,
// not eyeballed. Run the dataviz validator on the output (see CHECKS.md).
//
//   node palette.mjs
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function oklchToHex(L, C, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  let rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  rgb = rgb.map((v) => Math.min(1, Math.max(0, toGam(v))));
  return "#" + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}

function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

// Score ramp: one hue (verdigris teal), four ordered steps. Light mode runs light->dark,
// dark mode flips the anchor so "more" is always further from the surface.
const HUE = 182;
// Grounds since the 2026-12-19 restyle: page #ffffff / #0c1517, map land #e9ece9 / #1b2c2f.
const ramp = {
  light: [[0.70, 0.085], [0.60, 0.095], [0.50, 0.090], [0.40, 0.075]],
  dark: [[0.53, 0.080], [0.63, 0.095], [0.73, 0.100], [0.83, 0.090]],
};
for (const mode of ["light", "dark"]) {
  console.log(`score ramp ${mode}:`, ramp[mode].map(([L, C]) => oklchToHex(L, C, HUE)).join(","));
}
// Two single-series chart colors for the city panel: temperature (terracotta) and rain
// (blue). Rain sits apart in lightness from the site accent (#0b6e86 / #52c0d2), so a rain
// bar never reads as a link color: normal-vision ΔE 17.5 light, 20.8 dark.
const series = {
  light: [[0.56, 0.14, 40], [0.66, 0.13, 250]],
  dark: [[0.68, 0.13, 42], [0.56, 0.13, 250]],
};
for (const mode of ["light", "dark"]) {
  console.log(`series ${mode}:`, series[mode].map(([L, C, h]) => oklchToHex(L, C, h)).join(","));
}
console.log("site accent light", hexToOklch("#0b6e86").map((v) => v.toFixed(3)).join(" "));
console.log("site accent dark", hexToOklch("#52c0d2").map((v) => v.toFixed(3)).join(" "));
