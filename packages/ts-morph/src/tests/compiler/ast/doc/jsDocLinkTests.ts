import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Identifier, JSDocLink, JSDocLinkCode, JSDocLinkPlain, JSDocMemberName, QualifiedName } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocLink", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocLink>(text, SyntaxKind.JSDocLink);
  }

  describe(nameof<JSDocLink>("getName"), () => {
    it("should get identifier name", () => {
      const { descendant } = getInfo("/** {@link Foo} */\nlet x;");
      expect(descendant.getName()).to.equal("Foo");
      expect(descendant.getNameOrThrow()).to.equal("Foo");
      expect(descendant.getNameNode()).to.be.instanceOf(Identifier);
      expect(descendant.getNameNodeOrThrow().getText()).to.equal("Foo");
    });

    it("should get qualified name", () => {
      const { descendant } = getInfo("/** {@link A.B.C} */\nlet x;");
      expect(descendant.getName()).to.equal("A.B.C");
      expect(descendant.getNameNode()).to.be.instanceOf(QualifiedName);
    });

    it("should get member name", () => {
      const { descendant } = getInfo("/** {@link Foo#bar baz} */\nlet x;");
      expect(descendant.getName()).to.equal("Foo#bar");
      expect(descendant.getNameNode()).to.be.instanceOf(JSDocMemberName);
    });

    it("should return undefined when link has no target name", () => {
      const { descendant } = getInfo("/** {@link} */\nlet x;");
      expect(descendant.getName()).to.be.undefined;
      expect(() => descendant.getNameOrThrow()).to.throw();
      expect(descendant.getNameNode()).to.be.undefined;
      expect(() => descendant.getNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocLink>("getLinkText"), () => {
    it("should get link text following name", () => {
      const { descendant } = getInfo("/** {@link Foo bar baz} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("bar baz");
      expect(descendant.getText()).to.equal("{@link Foo bar baz}");
    });

    it("should return empty string when no link text exists", () => {
      const { descendant } = getInfo("/** {@link Foo} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("");
    });
  });
});

describe("JSDocLinkCode", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocLinkCode>(text, SyntaxKind.JSDocLinkCode);
  }

  describe(nameof<JSDocLinkCode>("getName"), () => {
    it("should get name and name node", () => {
      const { descendant } = getInfo("/** {@linkcode Foo#bar display} */\nlet x;");
      expect(descendant.getName()).to.equal("Foo#bar");
      expect(descendant.getNameOrThrow()).to.equal("Foo#bar");
      expect(descendant.getNameNode()).to.be.instanceOf(JSDocMemberName);
      expect(descendant.getNameNodeOrThrow().getText()).to.equal("Foo#bar");
    });

    it("should return undefined when no target name exists", () => {
      const { descendant } = getInfo("/** {@linkcode} */\nlet x;");
      expect(descendant.getName()).to.be.undefined;
      expect(() => descendant.getNameOrThrow()).to.throw();
      expect(descendant.getNameNode()).to.be.undefined;
      expect(() => descendant.getNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocLinkCode>("getLinkText"), () => {
    it("should get link text", () => {
      const { descendant } = getInfo("/** {@linkcode Foo display} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("display");
    });

    it("should return empty string when no link text exists", () => {
      const { descendant } = getInfo("/** {@linkcode Foo} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("");
    });
  });
});

describe("JSDocLinkPlain", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocLinkPlain>(text, SyntaxKind.JSDocLinkPlain);
  }

  describe(nameof<JSDocLinkPlain>("getName"), () => {
    it("should get name and name node", () => {
      const { descendant } = getInfo("/** {@linkplain A.B label} */\nlet x;");
      expect(descendant.getName()).to.equal("A.B");
      expect(descendant.getNameOrThrow()).to.equal("A.B");
      expect(descendant.getNameNode()).to.be.instanceOf(QualifiedName);
      expect(descendant.getNameNodeOrThrow().getText()).to.equal("A.B");
    });

    it("should return undefined when no target name exists", () => {
      const { descendant } = getInfo("/** {@linkplain} */\nlet x;");
      expect(descendant.getName()).to.be.undefined;
      expect(() => descendant.getNameOrThrow()).to.throw();
      expect(descendant.getNameNode()).to.be.undefined;
      expect(() => descendant.getNameNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocLinkPlain>("getLinkText"), () => {
    it("should get link text", () => {
      const { descendant } = getInfo("/** {@linkplain Foo label} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("label");
    });

    it("should return empty string when no link text exists", () => {
      const { descendant } = getInfo("/** {@linkplain Foo} */\nlet x;");
      expect(descendant.getLinkText()).to.equal("");
    });
  });
});
