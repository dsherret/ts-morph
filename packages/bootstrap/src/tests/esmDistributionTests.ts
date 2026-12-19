import { expect } from "chai";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

describe("ESM distribution", () => {
  it("should load dist/ts-morph-bootstrap.js as native ESM", async () => {
    const distPath = path.resolve(process.cwd(), "dist/ts-morph-bootstrap.js");
    const mod = await import(pathToFileURL(distPath).href);

    expect(mod.ts.sys).to.not.be.undefined;
    const project = mod.createProjectSync({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("test.ts", "class T {\n}\n");
    expect(sourceFile.statements[0].getText()).to.equal("class T {\n}");
  });
});
