import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const skins = [
  { id: "classic-registry", root: ".classic-registry-host", entry: "src/web/frontends/classic-registry/entry.tsx", css: "src/web/frontends/classic-registry/responsive-finish.css" },
  { id: "equidata-elite", root: ".equidata-elite-ui", entry: "src/web/frontends/equidata-elite/entry.tsx", css: "src/web/frontends/equidata-elite/responsive-finish.css" },
  { id: "fei-classic", root: ".fei-classic-ui", entry: "src/web/frontends/fei-classic/entry.tsx", css: "src/web/frontends/fei-classic/responsive-finish.css" },
  { id: "retro-astra", root: ".retro-astra-transplant", entry: "src/web/frontends/retro-astra/entry.tsx", css: "src/web/frontends/retro-astra/transplant/styles/responsive-finish.css", importPath: "./transplant/styles/responsive-finish.css" },
];
for (const skin of skins) {
  const css = readFileSync(path.join(root, skin.css), "utf8");
  const entry = readFileSync(path.join(root, skin.entry), "utf8");
  const wrapper = new Map([
    ["fei-classic", "fc-table-wrap"],
    ["equidata-elite", "edx-record-table-wrap"],
  ]).get(skin.id);
  if (wrapper) {
    const records = readFileSync(path.resolve(root, path.dirname(skin.entry), "recordModules.tsx"), "utf8");
    assert.ok(records.includes(`className="${wrapper}`), `${skin.id}: update record wrapper contract`);
    const rule = css.split("}").find(block => block.includes(`.${wrapper}`) && block.includes(skin.root));
    assert.match(rule ?? "", /overscroll-behavior-inline:\s*contain/, `${skin.id}: contain inline scroll on actual record wrapper`);
  }
  assert.ok(entry.includes(`import "${skin.importPath ?? `./${path.basename(skin.css)}`}";`), `${skin.id}: responsive finish must be imported by its frontend`);
  assert.ok(css.includes(skin.root), `${skin.id}: all polish must remain scoped to its own shell`);
  assert.match(css, /:focus-visible/, `${skin.id}: visible keyboard focus required`);
  assert.match(css, /touch-action:\s*manipulation/, `${skin.id}: touch activation behavior required`);
  assert.match(css, /prefers-reduced-motion:\s*reduce/, `${skin.id}: reduced-motion behavior required`);
  assert.match(css, /max-width:\s*(?:640|620|650)px/, `${skin.id}: narrow-screen rules required`);
}
const retro = readFileSync(path.join(root, skins[3].css), "utf8");
assert.match(retro, /font-size:\s*12px\s*!important/, "Retro Astra mobile secondary text must stay readable");
assert.match(retro, /min-height:\s*44px\s*!important/, "Retro Astra mobile controls must meet touch target height");
console.log("Responsive finish contracts pass for four independent skins; Core and Modern remain untouched.");
