import { ElementFlags, errors, IndexKind, InMemoryFileSystemHost, nameof, ObjectFlags, SymbolFlags, ts, TypeFlags, TypeFormatFlags } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { FunctionDeclaration, Node, SourceFile, Symbol, Type, TypeAliasDeclaration, VariableStatement } from "../../../compiler";
import { ElementFlags as MainElementFlags } from "../../../main";
import { getInfoFromText } from "../testHelpers";

describe("Type", () => {
  function getInfoFromTextWithTypeChecking<T extends Node>(text: string) {
    return getInfoFromText<T>(text, {
      host: new InMemoryFileSystemHost(),
      includeLibDts: true,
      compilerOptions: { strictNullChecks: true },
    });
  }

  function getTypeFromText(text: string) {
    const result = getInfoFromTextWithTypeChecking<VariableStatement>(text);
    return { ...result, firstType: result.firstChild.getDeclarations()[0].getType() };
  }

  function getTypeAliasTypeFromText(text: string) {
    const result = getInfoFromTextWithTypeChecking<TypeAliasDeclaration>(text);
    return { ...result, firstType: result.firstChild.getTypeNodeOrThrow().getType() };
  }

  // todo: move all the tests to happen in here because this will speed up the tests quite a lot
  describe("fast test", () => {
    const text = `
enum EmptyEnum { }
enum MyEnum { value, value2, value3 }
declare function getEnumValue(): number;
enum SingleNumericEnum { A = 1 }
enum SingleStringEnum { A = "a" }
enum SingleUninitializedEnum { A }
enum SingleComputedEnum { A = getEnumValue() }
const enum SingleConstEnum { A = 1 }
declare enum DeclareSingleEnum { A = 1 }
declare enum DeclareSingleUninitializedEnum { A }
enum DuplicateValueEnum { A = 1, B = 1 }
enum MergedMultiEnum { A = 1 }
enum MergedMultiEnum { B = 2 }
enum MergedSingleEnum { A = 1 }
enum MergedSingleEnum {}
interface MyInterface { prop: string; }
interface MyInterface2 { prop2: string; }
class MyClass {}
class EnumPropsClass {
  singleNumericProp = SingleNumericEnum.A;
  readonly singleNumericReadonlyProp = SingleNumericEnum.A;
  readonly singleNumericAnnotatedReadonlyProp: SingleNumericEnum = SingleNumericEnum.A;
  singleStringProp = SingleStringEnum.A;
  singleUninitializedProp = SingleUninitializedEnum.A;
  singleComputedProp = SingleComputedEnum.A;
  singleConstProp = SingleConstEnum.A;
  declareSingleProp = DeclareSingleEnum.A;
  declareSingleUninitializedProp = DeclareSingleUninitializedEnum.A;
  duplicateValueProp = DuplicateValueEnum.A;
  readonly duplicateValueReadonlyProp = DuplicateValueEnum.A;
  multiProp = MyEnum.value;
  readonly multiReadonlyProp = MyEnum.value;
  mergedMultiProp = MergedMultiEnum.A;
  readonly mergedMultiReadonlyProp = MergedMultiEnum.A;
  mergedSingleProp = MergedSingleEnum.A;
}

let anonymousType: { str: string; };
let anyType: any;
let stringType: string;
let booleanType: boolean;
let numberType: number;
let bigIntType = 5n + 10n;
const bigIntLiteralType = 5n;
let booleanLiteralType: true;
let numberLiteralType: 5;
let stringLiteralType: 'test';
let emptyEnumType: EmptyEnum;
let enumType: MyEnum;
let enumIncompleteUnionType: MyEnum.value | MyEnum.value2;
let enumCompleteUnionType: MyEnum.value | MyEnum.value2 | MyEnum.value3;
let enumLiteralType: MyEnum.value;
let singleNumericEnumType: SingleNumericEnum;
const singleNumericEnumConstLiteral = SingleNumericEnum.A;
let singleStringEnumType: SingleStringEnum;
let singleUninitializedEnumType: SingleUninitializedEnum;
let singleComputedEnumType: SingleComputedEnum;
let singleConstEnumType: SingleConstEnum;
let declareSingleEnumType: DeclareSingleEnum;
let declareSingleUninitializedEnumType: DeclareSingleUninitializedEnum;
let duplicateValueEnumType: DuplicateValueEnum;
let mergedMultiEnumType: MergedMultiEnum;
let mergedMultiEnumMemberType: MergedMultiEnum.A;
let mergedSingleEnumType: MergedSingleEnum;
let singleEnumWithUndefinedType: SingleNumericEnum | undefined;
let singleEnumWithOtherEnumMemberType: SingleNumericEnum | MyEnum.value;
let interfaceType: MyInterface;
let intersectionType: MyInterface & MyInterface2;
let unionType: string | number;
let objectType: { prop: string; };
let tupleType: [string];
let tupleTypeMultiple: [string, number];
let genericArrayType: Array<string>;
let arrayType: string[];
let readonlyArrayType: readonly string[];
let explicitReadonlyArrayType: ReadonlyArray<string>;
let neverType: never;
let arrayTypeOfTuples: [string][];
let undefinedType: undefined;
let voidType: void;
let classType: MyClass;
let functionType: () => string;
let constructorType: { new(): MyClass; };
let indexedType: { [index: string]: object; [index: number]: Date; }
let emptyObjectType: { };
let stringWithUndefinedType: string | undefined;
let stringWithNullType: string | null;
let stringWithUndefinedAndNullType: string | undefined | null;
let unknownType: unknown;
let stringWithPromiseType: Promise<string>;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    for (const prop of sourceFile.getClassOrThrow("EnumPropsClass").getProperties())
      typesByName[prop.getName()] = prop.getType();

    describe(nameof<Type>("compilerType"), () => {
      it("should get the compiler type", () => {
        expect(typesByName["stringType"].compilerType.flags).to.equal(TypeFlags.String);
      });
    });

    describe(nameof<Type>("getUnionTypes"), () => {
      it("should get them when there aren't any", () => {
        expect(typesByName["stringType"].getUnionTypes().length).to.equal(0);
      });

      it("should get them when they exist", () => {
        const firstType = typesByName["unionType"];
        expect(firstType.getUnionTypes().length).to.equal(2);
        expect(firstType.getUnionTypes()[0].getFlags()).to.equal(TypeFlags.String);
        expect(firstType.getUnionTypes()[1].getFlags()).to.equal(TypeFlags.Number);
      });

      it("should not return anything for an intersection type", () => {
        expect(typesByName["intersectionType"].getUnionTypes().length).to.equal(0);
      });
    });

    describe(nameof<Type>("getIntersectionTypes"), () => {
      it("should get them when there aren't any", () => {
        expect(typesByName["stringType"].getIntersectionTypes().length).to.equal(0);
      });

      it("should get them when they exist", () => {
        const firstType = typesByName["intersectionType"];
        expect(firstType.getIntersectionTypes().length).to.equal(2);
        expect(firstType.getIntersectionTypes()[0].getText()).to.equal("MyInterface");
        expect(firstType.getIntersectionTypes()[1].getText()).to.equal("MyInterface2");
      });

      it("should not return anything for a union type", () => {
        expect(typesByName["unionType"].getIntersectionTypes().length).to.equal(0);
      });
    });

    describe(nameof<Type>("isAnonymous"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isAnonymous()).to.equal(expected);
      }

      it("should get when it is an anonymous type", () => {
        doTest("anonymousType", true);
      });

      it("should get when it's not an anonymous type", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isAny"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isAny()).to.equal(expected);
      }

      it("should be when any", () => {
        doTest("anyType", true);
      });

      it("should not be when not any", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isNever"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isNever()).to.equal(expected);
      }

      it("should be when never", () => {
        doTest("neverType", true);
      });

      it("should not be when not never", () => {
        doTest("anyType", false);
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isBigInt"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isBigInt()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("bigIntType", true);
      });

      it("should get when it's not", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isBigIntLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isBigIntLiteral()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("bigIntLiteralType", true);
      });

      it("should get when it's not", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isBoolean"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isBoolean()).to.equal(expected);
      }

      it("should get when it is a boolean type", () => {
        doTest("booleanType", true);
      });

      it("should get when it's not a boolean type", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isString"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isString()).to.equal(expected);
      }

      it("should get when it is a string type", () => {
        doTest("stringType", true);
      });

      it("should get when it's not a string type", () => {
        doTest("booleanType", false);
      });
    });

    describe(nameof<Type>("isNumber"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isNumber()).to.equal(expected);
      }

      it("should get when it is a number type", () => {
        doTest("numberType", true);
      });

      it("should get when it's not a number type", () => {
        doTest("booleanType", false);
      });
    });

    describe(nameof<Type>("isLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isLiteral()).to.equal(expected);
      }

      it("should get when it is a boolean literal", () => {
        doTest("booleanLiteralType", true);
      });

      it("should get when it is a string literal", () => {
        doTest("stringLiteralType", true);
      });

      it("should get when it is an enum literal", () => {
        doTest("enumLiteralType", true);
      });

      it("should get when it is a number literal", () => {
        doTest("numberLiteralType", true);
      });

      it("should get when it's not", () => {
        doTest("booleanType", false);
      });
    });

    describe(nameof<Type>("isBooleanLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isBooleanLiteral()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("booleanLiteralType", true);
      });

      it("should get when it's not", () => {
        doTest("booleanType", false);
      });
    });

    describe(nameof<Type>("isEnumLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isEnumLiteral()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("enumLiteralType", true);
      });

      it("should not for an enum type", () => {
        doTest("enumType", false);
      });

      it("should not be for a union of literals", () => {
        doTest("enumIncompleteUnionType", false);
      });

      it("should not be for a number literal", () => {
        doTest("numberLiteralType", false);
      });

      it("should get when it is a single-member literal enum", () => {
        doTest("singleNumericEnumType", true);
        doTest("singleNumericProp", true);
        doTest("singleNumericReadonlyProp", true);
        doTest("singleStringEnumType", true);
        doTest("singleComputedEnumType", false);
      });
    });

    describe(nameof<Type>("isStringLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isStringLiteral()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("stringLiteralType", true);
      });

      it("should get when it's not", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isNumberLiteral"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isNumberLiteral()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("numberLiteralType", true);
      });

      it("should get when it's not", () => {
        doTest("numberType", false);
      });
    });

    describe(nameof<Type>("isClass"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isClass()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("classType", true);
      });

      it("should get when it's not", () => {
        doTest("interfaceType", false);
      });
    });

    describe(nameof<Type>("isClassOrInterface"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isClassOrInterface()).to.equal(expected);
      }

      it("should get when it is a class", () => {
        doTest("classType", true);
      });

      it("should get when it is an interface", () => {
        doTest("interfaceType", true);
      });

      it("should get when it's not", () => {
        doTest("enumType", false);
      });
    });

    describe(nameof<Type>("isEnum"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isEnum()).to.equal(expected);
      }

      it("should get when it is an enum type", () => {
        doTest("enumType", true);
      });

      it("should get when it is an empty enum type", () => {
        doTest("emptyEnumType", true);
      });

      it("should not be when a union of some enum values, but not all", () => {
        doTest("enumIncompleteUnionType", false);
      });

      it("should not be when a union of all the enum values", () => {
        // no longer true in TS 4.2+
        doTest("enumCompleteUnionType", false);
      });

      it("should get when it's not an enum type", () => {
        doTest("enumLiteralType", false);
      });

      it("should get when it is a single-member enum type", () => {
        doTest("singleNumericEnumType", true);
        doTest("singleStringEnumType", true);
        doTest("singleUninitializedEnumType", true);
        doTest("singleComputedEnumType", true);
        doTest("singleConstEnumType", true);
        doTest("declareSingleEnumType", true);
        doTest("declareSingleUninitializedEnumType", true);
      });

      it("should get for class properties with single-member enum default values", () => {
        doTest("singleNumericProp", true);
        doTest("singleNumericAnnotatedReadonlyProp", true);
        doTest("singleStringProp", true);
        doTest("singleUninitializedProp", true);
        doTest("singleComputedProp", true);
        doTest("singleConstProp", true);
        doTest("declareSingleProp", true);
        doTest("declareSingleUninitializedProp", true);
      });

      it("should not be for readonly or const enum member literal inferences", () => {
        doTest("singleNumericReadonlyProp", false);
        doTest("singleNumericEnumConstLiteral", false);
        doTest("multiReadonlyProp", false);
      });

      it("should get for a multi-member enum property with a default value", () => {
        doTest("multiProp", true);
      });

      it("should handle multi-member enums with duplicate values", () => {
        doTest("duplicateValueEnumType", true);
        doTest("duplicateValueProp", true);
        doTest("duplicateValueReadonlyProp", false);
      });

      it("should handle merged enum declarations", () => {
        doTest("mergedMultiEnumType", true);
        doTest("mergedMultiProp", true);
        doTest("mergedMultiEnumMemberType", false);
        doTest("mergedMultiReadonlyProp", false);
        doTest("mergedSingleEnumType", true);
        doTest("mergedSingleProp", true);
      });

      it("should not be for unions containing a single-member enum", () => {
        doTest("singleEnumWithUndefinedType", false);
        doTest("singleEnumWithOtherEnumMemberType", false);
      });

      it("should get when a class property has a single-member enum default value (issue #1491)", () => {
        const { sourceFile: reproFile } = getInfoFromTextWithTypeChecking(`
export enum TestEnum {
  A = 1,
}
export class TestClass {
  p = TestEnum.A;
}
`);
        const prop = reproFile.getClassOrThrow("TestClass").getPropertyOrThrow("p");
        expect(prop.getType().isEnum()).to.be.true;
      });
    });

    describe(nameof<Type>("isInterface"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isInterface()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("interfaceType", true);
      });

      it("should get when it's not", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isIntersection"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isIntersection()).to.equal(expected);
      }

      it("should get when it is an intersection type", () => {
        doTest("intersectionType", true);
      });

      it("should get when it's not an intersection type", () => {
        doTest("unionType", false);
      });
    });

    describe(nameof<Type>("isUnion"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isUnion()).to.equal(expected);
      }

      it("should get when it is a union type", () => {
        doTest("unionType", true);
      });

      it("should get when it's not a union type", () => {
        doTest("intersectionType", false);
      });
    });

    describe(nameof<Type>("isUnionOrIntersection"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isUnionOrIntersection()).to.equal(expected);
      }

      it("should get when it is a union type", () => {
        doTest("unionType", true);
      });

      it("should get when it is an intersection type", () => {
        doTest("unionType", true);
      });

      it("should get when it's not either", () => {
        doTest("objectType", false);
      });
    });

    describe(nameof<Type>("isObject"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isObject()).to.equal(expected);
      }

      it("should get when it is an object type", () => {
        doTest("objectType", true);
      });

      it("should get when it's not an object type", () => {
        doTest("numberType", false);
      });
    });

    describe(nameof<Type>("isTuple"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isTuple()).to.equal(expected);
      }

      it("should be when tuple and one element", () => {
        doTest("tupleType", true);
      });

      it("should be when tuple and multiple", () => {
        doTest("tupleTypeMultiple", true);
      });

      it("should not be when an array", () => {
        doTest("arrayType", false);
      });

      it("should not be when not an array of tuples", () => {
        doTest("arrayTypeOfTuples", false);
      });

      it("should not be when not tuple", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isArray"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isArray()).to.equal(expected);
      }

      it("should be when an array", () => {
        doTest("arrayType", true);
        doTest("genericArrayType", true);
      });

      it("should be when a readonly array", () => {
        doTest("readonlyArrayType", true);
      });

      it("should be when explicitly a readonly array", () => {
        doTest("explicitReadonlyArrayType", true);
      });

      it("should not be when a tuple", () => {
        doTest("tupleType", false);
        doTest("tupleTypeMultiple", false);
      });

      it("should not be when not", () => {
        doTest("stringType", false);
      });

      it("should not be for module-shadowed Array or ReadonlyArray interfaces or array subtypes", () => {
        const { sourceFile: shadowedFile } = getInfoFromTextWithTypeChecking(`
export {};
interface Array<T> { custom: T; }
interface ReadonlyArray<T> { customRo: T; }
interface SubArray<T> extends globalThis.Array<T> { extra: number; }
let shadowedArr: Array<string>;
let shadowedRoArr: ReadonlyArray<string>;
let subArr: SubArray<string>;
let realArr: string[];
let realRoArr: readonly string[];
`);
        expect(shadowedFile.getVariableDeclarationOrThrow("shadowedArr").getType().isArray()).to.be.false;
        expect(shadowedFile.getVariableDeclarationOrThrow("shadowedRoArr").getType().isArray()).to.be.false;
        expect(shadowedFile.getVariableDeclarationOrThrow("subArr").getType().isArray()).to.be.false;
        expect(shadowedFile.getVariableDeclarationOrThrow("realArr").getType().isArray()).to.be.true;
        expect(shadowedFile.getVariableDeclarationOrThrow("realRoArr").getType().isArray()).to.be.true;
      });
    });

    describe(nameof<Type>("isReadonlyArray"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isReadonlyArray()).to.equal(expected);
      }

      it("should not be when an array", () => {
        doTest("arrayType", false);
        doTest("genericArrayType", false);
      });

      it("should be when a readonly array", () => {
        doTest("readonlyArrayType", true);
      });

      it("should be when explicitly a readonly array", () => {
        doTest("explicitReadonlyArrayType", true);
      });

      it("should not be when not", () => {
        doTest("stringType", false);
        doTest("tupleType", false);
      });

      it("should not be for a module-shadowed ReadonlyArray interface", () => {
        const { sourceFile: shadowedFile } = getInfoFromTextWithTypeChecking(`
export {};
interface ReadonlyArray<T> { customRo: T; }
let shadowedRoArr: ReadonlyArray<string>;
let realRoArr: readonly string[];
`);
        expect(shadowedFile.getVariableDeclarationOrThrow("shadowedRoArr").getType().isReadonlyArray()).to.be.false;
        expect(shadowedFile.getVariableDeclarationOrThrow("realRoArr").getType().isReadonlyArray()).to.be.true;
      });
    });

    describe(nameof<Type>("isUndefined"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isUndefined()).to.equal(expected);
      }

      it("should be when undefined", () => {
        doTest("undefinedType", true);
      });

      it("should not be when not undefined", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("isUnknown"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isUnknown()).to.equal(expected);
      }

      it("should get when it is", () => {
        doTest("unknownType", true);
      });

      it("should get when it's not", () => {
        doTest("anyType", false);
      });
    });

    describe(nameof<Type>("isVoid"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isVoid()).to.equal(expected);
      }

      it("should be when is", () => {
        doTest("voidType", true);
      });

      it("should not be when not", () => {
        doTest("stringType", false);
      });
    });

    describe(nameof<Type>("getFlags"), () => {
      it("should get the type flags", () => {
        expect(typesByName["numberType"].getFlags()).to.equal(TypeFlags.Number);
      });
    });

    describe(nameof<Type>("getObjectFlags"), () => {
      it("should get the object flags when not an object", () => {
        expect(typesByName["numberType"].getObjectFlags()).to.equal(0);
      });

      it("should get the object flags when an object", () => {
        expect(typesByName["interfaceType"].getObjectFlags()).to.equal(ObjectFlags.Interface);
      });
    });

    describe(nameof<Type>("getSymbol"), () => {
      it("should get symbol when it has one", () => {
        expect(typesByName["classType"].getSymbol()!.getName()).to.equal("MyClass");
      });

      it("should return undefined when it doesn't have one", () => {
        expect(typesByName["stringType"].getSymbol()).to.be.undefined;
      });
    });

    describe(nameof<Type>("getSymbolOrThrow"), () => {
      it("should get symbol when it has one", () => {
        expect(typesByName["classType"].getSymbolOrThrow().getName()).to.equal("MyClass");
      });

      it("should return undefined when it doesn't have one", () => {
        expect(() => typesByName["stringType"].getSymbolOrThrow()).to.throw();
      });
    });

    describe(nameof<Type>("getApparentType"), () => {
      it("should get the apparent type", () => {
        expect(typesByName["numberType"].getApparentType().getText()).to.equal("Number");
      });
    });

    describe(nameof<Type>("getAwaitedType"), () => {
      it("should get the awaited type", () => {
        expect(typesByName["stringWithPromiseType"].getAwaitedType()!.getText()).to.equal("string");
      });
    });

    describe(nameof<Type>("getAwaitedTypeOrThrow"), () => {
      it("should get the awaited type when it exists", () => {
        expect(typesByName["stringWithPromiseType"].getAwaitedTypeOrThrow().getText()).to.equal("string");
        expect(typesByName["stringType"].getAwaitedTypeOrThrow().getText()).to.equal("string");
      });

      it("should throw when the awaited type does not exist", () => {
        const { firstType } = getTypeFromText(
          "let myType: CircularThenable; interface CircularThenable { then(onfulfilled: (value: CircularThenable) => void): void; }",
        );
        expect(() => firstType.getAwaitedTypeOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an awaited type.");
        expect(() => firstType.getAwaitedTypeOrThrow("Custom message.")).to.throw(errors.InvalidOperationError, "Custom message.");
        expect(() => firstType.getAwaitedTypeOrThrow(() => "Custom lazy message.")).to.throw(errors.InvalidOperationError, "Custom lazy message.");
      });
    });

    describe(nameof<Type>("getCallSignatures"), () => {
      it("should return no call signatures when none exist", () => {
        expect(typesByName["stringType"].getCallSignatures().length).to.equal(0);
      });

      it("should return the call signatures of a type", () => {
        expect(typesByName["functionType"].getCallSignatures().length).to.equal(1);
      });
    });

    describe(nameof<Type>("getConstructSignatures"), () => {
      it("should return no construct signatures when none exist", () => {
        expect(typesByName["stringType"].getConstructSignatures().length).to.equal(0);
      });

      it("should return the construct signatures of a type", () => {
        expect(typesByName["constructorType"].getConstructSignatures().length).to.equal(1);
      });
    });

    describe(nameof<Type>("getStringIndexType"), () => {
      it("should return undefined when no string index type", () => {
        expect(typesByName["emptyObjectType"].getStringIndexType()).to.be.undefined;
      });

      it("should return the string index type", () => {
        expect(typesByName["indexedType"].getStringIndexType()!.getText()).to.equal("object");
      });
    });

    describe(nameof<Type>("getNumberIndexType"), () => {
      it("should return undefined when it doesn't have one", () => {
        expect(typesByName["emptyObjectType"].getNumberIndexType()).to.be.undefined;
      });

      it("should return when it does", () => {
        expect(typesByName["indexedType"].getNumberIndexType()!.getText()).to.equal("Date");
      });
    });

    describe(nameof<Type>("getIndexInfos"), () => {
      it("should return an empty array when there are none", () => {
        expect(typesByName["emptyObjectType"].getIndexInfos()).to.deep.equal([]);
        expect(typesByName["numberType"].getIndexInfos()).to.deep.equal([]);
      });

      it("should return the apparent number index info for string", () => {
        const indexInfos = typesByName["stringType"].getIndexInfos();
        expect(indexInfos.length).to.equal(1);
        expect(indexInfos[0].getKeyType().getText()).to.equal("number");
        expect(indexInfos[0].getType().getText()).to.equal("string");
        expect(indexInfos[0].isReadonly()).to.be.true;
      });

      it("should return all index infos of a type", () => {
        const indexInfos = typesByName["indexedType"].getIndexInfos();
        expect(indexInfos.length).to.equal(2);
        expect(indexInfos.map(i => [i.getKeyType().getText(), i.getType().getText()])).to.deep.equal([
          ["string", "object"],
          ["number", "Date"],
        ]);
      });

      it("should return cached IndexInfo wrapper instances", () => {
        const first = typesByName["indexedType"].getIndexInfos();
        const second = typesByName["indexedType"].getIndexInfos();
        expect(first[0]).to.equal(second[0]);
        expect(first[1]).to.equal(second[1]);
      });

      it("should include symbol and template literal index infos", () => {
        const { firstType } = getTypeFromText("let t: { [k: symbol]: boolean; [k: `data-${string}`]: number };");
        const indexInfos = firstType.getIndexInfos();
        expect(indexInfos.map(i => [i.getKeyType().getText(), i.getType().getText()])).to.deep.equal([
          ["symbol", "boolean"],
          ["`data-${string}`", "number"],
        ]);
      });
    });

    describe(nameof<Type>("getIndexInfo"), () => {
      it("should return undefined when no matching index info exists", () => {
        expect(typesByName["emptyObjectType"].getIndexInfo(IndexKind.String)).to.be.undefined;
        expect(typesByName["emptyObjectType"].getIndexInfo(IndexKind.Number)).to.be.undefined;
      });

      it("should return string and number index infos", () => {
        const stringInfo = typesByName["indexedType"].getIndexInfo(IndexKind.String)!;
        const numberInfo = typesByName["indexedType"].getIndexInfo(IndexKind.Number)!;
        expect(stringInfo.getKeyType().getText()).to.equal("string");
        expect(stringInfo.getType().getText()).to.equal("object");
        expect(numberInfo.getKeyType().getText()).to.equal("number");
        expect(numberInfo.getType().getText()).to.equal("Date");
        expect(typesByName["indexedType"].getIndexInfos()).to.deep.equal([stringInfo, numberInfo]);
      });

      it("should return undefined for string and number kinds when only symbol or template literal index signatures exist", () => {
        const { firstType } = getTypeFromText("let t: { [k: symbol]: boolean; [k: `data-${string}`]: number };");
        expect(firstType.getIndexInfo(IndexKind.String)).to.be.undefined;
        expect(firstType.getIndexInfo(IndexKind.Number)).to.be.undefined;
      });
    });

    describe(nameof<Type>("getIndexInfoOrThrow"), () => {
      it("should throw when no matching index info exists", () => {
        expect(() => typesByName["emptyObjectType"].getIndexInfoOrThrow(IndexKind.String)).to.throw("Expected to find a string index info.");
        expect(() => typesByName["emptyObjectType"].getIndexInfoOrThrow(IndexKind.Number)).to.throw("Expected to find a number index info.");
        expect(() => typesByName["emptyObjectType"].getIndexInfoOrThrow(IndexKind.String, "Custom message.")).to.throw("Custom message.");
      });

      it("should return the index info when it exists", () => {
        expect(typesByName["indexedType"].getIndexInfoOrThrow(IndexKind.String).getType().getText()).to.equal("object");
        expect(typesByName["indexedType"].getIndexInfoOrThrow(IndexKind.Number).getType().getText()).to.equal("Date");
      });
    });

    describe(nameof<Type>("getNonNullableType"), () => {
      function doTest(typeName: string, expected: string) {
        expect(typesByName[typeName].getNonNullableType().getText()).to.equal(expected);
      }

      it("should return the original type for a type that's already non-nullable", () => {
        doTest("stringType", "string");
      });

      it("should return the non-nullable type for undefined", () => {
        doTest("stringWithUndefinedType", "string");
      });

      it("should return the non-nullable type for null", () => {
        doTest("stringWithNullType", "string");
      });

      it("should return the non-nullable type for null and undefined", () => {
        doTest("stringWithUndefinedAndNullType", "string");
      });
    });

    describe(nameof<Type>("isNullable"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isNullable()).to.equal(expected);
      }

      it("should return false for a non-nullable type", () => {
        doTest("stringType", false);
      });

      it("should return true for undefined", () => {
        doTest("stringWithUndefinedType", true);
      });

      it("should return true for null", () => {
        doTest("stringWithNullType", true);
      });

      it("should return true for null and undefined", () => {
        doTest("stringWithUndefinedAndNullType", true);
      });

      it("should return true for an optional property", () => {
        const { firstChild } = getInfoFromTextWithTypeChecking<FunctionDeclaration>("function test(param?: string) {}");
        expect(firstChild.getParameters()[0].getType().isNullable()).to.equal(true);
      });
    });

    describe(nameof<Type>("getTupleElements"), () => {
      function doTest(typeName: string, expected: string[]) {
        expect(typesByName[typeName].getTupleElements().map(t => t.getText())).to.deep.equal(expected);
      }

      it("should get the tuple type's types", () => {
        doTest("tupleTypeMultiple", ["string", "number"]);
      });

      it("should get nothing when not a tuple", () => {
        doTest("stringType", []);
      });

      it("should get nothing for an array type that has type arguments", () => {
        doTest("genericArrayType", []);
      });
    });

    describe(nameof<Type>("getTypeArguments"), () => {
      function doTest(typeName: string, expected: string[]) {
        expect(typesByName[typeName].getTypeArguments().map(t => t.getText())).to.deep.equal(expected);
      }

      it("should get the type arguments for an array", () => {
        doTest("genericArrayType", ["string"]);
      });

      it("should get them for a tuple", () => {
        doTest("tupleTypeMultiple", ["string", "number"]);
      });

      it("should get nothing when no type args", () => {
        doTest("stringType", []);
      });
    });

    describe(nameof<Type>("getBaseTypeOfLiteralType"), () => {
      function doTest(typeName: string, expected: string) {
        expect(typesByName[typeName].getBaseTypeOfLiteralType().getText()).to.equal(expected);
      }

      it("should get it for a number literal", () => {
        doTest("numberLiteralType", "number");
      });

      it("should get it for a boolean literal", () => {
        doTest("booleanLiteralType", "boolean");
      });

      it("should get it for a string literal", () => {
        doTest("stringLiteralType", "string");
      });

      it("should return the same type for a string type", () => {
        doTest("stringType", "string");
      });

      it("should return the same type for any other type", () => {
        doTest("interfaceType", "MyInterface");
      });
    });

    describe(nameof<Type>("getWidenedType"), () => {
      function doSameTypeTest(typeName: string) {
        const type = typesByName[typeName];
        expect(type.getWidenedType()).to.equal(type);
      }

      it("should return already-widened non-literal types unchanged", () => {
        doSameTypeTest("stringType");
        doSameTypeTest("numberType");
        doSameTypeTest("booleanType");
        doSameTypeTest("bigIntType");
        doSameTypeTest("interfaceType");
        doSameTypeTest("classType");
        doSameTypeTest("enumType");
        doSameTypeTest("undefinedType");
      });

      it("should return regular and fresh literal types unchanged", () => {
        doSameTypeTest("stringLiteralType");
        doSameTypeTest("numberLiteralType");
        doSameTypeTest("booleanLiteralType");
        doSameTypeTest("bigIntLiteralType");

        const freshStringLiteral = typesByName["stringLiteralType"].getLiteralFreshTypeOrThrow();
        expect(freshStringLiteral.getWidenedType()).to.equal(freshStringLiteral);

        const freshNumberLiteral = typesByName["numberLiteralType"].getLiteralFreshTypeOrThrow();
        expect(freshNumberLiteral.getWidenedType()).to.equal(freshNumberLiteral);
      });
    });

    describe(nameof<Type>("getArrayElementTypeOrThrow"), () => {
      function doTest(typeName: string, expected: string | undefined) {
        if (expected == null)
          expect(() => typesByName[typeName].getArrayElementTypeOrThrow()).to.throw();
        else
          expect(typesByName[typeName].getArrayElementTypeOrThrow().getText()).to.equal(expected);
      }

      it("should get when exists", () => {
        doTest("arrayType", "string");
      });

      it("should be undefined when not exists", () => {
        doTest("stringType", undefined);
      });
    });

    describe(nameof<Type>("getArrayElementType"), () => {
      function doTest(typeName: string, expected: string | undefined) {
        const type = typesByName[typeName].getArrayElementType();
        expect(type?.getText()).to.equal(expected);
      }

      it("should get when exists", () => {
        doTest("arrayType", "string");
      });

      it("should be undefined when not exists", () => {
        doTest("stringType", undefined);
      });
    });
  });

  describe(nameof<Type>("getText"), () => {
    const repeatedStr = "o".repeat(160 * 2);
    const longType = `string | number | Date | { reallyReallyLoo${repeatedStr}ong: string; }`;

    it("should get the text", () => {
      const { firstType } = getTypeFromText("let myType: string[];");
      expect(firstType.getText()).to.equal("string[]");
    });

    it("should get the text when providing the enclosing node", () => {
      const { firstChild, firstType } = getTypeFromText(`let myType: ${longType};`);
      expect(firstType.getText(firstChild)).to.equal(longType);
    });

    it("should use the type format flags", () => {
      const { firstChild, firstType } = getTypeFromText(`let myType: ${longType};`);
      expect(firstType.getText(firstChild, TypeFormatFlags.None)).to.equal(longType.substring(0, 317) + "...");
    });

    it("should write the signature of a variable initialized with a function expression", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(
        "const arrow = (a: number) => a;\nexport const exported = (a: number) => a;\n"
          + "const expr = function (a: number) { return a; };\nnamespace N { export const inNamespace = (a: number) => a; }\n",
      );
      for (const name of ["arrow", "exported", "expr"])
        expect(sourceFile.getVariableDeclarationOrThrow(name).getType().getText()).to.equal("(a: number) => number");
      expect(sourceFile.getModuleOrThrow("N").getVariableDeclarationOrThrow("inNamespace").getType().getText())
        .to.equal("(a: number) => number");
    });

    it("should still write typeof for a function declaration or static method", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(
        "function fn(a: number) { return a; }\nclass C { static method(a: number) { return a; } }\nconst staticRef = C.method;\n",
      );
      expect(sourceFile.getFunctionOrThrow("fn").getType().getText()).to.equal("typeof fn");
      expect(sourceFile.getVariableDeclarationOrThrow("staticRef").getType().getText()).to.equal("typeof C.method");
    });

    it("should keep a nested typeof in the signature of a function expression it does not write typeof for", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(
        "function helper(a: number) { return a; }\nfunction outer() { const local = () => helper; return local; }\n"
          + "const obj = { m: () => helper };\nconst objMember = obj.m;\nclass C { prop = () => helper; }\nconst classProp = new C().prop;\n",
      );
      expect(sourceFile.getFunctionOrThrow("outer").getVariableDeclarationOrThrow("local").getType().getText())
        .to.equal("() => typeof helper");
      expect(sourceFile.getVariableDeclarationOrThrow("objMember").getType().getText()).to.equal("() => typeof helper");
      expect(sourceFile.getVariableDeclarationOrThrow("classProp").getType().getText()).to.equal("() => typeof helper");
    });
  });

  describe(nameof<Type>("getProperties"), () => {
    it("should get the properties when there are none", () => {
      const { firstType } = getTypeFromText("let myType: {};");
      expect(firstType.getProperties().length).to.equal(0);
    });

    it("should get the properties of a non-object type", () => {
      const { firstType } = getTypeFromText("let myType: 1;");
      expect(firstType.getProperties().length).to.equal(6);
    });

    it("should get the properties when some exist", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; };");
      const props = firstType.getProperties();
      expect(props.length).to.equal(1);
      expect(props[0].getName()).to.equal("str");
    });
  });

  describe(nameof<Type>("getPropertyOrThrow"), () => {
    function doTest(text: string, nameOrFindFunction: string | ((declaration: Symbol) => boolean), expected: string | undefined) {
      const { firstType } = getTypeFromText(text);
      if (expected == null)
        expect(() => firstType.getPropertyOrThrow(nameOrFindFunction)).to.throw();
      else
        expect(firstType.getPropertyOrThrow(nameOrFindFunction).getName()).to.equal(expected);
    }

    it("should get the property by name", () => {
      doTest("let myType: { str: string; other: number; };", "other", "other");
    });

    it("should get the property by function", () => {
      doTest("let myType: { str: string; other: number; };", p => p.getName() === "other", "other");
    });

    it("should throw when not exists", () => {
      doTest("let myType: { str: string; other: number; };", "test", undefined);
    });
  });

  describe(nameof<Type>("getProperty"), () => {
    function doTest(text: string, nameOrFindFunction: string | ((declaration: Symbol) => boolean), expected: string | undefined) {
      const { firstType } = getTypeFromText(text);
      const prop = firstType.getProperty(nameOrFindFunction);
      expect(prop?.getName()).to.equal(expected);
    }

    it("should get the property by name", () => {
      doTest("let myType: { str: string; other: number; };", "other", "other");
    });

    it("should get the property by function", () => {
      doTest("let myType: { str: string; other: number; };", p => p.getName() === "other", "other");
    });

    it("should return undefined when not exists", () => {
      doTest("let myType: { str: string; other: number; };", "test", undefined);
    });

    it("should handle global Object/Function properties, escaped underscores, private identifiers, and unique symbols", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(`
declare const sym: unique symbol;
class Sample {
  public pub = 1;
  #priv = 2;
  __escaped = 3;
  [sym] = 4;
}
let obj: { a: number };
let objWithToString: { a: number; toString(): string };
let fn: () => void;
let fnWithTag: (() => void) & { tag: string };
let sample: Sample;
let globalObj: Object;
`);
      const typeOf = (name: string) => sourceFile.getVariableDeclarationOrThrow(name).getType();

      expect(typeOf("obj").getProperty("toString")).to.be.undefined;
      expect(typeOf("obj").getProperty("valueOf")).to.be.undefined;
      expect(typeOf("obj").getProperty("hasOwnProperty")).to.be.undefined;
      expect(typeOf("objWithToString").getProperty("toString")?.getName()).to.equal("toString");
      expect(typeOf("globalObj").getProperty("toString")?.getName()).to.equal("toString");

      expect(typeOf("fn").getProperty("bind")).to.be.undefined;
      expect(typeOf("fn").getProperty("length")).to.be.undefined;
      expect(typeOf("fnWithTag").getProperty("tag")?.getName()).to.equal("tag");
      expect(typeOf("fnWithTag").getProperty("bind")).to.be.undefined;
      expect(typeOf("fnWithTag").getProperty("toString")).to.be.undefined;

      expect(typeOf("sample").getProperty("__escaped")?.getName()).to.equal("__escaped");
      expect(typeOf("sample").getProperty("#priv")?.getName()).to.equal("#priv");
      const symPropName = typeOf("sample").getProperties().find(p => p.getName().startsWith("__@sym"))!.getName();
      expect(typeOf("sample").getProperty(symPropName)?.getName()).to.equal(symPropName);
    });
  });

  describe(nameof<Type>("getApparentProperties"), () => {
    it("should return the apparent properties of a type", () => {
      const { firstType } = getTypeFromText("let myType: 1;");
      expect(firstType.getApparentProperties().length).to.equal(6);
    });
  });

  describe(nameof<Type>("getApparentPropertyOrThrow"), () => {
    it("should get the apparent property by name", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; other: number; };");
      expect(firstType.getApparentPropertyOrThrow("other").getName()).to.equal("other");

      const { firstType: literalType } = getTypeFromText("let myType: 1;");
      expect(literalType.getApparentPropertyOrThrow("toFixed").getName()).to.equal("toFixed");
    });

    it("should get the apparent property by function", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; other: number; };");
      expect(firstType.getApparentPropertyOrThrow(p => p.getName() === "other").getName()).to.equal("other");
    });

    it("should throw when the apparent property does not exist", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; other: number; };");
      expect(() => firstType.getApparentPropertyOrThrow("missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find apparent symbol property named 'missing'.");
      expect(() => firstType.getApparentPropertyOrThrow("missing", "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstType.getApparentPropertyOrThrow("missing", () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
      expect(() => firstType.getApparentPropertyOrThrow(p => p.getName() === "missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find apparent symbol property that matched the provided condition.");
      expect(() => firstType.getApparentPropertyOrThrow(p => p.getName() === "missing", "Custom predicate message."))
        .to.throw(errors.InvalidOperationError, "Custom predicate message.");
      expect(() => firstType.getApparentPropertyOrThrow(p => p.getName() === "missing", () => "Custom lazy predicate message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy predicate message.");
    });
  });

  describe(nameof<Type>("getApparentProperty"), () => {
    it("should get the property by name", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; other: number; };");
      const prop = firstType.getApparentProperty("other")!;
      expect(prop.getName()).to.equal("other");
    });

    it("should get the property by function", () => {
      const { firstType } = getTypeFromText("let myType: { str: string; other: number; };");
      const prop = firstType.getApparentProperty(p => p.getName() === "other")!;
      expect(prop.getName()).to.equal("other");
    });

    it("should match getApparentProperties semantics for Object/Function augmentation and intersections", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(`
let obj: { a: number };
let fn: () => void;
let fnWithTag: (() => void) & { tag: string };
let numLit: 42;
`);
      const typeOf = (name: string) => sourceFile.getVariableDeclarationOrThrow(name).getType();

      expect(typeOf("obj").getApparentProperty("a")?.getName()).to.equal("a");
      expect(typeOf("obj").getApparentProperty("toString")).to.be.undefined;
      expect(typeOf("obj").getApparentProperty("hasOwnProperty")).to.be.undefined;

      expect(typeOf("fn").getApparentProperty("bind")?.getName()).to.equal("bind");
      expect(typeOf("fn").getApparentProperty("toString")?.getName()).to.equal("toString");
      expect(typeOf("fn").getApparentProperty("hasOwnProperty")).to.be.undefined;

      expect(typeOf("fnWithTag").getApparentProperty("tag")?.getName()).to.equal("tag");
      expect(typeOf("fnWithTag").getApparentProperty("bind")?.getName()).to.equal("bind");
      expect(typeOf("fnWithTag").getApparentProperty("toString")).to.equal(
        typeOf("fnWithTag").getApparentProperties().find(p => p.getName() === "toString"),
      );
      expect(typeOf("fnWithTag").getApparentProperty("hasOwnProperty")).to.be.undefined;

      expect(typeOf("numLit").getApparentProperty("toFixed")?.getName()).to.equal("toFixed");
      expect(typeOf("numLit").getApparentProperty("hasOwnProperty")).to.be.undefined;
    });
  });

  describe(nameof<Type>("getConstraint"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstType } = getTypeAliasTypeFromText(text);
      expect(firstType.getConstraint()?.getText()).to.equal(expected);
    }

    it("should get the constraint when it exists", () => {
      doTest("type t<T extends string> = T;", "string");
    });

    it("should be undefined when it doesn't have a constraint", () => {
      doTest("type t<T> = T;", undefined);
    });
  });

  describe(nameof<Type>("getConstraintOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstType } = getTypeAliasTypeFromText(text);
      if (expected == null)
        expect(() => firstType.getConstraintOrThrow()).to.throw();
      else
        expect(firstType.getConstraintOrThrow().getText()).to.equal(expected);
    }

    it("should get the constraint when it exists", () => {
      doTest("type t<T extends string> = T;", "string");
    });

    it("should be undefined when it doesn't have a constraint", () => {
      doTest("type t<T> = T;", undefined);
    });
  });

  describe(nameof<Type>("getDefault"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstType } = getTypeAliasTypeFromText(text);
      expect(firstType.getDefault()?.getText()).to.equal(expected);
    }

    it("should get the default when it exists", () => {
      doTest("type t<T = string> = T;", "string");
    });

    it("should be undefined when it doesn't have a default", () => {
      doTest("type t<T> = T;", undefined);
    });
  });

  describe(nameof<Type>("getDefaultOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstType } = getTypeAliasTypeFromText(text);
      if (expected == null)
        expect(() => firstType.getDefaultOrThrow()).to.throw();
      else
        expect(firstType.getDefaultOrThrow().getText()).to.equal(expected);
    }

    it("should get the default when it exists", () => {
      doTest("type t<T = string> = T;", "string");
    });

    it("should be undefined when it doesn't have a default", () => {
      doTest("type t<T> = T;", undefined);
    });
  });

  describe(nameof<Type>("getBaseTypes"), () => {
    it("should return the base types of a type", () => {
      const { firstType } = getTypeFromText("let myType: MyInterface; interface MyInterface extends OtherInterface {}\ninterface OtherInterface");
      const baseTypes = firstType.getBaseTypes();
      expect(baseTypes.length).to.equal(1);
      expect(baseTypes[0].getText()).to.equal("OtherInterface");
    });
  });

  describe(nameof<Type>("getAliasSymbol"), () => {
    it("should return the alias symbol when it exists", () => {
      const { firstType } = getTypeFromText("let myType: MyAlias; type MyAlias = {str: string;};");
      expect(firstType.getAliasSymbol()!.getFlags()).to.equal(SymbolFlags.TypeAlias);
    });

    it("should return undefined when not exists", () => {
      const { firstType } = getTypeFromText("let myType: string;");
      expect(firstType.getAliasSymbol()).to.be.undefined;
    });
  });

  describe(nameof<Type>("getAliasSymbolOrThrow"), () => {
    it("should return the alias symbol when it exists", () => {
      const { firstType } = getTypeFromText("let myType: MyAlias; type MyAlias = {str: string;};");
      expect(firstType.getAliasSymbolOrThrow().getFlags()).to.equal(SymbolFlags.TypeAlias);
    });

    it("should throw when not exists", () => {
      const { firstType } = getTypeFromText("let myType: string;");
      expect(() => firstType.getAliasSymbolOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an alias symbol.");
      expect(() => firstType.getAliasSymbolOrThrow("Custom message.")).to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstType.getAliasSymbolOrThrow(() => "Custom lazy message.")).to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<Type>("getAliasTypeArguments"), () => {
    it("should not have any when none exist", () => {
      const { firstType } = getTypeFromText("let myType: string;");
      expect(firstType.getAliasTypeArguments().length).to.equal(0);
    });

    it("should return the type args when they exist", () => {
      const { firstType } = getTypeFromText("let myType: MyAlias<string>; type MyAlias<T> = {str: T;};");
      const typeArgs = firstType.getAliasTypeArguments();
      expect(typeArgs.length).to.equal(1);
      expect(typeArgs[0].getText()).to.equal("string");
    });
  });

  describe(nameof<Type>("getLiteralValue"), () => {
    function runTest(text: string, expectedValue: number | string | boolean | bigint | undefined) {
      const { firstType } = getTypeFromText(text);
      expect(firstType.getLiteralValue()).to.equal(expectedValue);
      if (expectedValue == null)
        expect(() => firstType.getLiteralValueOrThrow()).to.throw();
      else
        expect(firstType.getLiteralValueOrThrow()).to.equal(expectedValue);
    }

    it("should get the literal value", () => {
      runTest("let myType: 6;", 6);
    });

    it("should get the literal value of a string", () => {
      runTest("let myType: 'test';", "test");
    });

    // the `typescript` package gave a `ts.PseudoBigInt` here and `undefined` for a
    // boolean literal; tsgo gives the JavaScript values
    it("should get the literal value of a bigint", () => {
      runTest("let myType: 5n;", 5n);
    });

    it("should get the literal value of a boolean", () => {
      runTest("let myType: true;", true);
      runTest("let myType: false;", false);
    });

    it("should return undefined when not a literal type", () => {
      runTest("let myType: string;", undefined);
    });
  });

  describe(nameof<Type>("isAssignableTo"), () => {
    it("should be assignable to when so", () => {
      const { firstType, sourceFile } = getTypeFromText("let firstType: string; let secondType: 'test';");
      const secondType = sourceFile.getVariableDeclarationOrThrow("secondType").getType();
      expect(firstType.isAssignableTo(secondType)).to.be.false;
      expect(secondType.isAssignableTo(firstType)).to.be.true;
    });
  });

  describe("using a type after a manipulation", () => {
    // a type is a handle into the program it was taken from and a manipulation
    // replaces that program, so the failure must say that rather than report the
    // compiler's "type handle 89 not found"
    it("should throw an error that says the program has been replaced", () => {
      const { sourceFile } = getTypeFromText("let firstType: string;");
      const type = sourceFile.getVariableDeclarationOrThrow("firstType").getType();
      sourceFile.addStatements("let other: number;");

      expect(() => type.getText()).to.throw(errors.InvalidOperationError, "This type came from a program that a manipulation has since replaced.");
    });

    it("should throw the same error when the checker is asked with the type", () => {
      const { sourceFile, project } = getTypeFromText("let firstType: string;");
      const type = sourceFile.getVariableDeclarationOrThrow("firstType").getType();
      sourceFile.addStatements("let other: number;");

      expect(() => project.getTypeChecker().getTypeText(type))
        .to.throw(errors.InvalidOperationError, "This type came from a program that a manipulation has since replaced.");
    });

    // the registry keeps the programs the checker answered from alive for a
    // bounded number of edits (DocumentRegistry's retiredSnapshotLimit), which is
    // what lets a type still describe its own shape after one — only the requests
    // that go back through the current checker, like getText above, fail at once
    function editUsingTheChecker(sourceFile: SourceFile, count: number) {
      for (let i = 0; i < count; i++) {
        // asking the checker is what makes an edit retire a program rather than dispose it
        sourceFile.getVariableDeclarationOrThrow("other").getType().getText();
        sourceFile.addStatements(`let extra${i}: number;`);
      }
    }

    const withProperties = "interface Thing { a: number; b: string; }\nlet other: Thing;";

    it("should still describe its own shape while the registry holds the program it came from", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(withProperties);
      const type = sourceFile.getInterfaceOrThrow("Thing").getType();

      editUsingTheChecker(sourceFile, 2);

      expect(type.getProperties().map(p => p.getName())).to.deep.equal(["a", "b"]);
    });

    it("should say the program has been replaced once the registry has let it go", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(withProperties);
      const type = sourceFile.getInterfaceOrThrow("Thing").getType();

      editUsingTheChecker(sourceFile, 3);

      // the compiler cannot name a handle whose whole program is gone, so this is
      // the message it reaches without one
      expect(() => type.getProperties())
        .to.throw(errors.InvalidOperationError, "This type, symbol or signature came from a program that a manipulation has since replaced.");
    });

    // An edit is syntactic and opens no program of its own, so the two tests above —
    // which ask the checker once per edit — cannot tell "how many edits" from "how many
    // times the checker was asked". These can: nothing is asked between the edits, so
    // the only thing left to count is the edits, and the answer has to come out at the
    // same number.
    function editWithoutAskingAnything(sourceFile: SourceFile, count: number) {
      for (let i = 0; i < count; i++)
        sourceFile.addStatements(`let extra${i}: number;`);
      // the read that makes the edits reach the compiler, which is what replaces the
      // program the type came from
      sourceFile.getVariableDeclarationOrThrow("other").getType().getText();
    }

    it("should still describe its own shape after two edits nothing was asked about", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(withProperties);
      const type = sourceFile.getInterfaceOrThrow("Thing").getType();

      editWithoutAskingAnything(sourceFile, 2);

      expect(type.getProperties().map(p => p.getName())).to.deep.equal(["a", "b"]);
    });

    it("should say the program has been replaced after three edits nothing was asked about", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(withProperties);
      const type = sourceFile.getInterfaceOrThrow("Thing").getType();

      editWithoutAskingAnything(sourceFile, 3);

      expect(() => type.getProperties())
        .to.throw(errors.InvalidOperationError, "This type, symbol or signature came from a program that a manipulation has since replaced.");
    });

    it("should go on answering while the program it came from is still the current one", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(withProperties);
      const type = sourceFile.getInterfaceOrThrow("Thing").getType();

      // no read, so nothing has replaced anything: the edits are waiting to be applied
      // and the program the type came from is still the one the project is open on
      for (let i = 0; i < 10; i++)
        sourceFile.addStatements(`let extra${i}: number;`);

      expect(type.getProperties().map(p => p.getName())).to.deep.equal(["a", "b"]);
    });
  });

  describe(nameof<Type>("getWidenedType"), () => {
    describe("strictNullChecks: true", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking(`
declare const cond: boolean;
const objUnion = cond ? { a: 1 } : { b: 2 };
const objUnionWithEmpty = cond ? { a: 1 } : {};
const arrOfObjUnion = [cond ? { a: 1 } : { b: 2 }];
const nestedObjUnion = { prop: cond ? { a: 1 } : { b: 2 } };
const objLit = { a: 1 };
const objNull = { a: null, b: undefined };
const undefVal = undefined;
const nullUnion = cond ? null : null;
const strLit = "a";
const numLit = 5;
const boolLit = true;
`);

      function getInitializerType(name: string) {
        return sourceFile.getVariableDeclarationOrThrow(name).getInitializerOrThrow().getType();
      }

      it("should widen a union of object literal expressions with optional sibling properties", () => {
        const initType = getInitializerType("objUnion");
        expect(initType.getText()).to.equal("{ a: number; } | { b: number; }");
        expect(initType.getWidenedType().getText()).to.equal("{ a: number; b?: undefined; } | { a?: undefined; b: number; }");
      });

      it("should widen a union of an object literal and an empty object literal", () => {
        const initType = getInitializerType("objUnionWithEmpty");
        expect(initType.getText()).to.equal("{ a: number; } | {}");
        expect(initType.getWidenedType().getText()).to.equal("{ a: number; } | { a?: undefined; }");
      });

      it("should widen an array literal containing a union of object literals", () => {
        const initType = getInitializerType("arrOfObjUnion");
        expect(initType.getText()).to.equal("({ a: number; } | { b: number; })[]");
        expect(initType.getWidenedType().getText()).to.equal("({ a: number; b?: undefined; } | { a?: undefined; b: number; })[]");
      });

      it("should widen nested object literals containing a union of object literals", () => {
        const initType = getInitializerType("nestedObjUnion");
        expect(initType.getText()).to.equal("{ prop: { a: number; } | { b: number; }; }");
        expect(initType.getWidenedType().getText()).to.equal("{ prop: { a: number; b?: undefined; } | { a?: undefined; b: number; }; }");
      });

      it("should clear fresh object literal flags when widening an object literal expression", () => {
        const initType = getInitializerType("objLit");
        expect(initType.getObjectFlags() & ObjectFlags.FreshLiteral).to.not.equal(0);

        const widened = initType.getWidenedType();
        expect(widened.getText()).to.equal("{ a: number; }");
        expect(widened.getObjectFlags() & ObjectFlags.FreshLiteral).to.equal(0);
        expect(widened).to.not.equal(initType);
        expect(widened.getWidenedType()).to.equal(widened);

        const declType = sourceFile.getVariableDeclarationOrThrow("objLit").getType();
        expect(declType.getWidenedType()).to.equal(declType);
      });

      it("should keep null and undefined without widening to any", () => {
        const objNullInit = getInitializerType("objNull");
        expect(objNullInit.getWidenedType().getText()).to.equal("{ a: null; b: undefined; }");
        expect(getInitializerType("undefVal").getWidenedType().getText()).to.equal("undefined");
        expect(getInitializerType("nullUnion").getWidenedType().getText()).to.equal("null");
      });

      it("should keep const literal types unchanged", () => {
        const strLit = sourceFile.getVariableDeclarationOrThrow("strLit").getType();
        expect(strLit.getWidenedType()).to.equal(strLit);
        expect(strLit.getWidenedType().getText()).to.equal("\"a\"");

        const numLit = sourceFile.getVariableDeclarationOrThrow("numLit").getType();
        expect(numLit.getWidenedType()).to.equal(numLit);
        expect(numLit.getWidenedType().getText()).to.equal("5");

        const boolLit = sourceFile.getVariableDeclarationOrThrow("boolLit").getType();
        expect(boolLit.getWidenedType()).to.equal(boolLit);
        expect(boolLit.getWidenedType().getText()).to.equal("true");
      });
    });

    describe("strictNullChecks: false", () => {
      const { sourceFile } = getInfoFromText(
        `
declare const cond: boolean;
const undefVal = undefined;
const nullUnion = cond ? null : null;
const objNull = { a: null, b: undefined };
const arrNull = [null];
const arrUndef = [undefined];
const tupleNull = [null, 1] as const;
const objUnionNull = cond ? { a: null } : { b: 2 };
`,
        {
          host: new InMemoryFileSystemHost(),
          includeLibDts: true,
          compilerOptions: { strictNullChecks: false },
        },
      );

      function getInitializerType(name: string) {
        return sourceFile.getVariableDeclarationOrThrow(name).getInitializerOrThrow().getType();
      }

      it("should widen undefined and null expressions to any", () => {
        const undefType = getInitializerType("undefVal");
        expect(undefType.getText()).to.equal("undefined");
        expect(undefType.getWidenedType().getText()).to.equal("any");

        const nullUnionType = getInitializerType("nullUnion");
        expect(nullUnionType.getText()).to.equal("null");
        expect(nullUnionType.getWidenedType().getText()).to.equal("any");
      });

      it("should widen object literal properties with null and undefined to any", () => {
        const initType = getInitializerType("objNull");
        expect(initType.getText()).to.equal("{ a: null; b: undefined; }");
        expect(initType.getWidenedType().getText()).to.equal("{ a: any; b: any; }");
      });

      it("should widen array and tuple literals containing null or undefined", () => {
        const arrNullType = getInitializerType("arrNull");
        expect(arrNullType.getText()).to.equal("null[]");
        expect(arrNullType.getWidenedType().getText()).to.equal("any[]");

        const arrUndefType = getInitializerType("arrUndef");
        expect(arrUndefType.getText()).to.equal("undefined[]");
        expect(arrUndefType.getWidenedType().getText()).to.equal("any[]");

        const tupleNullType = getInitializerType("tupleNull");
        expect(tupleNullType.getText()).to.equal("readonly [null, 1]");
        expect(tupleNullType.getWidenedType().getText()).to.equal("readonly [any, 1]");
      });

      it("should widen unions of object literals containing null", () => {
        const initType = getInitializerType("objUnionNull");
        expect(initType.getText()).to.equal("{ a: null; } | { b: number; }");
        expect(initType.getWidenedType().getText()).to.equal("{ a: any; b?: undefined; } | { a?: undefined; b: number; }");
      });
    });
  });

  describe("tuple element labels", () => {
    const text = `
const issue1255Fn: (() => [someLabel: 1]) = () => [1];
let labeledTuple: [first: string, second: number];
let unlabeledTuple: [string, number];
let emptyTuple: [];
let readonlyEmptyTuple: readonly [];
let readonlyLabeledTuple: readonly [x: number, y: number];
let optionalLabeledTuple: [a: string, b?: number];
let restLabeledTuple: [a: string, ...rest: number[]];
let leadingRestLabeledTuple: [...init: string[], last: number];
let midRestLabeledTuple: [first: string, ...mid: boolean[], last: number];
let singleRestTuple: [...rest: string[]];
type GenericTuple<T> = [a: T, b: number];
let genericTupleInst: GenericTuple<string>;
type VariadicTuple<T extends unknown[]> = [first: string, ...rest: T];
let variadicLabeledInst: VariadicTuple<[a: number, b: boolean]>;
let variadicUnlabeledInst: VariadicTuple<[number, boolean]>;
let variadicArrayInst: VariadicTuple<number[]>;
let variadicEmptyInst: VariadicTuple<[]>;
let readonlyMappedTuple: Readonly<[a: string, b: number]>;
let partialMappedTuple: Partial<[a: string, b: number]>;
let requiredMappedTuple: Required<[a?: string, b?: number]>;
function paramFn(x: string, y?: number, ...z: boolean[]) {}
let fnParams: Parameters<typeof paramFn>;
function mixedParamFn(a: string, { x }: { x: number }, c: boolean) {}
let mixedFnParams: Parameters<typeof mixedParamFn>;
function destructuredOnlyFn({ x }: { x: number }) {}
let destructuredOnlyParams: Parameters<typeof destructuredOnlyFn>;
function restTupleParamFn(...args: [a: string, b: number]) {}
let restTupleFnParams: Parameters<typeof restTupleParamFn>;
class MyCtorClass { constructor(name: string, age: number) {} }
let ctorParams: ConstructorParameters<typeof MyCtorClass>;
let parseIntParams: Parameters<typeof parseInt>;
type RecursiveTuple = [head: string, tail?: RecursiveTuple];
let recursiveTuple: RecursiveTuple;
type Tail<T extends unknown[]> = T extends [any, ...infer R] ? R : never;
let slicedTuple: Tail<[first: string, second: number, third: boolean]>;
let leadingUnderscoreTuple: [_a: string, __b: number, ___c: boolean];
function constrainedTupleFn<T extends [first: string, second: number]>(value: T) {}
let unionOfTuples: [a: string] | [b: number];
let stringType: string;
let arrayType: string[];
let genericArrayType: Array<string>;
let anyType: any;
let unknownType: unknown;
let neverType: never;
let arrayLikeObject: { 0: string; length: 1 };
`;
    const { project, sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    typesByName["issue1255Return"] = typesByName["issue1255Fn"].getCallSignatures()[0].getReturnType();
    typesByName["uninstantiatedVariadic"] = sourceFile.getTypeAliasOrThrow("VariadicTuple").getType();
    typesByName["labeledTupleTarget"] = typesByName["labeledTuple"].getTargetTypeOrThrow();
    typesByName["constrainedTupleParam"] = sourceFile.getFunctionOrThrow("constrainedTupleFn").getParameters()[0].getType();

    describe(nameof<Type>("getTupleElementLabels"), () => {
      function doTest(typeName: string, expected: (string | undefined)[]) {
        const type = typesByName[typeName];
        const labels = type.getTupleElementLabels();
        expect(labels).to.deep.equal(expected);
        expect(labels.length).to.equal(type.getTupleElements().length);
      }

      it("should get labels for a labeled tuple returned from a function", () => {
        doTest("issue1255Return", ["someLabel"]);
        expect(typesByName["issue1255Return"].getTupleElements().map(t => t.getText())).to.deep.equal(["1"]);
      });

      it("should get labels for a multi-element labeled tuple", () => {
        doTest("labeledTuple", ["first", "second"]);
      });

      it("should get labels for a direct TupleType target", () => {
        doTest("labeledTupleTarget", ["first", "second"]);
      });

      it("should return undefined entries for unlabeled tuples", () => {
        doTest("unlabeledTuple", [undefined, undefined]);
      });

      it("should return an empty array for empty tuples", () => {
        doTest("emptyTuple", []);
        doTest("readonlyEmptyTuple", []);
      });

      it("should get labels for readonly, optional, and rest labeled tuples", () => {
        doTest("readonlyLabeledTuple", ["x", "y"]);
        doTest("optionalLabeledTuple", ["a", "b"]);
        doTest("restLabeledTuple", ["a", "rest"]);
        doTest("leadingRestLabeledTuple", ["init", "last"]);
        doTest("midRestLabeledTuple", ["first", "mid", "last"]);
      });

      it("should return an empty array for a single rest tuple that collapses to an array type", () => {
        doTest("singleRestTuple", []);
      });

      it("should get labels for instantiated generic and variadic tuples", () => {
        doTest("genericTupleInst", ["a", "b"]);
        doTest("uninstantiatedVariadic", ["first", "rest"]);
        doTest("variadicLabeledInst", ["first", "a", "b"]);
        doTest("variadicUnlabeledInst", ["first", undefined, undefined]);
        doTest("variadicArrayInst", ["first", "rest"]);
        doTest("variadicEmptyInst", ["first"]);
      });

      it("should get labels for mapped tuples", () => {
        doTest("readonlyMappedTuple", ["a", "b"]);
        doTest("partialMappedTuple", ["a", "b"]);
        doTest("requiredMappedTuple", ["a", "b"]);
      });

      it("should get labels for tuples derived from function and constructor parameters", () => {
        doTest("fnParams", ["x", "y", "z"]);
        doTest("mixedFnParams", ["a", undefined, "c"]);
        doTest("destructuredOnlyParams", [undefined]);
        doTest("restTupleFnParams", ["a", "b"]);
        doTest("ctorParams", ["name", "age"]);
        doTest("parseIntParams", ["string", "radix"]);
      });

      it("should get labels for recursive and sliced tuples", () => {
        doTest("recursiveTuple", ["head", "tail"]);
        doTest("slicedTuple", ["second", "third"]);
      });

      it("should unescape leading underscores in tuple labels", () => {
        doTest("leadingUnderscoreTuple", ["_a", "__b", "___c"]);
      });

      it("should return an empty array for a type parameter constrained to a tuple, while its constraint exposes the labels", () => {
        const typeParam = typesByName["constrainedTupleParam"];
        expect(typeParam.isTuple()).to.be.false;
        doTest("constrainedTupleParam", []);

        const constraint = typeParam.getConstraintOrThrow();
        expect(constraint.isTuple()).to.be.true;
        expect(constraint.getTupleElementLabels()).to.deep.equal(["first", "second"]);
        expect(constraint.getTupleElementLabels().length).to.equal(constraint.getTupleElements().length);
      });

      it("should return an empty array for non-tuple types", () => {
        doTest("unionOfTuples", []);
        doTest("stringType", []);
        doTest("arrayType", []);
        doTest("genericArrayType", []);
        doTest("anyType", []);
        doTest("unknownType", []);
        doTest("neverType", []);
        doTest("arrayLikeObject", []);
      });

      it("should deterministically return undefined entries for unlabeled readonly tuples regardless of compiler cache order", () => {
        const { sourceFile: sfConstFirst } = getInfoFromTextWithTypeChecking(`
const constArr = [1, 2] as const;
let readonlyUnlabeled: readonly [string, number];
`);
        const constFirstType = sfConstFirst.getVariableDeclarationOrThrow("constArr").getType();
        const readonlyAfterType = sfConstFirst.getVariableDeclarationOrThrow("readonlyUnlabeled").getType();
        expect(constFirstType.getTupleElementLabels()).to.deep.equal([undefined, undefined]);
        expect(readonlyAfterType.getTupleElementLabels()).to.deep.equal([undefined, undefined]);
        expect(constFirstType.getTupleElementLabelDeclarations()).to.deep.equal([undefined, undefined]);
        expect(readonlyAfterType.getTupleElementLabelDeclarations()).to.deep.equal([undefined, undefined]);

        const { sourceFile: sfTypeFirst } = getInfoFromTextWithTypeChecking(`
let readonlyUnlabeled: readonly [string, number];
const constArr = [1, 2] as const;
`);
        const readonlyFirstType = sfTypeFirst.getVariableDeclarationOrThrow("readonlyUnlabeled").getType();
        const constAfterType = sfTypeFirst.getVariableDeclarationOrThrow("constArr").getType();
        expect(readonlyFirstType.getTupleElementLabels()).to.deep.equal([undefined, undefined]);
        expect(constAfterType.getTupleElementLabels()).to.deep.equal([undefined, undefined]);
        expect(readonlyFirstType.getTupleElementLabelDeclarations()).to.deep.equal([undefined, undefined]);
        expect(constAfterType.getTupleElementLabelDeclarations()).to.deep.equal([undefined, undefined]);
      });
    });

    describe(nameof<Type>("getTupleElementLabelDeclarations"), () => {
      function getDeclarationsChecked(type: Type) {
        const decls = type.getTupleElementLabelDeclarations();
        expect(decls.length).to.equal(type.getTupleElements().length);
        return decls;
      }

      it("should get NamedTupleMember declarations for labeled tuples", () => {
        const decls = getDeclarationsChecked(typesByName["optionalLabeledTuple"]);
        expect(decls.length).to.equal(2);
        expect(Node.isNamedTupleMember(decls[0])).to.be.true;
        expect(decls[0]!.getName()).to.equal("a");
        expect(decls[0]!.hasQuestionToken()).to.be.false;
        expect(Node.isNamedTupleMember(decls[1])).to.be.true;
        expect(decls[1]!.getName()).to.equal("b");
        expect(decls[1]!.hasQuestionToken()).to.be.true;
      });

      it("should get NamedTupleMember declarations with dotDotDotToken for rest elements", () => {
        const decls = getDeclarationsChecked(typesByName["restLabeledTuple"]);
        expect(decls.length).to.equal(2);
        expect(Node.isNamedTupleMember(decls[0])).to.be.true;
        expect(decls[0]!.getDotDotDotToken()).to.be.undefined;
        expect(Node.isNamedTupleMember(decls[1])).to.be.true;
        expect(decls[1]!.getName()).to.equal("rest");
        expect(decls[1]!.getDotDotDotToken()).to.not.be.undefined;
      });

      it("should get NamedTupleMember declarations for instantiated generic tuples and direct targets", () => {
        const instDecls = getDeclarationsChecked(typesByName["genericTupleInst"]);
        expect(instDecls.map(d => (Node.isNamedTupleMember(d) ? d.getName() : undefined))).to.deep.equal(["a", "b"]);

        const targetDecls = getDeclarationsChecked(typesByName["labeledTupleTarget"]);
        expect(targetDecls.map(d => (Node.isNamedTupleMember(d) ? d.getName() : undefined))).to.deep.equal(["first", "second"]);
      });

      it("should get NamedTupleMember declarations for mapped, recursive, and sliced tuples", () => {
        for (const name of ["readonlyMappedTuple", "partialMappedTuple", "requiredMappedTuple"]) {
          const decls = getDeclarationsChecked(typesByName[name]);
          expect(decls.every(d => Node.isNamedTupleMember(d))).to.be.true;
          expect(decls.map(d => d!.getName())).to.deep.equal(["a", "b"]);
        }

        const recursiveDecls = getDeclarationsChecked(typesByName["recursiveTuple"]);
        expect(recursiveDecls.every(d => Node.isNamedTupleMember(d))).to.be.true;
        expect(recursiveDecls.map(d => d!.getName())).to.deep.equal(["head", "tail"]);

        const slicedDecls = getDeclarationsChecked(typesByName["slicedTuple"]);
        expect(slicedDecls.every(d => Node.isNamedTupleMember(d))).to.be.true;
        expect(slicedDecls.map(d => d!.getName())).to.deep.equal(["second", "third"]);
      });

      it("should get mixed NamedTupleMember and undefined entries for partially labeled tuples", () => {
        const decls = getDeclarationsChecked(typesByName["variadicUnlabeledInst"]);
        expect(decls.length).to.equal(3);
        expect(Node.isNamedTupleMember(decls[0])).to.be.true;
        expect(decls[0]!.getName()).to.equal("first");
        expect(decls[1]).to.be.undefined;
        expect(decls[2]).to.be.undefined;
      });

      it("should get ParameterDeclaration nodes for tuples derived from function parameters", () => {
        const decls = getDeclarationsChecked(typesByName["fnParams"]);
        expect(decls.length).to.equal(3);
        expect(decls.every(d => Node.isParameterDeclaration(d))).to.be.true;
        expect(decls.map(d => d!.getName())).to.deep.equal(["x", "y", "z"]);
        expect(Node.isParameterDeclaration(decls[1]) && decls[1].hasQuestionToken()).to.be.true;
        expect(Node.isParameterDeclaration(decls[2]) && decls[2].isRestParameter()).to.be.true;
      });

      it("should get mixed ParameterDeclaration and undefined entries when a parameter is destructured", () => {
        const decls = getDeclarationsChecked(typesByName["mixedFnParams"]);
        expect(decls.length).to.equal(3);
        expect(Node.isParameterDeclaration(decls[0])).to.be.true;
        expect(decls[0]!.getName()).to.equal("a");
        expect(decls[1]).to.be.undefined;
        expect(Node.isParameterDeclaration(decls[2])).to.be.true;
        expect(decls[2]!.getName()).to.equal("c");
      });

      it("should get NamedTupleMember declarations when Parameters unwraps a rest tuple parameter", () => {
        const decls = getDeclarationsChecked(typesByName["restTupleFnParams"]);
        expect(decls.length).to.equal(2);
        expect(decls.every(d => Node.isNamedTupleMember(d))).to.be.true;
        expect(decls.map(d => d!.getName())).to.deep.equal(["a", "b"]);
      });

      it("should get ParameterDeclaration nodes from lib.d.ts declarations without adding lib files to the project", () => {
        const decls = getDeclarationsChecked(typesByName["parseIntParams"]);
        expect(decls.length).to.equal(2);
        expect(decls.every(d => Node.isParameterDeclaration(d))).to.be.true;
        expect(decls.map(d => d!.getName())).to.deep.equal(["string", "radix"]);
        expect(project.getSourceFiles()).to.deep.equal([sourceFile]);
        expect(decls[0]!.getSourceFile()._isInProject()).to.be.false;
      });

      it("should get declarations from another source file in the project", () => {
        const { project: otherProject, sourceFile: mainFile } = getInfoFromTextWithTypeChecking(
          `import { OtherTuple } from "./other"; let t: OtherTuple;`,
        );
        const otherFile = otherProject.createSourceFile("/other.ts", `export type OtherTuple = [extA: string, extB: number];`);
        const t = mainFile.getVariableDeclarationOrThrow("t").getType();
        expect(t.getTupleElementLabels()).to.deep.equal(["extA", "extB"]);
        const decls = getDeclarationsChecked(t);
        expect(decls.length).to.equal(2);
        expect(decls.every(d => Node.isNamedTupleMember(d))).to.be.true;
        expect(decls[0]!.getSourceFile()).to.equal(otherFile);
        expect(decls[1]!.getSourceFile()).to.equal(otherFile);
      });

      it("should return undefined for synthesized, source-file-less, or binding-pattern label declarations", () => {
        const { sourceFile: isolatedFile } = getInfoFromTextWithTypeChecking(`
let t: [a: string, b: number, c: boolean, d: symbol, valid: bigint];
function f({ x }: { x: number }) {}
`);
        const t = isolatedFile.getVariableDeclarationOrThrow("t").getType();
        const tupleTarget = t.getTargetTypeOrThrow().compilerType as ts.TupleType;
        const originalDecls = tupleTarget.labeledElementDeclarations!;
        const synthesizedDecl = ts.factory.createNamedTupleMember(
          undefined,
          ts.factory.createIdentifier("synth"),
          undefined,
          ts.factory.createKeywordTypeNode(ts.SyntaxKind.StringKeyword),
        );
        const synthesizedWithParent = ts.factory.createNamedTupleMember(
          undefined,
          ts.factory.createIdentifier("synthWithParent"),
          undefined,
          ts.factory.createKeywordTypeNode(ts.SyntaxKind.NumberKeyword),
        );
        (synthesizedWithParent as { parent?: ts.Node }).parent = isolatedFile.compilerNode;
        const resolvedOriginal2 = originalDecls[2]!.resolve()!;
        const detachedDecl = Object.assign(Object.create(Object.getPrototypeOf(resolvedOriginal2)), resolvedOriginal2, { parent: undefined });
        const bindingPatternParam = isolatedFile.getFunctionOrThrow("f").getParameters()[0].compilerNode;

        Object.defineProperty(tupleTarget, "labeledElementDeclarations", {
          value: [
            { resolve: () => synthesizedDecl },
            { resolve: () => synthesizedWithParent },
            { resolve: () => detachedDecl },
            { resolve: () => bindingPatternParam },
            originalDecls[4],
          ],
          configurable: true,
        });

        expect(t.getTupleElementLabels()).to.deep.equal(["synth", "synthWithParent", "c", undefined, "valid"]);
        const decls = getDeclarationsChecked(t);
        expect(decls[0]).to.be.undefined;
        expect(decls[1]).to.be.undefined;
        expect(decls[2]).to.be.undefined;
        expect(decls[3]).to.be.undefined;
        expect(Node.isNamedTupleMember(decls[4])).to.be.true;
        expect(decls[4]!.getName()).to.equal("valid");
      });

      it("should return an empty array for a type parameter constrained to a tuple, while its constraint exposes the declarations", () => {
        const typeParam = typesByName["constrainedTupleParam"];
        expect(getDeclarationsChecked(typeParam)).to.deep.equal([]);

        const constraint = typeParam.getConstraintOrThrow();
        const decls = getDeclarationsChecked(constraint);
        expect(decls.every(d => Node.isNamedTupleMember(d))).to.be.true;
        expect(decls.map(d => d!.getName())).to.deep.equal(["first", "second"]);
      });

      it("should return undefined entries for unlabeled tuples and an empty array for empty or non-tuple types", () => {
        expect(getDeclarationsChecked(typesByName["unlabeledTuple"])).to.deep.equal([undefined, undefined]);
        expect(getDeclarationsChecked(typesByName["emptyTuple"])).to.deep.equal([]);
        expect(getDeclarationsChecked(typesByName["stringType"])).to.deep.equal([]);
        expect(getDeclarationsChecked(typesByName["arrayType"])).to.deep.equal([]);
        expect(getDeclarationsChecked(typesByName["unionOfTuples"])).to.deep.equal([]);
      });
    });
  });

  describe(nameof<Type>("getSymbolIndexType"), () => {
    const text = `
type SymbolTypeLiteral = { [index: symbol]: Date; };
interface SymbolInterface { [index: symbol]: Date; }
interface ReadonlySymbolInterface { readonly [index: symbol]: Date; }
type MultiIndexed = { [index: string]: object; [index: number]: number; [index: symbol]: Date; [index: \`data-\${string}\`]: boolean; };
class SymbolClass { [index: symbol]: Date; }
class DerivedSymbolClass extends SymbolClass { a = 1; }
class StaticSymbolClass { static [index: symbol]: Date; }
interface BaseSymbol { [index: symbol]: Date; }
interface ChildSymbol extends BaseSymbol { a: string; }
interface BaseUnknownSymbol { [index: symbol]: unknown; }
interface ChildOverrideSymbol extends BaseUnknownSymbol { [index: symbol]: Date; }
type IntersectionBoth = { [index: symbol]: { a: string; }; } & { [index: symbol]: { b: number; }; };
type IntersectionOne = { [index: symbol]: Date; } & { a: number; };
type UnionBoth = { [index: symbol]: string; } | { [index: symbol]: number; };
type UnionPartial = { [index: symbol]: Date; } | { a: number; };
type UnionUndefined = { [index: symbol]: Date; } | undefined;
interface MergedSymbolInterface { a: string; }
interface MergedSymbolInterface { [index: symbol]: Date; }
const uniqueSym = Symbol();
declare const declaredUniqueSym: unique symbol;
type UniqueSymPropType = { [uniqueSym]: number; };
interface UniqueSymPropInterface { [declaredUniqueSym]: number; }
type UnionWithUniqueSym = { [index: symbol]: Date; } | { [uniqueSym]: Date; };
const uniqueSymObj = { [uniqueSym]: new Date() };
declare const genericSym: symbol;
const computedSymObj = { [genericSym]: new Date() };
type RecordSymbol = Record<symbol, Date>;
type MappedSymbol = { [K in symbol]: Date; };
type PartialSymbol = Partial<{ [index: symbol]: Date; }>;
type OmitSymbol = Omit<{ a: string; [index: symbol]: Date; }, "a">;
type PickSymbol = Pick<{ a: string; [index: symbol]: Date; }, symbol>;
type UnionKeySignature = { [index: string | symbol]: Date; };
type SymAlias = symbol;
type AliasedSymKey = { [index: SymAlias]: Date; };
interface GenericSymbolDict<T> { [index: symbol]: T; }
function constrainedSymbolFn<T extends { [index: symbol]: Date; }>(value: T) {}
type BrandedSymbol = symbol & { __brand: true; };
type BrandedSymbolIndexed = { [index: BrandedSymbol]: Date; };
type BrandedAndPlainSymbolIndexed = { [index: BrandedSymbol]: string; [index: symbol]: Date; };
type BrandedStringIndexed = { [index: string & { __brand: true; }]: Date; };
type TemplateLiteralOnly = { [index: \`data-\${string}\`]: number; };
type StringAndNumberOnly = { [index: string]: object; [index: number]: Date; };

let typeLiteral: SymbolTypeLiteral;
let interfaceType: SymbolInterface;
let readonlyInterfaceType: ReadonlySymbolInterface;
let mergedInterfaceType: MergedSymbolInterface;
let multiIndexed: MultiIndexed;
let classInstance: SymbolClass;
let derivedClassInstance: DerivedSymbolClass;
let staticClassInstance: StaticSymbolClass;
let staticClassCtor: typeof StaticSymbolClass;
let childInterface: ChildSymbol;
let childOverrideInterface: ChildOverrideSymbol;
let intersectionBoth: IntersectionBoth;
let intersectionOne: IntersectionOne;
let unionBoth: UnionBoth;
let unionPartial: UnionPartial;
let unionUndefined: UnionUndefined;
let unionWithUniqueSym: UnionWithUniqueSym;
let uniqueSymPropType: UniqueSymPropType;
let uniqueSymPropInterface: UniqueSymPropInterface;
let recordSymbol: RecordSymbol;
let mappedSymbol: MappedSymbol;
let partialSymbol: PartialSymbol;
let omitSymbol: OmitSymbol;
let pickSymbol: PickSymbol;
let unionKeySignature: UnionKeySignature;
let aliasedSymKey: AliasedSymKey;
let genericSymbolDict: GenericSymbolDict<Date>;
let brandedSymbolIndexed: BrandedSymbolIndexed;
let brandedAndPlainSymbolIndexed: BrandedAndPlainSymbolIndexed;
let brandedStringIndexed: BrandedStringIndexed;
let templateLiteralOnly: TemplateLiteralOnly;
let stringAndNumberOnly: StringAndNumberOnly;
let emptyObject: {};
let stringType: string;
let numberType: number;
let symbolType: symbol;
let booleanType: boolean;
let bigIntType: bigint;
let nullType: null;
let undefinedType: undefined;
let voidType: void;
let anyType: any;
let unknownType: unknown;
let neverType: never;
let stringArray: string[];
let mapType: Map<string, number>;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    typesByName["constrainedSymbolParam"] = sourceFile.getFunctionOrThrow("constrainedSymbolFn").getParameters()[0].getType();

    it("should return the symbol index type for type literals and interfaces", () => {
      expect(typesByName["typeLiteral"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["interfaceType"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["readonlyInterfaceType"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["mergedInterfaceType"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["aliasedSymKey"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["brandedAndPlainSymbolIndexed"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return the symbol index type alongside string, number, and template literal index signatures", () => {
      const multi = typesByName["multiIndexed"];
      expect(multi.getStringIndexType()!.getText()).to.equal("object");
      expect(multi.getNumberIndexType()!.getText()).to.equal("number");
      expect(multi.getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return the symbol index type for classes and static index signatures", () => {
      expect(typesByName["classInstance"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["derivedClassInstance"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["staticClassInstance"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["staticClassCtor"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return inherited and overridden symbol index types", () => {
      expect(typesByName["childInterface"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["childOverrideInterface"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return the symbol index type for intersections", () => {
      expect(typesByName["intersectionBoth"].getSymbolIndexType()!.getText()).to.equal("{ a: string; } & { b: number; }");
      expect(typesByName["intersectionOne"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return the unioned symbol index type only when all union constituents have a symbol index signature", () => {
      expect(typesByName["unionBoth"].getSymbolIndexType()!.getText()).to.equal("string | number");
      expect(typesByName["unionPartial"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["unionUndefined"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["unionWithUniqueSym"].getSymbolIndexType()).to.be.undefined;
    });

    it("should return undefined for computed unique symbol properties and return the index type for non-unique symbol computed properties", () => {
      expect(typesByName["uniqueSymPropType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["uniqueSymPropInterface"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["uniqueSymObj"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["computedSymObj"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return the symbol index type for Record<symbol, T>, mapped types, union keys, generics, and constrained type parameters", () => {
      expect(typesByName["recordSymbol"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["mappedSymbol"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["partialSymbol"].getSymbolIndexType()!.getText()).to.equal("Date | undefined");
      expect(typesByName["omitSymbol"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["pickSymbol"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["unionKeySignature"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["unionKeySignature"].getStringIndexType()!.getText()).to.equal("Date");
      expect(typesByName["genericSymbolDict"].getSymbolIndexType()!.getText()).to.equal("Date");
      expect(typesByName["constrainedSymbolParam"].getSymbolIndexType()!.getText()).to.equal("Date");
    });

    it("should return undefined when there is no symbol index signature", () => {
      expect(typesByName["emptyObject"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["stringAndNumberOnly"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["templateLiteralOnly"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["brandedSymbolIndexed"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["brandedStringIndexed"].getStringIndexType()).to.be.undefined;
      expect(typesByName["stringType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["numberType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["symbolType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["booleanType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["bigIntType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["nullType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["undefinedType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["voidType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["anyType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["unknownType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["neverType"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["stringArray"].getSymbolIndexType()).to.be.undefined;
      expect(typesByName["mapType"].getSymbolIndexType()).to.be.undefined;
    });

    it("should return the same cached Type wrapper as getIndexInfos", () => {
      const symbolIndexType = typesByName["typeLiteral"].getSymbolIndexType();
      const indexInfo = typesByName["typeLiteral"].getIndexInfos()[0];
      expect(symbolIndexType).to.equal(indexInfo.getType());
    });
  });

  describe("tuple element flags, rest elements, and readonly tuples", () => {
    const text = `
type Issue1314 = [unknown, ...unknown[]];
let issue1314Var: Issue1314;
let singleFixed: [string];
let multiFixed: [string, number];
let emptyTuple: [];
let readonlyEmptyTuple: readonly [];
let optionalTrailing: [string, number?];
let allOptional: [string?, number?];
let trailingRest: [unknown, ...unknown[]];
let optionalAndRest: [string, number?, ...boolean[]];
let genericArrayRest: [unknown, ...Array<unknown>];
let readonlyArrayRest: [unknown, ...ReadonlyArray<unknown>];
let leadingRest: [...string[], number];
let middleRest: [string, ...boolean[], number];
let singleRest: [...string[]];
let readonlySingleRest: readonly [...string[]];
let labeledMixed: [a: string, b?: number, ...rest: boolean[]];
let readonlyFixed: readonly [string, number];
let readonlyRest: readonly [string, ...number[]];
const constTuple = [1, "a"] as const;
declare const nums: number[];
const constRestTuple = ["a", ...nums] as const;
type SpreadReadonly = [...(readonly [string, number])];
let spreadReadonlyVar: SpreadReadonly;
type Wrap<T extends unknown[]> = [string, ...T];
type SingleVariadic<T extends unknown[]> = [...T];
type LeadingVariadic<T extends unknown[]> = [...T, number];
type MiddleVariadic<T extends unknown[]> = [string, ...T, number];
type ReadonlyWrap<T extends unknown[]> = readonly [string, ...T];
type Concat<T extends unknown[], U extends unknown[]> = [...T, ...U];
type MappedVariadic<T extends unknown[]> = [string, ...{ [K in keyof T]: T[K] }];
type IndexedAccessVariadic<T extends Record<string, unknown[]>, K extends keyof T> = [string, ...T[K]];
let mappedVariadicInst: MappedVariadic<[number, boolean]>;
let wrapFixedInst: Wrap<[number, boolean]>;
let wrapOptionalInst: Wrap<[number?]>;
let wrapRestInst: Wrap<[number, ...boolean[]]>;
let wrapArrayInst: Wrap<number[]>;
let wrapEmptyInst: Wrap<[]>;
let wrapAnyInst: Wrap<any>;
let wrapNeverInst: Wrap<never>;
let wrapUnionInst: Wrap<[number] | [boolean, string]>;
let readonlyWrapFixedInst: ReadonlyWrap<[number]>;
let readonlyWrapArrayInst: ReadonlyWrap<number[]>;
let concatNormalizedInst: Concat<[string?], [number]>;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
let readonlyMapped: Readonly<[string, ...number[]]>;
let partialMapped: Partial<[string, ...number[]]>;
let requiredMapped: Required<[string?, ...number[]]>;
let mutableMapped: Mutable<readonly [string, ...number[]]>;
function paramFn(a: string, b?: number, ...c: boolean[]) {}
let fnParams: Parameters<typeof paramFn>;
function onlyRestParamFn(...c: boolean[]) {}
let onlyRestFnParams: Parameters<typeof onlyRestParamFn>;
type RecursiveRest = [string, ...RecursiveRest[]];
let recursiveRestVar: RecursiveRest;
function constrainedRestTupleFn<T extends [string, ...number[]]>(value: T) {}
function variadicRestParamFn<T extends unknown[]>(...args: [string, ...T]) {}
let unionOfTuples: [string, ...number[]] | [boolean];
let intersectionWithTuple: [string, ...number[]] & { tag: true };
let stringArray: string[];
let readonlyStringArray: readonly string[];
let genericArray: Array<string>;
let stringType: string;
let numberType: number;
let objectType: { prop: string };
let arrayLikeObject: { 0: string; length: 1 };
let anyType: any;
let unknownType: unknown;
let neverType: never;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    typesByName["issue1314Alias"] = sourceFile.getTypeAliasOrThrow("Issue1314").getType();
    typesByName["issue1314TypeNode"] = sourceFile.getTypeAliasOrThrow("Issue1314").getTypeNodeOrThrow().getType();
    typesByName["uninstantiatedWrap"] = sourceFile.getTypeAliasOrThrow("Wrap").getType();
    typesByName["uninstantiatedSingleVariadic"] = sourceFile.getTypeAliasOrThrow("SingleVariadic").getType();
    typesByName["uninstantiatedLeadingVariadic"] = sourceFile.getTypeAliasOrThrow("LeadingVariadic").getType();
    typesByName["uninstantiatedMiddleVariadic"] = sourceFile.getTypeAliasOrThrow("MiddleVariadic").getType();
    typesByName["uninstantiatedReadonlyWrap"] = sourceFile.getTypeAliasOrThrow("ReadonlyWrap").getType();
    typesByName["uninstantiatedConcat"] = sourceFile.getTypeAliasOrThrow("Concat").getType();
    typesByName["uninstantiatedMappedVariadic"] = sourceFile.getTypeAliasOrThrow("MappedVariadic").getType();
    typesByName["uninstantiatedIndexedAccessVariadic"] = sourceFile.getTypeAliasOrThrow("IndexedAccessVariadic").getType();
    typesByName["trailingRestTarget"] = typesByName["trailingRest"].getTargetTypeOrThrow();
    typesByName["readonlyRestTarget"] = typesByName["readonlyRest"].getTargetTypeOrThrow();
    typesByName["constrainedRestTupleParam"] = sourceFile.getFunctionOrThrow("constrainedRestTupleFn").getParameters()[0].getType();
    typesByName["variadicRestParam"] = sourceFile.getFunctionOrThrow("variadicRestParamFn").getParameters()[0].getType();

    it("should export ElementFlags from main", () => {
      expect(MainElementFlags).to.equal(ElementFlags);
      expect(MainElementFlags).to.equal(ts.ElementFlags);
    });

    describe(nameof<Type>("getTupleElementFlags"), () => {
      function doTest(typeName: string, expected: ElementFlags[]) {
        const type = typesByName[typeName];
        const flags = type.getTupleElementFlags();
        expect(flags).to.deep.equal(expected);
        expect(flags.length).to.equal(type.getTupleElements().length);
      }

      it("should get element flags for the issue #1314 rest tuple alias and variable", () => {
        doTest("issue1314Alias", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("issue1314TypeNode", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("issue1314Var", [ElementFlags.Required, ElementFlags.Rest]);
        expect(typesByName["issue1314Alias"].getTupleElements().map(t => t.getText())).to.deep.equal(["unknown", "unknown"]);
      });

      it("should get element flags for fixed and empty tuples", () => {
        doTest("singleFixed", [ElementFlags.Required]);
        doTest("multiFixed", [ElementFlags.Required, ElementFlags.Required]);
        doTest("emptyTuple", []);
        doTest("readonlyEmptyTuple", []);
      });

      it("should get element flags for optional tuple elements", () => {
        doTest("optionalTrailing", [ElementFlags.Required, ElementFlags.Optional]);
        doTest("allOptional", [ElementFlags.Optional, ElementFlags.Optional]);
      });

      it("should get element flags for trailing, leading, middle, and array-rest tuples", () => {
        doTest("trailingRest", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("optionalAndRest", [ElementFlags.Required, ElementFlags.Optional, ElementFlags.Rest]);
        doTest("genericArrayRest", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("readonlyArrayRest", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("leadingRest", [ElementFlags.Rest, ElementFlags.Required]);
        doTest("middleRest", [ElementFlags.Required, ElementFlags.Rest, ElementFlags.Required]);
        doTest("labeledMixed", [ElementFlags.Required, ElementFlags.Optional, ElementFlags.Rest]);
      });

      it("should get element flags for readonly and as-const tuples", () => {
        doTest("readonlyFixed", [ElementFlags.Required, ElementFlags.Required]);
        doTest("readonlyRest", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("constTuple", [ElementFlags.Required, ElementFlags.Required]);
        doTest("constRestTuple", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("spreadReadonlyVar", [ElementFlags.Required, ElementFlags.Required]);
      });

      it("should get element flags for uninstantiated generic variadic tuples", () => {
        doTest("uninstantiatedWrap", [ElementFlags.Required, ElementFlags.Variadic]);
        doTest("uninstantiatedSingleVariadic", [ElementFlags.Variadic]);
        doTest("uninstantiatedLeadingVariadic", [ElementFlags.Variadic, ElementFlags.Required]);
        doTest("uninstantiatedMiddleVariadic", [ElementFlags.Required, ElementFlags.Variadic, ElementFlags.Required]);
        doTest("uninstantiatedReadonlyWrap", [ElementFlags.Required, ElementFlags.Variadic]);
        doTest("uninstantiatedConcat", [ElementFlags.Variadic, ElementFlags.Variadic]);
        doTest("uninstantiatedMappedVariadic", [ElementFlags.Required, ElementFlags.Variadic]);
        doTest("uninstantiatedIndexedAccessVariadic", [ElementFlags.Required, ElementFlags.Variadic]);
        doTest("variadicRestParam", [ElementFlags.Required, ElementFlags.Variadic]);
      });

      it("should get element flags for instantiated generic variadic tuples", () => {
        doTest("wrapFixedInst", [ElementFlags.Required, ElementFlags.Required, ElementFlags.Required]);
        doTest("wrapOptionalInst", [ElementFlags.Required, ElementFlags.Optional]);
        doTest("wrapRestInst", [ElementFlags.Required, ElementFlags.Required, ElementFlags.Rest]);
        doTest("wrapArrayInst", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("wrapEmptyInst", [ElementFlags.Required]);
        doTest("wrapAnyInst", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("readonlyWrapFixedInst", [ElementFlags.Required, ElementFlags.Required]);
        doTest("readonlyWrapArrayInst", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("concatNormalizedInst", [ElementFlags.Required, ElementFlags.Required]);
        doTest("mappedVariadicInst", [ElementFlags.Required, ElementFlags.Required, ElementFlags.Required]);
      });

      it("should get element flags for mapped, parameter, recursive, and target tuples", () => {
        doTest("readonlyMapped", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("partialMapped", [ElementFlags.Optional, ElementFlags.Rest]);
        doTest("requiredMapped", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("mutableMapped", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("fnParams", [ElementFlags.Required, ElementFlags.Optional, ElementFlags.Rest]);
        doTest("recursiveRestVar", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("trailingRestTarget", [ElementFlags.Required, ElementFlags.Rest]);
        doTest("readonlyRestTarget", [ElementFlags.Required, ElementFlags.Rest]);
      });

      it("should return an empty array for single concrete rest tuples that collapse to arrays", () => {
        expect(typesByName["singleRest"].isTuple()).to.be.false;
        expect(typesByName["readonlySingleRest"].isTuple()).to.be.false;
        expect(typesByName["onlyRestFnParams"].isTuple()).to.be.false;
        doTest("singleRest", []);
        doTest("readonlySingleRest", []);
        doTest("onlyRestFnParams", []);
      });

      it("should return an empty array for unions, intersections, and constrained type parameters while their inner tuples expose flags", () => {
        doTest("unionOfTuples", []);
        expect(typesByName["unionOfTuples"].getUnionTypes().map(t => t.getTupleElementFlags())).to.have.deep.members([
          [ElementFlags.Required, ElementFlags.Rest],
          [ElementFlags.Required],
        ]);

        doTest("wrapUnionInst", []);
        expect(typesByName["wrapUnionInst"].getUnionTypes().map(t => t.getTupleElementFlags())).to.deep.equal([
          [ElementFlags.Required, ElementFlags.Required],
          [ElementFlags.Required, ElementFlags.Required, ElementFlags.Required],
        ]);

        doTest("intersectionWithTuple", []);
        expect(typesByName["intersectionWithTuple"].getIntersectionTypes()[0].getTupleElementFlags()).to.deep.equal([
          ElementFlags.Required,
          ElementFlags.Rest,
        ]);

        doTest("constrainedRestTupleParam", []);
        expect(typesByName["constrainedRestTupleParam"].getConstraintOrThrow().getTupleElementFlags()).to.deep.equal([
          ElementFlags.Required,
          ElementFlags.Rest,
        ]);
      });

      it("should return an empty array for non-tuple types", () => {
        doTest("wrapNeverInst", []);
        doTest("stringArray", []);
        doTest("readonlyStringArray", []);
        doTest("genericArray", []);
        doTest("stringType", []);
        doTest("numberType", []);
        doTest("objectType", []);
        doTest("arrayLikeObject", []);
        doTest("anyType", []);
        doTest("unknownType", []);
        doTest("neverType", []);
      });

      it("should return a fresh copy so mutating the returned array does not affect subsequent calls", () => {
        const flags = typesByName["trailingRest"].getTupleElementFlags();
        flags.push(ElementFlags.Optional);
        expect(typesByName["trailingRest"].getTupleElementFlags()).to.deep.equal([ElementFlags.Required, ElementFlags.Rest]);
      });
    });

    describe(nameof<Type>("hasTupleRestElement"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].hasTupleRestElement()).to.equal(expected);
      }

      it("should be true for tuples with trailing, leading, middle, or array rest elements", () => {
        doTest("issue1314Alias", true);
        doTest("issue1314Var", true);
        doTest("trailingRest", true);
        doTest("optionalAndRest", true);
        doTest("genericArrayRest", true);
        doTest("readonlyArrayRest", true);
        doTest("leadingRest", true);
        doTest("middleRest", true);
        doTest("labeledMixed", true);
        doTest("readonlyRest", true);
        doTest("constRestTuple", true);
        doTest("fnParams", true);
        doTest("recursiveRestVar", true);
        doTest("readonlyMapped", true);
        doTest("partialMapped", true);
        doTest("requiredMapped", true);
        doTest("mutableMapped", true);
        doTest("trailingRestTarget", true);
        doTest("readonlyRestTarget", true);
      });

      it("should be true for uninstantiated generic variadic tuples and rest instantiations", () => {
        doTest("uninstantiatedWrap", true);
        doTest("uninstantiatedSingleVariadic", true);
        doTest("uninstantiatedLeadingVariadic", true);
        doTest("uninstantiatedMiddleVariadic", true);
        doTest("uninstantiatedReadonlyWrap", true);
        doTest("uninstantiatedConcat", true);
        doTest("uninstantiatedMappedVariadic", true);
        doTest("uninstantiatedIndexedAccessVariadic", true);
        doTest("variadicRestParam", true);
        doTest("wrapRestInst", true);
        doTest("wrapArrayInst", true);
        doTest("wrapAnyInst", true);
        doTest("readonlyWrapArrayInst", true);
      });

      it("should be false for fixed, optional, empty, and fixed-instantiated tuples", () => {
        doTest("singleFixed", false);
        doTest("multiFixed", false);
        doTest("emptyTuple", false);
        doTest("readonlyEmptyTuple", false);
        doTest("optionalTrailing", false);
        doTest("allOptional", false);
        doTest("readonlyFixed", false);
        doTest("constTuple", false);
        doTest("spreadReadonlyVar", false);
        doTest("wrapFixedInst", false);
        doTest("wrapOptionalInst", false);
        doTest("wrapEmptyInst", false);
        doTest("readonlyWrapFixedInst", false);
        doTest("concatNormalizedInst", false);
        doTest("mappedVariadicInst", false);
      });

      it("should be false for non-tuple types including collapsed single-rest arrays, unions, intersections, and type parameters", () => {
        doTest("singleRest", false);
        doTest("readonlySingleRest", false);
        doTest("onlyRestFnParams", false);
        doTest("wrapNeverInst", false);
        doTest("wrapUnionInst", false);
        doTest("unionOfTuples", false);
        doTest("intersectionWithTuple", false);
        doTest("constrainedRestTupleParam", false);
        doTest("stringArray", false);
        doTest("readonlyStringArray", false);
        doTest("genericArray", false);
        doTest("stringType", false);
        doTest("numberType", false);
        doTest("objectType", false);
        doTest("arrayLikeObject", false);
        doTest("anyType", false);
        doTest("unknownType", false);
        doTest("neverType", false);

        expect(typesByName["constrainedRestTupleParam"].getConstraintOrThrow().hasTupleRestElement()).to.be.true;
      });
    });

    describe(nameof<Type>("isReadonlyTuple"), () => {
      function doTest(typeName: string, expected: boolean) {
        expect(typesByName[typeName].isReadonlyTuple()).to.equal(expected);
      }

      it("should be true for readonly, as-const, and Readonly-mapped tuples", () => {
        doTest("readonlyEmptyTuple", true);
        doTest("readonlyFixed", true);
        doTest("readonlyRest", true);
        doTest("constTuple", true);
        doTest("constRestTuple", true);
        doTest("uninstantiatedReadonlyWrap", true);
        doTest("readonlyWrapFixedInst", true);
        doTest("readonlyWrapArrayInst", true);
        doTest("readonlyMapped", true);
        doTest("readonlyRestTarget", true);
      });

      it("should be false for mutable tuples and non-tuple types including readonly arrays", () => {
        doTest("singleFixed", false);
        doTest("multiFixed", false);
        doTest("emptyTuple", false);
        doTest("optionalTrailing", false);
        doTest("trailingRest", false);
        doTest("readonlyArrayRest", false);
        doTest("spreadReadonlyVar", false);
        doTest("uninstantiatedWrap", false);
        doTest("wrapFixedInst", false);
        doTest("mutableMapped", false);
        doTest("trailingRestTarget", false);
        doTest("readonlySingleRest", false);
        doTest("readonlyStringArray", false);
        doTest("stringArray", false);
        doTest("stringType", false);
        doTest("objectType", false);
        doTest("anyType", false);
        doTest("unknownType", false);
        doTest("neverType", false);
      });
    });
  });

  describe(nameof<Type>("isCallable"), () => {
    const text = `
class MyClass {}
abstract class MyAbstractClass {}
class PrivateCtorClass { private constructor() {} }
class MergedCallable {}
interface MergedCallable { (): void; }
class SubOfFunction extends Function {}

interface Callable { (x: number): string; prop: number; }
interface SubCallable extends Callable { extra: boolean; }
interface DeepSubCallable extends SubCallable {}
interface GenericCallable<T> { (x: T): T; value: T; }
interface MyFunc extends Function { prop: number; }
interface SubFunc extends MyFunc {}

function regularFn(x: number): string { return ""; }
function overloadedFn(x: string): string;
function overloadedFn(x: number): number;
function overloadedFn(x: any): any { return x; }
async function asyncFn() { return 1; }
function* genFn() { yield 1; }
function mergedFn() {}
namespace mergedFn { export const a = 1; }
namespace plainNamespace { export const a = 1; }

class MethodHolder {
  method(x: number): void {}
  static staticMethod(): void {}
  arrowProp = () => 1;
  get fnGetter() { return () => 1; }
  numProp = 1;
}

const arrowFn = (x: number) => x + 1;
const fnExpr = function() {};
let fnType: () => void;
let genericFnType: <T>(x: T) => T;
let callableIface: Callable;
let subCallableIface: SubCallable;
let deepSubCallableIface: DeepSubCallable;
let genericCallableInst: GenericCallable<string>;
let mergedCallableInst: MergedCallable;
let mergedCallableCtor: typeof MergedCallable;
let callableIntersection: { a: 1 } & (() => void);
let callableAndNewable: { (): void; new (): MyClass };
let dateCtor: typeof Date;
let functionCtor: typeof Function;
let readonlyCallable: Readonly<Callable>;
let partialCallable: Partial<Callable>;

let unionOfArrowsSame: (() => void) | (() => number);
let unionOfArrowsDiff: ((x: string) => void) | ((x: number) => void);
let unionOfArrowsArity: (() => void) | ((x: number) => string);
let unionOfOverloadsMatch: { (x: string): void; (x: number): void } | { (x: string): number; (x: boolean): void };
let unionOfOverloadsIncompat: { (x: string): void; (x: number): void } | { (x: boolean): void; (x: symbol): void };
let unionOfGenericDiff: (<T>(x: T) => T) | (<T, U>(x: T, y: U) => T);
let unionArrayConcat: (string[] | number[])["concat"];
let unionWithUndefined: (() => void) | undefined;
let unionWithNull: (() => void) | null;
let unionWithString: (() => void) | string;
let unionCallableAndNewable: (() => void) | (new () => MyClass);

let classCtor: typeof MyClass;
let abstractClassCtor: typeof MyAbstractClass;
let privateClassCtor: typeof PrivateCtorClass;
let newableType: new () => MyClass;
let abstractNewableType: abstract new () => MyClass;
let unionNewables: (new () => MyClass) | (new (x: number) => MyClass);
let mapCtor: typeof Map;
let promiseCtor: typeof Promise;

let globalFn: Function;
let myFunc: MyFunc;
let subFunc: SubFunc;
let subOfFunctionInst: SubOfFunction;
let callableFunc: CallableFunction;
let newableFunc: NewableFunction;
let fnIntersection: Function & { a: 1 };
let fnAndCtorIntersection: Function & (new () => MyClass);
let fnAndArrowIntersection: Function & (() => void);
let readonlyFn: Readonly<Function>;
let partialFn: Partial<Function>;
let fnUnionWithArrow: Function | (() => void);
let fnUnionWithString: Function | string;
let fnUnionWithUndefined: Function | undefined;
let fnUnionWithNull: Function | null;
let fnUnionWithCtor: Function | (new () => MyClass);
let fnUnionWithMyFunc: Function | MyFunc;
let myFuncUnionWithArrow: MyFunc | (() => void);
let impossibleFnInter: Function & { length: "oops" };

let anyType: any;
let unknownType: unknown;
let neverType: never;
let objectType: object;
let emptyObjectType: {};
let plainObjectType: { a: number };
let stringType: string;
let numberType: number;
let booleanType: boolean;
let bigIntType: bigint;
let symbolType: symbol;
let nullType: null;
let undefinedType: undefined;
let voidType: void;
let classInstance: MyClass;
let arrayType: string[];
let tupleType: [() => void];
let impossibleInter: { a: 1 } & { a: 2 };
let mergedFnVal = mergedFn;
let plainNamespaceVal = plainNamespace;

function genericHost<
  TUnconstrained,
  TFn extends () => void,
  TCallable extends Callable,
  TGlobalFn extends Function,
  TMyFunc extends MyFunc,
  TUnionFn extends (() => void) | ((x: number) => void),
  TUnionMixed extends (() => void) | string,
  TArrayConcat extends (string[] | number[])["concat"],
  TNewable extends new () => MyClass,
  TNever extends never,
  TAny extends any,
  TNull extends null,
  TUndefined extends undefined,
  TCirc1 extends TCirc2,
  TCirc2 extends TCirc1,
>(
  pUnconstrained: TUnconstrained,
  pFn: TFn,
  pCallable: TCallable,
  pGlobalFn: TGlobalFn,
  pMyFunc: TMyFunc,
  pUnionFn: TUnionFn,
  pUnionMixed: TUnionMixed,
  pArrayConcat: TArrayConcat,
  pNewable: TNewable,
  pNever: TNever,
  pAny: TAny,
  pNull: TNull,
  pUndefined: TUndefined,
  pCirc: TCirc1,
  pInterFn: TUnconstrained & (() => void),
  pInterGlobalFn: TUnconstrained & Function,
  pFnAndNull: TFn & null,
  pCondFn: TUnconstrained extends string ? () => void : () => number,
  pCondGlobalFn: TUnconstrained extends string ? Function : () => void,
  pCondMixed: TUnconstrained extends string ? Function : string,
) {}
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    for (const fn of sourceFile.getFunctions()) {
      if (fn.getName() !== "genericHost")
        typesByName[fn.getNameOrThrow()] = fn.getType();
    }
    const methodHolder = sourceFile.getClassOrThrow("MethodHolder");
    typesByName["method"] = methodHolder.getMethodOrThrow("method").getType();
    typesByName["staticMethod"] = methodHolder.getStaticMethodOrThrow("staticMethod").getType();
    typesByName["arrowProp"] = methodHolder.getPropertyOrThrow("arrowProp").getType();
    typesByName["fnGetter"] = methodHolder.getGetAccessorOrThrow("fnGetter").getType();
    typesByName["numProp"] = methodHolder.getPropertyOrThrow("numProp").getType();
    for (const param of sourceFile.getFunctionOrThrow("genericHost").getParameters())
      typesByName[param.getName()] = param.getType();

    function doTest(typeName: string, expected: boolean) {
      expect(typesByName[typeName].isCallable(), typeName).to.equal(expected);
    }

    it("should return true for functions, methods, and callable members", () => {
      doTest("arrowFn", true);
      doTest("fnExpr", true);
      doTest("fnType", true);
      doTest("genericFnType", true);
      doTest("regularFn", true);
      doTest("overloadedFn", true);
      doTest("asyncFn", true);
      doTest("genFn", true);
      doTest("mergedFnVal", true);
      doTest("method", true);
      doTest("staticMethod", true);
      doTest("arrowProp", true);
      doTest("fnGetter", true);
    });

    it("should return true for callable objects, inherited call signatures, and intersections", () => {
      doTest("callableIface", true);
      doTest("subCallableIface", true);
      doTest("deepSubCallableIface", true);
      doTest("genericCallableInst", true);
      doTest("mergedCallableInst", true);
      doTest("callableIntersection", true);
      doTest("callableAndNewable", true);
      doTest("dateCtor", true);
      doTest("functionCtor", true);
      doTest("readonlyCallable", false);
      doTest("partialCallable", false);
    });

    it("should handle union types according to callability", () => {
      doTest("unionOfArrowsSame", true);
      doTest("unionOfArrowsDiff", true);
      doTest("unionOfArrowsArity", true);
      doTest("unionOfOverloadsMatch", true);
      doTest("unionArrayConcat", true);
      doTest("unionOfOverloadsIncompat", false);
      doTest("unionOfGenericDiff", false);
      doTest("unionWithUndefined", false);
      doTest("unionWithNull", false);
      doTest("unionWithString", false);
      doTest("unionCallableAndNewable", false);
    });

    it("should return false for construct-only types", () => {
      doTest("classCtor", false);
      doTest("abstractClassCtor", false);
      doTest("privateClassCtor", false);
      doTest("mergedCallableCtor", false);
      doTest("newableType", false);
      doTest("abstractNewableType", false);
      doTest("unionNewables", false);
      doTest("mapCtor", false);
      doTest("promiseCtor", false);
    });

    it("should handle global Function and its subtypes", () => {
      doTest("globalFn", true);
      doTest("myFunc", true);
      doTest("subFunc", true);
      doTest("subOfFunctionInst", true);
      doTest("callableFunc", true);
      doTest("newableFunc", true);
      doTest("fnIntersection", true);
      doTest("fnAndArrowIntersection", true);
      doTest("readonlyFn", true);
      doTest("fnUnionWithArrow", true);
      doTest("fnAndCtorIntersection", false);
      doTest("partialFn", false);
      doTest("fnUnionWithString", false);
      doTest("fnUnionWithUndefined", false);
      doTest("fnUnionWithNull", false);
      doTest("fnUnionWithCtor", false);
      doTest("fnUnionWithMyFunc", false);
      doTest("myFuncUnionWithArrow", false);
      doTest("impossibleFnInter", false);
    });

    it("should handle type parameters, generic intersections, and conditional types", () => {
      doTest("pUnconstrained", false);
      doTest("pFn", true);
      doTest("pCallable", true);
      doTest("pGlobalFn", true);
      doTest("pMyFunc", true);
      doTest("pUnionFn", true);
      doTest("pUnionMixed", false);
      doTest("pArrayConcat", true);
      doTest("pNewable", false);
      doTest("pNever", false);
      doTest("pAny", false);
      doTest("pNull", false);
      doTest("pUndefined", false);
      doTest("pCirc", false);
      doTest("pInterFn", true);
      doTest("pInterGlobalFn", true);
      doTest("pFnAndNull", false);
      doTest("pCondFn", true);
      doTest("pCondGlobalFn", true);
      doTest("pCondMixed", false);
    });

    it("should return false for non-callable primitives, objects, top, and bottom types", () => {
      doTest("anyType", false);
      doTest("unknownType", false);
      doTest("neverType", false);
      doTest("objectType", false);
      doTest("emptyObjectType", false);
      doTest("plainObjectType", false);
      doTest("stringType", false);
      doTest("numberType", false);
      doTest("booleanType", false);
      doTest("bigIntType", false);
      doTest("symbolType", false);
      doTest("nullType", false);
      doTest("undefinedType", false);
      doTest("voidType", false);
      doTest("classInstance", false);
      doTest("arrayType", false);
      doTest("tupleType", false);
      doTest("numProp", false);
      doTest("plainNamespaceVal", false);
      doTest("impossibleInter", false);
    });

    it("should return false for error types and module-shadowed Function interfaces", () => {
      const { sourceFile: modFile } = getInfoFromTextWithTypeChecking(`
export interface Function { foo: string; }
let localFn: Function;
let unresolved: DoesNotExist;
`);
      expect(modFile.getVariableDeclarationOrThrow("localFn").getType().isCallable()).to.be.false;
      expect(modFile.getVariableDeclarationOrThrow("unresolved").getType().isCallable()).to.be.false;
    });

    it("should handle strictNullChecks: false without treating null or undefined as callable", () => {
      const { sourceFile: nonStrictFile } = getInfoFromText(
        `
let nullType: null;
let undefinedType: undefined;
let voidType: void;
let globalFn: Function;
let fnType: () => void;
let fnWithUndefined: Function | undefined;
let arrowWithUndefined: (() => void) | undefined;
function f<TNull extends null, TUndef extends undefined>(pNull: TNull, pUndef: TUndef) {}
`,
        {
          host: new InMemoryFileSystemHost(),
          includeLibDts: true,
          compilerOptions: { strictNullChecks: false },
        },
      );
      expect(nonStrictFile.getVariableDeclarationOrThrow("nullType").getType().isCallable()).to.be.false;
      expect(nonStrictFile.getVariableDeclarationOrThrow("undefinedType").getType().isCallable()).to.be.false;
      expect(nonStrictFile.getVariableDeclarationOrThrow("voidType").getType().isCallable()).to.be.false;
      expect(nonStrictFile.getVariableDeclarationOrThrow("globalFn").getType().isCallable()).to.be.true;
      expect(nonStrictFile.getVariableDeclarationOrThrow("fnType").getType().isCallable()).to.be.true;
      expect(nonStrictFile.getVariableDeclarationOrThrow("fnWithUndefined").getType().isCallable()).to.be.true;
      expect(nonStrictFile.getVariableDeclarationOrThrow("arrowWithUndefined").getType().isCallable()).to.be.true;
      const params = nonStrictFile.getFunctionOrThrow("f").getParameters();
      expect(params[0].getType().isCallable()).to.be.false;
      expect(params[1].getType().isCallable()).to.be.false;
    });

    it("should work when lib files are not loaded or global Function is non-standard", () => {
      const { sourceFile: noLibFile } = getInfoFromText(
        `
interface Callable { (): void; }
let arrow: () => void;
let callable: Callable;
let num: number;
let obj: {};
let fn: Function;
`,
        { includeLibDts: false, compilerOptions: { strictNullChecks: true } },
      );
      expect(noLibFile.getVariableDeclarationOrThrow("arrow").getType().isCallable()).to.be.true;
      expect(noLibFile.getVariableDeclarationOrThrow("callable").getType().isCallable()).to.be.true;
      expect(noLibFile.getVariableDeclarationOrThrow("num").getType().isCallable()).to.be.false;
      expect(noLibFile.getVariableDeclarationOrThrow("obj").getType().isCallable()).to.be.false;
      expect(noLibFile.getVariableDeclarationOrThrow("fn").getType().isCallable()).to.be.false;

      const { sourceFile: bogusFnFile } = getInfoFromText(
        `
type Function = string;
let str: string;
let arrow: () => void;
`,
        { includeLibDts: false, compilerOptions: { noLib: true, strictNullChecks: true } },
      );
      expect(bogusFnFile.getVariableDeclarationOrThrow("str").getType().isCallable()).to.be.false;
      expect(bogusFnFile.getVariableDeclarationOrThrow("arrow").getType().isCallable()).to.be.true;

      const { sourceFile: genericFnFile } = getInfoFromText(
        `
interface Function<T> { x: T; }
let obj: { x: number };
let arrow: () => void;
`,
        { includeLibDts: false, compilerOptions: { noLib: true, strictNullChecks: true } },
      );
      expect(genericFnFile.getVariableDeclarationOrThrow("obj").getType().isCallable()).to.be.false;
      expect(genericFnFile.getVariableDeclarationOrThrow("arrow").getType().isCallable()).to.be.true;
    });
  });

  describe(nameof<Type>("getIndexTypeOfType"), () => {
    const text = `
interface EmptyInterface {}
interface PlainInterface { a: string; b: number; }
interface StringOnlyInterface { [k: string]: object; }
interface ReadonlyStringInterface { readonly [k: string]: Date; }
interface NumberOnlyInterface { [k: number]: boolean; }
interface ReadonlyNumberInterface { readonly [k: number]: RegExp; }
interface BothIndexedInterface { readonly [k: string]: object; [k: number]: Date; }
type MultiIndexed = { [k: string]: object; [k: number]: Date; [k: symbol]: boolean; [k: \`data-\${string}\`]: number; };
type OtherIndexOnly = { [k: symbol]: boolean; [k: \`data-\${string}\`]: number; };
class IndexedClass { [k: string]: object; [k: number]: Date; }
class DerivedIndexedClass extends IndexedClass { a = 1; }
class StaticIndexedClass { static [k: string]: number; }
interface BaseIndexed { [k: string]: unknown; [k: number]: object; }
interface ChildOverrideIndexed extends BaseIndexed { [k: string]: object; [k: number]: Date; }
interface MergedIndexed { a: string; }
interface MergedIndexed { [k: string]: string; }
type UnionBothString = { [k: string]: string; } | { [k: string]: number; };
type UnionPartialString = { [k: string]: string; } | { a: number; };
type UnionUndefined = { [k: string]: string; } | undefined;
type IntersectionBoth = { [k: string]: { a: string; }; } & { [k: string]: { b: number; }; };
type IntersectionOne = { [k: string]: Date; } & { a: number; };
type RecordString = Record<string, number>;
type PartialStringIndexed = Partial<{ [k: string]: Date; }>;
interface GenericDict<T> { [k: string]: T; }
function withConstrained<T extends { [k: string]: Date; }, U>(constrainedParam: T, genericDictParam: GenericDict<U>) {}

let emptyInterface: EmptyInterface;
let emptyObject: {};
let plainInterface: PlainInterface;
let stringOnly: StringOnlyInterface;
let readonlyStringOnly: ReadonlyStringInterface;
let numberOnly: NumberOnlyInterface;
let readonlyNumberOnly: ReadonlyNumberInterface;
let bothIndexed: BothIndexedInterface;
let multiIndexed: MultiIndexed;
let otherIndexOnly: OtherIndexOnly;
let classInstance: IndexedClass;
let derivedClassInstance: DerivedIndexedClass;
let staticClassInstance: StaticIndexedClass;
let staticClassCtor: typeof StaticIndexedClass;
let childOverride: ChildOverrideIndexed;
let mergedIndexed: MergedIndexed;
let unionBothString: UnionBothString;
let unionPartialString: UnionPartialString;
let unionUndefined: UnionUndefined;
let intersectionBoth: IntersectionBoth;
let intersectionOne: IntersectionOne;
let recordString: RecordString;
let partialStringIndexed: PartialStringIndexed;
let instantiatedGenericDict: GenericDict<Date>;
let stringArray: string[];
let readonlyNumberArray: readonly number[];
let tupleType: [string, number];
let stringType: string;
let numberType: number;
let booleanType: boolean;
let bigIntType: bigint;
let symbolType: symbol;
let nullType: null;
let undefinedType: undefined;
let voidType: void;
let unknownType: unknown;
let neverType: never;
let anyType: any;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    for (const param of sourceFile.getFunctionOrThrow("withConstrained").getParameters())
      typesByName[param.getName()] = param.getType();

    it("should return the string index type and undefined for number index when only a string index signature exists", () => {
      expect(typesByName["stringOnly"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["stringOnly"].getIndexTypeOfType(IndexKind.Number)).to.be.undefined;
      expect(typesByName["readonlyStringOnly"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("Date");
      expect(typesByName["readonlyStringOnly"].getIndexTypeOfType(IndexKind.Number)).to.be.undefined;
      expect(typesByName["recordString"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("number");
      expect(typesByName["recordString"].getIndexTypeOfType(IndexKind.Number)).to.be.undefined;
      expect(typesByName["partialStringIndexed"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("Date | undefined");
      expect(typesByName["mergedIndexed"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("string");
    });

    it("should return the number index type and undefined for string index when only a number index signature exists", () => {
      expect(typesByName["numberOnly"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("boolean");
      expect(typesByName["numberOnly"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["readonlyNumberOnly"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("RegExp");
      expect(typesByName["readonlyNumberOnly"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["stringArray"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("string");
      expect(typesByName["stringArray"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["readonlyNumberArray"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("number");
      expect(typesByName["readonlyNumberArray"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["tupleType"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("string | number");
      expect(typesByName["tupleType"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["stringType"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("string");
      expect(typesByName["stringType"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
    });

    it("should return both string and number index types when a type defines both", () => {
      expect(typesByName["bothIndexed"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["bothIndexed"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("Date");
      expect(typesByName["multiIndexed"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["multiIndexed"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("Date");
    });

    it("should return index types for classes, derived classes, static index signatures, and inherited overrides", () => {
      expect(typesByName["classInstance"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["classInstance"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("Date");
      expect(typesByName["derivedClassInstance"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["derivedClassInstance"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("Date");
      expect(typesByName["staticClassInstance"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["staticClassCtor"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("number");
      expect(typesByName["childOverride"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("object");
      expect(typesByName["childOverride"].getIndexTypeOfType(IndexKind.Number)!.getText()).to.equal("Date");
    });

    it("should return index types for unions, intersections, generics, and constrained type parameters", () => {
      expect(typesByName["unionBothString"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("string | number");
      expect(typesByName["unionPartialString"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["unionUndefined"].getIndexTypeOfType(IndexKind.String)).to.be.undefined;
      expect(typesByName["intersectionBoth"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("{ a: string; } & { b: number; }");
      expect(typesByName["intersectionOne"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("Date");
      expect(typesByName["instantiatedGenericDict"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("Date");
      expect(typesByName["constrainedParam"].getIndexTypeOfType(IndexKind.String)!.getText()).to.equal("Date");
      const uninstantiatedValueType = typesByName["genericDictParam"].getIndexTypeOfType(IndexKind.String)!;
      expect(uninstantiatedValueType.isTypeParameter()).to.be.true;
      expect(uninstantiatedValueType.getText()).to.equal("U");
    });

    it("should return undefined when neither string nor number index signature exists", () => {
      for (
        const name of [
          "emptyInterface",
          "emptyObject",
          "plainInterface",
          "otherIndexOnly",
          "numberType",
          "booleanType",
          "bigIntType",
          "symbolType",
          "nullType",
          "undefinedType",
          "voidType",
          "unknownType",
          "neverType",
          "anyType",
        ]
      ) {
        expect(typesByName[name].getIndexTypeOfType(IndexKind.String), `${name} string`).to.be.undefined;
        expect(typesByName[name].getIndexTypeOfType(IndexKind.Number), `${name} number`).to.be.undefined;
      }
    });

    it("should return the same cached Type wrappers as getStringIndexType, getNumberIndexType, and getIndexInfo", () => {
      const both = typesByName["bothIndexed"];
      const stringType = both.getIndexTypeOfType(IndexKind.String)!;
      const numberType = both.getIndexTypeOfType(IndexKind.Number)!;

      expect(stringType).to.equal(both.getStringIndexType());
      expect(numberType).to.equal(both.getNumberIndexType());
      expect(stringType).to.equal(both.getIndexInfo(IndexKind.String)!.getType());
      expect(numberType).to.equal(both.getIndexInfo(IndexKind.Number)!.getType());
      expect(both.getIndexTypeOfType(ts.IndexKind.String)).to.equal(stringType);
      expect(both.getIndexTypeOfType(ts.IndexKind.Number)).to.equal(numberType);
    });
  });

  describe(nameof<Type>("getIndexTypeOfTypeOrThrow"), () => {
    it("should return the index type when it exists", () => {
      const { firstType } = getTypeFromText("let t: { readonly [k: string]: object; [k: number]: Date; };");
      expect(firstType.getIndexTypeOfTypeOrThrow(IndexKind.String).getText()).to.equal("object");
      expect(firstType.getIndexTypeOfTypeOrThrow(IndexKind.Number).getText()).to.equal("Date");
    });

    it("should throw when no matching index type exists", () => {
      const { firstType } = getTypeFromText("let t: {};");
      expect(() => firstType.getIndexTypeOfTypeOrThrow(IndexKind.String))
        .to.throw(errors.InvalidOperationError, "Expected to find a string index type.");
      expect(() => firstType.getIndexTypeOfTypeOrThrow(IndexKind.Number))
        .to.throw(errors.InvalidOperationError, "Expected to find a number index type.");
      expect(() => firstType.getIndexTypeOfTypeOrThrow(IndexKind.String, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstType.getIndexTypeOfTypeOrThrow(IndexKind.Number, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe("template literal type helpers", () => {
    const text = `
type Simple = \`prefix-\${string}-suffix\`;
type Multi = \`a-\${string}-b-\${number}-c-\${bigint}-d\`;
type OnlyType = \`\${number}\`;
type Prefixed<T extends string> = \`pre-\${T}\`;
type Upper<T extends string> = \`id_\${Uppercase<T>}\`;
type UnionExpanded = \`\${number}:\${boolean}\`;
type StaticTpl = \`static\`;
type PureString = \`\${string}\`;

let simple: Simple;
let multi: Multi;
let onlyType: OnlyType;
let unionExpanded: UnionExpanded;
let staticTpl: StaticTpl;
let pureString: PureString;
let stringType: string;
let numberType: number;
let stringLiteral: "hello";
let objectType: { a: string };
let anyType: any;
let unknownType: unknown;
let neverType: never;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    typesByName["prefixed"] = sourceFile.getTypeAliasOrThrow("Prefixed").getType();
    typesByName["upper"] = sourceFile.getTypeAliasOrThrow("Upper").getType();

    describe(nameof<Type>("getTemplateLiteralTexts"), () => {
      it("should get the literal text segments for template literal types", () => {
        expect(typesByName["simple"].isTemplateLiteral()).to.be.true;
        expect(typesByName["simple"].getTemplateLiteralTexts()).to.deep.equal(["prefix-", "-suffix"]);
        expect(typesByName["multi"].getTemplateLiteralTexts()).to.deep.equal(["a-", "-b-", "-c-", "-d"]);
        expect(typesByName["onlyType"].getTemplateLiteralTexts()).to.deep.equal(["", ""]);
        expect(typesByName["prefixed"].getTemplateLiteralTexts()).to.deep.equal(["pre-", ""]);
        expect(typesByName["upper"].getTemplateLiteralTexts()).to.deep.equal(["id_", ""]);
      });

      it("should return an empty array for non-template-literal types including collapsed or union-expanded ones", () => {
        for (
          const name of [
            "unionExpanded",
            "staticTpl",
            "pureString",
            "stringType",
            "numberType",
            "stringLiteral",
            "objectType",
            "anyType",
            "unknownType",
            "neverType",
          ]
        ) {
          expect(typesByName[name].isTemplateLiteral(), name).to.be.false;
          expect(typesByName[name].getTemplateLiteralTexts(), name).to.deep.equal([]);
        }

        const unionParts = typesByName["unionExpanded"].getUnionTypes();
        expect(unionParts.map(t => t.getTemplateLiteralTexts())).to.deep.equal([
          ["", ":false"],
          ["", ":true"],
        ]);
      });

      it("should return a fresh copy so mutating the returned array does not affect subsequent calls", () => {
        const texts = typesByName["simple"].getTemplateLiteralTexts();
        texts.push("mutated");
        expect(typesByName["simple"].getTemplateLiteralTexts()).to.deep.equal(["prefix-", "-suffix"]);
      });
    });

    describe(nameof<Type>("getTemplateLiteralTypes"), () => {
      it("should get the interpolated types for template literal types", () => {
        expect(typesByName["simple"].getTemplateLiteralTypes().map(t => t.getText())).to.deep.equal(["string"]);
        expect(typesByName["multi"].getTemplateLiteralTypes().map(t => t.getText())).to.deep.equal(["string", "number", "bigint"]);
        expect(typesByName["onlyType"].getTemplateLiteralTypes().map(t => t.getText())).to.deep.equal(["number"]);

        const prefixedTypes = typesByName["prefixed"].getTemplateLiteralTypes();
        expect(prefixedTypes.map(t => t.getText())).to.deep.equal(["T"]);
        expect(prefixedTypes[0].isTypeParameter()).to.be.true;

        expect(typesByName["upper"].getTemplateLiteralTypes().map(t => t.getText())).to.deep.equal(["Uppercase<T>"]);
      });

      it("should return an empty array for non-template-literal types including collapsed or union-expanded ones", () => {
        for (
          const name of [
            "unionExpanded",
            "staticTpl",
            "pureString",
            "stringType",
            "numberType",
            "stringLiteral",
            "objectType",
            "anyType",
            "unknownType",
            "neverType",
          ]
        ) {
          expect(typesByName[name].getTemplateLiteralTypes(), name).to.deep.equal([]);
        }

        const unionParts = typesByName["unionExpanded"].getUnionTypes();
        expect(unionParts.map(t => t.getTemplateLiteralTypes().map(inner => inner.getText()))).to.deep.equal([
          ["number"],
          ["number"],
        ]);
      });

      it("should return cached Type wrapper instances", () => {
        const first = typesByName["multi"].getTemplateLiteralTypes();
        const second = typesByName["multi"].getTemplateLiteralTypes();
        expect(first[0]).to.equal(second[0]);
        expect(first[1]).to.equal(second[1]);
        expect(first[2]).to.equal(second[2]);
        expect(first[0]).to.equal(typesByName["stringType"]);
        expect(first[1]).to.equal(typesByName["numberType"]);
      });
    });
  });

  describe("symbol and non-primitive type predicates", () => {
    const text = `
interface MyInterface { a: string; }
class MyClass { static readonly key = Symbol(); }
let symType: symbol;
const uniqueSym = Symbol();
declare const declaredUniqueSym: unique symbol;
let symUnion: symbol | string;
let uniqueSymUnion: typeof uniqueSym | typeof declaredUniqueSym;
let symIntersection: symbol & { __brand: true };
let nonPrimitiveType: object;
let nonPrimitiveUnion: object | null;
let emptyObjectType: {};
let plainObjectType: { prop: string };
let interfaceType: MyInterface;
let classType: MyClass;
let arrayType: string[];
let tupleType: [string];
let fnType: () => void;
let stringType: string;
let numberType: number;
let booleanType: boolean;
let bigIntType: bigint;
let nullType: null;
let undefinedType: undefined;
let voidType: void;
let anyType: any;
let unknownType: unknown;
let neverType: never;
`;
    const { project, sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    typesByName["staticUniqueSym"] = sourceFile.getClassOrThrow("MyClass").getStaticPropertyOrThrow("key").getType();

    describe(nameof<Type>("isESSymbol"), () => {
      it("should return true only for the general symbol type", () => {
        expect(typesByName["symType"].isESSymbol()).to.be.true;
        expect(project.getTypeChecker().getESSymbolType().isESSymbol()).to.be.true;
      });

      it("should return false for unique symbols, unions, intersections, and non-symbol types", () => {
        for (
          const name of [
            "uniqueSym",
            "declaredUniqueSym",
            "staticUniqueSym",
            "symUnion",
            "uniqueSymUnion",
            "symIntersection",
            "nonPrimitiveType",
            "emptyObjectType",
            "stringType",
            "numberType",
            "booleanType",
            "bigIntType",
            "nullType",
            "undefinedType",
            "voidType",
            "anyType",
            "unknownType",
            "neverType",
          ]
        ) {
          expect(typesByName[name].isESSymbol(), name).to.be.false;
        }
      });
    });

    describe(nameof<Type>("isUniqueESSymbol"), () => {
      it("should return true and narrow the compilerType for unique symbol types", () => {
        for (const name of ["uniqueSym", "declaredUniqueSym", "staticUniqueSym"]) {
          const type = typesByName[name];
          expect(type.isUniqueESSymbol(), name).to.be.true;
          if (type.isUniqueESSymbol()) {
            assert<IsExact<typeof type, Type<ts.UniqueESSymbolType>>>(true);
            expect(type.compilerType.escapedName).to.be.a("string");
          }
        }
      });

      it("should return false for general symbol, unions, and non-symbol types", () => {
        for (
          const name of [
            "symType",
            "symUnion",
            "uniqueSymUnion",
            "symIntersection",
            "nonPrimitiveType",
            "stringType",
            "numberType",
            "nullType",
            "undefinedType",
            "anyType",
            "unknownType",
            "neverType",
          ]
        ) {
          expect(typesByName[name].isUniqueESSymbol(), name).to.be.false;
        }

        expect(typesByName["uniqueSymUnion"].getUnionTypes().every(t => t.isUniqueESSymbol())).to.be.true;
      });
    });

    describe(nameof<Type>("isNonPrimitive"), () => {
      it("should return true only for the intrinsic object type", () => {
        expect(typesByName["nonPrimitiveType"].isNonPrimitive()).to.be.true;
        expect(typesByName["nonPrimitiveType"].isObject()).to.be.false;
        expect(project.getTypeChecker().getNonPrimitiveType().isNonPrimitive()).to.be.true;
      });

      it("should return false for structured object types, primitives, and special types", () => {
        for (
          const name of [
            "nonPrimitiveUnion",
            "emptyObjectType",
            "plainObjectType",
            "interfaceType",
            "classType",
            "arrayType",
            "tupleType",
            "fnType",
            "symType",
            "uniqueSym",
            "stringType",
            "numberType",
            "booleanType",
            "bigIntType",
            "nullType",
            "undefinedType",
            "voidType",
            "anyType",
            "unknownType",
            "neverType",
          ]
        ) {
          expect(typesByName[name].isNonPrimitive(), name).to.be.false;
        }
      });
    });
  });

  describe(nameof<Type>("isArrayLike"), () => {
    const text = `
interface SubArray<T> extends Array<T> { extra: number; }
interface SubReadonlyArray<T> extends ReadonlyArray<T> { extra: number; }
interface PlainArrayLike { readonly length: number; readonly [n: number]: string; }

let arr: string[];
let genArr: Array<string>;
let roArr: readonly string[];
let genRoArr: ReadonlyArray<string>;
let tup: [string, number];
let roTup: readonly [string, number];
let emptyTup: [];
let subArr: SubArray<string>;
let subRoArr: SubReadonlyArray<string>;
let unionArr: string[] | number[];
let anyType: any;
let neverType: never;
let plainArrayLike: PlainArrayLike;
let arrOrUndefined: string[] | undefined;
let arrOrNull: string[] | null;
let nullType: null;
let undefinedType: undefined;
let stringType: string;
let numberType: number;
let emptyObj: {};
let unknownType: unknown;
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();

    it("should return true for arrays, tuples, array subtypes, unions of arrays, any, and never", () => {
      for (const name of ["arr", "genArr", "roArr", "genRoArr", "tup", "roTup", "emptyTup", "subArr", "subRoArr", "unionArr", "anyType", "neverType"])
        expect(typesByName[name].isArrayLike(), name).to.be.true;
    });

    it("should return false for types not assignable to ReadonlyArray<any> or nullable types", () => {
      for (const name of ["plainArrayLike", "arrOrUndefined", "arrOrNull", "nullType", "undefinedType", "stringType", "numberType", "emptyObj", "unknownType"])
        expect(typesByName[name].isArrayLike(), name).to.be.false;
    });
  });

  describe(nameof<Type>("getBaseConstraint"), () => {
    const text = `
function f<
  T1 extends string,
  T2 extends T1,
  T3,
  TCirc1 extends TCirc2,
  TCirc2 extends TCirc1,
  TObj extends { a: number },
  K extends keyof TObj,
>(
  pDirect: T1,
  pChained: T2,
  pUnconstrained: T3,
  pCircular: TCirc1,
  pKeyofParam: K,
  pKeyof: keyof TObj,
  pTemplate: \`prefix-\${T1}\`,
  pConditional: T3 extends string ? number : boolean,
  pConcrete: string,
) {}
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const param of sourceFile.getFunctionOrThrow("f").getParameters())
      typesByName[param.getName()] = param.getType();

    it("should return the resolved base constraint including transitive type parameter chains", () => {
      expect(typesByName["pDirect"].getBaseConstraint()!.getText()).to.equal("string");
      expect(typesByName["pChained"].getConstraint()!.getText()).to.equal("T1");
      expect(typesByName["pChained"].getBaseConstraint()!.getText()).to.equal("string");
      expect(typesByName["pKeyofParam"].getBaseConstraint()!.getText()).to.equal("string | number | symbol");
      expect(typesByName["pKeyof"].getBaseConstraint()!.getText()).to.equal("string | number | symbol");
      expect(typesByName["pTemplate"].getBaseConstraint()!.getText()).to.equal("`prefix-${string}`");
      expect(typesByName["pConditional"].getBaseConstraint()!.getText()).to.equal("number | boolean");
    });

    it("should return undefined for unconstrained, circular, and non-constrained types", () => {
      expect(typesByName["pUnconstrained"].getBaseConstraint()).to.be.undefined;
      expect(typesByName["pCircular"].getBaseConstraint()).to.be.undefined;
      expect(typesByName["pConcrete"].getBaseConstraint()).to.be.undefined;
    });
  });

  describe(nameof<Type>("getBaseConstraintOrThrow"), () => {
    it("should return the base constraint when it exists", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking("function f<T extends U, U extends number>(x: T) {}");
      const paramType = sourceFile.getFunctionOrThrow("f").getParameters()[0].getType();
      expect(paramType.getBaseConstraintOrThrow().getText()).to.equal("number");
    });

    it("should throw when no base constraint exists", () => {
      const { sourceFile } = getInfoFromTextWithTypeChecking("function f<T>(x: T) {}");
      const paramType = sourceFile.getFunctionOrThrow("f").getParameters()[0].getType();
      expect(() => paramType.getBaseConstraintOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find a base constraint.");
      expect(() => paramType.getBaseConstraintOrThrow("Custom message.")).to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => paramType.getBaseConstraintOrThrow(() => "Custom lazy message.")).to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<Type>("getDiscriminantProperties"), () => {
    const text = `
enum Kind { A, B }
enum SingleEnum { A = 1 }
declare function getNum(): number;
enum ComputedEnum { A = getNum(), B = getNum() }
enum ComputedEnum2 { C = getNum(), D = getNum() }
const sym1 = Symbol("sym1");
const sym2 = Symbol("sym2");
const tagKey = Symbol("tagKey");
declare const cond: boolean;

type StringDisc = { kind: "a"; x: number } | { kind: "b"; y: string };
type NumberDisc = { kind: 1; x: number } | { kind: 2; y: string };
type BooleanDisc = { ok: true; data: number } | { ok: false; err: string };
type BigIntDisc = { kind: 1n; x: number } | { kind: 2n; y: string };
type EnumDisc = { kind: Kind.A; x: number } | { kind: Kind.B; y: string };
type SingleEnumDisc = { kind: SingleEnum; x: number } | { kind: "other"; y: string };
type ComputedEnumDisc = { kind: ComputedEnum; x: number } | { kind: ComputedEnum2; y: string };
type UniqueSymbolDisc = { kind: typeof sym1; x: number } | { kind: typeof sym2; y: string };
type NullDisc = { data: null; err: string } | { data: number; err: null };
type UndefinedDisc = { data: undefined; err: string } | { data: number; err: undefined };
type VoidNonDisc = { data: void; err: string } | { data: number; err: void };

type MultiPropDisc = { a: "x"; b: 1; p: string } | { a: "x"; b: 2; q: number } | { a: "y"; b: 1; r: boolean };
type DisjointMultiPropDisc = { a: "x"; b: 1 } | { a: "y"; b: 2 };
type MixedDiscAndConstant = { kind: "a"; version: 1; x: number } | { kind: "b"; version: 1; y: string };

type UnionOfLiteralsDisc = { kind: "a" | "b"; x: number } | { kind: "c"; y: string };
type OverlappingLiteralsDisc = { kind: "a" | "b"; x: number } | { kind: "b" | "c"; y: string };
type SubsetLiteralsDisc = { kind: "a"; x: number } | { kind: "a" | "b"; y: string };
type MixedUnitAndBroadOne = { kind: "a" | number; x: number } | { kind: "b"; y: string };
type MixedUnitAndBroadBoth = { kind: "a" | number; x: number } | { kind: "b" | string; y: string };

type LitVsString = { kind: "a"; x: number } | { kind: string; y: string };
type LitVsNumber = { kind: "a"; x: number } | { kind: number; y: string };
type BoolVsString = { ok: boolean; x: number } | { ok: string; y: string };
type LitVsUnknown = { kind: "a"; x: number } | { kind: unknown; y: string };
type LitVsNever = { kind: "a"; x: number } | { kind: never; y: string };
type TemplateLiteralDisc = { id: \`user_\${string}\`; a: 1 } | { id: \`post_\${string}\`; b: 2 };
type TemplateLiteralNumDisc = { id: \`foo_\${number}\`; a: 1 } | { id: \`bar_\${number}\`; b: 2 };
type TemplateLiteralBareString = { id: \`\${string}\`; a: 1 } | { id: number; b: 2 };
type TemplateLiteralSame = { id: \`user_\${string}\`; a: 1 } | { id: \`user_\${string}\`; b: 2 };
type StringMappingDisc = { k: Uppercase<string>; a: 1 } | { k: Lowercase<string>; b: 2 };
type NoInferDisc = { kind: NoInfer<"a">; a: 1 } | { kind: "b"; b: 2 };

type IdenticalLiteral = { kind: "a"; x: number } | { kind: "a"; y: string };
type IdenticalLiteralUnion = { kind: "a" | "b"; x: number } | { kind: "b" | "a"; y: string };
type IdenticalBoolean = { ok: boolean; x: number } | { ok: boolean; y: string };
type BroadStringVsNumber = { kind: string; x: number } | { kind: number; y: string };
type BroadObjectVsString = { kind: object; x: number } | { kind: string; y: string };
type BroadAnyVsString = { kind: any; x: number } | { kind: string; y: string };
type BroadUnknownVsString = { kind: unknown; x: number } | { kind: string; y: string };
type BroadNeverVsString = { kind: never; x: number } | { kind: string; y: string };
type MethodsOnly = { kind(): "a" } | { kind(): "b" };
type FunctionPropsOnly = { kind: () => "a" } | { kind: () => "b" };
type LitVsMethod = { kind: "a" } | { kind(): void };
type AccessorsDisc = { get kind(): "a" } | { get kind(): "b" };
type BrandedNonLit = { id: string & { __brand: 1 }; x: 1 } | { id: string & { __brand: 2 }; y: 2 };
type BrandedLitIntersection = { id: "a" & { __brand: 1 }; x: 1 } | { id: "b" & { __brand: 2 }; y: 2 };

type BaseShared = { shared: "same" };
type IntersectionConstituents = ({ kind: "a"; x: 1 } & BaseShared) | ({ kind: "b"; y: 2 } & BaseShared);
interface BaseBroad { kind: string; }
type NarrowedIntersection = (BaseBroad & { kind: "a"; x: 1 }) | (BaseBroad & { kind: "b"; y: 2 });
type NeverReducedWithTwoOthers = ({ kind: "a" } & { kind: "b" }) | { kind: "c"; x: 1 } | { kind: "d"; y: 2 };
type NeverReducedWithOneOther = ({ kind: "a" } & { kind: "b" }) | { kind: "c"; x: 1 };

class ClassA { readonly kind = "a"; x = 1; }
class ClassB { readonly kind = "b"; y = "s"; }
type ClassUnion = ClassA | ClassB;
class FreshLitClass { readonly kind = "a"; x = 1; }
class RegularLitClass { readonly kind: "a" = "a"; y = 2; }
type FreshVsRegularSameLit = FreshLitClass | RegularLitClass;
class FreshUnionClass { readonly kind = cond ? "a" : "b"; x = 1; }
class RegularUnionClass { readonly kind: "a" | "b" = "a"; y = 2; }
type FreshVsRegularSameUnion = FreshUnionClass | RegularUnionClass;
class BaseLit { readonly kind = "base"; }
class SubSameA extends BaseLit { x = 1; }
class SubSameB extends BaseLit { y = 2; }
type InheritedSameLit = SubSameA | SubSameB;
class BaseStrClass { readonly kind: string = "base"; }
class SubDiffA extends BaseStrClass { readonly kind = "a"; }
class SubDiffB extends BaseStrClass { readonly kind = "b"; }
type InheritedDiffLit = SubDiffA | SubDiffB;
class PrivateA { private kind: "a" = "a"; }
class PrivateB { private kind: "b" = "b"; }
type PrivateConflict = PrivateA | PrivateB;

interface GenericBox<T> { kind: T; }
type GenericInstDiff = GenericBox<"a"> | GenericBox<"b">;
interface GenericBoxFixed<T> { kind: "fixed"; value: T; }
type GenericInstSame = GenericBoxFixed<number> | GenericBoxFixed<string>;

type OptionalDisc = { ok: true; data: number } | { ok?: false; error: string };
type OptionalUndefinedDisc = { ok: true; data: number } | { ok?: undefined; error: string };
type OptionalVsRequiredSameLit = { ok: "a"; x: 1 } | { ok?: "a"; y: 2 };
type IdenticalOptionalLit = { ok?: "a"; x: 1 } | { ok?: "a"; y: 2 };
type DisjointProperties = { a: "x" } | { b: "y" };
type PartialThreeWay = { kind: "a"; x: 1 } | { kind: "b"; y: 2 } | { other: 3 };
type NullableDiscUnion = StringDisc | undefined;
type NullDiscUnion = StringDisc | null;
type IndexSigOneExplicit = { kind: "a"; x: 1 } | { [k: string]: number };
type IndexSigTwoExplicit = { kind: "a"; x: 1 } | { kind: "b"; y: 2 } | { [k: string]: string };

type ReadonlyDisc = Readonly<StringDisc>;
type PartialDisc = Partial<StringDisc>;
type TupleElementDisc = ["a", number] | ["b", string];
type TupleLengthDisc = [string] | [string, number];

type RecursiveExpr = { kind: "lit"; val: number } | { kind: "add"; left: RecursiveExpr; right: RecursiveExpr };
type RecursiveNullableSelf = { kind: "a"; self: RecursiveNullableSelf } | { kind: "b"; self: null };

type SymbolKeyDisc = { [tagKey]: "a"; x: number } | { [tagKey]: "b"; y: string };
type WellKnownSymbolCallableDisc = { [Symbol.hasInstance]: "a" } | (() => void);
type QuotedKeyDisc = { "foo-bar": "a"; x: number } | { "foo-bar": "b"; y: string };
type UnderscoreKeyDisc = { __kind: "a"; x: number } | { __kind: "b"; y: string };
type OverrideObjectProto = { valueOf: "a"; x: 1 } | { valueOf: "b"; y: 2 };
type OverrideObjectProtoOne = { toString: "a"; x: 1 } | { y: 2 };

let vStringDisc: StringDisc;
let vNumberDisc: NumberDisc;
let vBooleanDisc: BooleanDisc;
let vBigIntDisc: BigIntDisc;
let vEnumDisc: EnumDisc;
let vSingleEnumDisc: SingleEnumDisc;
let vComputedEnumDisc: ComputedEnumDisc;
let vUniqueSymbolDisc: UniqueSymbolDisc;
let vNullDisc: NullDisc;
let vUndefinedDisc: UndefinedDisc;
let vVoidNonDisc: VoidNonDisc;
let vMultiPropDisc: MultiPropDisc;
let vDisjointMultiPropDisc: DisjointMultiPropDisc;
let vMixedDiscAndConstant: MixedDiscAndConstant;
let vUnionOfLiteralsDisc: UnionOfLiteralsDisc;
let vOverlappingLiteralsDisc: OverlappingLiteralsDisc;
let vSubsetLiteralsDisc: SubsetLiteralsDisc;
let vMixedUnitAndBroadOne: MixedUnitAndBroadOne;
let vMixedUnitAndBroadBoth: MixedUnitAndBroadBoth;
let vLitVsString: LitVsString;
let vLitVsNumber: LitVsNumber;
let vBoolVsString: BoolVsString;
let vLitVsUnknown: LitVsUnknown;
let vLitVsNever: LitVsNever;
let vTemplateLiteralDisc: TemplateLiteralDisc;
let vTemplateLiteralNumDisc: TemplateLiteralNumDisc;
let vTemplateLiteralBareString: TemplateLiteralBareString;
let vTemplateLiteralSame: TemplateLiteralSame;
let vStringMappingDisc: StringMappingDisc;
let vNoInferDisc: NoInferDisc;
let vIdenticalLiteral: IdenticalLiteral;
let vIdenticalLiteralUnion: IdenticalLiteralUnion;
let vIdenticalBoolean: IdenticalBoolean;
let vBroadStringVsNumber: BroadStringVsNumber;
let vBroadObjectVsString: BroadObjectVsString;
let vBroadAnyVsString: BroadAnyVsString;
let vBroadUnknownVsString: BroadUnknownVsString;
let vBroadNeverVsString: BroadNeverVsString;
let vMethodsOnly: MethodsOnly;
let vFunctionPropsOnly: FunctionPropsOnly;
let vLitVsMethod: LitVsMethod;
let vAccessorsDisc: AccessorsDisc;
let vBrandedNonLit: BrandedNonLit;
let vBrandedLitIntersection: BrandedLitIntersection;
let vIntersectionConstituents: IntersectionConstituents;
let vNarrowedIntersection: NarrowedIntersection;
let vNeverReducedWithTwoOthers: NeverReducedWithTwoOthers;
let vNeverReducedWithOneOther: NeverReducedWithOneOther;
let vClassUnion: ClassUnion;
let vFreshVsRegularSameLit: FreshVsRegularSameLit;
let vFreshVsRegularSameUnion: FreshVsRegularSameUnion;
let vInheritedSameLit: InheritedSameLit;
let vInheritedDiffLit: InheritedDiffLit;
let vPrivateConflict: PrivateConflict;
let vGenericInstDiff: GenericInstDiff;
let vGenericInstSame: GenericInstSame;
let vOptionalDisc: OptionalDisc;
let vOptionalUndefinedDisc: OptionalUndefinedDisc;
let vOptionalVsRequiredSameLit: OptionalVsRequiredSameLit;
let vIdenticalOptionalLit: IdenticalOptionalLit;
let vDisjointProperties: DisjointProperties;
let vPartialThreeWay: PartialThreeWay;
let vNullableDiscUnion: NullableDiscUnion;
let vNullDiscUnion: NullDiscUnion;
let vIndexSigOneExplicit: IndexSigOneExplicit;
let vIndexSigTwoExplicit: IndexSigTwoExplicit;
let vReadonlyDisc: ReadonlyDisc;
let vPartialDisc: PartialDisc;
let vTupleElementDisc: TupleElementDisc;
let vTupleLengthDisc: TupleLengthDisc;
let vRecursiveExpr: RecursiveExpr;
let vRecursiveNullableSelf: RecursiveNullableSelf;
let vSymbolKeyDisc: SymbolKeyDisc;
let vWellKnownSymbolCallableDisc: WellKnownSymbolCallableDisc;
let vQuotedKeyDisc: QuotedKeyDisc;
let vUnderscoreKeyDisc: UnderscoreKeyDisc;
let vOverrideObjectProto: OverrideObjectProto;
let vOverrideObjectProtoOne: OverrideObjectProtoOne;
const vObjectLiteralDisjoint = cond ? { a: "x" as const } : { b: "y" as const };
const vObjectLiteralSameKind = cond ? { kind: "a" as const, x: 1 } : { kind: "a" as const, y: 2 };

let vString: string;
let vNumber: number;
let vBoolean: boolean;
let vAny: any;
let vUnknown: unknown;
let vNever: never;
let vNull: null;
let vUndefined: undefined;
let vSingleObject: { kind: "a"; x: number };
let vIntersectionOnly: { kind: "a" } & { x: number };
let vPrimitiveUnion: string | number;
let vLiteralPrimitiveUnion: "a" | "b";
let vNumberLiteralUnion: 1 | 2;
let vEnumUnion: Kind;

function genericCases<
  T,
  U extends "a" | "b",
  S extends string,
  V extends { kind: "a" },
  W extends StringDisc,
  Arr extends unknown[],
  Obj extends { a: "x" },
>(
  gPayload: { kind: "a"; v: T } | { kind: "b"; v: number },
  gGenericDisc: { kind: "a"; v: 1 } | { kind: T; v: 2 },
  gConstrainedDisc: { kind: U; v: 1 } | { kind: "c"; v: 2 },
  gLitOrTypeParam: { kind: "a" | T; a: 1 } | { kind: "b"; b: 2 },
  gUppercaseGeneric: { kind: Uppercase<S>; a: 1 } | { kind: "a"; b: 2 },
  gNoInferLit: { kind: NoInfer<"a">; a: 1 } | { kind: "b"; b: 2 },
  gNoInferTypeParam: { kind: NoInfer<S>; a: 1 } | { kind: "b"; b: 2 },
  gTypeParamConstituent: V | { kind: "b" },
  gUnionParamConstituent: W | { kind: "c"; z: 3 },
  gTypeParamSelf: W,
  gGenericTemplate: { id: \`a_\${U}\`; m: 1 } | { id: \`b_\${U}\`; n: 2 },
  gGenericTuple: { kind: [...Arr]; a: 1 } | { kind: "b"; b: 2 },
  gConcreteTupleWithT: { kind: [T]; a: 1 } | { kind: "b"; b: 2 },
  gGenericMapped: { kind: { [K in keyof T]: 1 }; a: 1 } | { kind: "b"; b: 2 },
  gReadonlyT: { kind: Readonly<T>; a: 1 } | { kind: "c"; b: 2 },
  gReadonlyConcrete: { kind: Readonly<{ a: number }>; a: 1 } | { kind: "c"; b: 2 },
  gPartialEmpty: { kind: Partial<{}>; a: 1 } | { kind: "c"; b: 2 },
  gRecordStringT: { kind: Record<string, T>; a: 1 } | { kind: "c"; b: 2 },
  gConditional: { kind: T extends string ? "a" : "b"; a: 1 } | { kind: "c"; b: 2 },
  gKeyofT: { kind: keyof T; a: 1 } | { kind: "c"; b: 2 },
  gIndexedAccess: { kind: Obj["a"]; a: 1 } | { kind: "c"; b: 2 },
  gObjectWithT: { kind: { x: T }; a: 1 } | { kind: "c"; b: 2 },
) {}
`;
    const { sourceFile } = getInfoFromTextWithTypeChecking(text);
    const typesByName: { [name: string]: Type } = {};
    for (const dec of sourceFile.getVariableDeclarations())
      typesByName[dec.getName()] = dec.getType();
    for (const param of sourceFile.getFunctionOrThrow("genericCases").getParameters())
      typesByName[param.getName()] = param.getType();

    function expectDiscriminants(name: string, expected: string[]) {
      expect(typesByName[name].getDiscriminantProperties().map(s => s.getName()), name).to.deep.equal(expected);
    }

    it("should discover discriminant properties for literal, unit, and enum unions", () => {
      expectDiscriminants("vStringDisc", ["kind"]);
      expectDiscriminants("vNumberDisc", ["kind"]);
      expectDiscriminants("vBooleanDisc", ["ok"]);
      expectDiscriminants("vBigIntDisc", ["kind"]);
      expectDiscriminants("vEnumDisc", ["kind"]);
      expectDiscriminants("vSingleEnumDisc", ["kind"]);
      expectDiscriminants("vComputedEnumDisc", ["kind"]);
      expectDiscriminants("vUniqueSymbolDisc", ["kind"]);
      expectDiscriminants("vNullDisc", ["data", "err"]);
      expectDiscriminants("vUndefinedDisc", ["data", "err"]);
      expectDiscriminants("vVoidNonDisc", []);
    });

    it("should discover multiple discriminant properties and exclude constant literal properties", () => {
      expectDiscriminants("vMultiPropDisc", ["a", "b"]);
      expectDiscriminants("vDisjointMultiPropDisc", ["a", "b"]);
      expectDiscriminants("vMixedDiscAndConstant", ["kind"]);
    });

    it("should handle unions of literals, partial overlaps, catch-all broad types, and template patterns", () => {
      expectDiscriminants("vUnionOfLiteralsDisc", ["kind"]);
      expectDiscriminants("vOverlappingLiteralsDisc", ["kind"]);
      expectDiscriminants("vSubsetLiteralsDisc", ["kind"]);
      expectDiscriminants("vMixedUnitAndBroadOne", ["kind"]);
      expectDiscriminants("vMixedUnitAndBroadBoth", []);
      expectDiscriminants("vLitVsString", ["kind"]);
      expectDiscriminants("vLitVsNumber", ["kind"]);
      expectDiscriminants("vBoolVsString", ["ok"]);
      expectDiscriminants("vLitVsUnknown", ["kind"]);
      expectDiscriminants("vLitVsNever", ["kind"]);
      expectDiscriminants("vTemplateLiteralDisc", ["id"]);
      expectDiscriminants("vTemplateLiteralNumDisc", ["id"]);
      expectDiscriminants("vTemplateLiteralBareString", []);
      expectDiscriminants("vTemplateLiteralSame", []);
      expectDiscriminants("vStringMappingDisc", ["k"]);
      expectDiscriminants("vNoInferDisc", ["kind"]);
    });

    it("should return an empty array for non-discriminants, non-unions, primitives, and methods", () => {
      for (
        const name of [
          "vIdenticalLiteral",
          "vIdenticalLiteralUnion",
          "vIdenticalBoolean",
          "vBroadStringVsNumber",
          "vBroadObjectVsString",
          "vBroadAnyVsString",
          "vBroadUnknownVsString",
          "vBroadNeverVsString",
          "vMethodsOnly",
          "vFunctionPropsOnly",
          "vBrandedNonLit",
          "vBrandedLitIntersection",
          "vString",
          "vNumber",
          "vBoolean",
          "vAny",
          "vUnknown",
          "vNever",
          "vNull",
          "vUndefined",
          "vSingleObject",
          "vIntersectionOnly",
          "vPrimitiveUnion",
          "vLiteralPrimitiveUnion",
          "vNumberLiteralUnion",
          "vEnumUnion",
        ]
      ) {
        expectDiscriminants(name, []);
      }

      expectDiscriminants("vLitVsMethod", ["kind"]);
      expectDiscriminants("vAccessorsDisc", ["kind"]);
    });

    it("should handle intersections, classes, inheritance, generic instantiations, mapped types, and tuples", () => {
      expectDiscriminants("vIntersectionConstituents", ["kind"]);
      expectDiscriminants("vNarrowedIntersection", ["kind"]);
      expectDiscriminants("vNeverReducedWithTwoOthers", ["kind"]);
      expectDiscriminants("vNeverReducedWithOneOther", []);
      expectDiscriminants("vClassUnion", ["kind"]);
      expectDiscriminants("vFreshVsRegularSameLit", []);
      expectDiscriminants("vFreshVsRegularSameUnion", []);
      expectDiscriminants("vInheritedSameLit", []);
      expectDiscriminants("vInheritedDiffLit", ["kind"]);
      expectDiscriminants("vPrivateConflict", []);
      expectDiscriminants("vGenericInstDiff", ["kind"]);
      expectDiscriminants("vGenericInstSame", []);
      expectDiscriminants("vReadonlyDisc", ["kind"]);
      expectDiscriminants("vPartialDisc", ["kind"]);
      expectDiscriminants("vTupleElementDisc", ["0"]);
      expectDiscriminants("vTupleLengthDisc", ["length"]);
    });

    it("should handle optional, missing, nullable, object literal, and index-signature unions", () => {
      expectDiscriminants("vOptionalDisc", ["ok"]);
      expectDiscriminants("vOptionalUndefinedDisc", ["ok"]);
      expectDiscriminants("vOptionalVsRequiredSameLit", ["ok"]);
      expectDiscriminants("vIdenticalOptionalLit", []);
      expectDiscriminants("vDisjointProperties", []);
      expectDiscriminants("vPartialThreeWay", []);
      expectDiscriminants("vNullableDiscUnion", []);
      expectDiscriminants("vNullDiscUnion", []);
      expect(typesByName["vNullableDiscUnion"].getNonNullableType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["kind"]);
      expect(typesByName["vNullDiscUnion"].getNonNullableType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["kind"]);
      expectDiscriminants("vIndexSigOneExplicit", []);
      expectDiscriminants("vIndexSigTwoExplicit", ["kind"]);
      expectDiscriminants("vObjectLiteralDisjoint", ["a", "b"]);
      expectDiscriminants("vObjectLiteralSameKind", ["x", "y"]);
    });

    it("should handle generics according to TypeScript discriminant rules", () => {
      expectDiscriminants("gPayload", ["kind"]);
      expectDiscriminants("gGenericDisc", ["v"]);
      expectDiscriminants("gConstrainedDisc", ["v"]);
      expectDiscriminants("gLitOrTypeParam", []);
      expectDiscriminants("gUppercaseGeneric", []);
      expectDiscriminants("gNoInferLit", ["kind"]);
      expectDiscriminants("gNoInferTypeParam", []);
      expectDiscriminants("gTypeParamConstituent", ["kind"]);
      expectDiscriminants("gUnionParamConstituent", ["kind"]);
      expectDiscriminants("gTypeParamSelf", []);
      expect(typesByName["gTypeParamSelf"].getBaseConstraintOrThrow().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["kind"]);
      expectDiscriminants("gGenericTemplate", []);
      expectDiscriminants("gGenericTuple", []);
      expectDiscriminants("gConcreteTupleWithT", ["kind"]);
      expectDiscriminants("gGenericMapped", []);
      expectDiscriminants("gReadonlyT", []);
      expectDiscriminants("gReadonlyConcrete", ["kind"]);
      expectDiscriminants("gPartialEmpty", ["kind"]);
      expectDiscriminants("gRecordStringT", ["kind"]);
      expectDiscriminants("gConditional", []);
      expectDiscriminants("gKeyofT", []);
      expectDiscriminants("gIndexedAccess", []);
      expectDiscriminants("gObjectWithT", ["kind"]);
    });

    it("should handle recursive unions, special property names, and Object.prototype overrides", () => {
      expectDiscriminants("vRecursiveExpr", ["kind"]);
      expectDiscriminants("vRecursiveNullableSelf", ["kind", "self"]);
      expectDiscriminants("vQuotedKeyDisc", ["foo-bar"]);
      expectDiscriminants("vUnderscoreKeyDisc", ["__kind"]);
      expectDiscriminants("vOverrideObjectProto", ["valueOf"]);
      expectDiscriminants("vOverrideObjectProtoOne", ["toString"]);

      const symKeyProps = typesByName["vSymbolKeyDisc"].getDiscriminantProperties();
      expect(symKeyProps.length).to.equal(1);
      expect(symKeyProps[0].getName()).to.match(/^__@tagKey@/);

      const hasInstanceProps = typesByName["vWellKnownSymbolCallableDisc"].getDiscriminantProperties();
      expect(hasInstanceProps.length).to.equal(1);
      expect(hasInstanceProps[0].getName()).to.match(/^__@hasInstance@/);
    });

    it("should handle generic mapped types referencing this in object literals and anonymous class expressions", () => {
      const { sourceFile: mappedFile } = getInfoFromTextWithTypeChecking(`
const objWithThisMapped = {
  v: 1,
  m<T>(p: { kind: { [K in keyof T]: { self: this } }; a: 1 } | { kind: "b"; b: 2 }) {
    return p;
  },
};

function withAnonClass<T>() {
  const localSym = Symbol("local");
  const Hidden = class {
    #secret = 1;
    m(p: { kind: { [K in keyof T]: this }; a: 1 } | { kind: "b"; b: 2 }) {
      return p;
    }
  };
  let unionWithAnonClass!: { kind: { [K in keyof T]: InstanceType<typeof Hidden> }; a: 1 } | { kind: "b"; b: 2 };
  let unionWithLocalSym!: { kind: { [K in keyof T]: typeof localSym }; a: 1 } | { kind: "b"; b: 2 };
  return { Hidden, unionWithAnonClass, unionWithLocalSym };
}
`);
      const objMethodParam = mappedFile.getVariableDeclarationOrThrow("objWithThisMapped")
        .getInitializerIfKindOrThrow(ts.SyntaxKind.ObjectLiteralExpression)
        .getPropertyOrThrow("m")
        .asKindOrThrow(ts.SyntaxKind.MethodDeclaration)
        .getParameters()[0];
      expect(objMethodParam.getType().getDiscriminantProperties()).to.deep.equal([]);

      const fn = mappedFile.getFunctionOrThrow("withAnonClass");
      const classMethodParam = fn.getVariableDeclarationOrThrow("Hidden")
        .getInitializerIfKindOrThrow(ts.SyntaxKind.ClassExpression)
        .getMethodOrThrow("m")
        .getParameters()[0];
      expect(classMethodParam.getType().getDiscriminantProperties()).to.deep.equal([]);

      const anonClassVar = fn.getVariableDeclarationOrThrow("unionWithAnonClass");
      expect(anonClassVar.getType().getDiscriminantProperties()).to.deep.equal([]);

      const localSymVar = fn.getVariableDeclarationOrThrow("unionWithLocalSym");
      expect(localSymVar.getType().getDiscriminantProperties()).to.deep.equal([]);
    });

    it("should handle symbol-keyed properties merged onto global Object", () => {
      const { sourceFile: globalObjFile } = getInfoFromTextWithTypeChecking(`
declare const globalSym: unique symbol;
interface Object {
  [globalSym]: string;
}
let diffGlobalSym: { [globalSym]: "a"; x: 1 } | { y: 2 };
let sameGlobalSym: { [globalSym]: "a"; x: 1 } | { [globalSym]: "a"; y: 2 };
function unionConstituents<T, W extends string | number>(
  withKeyof: { [globalSym]: "a"; x: 1 } | keyof T,
  withPrimitiveUnionParam: { [globalSym]: "a"; x: 1 } | W,
) {}
`);
      const diffProps = globalObjFile.getVariableDeclarationOrThrow("diffGlobalSym").getType().getDiscriminantProperties();
      expect(diffProps.length).to.equal(1);
      expect(diffProps[0].getName()).to.match(/^__@globalSym@/);

      const sameProps = globalObjFile.getVariableDeclarationOrThrow("sameGlobalSym").getType().getDiscriminantProperties();
      expect(sameProps).to.deep.equal([]);

      const fn = globalObjFile.getFunctionOrThrow("unionConstituents");
      const keyofProps = fn.getParameterOrThrow("withKeyof").getType().getDiscriminantProperties();
      expect(keyofProps.length).to.equal(1);
      expect(keyofProps[0].getName()).to.match(/^__@globalSym@/);

      const primUnionProps = fn.getParameterOrThrow("withPrimitiveUnionParam").getType().getDiscriminantProperties();
      expect(primUnionProps.length).to.equal(1);
      expect(primUnionProps[0].getName()).to.match(/^__@globalSym@/);
    });

    it("should return usable union property symbols matching getProperty", () => {
      const varDecl = sourceFile.getVariableDeclarationOrThrow("vStringDisc");
      const unionType = varDecl.getType();
      const discriminants = unionType.getDiscriminantProperties();
      expect(discriminants.length).to.equal(1);
      expect(discriminants[0]).to.equal(unionType.getProperty("kind"));
      expect(discriminants[0].getName()).to.equal("kind");
      expect(discriminants[0].getDeclarations().length).to.equal(2);
      expect(discriminants[0].getTypeAtLocation(varDecl).getText()).to.equal(`"a" | "b"`);
    });

    it("should respect strictNullChecks and exactOptionalPropertyTypes compiler options", () => {
      const code = `
type OptVsReq = { ok: "a"; x: 1 } | { ok?: "a"; y: 2 };
type OptVsUndef = { ok?: "a"; x: 1 } | { ok: "a" | undefined; y: 2 };
type OptBool = { ok: true } | { ok?: false };
type NullDisc = { data: null; err: string } | { data: number; err: null };
type NullableStringDisc = ({ kind: "a"; x: 1 } | { kind: "b"; y: 2 }) | undefined;
let a: OptVsReq;
let b: OptVsUndef;
let c: OptBool;
let d: NullDisc;
let e: NullableStringDisc;
`;
      const nonStrict = getInfoFromText(code, {
        host: new InMemoryFileSystemHost(),
        includeLibDts: true,
        compilerOptions: { strictNullChecks: false },
      });
      expect(nonStrict.sourceFile.getVariableDeclarationOrThrow("a").getType().getDiscriminantProperties()).to.deep.equal([]);
      expect(nonStrict.sourceFile.getVariableDeclarationOrThrow("b").getType().getDiscriminantProperties()).to.deep.equal([]);
      expect(nonStrict.sourceFile.getVariableDeclarationOrThrow("c").getType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["ok"]);
      expect(nonStrict.sourceFile.getVariableDeclarationOrThrow("d").getType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal([
        "data",
        "err",
      ]);
      expect(nonStrict.sourceFile.getVariableDeclarationOrThrow("e").getType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["kind"]);

      const exactOpt = getInfoFromText(code, {
        host: new InMemoryFileSystemHost(),
        includeLibDts: true,
        compilerOptions: { strictNullChecks: true, exactOptionalPropertyTypes: true },
      });
      expect(exactOpt.sourceFile.getVariableDeclarationOrThrow("a").getType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["ok"]);
      expect(exactOpt.sourceFile.getVariableDeclarationOrThrow("b").getType().getDiscriminantProperties().map(s => s.getName())).to.deep.equal(["ok"]);
    });
  });
});
