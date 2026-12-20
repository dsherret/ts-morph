import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  GetAccessorDeclaration,
  MethodDeclaration,
  Node,
  ObjectLiteralExpression,
  PropertyAssignment,
  QuoteKind,
  SetAccessorDeclaration,
  ShorthandPropertyAssignment,
  SpreadAssignment,
} from "../../../../../compiler";
import {
  GetAccessorDeclarationStructure,
  MethodDeclarationStructure,
  ObjectLiteralExpressionPropertyStructures,
  OptionalKind,
  PropertyAssignmentStructure,
  SetAccessorDeclarationStructure,
  ShorthandPropertyAssignmentStructure,
  SpreadAssignmentStructure,
  StructureKind,
} from "../../../../../structures";
import { WriterFunction } from "../../../../../types";
import { getInfoFromText } from "../../../testHelpers";

describe("ObjectLiteralExpression", () => {
  function getObjectLiteralExpression(text: string) {
    const opts = getInfoFromText(text);
    const objectLiteralExpression = opts.sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
    return {
      objectLiteralExpression,
      ...opts,
    };
  }

  describe(nameof<ObjectLiteralExpression>("getProperties"), () => {
    function doTest(text: string, props: string[]) {
      const { objectLiteralExpression } = getObjectLiteralExpression(text);
      expect(objectLiteralExpression.getProperties().map(p => p.getText())).to.deep.equal(props);
    }

    it("should get the properties from the object literal expression", () => {
      doTest("const t = { prop: 5, prop2: 8, prop3 };", ["prop: 5", "prop2: 8", "prop3"]);
    });

    it("should not get comments", () => {
      doTest("const t = {\n  //a\n  /*b*/\n};", []);
    });
  });

  describe(nameof<ObjectLiteralExpression>("getPropertiesWithComments"), () => {
    function doTest(text: string, props: string[]) {
      const { objectLiteralExpression } = getObjectLiteralExpression(text);
      expect(objectLiteralExpression.getPropertiesWithComments().map(p => p.getText())).to.deep.equal(props);
    }

    it("should get comments", () => {
      doTest("const t = {\n  //a\n  /*b*/\n};", ["//a", "/*b*/"]);
    });
  });

  describe(nameof<ObjectLiteralExpression>("getProperty"), () => {
    it("should return undefined when it doesn't exist", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      const property = objectLiteralExpression.getProperty("prop2");
      expect(property).to.be.undefined;
    });

    it("should get the property by name", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      const property = objectLiteralExpression.getProperty("prop");
      expect(property!.getText()).to.equal("prop: 5");
    });

    it("should get the property by a find function", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      const property = objectLiteralExpression.getProperty(p => p.getKind() === SyntaxKind.PropertyAssignment);
      expect(property!.getText()).to.equal("prop: 5");
    });
  });

  describe(nameof<ObjectLiteralExpression>("getPropertyOrThrow"), () => {
    it("should return undefined when it doesn't exist", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      expect(() => objectLiteralExpression.getPropertyOrThrow("prop2")).to.throw();
    });

    it("should get the property by name", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      const property = objectLiteralExpression.getPropertyOrThrow("prop");
      expect(property.getText()).to.equal("prop: 5");
    });

    it("should get the property by a find function", () => {
      const { objectLiteralExpression } = getObjectLiteralExpression("const t = { prop: 5 }");
      const property = objectLiteralExpression.getPropertyOrThrow(p => p.getKind() === SyntaxKind.PropertyAssignment);
      expect(property.getText()).to.equal("prop: 5");
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertProperties"), () => {
    type StructuresType = string | WriterFunction | (string | WriterFunction | ObjectLiteralExpressionPropertyStructures)[];
    function doTest(text: string, index: number, structures: StructuresType, expectedText: string, options?: { useTrailingCommas: boolean }) {
      const { sourceFile, objectLiteralExpression, project } = getObjectLiteralExpression(text);
      if (options && options.useTrailingCommas)
        project.manipulationSettings.set({ useTrailingCommas: true });
      const result = objectLiteralExpression.insertProperties(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert when specifying all the different kinds along with comments", () => {
      const expectedText = `const o = {\n    p1: 5,\n    p2,\n    ...p3,\n    m1() {\n    },`
        + `\n    get g1() {\n    },\n    set s1() {\n    }\n    //1\n    //2\n};`;

      doTest("const o = {\n};", 0, [
        {
          kind: StructureKind.PropertyAssignment,
          name: "p1",
          initializer: "5",
        },
        {
          kind: StructureKind.ShorthandPropertyAssignment,
          name: "p2",
        },
        {
          kind: StructureKind.SpreadAssignment,
          expression: "p3",
        },
        {
          kind: StructureKind.Method,
          name: "m1",
        },
        {
          kind: StructureKind.GetAccessor,
          name: "g1",
        },
        {
          kind: StructureKind.SetAccessor,
          name: "s1",
        },
        "//1",
        writer => writer.write("//2"),
      ], expectedText);
    });

    it("should support trailing commas when inserting a single node", () => {
      doTest(
        "const o = {\n};",
        0,
        [{
          kind: StructureKind.ShorthandPropertyAssignment,
          name: "p1",
        }],
        "const o = {\n    p1,\n};",
        { useTrailingCommas: true },
      );
    });

    it("should support trailing when inserting after another node", () => {
      doTest(
        "const o = {\n    p1,\n};",
        1,
        [{
          kind: StructureKind.ShorthandPropertyAssignment,
          name: "p2",
        }],
        "const o = {\n    p1,\n    p2,\n};",
        { useTrailingCommas: true },
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertProperty"), () => {
    type StructureType = string | WriterFunction | ObjectLiteralExpressionPropertyStructures;
    function doTest(text: string, index: number, structure: StructureType, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertProperty(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceof(Node);
    }

    it("should insert", () => {
      const expectedText = `const o = {\n    p1: 5,\n    p2\n    // 2\n};`;

      doTest("const o = {\n    p1: 5\n    // 2\n};", 1, {
        kind: StructureKind.ShorthandPropertyAssignment,
        name: "p2",
      }, expectedText);
    });
  });

  describe(nameof<ObjectLiteralExpression>("addProperty"), () => {
    type StructureType = string | WriterFunction | ObjectLiteralExpressionPropertyStructures;
    function doTest(text: string, structure: StructureType, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addProperty(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceof(Node);
    }

    it("should add", () => {
      const expectedText = `const o = {\n    p1: 5,\n    p2\n};`;

      doTest("const o = {\n    p1: 5\n};", {
        kind: StructureKind.ShorthandPropertyAssignment,
        name: "p2",
      }, expectedText);
    });
  });

  describe(nameof<ObjectLiteralExpression>("addProperties"), () => {
    type StructuresType = string | WriterFunction | (string | WriterFunction | ObjectLiteralExpressionPropertyStructures)[];
    function doTest(text: string, structures: StructuresType, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addProperties(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert when specifying all the different kinds along with comments", () => {
      const expectedText = `const o = {\n    p1: 5,\n    p2,\n    ...p3\n    //1\n};`;

      doTest("const o = {\n    p1: 5\n};", [{
        kind: StructureKind.ShorthandPropertyAssignment,
        name: "p2",
      }, {
        kind: StructureKind.SpreadAssignment,
        expression: "p3",
      }, "//1"], expectedText);
    });
  });

  describe("removing elements", () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      objectLiteralExpression.getProperties()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove a property assignment when on a newline", () => {
      doTest("const t = {\n    prop1: 5\n};", 0, "const t = {\n};");
    });

    it("should remove a property assignment when on the same line", () => {
      doTest("const t = { prop1: 5 };", 0, "const t = { };");
    });

    it("should remove a method between properties", () => {
      doTest(
        "const t = {\n    prop1: 5,\n    myMethod() {},\n    prop2: 6\n};",
        1,
        "const t = {\n    prop1: 5,\n    prop2: 6\n};",
      );
    });
  });

  /* Property Assignments */

  describe(nameof<ObjectLiteralExpression>("insertPropertyAssignments"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<PropertyAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertPropertyAssignments(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the property assignments when none exist", () => {
      doTest(
        "const t = {};",
        0,
        [{ name: "prop1", initializer: "4", leadingTrivia: "//1" }, { name: "prop2", initializer: writer => writer.write("5") }],
        "const t = {\n    //1\n    prop1: 4,\n    prop2: 5\n};",
      );
    });

    it("should insert the property assignments when none exist and there is some whitespace in the current object", () => {
      doTest(
        "const t = {\n};",
        0,
        [{ name: "prop", initializer: "5" }],
        "const t = {\n    prop: 5\n};",
      );
    });

    it("should insert the property assignments at the beginning", () => {
      doTest(
        "const t = {\n    prop: 5\n};",
        0,
        [{ name: "prop1", initializer: `"test"` }],
        `const t = {\n    prop1: "test",\n    prop: 5\n};`,
      );
    });

    it("should insert the property assignments in the middle", () => {
      doTest("const t = {\n    prop: 5,\n    prop3\n};", 1, [{ name: "prop2", initializer: "4" }], "const t = {\n    prop: 5,\n    prop2: 4,\n    prop3\n};");
    });

    it("should insert the property assignments at the end", () => {
      doTest(
        "const t = {\n    prop: 5\n};",
        1,
        [{ name: "prop1", initializer: "4" }],
        "const t = {\n    prop: 5,\n    prop1: 4\n};",
      );
    });

    it("should insert property assignments with docs", () => {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression("const t = {};");
      const added = objectLiteralExpression.addPropertyAssignment({
        docs: [{ description: "Prop doc" }],
        name: "prop1",
        initializer: "4",
      });
      expect(sourceFile.getFullText()).to.equal("const t = {\n    /** Prop doc */\n    prop1: 4\n};");
      expect(added.getJsDocs().map(d => d.getDescription())).to.deep.equal(["Prop doc"]);
    });

    it("should insert shorthand and spread assignments with docs", () => {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression("const t = {};");
      const shorthand = objectLiteralExpression.addShorthandPropertyAssignment({
        docs: ["Shorthand doc"],
        name: "a",
      });
      const spread = objectLiteralExpression.addSpreadAssignment({
        docs: ["Spread doc"],
        expression: "rest",
      });
      expect(sourceFile.getFullText()).to.equal("const t = {\n    /** Shorthand doc */\n    a,\n    /** Spread doc */\n    ...rest\n};");
      expect(shorthand.getJsDocs().map(d => d.getDescription())).to.deep.equal(["Shorthand doc"]);
      expect(spread.getJsDocs().map(d => d.getDescription())).to.deep.equal(["Spread doc"]);
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertPropertyAssignment"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<PropertyAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertPropertyAssignment(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(PropertyAssignment);
    }

    it("should insert a property assignment", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { name: "prop1", initializer: "4" },
        "const t = {\n    prop1: 4,\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addPropertyAssignments"), () => {
    function doTest(text: string, structures: OptionalKind<PropertyAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addPropertyAssignments(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add property assignments", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ name: "prop2", initializer: "3" }, { name: "prop3", initializer: "2" }],
        "const t = {\n    prop1: 5,\n    prop2: 3,\n    prop3: 2\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addPropertyAssignment"), () => {
    function doTest(text: string, structure: OptionalKind<PropertyAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addPropertyAssignment(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(PropertyAssignment);
    }

    it("should add a property assignment", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { name: "prop2", initializer: "2" },
        "const t = {\n    prop1: 5,\n    prop2: 2\n};",
      );
    });
  });

  /* Shorthand Property Assignments */

  describe(nameof<ObjectLiteralExpression>("insertShorthandPropertyAssignments"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<ShorthandPropertyAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertShorthandPropertyAssignments(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the shorthand property assignments in the middle", () => {
      doTest(
        "const t = {\n    prop: 5,\n    prop4\n};",
        1,
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop: 5,\n    prop2,\n    prop3,\n    prop4\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertShorthandPropertyAssignment"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<ShorthandPropertyAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertShorthandPropertyAssignment(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(ShorthandPropertyAssignment);
    }

    it("should insert a shorthand property assignment", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { name: "prop1" },
        "const t = {\n    prop1,\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addShorthandPropertyAssignments"), () => {
    function doTest(text: string, structures: OptionalKind<ShorthandPropertyAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addShorthandPropertyAssignments(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add shorthand property assignments", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop1: 5,\n    prop2,\n    prop3\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addShorthandPropertyAssignment"), () => {
    function doTest(text: string, structure: OptionalKind<ShorthandPropertyAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addShorthandPropertyAssignment(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(ShorthandPropertyAssignment);
    }

    it("should add a shorthand property assignment", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { name: "prop2" },
        "const t = {\n    prop1: 5,\n    prop2\n};",
      );
    });
  });

  /* Spread Assignments */

  describe(nameof<ObjectLiteralExpression>("insertSpreadAssignments"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<SpreadAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertSpreadAssignments(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the spread assignments in the middle", () => {
      doTest(
        "const t = {\n    prop: 5,\n    prop4\n};",
        1,
        [{ expression: "prop2" }, { expression: writer => writer.write("prop3") }],
        "const t = {\n    prop: 5,\n    ...prop2,\n    ...prop3,\n    prop4\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertSpreadAssignment"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<SpreadAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertSpreadAssignment(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(SpreadAssignment);
    }

    it("should insert a spread assignment", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { expression: "prop1" },
        "const t = {\n    ...prop1,\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addSpreadAssignments"), () => {
    function doTest(text: string, structures: OptionalKind<SpreadAssignmentStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addSpreadAssignments(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add spread assignments", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ expression: "prop2" }, { expression: "prop3" }],
        "const t = {\n    prop1: 5,\n    ...prop2,\n    ...prop3\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addSpreadAssignment"), () => {
    function doTest(text: string, structure: OptionalKind<SpreadAssignmentStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addSpreadAssignment(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(SpreadAssignment);
    }

    it("should add a spread assignment", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { expression: "prop2" },
        "const t = {\n    prop1: 5,\n    ...prop2\n};",
      );
    });
  });

  /* Methods */

  describe(nameof<ObjectLiteralExpression>("insertMethods"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<MethodDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertMethods(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the methods in the middle", () => {
      doTest(
        "const t = {\n    prop: 5,\n    prop4\n};",
        1,
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop: 5,\n    prop2() {\n    },\n    prop3() {\n    },\n    prop4\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertMethod"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<MethodDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertMethod(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(MethodDeclaration);
    }

    it("should insert a method", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { name: "prop1" },
        "const t = {\n    prop1() {\n    },\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addMethods"), () => {
    function doTest(text: string, structures: OptionalKind<MethodDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addMethods(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add methods", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop1: 5,\n    prop2() {\n    },\n    prop3() {\n    }\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addMethod"), () => {
    function doTest(text: string, structure: OptionalKind<MethodDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addMethod(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(MethodDeclaration);
    }

    it("should add a method", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { name: "prop2" },
        "const t = {\n    prop1: 5,\n    prop2() {\n    }\n};",
      );
    });
  });

  /* Get Accessor */

  describe(nameof<ObjectLiteralExpression>("insertGetAccessors"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<GetAccessorDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertGetAccessors(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the get accessors in the middle", () => {
      doTest(
        "const t = {\n    prop: 5,\n    prop4\n};",
        1,
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop: 5,\n    get prop2() {\n    },\n    get prop3() {\n    },\n    prop4\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertGetAccessor"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<GetAccessorDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertGetAccessor(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(GetAccessorDeclaration);
    }

    it("should insert a get accessor", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { name: "prop1" },
        "const t = {\n    get prop1() {\n    },\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addGetAccessors"), () => {
    function doTest(text: string, structures: OptionalKind<GetAccessorDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addGetAccessors(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add get accessors", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop1: 5,\n    get prop2() {\n    },\n    get prop3() {\n    }\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addGetAccessor"), () => {
    function doTest(text: string, structure: OptionalKind<GetAccessorDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addGetAccessor(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(GetAccessorDeclaration);
    }

    it("should add a get accessor", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { name: "prop2" },
        "const t = {\n    prop1: 5,\n    get prop2() {\n    }\n};",
      );
    });
  });

  /* Set Accessor */

  describe(nameof<ObjectLiteralExpression>("insertSetAccessors"), () => {
    function doTest(text: string, index: number, structures: OptionalKind<SetAccessorDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertSetAccessors(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should insert the set accessors in the middle", () => {
      doTest(
        "const t = {\n    prop: 5,\n    prop4\n};",
        1,
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop: 5,\n    set prop2() {\n    },\n    set prop3() {\n    },\n    prop4\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("insertSetAccessor"), () => {
    function doTest(text: string, index: number, structure: OptionalKind<SetAccessorDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.insertSetAccessor(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(SetAccessorDeclaration);
    }

    it("should insert a set accessor", () => {
      doTest(
        "const t = {\n    prop2: 5\n};",
        0,
        { name: "prop1" },
        "const t = {\n    set prop1() {\n    },\n    prop2: 5\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addSetAccessors"), () => {
    function doTest(text: string, structures: OptionalKind<SetAccessorDeclarationStructure>[], expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addSetAccessors(structures);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result.length).to.deep.equal(structures.length);
    }

    it("should add set accessors", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        [{ name: "prop2" }, { name: "prop3" }],
        "const t = {\n    prop1: 5,\n    set prop2() {\n    },\n    set prop3() {\n    }\n};",
      );
    });
  });

  describe(nameof<ObjectLiteralExpression>("addSetAccessor"), () => {
    function doTest(text: string, structure: OptionalKind<SetAccessorDeclarationStructure>, expectedText: string) {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression(text);
      const result = objectLiteralExpression.addSetAccessor(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(result).to.be.instanceOf(SetAccessorDeclaration);
    }

    it("should add a set accessor", () => {
      doTest(
        "const t = {\n    prop1: 5\n};",
        { name: "prop2" },
        "const t = {\n    prop1: 5,\n    set prop2() {\n    }\n};",
      );
    });
  });

  describe("reordering properties", () => {
    it("should sort properties in place using setOrder without forgetting nodes", () => {
      const { sourceFile, objectLiteralExpression } = getObjectLiteralExpression([
        "const t = {",
        "    c: 3,",
        "    a: 1,",
        "    d,",
        "    b() {},",
        "};",
      ].join("\n"));

      const props = objectLiteralExpression.getProperties();
      const sorted = [...props].sort((p1, p2) => p1.getText().localeCompare(p2.getText()));
      sorted.forEach((prop, index) => prop.setOrder(index));

      expect(sourceFile.getFullText()).to.equal([
        "const t = {",
        "    a: 1,",
        "    b() {},",
        "    c: 3,",
        "    d,",
        "};",
      ].join("\n"));
      expect(objectLiteralExpression.getProperties()).to.deep.equal(sorted);
      expect(sorted.map(p => p.getOrder())).to.deep.equal([0, 1, 2, 3]);
    });
  });

  describe("property name quoting", () => {
    it("should automatically quote invalid property names and preserve valid ones across all member types", () => {
      const { sourceFile, objectLiteralExpression, project } = getObjectLiteralExpression("const o = {\n};");
      objectLiteralExpression.addProperties([
        { kind: StructureKind.PropertyAssignment, name: "quote-key", initializer: "1" },
        { kind: StructureKind.PropertyAssignment, name: "#fff", initializer: "'white'" },
        { kind: StructureKind.PropertyAssignment, name: "[Symbol.toStringTag]", initializer: "'Obj'" },
        { kind: StructureKind.PropertyAssignment, name: "default", initializer: "2" },
        { kind: StructureKind.PropertyAssignment, name: "0", initializer: "3" },
        { kind: StructureKind.PropertyAssignment, name: "'already-quoted'", initializer: "4" },
        { kind: StructureKind.Method, name: "method-1" },
        { kind: StructureKind.Method, name: "#notPrivate" },
        { kind: StructureKind.Method, name: "[Symbol.iterator]", isGenerator: true },
        { kind: StructureKind.GetAccessor, name: "get-1" },
        { kind: StructureKind.GetAccessor, name: "#get" },
        { kind: StructureKind.SetAccessor, name: "set-1" },
        { kind: StructureKind.SetAccessor, name: "#set" },
      ]);

      expect(sourceFile.getFullText()).to.equal(
        `const o = {\n`
          + `    "quote-key": 1,\n`
          + `    "#fff": 'white',\n`
          + `    [Symbol.toStringTag]: 'Obj',\n`
          + `    default: 2,\n`
          + `    0: 3,\n`
          + `    'already-quoted': 4,\n`
          + `    "method-1"() {\n    },\n`
          + `    "#notPrivate"() {\n    },\n`
          + `    *[Symbol.iterator]() {\n    },\n`
          + `    get "get-1"() {\n    },\n`
          + `    get "#get"() {\n    },\n`
          + `    set "set-1"() {\n    },\n`
          + `    set "#set"() {\n    }\n`
          + `};`,
      );
      expect(project.getLanguageService().compilerObject.getSyntacticDiagnostics(sourceFile.getFilePath())).to.deep.equal([]);

      // round-trip structure of a quoted property assignment without double-quoting
      const firstProp = objectLiteralExpression.getProperties()[0] as PropertyAssignment;
      const cloned = objectLiteralExpression.addPropertyAssignment(firstProp.getStructure());
      expect(cloned.getText()).to.equal(`"quote-key": 1`);
    });

    it("should respect manipulationSettings quoteKind when quoting property names", () => {
      const { sourceFile, objectLiteralExpression, project } = getObjectLiteralExpression("const o = {\n};");
      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      objectLiteralExpression.addPropertyAssignment({ name: "quote-key", initializer: "1" });
      objectLiteralExpression.addMethod({ name: "#hash" });
      objectLiteralExpression.addGetAccessor({ name: "a b" });
      objectLiteralExpression.addSetAccessor({ name: "c d" });

      expect(sourceFile.getFullText()).to.equal(
        `const o = {\n`
          + `    'quote-key': 1,\n`
          + `    '#hash'() {\n    },\n`
          + `    get 'a b'() {\n    },\n`
          + `    set 'c d'() {\n    }\n`
          + `};`,
      );
    });
  });
});
