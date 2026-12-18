import { errors } from "@ts-morph/common";
import { expect } from "chai";
import { Project } from "../../Project";

describe("tests for issue #830", () => {
  it("should not throw DirectoryNotFoundError when adding an unsaved source file under /node_modules/@types with in-memory file system", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      compilerOptions: {
        types: ["*"],
      },
    });
    project.createSourceFile(
      "/node_modules/@types/node/path.d.ts",
      `
declare module 'path' {
    namespace path {
        interface ParsedPath {}
        interface FormatInputPathObject {}
        interface PlatformPath {
            normalize(p: string): string;
            join(...paths: string[]): string;
        }
    }
    const path: path.PlatformPath;
    export = path;
}`,
    );
    const sourceFile = project.createSourceFile(
      "file.ts",
      `import path from "path";`,
    );

    const exportNames: string[] = [];
    for (const importDeclaration of sourceFile.getImportDeclarations()) {
      const moduleSpecifierSymbol = importDeclaration.getModuleSpecifier().getSymbolOrThrow();
      for (const symbol of moduleSpecifierSymbol.getExports())
        exportNames.push(symbol.getName());
    }

    expect(exportNames).to.deep.equal(["export="]);
    expect(project.getProgram().getSemanticDiagnostics(sourceFile)).to.deep.equal([]);
  });

  it("should resolve unsaved global ambient declarations under /node_modules/@types without saving", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      compilerOptions: {
        types: ["*"],
      },
    });
    project.createSourceFile("/node_modules/@types/custom-global/index.d.ts", "declare const CUSTOM_GLOBAL: string;");
    project.createSourceFile("/src/index.ts", "export const value: string = CUSTOM_GLOBAL;");

    expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
    expect(project.getModuleResolutionHost().getDirectories!("/node_modules/@types")).to.deep.equal([
      "/node_modules/@types/custom-global",
    ]);
  });

  it("should combine saved and unsaved @types packages under /node_modules/@types", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      compilerOptions: {
        types: ["*"],
      },
    });
    project.getFileSystem().writeFileSync("/node_modules/@types/saved-pkg/index.d.ts", "declare const SAVED_GLOBAL: number;");
    project.createSourceFile("/node_modules/@types/unsaved-pkg/index.d.ts", "declare const UNSAVED_GLOBAL: string;");
    project.createSourceFile("file.ts", "export const a: number = SAVED_GLOBAL; export const b: string = UNSAVED_GLOBAL;");

    expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
    expect(project.getModuleResolutionHost().getDirectories!("/node_modules/@types")).to.deep.equal([
      "/node_modules/@types/saved-pkg",
      "/node_modules/@types/unsaved-pkg",
    ]);
  });

  it("should support addDirectoryAtPathIfExists recursively on unsaved nested directories while still throwing for missing ones", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    project.createSourceFile("/node_modules/@types/node/path.d.ts", "");

    const dir = project.addDirectoryAtPathIfExists("/node_modules", { recursive: true });
    expect(dir?.getPath()).to.equal("/node_modules");
    expect(project.getDirectory("/node_modules/@types")?.getPath()).to.equal("/node_modules/@types");
    expect(() => project.addDirectoryAtPath("/does-not-exist")).to.throw(errors.DirectoryNotFoundError);
  });

  it("should persist queued directory creation when a source file under /node_modules/@types is forgotten before saving", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      compilerOptions: {
        types: ["*"],
      },
    });
    const typesFile = project.createSourceFile("/node_modules/@types/temp/index.d.ts", "declare const TEMP: string;");
    project.createSourceFile("/file.ts", "export const x = 1;");
    typesFile.forget();
    project.saveSync();

    expect(project.getFileSystem().directoryExistsSync("/node_modules/@types/temp")).to.be.true;
    expect(project.getModuleResolutionHost().getDirectories!("/node_modules/@types")).to.deep.equal([
      "/node_modules/@types/temp",
    ]);
  });

  it("should not recreate an immediately-deleted unsaved directory when saving the project", async () => {
    const syncProject = new Project({ useInMemoryFileSystem: true });
    const syncFile = syncProject.createSourceFile("/a/b/c.ts", "");
    syncFile.getDirectory().deleteImmediatelySync();
    syncProject.saveSync();
    expect(syncProject.getFileSystem().directoryExistsSync("/a/b")).to.be.false;

    const asyncProject = new Project({ useInMemoryFileSystem: true });
    const asyncFile = asyncProject.createSourceFile("/a/b/c.ts", "");
    await asyncFile.getDirectory().deleteImmediately();
    await asyncProject.save();
    expect(asyncProject.getFileSystem().directoryExistsSync("/a/b")).to.be.false;
  });
});
