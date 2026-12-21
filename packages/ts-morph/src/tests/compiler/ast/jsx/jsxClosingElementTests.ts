import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxClosingElement } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxClosingElement>(text, SyntaxKind.JsxClosingElement, { isJsx: true });
}

describe("JsxClosingElement", () => {
  describe(nameof<JsxClosingElement>("getTagName"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagName()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx></jsx>);`, "jsx");
      doTest(`var t = (<Foo.Bar></Foo.Bar>);`, "Foo.Bar");
    });
  });

  describe(nameof<JsxClosingElement>("setTagName"), () => {
    it("should set the tag name", () => {
      const { descendant } = getInfo(`var t = (<jsx></jsx>);`);
      expect(descendant.setTagName("div")).to.equal(descendant);
      expect(descendant.getTagName()).to.equal("div");
      expect(descendant.getText()).to.equal("</div>");
    });

    it("should throw for empty or whitespace tag name", () => {
      const { descendant } = getInfo(`var t = (<jsx></jsx>);`);
      expect(() => descendant.setTagName("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setTagName(" ")).to.throw(errors.ArgumentError);
    });
  });

  describe(nameof<JsxClosingElement>("getTagNameNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagNameNode().getText()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx></jsx>);`, "jsx");
    });
  });
});
