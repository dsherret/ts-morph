import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ArrayBindingPattern, BindingElement, Node, ObjectBindingPattern, QuoteKind } from "../../../../compiler";
import { BindingElementStructure, StructureKind } from "../../../../structures";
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

  describe(nameof<BindingElement>("setPropertyName"), () => {
    function doTest(text: string, propertyName: string, expectedText: string) {
      const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
      const nameNode = bindingElement.getNameNode();
      bindingElement.setPropertyName(propertyName);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(bindingElement.wasForgotten()).to.be.false;
      expect(nameNode.wasForgotten()).to.be.false;
    }

    it("should set a property name when one does not exist", () => {
      doTest("const { a } = obj;", "prop", "const { prop: a } = obj;");
    });

    it("should set a property name when an initializer exists", () => {
      doTest("const { a = 1 } = obj;", "prop", "const { prop: a = 1 } = obj;");
    });

    it("should set a computed or string literal property name", () => {
      doTest("const { a } = obj;", "[key]", "const { [key]: a } = obj;");
      doTest("const { a } = obj;", "\"foo-bar\"", "const { \"foo-bar\": a } = obj;");
    });

    it("should auto-quote invalid property names and respect quoteKind", () => {
      doTest("const { a } = obj;", "foo-bar", `const { "foo-bar": a } = obj;`);
      doTest("const { a } = obj;", "#foo", `const { "#foo": a } = obj;`);
      doTest("const { a } = obj;", "default", "const { default: a } = obj;");
      doTest("const { a } = obj;", "0", "const { 0: a } = obj;");
      doTest("const { a: b } = obj;", "foo-bar", `const { "foo-bar": b } = obj;`);
      doTest("const { a: b } = obj;", "#foo", `const { "#foo": b } = obj;`);
      doTest(`const { "foo-bar": b } = obj;`, "foo-bar", `const { "foo-bar": b } = obj;`);

      const { sourceFile, bindingElement, project } = getInfoFromTextWithBindingElement("const { a } = obj;");
      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      bindingElement.setPropertyName("foo-bar");
      expect(sourceFile.getFullText()).to.equal(`const { 'foo-bar': a } = obj;`);
      bindingElement.setPropertyName("baz-qux");
      expect(sourceFile.getFullText()).to.equal(`const { 'baz-qux': a } = obj;`);
    });

    it("should replace an existing property name", () => {
      doTest("const { a: b } = obj;", "c", "const { c: b } = obj;");
      doTest("const { a: b } = obj;", "[key]", "const { [key]: b } = obj;");
      doTest("const { [key]: b } = obj;", "c", "const { c: b } = obj;");
      doTest("const { a: b } = obj;", "\"foo-bar\"", "const { \"foo-bar\": b } = obj;");
      doTest("const { a: b } = obj;", "0", "const { 0: b } = obj;");
    });

    it("should do nothing when setting the same property name", () => {
      doTest("const { a: b } = obj;", "a", "const { a: b } = obj;");
    });

    it("should remove the property name when given empty or whitespace", () => {
      doTest("const { a: b } = obj;", "", "const { b } = obj;");
      doTest("const { a: b } = obj;", "  ", "const { b } = obj;");
    });

    it("should throw when setting on a rest element", () => {
      const { bindingElement } = getInfoFromTextWithBindingElement("const { ...rest } = obj;");
      expect(() => bindingElement.setPropertyName("prop")).to.throw(errors.InvalidOperationError);
    });

    it("should throw when setting on an array binding element", () => {
      const { bindingElement } = getInfoFromTextWithBindingElement("const [a] = arr;");
      expect(() => bindingElement.setPropertyName("prop")).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<BindingElement>("removePropertyName"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
      const nameNode = bindingElement.getNameNode();
      bindingElement.removePropertyName();
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(bindingElement.wasForgotten()).to.be.false;
      expect(nameNode.wasForgotten()).to.be.false;
    }

    it("should remove an identifier property name", () => {
      doTest("const { a: b } = obj;", "const { b } = obj;");
    });

    it("should remove a property name when there is no space after the colon", () => {
      doTest("const { a:b } = obj;", "const { b } = obj;");
    });

    it("should remove a string literal or computed property name", () => {
      doTest("const { \"a-b\": b } = obj;", "const { b } = obj;");
      doTest("const { [key]: b = 1 } = obj;", "const { b = 1 } = obj;");
    });

    it("should remove newlines after the colon without leaving a blank line and keep comments intact", () => {
      doTest("const {\n    a:\n        b\n} = obj;", "const {\n    b\n} = obj;");
      doTest("const {\n    /* lead */\n    a:\n        b\n} = obj;", "const {\n    /* lead */\n    b\n} = obj;");
      doTest("const {\n    a: /* mid */ b\n} = obj;", "const {\n    /* mid */ b\n} = obj;");
    });

    it("should do nothing when there is no property name", () => {
      doTest("const { a } = obj;", "const { a } = obj;");
    });

    it("should throw when the name node is a binding pattern", () => {
      const { bindingElement: objNested } = getInfoFromTextWithBindingElement("const { a: { b } } = obj;");
      expect(() => objNested.removePropertyName()).to.throw(errors.InvalidOperationError);

      const { bindingElement: arrNested } = getInfoFromTextWithBindingElement("const { a: [b] } = obj;");
      expect(() => arrNested.removePropertyName()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<BindingElement>("isRest"), () => {
    it("should return true when it is a rest element", () => {
      expect(getInfoFromTextWithBindingElement("const { ...rest } = obj;").bindingElement.isRest()).to.be.true;
      expect(getInfoFromTextWithBindingElement("const [...rest] = arr;").bindingElement.isRest()).to.be.true;
    });

    it("should return false when it is not a rest element", () => {
      expect(getInfoFromTextWithBindingElement("const { a } = obj;").bindingElement.isRest()).to.be.false;
      expect(getInfoFromTextWithBindingElement("const [a] = arr;").bindingElement.isRest()).to.be.false;
    });
  });

  describe(nameof<BindingElement>("setIsRest"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
      bindingElement.setIsRest(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(bindingElement.wasForgotten()).to.be.false;
    }

    it("should add dot dot dot token when set to true", () => {
      doTest("const { a } = obj;", true, "const { ...a } = obj;");
      doTest("const [a] = arr;", true, "const [...a] = arr;");
      doTest("const [[a]] = arr;", true, "const [...[a]] = arr;");
    });

    it("should remove dot dot dot token when set to false", () => {
      doTest("const { ...a } = obj;", false, "const { a } = obj;");
      doTest("const [...a] = arr;", false, "const [a] = arr;");
    });

    it("should do nothing when value matches current state", () => {
      doTest("const { ...a } = obj;", true, "const { ...a } = obj;");
      doTest("const { a } = obj;", false, "const { a } = obj;");
    });

    it("should throw when setting true on an element with a property name", () => {
      const { bindingElement } = getInfoFromTextWithBindingElement("const { a: b } = obj;");
      expect(() => bindingElement.setIsRest(true)).to.throw(errors.InvalidOperationError);
    });

    it("should throw when setting true on an element with an initializer", () => {
      const { bindingElement } = getInfoFromTextWithBindingElement("const { a = 1 } = obj;");
      expect(() => bindingElement.setIsRest(true)).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<BindingElement>("setInitializer"), () => {
    it("should set an initializer on non-rest elements", () => {
      {
        const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement("const { a } = obj;");
        bindingElement.setInitializer("1");
        expect(sourceFile.getFullText()).to.equal("const { a = 1 } = obj;");
      }
      {
        const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement("const [a] = arr;");
        bindingElement.setInitializer("1");
        expect(sourceFile.getFullText()).to.equal("const [a = 1] = arr;");
      }
    });

    it("should throw when setting an initializer on a rest binding element", () => {
      for (const text of ["const { ...rest } = obj;", "const [...rest] = arr;"]) {
        const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
        expect(() => bindingElement.setInitializer("1")).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });
  });

  describe(nameof<BindingElement>("set"), () => {
    function doTest(text: string, structure: Partial<BindingElementStructure>, expectedText: string) {
      const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
      bindingElement.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should not modify when empty structure is provided", () => {
      doTest("const { a: b = 1 } = obj;", {}, "const { a: b = 1 } = obj;");
    });

    it("should set name, propertyName, and initializer", () => {
      doTest("const { a } = obj;", { propertyName: "prop", name: "alias", initializer: "42" }, "const { prop: alias = 42 } = obj;");
    });

    it("should remove propertyName and initializer when set to undefined", () => {
      doTest("const { a: b = 1 } = obj;", { propertyName: undefined, initializer: undefined }, "const { b } = obj;");
    });

    it("should remove propertyName when set to empty string", () => {
      doTest("const { a: b } = obj;", { propertyName: "" }, "const { b } = obj;");
    });

    it("should transition between shorthand and nested binding patterns", () => {
      doTest("const { a } = obj;", { propertyName: "prop", name: "{ x, y }" }, "const { prop: { x, y } } = obj;");
      doTest("const { prop: { x, y } } = obj;", { propertyName: undefined, name: "a" }, "const { a } = obj;");
    });

    it("should transition between rest and renamed nested elements", () => {
      doTest(
        "const { ...rest } = obj;",
        { isRest: false, propertyName: "a", name: "{ x }", initializer: "{}" },
        "const { a: { x } = {} } = obj;",
      );
      doTest(
        "const { a: { x } = {} } = obj;",
        { propertyName: undefined, initializer: undefined, name: "rest", isRest: true },
        "const { ...rest } = obj;",
      );
    });

    it("should round-trip from getStructure", () => {
      const { bindingElement: sourceEl } = getInfoFromTextWithBindingElement("const { [k]: v = 1 } = obj;");
      doTest("const { ...rest } = obj;", sourceEl.getStructure(), "const { [k]: v = 1 } = obj;");

      const { bindingElement: quotedEl } = getInfoFromTextWithBindingElement(`const { "foo-bar": v = 1 } = obj;`);
      doTest("const { ...rest } = obj;", quotedEl.getStructure(), `const { "foo-bar": v = 1 } = obj;`);
    });

    it("should auto-quote invalid propertyName in set", () => {
      doTest("const { a } = obj;", { propertyName: "foo-bar" }, `const { "foo-bar": a } = obj;`);
      doTest("const { a } = obj;", { propertyName: "#foo" }, `const { "#foo": a } = obj;`);
    });

    it("should allow clearing already-absent propertyName and initializer on a rest element", () => {
      doTest("const { ...rest } = obj;", { propertyName: undefined, initializer: undefined }, "const { ...rest } = obj;");
      doTest("const { ...rest } = obj;", { propertyName: "", initializer: undefined, name: "other" }, "const { ...other } = obj;");
    });

    it("should invoke writer function initializer only once", () => {
      let calls = 0;
      doTest("const { a } = obj;", {
        propertyName: "prop",
        initializer: writer => {
          calls++;
          writer.write("1");
        },
      }, "const { prop: a = 1 } = obj;");
      expect(calls).to.equal(1);
    });

    it("should indent multi-line string and writer function initializers identically to setInitializer", () => {
      const code = "function f() {\n    const {\n        a\n    } = obj;\n}";
      {
        const { sourceFile: setFile, bindingElement: setEl } = getInfoFromTextWithBindingElement(code);
        const { sourceFile: initFile, bindingElement: initEl } = getInfoFromTextWithBindingElement(code);
        const initializer = "{\n    x: 1\n}";
        setEl.set({ initializer });
        initEl.setInitializer(initializer);
        expect(setFile.getFullText()).to.equal(initFile.getFullText());
      }
      {
        const { sourceFile: setFile, bindingElement: setEl } = getInfoFromTextWithBindingElement(code);
        const { sourceFile: initFile, bindingElement: initEl } = getInfoFromTextWithBindingElement(code);
        setEl.set({ initializer: writer => writer.block(() => writer.write("x: 1")) });
        initEl.setInitializer(writer => writer.block(() => writer.write("x: 1")));
        expect(setFile.getFullText()).to.equal(initFile.getFullText());
      }
    });

    it("should throw without modifying the file for incompatible structure combinations", () => {
      function doErrorTest(text: string, structure: Partial<BindingElementStructure>) {
        const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
        expect(() => bindingElement.set(structure)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }

      doErrorTest("const { a: b = 1 } = obj;", { name: "c", isRest: true });
      doErrorTest("const { a = 1 } = obj;", { name: "c", isRest: true });
      doErrorTest("const { a } = obj;", { name: "b", isRest: true, propertyName: "prop" });
      doErrorTest("const { a } = obj;", { name: "b", isRest: true, initializer: "1" });
      doErrorTest("const { ...rest } = obj;", { name: "other", propertyName: "prop" });
      doErrorTest("const { ...rest } = obj;", { name: "other", initializer: "1" });
      doErrorTest("const { a: { x } } = obj;", { initializer: "{}", propertyName: undefined });
      doErrorTest("const { a: { x } } = obj;", { initializer: "{}", propertyName: "" });
      doErrorTest("const { a } = obj;", { initializer: "{}", name: "{ x }" });
      doErrorTest("const [a] = arr;", { name: "b", propertyName: "prop" });
      {
        const text = "const { a } = obj;";
        const { sourceFile, bindingElement } = getInfoFromTextWithBindingElement(text);
        expect(() => bindingElement.set({ propertyName: "prop", initializer: "   " })).to.throw(errors.ArgumentNullOrWhitespaceError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });
  });

  describe(nameof<BindingElement>("getStructure"), () => {
    function doTest(text: string, expectedStructure: BindingElementStructure) {
      const { bindingElement } = getInfoFromTextWithBindingElement(text);
      expect(bindingElement.getStructure()).to.deep.equal(expectedStructure);
    }

    it("should get structure for a shorthand element", () => {
      doTest("const { a } = obj;", {
        kind: StructureKind.BindingElement,
        name: "a",
        propertyName: undefined,
        isRest: false,
        initializer: undefined,
      });
    });

    it("should get structure for a renamed element with initializer", () => {
      doTest("const { prop: alias = 1 } = obj;", {
        kind: StructureKind.BindingElement,
        name: "alias",
        propertyName: "prop",
        isRest: false,
        initializer: "1",
      });
    });

    it("should get structure for a computed property and nested pattern", () => {
      doTest("const { [key]: { x } = {} } = obj;", {
        kind: StructureKind.BindingElement,
        name: "{ x }",
        propertyName: "[key]",
        isRest: false,
        initializer: "{}",
      });
    });

    it("should get structure for a rest element", () => {
      doTest("const { ...rest } = obj;", {
        kind: StructureKind.BindingElement,
        name: "rest",
        propertyName: undefined,
        isRest: true,
        initializer: undefined,
      });
    });
  });
});
