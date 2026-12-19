// Step 5: the basemap. Natural Earth 1:50m countries (via the world-atlas package),
// simplified and quantized so the map stays small, with Antarctica removed.
//
//   node 05_basemap.mjs <path to node_modules> <output world.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [nm, outPath] = process.argv.slice(2);
const load = (p) => import(join(nm, p));
const { feature, quantize } = await load("topojson-client/src/index.js");
const { topology } = await load("topojson-server/src/index.js");
const simplify = await load("topojson-simplify/src/index.js");

const src = JSON.parse(readFileSync(join(nm, "world-atlas/countries-50m.json"), "utf8"));
const fc = feature(src, src.objects.countries);
// Drop Antarctica (no cities) and keep only the geometry: the page needs no names.
const features = fc.features
  .filter((f) => f.id !== "010")
  .map((f) => ({ type: "Feature", id: f.id, properties: {}, geometry: f.geometry }));

let topo = topology({ countries: { type: "FeatureCollection", features } }, 1e5);
topo = simplify.presimplify(topo, simplify.sphericalTriangleArea);
// Keep enough detail for a 4x zoom; small islands keep at least their outline.
const minWeight = simplify.quantile(topo, Number(process.env.KEEP || 0.8));
topo = simplify.simplify(topo, minWeight);
topo = simplify.filter(topo, simplify.filterWeight(topo, minWeight * 2, simplify.sphericalRingArea));
topo = quantize(topo, 2e4);
for (const g of topo.objects.countries.geometries) delete g.properties;
const json = JSON.stringify(topo);
writeFileSync(outPath, json);
console.log("world.json", (json.length / 1024).toFixed(0), "KB");
