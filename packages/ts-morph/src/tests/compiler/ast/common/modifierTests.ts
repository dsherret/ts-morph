import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Modifier, Node } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("Modifier", () => {
  describe("#remove", () => {
    it("should remove an ExportKeyword when it is the only modifier", () => {
      const { sourceFile } = getInfoFromText("export function foo() {}");
      const exportKeyword = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ExportKeyword);
      expect(Node.isModifier(exportKeyword)).to.be.true;
      if (exportKeyword.isKind(SyntaxKind.ExportKeyword))
        exportKeyword.remove();

      expect(exportKeyword.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("function foo() {}");
    });

    it("should remove a DeclareKeyword when it is the only modifier", () => {
      const { sourceFile } = getInfoFromText("declare function foo(): void;");
      const declareKeyword = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.DeclareKeyword);
      expect(Node.isModifier(declareKeyword)).to.be.true;
      if (declareKeyword.isKind(SyntaxKind.DeclareKeyword))
        declareKeyword.remove();

      expect(declareKeyword.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("function foo(): void;");
    });

    it("should remove ExportKeyword while keeping DeclareKeyword", () => {
      const { sourceFile } = getInfoFromText("export declare class Foo {}");
      const exportKeyword = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ExportKeyword);
      exportKeyword.remove();

      expect(exportKeyword.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("declare class Foo {}");
    });

    it("should remove DeclareKeyword while keeping ExportKeyword", () => {
      const { sourceFile } = getInfoFromText("export declare class Foo {}");
      const declareKeyword = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.DeclareKeyword);
      declareKeyword.remove();

      expect(declareKeyword.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("export class Foo {}");
    });
  });
});
