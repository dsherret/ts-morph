import { expect } from "chai";
import { Project } from "../../Project";
import { isValidVariableName } from "../../utils";

describe("isValidVariableName", () => {
  it("should accept valid identifiers", () => {
    expect(isValidVariableName("foo")).to.be.true;
    expect(isValidVariableName("Foo123")).to.be.true;
    expect(isValidVariableName("_foo")).to.be.true;
    expect(isValidVariableName("$foo")).to.be.true;
    expect(isValidVariableName("café")).to.be.true;
  });

  it("should reject empty strings and digit-leading strings", () => {
    expect(isValidVariableName("")).to.be.false;
    expect(isValidVariableName("0")).to.be.false;
    expect(isValidVariableName("123")).to.be.false;
    expect(isValidVariableName("1abc")).to.be.false;
  });

  it("should reject reserved words and invalid characters", () => {
    expect(isValidVariableName("class")).to.be.false;
    expect(isValidVariableName("foo-bar")).to.be.false;
    expect(isValidVariableName("foo bar")).to.be.false;
  });

  it("should quote empty and digit-leading enum member names when printing", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("test.ts", "");
    sourceFile.addEnum({
      name: "E",
      members: [
        { name: "123", value: "a" },
        { name: "1abc", value: "b" },
        { name: "", value: "c" },
        { name: "valid1", value: "d" },
      ],
    });
    expect(sourceFile.getFullText()).to.equal(
      `enum E {\n    "123" = "a",\n    "1abc" = "b",\n    "" = "c",\n    valid1 = "d"\n}\n`,
    );
  });

  it("should quote digit-leading export specifier names", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("test.ts", `export { a } from "./mod";`);
    sourceFile.getExportDeclarations()[0].getNamedExports()[0].setName("1abc");
    expect(sourceFile.getFullText()).to.equal(`export { "1abc" } from "./mod";`);
  });
});
