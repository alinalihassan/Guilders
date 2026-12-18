import { readFileSync, writeFileSync } from "node:fs";

import { normalizeName } from "../../src/lib/enrichment/brands";
import { BRAND_KINDS } from "./brand-kinds";
import { ONLINE_BRANDS } from "./online-brands";

/**
 * Makes the list of brands that sorts payments without asking anyone. Run it after changing one
 * of the lists:
 *
 *   bun scripts/categories/build.ts <nsi.min.json from the name-suggestion-index package>
 */

type Item = {
  displayName: string;
  locationSet?: { include?: unknown[] };
  tags: Record<string, string>;
};

/** Where the app's languages are spoken. Brands from elsewhere would mostly get in the way. */
const HOME = new Set(
  "001 150 155 154 039 151 europe at be bg ch cy cz de dk ee es fi fr gb gb-eng gb-sct gb-wls gr hr hu ie is it li lt lu lv mt nl no pl pt ro rs se si sk ua us ca au nz q55 ".split(
    " ",
  ),
);

const file = process.argv[2];
if (!file) throw new Error("Give the path of nsi.min.json");
const nsi = (JSON.parse(readFileSync(file, "utf8")) as { nsi: Record<string, { items: Item[] }> })
  .nsi;

const isHome = (item: Item) =>
  (item.locationSet?.include ?? ["001"]).some(
    (place) => typeof place === "string" && HOME.has(place.replace(/\.geojson$/, "").toLowerCase()),
  );

const brands = new Map<string, string>();
const add = (name: string, category: string) => {
  const key = normalizeName(name);
  if (key.length >= 3 && !brands.has(key)) brands.set(key, category);
};
for (const [category, names] of Object.entries(ONLINE_BRANDS)) {
  for (const name of names.split(",")) add(name, category);
}
for (const [category, kinds] of BRAND_KINDS) {
  for (const kind of kinds.split(" ")) {
    for (const tree of ["brands", "operators"]) {
      for (const item of nsi[`${tree}/${kind}`]?.items ?? []) {
        if (!isHome(item)) continue;
        for (const name of [
          item.displayName,
          item.tags.brand,
          item.tags.operator,
          item.tags.name,
        ]) {
          // Chinese and Arabic names don't show up on statements here.
          if (name && /\p{Script=Latin}/u.test(name)) add(name, category);
        }
      }
    }
  }
}

const byCategory: Record<string, string[]> = {};
for (const [name, category] of brands) (byCategory[category] ??= []).push(name);
writeFileSync(
  new URL("../../src/lib/enrichment/brands.json", import.meta.url),
  `${JSON.stringify(Object.fromEntries(Object.entries(byCategory).map(([key, list]) => [key, list.toSorted().join("|")])))}\n`,
);
console.log(`${brands.size} brands`);
