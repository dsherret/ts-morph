import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Identifier, JSDocMemberName, QualifiedName } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocMemberName", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocMemberName>(text, SyntaxKind.JSDocMemberName);
  }

  describe(nameof<JSDocMemberName>("getLeft"), () => {
    it("should get identifier on left", () => {
      const { descendant } = getInfo("/** {@link Foo#bar} */\nlet x;");
      const left = descendant.getLeft();
      expect(left).to.be.instanceOf(Identifier);
      expect(left.getText()).to.equal("Foo");
    });

    it("should get qualified name on left", () => {
      const { descendant } = getInfo("/** {@link A.B#bar} */\nlet x;");
      const left = descendant.getLeft();
      expect(left).to.be.instanceOf(QualifiedName);
      expect(left.getText()).to.equal("A.B");
    });

    it("should get nested JSDocMemberName on left", () => {
      const { descendant } = getInfo("/** {@link A#b#c} */\nlet x;");
      const left = descendant.getLeft();
      expect(left).to.be.instanceOf(JSDocMemberName);
      expect(left.getText()).to.equal("A#b");
      expect((left as JSDocMemberName).getLeft().getText()).to.equal("A");
      expect((left as JSDocMemberName).getRight().getText()).to.equal("b");
    });
  });

  describe(nameof<JSDocMemberName>("getRight"), () => {
    it("should get right identifier", () => {
      const { descendant } = getInfo("/** {@link Foo#bar} */\nlet x;");
      const right = descendant.getRight();
      expect(right).to.be.instanceOf(Identifier);
      expect(right.getText()).to.equal("bar");
    });
  });
});
