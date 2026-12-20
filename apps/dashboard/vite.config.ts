import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    port: 3002,
  },
  preview: {
    port: 3002,
  },
  build: {
    // `public/_headers` lets browsers keep everything in here, as a changed file gets a new name.
    assetsDir: "_app",
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              // Apart from our own code, so it doesn't have to be downloaded again after every release.
              // Not `@tanstack/react-start`: that starts the app, so all of it would come along.
              groups: [
                {
                  name: "framework",
                  test: /node_modules\/(?:react|react-dom|scheduler|seroval|seroval-plugins|@tanstack\/(?:history|query-core|react-query|react-router|react-store|router-core|store))\//,
                },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart({
      srcDirectory: "src",
      router: {
        routesDirectory: "app",
        indexToken: /^page$/,
        routeToken: /^layout$/,
        routeFileIgnorePattern:
          "\\.(metadata|actions)\\.ts$|/route\\.ts$|-form\\.tsx$|-section\\.tsx$",
      },
    }),
    viteReact({
      compiler: true,
    }),
  ],
});
