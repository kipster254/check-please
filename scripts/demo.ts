// Renders the sample workout to out/sample-bill.svg, .png and .json.
// No Hevy account needed:  npm run demo
import { mkdirSync, writeFileSync } from "node:fs";
import { renderBillSvg } from "../src/bill/render.js";
import { svgToPng } from "../src/bill/png.js";
import { sampleBill } from "../src/bill/sample.js";

mkdirSync("out", { recursive: true });
const bill = sampleBill();
const svg = renderBillSvg(bill);
writeFileSync("out/sample-bill.svg", svg);
writeFileSync("out/sample-bill.png", svgToPng(svg));
writeFileSync("out/sample-bill.json", JSON.stringify(bill, null, 2));
console.log("Wrote out/sample-bill.svg, .png and .json");
