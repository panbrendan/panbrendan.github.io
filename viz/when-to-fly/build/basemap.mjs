// Step 3: the basemap. us-atlas states (U.S. Census Bureau cartographic
// boundaries, 1:10m), simplified and quantized so the map stays small. Keeps the
// 50 states, DC, Puerto Rico and the U.S. Virgin Islands (the page draws the
// last two in an inset); drops the Pacific territories, which have no shapes on
// the map (their few routes are listed under it).
//
//   node basemap.mjs <path to node_modules> <output us-states.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [nm, outPath] = process.argv.slice(2);
const load = (p) => import(join(nm, p));
const { feature, quantize } = await load("topojson-client/src/index.js");
const { topology } = await load("topojson-server/src/index.js");
const simplify = await load("topojson-simplify/src/index.js");

const src = JSON.parse(readFileSync(join(nm, "us-atlas/states-10m.json"), "utf8"));
const fc = feature(src, src.objects.states);
const drop = new Set(["60", "66", "69"]); // American Samoa, Guam, N. Mariana Islands
const features = fc.features
  .filter((f) => !drop.has(f.id))
  .map((f) => ({ type: "Feature", id: f.id, properties: {}, geometry: f.geometry }));

let topo = topology({ states: { type: "FeatureCollection", features } }, 1e5);
topo = simplify.presimplify(topo, simplify.sphericalTriangleArea);
const minWeight = simplify.quantile(topo, Number(process.env.KEEP || 0.12));
topo = simplify.simplify(topo, minWeight);
topo = quantize(topo, 1e4);
const json = JSON.stringify(topo);
writeFileSync(outPath, json);
console.log("us-states.json", (json.length / 1024).toFixed(0), "KB");
