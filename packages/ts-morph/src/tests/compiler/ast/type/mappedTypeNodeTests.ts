import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { MappedTypeNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("MappedTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<MappedTypeNode>(text, SyntaxKind.MappedType);
  }

  describe(nameof<MappedTypeNode>("getNameTypeNode"), () => {
    it("should get undefined where there's no name", () => {
      const { descendant } = getNode("type MappedExample<T> = { -readonly [Prop in keyof T]: T[Prop]; };");
      expect(descendant.getNameTypeNode()).to.be.undefined;
      expect(() => descendant.getNameTypeNodeOrThrow()).to.throw();
    });

    it("should get the name type node where there's a name", () => {
      const { descendant } = getNode("type Getters<Type> = {[Property in keyof Type as `get${Capitalize<string & Property>}`]: () => Type[Property]};");
      expect(descendant.getNameTypeNode()!.getText()).to.equal("`get${Capitalize<string & Property>}`");
      expect(descendant.getNameTypeNodeOrThrow().getText()).to.equal("`get${Capitalize<string & Property>}`");
    });
  });

  describe(nameof<MappedTypeNode>("setNameTypeNode"), () => {
    function doTest(text: string, newNameType: string | WriterFunction, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const typeParam = descendant.getTypeParameter();
      const valueType = descendant.getTypeNode();
      const result = descendant.setNameTypeNode(newNameType);
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.wasForgotten()).to.be.false;
      expect(typeParam.wasForgotten()).to.be.false;
      if (valueType != null)
        expect(valueType.wasForgotten()).to.be.false;
    }

    it("should insert an as clause when none exists", () => {
      doTest(
        "type M<T> = { [K in keyof T]: T[K]; };",
        "NewKey",
        "type M<T> = { [K in keyof T as NewKey]: T[K]; };",
      );
      doTest(
        "type M<T> = { [ K in keyof T ]: T[K]; };",
        "`get${Capitalize<string & K>}`",
        "type M<T> = { [ K in keyof T as `get${Capitalize<string & K>}` ]: T[K]; };",
      );
      doTest(
        "type M<T> = {\n    [K in keyof T]: T[K];\n};",
        writer => writer.write("Exclude<K, \"id\">"),
        "type M<T> = {\n    [K in keyof T as Exclude<K, \"id\">]: T[K];\n};",
      );
    });

    it("should replace an existing name type node and no-op when unchanged", () => {
      doTest(
        "type M<T> = { [K in keyof T as OldKey]: T[K]; };",
        "NewKey",
        "type M<T> = { [K in keyof T as NewKey]: T[K]; };",
      );
      doTest(
        "type M<T> = { [K in keyof T as OldKey]: T[K]; };",
        "`prefix_${string & K}`",
        "type M<T> = { [K in keyof T as `prefix_${string & K}`]: T[K]; };",
      );
      doTest(
        "type M<T> = { [K in keyof T as Same]: T[K]; };",
        "Same",
        "type M<T> = { [K in keyof T as Same]: T[K]; };",
      );
    });

    it("should remove the name type node when given empty or whitespace text", () => {
      doTest(
        "type M<T> = { [K in keyof T as OldKey]: T[K]; };",
        "",
        "type M<T> = { [K in keyof T]: T[K]; };",
      );
      doTest(
        "type M<T> = { [K in keyof T as OldKey]: T[K]; };",
        "   ",
        "type M<T> = { [K in keyof T]: T[K]; };",
      );
      doTest(
        "type M<T> = { [K in keyof T]: T[K]; };",
        "",
        "type M<T> = { [K in keyof T]: T[K]; };",
      );
    });
  });

  describe(nameof<MappedTypeNode>("removeNameTypeNode"), () => {
    it("should remove an existing name type node and preserve leading comments", () => {
      {
        const { sourceFile, descendant } = getNode("type M<T> = { [K in keyof T as NewKey]?: T[K]; };");
        const typeParam = descendant.getTypeParameter();
        const result = descendant.removeNameTypeNode();
        expect(result).to.equal(descendant);
        expect(sourceFile.getFullText()).to.equal("type M<T> = { [K in keyof T]?: T[K]; };");
        expect(descendant.getNameTypeNode()).to.be.undefined;
        expect(typeParam.wasForgotten()).to.be.false;
      }
      {
        const { sourceFile, descendant } = getNode("type M<T> = { [K in keyof T /* keep */ as NewKey]: T[K]; };");
        descendant.removeNameTypeNode();
        expect(sourceFile.getFullText()).to.equal("type M<T> = { [K in keyof T /* keep */]: T[K]; };");
      }
    });

    it("should do nothing when no name type node exists", () => {
      const { sourceFile, descendant } = getNode("type M<T> = { [K in keyof T]: T[K]; };");
      expect(descendant.removeNameTypeNode()).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal("type M<T> = { [K in keyof T]: T[K]; };");
    });
  });

  describe(nameof<MappedTypeNode>("getTypeParameter"), () => {
    it("should get the name of the type parameter", () => {
      const { descendant } = getNode("type MappedExample<T> = { -readonly [Prop in keyof T]: T[Prop]; };");
      expect(descendant.getTypeParameter().getText()).to.equal("Prop in keyof T");
      expect(descendant.getTypeParameter().getConstraint()?.getText()).to.equal("keyof T");
    });

    it("should support mutating the type parameter name and constraint", () => {
      const { sourceFile, descendant } = getNode("type M<T> = { [K in keyof T]: T[K]; };");
      descendant.getTypeParameter().rename("P").setConstraint("keyof U");
      expect(sourceFile.getFullText()).to.equal("type M<T> = { [P in keyof U]: T[P]; };");
    });
  });

  describe(nameof<MappedTypeNode>("getTypeNode"), () => {
    it("should get the type", () => {
      const { descendant } = getNode("type MappedExample<T> = { [Prop in keyof T]: T[Prop]; };");
      expect(descendant.getTypeNode()!.getText()).to.equal("T[Prop]");
      expect(descendant.getTypeNodeOrThrow().getText()).to.equal("T[Prop]");
    });

    it("should be undefined when not exists", () => {
      const { descendant } = getNode("type MappedExample<T> = { readonly [Prop in keyof T]; };");
      expect(descendant.getTypeNode()).to.be.undefined;
      expect(() => descendant.getTypeNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<MappedTypeNode>("setType"), () => {
    function doTest(text: string, newType: string | WriterFunction, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const typeParam = descendant.getTypeParameter();
      const result = descendant.setType(newType);
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.wasForgotten()).to.be.false;
      expect(typeParam.wasForgotten()).to.be.false;
    }

    it("should replace an existing type node", () => {
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "string", "type M<T> = { [K in keyof T]: string; };");
      doTest("type M<T> = { [K in keyof T]: string; };", "string", "type M<T> = { [K in keyof T]: string; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", writer => writer.write("() => T[K]"), "type M<T> = { [K in keyof T]: () => T[K]; };");
      doTest(
        "type M<T> = {\n    [K in keyof T]: T[K];\n};",
        writer => writer.block(() => writer.writeLine("value: T[K];")),
        "type M<T> = {\n    [K in keyof T]: {\n        value: T[K];\n    };\n};",
      );
      doTest(
        "function f() {\n    type M<T> = {\n        [K in keyof T]: T[K];\n    };\n}",
        writer => writer.block(() => writer.writeLine("value: T[K];")),
        "function f() {\n    type M<T> = {\n        [K in keyof T]: {\n            value: T[K];\n        };\n    };\n}",
      );
    });

    it("should insert a type when none exists", () => {
      doTest("type M<T> = { [K in keyof T]; };", "T[K]", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T] };", "T[K]", "type M<T> = { [K in keyof T]: T[K] };");
      doTest("type M<T> = { [K in keyof T]?; };", "T[K]", "type M<T> = { [K in keyof T]?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?; };", "T[K]", "type M<T> = { [K in keyof T]+?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-? };", "T[K]", "type M<T> = { [K in keyof T]-?: T[K] };");
      doTest("type M<T> = {\n    readonly [K in keyof T];\n};", "T[K]", "type M<T> = {\n    readonly [K in keyof T]: T[K];\n};");
    });

    it("should remove the type when given empty or whitespace text", () => {
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "", "type M<T> = { [K in keyof T]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "   ", "type M<T> = { [K in keyof T]; };");
    });
  });

  describe(nameof<MappedTypeNode>("removeType"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const typeParam = descendant.getTypeParameter();
      const result = descendant.removeType();
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.getTypeNode()).to.be.undefined;
      expect(typeParam.wasForgotten()).to.be.false;
    }

    it("should remove the type node cleanly", () => {
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]; };");
      doTest("type M<T> = { [K in keyof T]: T[K] };", "type M<T> = { [K in keyof T] };");
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", "type M<T> = { [K in keyof T]?; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K] };", "type M<T> = { [K in keyof T]-? };");
      doTest("type M<T> = { [K in keyof T] /* keep */ : T[K]; };", "type M<T> = { [K in keyof T] /* keep */; };");
      doTest("type M<T> = {\n    readonly [K in keyof T]-?: T[K];\n};", "type M<T> = {\n    readonly [K in keyof T]-?;\n};");
    });

    it("should do nothing when no type exists", () => {
      doTest("type M<T> = { [K in keyof T]; };", "type M<T> = { [K in keyof T]; };");
    });
  });

  describe(nameof<MappedTypeNode>("getReadonlyToken"), () => {
    it("should get the readonly token", () => {
      const { descendant } = getNode("type MappedExample<T> = { -readonly [Prop in keyof T]?: T[Prop]; };");
      expect(descendant.getReadonlyToken()!.getText()).to.equal("-");
      expect(descendant.getReadonlyTokenOrThrow().getText()).to.equal("-");
    });

    it("should get the readonly token when it doesn't exist", () => {
      const { descendant } = getNode("type MappedExample<T> = { [Prop in keyof T]?: T[Prop]; };");
      expect(descendant.getReadonlyToken()).to.be.undefined;
      expect(() => descendant.getReadonlyTokenOrThrow()).to.throw();
    });
  });

  describe(nameof<MappedTypeNode>("setReadonlyToken"), () => {
    function doTest(text: string, value: boolean | "+" | "-", expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const typeParam = descendant.getTypeParameter();
      const valueType = descendant.getTypeNode();
      const result = descendant.setReadonlyToken(value);
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.wasForgotten()).to.be.false;
      expect(typeParam.wasForgotten()).to.be.false;
      if (valueType != null)
        expect(valueType.wasForgotten()).to.be.false;
    }

    it("should set readonly, +readonly, and -readonly when absent", () => {
      doTest("type M<T> = { [K in keyof T]: T[K]; };", true, "type M<T> = { readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "+", "type M<T> = { +readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "-", "type M<T> = { -readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = {[K in keyof T]: T[K]};", true, "type M<T> = {readonly [K in keyof T]: T[K]};");
      doTest("type M<T> = { /* c */ [K in keyof T]: T[K]; };", true, "type M<T> = { /* c */ readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = {\n    [K in keyof T]: T[K];\n};", "+", "type M<T> = {\n    +readonly [K in keyof T]: T[K];\n};");
    });

    it("should transition between readonly, +readonly, -readonly, and absent", () => {
      doTest("type M<T> = { readonly [K in keyof T]: T[K]; };", true, "type M<T> = { readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { readonly [K in keyof T]: T[K]; };", "+", "type M<T> = { +readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { readonly [K in keyof T]: T[K]; };", "-", "type M<T> = { -readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { readonly [K in keyof T]: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { +readonly [K in keyof T]: T[K]; };", "+", "type M<T> = { +readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { +readonly [K in keyof T]: T[K]; };", true, "type M<T> = { readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { +readonly [K in keyof T]: T[K]; };", "-", "type M<T> = { -readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { +readonly [K in keyof T]: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { -readonly [K in keyof T]: T[K]; };", "-", "type M<T> = { -readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { -readonly [K in keyof T]: T[K]; };", true, "type M<T> = { readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { -readonly [K in keyof T]: T[K]; };", "+", "type M<T> = { +readonly [K in keyof T]: T[K]; };");
      doTest("type M<T> = { -readonly [K in keyof T]: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { + readonly [K in keyof T]: T[K]; };", "-", "type M<T> = { -readonly [K in keyof T]: T[K]; };");
    });
  });

  describe(nameof<MappedTypeNode>("removeReadonlyToken"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.removeReadonlyToken();
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.getReadonlyToken()).to.be.undefined;
    }

    it("should remove readonly, +readonly, and -readonly", () => {
      doTest("type M<T> = { readonly [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { +readonly [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { -readonly [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { /* keep */ readonly [K in keyof T]: T[K]; };", "type M<T> = { /* keep */ [K in keyof T]: T[K]; };");
      doTest("type M<T> = { /* keep */ -readonly [K in keyof T]: T[K]; };", "type M<T> = { /* keep */ [K in keyof T]: T[K]; };");
      doTest("type M<T> = { readonly /* c */ [K in keyof T]: T[K]; };", "type M<T> = { /* c */ [K in keyof T]: T[K]; };");
      doTest("type M<T> = {\n    -readonly [K in keyof T]: T[K];\n};", "type M<T> = {\n    [K in keyof T]: T[K];\n};");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
    });
  });

  describe(nameof<MappedTypeNode>("getQuestionToken"), () => {
    it("should get the question token", () => {
      const { descendant } = getNode("type MappedExample<T> = { -readonly [Prop in keyof T]?: T[Prop]; };");
      expect(descendant.getQuestionToken()!.getText()).to.equal("?");
      expect(descendant.getQuestionTokenOrThrow().getText()).to.equal("?");
    });

    it("should get the question token when it doesn't exist", () => {
      const { descendant } = getNode("type MappedExample<T> = { -readonly [Prop in keyof T]: T[Prop]; };");
      expect(descendant.getQuestionToken()).to.be.undefined;
      expect(() => descendant.getQuestionTokenOrThrow()).to.throw();
    });
  });

  describe(nameof<MappedTypeNode>("setQuestionToken"), () => {
    function doTest(text: string, value: boolean | "+" | "-", expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const typeParam = descendant.getTypeParameter();
      const valueType = descendant.getTypeNode();
      const result = descendant.setQuestionToken(value);
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.wasForgotten()).to.be.false;
      expect(typeParam.wasForgotten()).to.be.false;
      if (valueType != null)
        expect(valueType.wasForgotten()).to.be.false;
    }

    it("should set ?, +?, and -? when absent", () => {
      doTest("type M<T> = { [K in keyof T]: T[K]; };", true, "type M<T> = { [K in keyof T]?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "+", "type M<T> = { [K in keyof T]+?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "-", "type M<T> = { [K in keyof T]-?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]; };", true, "type M<T> = { [K in keyof T]?; };");
      doTest("type M<T> = { [K in keyof T] };", "-", "type M<T> = { [K in keyof T]-? };");
      doTest("type M<T> = { [K in keyof T as NewKey]: T[K]; };", "+", "type M<T> = { [K in keyof T as NewKey]+?: T[K]; };");
    });

    it("should transition between ?, +?, -?, and absent", () => {
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", true, "type M<T> = { [K in keyof T]?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", "+", "type M<T> = { [K in keyof T]+?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", "-", "type M<T> = { [K in keyof T]-?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?: T[K]; };", "+", "type M<T> = { [K in keyof T]+?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?: T[K]; };", true, "type M<T> = { [K in keyof T]?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?: T[K]; };", "-", "type M<T> = { [K in keyof T]-?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K]; };", "-", "type M<T> = { [K in keyof T]-?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K]; };", true, "type M<T> = { [K in keyof T]?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K]; };", "+", "type M<T> = { [K in keyof T]+?: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K]; };", false, "type M<T> = { [K in keyof T]: T[K]; };");
    });
  });

  describe(nameof<MappedTypeNode>("removeQuestionToken"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      const result = descendant.removeQuestionToken();
      expect(result).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.getQuestionToken()).to.be.undefined;
    }

    it("should remove ?, +?, and -?", () => {
      doTest("type M<T> = { [K in keyof T]?: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]+?: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T]-?: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
      doTest("type M<T> = { [K in keyof T] /* keep */ ?: T[K]; };", "type M<T> = { [K in keyof T] /* keep */ : T[K]; };");
      doTest("type M<T> = { [K in keyof T] /* keep */ -?: T[K]; };", "type M<T> = { [K in keyof T] /* keep */ : T[K]; };");
      doTest("type M<T> = { [K in keyof T]? };", "type M<T> = { [K in keyof T] };");
      doTest("type M<T> = { [K in keyof T]: T[K]; };", "type M<T> = { [K in keyof T]: T[K]; };");
    });
  });

  describe("chained mutations", () => {
    it("should support chaining all mapped type setters and removers", () => {
      const { sourceFile, descendant } = getNode("type M<T> = { [K in keyof T]: T[K]; };");
      descendant
        .setReadonlyToken("+")
        .setNameTypeNode("`get${string & K}`")
        .setQuestionToken("-")
        .setType("() => T[K]");
      expect(sourceFile.getFullText()).to.equal("type M<T> = { +readonly [K in keyof T as `get${string & K}`]-?: () => T[K]; };");

      descendant
        .removeReadonlyToken()
        .removeNameTypeNode()
        .removeQuestionToken()
        .removeType();
      expect(sourceFile.getFullText()).to.equal("type M<T> = { [K in keyof T]; };");
    });
  });
});
