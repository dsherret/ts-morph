import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { IntersectionTypeNode, Node, TypeAliasDeclaration } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("IntersectionTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<IntersectionTypeNode>(text, SyntaxKind.IntersectionType);
  }

  describe(nameof<IntersectionTypeNode>("getTypeNodes"), () => {
    it("should get the type nodes of the intersection type node", () => {
      const { descendant } = getNode("var t: string & number");
      expect(descendant.getTypeNodes().map(t => t.getText())).to.deep.equal(["string", "number"]);
    });
  });

  describe(nameof<IntersectionTypeNode>("getChildSyntaxList"), () => {
    function doTest(text: string, expectedChildren: string[]) {
      const { descendant } = getNode(text);
      const syntaxList = descendant.getChildSyntaxList();
      expect(syntaxList).to.equal(descendant.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList));
      expect(syntaxList!.getChildren().map(child => child.getText())).to.deep.equal(expectedChildren);
      expect(syntaxList!.getParent()).to.equal(descendant);
    }

    it("should get the syntax list of an intersection type", () => {
      doTest("const a: A & B;", ["A", "&", "B"]);
      doTest("type T = & A & B;", ["&", "A", "&", "B"]);
      doTest("type T = { a: string } & { b: number };", ["{ a: string }", "&", "{ b: number }"]);
    });
  });

  describe(nameof<IntersectionTypeNode>("getChildSyntaxListOrThrow"), () => {
    it("should get the intersection type's syntax list without throwing", () => {
      const { descendant } = getNode("const a: A & B;");
      expect(descendant.getChildSyntaxListOrThrow()).to.equal(descendant.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList));
    });
  });

  describe(nameof<IntersectionTypeNode>("addTypeNode"), () => {
    function doTest(
      text: string,
      typeText: string | WriterFunction,
      expectedText: string,
      expectedAddedText: string,
      options?: { useNewLines?: boolean },
    ) {
      const { sourceFile, descendant } = getNode(text);
      const existingTypes = descendant.getTypeNodes();
      const added = descendant.addTypeNode(typeText, options);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(added.getText()).to.equal(expectedAddedText);
      expect(descendant.wasForgotten()).to.be.false;
      for (const existing of existingTypes)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should add to a single-line intersection type", () => {
      doTest("type T = A & B;", "C", "type T = A & B & C;", "C");
    });

    it("should add to a single-line intersection type with a leading ampersand", () => {
      doTest("type T = & A & B;", "C", "type T = & A & B & C;", "C");
      doTest("type T = & A;", "B", "type T = & A & B;", "B");
    });

    it("should add to a multi-line intersection type", () => {
      doTest(
        "type T =\n    & A\n    & B;",
        "C",
        "type T =\n    & A\n    & B\n    & C;",
        "C",
      );
      doTest(
        "type T = A\n    & B;",
        "C",
        "type T = A\n    & B\n    & C;",
        "C",
      );
      doTest(
        "type T = A &\n    B;",
        "C",
        "type T = A &\n    B &\n    C;",
        "C",
      );
      doTest(
        "type T = A &\n    B;",
        "C",
        "type T = A &\n    B &\n    C;",
        "C",
        { useNewLines: true },
      );
      doTest(
        "type T =\n    & A\n    & B;",
        "C // trailing",
        "type T =\n    & A\n    & B\n    & C // trailing\n;",
        "C",
      );
    });

    it("should preserve existing indentation inside a function and with custom indent settings", () => {
      doTest(
        "function f() {\n    type T =\n        & A\n        & B;\n}",
        "C",
        "function f() {\n    type T =\n        & A\n        & B\n        & C;\n}",
        "C",
      );
      const { sourceFile, project, descendant } = getNode("function f() {\n  type T =\n    & A\n    & B;\n}");
      project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
      descendant.addTypeNode("C");
      expect(sourceFile.getFullText()).to.equal("function f() {\n  type T =\n    & A\n    & B\n    & C;\n}");
    });

    it("should support explicit useNewLines option and writer functions", () => {
      doTest("type T = A & B;", "C", "type T = A & B\n    & C;", "C", { useNewLines: true });
      doTest("type T =\n    & A\n    & B;", "C", "type T =\n    & A\n    & B & C;", "C", { useNewLines: false });
      doTest(
        "type T =\n    & A\n    & B;",
        writer => writer.block(() => writer.writeLine("x: number;")),
        "type T =\n    & A\n    & B\n    & {\n        x: number;\n    };",
        "{\n        x: number;\n    }",
      );
    });

    it("should parenthesize unions, function types, constructor types, and conditional types", () => {
      doTest("type T = A & B;", "C | D", "type T = A & B & (C | D);", "(C | D)");
      doTest("type T = A & B;", "(C | D)", "type T = A & B & (C | D);", "(C | D)");
      doTest("type T = A & B;", "C | D // union", "type T = A & B & (C | D) // union\n;", "(C | D)");
      doTest("type T = A & B;", "() => void", "type T = A & B & (() => void);", "(() => void)");
      doTest("type T = A & B;", "new () => Foo", "type T = A & B & (new () => Foo);", "(new () => Foo)");
      doTest("type T = A & B;", "T extends U ? X : Y", "type T = A & B & (T extends U ? X : Y);", "(T extends U ? X : Y)");
      doTest("type T = A & B;", writer => writer.write("C | D"), "type T = A & B & (C | D);", "(C | D)");
      doTest("type T = A & B;", "keyof X", "type T = A & B & keyof X;", "keyof X");
      doTest("type T = A & B | C;", "D | E", "type T = A & B & (D | E) | C;", "(D | E)");
      doTest(
        "type T<X> = X extends (A & B) ? 1 : 2;",
        "infer U extends string",
        "type T<X> = X extends (A & B & (infer U extends string)) ? 1 : 2;",
        "(infer U extends string)",
      );
      doTest("type T = A & B;", "& C", "type T = A & B & (& C);", "(& C)");
      doTest("type T = A & B;", "| C", "type T = A & B & (| C);", "(| C)");
    });

    it("should throw when given empty or whitespace text", () => {
      const { descendant } = getNode("type T = A & B;");
      expect(() => descendant.addTypeNode("")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addTypeNode("   ")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addTypeNode(() => {})).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<IntersectionTypeNode>("addTypeNodes"), () => {
    it("should add multiple type nodes", () => {
      {
        const { sourceFile, descendant } = getNode("type T = A & B;");
        const added = descendant.addTypeNodes(["C", writer => writer.write("D")]);
        expect(sourceFile.getFullText()).to.equal("type T = A & B & C & D;");
        expect(added.map(t => t.getText())).to.deep.equal(["C", "D"]);
      }
      {
        const { sourceFile, descendant } = getNode("type T =\n    & A\n    & B;");
        const added = descendant.addTypeNodes(["C", "D | E"]);
        expect(sourceFile.getFullText()).to.equal("type T =\n    & A\n    & B\n    & C\n    & (D | E);");
        expect(added.map(t => t.getText())).to.deep.equal(["C", "(D | E)"]);
      }
    });

    it("should add type nodes from a writer function", () => {
      const { sourceFile, descendant } = getNode("type T = A & B;");
      const added = descendant.addTypeNodes(writer => writer.write("C & D"));
      expect(sourceFile.getFullText()).to.equal("type T = A & B & C & D;");
      expect(added.map(t => t.getText())).to.deep.equal(["C", "D"]);
    });

    it("should do nothing when given empty inputs", () => {
      const { sourceFile, descendant } = getNode("type T = A & B;");
      expect(descendant.addTypeNodes([])).to.deep.equal([]);
      expect(descendant.addTypeNodes(() => {})).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = A & B;");
    });
  });

  describe(nameof<IntersectionTypeNode>("insertTypeNode"), () => {
    function doTest(
      text: string,
      index: number,
      typeText: string | WriterFunction,
      expectedText: string,
      expectedInsertedText: string,
    ) {
      const { sourceFile, descendant } = getNode(text);
      const existingTypes = descendant.getTypeNodes();
      const inserted = descendant.insertTypeNode(index, typeText);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedInsertedText);
      for (const existing of existingTypes)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should insert at the start, middle, and end", () => {
      doTest("type T = B & C;", 0, "A", "type T = A & B & C;", "A");
      doTest("type T = A & C;", 1, "B", "type T = A & B & C;", "B");
      doTest("type T = A & B;", 2, "C", "type T = A & B & C;", "C");
      doTest("type T = & B & C;", 0, "A", "type T = & A & B & C;", "A");
      doTest("type T =\n    & B\n    & C;", 0, "A", "type T =\n    & A\n    & B\n    & C;", "A");
      doTest("type T =\n    & A\n    & C;", 1, "B", "type T =\n    & A\n    & B\n    & C;", "B");
      doTest("type T = B\n    & C;", 0, "A", "type T = A\n    & B\n    & C;", "A");
    });

    it("should support negative indices and throw for out-of-range indices", () => {
      doTest("type T = A & C;", -1, "B", "type T = A & B & C;", "B");
      const { descendant } = getNode("type T = A & B;");
      expect(() => descendant.insertTypeNode(3, "C")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.insertTypeNode(-3, "C")).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<IntersectionTypeNode>("insertTypeNodes"), () => {
    it("should insert multiple type nodes", () => {
      const { sourceFile, descendant } = getNode("type T = A & D;");
      const inserted = descendant.insertTypeNodes(1, ["B", "C | E"]);
      expect(sourceFile.getFullText()).to.equal("type T = A & B & (C | E) & D;");
      expect(inserted.map(t => t.getText())).to.deep.equal(["B", "(C | E)"]);
    });

    it("should return empty array when given an empty array", () => {
      const { sourceFile, descendant } = getNode("type T = A & B;");
      expect(descendant.insertTypeNodes(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = A & B;");
    });
  });

  describe(nameof<IntersectionTypeNode>("removeTypeNode"), () => {
    it("should throw when only one type node exists", () => {
      const { descendant } = getNode("type T = & A;");
      expect(() => descendant.removeTypeNode(0)).to.throw(errors.InvalidOperationError);
    });

    it("should throw for an out-of-range index", () => {
      const { descendant } = getNode("type T = A & B;");
      expect(() => descendant.removeTypeNode(2)).to.throw(errors.InvalidOperationError);
      expect(() => descendant.removeTypeNode(-3)).to.throw(errors.InvalidOperationError);
    });

    it("should throw when given a type node from another intersection or a forgotten type node", () => {
      const { sourceFile, descendant } = getNode("type T = A & B & E; type U = C & D;");
      const otherIntersection = sourceFile.getDescendantsOfKind(SyntaxKind.IntersectionType)[1];
      expect(() => descendant.removeTypeNode(otherIntersection.getTypeNodes()[0])).to.throw(errors.InvalidOperationError);
      const removed = descendant.getTypeNodes()[0];
      descendant.removeTypeNode(removed);
      expect(() => descendant.removeTypeNode(removed)).to.throw(errors.InvalidOperationError);
    });

    describe("keeping intersection (3+ types)", () => {
      function doTest(text: string, index: number, expectedText: string) {
        const { sourceFile, descendant } = getNode(text);
        const typeNodes = descendant.getTypeNodes();
        const target = typeNodes[index < 0 ? typeNodes.length + index : index];
        const remaining = typeNodes.filter(t => t !== target);
        const result = descendant.removeTypeNode(index);
        expect(result).to.equal(descendant);
        expect(descendant.wasForgotten()).to.be.false;
        expect(target.wasForgotten()).to.be.true;
        expect(remaining.every(t => !t.wasForgotten())).to.be.true;
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove from single-line and multi-line intersections", () => {
        doTest("type T = A & B & C;", 0, "type T = B & C;");
        doTest("type T = A & B & C;", 1, "type T = A & C;");
        doTest("type T = A & B & C;", 2, "type T = A & B;");
        doTest("type T = & A & B & C;", 0, "type T = & B & C;");
        doTest("type T =\n    & A\n    & B\n    & C;", 0, "type T =\n    & B\n    & C;");
        doTest("type T =\n    & A\n    & B\n    & C;", 1, "type T =\n    & A\n    & C;");
        doTest("type T =\n    & A\n    & B\n    & C;", 2, "type T =\n    & A\n    & B;");
        doTest("type T = A\n    & B\n    & C;", 0, "type T = B\n    & C;");
        doTest("type T = A &\n    B &\n    C;", 1, "type T = A &\n    C;");
        doTest("type T =\n    & A\n    & B // keep me\n    & C;", 2, "type T =\n    & A\n    & B // keep me\n;");
      });

      it("should remove by TypeNode reference", () => {
        const { sourceFile, descendant } = getNode("type T = A & B & C;");
        const b = descendant.getTypeNodes()[1];
        const result = descendant.removeTypeNode(b);
        expect(result).to.equal(descendant);
        expect(b.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("type T = A & C;");
      });
    });

    describe("collapsing to a single type (2 types)", () => {
      function doCollapseTest(text: string, index: number, expectedText: string, expectedRemainingText: string) {
        const { sourceFile, descendant } = getNode(text);
        const parent = descendant.getParentOrThrow();
        const typeNodes = descendant.getTypeNodes();
        const resolvedIndex = index < 0 ? 2 + index : index;
        const removed = typeNodes[resolvedIndex];
        const surviving = typeNodes[resolvedIndex === 0 ? 1 : 0];
        const result = descendant.removeTypeNode(index);
        expect(sourceFile.getFullText()).to.equal(expectedText);
        expect(descendant.wasForgotten()).to.be.true;
        expect(removed.wasForgotten()).to.be.true;
        expect(parent.wasForgotten()).to.be.false;
        expect(surviving.wasForgotten()).to.be.false;
        expect(result).to.equal(surviving);
        expect(result.wasForgotten()).to.be.false;
        expect(result.getText()).to.equal(expectedRemainingText);
        return { sourceFile, result };
      }

      it("should collapse a 2-type intersection cleanly", () => {
        const { sourceFile, result } = doCollapseTest("type T = A & B;", 0, "type T = B;", "B");
        expect(Node.isIntersectionTypeNode(result)).to.be.false;
        expect((sourceFile.getStatements()[0] as TypeAliasDeclaration).getTypeNodeOrThrow()).to.equal(result);
        doCollapseTest("type T = A & B;", 1, "type T = A;", "A");
        doCollapseTest("type T = & A & B;", 0, "type T = B;", "B");
        doCollapseTest("type T = & A & B;", 1, "type T = A;", "A");
        doCollapseTest("type T =\n    & A\n    & B;", 0, "type T =\n    B;", "B");
      });

      it("should collapse an intersection nested inside a union type", () => {
        const { sourceFile, result } = doCollapseTest("type T = A | B & C;", 0, "type T = A | C;", "C");
        const union = (sourceFile.getStatements()[0] as TypeAliasDeclaration).getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.UnionType);
        expect(union.getTypeNodes().map(t => t.getText())).to.deep.equal(["A", "C"]);
        expect(union.getTypeNodes()[1]).to.equal(result);
      });

      it("should collapse when removing by TypeNode reference", () => {
        const { sourceFile, descendant } = getNode("type T = A & B;");
        const [a, b] = descendant.getTypeNodes();
        const result = descendant.removeTypeNode(a);
        expect(sourceFile.getFullText()).to.equal("type T = B;");
        expect(descendant.wasForgotten()).to.be.true;
        expect(a.wasForgotten()).to.be.true;
        expect(result).to.equal(b);
        expect(b.wasForgotten()).to.be.false;
        expect(result.getText()).to.equal("B");
      });
    });
  });
});
