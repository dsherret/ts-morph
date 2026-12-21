import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { getParentSyntaxList } from "../../../utils";
import { getInfoFromText } from "../../compiler/testHelpers";

describe("getParentSyntaxList", () => {
  it("should return undefined for EndOfFileToken and SyntaxList nodes", () => {
    const { sourceFile } = getInfoFromText("const a = 1;");
    const eof = sourceFile.getFirstChildByKindOrThrow(SyntaxKind.EndOfFileToken);
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    expect(getParentSyntaxList(eof.compilerNode, sourceFile.compilerNode)).to.be.undefined;
    expect(getParentSyntaxList(syntaxList.compilerNode, sourceFile.compilerNode)).to.be.undefined;
  });

  it("should find the parent syntax list for statements and JSDoc-annotated class members", () => {
    const { sourceFile } = getInfoFromText("/** doc */\nexport class C {\n  /** member doc */\n  a = 1;\n  b() {}\n}");
    const cls = sourceFile.getClassOrThrow("C");
    const prop = cls.getPropertyOrThrow("a");
    const method = cls.getMethodOrThrow("b");
    const modifier = cls.getModifiers()[0];

    expect(getParentSyntaxList(cls.compilerNode, sourceFile.compilerNode)).to.equal(sourceFile.getChildSyntaxListOrThrow().compilerNode);
    expect(getParentSyntaxList(modifier.compilerNode, sourceFile.compilerNode)).to.equal(modifier.getParentSyntaxListOrThrow().compilerNode);
    expect(getParentSyntaxList(prop.compilerNode, sourceFile.compilerNode)).to.equal(cls.getChildSyntaxListOrThrow().compilerNode);
    expect(getParentSyntaxList(method.compilerNode, sourceFile.compilerNode)).to.equal(cls.getChildSyntaxListOrThrow().compilerNode);
  });
});
