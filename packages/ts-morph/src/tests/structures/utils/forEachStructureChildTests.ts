import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  CaseClauseStructure,
  ClassDeclarationStructure,
  DefaultClauseStructure,
  forEachStructureChild,
  ImportEqualsDeclarationStructure,
  InterfaceDeclarationStructure,
  JsxAttributeStructure,
  JsxElementStructure,
  JsxFragmentStructure,
  JsxSelfClosingElementStructure,
  PropertyAssignmentStructure,
  PropertySignatureStructure,
  Structure,
  StructureKind,
  Structures,
} from "../../../structures";
import { getInfoFromText } from "../../compiler/testHelpers";

describe("forEachStructureChild", () => {
  it("should return a child in a child array of unknown structures", () => {
    const structure = getInfoFromText("class C {} interface I {} class T {}").sourceFile.getStructure();
    const interfaceStructure = forEachStructureChild(structure, child => {
      return child.kind === StructureKind.Interface ? child : undefined;
    });
    assert<IsExact<typeof interfaceStructure, InterfaceDeclarationStructure | undefined>>(true);

    expect(interfaceStructure).to.not.be.undefined;
    expect(interfaceStructure!.kind).to.equal(StructureKind.Interface);
  });

  it("should return a child in a child array of known structure kinds where the structures don't have kinds", () => {
    const structure: InterfaceDeclarationStructure = {
      kind: StructureKind.Interface,
      name: "MyInterface",
      properties: [{ name: "p1" }, { name: "p2" }, { name: "p3" }],
    };
    const propertyStructure = forEachStructureChild(structure, child => {
      return child.kind === StructureKind.PropertySignature && child.name === "p2" ? child : undefined;
    });
    assert<IsExact<typeof propertyStructure, PropertySignatureStructure | undefined>>(true);

    expect(propertyStructure).to.not.be.undefined;
    expect(propertyStructure!.kind).to.equal(StructureKind.PropertySignature);
    expect(propertyStructure!.name).to.equal("p2");

    // should be the same reference so that updates to this structure affect the main reference
    expect(propertyStructure).to.equal(structure.properties![1]);
  });

  it("should handle a passed in array", () => {
    const structures: Structures[] = [{
      kind: StructureKind.Interface,
      name: "I",
    }, {
      kind: StructureKind.Class,
      name: "C",
    }];
    const structure = forEachStructureChild(structures, child => {
      return child.kind === StructureKind.Class ? child : undefined;
    });
    assert<IsExact<typeof structure, ClassDeclarationStructure | undefined>>(true);

    expect(structure).to.not.be.undefined;
    expect(structure!.kind).to.equal(StructureKind.Class);
  });

  it("should visit docs on newly JSDocable structures", () => {
    const structure: PropertyAssignmentStructure = {
      kind: StructureKind.PropertyAssignment,
      name: "a",
      initializer: "1",
      docs: [{ kind: StructureKind.JSDoc, description: "Doc" }],
    };
    expect(Structure.isJSDocable(structure)).to.be.true;
    const jsDoc = forEachStructureChild(structure, child => child.kind === StructureKind.JSDoc ? child : undefined);
    expect(jsDoc).to.not.be.undefined;
    expect(jsDoc!.description).to.equal("Doc");
  });

  it("should visit docs and statements on case and default clause structures", () => {
    const caseStructure: CaseClauseStructure = {
      kind: StructureKind.CaseClause,
      expression: "1",
      docs: [{ kind: StructureKind.JSDoc, description: "Case doc" }],
      statements: [{ kind: StructureKind.VariableStatement, declarations: [{ name: "a", initializer: "1" }] }],
    };
    const caseDoc = forEachStructureChild(caseStructure, child => child.kind === StructureKind.JSDoc ? child : undefined);
    expect(caseDoc?.description).to.equal("Case doc");
    const caseVarStmt = forEachStructureChild(caseStructure, child => child.kind === StructureKind.VariableStatement ? child : undefined);
    expect(caseVarStmt?.declarations[0].name).to.equal("a");

    const defaultStructure: DefaultClauseStructure = {
      kind: StructureKind.DefaultClause,
      statements: [{ kind: StructureKind.VariableStatement, declarations: [{ name: "b", initializer: "2" }] }],
    };
    const defaultVarStmt = forEachStructureChild(defaultStructure, child => child.kind === StructureKind.VariableStatement ? child : undefined);
    expect(defaultVarStmt?.declarations[0].name).to.equal("b");
  });

  it("should visit children of JsxElementStructure and JsxFragmentStructure", () => {
    const elementStructure: JsxElementStructure = {
      kind: StructureKind.JsxElement,
      name: "div",
      children: [
        "text",
        writer => writer.write("{expr}"),
        { kind: StructureKind.JsxSelfClosingElement, name: "hr" },
        { kind: StructureKind.JsxFragment, children: [{ kind: StructureKind.JsxElement, name: "span" }] },
      ],
    };
    const elementVisitedKinds: StructureKind[] = [];
    forEachStructureChild(elementStructure, child => {
      elementVisitedKinds.push(child.kind);
    });
    expect(elementVisitedKinds).to.deep.equal([StructureKind.JsxSelfClosingElement, StructureKind.JsxFragment]);

    const fragmentStructure: JsxFragmentStructure = {
      kind: StructureKind.JsxFragment,
      children: [
        "hello",
        { kind: StructureKind.JsxElement, name: "p" },
        { kind: StructureKind.JsxSelfClosingElement, name: "br" },
      ],
    };
    const fragmentVisitedKinds: StructureKind[] = [];
    forEachStructureChild(fragmentStructure, child => {
      fragmentVisitedKinds.push(child.kind);
    });
    expect(fragmentVisitedKinds).to.deep.equal([StructureKind.JsxElement, StructureKind.JsxSelfClosingElement]);
  });

  it("should assign default kinds to kindless JSX attributes and children", () => {
    const elementStructure: JsxElementStructure = {
      kind: StructureKind.JsxElement,
      name: "div",
      attributes: [
        { name: "id", initializer: `"main"` },
        { kind: StructureKind.JsxSpreadAttribute, expression: "props" },
      ],
      children: [
        "text",
        writer => writer.write("{expr}"),
        { name: "span", bodyText: "hi" },
        { kind: StructureKind.JsxSelfClosingElement, name: "hr" },
        { kind: StructureKind.JsxFragment, children: [{ name: "em" }] },
      ],
    };

    const visited: Structures[] = [];
    forEachStructureChild(elementStructure, child => {
      visited.push(child);
    });

    expect(visited.map(c => c.kind)).to.deep.equal([
      StructureKind.JsxAttribute,
      StructureKind.JsxSpreadAttribute,
      StructureKind.JsxElement,
      StructureKind.JsxSelfClosingElement,
      StructureKind.JsxFragment,
    ]);
    // same object references with kind populated in place
    expect(visited[0]).to.equal(elementStructure.attributes![0]);
    expect((elementStructure.attributes![0] as JsxAttributeStructure).kind).to.equal(StructureKind.JsxAttribute);
    expect(visited[2]).to.equal(elementStructure.children![2]);
    expect((elementStructure.children![2] as JsxElementStructure).kind).to.equal(StructureKind.JsxElement);

    const selfClosingStructure: JsxSelfClosingElementStructure = {
      kind: StructureKind.JsxSelfClosingElement,
      name: "Input",
      attributes: [
        { name: "type", initializer: `"text"` },
        { kind: StructureKind.JsxSpreadAttribute, expression: "rest" },
      ],
    };
    const selfClosingVisited: Structures[] = [];
    forEachStructureChild(selfClosingStructure, child => {
      selfClosingVisited.push(child);
    });
    expect(selfClosingVisited.map(c => c.kind)).to.deep.equal([
      StructureKind.JsxAttribute,
      StructureKind.JsxSpreadAttribute,
    ]);
    expect(selfClosingVisited[0]).to.equal(selfClosingStructure.attributes![0]);

    const fragmentStructure: JsxFragmentStructure = {
      kind: StructureKind.JsxFragment,
      children: [
        "hello",
        { name: "p", bodyText: "text" },
        { kind: StructureKind.JsxSelfClosingElement, name: "br" },
      ],
    };
    const fragmentVisited: Structures[] = [];
    forEachStructureChild(fragmentStructure, child => {
      fragmentVisited.push(child);
    });
    expect(fragmentVisited.map(c => c.kind)).to.deep.equal([
      StructureKind.JsxElement,
      StructureKind.JsxSelfClosingElement,
    ]);
    expect(fragmentVisited[0]).to.equal(fragmentStructure.children![1]);
  });

  it("should visit kindless docs in forAllIfStructure", () => {
    const structure: PropertyAssignmentStructure = {
      kind: StructureKind.PropertyAssignment,
      name: "a",
      initializer: "1",
      docs: ["string doc", { description: "Kindless doc" }],
    };
    const jsDoc = forEachStructureChild(structure, child => child.kind === StructureKind.JSDoc ? child : undefined);
    expect(jsDoc).to.not.be.undefined;
    expect(jsDoc!.description).to.equal("Kindless doc");
    expect(jsDoc).to.equal(structure.docs![1]);
  });

  it("should visit docs on ImportEqualsDeclarationStructure and visit ImportEquals inside SourceFileStructure", () => {
    const importEquals: ImportEqualsDeclarationStructure = {
      kind: StructureKind.ImportEquals,
      name: "foo",
      moduleReference: `require("./foo")`,
      docs: [{ description: "Import equals doc" }],
    };
    const jsDoc = forEachStructureChild(importEquals, child => child.kind === StructureKind.JSDoc ? child : undefined);
    expect(jsDoc).to.not.be.undefined;
    expect(jsDoc!.description).to.equal("Import equals doc");
    expect(jsDoc).to.equal(importEquals.docs![0]);

    const sourceFileStructure = getInfoFromText(`import foo = require("./foo");`).sourceFile.getStructure();
    const found = forEachStructureChild(sourceFileStructure, child => child.kind === StructureKind.ImportEquals ? child : undefined);
    assert<IsExact<typeof found, ImportEqualsDeclarationStructure | undefined>>(true);
    expect(found).to.not.be.undefined;
    expect(found!.name).to.equal("foo");
  });
});
