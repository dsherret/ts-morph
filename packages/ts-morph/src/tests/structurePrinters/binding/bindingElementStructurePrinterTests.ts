import { errors, nameof } from "@ts-morph/common";
import { expect } from "chai";
import { BindingElementStructurePrinter, BindingElementStructureToTextItem } from "../../../structurePrinters";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("BindingElementStructurePrinter", () => {
  describe(nameof<BindingElementStructurePrinter>("printText"), () => {
    function doTest(structure: BindingElementStructureToTextItem, expectedOutput: string) {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forBindingElement().printText(writer, structure);
      expect(writer.toString()).to.equal(expectedOutput);
    }

    it("should print a shorthand element", () => {
      doTest({ name: "a" }, "a");
    });

    it("should print a renamed element", () => {
      doTest({ propertyName: "prop", name: "alias" }, "prop: alias");
    });

    it("should quote invalid propertyName values while preserving valid ones", () => {
      doTest({ propertyName: "quote-key", name: "quoteKey" }, `"quote-key": quoteKey`);
      doTest({ propertyName: "#foo", name: "foo" }, `"#foo": foo`);
      doTest({ propertyName: "\"foo-bar\"", name: "fooBar" }, `"foo-bar": fooBar`);
      doTest({ propertyName: "[key]", name: "val" }, `[key]: val`);
      doTest({ propertyName: "0", name: "first" }, `0: first`);
      doTest({ propertyName: "default", name: "defaultVal" }, `default: defaultVal`);
    });

    it("should ignore empty or whitespace propertyName", () => {
      doTest({ propertyName: "", name: "a" }, "a");
      doTest({ propertyName: "   ", name: "a" }, "a");
    });

    it("should print an initializer", () => {
      doTest({ name: "a", initializer: "1" }, "a = 1");
      doTest({ propertyName: "prop", name: "alias", initializer: writer => writer.write("getDefault()") }, "prop: alias = getDefault()");
    });

    it("should print a rest element", () => {
      doTest({ name: "rest", isRest: true }, "...rest");
      doTest({ name: "rest", isRest: true, propertyName: undefined, initializer: undefined }, "...rest");
      doTest({ name: "rest", isRest: true, propertyName: "   ", initializer: "   " }, "...rest");
      doTest({ name: "rest", isRest: true, initializer: () => {} }, "...rest");
    });

    it("should invoke a writer function initializer only once", () => {
      let calls = 0;
      doTest({
        name: "a",
        initializer: writer => {
          calls++;
          writer.write("1");
        },
      }, "a = 1");
      expect(calls).to.equal(1);
    });

    it("should throw when printing a rest element with a propertyName or initializer", () => {
      const { writer, factory } = getStructureFactoryAndWriter();
      expect(() => factory.forBindingElement().printText(writer, { name: "rest", isRest: true, propertyName: "prop" }))
        .to.throw(errors.InvalidOperationError);
      expect(() => factory.forBindingElement().printText(writer, { name: "rest", isRest: true, initializer: "1" }))
        .to.throw(errors.InvalidOperationError);
      expect(() => factory.forBindingElement().printText(writer, { name: "rest", isRest: true, initializer: w => w.write("1") }))
        .to.throw(errors.InvalidOperationError);
    });

    it("should print string and writer function inputs", () => {
      doTest("a: b = 1", "a: b = 1");
      doTest(writer => writer.write("...rest"), "...rest");
    });

    it("should print leading and trailing trivia", () => {
      doTest({ leadingTrivia: "/* a */ ", name: "x", trailingTrivia: " /* b */" }, "/* a */ x /* b */");
    });
  });

  describe(nameof<BindingElementStructurePrinter>("printTexts"), () => {
    function doTest(
      structures: ReadonlyArray<BindingElementStructureToTextItem> | string,
      expectedOutput: string,
      options?: { useNewLines?: boolean },
    ) {
      const { writer, factory } = getStructureFactoryAndWriter();
      factory.forBindingElement().printTexts(writer, structures, options);
      expect(writer.toString()).to.equal(expectedOutput);
    }

    it("should print comma-separated on a single line by default", () => {
      doTest([{ name: "a" }, { propertyName: "b", name: "c", initializer: "1" }, { name: "rest", isRest: true }], "a, b: c = 1, ...rest");
    });

    it("should print comma-newline-separated when useNewLines is true", () => {
      doTest([{ name: "a" }, { propertyName: "b", name: "c" }], "a,\nb: c", { useNewLines: true });
    });

    it("should print string directly", () => {
      doTest("a, b", "a, b");
    });
  });
});
