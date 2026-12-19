/**
 * Vendors the tsgo client's declarations into `lib/tsgo/`.
 *
 * The compiler is built out of `submodules/typescript-go`, whose `dist` is
 * untracked build output. Rollup inlines the client's JavaScript into the
 * bundle, so the published package carries its declarations (`dist/` and
 * `enums/`) under `lib/tsgo/` to preserve the exact relative import depth.
 */
import { folders, path } from "./deps.ts";

const clientRoot = path.join(folders.root, "submodules/typescript-go/packages/typescript");
const clientDirs = ["dist", "enums"];
const vendorDir = path.join(folders.common, "lib/tsgo");

if (!(await exists(path.join(clientRoot, "dist"))))
  throw new Error(`The tsgo client is not built. Expected declarations at ${path.join(clientRoot, "dist")}.`);

await Deno.remove(vendorDir, { recursive: true }).catch(() => {});

let count = 0;
for (const subDir of clientDirs) {
  const srcDir = path.join(clientRoot, subDir);
  if (!(await exists(srcDir)))
    continue;
  for await (const filePath of declarationFiles(srcDir)) {
    const relativePath = path.relative(clientRoot, filePath);
    const target = path.join(vendorDir, relativePath);
    await Deno.mkdir(path.dirname(target), { recursive: true });
    await Deno.writeTextFile(target, rewriteSpecifiers(await Deno.readTextFile(filePath)));
    count++;
  }
}

if (count === 0)
  throw new Error(`No declarations found under ${clientRoot}.`);

console.log(`vendored ${count} tsgo declaration files to lib/tsgo`);

function rewriteSpecifiers(text: string): string {
  return disposableLibReference(text) + text
    .replace(/(from\s*["']\.{1,2}\/[^"']+)\.(?:ts|js)(["'])/g, "$1$2")
    .replace(/(import\(["']\.{1,2}\/[^"']+)\.(?:ts|js)(["']\))/g, "$1$2")
    .replace(/\n?\/\/# sourceMappingURL=[^\n]*\n?/g, "\n");
}

function disposableLibReference(text: string): string {
  return /Symbol\.(async)?[Dd]ispose/.test(text) ? `/// <reference lib="esnext.disposable" />\n` : "";
}

async function* declarationFiles(dir: string): AsyncGenerator<string> {
  for await (const entry of Deno.readDir(dir)) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory)
      yield* declarationFiles(entryPath);
    else if (entry.name.endsWith(".d.ts"))
      yield entryPath;
  }
}

async function exists(filePath: string) {
  try {
    await Deno.stat(filePath);
    return true;
  } catch {
    return false;
  }
}
