import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

function lanIPv4Addresses() {
  return Object.values(networkInterfaces())
    .flatMap((entries) => entries ?? [])
    .filter((entry) => entry.family === "IPv4" && !entry.internal)
    .map((entry) => entry.address);
}

/**
 * Browsers open bare "10.x.x.x:5173" addresses over HTTP, which hits the
 * HTTPS dev server with an empty reply (ERR_EMPTY_RESPONSE). A tiny HTTP
 * listener on 5174 redirects those visits to the HTTPS origin.
 */
function lanHttpRedirect(httpsPort: number, httpPort = 5174): Plugin {
  return {
    name: "carefinder-lan-http-redirect",
    apply: "serve",
    configureServer(server) {
      const redirect = createServer((request, response) => {
        const host = (request.headers.host ?? "localhost").replace(/:\d+$/, "");
        response.writeHead(302, {
          Location: `https://${host}:${httpsPort}${request.url ?? "/"}`,
          "Cache-Control": "no-store",
        });
        response.end("Redirecting to HTTPS...");
      });
      redirect.on("error", () => {});
      redirect.listen(httpPort, "0.0.0.0", () => {
        for (const address of lanIPv4Addresses()) {
          server.config.logger.info(
            `  ➜  LAN redirect:  http://${address}:${httpPort}/ -> https://${address}:${httpsPort}/`,
          );
        }
      });
      server.httpServer?.once("close", () => redirect.close());
    },
  };
}

export default defineConfig(({ mode }) => {
  const lanHttps = mode === "lan";

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(lanHttps ? [basicSsl(), lanHttpRedirect(5173)] : []),
    ],
    base: "./",
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL("./index.html", import.meta.url)),
          classic: fileURLToPath(new URL("./classic.html", import.meta.url)),
        },
      },
    },
    server: {
      ...(lanHttps ? { host: "0.0.0.0" } : {}),
      watch: {
        ignored: [
          "**/design-lab/**",
          "**/screenshots/**",
          "**/dist/**",
          "**/public/fonts/**",
        ],
        // Native fs.watch can throw EBUSY on locked assets on Windows and
        // crash the LAN server; polling keeps HMR alive without that failure.
        usePolling: true,
        interval: 350,
      },
    },
    preview: lanHttps ? { host: "0.0.0.0" } : undefined,
  };
});
