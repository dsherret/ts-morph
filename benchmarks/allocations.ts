import { ArrayUtils, EventContainer, FileUtils, matchGlobs, SortedKeyValueArray, StringUtils } from "@ts-morph/common";
import v8 from "node:v8";
import { Project, SyntaxKind, TreeOrder } from "ts-morph";
import { createCommentFreeText, createCommentHeavyText, createMultiFileProject, createRichModuleText } from "./fixtures.ts";

interface BenchCase {
  name: string;
  iterations: number;
  fn: () => void;
}

interface BenchResult {
  name: string;
  iterations: number;
  bytesPerOp: number;
  msPerOp: number;
}

const gc = (globalThis as { gc?: () => void }).gc;

const compareArgIndex = Deno.args.indexOf("--compare");
if (compareArgIndex !== -1) {
  const beforePath = Deno.args[compareArgIndex + 1];
  const afterPath = Deno.args[compareArgIndex + 2];
  if (beforePath == null || afterPath == null) {
    console.error("Usage: deno task bench:alloc -- --compare <before.json> <after.json>");
    Deno.exit(1);
  }
  const before: BenchResult[] = JSON.parse(Deno.readTextFileSync(beforePath));
  const after: BenchResult[] = JSON.parse(Deno.readTextFileSync(afterPath));
  printComparisonTable(before, after);
  Deno.exit(0);
}

if (typeof gc !== "function") {
  console.error("Run with --v8-flags=--expose-gc,--max-semi-space-size=256 (or use `deno task bench:alloc`).");
  Deno.exit(1);
}

const jsonMode = Deno.args.includes("--json");
const filterArgIndex = Deno.args.indexOf("--filter");
const filterPattern = filterArgIndex !== -1 ? Deno.args[filterArgIndex + 1]?.toLowerCase() : undefined;

const cases = buildBenchCases().filter(c => filterPattern == null || c.name.toLowerCase().includes(filterPattern));
const results: BenchResult[] = [];

for (const benchCase of cases)
  results.push(measureCase(benchCase, gc));

if (jsonMode)
  console.log(JSON.stringify(results, null, 2));
else
  printResultsTable(results);

function buildBenchCases(): BenchCase[] {
  const paths = Array.from({ length: 500 }, (_, i) => `/workspace/packages/pkg-${i % 10}/src/sub-${i % 5}/file${i}.ts`);
  const globs = ["**/src/**/*.ts", "!**/pkg-9/**", "!**/*.test.ts"];
  const sampleBlock = [
    "    function example() {",
    "        const a = 1;",
    "        const b = 2;",
    "        return a + b;",
    "    }",
  ].join("\n");
  const singleSubEvent = new EventContainer<number>();
  singleSubEvent.subscribe(() => {});
  const multiSubEvent = new EventContainer<number>();
  multiSubEvent.subscribe(() => {});
  multiSubEvent.subscribe(() => {});
  multiSubEvent.subscribe(() => {});
  const smallItems = [1, 2, 3, 2, 4, 5, 1, 6, 7, 3, 8, 9];
  const largeItems = Array.from({ length: 200 }, (_, i) => i % 40);

  const richText = createRichModuleText(8, 10, 30);
  const manipText = createRichModuleText(4, 8, 20);
  const commentHeavyText = createCommentHeavyText(80);
  const commentFreeText = createCommentFreeText(80);

  const navProject = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
  const richFile = navProject.createSourceFile("/src/rich.ts", richText);
  const commentHeavyFile = navProject.createSourceFile("/src/comments.ts", commentHeavyText);
  const commentFreeFile = navProject.createSourceFile("/src/no-comments.ts", commentFreeText);
  const deepReturnPos = richText.indexOf("return cfg.a");
  const deepReturnNode = richFile.getDescendantAtPos(deepReturnPos)!;
  const stringPos = richText.indexOf("service-3-task-4");
  const service4 = richFile.getClassOrThrow("Service4");
  const jsDocs = service4.getMethods().flatMap(m => m.getJsDocs());

  const typeProject = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
  const typeFile = typeProject.createSourceFile("/src/types.ts", createRichModuleText(6, 6, 40));
  const largeConfigType = typeFile.getVariableDeclarationOrThrow("sampleConfig").getType();
  const boxType = typeFile.getInterfaceOrThrow("GenericBox").getType();
  const boxTypeParam = typeFile.getInterfaceOrThrow("GenericBox").getTypeParameters()[0].getType();
  const nullablePropType = typeFile.getVariableDeclarationOrThrow("sampleBox").getType();
  const itemsPropType = boxType.getPropertyOrThrow("items").getTypeAtLocation(typeFile);
  const listPropType = boxType.getPropertyOrThrow("list").getTypeAtLocation(typeFile);
  const eventType = typeFile.getVariableDeclarationOrThrow("sampleEvent").getType();
  const statusType = typeFile.getVariableDeclarationOrThrow("sampleStatus").getType();
  const fileSymbol = typeFile.getSymbolOrThrow();
  const configSymbol = largeConfigType.getSymbolOrThrow();

  const multiProject = createMultiFileProject(30);
  const sharedFn = multiProject.getSourceFileOrThrow("/src/shared/types.ts").getFunctionOrThrow("formatShared");

  return [
    {
      name: "FileUtils.pathStartsWith / pathEndsWith (500 paths)",
      iterations: 20,
      fn() {
        for (let i = 0; i < paths.length; i++) {
          FileUtils.pathStartsWith(paths[i], "/workspace/packages/pkg-3");
          FileUtils.pathEndsWith(paths[i], "src/sub-2/file12.ts");
        }
      },
    },
    {
      name: "StringUtils escape / removeIndentation / indent (100x)",
      iterations: 20,
      fn() {
        for (let i = 0; i < 100; i++) {
          StringUtils.escapeForWithinString("hello world simple string", "\"");
          StringUtils.removeIndentation(sampleBlock, { indentSizeInSpaces: 4, isInStringAtPos: () => false });
          StringUtils.indent(sampleBlock, 2, { indentText: "  ", indentSizeInSpaces: 2, isInStringAtPos: () => false });
        }
      },
    },
    {
      name: "EventContainer.fire (single & 3 subscribers x 5,000)",
      iterations: 20,
      fn() {
        for (let i = 0; i < 5_000; i++) {
          singleSubEvent.fire(i);
          multiSubEvent.fire(i);
        }
      },
    },
    {
      name: "SortedKeyValueArray set / removeByKey (200 entries)",
      iterations: 50,
      fn() {
        const arr = new SortedKeyValueArray<number, { id: number; name: string }>(item => item.id, {
          compareTo: (a, b) => a - b,
        });
        for (let i = 0; i < 200; i++)
          arr.set({ id: (i * 37) % 200, name: `item${i}` });
        for (let i = 0; i < 200; i++)
          arr.removeByKey(i);
      },
    },
    {
      name: "ArrayUtils.getUniqueItems (small & large x 50)",
      iterations: 30,
      fn() {
        for (let i = 0; i < 50; i++) {
          ArrayUtils.getUniqueItems(smallItems);
          ArrayUtils.getUniqueItems(largeItems);
        }
      },
    },
    {
      name: "matchGlobs (500 paths x 3 patterns)",
      iterations: 20,
      fn() {
        matchGlobs(paths, globs, "/workspace");
      },
    },
    {
      name: "Project create + 50 files + getRootDirectories",
      iterations: 15,
      fn() {
        const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        for (let i = 0; i < 50; i++)
          project.createSourceFile(`/src/dir${i % 5}/file${i}.ts`, `export const v${i} = ${i};`);
        project.getRootDirectories();
        project.getSourceFile("file42.ts");
      },
    },
    {
      name: "SourceFile#getDescendantsOfKind(Identifier)",
      iterations: 30,
      fn() {
        richFile.getDescendantsOfKind(SyntaxKind.Identifier);
      },
    },
    {
      name: "SourceFile#getFirstDescendantByKind (fresh file)",
      iterations: 15,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/rich.ts", richText);
        sf.getFirstDescendantByKind(SyntaxKind.ReturnStatement);
      },
    },
    {
      name: "SourceFile#forEachDescendant (pre & post order)",
      iterations: 15,
      fn() {
        let c = 0;
        richFile.forEachDescendant(() => {
          c++;
        });
        richFile.forEachDescendant(TreeOrder.Post, () => {
          c++;
        });
        if (c === 0)
          throw new Error("unreachable");
      },
    },
    {
      name: "Node#getAncestors & getFirstAncestorByKind (500x)",
      iterations: 30,
      fn() {
        for (let i = 0; i < 500; i++) {
          deepReturnNode.getAncestors();
          deepReturnNode.getFirstAncestorByKind(SyntaxKind.ClassDeclaration);
        }
      },
    },
    {
      name: "SourceFile#getDescendantAtPos & isInStringAtPos (200x)",
      iterations: 20,
      fn() {
        for (let i = 0; i < 200; i++) {
          richFile.getDescendantAtPos(deepReturnPos);
          richFile.isInStringAtPos(stringPos);
        }
      },
    },
    {
      name: "Targeted AST lookups (class / fn / import / method / overloads)",
      iterations: 15,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/rich.ts", richText);
        const cls = sf.getClassOrThrow("Service7");
        sf.getFunctionOrThrow("compute9");
        sf.getImportDeclarationOrThrow("./module11");
        cls.getMethodOrThrow("runTask9");
        cls.getMethodOrThrow("format").getOverloads();
      },
    },
    {
      name: "ClassDeclaration member & modifier checks",
      iterations: 40,
      fn() {
        const classes = richFile.getClasses();
        for (let i = 0; i < classes.length; i++) {
          const cls = classes[i];
          cls.isExported();
          cls.isAmbient();
          const methods = cls.getMethods();
          for (let j = 0; j < methods.length; j++) {
            methods[j].isAsync();
            methods[j].isStatic();
            methods[j].hasModifier(SyntaxKind.PrivateKeyword);
          }
          cls.getProperties();
        }
      },
    },
    {
      name: "JSDoc#getDescription / getInnerText / getTag",
      iterations: 50,
      fn() {
        for (let i = 0; i < jsDocs.length; i++) {
          jsDocs[i].getDescription();
          jsDocs[i].getInnerText();
          jsDocs[i].getTag("param");
        }
      },
    },
    {
      name: "SourceFile#getStatementsWithComments (free & heavy)",
      iterations: 40,
      fn() {
        commentFreeFile.getStatementsWithComments();
        commentHeavyFile.getStatementsWithComments();
      },
    },
    {
      name: "Manipulation: insert & remove statements (10x)",
      iterations: 2,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/edit.ts", manipText);
        sf.getClassOrThrow("Service0");
        sf.getClassOrThrow("Service3");
        for (let i = 0; i < 10; i++)
          sf.insertStatements(0, `const temp${i} = ${i};`)[0].remove();
      },
    },
    {
      name: "Manipulation: add & remove class methods (10x)",
      iterations: 1,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/edit.ts", manipText);
        const cls = sf.getClassOrThrow("Service2");
        cls.getMethodOrThrow("runTask0");
        for (let i = 0; i < 10; i++) {
          cls.addMethod({
            name: `extraMethod${i}`,
            parameters: [{ name: "x", type: "number" }],
            returnType: "number",
            statements: "return x + 1;",
          }).remove();
        }
      },
    },
    {
      name: "Manipulation: comma-separated add & remove (10x)",
      iterations: 1,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/edit.ts", manipText);
        const obj = sf.getVariableDeclarationOrThrow("configObject").getInitializerIfKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const imp = sf.getImportDeclarationOrThrow("./module0");
        for (let i = 0; i < 10; i++) {
          obj.addPropertyAssignment({ name: `added${i}`, initializer: String(i) }).remove();
          imp.addNamedImport(`extra${i}`).remove();
        }
      },
    },
    {
      name: "Manipulation: ChildOrderableNode#setOrder (8x)",
      iterations: 2,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/edit.ts", manipText);
        const methods = sf.getClassOrThrow("Service1").getMethods();
        for (let i = 0; i < 8; i++) {
          methods[0].setOrder(methods.length - 1);
          methods[0].setOrder(0);
        }
      },
    },
    {
      name: "Structure printers (imports + interfaces + classes)",
      iterations: 5,
      fn() {
        const p = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
        const sf = p.createSourceFile("/src/generated.ts", "");
        sf.addImportDeclarations(
          Array.from({ length: 15 }, (_, i) => ({
            moduleSpecifier: `./dep${i}`,
            namedImports: [`alpha${i}`, `beta${i}`, { name: `gamma${i}`, alias: `g${i}` }],
          })),
        );
        sf.addInterfaces(
          Array.from({ length: 10 }, (_, i) => ({
            name: `Model${i}`,
            isExported: true,
            docs: [{ description: `Model ${i} description.`, tags: [{ tagName: "remarks", text: "Generated." }] }],
            properties: Array.from({ length: 8 }, (_, j) => ({
              name: `field${j}`,
              type: j % 2 === 0 ? "string" : "number",
              hasQuestionToken: j % 3 === 0,
            })),
          })),
        );
        sf.addClasses(
          Array.from({ length: 5 }, (_, i) => ({
            name: `Repo${i}`,
            isExported: true,
            properties: [{ name: "items", type: `Model${i}[]`, initializer: "[]" }],
            methods: Array.from({ length: 5 }, (_, j) => ({
              name: `handle${j}`,
              parameters: [
                { name: "id", type: "number" },
                { name: "item", type: `Model${i}` },
              ],
              returnType: "boolean",
              statements: `return id >= 0 && item != null;`,
            })),
          })),
        );
      },
    },
    {
      name: "Type#getProperty & predicates (40-prop interface)",
      iterations: 30,
      fn() {
        for (let i = 0; i < 100; i++) {
          largeConfigType.getProperty("prop39");
          largeConfigType.getApparentProperty("prop20");
          nullablePropType.isNullable();
          listPropType.getArrayElementType();
          itemsPropType.isReadonlyArray();
          statusType.isEnum();
          boxTypeParam.getConstraint();
          boxTypeParam.getDefault();
        }
        eventType.getDiscriminantProperties();
      },
    },
    {
      name: "Symbol#getExports / getMembers / getDeclarations (100x)",
      iterations: 30,
      fn() {
        for (let i = 0; i < 100; i++) {
          fileSymbol.getExports();
          configSymbol.getMembers();
          configSymbol.getDeclarations();
        }
      },
    },
    {
      name: "LanguageService#findReferencesAsNodes (30 files)",
      iterations: 10,
      fn() {
        sharedFn.findReferencesAsNodes();
      },
    },
  ];
}

function measureCase(benchCase: BenchCase, collectGarbage: () => void): BenchResult {
  // warm up JIT and one-time caches
  const warmupRuns = Math.min(3, benchCase.iterations);
  for (let i = 0; i < warmupRuns; i++)
    benchCase.fn();

  const samples = 5;
  const bytesSamples: number[] = [];
  const msSamples: number[] = [];

  for (let s = 0; s < samples; s++) {
    collectGarbage();
    collectGarbage();
    const heapBefore = v8.getHeapStatistics().used_heap_size;
    const t0 = performance.now();
    for (let i = 0; i < benchCase.iterations; i++)
      benchCase.fn();
    const elapsedMs = performance.now() - t0;
    const heapAfter = v8.getHeapStatistics().used_heap_size;

    bytesSamples.push(Math.max(0, heapAfter - heapBefore) / benchCase.iterations);
    msSamples.push(elapsedMs / benchCase.iterations);
  }

  return {
    name: benchCase.name,
    iterations: benchCase.iterations,
    bytesPerOp: Math.round(median(bytesSamples)),
    msPerOp: median(msSamples),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024)
    return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function formatMs(ms: number): string {
  if (ms >= 1)
    return `${ms.toFixed(2)} ms`;
  return `${(ms * 1000).toFixed(1)} µs`;
}

function formatDelta(before: number, after: number): string {
  if (before === 0)
    return after === 0 ? "0.0%" : "+inf";
  const pct = ((after - before) / before) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

function printResultsTable(results: BenchResult[]) {
  console.log("| Benchmark | Time / op | Alloc / op |");
  console.log("| --- | ---: | ---: |");
  for (const r of results)
    console.log(`| ${r.name} | ${formatMs(r.msPerOp)} | ${formatBytes(r.bytesPerOp)} |`);
}

function printComparisonTable(before: BenchResult[], after: BenchResult[]) {
  const beforeMap = new Map(before.map(r => [r.name, r]));
  console.log("| Benchmark | Before (ms) | After (ms) | Time Δ | Before (alloc) | After (alloc) | Alloc Δ |");
  console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const a of after) {
    const b = beforeMap.get(a.name);
    if (b == null)
      continue;
    console.log(
      `| ${a.name} | ${formatMs(b.msPerOp)} | ${formatMs(a.msPerOp)} | ${formatDelta(b.msPerOp, a.msPerOp)} | ${formatBytes(b.bytesPerOp)} | ${
        formatBytes(a.bytesPerOp)
      } | ${formatDelta(b.bytesPerOp, a.bytesPerOp)} |`,
    );
  }
}
