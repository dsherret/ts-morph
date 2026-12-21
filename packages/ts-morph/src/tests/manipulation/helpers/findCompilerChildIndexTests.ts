import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { findCompilerChildIndex } from "../../../manipulation/helpers";
import { Project } from "../../../Project";

describe("findCompilerChildIndex", () => {
  it("should find child indices in small and large child arrays including comments and omitted expressions", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });

    // small array (<= 16)
    const smallSf = project.createSourceFile("/small.ts", "const a = 1;\nconst b = 2;\nconst c = 3;");
    const smallChildren = smallSf.getChildSyntaxListOrThrow()._getCompilerChildren();
    for (let i = 0; i < smallChildren.length; i++)
      expect(findCompilerChildIndex(smallChildren, smallChildren[i])).to.equal(i);

    // large array (> 16) with comment nodes
    const lines: string[] = [];
    for (let i = 0; i < 30; i++) {
      if (i % 5 === 0)
        lines.push(`// comment ${i}`);
      lines.push(`const v${i} = ${i};`);
    }
    const largeSf = project.createSourceFile("/large.ts", lines.join("\n"));
    const largeChildren = largeSf.getChildSyntaxListOrThrow()._getCompilerChildren();
    expect(largeChildren.length).to.be.greaterThan(16);
    for (let i = 0; i < largeChildren.length; i++)
      expect(findCompilerChildIndex(largeChildren, largeChildren[i])).to.equal(i);
    expect(findCompilerChildIndex(largeChildren, smallChildren[0])).to.equal(-1);

    // large array with zero-width OmittedExpression nodes sharing end positions
    const arraySf = project.createSourceFile("/arr.ts", `const arr = [${",".repeat(25)}1];`);
    const arrayLit = arraySf.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
    const arrayChildren = arrayLit.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList)._getCompilerChildren();
    expect(arrayChildren.length).to.be.greaterThan(16);
    for (let i = 0; i < arrayChildren.length; i++)
      expect(findCompilerChildIndex(arrayChildren, arrayChildren[i])).to.equal(i);
  });
});
