import { expect } from "chai";
import { DocumentRegistry } from "../../tsgo/documentRegistry";
import { createVirtualFileSystem } from "../../tsgo/fileSystemAdapter";

describe("DocumentRegistry", () => {
  describe("readDirectory", () => {
    it("should match files by extensions, includes, excludes, and depth without opening a snapshot", () => {
      const baseFs = createVirtualFileSystem({
        "/src/a.ts": "export const a = 1;\n",
        "/src/sub/b.ts": "export const b = 2;\n",
        "/src/sub/deep/c.ts": "export const c = 3;\n",
        "/src/ignore/d.ts": "export const d = 4;\n",
        "/src/notes.md": "# notes\n",
      });
      const registry = new DocumentRegistry({
        fs: baseFs,
        files: {
          "/src/overlay.ts": "export const overlay = 5;\n",
        },
        initialHeapSize: 0,
      });
      try {
        const allTs = [...registry.readDirectory("/src", [".ts"])].sort();
        expect(allTs).to.deep.equal([
          "/src/a.ts",
          "/src/ignore/d.ts",
          "/src/overlay.ts",
          "/src/sub/b.ts",
          "/src/sub/deep/c.ts",
        ]);

        const filtered = [...registry.readDirectory("/src", [".ts"], ["**/ignore/**"], ["**/*.ts"])].sort();
        expect(filtered).to.deep.equal([
          "/src/a.ts",
          "/src/overlay.ts",
          "/src/sub/b.ts",
          "/src/sub/deep/c.ts",
        ]);

        const shallow = [...registry.readDirectory("/src", [".ts"], undefined, undefined, 1)].sort();
        expect(shallow).to.deep.equal([
          "/src/a.ts",
          "/src/overlay.ts",
        ]);

        expect(registry.snapshotsOpened).to.equal(0);
      } finally {
        registry.dispose();
      }
    });
  });

  describe("getIndentation", () => {
    it("should compute non-zero indentation inside a block without opening a snapshot", () => {
      const text = "function foo() {\n\n}\n";
      const registry = new DocumentRegistry({
        files: { "/a.ts": text },
        initialHeapSize: 0,
      });
      try {
        const sourceFile = registry.parseSourceFileAt("/a.ts");
        const insideBlockPos = text.indexOf("\n") + 1;

        expect(registry.getIndentation(sourceFile, 0)).to.equal(0);
        expect(registry.getIndentation(sourceFile, insideBlockPos)).to.equal(4);
        expect(registry.getIndentation(sourceFile, insideBlockPos, { indentSize: 2 })).to.equal(2);
        expect(registry.snapshotsOpened).to.equal(0);
      } finally {
        registry.dispose();
      }
    });
  });

  describe("invalidateFileSystem", () => {
    it("should pick up a file added to the backing file system on the next semantic read", () => {
      const baseFs = createVirtualFileSystem({});
      const registry = new DocumentRegistry({
        fs: baseFs,
        files: {
          "/main.ts": `import { value } from "./helper";\nexport const doubled: number = value * 2;\n`,
        },
        initialHeapSize: 0,
      });
      try {
        const initialDiagnostics = registry.program.getSemanticDiagnostics("/main.ts");
        expect(initialDiagnostics.map(d => d.code)).to.include(2307);
        const snapshotsBefore = registry.snapshotsOpened;

        baseFs.writeFile!("/helper.ts", "export const value: number = 21;\n");
        registry.invalidateFileSystem();
        expect(registry.snapshotsOpened - snapshotsBefore).to.equal(0);

        const nextDiagnostics = registry.program.getSemanticDiagnostics("/main.ts");
        expect(registry.snapshotsOpened - snapshotsBefore).to.equal(1);
        expect(nextDiagnostics).to.deep.equal([]);
        expect(registry.program.getSourceFile("/helper.ts")?.text).to.equal("export const value: number = 21;\n");
      } finally {
        registry.dispose();
      }
    });
  });
});
