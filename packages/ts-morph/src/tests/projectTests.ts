import {
  CompilerOptions,
  errors,
  FileUtils,
  getLibFiles,
  InMemoryFileSystemHost,
  ModuleKind,
  ModuleResolutionKind,
  nameof,
  ResolutionHosts,
  ScriptKind,
  ScriptTarget,
  StandardizedFilePath,
  SyntaxKind,
  ts,
} from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { EOL } from "node:os";
import * as path from "node:path";
import {
  ClassDeclaration,
  EmitResult,
  FunctionDeclaration,
  Identifier,
  InterfaceDeclaration,
  MemoryEmitResult,
  ModuleDeclaration,
  Node,
  SourceFile,
  SyntaxList,
  VariableDeclaration,
} from "../compiler";
import { ManipulationError } from "../manipulation";
import { IndentationText } from "../options";
import { Project, ProjectOptions } from "../Project";
import { SourceFileStructure, StructureKind } from "../structures";
import { MakeRequired } from "../typings";
import { OptionalKindAndTrivia } from "./compiler/testHelpers";
import * as testHelpers from "./testHelpers";

console.log("");
console.log("TypeScript version: " + ts.version);

describe("Project", () => {
  describe("constructor", () => {
    it("should set the manipulation settings if provided", () => {
      const project = new Project({
        manipulationSettings: {
          indentationText: IndentationText.EightSpaces,
        },
      });

      expect(project.manipulationSettings.getIndentationText()).to.equal(IndentationText.EightSpaces);
    });

    it("should add the files from tsconfig.json by default with the target in the tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" }, "include": ["test"] }`);
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/test/file.ts", "/test/test2/file2.ts"].sort());
      expect(project.getSourceFiles().map(s => s.getLanguageVersion())).to.deep.equal([ScriptTarget.ES5, ScriptTarget.ES5]);
    });

    it("should add the files from tsconfig.json by default and also take into account the passed in compiler options", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", compilerOptions: { rootDir: "/test/test2" }, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(["/otherFile.ts", "/test/file.ts", "/test/test2/file2.ts"].sort());
    });

    it("should not add the files from tsconfig.json when specifying not to", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`);
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      const project = new Project({ tsConfigFilePath: "tsconfig.json", skipAddingFilesFromTsConfig: true, fileSystem });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal([]);
    });

    it("should resolve dependencies by default", () => {
      const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup();
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles, ...resolvedFiles]);
    });

    describe(nameof<ProjectOptions>("skipFileDependencyResolution"), () => {
      it("should not skip dependency resolution when false", () => {
        const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: false });
        expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles, ...resolvedFiles]);
      });

      it("should skip dependency resolution when specified", () => {
        const { project, initialFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
        expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal(initialFiles);
      });
    });

    describe("custom module resolution", () => {
      it("should not throw if getting the compiler options not within a method", () => {
        expect(() =>
          new Project({
            useInMemoryFileSystem: true,
            resolutionHost: (_, getCompilerOptions) => {
              // this should be allowed now
              expect(getCompilerOptions()).to.deep.equal({ allowJs: true });
              return {};
            },
            compilerOptions: {
              allowJs: true,
            },
          })
        ).to.not.throw();
      });

      it("should not throw if using the module resolution host not within a method", () => {
        expect(() =>
          new Project({
            useInMemoryFileSystem: true,
            resolutionHost: moduleResolutionHost => {
              // this is now allowed here, but used to not be
              moduleResolutionHost.fileExists("./test.ts");
              return {};
            },
          })
        ).to.not.throw();
      });

      function setup() {
        // this is deno style module resolution
        const project = new Project({
          useInMemoryFileSystem: true,
          resolutionHost: (moduleResolutionHost, getCompilerOptions) => {
            return {
              resolveModuleNames: (moduleNames, containingFile) => {
                const compilerOptions = getCompilerOptions();
                const resolvedModules: ts.ResolvedModule[] = [];

                for (const moduleName of moduleNames.map(removeTsExtension)) {
                  const result = ts.resolveModuleName(moduleName, containingFile, compilerOptions, moduleResolutionHost);
                  if (result.resolvedModule)
                    resolvedModules.push(result.resolvedModule);
                }

                return resolvedModules;
              },
            };

            function removeTsExtension(moduleName: string) {
              if (moduleName.slice(-3).toLowerCase() === ".ts")
                return moduleName.slice(0, -3);
              return moduleName;
            }
          },
        });

        const testFile = project.createSourceFile("/Test.ts", "export class Test {}");
        const mainFile = project.createSourceFile("/main.ts", `import { Test } from "./Test.ts";\n\nconst test = new Test();`);
        return { testFile, mainFile };
      }

      it("should support when the file exists only in the project", () => {
        const { mainFile } = setup();
        const importDec = mainFile.getImportDeclarationOrThrow("./Test.ts");
        const testFile = importDec.getModuleSpecifierSourceFile();
        expect(testFile).to.not.be.undefined;
      });

      it("should support when the file exists only on disk", () => {
        const { mainFile, testFile } = setup();
        testFile.saveSync();
        testFile.forget();
        const importDec = mainFile.getImportDeclarationOrThrow("./Test.ts");
        const newTestFile = importDec.getModuleSpecifierSourceFile();
        expect(newTestFile).to.not.be.undefined;
      });

      it("should support when renaming with the language service", () => {
        // this test indicates that the language service was passed the custom module resolution
        const { mainFile, testFile } = setup();
        testFile.getClassOrThrow("Test").rename("NewClass");
        expect(mainFile.getFullText()).to.equal(`import { NewClass } from "./Test.ts";\n\nconst test = new NewClass();`);
      });
    });

    describe("custom type reference directive resolution", () => {
      function setup() {
        const fileSystem = new InMemoryFileSystemHost();
        const testFilePath = "/other/test.d.ts";
        fileSystem.writeFileSync("/dir/tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
        fileSystem.writeFileSync("/dir/main.ts", `/// <reference types="../other/testasdf" />\n\nconst test = new Test();`);
        fileSystem.writeFileSync(testFilePath, `declare class Test {}`);
        fileSystem.getCurrentDirectory = () => "/dir";
        const project = new Project({
          fileSystem,
          resolutionHost: (moduleResolutionHost, getCompilerOptions) => {
            return {
              resolveTypeReferenceDirectives: (typeDirectiveNames: string[] | ts.FileReference[], containingFile: string) => {
                const compilerOptions = getCompilerOptions();
                const resolvedTypeReferenceDirectives: ts.ResolvedTypeReferenceDirective[] = [];

                for (const typeDirectiveName of typeDirectiveNames.map(replaceAsdfExtension)) {
                  const result = ts.resolveTypeReferenceDirective(typeDirectiveName, containingFile, compilerOptions, moduleResolutionHost);
                  if (result.resolvedTypeReferenceDirective)
                    resolvedTypeReferenceDirectives.push(result.resolvedTypeReferenceDirective);
                }

                return resolvedTypeReferenceDirectives;
              },
            };

            function replaceAsdfExtension(moduleName: string | ts.FileReference) {
              moduleName = typeof moduleName === "string" ? moduleName : moduleName.fileName;
              return moduleName.replace("asdf", "");
            }
          },
          tsConfigFilePath: "/dir/tsconfig.json",
          skipLoadingLibFiles: true,
        });

        const mainFile = project.getSourceFileOrThrow("main.ts");
        const testIdentifier = mainFile.getFirstDescendantOrThrow(d => d.getText() === "Test") as Identifier;
        return { project, mainFile, testFilePath, testIdentifier };
      }

      it("should support custom resolution", () => {
        const { testIdentifier } = setup();
        expect(testIdentifier.getDefinitionNodes().map(d => d.getText())).to.deep.equal(["declare class Test {}"]);
      });

      it("should support when renaming with the language service", () => {
        // todo: this should be investigated in the future as this test doesn't fail when the custom type reference directive resolution
        // is not provided to the language service.
        const { testIdentifier } = setup();
        testIdentifier.rename("NewClass");
        expect(testIdentifier.getDefinitionNodes().map(d => d.getText())).to.deep.equal(["declare class NewClass {}"]);
      });
    });

    describe(nameof<ProjectOptions>("skipLoadingLibFiles"), () => {
      it("should not skip loading lib files when empty", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(0);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        const stringDec = varDeclType.getSymbolOrThrow().getDeclarations()[0];
        expect(stringDec.getSourceFile().getFilePath()).to.equal("/node_modules/typescript/lib/lib.es5.d.ts");
      });

      it("should skip loading lib files when true", () => {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(12);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        expect(varDeclType.getSymbol()).to.be.undefined;
      });

      it("should throw when providing skipLoadingLibFiles and a libFolderPath", async () => {
        expect(() => new Project({ skipLoadingLibFiles: true, libFolderPath: "/" }))
          .to.throw("Cannot set skipLoadingLibFiles to true when libFolderPath is provided.");
      });
    });

    describe(nameof<ProjectOptions>("libFolderPath"), () => {
      it("should support specifying a different folder for the lib files", () => {
        const fileSystem = new InMemoryFileSystemHost();
        for (const file of getLibFiles())
          fileSystem.writeFileSync(`/other/${file.fileName}`, file.text);
        const project = new Project({ fileSystem, libFolderPath: "/other" });
        const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
        expect(project.getPreEmitDiagnostics().length).to.equal(0);

        const varDeclType = sourceFile.getVariableDeclarationOrThrow("t").getType();
        const stringDec = varDeclType.getSymbolOrThrow().getDeclarations()[0];
        expect(stringDec.getSourceFile().getFilePath()).to.equal("/other/lib.es5.d.ts");
      });
    });
  });

  describe("module detection", () => {
    const duplicateDeclarations = { "/a.ts": "const value = 1;", "/b.ts": "const value = 2;" };

    function setup(files: Record<string, string>, mode: ts.ModuleDetectionKind) {
      const options = { module: ts.ModuleKind.ESNext, moduleDetection: mode, types: [], skipLibCheck: true };
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: options });
      for (const [fileName, text] of Object.entries(files))
        project.createSourceFile(fileName, text);
      return { project, options };
    }

    function getNativeDiagnosticCodes(files: Record<string, string>, options: ts.CompilerOptions) {
      const libFolder = "/node_modules/typescript/lib/";
      const texts = new Map<string, string>([
        ...getLibFiles().map(file => [libFolder + file.fileName, file.text] as const),
        ...Object.entries(files),
      ]);
      const host = ts.createCompilerHost(options);
      host.useCaseSensitiveFileNames = () => true;
      host.getCurrentDirectory = () => "/";
      host.getDefaultLibFileName = () => libFolder + ts.getDefaultLibFileName(options);
      host.getDefaultLibLocation = () => libFolder;
      host.directoryExists = () => false;
      host.fileExists = fileName => texts.has(fileName);
      host.readFile = fileName => texts.get(fileName);
      host.getSourceFile = (fileName, languageVersionOrOptions) => {
        const text = texts.get(fileName);
        return text == null ? undefined : ts.createSourceFile(fileName, text, languageVersionOrOptions, true);
      };
      const program = ts.createProgram(Object.keys(files), options, host);
      return ts.getPreEmitDiagnostics(program).map(d => d.code);
    }

    for (const mode of [ts.ModuleDetectionKind.Force, ts.ModuleDetectionKind.Legacy]) {
      it(`should report duplicate declarations like native TypeScript in ${ts.ModuleDetectionKind[mode]} mode`, () => {
        const { project, options } = setup(duplicateDeclarations, mode);
        const expected = getNativeDiagnosticCodes(duplicateDeclarations, options);

        expect(expected).to.deep.equal(mode === ts.ModuleDetectionKind.Force ? [] : [2451, 2451]);
        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
      });
    }

    it("should diagnose an unimported type from another forced module like native TypeScript", () => {
      const files = { "/a.ts": "interface Shared { value: number }", "/b.ts": "const item: Shared = { value: 1 };" };
      const { project, options } = setup(files, ts.ModuleDetectionKind.Force);
      const expected = getNativeDiagnosticCodes(files, options);

      expect(expected).to.deep.equal([2304]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
    });

    it("should preserve declaration-file globals in Force mode", () => {
      const files = { "/global.d.ts": "interface Global { value: number }", "/a.ts": "const item: Global = { value: 1 };" };
      const { project, options } = setup(files, ts.ModuleDetectionKind.Force);
      const expected = getNativeDiagnosticCodes(files, options);

      expect(expected).to.deep.equal([]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
      expect(ts.isExternalModule(project.getSourceFileOrThrow("global.d.ts").compilerNode)).to.equal(false);
    });

    it("should preserve forced module isolation after manipulating an already checked source file", () => {
      const { project, options } = setup(duplicateDeclarations, ts.ModuleDetectionKind.Force);
      project.getPreEmitDiagnostics(); // warm the program before reparsing
      const sourceFile = project.getSourceFileOrThrow("a.ts");
      const declaration = sourceFile.getVariableDeclarationOrThrow("value");
      declaration.setInitializer("3");
      const files = { ...duplicateDeclarations, "/a.ts": sourceFile.getFullText() };

      expect(getNativeDiagnosticCodes(files, options)).to.deep.equal([]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      expect(declaration).to.equal(sourceFile.getVariableDeclarationOrThrow("value"));
    });

    const transitions = [
      [ts.ModuleDetectionKind.Legacy, ts.ModuleDetectionKind.Force],
      [ts.ModuleDetectionKind.Force, ts.ModuleDetectionKind.Legacy],
    ];
    for (const [from, to] of transitions) {
      it(`should reclassify warmed source files when changing from ${ts.ModuleDetectionKind[from]} to ${ts.ModuleDetectionKind[to]}`, () => {
        const { project, options } = setup(duplicateDeclarations, from);
        project.getPreEmitDiagnostics();
        project.getLanguageService().compilerObject.getSemanticDiagnostics("/a.ts");
        const sourceFile = project.getSourceFileOrThrow("a.ts");
        const declaration = sourceFile.getVariableDeclarationOrThrow("value");
        project.compilerOptions.set({ moduleDetection: to });
        const expected = getNativeDiagnosticCodes(duplicateDeclarations, { ...options, moduleDetection: to });

        expect(expected).to.deep.equal(to === ts.ModuleDetectionKind.Force ? [] : [2451, 2451]);
        expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal(expected);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(to === ts.ModuleDetectionKind.Force);
        expect(project.getLanguageService().compilerObject.getSemanticDiagnostics("/a.ts").map(d => d.code))
          .to.deep.equal(to === ts.ModuleDetectionKind.Force ? [] : [2451]);
        expect(declaration).to.equal(sourceFile.getVariableDeclarationOrThrow("value"));
      });
    }

    it("should honor moduleDetection force loaded from tsconfig.json", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([
        {
          filePath: "/tsconfig.json",
          text: JSON.stringify({
            compilerOptions: {
              module: "esnext",
              moduleDetection: "force",
              skipLibCheck: true,
              types: [],
            },
          }),
        },
        { filePath: "/a.ts", text: "const value = 1;" },
        { filePath: "/b.ts", text: "const value = 2;" },
      ]);
      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });

      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
      expect(ts.isExternalModule(project.getSourceFileOrThrow("/a.ts").compilerNode)).to.equal(true);
    });

    it("should treat files as modules under module NodeNext when moduleDetection is omitted", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, types: [], skipLibCheck: true },
      });
      const sfA = project.createSourceFile("/a.ts", "const value = 1;");
      project.createSourceFile("/b.ts", "const value = 2;");

      expect(ts.isExternalModule(sfA.compilerNode)).to.equal(true);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([]);
    });

    it("should not crash when reclassifying top-level await with wrapped nodes", () => {
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { module: ts.ModuleKind.ESNext, moduleDetection: ts.ModuleDetectionKind.Legacy, types: [], skipLibCheck: true },
        });
        const sourceFile = project.createSourceFile("/a.ts", "const x = await (1);\nawait !x;");
        const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        sourceFile.getDescendants();

        project.compilerOptions.set({ moduleDetection: ts.ModuleDetectionKind.Force });

        expect(callExpr.wasForgotten()).to.be.true;
        expect(sourceFile.getDescendantsOfKind(SyntaxKind.AwaitExpression).length).to.equal(2);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      }
      {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { module: ts.ModuleKind.ESNext, types: [], skipLibCheck: true },
        });
        const sourceFile = project.createSourceFile("/a.ts", "const x = await (1);");
        const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        sourceFile.getDescendants();

        sourceFile.move("/a.mts");

        expect(callExpr.wasForgotten()).to.be.true;
        expect(sourceFile.getDescendantsOfKind(SyntaxKind.AwaitExpression).length).to.equal(1);
        expect(ts.isExternalModule(sourceFile.compilerNode)).to.equal(true);
      }
    });
  });

  describe(nameof<Project>("resolveSourceFileDependencies"), () => {
    it("should resolve file dependencies once specified", () => {
      const { project, initialFiles, resolvedFiles } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles]);
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal(resolvedFiles);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles]);
    });

    it("should not resolve file dependencies until called", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        initialDirectories,
        resolvedDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "initial");
      project.getSourceFiles()[0].addStatements("console.log(5);");
      project.getProgram().compilerObject; // force the program to be created
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "after add");
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal(resolvedFiles);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories]);
    });

    it("should resolve the files in node_modules if the node_modules folder is in the project", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        nodeModuleFiles,
        initialDirectories,
        resolvedDirectories,
        nodeModuleDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });

      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([...initialFiles], "initial");
      project.addDirectoryAtPath("/node_modules");
      const result = project.resolveSourceFileDependencies();
      expect(result.map(s => s.getFilePath())).to.deep.equal([...resolvedFiles, ...nodeModuleFiles]);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories, ...nodeModuleDirectories]);
    });

    it("should resolve the files in node_modules if a directory between the file and node_modules is in the project", () => {
      const {
        project,
        initialFiles,
        resolvedFiles,
        nodeModuleFiles,
        initialDirectories,
        resolvedDirectories,
      } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      project.addDirectoryAtPath("/node_modules/library");
      const result = project.resolveSourceFileDependencies();

      expect(result.map(s => s.getFilePath())).to.deep.equal([...resolvedFiles, ...nodeModuleFiles]);
      assertHasSourceFiles(project, [...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
      assertHasDirectories(project, [...initialDirectories, ...resolvedDirectories, "/node_modules/library"]);
    });

    it("should not promote dependency files when a glob matches an existing source beside node_modules", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/app/main.ts", "/// <reference path='node_modules/library/index.d.ts' />");
      fileSystem.writeFileSync("/app/node_modules/library/index.d.ts", "");
      fileSystem.mkdirSync("/app/ordinary");
      fileSystem.writeFileSync("/app/tsconfig.json", JSON.stringify({ files: ["main.ts"] }));
      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });

      const sourceFiles = project.addSourceFilesAtPaths("/app/*.ts");
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/app/main.ts"]);
      expect(project.resolveSourceFileDependencies().map(file => file.getFilePath())).to.deep.equal([]);
      assertHasSourceFiles(project, ["/app/main.ts"]);
      assertHasDirectories(project, ["/app", "/app/ordinary"]);
    });

    it("should ignore handle nested node_modules directories", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/node_modules/first.d.ts", "");
      fileSystem.writeFileSync("/node_modules/library/node_modules/second.d.ts", "");
      fileSystem.writeFileSync(
        "/main.ts",
        "/// <reference path='node_modules/first.d.ts' />\n/// <reference path='node_modules/library/node_modules/second.d.ts' />",
      );

      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      project.addSourceFileAtPath("/main.ts");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts"]);
      assertHasDirectories(project, ["/"]);

      project.addDirectoryAtPath("node_modules");
      assertHasSourceFiles(project, ["/main.ts"]);
      assertHasDirectories(project, ["/", "/node_modules"]);

      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts", "/node_modules/first.d.ts"]);
      assertHasDirectories(project, ["/", "/node_modules"]);

      project.addDirectoryAtPath("/node_modules/library/node_modules");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, ["/main.ts", "/node_modules/first.d.ts", "/node_modules/library/node_modules/second.d.ts"]);
      assertHasDirectories(project, ["/", "/node_modules", "/node_modules/library", "/node_modules/library/node_modules"]);
    });

    it("should not mark symlinked external library files outside node_modules as in project", () => {
      const { project } = symlinkMonorepoSetup();

      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);

      const depFile = project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts");
      const helperFile = project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts");
      expect(depFile.isFromExternalLibrary()).to.be.true;
      expect(helperFile.isFromExternalLibrary()).to.be.true;
      expect(depFile.isInNodeModules()).to.be.false;
      expect(
        project.getSourceFileOrThrow("/monorepo/package-b/index.ts").getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow().getFilePath(),
      ).to.equal("/monorepo/package-a/dependency.ts");
    });

    it("should not mark symlinked external library files as in project after program reset before resolution", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });

      project.getProgram().compilerObject;
      project.getSourceFileOrThrow("/monorepo/package-b/index.ts").addStatements("export const extra = 2;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery without a reset", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
      expect(project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery and reset", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);
      indexFile.addStatements("export const extra = 2;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts", "/monorepo/package-b/local.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
      expect(project.getSourceFileOrThrow("/monorepo/package-a/sub/helper.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked external library files as in project after language service discovery and adding a file", () => {
      const { project } = symlinkMonorepoSetup({ skipFileDependencyResolution: true });
      const indexFile = project.getSourceFileOrThrow("/monorepo/package-b/index.ts");
      const depImportName = indexFile.getImportDeclarations()[0].getNamedImports()[0].getNameNode();

      project.getLanguageService().getDefinitions(depImportName);
      project.createSourceFile("/monorepo/package-b/extra.ts", "export const extra = 3;\n");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/monorepo/package-b/local.ts"]);
      assertHasSourceFiles(project, [
        "/monorepo/package-b/extra.ts",
        "/monorepo/package-b/index.ts",
        "/monorepo/package-b/local.ts",
      ]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/package-a/dependency.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should not mark symlinked @types external library files outside node_modules as in project", () => {
      const fileSystem = createSymlinkFileSystem([
        { from: "/monorepo/node_modules/@types/my-types", to: "/monorepo/types-pkg" },
      ]);
      fileSystem.writeFileSync(
        "/monorepo/types-pkg/package.json",
        JSON.stringify({ name: "@types/my-types", version: "1.0.0", types: "index.d.ts" }),
      );
      fileSystem.writeFileSync("/monorepo/types-pkg/index.d.ts", "declare const MY_GLOBAL: number;\n");
      fileSystem.writeFileSync(
        "/monorepo/package-b/tsconfig.json",
        JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["index.ts"] }),
      );
      fileSystem.writeFileSync(
        "/monorepo/package-b/index.ts",
        `/// <reference types="my-types" />\nexport const value = MY_GLOBAL;\n`,
      );

      const project = new Project({
        tsConfigFilePath: "/monorepo/package-b/tsconfig.json",
        fileSystem,
        skipLoadingLibFiles: true,
      });

      assertHasSourceFiles(project, ["/monorepo/package-b/index.ts"]);
      assertHasDirectories(project, ["/monorepo/package-b"]);
      expect(project.getSourceFileOrThrow("/monorepo/types-pkg/index.d.ts").isFromExternalLibrary()).to.be.true;
    });

    it("should include a symlinked workspace file when explicitly added or imported via relative path", () => {
      const { project } = symlinkMonorepoSetup();

      project.addSourceFileAtPath("/monorepo/package-a/dependency.ts");
      project.resolveSourceFileDependencies();
      assertHasSourceFiles(project, [
        "/monorepo/package-b/index.ts",
        "/monorepo/package-b/local.ts",
        "/monorepo/package-a/dependency.ts",
      ]);

      const { project: relativeProject } = symlinkMonorepoSetup({
        indexText: `import { dep } from "package-a";\nimport { dep as relDep } from "../package-a/dependency";\nexport const value = dep + relDep;\n`,
      });
      assertHasSourceFiles(relativeProject, [
        "/monorepo/package-b/index.ts",
        "/monorepo/package-a/dependency.ts",
        "/monorepo/package-a/sub/helper.ts",
      ]);
    });

    it("should not promote symlinked external library files when a glob matches an existing source beside the symlink target", () => {
      const fileSystem = createSymlinkFileSystem([
        { from: "/monorepo/node_modules/package-a", to: "/monorepo/package-a" },
      ]);
      fileSystem.writeFileSync(
        "/monorepo/package-a/package.json",
        JSON.stringify({ name: "package-a", version: "1.0.0", main: "dependency.ts" }),
      );
      fileSystem.writeFileSync("/monorepo/package-a/dependency.ts", "export const dep = 42;\n");
      fileSystem.writeFileSync("/monorepo/main.ts", `import { dep } from "package-a";\nexport const value = dep;\n`);
      fileSystem.writeFileSync(
        "/monorepo/tsconfig.json",
        JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["main.ts"] }),
      );

      const project = new Project({ fileSystem, tsConfigFilePath: "/monorepo/tsconfig.json", skipLoadingLibFiles: true });
      const sourceFiles = project.addSourceFilesAtPaths("/monorepo/*.ts");
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/monorepo/main.ts"]);
      expect(project.resolveSourceFileDependencies().map(file => file.getFilePath())).to.deep.equal([]);
      assertHasSourceFiles(project, ["/monorepo/main.ts"]);
    });

    it("should reset the program and language service when promoting a cached file not in the current program", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.getFileSystem().writeFileSync("/orphan.ts", "export const x: number = 'bad';");
      const main = project.createSourceFile("/main.ts", "import { x } from './orphan'; export const y = x;");
      project.getProgram().compilerObject;
      main.replaceWithText("export const y = 1;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/orphan.ts"]);
      assertHasSourceFiles(project, ["/main.ts", "/orphan.ts"]);

      const orphan = project.getSourceFileOrThrow("/orphan.ts");
      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getLanguageService().compilerObject.getProgram()!.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(orphan).map(d => d.getCode())).to.deep.equal([2322]);
      expect(orphan.getEmitOutput().getEmitSkipped()).to.be.false;
      expect(orphan.getEmitOutput().getOutputFiles().map(f => f.getFilePath())).to.deep.equal(["/orphan.js"]);
    });

    it("should refresh a stale synchronized language service without rebuilding the program when resolving dependencies", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/main.ts", "import { dep } from './dep'; export const x = dep;");

      expect(project.getLanguageService().compilerObject.getProgram()!.getSourceFile("/dep.ts")).to.be.undefined;

      project.getFileSystem().writeFileSync("/dep.ts", "export const dep = 42;");

      const resolved = project.resolveSourceFileDependencies();
      expect(resolved.map(f => f.getFilePath())).to.deep.equal(["/dep.ts"]);
      assertHasSourceFiles(project, ["/main.ts", "/dep.ts"]);
      expect(project.getProgram()._isCompilerProgramCreated()).to.be.true;

      const programAfterResolve = project.getProgram().compilerObject;
      const dep = project.getSourceFileOrThrow("/dep.ts");
      expect(programAfterResolve.getSourceFile("/dep.ts")).to.not.be.undefined;
      expect(project.getLanguageService().compilerObject.getProgram()!.getSourceFile("/dep.ts")).to.not.be.undefined;
      expect(dep.getEmitOutput().getEmitSkipped()).to.be.false;
      expect(dep.getEmitOutput().getOutputFiles().map(f => f.getFilePath())).to.deep.equal(["/dep.js"]);
      expect(project.getProgram().compilerObject).to.equal(programAfterResolve);
    });

    it("should not rebuild the program or synchronize the language service when resolved dependencies are already in the program", () => {
      const { project } = fileDependencyResolutionSetup({ skipFileDependencyResolution: true });
      const program = project.getProgram();
      expect(program._isCompilerProgramCreated()).to.be.false;
      expect(project.getLanguageService()._getSynchronizedProgram()).to.be.undefined;

      project.resolveSourceFileDependencies();

      expect(program._isCompilerProgramCreated()).to.be.true;
      expect(project.getLanguageService()._getSynchronizedProgram()).to.be.undefined;
    });
  });

  function symlinkMonorepoSetup(options: ProjectOptions & { indexText?: string } = {}) {
    const { indexText, ...projectOptions } = options;
    const fileSystem = createSymlinkFileSystem([
      { from: "/monorepo/node_modules/package-a", to: "/monorepo/package-a" },
    ]);
    fileSystem.writeFileSync(
      "/monorepo/package.json",
      JSON.stringify({ name: "monorepo", private: true, workspaces: ["package-a", "package-b"] }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-a/package.json",
      JSON.stringify({ name: "package-a", version: "1.0.0", main: "dependency.ts" }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-a/dependency.ts",
      `import { helper } from "./sub/helper";\nexport const dep = helper;\n`,
    );
    fileSystem.writeFileSync("/monorepo/package-a/sub/helper.ts", "export const helper = 42;\n");
    fileSystem.writeFileSync(
      "/monorepo/package-b/tsconfig.json",
      JSON.stringify({ compilerOptions: { moduleResolution: "bundler", module: "esnext" }, files: ["index.ts"] }),
    );
    fileSystem.writeFileSync(
      "/monorepo/package-b/index.ts",
      indexText ?? `import { dep } from "package-a";\nimport { local } from "./local";\nexport const value = dep + local;\n`,
    );
    fileSystem.writeFileSync("/monorepo/package-b/local.ts", "export const local = 1;\n");

    const project = new Project({
      tsConfigFilePath: "/monorepo/package-b/tsconfig.json",
      fileSystem,
      skipLoadingLibFiles: true,
      ...projectOptions,
    });
    return { project, fileSystem };
  }

  function createSymlinkFileSystem(symlinks: ReadonlyArray<{ from: string; to: string }>) {
    const fileSystem = new InMemoryFileSystemHost();
    for (const { from } of symlinks)
      fileSystem.mkdirSync(FileUtils.getDirPath(from as StandardizedFilePath));

    const resolveSymlinkPath = (path: string) => {
      const standardizedPath = FileUtils.getStandardizedAbsolutePath(fileSystem, path);
      for (const { from, to } of symlinks) {
        if (standardizedPath === from)
          return to;
        if (standardizedPath.startsWith(`${from}/`))
          return to + standardizedPath.slice(from.length);
      }
      return standardizedPath;
    };
    const origFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
    const origDirectoryExistsSync = fileSystem.directoryExistsSync.bind(fileSystem);
    const origReadFileSync = fileSystem.readFileSync.bind(fileSystem);
    const origReadDirSync = fileSystem.readDirSync.bind(fileSystem);

    fileSystem.fileExistsSync = path => origFileExistsSync(resolveSymlinkPath(path));
    fileSystem.directoryExistsSync = path => origDirectoryExistsSync(resolveSymlinkPath(path));
    fileSystem.readFileSync = (path, encoding) => origReadFileSync(resolveSymlinkPath(path), encoding);
    fileSystem.readDirSync = path => origReadDirSync(resolveSymlinkPath(path));
    fileSystem.realpathSync = path => resolveSymlinkPath(path);
    return fileSystem;
  }

  function fileDependencyResolutionSetup(options: ProjectOptions = {}) {
    const fileSystem = new InMemoryFileSystemHost();

    fileSystem.writeFileSync("/package.json", `{ "name": "testing", "version": "0.0.1" }`);
    fileSystem.writeFileSync(
      "/node_modules/library/package.json",
      `{ "name": "library", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
    );
    fileSystem.writeFileSync("/node_modules/library/index.js", "export class Test {}");
    fileSystem.writeFileSync("/node_modules/library/index.d.ts", "export class Test {}");
    fileSystem.mkdirSync("/node_modules/library/subDir");
    fileSystem.writeFileSync(
      "/node_modules/library2/package.json",
      `{ "name": "library2", "version": "0.0.1", "main": "index.js", "typings": "index.d.ts", "typescript": { "definition": "index.d.ts" } }`,
    );
    fileSystem.writeFileSync("/node_modules/library2/index.js", "export class Library2 {}");
    fileSystem.writeFileSync("/node_modules/library2/index.d.ts", "export class Library2 {}");
    fileSystem.writeFileSync("/src/main.ts", "/// <reference path='../other/referenced-file.d.ts' />\n\nimport { Test } from 'library'; nameof();");
    fileSystem.writeFileSync("/other/referenced-file.d.ts", "declare function nameof(): void;");
    fileSystem.writeFileSync("/tsconfig.json", `{ "files": ["src/main.ts"] }`);

    const project = new Project({
      tsConfigFilePath: "tsconfig.json",
      fileSystem,
      skipLoadingLibFiles: true,
      ...options,
    });
    return {
      project,
      initialFiles: ["/src/main.ts"],
      initialDirectories: ["/src"],
      resolvedFiles: ["/other/referenced-file.d.ts"],
      resolvedDirectories: ["/other"],
      nodeModuleFiles: ["/node_modules/library/index.d.ts"],
      nodeModuleDirectories: ["/node_modules", "/node_modules/library"],
    };
  }

  describe(nameof<Project>("getCompilerOptions"), () => {
    it(`should get the default compiler options when not providing anything and no tsconfig exists`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    it(`should not get the compiler options from tsconfig.json when not providing anything and a tsconfig exists`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{
        filePath: "tsconfig.json",
        text: `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`,
      }]);
      const project = new Project({ fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    it(`should get empty compiler options when providing an empty compiler options object`, () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ compilerOptions: {}, fileSystem });
      expect(project.getCompilerOptions()).to.deep.equal({});
    });

    function doTsConfigTest(skipAddingFilesFromTsConfig: boolean) {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{
        filePath: "tsconfig.json",
        text: `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`,
      }]);
      const project = new Project({
        tsConfigFilePath: "tsconfig.json",
        compilerOptions: {
          target: 2,
        },
        defaultCompilerOptions: {
          target: 1,
          allowJs: true,
        },
        skipAddingFilesFromTsConfig, // the behaviour changes based on this value so it's good to test both of these
        fileSystem,
      });
      expect(project.getCompilerOptions()).to.deep.equal({ rootDir: "/test", target: 2, allowJs: true, configFilePath: "/tsconfig.json" });
    }

    it(`should override the tsconfig options when specifying to add files from tsconfig`, () => {
      doTsConfigTest(false);
    });

    it(`should override the tsconfig options when specifying to not skip adding files from tsconfig`, () => {
      doTsConfigTest(true);
    });
  });

  describe(nameof<Project>("addDirectoryAtPathIfExists"), () => {
    it("should return undefined repeatedly after attempting to add a missing source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dirPath = "/some/path/that/doesnt/exist";

      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.be.undefined;
      expect(project.addSourceFileAtPathIfExists(`${dirPath}/file.ts`)).to.be.undefined;
      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.be.undefined;
      expect(project.addDirectoryAtPathIfExists("/some", { recursive: true })).to.be.undefined;
      expect(project.getDirectories()).to.deep.equal([]);

      project.getFileSystem().mkdirSync(dirPath);
      const directory = project.addDirectoryAtPathIfExists(dirPath, { recursive: true });
      expect(directory).to.not.be.undefined;
      expect(project.addDirectoryAtPathIfExists(dirPath, { recursive: true })).to.equal(directory);
    });

    it("should throw if the directory doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(project.addDirectoryAtPathIfExists("someDir")).to.be.undefined;
    });

    it("should add the directory if it exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["someDir"]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPathIfExists("someDir");
      expect(dir).to.not.be.undefined;
    });

    it("should add a directory and all its descendant directories when specifying the recursive option", () => {
      const directories = ["/", "dir", "dir/child1", "dir/child2", "dir/child1/grandChild1"];
      const project = new Project({ useInMemoryFileSystem: true });
      directories.forEach(d => project.getFileSystem().mkdirSync(d));
      expect(project.addDirectoryAtPathIfExists("dir", { recursive: true })).to.equal(project.getDirectoryOrThrow("dir"));

      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("dir"), {
        directory: project.getDirectoryOrThrow("dir"),
        children: [{
          directory: project.getDirectoryOrThrow("dir/child1"),
          children: [{ directory: project.getDirectoryOrThrow("dir/child1/grandChild1") }],
        }, {
          directory: project.getDirectoryOrThrow("dir/child2"),
        }],
      }, project.getDirectoryOrThrow("/"));
    });

    it("should add the directory to the project", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPathIfExists("/dir")!;

      expect(dir._isInProject()).to.be.true;
    });

    it("should add the directory to the project if previously not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      project.addDirectoryAtPathIfExists("/dir");
      expect(dir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("addDirectoryAtPath"), () => {
    it("should throw if the directory doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(() => {
        project.addDirectoryAtPath("someDir");
      }).to.throw(errors.DirectoryNotFoundError);
    });

    it("should add the directory if it exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["someDir"]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("someDir");
      expect(dir).to.not.be.undefined;
    });

    it("should add a directory and all its descendant directories when specifying the recursive option", () => {
      const directories = ["/", "dir", "dir/child1", "dir/child2", "dir/child1/grandChild1"];
      const project = new Project({ useInMemoryFileSystem: true });
      directories.forEach(d => project.getFileSystem().mkdirSync(d));
      expect(project.addDirectoryAtPath("dir", { recursive: true })).to.equal(project.getDirectoryOrThrow("dir"));

      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("dir"), {
        directory: project.getDirectoryOrThrow("dir"),
        children: [{
          directory: project.getDirectoryOrThrow("dir/child1"),
          children: [{ directory: project.getDirectoryOrThrow("dir/child1/grandChild1") }],
        }, {
          directory: project.getDirectoryOrThrow("dir/child2"),
        }],
      }, project.getDirectoryOrThrow("/"));
    });

    it("should add the directory to the project", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("/dir");

      expect(dir._isInProject()).to.be.true;
    });

    it("should add the directory to the project if previously not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      project.addDirectoryAtPath("/dir");
      expect(dir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("createDirectory"), () => {
    it("should create the directory when it doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const createdDir = project.createDirectory("someDir");
      expect(createdDir).to.not.be.undefined;
      expect(project.getDirectoryOrThrow("someDir")).to.equal(createdDir);
    });

    it("should create the parent directory if it doesn't exist", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file.txt");
      const createdDir = project.createDirectory("someDir");
      expect(createdDir).to.not.be.undefined;
      expect(project.getDirectoryOrThrow("someDir")).to.equal(createdDir);
    });

    it("should not throw when a directory already exists at the specified path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const createdDir = project.createDirectory("someDir");
      expect(() => project.createDirectory("someDir")).to.not.throw();
      expect(project.createDirectory("someDir")).to.equal(createdDir);
    });

    it("should not throw when a directory already exists on the file system at the specified path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([], ["childDir"]);
      const project = new Project({ fileSystem });
      expect(() => project.createDirectory("childDir")).to.not.throw();
    });

    it("should be added to the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");

      expect(dir._isInProject()).to.be.true;
    });

    it("should be added to the project when creating a directory that's created, but not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dir = project.createDirectory("/dir");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(dir);
      expect(dir._isInProject()).to.be.false;
      const newDir = project.createDirectory("/dir");

      expect(dir._isInProject()).to.be.true;
      expect(newDir._isInProject()).to.be.true;
    });
  });

  describe(nameof<Project>("getDirectory"), () => {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ fileSystem });
    project.createSourceFile("dir/file.ts");

    it("should get a directory if it exists", () => {
      expect(project.getDirectory("dir")).to.not.be.undefined;
    });

    it("should not get a directory that doesn't exist", () => {
      expect(project.getDirectory("otherDir")).to.be.undefined;
    });
  });

  describe(nameof<Project>("getDirectoryOrThrow"), () => {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ fileSystem });
    project.createSourceFile("dir/file.ts");

    it("should get a directory if it exists", () => {
      expect(project.getDirectoryOrThrow("dir")).to.not.be.undefined;
    });

    it("should throw when it doesn't exist", () => {
      expect(() => project.getDirectoryOrThrow("otherDir")).to.throw();
    });
  });

  describe(nameof<Project>("getRootDirectories"), () => {
    function getProject() {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("/dir/sub/file.ts");
      project.createSourceFile("/dir/sub/child/file.ts");
      project.createSourceFile("/dir/sub2/file2.ts");
      project.createSourceFile("/dir/sub2/child/file2.ts");
      project.createSourceFile("/dir/sub3/child/file2.ts");
      return project;
    }

    it("should get all the directories without a parent", () => {
      const project = getProject();
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });

    it("should not add an ancestor dir when requesting it", () => {
      const project = getProject();
      project.getDirectoryOrThrow("/dir");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });

    it("should not add the root directory when requesting it", () => {
      const project = getProject();
      expect(project.getDirectory("/otherDir")).to.be.undefined;
      project.getDirectoryOrThrow("/");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal([
        project.getDirectoryOrThrow("/dir/sub"),
        project.getDirectoryOrThrow("/dir/sub2"),
        project.getDirectoryOrThrow("/dir/sub3/child"),
      ].map(d => d.getPath()));
    });
  });

  describe(nameof<Project>("getDirectories"), () => {
    it("should get all the directories in the order based on the directory structure", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("dir/child/file.ts");
      project.createSourceFile("dir2/child/file2.ts");
      project.createSourceFile("dir3/child/file2.ts");
      project.createSourceFile("dir/file.ts");
      project.createSourceFile("dir2/file2.ts");

      assertHasDirectories(project, [
        "/dir",
        "/dir2",
        "/dir3/child", // sorted here because it's an orphan directory
        "/dir/child",
        "/dir2/child",
      ]);
    });

    it("should not return directories not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const rootDir = project.createDirectory("/");
      const subDir = project.createDirectory("/sub");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDir);

      assertHasDirectories(project, ["/"]);
    });

    it("should not return an ancestor directory that exists, but is not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const rootDir = project.createDirectory("/");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(rootDir);
      project.createDirectory("/subDir");
      expect(rootDir._isInProject()).to.be.false;

      assertHasDirectories(project, ["/subDir"]);
    });
  });

  describe(nameof<Project>("addSourceFilesFromTsConfig"), () => {
    it("should throw if the tsconfig doesn't exist", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      expect(() => project.addSourceFilesFromTsConfig("tsconfig.json")).to.throw(errors.FileNotFoundError);
    });

    it("should add the files from tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      // todo: why did I need a slash at the start of `/test/exclude`?
      fileSystem.writeFileSync(
        "tsconfig.json",
        `{ "compilerOptions": { "rootDir": "test", "target": "ES5" }, "include": ["test"], "exclude": ["/test/exclude"] }`,
      );
      fileSystem.writeFileSync("/otherFile.ts", "");
      fileSystem.writeFileSync("/test/file.ts", "");
      fileSystem.writeFileSync("/test/test2/file2.ts", "");
      fileSystem.writeFileSync("/test/exclude/file.ts", "");
      fileSystem.mkdirSync("/test/emptyDir");
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal([].sort());
      expect(project.getDirectories().map(s => s.getPath()).sort()).to.deep.equal([].sort());
      const returnedFiles = project.addSourceFilesFromTsConfig("tsconfig.json");
      const expectedFiles = ["/test/file.ts", "/test/test2/file2.ts"].sort();
      const expectedDirs = ["/test", "/test/test2", "/test/emptyDir"].sort();
      expect(project.getSourceFiles().map(s => s.getFilePath()).sort()).to.deep.equal(expectedFiles);
      expect(returnedFiles.map(s => s.getFilePath()).sort()).to.deep.equal(expectedFiles);
      expect(project.getDirectories().map(s => s.getPath()).sort()).to.deep.equal(expectedDirs);
      // uses the compiler options of the project
      expect(project.getSourceFiles().map(s => s.getLanguageVersion())).to.deep.equal([ScriptTarget.Latest, ScriptTarget.Latest]);
    });
  });

  describe(nameof<Project>("addSourceFileAtPath"), () => {
    it("should throw an exception if adding a source file at a non-existent path", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      expect(() => {
        project.addSourceFileAtPath("non-existent-file.ts");
      }).to.throw(errors.FileNotFoundError, `File not found: /non-existent-file.ts`);
    });

    it("should add a source file that exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const sourceFile = project.addSourceFileAtPath("file.ts");
      expect(sourceFile).to.not.be.undefined;
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should include a cached not-in-project source file in the program and language service when added", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.getFileSystem().writeFileSync("/orphan.ts", "export const x: number = 'bad';");
      const main = project.createSourceFile("/main.ts", "import { x } from './orphan'; export const y = x;");
      project.getProgram().compilerObject;
      main.replaceWithText("export const y = 1;");
      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.be.undefined;
      expect(project.getLanguageService().compilerObject.getProgram()!.getSourceFile("/orphan.ts")).to.be.undefined;

      const orphan = project.addSourceFileAtPath("/orphan.ts");

      expect(project.getProgram().compilerObject.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getLanguageService().compilerObject.getProgram()!.getSourceFile("/orphan.ts")).to.not.be.undefined;
      expect(project.getProgram().getSemanticDiagnostics(orphan).map(d => d.getCode())).to.deep.equal([2322]);
    });
  });

  describe(nameof<Project>("addSourceFileAtPathIfExists"), () => {
    it("should return undefined if adding a source file at a non-existent path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.addSourceFileAtPathIfExists("non-existent-file.ts")).to.be.undefined;
    });

    it("should add a source file that exists", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      const sourceFile = project.addSourceFileAtPathIfExists("file.ts");
      expect(sourceFile).to.not.be.undefined;
      expect(sourceFile!.getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should return undefined for an untracked descendant file after deleting its ancestor directory", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "/dir/sub/file.ts", text: "const x = 1;" }]);
      const project = new Project({ fileSystem });
      const dir = project.addDirectoryAtPath("/dir");
      dir.delete();

      expect(project.addSourceFileAtPathIfExists("/dir/sub/file.ts")).to.be.undefined;
    });
  });

  describe(nameof<Project>("addSourceFilesAtPaths"), () => {
    it("should add descendant directories whose name differs from node_modules only by case", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("/p/main.ts", "");
      fs.mkdirSync("/p/Node_Modules/keep");
      fs.mkdirSync("/p/node_modules/skip");

      project.addSourceFilesAtPaths("/p/*.ts");
      expect(project.getDirectory("/p/Node_Modules/keep")).to.not.be.undefined;
      expect(project.getDirectory("/p/node_modules/skip")).to.be.undefined;
    });

    it("should add descendants of an explicitly matched node_modules directory", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("/app/main.ts", "");
      fs.writeFileSync("/app/node_modules/library/index.ts", "");
      fs.mkdirSync("/app/node_modules/library/ordinary");

      const sourceFiles = project.addSourceFilesAtPaths(["/app/*.ts", "/app/node_modules/library/*.ts"]);
      expect(sourceFiles.map(file => file.getFilePath())).to.deep.equal(["/app/main.ts", "/app/node_modules/library/index.ts"]);
      expect(project.getDirectory("/app/node_modules/library/ordinary")).to.not.be.undefined;
    });

    it("should add based on a string file glob", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("file1.ts", "");
      fs.writeFileSync("dir/file.ts", "");
      fs.writeFileSync("dir/subDir/file.ts", "");
      const result = project.addSourceFilesAtPaths("/dir/**/*.ts");
      const sourceFiles = project.getSourceFiles();
      expect(sourceFiles.length).to.equal(2);
      expect(result).to.deep.equal(sourceFiles);
      expect(sourceFiles[0].getFilePath()).to.equal("/dir/file.ts");
      expect(sourceFiles[0].getLanguageVersion()).to.equal(ScriptTarget.Latest);
      expect(sourceFiles[0].isSaved()).to.be.true; // should be saved because it was read from the disk
      expect(sourceFiles[1].getFilePath()).to.equal("/dir/subDir/file.ts");
    });

    it("should add based on multiple file globs", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      fs.writeFileSync("file1.ts", "");
      fs.writeFileSync("dir/file.ts", "");
      fs.writeFileSync("dir/file.d.ts", "");
      fs.writeFileSync("dir/subDir/file.ts", "");
      const result = project.addSourceFilesAtPaths(["/dir/**/*.ts", "!/dir/**/*.d.ts"]);
      const sourceFiles = project.getSourceFiles();
      expect(sourceFiles.length).to.equal(2);
      expect(result).to.deep.equal(sourceFiles);
      expect(sourceFiles[0].getFilePath()).to.equal("/dir/file.ts");
      expect(sourceFiles[0].getLanguageVersion()).to.equal(ScriptTarget.Latest);
      expect(sourceFiles[1].getFilePath()).to.equal("/dir/subDir/file.ts");
    });

    it("should add the directory's descendant directories specified in the glob and ignore negated globs", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      ["/dir", "/dir2", "/dir/child", "/dir/child/grandChild", "/dir3"].forEach(d => {
        fs.mkdirSync(d);
        fs.writeFileSync(d + "/test.ts", "");
      });
      const result = project.addSourceFilesAtPaths(["/dir/**/*.ts", "!/dir2", "/dir3/**/*.ts"]);
      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("/dir"), {
        directory: project.getDirectoryOrThrow("/dir"),
        sourceFiles: [project.getSourceFileOrThrow("/dir/test.ts")],
        children: [{
          directory: project.getDirectoryOrThrow("/dir/child"),
          sourceFiles: [project.getSourceFileOrThrow("/dir/child/test.ts")],
          children: [{
            directory: project.getDirectoryOrThrow("/dir/child/grandChild"),
            sourceFiles: [project.getSourceFileOrThrow("/dir/child/grandChild/test.ts")],
          }],
        }],
      });
      testHelpers.testDirectoryTree(project.getDirectoryOrThrow("/dir3"), {
        directory: project.getDirectoryOrThrow("/dir3"),
        sourceFiles: [project.getSourceFileOrThrow("/dir3/test.ts")],
      });
    });

    it("should add the directory's descendant directories specified in the glob", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const fs = project.getFileSystem();
      ["/dir", "/dir/node_modules", "/dir/child", "/dir/child/grandChild"].forEach(d => {
        fs.mkdirSync(d);
        fs.writeFileSync(d + "/test.ts", "");
      });
      project.addSourceFilesAtPaths("/dir/*/grandChild/*.ts");
      expect(project.getRootDirectories().map(d => d.getPath())).to.deep.equal(["/dir/child/grandChild"]);
    });
  });

  describe(nameof<Project>("createSourceFile"), () => {
    it("should throw an exception if creating a source file at an existing path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts", "");
      expect(() => {
        project.createSourceFile("file.ts", "");
      }).to.throw(
        errors.InvalidOperationError,
        `Did you mean to provide the overwrite option? A source file already exists at the provided file path: /file.ts`,
      );
    });

    it("should not throw an exception if creating a source file at an existing path when providing the overwrite option", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const file1 = project.createSourceFile("file.ts", "");
      const newFileText = "class Identifier {}";
      const file2 = project.createSourceFile("file.ts", newFileText, { overwrite: true });
      expect(file1.getFullText()).to.equal(newFileText);
      expect(file2.getFullText()).to.equal(newFileText);
      expect(file1).to.equal(file2);
    });

    it("should throw an exception if creating a source file at an existing path on the disk", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([{ filePath: "file.ts", text: "" }]);
      const project = new Project({ fileSystem });
      expect(() => project.createSourceFile("file.ts", "")).to.throw(errors.InvalidOperationError);
    });

    it("should mark the source file as having not been saved", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.createSourceFile("file.ts", "").isSaved()).to.be.false;
    });

    it("should create a source file with the default target", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(project.createSourceFile("file.ts", "").getLanguageVersion()).to.equal(ScriptTarget.Latest);
    });

    it("should create a source file with the compiler options' target", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.compilerOptions.set({ target: ScriptTarget.ES2015 });
      expect(project.createSourceFile("file.ts", "").getLanguageVersion()).to.equal(ScriptTarget.ES2015);
    });

    it("should add a source file based on a writer function", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", writer => writer.writeLine("enum MyEnum {}"));
      expect(sourceFile.getFullText()).to.equal("enum MyEnum {}\n");
    });

    it("should add a source file based on a structure", () => {
      // basic test
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.ts", {
        statements: [{
          kind: StructureKind.Enum,
          name: "MyEnum",
        }],
      });
      expect(sourceFile.getFullText()).to.equal(`enum MyEnum {\n}\n`);
    });

    it("should add for everything in the structure", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<SourceFileStructure>> = {
        statements: ["console.log('here');"],
      };
      const sourceFile = new Project({ useInMemoryFileSystem: true }).createSourceFile("MyFile.ts", structure);
      const expectedText = "console.log('here');\n";
      expect(sourceFile.getFullText()).to.equal(expectedText);
    });

    it("should be able to specify a script kind", () => {
      const sourceFile = new Project({ useInMemoryFileSystem: true }).createSourceFile("MyFile.json", "{}", { scriptKind: ScriptKind.JSON });
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.JSON);

      // should work after manipulation
      sourceFile.replaceWithText("5");
      expect(sourceFile.getScriptKind()).to.equal(ScriptKind.JSON);
    });

    it("", () => {
      // todo: remove
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("MyFile.ts", "enum MyEnum {\n    myMember\n}\nlet myEnum: MyEnum;\nlet myOtherEnum: MyNewEnum;");
      const enumDef = sourceFile.getEnums()[0];
      enumDef.rename("NewName");
      const addedEnum = sourceFile.addEnum({
        name: "MyNewEnum",
      });
      addedEnum.rename("MyOtherNewName");
      const enumMember = enumDef.getMembers()[0];
      enumMember.rename("myNewMemberName");
      expect(enumMember.getValue()).to.equal(0);
      expect(sourceFile.getFullText())
        .to.equal("enum NewName {\n    myNewMemberName\n}\nlet myEnum: NewName;\nlet myOtherEnum: MyOtherNewName;\n\nenum MyOtherNewName {\n}\n");
    });
  });

  describe("mixing real files with in-memory files", () => {
    function createProject() {
      // @ts-ignore
      const testFilesDirPath = path.join(import.meta.dirname, "../../src/tests/testFiles");
      const project = new Project();
      project.addSourceFilesAtPaths(`${testFilesDirPath}/**/*.ts`);
      project.createSourceFile(
        path.join(testFilesDirPath, "variableTestFile.ts"),
        `import * as testClasses from "./testClasses";\n\nlet myVar = new testClasses.TestClass().name;\n`,
      );
      return project;
    }

    it("should have 4 source files", () => {
      const project = createProject();
      expect(project.getSourceFiles().length).to.equal(4);
    });

    it("should rename a name appropriately", () => {
      const project = createProject();
      const interfaceFile = project.getSourceFileOrThrow("testInterfaces.ts");
      interfaceFile.getInterfaces()[0].getProperties()[0].rename("newName");
      const variableFile = project.getSourceFileOrThrow("variableTestFile.ts");
      expect(variableFile.getFullText()).to.equal(`import * as testClasses from "./testClasses";\n\nlet myVar = new testClasses.TestClass().newName;\n`);
    });
  });

  describe(nameof<Project>("removeSourceFile"), () => {
    it("should remove the source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", ``);
      expect(project.removeSourceFile(sourceFile)).to.equal(true);
      expect(project.removeSourceFile(sourceFile)).to.equal(false);
      expect(project.getSourceFiles().length).to.equal(0);
      expect(() => sourceFile.getChildCount()).to.throw(); // should be forgotten
    });
  });

  describe(nameof<Project>("save"), () => {
    it("should save all the unsaved source files asynchronously", async () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file1.ts", "").saveSync();
      project.createSourceFile("file2.ts", "");
      project.createSourceFile("file3.ts", "");
      await project.save();
      expect(project.getSourceFiles().map(f => f.isSaved())).to.deep.equal([true, true, true]);
      expect(fileSystem.getWriteLog().length).to.equal(3);
    });

    it("should delete any deleted source files & directories and save unsaved source files", async () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      const sourceFileToDelete = project.createDirectory("dir").createSourceFile("file.ts");
      sourceFileToDelete.saveSync();
      sourceFileToDelete.delete();
      const dirToDelete = project.createDirectory("dir2");
      dirToDelete.createSourceFile("file.ts");
      dirToDelete.saveSync();
      dirToDelete.delete();
      let sourceFileToUndelete = project.createSourceFile("file.ts");
      sourceFileToUndelete.saveSync();
      sourceFileToUndelete.delete();
      sourceFileToUndelete = project.createSourceFile("file.ts");

      await project.save();
      expect(fileSystem.getFiles().map(f => f[0])).to.deep.equal(["/file.ts"]);
      expect(fileSystem.getCreatedDirectories().sort()).to.deep.equal(["/dir"].sort());
    });
  });

  describe(nameof<Project>("saveSync"), () => {
    it("should save all the unsaved source files synchronously", () => {
      const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
      const project = new Project({ fileSystem });
      project.createSourceFile("file1.ts", "").saveSync();
      project.createSourceFile("file2.ts", "");
      project.createSourceFile("file3.ts", "");
      project.saveSync();

      expect(project.getSourceFiles().map(f => f.isSaved())).to.deep.equal([true, true, true]);
      expect(fileSystem.getWriteLog().length).to.equal(3);
    });
  });

  function emitSetup(compilerOptions: CompilerOptions) {
    const fileSystem = testHelpers.getFileSystemHostWithFiles([]);
    const project = new Project({ compilerOptions, fileSystem });
    project.createSourceFile("file1.ts", "const num1 = 1;");
    project.createSourceFile("file2.ts", "const num2 = 2;");
    return { fileSystem, project };
  }

  describe(nameof<Project>("emit"), () => {
    it("should emit multiple files when not specifying any options", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = await project.emit();
      expect(result).to.be.instanceof(EmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.js");
      expect(writeLog[1].fileText).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    it("should emit the source file when specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog.length).to.equal(1);
    });

    it("should emit with bom if specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", emitBOM: true });
      await project.emit({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(fileSystem.getWriteLog()[0].fileText).to.equal("\uFEFF\"use strict\";\nconst num1 = 1;\n");
    });

    it("should only emit the declaration file when specified", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", declaration: true });
      await project.emit({ emitOnlyDtsFiles: true });

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.d.ts");
      expect(writeLog[0].fileText).to.equal("declare const num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.d.ts");
      expect(writeLog[1].fileText).to.equal("declare const num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    it("should emit with custom transformations", async () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });

      function visitSourceFile(
        sourceFile: ts.SourceFile,
        context: ts.TransformationContext,
        visitNode: (node: ts.Node, context: ts.TransformationContext) => ts.Node,
      ) {
        return visitNodeAndChildren(sourceFile) as ts.SourceFile;

        function visitNodeAndChildren(node: ts.Node): ts.Node {
          return ts.visitEachChild(visitNode(node, context), visitNodeAndChildren, context);
        }
      }

      function numericLiteralToStringLiteral(node: ts.Node, context: ts.TransformationContext) {
        if (ts.isNumericLiteral(node))
          return context.factory.createStringLiteral(node.text);
        return node;
      }

      await project.emit({
        customTransformers: {
          before: [context => sourceFile => visitSourceFile(sourceFile, context, numericLiteralToStringLiteral)],
        },
      });

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal(`"use strict";\nconst num1 = "1";\n`);
      expect(writeLog[1].filePath).to.equal("/dist/file2.js");
      expect(writeLog[1].fileText).to.equal(`"use strict";\nconst num2 = "2";\n`);
      expect(writeLog.length).to.equal(2);
    });
  });

  describe(nameof<Project>("emitSync"), () => {
    it("should emit synchronously", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = project.emitSync();
      expect(result).to.be.instanceof(EmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog[0].filePath).to.equal("/dist/file1.js");
      expect(writeLog[0].fileText).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(writeLog[1].filePath).to.equal("/dist/file2.js");
      expect(writeLog[1].fileText).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(writeLog.length).to.equal(2);
    });

    it("should emit with bom if specified", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist", emitBOM: true });
      project.emitSync({ targetSourceFile: project.getSourceFile("file1.ts") });
      expect(fileSystem.getWriteLog()[0].fileText).to.equal("\uFEFF\"use strict\";\nconst num1 = 1;\n");
    });
  });

  describe(nameof<Project>("emitToMemory"), () => {
    it("should emit multiple files to memory", () => {
      const { project, fileSystem } = emitSetup({ noLib: true, outDir: "dist" });
      const result = project.emitToMemory();
      expect(result).to.be.instanceof(MemoryEmitResult);

      const writeLog = fileSystem.getWriteLog();
      expect(writeLog.length).to.equal(0);

      const files = result.getFiles();
      expect(files[0].filePath).to.equal("/dist/file1.js");
      expect(files[0].text).to.equal("\"use strict\";\nconst num1 = 1;\n");
      expect(files[1].filePath).to.equal("/dist/file2.js");
      expect(files[1].text).to.equal("\"use strict\";\nconst num2 = 2;\n");
      expect(files.length).to.equal(2);
    });
  });

  describe(nameof<Project>("getSourceFile"), () => {
    it("should get the first match based on the directory structure", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when specifying a dot slash", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("./file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when using ../", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("dir/file.ts");
      project.createSourceFile("file.ts");
      expect(project.getSourceFile("dir/../dir/file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on a file name", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts");
      const expectedFile = project.createSourceFile("dir/file2.ts");
      expect(project.getSourceFile("file2.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get when specifying an absolute path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("/file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });

    it("should get the first match based on the directory structure when swapping the order of what was created first", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("file.ts");
      project.createSourceFile("dir/file.ts");
      expect(project.getSourceFile("file.ts")!.getFilePath()).to.equal(expectedFile.getFilePath());
    });
  });

  describe(nameof<Project>("getSourceFileOrThrow"), () => {
    it("should throw when it can't find the source file based on a provided file name", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("fileName.ts")).to.throw(
        "Could not find source file in project with the provided file name: fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided relative path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      // this should show the absolute path in the error message
      expect(() => project.getSourceFileOrThrow("src/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /src/fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided absolute path", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided condition", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow(() => false)).to.throw(
        "Could not find source file in project based on the provided condition.",
      );
    });

    it("should not throw when it finds the file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("myFile.ts", "");
      expect(project.getSourceFileOrThrow("myFile.ts").getFilePath()).to.contain("myFile.ts");
    });
  });

  describe(nameof<Project>("getSourceFiles"), () => {
    it("should get all the source files added to the project sorted by directory structure", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/child/file.ts");
      project.createSourceFile("dir/file.ts");
      project.createSourceFile("file1.ts");
      project.createSourceFile("File1.ts");
      project.createSourceFile("file2.ts");
      expect(project.getSourceFiles().map(s => s.getFilePath())).to.deep.equal([
        "/File1.ts", // uppercase first
        "/file1.ts",
        "/file2.ts",
        "/dir/file.ts",
        "/dir/child/file.ts",
      ]);
    });

    describe("globbing", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts", "");
      project.createSourceFile("src/file.ts", "");
      project.createSourceFile("src/test/file1.ts", "");
      project.createSourceFile("src/test/file1.d.ts", "");
      project.createSourceFile("src/test/file2.ts", "");
      project.createSourceFile("src/test/file3.ts", "");
      project.createSourceFile("src/test/file3.js", "");
      project.createSourceFile("src/test/folder/file.ts", "");

      it("should be able to do a file glob", () => {
        expect(project.getSourceFiles("**/test/**/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/file1.d.ts",
          "/src/test/file1.ts",
          "/src/test/file2.ts",
          "/src/test/file3.ts",
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with a relative path", () => {
        expect(project.getSourceFiles("src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with a relative path with a dot", () => {
        expect(project.getSourceFiles("./src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with an absolute path", () => {
        expect(project.getSourceFiles("/src/test/folder/*.ts").map(s => s.getFilePath())).to.deep.equal([
          "/src/test/folder/file.ts",
        ]);
      });

      it("should be able to do a file glob with multiple patterns", () => {
        expect(project.getSourceFiles(["**/src/**/*.ts", "!**/src/test/**/*.ts", "!**/*.d.ts"]).map(s => s.getFilePath())).to.deep.equal([
          "/src/file.ts",
        ]);
      });
    });

    it("should not return files not in the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const subDirFile = project.createSourceFile("/dir/other.ts");
      project.createSourceFile("main.ts");
      project._context.inProjectCoordinator.setDirectoryAndFilesAsNotInProjectForTesting(subDirFile.getDirectory());
      assertHasSourceFiles(project, ["/main.ts"]);
    });
  });

  describe(nameof<Project>("forgetNodesCreatedInBlock"), () => {
    it("should work for a synchronous block", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      let sourceFile: SourceFile;
      let sourceFileNotNavigated: SourceFile;
      let classNode: Node;
      let namespaceNode: ModuleDeclaration;
      let namespaceKeywordNode: Node;
      let interfaceNode1: Node;
      let interfaceNode2: Node;
      let interfaceNode3: Node;
      let interfaceNode4: Node;
      let interfaceNode5: Node;
      const returnedNode = project.forgetNodesCreatedInBlock(remember => {
        sourceFile = project.createSourceFile(
          "test.ts",
          "class MyClass {} namespace MyNamespace { interface Interface1 {} interface Interface2 {} "
            + "interface Interface3 {} interface Interface4 {} }",
        );
        sourceFileNotNavigated = project.createSourceFile("test2.ts", "class MyClass {}");
        classNode = sourceFile.getClassOrThrow("MyClass");
        namespaceNode = sourceFile.getModuleOrThrow("MyNamespace");

        project.forgetNodesCreatedInBlock(remember2 => {
          interfaceNode2 = namespaceNode.getInterfaceOrThrow("Interface2");
          interfaceNode3 = namespaceNode.getInterfaceOrThrow("Interface3");
          interfaceNode4 = namespaceNode.getInterfaceOrThrow("Interface4");
          interfaceNode5 = namespaceNode.addInterface({ name: "Interface5" });
          remember2(interfaceNode3, interfaceNode4);
        });

        namespaceKeywordNode = namespaceNode.getFirstChildByKindOrThrow(SyntaxKind.NamespaceKeyword);
        interfaceNode1 = namespaceNode.getInterfaceOrThrow("Interface1");
        remember(interfaceNode1);

        return namespaceNode.addInterface({ name: "Interface6" });
      });

      expect(sourceFile!.wasForgotten()).to.be.false;
      expect(sourceFileNotNavigated!.wasForgotten()).to.be.false;
      expect(classNode!.wasForgotten()).to.be.true;
      expect(namespaceNode!.wasForgotten()).to.be.false;
      expect(namespaceKeywordNode!.wasForgotten()).to.be.true;
      expect(interfaceNode1!.wasForgotten()).to.be.false;
      expect(interfaceNode2!.wasForgotten()).to.be.true;
      expect(interfaceNode3!.wasForgotten()).to.be.false;
      expect(interfaceNode4!.wasForgotten()).to.be.false;
      expect(interfaceNode5!.wasForgotten()).to.be.true;
      expect(returnedNode.wasForgotten()).to.be.false;

      const newSourceFile = project.createSourceFile("file3.ts", "class MyClass {}");
      project.forgetNodesCreatedInBlock(() => {
        const classDec = newSourceFile.getClassOrThrow("MyClass");
        classDec.remove();
      });

      const newSourceFile2 = project.createSourceFile("file4.ts");
      project.forgetNodesCreatedInBlock(remember => {
        const classDec = newSourceFile2.addClass({ name: "Class" });
        classDec.forget();
        expect(() => remember(classDec)).to.throw(errors.InvalidOperationError);
      });

      expect(() =>
        project.forgetNodesCreatedInBlock(() => {
          throw new Error("");
        })
      ).to.throw();
      const result = project.forgetNodesCreatedInBlock(() => 5);
      assert<IsExact<typeof result, number>>(true);
      expect(result).to.equal(5);
    });

    describe("asynchronous", () => {
      it("should have forgotten the class or interface", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts");
        let interfaceDec: InterfaceDeclaration;
        let classDec: ClassDeclaration;
        const returnedNode = await project.forgetNodesCreatedInBlock(async remember => {
          // do something to cause this code to be added to the end of the execution queue
          await new Promise<void>((resolve, reject) => resolve());

          classDec = sourceFile.addClass({ name: "Class" });
          interfaceDec = sourceFile.addInterface({ name: "Interface" });
          remember(interfaceDec);
          return sourceFile.addInterface({ name: "ReturnedInterface" });
        });

        expect(classDec!.wasForgotten()).to.be.true;
        expect(interfaceDec!.wasForgotten()).to.be.false;
        expect(returnedNode.wasForgotten()).to.be.false;
      });

      it("should get the return value", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const resultPromise = project.forgetNodesCreatedInBlock(() => Promise.resolve(5));
        assert<IsExact<typeof resultPromise, Promise<number>>>(true);
        const result = await resultPromise;
        expect(result).to.equal(5);
      });

      it("should forget nodes and pop the forget point when the promise rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
        let classA!: ClassDeclaration;
        let classB!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(async remember => {
            await Promise.resolve();
            classA = sourceFile.getClassOrThrow("A");
            classB = sourceFile.getClassOrThrow("B");
            remember(classB);
            throw new Error("boom");
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(Error);
        expect((caughtError as Error).message).to.equal("boom");
        expect(classA.wasForgotten()).to.be.true;
        expect(classB.wasForgotten()).to.be.false;
      });

      it("should pop the inner forget point when a nested async block rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFileA = project.createSourceFile("a.ts", "class A {}");
        const sourceFileB = project.createSourceFile("b.ts", "class B {}");
        const sourceFileC = project.createSourceFile("c.ts", "class C {}");
        let classA!: ClassDeclaration;
        let classB!: ClassDeclaration;
        let classC!: ClassDeclaration;

        await project.forgetNodesCreatedInBlock(async () => {
          classA = sourceFileA.getClassOrThrow("A");
          try {
            await project.forgetNodesCreatedInBlock(async () => {
              await Promise.resolve();
              classB = sourceFileB.getClassOrThrow("B");
              throw new Error("inner boom");
            });
          } catch {
            // expected
          }
          expect(classA.wasForgotten()).to.be.false;
          expect(classB.wasForgotten()).to.be.true;
          classC = sourceFileC.getClassOrThrow("C");
        });

        expect(classA.wasForgotten()).to.be.true;
        expect(classC.wasForgotten()).to.be.true;
      });

      it("should forget nodes when a custom thenable without finally rejects", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {}");
        let classA!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(() => {
            classA = sourceFile.getClassOrThrow("A");
            return {
              then(_onFulfilled?: any, onRejected?: any) {
                return Promise.resolve().then(() => onRejected(new Error("thenable boom")));
              },
            } as Promise<void>;
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(Error);
        expect((caughtError as Error).message).to.equal("thenable boom");
        expect(classA.wasForgotten()).to.be.true;
      });

      it("should forget other nodes if the promise resolves to a forgotten node", async () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
        let classA!: ClassDeclaration;
        let caughtError: unknown;

        try {
          await project.forgetNodesCreatedInBlock(async () => {
            await Promise.resolve();
            classA = sourceFile.getClassOrThrow("A");
            const classB = sourceFile.getClassOrThrow("B");
            classB.forget();
            return classB;
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect(classA.wasForgotten()).to.be.true;
      });
    });
  });

  describe(nameof<Project>("compilerOptions"), () => {
    it("should reparse after modifying the compiler options", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", `function myFunction(param: string) {}`);
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.Latest);
      project.compilerOptions.set({ target: ScriptTarget.ES5 });
      expect(sourceFile.getLanguageVersion()).to.equal(ScriptTarget.ES5);
    });
  });

  describe("ambient modules", () => {
    function getProject() {
      const project = new Project({ useInMemoryFileSystem: true });
      const fileSystem = project.getFileSystem();

      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/index.d.ts",
        `
    declare module 'jquery' {
        export = jQuery;
    }
    declare const jQuery: JQueryStatic;
    interface JQueryStatic {
        test: string;
    }`,
      );
      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/package.json",
        `{ "name": "@types/jquery", "version": "1.0.0", "typeScriptVersion": "2.3" }`,
      );

      project.createSourceFile("test.ts", "import * as ts from 'jquery';");
      return project;
    }

    describe(nameof<Project>("getAmbientModules"), () => {
      it("should get when exist", () => {
        const project = getProject();
        expect(project.getAmbientModules().map(m => m.getName())).to.deep.equal([`"jquery"`]);
      });

      it("should get when doesn't exist", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        expect(project.getAmbientModules().length).to.equal(0);
      });
    });

    describe(nameof<Project>("getAmbientModule"), () => {
      function doTest(moduleName: string, expectedName: string | undefined) {
        const project = getProject();
        const ambientModule = project.getAmbientModule(moduleName);
        expect(ambientModule?.getName()).to.equal(expectedName);
      }

      it("should find when using single quotes", () => doTest(`'jquery'`, `"jquery"`));
      it("should find when using double quotes", () => doTest(`"jquery"`, `"jquery"`));
      it("should find when using no quotes", () => doTest("jquery", `"jquery"`));
      it("should not find when does not exist", () => doTest("other-module", undefined));
    });

    describe(nameof<Project>("getAmbientModuleOrThrow"), () => {
      function doTest(moduleName: string, expectedName: string | undefined) {
        const project = getProject();

        if (expectedName != null)
          expect(project.getAmbientModuleOrThrow(moduleName).getName()).to.equal(expectedName);
        else
          expect(() => project.getAmbientModuleOrThrow(moduleName)).to.throw();
      }

      it("should find when using single quotes", () => doTest(`'jquery'`, `"jquery"`));
      it("should find when using double quotes", () => doTest(`"jquery"`, `"jquery"`));
      it("should find when using no quotes", () => doTest("jquery", `"jquery"`));
      it("should not find when does not exist", () => doTest("other-module", undefined));
    });
  });

  describe("manipulating then getting something from the type checker", () => {
    it("should not error after manipulation", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("myFile.ts", `function myFunction(param: string) {}`);
      const param = sourceFile.getFunctions()[0].getParameters()[0];
      expect(param.getType().getText()).to.equal("string");
      param.setType("number");
      expect(param.getType().getText()).to.equal("number");
    });
  });

  describe(nameof<Project>("formatDiagnosticsWithColorAndContext"), () => {
    function setup() {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("test.ts", "const t; const u;");
      return project;
    }

    function testForLineFeed(text: string) {
      expect(text.indexOf("\r\n")).to.equal(-1);
    }

    function testForCarriageReturnLineFeed(text: string) {
      expect(text.split("\n").slice(0, -1).every(line => line[line.length - 1] === "\r")).to.be.true;
    }

    it("should get the text formatted based on the OS", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics());
      if (EOL === "\n")
        testForLineFeed(text);
      if (EOL === "\r\n")
        testForCarriageReturnLineFeed(text);
    });

    it("should use line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics(), { newLineChar: "\n" });
      testForLineFeed(text);
    });

    it("should use carriage return line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(project.getPreEmitDiagnostics(), { newLineChar: "\r\n" });
      testForCarriageReturnLineFeed(text);
    });
  });

  describe(nameof<Project>("getModuleResolutionHost"), () => {
    function setup() {
      const project = new Project({ useInMemoryFileSystem: true });
      const moduleResolutionHost = project.getModuleResolutionHost();
      return {
        project,
        fileSystem: project.getFileSystem(),
        moduleResolutionHost,
      };
    }

    it("should get if a directory exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.mkdirSync("/dir");
      expect(moduleResolutionHost.directoryExists!("/dir")).to.be.true;
      expect(moduleResolutionHost.directoryExists!("/dir2")).to.be.false;
    });

    it("should get if a directory exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      project.createDirectory("/dir");
      expect(moduleResolutionHost.directoryExists!("/dir")).to.be.true;
    });

    it("should get if a file exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.writeFileSync("/file.ts", "");
      expect(moduleResolutionHost.fileExists!("/file.ts")).to.be.true;
      expect(moduleResolutionHost.fileExists!("/file2.ts")).to.be.false;
    });

    it("should get if a file exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      project.createSourceFile("/file.ts", "");
      expect(moduleResolutionHost.fileExists!("/file.ts")).to.be.true;
    });

    it("should read the contents of a file when it exists on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      const contents = "test";
      fileSystem.writeFileSync("/file.ts", contents);
      expect(moduleResolutionHost.readFile!("/file.ts")).to.equal(contents);
    });

    it("should read the contents of a file when it exists in the project", () => {
      const { moduleResolutionHost, project } = setup();
      const contents = "test";
      project.createSourceFile("/file.ts", contents);
      expect(moduleResolutionHost.readFile!("/file.ts")).to.equal(contents);
    });

    it("should return undefined when reading a file that doesn't exist", () => {
      const { moduleResolutionHost } = setup();
      expect(moduleResolutionHost.readFile!("/file.ts")).to.be.undefined;
    });

    it("should get the current directory", () => {
      const { moduleResolutionHost } = setup();
      expect(moduleResolutionHost.getCurrentDirectory!()).to.equal("/");
    });

    it("should read the directories in a folder on the file system", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.mkdirSync("/dir1");
      fileSystem.mkdirSync("/dir2");
      expect(moduleResolutionHost.getDirectories!("/")).to.deep.equal([
        "/dir1",
        "/dir2",
      ]);
    });

    it("should read the directories in a folder combining that with directores that exist in the project", () => {
      const { moduleResolutionHost, fileSystem, project } = setup();
      fileSystem.mkdirSync("/dir1");
      fileSystem.writeFileSync("/file.ts", "");
      project.createDirectory("/dir2").saveSync(); // exists on both file system and project
      project.createDirectory("/dir3");
      expect(moduleResolutionHost.getDirectories!("/")).to.deep.equal([
        "/dir1",
        "/dir2",
        "/dir3",
      ]);
    });

    it("should read directories inside an unsaved nested folder and return empty array for missing folders", () => {
      const { moduleResolutionHost, project } = setup();
      project.createSourceFile("/node_modules/@types/node/index.d.ts", "");
      expect(moduleResolutionHost.getDirectories!("/node_modules/@types")).to.deep.equal([
        "/node_modules/@types/node",
      ]);
      expect(moduleResolutionHost.getDirectories!("/does-not-exist")).to.deep.equal([]);
    });

    it("should get the real path", () => {
      const { moduleResolutionHost, fileSystem } = setup();
      fileSystem.realpathSync = p => p + "_RealPath";
      expect(moduleResolutionHost.realpath!("/test")).to.equal("/test_RealPath");
    });

    it("should not have a trace function", () => {
      const { moduleResolutionHost } = setup();
      // This hasn't been implemented and I'm not sure it will be.
      // Looking at the compiler API code, it seems this writes to
      // stdout. Probably best to let people implement this themselves
      // if they want it.
      expect(moduleResolutionHost.trace).to.be.undefined;
    });
  });

  describe(nameof<Project>("getConfigFileParsingDiagnostics"), () => {
    it("should get the diagnostics found when parsing the tsconfig.json file", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/tsconfig.json", `{ "fies": [] }`);
      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      expect(project.getConfigFileParsingDiagnostics().map(d => d.getMessageText())).to.deep.equal([
        `No inputs were found in config file '/tsconfig.json'. Specified 'include' paths were '["**/*"]' and 'exclude' paths were '[]'.`,
      ]);
    });
  });

  describe("project references", () => {
    function createMultiProjectFileSystem(options: {
      buildLib?: boolean;
      explicitConfigFile?: boolean;
      libComposite?: boolean;
      useExtends?: boolean;
    } = {}) {
      const { buildLib = true, explicitConfigFile = false, libComposite = true, useExtends = false } = options;
      const fileSystem = new InMemoryFileSystemHost();
      if (useExtends) {
        fileSystem.writeFileSync(
          "/tsconfig.base.json",
          JSON.stringify({
            compilerOptions: { strict: true, declaration: true, composite: libComposite },
          }),
        );
      }
      const libConfigPath = explicitConfigFile ? "/nodeLib/tsconfig.lib.json" : "/nodeLib/tsconfig.json";
      fileSystem.writeFileSync(
        libConfigPath,
        JSON.stringify(
          useExtends
            ? { extends: "../tsconfig.base.json", compilerOptions: { outDir: "dist" } }
            : { compilerOptions: { strict: true, outDir: "dist", declaration: true, composite: libComposite } },
        ),
      );
      fileSystem.writeFileSync(
        "/nodeLib/index.ts",
        `export interface Greeting { message: string; }\nexport function greet(name: string): Greeting { let bad: string = 1; return { message: name }; }\n`,
      );
      if (buildLib) {
        fileSystem.writeFileSync(
          "/nodeLib/dist/index.d.ts",
          `export interface Greeting {\n    message: string;\n}\nexport declare function greet(name: string): Greeting;\n`,
        );
      }
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist" },
          references: [{ path: explicitConfigFile ? "../nodeLib/tsconfig.lib.json" : "../nodeLib" }],
        }),
      );
      fileSystem.writeFileSync(
        "/nodeApp/index.ts",
        `import { greet } from "../nodeLib";\nexport const greeting = greet("world");\nexport const msg = greeting.message;\n`,
      );
      return fileSystem;
    }

    it("should resolve built composite project references via declaration files and ignore errors in unreferenced lib source", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);

      const appFile = project.getSourceFileOrThrow("/nodeApp/index.ts");
      expect(appFile.getImportDeclarationOrThrow("../nodeLib").getModuleSpecifierSourceFile()?.getFilePath())
        .to.equal("/nodeLib/dist/index.d.ts");
      expect(appFile.getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");

      const program = project.getProgram().compilerObject;
      expect(program.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
      expect(program.getResolvedProjectReferences()?.map(r => r?.sourceFile.fileName)).to.deep.equal(["/nodeLib/tsconfig.json"]);

      const ls = project.getLanguageService();
      expect(ls.compilerObject.getProgram()?.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
      const callExpr = appFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      expect(ls.getDefinitions(callExpr.getExpression()).map(d => d.getSourceFile().getFilePath())).to.deep.equal(["/nodeLib/dist/index.d.ts"]);

      expect(project.emitToMemory().getFiles().map(f => f.filePath)).to.deep.equal(["/nodeApp/dist/index.js"]);

      // editing a source file re-runs type checking against the referenced declarations
      appFile.addStatements("export const wrong: number = greeting.message;");
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([2322]);
    });

    it("should report TS6305 when a referenced composite project has not been built and recover after building", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: false });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts"]);
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([6305]);

      fileSystem.writeFileSync(
        "/nodeLib/dist/index.d.ts",
        `export interface Greeting {\n    message: string;\n}\nexport declare function greet(name: string): Greeting;\n`,
      );
      project.getSourceFileOrThrow("/nodeApp/index.ts").addStatements("export const ok = true;");
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
    });

    it("should resolve project references specified by explicit config file path with extends", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true, explicitConfigFile: true, useExtends: true });
      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

      assertHasSourceFiles(project, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getSourceFileOrThrow("/nodeApp/index.ts").getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");
      expect(project.getProgram().compilerObject.getResolvedProjectReferences()?.map(r => r?.sourceFile.fileName))
        .to.deep.equal(["/nodeLib/tsconfig.lib.json"]);
    });

    it("should report diagnostics for non-composite and missing project references without leaking tsconfig files into the project", () => {
      const nonCompositeFs = createMultiProjectFileSystem({ buildLib: true, libComposite: false });
      const nonCompositeProject = new Project({ fileSystem: nonCompositeFs, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      const nonCompositeDiags = nonCompositeProject.getPreEmitDiagnostics();
      expect(nonCompositeDiags.map(d => d.getCode())).to.deep.equal([6306]);
      expect(nonCompositeDiags[0].getSourceFile()).to.be.undefined;
      expect(nonCompositeDiags[0].getLineNumber()).to.equal(1);
      expect(nonCompositeProject.formatDiagnosticsWithColorAndContext(nonCompositeDiags)).to.contain("nodeApp/tsconfig.json");
      nonCompositeProject.resolveSourceFileDependencies();
      assertHasSourceFiles(nonCompositeProject, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
      expect(nonCompositeProject.getDirectoryOrThrow("/nodeApp").getSourceFiles().map(s => s.getFilePath())).to.deep.equal(["/nodeApp/index.ts"]);

      // when the user explicitly adds tsconfig.json to the project, diagnostic.getSourceFile() returns it
      const missingFs = new InMemoryFileSystemHost();
      missingFs.writeFileSync("/app/tsconfig.json", JSON.stringify({ references: [{ path: "../missing" }] }));
      missingFs.writeFileSync("/app/index.ts", "export const x = 1;");
      const missingProject = new Project({ fileSystem: missingFs, tsConfigFilePath: "/app/tsconfig.json" });
      const missingDiags = missingProject.getPreEmitDiagnostics();
      expect(missingDiags.map(d => d.getCode())).to.deep.equal([6053]);
      expect(missingDiags[0].getSourceFile()).to.be.undefined;
      assertHasSourceFiles(missingProject, ["/app/index.ts"]);

      const explicitTsConfigProject = new Project({ fileSystem: missingFs, tsConfigFilePath: "/app/tsconfig.json" });
      const tsConfigSourceFile = explicitTsConfigProject.addSourceFileAtPath("/app/tsconfig.json");
      const explicitDiags = explicitTsConfigProject.getPreEmitDiagnostics();
      expect(explicitDiags.map(d => d.getCode())).to.deep.equal([6053]);
      expect(explicitDiags[0].getSourceFile()).to.equal(tsConfigSourceFile);
    });

    it("should support transitive project references and transitive reference diagnostics", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/lib/tsconfig.json", JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }));
      fileSystem.writeFileSync("/lib/index.ts", "export interface Item { id: number; }");
      fileSystem.writeFileSync("/lib/dist/index.d.ts", "export interface Item { id: number; }\n");
      fileSystem.writeFileSync(
        "/mid/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../lib" }] }),
      );
      fileSystem.writeFileSync("/mid/index.ts", `import { Item } from "../lib";\nexport function getItem(): Item { return { id: 42 }; }\n`);
      fileSystem.writeFileSync("/mid/dist/index.d.ts", `import { Item } from "../lib";\nexport declare function getItem(): Item;\n`);
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../mid" }] }),
      );
      fileSystem.writeFileSync("/app/index.ts", `import { getItem } from "../mid";\nexport const id = getItem().id;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getSourceFileOrThrow("/app/index.ts").getVariableDeclarationOrThrow("id").getType().getText()).to.equal("number");
      assertHasSourceFiles(project, ["/app/index.ts", "/lib/dist/index.d.ts", "/mid/dist/index.d.ts"]);
      expect(project.getProgram().compilerObject.getResolvedProjectReferences()?.[0]?.references?.[0]?.sourceFile.fileName)
        .to.equal("/lib/tsconfig.json");

      // transitive missing reference diagnostic does not leak intermediate tsconfig into project
      const brokenFs = new InMemoryFileSystemHost();
      brokenFs.writeFileSync("/app/tsconfig.json", JSON.stringify({ compilerOptions: { outDir: "dist" }, references: [{ path: "../mid" }] }));
      brokenFs.writeFileSync("/app/index.ts", "export const x = 1;");
      brokenFs.writeFileSync(
        "/mid/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" }, references: [{ path: "../missing" }] }),
      );
      brokenFs.writeFileSync("/mid/index.ts", "export const y = 2;");

      const brokenProject = new Project({ fileSystem: brokenFs, tsConfigFilePath: "/app/tsconfig.json" });
      const diags = brokenProject.getPreEmitDiagnostics();
      expect(diags.map(d => d.getCode())).to.deep.equal([6053]);
      expect(diags[0].getSourceFile()).to.be.undefined;
      brokenProject.resolveSourceFileDependencies();
      assertHasSourceFiles(brokenProject, ["/app/index.ts"]);
    });

    it("should support circular project references including after compilerOptions.set", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/a/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", strict: false }, references: [{ path: "../b" }] }),
      );
      fileSystem.writeFileSync("/a/index.ts", `import { b } from "../b";\nexport function compute(x) { return b + x; }\nexport const a: number = b + 1;\n`);
      fileSystem.writeFileSync(
        "/b/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" }, references: [{ path: "../a" }] }),
      );
      fileSystem.writeFileSync("/b/index.ts", `import { a } from "../a";\nexport const b: number = a + 1;\n`);
      fileSystem.writeFileSync("/b/dist/index.d.ts", `export declare const b: number;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/a/tsconfig.json" });
      assertHasSourceFiles(project, ["/a/index.ts", "/b/dist/index.d.ts"]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getSourceFileOrThrow("/a/index.ts").getVariableDeclarationOrThrow("a").getType().getText()).to.equal("number");
      expect(project.getLanguageService().compilerObject.getSemanticDiagnostics("/a/index.ts")).to.deep.equal([]);

      // changing compiler options invalidates cached configFile while preserving circular reference handling
      project.compilerOptions.set({ noImplicitAny: true });
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([7006]);
      expect(project.getProgram().compilerObject.getSourceFile("/a/index.ts")).to.not.be.undefined;
      expect(project.getLanguageService().compilerObject.getSemanticDiagnostics("/a/index.ts").map(d => d.code)).to.deep.equal([7006]);
    });

    it("should respect skipAddingFilesFromTsConfig and skipFileDependencyResolution with project references", () => {
      const fileSystem = createMultiProjectFileSystem({ buildLib: true });

      const skippedAddProject = new Project({
        fileSystem,
        tsConfigFilePath: "/nodeApp/tsconfig.json",
        skipAddingFilesFromTsConfig: true,
      });
      assertHasSourceFiles(skippedAddProject, []);
      expect(skippedAddProject.getProgram().compilerObject.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
      skippedAddProject.addSourceFilesFromTsConfig("/nodeApp/tsconfig.json");
      expect(skippedAddProject.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(skippedAddProject.getSourceFileOrThrow("/nodeApp/index.ts").getVariableDeclarationOrThrow("msg").getType().getText()).to.equal("string");

      const skippedDepsProject = new Project({
        fileSystem,
        tsConfigFilePath: "/nodeApp/tsconfig.json",
        skipFileDependencyResolution: true,
      });
      assertHasSourceFiles(skippedDepsProject, ["/nodeApp/index.ts"]);
      const resolved = skippedDepsProject.resolveSourceFileDependencies();
      expect(resolved.map(s => s.getFilePath())).to.deep.equal(["/nodeLib/dist/index.d.ts"]);
      assertHasSourceFiles(skippedDepsProject, ["/nodeApp/index.ts", "/nodeLib/dist/index.d.ts"]);
    });

    it("should support solution-style tsconfig.json files with empty files and references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/tsconfig.json",
        JSON.stringify({
          files: [],
          references: [{ path: "./tsconfig.app.json" }, { path: "./tsconfig.node.json" }],
        }),
      );
      fileSystem.writeFileSync("/tsconfig.app.json", JSON.stringify({ compilerOptions: { composite: true }, files: ["src/app.ts"] }));
      fileSystem.writeFileSync("/tsconfig.node.json", JSON.stringify({ compilerOptions: { composite: true }, files: ["scripts/build.ts"] }));
      fileSystem.writeFileSync("/src/app.ts", "export const app = 1;");
      fileSystem.writeFileSync("/scripts/build.ts", "export const build = 2;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      assertHasSourceFiles(project, []);
      expect(project.getConfigFileParsingDiagnostics()).to.deep.equal([]);
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getProgram().compilerObject.getProjectReferences()?.map(r => r.path))
        .to.deep.equal(["/tsconfig.app.json", "/tsconfig.node.json"]);
      expect(project.getProgram().compilerObject.getResolvedProjectReferences()?.map(r => r?.sourceFile.fileName))
        .to.deep.equal(["/tsconfig.app.json", "/tsconfig.node.json"]);
    });

    it("should pick up changes to an extended base config of a referenced project", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/tsconfig.base.json",
        JSON.stringify({ compilerOptions: { composite: false, declaration: true, outDir: "${configDir}/dist" } }),
      );
      fileSystem.writeFileSync("/nodeLib/tsconfig.json", JSON.stringify({ extends: "../tsconfig.base.json" }));
      fileSystem.writeFileSync("/nodeLib/index.ts", "export function greet(): string { let bad: string = 1; return bad; }");
      fileSystem.writeFileSync("/nodeLib/dist/index.d.ts", "export declare function greet(): string;\n");
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../nodeLib" }] }),
      );
      fileSystem.writeFileSync("/nodeApp/index.ts", `import { greet } from "../nodeLib";\nexport const msg: string = greet();\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      expect(project.getPreEmitDiagnostics().map(d => d.getCode())).to.deep.equal([6306]);

      fileSystem.writeFileSync(
        "/tsconfig.base.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "${configDir}/build" } }),
      );
      fileSystem.writeFileSync("/nodeLib/build/index.d.ts", "export declare function greet(): string;\n");
      project.getSourceFileOrThrow("/nodeApp/index.ts").addStatements("export const updated = true;");

      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      expect(project.getProgram().compilerObject.getSourceFile("/nodeLib/build/index.d.ts")).to.not.be.undefined;
      expect(project.getLanguageService().compilerObject.getSemanticDiagnostics("/nodeApp/index.ts")).to.deep.equal([]);
    });

    it("should handle differently-cased project references on a case-insensitive file system", () => {
      const fileSystem = createCaseInsensitiveFileSystem({
        "/lib/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }),
        "/lib/index.ts": "export const x: number = 1;",
        "/lib/dist/index.d.ts": "export declare const x: number;\n",
        "/mid/tsconfig.json": JSON.stringify({
          compilerOptions: { composite: true, outDir: "dist", declaration: true },
          references: [{ path: "../lib" }],
        }),
        "/mid/index.ts": `import { x } from "../lib";\nexport const y = x + 1;\n`,
        "/mid/dist/index.d.ts": "export declare const y: number;\n",
        "/app/tsconfig.json": JSON.stringify({
          compilerOptions: { strict: true, outDir: "dist", forceConsistentCasingInFileNames: false },
          references: [{ path: "../Lib" }, { path: "../mid" }],
        }),
        "/app/index.ts": `import { x } from "../lib";\nimport { y } from "../mid";\nexport const z: number = x + y;\n`,
      });

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
      expect(project.getPreEmitDiagnostics()).to.deep.equal([]);
      const appFile = project.getSourceFileOrThrow("/app/index.ts");
      const ls = project.getLanguageService().compilerObject;
      expect(ls.getSemanticDiagnostics(appFile.getFilePath())).to.deep.equal([]);
      expect(ls.getProgram()?.getResolvedProjectReferences()?.map(r => [r?.sourceFile.fileName, r?.references?.map(c => c?.sourceFile.fileName)]))
        .to.deep.equal([["/Lib/tsconfig.json", undefined], ["/mid/tsconfig.json", ["/lib/tsconfig.json"]]]);
      expect(appFile.getVariableDeclarationOrThrow("z").getType().getText()).to.equal("number");
    });

    it("should update lazy references when adding referenced declarations or moving files in a project with references", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/nodeLib/tsconfig.json",
        JSON.stringify({ compilerOptions: { composite: true, declaration: true, rootDir: "src", outDir: "dist" } }),
      );
      fileSystem.writeFileSync("/nodeLib/src/helper.ts", "export const helper = 1;\n");
      fileSystem.writeFileSync("/nodeLib/src/index.ts", "export const greeting = 'hi';\n");
      fileSystem.writeFileSync("/nodeLib/dist/index.d.ts", "export declare const greeting: string;\n");
      fileSystem.writeFileSync(
        "/nodeApp/tsconfig.json",
        JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../nodeLib" }] }),
      );
      fileSystem.writeFileSync("/nodeApp/index.ts", `import { helper } from "../nodeLib/src/helper";\nexport const value = helper;\n`);
      fileSystem.writeFileSync("/nodeApp/sub/moved.ts", `import { greeting } from "../nodeLib/src";\nexport const msg = greeting;\n`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });
      const appFile = project.getSourceFileOrThrow("/nodeApp/index.ts");
      const movedFile = project.getSourceFileOrThrow("/nodeApp/sub/moved.ts");
      const libIndexDts = project.addSourceFileAtPath("/nodeLib/dist/index.d.ts");

      // populate lazy reference containers while both imports are unresolved
      expect(appFile.getReferencedSourceFiles()).to.deep.equal([]);
      expect(movedFile.getReferencedSourceFiles()).to.deep.equal([]);
      expect(libIndexDts.getReferencingSourceFiles()).to.deep.equal([]);

      // adding the built declaration file under outDir resolves the previously unresolved import
      const helperDts = project.createSourceFile("/nodeLib/dist/helper.d.ts", "export declare const helper: number;\n");
      expect(helperDts.getReferencingSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/nodeApp/index.ts"]);

      // moving a file so its previously unresolved import resolves via the project reference updates references
      movedFile.move("/nodeApp/moved.ts");
      expect(libIndexDts.getReferencingSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/nodeApp/moved.ts"]);
    });
  });

  describe(nameof<Project>("dispose"), () => {
    it("should dispose the underlying language service once and be idempotent", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("file.ts", "export const x = 1;");
      project.getPreEmitDiagnostics();

      const compilerLanguageService = project.getLanguageService().compilerObject;
      const originalDispose = compilerLanguageService.dispose.bind(compilerLanguageService);
      let disposeCount = 0;
      compilerLanguageService.dispose = () => {
        disposeCount++;
        return originalDispose();
      };

      project.dispose();
      expect(disposeCount).to.equal(1);

      project.dispose();
      expect(disposeCount).to.equal(1);
    });

    it("should clear the created compiler program and forget cached source files and nodes", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export class Foo { bar() {} }");
      const classDecl = sourceFile.getClassOrThrow("Foo");
      const methodDecl = classDecl.getMethodOrThrow("bar");
      const program = project.getProgram();

      project.getPreEmitDiagnostics();
      expect(program._isCompilerProgramCreated()).to.be.true;
      expect(sourceFile.wasForgotten()).to.be.false;
      expect(classDecl.wasForgotten()).to.be.false;
      expect(methodDecl.wasForgotten()).to.be.false;

      project.dispose();

      expect(program._isCompilerProgramCreated()).to.be.false;
      expect(sourceFile.wasForgotten()).to.be.true;
      expect(classDecl.wasForgotten()).to.be.true;
      expect(methodDecl.wasForgotten()).to.be.true;
      expect(project.getSourceFiles()).to.deep.equal([]);
      expect(project.getDirectories()).to.deep.equal([]);
    });

    it("should throw when accessing underlying compiler objects or disposed nodes after disposal", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export const x = 1;");
      const varStmt = sourceFile.getVariableStatements()[0];
      project.getPreEmitDiagnostics();
      project.dispose();

      expect(() => project.getPreEmitDiagnostics()).to.throw(errors.InvalidOperationError);
      expect(() => project.getProgram().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => project.getTypeChecker().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => project.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => sourceFile.getFullText()).to.throw(errors.InvalidOperationError);
      expect(() => varStmt.getText()).to.throw(errors.InvalidOperationError);
      expect(() => project.compilerOptions.set({ strict: true })).to.not.throw();
    });

    it("should allow disposing project and language service in either order", () => {
      const project1 = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const ls1 = project1.getLanguageService();
      expect(() => project1.dispose()).to.not.throw();
      expect(() => ls1.dispose()).to.not.throw();

      const project2 = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const ls2 = project2.getLanguageService();
      expect(() => ls2.dispose()).to.not.throw();
      expect(() => project2.dispose()).to.not.throw();
    });

    it("should retain files saved to a caller-supplied file system", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      project.createSourceFile("/saved.ts", "export const saved = true;");
      project.saveSync();

      project.dispose();

      expect(fileSystem.fileExistsSync("/saved.ts")).to.be.true;
      expect(fileSystem.readFileSync("/saved.ts")).to.equal("export const saved = true;");
    });

    it("should not throw when disposed inside forgetNodesCreatedInBlock", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "export const x = 1;");

      expect(() => {
        project.forgetNodesCreatedInBlock(() => {
          sourceFile.getVariableStatements();
          project.dispose();
        });
      }).to.not.throw();
    });

    it("should allow creating and using fresh projects after disposing prior ones", () => {
      for (let i = 0; i < 5; i++) {
        const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        const sf = project.createSourceFile(`file${i}.ts`, `export const v${i}: number = ${i};`);
        expect(project.getProgram().getSemanticDiagnostics(sf)).to.have.lengthOf(0);
        project.dispose();
      }

      const fresh = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const finalSf = fresh.createSourceFile("final.ts", "export const done: number = 1;");
      expect(fresh.getProgram().getSemanticDiagnostics(finalSf)).to.have.lengthOf(0);
      fresh.dispose();
    });

    it("should dispose via Symbol.dispose and using declarations", () => {
      const directProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      directProject.createSourceFile("a.ts", "export const a = 1;");
      directProject[Symbol.dispose]();
      expect(() => directProject.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);

      let capturedProject!: Project;
      {
        using scopedProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        capturedProject = scopedProject;
        const sf = scopedProject.createSourceFile("b.ts", "export const b: number = 2;");
        expect(scopedProject.getProgram().getSemanticDiagnostics(sf)).to.have.lengthOf(0);
      }

      expect(() => capturedProject.getLanguageService().compilerObject).to.throw(errors.InvalidOperationError);
      expect(() => capturedProject.getProgram().compilerObject).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("resolveModuleSpecifier"), () => {
    it("should resolve relative specifiers using an explicit containingFile as a SourceFile, file path, or directory path", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Node10 },
      });
      const indexFile = project.createSourceFile("/src/index.ts", "export const a = 1;");
      const bazFile = project.createSourceFile("/src/bar/baz.ts", "export class Baz {}");
      const utilFile = project.createSourceFile("/util/helper.ts", "export const h = 1;");

      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: indexFile })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/index.ts" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/nonexistent.ts" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("./bar/baz", { containingFile: "/src/" })).to.equal(bazFile);
      expect(project.resolveModuleSpecifier("../util/helper", { containingFile: indexFile })).to.equal(utilFile);
      expect(project.resolveModuleSpecifier("./src/bar/baz", { containingFile: "." })).to.equal(bazFile);
    });

    it("should default containingFile to the tsconfig directory or current directory when omitted", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/other";
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            moduleResolution: "node",
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/app/src/bar/baz.ts", "export class Baz {}");
      fileSystem.writeFileSync("/app/node_modules/@types/express/index.d.ts", "export interface Application { use(): void; }");

      const tsConfigProject = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });
      expect(tsConfigProject.resolveModuleSpecifier("./src/bar/baz")?.getFilePath()).to.equal("/app/src/bar/baz.ts");
      const expressFile = tsConfigProject.resolveModuleSpecifier("express");
      expect(expressFile?.getFilePath()).to.equal("/app/node_modules/@types/express/index.d.ts");
      expect(tsConfigProject.getSourceFiles().map(f => f.getFilePath())).to.deep.equal(["/app/src/bar/baz.ts"]);

      const cwdProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const rootBaz = cwdProject.createSourceFile("/bar/baz.ts", "export const baz = 1;");
      expect(cwdProject.resolveModuleSpecifier("./bar/baz")).to.equal(rootBaz);
    });

    it("should resolve node_modules packages and @types without adding them to project source files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/my-pkg/package.json",
        JSON.stringify({ name: "my-pkg", types: "dist/index.d.ts" }),
      );
      fileSystem.writeFileSync("/node_modules/my-pkg/dist/index.d.ts", "export type PkgValue = string;");
      fileSystem.writeFileSync("/node_modules/@types/express/index.d.ts", "export interface Application {}");

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Node10 },
      });
      const main = project.createSourceFile("/src/index.ts", "export const x = 1;");

      const myPkgFile = project.resolveModuleSpecifier("my-pkg", { containingFile: main });
      expect(myPkgFile?.getFilePath()).to.equal("/node_modules/my-pkg/dist/index.d.ts");
      expect(myPkgFile?.getTypeAliasOrThrow("PkgValue").getText()).to.equal("export type PkgValue = string;");

      const expressFile = project.resolveModuleSpecifier("express", { containingFile: main });
      expect(expressFile?.getFilePath()).to.equal("/node_modules/@types/express/index.d.ts");
      expect(expressFile?.getInterfaceOrThrow("Application").getText()).to.equal("export interface Application {}");

      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should resolve tsconfig paths and reflect compilerOptions updates", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            baseUrl: ".",
            paths: {
              "@components/*": ["./src/components/*"],
            },
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/components/Foo.ts", "export class Foo {}");
      fileSystem.writeFileSync("/repo/src/utils/bar.ts", "export const bar = 1;");

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/tsconfig.json", skipLoadingLibFiles: true });
      const fooFile = project.resolveModuleSpecifier("@components/Foo");
      expect(fooFile?.getFilePath()).to.equal("/repo/src/components/Foo.ts");
      expect(project.resolveModuleSpecifier("@utils/bar")).to.be.undefined;

      project.compilerOptions.set({
        paths: {
          "@components/*": ["./src/components/*"],
          "@utils/*": ["./src/utils/*"],
        },
      });
      expect(project.resolveModuleSpecifier("@utils/bar")?.getFilePath()).to.equal("/repo/src/utils/bar.ts");
    });

    it("should resolve NodeNext .js specifiers and conditional exports using implied format and explicit resolutionMode", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/app/package.json", JSON.stringify({ name: "app", type: "module" }));
      fileSystem.writeFileSync(
        "/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            module: "nodenext",
            moduleResolution: "nodenext",
          },
          include: ["src/**/*"],
        }),
      );
      fileSystem.writeFileSync("/app/src/foo.ts", "export const foo = 1;");
      fileSystem.writeFileSync("/app/src/index.ts", "export const main = 1;");
      fileSystem.writeFileSync("/app/src/cjs.cts", "export const cjs = 1;");
      fileSystem.writeFileSync(
        "/app/node_modules/dual-pkg/package.json",
        JSON.stringify({
          name: "dual-pkg",
          exports: {
            ".": {
              import: { types: "./esm.d.mts", default: "./esm.mjs" },
              require: { types: "./cjs.d.cts", default: "./cjs.cjs" },
            },
          },
        }),
      );
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/esm.d.mts", `export type Mode = "esm";`);
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/cjs.d.cts", `export type Mode = "cjs";`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/app/tsconfig.json", skipLoadingLibFiles: true });
      const indexFile = project.getSourceFileOrThrow("/app/src/index.ts");
      const cjsFile = project.getSourceFileOrThrow("/app/src/cjs.cts");

      expect(project.resolveModuleSpecifier("./foo.js", { containingFile: indexFile })?.getFilePath()).to.equal("/app/src/foo.ts");
      expect(project.resolveModuleSpecifier("dual-pkg")?.getFilePath()).to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: indexFile })?.getFilePath()).to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: cjsFile })?.getFilePath()).to.equal("/app/node_modules/dual-pkg/cjs.d.cts");

      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: indexFile, resolutionMode: ModuleKind.CommonJS })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/cjs.d.cts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: cjsFile, resolutionMode: ModuleKind.ESNext })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/esm.d.mts");
    });

    it("should use a custom resolutionHost when provided", () => {
      let receivedContainingSourceFile: ts.SourceFile | undefined;
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        resolutionHost: (moduleResolutionHost, getCompilerOptions) => {
          const denoHost = ResolutionHosts.deno(moduleResolutionHost, getCompilerOptions);
          return {
            resolveModuleNames: (moduleNames, containingFile, reusedNames, redirectedReference, options, containingSourceFile) => {
              receivedContainingSourceFile = containingSourceFile;
              return denoHost.resolveModuleNames!(moduleNames, containingFile, reusedNames, redirectedReference, options, containingSourceFile);
            },
          };
        },
      });
      const target = project.createSourceFile("/Test.ts", "export class Test {}");
      const main = project.createSourceFile("/main.ts", "export const x = 1;");

      const resolved = project.resolveModuleSpecifier("./Test.ts", { containingFile: main });
      expect(resolved).to.equal(target);
      expect(receivedContainingSourceFile).to.equal(main.compilerNode);
    });

    it("should fall back to standard module resolution when a custom resolutionHost omits resolveModuleNames", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        resolutionHost: () => ({
          resolveTypeReferenceDirectives: () => [],
        }),
      });
      const target = project.createSourceFile("/bar.ts", "export const bar = 1;");
      const main = project.createSourceFile("/main.ts", "");

      expect(project.resolveModuleSpecifier("./bar", { containingFile: main })).to.equal(target);
    });

    it("should preserve Type referential identity without resetting the compiler program", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/example-module/package.json",
        JSON.stringify({ name: "example-module", types: "dist/index.d.ts" }),
      );
      fileSystem.writeFileSync(
        "/node_modules/example-module/dist/index.d.ts",
        "export interface ExamplePayload { id: number; }\nexport type ExampleType = ExamplePayload;\n",
      );
      fileSystem.writeFileSync("/node_modules/other-module/package.json", JSON.stringify({ name: "other-module", types: "index.d.ts" }));
      fileSystem.writeFileSync("/node_modules/other-module/index.d.ts", "export interface Other { ok: boolean; }\n");

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: { moduleResolution: ModuleResolutionKind.Node10 },
      });
      const main = project.createSourceFile(
        "/src/index.ts",
        `import type { ExampleType } from "example-module";\nexport const value: ExampleType = { id: 1 };\n`,
      );

      const programBefore = project.getProgram().compilerObject;
      const valueType = main.getVariableDeclarationOrThrow("value").getType();

      const exampleFile1 = project.resolveModuleSpecifier("example-module", { containingFile: main })!;
      const exampleType1 = exampleFile1.getExportedDeclarations().get("ExampleType")![0].getType();

      // resolve an unrelated dependency that is not imported by the project
      const otherFile = project.resolveModuleSpecifier("other-module", { containingFile: main })!;
      expect(otherFile.getFilePath()).to.equal("/node_modules/other-module/index.d.ts");

      const exampleFile2 = project.resolveModuleSpecifier("example-module", { containingFile: main })!;
      const exampleType2 = exampleFile2.getExportedDeclarations().get("ExampleType")![0].getType();

      expect(project.getProgram().compilerObject).to.equal(programBefore);
      expect(exampleFile1).to.equal(exampleFile2);
      expect(exampleType1).to.equal(valueType);
      expect(exampleType2).to.equal(valueType);
      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should return undefined when a module specifier cannot be resolved or only exists as an ambient module", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/src/main.ts", "");
      project.createSourceFile("/src/ambient.d.ts", `declare module "ambient-only" { export const x: number; }`);
      const temp = project.createSourceFile("/src/temp.ts", "export const t = 1;");
      temp.delete();

      expect(project.resolveModuleSpecifier("./does-not-exist", { containingFile: main })).to.be.undefined;
      expect(project.resolveModuleSpecifier("nonexistent-pkg")).to.be.undefined;
      expect(project.resolveModuleSpecifier("ambient-only", { containingFile: main })).to.be.undefined;
      expect(project.resolveModuleSpecifier("./temp", { containingFile: main })).to.be.undefined;
    });

    it("should throw when called on a disposed project", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/a.ts", "export const a = 1;");
      project.dispose();

      expect(() => project.resolveModuleSpecifier("./a")).to.throw(errors.InvalidOperationError);
    });

    it("should treat non-existent directory-denoting containingFile paths as directories", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.getCurrentDirectory = () => "/parent/nonexistent";
      const project = new Project({ fileSystem, skipLoadingLibFiles: true });
      const sibling = project.createSourceFile("/parent/sibling.ts", "export const sibling = 1;");

      for (const containingFile of ["", ".", "/parent/nonexistent/.", "/parent/nonexistent/sub/..", "/parent/nonexistent\\.", "/parent/nonexistent\\sub\\.."]) {
        expect(project.resolveModuleSpecifier("../sibling", { containingFile }), `../sibling from '${containingFile}'`).to.equal(sibling);
        expect(project.resolveModuleSpecifier("./sibling", { containingFile }), `./sibling from '${containingFile}'`).to.be.undefined;
      }

      fileSystem.getCurrentDirectory = () => "/parent/nonexistent/deep";
      expect(project.resolveModuleSpecifier("../sibling", { containingFile: ".." })).to.equal(sibling);
      expect(project.resolveModuleSpecifier("./sibling", { containingFile: ".." })).to.be.undefined;
    });

    it("should return undefined without reading a directory when a custom resolutionHost returns invalid results", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.mkdirSync("/existing-dir");
      const readPaths: string[] = [];
      const originalReadFileSync = fileSystem.readFileSync.bind(fileSystem);
      fileSystem.readFileSync = (filePath, encoding) => {
        readPaths.push(filePath);
        return originalReadFileSync(filePath, encoding);
      };

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        resolutionHost: () => ({
          resolveModuleNames: moduleNames => {
            switch (moduleNames[0]) {
              case "missing":
                return [{ resolvedFileName: "/does-not-exist.ts" }];
              case "empty":
                return [{ resolvedFileName: "" }];
              case "dir":
                return [{ resolvedFileName: "/existing-dir" }];
              case "undef-array":
                return undefined as unknown as (ts.ResolvedModule | undefined)[];
              default:
                return [undefined];
            }
          },
        }),
      });

      expect(project.resolveModuleSpecifier("missing")).to.be.undefined;
      expect(project.resolveModuleSpecifier("empty")).to.be.undefined;
      expect(project.resolveModuleSpecifier("dir")).to.be.undefined;
      expect(project.resolveModuleSpecifier("undef-array")).to.be.undefined;
      expect(readPaths).to.not.include("/existing-dir");
    });

    it("should resolve tsconfig paths without baseUrl and paths inherited via extends", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "@shared/*": ["./shared/*"],
            },
          },
        }),
      );
      fileSystem.writeFileSync(
        "/repo/app/tsconfig.json",
        JSON.stringify({
          extends: "../tsconfig.base.json",
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/shared/util.ts", "export const util = 1;");
      fileSystem.writeFileSync("/repo/app/src/index.ts", "export const x = 1;");

      const extendedProject = new Project({ fileSystem, tsConfigFilePath: "/repo/app/tsconfig.json", skipLoadingLibFiles: true });
      const extendedIndex = extendedProject.getSourceFileOrThrow("/repo/app/src/index.ts");
      expect(extendedProject.resolveModuleSpecifier("@shared/util", { containingFile: extendedIndex })?.getFilePath())
        .to.equal("/repo/shared/util.ts");

      fileSystem.writeFileSync(
        "/repo/standalone/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "@local/*": ["./src/local/*"],
            },
          },
          include: ["src/**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/standalone/src/local/item.ts", "export const item = 1;");

      const noBaseUrlProject = new Project({ fileSystem, tsConfigFilePath: "/repo/standalone/tsconfig.json", skipLoadingLibFiles: true });
      expect(noBaseUrlProject.resolveModuleSpecifier("@local/item")?.getFilePath())
        .to.equal("/repo/standalone/src/local/item.ts");
    });

    it("should resolve json modules when resolveJsonModule is enabled", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/src/data.json", `{"hello": "world"}`);
      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          moduleResolution: ModuleResolutionKind.Node10,
          resolveJsonModule: true,
        },
      });
      const main = project.createSourceFile("/src/main.ts", "");

      const jsonFile = project.resolveModuleSpecifier("./data.json", { containingFile: main });
      expect(jsonFile?.getFilePath()).to.equal("/src/data.json");
      expect(jsonFile?.getScriptKind()).to.equal(ScriptKind.JSON);
      expect(project.getSourceFiles()).to.deep.equal([main]);
    });

    it("should infer NodeNext resolution mode from non-existent .mts and .cts containingFile paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/app/node_modules/dual-pkg/package.json",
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
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/esm.d.mts", `export const mode = "esm";`);
      fileSystem.writeFileSync("/app/node_modules/dual-pkg/cjs.d.cts", `export const mode = "cjs";`);

      const project = new Project({
        fileSystem,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });

      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: "/app/virtual.mts" })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/esm.d.mts");
      expect(project.resolveModuleSpecifier("dual-pkg", { containingFile: "/app/virtual.cts" })?.getFilePath())
        .to.equal("/app/node_modules/dual-pkg/cjs.d.cts");
    });

    it("should throw when containingFile is a forgotten SourceFile", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.ts", "");
      project.createSourceFile("/foo.ts", "export const foo = 1;");
      main.forget();

      expect(() => project.resolveModuleSpecifier("./foo", { containingFile: main })).to.throw(errors.InvalidOperationError);
      expect(() => project.resolveModuleSpecifierOrThrow("./foo", { containingFile: main })).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("resolveModuleSpecifierOrThrow"), () => {
    it("should return the resolved source file when found", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const foo = project.createSourceFile("/foo.ts", "export const foo = 1;");
      const main = project.createSourceFile("/main.ts", "");

      expect(project.resolveModuleSpecifierOrThrow("./foo")).to.equal(foo);
      expect(project.resolveModuleSpecifierOrThrow("./foo", { containingFile: main })).to.equal(foo);
    });

    it("should throw with default and custom messages when resolution fails", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/src/main.ts", "");

      expect(() => project.resolveModuleSpecifierOrThrow("./missing"))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: main }))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing' from '/src/main.ts'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: "/src/other.ts" }))
        .to.throw(errors.InvalidOperationError, "Could not resolve module specifier './missing' from '/src/other.ts'.");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", "Custom error message"))
        .to.throw(errors.InvalidOperationError, "Custom error message");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", { containingFile: main }, "Custom with options"))
        .to.throw(errors.InvalidOperationError, "Custom with options");
      expect(() => project.resolveModuleSpecifierOrThrow("./missing", undefined, () => "Custom with undefined options"))
        .to.throw(errors.InvalidOperationError, "Custom with undefined options");
    });
  });

  describe(nameof<Project>("getNodeFromCompilerNode"), () => {
    it("should wrap valid compiler nodes across project files, node_modules, and lib files", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.getFileSystem().writeFileSync("/node_modules/my-pkg/index.d.ts", "export interface MyPkg { value: string; }");
      const fileA = project.createSourceFile("/a.ts", "export function helper() { return 42; }");
      const fileB = project.createSourceFile(
        "/b.ts",
        "import { helper } from './a';\nimport { MyPkg } from 'my-pkg';\nexport const val = helper();\nconst pkg: MyPkg = { value: 'a' };\nconst arr: Array<string> = [];\n",
      );

      const checker = project.getTypeChecker().compilerObject;
      const program = project.getProgram().compilerObject;

      const tsSourceFileA = program.getSourceFile("/a.ts")!;
      const tsHelperFunc = tsSourceFileA.statements[0] as ts.FunctionDeclaration;
      const tsValDecl = (fileB.compilerNode.statements[2] as ts.VariableStatement).declarationList.declarations[0];
      const tsSyntaxList = fileB.compilerNode.getChildren(fileB.compilerNode)[0] as ts.SyntaxList;
      const tsPkgDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("pkg").compilerNode).symbol!.declarations![0];
      const tsLibDecl = checker.getTypeAtLocation(fileB.getVariableDeclarationOrThrow("arr").compilerNode).symbol!.declarations![0];

      const wrappedSourceFileA = project.getNodeFromCompilerNode(tsSourceFileA);
      const wrappedHelper = project.getNodeFromCompilerNode(tsHelperFunc);
      const wrappedValDecl = project.getNodeFromCompilerNode(tsValDecl);
      const wrappedSyntaxList = project.getNodeFromCompilerNode(tsSyntaxList);
      const wrappedPkgDecl = project.getNodeFromCompilerNode(tsPkgDecl);
      const wrappedLibDecl = project.getNodeFromCompilerNode(tsLibDecl);

      assert<IsExact<typeof wrappedSourceFileA, SourceFile>>(true);
      assert<IsExact<typeof wrappedHelper, FunctionDeclaration>>(true);
      assert<IsExact<typeof wrappedValDecl, VariableDeclaration>>(true);
      assert<IsExact<typeof wrappedSyntaxList, SyntaxList>>(true);

      expect(wrappedSourceFileA).to.equal(fileA);
      expect(wrappedHelper).to.equal(fileA.getFunctionOrThrow("helper"));
      expect(wrappedValDecl.getType().getText()).to.equal("number");
      expect(wrappedValDecl.getSourceFile()).to.equal(fileB);
      expect(wrappedSyntaxList.getKind()).to.equal(SyntaxKind.SyntaxList);
      expect(wrappedPkgDecl.getSourceFile().getFilePath()).to.equal("/node_modules/my-pkg/index.d.ts");
      expect(wrappedPkgDecl.getSourceFile().isFromExternalLibrary()).to.be.true;
      expect(wrappedLibDecl.getSourceFile().isFromDefaultLibrary()).to.be.true;
      expect(project.getSourceFiles()).to.deep.equal([fileA, fileB]);
    });

    it("should respect forgetNodesCreatedInBlock", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "class A {}\nclass B {}");
      const tsClassA = sourceFile.compilerNode.statements[0] as ts.ClassDeclaration;
      const tsClassB = sourceFile.compilerNode.statements[1] as ts.ClassDeclaration;

      let forgottenClass!: ClassDeclaration;
      const rememberedClass = project.forgetNodesCreatedInBlock(() => {
        forgottenClass = project.getNodeFromCompilerNode(tsClassA);
        return project.getNodeFromCompilerNode(tsClassB);
      });

      expect(forgottenClass.wasForgotten()).to.be.true;
      expect(rememberedClass.wasForgotten()).to.be.false;
      expect(rememberedClass.getName()).to.equal("B");
    });

    it("should throw for stale, external-project, synthesized, removed, invalid, or disposed cases", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const otherProject = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/index.ts", "class Foo {}");
      const otherSf = otherProject.createSourceFile("/index.ts", "class Foo {}");

      const oldClass = sourceFile.getClassOrThrow("Foo").compilerNode;
      sourceFile.addClass({ name: "Bar" });

      expect(() => project.getNodeFromCompilerNode(oldClass)).to.throw(errors.InvalidOperationError);

      const barBeforeOverwrite = sourceFile.getClassOrThrow("Bar").compilerNode;
      project.createSourceFile("/index.ts", "class Baz {}", { overwrite: true });
      expect(() => project.getNodeFromCompilerNode(barBeforeOverwrite)).to.throw(errors.InvalidOperationError);

      expect(() => project.getNodeFromCompilerNode(otherSf.getClassOrThrow("Foo").compilerNode)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(ts.factory.createIdentifier("x"))).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(null as any)).to.throw(errors.InvalidOperationError);
      expect(() => project.getNodeFromCompilerNode(undefined as any)).to.throw(errors.InvalidOperationError);

      const removedSf = project.createSourceFile("/removed.ts", "const x = 1;");
      const removedNode = removedSf.getVariableStatementOrThrow("x").compilerNode;
      project.removeSourceFile(removedSf);
      expect(() => project.getNodeFromCompilerNode(removedNode)).to.throw(errors.InvalidOperationError);

      const currentClass = sourceFile.getClassOrThrow("Baz").compilerNode;
      project.dispose();
      expect(() => project.getNodeFromCompilerNode(currentClass)).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Project>("onNodesForgotten"), () => {
    it("should subscribe, return this, and stop notifying after unsubscribing", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
      const classA = sourceFile.getClassOrThrow("A");
      const classB = sourceFile.getClassOrThrow("B");
      const events: Node[][] = [];
      const subscription = (nodes: Node[]) => events.push(nodes);

      expect(project.onNodesForgotten(subscription)).to.equal(project);
      classA.forget();
      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classA);

      expect(project.onNodesForgotten(subscription, false)).to.equal(project);
      classB.forget();
      expect(events.length).to.equal(1);
    });

    it("should fire once with all forgotten nodes on node.forget()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A { prop: string; method() {} }");
      const classA = sourceFile.getClassOrThrow("A");
      const prop = classA.getPropertyOrThrow("prop");
      const method = classA.getMethodOrThrow("method");
      const events: Node[][] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push(nodes);
      });

      classA.forget();
      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classA);
      expect(events[0]).to.include(prop);
      expect(events[0]).to.include(method);
      expect(new Set(events[0]).size).to.equal(events[0].length);

      // forgetting an already-forgotten node should not fire again
      classA.forget();
      expect(events.length).to.equal(1);
    });

    it("should fire once with all forgotten descendants on node.forgetDescendants() and not fire when empty", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A { prop: string; }");
      const classA = sourceFile.getClassOrThrow("A");
      const prop = classA.getPropertyOrThrow("prop");
      const eofToken = sourceFile.getFirstChildByKindOrThrow(SyntaxKind.EndOfFileToken);
      const events: Node[][] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push(nodes);
      });

      sourceFile.forgetDescendants();
      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classA);
      expect(events[0]).to.include(prop);
      expect(events[0]).to.include(eofToken);
      expect(events[0]).to.not.include(sourceFile);
      expect(sourceFile.wasForgotten()).to.be.false;

      // calling forgetDescendants again when nothing is cached should not fire
      sourceFile.forgetDescendants();
      expect(events.length).to.equal(1);
    });

    it("should fire once after tree replacement on node.remove()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A { prop: string; }\nclass B {}");
      const classA = sourceFile.getClassOrThrow("A");
      const prop = classA.getPropertyOrThrow("prop");
      const classB = sourceFile.getClassOrThrow("B");
      const events: { nodes: Node[]; fileText: string; classBText: string; classCount: number }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          fileText: sourceFile.getFullText(),
          classBText: classB.getText(),
          classCount: sourceFile.getClasses().length,
        });
      });

      classA.remove();
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(prop);
      expect(events[0].nodes).to.not.include(classB);
      expect(events[0].fileText).to.equal("class B {}");
      expect(events[0].classBText).to.equal("class B {}");
      expect(events[0].classCount).to.equal(1);
    });

    it("should fire once after tree replacement on node.replaceWithText()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A { prop: string; }\nclass B {}");
      const classA = sourceFile.getClassOrThrow("A");
      const prop = classA.getPropertyOrThrow("prop");
      const classB = sourceFile.getClassOrThrow("B");
      const events: { nodes: Node[]; fileText: string; classBText: string; hasInterface: boolean }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          fileText: sourceFile.getFullText(),
          classBText: classB.getText(),
          hasInterface: sourceFile.getInterface("A") != null,
        });
      });

      classA.replaceWithText("interface A {}");
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(prop);
      expect(events[0].nodes).to.not.include(classB);
      expect(events[0].fileText).to.equal("interface A {}\nclass B {}");
      expect(events[0].classBText).to.equal("class B {}");
      expect(events[0].hasInterface).to.be.true;
    });

    it("should fire once after tree replacement on sourceFile.replaceWithText() and applyTextChanges()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A { prop: string; }");
      const classA = sourceFile.getClassOrThrow("A");
      const prop = classA.getPropertyOrThrow("prop");
      const events: { nodes: Node[]; fileText: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({ nodes, fileText: sourceFile.getFullText() });
      });

      sourceFile.replaceWithText("const x = 1;");
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(prop);
      expect(events[0].fileText).to.equal("const x = 1;");

      const varStmt = sourceFile.getVariableStatements()[0];
      sourceFile.applyTextChanges([{ span: { start: 0, length: sourceFile.getFullWidth() }, newText: "const y = 2;" }]);
      expect(events.length).to.equal(2);
      expect(events[1].nodes).to.include(varStmt);
      expect(events[1].fileText).to.equal("const y = 2;");
    });

    it("should fire once after tree replacement on node.rename()", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        manipulationSettings: {
          usePrefixAndSuffixTextForRename: true,
        },
      });
      const sourceFile = project.createSourceFile("file.ts", "const a = 1; const obj = { a };");
      const varDecl = sourceFile.getVariableDeclarationOrThrow("a");
      const shorthandProp = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ShorthandPropertyAssignment);
      const events: { nodes: Node[]; fileText: string; varName: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          fileText: sourceFile.getFullText(),
          varName: varDecl.getName(),
        });
      });

      varDecl.rename("b");
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(shorthandProp);
      expect(events[0].nodes).to.not.include(varDecl);
      expect(events[0].fileText).to.equal("const b = 1; const obj = { a: b };");
      expect(events[0].varName).to.equal("b");

      // a subsequent rename that forgets no nodes should not fire
      varDecl.rename("c");
      expect(events.length).to.equal(1);
      expect(sourceFile.getFullText()).to.equal("const c = 1; const obj = { a: c };");
    });

    it("should fire once after tree replacement on node.transform()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "const a = 1;\nconst b = 2;");
      const num1 = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);
      const varB = sourceFile.getVariableDeclarationOrThrow("b");
      const events: { nodes: Node[]; fileText: string; varBText: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          fileText: sourceFile.getFullText(),
          varBText: varB.getText(),
        });
      });

      sourceFile.transform(traversal => {
        const node = traversal.visitChildren();
        if (ts.isNumericLiteral(node) && node.text === "1")
          return traversal.factory.createStringLiteral("one");
        return node;
      });

      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(num1);
      expect(events[0].fileText).to.equal(`const a = "one";\nconst b = 2;`);
      expect(events[0].varBText).to.equal("b = 2");
    });

    it("should fire once after overwriting a source file", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {}");
      const classA = sourceFile.getClassOrThrow("A");
      const events: { nodes: Node[]; fileText: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({ nodes, fileText: sourceFile.getFullText() });
      });

      project.createSourceFile("file.ts", "class B {}", { overwrite: true });
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].fileText).to.equal("class B {}");
    });

    it("should fire once for forgetNodesCreatedInBlock (sync and async)", async () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {} class B {} class C {}");
      const events: Node[][] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push(nodes);
      });

      let classA!: ClassDeclaration;
      let classB!: ClassDeclaration;
      project.forgetNodesCreatedInBlock(remember => {
        classA = sourceFile.getClassOrThrow("A");
        classB = sourceFile.getClassOrThrow("B");
        remember(classB);
      });

      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classA);
      expect(events[0]).to.not.include(classB);

      // empty forget block should not fire
      project.forgetNodesCreatedInBlock(() => {});
      expect(events.length).to.equal(1);

      let classC!: ClassDeclaration;
      await project.forgetNodesCreatedInBlock(async () => {
        await Promise.resolve();
        classC = sourceFile.getClassOrThrow("C");
      });

      expect(events.length).to.equal(2);
      expect(events[1]).to.include(classC);

      // sync throw still forgets created nodes and fires once
      let classA2!: ClassDeclaration;
      expect(() =>
        project.forgetNodesCreatedInBlock(() => {
          classA2 = sourceFile.getClassOrThrow("A");
          throw new Error("sync boom");
        })
      ).to.throw("sync boom");
      expect(events.length).to.equal(3);
      expect(events[2]).to.include(classA2);

      // async rejection still forgets created nodes and fires once
      let classC2!: ClassDeclaration;
      let caughtErr: unknown;
      try {
        await project.forgetNodesCreatedInBlock(async () => {
          await Promise.resolve();
          classC2 = sourceFile.getClassOrThrow("C");
          throw new Error("async boom");
        });
      } catch (err) {
        caughtErr = err;
      }
      expect((caughtErr as Error).message).to.equal("async boom");
      expect(events.length).to.equal(4);
      expect(events[3]).to.include(classC2);
    });

    it("should fire once for sourceFile.forget(), project.removeSourceFile(), sourceFile.delete(), and directory.forget()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const file1 = project.createSourceFile("/dir/file1.ts", "class A {}");
      const classA = file1.getClassOrThrow("A");
      const file2 = project.createSourceFile("/dir/file2.ts", "class B {}");
      const classB = file2.getClassOrThrow("B");
      const file3 = project.createSourceFile("/dir/sub/file3.ts", "class C {}");
      const classC = file3.getClassOrThrow("C");
      const file4 = project.createSourceFile("/other/file4.ts", "class D {}");
      const classD = file4.getClassOrThrow("D");
      const events: { nodes: Node[]; remainingFiles: number }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({ nodes, remainingFiles: project.getSourceFiles().length });
      });

      project.removeSourceFile(file1);
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(file1);
      expect(events[0].remainingFiles).to.equal(3);

      file4.delete();
      expect(events.length).to.equal(2);
      expect(events[1].nodes).to.include(classD);
      expect(events[1].nodes).to.include(file4);
      expect(events[1].remainingFiles).to.equal(2);

      project.getDirectoryOrThrow("/dir").forget();
      expect(events.length).to.equal(3);
      expect(events[2].nodes).to.include(classB);
      expect(events[2].nodes).to.include(file2);
      expect(events[2].nodes).to.include(classC);
      expect(events[2].nodes).to.include(file3);
      expect(events[2].remainingFiles).to.equal(0);
    });

    it("should not fire when no nodes are forgotten during a manipulation or read-only query", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const depFile = project.createSourceFile("/dep.ts", "export const x = 1;");
      const sourceFile = project.createSourceFile("/file.ts", `import { x } from "./dep";\nclass A {}`);
      const classA = sourceFile.getClassOrThrow("A");
      const events: Node[][] = [];
      project.onNodesForgotten(nodes => events.push(nodes));

      sourceFile.addClass({ name: "B" });
      classA.getNonWhitespaceStart();
      sourceFile.getDescendantAtStartWithWidth(0, 6);
      expect(sourceFile.getReferencedSourceFiles()).to.deep.equal([depFile]);
      expect(events.length).to.equal(0);
    });

    it("should support multiple subscribers and re-entrant forgetting inside a subscriber", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {} class B {} class C {}");
      const classA = sourceFile.getClassOrThrow("A");
      const classB = sourceFile.getClassOrThrow("B");
      const classC = sourceFile.getClassOrThrow("C");
      const events1: Node[][] = [];
      const events2: Node[][] = [];

      project.onNodesForgotten(nodes => {
        events1.push(nodes);
        if (nodes.includes(classA) && !classB.wasForgotten())
          classB.forget();
        else if (nodes.includes(classB) && !classC.wasForgotten())
          classC.remove();
      });
      project.onNodesForgotten(nodes => {
        events2.push(nodes);
      });

      classA.forget();

      expect(events1.length).to.equal(3);
      expect(events1[0]).to.include(classA);
      expect(events1[1]).to.include(classB);
      expect(events1[2]).to.include(classC);
      expect(events2.length).to.equal(3);
      expect(sourceFile.getFullText()).to.equal("class A {} class B {}");
    });

    it("should reset batch state cleanly on errors and notify subscribers for nodes already forgotten before a throw", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {}\nclass B {}\nclass C {}");
      const classA = sourceFile.getClassOrThrow("A");
      const classB = sourceFile.getClassOrThrow("B");
      const classC = sourceFile.getClassOrThrow("C");
      const events: Node[][] = [];
      let shouldThrowInListener = false;

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push(nodes);
        if (shouldThrowInListener)
          throw new Error("listener failure");
      });

      // a failing manipulation that forgets nothing should not fire and should leave batching clean
      expect(() => classA.addMethod({ name: "m", returnType: "string {" })).to.throw(ManipulationError);
      expect(events.length).to.equal(0);

      // subsequent forgetting should still work normally
      classB.forget();
      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classB);

      // a throw after nodes were already forgotten should still notify subscribers
      const onModifiedThrow = () => {
        throw new Error("onModified failure");
      };
      sourceFile.onModified(onModifiedThrow);
      expect(() => classA.remove()).to.throw(ManipulationError, "onModified failure");
      sourceFile.onModified(onModifiedThrow, false);
      expect(classA.wasForgotten()).to.be.true;
      expect(events.length).to.equal(2);
      expect(events[1]).to.include(classA);

      // a listener error after a successful manipulation should propagate directly, not as ManipulationError
      shouldThrowInListener = true;
      let listenerError: unknown;
      try {
        classC.remove();
      } catch (err) {
        listenerError = err;
      }
      shouldThrowInListener = false;
      expect(listenerError).to.be.instanceOf(Error);
      expect(listenerError).to.not.be.instanceOf(ManipulationError);
      expect((listenerError as Error).message).to.equal("listener failure");
      expect(sourceFile.getClass("C")).to.be.undefined;

      // batching remains clean after a listener throws
      const nextClass = sourceFile.addClass({ name: "D" });
      nextClass.forget();
      expect(events.length).to.equal(4);
      expect(events[3]).to.include(nextClass);
    });

    it("should allow legitimate forgets during forgetNodesCreatedInBlockInternal while suppressing ephemeral internal nodes", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const fileA = project.createSourceFile("a.ts", "class A {}");
      const fileB = project.createSourceFile("b.ts", "class B { prop: string; }");
      const classA = fileA.getClassOrThrow("A");
      const events: Node[][] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push(nodes);
      });

      let ephemeralB!: ClassDeclaration;
      fileA._context.compilerFactory.forgetNodesCreatedInBlockInternal(() => {
        classA.forget();
        ephemeralB = fileB.getClassOrThrow("B");
      });

      expect(classA.wasForgotten()).to.be.true;
      expect(ephemeralB.wasForgotten()).to.be.true;
      expect(events.length).to.equal(1);
      expect(events[0]).to.include(classA);
      expect(events[0]).to.not.include(ephemeralB);
    });

    it("should fire once for directory.delete() and sourceFile.move() with references and overwrite", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const file1 = project.createSourceFile("/dir/file1.ts", "class A {}");
      const classA = file1.getClassOrThrow("A");
      const file2 = project.createSourceFile("/dir/file2.ts", "class B {}");
      const classB = file2.getClassOrThrow("B");
      const file3 = project.createSourceFile("/move/source.ts", "export class C {}");
      const file4 = project.createSourceFile("/move/dest/target.ts", "export class D {}");
      const classD = file4.getClassOrThrow("D");
      const consumer = project.createSourceFile("/consumer.ts", `import { C } from "./move/source";`);
      const events: { nodes: Node[]; sourcePath?: string; consumerText: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          sourcePath: file3.wasForgotten() ? undefined : file3.getFilePath(),
          consumerText: consumer.getFullText(),
        });
      });

      project.getDirectoryOrThrow("/dir").delete();
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(file1);
      expect(events[0].nodes).to.include(classB);
      expect(events[0].nodes).to.include(file2);

      file3.move("/move/dest/target.ts", { overwrite: true });
      expect(events.length).to.equal(2);
      expect(events[1].nodes).to.include(classD);
      expect(events[1].nodes).to.include(file4);
      expect(events[1].sourcePath).to.equal("/move/dest/target.ts");
      expect(events[1].consumerText).to.equal(`import { C } from "./move/dest/target";`);
    });

    it("should fire once after references are updated on sourceFile.copy() and directory.copy() with overwrite", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/dep.ts", "export const dep = 1;");
      const srcDir = project.createDirectory("/src");
      const srcA = srcDir.createSourceFile("a.ts", `import { dep } from "../dep";\nexport const a = dep;`);
      srcDir.createSourceFile("b.ts", "export const b = 2;");

      const singleTarget = project.createSourceFile("/nested/single/a.ts", "export class OldSingle {}");
      const oldSingle = singleTarget.getClassOrThrow("OldSingle");

      const destDir = project.createDirectory("/nested/dest");
      const existingA = destDir.createSourceFile("a.ts", "export class OldA {}");
      const oldA = existingA.getClassOrThrow("OldA");
      const existingB = destDir.createSourceFile("b.ts", "export class OldB {}");
      const oldB = existingB.getClassOrThrow("OldB");
      const events: { nodes: Node[]; singleText: string; copiedAText: string; copiedBText: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          singleText: singleTarget.getFullText(),
          copiedAText: existingA.getFullText(),
          copiedBText: existingB.getFullText(),
        });
      });

      srcA.copy("/nested/single/a.ts", { overwrite: true });
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(oldSingle);
      expect(events[0].singleText).to.equal(`import { dep } from "../../dep";\nexport const a = dep;`);

      srcDir.copy("/nested/dest", { overwrite: true });
      expect(events.length).to.equal(2);
      expect(events[1].nodes).to.include(oldA);
      expect(events[1].nodes).to.include(oldB);
      expect(events[1].copiedAText).to.equal(`import { dep } from "../../dep";\nexport const a = dep;`);
      expect(events[1].copiedBText).to.equal("export const b = 2;");
    });

    it("should fire once after deletion and impliedNodeFormat refresh on sourceFile.deleteImmediatelySync()", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const pkg = project.createSourceFile("/pkg/package.json", JSON.stringify({ type: "module" }));
      const fileA = project.createSourceFile("/pkg/a.ts", "export const a = 1;");
      const fileB = project.createSourceFile("/pkg/b.ts", "export const b = 2;");
      project.saveSync();
      expect(fileA.compilerNode.impliedNodeFormat).to.equal(ModuleKind.ESNext);
      expect(fileB.compilerNode.impliedNodeFormat).to.equal(ModuleKind.ESNext);

      const events: { nodes: Node[]; pkgExistsOnDisk: boolean; formatA: unknown; formatB: unknown }[] = [];
      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          pkgExistsOnDisk: project.getFileSystem().fileExistsSync("/pkg/package.json"),
          formatA: fileA.compilerNode.impliedNodeFormat,
          formatB: fileB.compilerNode.impliedNodeFormat,
        });
      });

      pkg.deleteImmediatelySync();
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(pkg);
      expect(events[0].pkgExistsOnDisk).to.be.false;
      expect(events[0].formatA).to.equal(ModuleKind.CommonJS);
      expect(events[0].formatB).to.equal(ModuleKind.CommonJS);
    });

    it("should batch across all files on compilerOptions.set() and package.json updates", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        skipLoadingLibFiles: true,
        compilerOptions: {
          target: ScriptTarget.ES2020,
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        },
      });
      const fileA = project.createSourceFile("/pkg/a.ts", "export class A {}");
      const fileB = project.createSourceFile("/pkg/b.ts", "export class B {}");
      const classA = fileA.getClassOrThrow("A");
      const classB = fileB.getClassOrThrow("B");

      fileA.onModified(() => {
        if (!classA.wasForgotten())
          classA.forget();
      });
      fileB.onModified(() => {
        if (!classB.wasForgotten())
          classB.forget();
      });

      const events: { nodes: Node[]; targetA: ScriptTarget; targetB: ScriptTarget }[] = [];
      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({
          nodes,
          targetA: fileA.compilerNode.languageVersion,
          targetB: fileB.compilerNode.languageVersion,
        });
      });

      project.compilerOptions.set({ target: ScriptTarget.ESNext });
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(classA);
      expect(events[0].nodes).to.include(classB);
      expect(events[0].targetA).to.equal(ScriptTarget.ESNext);
      expect(events[0].targetB).to.equal(ScriptTarget.ESNext);

      const pkg = project.createSourceFile("/pkg/package.json", JSON.stringify({ type: "commonjs" }));
      const pkgProp = pkg.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAssignment);
      const pkgEvents: { nodes: Node[]; formatA: unknown; formatB: unknown }[] = [];
      project.onNodesForgotten(nodes => {
        pkgEvents.push({
          nodes,
          formatA: fileA.compilerNode.impliedNodeFormat,
          formatB: fileB.compilerNode.impliedNodeFormat,
        });
      });

      pkg.replaceWithText(JSON.stringify({ type: "module" }));
      expect(pkgEvents.length).to.equal(1);
      expect(pkgEvents[0].nodes).to.include(pkgProp);
      expect(pkgEvents[0].formatA).to.equal(ModuleKind.ESNext);
      expect(pkgEvents[0].formatB).to.equal(ModuleKind.ESNext);
    });

    it("should fire once for fixUnusedIdentifiers() across combined code fixes", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      project.createSourceFile("/dep.ts", "export const used = 1; export const unused = 2;");
      const sourceFile = project.createSourceFile(
        "/main.ts",
        `import { used, unused } from "./dep";\nconst localUnused = 1;\nexport const value = used;`,
      );
      const importDecl = sourceFile.getImportDeclarations()[0];
      const localUnused = sourceFile.getVariableStatementOrThrow("localUnused");
      const events: { nodes: Node[]; text: string }[] = [];

      project.onNodesForgotten(nodes => {
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        events.push({ nodes, text: sourceFile.getFullText() });
      });

      sourceFile.fixUnusedIdentifiers();
      expect(events.length).to.equal(1);
      expect(events[0].nodes).to.include(importDecl);
      expect(events[0].nodes).to.include(localUnused);
      expect(events[0].text).to.not.include("localUnused");
      expect(events[0].text).to.not.include("unused");
    });

    it("should fire after sourceFile.onModified during a manipulation and handle unwrap()", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "namespace N {\n  class A {}\n}");
      const namespaceDec = sourceFile.getModuleOrThrow("N");
      const classA = namespaceDec.getClassOrThrow("A");
      const order: string[] = [];
      let forgottenNodes: Node[] = [];

      sourceFile.onModified(() => {
        order.push("modified:" + sourceFile.getFullText());
      });
      project.onNodesForgotten(nodes => {
        order.push("forgotten:" + sourceFile.getFullText());
        expect(nodes.every(n => n.wasForgotten())).to.be.true;
        expect(classA.wasForgotten()).to.be.false;
        expect(classA.getText()).to.equal("class A {}");
        forgottenNodes = nodes;
      });

      namespaceDec.unwrap();
      expect(order).to.deep.equal([
        "modified:class A {}",
        "forgotten:class A {}",
      ]);
      expect(forgottenNodes).to.include(namespaceDec);
      expect(forgottenNodes).to.not.include(classA);
    });

    it("should allow a subscriber to unsubscribe another subscriber or dispose the project during fire", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {} class B {}");
      const classA = sourceFile.getClassOrThrow("A");
      const classB = sourceFile.getClassOrThrow("B");
      const called: string[] = [];

      const second = () => {
        called.push("second");
      };
      const first = () => {
        called.push("first");
        project.onNodesForgotten(second, false);
      };

      project.onNodesForgotten(first);
      project.onNodesForgotten(second);
      classA.forget();
      expect(called).to.deep.equal(["first"]);

      const fourth = () => {
        called.push("fourth");
      };
      const third = () => {
        called.push("third");
        project.dispose();
      };
      project.onNodesForgotten(first, false);
      project.onNodesForgotten(third);
      project.onNodesForgotten(fourth);
      expect(() => classB.forget()).to.not.throw();
      expect(called).to.deep.equal(["first", "third"]);
    });

    it("should clear subscriptions and not fire when project.dispose() is called", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("file.ts", "class A {}");
      sourceFile.getClassOrThrow("A");
      const events: Node[][] = [];

      project.onNodesForgotten(nodes => events.push(nodes));
      project.dispose();

      expect(events.length).to.equal(0);
    });
  });
});

function assertHasDirectories(project: Project, dirPaths: string[]) {
  expect(project.getDirectories().map(d => d.getPath()).sort()).to.deep.equal(dirPaths.sort());
}

function assertHasSourceFiles(project: Project, filePaths: string[]) {
  expect(project.getSourceFiles().map(d => d.getFilePath()).sort()).to.deep.equal(filePaths.sort());
}

function createCaseInsensitiveFileSystem(files: Record<string, string>) {
  const fileSystem = new InMemoryFileSystemHost();
  const realPaths = new Map<string, string>();
  for (const [filePath, text] of Object.entries(files)) {
    fileSystem.writeFileSync(filePath, text);
    let current = filePath;
    while (true) {
      realPaths.set(current.toLowerCase(), current);
      const next = current.slice(0, current.lastIndexOf("/")) || "/";
      if (next === current)
        break;
      current = next;
    }
  }
  const resolve = (p: string) => realPaths.get(p.toLowerCase()) ?? p;
  const origFileExistsSync = fileSystem.fileExistsSync.bind(fileSystem);
  const origReadFileSync = fileSystem.readFileSync.bind(fileSystem);
  const origDirectoryExistsSync = fileSystem.directoryExistsSync.bind(fileSystem);
  const origReadDirSync = fileSystem.readDirSync.bind(fileSystem);
  fileSystem.isCaseSensitive = () => false;
  fileSystem.fileExistsSync = p => origFileExistsSync(resolve(p));
  fileSystem.readFileSync = (p, enc) => origReadFileSync(resolve(p), enc);
  fileSystem.directoryExistsSync = p => origDirectoryExistsSync(resolve(p));
  fileSystem.readDirSync = p => origReadDirSync(resolve(p));
  return fileSystem;
}
