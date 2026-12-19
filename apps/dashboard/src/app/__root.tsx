import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

import { Providers } from "@/components/common/providers";
import { NotFoundPage } from "@/components/not-found-page";
import { Toaster } from "@/components/ui/sonner";

import appCss from "@/styles/globals.css?url";

export const Route = createRootRoute({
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
      { rel: "icon", href: "/favicon.ico" },
    ],
  }),
  component: RootLayout,
});

function RootLayout() {
  return (
    <html lang="en" className="font-sans" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground">
        <Providers>
          <Outlet />
          <Toaster position="bottom-center" mobileOffset={{ bottom: 76 }} />
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
