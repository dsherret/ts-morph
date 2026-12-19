import { expect } from "chai";
import { DocumentRegistry } from "../../tsgo/documentRegistry";
import { ts } from "../../typescript";
import { type FileSystemEntries, matchFiles } from "../../typescript/tsInternal";

describe("tsgo API helpers", () => {
  describe("matchFiles", () => {
    function createTree(entries: Record<string, FileSystemEntries>) {
      return {
        getEntries: (dirPath: string): FileSystemEntries => entries[dirPath] ?? { files: [], directories: [] },
        directoryExists: (dirPath: string) => dirPath in entries,
        realpath: (p: string) => p,
      };
    }

    it("should match files using extensions, includes, excludes, and depth", () => {
      const tree = createTree({
        "/project": { files: ["index.ts", "readme.md"], directories: ["src", "dist"] },
        "/project/src": { files: ["app.ts", "app.test.ts"], directories: ["nested"] },
        "/project/src/nested": { files: ["deep.ts"], directories: [] },
        "/project/dist": { files: ["index.js", "index.d.ts"], directories: [] },
      });

      const allTs = matchFiles(
        "/project",
        [".ts"],
        ["dist", "**/*.test.ts"],
        ["**/*.ts"],
        true,
        "/project",
        undefined,
        tree.getEntries,
        tree.realpath,
        tree.directoryExists,
      ).sort();
      expect(allTs).to.deep.equal([
        "/project/index.ts",
        "/project/src/app.ts",
        "/project/src/nested/deep.ts",
      ]);

      const shallow = matchFiles(
        "/project",
        [".ts"],
        undefined,
        undefined,
        true,
        "/project",
        1,
        tree.getEntries,
        tree.realpath,
        tree.directoryExists,
      ).sort();
      expect(shallow).to.deep.equal(["/project/index.ts"]);
    });

    it("should accept full paths returned by getEntries", () => {
      const tree = createTree({
        "/project": {
          files: ["/project/a.ts", "/project/b.js"],
          directories: ["/project/sub"],
        },
        "/project/sub": {
          files: ["/project/sub/c.ts"],
          directories: [],
        },
      });

      const result = matchFiles(
        "/project",
        [".ts"],
        undefined,
        undefined,
        true,
        "/project",
        undefined,
        tree.getEntries,
        tree.realpath,
        tree.directoryExists,
      ).sort();
      expect(result).to.deep.equal([
        "/project/a.ts",
        "/project/sub/c.ts",
      ]);
    });
  });

  describe("ts.formatDiagnosticsWithColorAndContext", () => {
    it("should format diagnostics with ANSI color escapes, source snippet, and underline", () => {
      const registry = new DocumentRegistry({
        files: {
          "/main.ts": `const value: number = "not a number";\n`,
        },
        initialHeapSize: 0,
      });
      try {
        const diagnostics = ts.getPreEmitDiagnostics(registry.program);
        expect(diagnostics.length).to.be.greaterThan(0);

        const formatted = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
          getCurrentDirectory: () => "/",
          getCanonicalFileName: fileName => fileName,
          getNewLine: () => "\n",
        });
        expect(formatted).to.include("\u001b[");
        expect(formatted).to.include("main.ts");
        expect(formatted).to.include("TS2322");
        expect(formatted).to.include(`const value: number = "not a number";`);
        expect(formatted).to.include("~~~~~");
      } finally {
        registry.dispose();
      }
    });
  });

  describe("ts.addSyntheticLeadingComment and ts.printNode", () => {
    it("should emit synthetic leading comments when printing a node", () => {
      const node = ts.factory.createVariableStatement(
        undefined,
        ts.factory.createVariableDeclarationList(
          [ts.factory.createVariableDeclaration("answer", undefined, undefined, ts.factory.createNumericLiteral("42"))],
          ts.NodeFlags.Const,
        ),
      );
      ts.addSyntheticLeadingComment(node, ts.SyntaxKind.SingleLineCommentTrivia, " generated", true);
      ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, " block ", true);

      const comments = ts.getSyntheticLeadingComments(node);
      expect(comments?.length).to.equal(2);
      expect(comments?.[0].text).to.equal(" generated");
      expect(comments?.[1].text).to.equal(" block ");

      const printed = ts.printNode(node);
      expect(printed).to.include("// generated");
      expect(printed).to.include("/* block */");
      expect(printed).to.include("const answer = 42;");

      const registry = new DocumentRegistry({ initialHeapSize: 0 });
      try {
        const registryPrinted = registry.printer.printNode(node);
        expect(registryPrinted).to.include("// generated");
        expect(registryPrinted).to.include("/* block */");
        expect(registryPrinted).to.include("const answer = 42;");
      } finally {
        registry.dispose();
      }
    });
  });
});
