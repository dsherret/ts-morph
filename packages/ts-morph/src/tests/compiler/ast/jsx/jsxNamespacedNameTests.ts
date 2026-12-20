import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxNamespacedName, Node } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxNamespacedName>(text, SyntaxKind.JsxNamespacedName, { isJsx: true });
}

describe("JsxNamespacedName", () => {
  describe(nameof<JsxNamespacedName>("getNamespace"), () => {
    it("should get the namespace text", () => {
      const { descendant } = getInfo(`const v = <svg xmlns:xlink="http://example.com" />;`);
      expect(descendant.getNamespace()).to.equal("xmlns");
      expect(descendant.getNamespaceNode().getText()).to.equal("xmlns");
    });
  });

  describe(nameof<JsxNamespacedName>("setNamespace"), () => {
    it("should set the namespace on an attribute and a tag name", () => {
      {
        const { descendant, sourceFile } = getInfo(`const v = <svg xmlns:xlink="http://example.com" />;`);
        expect(descendant.setNamespace("xml")).to.equal(descendant);
        expect(descendant.getNamespace()).to.equal("xml");
        expect(sourceFile.getFullText()).to.equal(`const v = <svg xml:xlink="http://example.com" />;`);
      }
      {
        const { descendant, sourceFile } = getInfo(`const v = <svg:path d="M0" />;`);
        descendant.setNamespace("ns");
        expect(sourceFile.getFullText()).to.equal(`const v = <ns:path d="M0" />;`);
      }
    });

    it("should throw for empty or whitespace namespace", () => {
      const { descendant, sourceFile } = getInfo(`const v = <svg:path />;`);
      expect(() => descendant.setNamespace("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setNamespace("   ")).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal(`const v = <svg:path />;`);
    });
  });

  describe(nameof<JsxNamespacedName>("getName"), () => {
    it("should get the name text and satisfy Node.hasName", () => {
      const { descendant } = getInfo(`const v = <svg xmlns:xlink="http://example.com" />;`);
      expect(descendant.getName()).to.equal("xlink");
      expect(descendant.getNameNode().getText()).to.equal("xlink");
      expect(Node.hasName(descendant)).to.be.true;
    });
  });

  describe(nameof<JsxNamespacedName>("setName"), () => {
    it("should set the name on an attribute and a tag name", () => {
      {
        const { descendant, sourceFile } = getInfo(`const v = <svg xmlns:xlink="http://example.com" />;`);
        expect(descendant.setName("lang")).to.equal(descendant);
        expect(descendant.getName()).to.equal("lang");
        expect(sourceFile.getFullText()).to.equal(`const v = <svg xmlns:lang="http://example.com" />;`);
      }
      {
        const { descendant, sourceFile } = getInfo(`const v = <svg:path d="M0" />;`);
        descendant.setName("rect");
        expect(sourceFile.getFullText()).to.equal(`const v = <svg:rect d="M0" />;`);
      }
    });

    it("should throw for empty or whitespace name", () => {
      const { descendant, sourceFile } = getInfo(`const v = <svg:path />;`);
      expect(() => descendant.setName("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setName("   ")).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal(`const v = <svg:path />;`);
    });
  });

  describe(nameof<JsxNamespacedName>("set"), () => {
    it("should set both namespace and name", () => {
      const { descendant, sourceFile } = getInfo(`const v = <svg:path />;`);
      descendant.set({ namespace: "ns", name: "rect" });
      expect(sourceFile.getFullText()).to.equal(`const v = <ns:rect />;`);
    });
  });

  describe(nameof<JsxNamespacedName>("getStructure"), () => {
    it("should get the structure", () => {
      const { descendant } = getInfo(`const v = <svg:path />;`);
      expect(descendant.getStructure()).to.deep.equal({
        namespace: "svg",
        name: "path",
      });
    });
  });
});
