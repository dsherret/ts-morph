import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  AbstractableNodeStructure,
  BindingElementStructure,
  ClassDeclarationStructure,
  ImportEqualsDeclarationStructure,
  JsxFragmentStructure,
  Structure,
  StructureKind,
} from "../../../structures";

// most of this code is not worth testing because it's auto generated

describe("Structure", () => {
  describe(nameof(Structure, "hasName"), () => {
    it("should be true when it has a name", () => {
      const structure: ClassDeclarationStructure = { kind: StructureKind.Class, name: "test" };
      if (Structure.hasName(structure))
        assert<IsExact<typeof structure.name, string>>(true);
      expect(Structure.hasName(structure)).to.be.true;
    });

    it("should be false when it doesn't have a name", () => {
      const structure: ClassDeclarationStructure = { kind: StructureKind.Class };
      expect(Structure.hasName(structure)).to.be.false;
    });
  });

  describe("base structure method tests", () => {
    it("should type the type correctly within a guard", () => {
      const structure: Structure & { kind: StructureKind } = { kind: StructureKind.Class };
      if (Structure.isAbstractable(structure))
        assert<IsExact<typeof structure, Structure & { kind: StructureKind } & AbstractableNodeStructure>>(true);
      expect(Structure.isAbstractable(structure)).to.be.true;
    });
  });

  describe("top level structure method types", () => {
    it("should type the type correctly within a guard", () => {
      const structure: Structure & { kind: StructureKind } = { kind: StructureKind.Class };
      if (Structure.isClass(structure))
        assert<IsExact<typeof structure, ClassDeclarationStructure>>(true);
      expect(Structure.isClass(structure)).to.be.true;
    });

    it("should identify binding element structures", () => {
      const structure: Structure & { kind: StructureKind } = { kind: StructureKind.BindingElement };
      if (Structure.isBindingElement(structure))
        assert<IsExact<typeof structure, BindingElementStructure>>(true);
      expect(Structure.isBindingElement(structure)).to.be.true;
    });

    it("should guard case and default clause structures", () => {
      const caseStructure: Structure & { kind: StructureKind } = { kind: StructureKind.CaseClause };
      expect(Structure.isCaseClause(caseStructure)).to.be.true;
      expect(Structure.isExpressioned(caseStructure)).to.be.true;
      expect(Structure.isJSDocable(caseStructure)).to.be.true;
      expect(Structure.isStatemented(caseStructure)).to.be.true;
      expect(Structure.isDefaultClause(caseStructure)).to.be.false;

      const defaultStructure: Structure & { kind: StructureKind } = { kind: StructureKind.DefaultClause };
      expect(Structure.isDefaultClause(defaultStructure)).to.be.true;
      expect(Structure.isStatemented(defaultStructure)).to.be.true;
      expect(Structure.isJSDocable(defaultStructure)).to.be.false;
      expect(Structure.isExpressioned(defaultStructure)).to.be.false;
    });

    it("should identify JsxFragment structures", () => {
      const structure: Structure & { kind: StructureKind } = { kind: StructureKind.JsxFragment };
      if (Structure.isJsxFragment(structure))
        assert<IsExact<typeof structure, JsxFragmentStructure>>(true);
      expect(Structure.isJsxFragment(structure)).to.be.true;
      expect(Structure.isJsxElement(structure)).to.be.false;
    });

    it("should identify ImportEqualsDeclaration structures", () => {
      const structure: Structure & { kind: StructureKind } = { kind: StructureKind.ImportEquals };
      if (Structure.isImportEquals(structure))
        assert<IsExact<typeof structure, ImportEqualsDeclarationStructure>>(true);
      expect(Structure.isImportEquals(structure)).to.be.true;
      expect(Structure.isImportDeclaration(structure)).to.be.false;
      expect(Structure.isExportable(structure)).to.be.true;
      expect(Structure.isJSDocable(structure)).to.be.true;
      expect(Structure.isNamed(structure)).to.be.true;
    });
  });
});
