import type { LoaderConfig, LoaderOutput } from "fumadocs-core/source";
import type { OpenAPIPageProps } from "fumadocs-openapi/ui";
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import { createRelativeLink } from "fumadocs-ui/mdx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentType } from "react";

import { LLMCopyButton, ViewOptions } from "@/components/ai/page-actions";
import { APIPage } from "@/components/api-page";
import { gitConfig } from "@/lib/layout.shared";
import { source } from "@/lib/source";
import { getMDXComponents } from "@/mdx-components";

function hasOpenApiProps(
  data: unknown,
): data is { title?: string; getOpenAPIPageProps: () => OpenAPIPageProps } {
  return (
    typeof data === "object" &&
    data !== null &&
    "getOpenAPIPageProps" in data &&
    typeof (data as { getOpenAPIPageProps?: unknown }).getOpenAPIPageProps === "function"
  );
}

export default async function Page(props: PageProps<"/[[...slug]]">) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  if (hasOpenApiProps(page.data)) {
    return (
      <DocsPage full>
        <DocsTitle>{page.data.title}</DocsTitle>
        <DocsBody>
          <APIPage {...page.data.getOpenAPIPageProps()} />
        </DocsBody>
      </DocsPage>
    );
  }

  if (!("body" in page.data)) notFound();
  const docData = page.data;
  const MDX = docData.body as ComponentType<{ components?: Record<string, unknown> }>;

  return (
    <DocsPage
      toc={"toc" in docData ? docData.toc : undefined}
      full={"full" in docData ? docData.full : undefined}
    >
      <DocsTitle>{docData.title}</DocsTitle>
      <DocsDescription className="mb-0">{docData.description}</DocsDescription>
      <div className="flex flex-row items-center gap-2 border-b pb-6">
        <LLMCopyButton
          markdownUrl={`https://raw.githubusercontent.com/${gitConfig.user}/${gitConfig.repo}/${gitConfig.branch}/apps/docs/content/docs/${page.path}`}
        />
        <ViewOptions
          markdownUrl={`https://raw.githubusercontent.com/${gitConfig.user}/${gitConfig.repo}/${gitConfig.branch}/apps/docs/content/docs/${page.path}`}
          githubUrl={`https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/apps/docs/content/docs/${page.path}`}
        />
      </div>
      <DocsBody>
        <MDX
          components={getMDXComponents({
            // TODO: Issue with Bun Catalogs, fix later
            // this allows you to link to other pages with relative file paths
            a: createRelativeLink(source as unknown as LoaderOutput<LoaderConfig>, page),
          })}
        />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: PageProps<"/[[...slug]]">): Promise<Metadata> {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  const description =
    page.data.description ?? "Documentation for the Guilders personal finance platform.";

  return {
    title: page.data.title,
    description,
    openGraph: {
      images: [
        {
          url: "/assets/logo/cover.jpg",
          width: 1200,
          height: 630,
          alt: "Guilders",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: page.data.title,
      description,
      images: ["/assets/logo/cover.jpg"],
    },
  };
}
