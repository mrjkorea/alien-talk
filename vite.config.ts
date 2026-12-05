import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

function walk(dir: string, root: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, root, out);
    else out.push(path.relative(root, abs).split(path.sep).join("/"));
  }
}

function staticData(): Plugin {
  function writeIndex(publicDir: string) {
    const files: string[] = [];
    walk(path.join(publicDir, "assets"), publicDir, files);
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(path.join(publicDir, "asset-index.json"), JSON.stringify({ files }));
  }
  function copyData(destDir: string) {
    const dataDir = path.join(root, "data");
    mkdirSync(destDir, { recursive: true });
    if (!existsSync(dataDir)) return;
    for (const name of readdirSync(dataDir)) {
      if (name.endsWith(".json")) copyFileSync(path.join(dataDir, name), path.join(destDir, name));
    }
  }
  return {
    name: "alien-talk-static",
    configResolved() {
      writeIndex(path.join(root, "public"));
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || "";
        const match = url.match(/\/data\/([A-Za-z0-9._-]+\.json)(?:\?.*)?$/);
        if (!match) return next();
        const file = path.join(root, "data", match[1]);
        if (!existsSync(file)) return next();
        res.setHeader("Content-Type", "application/json");
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      const dataDir = path.join(root, "data");
      if (!existsSync(dataDir)) return;
      for (const name of readdirSync(dataDir)) {
        if (!name.endsWith(".json")) continue;
        this.emitFile({
          type: "asset",
          fileName: `data/${name}`,
          source: readFileSync(path.join(dataDir, name)),
        });
      }
    },
    closeBundle() {
      copyData(path.join(root, "dist", "data"));
      writeIndex(path.join(root, "public"));
      const index = path.join(root, "public", "asset-index.json");
      if (existsSync(index)) {
        mkdirSync(path.join(root, "dist"), { recursive: true });
        copyFileSync(index, path.join(root, "dist", "asset-index.json"));
      }
    },
  };
}

export default defineConfig({
  base: "/alien-talk/",
  test: {
    exclude: ["e2e/**", "node_modules/**", "dist/**"],
  },
  plugins: [staticData()],
  server: { host: "127.0.0.1", port: 5173 },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
});
