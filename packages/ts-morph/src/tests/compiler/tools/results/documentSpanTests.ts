import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { DocumentSpan } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("DocumentSpan", () => {
  describe(nameof<DocumentSpan>("getNode"), () => {
    it("should match the node with width equal to the span length even when an ancestor width equals start + length", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      // `a` in `a.toString()` is at start 11 with length 1 (end 12), while `a.toString()` also starts at 11 with width 12
      const sourceFile = project.createSourceFile("test.ts", "let a = 1;\na.toString()");
      const refNodes = sourceFile.getVariableDeclarationOrThrow("a").findReferencesAsNodes();
      expect(refNodes.length).to.equal(1);
      expect(refNodes[0].getKind()).to.equal(SyntaxKind.Identifier);
      expect(refNodes[0].getText()).to.equal("a");
    });

    it("should return a multi-token node matching the span start and length", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "const x = { a: 1 };");
      const objLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
      const docSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: {
          start: objLiteral.getStart(),
          length: objLiteral.getWidth(),
        },
      });
      expect(docSpan.getNode()).to.equal(objLiteral);
    });

    it("should fall back to the deepest node when the span does not match a node's exact start and width", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "const x = 'hello';");
      const stringLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.StringLiteral);
      const docSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: {
          start: stringLiteral.getStart() + 1,
          length: 5,
        },
      });
      expect(docSpan.getNode()).to.equal(stringLiteral);
    });
  });
});
