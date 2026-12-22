import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JSDocNameReference, JSDocSeeTag, Node, QualifiedName } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocSeeTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocSeeTag>(text, SyntaxKind.JSDocSeeTag);
  }

  describe(nameof<JSDocSeeTag>("getNameReference"), () => {
    it("should get name reference for simple identifier", () => {
      const { descendant } = getInfo("/** @see Foo */\nlet x;");
      expect(Node.isJSDocTypeExpressionableTag(descendant)).to.be.false;
      const ref = descendant.getNameReference();
      expect(ref).to.be.instanceOf(JSDocNameReference);
      expect(ref!.getName().getText()).to.equal("Foo");
      expect(descendant.getNameReferenceOrThrow()).to.equal(ref);
    });

    it("should get name reference for braced qualified name with comment", () => {
      const { descendant } = getInfo("/** @see {Foo.bar} desc */\nlet x;");
      const ref = descendant.getNameReferenceOrThrow();
      expect(ref.getName()).to.be.instanceOf(QualifiedName);
      expect(ref.getName().getText()).to.equal("Foo.bar");
      expect(descendant.getCommentText()).to.equal("desc");
    });

    it("should return undefined when @see uses inline {@link}", () => {
      const { descendant } = getInfo("/** @see {@link Foo} */\nlet x;");
      expect(descendant.getNameReference()).to.be.undefined;
      expect(() => descendant.getNameReferenceOrThrow()).to.throw();
    });

    it("should return undefined when @see uses markdown link", () => {
      const { descendant } = getInfo("/** @see [example](https://example.com) */\nlet x;");
      expect(descendant.getNameReference()).to.be.undefined;
      expect(() => descendant.getNameReferenceOrThrow()).to.throw();
    });

    it("should return undefined when @see is empty", () => {
      const { descendant } = getInfo("/** @see */\nlet x;");
      expect(descendant.getNameReference()).to.be.undefined;
      expect(() => descendant.getNameReferenceOrThrow()).to.throw();
    });
  });
});
