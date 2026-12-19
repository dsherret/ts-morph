import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ArrayBindingPattern, BindingElement, Node, ObjectBindingPattern } from "../../../../compiler";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfoFromTextWithBindingElement(text: string) {
  const info = getInfoFromTextWithDescendant<BindingElement>(text, SyntaxKind.BindingElement);
  return { ...info, bindingElement: info.descendant };
}

describe("BindingElement", () => {
  // tsgo parses the hole in `const [, a] = x` as a binding element with no name,
  // where the `typescript` package produced an OmittedExpression. Anything that
  // walks binding pattern elements looking for a name has to expect that.
  describe(nameof<BindingElement>("isElision"), () => {
    function getElements(text: string) {
      const { descendant } = getInfoFromTextWithDescendant<ArrayBindingPattern>(text, SyntaxKind.ArrayBindingPattern);
      return descendant.getElements();
    }

    it("should be an elision for the hole and not for the declared element", () => {
      const [hole, declared] = getElements("const [, a] = [1, 2];");
      expect(hole.isElision()).to.be.true;
      expect(declared.isElision()).to.be.false;
      expect(declared.getName()).to.equal("a");
    });

    it("should throw a useful error when asking an elision for its name", () => {
      const [hole] = getElements("const [, a] = [1, 2];");
      const message = "An elision in an array binding pattern has no name.";
      expect(() => hole.getNameNode()).to.throw(errors.InvalidOperationError, message);
      expect(() => hole.getName()).to.throw(errors.InvalidOperationError, message);
    });

    it("should skip an elision when looking a name up", () => {
      const { sourceFile } = getInfoFromText("const [, a] = [1, 2];\nfunction f([, b]: number[]) { return b; }");
      expect(sourceFile.getVariableDeclarationOrThrow("a").getName()).to.equal("[, a]");
      expect(sourceFile.getVariableDeclaration("nope")).to.be.undefined;
      expect(sourceFile.getFunctionOrThrow("f").getParameterOrThrow("b").getText()).to.equal("[, b]: number[]");
      expect(sourceFile.getFunctionOrThrow("f").getParameter("nope")).to.be.undefined;
    });
  });

  describe(nameof<BindingElement>("getName"), () => {
    function doTest(text: string, name: string) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      expect(bindingElement.getName()).to.equal(name);
    }

    it("should get the name", () => {
      doTest("const [v] = [];", "v");
    });

    it("should get the name when using spread syntax", () => {
      doTest("const [...v] = [];", "v");
    });

    it("should get the name when there's no property name", () => {
      doTest("const { a } = { a: 1 };", "a");
    });

    it("should get the name when there's a property name", () => {
      doTest("const { a: b } = { a: 1 };", "b");
    });
  });

  describe(nameof<BindingElement>("getDotDotDotTokenOrThrow"), () => {
    function doTest(text: string, shouldExist: boolean) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      if (shouldExist)
        expect(bindingElement.getDotDotDotTokenOrThrow().getText()).to.equal("...");
      else
        expect(() => bindingElement.getDotDotDotTokenOrThrow()).to.throw();
    }

    it("should get when it exists", () => {
      doTest("const [...v] = [];", true);
    });

    it("should return undefined when it doesn't exit", () => {
      doTest("const [v] = [];", false);
    });
  });

  describe(nameof<BindingElement>("getDotDotDotToken"), () => {
    function doTest(text: string, shouldExist: boolean) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      if (shouldExist)
        expect(bindingElement.getDotDotDotToken()!.getText()).to.equal("...");
      else
        expect(bindingElement.getDotDotDotToken()).to.be.undefined;
    }

    it("should get when it exists", () => {
      doTest("const [...v] = [];", true);
    });

    it("should return undefined when it doesn't exit", () => {
      doTest("const [v] = [];", false);
    });
  });

  describe(nameof<BindingElement>("getPropertyNameNodeOrThrow"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      if (expectedName == null)
        expect(() => bindingElement.getPropertyNameNodeOrThrow()).to.throw();
      else
        expect(bindingElement.getPropertyNameNodeOrThrow().getText()).to.equal(expectedName);
    }

    it("should get when it exists", () => {
      doTest("const { a: b } = { a: 1 };", "a");
    });

    it("should return undefined when it doesn't exit", () => {
      doTest("const { a } = { a: 1 };", undefined);
    });
  });

  describe(nameof<BindingElement>("getPropertyNameNode"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      expect(bindingElement.getPropertyNameNode()?.getText()).to.equal(expectedName);
    }

    it("should get when it exists", () => {
      doTest("const { a: b } = { a: 1 };", "a");
    });

    it("should return undefined when it doesn't exit", () => {
      doTest("const { a } = { a: 1 };", undefined);
    });
  });

  describe(nameof<BindingElement>("remove"), () => {
    describe("object binding pattern", () => {
      function doTest(text: string, index: number, expectedText: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<ObjectBindingPattern>(text, SyntaxKind.ObjectBindingPattern);
        const elements = descendant.getElements();
        const target = elements[index];
        const siblings = elements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove when it's the only element", () => {
        doTest("const { a } = obj;", 0, "const { } = obj;");
      });

      it("should remove when it's the only element without spaces", () => {
        doTest("const {a} = obj;", 0, "const {} = obj;");
      });

      it("should remove when it's the only element with a trailing comma", () => {
        doTest("const { a, } = obj;", 0, "const { } = obj;");
      });

      it("should remove when it's the only element on a separate line", () => {
        doTest("const {\n    a\n} = obj;", 0, "const {\n} = obj;");
      });

      it("should remove the first element", () => {
        doTest("const { a, b } = obj;", 0, "const { b } = obj;");
      });

      it("should remove a middle element", () => {
        doTest("const { a, b, c } = obj;", 1, "const { a, c } = obj;");
      });

      it("should remove the last element", () => {
        doTest("const { a, b } = obj;", 1, "const { a } = obj;");
      });

      it("should remove the last element when there is a trailing comma", () => {
        doTest("const { a, b, } = obj;", 1, "const { a } = obj;");
      });

      it("should remove the first element when on separate lines", () => {
        doTest(
          "const {\n    a,\n    b,\n    c\n} = obj;",
          0,
          "const {\n    b,\n    c\n} = obj;",
        );
      });

      it("should remove a middle element when on separate lines", () => {
        doTest(
          "const {\n    a,\n    b,\n    c\n} = obj;",
          1,
          "const {\n    a,\n    c\n} = obj;",
        );
      });

      it("should remove the last element when on separate lines", () => {
        doTest(
          "const {\n    a,\n    b,\n    c\n} = obj;",
          2,
          "const {\n    a,\n    b\n} = obj;",
        );
      });

      it("should remove the last element with a trailing comma when on separate lines", () => {
        doTest(
          "const {\n    a,\n    b,\n    c,\n} = obj;",
          2,
          "const {\n    a,\n    b\n} = obj;",
        );
      });

      it("should remove an element with a property name and initializer", () => {
        doTest("const { a: b = 1, c } = obj;", 0, "const { c } = obj;");
      });

      it("should remove a rest element", () => {
        doTest("const { a, ...rest } = obj;", 1, "const { a } = obj;");
      });

      it("should remove a nested object binding element", () => {
        doTest("const { a: { b, c }, d } = obj;", 0, "const { d } = obj;");
      });

      it("should remove an element inside a nested object binding pattern", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<ObjectBindingPattern>(
          "const { a: { b, c }, d } = obj;",
          SyntaxKind.ObjectBindingPattern,
        );
        const nested = descendant.getElements()[0].getNameNode() as ObjectBindingPattern;
        nested.getElements()[0].remove();
        expect(sourceFile.getFullText()).to.equal("const { a: { c }, d } = obj;");
      });

      it("should remove an element inside a parameter declaration", () => {
        doTest(
          "function f({ a, b }: { a: number; b: number }) {}",
          0,
          "function f({ b }: { a: number; b: number }) {}",
        );
      });
    });

    describe("array binding pattern", () => {
      function doTest(text: string, index: number, expectedText: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<ArrayBindingPattern>(text, SyntaxKind.ArrayBindingPattern);
        const elements = descendant.getElements();
        const target = elements[index];
        if (!Node.isBindingElement(target))
          throw new Error("Expected a BindingElement at index.");
        const siblings = elements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove when it's the only element", () => {
        doTest("const [a] = arr;", 0, "const [] = arr;");
      });

      it("should remove when it's the only element on a separate line", () => {
        doTest("const [\n    a\n] = arr;", 0, "const [\n] = arr;");
      });

      it("should remove the first element", () => {
        doTest("const [a, b] = arr;", 0, "const [b] = arr;");
      });

      it("should remove a middle element", () => {
        doTest("const [a, b, c] = arr;", 1, "const [a, c] = arr;");
      });

      it("should remove the last element", () => {
        doTest("const [a, b] = arr;", 1, "const [a] = arr;");
      });

      it("should remove the last element when there is a trailing comma", () => {
        doTest("const [a, b,] = arr;", 1, "const [a] = arr;");
      });

      it("should remove the first element when on separate lines", () => {
        doTest(
          "const [\n    a,\n    b,\n    c\n] = arr;",
          0,
          "const [\n    b,\n    c\n] = arr;",
        );
      });

      it("should remove a middle element when on separate lines", () => {
        doTest(
          "const [\n    a,\n    b,\n    c\n] = arr;",
          1,
          "const [\n    a,\n    c\n] = arr;",
        );
      });

      it("should remove the last element when on separate lines", () => {
        doTest(
          "const [\n    a,\n    b,\n    c\n] = arr;",
          2,
          "const [\n    a,\n    b\n] = arr;",
        );
      });

      it("should remove an element with an initializer", () => {
        doTest("const [a = 1, b] = arr;", 0, "const [b] = arr;");
      });

      it("should remove a rest element", () => {
        doTest("const [a, ...rest] = arr;", 1, "const [a] = arr;");
      });

      it("should remove the last element when preceded by an omitted expression", () => {
        doTest("const [, a] = arr;", 1, "const [,] = arr;");
      });

      it("should remove the last element with a trailing comma when preceded by an omitted expression", () => {
        doTest("const [, a,] = arr;", 1, "const [,] = arr;");
      });

      it("should remove the last element when preceded by an element and an omitted expression", () => {
        doTest("const [a, , b] = arr;", 2, "const [a, ,] = arr;");
      });

      it("should remove the first element when followed by an omitted expression", () => {
        doTest("const [a, , b] = arr;", 0, "const [, b] = arr;");
      });

      it("should remove an element between omitted expressions", () => {
        doTest("const [, a, , b] = arr;", 1, "const [, , b] = arr;");
      });

      it("should remove the last element preceded by an omitted expression on separate lines", () => {
        doTest("const [\n    ,\n    a,\n] = arr;", 1, "const [\n    ,\n] = arr;");
      });

      it("should remove an element inside a nested array binding pattern", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<ArrayBindingPattern>(
          "const [[a, b], c] = arr;",
          SyntaxKind.ArrayBindingPattern,
        );
        const nested = (descendant.getElements()[0] as BindingElement).getNameNode() as ArrayBindingPattern;
        (nested.getElements()[0] as BindingElement).remove();
        expect(sourceFile.getFullText()).to.equal("const [[b], c] = arr;");
      });
    });
  });
});
