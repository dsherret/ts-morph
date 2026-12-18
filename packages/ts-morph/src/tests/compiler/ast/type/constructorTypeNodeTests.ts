import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ConstructorTypeNode, FunctionOrConstructorTypeNodeBase, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ConstructorTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ConstructorTypeNode>(text, SyntaxKind.ConstructorType);
  }

  describe(nameof<ConstructorTypeNode>("getReturnTypeNodeOrThrow"), () => {
    it("should get the return type", () => {
      const { descendant } = getNode("var t: new() => SomeClass;");
      expect(descendant.getReturnTypeNodeOrThrow().getText()).to.equal("SomeClass");
    });
  });

  describe(nameof<ConstructorTypeNode>("getParameters"), () => {
    it("should get the parameters", () => {
      const { descendant } = getNode("var t: new(param1, param2) => SomeClass;");
      expect(descendant.getParameters().map(p => p.getText())).to.deep.equal(["param1", "param2"]);
    });
  });

  describe(nameof<ConstructorTypeNode>("isAbstract"), () => {
    function doTest(text: string, value: boolean) {
      const { descendant } = getNode(text);
      expect(descendant.isAbstract()).to.equal(value);
    }

    it("should get if abstract", () => {
      doTest("type Test = abstract new() => String;", true);
    });

    it("should get when not abstract", () => {
      doTest("type Test = new() => String;", false);
    });
  });

  describe(nameof<ConstructorTypeNode>("setIsAbstract"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { sourceFile, descendant } = getNode(text);
      descendant.setIsAbstract(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set as abstract", () => {
      doTest("type Test = new() => String;", true, "type Test = abstract new() => String;");
    });

    it("should set as not abstract", () => {
      doTest("type Test = abstract new() => String;", false, "type Test = new() => String;");
    });

    it("should set as abstract when type parameters exist", () => {
      doTest("type Test = new <T>() => String;", true, "type Test = abstract new <T>() => String;");
    });

    it("should set as not abstract when type parameters exist", () => {
      doTest("type Test = abstract new <T>() => String;", false, "type Test = new <T>() => String;");
    });
  });

  describe(nameof<ConstructorTypeNode>("getTypeParameters"), () => {
    it("should get the type parameters", () => {
      const { descendant } = getNode("var t: new <T, U>(param1: T, param2: U) => SomeClass;");
      expect(descendant.getTypeParameters().map(p => p.getText())).to.deep.equal(["T", "U"]);
    });

    it("should get the type parameters on an abstract constructor type", () => {
      const { descendant } = getNode("type Test = abstract new <T extends object>() => T;");
      expect(descendant.getTypeParameters().map(p => p.getText())).to.deep.equal(["T extends object"]);
    });

    it("should return an empty array when there are no type parameters", () => {
      const { descendant } = getNode("var t: new() => SomeClass;");
      expect(descendant.getTypeParameters()).to.deep.equal([]);
    });
  });

  describe(nameof<ConstructorTypeNode>("addTypeParameter"), () => {
    it("should add a type parameter when none exists", () => {
      const { descendant } = getNode("var t: new () => SomeClass;");
      descendant.addTypeParameter({ name: "T" });
      expect(descendant.getText()).to.equal("new <T>() => SomeClass");
    });

    it("should add a type parameter when there is no space before the open paren", () => {
      const { descendant } = getNode("var t: new() => SomeClass;");
      descendant.addTypeParameter({ name: "T" });
      expect(descendant.getText()).to.equal("new<T>() => SomeClass");
    });

    it("should add a type parameter on an abstract constructor type", () => {
      const { descendant } = getNode("type Test = abstract new () => SomeClass;");
      descendant.addTypeParameter({ name: "T" });
      expect(descendant.getText()).to.equal("abstract new <T>() => SomeClass");
    });

    it("should add a type parameter when one already exists", () => {
      const { descendant } = getNode("var t: new <T>() => SomeClass;");
      descendant.addTypeParameter({ name: "U" });
      expect(descendant.getText()).to.equal("new <T, U>() => SomeClass");
    });
  });

  describe("removing type parameters", () => {
    it("should remove the only type parameter", () => {
      const { descendant } = getNode("var t: new <T>() => SomeClass;");
      descendant.getTypeParameters()[0].remove();
      expect(descendant.getText()).to.equal("new () => SomeClass");
    });

    it("should remove one of multiple type parameters", () => {
      const { descendant } = getNode("var t: new <T, U>() => SomeClass;");
      descendant.getTypeParameterOrThrow("T").remove();
      expect(descendant.getText()).to.equal("new <U>() => SomeClass");
    });
  });

  describe("Node.isTypeParametered", () => {
    it("should return true for ConstructorTypeNode", () => {
      const { descendant } = getNode("var t: new <T>() => T;");
      expect(Node.isTypeParametered(descendant)).to.be.true;
      const base: FunctionOrConstructorTypeNodeBase = descendant;
      expect(base.getTypeParameters().map(p => p.getText())).to.deep.equal(["T"]);
    });
  });
});
