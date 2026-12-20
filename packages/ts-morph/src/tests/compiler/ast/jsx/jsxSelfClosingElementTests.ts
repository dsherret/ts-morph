import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxElement, JsxFragment, JsxSelfClosingElement, Node } from "../../../../compiler";
import { JsxAttributeStructure, JsxSelfClosingElementStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxSelfClosingElement>(text, SyntaxKind.JsxSelfClosingElement, { isJsx: true });
}

describe("JsxSelfClosingElement", () => {
  describe(nameof<JsxSelfClosingElement>("getTagName"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagName()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx />);`, "jsx");
      doTest(`var t = (<Foo.Bar />);`, "Foo.Bar");
      doTest(`var t = (<svg:path />);`, "svg:path");
    });
  });

  describe(nameof<JsxSelfClosingElement>("setTagName"), () => {
    function doTest(text: string, name: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.setTagName(name);
      expect(result).to.equal(descendant);
      expect(descendant.getTagName()).to.equal(name);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set the tag name", () => {
      doTest(`var t = (<jsx />);`, "span", `var t = (<span />);`);
      doTest(`var t = (<Select<string> a={1} />);`, "Foo.Select", `var t = (<Foo.Select<string> a={1} />);`);
      doTest(`var t = (<Foo.Bar a />);`, "svg:rect", `var t = (<svg:rect a />);`);
    });

    it("should throw for empty or whitespace tag name", () => {
      const { descendant, sourceFile } = getInfo(`var t = (<jsx />);`);
      expect(() => descendant.setTagName("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setTagName("  ")).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal(`var t = (<jsx />);`);
    });
  });

  describe(nameof<JsxSelfClosingElement>("getTagNameNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagNameNode().getText()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx />);`, "jsx");
    });
  });

  describe(nameof<JsxSelfClosingElement>("getAttributes"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(descendant.getAttributes().map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the attributes", () => {
      doTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} />);`, ["attrib1", "attrib2={5}", "{...attribs}"]);
    });
  });

  describe(nameof<JsxSelfClosingElement>("set"), () => {
    function doTest(text: string, structure: Partial<JsxSelfClosingElementStructure>, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should not change when empty", () => {
      const code = "const v = <div attr />";
      doTest(code, {}, code);
    });

    it("should change when all set", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxSelfClosingElementStructure>> = {
        attributes: [{ name: "attr" }],
        name: "newName",
        typeArguments: ["string", "number"],
      };
      doTest("const v = <div a1 a2 />", structure, "const v = <newName<string, number> attr />");
    });

    it("should preserve type arguments when updating name and attributes without specifying typeArguments", () => {
      doTest(
        "const v = <Select<string> a1 a2 />",
        {
          attributes: [{ name: "attr" }],
          name: "NewSelect",
        },
        "const v = <NewSelect<string> attr />",
      );
    });

    it("should set, replace, and clear typeArguments", () => {
      doTest("const v = <Select a1 />", { typeArguments: ["string"] }, "const v = <Select<string> a1 />");
      doTest("const v = <Select<string> a1 />", { typeArguments: ["number", "boolean"] }, "const v = <Select<number, boolean> a1 />");
      doTest("const v = <Select<string> a1 />", { typeArguments: [] }, "const v = <Select a1 />");
      doTest("const v = <Select<string> a1 />", { typeArguments: undefined }, "const v = <Select a1 />");
      doTest("const v = <Select />", { typeArguments: undefined }, "const v = <Select />");

      const { descendant, sourceFile } = getInfo("const v = <Select<string, number> a={1} />;");
      descendant.set(descendant.getStructure());
      expect(sourceFile.getFullText()).to.equal("const v = <Select<string, number> a={1} />;");
    });
  });

  describe(nameof<JsxSelfClosingElement>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<JsxSelfClosingElementStructure>>) {
      const { descendant } = getInfo(text);
      const structure = descendant.getStructure();
      structure.attributes = structure.attributes!.map(a => ({ name: (a as JsxAttributeStructure).name }));
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should get the structure without type arguments", () => {
      doTest(`var t = (<jsx attrib1 />);`, {
        kind: StructureKind.JsxSelfClosingElement,
        attributes: [{ name: "attrib1" }],
        name: "jsx",
        typeArguments: undefined,
      });
    });

    it("should get the structure with type arguments", () => {
      doTest(`var t = (<Select<string, number> attrib1 />);`, {
        kind: StructureKind.JsxSelfClosingElement,
        attributes: [{ name: "attrib1" }],
        name: "Select",
        typeArguments: ["string", "number"],
      });
    });
  });

  describe(nameof<JsxSelfClosingElement>("addAttribute"), () => {
    it("should add the attribute", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
      });

      expect(descendant.getFullText()).to.equal("<jsx attribute />");
    });

    it("should add attribute with initializer", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
      });

      expect(descendant.getFullText()).to.equal(`<jsx attribute="value" />`);
    });

    it("should add attribute with leadingTrivia", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    attribute="value" />`);
    });

    it("should add spread attribute with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttribute({
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props",
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    {...props} />`);
    });
  });

  describe(nameof<JsxSelfClosingElement>("addAttributes"), () => {
    it("should add the attributes", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
      }, {
        name: "attribute2",
      }]);

      expect(descendant.getFullText()).to.equal("<jsx attribute1 attribute2 />");
    });

    it("should add attributes with initializers", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
      }, {
        name: "attribute2",
        initializer: `"value2"`,
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx attribute1="value1" attribute2="value2" />`);
    });

    it("should add attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
        leadingTrivia: "// comment1",
      }, {
        name: "attribute2",
        initializer: `"value2"`,
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    attribute1="value1" // comment2\n    attribute2="value2" />`);
    });

    it("should add spread attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props1",
        leadingTrivia: "// comment1",
      }, {
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props2",
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    {...props1} // comment2\n    {...props2} />`);
    });
  });

  describe(nameof<JsxSelfClosingElement>("getTypeArguments"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(Node.isTypeArgumented(descendant)).to.be.true;
      expect(descendant.getTypeArguments().map(t => t.getText())).to.deep.equal(expected);
    }

    it("should get empty array when none exist", () => {
      doTest("<Select />", []);
    });

    it("should get the type arguments when they exist", () => {
      doTest("<Select<string, number> foo={1} />", ["string", "number"]);
    });
  });

  describe(nameof<JsxSelfClosingElement>("insertTypeArguments"), () => {
    function doTest(text: string, index: number, typeArgs: string[], expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.insertTypeArguments(index, typeArgs);
      expect(result.map(t => t.getText())).to.deep.equal(typeArgs);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should insert when none exist without attributes", () => {
      doTest("<Select />", 0, ["string", "number"], "<Select<string, number> />");
    });

    it("should insert when none exist without space before closing", () => {
      doTest("<Select/>", 0, ["string"], "<Select<string>/>");
    });

    it("should insert when none exist with attributes", () => {
      doTest("<Select foo={1} />", 0, ["string", "number"], "<Select<string, number> foo={1} />");
    });

    it("should insert at the beginning when type arguments exist", () => {
      doTest("<Select<boolean> />", 0, ["string", "number"], "<Select<string, number, boolean> />");
    });

    it("should insert in the middle when type arguments exist", () => {
      doTest("<Select<string, boolean> foo={1} />", 1, ["number"], "<Select<string, number, boolean> foo={1} />");
    });

    it("should insert at the end when type arguments exist", () => {
      doTest("<Select<string> />", 1, ["number", "boolean"], "<Select<string, number, boolean> />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("insertTypeArgument"), () => {
    it("should insert a type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1} />");
      const result = descendant.insertTypeArgument(1, "number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean> foo={1} />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("addTypeArguments"), () => {
    it("should add type arguments when none exist", () => {
      const { descendant, sourceFile } = getInfo("<ns.Select foo={1} />");
      const result = descendant.addTypeArguments(["string", "number"]);
      expect(result.map(t => t.getText())).to.deep.equal(["string", "number"]);
      expect(sourceFile.getFullText()).to.equal("<ns.Select<string, number> foo={1} />");
    });

    it("should add type arguments when some exist", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> />");
      const result = descendant.addTypeArguments(["number", "boolean"]);
      expect(result.map(t => t.getText())).to.deep.equal(["number", "boolean"]);
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean> />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("addTypeArgument"), () => {
    it("should add a type argument when none exist", () => {
      const { descendant, sourceFile } = getInfo("<Select />");
      const result = descendant.addTypeArgument("string");
      expect(result.getText()).to.equal("string");
      expect(sourceFile.getFullText()).to.equal("<Select<string> />");
    });

    it("should add a type argument when one exists", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1} />");
      const result = descendant.addTypeArgument("number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number> foo={1} />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("removeTypeArgument"), () => {
    it("should throw when there are no type arguments", () => {
      const { descendant } = getInfo("<Select />");
      expect(() => descendant.removeTypeArgument(0)).to.throw();
    });

    it("should remove the only type argument without attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select />");
    });

    it("should remove the only nested generic type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<Array<string>> />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select />");
    });

    it("should remove the only type argument with attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1} />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select foo={1} />");
    });

    it("should remove one of multiple type arguments by index", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, number, boolean> foo={1} />");
      descendant.removeTypeArgument(1);
      expect(sourceFile.getFullText()).to.equal("<Select<string, boolean> foo={1} />");
    });

    it("should remove all type arguments by node and add a new one while preserving attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1} />");
      const attr = descendant.getAttributeOrThrow("foo");
      descendant.getTypeArguments().forEach(a => descendant.removeTypeArgument(a));
      descendant.addTypeArgument("number");
      expect(sourceFile.getFullText()).to.equal("<Select<number> foo={1} />");
      expect(attr.wasForgotten()).to.be.false;
      expect(attr.getText()).to.equal("foo={1}");
    });
  });

  describe(nameof<JsxSelfClosingElement>("toJsxElement"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.toJsxElement();
      expect(descendant.wasForgotten()).to.be.true;
      expect(result.wasForgotten()).to.be.false;
      expect(Node.isJsxElement(result)).to.be.true;
      expect(sourceFile.getFullText()).to.equal(expected);
      return { result, sourceFile };
    }

    it("should convert a simple self-closing element", () => {
      doTest("const v = <div />;", "const v = <div></div>;");
      doTest("const v = <div/>;", "const v = <div></div>;");
    });

    it("should preserve tag names, type arguments, attributes, and spread attributes", () => {
      doTest("const v = <Foo.Bar a=\"1\" {...props} />;", "const v = <Foo.Bar a=\"1\" {...props}></Foo.Bar>;");
      doTest("const v = <svg:path d=\"M0\" />;", "const v = <svg:path d=\"M0\"></svg:path>;");
      doTest("const v = <this />;", "const v = <this></this>;");
      doTest("const v = <this.Comp a={1} />;", "const v = <this.Comp a={1}></this.Comp>;");
      doTest("const v = <Select<string, number> a={1} />;", "const v = <Select<string, number> a={1}></Select>;");
      doTest("const v = <Select<Map<string, number>> />;", "const v = <Select<Map<string, number>>></Select>;");
      doTest("const v = <div onClick={() => {}} />;", "const v = <div onClick={() => {}}></div>;");
    });

    it("should preserve multiline attributes, indentation, and comments", () => {
      doTest("const v = <div\n    a=\"1\"\n/>;", "const v = <div\n    a=\"1\"\n></div>;");
      doTest(
        "function f() {\n    return (\n        <div\n            a=\"1\"\n        />\n    );\n}",
        "function f() {\n    return (\n        <div\n            a=\"1\"\n        ></div>\n    );\n}",
      );
      doTest("const v = <div\n    a=\"1\"\n    // comment\n/>;", "const v = <div\n    a=\"1\"\n    // comment\n></div>;");
      doTest("const v = <div /* comment */ />;", "const v = <div /* comment */></div>;");
      doTest("const v = <div a=\"1\" /* comment */ />;", "const v = <div a=\"1\" /* comment */></div>;");
      doTest("const v = <div a=\"1\" / /* comment */ >;", "const v = <div a=\"1\" /* comment */ ></div>;");
      doTest("const v = /* lead */ <div />;", "const v = /* lead */ <div></div>;");
    });

    it("should convert inside array literals, call expressions, fragments, and expressions", () => {
      {
        const { sourceFile } = getInfo("const arr = [<a />, <b />];");
        const [a, b] = sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement);
        a.toJsxElement();
        expect(a.wasForgotten()).to.be.true;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const arr = [<a></a>, <b />];");
      }
      doTest("render(<App />);", "render(<App></App>);");
      doTest("const v = <><a /></>;", "const v = <><a></a></>;");
      doTest("const v = <div>{<span />}</div>;", "const v = <div>{<span></span>}</div>;");
    });

    it("should keep siblings valid and allow adding children after conversion", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<JsxElement>(
        "const v = <div>\n    <a />\n    <b />\n    <c />\n</div>;",
        SyntaxKind.JsxElement,
        { isJsx: true },
      );
      const [a, b, c] = descendant.getJsxChildren({ includeTriviaWhiteSpaces: false }) as JsxSelfClosingElement[];
      const bElement = b.toJsxElement();
      expect(b.wasForgotten()).to.be.true;
      expect(a.wasForgotten()).to.be.false;
      expect(c.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;

      bElement.addJsxChild({ kind: StructureKind.JsxSelfClosingElement, name: "inner" });
      expect(sourceFile.getFullText()).to.equal("const v = <div>\n    <a />\n    <b>\n        <inner />\n    </b>\n    <c />\n</div>;");
    });
  });

  describe(nameof<JsxSelfClosingElement>("remove"), () => {
    describe("inside JsxElement", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(text, SyntaxKind.JsxElement, { isJsx: true });
        const children = descendant.getJsxChildren().filter(Node.isJsxSelfClosingElement);
        const target = children[index];
        const siblings = children.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove the only child on a single line", () => {
        doTest("const v = <div><span /></div>;", 0, "const v = <div></div>;");
      });

      it("should remove first, middle, and last children on a single line", () => {
        doTest("const v = <div><a /><b /><c /></div>;", 0, "const v = <div><b /><c /></div>;");
        doTest("const v = <div><a /><b /><c /></div>;", 1, "const v = <div><a /><c /></div>;");
        doTest("const v = <div><a /><b /><c /></div>;", 2, "const v = <div><a /><b /></div>;");
      });

      it("should remove space-separated children on a single line", () => {
        doTest("const v = <div><a /> <b /> <c /></div>;", 0, "const v = <div><b /> <c /></div>;");
        doTest("const v = <div><a /> <b /> <c /></div>;", 1, "const v = <div><a /> <c /></div>;");
        doTest("const v = <div><a /> <b /> <c /></div>;", 2, "const v = <div><a /> <b /></div>;");
      });

      it("should preserve adjacent significant inline text", () => {
        doTest("const v = <div>hello <Icon />!</div>;", 0, "const v = <div>hello !</div>;");
        doTest("const v = <div>hello <Icon /> world</div>;", 0, "const v = <div>hello world</div>;");
      });

      it("should remove only, first, middle, and last children on separate lines", () => {
        doTest("const v = <div>\n    <a />\n</div>;", 0, "const v = <div>\n</div>;");
        doTest("const v = <div>\n    <a />\n    <b />\n    <c />\n</div>;", 0, "const v = <div>\n    <b />\n    <c />\n</div>;");
        doTest("const v = <div>\n    <a />\n    <b />\n    <c />\n</div>;", 1, "const v = <div>\n    <a />\n    <c />\n</div>;");
        doTest("const v = <div>\n    <a />\n    <b />\n    <c />\n</div>;", 2, "const v = <div>\n    <a />\n    <b />\n</div>;");
      });

      it("should remove a multi-line self-closing element", () => {
        doTest(
          "const v = <div>\n    <Input\n        type=\"text\"\n        value={v}\n    />\n    <Button />\n</div>;",
          0,
          "const v = <div>\n    <Button />\n</div>;",
        );
      });

      it("should handle blank lines cleanly", () => {
        doTest("const v = <div>\n    <a />\n\n    <b />\n</div>;", 0, "const v = <div>\n    <b />\n</div>;");
        doTest("const v = <div>\n    <a />\n\n    <b />\n</div>;", 1, "const v = <div>\n    <a />\n</div>;");
        doTest("const v = <div>\n    <a />\n\n    <b />\n\n    <c />\n</div>;", 1, "const v = <div>\n    <a />\n\n    <c />\n</div>;");
      });

      it("should preserve JSX comments around removed children", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(
          "const v = <div>\n    {/* comment */}\n    <a />\n    <b />\n</div>;",
          SyntaxKind.JsxElement,
          { isJsx: true },
        );
        const comment = descendant.getFirstDescendantByKindOrThrow(SyntaxKind.JsxExpression);
        const [a, b] = descendant.getJsxChildren().filter(Node.isJsxSelfClosingElement);
        a.remove();
        expect(a.wasForgotten()).to.be.true;
        expect(comment.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n    {/* comment */}\n    <b />\n</div>;");
      });

      it("should remove all children sequentially while keeping remaining siblings valid", () => {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxElement>(
          "const v = <div>\n    <a />\n    <b />\n</div>;",
          SyntaxKind.JsxElement,
          { isJsx: true },
        );
        const [a, b] = descendant.getJsxChildren().filter(Node.isJsxSelfClosingElement);
        a.remove();
        expect(b.wasForgotten()).to.be.false;
        b.remove();
        expect(b.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const v = <div>\n</div>;");
      });
    });

    describe("inside JsxFragment", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile, descendant } = getInfoFromTextWithDescendant<JsxFragment>(text, SyntaxKind.JsxFragment, { isJsx: true });
        const children = descendant.getJsxChildren().filter(Node.isJsxSelfClosingElement);
        const target = children[index];
        const siblings = children.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        expect(descendant.wasForgotten()).to.be.false;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove children on a single line", () => {
        doTest("const v = <><a /><b /></>;", 0, "const v = <><b /></>;");
        doTest("const v = <><a /></>;", 0, "const v = <></>;");
      });

      it("should remove children on separate lines", () => {
        doTest("const v = <>\n    <a />\n    <b />\n</>;", 0, "const v = <>\n    <b />\n</>;");
        doTest("const v = <>\n    <a />\n    <b />\n</>;", 1, "const v = <>\n    <a />\n</>;");
      });
    });

    describe("inside comma-separated lists", () => {
      function doTest(text: string, index: number, expected: string) {
        const { sourceFile } = getInfo(text);
        const elements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement);
        const target = elements[index];
        const siblings = elements.filter((_, i) => i !== index);
        target.remove();
        expect(target.wasForgotten()).to.be.true;
        for (const sibling of siblings)
          expect(sibling.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      it("should remove from an array literal", () => {
        doTest("const a = [<a />];", 0, "const a = [];");
        doTest("const a = [<a />, <b />, <c />];", 0, "const a = [<b />, <c />];");
        doTest("const a = [<a />, <b />, <c />];", 1, "const a = [<a />, <c />];");
        doTest("const a = [<a />, <b />, <c />];", 2, "const a = [<a />, <b />];");
        doTest("const a = [\n    <a />,\n    <b />,\n];", 0, "const a = [\n    <b />,\n];");
      });

      it("should remove from call expression and new expression arguments", () => {
        doTest("foo(<a />);", 0, "foo();");
        doTest("foo(<a />, <b />);", 0, "foo(<b />);");
        doTest("foo(<a />, <b />);", 1, "foo(<a />);");
        doTest("new Foo(<a />, <b />);", 0, "new Foo(<b />);");
      });
    });

    describe("inside ExpressionStatement", () => {
      it("should remove a standalone expression statement", () => {
        const { sourceFile, descendant } = getInfo("<div />;");
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("");
      });

      it("should remove between other statements", () => {
        const { sourceFile, descendant } = getInfo("const a = 1;\n<div />;\nconst b = 2;");
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      });
    });

    describe("invalid parent contexts", () => {
      function doThrowTest(text: string) {
        const { sourceFile, descendant } = getInfo(text);
        expect(() => descendant.remove()).to.throw(errors.InvalidOperationError);
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw when parent does not allow removal", () => {
        doThrowTest("const v = <div />;");
        doThrowTest("const v = (<div />);");
        doThrowTest("function f() { return <div />; }");
        doThrowTest("const v = <main prop={<div />}></main>;");
        doThrowTest("const v = <main prop=<div />></main>;");
        doThrowTest("const v = <main>{<div />}</main>;");
        doThrowTest("const v = <div /> as any;");
        doThrowTest("const v = [...<div />];");
        doThrowTest("while (a) <div />;");
        doThrowTest("if (a) <div />;");
      });
    });
  });
});
