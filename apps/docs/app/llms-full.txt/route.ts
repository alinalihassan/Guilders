import { getLLMText, source } from "@/lib/source";

export const revalidate = false;

export async function GET() {
  const scan = source.getPages().map(getLLMText);
  const scanned = await Promise.all(scan);

  // Every endpoint comes with the whole API description, and Workers refuses files over 25 MiB.
  return new Response([...new Set(scanned)].join("\n\n"));
}
