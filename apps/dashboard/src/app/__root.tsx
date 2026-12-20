import font from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

import { Providers } from "@/components/common/providers";
import { NotFoundPage } from "@/components/not-found-page";
import { Toaster } from "@/components/ui/sonner";
import type { RouterContext } from "@/router";

import appCss from "@/styles/globals.css?url";

export const Route = createRootRouteWithContext<RouterContext>()({
  notFoundComponent: NotFoundPage,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      { title: "Guilders" },
      { name: "description", content: "All your accounts, spending and investments in one place." },
      // The app is private; only the website should turn up in search results.
      { name: "robots", content: "noindex" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // Otherwise it is only found once the styles are in.
      { rel: "preload", as: "font", type: "font/woff2", href: font, crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.ico" },
    ],
  }),
  component: RootLayout,
});

function RootLayout() {
  const { queryClient } = Route.useRouteContext();
  return (
    <html lang="en" className="font-sans" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground">
        <Providers queryClient={queryClient}>
          <Outlet />
          <Toaster position="bottom-center" mobileOffset={{ bottom: 76 }} />
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
