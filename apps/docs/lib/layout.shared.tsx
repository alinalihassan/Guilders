import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export const gitConfig = {
  user: "alinalihassan",
  repo: "Guilders",
  branch: "main",
};

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <>
          {/* oxlint-disable-next-line next/no-img-element: A small vector has nothing to optimise. */}
          <img src="/assets/logo/logo.svg" alt="" width={24} height={24} />
          Guilders Docs
        </>
      ),
    },
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  };
}
