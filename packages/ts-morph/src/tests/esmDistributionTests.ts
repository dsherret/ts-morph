import { expect } from "chai";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

describe("ESM distribution", () => {
  it("should load dist/ts-morph.js as native ESM", async () => {
    const distPath = path.resolve(process.cwd(), "dist/ts-morph.js");
    const mod = await import(pathToFileURL(distPath).href);

    expect(mod.ts.sys).to.not.be.undefined;
    const project = new mod.Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("test.ts", "export const x: number = 42;\n");
    sourceFile.addClass({ name: "Other" });

    expect(sourceFile.getVariableDeclarationOrThrow("x").getType().getText()).to.equal("number");
    expect(project.getPreEmitDiagnostics().length).to.equal(0);
    expect(new mod.CodeBlockWriter().write("ok").toString()).to.equal("ok");
  });
});
