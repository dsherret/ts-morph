import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Node, TypeAliasDeclaration, UnionTypeNode } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("UnionTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<UnionTypeNode>(text, SyntaxKind.UnionType);
  }

  describe(nameof<UnionTypeNode>("getTypeNodes"), () => {
    it("should get the type nodes of the union type nodes", () => {
      const { descendant } = getNode("var t: string | number");
      expect(descendant.getTypeNodes().map(t => t.getText())).to.deep.equal(["string", "number"]);
    });
  });

  describe(nameof<UnionTypeNode>("getChildSyntaxList"), () => {
    function doTest(text: string, expectedChildren: string[]) {
      const { descendant } = getNode(text);
      const syntaxList = descendant.getChildSyntaxList();
      expect(syntaxList).to.equal(descendant.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList));
      expect(syntaxList!.getChildren().map(child => child.getText())).to.deep.equal(expectedChildren);
      expect(syntaxList!.getParent()).to.equal(descendant);
    }

    it("should get the syntax list of a union type", () => {
      doTest("const a: string | undefined;", ["string", "|", "undefined"]);
    });

    it("should get the syntax list with a leading pipe", () => {
      doTest("type T = | string | number;", ["|", "string", "|", "number"]);
    });

    it("should get the syntax list of a single type with a leading pipe", () => {
      doTest("type T = | string;", ["|", "string"]);
    });

    it("should get all types with comments and newlines", () => {
      doTest("type T = string /* first */\n | number\n | undefined;", ["string", "|", "number", "|", "undefined"]);
    });

    it("should get the union's syntax list instead of a type literal's syntax list", () => {
      doTest("type T = { value: string } | { value: number };", ["{ value: string }", "|", "{ value: number }"]);
    });

    it("should get the outer union's syntax list when a type contains a union", () => {
      doTest("type T = (string | number) | undefined;", ["(string | number)", "|", "undefined"]);
    });
  });

  describe(nameof<UnionTypeNode>("getChildSyntaxListOrThrow"), () => {
    it("should get the union type's syntax list without throwing", () => {
      const { descendant } = getNode("const a: string | undefined;");
      expect(descendant.getChildSyntaxListOrThrow()).to.equal(descendant.getFirstChildByKindOrThrow(SyntaxKind.SyntaxList));
    });
  });

  describe(nameof<UnionTypeNode>("addTypeNode"), () => {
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

    it("should add to a single-line union type", () => {
      doTest("type T = A | B;", "C", "type T = A | B | C;", "C");
    });

    it("should add to a single-line union type with a leading pipe", () => {
      doTest("type T = | A | B;", "C", "type T = | A | B | C;", "C");
      doTest("type T = | A;", "B", "type T = | A | B;", "B");
    });

    it("should add to a multi-line union type with a leading pipe", () => {
      doTest(
        "type T =\n    | A\n    | B;",
        "C",
        "type T =\n    | A\n    | B\n    | C;",
        "C",
      );
      doTest(
        "type T =\n    | A;",
        "B",
        "type T =\n    | A\n    | B;",
        "B",
      );
    });

    it("should add to a multi-line union type without a leading pipe", () => {
      doTest(
        "type T = A\n    | B;",
        "C",
        "type T = A\n    | B\n    | C;",
        "C",
      );
    });

    it("should add to a multi-line union type with trailing pipes", () => {
      doTest(
        "type T = A |\n    B;",
        "C",
        "type T = A |\n    B |\n    C;",
        "C",
      );
      doTest(
        "type T = A |\n    B;",
        "C",
        "type T = A |\n    B |\n    C;",
        "C",
        { useNewLines: true },
      );
      doTest(
        "type T = A |\n    B /* comment */;",
        "C",
        "type T = A |\n    B /* comment */ |\n    C;",
        "C",
      );
      doTest(
        "type T = A |\n    B // comment\n;",
        "C",
        "type T = A |\n    B | // comment\n    C\n;",
        "C",
      );
    });

    it("should preserve existing indentation inside a function and with custom indent settings", () => {
      doTest(
        "function f() {\n    type T =\n        | A\n        | B;\n}",
        "C",
        "function f() {\n    type T =\n        | A\n        | B\n        | C;\n}",
        "C",
      );
      {
        const { sourceFile, project, descendant } = getNode("function f() {\n  type T =\n    | A\n    | B;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        descendant.addTypeNode("C");
        expect(sourceFile.getFullText()).to.equal("function f() {\n  type T =\n    | A\n    | B\n    | C;\n}");
      }
      {
        const { sourceFile, project, descendant } = getNode("function f() {\n\ttype T =\n\t\t| A\n\t\t| B;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.Tab });
        descendant.addTypeNode("C");
        expect(sourceFile.getFullText()).to.equal("function f() {\n\ttype T =\n\t\t| A\n\t\t| B\n\t\t| C;\n}");
      }
    });

    it("should support explicit useNewLines option", () => {
      doTest("type T = A | B;", "C", "type T = A | B\n    | C;", "C", { useNewLines: true });
      doTest("type T =\n    | A\n    | B;", "C", "type T =\n    | A\n    | B | C;", "C", { useNewLines: false });
    });

    it("should support a writer function including multi-line object types", () => {
      doTest("type T = A | B;", writer => writer.write("C"), "type T = A | B | C;", "C");
      doTest(
        "type T =\n    | A\n    | B;",
        writer => writer.block(() => writer.writeLine("x: number;")),
        "type T =\n    | A\n    | B\n    | {\n        x: number;\n    };",
        "{\n        x: number;\n    }",
      );
    });

    it("should parenthesize lower-precedence types when needed and leave higher-precedence types unwrapped", () => {
      doTest("type T = A | B;", "() => void", "type T = A | B | (() => void);", "(() => void)");
      doTest("type T = A | B;", "new () => Foo", "type T = A | B | (new () => Foo);", "(new () => Foo)");
      doTest("type T = A | B;", "T extends U ? X : Y", "type T = A | B | (T extends U ? X : Y);", "(T extends U ? X : Y)");
      doTest("type T = A | B;", "(() => void)", "type T = A | B | (() => void);", "(() => void)");
      doTest("type T = A | B;", "C & D", "type T = A | B | C & D;", "C & D");
      doTest("type T = A | B;", "() => void // fn", "type T = A | B | (() => void) // fn\n;", "(() => void)");
      doTest(
        "type T<X> = X extends (A | B) ? 1 : 2;",
        "infer U extends string",
        "type T<X> = X extends (A | B | (infer U extends string)) ? 1 : 2;",
        "(infer U extends string)",
      );
      doTest("type T<X> = X extends (A | B) ? 1 : 2;", "infer U", "type T<X> = X extends (A | B | infer U) ? 1 : 2;", "infer U");
      doTest("type T = A | B;", "| C", "type T = A | B | (| C);", "(| C)");
      doTest("type T = A | B;", "| C | D", "type T = A | B | (| C | D);", "(| C | D)");
      doTest("type T = A | B;", "& C", "type T = A | B | (& C);", "(& C)");
    });

    it("should preserve comments around existing types and handle trailing single-line comments in multi-line unions", () => {
      doTest("type T = A | B /* comment */;", "C", "type T = A | B /* comment */ | C;", "C");
      doTest(
        "type T =\n    | A\n    | B // comment\n;",
        "C",
        "type T =\n    | A\n    | B // comment\n    | C\n;",
        "C",
      );
      doTest(
        "type T =\n    | A\n    | B;",
        "C // trailing",
        "type T =\n    | A\n    | B\n    | C // trailing\n;",
        "C",
      );
      doTest(
        "type T = (\n    | A\n    | B)[];",
        "C // trailing",
        "type T = (\n    | A\n    | B\n    | C // trailing\n)[];",
        "C",
      );
      doTest(
        "type T = A |\n    B;",
        "C // trailing",
        "type T = A |\n    B |\n    C // trailing\n;",
        "C",
      );
    });

    it("should throw when given empty or whitespace text", () => {
      const { descendant } = getNode("type T = A | B;");
      expect(() => descendant.addTypeNode("")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addTypeNode("   ")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addTypeNode(() => {})).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<UnionTypeNode>("addTypeNodes"), () => {
    it("should add multiple type nodes", () => {
      {
        const { sourceFile, descendant } = getNode("type T = A | B;");
        const added = descendant.addTypeNodes(["C", writer => writer.write("D")]);
        expect(sourceFile.getFullText()).to.equal("type T = A | B | C | D;");
        expect(added.map(t => t.getText())).to.deep.equal(["C", "D"]);
      }
      {
        const { sourceFile, descendant } = getNode("type T =\n    | A\n    | B;");
        const added = descendant.addTypeNodes(["C", "D"]);
        expect(sourceFile.getFullText()).to.equal("type T =\n    | A\n    | B\n    | C\n    | D;");
        expect(added.map(t => t.getText())).to.deep.equal(["C", "D"]);
      }
    });

    it("should add type nodes from a writer function", () => {
      const { sourceFile, descendant } = getNode("type T = A | B;");
      const added = descendant.addTypeNodes(writer => writer.write("C | D"));
      expect(sourceFile.getFullText()).to.equal("type T = A | B | C | D;");
      expect(added.map(t => t.getText())).to.deep.equal(["C", "D"]);
    });

    it("should do nothing when given empty inputs", () => {
      const { sourceFile, descendant } = getNode("type T = A | B;");
      expect(descendant.addTypeNodes([])).to.deep.equal([]);
      expect(descendant.addTypeNodes(() => {})).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = A | B;");
    });
  });

  describe(nameof<UnionTypeNode>("insertTypeNode"), () => {
    function doTest(
      text: string,
      index: number,
      typeText: string | WriterFunction,
      expectedText: string,
      expectedInsertedText: string,
      options?: { useNewLines?: boolean },
    ) {
      const { sourceFile, descendant } = getNode(text);
      const existingTypes = descendant.getTypeNodes();
      const inserted = descendant.insertTypeNode(index, typeText, options);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedInsertedText);
      for (const existing of existingTypes)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should insert at the start, middle, and end", () => {
      doTest("type T = B | C;", 0, "A", "type T = A | B | C;", "A");
      doTest("type T = A | C;", 1, "B", "type T = A | B | C;", "B");
      doTest("type T = A | B;", 2, "C", "type T = A | B | C;", "C");
    });

    it("should insert with a leading pipe", () => {
      doTest("type T = | B | C;", 0, "A", "type T = | A | B | C;", "A");
      doTest("type T = | A | C;", 1, "B", "type T = | A | B | C;", "B");
      doTest("type T = | B;", 0, "A", "type T = | A | B;", "A");
      doTest("type T = | /* comment */ B | C;", 0, "A", "type T = | A | /* comment */ B | C;", "A");
    });

    it("should insert into multi-line union types", () => {
      doTest(
        "type T =\n    | B\n    | C;",
        0,
        "A",
        "type T =\n    | A\n    | B\n    | C;",
        "A",
      );
      doTest(
        "type T =\n    | A\n    | C;",
        1,
        "B",
        "type T =\n    | A\n    | B\n    | C;",
        "B",
      );
      doTest(
        "type T = B\n    | C;",
        0,
        "A",
        "type T = A\n    | B\n    | C;",
        "A",
      );
      doTest(
        "type T = A\n    | C;",
        1,
        "B",
        "type T = A\n    | B\n    | C;",
        "B",
      );
      doTest(
        "type T = B |\n    C;",
        0,
        "A",
        "type T = A |\n    B |\n    C;",
        "A",
      );
      doTest(
        "type T = A |\n    C;",
        1,
        "B",
        "type T = A |\n    B |\n    C;",
        "B",
      );
    });

    it("should support negative indices", () => {
      doTest("type T = A | C;", -1, "B", "type T = A | B | C;", "B");
      doTest("type T = B | C;", -2, "A", "type T = A | B | C;", "A");
    });

    it("should throw for an out-of-range index", () => {
      const { descendant } = getNode("type T = A | B;");
      expect(() => descendant.insertTypeNode(3, "C")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.insertTypeNode(-3, "C")).to.throw(errors.InvalidOperationError);
    });

    it("should preserve comments around inserted types", () => {
      doTest(
        "type T =\n    | A // one\n    | C;",
        1,
        "B",
        "type T =\n    | A // one\n    | B\n    | C;",
        "B",
      );
      doTest(
        "type T = A /* one */ | C;",
        1,
        "B",
        "type T = A /* one */ | B | C;",
        "B",
      );
      doTest(
        "type T = A | B;",
        0,
        "C // first",
        "type T = C // first\n    | A | B;",
        "C",
      );
      doTest(
        "type T = A |\n    B;",
        0,
        "C // first",
        "type T = C // first\n    | A |\n    B;",
        "C",
      );
      doTest(
        "type T = A | // comment on A\n    C;",
        1,
        "B",
        "type T = A | // comment on A\n    B |\n    C;",
        "B",
      );
      doTest(
        "type T = A /* comment on A */ |\n    C;",
        1,
        "B",
        "type T = A /* comment on A */ |\n    B |\n    C;",
        "B",
      );
    });
  });

  describe(nameof<UnionTypeNode>("insertTypeNodes"), () => {
    it("should insert multiple type nodes at start, middle, and end", () => {
      {
        const { sourceFile, descendant } = getNode("type T = C | D;");
        const inserted = descendant.insertTypeNodes(0, ["A", "B"]);
        expect(sourceFile.getFullText()).to.equal("type T = A | B | C | D;");
        expect(inserted.map(t => t.getText())).to.deep.equal(["A", "B"]);
      }
      {
        const { sourceFile, descendant } = getNode("type T =\n    | C\n    | D;");
        const inserted = descendant.insertTypeNodes(0, ["A", "B"]);
        expect(sourceFile.getFullText()).to.equal("type T =\n    | A\n    | B\n    | C\n    | D;");
        expect(inserted.map(t => t.getText())).to.deep.equal(["A", "B"]);
      }
      {
        const { sourceFile, descendant } = getNode("type T = A\n    | D;");
        const inserted = descendant.insertTypeNodes(1, ["B", "C"]);
        expect(sourceFile.getFullText()).to.equal("type T = A\n    | B\n    | C\n    | D;");
        expect(inserted.map(t => t.getText())).to.deep.equal(["B", "C"]);
      }
    });

    it("should return empty array when given an empty array", () => {
      const { sourceFile, descendant } = getNode("type T = A | B;");
      expect(descendant.insertTypeNodes(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = A | B;");
    });
  });

  describe(nameof<UnionTypeNode>("removeTypeNode"), () => {
    it("should throw when only one type node exists", () => {
      const { descendant } = getNode("type T = | A;");
      expect(() => descendant.removeTypeNode(0)).to.throw(errors.InvalidOperationError);
    });

    it("should throw for an out-of-range index", () => {
      const { descendant } = getNode("type T = A | B;");
      expect(() => descendant.removeTypeNode(2)).to.throw(errors.InvalidOperationError);
      expect(() => descendant.removeTypeNode(-3)).to.throw(errors.InvalidOperationError);
    });

    it("should throw when given a type node from another union or a forgotten type node", () => {
      const { sourceFile, descendant } = getNode("type T = A | B | E; type U = C | D;");
      const otherUnion = sourceFile.getDescendantsOfKind(SyntaxKind.UnionType)[1];
      expect(() => descendant.removeTypeNode(otherUnion.getTypeNodes()[0])).to.throw(errors.InvalidOperationError);
      const removed = descendant.getTypeNodes()[0];
      descendant.removeTypeNode(removed);
      expect(() => descendant.removeTypeNode(removed)).to.throw(errors.InvalidOperationError);
    });

    describe("keeping union (3+ types)", () => {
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

      it("should remove from a single-line union", () => {
        doTest("type T = A | B | C;", 0, "type T = B | C;");
        doTest("type T = A | B | C;", 1, "type T = A | C;");
        doTest("type T = A | B | C;", 2, "type T = A | B;");
        doTest("type T = A | B | C;", -1, "type T = A | B;");
      });

      it("should remove from a single-line union with a leading pipe", () => {
        doTest("type T = | A | B | C;", 0, "type T = | B | C;");
        doTest("type T = | A | B | C;", 1, "type T = | A | C;");
        doTest("type T = | A | B | C;", 2, "type T = | A | B;");
      });

      it("should remove from a multi-line union with a leading pipe", () => {
        doTest("type T =\n    | A\n    | B\n    | C;", 0, "type T =\n    | B\n    | C;");
        doTest("type T =\n    | A\n    | B\n    | C;", 1, "type T =\n    | A\n    | C;");
        doTest("type T =\n    | A\n    | B\n    | C;", 2, "type T =\n    | A\n    | B;");
      });

      it("should remove from a multi-line union without a leading pipe", () => {
        doTest("type T = A\n    | B\n    | C;", 0, "type T = B\n    | C;");
        doTest("type T = A\n    | B\n    | C;", 1, "type T = A\n    | C;");
        doTest("type T = A\n    | B\n    | C;", 2, "type T = A\n    | B;");
      });

      it("should remove from a multi-line union with trailing pipes", () => {
        doTest("type T = A |\n    B |\n    C;", 0, "type T = B |\n    C;");
        doTest("type T = A |\n    B |\n    C;", 1, "type T = A |\n    C;");
        doTest("type T = A |\n    B |\n    C;", 2, "type T = A |\n    B;");
      });

      it("should preserve a newline when removing the last member after a single-line comment", () => {
        doTest(
          "type T =\n    | A\n    | B // keep me\n    | C;",
          2,
          "type T =\n    | A\n    | B // keep me\n;",
        );
        doTest(
          "type T = (\n    | A\n    | B // keep me\n    | C)[];",
          2,
          "type T = (\n    | A\n    | B // keep me\n)[];",
        );
        doTest(
          "function f() {\n    type T = (\n        | A\n        | B // keep me\n        | C)[];\n}",
          2,
          "function f() {\n    type T = (\n        | A\n        | B // keep me\n    )[];\n}",
        );
        doTest(
          "type T =\n    | A\n    | B // keep me\n    | C\n;",
          2,
          "type T =\n    | A\n    | B // keep me\n;",
        );
      });

      it("should remove by TypeNode reference", () => {
        const { sourceFile, descendant } = getNode("type T = A | B | C;");
        const b = descendant.getTypeNodes()[1];
        const result = descendant.removeTypeNode(b);
        expect(result).to.equal(descendant);
        expect(b.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("type T = A | C;");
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

      it("should collapse a 2-type union to the remaining single type", () => {
        const { sourceFile, result } = doCollapseTest("type T = A | B;", 0, "type T = B;", "B");
        expect(Node.isUnionTypeNode(result)).to.be.false;
        expect((sourceFile.getStatements()[0] as TypeAliasDeclaration).getTypeNodeOrThrow()).to.equal(result);
        doCollapseTest("type T = A | B;", 1, "type T = A;", "A");
        doCollapseTest("type T = A | B;", -1, "type T = A;", "A");
      });

      it("should strip any leading pipe when collapsing a 2-type union", () => {
        doCollapseTest("type T = | A | B;", 0, "type T = B;", "B");
        doCollapseTest("type T = | A | B;", 1, "type T = A;", "A");
        doCollapseTest("type T =\n    | A\n    | B;", 0, "type T =\n    B;", "B");
        doCollapseTest("type T = A\n    | B;", 0, "type T = B;", "B");
      });

      it("should preserve comments on the remaining type", () => {
        doCollapseTest("type T = A | /* keep */ B;", 0, "type T = /* keep */ B;", "B");
        doCollapseTest("type T = | /* keep */ A | B;", 1, "type T = /* keep */ A;", "A");
        doCollapseTest("type T = /* lead */ A | B;", 1, "type T = /* lead */ A;", "A");
      });

      it("should not merge tokens when leading pipe directly followed a keyword", () => {
        doCollapseTest("type T<X> = X extends| A | B ? 1 : 2;", 0, "type T<X> = X extends B ? 1 : 2;", "B");
      });

      it("should collapse cleanly inside parenthesized types, tuples, function return types, conditional types, and when remaining is an intersection", () => {
        doCollapseTest("type T = (A | B)[];", 0, "type T = (B)[];", "B");
        doCollapseTest("type T = [A | B, C];", 0, "type T = [B, C];", "B");
        doCollapseTest("type T = () => A | B;", 0, "type T = () => B;", "B");
        doCollapseTest("type T<X> = X extends A | B ? 1 : 2;", 0, "type T<X> = X extends B ? 1 : 2;", "B");
        const { result } = doCollapseTest("type T = A | B & C;", 0, "type T = B & C;", "B & C");
        expect(Node.isIntersectionTypeNode(result)).to.be.true;
      });

      it("should collapse when removing by TypeNode reference and preserve surviving descendants", () => {
        const { sourceFile, descendant } = getNode("type T = A | B & C;");
        const [a, intersection] = descendant.getTypeNodes();
        const [b, c] = intersection.asKindOrThrow(SyntaxKind.IntersectionType).getTypeNodes();
        const result = descendant.removeTypeNode(a);
        expect(sourceFile.getFullText()).to.equal("type T = B & C;");
        expect(descendant.wasForgotten()).to.be.true;
        expect(a.wasForgotten()).to.be.true;
        expect(result).to.equal(intersection);
        expect(intersection.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(c.wasForgotten()).to.be.false;
        expect(result.getText()).to.equal("B & C");
      });
    });
  });
});
