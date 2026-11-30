import esbuild from "esbuild";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function bundlePanel() {
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: ["static/src/main.js"],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    legalComments: "none",
    charset: "utf8",
    loader: { ".txt": "text" },
    write: false,
  });
  if (result.outputFiles.length !== 1) {
    throw new Error("expected one panel bundle");
  }
  return result.outputFiles[0].text;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = await bundlePanel();
  writeFileSync(join(root, "static/panel.js"), text);
}
