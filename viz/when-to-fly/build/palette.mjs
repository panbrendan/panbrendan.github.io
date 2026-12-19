// Make the page's chart colors from OKLCH and print them as hex.
//   node palette.mjs
// Then validate with the dataviz skill's validate_palette.js (see style.css header).
const toLin = (L, C, H) => {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
};
const gamma = (c) => { c = Math.max(0, Math.min(1, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hex = (L, C, H) => "#" + toLin(L, C, H).map(gamma).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
const inGamut = (L, C, H) => toLin(L, C, H).every((v) => v >= -0.001 && v <= 1.001);
// largest chroma <= C that fits sRGB
const fit = (L, C, H) => { while (C > 0 && !inGamut(L, C, H)) C -= 0.002; return hex(L, C, H); };

// Risk ramp: one warm hue family (sand -> terracotta -> brick), 7 bins.
// Light: low risk is pale and recedes into the card; high risk is dark.
const light = [
  [0.945, 0.042, 66], [0.872, 0.080, 61], [0.800, 0.112, 55], [0.720, 0.137, 48],
  [0.630, 0.148, 42], [0.535, 0.138, 37], [0.430, 0.115, 33],
];
// Dark: the anchor flips. Low risk sits near the dark card; high risk glows.
const dark = [
  [0.345, 0.040, 50], [0.420, 0.068, 46], [0.500, 0.095, 43], [0.585, 0.122, 42],
  [0.670, 0.135, 45], [0.765, 0.118, 54], [0.865, 0.085, 66],
];
console.log("risk light:", light.map((p) => fit(...p)).join(","));
console.log("risk dark: ", dark.map((p) => fit(...p)).join(","));

// Delay causes, stacked bottom to top in this order (adjacent pairs touch).
// late aircraft (teal), airline (ochre), air traffic system (indigo), weather (green), security (plum)
const causesLight = [[0.580, 0.115, 225], [0.655, 0.135, 70], [0.540, 0.130, 275], [0.610, 0.130, 142], [0.560, 0.135, 345]];
const causesDark = [[0.650, 0.110, 222], [0.690, 0.125, 74], [0.640, 0.115, 275], [0.660, 0.130, 142], [0.640, 0.125, 345]];
console.log("causes light:", causesLight.map((p) => fit(...p)).join(","));
console.log("causes dark: ", causesDark.map((p) => fit(...p)).join(","));
