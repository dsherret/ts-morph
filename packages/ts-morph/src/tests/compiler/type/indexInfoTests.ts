import { IndexKind, nameof } from "@ts-morph/common";
import { expect } from "chai";
import { IndexInfo, IndexSignatureDeclaration } from "../../../compiler";
import { IndexInfo as MainIndexInfo, IndexKind as MainIndexKind } from "../../../main";
import { getInfoFromText } from "../testHelpers";

describe("IndexInfo", () => {
  function getIndexInfos(text: string) {
    const info = getInfoFromText(text);
    const type = info.sourceFile.getVariableDeclarations()[0].getType();
    return { ...info, type, indexInfos: type.getIndexInfos() };
  }

  it("should export IndexInfo and IndexKind from main", () => {
    expect(MainIndexInfo).to.equal(IndexInfo);
    expect(MainIndexKind).to.equal(IndexKind);
  });

  describe(nameof<IndexInfo>("compilerObject"), () => {
    it("should get the underlying compiler index info", () => {
      const { project, type, indexInfos } = getIndexInfos("let t: { [key: string]: number };");
      const compilerIndexInfo = project.getTypeChecker().compilerObject.getIndexInfoOfType(type.compilerType, IndexKind.String);
      expect(indexInfos[0].compilerObject.keyType).to.equal(compilerIndexInfo!.keyType);
      expect(indexInfos[0].compilerObject.valueType).to.equal(compilerIndexInfo!.valueType);
      expect(indexInfos[0].compilerObject.isReadonly).to.equal(compilerIndexInfo!.isReadonly);
    });
  });

  describe(nameof<IndexInfo>("getKeyType"), () => {
    it("should get the string key type", () => {
      const { indexInfos } = getIndexInfos("let t: { [key: string]: number };");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getKeyType().getText()).to.equal("string");
    });

    it("should get the number key type", () => {
      const { indexInfos } = getIndexInfos("let t: { [key: number]: string };");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getKeyType().getText()).to.equal("number");
    });

    it("should get the symbol key type", () => {
      const { indexInfos } = getIndexInfos("let t: { [key: symbol]: boolean };");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getKeyType().getText()).to.equal("symbol");
    });

    it("should get the template literal key type", () => {
      const { indexInfos } = getIndexInfos("let t: { [key: `data-${string}`]: number };");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getKeyType().getText()).to.equal("`data-${string}`");
    });
  });

  describe(nameof<IndexInfo>("getType"), () => {
    it("should get the value type for a type literal", () => {
      const { indexInfos } = getIndexInfos("interface HelloType { a: string; } type Obj = { [key: string]: HelloType }; let t: Obj;");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getType().getText()).to.equal("HelloType");
    });

    it("should get the instantiated value type for a generic interface", () => {
      const { indexInfos } = getIndexInfos("interface Dict<T> { [key: string]: T; } let t: Dict<boolean>;");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getType().getText()).to.equal("boolean");
    });

    it("should get the value type for a mapped type", () => {
      const { indexInfos } = getIndexInfos("type Mapped = { [K in string]: number }; let t: Mapped;");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getType().getText()).to.equal("number");
    });
  });

  describe(nameof<IndexInfo>("isReadonly"), () => {
    it("should return false when not readonly", () => {
      const { indexInfos } = getIndexInfos("let t: { [key: string]: number };");
      expect(indexInfos[0].isReadonly()).to.be.false;
    });

    it("should return true when readonly", () => {
      const { indexInfos } = getIndexInfos("let t: { readonly [key: string]: number };");
      expect(indexInfos[0].isReadonly()).to.be.true;
    });

    it("should return true for a readonly mapped type", () => {
      const { indexInfos } = getIndexInfos("type ReadonlyMapped = { readonly [K in string]: number }; let t: ReadonlyMapped;");
      expect(indexInfos[0].isReadonly()).to.be.true;
    });
  });

  describe(nameof<IndexInfo>("getDeclaration"), () => {
    it("should get the declaration for a type literal", () => {
      const { sourceFile } = getInfoFromText("interface HelloType {} type Obj = { [key: string]: HelloType };");
      const typeAlias = sourceFile.getTypeAliasOrThrow("Obj");
      const indexInfo = typeAlias.getType().getIndexInfoOrThrow(IndexKind.String);
      const declaration = indexInfo.getDeclaration();
      expect(declaration).to.be.instanceOf(IndexSignatureDeclaration);
      expect(declaration!.getText()).to.equal("[key: string]: HelloType");
      expect(declaration!.getKeyName()).to.equal("key");
      expect(declaration!.getReturnType().getText()).to.equal("HelloType");
    });

    it("should return the same wrapped IndexSignatureDeclaration node for an interface", () => {
      const { sourceFile } = getInfoFromText("interface MyInterface { [key: string]: object; [index: number]: Date; }");
      const interfaceDec = sourceFile.getInterfaceOrThrow("MyInterface");
      const type = interfaceDec.getType();

      const stringIndexInfo = type.getIndexInfoOrThrow(IndexKind.String);
      const numberIndexInfo = type.getIndexInfoOrThrow(IndexKind.Number);
      expect(stringIndexInfo.getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[0]);
      expect(numberIndexInfo.getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[1]);
    });

    it("should get the declaration for a class index signature", () => {
      const { sourceFile } = getInfoFromText("class MyClass { readonly [key: string]: number; }");
      const classDec = sourceFile.getClassOrThrow("MyClass");
      const indexInfo = classDec.getType().getIndexInfoOrThrow(IndexKind.String);
      const declaration = indexInfo.getDeclaration();
      expect(declaration).to.be.instanceOf(IndexSignatureDeclaration);
      expect(declaration!.getText()).to.equal("readonly [key: string]: number;");
      expect(indexInfo.isReadonly()).to.be.true;
    });

    it("should get the declaration for symbol and template literal index signatures", () => {
      const { sourceFile } = getInfoFromText("interface Multi { [key: symbol]: boolean; [key: `prefix_${string}`]: number; }");
      const interfaceDec = sourceFile.getInterfaceOrThrow("Multi");
      const indexInfos = interfaceDec.getType().getIndexInfos();
      expect(indexInfos.length).to.equal(2);
      expect(indexInfos.map(i => i.getDeclaration())).to.deep.equal(interfaceDec.getIndexSignatures());
    });

    it("should get the inherited declaration from a base interface", () => {
      const { sourceFile } = getInfoFromText("interface Base { [key: string]: number; } interface Derived extends Base { a: number; }");
      const baseDec = sourceFile.getInterfaceOrThrow("Base");
      const derivedDec = sourceFile.getInterfaceOrThrow("Derived");
      const indexInfo = derivedDec.getType().getIndexInfoOrThrow(IndexKind.String);
      expect(indexInfo.getDeclaration()).to.equal(baseDec.getIndexSignatures()[0]);
    });

    it("should get the declaration from another source file", () => {
      const { project, sourceFile } = getInfoFromText("import { Base } from './base'; let x: Base;");
      const baseFile = project.createSourceFile("base.ts", "export interface Base { [key: string]: number; }");
      const expectedDecl = baseFile.getInterfaceOrThrow("Base").getIndexSignatures()[0];

      const indexInfo = sourceFile.getVariableDeclarationOrThrow("x").getType().getIndexInfoOrThrow(IndexKind.String);
      const declaration = indexInfo.getDeclaration();
      expect(declaration).to.equal(expectedDecl);
      expect(declaration!.getSourceFile()).to.equal(baseFile);
    });

    it("should return the same declaration for index infos produced by a union key type", () => {
      const { sourceFile } = getInfoFromText("interface UnionKey { [key: string | number]: string; }");
      const interfaceDec = sourceFile.getInterfaceOrThrow("UnionKey");
      const indexInfos = interfaceDec.getType().getIndexInfos();
      expect(indexInfos.length).to.equal(2);
      expect(indexInfos[0].getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[0]);
      expect(indexInfos[1].getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[0]);
    });

    it("should return undefined for a mapped type", () => {
      const { indexInfos } = getIndexInfos("type Mapped = { [K in string]: number }; let t: Mapped;");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getDeclaration()).to.be.undefined;
    });

    it("should return undefined for a union of types with index signatures", () => {
      const { indexInfos } = getIndexInfos("type A = { [k: string]: number }; type B = { [k: string]: string }; let t: A | B;");
      expect(indexInfos.length).to.equal(1);
      expect(indexInfos[0].getType().getText()).to.equal("string | number");
      expect(indexInfos[0].getDeclaration()).to.be.undefined;
    });
  });

  describe(nameof<IndexInfo>("getDeclarationOrThrow"), () => {
    it("should get the declaration when it exists", () => {
      const { sourceFile } = getInfoFromText("interface MyInterface { [key: string]: number; }");
      const interfaceDec = sourceFile.getInterfaceOrThrow("MyInterface");
      const indexInfo = interfaceDec.getType().getIndexInfoOrThrow(IndexKind.String);
      expect(indexInfo.getDeclarationOrThrow()).to.equal(interfaceDec.getIndexSignatures()[0]);
    });

    it("should throw when there is no declaration", () => {
      const { indexInfos } = getIndexInfos("type Mapped = { [K in string]: number }; let t: Mapped;");
      expect(() => indexInfos[0].getDeclarationOrThrow()).to.throw("Expected to find an index signature declaration.");
      expect(() => indexInfos[0].getDeclarationOrThrow("Custom error.")).to.throw("Custom error.");
    });
  });
});
