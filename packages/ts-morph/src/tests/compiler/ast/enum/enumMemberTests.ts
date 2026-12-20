import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { EnumDeclaration, EnumMember, QuoteKind } from "../../../../compiler";
import { EnumMemberSpecificStructure, EnumMemberStructure, OptionalKind, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, OptionalTrivia } from "../../testHelpers";

function getInfoFromTextWithFirstMember(text: string) {
  const obj = getInfoFromText<EnumDeclaration>(text);
  const firstEnumMember = obj.firstChild.getMembers()[0];
  return { ...obj, firstEnumMember };
}

describe("EnumMember", () => {
  describe(nameof<EnumMember>("getValue"), () => {
    describe("number enum", () => {
      const { firstChild } = getInfoFromTextWithFirstMember("enum MyEnum {myMember1=4,myMember2}");
      const members = firstChild.getMembers();

      it("should get the correct value for members with an initializer", () => {
        expect(members[0].getValue()).to.equal(4);
      });

      it("should get the correct value for members without an initializer", () => {
        expect(members[1].getValue()).to.equal(5);
      });
    });

    describe("string enum", () => {
      const { firstEnumMember } = getInfoFromTextWithFirstMember("enum MyEnum {member = 'str'}");

      it("should get the correct value for member", () => {
        expect(firstEnumMember.getValue()).to.equal("str");
      });
    });
  });

  describe(nameof<EnumMember>("setValue"), () => {
    function doTest(text: string, value: string | number, expected: string) {
      const { firstChild, firstEnumMember } = getInfoFromTextWithFirstMember(text);
      firstEnumMember.setValue(value);
      expect(firstChild.getText()).to.equal(expected);
    }

    it("should set the value to a string", () => {
      doTest("enum MyEnum { member }", "str", `enum MyEnum { member = "str" }`);
    });

    it("should escape a string with a quote in it", () => {
      doTest("enum MyEnum { member }", "st\"r", `enum MyEnum { member = "st\\"r" }`);
    });

    it("should escape a string with a newline in it", () => {
      doTest("enum MyEnum { member }", "st\nr", `enum MyEnum { member = "st\\\nr" }`);
    });

    it("should set the value for to a number", () => {
      doTest("enum MyEnum { member }", 5, `enum MyEnum { member = 5 }`);
    });
  });

  describe(nameof<EnumMember>("remove"), () => {
    it("should remove the member and its comma when its the only member", () => {
      const { firstEnumMember, firstChild, sourceFile } = getInfoFromTextWithFirstMember("enum MyEnum {\n  member,\n}\n");
      firstEnumMember.remove();
      expect(sourceFile.getText()).to.equal("enum MyEnum {\n}\n");
    });

    it("should remove the member and its comma when it's the first member", () => {
      const { firstEnumMember, firstChild, sourceFile } = getInfoFromTextWithFirstMember("enum MyEnum {\n  member1 = 2,\n  member2\n}\n");
      firstEnumMember.remove();
      expect(sourceFile.getText()).to.equal("enum MyEnum {\n  member2\n}\n");
    });

    it("should remove the member when it's the last member", () => {
      const { firstChild, sourceFile } = getInfoFromTextWithFirstMember("enum MyEnum {\n  member1 = 2,\n  member2\n}\n");
      firstChild.getMembers()[1].remove();
      expect(sourceFile.getText()).to.equal("enum MyEnum {\n  member1 = 2,\n}\n");
    });

    it("should remove the member when it's in the middle", () => {
      const { firstChild, sourceFile } = getInfoFromTextWithFirstMember("enum MyEnum {\n  member1 = 2,\n  member2,\n  member3\n}\n");
      firstChild.getMembers()[1].remove();
      expect(sourceFile.getText()).to.equal("enum MyEnum {\n  member1 = 2,\n  member3\n}\n");
    });
  });

  describe(nameof<EnumMember>("set"), () => {
    function doTest(code: string, structure: Partial<EnumMemberStructure>, expectedCode: string) {
      const { firstEnumMember, sourceFile } = getInfoFromTextWithFirstMember(code);
      firstEnumMember.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not change anything when nothing was specified", () => {
      doTest("enum Identifier { member = 5 }", {}, "enum Identifier { member = 5 }");
    });

    it("should remove the value when providing undefined for that property", () => {
      doTest("enum Identifier { member = 5 }", { value: undefined }, "enum Identifier { member }");
    });

    it("should not remove the initializer when providing an initializer and undefined value", () => {
      doTest("enum Identifier { member = 5 }", { initializer: "6", value: undefined }, "enum Identifier { member = 6 }");
    });

    it("should change when specifying", () => {
      const structure: OptionalKind<MakeRequired<EnumMemberSpecificStructure>> = {
        value: 5,
      };
      doTest("enum Identifier { member }", structure, "enum Identifier { member = 5 }");
    });

    it("should auto-quote invalid member names and respect quoteKind", () => {
      doTest("enum Identifier { member = 5 }", { name: "a-b" }, `enum Identifier { "a-b" = 5 }`);
      doTest("enum Identifier { member = 5 }", { name: "123" }, `enum Identifier { "123" = 5 }`);
      doTest("enum Identifier { member = 5 }", { name: "#foo" }, `enum Identifier { "#foo" = 5 }`);
      doTest("enum Identifier { member = 5 }", { name: "[x]" }, `enum Identifier { "[x]" = 5 }`);
      doTest("enum Identifier { member = 5 }", { name: "do" }, `enum Identifier { "do" = 5 }`);
      doTest("enum Identifier { member = 5 }", { name: "type" }, "enum Identifier { type = 5 }");
      doTest("enum Identifier { member = 5 }", { name: "𐐀" }, "enum Identifier { 𐐀 = 5 }");
      doTest("enum Identifier { member = 5 }", { name: "'str'" }, "enum Identifier { 'str' = 5 }");

      const { firstEnumMember, sourceFile, project } = getInfoFromTextWithFirstMember("enum Identifier { 'str' = 5 }");
      firstEnumMember.set(firstEnumMember.getStructure());
      expect(sourceFile.getFullText()).to.equal("enum Identifier { 'str' = 5 }");

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      firstEnumMember.set({ name: "a-b" });
      expect(sourceFile.getFullText()).to.equal("enum Identifier { 'a-b' = 5 }");
    });
  });

  describe(nameof<EnumMember>("getStructure"), () => {
    function doTest(code: string, expected: OptionalTrivia<MakeRequired<EnumMemberStructure>>) {
      const { firstEnumMember } = getInfoFromTextWithFirstMember(code);
      expect(firstEnumMember.getStructure()).to.deep.equal(fillStructures.enumMember(expected));
    }

    // Note: Ensure `initializer` always exists, because people may assign identifiers
    // to enum members (ex. `enum Enum { member = myValue }`).
    it("should get structure from an empty enum member", () => {
      doTest("enum a { member }", {
        kind: StructureKind.EnumMember,
        name: "member",
        initializer: undefined,
        docs: [],
        value: undefined,
      });
    });

    it("should get structure when everything is filled", () => {
      const code = `
enum b {
    /** Test */
    'str' = 3.14
}`;
      doTest(code, {
        kind: StructureKind.EnumMember,
        name: "'str'",
        initializer: "3.14",
        docs: [{ description: "Test" }],
        value: undefined,
      });
    });
  });
});
