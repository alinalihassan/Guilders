import { readFileSync, writeFileSync } from "node:fs";

/**
 * Looks up the website of every brand in the name-suggestion-index, by its Wikidata id. Run it
 * before build.ts, which needs the result:
 *
 *   bun scripts/categories/fetch-sites.ts <nsi.min.json> <where to save it>
 */

const [source, target] = process.argv.slice(2);
if (!source || !target)
  throw new Error("Give the path of nsi.min.json and where to save the sites");
const ids = [
  ...new Set(readFileSync(source, "utf8").match(/(?<="(?:brand|operator):wikidata":")Q\d+/g)),
];
const BATCH = 400;
const sites: Record<string, string> = {};

async function ask(batch: string[], tries = 4): Promise<void> {
  const query = `SELECT ?item ?site WHERE { VALUES ?item { ${batch.map((id) => `wd:${id}`).join(" ")} } ?item wdt:P856 ?site }`;
  const response = await fetch("https://query.wikidata.org/sparql", {
    method: "POST",
    headers: {
      Accept: "application/sparql-results+json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "brand-site-list/1.0",
    },
    body: new URLSearchParams({ query }),
  });
  if (!response.ok) {
    if (!tries) throw new Error(`Wikidata answered ${response.status}`);
    const wait = Number(response.headers.get("retry-after")) || 5;
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return ask(batch, tries - 1);
  }
  const { results } = (await response.json()) as {
    results: { bindings: { item: { value: string }; site: { value: string } }[] };
  };
  for (const { item, site } of results.bindings) {
    const id = item.value.split("/").at(-1)!;
    const host = URL.canParse(site.value) ? new URL(site.value).hostname.replace(/^www\./, "") : "";
    // Of several, the shortest is the main one and not one country's.
    if (host && (!sites[id] || host.length < sites[id].length)) sites[id] = host;
  }
}

for (let i = 0; i < ids.length; i += BATCH) await ask(ids.slice(i, i + BATCH));
writeFileSync(target, JSON.stringify(sites));
console.log(`${Object.keys(sites).length} sites for ${ids.length} brands`);
