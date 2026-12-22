import {
  CompilerOptions,
  errors,
  InMemoryFileSystemHost,
  LanguageVariant,
  ModuleKind,
  ModuleResolutionKind,
  nameof,
  NewLineKind,
  ResolutionHosts,
  ResolutionMode,
  ScriptTarget,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { expect } from "chai";
import { assert, Has, IsExact } from "conditional-type-checks";
import { readdirSync, readFileSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import {
  EmitResult,
  FileSystemRefreshResult,
  FormatCodeSettings,
  JSDocImportTag,
  Node,
  Program,
  QuoteKind,
  SourceFile,
  TextChange,
  VariableDeclarationKind,
} from "../../../../compiler";
import { ExtendedParser } from "../../../../compiler/ast/utils";
import { ResolutionMode as MainResolutionMode } from "../../../../main";
import { IndentationText, ManipulationSettings } from "../../../../options";
import { Project } from "../../../../Project";
import { SourceFileStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { SourceFileReferencingNodes } from "../../../../utils";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getFileSystemHostWithFiles } from "../../../testHelpers";
import { fillStructures, getInfoFromText, OptionalKindAndTrivia } from "../../testHelpers";

describe("SourceFile", () => {
  describe(nameof<SourceFile>("copy"), () => {
    describe("general", () => {
      const fileText = "    interface Identifier {}    ";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "Folder/File.ts" });
      const relativeSourceFile = sourceFile.copy("../NewFolder/NewFile.ts");
      const absoluteSourceFile = sourceFile.copy("/NewFile.ts");
      const testFile = sourceFile.copy("/TestFile.ts");

      it("should throw if the file already exists", () => {
        expect(() => sourceFile.copy("/TestFile.ts")).to.throw(
          errors.InvalidOperationError,
          "Did you mean to provide the overwrite option? A source file already exists at the provided file path: /TestFile.ts",
        );
      });

      it("should overwrite if specifying to overwrite", () => {
        const newText = "const t = 5;";
        sourceFile.replaceWithText(newText);
        const copiedFile = sourceFile.copy("/TestFile.ts", { overwrite: true });
        expect(copiedFile).to.equal(testFile);
        expect(copiedFile.getFullText()).to.equal(newText);
        expect(testFile.getFullText()).to.equal(newText);
      });

      describe("project", () => {
        it("should include the copied source files", () => {
          expect(project.getSourceFiles().length).to.equal(4);
        });
      });

      describe("relative source file", () => {
        it("should not be saved", () => {
          expect(relativeSourceFile.isSaved()).to.be.false;
        });

        it("should have have the same text", () => {
          expect(relativeSourceFile.getFullText()).to.equal(fileText);
        });

        it("should have the expected path", () => {
          expect(relativeSourceFile.getFilePath()).to.equal("/NewFolder/NewFile.ts");
        });
      });

      describe("absolute source file", () => {
        it("should not be saved", () => {
          expect(absoluteSourceFile.isSaved()).to.be.false;
        });

        it("should have have the same text", () => {
          expect(absoluteSourceFile.getFullText()).to.equal(fileText);
        });

        it("should have the expected path", () => {
          expect(absoluteSourceFile.getFilePath()).to.equal("/NewFile.ts");
        });
      });
    });

    it("should return the existing source file when copying to the same path", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/Folder/File.ts" });
      const copiedSourceFile = sourceFile.copy(sourceFile.getFilePath());
      expect(copiedSourceFile).to.equal(sourceFile);
    });

    it("should update the imports and exports in the copied source file", () => {
      const originalText = `import {MyInterface} from "./MyInterface";\nexport * from "./MyInterface";`;
      const { sourceFile, project } = getInfoFromText(originalText, { filePath: "/dir/File.ts" });
      const otherFile = project.createSourceFile("/dir/MyInterface.ts", "export interface MyInterface {}");
      const copiedSourceFile = sourceFile.copy("../NewFile");
      expect(sourceFile.getFullText()).to.equal(originalText);
      expect(copiedSourceFile.getFullText()).to.equal(`import {MyInterface} from "./dir/MyInterface";\nexport * from "./dir/MyInterface";`);
    });

    it("should not update the imports and exports if copying to the same directory", () => {
      // module specifiers are this way to check if they change
      const originalText = `import {MyInterface} from "../dir/MyInterface";\nexport * from "../dir/MyInterface";`;
      const { sourceFile, project } = getInfoFromText(originalText, { filePath: "/dir/File.ts" });
      const otherFile = project.createSourceFile("/dir/MyInterface.ts", "export interface MyInterface {}");
      const copiedSourceFile = sourceFile.copy("NewFile");
      expect(sourceFile.getFullText()).to.equal(originalText);
      expect(copiedSourceFile.getFullText()).to.equal(originalText);
    });

    describe("being in project", () => {
      it("should keep the copied file as being in the project when copying to a directory in the project", () => {
        const { sourceFile } = getInfoFromText("");
        const newFile = sourceFile.copy("newFile.ts");
        expect(newFile._isInProject()).to.be.true;
      });

      it("should keep the copied file as being in the project when copying to a directory not in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        expect(subDir._isInProject()).to.be.false;
        const newFile = sourceFile.copyToDirectory(subDir);
        expect(newFile._isInProject()).to.be.true;
        expect(subDir._isInProject()).to.be.true;
      });

      it("should not mark the out of project copied file as being in the project when copying to a directory not in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        const newFile = subDirFile.copy("newFile.ts");
        expect(newFile._isInProject()).to.be.false;
      });

      it("should not mark the out of project copied file as being in the project when copying to a directory in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        const newFile = subDirFile.copy("/newFile.ts");
        expect(newFile._isInProject()).to.be.false;
      });

      it("should mark the out of project copied file as being in the project when overwriting a file in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        const newFile = subDirFile.copy(sourceFile.getFilePath(), { overwrite: true });
        expect(newFile._isInProject()).to.be.true;
      });

      it("should update JSDoc @import specifiers when copying a JS file to another directory", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
        project.createSourceFile("/bar.ts", "export interface Foo {}");
        const jsFile = project.createSourceFile("/a.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);
        const jsOnlyFile = project.createSourceFile("/only.js", `/** @import { Foo } from "./bar" */`);

        const copied = jsFile.copy("/sub/a.js");
        const copiedOnly = jsOnlyFile.copy("/sub/nested/only.js");

        expect(copied.getFullText()).to.equal(`/** @import { Foo } from "../bar" */\nconst x = 1;`);
        expect(copiedOnly.getFullText()).to.equal(`/** @import { Foo } from "../../bar" */`);
      });
    });
  });

  describe(nameof<SourceFile>("copyToDirectory"), () => {
    it("should copy when passing in an absolute path", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/File.ts" });
      const newSourceFile = sourceFile.copyToDirectory("newDir");
      expect(sourceFile.getFilePath()).to.equal("/File.ts");
      expect(newSourceFile.getFilePath()).to.equal("/newDir/File.ts");
    });

    it("should copy when passing in a relative path", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/dir/other/File.ts" });
      expect(sourceFile.copyToDirectory("../newDir").getFilePath()).to.equal("/dir/newDir/File.ts");
    });

    it("should copy when passing in a directory", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const dir = project.createDirectory("/newDir");
      expect(sourceFile.copyToDirectory(dir).getFilePath()).to.equal("/newDir/File.ts");
    });

    it("should copy allowing overwrite", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const originalSourceFile = project.createSourceFile("/newDir/File.ts");
      expect(sourceFile.copyToDirectory("/newDir", { overwrite: true }).getFilePath()).to.equal("/newDir/File.ts");
    });
  });

  describe(nameof<SourceFile>("copyImmediately"), () => {
    it("should copy the source file and update the file system", async () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      const newSourceFile = await sourceFile.copyImmediately("NewFile.ts");
      expect(fileSystem.fileExistsSync("/File.ts")).to.be.true;
      expect(fileSystem.fileExistsSync("/NewFile.ts")).to.be.true;
      expect(sourceFile.getFilePath()).to.equal("/File.ts");
      expect(newSourceFile.getFilePath()).to.equal("/NewFile.ts");
    });
  });

  describe(nameof<SourceFile>("copyImmediatelySync"), () => {
    it("should copy the source file and update the file system", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      const newSourceFile = sourceFile.copyImmediatelySync("NewFile.ts");
      expect(fileSystem.fileExistsSync("/File.ts")).to.be.true;
      expect(fileSystem.fileExistsSync("/NewFile.ts")).to.be.true;
      expect(sourceFile.getFilePath()).to.equal("/File.ts");
      expect(newSourceFile.getFilePath()).to.equal("/NewFile.ts");
    });
  });

  describe(nameof<SourceFile>("move"), () => {
    function doTest(filePath: string, newFilePath: string, absoluteNewFilePath?: string, overwrite?: boolean) {
      const fileText = "    interface Identifier {}    ";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath });
      const fileSystem = project.getFileSystem();
      const existingFile = project.createSourceFile("/existingFile.ts");
      project.saveSync();
      const interfaceDec = sourceFile.getInterfaceOrThrow("Identifier");
      const newFile = sourceFile.move(newFilePath, { overwrite });
      const isRemovingExisting = overwrite && newFilePath === "/existingFile.ts";
      if (isRemovingExisting)
        expect(existingFile.wasForgotten()).to.be.true;
      expect(newFile).to.equal(sourceFile);
      expect(sourceFile.getFilePath()).to.equal(absoluteNewFilePath || newFilePath);
      expect(sourceFile.getFullText()).to.equal(fileText);
      expect(project.getSourceFile(filePath)).to.be.undefined;
      expect(project.getSourceFile(absoluteNewFilePath || newFilePath)).to.not.be.undefined;
      expect(interfaceDec.wasForgotten()).to.be.false;
      expect(project.getSourceFiles().length).to.equal(isRemovingExisting ? 1 : 2);
      project.saveSync();
      expect(fileSystem.fileExistsSync(absoluteNewFilePath || newFilePath)).to.be.true;
      expect(fileSystem.fileExistsSync(filePath)).to.be.false;
    }

    it("should throw if the file already exists", () => {
      expect(() => doTest("/file.ts", "/existingFile.ts")).to.throw(
        errors.InvalidOperationError,
        "Did you mean to provide the overwrite option? A source file already exists at the provided file path: /existingFile.ts",
      );
    });

    it("should not throw if the file already exists and the overwrite option was provided", () => {
      doTest("/file.ts", "/existingFile.ts", undefined, true);
    });

    it("should not throw if the file does not exists and the overwrite option was provided", () => {
      doTest("/file.ts", "/newFile.ts", undefined, true);
    });

    it("should move to a relative file path", () => {
      doTest("/dir/file.ts", "../subDir/existingFile.ts", "/subDir/existingFile.ts");
    });

    // the file the move left behind is still on disk until the move is saved, and
    // the compiler must not resolve to it
    it("should stop an import of the old path resolving", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/dir/a.ts", "export class A {}");
      project.saveSync();

      sourceFile.move("/dir/b.ts");
      project.createSourceFile("/importer.ts", `import { A } from "./dir/a";\nconst a = new A();`);
      // 2307: cannot find module
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2307]);
    });

    // The destination was never wrapped, so nothing in ts-morph's caches speaks
    // for it — only the compiler, which resolved the import and parsed the copy
    // on disk. That copy has to stop speaking for the path the move lands on.
    it("should overwrite a destination that exists only on the file system", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.getFileSystem().writeFileSync("/b.ts", "export class Stale {}");
      const importer = project.createSourceFile("/c.ts", `import { Moved } from "./b";\nconst m = new Moved();`);
      // 2305: `Moved` is not exported by the copy on disk — this is what resolves it
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2305]);

      project.createSourceFile("/a.ts", "export class Moved {}").move("/b.ts", { overwrite: true });

      expect(project.getSourceFileOrThrow("/b.ts").getFullText()).to.equal("export class Moved {}");
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(importer.getFullText()).to.equal(`import { Moved } from "./b";\nconst m = new Moved();`);
    });

    it("should change the module specifiers in other files when moving", () => {
      const fileText = "export interface MyInterface {}\nexport class MyClass {};";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile(
        "/file.ts",
        `import {MyInterface} from "./MyInterface";\nasync function t() { const test = await import('./MyInterface'); }`,
      );
      const file2 = project.createSourceFile("/sub/file2.ts", `import * as interfaces from "../MyInterface";\nimport "./../MyInterface";`);
      const file3 = project.createSourceFile("/sub/file3.ts", `export * from "../MyInterface";\nimport t = require("./../MyInterface");`);
      const file4Text = `export * from "./sub/MyInterface";\nimport "MyOtherFile";`;
      const file4 = project.createSourceFile("/file4.ts", file4Text);
      sourceFile.move("/dir/NewFile.ts");
      expect(file1.getFullText())
        .to.equal(`import {MyInterface} from "./dir/NewFile";\nasync function t() { const test = await import('./dir/NewFile'); }`);
      expect(file2.getFullText()).to.equal(`import * as interfaces from "../dir/NewFile";\nimport "../dir/NewFile";`);
      expect(file3.getFullText()).to.equal(`export * from "../dir/NewFile";\nimport t = require("../dir/NewFile");`);
      expect(file4.getFullText()).to.equal(file4Text);
    });

    it("should change the module specifiers in other files when moving an index file", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/sub/index.ts" });
      const file1 = project.createSourceFile("/file.ts", `import * as test from "./sub";`);
      const file2 = project.createSourceFile("/file2.ts", `import "./sub/index";`);
      sourceFile.move("/dir/index.ts");
      expect(file1.getFullText()).to.equal(`import * as test from "./dir/index";`);
      expect(file2.getFullText()).to.equal(`import "./dir/index";`);
    });

    it("should change the module specifiers in the current file when moving", () => {
      const fileText = `import {OtherInterface} from "./OtherInterface";\nexport interface MyInterface {}\nexport * from "./OtherInterface";`;
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const otherFile = project.createSourceFile("/OtherInterface.ts", `import {MyInterface} from "./MyInterface";\nexport interface OtherInterface {}`);
      sourceFile.move("/dir/NewFile.ts");
      expect(sourceFile.getFullText())
        .to.equal(`import {OtherInterface} from "../OtherInterface";\nexport interface MyInterface {}\nexport * from "../OtherInterface";`);
      expect(otherFile.getFullText()).to.equal(`import {MyInterface} from "./dir/NewFile";\nexport interface OtherInterface {}`);
    });

    it("should keep the file extension of module specifiers when moving (issue #1612)", () => {
      const fileText = `import {OtherInterface} from "./OtherInterface.js";\nexport interface MyInterface {}`;
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const otherFile = project.createSourceFile("/OtherInterface.ts", `import {MyInterface} from "./MyInterface.js";\nexport interface OtherInterface {}`);
      sourceFile.move("/dir/NewFile.ts");
      expect(sourceFile.getFullText()).to.equal(`import {OtherInterface} from "../OtherInterface.js";\nexport interface MyInterface {}`);
      expect(otherFile.getFullText()).to.equal(`import {MyInterface} from "./dir/NewFile.js";\nexport interface OtherInterface {}`);
    });

    describe("module specifier extensions (issue #1612)", () => {
      const moduleKinds = [
        { name: "Node10", moduleResolution: ModuleResolutionKind.Node10, module: ModuleKind.CommonJS },
        { name: "Node16", moduleResolution: ModuleResolutionKind.Node16, module: ModuleKind.Node16 },
        { name: "NodeNext", moduleResolution: ModuleResolutionKind.NodeNext, module: ModuleKind.NodeNext },
        { name: "Bundler", moduleResolution: ModuleResolutionKind.Bundler, module: ModuleKind.ESNext },
      ];
      const extensionCases = [
        { targetPath: "/lib/file.ts", specifier: "../lib/file.js", expected: "../../lib/file.js" },
        { targetPath: "/lib/file.mts", specifier: "../lib/file.mjs", expected: "../../lib/file.mjs" },
        { targetPath: "/lib/file.cts", specifier: "../lib/file.cjs", expected: "../../lib/file.cjs" },
        { targetPath: "/lib/file.ts", specifier: "../lib/file", expected: "../../lib/file" },
      ];

      function moveImporter(compilerOptions: CompilerOptions, targetPath: string, specifier: string, packageType = "module") {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
        project.getFileSystem().writeFileSync("/package.json", JSON.stringify({ type: packageType }));
        project.createSourceFile(targetPath, "export const value = 1;");
        const sourceFile = project.createSourceFile("/src/file.ts", `import { value } from "${specifier}";\nexport const other = value;`);
        sourceFile.move("/src/deep/file.ts");
        return sourceFile;
      }

      for (const { name, moduleResolution, module } of moduleKinds) {
        for (const { targetPath, specifier, expected } of extensionCases) {
          it(`should update ${specifier} to ${expected} for ${name}`, () => {
            // extensionless relative imports are only valid in CommonJS under Node16/NodeNext
            const packageType = specifier === "../lib/file" && (module === ModuleKind.Node16 || module === ModuleKind.NodeNext)
              ? "commonjs"
              : "module";
            const sourceFile = moveImporter({ moduleResolution, module }, targetPath, specifier, packageType);
            const importDeclaration = sourceFile.getImportDeclarations()[0];
            expect(importDeclaration.getModuleSpecifierValue()).to.equal(expected);
            expect(importDeclaration.getModuleSpecifierSourceFile()?.getFilePath()).to.equal(targetPath);
          });
        }
      }

      for (const { name, moduleResolution, module } of moduleKinds.filter(m => m.module === ModuleKind.Node16 || m.module === ModuleKind.NodeNext)) {
        it(`should keep an index file specifier and have no resolution errors in an esm package for ${name}`, () => {
          const sourceFile = moveImporter({ moduleResolution, module }, "/lib/index.ts", "../lib/index.js");
          expect(sourceFile.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("../../lib/index.js");
          const codes = sourceFile.getPreEmitDiagnostics().map(d => d.getCode());
          expect(codes.filter(code => code === 2307 || code === 2834 || code === 2835)).to.deep.equal([]);
        });
      }

      it("should keep updating a specifier for a file moved into a different directory", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { moduleResolution: ModuleResolutionKind.Node16, module: ModuleKind.Node16 },
        });
        const target = project.createSourceFile("/lib/file.ts", "export const value = 1;");
        const importer = project.createSourceFile("/src/file.ts", `import { value } from "../lib/file.js";\nexport const other = value;`);
        target.move("/lib/nested/renamed.ts");
        expect(importer.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("../lib/nested/renamed.js");
      });

      const bundler = { moduleResolution: ModuleResolutionKind.Bundler, module: ModuleKind.ESNext };
      const nodeNext = { moduleResolution: ModuleResolutionKind.NodeNext, module: ModuleKind.NodeNext };
      const node10 = { moduleResolution: ModuleResolutionKind.Node10, module: ModuleKind.CommonJS };
      const movedFileCases = [
        { options: bundler, from: "/lib/c.jsx", to: "/lib/m/c.jsx", specifier: "../lib/c.jsx", expected: "../lib/m/c.jsx" },
        { options: bundler, from: "/lib/data.json.d.ts", to: "/lib/m/data.json.d.ts", specifier: "../lib/data.json", expected: "../lib/m/data.json" },
        { options: nodeNext, from: "/lib/foo.d.js", to: "/lib/m/foo.d.js", specifier: "../lib/foo.d.js", expected: "../lib/m/foo.d.js" },
        // TypeScript 7 keeps explicit index specifiers because node10 resolution is removed
        { options: node10, from: "/a/index.ts", to: "/index/index.ts", specifier: "../a/index.js", expected: "../index/index.js" },
        { options: node10, from: "/lib/jquery.js.ts", to: "/lib/m/jquery.js.ts", specifier: "../lib/jquery.js", expected: "../lib/m/jquery.js" },
        { options: bundler, from: "/lib/s.d.css.ts", to: "/lib/m/s.d.css.ts", specifier: "../lib/s.css", expected: "../lib/m/s.css" },
      ];

      for (const { options, from, to, specifier, expected } of movedFileCases) {
        it(`should update ${specifier} to ${expected} when moving ${from}`, () => {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: { ...options, allowJs: true, allowArbitraryExtensions: true, noEmit: true },
          });
          const target = project.createSourceFile(from, "export const value = 1;");
          const importer = project.createSourceFile("/src/file.ts", `import { value } from "${specifier}";\nexport const other = value;`);
          target.move(to);
          expect(importer.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal(expected);
        });
      }

      const targetExtensionCases = [
        { from: "/lib/file.ts", to: "/lib/moved/file.mts", specifier: "../lib/file.js", expected: "../lib/moved/file.mjs" },
        { from: "/lib/file.ts", to: "/lib/moved/file.cts", specifier: "../lib/file.js", expected: "../lib/moved/file.cjs" },
        { from: "/lib/file.mts", to: "/lib/moved/file.ts", specifier: "../lib/file.mjs", expected: "../lib/moved/file.js" },
        { from: "/lib/file.cts", to: "/lib/moved/file.mts", specifier: "../lib/file.cjs", expected: "../lib/moved/file.mjs" },
        { from: "/lib/file.ts", to: "/lib/moved/file.mts", specifier: "../lib/file.ts", expected: "../lib/moved/file.mts" },
        { from: "/lib/file.ts", to: "/lib/moved/file.tsx", specifier: "../lib/file.ts", expected: "../lib/moved/file.tsx" },
      ];

      for (const { from, to, specifier, expected } of targetExtensionCases) {
        it(`should use the target's extension when moving ${from} to ${to} with ${specifier}`, () => {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              moduleResolution: ModuleResolutionKind.NodeNext,
              module: ModuleKind.NodeNext,
              allowImportingTsExtensions: true,
              noEmit: true,
            },
          });
          project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
          const target = project.createSourceFile(from, "export const value = 1;");
          const importer = project.createSourceFile("/src/file.ts", `import { value } from "${specifier}";\nexport const other = value;`);
          target.move(to);
          const importDeclaration = importer.getImportDeclarations()[0];
          expect(importDeclaration.getModuleSpecifierValue()).to.equal(expected);
          expect(importDeclaration.getModuleSpecifierSourceFile()?.getFilePath()).to.equal(to);
        });
      }
    });

    it("should handle moving two source files to a new directory (issue #314)", () => {
      // there was a bug previously where the moved source file was removed from the list of dirty source files, but it is dirty because
      // the action of moving (removing and adding) to the cache causes the source file to lose its references
      const fileText = `import {OtherInterface} from "./OtherInterface";\nexport interface MyInterface {}\nexport * from "./OtherInterface";`;
      const otherFileText = `import {MyInterface} from "./MyInterface";\nexport interface OtherInterface {}`;
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const otherFile = project.createSourceFile("/OtherInterface.ts", otherFileText);

      sourceFile.move("/dir/NewFile.ts");
      checkSpecifiers("./dir/NewFile", "../OtherInterface");

      otherFile.move("/dir/OtherInterface.ts");
      checkSpecifiers("./NewFile", "./OtherInterface");

      sourceFile.move("/dir/subDir/NewFile.ts");
      checkSpecifiers("./subDir/NewFile", "../OtherInterface");

      otherFile.move("/dir2/OtherInterface.ts");
      checkSpecifiers("../dir/subDir/NewFile", "../../dir2/OtherInterface");

      function checkSpecifiers(sourceFileSpecifier: string, otherFileSpecifier: string) {
        expect(sourceFile.getFullText()).to.equal(
          `import {OtherInterface} from "${otherFileSpecifier}";\n`
            + `export interface MyInterface {}\nexport * from "${otherFileSpecifier}";`,
        );
        expect(otherFile.getFullText()).to.equal(`import {MyInterface} from "${sourceFileSpecifier}";\nexport interface OtherInterface {}`);
      }
    });

    it("should update a module specifier to a source file that was added after the cache was filled", () => {
      const fileText = `import {Identifier} from "./Identifier";`;
      const { sourceFile, project } = getInfoFromText(fileText);

      // do some command that will fill the internal cache
      sourceFile.getReferencingSourceFiles();

      // now add the source file
      const otherFile = project.createSourceFile("/Identifier.ts", "export class Identifier {}");
      sourceFile.move("/dir/File.ts");

      expect(sourceFile.getFullText()).to.equal(`import {Identifier} from "../Identifier";`);
    });

    it("should update a module specifier to a source file that was moved to the location of the module specifier", () => {
      const fileText = `import {Identifier} from "./Identifier";`;
      const { sourceFile, project } = getInfoFromText(fileText);
      const otherFile = project.createSourceFile("/SomeFile.ts", "export class Identifier {}");

      sourceFile.getReferencingSourceFiles(); // fill internal cache
      otherFile.move("/Identifier.ts");
      sourceFile.move("/dir/File.ts");

      expect(sourceFile.getFullText()).to.equal(`import {Identifier} from "../Identifier";`);
    });

    it("should not change the module specifiers in the current file when moving to the same directory", () => {
      // using a weird module specifier to make sure it doesn't update automatically
      const fileText = `import {OtherInterface} from "../dir/OtherInterface";\nexport interface MyInterface {}\nexport * from "../dir/OtherInterface";`;
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/dir/MyInterface.ts" });
      const otherFile = project.createSourceFile(
        "/dir/OtherInterface.ts",
        `import {MyInterface} from "./MyInterface";\nexport interface OtherInterface {}`,
      );
      sourceFile.move("NewFile.ts");
      expect(sourceFile.getFullText()).to.equal(
        `import {OtherInterface} from "../dir/OtherInterface";\n`
          + `export interface MyInterface {}\n`
          + `export * from "../dir/OtherInterface";`,
      );
      expect(otherFile.getFullText()).to.equal(`import {MyInterface} from "./NewFile";\nexport interface OtherInterface {}`);
    });

    describe("being in the project", () => {
      it("should keep the moved file as being in the project when moving to a directory in the project", () => {
        const { sourceFile } = getInfoFromText("");
        sourceFile.move("newFile.ts");
        expect(sourceFile._isInProject()).to.be.true;
      });

      it("should keep the moved file as being in the project when moving to a directory not in the project and make the directory in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        expect(subDir._isInProject()).to.be.false;
        sourceFile.moveToDirectory(subDir);
        expect(sourceFile._isInProject()).to.be.true;
        expect(subDir._isInProject()).to.be.true;
      });

      it("should not mark the out of project moved file as being in the project when moving to a directory not in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        subDirFile.move("newFile.ts");
        expect(subDirFile._isInProject()).to.be.false;
      });

      it("should not mark the out of project moved file as being in the project when moving to a directory in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        subDirFile.move("/newFile.ts");
        expect(subDirFile._isInProject()).to.be.false;
      });

      it("should mark the out of project moved file as being in the project when overwriting a file in the project", () => {
        const { sourceFile, project } = getInfoFromText("");
        const rootDir = sourceFile.getDirectory();
        const subDir = rootDir.createDirectory("subDir");
        const subDirFile = subDir.createSourceFile("file.ts");
        project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);
        subDirFile.move(sourceFile.getFilePath(), { overwrite: true });
        expect(subDirFile._isInProject()).to.be.true;
      });
    });

    it("should avoid redundant program rebuilds across repeated moves with unresolved imports", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
          paths: { "@/*": ["/src/*"] },
        },
      });
      const files: SourceFile[] = [];
      for (let i = 0; i < 8; i++) {
        const prevImport = i > 0 ? `import { v${i - 1} } from "./f${i - 1}";\n` : "";
        files.push(project.createSourceFile(
          `/src/feature/f${i}.ts`,
          `import React from "react";\nimport "./f${i}.css";\n${prevImport}export const v${i} = ${i};\n`,
        ));
      }
      const barrel = project.createSourceFile(
        "/src/index.ts",
        files.map((_, i) => `export { v${i} } from "./feature/f${i}";`).join("\n") + "\n",
      );

      const registry = project._context.compilerFactory.documentRegistry;
      const snapshotsBefore = registry.snapshotsOpened;

      for (let i = 0; i < files.length; i++)
        files[i].move(`/src/moved/sub${i % 2}/f${i}.ts`);

      expect(registry.snapshotsOpened - snapshotsBefore).to.equal(1);
      expect(barrel.getFullText()).to.equal(
        files.map((_, i) => `export { v${i} } from "./moved/sub${i % 2}/f${i}";`).join("\n") + "\n",
      );
      expect(files[1].getFullText()).to.contain(`import { v0 } from "../sub0/f0";`);
      expect(files[2].getFullText()).to.contain(`import { v1 } from "../sub1/f1";`);
      expect(files[0].getReferencingSourceFiles().map(f => f.getFilePath()).sort())
        .to.deep.equal(["/src/index.ts", "/src/moved/sub1/f1.ts"]);
      expect(barrel.getReferencedSourceFiles().map(f => f.getFilePath()).sort())
        .to.deep.equal(files.map(f => f.getFilePath()).sort());
      expect(registry.snapshotsOpened - snapshotsBefore).to.equal(1);
    });

    it("should not create the compiler program when moving to the same path", () => {
      const { sourceFile, project } = getInfoFromText(`export const x = 1;`, { filePath: "/file.ts" });
      sourceFile.move("/file.ts");
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(0);
    });

    it("should resolve a previously unresolved relative import when the importing file moves next to the target", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const target = project.createSourceFile("/b/target.ts", "export const x = 1;");
      const importer = project.createSourceFile("/a/file.ts", `import { x } from "./target";`);

      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([]);

      importer.move("/b/file.ts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);

      target.move("/c/target.ts");
      expect(importer.getFullText()).to.equal(`import { x } from "../c/target";`);
    });

    it("should resolve an unresolved relative import when the target is created after moving the importer", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const importer = project.createSourceFile("/a/file.ts", `import { x } from "./missing";`);
      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);

      importer.move("/b/file.ts");
      const target = project.createSourceFile("/b/missing.ts", "export const x = 1;");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);
    });

    it("should update references for files importing an overwritten file when moving with overwrite", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", "export const x = 1;");
      const fileB = project.createSourceFile("/b.ts", "export const x = 2;");
      const fileC = project.createSourceFile("/c.ts", `import { x } from "./b";`);

      expect(fileB.getReferencingSourceFiles()).to.deep.equal([fileC]);

      fileA.move("/b.ts", { overwrite: true });
      expect(fileB.wasForgotten()).to.be.true;
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([fileC]);
      expect(fileC.getReferencedSourceFiles()).to.deep.equal([fileA]);

      fileA.move("/d.ts");
      expect(fileC.getFullText()).to.equal(`import { x } from "./d";`);
    });

    it("should not throw when overwriting a file referenced by the moved file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileB = project.createSourceFile("/b.ts", "export const x = 1;");
      const fileA = project.createSourceFile("/dir/a.ts", `import { x } from "../b";`);
      expect(fileA.getReferencedSourceFiles()).to.deep.equal([fileB]);

      expect(() => fileA.move("/b.ts", { overwrite: true })).to.not.throw();
      expect(fileB.wasForgotten()).to.be.true;
      expect(fileA.getFilePath()).to.equal("/b.ts");
    });

    it("should re-resolve non-relative package references when the target moves away and a new file takes its place", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
      });
      const util = project.createSourceFile("/node_modules/util-pkg/index.ts", "export const u = 1;");
      const consumer = project.createSourceFile("/src/consumer.ts", `import { u } from "util-pkg";`);
      expect(util.getReferencingSourceFiles()).to.deep.equal([consumer]);

      util.move("/src/renamed.ts");
      expect(consumer.getFullText()).to.equal(`import { u } from "util-pkg";`);
      expect(util.getReferencingSourceFiles()).to.deep.equal([]);
      expect(consumer.getReferencedSourceFiles()).to.deep.equal([]);

      const replacement = project.createSourceFile("/src/other.ts", "export const u = 2;");
      replacement.move("/node_modules/util-pkg/index.ts");
      expect(consumer.getReferencedSourceFiles()).to.deep.equal([replacement]);
      expect(replacement.getReferencingSourceFiles()).to.deep.equal([consumer]);
    });

    it("should handle moving a self-importing file to a different directory", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const selfFile = project.createSourceFile("/a/self.ts", `import "./self";\nexport const x = 1;`);
      selfFile.move("/b/renamed.ts");
      expect(selfFile.getFullText()).to.equal(`import "./renamed";\nexport const x = 1;`);
    });

    it("should preserve wrapped import nodes when updating multiple relative specifiers in one move", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/a/u1.ts", "export const u1 = 1;");
      project.createSourceFile("/a/u2.ts", "export const u2 = 2;");
      project.createSourceFile("/a/u3.ts", "export const u3 = 3;");
      const main = project.createSourceFile(
        "/a/main.ts",
        `import { u1 } from "./u1";\nimport { u2 } from "./u2";\nimport { u3 } from "./u3";\n`,
      );
      const imports = main.getImportDeclarations();
      const literals = imports.map(d => d.getModuleSpecifier());

      main.move("/a/deep/main.ts");
      expect(main.getFullText()).to.equal(
        `import { u1 } from "../u1";\nimport { u2 } from "../u2";\nimport { u3 } from "../u3";\n`,
      );
      for (const imp of imports)
        expect(imp.wasForgotten()).to.be.false;
      for (const lit of literals)
        expect(lit.wasForgotten()).to.be.false;
    });

    it("should re-resolve bare imports when moving across a node_modules boundary", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("/pkgA/node_modules/dep/index.d.ts", "export const depA = 1;");
      fs.writeFileSync("/pkgB/node_modules/dep/index.d.ts", "export const depB = 2;");
      const file = project.createSourceFile("/pkgA/file.ts", `import { depA } from "dep";`);

      expect(file.getReferencedSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/pkgA/node_modules/dep/index.d.ts"]);

      file.move("/pkgB/file.ts");
      expect(file.getReferencedSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/pkgB/node_modules/dep/index.d.ts"]);
    });

    it("should resolve imports when moving a file with a custom resolution host", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        resolutionHost: () => ({
          resolveModuleName: ({ moduleName }) => {
            if (moduleName === "virtual:target" && project.getModuleResolutionHost().fileExists("/virtual/target.ts"))
              return { resolvedFileName: "/virtual/target.ts" };
            return undefined;
          },
        }),
      });
      const importer = project.createSourceFile("/a.ts", `import { v } from "virtual:target";`);
      const temp = project.createSourceFile("/temp.ts", "export const v = 1;");

      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);

      temp.move("/virtual/target.ts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([temp]);
      expect(temp.getReferencingSourceFiles()).to.deep.equal([importer]);
    });

    it("should resolve an unresolved arbitrary extension import when its declaration file moves into place", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
          allowArbitraryExtensions: true,
        },
      });
      const importer = project.createSourceFile("/src/button.ts", `import "./button.css";`);
      const decl = project.createSourceFile("/tmp/button.d.css.ts", "export const cls: string;");

      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);

      decl.move("/src/button.d.css.ts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([decl]);
      expect(decl.getReferencingSourceFiles()).to.deep.equal([importer]);
    });

    it("should resolve an unresolved package self-reference import when its exported target moves into place", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      project.getFileSystem().writeFileSync(
        "/package.json",
        JSON.stringify({ name: "my-pkg", type: "module", exports: { "./foo": "./src/foo.ts" } }),
      );
      const importer = project.createSourceFile("/src/main.ts", `import { x } from "my-pkg/foo";`);
      const temp = project.createSourceFile("/tmp/foo.ts", "export const x = 1;");

      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);

      temp.move("/src/foo.ts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([temp]);
      expect(temp.getReferencingSourceFiles()).to.deep.equal([importer]);
    });

    it("should resolve an unresolved absolute path specifier when the target file is added or moved into place", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const consumer = project.createSourceFile(
        "/src/consumer.ts",
        `import { a } from "/src/targetA";\nimport { b } from "/src/targetB";\n`,
      );
      const pendingB = project.createSourceFile("/tmp/b.ts", "export const b = 2;");

      expect(consumer.getReferencedSourceFiles()).to.deep.equal([]);

      const targetA = project.createSourceFile("/src/targetA.ts", "export const a = 1;");
      expect(consumer.getReferencedSourceFiles()).to.deep.equal([targetA]);
      expect(targetA.getReferencingSourceFiles()).to.deep.equal([consumer]);

      pendingB.move("/src/targetB.ts");
      expect(consumer.getReferencedSourceFiles().map(f => f.getFilePath()).sort())
        .to.deep.equal(["/src/targetA.ts", "/src/targetB.ts"]);
      expect(pendingB.getReferencingSourceFiles()).to.deep.equal([consumer]);
    });

    it("should resolve unresolved TypeScript-extension specifiers when declaration files are added or moved", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
          allowImportingTsExtensions: true,
          noEmit: true,
        },
      });
      project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
      const consumer = project.createSourceFile(
        "/src/consumer.ts",
        `import { a } from "./foo.ts";\n`
          + `import { b } from "./bar.tsx";\n`
          + `import { c } from "./baz.mts";\n`
          + `import { d } from "./qux.cts";\n`,
      );
      const pendingQux = project.createSourceFile("/tmp/qux.d.cts", "export declare const d: number;");

      expect(consumer.getReferencedSourceFiles()).to.deep.equal([]);

      const fooDts = project.createSourceFile("/src/foo.d.ts", "export declare const a: number;");
      const barDts = project.createSourceFile("/src/bar.d.ts", "export declare const b: number;");
      const bazDmts = project.createSourceFile("/src/baz.d.mts", "export declare const c: number;");
      pendingQux.move("/src/qux.d.cts");

      expect(consumer.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
        fooDts.getFilePath(),
        barDts.getFilePath(),
        bazDmts.getFilePath(),
        pendingQux.getFilePath(),
      ].sort());
    });

    it("should resolve unresolved specifiers using moduleSuffixes with explicit and implicit extensions", () => {
      // dot-prefixed moduleSuffixes
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            moduleSuffixes: [".ios", ""],
          },
        });
        const consumer = project.createSourceFile("/src/consumer.ts", `import { x } from "./foo.js";`);
        const pending = project.createSourceFile("/tmp/foo.ios.ts", "export const x = 1;");
        expect(consumer.getReferencedSourceFiles()).to.deep.equal([]);

        pending.move("/src/foo.ios.ts");
        expect(consumer.getReferencedSourceFiles()).to.deep.equal([pending]);
        expect(pending.getReferencingSourceFiles()).to.deep.equal([consumer]);
      }

      // non-dot moduleSuffixes
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            moduleSuffixes: ["-ios", ""],
          },
        });
        const consumer = project.createSourceFile(
          "/src/consumer.ts",
          `import { x } from "./foo.js";\nimport { y } from "./bar";\n`,
        );
        const pendingFoo = project.createSourceFile("/tmp/foo-ios.ts", "export const x = 1;");
        expect(consumer.getReferencedSourceFiles()).to.deep.equal([]);

        pendingFoo.move("/src/foo-ios.ts");
        const barIos = project.createSourceFile("/src/bar-ios.ts", "export const y = 2;");
        expect(consumer.getReferencedSourceFiles().map(f => f.getFilePath()).sort())
          .to.deep.equal(["/src/bar-ios.ts", "/src/foo-ios.ts"]);
        expect(barIos.getReferencingSourceFiles()).to.deep.equal([consumer]);
      }
    });

    it("should refresh references on a same-directory rename when a custom resolution host is used", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        resolutionHost: () => ({
          resolveModuleName: ({ moduleName, containingFile }) => {
            if (moduleName === "virtual:by-name" && containingFile.endsWith("/renamed.ts"))
              return { resolvedFileName: "/dir/target.ts" };
            return undefined;
          },
        }),
      });
      const target = project.createSourceFile("/dir/target.ts", "export const x = 1;");
      const importer = project.createSourceFile("/dir/original.ts", `import { x } from "virtual:by-name";`);

      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);

      importer.move("/dir/renamed.ts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);
    });

    it("should refresh referencing files when a moved file changes extension", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const target = project.createSourceFile("/b.ts", "export const b = 1;");
      const importer = project.createSourceFile("/a.ts", `import { b } from "./b";`);

      expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);

      target.move("/b.mts");
      expect(importer.getReferencedSourceFiles()).to.deep.equal([]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([]);
    });

    it("should detect declaration and arbitrary extension transitions when moving a file", () => {
      // .d.css.ts -> .ts (FileUtils.getExtension returns ".ts" for both)
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            allowArbitraryExtensions: true,
          },
        });
        project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
        const target = project.createSourceFile("/b.d.css.ts", "export declare const b: number;");
        const importer = project.createSourceFile("/a.ts", `import { b } from "./b.css";`);

        expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
        expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);

        target.move("/b.ts");
        expect(importer.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("./b");
        expect(importer.getReferencedSourceFiles()).to.deep.equal([]);
        expect(target.getReferencingSourceFiles()).to.deep.equal([]);
      }

      // .ts -> .d.mts
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
          },
        });
        const target = project.createSourceFile("/b.ts", "export const b = 1;");
        const importer = project.createSourceFile("/a.ts", `import { b } from "./b";`);

        expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);

        target.move("/b.d.mts");
        expect(importer.getReferencedSourceFiles()).to.deep.equal([]);
        expect(target.getReferencingSourceFiles()).to.deep.equal([]);
      }
    });

    it("should refresh referencing files when a moved file changes impliedNodeFormat", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      project.getFileSystem().writeFileSync("/package.json", `{ "type": "commonjs" }`);
      project.getFileSystem().writeFileSync("/esm/package.json", `{ "type": "module" }`);
      const target = project.createSourceFile("/b.ts", "export const b = 1;");
      const importer = project.createSourceFile("/a.ts", `import { b } from "./b";`);

      expect(importer.getReferencedSourceFiles()).to.deep.equal([target]);
      expect(target.getReferencingSourceFiles()).to.deep.equal([importer]);

      let importerRefreshed = false;
      const origRefresh = importer._referenceContainer.refresh.bind(importer._referenceContainer);
      importer._referenceContainer.refresh = () => {
        importerRefreshed = true;
        origRefresh();
      };

      target.move("/esm/b.ts");
      expect(importer.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("./esm/b");
      importer.getReferencedSourceFiles();
      expect(importerRefreshed).to.be.true;
    });

    it("should track modifications to other files made inside an onModified listener during move", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", "export const a = 1;");
      const fileB = project.createSourceFile("/b.ts", "export const b = 2;");
      const fileC = project.createSourceFile("/c.ts", "export const c = 3;");

      expect(fileB.getReferencedSourceFiles()).to.deep.equal([]);

      let ran = false;
      fileA.onModified(() => {
        if (!ran) {
          ran = true;
          fileB.addImportDeclaration({ moduleSpecifier: "./c", namedImports: ["c"] });
        }
      });

      fileA.move("/moved/a.ts");
      expect(fileB.getReferencedSourceFiles()).to.deep.equal([fileC]);
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([fileB]);
    });

    it("should track secondary edits to the moved file made inside its own onModified listener during move", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", "export const a = 1;");
      const fileC = project.createSourceFile("/c.ts", "export const c = 3;");

      expect(fileA.getReferencedSourceFiles()).to.deep.equal([]);

      let ran = false;
      fileA.onModified(() => {
        if (!ran) {
          ran = true;
          fileA.addImportDeclaration({ moduleSpecifier: "../c", namedImports: ["c"] });
        }
      });

      fileA.move("/moved/a.ts");
      expect(fileA.getReferencedSourceFiles()).to.deep.equal([fileC]);
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([fileA]);
    });

    it("should re-resolve bare imports across node_modules on a case-insensitive file system", () => {
      const host = new InMemoryFileSystemHost();
      host.isCaseSensitive = () => false;
      const project = new Project({ fileSystem: host });
      host.writeFileSync("/PkgA/node_modules/dep/index.d.ts", "export const depA = 1;");
      host.writeFileSync("/PkgB/node_modules/dep/index.d.ts", "export const depB = 2;");
      const file = project.createSourceFile("/PkgA/file.ts", `import { depA } from "dep";`);

      expect(file.getReferencedSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/PkgA/node_modules/dep/index.d.ts"]);

      file.move("/PkgB/file.ts");
      expect(file.getReferencedSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/PkgB/node_modules/dep/index.d.ts"]);
    });

    describe("paths module specifiers (issue #837)", () => {
      it("should update paths-aliased specifiers across import, export, dynamic import, import-equals, require, and import-type forms", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            allowJs: true,
            noEmit: true,
            paths: {
              "@components/*": ["./components/*"],
            },
          },
        });

        const component = project.createSourceFile(
          "/components/ExampleComponent.ts",
          "export interface Props { id: number; }\nexport default function ExampleComponent() {}\nexport const helper = 1;",
        );
        const sideEffectScript = project.createSourceFile("/components/init.ts", `console.log("init");`);
        const consumer = project.createSourceFile(
          "/pages/Home.ts",
          `import ExampleComponent, { helper } from "@components/ExampleComponent";\n`
            + `import * as ns from '@components/ExampleComponent';\n`
            + `import "@components/init";\n`
            + `export { helper as exportedHelper } from "@components/ExampleComponent";\n`
            + `export * from '@components/ExampleComponent';\n`
            + `import eq = require("@components/ExampleComponent");\n`
            + `export type T = import("@components/ExampleComponent").Props;\n`
            + `export const load = () => import('@components/ExampleComponent');\n`
            + `export { ExampleComponent, helper, ns, eq };`,
        );
        const jsConsumer = project.createSourceFile(
          "/pages/legacy.js",
          `const mod = require("@components/ExampleComponent");\nmodule.exports = mod;`,
        );

        component.move("/components/ui/NewExample.ts");
        sideEffectScript.move("/components/bootstrap/init.ts");

        expect(consumer.getFullText()).to.equal(
          `import ExampleComponent, { helper } from "@components/ui/NewExample";\n`
            + `import * as ns from '@components/ui/NewExample';\n`
            + `import "@components/bootstrap/init";\n`
            + `export { helper as exportedHelper } from "@components/ui/NewExample";\n`
            + `export * from '@components/ui/NewExample';\n`
            + `import eq = require("@components/ui/NewExample");\n`
            + `export type T = import("@components/ui/NewExample").Props;\n`
            + `export const load = () => import('@components/ui/NewExample');\n`
            + `export { ExampleComponent, helper, ns, eq };`,
        );
        expect(jsConsumer.getFullText()).to.equal(
          `const mod = require("@components/ui/NewExample");\nmodule.exports = mod;`,
        );
        expect(component.getReferencingSourceFiles().map(f => f.getFilePath()).sort())
          .to.deep.equal(["/pages/Home.ts", "/pages/legacy.js"]);
        expect(sideEffectScript.getReferencingSourceFiles()).to.deep.equal([consumer]);
      });

      it("should update root wildcard paths specifiers with moveToDirectory while preserving relative imports", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "Root/*": ["./*"],
            },
          },
        });

        const fileAtRoot = project.createSourceFile("a.ts", "export function foo() {}");
        const fileAtNestedFolder = project.createSourceFile("nested/deep/a.ts", "export function nested() {}");
        const relImportRoot = project.createSourceFile("b.ts", `import { foo } from "./a";`);
        const relImportFolder = project.createSourceFile("/b/b.ts", `import { foo } from "../a";`);
        const aliasImport = project.createSourceFile("c.ts", `import { foo } from "Root/a";`);
        const aliasExport = project.createSourceFile("d.ts", `export { foo } from "Root/a";`);
        const aliasImportFolder = project.createSourceFile("/c/c.ts", `import { foo } from "Root/a";`);
        const aliasToNestedFolder = project.createSourceFile("/d/d.ts", `import { nested } from "Root/nested/deep/a";`);

        const dir = project.createDirectory("./a");
        const deepDir = project.createDirectory("./nested/deep/deeper");
        fileAtRoot.moveToDirectory(dir);
        fileAtNestedFolder.moveToDirectory(deepDir);

        expect(relImportRoot.getFullText()).to.equal(`import { foo } from "./a/a";`);
        expect(relImportFolder.getFullText()).to.equal(`import { foo } from "../a/a";`);
        expect(aliasImport.getFullText()).to.equal(`import { foo } from "Root/a/a";`);
        expect(aliasExport.getFullText()).to.equal(`export { foo } from "Root/a/a";`);
        expect(aliasImportFolder.getFullText()).to.equal(`import { foo } from "Root/a/a";`);
        expect(aliasToNestedFolder.getFullText()).to.equal(`import { nested } from "Root/nested/deep/deeper/a";`);
      });

      it("should resolve paths relative to tsconfig.json without baseUrl, extended tsconfig, programmatic tsConfigFilePath, and cwd", () => {
        // tsconfig.json without baseUrl
        {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.writeFileSync(
            "/repo/src/tsconfig.json",
            JSON.stringify({
              compilerOptions: {
                paths: { "@components/*": ["./components/*"] },
              },
              include: ["./**/*.ts"],
            }),
          );
          fileSystem.writeFileSync("/repo/src/components/Button.ts", "export const Button = 1;");
          fileSystem.writeFileSync("/repo/src/app.ts", `import { Button } from "@components/Button"; export { Button };`);

          const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
          const button = project.getSourceFileOrThrow("/repo/src/components/Button.ts");
          const app = project.getSourceFileOrThrow("/repo/src/app.ts");
          button.move("/repo/src/components/ui/Button.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button"; export { Button };`);
        }

        // extended tsconfig.base.json in a parent directory
        {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.writeFileSync(
            "/repo/tsconfig.base.json",
            JSON.stringify({
              compilerOptions: {
                paths: { "@components/*": ["./src/components/*"] },
              },
            }),
          );
          fileSystem.writeFileSync(
            "/repo/src/tsconfig.json",
            JSON.stringify({
              extends: "../tsconfig.base.json",
              include: ["./**/*.ts"],
            }),
          );
          fileSystem.writeFileSync("/repo/src/components/Button.ts", "export const Button = 1;");
          fileSystem.writeFileSync("/repo/src/app.ts", `import { Button } from "@components/Button"; export { Button };`);

          const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
          const button = project.getSourceFileOrThrow("/repo/src/components/Button.ts");
          const app = project.getSourceFileOrThrow("/repo/src/app.ts");
          button.move("/repo/src/components/ui/Button.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button"; export { Button };`);
        }

        // programmatic compilerOptions.paths with tsConfigFilePath
        {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
          fileSystem.writeFileSync("/repo/src/components/Button.ts", "export const Button = 1;");
          fileSystem.writeFileSync("/repo/src/app.ts", `import { Button } from "@components/Button"; export { Button };`);

          const project = new Project({
            fileSystem,
            tsConfigFilePath: "/repo/src/tsconfig.json",
            compilerOptions: { paths: { "@components/*": ["./components/*"] } },
            skipLoadingLibFiles: true,
          });
          const button = project.getSourceFileOrThrow("/repo/src/components/Button.ts");
          const app = project.getSourceFileOrThrow("/repo/src/app.ts");
          button.move("/repo/src/components/ui/Button.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button"; export { Button };`);
        }

        // tsconfig.json with paths pointing into ./src/components/*
        {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.writeFileSync(
            "/repo/tsconfig.json",
            JSON.stringify({
              compilerOptions: {
                paths: { "~/*": ["./src/components/*"] },
              },
              include: ["./src/**/*.ts"],
            }),
          );
          fileSystem.writeFileSync("/repo/src/components/Button.ts", "export const Button = 1;");
          fileSystem.writeFileSync("/repo/src/app.ts", `import { Button } from "~/Button"; export { Button };`);

          const project = new Project({ fileSystem, tsConfigFilePath: "/repo/tsconfig.json", skipLoadingLibFiles: true });
          const button = project.getSourceFileOrThrow("/repo/src/components/Button.ts");
          const app = project.getSourceFileOrThrow("/repo/src/app.ts");
          button.move("/repo/src/components/ui/Button.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "~/ui/Button"; export { Button };`);
        }

        // fallback to current working directory when neither baseUrl nor tsconfig is set
        {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.getCurrentDirectory = () => "/workspace";
          const project = new Project({
            fileSystem,
            compilerOptions: { paths: { "@components/*": ["./src/components/*"] } },
            skipLoadingLibFiles: true,
          });
          const button = project.createSourceFile("/workspace/src/components/Button.ts", "export const Button = 1;");
          const app = project.createSourceFile("/workspace/src/app.ts", `import { Button } from "@components/Button"; export { Button };`);
          button.move("/workspace/src/components/ui/Button.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button"; export { Button };`);
        }
      });

      it("should not corrupt unrelated package or package.json imports/exports even when a catch-all '*' path mapping exists", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            pathsBasePath: "/base",
            paths: {
              "*": ["../src/*"],
            },
          },
        });
        const fs = project.getFileSystem();
        fs.writeFileSync(
          "/package.json",
          JSON.stringify({
            name: "my-pkg",
            imports: { "#internal": "./src/internal.ts" },
            exports: { "./public": "./src/public.ts" },
          }),
        );
        fs.writeFileSync("/node_modules/some-npm-pkg/index.d.ts", "export const pkgVal: number;");
        const npmFile = project.addSourceFileAtPath("/node_modules/some-npm-pkg/index.d.ts");
        const internalFile = project.createSourceFile("/src/internal.ts", "export const internalVal = 3;");
        const publicFile = project.createSourceFile("/src/public.ts", "export const publicVal = 4;");
        const srcFile = project.createSourceFile("/src/local.ts", "export const localVal = 2;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import React from "react";\n`
            + `import { pkgVal } from "some-npm-pkg";\n`
            + `import { internalVal } from "#internal";\n`
            + `import { publicVal } from "my-pkg/public";\n`
            + `import { localVal } from "local";\n`
            + `export { React, pkgVal, internalVal, publicVal, localVal };`,
        );

        srcFile.move("/src/nested/local.ts");
        internalFile.move("/src/nested/internal.ts");
        publicFile.move("/src/nested/public.ts");
        npmFile.move("/node_modules/some-npm-pkg/renamed.d.ts");

        expect(app.getFullText()).to.equal(
          `import React from "react";\n`
            + `import { pkgVal } from "some-npm-pkg";\n`
            + `import { internalVal } from "#internal";\n`
            + `import { publicVal } from "my-pkg/public";\n`
            + `import { localVal } from "nested/local";\n`
            + `export { React, pkgVal, internalVal, publicVal, localVal };`,
        );
      });

      it("should handle exact path aliases when moving to another alias or falling back to relative", () => {
        // exact alias moving to another matching alias
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              paths: {
                "@config": ["./src/config.ts"],
                "@utils": ["./src/utils/index.ts"],
                "@/*": ["./src/*"],
              },
            },
          });
          const config = project.createSourceFile("/src/config.ts", "export const cfg = 1;");
          const utils = project.createSourceFile("/src/utils/index.ts", "export const u = 2;");
          const app = project.createSourceFile(
            "/src/app.ts",
            `import { cfg } from "@config";\nimport { u } from "@utils";\nexport { cfg, u };`,
          );

          config.move("/src/settings/config.ts");
          utils.move("/src/shared/utils/index.ts");

          expect(app.getFullText()).to.equal(
            `import { cfg } from "@/settings/config";\nimport { u } from "@/shared/utils";\nexport { cfg, u };`,
          );
          expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort())
            .to.deep.equal(["/src/settings/config.ts", "/src/shared/utils/index.ts"]);
        }

        // exact alias moving outside all paths aliases -> relative fallback
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              paths: {
                "@config": ["./src/config.ts"],
              },
            },
          });
          const config = project.createSourceFile("/src/config.ts", "export const cfg = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { cfg } from "@config";`);

          config.move("/other/config.ts");
          expect(app.getFullText()).to.equal(`import { cfg } from "../other/config";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([config]);
        }

        // exact alias to a directory resolving index.ts
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              paths: {
                "@utils": ["./src/utils"],
                "@/*": ["./src/*"],
              },
            },
          });
          const utilsIndex = project.createSourceFile("/src/utils/index.ts", "export const u = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { u } from "@utils";`);

          utilsIndex.move("/src/utils/main.ts");
          expect(app.getFullText()).to.equal(`import { u } from "@/utils/main";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([utilsIndex]);
        }

        // moving a file into an exact alias prefers exact alias over wildcard
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              paths: {
                "@legacy/*": ["./src/legacy/*"],
                "@/*": ["./src/*"],
                "@config": ["./src/config.ts"],
              },
            },
          });
          const legacyConfig = project.createSourceFile("/src/legacy/config.ts", "export const cfg = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { cfg } from "@legacy/config";`);

          legacyConfig.move("/src/config.ts");
          expect(app.getFullText()).to.equal(`import { cfg } from "@config";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([legacyConfig]);
        }
      });

      it("should support prefix/suffix wildcard patterns and substitutions with explicit extensions", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "prefix/*/suffix": ["./src/*/impl"],
              "@*/utils": ["./packages/*/src/utils/index.ts"],
              "@typed/*": ["./src/typed/*.ts"],
              "@/*": ["./src/*"],
            },
          },
        });
        const impl = project.createSourceFile("/src/foo/impl.ts", "export const impl = 1;");
        const pkgUtils = project.createSourceFile("/packages/core/src/utils/index.ts", "export const u = 2;");
        const typed = project.createSourceFile("/src/typed/a.ts", "export const t = 3;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { impl } from "prefix/foo/suffix";\n`
            + `import { u } from "@core/utils";\n`
            + `import { t } from "@typed/a";\n`
            + `export { impl, u, t };`,
        );

        impl.move("/src/bar/impl.ts");
        pkgUtils.move("/packages/ui/src/utils/index.ts");
        typed.move("/src/typed/nested/b.ts");

        expect(app.getFullText()).to.equal(
          `import { impl } from "prefix/bar/suffix";\n`
            + `import { u } from "@ui/utils";\n`
            + `import { t } from "@typed/nested/b";\n`
            + `export { impl, u, t };`,
        );

        // moving out of the suffix pattern switches to another matching alias
        impl.move("/src/bar/other.ts");
        expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("@/bar/other");
      });

      it("should support multiple fallback targets and avoid shadowed substitutions", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@/*": ["./src/*", "./generated/*"],
            },
          },
        });
        const existingSrcBar = project.createSourceFile("/src/bar.ts", "export const x = 'src';");
        const genFoo = project.createSourceFile("/generated/foo.ts", "export const x = 'gen';");
        const app = project.createSourceFile("/src/app.ts", `import { x } from "@/foo"; export { x };`);

        expect(app.getReferencedSourceFiles()).to.deep.equal([genFoo]);

        // moving within the second fallback target
        genFoo.move("/generated/nested/foo.ts");
        expect(app.getFullText()).to.equal(`import { x } from "@/nested/foo"; export { x };`);
        expect(app.getReferencedSourceFiles()).to.deep.equal([genFoo]);

        // moving to a path shadowed by an earlier fallback target (/src/bar.ts) falls back to relative
        genFoo.move("/generated/bar.ts");
        expect(app.getFullText()).to.equal(`import { x } from "../generated/bar"; export { x };`);
        expect(app.getReferencedSourceFiles()).to.deep.equal([genFoo]);
        expect(existingSrcBar.getReferencingSourceFiles()).to.deep.equal([]);
      });

      it("should preserve current alias, pick most specific alias when switching, avoid pattern shadowing, and fall back to relative", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@/*": ["./src/*"],
              "@components/*": ["./src/components/*"],
              "@legacy/*": ["./src/legacy/*"],
              "@/special/*": ["./other/*"],
            },
          },
        });
        const comp = project.createSourceFile("/src/components/Button.ts", "export const Button = 1;");
        const util = project.createSourceFile("/src/utils/util.ts", "export const util = 2;");
        const legacy = project.createSourceFile("/src/legacy/Card.ts", "export const Card = 3;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { Button } from "@components/Button";\n`
            + `import { util } from "@/utils/util";\n`
            + `import { Card } from "@legacy/Card";\n`
            + `export { Button, util, Card };`,
        );

        // preserves current alias when destination still falls under it
        comp.move("/src/components/ui/Button.ts");
        // preserves current "@/*" alias even though "@components/*" also covers /src/components/util.ts
        util.move("/src/components/util.ts");
        // switches to most specific matching alias "@components/*" instead of broader "@/*"
        legacy.move("/src/components/Card.ts");

        expect(app.getFullText()).to.equal(
          `import { Button } from "@components/ui/Button";\n`
            + `import { util } from "@/components/util";\n`
            + `import { Card } from "@components/Card";\n`
            + `export { Button, util, Card };`,
        );

        // moving into a path where "@/special/util" would be shadowed by "@/special/*" -> "./other/*" falls back to relative
        util.move("/src/special/util.ts");
        expect(app.getImportDeclarations()[1].getModuleSpecifierValue()).to.equal("./special/util");
        expect(app.getImportDeclarations()[1].getModuleSpecifierSourceFile()).to.equal(util);

        // moving outside all paths aliases falls back to relative
        comp.move("/outside/Button.ts");
        expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("../outside/Button");
        expect(app.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(comp);
      });

      it("should keep paths-aliased imports inside a moved or copied file while updating relative imports and self-imports", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@shared/*": ["./src/shared/*"],
              "@app/*": ["./src/app/*"],
            },
          },
        });
        const shared = project.createSourceFile("/src/shared/util.ts", "export const util = 1;");
        const local = project.createSourceFile("/src/app/local.ts", "export const local = 2;");
        const page = project.createSourceFile(
          "/src/app/page.ts",
          `import { util } from "@shared/util";\n`
            + `import { local } from "./local";\n`
            + `import "@app/page";\n`
            + `export const page = util + local;`,
        );

        // copy should leave paths-aliased imports untouched and update relative imports
        const copied = page.copy("/src/app/copied/page.ts");
        expect(copied.getFullText()).to.equal(
          `import { util } from "@shared/util";\n`
            + `import { local } from "../local";\n`
            + `import "@app/page";\n`
            + `export const page = util + local;`,
        );
        copied.delete();

        // moving updates relative imports and self-import via paths, while keeping unchanged target paths import
        page.move("/src/app/nested/newPage.ts");
        expect(page.getFullText()).to.equal(
          `import { util } from "@shared/util";\n`
            + `import { local } from "../local";\n`
            + `import "@app/nested/newPage";\n`
            + `export const page = util + local;`,
        );
        expect(shared.getReferencingSourceFiles()).to.deep.equal([page]);
        expect(local.getReferencingSourceFiles()).to.deep.equal([page]);

        // moving self-importing file out of all paths aliases falls back to relative self-import
        page.move("/outside/standalone.ts");
        expect(page.getFullText()).to.equal(
          `import { util } from "@shared/util";\n`
            + `import { local } from "../src/app/local";\n`
            + `import "./standalone";\n`
            + `export const page = util + local;`,
        );
      });

      it("should preserve extensions and index styles across module resolutions and handle moduleSuffixes", () => {
        // NodeNext ESM with .js/.mjs/.ts extensions and exact alias fallback
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.NodeNext,
              moduleResolution: ModuleResolutionKind.NodeNext,
              allowImportingTsExtensions: true,
              noEmit: true,
              paths: {
                "@lib/*": ["./src/lib/*"],
                "@config": ["./src/config.ts"],
              },
            },
          });
          project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
          const fileA = project.createSourceFile("/src/lib/a.ts", "export const a = 1;");
          const fileB = project.createSourceFile("/src/lib/b.ts", "export const b = 2;");
          const indexFile = project.createSourceFile("/src/lib/card/index.ts", "export const card = 3;");
          const config = project.createSourceFile("/src/config.ts", "export const cfg = 4;");
          const importer = project.createSourceFile(
            "/src/main.ts",
            `import { a } from "@lib/a.js";\n`
              + `import { b } from "@lib/b.ts";\n`
              + `import { card } from "@lib/card/index.js";\n`
              + `import { cfg } from "@config";\n`
              + `export { a, b, card, cfg };`,
          );

          fileA.move("/src/lib/moved/a.mts");
          fileB.move("/src/lib/moved/b.tsx");
          indexFile.move("/src/lib/ui/card/index.ts");
          config.move("/src/lib/settings/config.ts");

          expect(importer.getFullText()).to.equal(
            `import { a } from "@lib/moved/a.mjs";\n`
              + `import { b } from "@lib/moved/b.tsx";\n`
              + `import { card } from "@lib/ui/card/index.js";\n`
              + `import { cfg } from "@lib/settings/config.js";\n`
              + `export { a, b, card, cfg };`,
          );
          const resolutionErrors = importer.getPreEmitDiagnostics()
            .map(d => d.getCode())
            .filter(code => code === 2307 || code === 2834 || code === 2835);
          expect(resolutionErrors).to.deep.equal([]);

          // moving out of all aliases in ESM keeps required extension on relative fallback
          config.move("/outside/config.ts");
          expect(importer.getImportDeclarations()[3].getModuleSpecifierValue()).to.equal("../outside/config.js");
          expect(importer.getImportDeclarations()[3].getModuleSpecifierSourceFile()).to.equal(config);
        }

        // Bundler index styles, arbitrary extensions, dotted filenames, and root index
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              allowArbitraryExtensions: true,
              noEmit: true,
              paths: {
                "@lib/*": ["./src/lib/*"],
              },
            },
          });
          const collapsedIdx = project.createSourceFile("/src/lib/card/index.ts", "export const card = 1;");
          const explicitIdx = project.createSourceFile("/src/lib/modal/index.ts", "export const modal = 2;");
          const dottedDirIdx = project.createSourceFile("/src/lib/foo.js/index.ts", "export const dotted = 3;");
          const dataJsonDts = project.createSourceFile("/src/lib/data.json.d.ts", "export declare const data: number;");
          const stylesCssDts = project.createSourceFile("/src/lib/styles.d.css.ts", "export declare const cls: string;");
          const importer = project.createSourceFile(
            "/src/main.ts",
            `import { card } from "@lib/card";\n`
              + `import { modal } from "@lib/modal/index";\n`
              + `import { dotted } from "@lib/foo.js";\n`
              + `import { data } from "@lib/data.json";\n`
              + `import { cls } from "@lib/styles.css";\n`
              + `export { card, modal, dotted, data, cls };`,
          );

          collapsedIdx.move("/src/lib/ui/card/index.ts");
          explicitIdx.move("/src/lib/ui/modal/index.ts");
          dottedDirIdx.move("/src/lib/ui/bar.js/index.ts");
          dataJsonDts.move("/src/lib/ui/data.json.d.ts");
          stylesCssDts.move("/src/lib/ui/styles.d.css.ts");

          expect(importer.getFullText()).to.equal(
            `import { card } from "@lib/ui/card";\n`
              + `import { modal } from "@lib/ui/modal/index";\n`
              + `import { dotted } from "@lib/ui/bar.js";\n`
              + `import { data } from "@lib/ui/data.json";\n`
              + `import { cls } from "@lib/ui/styles.css";\n`
              + `export { card, modal, dotted, data, cls };`,
          );

          // moving an index file to the alias root produces "@lib/index" rather than "@lib/"
          collapsedIdx.move("/src/lib/index.ts");
          expect(importer.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("@lib/index");
          expect(importer.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(collapsedIdx);
        }

        // Bundler index collapsing and resolveJsonModule
        {
          const bundlerProject = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              resolveJsonModule: true,
              paths: {
                "@lib/*": ["./src/lib/*"],
                "@data/*": ["./src/data/*"],
              },
            },
          });
          const card = bundlerProject.createSourceFile("/src/lib/card.ts", "export const card = 1;");
          const jsonFile = bundlerProject.createSourceFile("/src/data/config.json", `{ "a": 1 }`);
          const app = bundlerProject.createSourceFile(
            "/src/app.ts",
            `import { card } from "@lib/card";\nimport cfg from "@data/config.json";\nexport { card, cfg };`,
          );

          card.move("/src/lib/ui/card/index.ts");
          jsonFile.move("/src/data/v2/config.json");
          expect(app.getFullText()).to.equal(
            `import { card } from "@lib/ui/card/index";\nimport cfg from "@data/v2/config.json";\nexport { card, cfg };`,
          );

          card.move("/outside/card/index.ts");
          expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("../outside/card/index");
        }

        {
          const classicProject = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Classic,
              paths: {
                "@lib/*": ["./src/lib/*"],
              },
            },
          });
          const card = classicProject.createSourceFile("/src/lib/card.ts", "export const card = 1;");
          const app = classicProject.createSourceFile("/src/app.ts", `import { card } from "@lib/card";`);

          card.move("/src/lib/ui/card/index.ts");
          expect(app.getFullText()).to.equal(`import { card } from "@lib/ui/card/index";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([card]);
        }

        // moduleSuffixes preserved across paths move and relative fallback
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              moduleSuffixes: [".ios", ""],
              paths: {
                "@components/*": ["./src/components/*"],
              },
            },
          });
          const button = project.createSourceFile("/src/components/Button.ios.ts", "export const Button = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { Button } from "@components/Button";`);

          button.move("/src/components/ui/Button.ios.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([button]);

          button.move("/src/outside/Button.ios.ts");
          expect(app.getFullText()).to.equal(`import { Button } from "./outside/Button";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([button]);
        }
      });

      it("should support Windows backslash paths and case-insensitive file systems", () => {
        const host = new InMemoryFileSystemHost();
        host.isCaseSensitive = () => false;
        host.getCurrentDirectory = () => "C:/Repo";
        const project = new Project({
          fileSystem: host,
          compilerOptions: {
            pathsBasePath: ".\\Src",
            paths: {
              "@Components/*": [".\\Components\\*"],
            },
          },
        });
        const button = project.createSourceFile("C:/Repo/src/components/Button.ts", "export const Button = 1;");
        const app = project.createSourceFile("C:/Repo/src/App.ts", `import { Button } from "@Components/Button";`);

        button.move("C:/Repo/src/components/UI/Button.ts");
        expect(app.getFullText()).to.equal(`import { Button } from "@Components/UI/Button";`);
        expect(app.getReferencedSourceFiles()).to.deep.equal([button]);
      });

      it("should resolve an unresolved paths import when a file moves into place and update it on subsequent moves without redundant rebuilds", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@components/*": ["./src/components/*"],
              "@shared/*": ["./src/shared/*"],
            },
          },
        });
        const app = project.createSourceFile("/src/app.ts", `import { Button } from "@components/Button";`);
        const pending = project.createSourceFile("/tmp/Button.ts", "export const Button = 1;");
        expect(app.getReferencedSourceFiles()).to.deep.equal([]);

        // moving into the aliased path resolves the previously unresolved import
        pending.move("/src/components/Button.ts");
        expect(app.getReferencedSourceFiles()).to.deep.equal([pending]);
        expect(pending.getReferencingSourceFiles()).to.deep.equal([app]);

        const snapshotsBefore = project._context.compilerFactory.documentRegistry.snapshotsOpened;

        // sequential moves: within alias -> across aliases -> out to relative -> further relative move
        pending.move("/src/components/ui/Button.ts");
        expect(app.getFullText()).to.equal(`import { Button } from "@components/ui/Button";`);

        pending.move("/src/shared/Button.ts");
        expect(app.getFullText()).to.equal(`import { Button } from "@shared/Button";`);

        pending.move("/outside/Button.ts");
        expect(app.getFullText()).to.equal(`import { Button } from "../outside/Button";`);

        pending.move("/outside/nested/Button.ts");
        expect(app.getFullText()).to.equal(`import { Button } from "../outside/nested/Button";`);

        expect(app.getReferencedSourceFiles()).to.deep.equal([pending]);
        expect(pending.getReferencingSourceFiles()).to.deep.equal([app]);
        expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(snapshotsBefore);
      });

      it("should update paths-aliased specifiers with moveImmediately and moveImmediatelySync", async () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@components/*": ["./src/components/*"],
            },
          },
        });
        const file1 = project.createSourceFile("/src/components/One.ts", "export const one = 1;");
        const file2 = project.createSourceFile("/src/components/Two.ts", "export const two = 2;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { one } from "@components/One";\nimport { two } from "@components/Two";`,
        );
        project.saveSync();

        await file1.moveImmediately("/src/components/ui/One.ts");
        file2.moveImmediatelySync("/src/components/ui/Two.ts");

        expect(app.getFullText()).to.equal(
          `import { one } from "@components/ui/One";\nimport { two } from "@components/ui/Two";`,
        );
      });

      it("should update paths-aliased specifiers when moving with overwrite", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            paths: {
              "@app/*": ["./src/*"],
            },
          },
        });
        const fileA = project.createSourceFile("/src/a.ts", "export const x = 1;");
        const fileB = project.createSourceFile("/src/b.ts", "export const x = 2;");
        const consumer = project.createSourceFile(
          "/src/consumer.ts",
          `import { x as a } from "@app/a";\nimport { x as b } from "@app/b";`,
        );

        fileA.move("/src/b.ts", { overwrite: true });
        expect(fileB.wasForgotten()).to.be.true;
        expect(consumer.getFullText()).to.equal(
          `import { x as a } from "@app/b";\nimport { x as b } from "@app/b";`,
        );
        expect(consumer.getReferencedSourceFiles()).to.deep.equal([fileA]);
        expect(fileA.getReferencingSourceFiles()).to.deep.equal([consumer]);
      });

      it("should reject empty wildcards, respect blocking empty paths arrays, and preserve trailing-slash directory substitutions", () => {
        // empty wildcard: "@shared*" does not substitute `*` for "" in TypeScript
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              paths: {
                "@shared*": ["./src/shared*"],
              },
            },
          });
          const fileA = project.createSourceFile("/src/shared/a.ts", "export const a = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { a } from "@shared/a";`);

          fileA.move("/src/shared/index.ts");
          expect(app.getFullText()).to.equal(`import { a } from "@shared/index";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([fileA]);
        }

        // blocking empty substitution array shadows broader wildcard
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              paths: {
                "@app/blocked/*": [],
                "@app/*": ["./src/*"],
              },
            },
          });
          const util = project.createSourceFile("/src/util.ts", "export const u = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { u } from "@app/util";`);

          util.move("/src/blocked/util.ts");
          expect(app.getFullText()).to.equal(`import { u } from "./blocked/util";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([util]);
        }

        // trailing-slash substitution only matches directory index files
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              paths: {
                "@dirs/*": ["./src/dirs/*/"],
                "@/*": ["./src/*"],
              },
            },
          });
          const cardIndex = project.createSourceFile("/src/dirs/card/index.ts", "export const card = 1;");
          const other = project.createSourceFile("/src/other.ts", "export const other = 2;");
          const app = project.createSourceFile(
            "/src/app.ts",
            `import { card } from "@dirs/card";\nimport { other } from "@/other";\nexport { card, other };`,
          );

          // stays under @dirs/* when still a directory index
          cardIndex.move("/src/dirs/ui/index.ts");
          expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("@dirs/ui");
          expect(app.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(cardIndex);

          // leaves @dirs/* when no longer a directory index
          cardIndex.move("/src/dirs/button.ts");
          expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("@/dirs/button");
          expect(app.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(cardIndex);

          // moving a regular file into /src/dirs/ does not match trailing-slash @dirs/*
          other.move("/src/dirs/file.ts");
          expect(app.getImportDeclarations()[1].getModuleSpecifierValue()).to.equal("@/dirs/file");
          expect(app.getImportDeclarations()[1].getModuleSpecifierSourceFile()).to.equal(other);
        }

        // verified relative fallback beats unverified paths candidate (e.g. trailing-slash dir import in NodeNext ESM)
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.NodeNext,
              moduleResolution: ModuleResolutionKind.NodeNext,
              paths: {
                "@old": ["./src/old.ts"],
                "@dirs/*": ["./src/dirs/*/"],
              },
            },
          });
          project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
          const oldFile = project.createSourceFile("/src/old.ts", "export const x = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { x } from "@old";`);

          oldFile.move("/src/dirs/card/index.ts");
          expect(app.getFullText()).to.equal(`import { x } from "./dirs/card/index.js";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([oldFile]);
        }
      });

      it("should add required extensions when moving to .mts, .cts, .d.mts, .d.cts, or .json files", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            resolveJsonModule: true,
            paths: {
              "@lib/*": ["./src/lib/*"],
              "@data": ["./src/data.json"],
              "@/*": ["./src/*"],
            },
          },
        });
        const fileA = project.createSourceFile("/src/lib/a.ts", "export const a = 1;");
        const fileB = project.createSourceFile("/src/lib/b.ts", "export const b = 2;");
        const fileC = project.createSourceFile("/src/lib/c.ts", "export const c = 3;");
        const fileD = project.createSourceFile("/src/lib/d.ts", "export const d = 4;");
        const fileE = project.createSourceFile("/src/lib/e.ts", "export const e = 5;");
        const exactJson = project.createSourceFile("/src/data.json", `{ "k": 1 }`);
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { a } from "@lib/a";\n`
            + `import { b } from "@lib/b";\n`
            + `import { c } from "@lib/c";\n`
            + `import { d } from "@lib/d";\n`
            + `import e from "@lib/e";\n`
            + `import data from "@data";\n`
            + `export { a, b, c, d, e, data };`,
        );

        fileA.move("/src/lib/moved/a.mts");
        fileB.move("/src/lib/moved/b.cts");
        fileC.move("/src/lib/moved/c.d.mts");
        fileD.move("/src/lib/moved/d.d.cts");
        fileE.move("/src/lib/moved/e.json");
        exactJson.move("/src/moved/data.json");

        expect(app.getFullText()).to.equal(
          `import { a } from "@lib/moved/a.mjs";\n`
            + `import { b } from "@lib/moved/b.cjs";\n`
            + `import { c } from "@lib/moved/c.mjs";\n`
            + `import { d } from "@lib/moved/d.cjs";\n`
            + `import e from "@lib/moved/e.json";\n`
            + `import data from "@/moved/data.json";\n`
            + `export { a, b, c, d, e, data };`,
        );
        expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
          "/src/lib/moved/a.mts",
          "/src/lib/moved/b.cts",
          "/src/lib/moved/c.d.mts",
          "/src/lib/moved/d.d.cts",
          "/src/lib/moved/e.json",
          "/src/moved/data.json",
        ]);

        // relative fallback also preserves required extensions
        fileA.move("/outside/a.mts");
        exactJson.move("/outside/data.json");
        expect(app.getImportDeclarations()[0].getModuleSpecifierValue()).to.equal("../outside/a.mjs");
        expect(app.getImportDeclarations()[5].getModuleSpecifierValue()).to.equal("../outside/data.json");
        expect(app.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(fileA);
        expect(app.getImportDeclarations()[5].getModuleSpecifierSourceFile()).to.equal(exactJson);
      });

      it("should not rewrite NodeNext ESM package.json exports when an overlapping paths pattern fails ESM resolution", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            paths: {
              "my-pkg/*": ["./src/*"],
            },
          },
        });
        project.getFileSystem().writeFileSync(
          "/package.json",
          JSON.stringify({
            name: "my-pkg",
            type: "module",
            exports: {
              "./foo": "./src/foo.ts",
            },
          }),
        );
        const foo = project.createSourceFile("/src/foo.ts", "export const foo = 1;");
        const bar = project.createSourceFile("/src/bar.ts", "export const bar = 2;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { foo } from "my-pkg/foo";\nimport { bar } from "my-pkg/bar.js";\nexport { foo, bar };`,
        );

        expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal(["/src/bar.ts", "/src/foo.ts"]);

        foo.move("/src/moved/foo.ts");
        bar.move("/src/moved/bar.ts");

        // "my-pkg/foo" resolved via package.json exports (not paths), so it must stay untouched
        expect(app.getFullText()).to.equal(
          `import { foo } from "my-pkg/foo";\nimport { bar } from "my-pkg/moved/bar.js";\nexport { foo, bar };`,
        );
        expect(app.getReferencedSourceFiles()).to.deep.equal([bar]);
      });

      it("should match explicit-extension substitutions (.js/.jsx) and moduleSuffixes without empty string", () => {
        // .ts/.tsx imports moving into .js/.jsx explicit-extension substitutions
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              allowImportingTsExtensions: true,
              noEmit: true,
              paths: {
                "@legacy/*": ["./src/legacy/*"],
                "@js/*": ["./src/js/*.js"],
                "@jsx/*": ["./src/jsx/*.jsx"],
              },
            },
          });
          const fileA = project.createSourceFile("/src/legacy/a.ts", "export const a = 1;");
          const comp = project.createSourceFile("/src/legacy/comp.tsx", "export const comp = 2;");
          const app = project.createSourceFile(
            "/src/app.ts",
            `import { a } from "@legacy/a.ts";\nimport { comp } from "@legacy/comp.tsx";\nexport { a, comp };`,
          );

          fileA.move("/src/js/a.ts");
          comp.move("/src/jsx/comp.tsx");

          expect(app.getFullText()).to.equal(
            `import { a } from "@js/a";\nimport { comp } from "@jsx/comp";\nexport { a, comp };`,
          );
          expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
            "/src/js/a.ts",
            "/src/jsx/comp.tsx",
          ]);
        }

        // moduleSuffixes without "" across exact alias, explicit-extension substitution, wildcard alias, and relative fallback
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              module: ModuleKind.ESNext,
              moduleResolution: ModuleResolutionKind.Bundler,
              moduleSuffixes: [".ios"],
              paths: {
                "@exact": ["./src/old.ts"],
                "@js/*": ["./src/js/*.js"],
                "@app/*": ["./src/app/*"],
              },
            },
          });
          const btn = project.createSourceFile("/src/old.ios.ts", "export const btn = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { btn } from "@exact";`);

          btn.move("/src/js/btn.ios.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "@js/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          btn.move("/src/app/btn.ios.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "@app/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          btn.move("/outside/btn.ios.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "../outside/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);
        }
      });

      it("should update leading-slash paths aliases while leaving non-aliased absolute paths untouched", () => {
        // leading-slash paths patterns like "/*" and "/components/*"
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              moduleResolution: ModuleResolutionKind.Bundler,
              paths: {
                "/*": ["./src/*"],
                "/components/*": ["./src/components/*"],
                "@utils/*": ["./src/utils/*"],
              },
            },
          });
          const btn = project.createSourceFile("/src/components/btn.ts", "export const btn = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { btn } from "/components/btn";`);

          btn.move("/src/components/ui/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "/components/ui/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          // switching from a leading-slash alias to a non-leading-slash alias
          btn.move("/src/utils/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "@utils/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          // switching back to a leading-slash alias and to the root "/*" alias
          btn.move("/src/components/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "/components/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          btn.move("/src/shared/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "/shared/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          // stays on the current "/*" alias when moving to another directory under ./src/*
          btn.move("/src/utils/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "/utils/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);

          btn.move("/outside/btn.ts");
          expect(app.getFullText()).to.equal(`import { btn } from "../outside/btn";`);
          expect(app.getReferencedSourceFiles()).to.deep.equal([btn]);
        }

        // catch-all "*" paths must not rewrite filesystem-absolute imports
        {
          const project = new Project({
            useInMemoryFileSystem: true,
            compilerOptions: {
              moduleResolution: ModuleResolutionKind.Node10,
              paths: {
                "*": ["./*"],
              },
            },
          });
          const target = project.createSourceFile("/abs/target.ts", "export const x = 1;");
          const app = project.createSourceFile("/src/app.ts", `import { x } from "/abs/target";`);

          target.move("/abs/moved.ts");
          expect(app.getFullText()).to.equal(`import { x } from "/abs/target";`);
        }
      });

      it("should fall back to explicit index specifier under Node10 when collapsed directory path is shadowed", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            moduleResolution: ModuleResolutionKind.Node10,
            paths: {
              "@/*": ["./src/*"],
            },
          },
        });
        const shadowingFile = project.createSourceFile("/outside/sub.ts", "export const x = 0;");
        const target = project.createSourceFile("/src/old/mod.ts", "export const x = 1;");
        const explicitTarget = project.createSourceFile("/src/old/index.ts", "export const y = 2;");
        const app = project.createSourceFile(
          "/src/app.ts",
          `import { x } from "@/old/mod";\nimport { y } from "@/old/index";\nexport { x, y };`,
        );

        target.move("/outside/sub/index.ts");
        explicitTarget.move("/outside/clean/index.ts");

        expect(app.getFullText()).to.equal(
          `import { x } from "../outside/sub/index";\nimport { y } from "../outside/clean/index";\nexport { x, y };`,
        );
        expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
          "/outside/clean/index.ts",
          "/outside/sub/index.ts",
        ]);
        expect(app.getReferencedSourceFiles()).to.not.include(shadowingFile);
      });

      it("should preserve explicit index and extension style with moduleSuffixes", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            moduleResolution: ModuleResolutionKind.Bundler,
            moduleSuffixes: [".ios", ""],
            paths: {
              "@/*": ["./src/*"],
            },
          },
        });
        const mod = project.createSourceFile("/src/foo/index.ios.ts", "export const a = 1, b = 2, c = 3, d = 4;");
        const dirNamedIndex = project.createSourceFile("/src/index/index.ts", "export const z = 5;");
        const app = project.createSourceFile(
          "/src/app.ts",
          [
            `import { a } from "@/foo/index.ios.js";`,
            `import { b } from "@/foo/index.ios";`,
            `import { c } from "@/foo/index.js";`,
            `import { d } from "@/foo";`,
            `import { z } from "@/index";`,
            `export { a, b, c, d, z };`,
          ].join("\n"),
        );

        mod.move("/src/bar/index.ios.ts");
        dirNamedIndex.move("/src/other/index.ts");
        expect(app.getFullText()).to.equal([
          `import { a } from "@/bar/index.ios.js";`,
          `import { b } from "@/bar/index.ios";`,
          `import { c } from "@/bar/index.js";`,
          `import { d } from "@/bar";`,
          `import { z } from "@/other";`,
          `export { a, b, c, d, z };`,
        ].join("\n"));
        expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
          "/src/bar/index.ios.ts",
          "/src/other/index.ts",
        ]);

        mod.move("/src/baz/item.ios.ts");
        expect(app.getFullText()).to.equal([
          `import { a } from "@/baz/item.ios.js";`,
          `import { b } from "@/baz/item.ios";`,
          `import { c } from "@/baz/item.js";`,
          `import { d } from "@/baz/item";`,
          `import { z } from "@/other";`,
          `export { a, b, c, d, z };`,
        ].join("\n"));
        expect(app.getReferencedSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal([
          "/src/baz/item.ios.ts",
          "/src/other/index.ts",
        ]);
      });

      it("should keep verification caching isolated across CJS and ESM importers referencing the same moved file", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            paths: {
              "@/*": ["./src/*"],
            },
          },
        });
        project.createSourceFile("/src/cjs/package.json", `{ "type": "commonjs" }`);
        project.createSourceFile("/src/esm/package.json", `{ "type": "module" }`);
        const target = project.createSourceFile("/src/old/target.ts", "export const x = 1;");
        const cjsImporter1 = project.createSourceFile("/src/cjs/a.ts", `import { x } from "@/old/target";\nexport { x };`);
        const cjsImporter2 = project.createSourceFile("/src/cjs/b.ts", `import { x } from "@/old/target";\nexport { x };`);
        const esmImporter1 = project.createSourceFile("/src/esm/a.ts", `import { x } from "@/old/target.js";\nexport { x };`);
        const esmImporter2 = project.createSourceFile("/src/esm/b.ts", `import { x } from "@/old/target.js";\nexport { x };`);

        target.move("/src/new/target.ts");

        expect(cjsImporter1.getFullText()).to.equal(`import { x } from "@/new/target";\nexport { x };`);
        expect(cjsImporter2.getFullText()).to.equal(`import { x } from "@/new/target";\nexport { x };`);
        expect(esmImporter1.getFullText()).to.equal(`import { x } from "@/new/target.js";\nexport { x };`);
        expect(esmImporter2.getFullText()).to.equal(`import { x } from "@/new/target.js";\nexport { x };`);
        expect(cjsImporter1.getReferencedSourceFiles()).to.deep.equal([target]);
        expect(cjsImporter2.getReferencedSourceFiles()).to.deep.equal([target]);
        expect(esmImporter1.getReferencedSourceFiles()).to.deep.equal([target]);
        expect(esmImporter2.getReferencedSourceFiles()).to.deep.equal([target]);
      });

      it("should update JSDoc @import specifiers when moving the target file or the importing JS file", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
        const bar = project.createSourceFile("/bar.ts", "export interface Foo {}");
        const jsFile = project.createSourceFile("/a.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);
        const jsOnlyFile = project.createSourceFile("/only.js", `/** @import { Foo } from "./bar" */`);

        bar.move("/sub/bar.ts");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "./sub/bar" */\nconst x = 1;`);
        expect(jsOnlyFile.getFullText()).to.equal(`/** @import { Foo } from "./sub/bar" */`);

        // consecutive move verifies reference tracking stays synchronized
        bar.move("/models/baz.ts");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "./models/baz" */\nconst x = 1;`);
        expect(jsOnlyFile.getFullText()).to.equal(`/** @import { Foo } from "./models/baz" */`);

        jsFile.move("/nested/a.js");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "../models/baz" */\nconst x = 1;`);
      });

      it("should update JSDoc @import specifiers across consecutive moves when wrapped without parsed tokens", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
        const bar = project.createSourceFile("/bar.ts", "export interface Foo {}");
        const jsFile = project.createSourceFile("/a.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);
        const jsOnlyFile = project.createSourceFile("/only.js", `/** @import { Foo } from "./bar" */`);

        const stmt = jsFile.getVariableStatements()[0];
        const tag = stmt.getJsDocs()[0].getTags()[0] as JSDocImportTag;
        const onlyTag = jsOnlyFile.getImportStringLiterals()[0].getParentOrThrow() as JSDocImportTag;
        expect(ExtendedParser.hasParsedTokens(stmt.compilerNode)).to.be.false;

        bar.move("/sub/bar.ts");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "./sub/bar" */\nconst x = 1;`);
        expect(jsOnlyFile.getFullText()).to.equal(`/** @import { Foo } from "./sub/bar" */`);
        expect(tag.getModuleSpecifierValue()).to.equal("./sub/bar");
        expect(onlyTag.getModuleSpecifierValue()).to.equal("./sub/bar");

        bar.move("/models/very-long-target-name.ts");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "./models/very-long-target-name" */\nconst x = 1;`);
        expect(jsOnlyFile.getFullText()).to.equal(`/** @import { Foo } from "./models/very-long-target-name" */`);
        expect(tag.getModuleSpecifierValue()).to.equal("./models/very-long-target-name");
        expect(onlyTag.getModuleSpecifierValue()).to.equal("./models/very-long-target-name");

        jsFile.move("/nested/a.js");
        expect(jsFile.getFullText()).to.equal(`/** @import { Foo } from "../models/very-long-target-name" */\nconst x = 1;`);
        expect(tag.getModuleSpecifierValue()).to.equal("../models/very-long-target-name");
        expect(jsFile.getReferencedSourceFiles()).to.deep.equal([bar]);
        expect(bar.getReferencingSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal(["/nested/a.js", "/only.js"]);
      });

      it("should update JSDoc @import specifiers with NodeNext extensions and tsconfig paths when moving", () => {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: {
            allowJs: true,
            module: ModuleKind.NodeNext,
            moduleResolution: ModuleResolutionKind.NodeNext,
            paths: {
              "@models/*": ["./models/*"],
            },
          },
          skipLoadingLibFiles: true,
        });
        project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
        const relTarget = project.createSourceFile("/bar.ts", "export interface Foo {}");
        const pathTarget = project.createSourceFile("/models/user.ts", "export interface User {}");
        const jsFile = project.createSourceFile(
          "/a.js",
          `/**\n * @import { Foo } from "./bar.js"\n * @import { User } from "@models/user.js"\n */\nexport const x = 1;`,
        );

        relTarget.move("/sub/bar.ts");
        pathTarget.move("/models/core/user.ts");

        expect(jsFile.getFullText()).to.equal(
          `/**\n * @import { Foo } from "./sub/bar.js"\n * @import { User } from "@models/core/user.js"\n */\nexport const x = 1;`,
        );
      });
    });
  });

  describe(nameof<SourceFile>("moveToDirectory"), () => {
    it("should move when passing in an absolute path", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/File.ts" });
      sourceFile.moveToDirectory("newDir");
      expect(sourceFile.getFilePath()).to.equal("/newDir/File.ts");
    });

    it("should move when passing in a relative path", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/dir/other/File.ts" });
      sourceFile.moveToDirectory("../newDir");
      expect(sourceFile.getFilePath()).to.equal("/dir/newDir/File.ts");
    });

    it("should move when passing in a directory", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const dir = project.createDirectory("/newDir");
      sourceFile.moveToDirectory(dir);
      expect(sourceFile.getFilePath()).to.equal("/newDir/File.ts");
    });

    it("should move allowing overwrite", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const originalSourceFile = project.createSourceFile("/newDir/File.ts");
      sourceFile.moveToDirectory("/newDir", { overwrite: true });
      expect(sourceFile.getFilePath()).to.equal("/newDir/File.ts");
      expect(originalSourceFile.wasForgotten()).to.be.true;
    });
  });

  describe(nameof<SourceFile>("moveImmediately"), () => {
    it("should move the source file and update the file system", async () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      await sourceFile.moveImmediately("NewFile.ts");
      expect(fileSystem.fileExistsSync("/File.ts")).to.be.false;
      expect(fileSystem.fileExistsSync("/NewFile.ts")).to.be.true;
    });

    it("should only save source file when moving to the same path", async () => {
      const filePath = "/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile, project } = getInfoFromText("", { filePath, host });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      await sourceFile.moveImmediately(filePath);
      expect(fileSystem.fileExistsSync(filePath)).to.be.true;
      expect(host.getDeleteLog().length).to.equal(0);
    });
  });

  describe(nameof<SourceFile>("moveImmediatelySync"), () => {
    it("should move the source file and update the file system", () => {
      const { sourceFile, project } = getInfoFromText("", { filePath: "/File.ts" });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      sourceFile.moveImmediatelySync("NewFile.ts");
      expect(fileSystem.fileExistsSync("/File.ts")).to.be.false;
      expect(fileSystem.fileExistsSync("/NewFile.ts")).to.be.true;
    });

    it("should only save source file when moving to the same path", () => {
      const filePath = "/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile, project } = getInfoFromText("", { filePath, host });
      const fileSystem = project.getFileSystem();
      project.saveSync();
      sourceFile.moveImmediatelySync(filePath);
      expect(fileSystem.fileExistsSync(filePath)).to.be.true;
      expect(host.getDeleteLog().length).to.equal(0);
    });
  });

  describe(nameof<SourceFile>("save"), () => {
    it("should save the file", async () => {
      const fileText = "    interface Identifier {}    ";
      const filePath = "/Folder/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText(fileText, { filePath, host });
      expect(sourceFile.isSaved()).to.be.false;

      await sourceFile.save();
      expect(sourceFile.isSaved()).to.be.true;
      const writeLog = host.getWriteLog();
      const entry = writeLog[0];
      expect(entry.filePath).to.equal(filePath);
      expect(entry.fileText).to.equal(fileText);
      expect(writeLog.length).to.equal(1);
    });

    it("should write with BOM if read with BOM", async () => {
      const host = getFileSystemHostWithFiles([]);
      const fileText = "const t: string;";
      const encodedFileText = `\uFEFF${fileText}`;
      const { sourceFile } = getInfoFromText(encodedFileText, { filePath: "/file.ts", host });
      await sourceFile.save();
      expect(host.getWriteLog()[0].fileText).to.equal(encodedFileText);
      expect(sourceFile.getFullText()).to.equal(fileText);
    });
  });

  describe(nameof<SourceFile>("saveSync"), () => {
    it("should save the file", () => {
      const fileText = "    interface Identifier {}    ";
      const filePath = "/Folder/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText(fileText, { filePath, host });

      expect(sourceFile.isSaved()).to.be.false;

      sourceFile.saveSync();
      expect(sourceFile.isSaved()).to.be.true;
      const writeLog = host.getWriteLog();
      const entry = writeLog[0];
      expect(entry.filePath).to.equal(filePath);
      expect(entry.fileText).to.equal(fileText);
      expect(writeLog.length).to.equal(1);
    });

    it("should write with BOM if read with BOM", () => {
      const host = getFileSystemHostWithFiles([]);
      const fileText = "const t: string;";
      const encodedFileText = `\uFEFF${fileText}`;
      const { sourceFile } = getInfoFromText(encodedFileText, { filePath: "/file.ts", host });
      sourceFile.saveSync();
      expect(host.getWriteLog()[0].fileText).to.equal(encodedFileText);
      expect(sourceFile.getFullText()).to.equal(fileText);
    });
  });

  describe(nameof<SourceFile>("delete"), () => {
    it("should delete the file once save changes is called", async () => {
      const filePath = "/Folder/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile, project } = getInfoFromText("", { filePath, host });
      sourceFile.saveSync();

      sourceFile.delete();
      expect(sourceFile.wasForgotten()).to.be.true;
      expect(host.getDeleteLog().length).to.equal(0);
      project.saveSync();
      const entry = host.getDeleteLog()[0];
      expect(entry.path).to.equal(filePath);
      expect(host.getDeleteLog().length).to.equal(1);
      expect(host.getFiles()).to.deep.equal([]);
    });

    // the compiler reads the file system for anything the project no longer holds,
    // so a deleted file has to be reported as gone rather than left to the copy
    // still sitting on disk until the delete is saved
    it("should stop an import of the file resolving", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/dir/a.ts", "export class A {}");
      project.createSourceFile("/importer.ts", `import { A } from "./dir/a";\nconst a = new A();`);
      project.saveSync();

      sourceFile.delete();
      // 2307: cannot find module
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2307]);
    });
  });

  describe(nameof<SourceFile>("deleteImmediately"), () => {
    const filePath = "/Folder/File.ts";
    const host = getFileSystemHostWithFiles([]);
    const { sourceFile } = getInfoFromText("", { filePath, host });
    sourceFile.saveSync();

    it("should delete the file", async () => {
      await sourceFile.deleteImmediately();
      expect(sourceFile.wasForgotten()).to.be.true;
      const deleteLog = host.getDeleteLog();
      const entry = deleteLog[0];
      expect(entry.path).to.equal(filePath);
      expect(deleteLog.length).to.equal(1);
      expect(host.getFiles()).to.deep.equal([]);
    });
  });

  describe(nameof<SourceFile>("deleteImmediatelySync"), () => {
    const filePath = "/Folder/File.ts";
    const host = getFileSystemHostWithFiles([]);
    const { sourceFile } = getInfoFromText("", { filePath, host });
    sourceFile.saveSync();

    it("should delete the file", () => {
      sourceFile.deleteImmediatelySync();
      expect(sourceFile.wasForgotten()).to.be.true;
      const deleteLog = host.getDeleteLog();
      const entry = deleteLog[0];
      expect(entry.path).to.equal(filePath);
      expect(deleteLog.length).to.equal(1);
      expect(host.getFiles()).to.deep.equal([]);
    });
  });

  describe(nameof<SourceFile>("isSaved"), () => {
    const filePath = "/Folder/File.ts";

    it("should not be saved after doing an action that will replace the tree", () => {
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText("class MyClass {}", { filePath, host });
      expect(sourceFile.isSaved()).to.be.false;
      sourceFile.saveSync();
      expect(sourceFile.isSaved()).to.be.true;
      sourceFile.addClass({ name: "NewClass" });
      expect(sourceFile.isSaved()).to.be.false;
    });

    it("should not be saved after doing an action that changes only the text", () => {
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText("class MyClass {}", { filePath, host });
      expect(sourceFile.isSaved()).to.be.false;
      sourceFile.saveSync();
      expect(sourceFile.isSaved()).to.be.true;
      sourceFile.getClasses()[0].rename("NewClassName");
      expect(sourceFile.isSaved()).to.be.false;
    });
  });

  // the lib files come from inside the wasm module, so they have no path on any
  // file system and every operation that would read or write one is refused. they
  // are reachable by navigating to a declaration, not from getSourceFiles().
  describe("compiler owned lib files", () => {
    const message = "This operation is not permitted on a lib file the compiler carries.";

    function getLibFile(project: Project) {
      const sourceFile = project.createSourceFile("/file.ts", "const a: Date = null as any;");
      return sourceFile.getVariableDeclarationOrThrow("a").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
    }

    it("should refuse to copy, move or delete one", () => {
      const libFile = getLibFile(new Project({ useInMemoryFileSystem: true }));
      expect(libFile.getFilePath()).to.equal("bundled:///libs/lib.es5.d.ts");
      expect(() => libFile.copy("/copy.d.ts")).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.move("/moved.d.ts")).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.delete()).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.deleteImmediatelySync()).to.throw(errors.InvalidOperationError, message);
    });

    it("should refuse the operations that would reach for the file", () => {
      const libFile = getLibFile(new Project({ useInMemoryFileSystem: true }));
      // it is in no directory, and there is nothing on disk to re-read, format,
      // organize or emit
      expect(() => libFile.getDirectory()).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.refreshFromFileSystemSync()).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.formatText()).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.organizeImports()).to.throw(errors.InvalidOperationError, message);
      expect(() => libFile.getEmitOutput()).to.throw(errors.InvalidOperationError, message);
    });

    it("should be reached again after being forgotten", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/file.ts", "const a: Date = null as any;");
      function navigate() {
        return sourceFile.getVariableDeclarationOrThrow("a").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      }
      navigate().forget();
      // the wrapper is cached under the name the compiler gave it, so forgetting one
      // has to remove that key rather than the path it standardizes to
      expect(navigate().getFilePath()).to.equal("bundled:///libs/lib.es5.d.ts");
    });

    it("should not stop the project from resolving its dependencies", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipFileDependencyResolution: true });
      getLibFile(project);
      // a lib file is not the user's file, so it is never marked as in the project —
      // which would ask for the directory it does not have
      expect(project.resolveSourceFileDependencies().map(s => s.getFilePath())).to.deep.equal([]);
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/file.ts"]);
    });

    it("should be where a definition in one is reported to be", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/file.ts", "const a: Date = null as any;");
      const dateRef = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).find(n => n.getText() === "Date")!;
      // the language service names the file the compiler carries, which no file
      // system can answer for, so it is asked of the compiler instead
      expect(dateRef.getDefinitionNodes().map(n => n.getSourceFile().getFilePath())).to.include("bundled:///libs/lib.es5.d.ts");
      // every one names the declaration it found; before the file could be wrapped
      // the name was read out of a file that was not there and came back empty
      expect(dateRef.getDefinitions().map(d => d.getName())).to.deep.equal(["Date", "Date", "Date", "Date", "Date", "Date"]);
      expect(dateRef.findReferencesAsNodes().map(n => n.getSourceFile().getFilePath())).to.include("/file.ts");
    });

    it("should do nothing when saving one", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const libFile = getLibFile(project);
      libFile.saveSync();
      expect(libFile.isSaved()).to.be.false;
    });

    it("should leave nothing behind when the project is saved", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      getLibFile(project);
      project.saveSync();
      expect(project.getFileSystem().readDirSync("/").map(e => e.name)).to.deep.equal(["/file.ts"]);
    });

    it("should save a user file that sits where the lib files used to", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileSystem = project.getFileSystem();
      for (const filePath of ["/node_modules/typescript/lib/lib.es5.d.ts", "/node_modules/typescript/lib/mine.ts"]) {
        project.createSourceFile(filePath, "export const b = 1;").saveSync();
        expect(fileSystem.fileExistsSync(filePath)).to.be.true;
      }
    });
  });

  describe(nameof<SourceFile>("isDeclarationFile"), () => {
    it("should be a source file when the file name ends with .d.ts", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.d.ts", "");
      expect(sourceFile.isDeclarationFile()).to.be.true;
    });

    it("should not be a source file when the file name ends with .ts", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.ts", "");
      expect(sourceFile.isDeclarationFile()).to.be.false;
    });
  });

  describe(nameof<SourceFile>("isFromExternalLibrary"), () => {
    it("should not be when not", () => {
      const { sourceFile } = getInfoFromText("");
      expect(sourceFile.isFromExternalLibrary()).to.be.false;
    });

    it("should be when is", () => {
      const { librarySourceFile } = trueSetup();
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should not be for a referenced file", () => {
      const { referencedSourceFile } = trueSetup();
      // I would have thought this would return true, but it returns false...
      // todo: write up a simple example and report this in the TypeScript repo
      expect(referencedSourceFile.isFromExternalLibrary()).to.be.false;
    });

    it("should be after manipulating the file", () => {
      const { librarySourceFile } = trueSetup();
      librarySourceFile.addStatements("console;");
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should be after manipulating another source file in the project", () => {
      const { sourceFile, librarySourceFile } = trueSetup();
      sourceFile.addStatements("console;");
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should be when discovered via language service and after manipulating the file", () => {
      const { librarySourceFile } = languageServiceSetup();
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;

      const { librarySourceFile: modifiedLibraryFile } = languageServiceSetup();
      modifiedLibraryFile.addStatements("console;");
      expect(modifiedLibraryFile.isFromExternalLibrary()).to.be.true;
    });

    it("should be when discovered via language service and after manipulating another source file", () => {
      const { sourceFile, librarySourceFile } = languageServiceSetup();
      sourceFile.addStatements("console;");
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should not cache false before any program is created", () => {
      const fileSystem = createLibraryFileSystem();
      const { project } = getInfoFromText("import { Test } from 'library';", { host: fileSystem });
      const librarySourceFile = project._context.compilerFactory.addOrGetSourceFileFromFilePath(
        project._context.fileSystemWrapper.getStandardizedAbsolutePath("node_modules/library/index.d.ts"),
        { markInProject: false, scriptKind: undefined },
      )!;
      expect(librarySourceFile.isFromExternalLibrary()).to.be.false;
      project.getProgram().compilerObject;
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should not treat a cached not-in-project external library file as a root file in the language service or after a reset", () => {
      {
        const fileSystem = createLibraryFileSystem();
        const { project, sourceFile } = getInfoFromText("import { Test } from 'library';", { host: fileSystem });
        const librarySourceFile = project._context.compilerFactory.addOrGetSourceFileFromFilePath(
          project._context.fileSystemWrapper.getStandardizedAbsolutePath("node_modules/library/index.d.ts"),
          { markInProject: false, scriptKind: undefined },
        )!;
        expect(librarySourceFile.isFromExternalLibrary()).to.be.false;
        project.getLanguageService().getDefinitions(sourceFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode());
        expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
      }
      {
        const fileSystem = createLibraryFileSystem();
        const { project, sourceFile } = getInfoFromText("import { Test } from 'library';", { host: fileSystem });
        const librarySourceFile = project._context.compilerFactory.addOrGetSourceFileFromFilePath(
          project._context.fileSystemWrapper.getStandardizedAbsolutePath("node_modules/library/index.d.ts"),
          { markInProject: false, scriptKind: undefined },
        )!;
        sourceFile.addStatements("console;");
        expect(librarySourceFile.isFromExternalLibrary()).to.be.false;
        project.getProgram().compilerObject;
        expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
      }
    });

    function createLibraryFileSystem() {
      return getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", `
            + `"typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
        },
        { filePath: "node_modules/library/index.js", text: "export class Test {}" },
        { filePath: "node_modules/library/index.d.ts", text: "export class Test {}" },
        { filePath: "node_modules/other/referenced-file.d.ts", text: "declare function nameof(): void;" },
      ], ["node_modules", "node_modules/library"]);
    }

    function languageServiceSetup() {
      const fileSystem = createLibraryFileSystem();
      const { sourceFile, project } = getInfoFromText("import { Test } from 'library';", { host: fileSystem });
      const definitions = project.getLanguageService().getDefinitions(sourceFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode());
      const librarySourceFile = definitions[0].getSourceFile();
      return { sourceFile, librarySourceFile };
    }

    function trueSetup() {
      const fileSystem = createLibraryFileSystem();
      const fileText = "/// <reference path='node_modules/other/referenced-file.d.ts' />\n\nimport { Test } from 'library';";
      const { sourceFile, project } = getInfoFromText(fileText, { host: fileSystem });
      const librarySourceFile = sourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow();
      const referencedSourceFile = project.getSourceFileOrThrow("node_modules/other/referenced-file.d.ts");
      return { sourceFile, librarySourceFile, referencedSourceFile };
    }

    // the tests above reach the library file through the import declaration's symbol.
    // resolveSourceFileDependencies takes the other route — the compiler pulls the file
    // into the program and ts-morph looks it up by path afterwards — and that route has
    // to end up with the same answer
    describe("resolved dependencies", () => {
      it("should be for a dependency the compiler resolved into the program", () => {
        const { project } = resolvedSetup();
        expect(project.getSourceFileOrThrow("/node_modules/library/index.d.ts").isFromExternalLibrary()).to.be.true;
      });

      it("should not be for the file that imported the dependency", () => {
        const { project } = resolvedSetup();
        expect(project.getSourceFileOrThrow("/main.ts").isFromExternalLibrary()).to.be.false;
      });

      it("should be for exactly the files the compiler found searching node_modules", () => {
        const { project } = resolvedSetup();
        const compilerProgram = project.getProgram().compilerObject;
        const external = compilerProgram.getSourceFileNames()
          .map(name => compilerProgram.getSourceFile(name)!)
          .filter(f => compilerProgram.isSourceFileFromExternalLibrary(f));
        expect(external.map(f => f.fileName)).to.deep.equal(["/node_modules/library/index.d.ts"]);
      });

      function resolvedSetup() {
        const fileSystem = getFileSystemHostWithFiles([
          { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
          {
            filePath: "node_modules/library/package.json",
            text: `{ "name": "library", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts" }`,
          },
          { filePath: "node_modules/library/index.d.ts", text: "export declare class Test {}" },
          { filePath: "main.ts", text: "import { Test } from 'library';\nconst t: Test = null as any;\n" },
        ], ["node_modules", "node_modules/library"]);
        const project = new Project({ fileSystem, skipLoadingLibFiles: true });
        project.addSourceFileAtPath("/main.ts");
        project.resolveSourceFileDependencies();
        return { project };
      }
    });
  });

  describe(nameof<SourceFile>("isFromDefaultLibrary"), () => {
    it("should not be for a normal user source file", () => {
      const { sourceFile } = getInfoFromText("const x = 1;", { includeLibDts: true });
      expect(sourceFile.isFromDefaultLibrary()).to.be.false;
    });

    it("should be for virtual default library files", () => {
      const { sourceFile, libSourceFile } = virtualLibSetup();
      expect(libSourceFile.getFilePath()).to.equal("bundled:///libs/lib.es5.d.ts");
      expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
      expect(libSourceFile.isFromExternalLibrary()).to.be.false;
      expect(sourceFile.isFromDefaultLibrary()).to.be.false;

      const es2015Project = new Project({ useInMemoryFileSystem: true, compilerOptions: { target: ScriptTarget.ES2015 } });
      const es2015SourceFile = es2015Project.createSourceFile("file.ts", "const t: String = '';");
      const es2015Lib = es2015SourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      expect(es2015Lib.isFromDefaultLibrary()).to.be.true;
      expect(es2015SourceFile.isFromDefaultLibrary()).to.be.false;
    });

    it("should be for default library files loaded from a custom libFolderPath", () => {
      const { sourceFile, libSourceFile } = customLibSetup();
      expect(libSourceFile.getFilePath()).to.equal("/other/lib.es5.d.ts");
      expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
      expect(sourceFile.isFromDefaultLibrary()).to.be.false;
    });

    it("should not be for a user file with a no-default-lib triple-slash directive", () => {
      const { sourceFile } = getInfoFromText("/// <reference no-default-lib=\"true\"/>\ndeclare const x: number;", {
        isDefinitionFile: true,
        includeLibDts: true,
      });
      expect(sourceFile.isFromDefaultLibrary()).to.be.false;
    });

    it("should not be for an external library file", () => {
      const fileSystem = getFileSystemHostWithFiles([
        { filePath: "package.json", text: `{ "name": "testing", "version": "0.0.1" }` },
        {
          filePath: "node_modules/library/package.json",
          text: `{ "name": "library", "version": "0.0.1", "main": "index.js", `
            + `"typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
        },
        { filePath: "node_modules/library/index.js", text: "export class Test {}" },
        { filePath: "node_modules/library/index.d.ts", text: "export class Test {}" },
      ], ["node_modules", "node_modules/library"]);
      const { sourceFile } = getInfoFromText("import { Test } from 'library';", { host: fileSystem, includeLibDts: true });
      const librarySourceFile = sourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow();
      expect(librarySourceFile.isFromDefaultLibrary()).to.be.false;
      expect(librarySourceFile.isFromExternalLibrary()).to.be.true;
    });

    it("should reflect noLib compiler option", () => {
      const { project, libSourceFile } = virtualLibSetup();
      expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
      project.compilerOptions.set({ noLib: true });
      expect(libSourceFile.isFromDefaultLibrary()).to.be.false;
    });

    it("should be after manipulating a custom default library file", () => {
      const { libSourceFile } = customLibSetup();
      libSourceFile.addStatements("declare const customGlobal: number;");
      expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
    });

    it("should be after manipulating another source file in the project", () => {
      const { sourceFile, libSourceFile } = virtualLibSetup();
      sourceFile.addStatements("const y = 1;");
      expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
    });

    it("should be when discovered via language service and after manipulations", () => {
      {
        const { libSourceFile } = languageServiceSetup();
        expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
      }
      {
        const { sourceFile, libSourceFile } = languageServiceSetup();
        sourceFile.addStatements("const y = 1;");
        expect(libSourceFile.isFromDefaultLibrary()).to.be.true;
      }
    });

    it("should open the program on demand before any snapshot has been created", () => {
      const fileSystem = new InMemoryFileSystemHost();
      seedBundledLibFiles(fileSystem, "/other");
      const project = new Project({ fileSystem, libFolderPath: "/other", compilerOptions: { target: ScriptTarget.ES2015 } });
      const mainFile = project.createSourceFile("/main.ts", "const t: String = '';");
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(0);
      expect(mainFile.isFromDefaultLibrary()).to.be.false;
      expect(project._context.compilerFactory.documentRegistry.snapshotsOpened).to.equal(1);
    });

    it("should throw when created via createWrappedNode without a project", () => {
      const compilerSourceFile = ts.createSourceFile("file.ts", "const x = 1;", ScriptTarget.Latest);
      const wrappedSourceFile = createWrappedNode(compilerSourceFile) as SourceFile;
      expect(() => wrappedSourceFile.isFromDefaultLibrary()).to.throw(errors.InvalidOperationError);
    });

    function customLibSetup() {
      const fileSystem = new InMemoryFileSystemHost();
      seedBundledLibFiles(fileSystem, "/other");
      const project = new Project({ fileSystem, libFolderPath: "/other" });
      const sourceFile = project.createSourceFile("/test.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      return { project, sourceFile, libSourceFile };
    }

    function seedBundledLibFiles(fileSystem: InMemoryFileSystemHost, folderPath: string) {
      const libFolderPath = fileURLToPath(new URL("../../../../../../../submodules/typescript-go/tsc/internal/bundled/libs", import.meta.url));
      for (const name of readdirSync(libFolderPath)) {
        if (name.endsWith(".d.ts"))
          fileSystem.writeFileSync(`${folderPath}/${name}`, readFileSync(path.join(libFolderPath, name), "utf-8"));
      }
    }

    function virtualLibSetup() {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("file.ts", "const t: String = '';");
      const libSourceFile = sourceFile.getVariableDeclarationOrThrow("t").getType().getSymbolOrThrow().getDeclarations()[0].getSourceFile();
      return { project, sourceFile, libSourceFile };
    }

    function languageServiceSetup() {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("file.ts", "const t: String = '';");
      const stringIdentifier = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).find(i => i.getText() === "String")!;
      const libSourceFile = project.getLanguageService().getDefinitions(stringIdentifier)[0].getSourceFile();
      return { project, sourceFile, libSourceFile };
    }
  });

  describe(nameof<SourceFile>("isInNodeModules"), () => {
    it("should not be when not", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/main.ts" });
      expect(sourceFile.isInNodeModules()).to.be.false;
    });

    it("should be when is", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "/node_modules/library/main.d.ts" });
      expect(sourceFile.isInNodeModules()).to.be.true;
    });
  });

  describe(nameof<SourceFile>("getLanguageVariant"), () => {
    it("should return standard when in a ts file", () => {
      const { sourceFile } = getInfoFromText("");
      expect(sourceFile.getLanguageVariant()).to.equal(LanguageVariant.Standard);
    });

    it("should return jsx when in a tsx file", () => {
      const { sourceFile } = getInfoFromText("", { filePath: "file.tsx" });
      expect(sourceFile.getLanguageVariant()).to.equal(LanguageVariant.JSX);
    });
  });

  describe(nameof<SourceFile>("emit"), () => {
    async function doTest(emit: (sourceFile: SourceFile) => Promise<EmitResult>) {
      const fileSystem = getFileSystemHostWithFiles([]);
      const project = new Project({ compilerOptions: { noLib: true, outDir: "dist" }, fileSystem });
      const sourceFile = project.createSourceFile("file1.ts", "const num1 = 1;");
      project.createSourceFile("file2.ts", "const num2 = 2;");
      const result = await emit(sourceFile);

      expect(result).to.be.instanceof(EmitResult);
      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog.length).to.equal(1);
    }

    it("should emit the source file asynchronously", async () => {
      await doTest(sourceFile => sourceFile.emit());
    });

    it("should emit the source file synchronously", async () => {
      await doTest(sourceFile => Promise.resolve(sourceFile.emitSync()));
    });
  });

  describe(nameof<SourceFile>("getEmitOutput"), () => {
    it("should get the emit output for the source file", () => {
      const project = new Project({ compilerOptions: { noLib: true, outDir: "dist", target: ScriptTarget.ES2015 }, useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("file1.ts", "const num1 = 1;");
      const result = sourceFile.getEmitOutput();

      expect(result.getEmitSkipped()).to.be.false;
      expect(result.getOutputFiles().length).to.equal(1);
      const outputFile = result.getOutputFiles()[0];
      expect(outputFile.getText()).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(outputFile.getFilePath()).to.equal("/dist/file1.js");
    });

    it("should only emit the declaration file when specified", () => {
      const project = new Project({
        compilerOptions: { noLib: true, declaration: true, outDir: "dist", target: ScriptTarget.ES2015 },
        useInMemoryFileSystem: true,
      });
      const sourceFile = project.createSourceFile("file1.ts", "const num1 = 1;");
      const result = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true });

      expect(result.getEmitSkipped()).to.be.false;
      expect(result.getOutputFiles().length).to.equal(1);
      const outputFile = result.getOutputFiles()[0];
      expect(outputFile.getFilePath()).to.equal("/dist/file1.d.ts");
    });

    it("should force emitting the declaration file when declaration is false", () => {
      const project = new Project({
        compilerOptions: { noLib: true, declaration: false, outDir: "dist", target: ScriptTarget.ES2015 },
        useInMemoryFileSystem: true,
      });
      const sourceFile = project.createSourceFile("file1.ts", "const num1 = 1;");

      const skippedOmitted = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true });
      expect(skippedOmitted.getEmitSkipped()).to.be.true;
      expect(skippedOmitted.getOutputFiles().length).to.equal(0);

      const skippedFalse = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true, forceDtsEmit: false });
      expect(skippedFalse.getEmitSkipped()).to.be.true;
      expect(skippedFalse.getOutputFiles().length).to.equal(0);

      const forcedDtsOnly = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true, forceDtsEmit: true });
      expect(forcedDtsOnly.getEmitSkipped()).to.be.false;
      expect(forcedDtsOnly.getOutputFiles().map(f => ({ filePath: f.getFilePath(), text: f.getText() }))).to.deep.equal([{
        filePath: "/dist/file1.d.ts",
        text: "declare const num1 = 1;\n",
      }]);

      const forcedAll = sourceFile.getEmitOutput({ forceDtsEmit: true });
      expect(forcedAll.getEmitSkipped()).to.be.false;
      expect(forcedAll.getOutputFiles().map(f => ({ filePath: f.getFilePath(), text: f.getText() }))).to.deep.equal([{
        filePath: "/dist/file1.js",
        text: "\"use strict\";\nconst num1 = 1;\n",
      }, {
        filePath: "/dist/file1.d.ts",
        text: "declare const num1 = 1;\n",
      }]);
    });

    it("should force emitting the declaration file when noEmit is true", () => {
      const project = new Project({
        compilerOptions: { noLib: true, noEmit: true, outDir: "dist", target: ScriptTarget.ES2015 },
        useInMemoryFileSystem: true,
      });
      const sourceFile = project.createSourceFile("file1.ts", "const num1 = 1;");

      const skipped = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true });
      expect(skipped.getEmitSkipped()).to.be.true;
      expect(skipped.getOutputFiles().length).to.equal(0);

      const forced = sourceFile.getEmitOutput({ emitOnlyDtsFiles: true, forceDtsEmit: true });
      expect(forced.getEmitSkipped()).to.be.true;
      expect(forced.getOutputFiles().map(f => ({ filePath: f.getFilePath(), text: f.getText() }))).to.deep.equal([{
        filePath: "/dist/file1.d.ts",
        text: "declare const num1 = 1;\n",
      }]);
    });
  });

  describe(nameof<SourceFile>("set"), () => {
    function doTest(startingCode: string, structure: Partial<SourceFileStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startingCode);
      sourceFile.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not modify anything if the structure doesn't change anything", () => {
      const code = "import t from 'test'; export * from 'test';";
      doTest(code, {}, code);
    });

    it("should modify when changed", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<SourceFileStructure>> = {
        statements: [
          { kind: StructureKind.ImportDeclaration, moduleSpecifier: "module" },
          { kind: StructureKind.Class, name: "C" },
          "console.log()",
          { kind: StructureKind.ExportDeclaration, moduleSpecifier: "export-module" },
          { kind: StructureKind.ExportAssignment, expression: "5" },
        ],
      };
      doTest("", structure, `import "module";\n\nclass C {\n}\n\nconsole.log()\nexport * from "export-module";\nexport = 5;\n`);
    });
  });

  describe(nameof<SourceFile>("formatText"), () => {
    function doTest(
      startingCode: string,
      expectedCode: string,
      manipulationSettings: Partial<ManipulationSettings> = {},
      settings: FormatCodeSettings = {},
    ) {
      const { project, sourceFile } = getInfoFromText(startingCode);
      project.manipulationSettings.set(manipulationSettings);
      sourceFile.formatText(settings);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should format the text when it contains different spacing", () => {
      doTest("class     MyClass{}", "class MyClass { }\n");
    });

    it("should not add a newline when specifying not to ensure", () => {
      doTest("class MyClass{ }", "class MyClass { }", {}, { ensureNewLineAtEndOfFile: false });
    });

    it("should use the newline character from the format settings over the manipulation setting", () => {
      doTest("class MyClass{\n}", "class MyClass {\r\n}\r\n", { newLineKind: NewLineKind.LineFeed }, { newLineCharacter: "\r\n" });
    });

    it("should by default add spaces immediately within named import braces", () => {
      doTest("import {name, name2} from 'test';", "import { name, name2 } from 'test';\n");
    });

    it("should remove the spaces immediately within braces when told not to insert them", () => {
      doTest(
        "import { name } from 'test';\nconst o = { a: 1 };\ninterface I { a: number; }\nclass C { m() { return 1; } }\n",
        // the space before the class's brace stays: a `}` that closed a block is
        // followed by one whatever this setting says
        "import {name} from 'test';\nconst o = {a: 1};\ninterface I {a: number;}\nclass C {m() {return 1;} }\n",
        {},
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should leave braces written in a string, a template or a comment alone when told not to insert spaces", () => {
      doTest(
        "const s = \"{ a }\";\nconst t = `{ b }`;\n// { c }\nconst o = { d: 1 };\n",
        "const s = \"{ a }\";\nconst t = `{ b }`;\n// { c }\nconst o = {d: 1};\n",
        {},
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should leave the braces of a jsdoc type expression alone when told not to insert spaces", () => {
      doTest(
        "const x = 1;\n/** @type { { a: number } } */\nconst o = { a: 1 };\n",
        "const x = 1;\n/** @type { { a: number } } */\nconst o = {a: 1};\n",
        {},
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should take the brace spacing from the manipulation settings", () => {
      doTest(
        "import { name } from 'test';",
        "import {name} from 'test';\n",
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should format the text with eight spaces", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n    }\n}",
        "class MyClass {\n        myMethod() {\n        }\n}\n",
        { indentationText: IndentationText.EightSpaces },
      );
    });

    it("should format the text with four spaces", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n    }\n}",
        "class MyClass {\n    myMethod() {\n    }\n}\n",
        { indentationText: IndentationText.FourSpaces },
      );
    });

    it("should format the text with two spaces", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n        console.log(t);\n    }\n}",
        "class MyClass {\n  myMethod() {\n    console.log(t);\n  }\n}\n",
        { indentationText: IndentationText.TwoSpaces },
      );
    });

    it("should format the text with tabs", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n    }\n}",
        "class MyClass {\n\tmyMethod() {\n\t}\n}\n",
        { indentationText: IndentationText.Tab },
      );
    });

    it("should format the text to spaces when using tabs", () => {
      doTest(
        "class MyClass {\n\tmyMethod() {\n\t}\n}",
        "class MyClass {\n  myMethod() {\n  }\n}\n",
        { indentationText: IndentationText.TwoSpaces },
      );
    });

    it("should format the text with slash r slash n newlines", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n    }\n}",
        "class MyClass {\r\n\tmyMethod() {\r\n\t}\r\n}\r\n",
        { indentationText: IndentationText.Tab, newLineKind: NewLineKind.CarriageReturnLineFeed },
      );
    });

    it("should format the text with slash n newlines", () => {
      doTest(
        "class MyClass {\r\n    myMethod() {\r\n    }\r\n}",
        "class MyClass {\n\tmyMethod() {\n\t}\n}\n",
        { indentationText: IndentationText.Tab, newLineKind: NewLineKind.LineFeed },
      );
    });

    it("should format and not indent within strings", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n        const t = `\nt`;\n    }\n}",
        "class MyClass {\n  myMethod() {\n    const t = `\nt`;\n  }\n}\n",
        { indentationText: IndentationText.TwoSpaces },
      );
    });

    it("should format and not format within strings", () => {
      doTest(
        "class MyClass {\n    myMethod() {\n        const t = `\n    t`;\n    }\n}",
        "class MyClass {\n\tmyMethod() {\n\t\tconst t = `\n    t`;\n\t}\n}\n",
        { indentationText: IndentationText.Tab },
      );
    });

    it("should format the text when it contains multiple semi colons", () => {
      doTest("var myTest: string;;;;", "var myTest: string;;;;\n");
    });

    it("should format the text when it contains syntax errors", () => {
      doTest("function myTest(}{{{{}}) {}", "function myTest(}{{{{ }}) { }\n");
    });

    it("should format the text in the documentation as described", () => {
      doTest(
        `var myVariable     :      string |    number;
function myFunction(param    : MyClass){
return "";
}
`,
        `var myVariable: string | number;
function myFunction(param: MyClass) {
    return "";
}
`,
      );
    });
  });

  describe(nameof<SourceFile>("indent"), () => {
    function doTest(startingCode: string, rangeOrPos: [number, number] | number, times: number, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startingCode);
      sourceFile.indent(rangeOrPos, times);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should throw when the range is outside the lower bound of the file", () => {
      const { sourceFile } = getInfoFromText(" ");
      expect(() => sourceFile.indent([-1, 0])).to.throw();
    });

    it("should throw when the range is outside the upper bound of the file", () => {
      const { sourceFile } = getInfoFromText(" ");
      expect(() => sourceFile.indent([0, 2])).to.throw();
    });

    it("should throw when the range is flipped", () => {
      const { sourceFile } = getInfoFromText("     ");
      expect(() => sourceFile.indent([2, 1])).to.throw();
    });

    it("should indent the specified pos", () => {
      doTest("//testing\n//testing\n//testing", 11, 1, "//testing\n    //testing\n//testing");
    });

    it("should do nothing when specifying a times of 0", () => {
      doTest("//testing\n//testing\n//testing", 11, 0, "//testing\n//testing\n//testing");
    });

    it("should indent the specified text based on the lines provided", () => {
      const sourceFileLines = ["class MyClass {", "    test;", "}"];
      doTest(
        sourceFileLines.join("\n"),
        [sourceFileLines[0].length + 1, sourceFileLines[0].length + 1 + sourceFileLines[1].length],
        3,
        `class MyClass {
                test;
}`,
      );
    });

    it("should indent the line when specifying the end of it for the start of the range", () => {
      const sourceFileLines = ["class MyClass {", "    test;", "}"];
      doTest(
        sourceFileLines.join("\n"),
        [sourceFileLines[0].length, sourceFileLines[0].length + 1],
        1,
        `    class MyClass {
        test;
}`,
      );
    });

    it("should not indent within a multiline string", () => {
      doTest(`"somestring \\\notherstring";`, 17, 1, `"somestring \\\notherstring";`);
    });

    it("should not indent within a template string", () => {
      doTest(`\`testingthiso\ntestingmore$\{here}testing\`;`, 17, 1, `\`testingthiso\ntestingmore$\{here}testing\`;`);
    });

    it("should indent when string starts on line", () => {
      doTest(`"somestring";`, 0, 1, `    "somestring";`);
    });

    it("should indent when only specifying two spaces", () => {
      const { sourceFile } = getInfoFromText("//code");
      sourceFile._context.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
      sourceFile.indent(0);
      expect(sourceFile.getFullText()).to.equal("  //code");
    });

    it("should indent when specifying tabs", () => {
      const { sourceFile } = getInfoFromText("//code");
      sourceFile._context.manipulationSettings.set({ indentationText: IndentationText.Tab });
      sourceFile.indent(0);
      expect(sourceFile.getFullText()).to.equal("\t//code");
    });
  });

  describe(nameof<SourceFile>("unindent"), () => {
    // most of the tests are in indent
    function doTest(startingCode: string, rangeOrPos: [number, number] | number, times: number, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startingCode);
      sourceFile.unindent(rangeOrPos, times);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should do nothing when already unindented to the end of the line", () => {
      doTest("//testing\n//testing\n//testing", 11, 1, "//testing\n//testing\n//testing");
    });

    it("should unindent when indented", () => {
      doTest("//testing\n    //testing\n//testing", 11, 1, "//testing\n//testing\n//testing");
    });

    it("should unindent when the line doesn't have the unindent number of spaces", () => {
      doTest("//testing\n //testing\n//testing", 11, 1, "//testing\n//testing\n//testing");
      doTest("//testing\n  //testing\n//testing", 11, 1, "//testing\n//testing\n//testing");
      doTest("//testing\n   //testing\n//testing", 11, 1, "//testing\n//testing\n//testing");
    });

    it("should unindent when using tabs", () => {
      doTest("//testing\n\t\t\t//testing\n//testing", 11, 1, "//testing\n\t\t//testing\n//testing");
    });

    it("should unindent when mixing tabs and spaces", () => {
      doTest("//testing\n\t\t    //testing\n//testing", 11, 3, "//testing\n//testing\n//testing");
    });

    it("should unindent multiple times", () => {
      doTest("//testing\n\t\t\t//testing\n//testing", 11, 2, "//testing\n\t//testing\n//testing");
    });
  });

  describe(nameof<SourceFile>("refreshFromFileSystemSync"), () => {
    it("should update the text", () => {
      const filePath = "/File.ts";
      const newText = "let t: string;";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile, firstChild } = getInfoFromText("class MyClass {}", { filePath, host });
      sourceFile.saveSync();
      expect(sourceFile.refreshFromFileSystemSync()).to.equal(FileSystemRefreshResult.NoChange);
      host.writeFileSync(filePath, newText);
      expect(sourceFile.refreshFromFileSystemSync()).to.equal(FileSystemRefreshResult.Updated);
      expect(firstChild.wasForgotten()).to.be.true;
      expect(sourceFile.isSaved()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(newText);
      host.deleteSync(filePath);
      expect(sourceFile.refreshFromFileSystemSync()).to.equal(FileSystemRefreshResult.Deleted);
      expect(sourceFile.wasForgotten()).to.be.true;
    });

    it("should throw when the read file throws an error other than file not found", () => {
      const filePath = "/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText("class MyClass {}", { filePath, host });
      sourceFile.saveSync();
      const error = new Error("");
      host.readFileSync = path => {
        throw error;
      };
      expect(() => sourceFile.refreshFromFileSystemSync()).to.throw(error);
    });
  });

  describe(nameof<SourceFile>("refreshFromFileSystem"), () => {
    it("should update the text", async () => {
      const filePath = "/File.ts";
      const newText = "let t: string;";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile, firstChild } = getInfoFromText("class MyClass {}", { filePath, host });
      await sourceFile.save();
      expect(await sourceFile.refreshFromFileSystem()).to.equal(FileSystemRefreshResult.NoChange);
      await host.writeFile(filePath, newText);
      expect(await sourceFile.refreshFromFileSystem()).to.equal(FileSystemRefreshResult.Updated);
      expect(firstChild.wasForgotten()).to.be.true;
      expect(sourceFile.isSaved()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(newText);
      await host.delete(filePath);
      expect(await sourceFile.refreshFromFileSystem()).to.equal(FileSystemRefreshResult.Deleted);
      expect(sourceFile.wasForgotten()).to.be.true;
    });

    it("should throw when the read file throws an error other than file not found", async () => {
      const filePath = "/File.ts";
      const host = getFileSystemHostWithFiles([]);
      const { sourceFile } = getInfoFromText("class MyClass {}", { filePath, host });
      await sourceFile.save();
      const error = new Error("");
      host.readFile = path => Promise.reject(error);

      // testing a promise rejection without an UnhandledPromiseRejectionWarning
      let didThrow = false;
      try {
        await sourceFile.refreshFromFileSystem();
      } catch (err) {
        didThrow = err === error;
      }

      expect(didThrow).to.be.true;
    });
  });

  describe(nameof<SourceFile>("getRelativePathTo"), () => {
    function doSourceFileTest(from: string, to: string, expected: string) {
      const project = new Project({ useInMemoryFileSystem: true });
      const fromFile = project.createSourceFile(from);
      const toFile = project.createSourceFile(to);
      expect(fromFile.getRelativePathTo(toFile)).to.equal(expected);
      // test providing a string
      expect(fromFile.getRelativePathTo(to)).to.equal(expected);
    }

    // most of these tests are in fileUtilsTests

    it("should get the relative path to a source file in a different directory", () => {
      doSourceFileTest("/dir/from.ts", "/dir2/to.ts", "../dir2/to.ts");
    });

    function doDirTest(from: string, to: string, expected: string) {
      const project = new Project({ useInMemoryFileSystem: true });
      const fromFile = project.createSourceFile(from);
      const toDir = project.createDirectory(to);
      expect(fromFile.getRelativePathTo(toDir)).to.equal(expected);
    }

    it("should get the relative path to a directory", () => {
      doDirTest("/dir/from.ts", "/dir2/dir3", "../dir2/dir3");
    });
  });

  describe(nameof<SourceFile>("getRelativePathAsModuleSpecifierTo"), () => {
    function doSourceFileTest(from: string, to: string, expected: string, compilerOptions?: CompilerOptions) {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
      const fromFile = project.createSourceFile(from);
      const toFile = from === to ? fromFile : project.createSourceFile(to);
      expect(fromFile.getRelativePathAsModuleSpecifierTo(toFile)).to.equal(expected);
      // test providing a string
      expect(fromFile.getRelativePathAsModuleSpecifierTo(to)).to.equal(expected);
    }

    it("should get the module specifier to a source file in a different directory", () => {
      doSourceFileTest("/dir/from.ts", "/dir2/to.ts", "../dir2/to");
    });

    it("should get the module specifier to a source file in the same directory", () => {
      doSourceFileTest("/dir/from.ts", "/dir/to.ts", "./to");
    });

    it("should get the module specifier to the same source file", () => {
      doSourceFileTest("/dir/file.ts", "/dir/file.ts", "./file");
    });

    it("should get the module specifier to a declaration file", () => {
      doSourceFileTest("/dir/from.ts", "/dir2/to.d.ts", "../dir2/to");
    });

    it("should get the module specifier to a declaration file that doing use a lower case extension", () => {
      doSourceFileTest("/dir/from.ts", "/dir2/to.D.TS", "../dir2/to");
    });

    it("should use an explicit index when specifying the index file in a different directory", () => {
      doSourceFileTest("/dir/file.ts", "/dir2/index.ts", "../dir2/index");
    });

    it("should use an explicit index when specifying the index file in a parent directory", () => {
      doSourceFileTest("/dir/parent/file.ts", "/dir/index.ts", "../index");
    });

    it("should use an explicit index when specifying the index file in a different directory that has different casing", () => {
      doSourceFileTest("/dir/file.ts", "/dir2/INDEX.ts", "../dir2/INDEX");
    });

    it("should use an explicit index when specifying the index file of a declaration file in a different directory", () => {
      doSourceFileTest("/dir/file.ts", "/dir2/index.d.ts", "../dir2/index");
    });

    // the module resolution mode no longer changes the answer: node10 was the only
    // mode that left the index implicit, and TypeScript 7 removed it along with classic.

    it("should use an implicit index when specifying the index file in the same directory", () => {
      doSourceFileTest("/dir/file.ts", "/dir/index.ts", "./index");
    });

    it("should use an implicit index when specifying the index file in the root directory", () => {
      doSourceFileTest("/file.ts", "/index.ts", "./index");
    });

    function doDirectoryTest(from: string, to: string, expected: string, compilerOptions?: CompilerOptions) {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
      const fromFile = project.createSourceFile(from);
      const toDirectory = project.createDirectory(to);
      expect(fromFile.getRelativePathAsModuleSpecifierTo(toDirectory)).to.equal(expected);
    }

    it("should get the path to a directory as a module specifier", () => {
      doDirectoryTest("/dir/file.ts", "/dir/dir2", "./dir2/index");
    });

    describe("node16 and nodenext extensions", () => {
      const compilerOptions = { moduleResolution: ModuleResolutionKind.NodeNext, module: ModuleKind.NodeNext };

      function getSpecifier(from: string, to: string, options: CompilerOptions = compilerOptions, packageType = "module") {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: options });
        project.getFileSystem().writeFileSync("/package.json", `{ "type": "${packageType}" }`);
        return project.createSourceFile(from).getRelativePathAsModuleSpecifierTo(project.createSourceFile(to));
      }

      const cases = [
        ["/dir2/to.ts", "../dir2/to.js"],
        ["/dir2/to.tsx", "../dir2/to.js"],
        ["/dir2/to.mts", "../dir2/to.mjs"],
        ["/dir2/to.cts", "../dir2/to.cjs"],
        ["/dir2/to.d.ts", "../dir2/to.js"],
        ["/dir2/to.d.mts", "../dir2/to.mjs"],
        ["/dir2/to.d.cts", "../dir2/to.cjs"],
        ["/dir2/index.ts", "../dir2/index.js"],
      ];

      for (const [to, expected] of cases) {
        it(`should get ${expected} for ${to} from an es module`, () => {
          expect(getSpecifier("/dir/from.ts", to)).to.equal(expected);
        });
      }

      it("should use .jsx for a tsx file when preserving jsx", () => {
        expect(getSpecifier("/dir/from.ts", "/dir2/to.tsx", { ...compilerOptions, jsx: ts.JsxEmit.Preserve })).to.equal("../dir2/to.jsx");
      });

      it("should add the extension for a .mts importer in a commonjs package", () => {
        expect(getSpecifier("/dir/from.mts", "/dir2/to.ts", compilerOptions, "commonjs")).to.equal("../dir2/to.js");
      });

      it("should not add an extension for a commonjs importer", () => {
        expect(getSpecifier("/dir/from.ts", "/dir2/to.ts", compilerOptions, "commonjs")).to.equal("../dir2/to");
        expect(getSpecifier("/dir/from.cts", "/dir2/to.ts")).to.equal("../dir2/to");
      });

      it("should not add an extension for bundler resolution", () => {
        const options = { moduleResolution: ModuleResolutionKind.Bundler, module: ModuleKind.ESNext };
        expect(getSpecifier("/dir/from.ts", "/dir2/to.ts", options)).to.equal("../dir2/to");
      });

      it("should add the extension to a directory's index file", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
        project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
        const fromFile = project.createSourceFile("/dir/from.ts");
        expect(fromFile.getRelativePathAsModuleSpecifierTo(project.createDirectory("/dir2"))).to.equal("../dir2/index.js");
      });

      for (const [indexName, expected] of [["index.mts", "../dir2/index.mjs"], ["index.cts", "../dir2/index.cjs"], ["index.d.mts", "../dir2/index.mjs"]]) {
        it(`should use the extension of a directory's ${indexName}`, () => {
          const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
          project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
          const fromFile = project.createSourceFile("/dir/from.ts");
          project.createSourceFile(`/dir2/${indexName}`);
          expect(fromFile.getRelativePathAsModuleSpecifierTo(project.getDirectoryOrThrow("/dir2"))).to.equal(expected);
        });
      }

      it("should handle .jsx, .d.js, and arbitrary extension declaration targets", () => {
        expect(getSpecifier("/dir/from.ts", "/dir2/to.jsx")).to.equal("../dir2/to.jsx");
        expect(getSpecifier("/dir/from.ts", "/dir2/to.d.js")).to.equal("../dir2/to.d.js");
        expect(getSpecifier("/dir/from.ts", "/dir2/styles.d.css.ts")).to.equal("../dir2/styles.css");
      });

      it("should use the extension when setting an import's module specifier to a source file", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions });
        project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
        const toFile = project.createSourceFile("/dir2/to.mts", "export const value = 1;");
        const fromFile = project.createSourceFile("/dir/from.ts", `import { value } from "./old.js";`);
        fromFile.getImportDeclarations()[0].setModuleSpecifier(toFile);
        expect(fromFile.getFullText()).to.equal(`import { value } from "../dir2/to.mjs";`);
      });
    });
  });

  describe(nameof<SourceFile>("getReferencingNodesInOtherSourceFiles"), () => {
    it("should get the imports, exports, import equals, and dynamic imports that reference this source file", () => {
      const fileText = "export interface MyInterface {}\nexport class MyClass {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface";`);
      const file2 = project.createSourceFile("/sub/file2.ts", `import * as interfaces from "../MyInterface";\nimport "./../MyInterface";`);
      const file3 = project.createSourceFile(
        "/sub/file3.ts",
        `export * from "../MyInterface";\n`
          + `import test = require("../MyInterface");\n`
          + `async function t() { const u = await import("../MyInterface"); }`,
      );
      const file4 = project.createSourceFile("/file4.ts", `export * from "./sub/MyInterface";\nimport "MyOtherFile";`);

      const referencing = sourceFile.getReferencingNodesInOtherSourceFiles();
      expect(referencing.map(r => r.getText()).sort())
        .to.deep.equal([
          ...[...file1.getImportDeclarations(), ...file2.getImportDeclarations(), ...file3.getExportDeclarations()].map(d => d.getText()),
          `import test = require("../MyInterface");`,
          `import("../MyInterface")`,
        ].sort());
    });

    it("should get the nodes that reference an index file", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/sub/index.ts" });
      const file1 = project.createSourceFile("/file.ts", `export * from "./sub";`);
      const file2 = project.createSourceFile("/file2.ts", `import "./sub/index";`);
      const referencing = sourceFile.getReferencingNodesInOtherSourceFiles();
      expect(referencing.map(r => r.getText()).sort())
        .to.deep.equal(
          [
            ...file1.getExportDeclarations(),
            ...file2.getImportDeclarations(),
          ].map(d => d.getText()).sort(),
        );
    });

    it("should keep the references up to date during manipulations", () => {
      const { sourceFile, project } = getInfoFromText("export class MyClass {}", { filePath: "/MyClass.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyClass} from "./MyClass";`);
      expect(sourceFile.getReferencingNodesInOtherSourceFiles().map(r => r.getText())).to.deep.equal([`import {MyClass} from "./MyClass";`]);
      file1.getImportDeclarations()[0].remove();
      expect(sourceFile.getReferencingNodesInOtherSourceFiles().map(r => r.getText())).to.deep.equal([]);
      file1.addExportDeclaration({ moduleSpecifier: "./MyClass" });
      expect(sourceFile.getReferencingNodesInOtherSourceFiles().map(r => r.getText())).to.deep.equal([`export * from "./MyClass";`]);
      file1.delete();
      expect(sourceFile.getReferencingNodesInOtherSourceFiles().map(r => r.getText())).to.deep.equal([]);
    });

    it("should get JSDocImportTag nodes referencing this source file without logging warnings", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const warnings: string[] = [];
      const originalWarn = console.warn;
      console.warn = (...args: unknown[]) => warnings.push(args.join(" "));
      project.enableLogging(true);
      try {
        const bar = project.createSourceFile("/bar.ts", "export interface Foo {}");
        const jsFile = project.createSourceFile("/a.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);

        const referencing = bar.getReferencingNodesInOtherSourceFiles();
        assert<Has<SourceFileReferencingNodes, JSDocImportTag>>(true);
        expect(referencing.length).to.equal(1);
        expect(Node.isJSDocImportTag(referencing[0])).to.be.true;
        expect(referencing[0]).to.be.instanceOf(JSDocImportTag);
        expect(referencing[0].getText()).to.equal(`@import { Foo } from "./bar"`);
        expect(bar.getReferencingLiteralsInOtherSourceFiles().map(l => l.getText())).to.deep.equal([`"./bar"`]);
        expect(bar.getReferencingSourceFiles()).to.deep.equal([jsFile]);
        expect(warnings).to.deep.equal([]);

        if (Node.isJSDocImportTag(referencing[0]))
          referencing[0].remove();
        expect(bar.getReferencingNodesInOtherSourceFiles()).to.deep.equal([]);
        expect(bar.getReferencingSourceFiles()).to.deep.equal([]);
      } finally {
        console.warn = originalWarn;
      }
    });
  });

  describe(nameof<SourceFile>("getReferencingLiteralsInOtherSourceFiles"), () => {
    // the tests in getReferencingNodesInOtherSourceFiles cover most of the testing here

    it("should get the imports, exports, import equals, and dynamic imports that reference this source file", () => {
      const fileText = "export interface MyInterface {}\nexport class MyClass {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface";`);
      const file2 = project.createSourceFile("/sub/file2.ts", `import * as interfaces from "../MyInterface";\nimport "./../MyInterface";`);
      const file3 = project.createSourceFile(
        "/sub/file3.ts",
        `export * from "../MyInterface";\n`
          + `import test = require("../MyInterface");\n`
          + `async function t() { const u = await import("../MyInterface"); }`,
      );
      const file4 = project.createSourceFile("/file4.ts", `export * from "./sub/MyInterface";\nimport "MyOtherFile";`);

      const referencing = sourceFile.getReferencingLiteralsInOtherSourceFiles();
      expect(referencing.map(r => r.getText()).sort())
        .to.deep.equal([
          ...[...file1.getImportDeclarations(), ...file2.getImportDeclarations(), ...file3.getExportDeclarations()]
            .map(d => d.getModuleSpecifier()!.getText()),
          `"../MyInterface"`,
          `"../MyInterface"`,
        ].sort());
    });
  });

  describe(nameof<SourceFile>("getReferencingSourceFiles"), () => {
    it("should get the source files that reference this source file", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface";`);
      const file2 = project.createSourceFile("/sub/file2.ts", `import * as interfaces from "../MyInterface";\nimport "./../MyInterface";`);
      const file3 = project.createSourceFile("/sub/file3.ts", `export * from "../MyInterface";`);
      const file4 = project.createSourceFile("/file4.ts", `export * from "./sub/MyInterface";\nimport "MyOtherFile";`);

      const referencing = sourceFile.getReferencingSourceFiles();
      expect(referencing.map(r => r.getFilePath()).sort()).to.deep.equal([file1, file2, file3].map(s => s.getFilePath()).sort());
    });
  });

  describe(nameof<SourceFile>("getReferencedSourceFiles"), () => {
    function expectResult(file: SourceFile, expectedSourceFiles: SourceFile[]) {
      expect(file.getReferencedSourceFiles().map(r => r.getFilePath()).sort())
        .to.deep.equal(expectedSourceFiles.map(s => s.getFilePath()).sort());
    }

    it("should get the source files that this source file references", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface"; export * from "../MyInterface";`);
      const file2 = project.createSourceFile("/file2.ts", `import {MyInterface} from "./MyInterface";`);
      const file3 = project.createSourceFile("/file3.ts", `export * from "./MyInterface";`);
      const file4 = project.createSourceFile("/file4.ts", `const t = import("./MyInterface");`);
      const file5 = project.createSourceFile("/file5.ts", `declare const t: import("./MyInterface").MyInterface;`);

      expectResult(sourceFile, []);
      expectResult(file1, [sourceFile]);
      expectResult(file2, [sourceFile]);
      expectResult(file3, [sourceFile]);
      expectResult(file4, [sourceFile]);
      expectResult(file5, [sourceFile]);
    });

    it("should resolve unresolved imports across multiple source files when the target file is added", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";`);
      const fileB = project.createSourceFile("/b.ts", `import "./c";`);

      expectResult(fileA, []);
      expectResult(fileB, []);

      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expect(fileC.getReferencingSourceFiles().map(f => f.getFilePath()).sort()).to.deep.equal(["/a.ts", "/b.ts"]);
      expectResult(fileA, [fileC]);
      expectResult(fileB, [fileC]);
    });

    it("should not throw when adding a source file after modifying a file with an unresolved import", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";`);
      expectResult(fileA, []);

      fileA.replaceWithText("export const x = 1;");
      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expectResult(fileA, []);
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([]);
    });

    it("should resolve an import after replacing file text with the same unresolved import", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";`);
      expectResult(fileA, []);

      fileA.replaceWithText(`import "./c";`);
      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([fileA]);
      expectResult(fileA, [fileC]);
    });

    it("should resolve an import after forgetting descendants without modifying the file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";`);
      expectResult(fileA, []);

      fileA.forgetDescendants();
      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([fileA]);
      expectResult(fileA, [fileC]);
    });

    it("should resolve remaining unresolved imports after removing one unresolved import", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";\nimport "./d";`);
      expectResult(fileA, []);

      // remove the second import so the reverse loop encounters the forgotten literal first
      fileA.getImportDeclarations()[1].remove();
      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([fileA]);
      expectResult(fileA, [fileC]);
    });

    it("should not throw when adding a source file after removing a file with an unresolved import", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileA = project.createSourceFile("/a.ts", `import "./c";`);
      expectResult(fileA, []);

      project.removeSourceFile(fileA);
      const fileC = project.createSourceFile("/c.ts", "export const c = 1;");
      expect(fileC.getReferencingSourceFiles()).to.deep.equal([]);
    });

    it("should resolve source files imported via tsconfig paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/src/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "vs/*": ["./vs/*"],
            },
          },
          include: ["./**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/b.ts", "export const b = 2;");
      fileSystem.writeFileSync("/repo/src/vs/editor/c.ts", "export const c = 3;");
      fileSystem.writeFileSync("/repo/src/vs/editor/d.ts", "export interface D {}");
      fileSystem.writeFileSync("/repo/src/vs/editor/e.ts", "export const e = 5;");
      fileSystem.writeFileSync(
        "/repo/src/vs/editor/editor.main.ts",
        `import { a } from "vs/editor/a";\n`
          + `import "vs/editor/b";\n`
          + `export * from "vs/editor/c";\n`
          + `export type T = import("vs/editor/d").D;\n`
          + `const p = import("vs/editor/e");\n`
          + `export { a, p };`,
      );

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");
      const fileB = project.getSourceFileOrThrow("/repo/src/vs/editor/b.ts");
      const fileC = project.getSourceFileOrThrow("/repo/src/vs/editor/c.ts");
      const fileD = project.getSourceFileOrThrow("/repo/src/vs/editor/d.ts");
      const fileE = project.getSourceFileOrThrow("/repo/src/vs/editor/e.ts");

      expectResult(main, [fileA, fileB, fileC, fileD, fileE]);
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([main]);
      expect(fileB.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve source files imported via tsconfig paths inherited through extends", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "vs/*": ["./src/vs/*"],
            },
          },
        }),
      );
      fileSystem.writeFileSync(
        "/repo/src/tsconfig.json",
        JSON.stringify({
          extends: "../tsconfig.base.json",
          include: ["./**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/vs/editor/edcore.main.ts", "export const core = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import "vs/editor/edcore.main";`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const core = project.getSourceFileOrThrow("/repo/src/vs/editor/edcore.main.ts");

      expectResult(main, [core]);
      expect(core.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve side-effect imports of non-module script files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/src/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "vs/*": ["./vs/*"],
            },
          },
          include: ["./**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/vs/editor/scriptOnly.ts", `console.log("side effect");`);
      fileSystem.writeFileSync("/repo/src/vs/editor/localScript.ts", `console.log("local side effect");`);
      fileSystem.writeFileSync("/repo/src/vs/editor/empty.ts", "");
      fileSystem.writeFileSync("/repo/src/vs/editor/ambient.d.ts", `declare module "ambient-mod" { export const x: number; }`);
      fileSystem.writeFileSync("/repo/node_modules/untyped-js/package.json", `{"name":"untyped-js","main":"index.js"}`);
      fileSystem.writeFileSync("/repo/node_modules/untyped-js/index.js", `module.exports = 1;`);
      fileSystem.writeFileSync(
        "/repo/src/vs/editor/editor.main.ts",
        `import "vs/editor/scriptOnly";\n`
          + `import "./localScript";\n`
          + `import "vs/editor/empty";\n`
          + `import "ambient-mod";\n`
          + `import "untyped-js";\n`
          + `const d = import("vs/editor/scriptOnly");\n`
          + `export { d };`,
      );

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const scriptOnly = project.getSourceFileOrThrow("/repo/src/vs/editor/scriptOnly.ts");
      const localScript = project.getSourceFileOrThrow("/repo/src/vs/editor/localScript.ts");
      const empty = project.getSourceFileOrThrow("/repo/src/vs/editor/empty.ts");

      expectResult(main, [scriptOnly, localScript, empty]);
      expect(scriptOnly.getReferencingSourceFiles()).to.deep.equal([main]);
      expect(localScript.getReferencingSourceFiles()).to.deep.equal([main]);
      expect(empty.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve an unresolved side-effect import when a non-module script file is added later", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const fileA = project.createSourceFile("/a.ts", `import "./script";`);
      expectResult(fileA, []);

      const script = project.createSourceFile("/script.ts", `console.log("loaded");`);
      expectResult(fileA, [script]);
      expect(script.getReferencingSourceFiles()).to.deep.equal([fileA]);
    });

    it("should resolve programmatic compilerOptions.paths relative to tsConfigFilePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        compilerOptions: {
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");

      expectResult(main, [fileA]);
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve programmatic compilerOptions.paths overriding an extended base tsconfig", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "old/*": ["./old/*"],
            },
          },
        }),
      );
      fileSystem.writeFileSync(
        "/repo/src/tsconfig.json",
        JSON.stringify({
          extends: "../tsconfig.base.json",
          include: ["./**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        compilerOptions: {
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");

      expectResult(main, [fileA]);
    });

    it("should resolve paths configured later via project.compilerOptions.set with tsConfigFilePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        skipLoadingLibFiles: true,
      });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");
      expectResult(main, []);

      project.compilerOptions.set({
        paths: {
          "vs/*": ["./vs/*"],
        },
      });
      expectResult(main, [fileA]);
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve relative programmatic pathsBasePath without corrupting source file paths", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          pathsBasePath: "./src",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
      });
      const main = project.createSourceFile("/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);
      const fileA = project.createSourceFile("/src/vs/editor/a.ts", "export const a = 1;");

      expectResult(main, [fileA]);
      expect(fileA.getFilePath()).to.equal("/src/vs/editor/a.ts");
      expect(project.getSourceFiles("/src/**/*.ts").map(s => s.getFilePath()).sort())
        .to.deep.equal(["/src/vs/editor/a.ts", "/src/vs/editor/editor.main.ts"]);
    });

    it("should resolve relative programmatic pathsBasePath against tsConfigFilePath directory", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        compilerOptions: {
          pathsBasePath: ".",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");

      expectResult(main, [fileA]);
      expect(fileA.getFilePath()).to.equal("/repo/src/vs/editor/a.ts");
    });

    it("should resolve non-module script files for export, import-equals, and import-type references", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const scriptExport = project.createSourceFile("/scriptExport.ts", `console.log("export");`);
      const scriptRequire = project.createSourceFile("/scriptRequire.ts", `console.log("require");`);
      const scriptType = project.createSourceFile("/scriptType.ts", `console.log("type");`);
      const main = project.createSourceFile(
        "/main.ts",
        `export * from "./scriptExport";\n`
          + `import req = require("./scriptRequire");\n`
          + `declare const t: import("./scriptType").Foo;\n`
          + `export { req, t };`,
      );

      expectResult(main, [scriptExport, scriptRequire, scriptType]);
      expect(scriptExport.getReferencingSourceFiles()).to.deep.equal([main]);
      expect(scriptRequire.getReferencingSourceFiles()).to.deep.equal([main]);
      expect(scriptType.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should respect NodeNext dual-export resolution modes when resolving non-module script files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts" },
              require: { types: "./cjs.d.cts" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/node_modules/dual-pkg/esm.d.mts", `declare const esmGlobal: number;`);
      fileSystem.writeFileSync("/node_modules/dual-pkg/cjs.d.cts", `declare const cjsGlobal: number;`);

      const project = new Project({
        fileSystem,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
          moduleDetection: ts.ModuleDetectionKind.Legacy,
        },
        skipLoadingLibFiles: true,
      });

      const esmSideEffect = project.createSourceFile("/esmSideEffect.mts", `import "dual-pkg";`);
      const esmRequireTypeImport = project.createSourceFile(
        "/esmRequireTypeImport.mts",
        `import type {} from "dual-pkg" with { "resolution-mode": "require" };`,
      );
      const esmRequireExport = project.createSourceFile(
        "/esmRequireExport.mts",
        `export type * from "dual-pkg" with { "resolution-mode": "require" };`,
      );
      const esmRequireImportType = project.createSourceFile(
        "/esmRequireImportType.mts",
        `export type T = import("dual-pkg", { with: { "resolution-mode": "require" } }).Foo;`,
      );
      const cjsRequire = project.createSourceFile("/cjsRequire.cts", `import pkg = require("dual-pkg"); export { pkg };`);
      const cjsDynamicImport = project.createSourceFile("/cjsDynamicImport.cts", `export const p = import("dual-pkg");`);

      expect(esmSideEffect.getImportDeclarations()[0].getModuleSpecifier().getSymbol()).to.be.undefined;
      expect(esmSideEffect.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/esm.d.mts"]);
      expect(esmRequireTypeImport.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/cjs.d.cts"]);
      expect(esmRequireExport.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/cjs.d.cts"]);
      expect(esmRequireImportType.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/cjs.d.cts"]);
      expect(cjsRequire.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/cjs.d.cts"]);
      expect(cjsDynamicImport.getReferencedSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/node_modules/dual-pkg/esm.d.mts"]);
    });

    it("should resolve programmatic paths with a relative configFilePath without doubling pathsBasePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/repo";
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        compilerOptions: {
          configFilePath: "src/tsconfig.json",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.addSourceFileAtPath("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.addSourceFileAtPath("/repo/src/vs/editor/a.ts");

      expectResult(main, [fileA]);
      expect(fileA.getFilePath()).to.equal("/repo/src/vs/editor/a.ts");
    });

    it("should resolve paths from defaultCompilerOptions with configFilePath including after reset", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        defaultCompilerOptions: {
          configFilePath: "/repo/src/tsconfig.json",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.addSourceFileAtPath("/repo/src/vs/editor/editor.main.ts");
      const fileA = project.addSourceFileAtPath("/repo/src/vs/editor/a.ts");

      expectResult(main, [fileA]);

      project.compilerOptions.set({ paths: undefined });
      expectResult(main, []);

      project.compilerOptions.reset();
      expectResult(main, [fileA]);
    });

    it("should resolve relative backslash pathsBasePath without corrupting source file paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/repo";
      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          pathsBasePath: ".\\src",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
      });
      const main = project.createSourceFile("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);
      const fileA = project.createSourceFile("/repo/src/vs/editor/a.ts", "export const a = 1;");

      expectResult(main, [fileA]);
      expect(fileA.getFilePath()).to.equal("/repo/src/vs/editor/a.ts");
    });

    it("should resolve a deferred path-mapped target file added after inspection with tsConfigFilePath and relative pathsBasePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        compilerOptions: {
          pathsBasePath: ".",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/editor.main.ts");
      expectResult(main, []);

      const fileA = project.createSourceFile("/repo/src/vs/editor/a.ts", "export const a = 1;");
      expectResult(main, [fileA]);
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve a deferred path-mapped target file added after inspection with relative configFilePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/repo";
      fileSystem.writeFileSync("/repo/src/vs/editor/editor.main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({
        fileSystem,
        compilerOptions: {
          configFilePath: "src/tsconfig.json",
          paths: {
            "vs/*": ["./vs/*"],
          },
        },
        skipLoadingLibFiles: true,
      });
      const main = project.addSourceFileAtPath("/repo/src/vs/editor/editor.main.ts");
      expectResult(main, []);

      const fileA = project.createSourceFile("/repo/src/vs/editor/a.ts", "export const a = 1;");
      expectResult(main, [fileA]);
      expect(fileA.getReferencingSourceFiles()).to.deep.equal([main]);
    });

    it("should get source files referenced via JSDoc @import tags and resolve newly created targets", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const bar = project.createSourceFile("/bar.ts", "export interface Foo {}");
      const script = project.createSourceFile("/script.js", `console.log("side effect");`);
      const jsFile = project.createSourceFile(
        "/a.js",
        `/**\n * @import { Foo } from "./bar"\n * @import * as s from "./script"\n * @import { Later } from "./later"\n */\nconst x = 1;`,
      );

      expectResult(jsFile, [bar, script]);

      const later = project.createSourceFile("/later.ts", "export interface Later {}");
      expectResult(jsFile, [bar, script, later]);
      expect(later.getReferencingSourceFiles()).to.deep.equal([jsFile]);
    });
  });

  describe(nameof<SourceFile>("getNodesReferencingOtherSourceFiles"), () => {
    function expectResult(file: SourceFile, expectedNodes: string[]) {
      expect(file.getNodesReferencingOtherSourceFiles().map(n => n.getText()).sort())
        .to.deep.equal(expectedNodes.sort());
    }

    it("should get the nodes in this source file that reference other source files", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface"; export * from "../MyInterface";`);
      const file2 = project.createSourceFile("/file2.ts", `import {MyInterface} from "./MyInterface";`);
      const file3 = project.createSourceFile("/file3.ts", `export * from "./MyInterface";`);
      const file4 = project.createSourceFile("/file4.ts", `const t = import("./MyInterface");`);

      expectResult(sourceFile, []);
      expectResult(file1, [`import {MyInterface} from "./MyInterface";`, `export * from "../MyInterface";`]);
      expectResult(file2, [`import {MyInterface} from "./MyInterface";`]);
      expectResult(file3, [`export * from "./MyInterface";`]);
      expectResult(file4, [`import("./MyInterface")`]);
    });

    it("should include JSDocImportTag nodes referencing other source files", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      project.createSourceFile("/bar.ts", "export interface Foo {}");
      const jsFile = project.createSourceFile("/a.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);

      const nodes = jsFile.getNodesReferencingOtherSourceFiles();
      expect(nodes.length).to.equal(1);
      expect(nodes[0]).to.be.instanceOf(JSDocImportTag);
      expect(nodes[0].getText()).to.equal(`@import { Foo } from "./bar"`);
    });
  });

  describe(nameof<SourceFile>("getLiteralsReferencingOtherSourceFiles"), () => {
    function expectResult(file: SourceFile, expectedNodes: string[]) {
      expect(file.getLiteralsReferencingOtherSourceFiles().map(n => n.getText()).sort())
        .to.deep.equal(expectedNodes.sort());
    }

    it("should get the nodes in this source file that reference other source files", () => {
      const fileText = "export interface MyInterface {}";
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/MyInterface.ts" });
      const file1 = project.createSourceFile("/file.ts", `import {MyInterface} from "./MyInterface"; export * from "../MyInterface";`);
      const file2 = project.createSourceFile("/file2.ts", `import {MyInterface} from "./MyInterface";`);
      const file3 = project.createSourceFile("/file3.ts", `export * from "./MyInterface";`);
      const file4 = project.createSourceFile("/file4.ts", `const t = import("./MyInterface");`);

      expectResult(sourceFile, []);
      expectResult(file1, [`"./MyInterface"`, `"../MyInterface"`]);
      expectResult(file2, [`"./MyInterface"`]);
      expectResult(file3, [`"./MyInterface"`]);
      expectResult(file4, [`"./MyInterface"`]);
    });
  });

  describe(nameof<SourceFile>("getExtension"), () => {
    function doTest(filePath: string, extension: string) {
      const { sourceFile } = getInfoFromText("", { filePath });
      expect(sourceFile.getExtension()).to.equal(extension);
    }

    // most of these tests are in FileUtils
    it("should get the source file's extension when a .ts file", () => {
      doTest("/MyInterface.ts", ".ts");
    });

    it("should get the source file's extension when a .js file", () => {
      doTest("/MyInterface.js", ".js");
    });

    it("should get the source file's extension when a .d.ts file", () => {
      doTest("/MyInterface.d.ts", ".d.ts");
    });
  });

  describe(nameof<SourceFile>("getBaseNameWithoutExtension"), () => {
    function doTest(filePath: string, baseNameWithoutExtension: string) {
      const { sourceFile } = getInfoFromText("", { filePath });
      expect(sourceFile.getBaseNameWithoutExtension()).to.equal(baseNameWithoutExtension);
    }

    it("should get the source file's extension when a .ts file", () => {
      doTest("/MyInterface.ts", "MyInterface");
    });

    it("should get the source file's extension when a .js file", () => {
      doTest("/MyInterface.js", "MyInterface");
    });

    it("should get the source file's extension when a .d.ts file", () => {
      doTest("/MyInterface.d.ts", "MyInterface");
    });
  });

  describe(nameof<SourceFile>("organizeImports"), () => {
    function doTest(fileText: string, otherFiles: { path: string; text: string }[], expectedText: string) {
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "/main.ts" });
      otherFiles.forEach(f => project.createSourceFile(f.path, f.text));
      sourceFile.organizeImports();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should organize imports and remove unused ones", () => {
      const startText = "import MyInterface from './MyInterface';\nimport MyClass from './MyClass';\n"
        + "import UnusedInterface from './UnusedInterface';\n\n"
        + "const myVar: MyInterface = new MyClass();";
      const expectedText = "import MyClass from './MyClass';\nimport MyInterface from './MyInterface';\n\n"
        + "const myVar: MyInterface = new MyClass();";
      doTest(startText, [
        { path: "/MyClass.ts", text: "export default class MyClass {}" },
        { path: "/MyInterface.ts", text: "export default interface MyInterface {}" },
        { path: "/UnusedInterface.ts", text: "export default interface MyUnusedInterface {}" },
      ], expectedText);
    });
  });

  describe(nameof<SourceFile>("fixMissingImports"), () => {
    function doTest(fileText: string, otherFiles: { path: string; text: string }[], expectedText: string, formatSettings?: FormatCodeSettings) {
      const { sourceFile, project } = getInfoFromText(fileText, { filePath: "./main.ts" });
      otherFiles.forEach(f => project.createSourceFile(f.path, f.text));
      sourceFile.getDescendants(); // wrap everything to test adding the new nodes when everything is wrapped
      sourceFile.fixMissingImports(formatSettings);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should add missing imports when there are none", () => {
      const startText = "const t = new MyClass();\nconst u: MyInterface = {};";
      const expectedText = `import MyClass from "./MyClass";\nimport { MyInterface } from "./MyInterface";\n\n${startText}`;
      doTest(startText, [
        { path: "/MyClass.ts", text: "export default class MyClass {}" },
        { path: "/MyInterface.ts", text: "export interface MyInterface {}" },
      ], expectedText);
    });

    it("should add missing imports after removing an import before leading whitespace", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "import foo from \"./bar\"; console.log(qux);");
      project.createSourceFile("baz.ts", "export const qux = 1;");
      sourceFile.getImportDeclarations().forEach(i => i.replaceWithText(""));
      expect(sourceFile.getFullText()).to.equal(" console.log(qux);");
      const statement = sourceFile.getStatements()[0];
      const descendants = statement.getDescendants();
      const syntaxList = sourceFile.getChildSyntaxListOrThrow();

      sourceFile.fixMissingImports();

      // TypeScript 7 matches the leading indentation of the line the import is inserted above
      expect(sourceFile.getFullText()).to.equal(" import { qux } from \"./baz\";\n\n console.log(qux);");
      expect(sourceFile.getChildSyntaxListOrThrow()).to.equal(syntaxList);
      expect(sourceFile.getStatements()[1]).to.equal(statement);
      expect(statement.getDescendants()).to.have.ordered.members(descendants);
    });

    it("should add missing imports when there are none when using \r\n newlines", () => {
      const startText = "const t = new MyClass();\nconst u: MyInterface = {};";
      const expectedText = `import MyClass from "./MyClass";\r\nimport { MyInterface } from "./MyInterface";\r\n\r\n${startText}`;
      doTest(
        startText,
        [
          { path: "/MyClass.ts", text: "export default class MyClass {}" },
          { path: "/MyInterface.ts", text: "export interface MyInterface {}" },
        ],
        expectedText,
        {
          newLineCharacter: "\r\n",
        },
      );
    });

    it("should use the quote kind from the manipulation settings", () => {
      const project = new Project({ useInMemoryFileSystem: true, manipulationSettings: { quoteKind: QuoteKind.Single } });
      project.createSourceFile("/MyClass.ts", "export class MyClass {}");
      const sourceFile = project.createSourceFile("/main.ts", "const t = new MyClass();");
      sourceFile.fixMissingImports();
      expect(sourceFile.getFullText()).to.equal("import { MyClass } from './MyClass';\n\nconst t = new MyClass();");
    });

    it("should add missing imports when some exist", () => {
      const startText = `import MyClass from "./MyClass";\n\nconst t = new MyClass();\nconst u: MyInterface = {};`;
      const expectedText =
        `import MyClass from "./MyClass";\nimport { MyInterface } from "./MyInterface";\n\nconst t = new MyClass();\nconst u: MyInterface = {};`;
      doTest(startText, [
        { path: "/MyClass.ts", text: "export default class MyClass {}" },
        { path: "/MyInterface.ts", text: "export interface MyInterface {}" },
      ], expectedText);
    });

    it("should do nothing when both exist", () => {
      const startText =
        `import MyClass from "./MyClass";\nimport { MyInterface } from "./MyInterface";\n\nconst t = new MyClass();\nconst u: MyInterface = {};`;
      const expectedText = startText;
      doTest(startText, [
        { path: "/MyClass.ts", text: "export default class MyClass {}" },
        { path: "/MyInterface.ts", text: "export interface MyInterface {}" },
      ], expectedText);
    });

    it("should add missing ones in existing named imports", () => {
      const startText =
        `import { MyClass } from "./MyClass";\n\nconst t = new MyClass();\nconst u: MyInterface = {};\nconst v = new MyClass2();\nconst w = new MyClass3()`;
      const expectedText =
        `import { MyClass, MyClass2, MyClass3 } from "./MyClass";\nimport { MyInterface } from "./MyInterface";\n\nconst t = new MyClass();\n`
        + `const u: MyInterface = {};\nconst v = new MyClass2();\nconst w = new MyClass3()`;
      doTest(startText, [
        { path: "/MyClass.ts", text: "export class MyClass {} export class MyClass2 {} export class MyClass3 {}" },
        { path: "/MyInterface.ts", text: "export interface MyInterface {}" },
      ], expectedText);
    });

    it("should not forget nodes", () => {
      const startText =
        `import { MyClass } from "./MyClass";\n\nconst t = new MyClass();\nconst u: MyInterface = {};\nconst v = new MyClass2();\nconst w = new MyClass3()`;
      const { sourceFile, project } = getInfoFromText(startText);
      project.createSourceFile("/MyClass.ts", "export class MyClass {} export class MyClass2 {} export class MyClass3 {}");
      project.createSourceFile("/MyInterface.ts", "export interface MyInterface {}");
      const w = sourceFile.getVariableDeclaration("w")!.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);
      const i = sourceFile.getImportDeclarations()[0];
      sourceFile.fixMissingImports();
      expect(w.wasForgotten()).to.be.false;
      expect(i.wasForgotten()).to.be.false;
    });

    describe("text changes that replace text", () => {
      const bazFile = { path: "/baz.ts", text: "export const qux = 1;\nexport type Qux = number;" };

      function doReplacementTest(startText: string, expectedText: string, wrapDescendants: boolean) {
        const { sourceFile, project } = getInfoFromText(startText, { filePath: "/main.ts" });
        project.createSourceFile(bazFile.path, bazFile.text);
        if (wrapDescendants)
          sourceFile.getDescendants();
        sourceFile.fixMissingImports();
        expect(sourceFile.getFullText()).to.equal(expectedText);
        expect(sourceFile.getDescendants().length).to.be.greaterThan(0);
      }

      for (const wrapDescendants of [false, true]) {
        const suffix = wrapDescendants ? "wrapped" : "not wrapped";

        it(`should remove the type keyword from a type only import when descendants are ${suffix}`, () => {
          doReplacementTest(
            `import type { Qux } from "./baz";\nlet a: Qux; console.log(qux);`,
            `import { qux, type Qux } from "./baz";\nlet a: Qux; console.log(qux);`,
            wrapDescendants,
          );
        });

        it(`should replace empty named imports when descendants are ${suffix}`, () => {
          doReplacementTest(
            `import {} from "./baz";\nconsole.log(qux);`,
            `import { qux } from "./baz";\nconsole.log(qux);`,
            wrapDescendants,
          );
        });
      }

      it("should handle a replacement along with new import declarations", () => {
        const { sourceFile, project } = getInfoFromText(
          `import {} from "./baz";\nimport { b } from "./mid";\nconsole.log(qux, b, c, z);`,
          { filePath: "/main.ts" },
        );
        project.createSourceFile(bazFile.path, bazFile.text);
        project.createSourceFile("/mid.ts", "export const b = 1; export const c = 2;");
        project.createSourceFile("/zed.ts", "export const z = 1;");
        sourceFile.getDescendants();
        const midImport = sourceFile.getImportDeclarations()[1];

        sourceFile.fixMissingImports();

        expect(sourceFile.getFullText()).to.equal(
          `import { qux } from "./baz";\nimport { b, c } from "./mid";\nimport { z } from "./zed";\nconsole.log(qux, b, c, z);`,
        );
        expect(midImport.wasForgotten()).to.be.false;
      });

      it("should handle a replacement along with an insert within another statement", () => {
        const { sourceFile, project } = getInfoFromText(
          `import {} from "./mid";\nimport type * as N from "./baz";\nconsole.log(qux, b);`,
          { filePath: "/main.ts" },
        );
        project.createSourceFile(bazFile.path, bazFile.text);
        project.createSourceFile("/mid.ts", "export const b = 1;");
        sourceFile.getDescendants();

        sourceFile.fixMissingImports();

        expect(sourceFile.getFullText()).to.contain(`import { b } from "./mid";`);
        expect(sourceFile.getFullText()).to.contain("N.qux");
        expect(sourceFile.getDescendants().length).to.be.greaterThan(0);
      });

      it("should keep wrapped statements between two replaced statements valid", () => {
        const { sourceFile, project } = getInfoFromText(
          `import {} from "./baz";\n// keep\nconst k = 1;\nimport {} from "./zed";\nconsole.log(qux, zed);`,
          { filePath: "/main.ts" },
        );
        project.createSourceFile(bazFile.path, bazFile.text);
        project.createSourceFile("/zed.ts", "export const zed = 1;");
        const variableStatement = sourceFile.getVariableStatementOrThrow(s => s.getText().includes("k"));
        const descendants = variableStatement.getDescendants();

        sourceFile.fixMissingImports();

        expect(sourceFile.getFullText()).to.equal(
          `import { qux } from "./baz";\n// keep\nconst k = 1;\nimport { zed } from "./zed";\nconsole.log(qux, zed);`,
        );
        expect(variableStatement.wasForgotten()).to.be.false;
        expect(variableStatement.getDescendants()).to.have.ordered.members(descendants);
      });

      it("should keep wrapped nodes outside the replaced statement valid", () => {
        const { sourceFile, project } = getInfoFromText(
          `import type { Qux } from "./baz";\nlet a: Qux; console.log(qux);`,
          { filePath: "/main.ts" },
        );
        project.createSourceFile(bazFile.path, bazFile.text);
        const statement = sourceFile.getStatements()[1];
        const descendants = statement.getDescendants();

        sourceFile.fixMissingImports();

        expect(statement.wasForgotten()).to.be.false;
        expect(statement.getText()).to.equal("let a: Qux;");
        expect(statement.getDescendants()).to.have.ordered.members(descendants);
      });
    });
  });

  describe(nameof<SourceFile>("getImportStringLiterals"), () => {
    function doTest(fileText: string, expectedLiterals: string[], importHelpers = false) {
      const { sourceFile } = getInfoFromText(fileText, { filePath: "/main.ts", compilerOptions: { importHelpers } });
      expect(sourceFile.getImportStringLiterals().map(l => l.getText())).to.deep.equal(expectedLiterals);
    }

    it("should get the string literals used in imports and exports", () => {
      const startText = `import './MyInterface';\nimport MyClass from "./MyClass";\n`
        + `import * as UnusedInterface from "absolute-path";\nexport * from "./export";`;
      doTest(startText, [`'./MyInterface'`, `"./MyClass"`, `"absolute-path"`, `"./export"`]);
    });

    it("should not include the import helpers", () => {
      // need to include code that will generate something like __extends so the import gets added
      const startText = `import './MyInterface';\nclass Base {} class Child extends Base {}`;
      doTest(startText, [`'./MyInterface'`], true);
    });
  });

  describe(nameof<SourceFile>("getPathReferenceDirectives"), () => {
    it("should get when they exist", () => {
      const { sourceFile } = getInfoFromText("/// <reference path='file.d.ts' />");
      const referencedFiles = sourceFile.getPathReferenceDirectives();
      expect(referencedFiles.map(f => f.getFileName())).to.deep.equal(["file.d.ts"]);
      expect(referencedFiles[0].getResolutionMode()).to.be.undefined;
      expect(referencedFiles[0].isPreserved()).to.be.false;
    });

    it("should get preserve metadata when specified", () => {
      const { sourceFile } = getInfoFromText("/// <reference path='a.d.ts' preserve='true' />\n/// <reference path='b.d.ts' preserve='false' />");
      const referencedFiles = sourceFile.getPathReferenceDirectives();
      expect(referencedFiles.map(f => ({ fileName: f.getFileName(), resolutionMode: f.getResolutionMode(), preserved: f.isPreserved() }))).to.deep.equal([
        { fileName: "a.d.ts", resolutionMode: undefined, preserved: true },
        { fileName: "b.d.ts", resolutionMode: undefined, preserved: false },
      ]);
    });

    it("should forget them after a manipulation", () => {
      const { sourceFile } = getInfoFromText("/// <reference path='file.d.ts' />");
      const referencedFiles = sourceFile.getPathReferenceDirectives();
      sourceFile.replaceWithText("");
      expect(referencedFiles[0].wasForgotten()).to.be.true;
      expect(sourceFile.getPathReferenceDirectives().length).to.equal(0);
    });
  });

  describe(nameof<SourceFile>("getTypeReferenceDirectives"), () => {
    it("should get when they exist", () => {
      const { sourceFile } = getInfoFromText("/// <reference types='file.d.ts' />");
      const typeReferenceDirectives = sourceFile.getTypeReferenceDirectives();
      expect(typeReferenceDirectives.map(f => f.getFileName())).to.deep.equal(["file.d.ts"]);
      expect(typeReferenceDirectives[0].getResolutionMode()).to.be.undefined;
      expect(typeReferenceDirectives[0].isPreserved()).to.be.false;
    });

    it("should get resolution-mode and preserve metadata when specified", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference types="foo" resolution-mode="import" preserve="true" />\n`
          + `/// <reference types="bar" resolution-mode="require" preserve="false" />\n`
          + `/// <reference types="baz" />`,
      );
      const directives = sourceFile.getTypeReferenceDirectives();
      expect(directives.map(d => ({
        fileName: d.getFileName(),
        resolutionMode: d.getResolutionMode(),
        preserved: d.isPreserved(),
      }))).to.deep.equal([
        { fileName: "foo", resolutionMode: ModuleKind.ESNext, preserved: true },
        { fileName: "bar", resolutionMode: ModuleKind.CommonJS, preserved: false },
        { fileName: "baz", resolutionMode: undefined, preserved: false },
      ]);
    });

    it("should forget them after a manipulation", () => {
      const { sourceFile } = getInfoFromText("/// <reference types='es2017.string' />");
      const directives = sourceFile.getTypeReferenceDirectives();
      sourceFile.replaceWithText("");
      expect(directives[0].wasForgotten()).to.be.true;
      expect(sourceFile.getTypeReferenceDirectives().length).to.equal(0);
    });
  });

  describe(nameof<SourceFile>("applyTextChanges"), () => {
    // there are more tests for this functionality elsewhere... this is just testing the applyTextChanges api

    it("should apply the file text change when using a wrapped object", () => {
      const { sourceFile } = getInfoFromText("test;");
      const change = new TextChange({ newText: "console;", span: { start: 0, length: 0 } });
      sourceFile.applyTextChanges([change]);
      expect(sourceFile.getText()).to.equal("console;test;");
    });

    it("should apply the file text change when using a compiler object", () => {
      const { sourceFile } = getInfoFromText("test;");
      sourceFile.applyTextChanges([
        { newText: "console;", span: { start: 0, length: 0 } },
        { newText: "asdf;", span: { start: 0, length: 5 } },
      ]);
      expect(sourceFile.getText()).to.equal("console;asdf;");
    });
  });

  describe(nameof<SourceFile>("getLibReferenceDirectives"), () => {
    it("should get when they exist", () => {
      const { sourceFile } = getInfoFromText("/// <reference lib='es2017.string' />");
      const directives = sourceFile.getLibReferenceDirectives();
      expect(directives.map(f => f.getFileName())).to.deep.equal(["es2017.string"]);
      expect(directives[0].getResolutionMode()).to.be.undefined;
      expect(directives[0].isPreserved()).to.be.false;
    });

    it("should get preserve metadata when specified", () => {
      const { sourceFile } = getInfoFromText("/// <reference lib='es2020' preserve='true' />\n/// <reference lib='dom' preserve='false' />");
      const directives = sourceFile.getLibReferenceDirectives();
      expect(directives.map(d => ({ fileName: d.getFileName(), resolutionMode: d.getResolutionMode(), preserved: d.isPreserved() }))).to.deep.equal([
        { fileName: "es2020", resolutionMode: undefined, preserved: true },
        { fileName: "dom", resolutionMode: undefined, preserved: false },
      ]);
    });

    it("should forget them after a manipulation", () => {
      const { sourceFile } = getInfoFromText("/// <reference lib='es2017.string' />");
      const directives = sourceFile.getLibReferenceDirectives();
      sourceFile.replaceWithText("");
      expect(directives[0].wasForgotten()).to.be.true;
      expect(sourceFile.getLibReferenceDirectives().length).to.equal(0);
    });
  });

  describe(nameof<SourceFile>("getStructure"), () => {
    function doTest(fileText: string, expected: SourceFileStructure) {
      const { sourceFile } = getInfoFromText(fileText);
      expect(sourceFile.getStructure()).to.deep.equal(expected);
    }

    it("should only get the statements", () => {
      const startText = `import {I} from './I';
export class A implements I {}
class B extends A {}
export interface J extends I {}
interface K extends J {}
export function f(){}
function g(){}
export type T = any;
export enum U {}
namespace ns{interface nsi{}}
const t = 5;`;

      doTest(startText, {
        kind: StructureKind.SourceFile,
        statements: [
          fillStructures.importDeclaration({
            namedImports: [fillStructures.importSpecifier({ name: "I" })],
            moduleSpecifier: "./I",
          }),
          fillStructures.classDeclaration({
            isExported: true,
            name: "A",
            implements: ["I"],
          }),
          fillStructures.classDeclaration({
            name: "B",
            extends: "A",
          }),
          fillStructures.interfaceDeclaration({
            isExported: true,
            name: "J",
            extends: ["I"],
          }),
          fillStructures.interfaceDeclaration({
            name: "K",
            extends: ["J"],
          }),
          fillStructures.functionDeclaration({
            isExported: true,
            name: "f",
            overloads: [],
            statements: [],
          }),
          fillStructures.functionDeclaration({
            name: "g",
            overloads: [],
            statements: [],
          }),
          fillStructures.typeAlias({
            isExported: true,
            name: "T",
            type: "any",
          }),
          fillStructures.enumDeclaration({
            isExported: true,
            name: "U",
          }),
          fillStructures.moduleDeclaration({
            name: "ns",
            statements: [fillStructures.interfaceDeclaration({
              name: "nsi",
            })],
          }),
          fillStructures.variableStatement({
            declarationKind: VariableDeclarationKind.Const,
            declarations: [fillStructures.variableDeclaration({
              name: "t",
              initializer: "5",
            })],
          }),
        ],
      });
    });
  });

  describe(nameof<SourceFile>("getLineAndColumnAtPos"), () => {
    function doTest(code: string, pos: number, expected: { line: number; column: number } | "throw") {
      const { sourceFile } = getInfoFromText(code);
      if (expected === "throw")
        expect(() => sourceFile.getLineAndColumnAtPos(pos)).to.throw();
      else
        expect(sourceFile.getLineAndColumnAtPos(pos)).to.deep.equal(expected);
    }

    it("should return line and column numbers at given position in single line source files", () => {
      doTest(``, 0, { line: 1, column: 1 });
      const code = `interface I { m1(): void }`;
      doTest(code, 3, { line: 1, column: 4 });
      doTest(code, 0, { line: 1, column: 1 });
      doTest(code, code.length, { line: 1, column: code.length + 1 });
    });

    it("should return line and column numbers at given position in empty first line source files", () => {
      const code = `\ninterface I { m1(): void }`;
      doTest(code, 0, { line: 1, column: 1 });
      doTest(code, 1, { line: 2, column: 1 });
      doTest(code, code.length, { line: 2, column: code.length });
    });

    it("should return line and column numbers at given position in multiple lines and comments source file", () => {
      const code = `
/**
 * Lorem ipsum
 */
interface I {
}
// tail
`;
      doTest(code, 0, { line: 1, column: 1 });
      doTest(code, 1, { line: 2, column: 1 });
      doTest(code, code.indexOf("Lorem ipsum") - 3, { line: 3, column: 1 });
      doTest(code, code.indexOf("Lorem ipsum") + "Lorem ipsum".length, { line: 3, column: " * Lorem ipsum".length + 1 });
      doTest(code, code.indexOf("// tail") + "// tail".length, { line: 7, column: 8 });
      doTest(code, code.indexOf("// tail") + "// tail".length + 1, { line: 8, column: 1 });
    });

    it("should throw for invalid positions", () => {
      doTest(`var a = 1`, `var a = 1`.length + 1, "throw");
      doTest(``, 1, "throw");
      doTest(`interface I { m1(): void }`, 1000, "throw");
      doTest(`\ninterface I {\n m1(): void }`, -1, "throw");
    });

    it("should handle \\r\\n and \\r newlines", () => {
      const crlf = "a\r\nb";
      doTest(crlf, 0, { line: 1, column: 1 });
      doTest(crlf, 1, { line: 1, column: 2 });
      doTest(crlf, 2, { line: 1, column: 3 });
      doTest(crlf, 3, { line: 2, column: 1 });
      doTest(crlf, 4, { line: 2, column: 2 });

      const cr = "a\rb";
      doTest(cr, 0, { line: 1, column: 1 });
      doTest(cr, 1, { line: 1, column: 2 });
      doTest(cr, 2, { line: 2, column: 1 });
      doTest(cr, 3, { line: 2, column: 2 });
    });
  });

  describe(nameof<SourceFile>("getPosAtLineAndColumn"), () => {
    function doTest(code: string, line: number, column: number, expected: number | "throw") {
      const { sourceFile } = getInfoFromText(code);
      if (expected === "throw")
        expect(() => sourceFile.getPosAtLineAndColumn(line, column)).to.throw(errors.ArgumentOutOfRangeError);
      else
        expect(sourceFile.getPosAtLineAndColumn(line, column)).to.equal(expected);
    }

    it("should return position in single line and empty source files", () => {
      doTest("", 1, 1, 0);
      const code = "interface I { m1(): void }";
      doTest(code, 1, 1, 0);
      doTest(code, 1, 4, 3);
      doTest(code, 1, code.length + 1, code.length);
    });

    it("should return position with \\n, \\r\\n, \\r, and mixed newlines", () => {
      const lf = "testing\nthis\nout\n";
      doTest(lf, 1, 1, 0);
      doTest(lf, 1, 8, 7);
      doTest(lf, 2, 1, 8);
      doTest(lf, 3, 1, 13);
      doTest(lf, 4, 1, lf.length);

      const crlf = "testing\r\nthis\r\nout\r\n";
      doTest(crlf, 1, 1, 0);
      doTest(crlf, 1, 8, 7);
      doTest(crlf, 1, 9, 8);
      doTest(crlf, 2, 1, 9);
      doTest(crlf, 3, 1, 15);
      doTest(crlf, 4, 1, crlf.length);

      const cr = "testing\rthis\rout";
      doTest(cr, 1, 1, 0);
      doTest(cr, 2, 1, 8);
      doTest(cr, 3, 4, cr.length);

      const mixed = "testing\r\nthis\nout\rmore\r\nandmore\n";
      doTest(mixed, 6, 1, mixed.length);
    });

    it("should be the exact inverse of getLineAndColumnAtPos", () => {
      for (const code of ["", "abc", "\n", "a\nb\nc", "a\r\nb\r\nc\r\n", "a\rb\nc\r\nd"]) {
        const { sourceFile } = getInfoFromText(code);
        for (let pos = 0; pos <= code.length; pos++) {
          const { line, column } = sourceFile.getLineAndColumnAtPos(pos);
          expect(sourceFile.getPosAtLineAndColumn(line, column)).to.equal(pos);
        }
      }
    });

    it("should locate a descendant node at the given line and column", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
      const pos = sourceFile.getPosAtLineAndColumn(2, 7);
      expect(sourceFile.getDescendantAtPos(pos)?.getText()).to.equal("b");
    });

    it("should throw for invalid line numbers", () => {
      doTest("", 0, 1, "throw");
      doTest("", -1, 1, "throw");
      doTest("", 2, 1, "throw");
      doTest("a\nb", 0, 1, "throw");
      doTest("a\nb", 3, 1, "throw");
    });

    it("should throw for invalid column numbers", () => {
      doTest("", 1, 0, "throw");
      doTest("", 1, -1, "throw");
      doTest("", 1, 2, "throw");
      doTest("abc", 1, 0, "throw");
      doTest("abc", 1, 5, "throw");
      doTest("abc\ndef", 1, 5, "throw");
      doTest("abc\ndef", 2, 0, "throw");
      doTest("abc\ndef", 2, 5, "throw");
      doTest("abc\r\ndef", 1, 6, "throw");
      doTest("abc\n", 2, 2, "throw");
    });
  });

  // fixUnusedIdentifiers is gone: it drove the unusedIdentifier_delete and
  // unusedIdentifier_deleteImports fix-alls, and tsgo registers neither. Its three
  // code fix providers are listed at internal/ls/codeactions.go:86.

  describe(nameof<SourceFile>("resolveModuleSpecifier"), () => {
    it("should resolve relative, index, paths, and node_modules specifiers", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/node_modules/@types/express/index.d.ts", "export interface Application {}");
      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          moduleResolution: ModuleResolutionKind.Bundler,
          paths: {
            "@components/*": ["./src/components/*"],
          },
        },
      });
      const indexFile = project.createSourceFile("/src/index.ts", "");
      const sibling = project.createSourceFile("/src/foo.ts", "export const foo = 1;");
      const nestedIndex = project.createSourceFile("/src/bar/index.ts", "export const bar = 1;");
      const parentFile = project.createSourceFile("/root.ts", "export const root = 1;");
      const component = project.createSourceFile("/src/components/Button.ts", "export class Button {}");

      expect(indexFile.resolveModuleSpecifier("./foo")).to.equal(sibling);
      expect(indexFile.resolveModuleSpecifier("./bar")).to.equal(nestedIndex);
      expect(indexFile.resolveModuleSpecifier("../root")).to.equal(parentFile);
      expect(indexFile.resolveModuleSpecifier("@components/Button")).to.equal(component);
      expect(indexFile.resolveModuleSpecifier("express")?.getFilePath()).to.equal("/node_modules/@types/express/index.d.ts");
      expect(indexFile.resolveModuleSpecifier("./missing")).to.be.undefined;
      expect(project.getSourceFiles().map(f => f.getFilePath())).to.not.include("/node_modules/@types/express/index.d.ts");
    });

    it("should respect NodeNext implied module format and resolutionMode override", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts" },
              require: { types: "./cjs.d.cts" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/node_modules/dual-pkg/esm.d.mts", `export const mode = "esm";`);
      fileSystem.writeFileSync("/node_modules/dual-pkg/cjs.d.cts", `export const mode = "cjs";`);

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const esmFile = project.createSourceFile("/src/esm.mts", "");
      const cjsFile = project.createSourceFile("/src/cjs.cts", "");
      const helper = project.createSourceFile("/src/helper.ts", "export const helper = 1;");

      expect(esmFile.resolveModuleSpecifier("./helper.js")).to.equal(helper);
      expect(esmFile.resolveModuleSpecifier("dual-pkg")?.getFilePath()).to.equal("/node_modules/dual-pkg/esm.d.mts");
      expect(cjsFile.resolveModuleSpecifier("dual-pkg")?.getFilePath()).to.equal("/node_modules/dual-pkg/cjs.d.cts");
      expect(esmFile.resolveModuleSpecifier("dual-pkg", { resolutionMode: ModuleKind.CommonJS })?.getFilePath())
        .to.equal("/node_modules/dual-pkg/cjs.d.cts");
      expect(cjsFile.resolveModuleSpecifier("dual-pkg", { resolutionMode: ModuleKind.ESNext })?.getFilePath())
        .to.equal("/node_modules/dual-pkg/esm.d.mts");
    });

    it("should respect custom resolutionHost and preserve Type identity", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        resolutionHost: ResolutionHosts.deno,
      });
      const dep = project.createSourceFile("/dep.ts", "export interface Dep { x: number; }");
      const main = project.createSourceFile("/main.ts", `import type { Dep } from "./dep.ts";\nexport const d: Dep = { x: 1 };`);

      const dType = main.getVariableDeclarationOrThrow("d").getType();
      const resolved = main.resolveModuleSpecifier("./dep.ts");
      expect(resolved).to.equal(dep);
      expect(resolved!.getInterfaceOrThrow("Dep").getType()).to.equal(dType);
    });

    it("should throw when called on a forgotten SourceFile", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.ts", "");
      project.createSourceFile("/dep.ts", "export const x = 1;");
      main.forget();

      expect(() => main.resolveModuleSpecifier("./dep")).to.throw(errors.InvalidOperationError);
      expect(() => main.resolveModuleSpecifierOrThrow("./dep")).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<SourceFile>("resolveModuleSpecifierOrThrow"), () => {
    it("should return the resolved source file or throw with default or custom message", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts" },
              require: { types: "./cjs.d.cts" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/node_modules/dual-pkg/esm.d.mts", `export const mode = "esm";`);
      fileSystem.writeFileSync("/node_modules/dual-pkg/cjs.d.cts", `export const mode = "cjs";`);

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const esmFile = project.createSourceFile("/src/esm.mts", "");
      const target = project.createSourceFile("/src/target.ts", "export const t = 1;");

      expect(esmFile.resolveModuleSpecifierOrThrow("./target.js")).to.equal(target);
      expect(esmFile.resolveModuleSpecifierOrThrow("dual-pkg", { resolutionMode: ModuleKind.CommonJS }).getFilePath())
        .to.equal("/node_modules/dual-pkg/cjs.d.cts");

      expect(() => esmFile.resolveModuleSpecifierOrThrow("./missing.js"))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing.js' from '/src/esm.mts'.");
      expect(() => esmFile.resolveModuleSpecifierOrThrow("./missing.js", "Custom message"))
        .to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => esmFile.resolveModuleSpecifierOrThrow("./missing.js", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => esmFile.resolveModuleSpecifierOrThrow("./missing.js", { resolutionMode: ModuleKind.CommonJS }, "Custom with options"))
        .to.throw(errors.InvalidOperationError, "Custom with options");
    });
  });

  describe(nameof<SourceFile>("getImpliedNodeFormat"), () => {
    it("should return ESNext for .mts and CommonJS for .cts under NodeNext", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const mtsFile = project.createSourceFile("/src/esm.mts", "export const a = 1;");
      const ctsFile = project.createSourceFile("/src/cjs.cts", "export const b = 2;");

      const mtsFormat = mtsFile.getImpliedNodeFormat();
      const ctsFormat = ctsFile.getImpliedNodeFormat();
      assert<IsExact<typeof mtsFormat, ResolutionMode>>(true);
      assert<IsExact<MainResolutionMode, ts.ResolutionMode>>(true);
      expect(mtsFormat).to.equal(ModuleKind.ESNext);
      expect(ctsFormat).to.equal(ModuleKind.CommonJS);
    });

    it("should infer format from package.json type for .ts files under NodeNext", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/esm/package.json", JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync("/cjs/package.json", JSON.stringify({ type: "commonjs" }));

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const esmTsFile = project.createSourceFile("/esm/index.ts", "export const a = 1;");
      const cjsTsFile = project.createSourceFile("/cjs/index.ts", "export const b = 2;");
      const defaultTsFile = project.createSourceFile("/no-pkg/index.ts", "export const c = 3;");

      expect(esmTsFile.getImpliedNodeFormat()).to.equal(ModuleKind.ESNext);
      expect(cjsTsFile.getImpliedNodeFormat()).to.equal(ModuleKind.CommonJS);
      expect(defaultTsFile.getImpliedNodeFormat()).to.equal(ModuleKind.CommonJS);
    });

    it("should update when package.json type changes under NodeNext", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const pkg = project.createSourceFile("/pkg/package.json", JSON.stringify({ type: "commonjs" }));
      const tsFile = project.createSourceFile("/pkg/index.ts", "export const a = 1;");
      expect(tsFile.getImpliedNodeFormat()).to.equal(ModuleKind.CommonJS);

      pkg.replaceWithText(JSON.stringify({ type: "module" }));
      expect(tsFile.getImpliedNodeFormat()).to.equal(ModuleKind.ESNext);
    });

    it("should return undefined for .ts files under Bundler and Classic module resolution", () => {
      const bundlerFs = new InMemoryFileSystemHost();
      bundlerFs.writeFileSync("/package.json", JSON.stringify({ type: "module" }));
      const bundlerProject = new Project({
        fileSystem: bundlerFs,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
        },
      });
      expect(bundlerProject.createSourceFile("/index.ts", "export const a = 1;").getImpliedNodeFormat()).to.be.undefined;
      expect(bundlerProject.createSourceFile("/esm.mts", "export const b = 2;").getImpliedNodeFormat()).to.equal(ModuleKind.ESNext);
      expect(bundlerProject.createSourceFile("/cjs.cts", "export const c = 3;").getImpliedNodeFormat()).to.equal(ModuleKind.CommonJS);

      const classicProject = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.CommonJS,
          moduleResolution: ModuleResolutionKind.Classic,
        },
      });
      expect(classicProject.createSourceFile("/index.ts", "export const a = 1;").getImpliedNodeFormat()).to.be.undefined;
    });
  });

  describe(nameof<SourceFile>("getImpliedNodeFormatOrThrow"), () => {
    it("should return the implied node format when it exists", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const mtsFile = project.createSourceFile("/esm.mts", "export const a = 1;");
      const ctsFile = project.createSourceFile("/cjs.cts", "export const b = 2;");

      const mtsFormat = mtsFile.getImpliedNodeFormatOrThrow();
      assert<IsExact<typeof mtsFormat, ModuleKind.ESNext | ModuleKind.CommonJS>>(true);
      expect(mtsFormat).to.equal(ModuleKind.ESNext);
      expect(ctsFile.getImpliedNodeFormatOrThrow()).to.equal(ModuleKind.CommonJS);
    });

    it("should throw with default or custom message when implied node format is undefined", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.ESNext,
          moduleResolution: ModuleResolutionKind.Bundler,
        },
      });
      const sourceFile = project.createSourceFile("/index.ts", "export const a = 1;");

      expect(() => sourceFile.getImpliedNodeFormatOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find an implied node format for source file '/index.ts'.");
      expect(() => sourceFile.getImpliedNodeFormatOrThrow("Custom format error"))
        .to.throw(errors.InvalidOperationError, "Custom format error");
      expect(() => sourceFile.getImpliedNodeFormatOrThrow(() => "Custom lazy format error"))
        .to.throw(errors.InvalidOperationError, "Custom lazy format error");
    });
  });
});
