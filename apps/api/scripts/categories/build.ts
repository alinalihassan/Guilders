import { readFileSync, writeFileSync } from "node:fs";

import { normalizeName } from "../../src/lib/enrichment/brands";
import { BRAND_KINDS } from "./brand-kinds";
import { ONLINE_BRANDS } from "./online-brands";
import { ONLINE_SITES } from "./online-sites";

/**
 * Makes the list of brands that sorts payments without asking anyone, and the list of their
 * websites, which is where logos come from. Run it after changing one of the lists:
 *
 *   bun scripts/categories/build.ts <nsi.min.json from the name-suggestion-index package> <sites>
 *
 * The sites are what fetch-sites.ts saved.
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

const [file, sitesFile] = process.argv.slice(2);
if (!file || !sitesFile) throw new Error("Give the paths of nsi.min.json and of the sites");
const siteById = JSON.parse(readFileSync(sitesFile, "utf8")) as Record<string, string>;
const nsi = (JSON.parse(readFileSync(file, "utf8")) as { nsi: Record<string, { items: Item[] }> })
  .nsi;

const isHome = (item: Item) =>
  (item.locationSet?.include ?? ["001"]).some(
    (place) => typeof place === "string" && HOME.has(place.replace(/\.geojson$/, "").toLowerCase()),
  );

const brands = new Map<string, string>();
const sites = new Map<string, string>();
const add = (name: string, category: string, site?: string) => {
  const key = normalizeName(name);
  if (key.length < 3) return;
  if (!brands.has(key)) brands.set(key, category);
  if (site && !sites.has(key)) sites.set(key, site);
};
for (const [site, names] of Object.entries(ONLINE_SITES)) {
  for (const name of names.split(",")) {
    const key = normalizeName(name);
    if (!key) throw new Error(`${name} has a digit in every word; add it to known-merchants.ts`);
    sites.set(key, site);
  }
}
for (const [category, names] of Object.entries(ONLINE_BRANDS)) {
  for (const name of names.split(",")) add(name, category);
}
for (const [category, kinds] of BRAND_KINDS) {
  for (const kind of kinds.split(" ")) {
    for (const tree of ["brands", "operators"]) {
      for (const item of nsi[`${tree}/${kind}`]?.items ?? []) {
        if (!isHome(item)) continue;
        const site = siteById[item.tags["brand:wikidata"] ?? item.tags["operator:wikidata"] ?? ""];
        for (const name of [
          item.displayName,
          item.tags.brand,
          item.tags.operator,
          item.tags.name,
        ]) {
          // Chinese and Arabic names don't show up on statements here.
          if (name && /\p{Script=Latin}/u.test(name)) add(name, category, site);
        }
      }
    }
  }
}

save("brands.json", brands);
save("brand-sites.json", sites);
console.log(`${brands.size} brands, ${sites.size} with a website`);

/** Grouped by what the names have in common, which keeps the file small. */
function save(name: string, list: Map<string, string>) {
  const groups: Record<string, string[]> = {};
  for (const [brand, value] of list) (groups[value] ??= []).push(brand);
  const joined = Object.entries(groups).map(([key, names]) => [key, names.toSorted().join("|")]);
  writeFileSync(
    new URL(`../../src/lib/enrichment/${name}`, import.meta.url),
    `${JSON.stringify(Object.fromEntries(joined))}\n`,
  );
}
