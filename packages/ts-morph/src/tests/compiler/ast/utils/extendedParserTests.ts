import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ExtendedParser } from "../../../../compiler/ast/utils";
import { getInfoFromText } from "../../testHelpers";

describe("ExtendedParser", () => {
  // todo: more tests
  describe(nameof(ExtendedParser, "getCompilerForEachChildren"), () => {
    it("should include comment nodes", () => {
      const { sourceFile } = getInfoFromText("//a\nclass Test {} //b\n/*c*/\n/*d*/interface Interface {}\n//e");
      const result = ExtendedParser.getCompilerForEachChildren(sourceFile.compilerNode, sourceFile.compilerNode);
      expect(result.map(r => r.kind)).to.deep.equal([
        SyntaxKind.SingleLineCommentTrivia,
        SyntaxKind.ClassDeclaration,
        SyntaxKind.MultiLineCommentTrivia,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.SingleLineCommentTrivia,
        SyntaxKind.EndOfFileToken,
      ]);
    });
  });

  describe(nameof(ExtendedParser, "getCompilerForEachChildrenWithJsDoc"), () => {
    it("should prepend JSDoc nodes without mutating getCompilerForEachChildren", () => {
      const { sourceFile } = getInfoFromText(`/** doc */\nconst x = 1;`);
      const stmt = sourceFile.getVariableStatements()[0].compilerNode;

      const withoutJsDoc = ExtendedParser.getCompilerForEachChildren(stmt, sourceFile.compilerNode);
      const withJsDoc = ExtendedParser.getCompilerForEachChildrenWithJsDoc(stmt, sourceFile.compilerNode);

      expect(withoutJsDoc.map(n => n.kind)).to.deep.equal([SyntaxKind.VariableDeclarationList]);
      expect(withJsDoc.map(n => n.kind)).to.deep.equal([SyntaxKind.JSDoc, SyntaxKind.VariableDeclarationList]);
    });

    it("should return JSDoc nodes attached to EndOfFileToken", () => {
      const { sourceFile } = getInfoFromText(`/** @import { Foo } from "./bar" */`, { filePath: "test.js" });
      const eof = sourceFile.compilerNode.endOfFileToken;

      const withJsDoc = ExtendedParser.getCompilerForEachChildrenWithJsDoc(eof, sourceFile.compilerNode);
      expect(withJsDoc.map(n => n.kind)).to.deep.equal([SyntaxKind.JSDoc]);
    });

    it("should return the same array when no JSDoc nodes exist", () => {
      const { sourceFile } = getInfoFromText(`class Test {}`);
      const classDecl = sourceFile.getClasses()[0].compilerNode;

      const withoutJsDoc = ExtendedParser.getCompilerForEachChildren(classDecl, sourceFile.compilerNode);
      const withJsDoc = ExtendedParser.getCompilerForEachChildrenWithJsDoc(classDecl, sourceFile.compilerNode);
      expect(withJsDoc).to.equal(withoutJsDoc);
    });
  });
});
