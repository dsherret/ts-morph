import { ArrayUtils, EventContainer, FileUtils, matchGlobs, SortedKeyValueArray, StandardizedFilePath, StringUtils } from "@ts-morph/common";
import { Project } from "ts-morph";

const paths = Array.from({ length: 500 }, (_, i) => `/workspace/packages/pkg-${i % 10}/src/sub-${i % 5}/file${i}.ts` as StandardizedFilePath);
const globs = ["**/src/**/*.ts", "!**/pkg-9/**", "!**/*.test.ts"];
const sampleBlock = [
  "    function example() {",
  "        const a = 1;",
  "        const b = 2;",
  "        return a + b;",
  "    }",
].join("\n");

const singleSubscriberEvent = new EventContainer<number>();
singleSubscriberEvent.subscribe(() => {});

const multiSubscriberEvent = new EventContainer<number>();
multiSubscriberEvent.subscribe(() => {});
multiSubscriberEvent.subscribe(() => {});
multiSubscriberEvent.subscribe(() => {});

const smallItems = [1, 2, 3, 2, 4, 5, 1, 6, 7, 3, 8, 9];
const largeItems = Array.from({ length: 200 }, (_, i) => i % 40);

Deno.bench({
  name: "FileUtils.pathStartsWith / pathEndsWith (500 paths)",
  group: "common:file-utils",
  fn() {
    let matches = 0;
    for (let i = 0; i < paths.length; i++) {
      if (FileUtils.pathStartsWith(paths[i], "/workspace/packages/pkg-3"))
        matches++;
      if (FileUtils.pathEndsWith(paths[i], "src/sub-2/file12.ts"))
        matches++;
    }
    if (matches < 0)
      throw new Error("unreachable");
  },
});

Deno.bench({
  name: "FileUtils.getDirPath / getExtension / standardizeSlashes (500 paths)",
  group: "common:file-utils",
  fn() {
    let len = 0;
    for (let i = 0; i < paths.length; i++) {
      len += FileUtils.getDirPath(paths[i]).length;
      len += FileUtils.getExtension(paths[i]).length;
      len += FileUtils.standardizeSlashes(paths[i]).length;
    }
    if (len < 0)
      throw new Error("unreachable");
  },
});

Deno.bench({
  name: "StringUtils.escapeForWithinString / removeIndentation / indent",
  group: "common:string-utils",
  fn() {
    let total = 0;
    for (let i = 0; i < 100; i++) {
      total += StringUtils.escapeForWithinString("hello world simple string", "\"").length;
      total += StringUtils.escapeForWithinString("line1\nline2 \"quoted\" \\path", "\"").length;
      total += StringUtils.removeIndentation(sampleBlock, { indentSizeInSpaces: 4, isInStringAtPos: () => false }).length;
      total += StringUtils.indent(sampleBlock, 2, { indentText: "  ", indentSizeInSpaces: 2, isInStringAtPos: () => false }).length;
    }
    if (total < 0)
      throw new Error("unreachable");
  },
});

Deno.bench({
  name: "EventContainer.fire (single subscriber x 10,000)",
  group: "common:events",
  fn() {
    for (let i = 0; i < 10_000; i++)
      singleSubscriberEvent.fire(i);
  },
});

Deno.bench({
  name: "EventContainer.fire (3 subscribers x 10,000)",
  group: "common:events",
  fn() {
    for (let i = 0; i < 10_000; i++)
      multiSubscriberEvent.fire(i);
  },
});

Deno.bench({
  name: "SortedKeyValueArray set / removeByKey (200 entries)",
  group: "common:collections",
  fn() {
    const arr = new SortedKeyValueArray<number, { id: number; name: string }>(item => item.id, {
      compareTo: (a, b) => a - b,
    });
    for (let i = 0; i < 200; i++)
      arr.set({ id: (i * 37) % 200, name: `item${i}` });
    for (let i = 0; i < 200; i++)
      arr.removeByKey(i);
  },
});

Deno.bench({
  name: "ArrayUtils.getUniqueItems (small & large)",
  group: "common:collections",
  fn() {
    let total = 0;
    for (let i = 0; i < 500; i++) {
      total += ArrayUtils.getUniqueItems(smallItems).length;
      total += ArrayUtils.getUniqueItems(largeItems).length;
    }
    if (total < 0)
      throw new Error("unreachable");
  },
});

Deno.bench({
  name: "matchGlobs (500 paths x 3 patterns)",
  group: "common:globs",
  fn() {
    const matched = matchGlobs(paths, globs, "/workspace");
    if (matched.length === 0)
      throw new Error("expected matches");
  },
});

Deno.bench({
  name: "Project create + add 50 files + getRootDirectories + getSourceFile",
  group: "common:project",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    for (let i = 0; i < 50; i++)
      project.createSourceFile(`/src/dir${i % 5}/file${i}.ts`, `export const v${i} = ${i};`);
    const roots = project.getRootDirectories();
    const sf = project.getSourceFile("file42.ts");
    if (roots.length === 0 || sf == null)
      throw new Error("expected project files");
  },
});
