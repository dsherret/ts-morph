import { errors } from "@ts-morph/common";
import { expect } from "chai";
import { Project } from "../../../Project";
import { isNodeAmbientOrInAmbientContext } from "../../../utils";

describe("isNodeAmbientOrInAmbientContext", () => {
  it("should throw on a forgotten node in a declaration file", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("/test.d.ts", "function foo(): void;");
    const fn = sourceFile.getFunctionOrThrow("foo");
    expect(fn.isAmbient()).to.be.true;

    fn.forget();

    expect(() => fn.isAmbient()).to.throw(errors.InvalidOperationError);
    expect(() => isNodeAmbientOrInAmbientContext(fn)).to.throw(errors.InvalidOperationError);
  });

  it("should detect ambient status from ancestors without wrapping them", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("/test.ts", "declare namespace N { class C {} } class D {}");
    const classC = sourceFile.getModuleOrThrow("N").getClassOrThrow("C");
    const classD = sourceFile.getClassOrThrow("D");

    expect(isNodeAmbientOrInAmbientContext(classC)).to.be.true;
    expect(isNodeAmbientOrInAmbientContext(classD)).to.be.false;
  });
});
