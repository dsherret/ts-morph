import { errors, FileSystemHost, InMemoryFileSystemHost, nameof, ResolutionHosts, ts } from "@ts-morph/common";
import { expect } from "chai";
import { readdirSync, readFileSync } from "node:fs";
import { EOL } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createProject, createProjectSync, initializeWasm, Project, ProjectOptions } from "../index";

describe("Project", () => {
  describe("constructor", () => {
    describe("async ctor", () => doTestsForProject(opts => createProject(opts)));
    describe("sync ctor", () => doTestsForProject(opts => Promise.resolve(createProjectSync(opts))));

    function doTestsForProject(create: (options: ProjectOptions) => Promise<Project>) {
      it("should add the files from tsconfig.json by default with the target in the tsconfig.json", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" }, "include": ["test"] }`);
        fileSystem.writeFileSync("/otherFile.ts", "");
        fileSystem.writeFileSync("/test/file.ts", "");
        fileSystem.writeFileSync("/test/test2/file2.ts", "");
        const project = await create({
          tsConfigFilePath: "tsconfig.json",
          fileSystem,
          skipLoadingLibFiles: true,
        });
        expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(["/test/file.ts", "/test/test2/file2.ts"].sort());
        // the target is read off the project rather than off each file:
        // ast.SourceFileParseOptions records no per-file script target
        expect(project.compilerOptions.get().target).to.equal(1);
      });

      it("should add the files from tsconfig.json by default and also take into account the passed in compiler options", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
        fileSystem.writeFileSync("/otherFile.ts", "");
        fileSystem.writeFileSync("/test/file.ts", "");
        fileSystem.writeFileSync("/test/test2/file2.ts", "");
        const project = await create({
          tsConfigFilePath: "tsconfig.json",
          compilerOptions: { rootDir: "/test/test2" },
          fileSystem,
          skipLoadingLibFiles: true,
        });
        expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(["/otherFile.ts", "/test/file.ts", "/test/test2/file2.ts"].sort());
      });

      it("should not add the files from tsconfig.json when specifying not to", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`);
        fileSystem.writeFileSync("/test/file.ts", "");
        fileSystem.writeFileSync("/test/test2/file2.ts", "");
        const project = await create({
          tsConfigFilePath: "tsconfig.json",
          skipAddingFilesFromTsConfig: true,
          fileSystem,
          skipLoadingLibFiles: true,
        });
        expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal([]);
      });

      it("should resolve dependencies by default", async () => {
        const { project, initialFiles, resolvedFiles, nodeModuleFiles } = await fileDependencyResolutionSetup({}, create);
        expect(project.getSourceFiles().map(s => s.fileName)).to.deep.equal([...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
      });

      // the lib files are served from this project's own file system rather than
      // from the wasm bundle, so the program names them as ordinary paths and
      // resolving dependencies would otherwise read all 80-odd of them back in
      it("should not add the lib files when resolving dependencies", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync("tsconfig.json", `{ "files": ["src/main.ts"] }`);
        fileSystem.writeFileSync("/src/main.ts", "export const a: Date = null as any;");
        const project = await create({ tsConfigFilePath: "tsconfig.json", fileSystem });
        expect(project.getSourceFiles().map(s => s.fileName)).to.deep.equal(["/src/main.ts"]);
      });

      describe("skipFileDependencyResolution", () => {
        it("should not skip dependency resolution when false", async () => {
          const { project, initialFiles, resolvedFiles, nodeModuleFiles } = await fileDependencyResolutionSetup({
            skipFileDependencyResolution: false,
          }, create);
          expect(project.getSourceFiles().map(s => s.fileName)).to.deep.equal([...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
        });

        it("should skip dependency resolution when specified", async () => {
          const { project, initialFiles } = await fileDependencyResolutionSetup({ skipFileDependencyResolution: true }, create);
          expect(project.getSourceFiles().map(s => s.fileName)).to.deep.equal(initialFiles);
        });
      });

      // The host answers one specifier at a time and says where it points, so a
      // Deno-style host rewrites rather than resolving: dropping the `.ts` says
      // where to look and the compiler still decides how. It no longer receives a
      // module resolution host, because it no longer resolves for itself.
      describe("custom module resolution", () => {
        it("should not throw when reading the compiler options outside a method", async () => {
          await create({
            useInMemoryFileSystem: true,
            resolutionHost: getCompilerOptions => {
              expect(getCompilerOptions()).to.deep.equal({ allowJs: true });
              return {};
            },
            compilerOptions: { allowJs: true },
          });
        });

        async function setup(resolutionHost: ProjectOptions["resolutionHost"] = ResolutionHosts.deno) {
          const project = await create({ useInMemoryFileSystem: true, resolutionHost });
          const testFile = project.createSourceFile("/Test.ts", "export class Test {}");
          const mainFile = project.createSourceFile(
            "/main.ts",
            `import { Test } from "./Test.ts";

const test = new Test();`,
          );
          return { project, testFile, mainFile };
        }

        it("should resolve the module", async () => {
          const { project, mainFile } = await setup();
          const moduleSpecifier = (mainFile.statements[0] as ts.ImportDeclaration).moduleSpecifier;
          const symbol = project.getTypeChecker().getSymbolAtLocation(moduleSpecifier);
          // a symbol carries its name as a field rather than behind getName()
          expect(symbol?.name).to.equal(`"/Test"`);
        });

        // what the host is for: tsgo finds the file behind `./Test.ts` either way,
        // but rejects the specifier as written unless allowImportingTsExtensions is
        // on, and that option demands noEmit. Rewriting means the rule never applies.
        it("should accept a .ts specifier that the compiler would reject", async () => {
          const { project } = await setup();
          expect(project.createProgram().getSemanticDiagnostics().map(d => d.code)).to.deep.equal([]);
        });

        it("should be the host doing that, not the compiler", async () => {
          const project = await create({ useInMemoryFileSystem: true });
          project.createSourceFile("/Test.ts", "export class Test {}");
          project.createSourceFile(
            "/main.ts",
            `import { Test } from "./Test.ts";

const test = new Test();`,
          );
          // 5097: an import path can only end with .ts when allowImportingTsExtensions is enabled
          expect(project.createProgram().getSemanticDiagnostics().map(d => d.code)).to.deep.equal([5097]);
        });

        // this shows the language service resolved through the host too
        it("should support when renaming with the language service", async () => {
          const { project, testFile } = await setup();
          const results = project.getLanguageService().rename(
            testFile.fileName,
            (testFile.statements[0] as ts.ClassDeclaration).name!.getStart(),
            "NewClass",
          );
          expect(results.map(r => r.fileName).sort()).to.deep.equal(["/Test.ts", "/main.ts"]);
        });

        it("should let a host resolve a specifier outright", async () => {
          const { project } = await setup(() => ({
            resolveModuleName: ({ moduleName }) => moduleName === "alias" ? { resolvedFileName: "/Test.ts" } : undefined,
          }));
          const aliased = project.createSourceFile("/other.ts", `import { Test } from "alias";`);
          const moduleSpecifier = (aliased.statements[0] as ts.ImportDeclaration).moduleSpecifier;
          const symbol = project.getTypeChecker().getSymbolAtLocation(moduleSpecifier);
          // a symbol carries its name as a field rather than behind getName()
          expect(symbol?.name).to.equal(`"/Test"`);
        });

        it("should handle unresolved imports with ResolutionHosts.deno", async () => {
          const project = await create({
            useInMemoryFileSystem: true,
            resolutionHost: ResolutionHosts.deno,
          });
          project.createSourceFile("/Test.ts", "export class Test {}");
          const mainFile = project.createSourceFile("/main.ts", `import "./missing.ts";\nimport { Test } from "./Test.ts";\nconst t = new Test();`);
          const typeChecker = project.getTypeChecker();
          const missingSpec = (mainFile.statements[0] as ts.ImportDeclaration).moduleSpecifier;
          const existingSpec = (mainFile.statements[1] as ts.ImportDeclaration).moduleSpecifier;
          expect(typeChecker.getSymbolAtLocation(missingSpec)).to.be.undefined;
          expect(typeChecker.getSymbolAtLocation(existingSpec)?.name).to.equal(`"/Test"`);
        });
      });

      // Deferred, not dropped: type reference directives resolve down a separate
      // path in the compiler that has no hook, so a resolution host is never asked
      // about one. Module resolution itself is wired up — see the describe above.
      describe.skip("custom type reference directive resolution", async () => {
        async function setup() {
          const fileSystem = new InMemoryFileSystemHost();
          const testFilePath = "/other/test.d.ts";
          fileSystem.writeFileSync("/dir/tsconfig.json", `{ "compilerOptions": { "target": "ES5" } }`);
          fileSystem.writeFileSync("/dir/main.ts", `/// <reference types="../other/testasdf" />\n\nconst test = new Test();`);
          fileSystem.writeFileSync(testFilePath, `declare class Test {}`);
          fileSystem.getCurrentDirectory = () => "/dir";
          const project = await create({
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
          });

          const mainFile = project.getSourceFileOrThrow("main.ts");
          const initializer = (mainFile.statements[0] as ts.VariableStatement).declarationList.declarations[0].initializer as ts.NewExpression;
          const testIdentifier = initializer.expression as ts.Identifier;
          return { project, mainFile, testFilePath, testIdentifier };
        }

        it("should support custom resolution", async () => {
          const { project, testIdentifier, mainFile, testFilePath } = await setup();
          const languageService = project.getLanguageService();
          const result = languageService.getDefinitionAtPosition(mainFile.fileName, testIdentifier.getStart(mainFile))!;
          expect(result.length).to.equal(1);
          expect(result[0].fileName).to.equal(testFilePath);
        });

        it("should support when renaming with the language service", async () => {
          // todo: this should be investigated in the future as this test doesn't fail when the custom type reference directive resolution
          // is not provided to the language service.
          const { testIdentifier, mainFile, project, testFilePath } = await setup();
          const languageService = project.getLanguageService();
          const result = languageService.findRenameLocations(mainFile.fileName, testIdentifier.getStart(mainFile), false, false)!;
          expect(result.length).to.equal(2);
          expect(result.map(r => r.fileName).sort()).to.deep.equal([
            mainFile.fileName,
            testFilePath,
          ]);
        });
      });

      describe(nameof<ProjectOptions>("skipLoadingLibFiles"), () => {
        it("should not skip loading lib files when empty", async () => {
          const project = await create({ useInMemoryFileSystem: true });
          const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
          const program = project.createProgram();
          expect(ts.getPreEmitDiagnostics(program).length).to.equal(0);

          const typeChecker = project.getTypeChecker();
          const varDecl = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0];
          const varDeclType = typeChecker.getTypeAtLocation(varDecl.type!);
          // `declarations` are handles rather than nodes, so the file is read off the
          // handle's path instead of by walking up to the source file
          const stringDec = varDeclType.getSymbol()!.declarations[0];
          // the compiler's own copy, which is inside the wasm module rather than on
          // the project's file system
          expect(stringDec.path).to.equal("bundled:///libs/lib.es5.d.ts");
        });

        it("should skip loading lib files when true", async () => {
          const project = await create({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
          const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
          const program = project.createProgram();
          // 11 where TypeScript 5 reported 12
          expect(ts.getPreEmitDiagnostics(program).length).to.equal(11);

          const typeChecker = project.getTypeChecker();
          const varDecl = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0];
          const varDeclType = typeChecker.getTypeAtLocation(varDecl.type!);
          expect(varDeclType.getSymbol()).to.be.undefined;
        });

        it("should throw when providing skipLoadingLibFiles and a libFolderPath", async () => {
          try {
            await create({ skipLoadingLibFiles: true, libFolderPath: "" });
            expect.fail("should have thrown");
          } catch (err: any) {
            expect(err.message).to.equal("Cannot set skipLoadingLibFiles to true when libFolderPath is provided.");
          }
        });
      });

      describe(nameof<ProjectOptions>("libFolderPath"), () => {
        it("should support specifying a different folder for the lib files", async () => {
          const fileSystem = new InMemoryFileSystemHost();
          writeLibFiles(fileSystem, "/other");
          const project = await create({ fileSystem, libFolderPath: "/other" });
          const sourceFile = project.createSourceFile("test.ts", "const t: String = '';");
          const program = project.createProgram();
          expect(ts.getPreEmitDiagnostics(program).length).to.equal(0);

          const typeChecker = project.getTypeChecker();
          const varDecl = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0];
          const varDeclType = typeChecker.getTypeAtLocation(varDecl.type!);
          const stringDec = varDeclType.getSymbol()!.declarations[0];
          expect(stringDec.path).to.equal("/other/lib.es5.d.ts");
        });
      });

      describe(nameof<ProjectOptions>("initialHeapSize"), () => {
        it("should accept 0 to skip pre-allocating the wasm heap", async () => {
          const project = await create({ useInMemoryFileSystem: true, skipLoadingLibFiles: true, initialHeapSize: 0 });
          project.createSourceFile("test.ts", "export const x: number = 1;");
          expect(project.createProgram().getSemanticDiagnostics().length).to.equal(0);
        });

        it("should accept an explicit heap size", async () => {
          const project = await create({ useInMemoryFileSystem: true, skipLoadingLibFiles: true, initialHeapSize: 32 * 1024 * 1024 });
          project.createSourceFile("test.ts", "export const x: number = 1;");
          expect(project.createProgram().getSemanticDiagnostics().length).to.equal(0);
        });
      });

      describe("project references", () => {
        function createMultiProjectFileSystem(options: { buildLib?: boolean; explicitConfigFile?: boolean } = {}) {
          const { buildLib = true, explicitConfigFile = false } = options;
          const fileSystem = new InMemoryFileSystemHost();
          const libConfigPath = explicitConfigFile ? "/nodeLib/tsconfig.lib.json" : "/nodeLib/tsconfig.json";
          fileSystem.writeFileSync(
            libConfigPath,
            JSON.stringify({
              compilerOptions: { strict: true, outDir: "dist", declaration: true, composite: true },
            }),
          );
          fileSystem.writeFileSync("/nodeLib/index.ts", "export function getValue(): string { let bad: string = 1; return bad; }");
          if (buildLib)
            fileSystem.writeFileSync("/nodeLib/dist/index.d.ts", "export declare function getValue(): string;\n");
          fileSystem.writeFileSync(
            "/nodeApp/tsconfig.json",
            JSON.stringify({
              compilerOptions: { strict: true, outDir: "dist" },
              references: [{ path: explicitConfigFile ? "../nodeLib/tsconfig.lib.json" : "../nodeLib" }],
            }),
          );
          fileSystem.writeFileSync(
            "/nodeApp/index.ts",
            `import { getValue } from "../nodeLib";\nexport const value: string = getValue();\n`,
          );
          return fileSystem;
        }

        it("should resolve built composite project references via declaration files", async () => {
          const fileSystem = createMultiProjectFileSystem({ buildLib: true });
          const project = await create({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

          const program = project.createProgram();
          expect(ts.getPreEmitDiagnostics(program)).to.deep.equal([]);
          expect(program.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);
          expect(program.getSourceFile("/nodeLib/dist/index.d.ts")).to.not.be.undefined;
          expect(program.getSourceFile("/nodeLib/index.ts")).to.be.undefined;
          expect(program.getSemanticDiagnostics("/nodeApp/index.ts")).to.deep.equal([]);
        });

        it("should report TS6305 when a referenced composite project has not been built", async () => {
          const fileSystem = createMultiProjectFileSystem({ buildLib: false });
          const project = await create({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

          const diagnostics = ts.getPreEmitDiagnostics(project.createProgram());
          expect(diagnostics.map(d => d.code)).to.deep.equal([6305]);
        });

        it("should resolve project references specified by explicit config file path", async () => {
          const fileSystem = createMultiProjectFileSystem({ buildLib: true, explicitConfigFile: true });
          const project = await create({ fileSystem, tsConfigFilePath: "/nodeApp/tsconfig.json" });

          const program = project.createProgram();
          expect(ts.getPreEmitDiagnostics(program)).to.deep.equal([]);
          expect(program.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib/tsconfig.lib.json"]);
          expect(program.getSourceFile("/nodeLib/dist/index.d.ts")).to.not.be.undefined;
        });

        it("should support transitive and circular project references", async () => {
          // transitive: app -> mid -> lib
          const transitiveFs = new InMemoryFileSystemHost();
          transitiveFs.writeFileSync("/lib/tsconfig.json", JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true } }));
          transitiveFs.writeFileSync("/lib/index.ts", "export interface Data { count: number; }");
          transitiveFs.writeFileSync("/lib/dist/index.d.ts", "export interface Data { count: number; }\n");
          transitiveFs.writeFileSync(
            "/mid/tsconfig.json",
            JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../lib" }] }),
          );
          transitiveFs.writeFileSync("/mid/index.ts", `import { Data } from "../lib";\nexport function makeData(): Data { return { count: 1 }; }\n`);
          transitiveFs.writeFileSync("/mid/dist/index.d.ts", `import { Data } from "../lib";\nexport declare function makeData(): Data;\n`);
          transitiveFs.writeFileSync(
            "/app/tsconfig.json",
            JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../mid" }] }),
          );
          transitiveFs.writeFileSync("/app/index.ts", `import { makeData } from "../mid";\nexport const count: number = makeData().count;\n`);

          const transitiveProject = await create({ fileSystem: transitiveFs, tsConfigFilePath: "/app/tsconfig.json" });
          const transitiveProgram = transitiveProject.createProgram();
          expect(ts.getPreEmitDiagnostics(transitiveProgram)).to.deep.equal([]);
          expect(transitiveProgram.getSourceFile("/lib/dist/index.d.ts")).to.not.be.undefined;

          // circular: a <-> b (a not yet built, b built)
          const circularFs = new InMemoryFileSystemHost();
          circularFs.writeFileSync(
            "/a/tsconfig.json",
            JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../b" }] }),
          );
          circularFs.writeFileSync("/a/index.ts", `import { b } from "../b";\nexport const a: number = b + 1;\n`);
          circularFs.writeFileSync(
            "/b/tsconfig.json",
            JSON.stringify({ compilerOptions: { composite: true, outDir: "dist", declaration: true }, references: [{ path: "../a" }] }),
          );
          circularFs.writeFileSync("/b/index.ts", `import { a } from "../a";\nexport const b: number = a + 1;\n`);
          circularFs.writeFileSync("/b/dist/index.d.ts", `export declare const b: number;\n`);

          const circularProject = await create({ fileSystem: circularFs, tsConfigFilePath: "/a/tsconfig.json" });
          const circularProgram = circularProject.createProgram();
          expect(ts.getPreEmitDiagnostics(circularProgram)).to.deep.equal([]);
          expect(circularProgram.getSourceFile("/a/index.ts")).to.not.be.undefined;
          expect(circularProgram.getSourceFile("/b/dist/index.d.ts")).to.not.be.undefined;
        });

        it("should preserve project references when skipAddingFilesFromTsConfig is true", async () => {
          const fileSystem = createMultiProjectFileSystem({ buildLib: true });
          const project = await create({
            fileSystem,
            tsConfigFilePath: "/nodeApp/tsconfig.json",
            skipAddingFilesFromTsConfig: true,
          });
          expect(project.getSourceFiles()).to.deep.equal([]);
          expect(project.createProgram().getProjectReferences()?.map(r => r.path)).to.deep.equal(["/nodeLib"]);

          await project.addSourceFileAtPath("/nodeApp/index.ts");
          expect(ts.getPreEmitDiagnostics(project.createProgram())).to.deep.equal([]);
          expect(project.createProgram().getSemanticDiagnostics("/nodeApp/index.ts")).to.deep.equal([]);
        });

        it("should pick up changes to an extended base config of a referenced project", async () => {
          const fileSystem = new InMemoryFileSystemHost();
          fileSystem.writeFileSync(
            "/tsconfig.base.json",
            JSON.stringify({ compilerOptions: { composite: false, declaration: true, outDir: "${configDir}/dist" } }),
          );
          fileSystem.writeFileSync("/lib/tsconfig.json", JSON.stringify({ extends: "../tsconfig.base.json" }));
          fileSystem.writeFileSync("/lib/index.ts", "export function greet(): string { return 'hi'; }");
          fileSystem.writeFileSync("/lib/dist/index.d.ts", "export declare function greet(): string;\n");
          fileSystem.writeFileSync(
            "/app/tsconfig.json",
            JSON.stringify({ compilerOptions: { strict: true, outDir: "dist" }, references: [{ path: "../lib" }] }),
          );
          fileSystem.writeFileSync("/app/index.ts", `import { greet } from "../lib";\nexport const msg: string = greet();\n`);

          const project = await create({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
          expect(ts.getPreEmitDiagnostics(project.createProgram()).map(d => d.code)).to.deep.equal([6306]);

          project.fileSystem.writeFileSync(
            "/tsconfig.base.json",
            JSON.stringify({ compilerOptions: { composite: true, declaration: true, outDir: "${configDir}/build" } }),
          );
          project.fileSystem.writeFileSync("/lib/build/index.d.ts", "export declare function greet(): string;\n");
          const updatedProgram = project.createProgram();
          expect(ts.getPreEmitDiagnostics(updatedProgram)).to.deep.equal([]);
          expect(updatedProgram.getSourceFile("/lib/build/index.d.ts")).to.not.be.undefined;
        });

        it("should handle differently-cased project references on a case-insensitive file system", async () => {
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

          const project = await create({ fileSystem, tsConfigFilePath: "/app/tsconfig.json" });
          const program = project.createProgram();
          expect(ts.getPreEmitDiagnostics(program)).to.deep.equal([]);
          expect(program.getSemanticDiagnostics("/app/index.ts")).to.deep.equal([]);
          expect(program.getProjectReferences()?.map(r => r.path)).to.deep.equal(["/Lib", "/mid"]);
        });
      });
    }
  });

  describe(nameof<Project>("createSourceFile"), () => {
    it("should create the specified source files", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFiles = [
        project.createSourceFile("/test.ts", "class Test {}"),
        project.createSourceFile("/test2.ts", "export class Other {}"),
      ].sort();

      assertProjectHasSourceFiles(project, sourceFiles);
    });
  });

  describe(nameof<Project>("removeSourceFile"), () => {
    it("should remove the specified source files by source file object", () => {
      const { project } = setup();
      const sourceFiles = [
        project.createSourceFile("/test.ts", "class Test {}"),
        project.createSourceFile("/test2.ts", "export class Other {}"),
      ].sort();
      project.createProgram();
      project.removeSourceFile(sourceFiles[1]);
      assertProjectHasSourceFiles(project, [sourceFiles[0]]);
    });

    it("should remove the specified source files by file name", () => {
      const { project } = setup();
      const sourceFiles = [
        project.createSourceFile("/test.ts", "class Test {}"),
        project.createSourceFile("/test2.ts", "export class Other {}"),
      ].sort();
      project.removeSourceFile(sourceFiles[0].fileName);
      assertProjectHasSourceFiles(project, [sourceFiles[1]]);
    });
  });

  describe(nameof<Project>("updateSourceFile"), () => {
    it("should update a source file", () => {
      const { project } = setup();
      project.createSourceFile("/test.ts", "class Test {}");
      const newSourceFile = project.updateSourceFile("/test.ts", "class Other {}");
      assertProjectHasSourceFiles(project, [newSourceFile]);
    });

    it("should create the source file if it doesn't exist", () => {
      const { project } = setup();
      const newSourceFile = project.updateSourceFile("/test.ts", "class Test {}");
      assertProjectHasSourceFiles(project, [newSourceFile]);
    });

    // These used to be two tests, both about the snapshot model: a file carried a
    // `scriptSnapshot` and a `version` that updating bumped. tsgo takes file text
    // directly and has no snapshot to wrap, and the file passed in is re-parsed
    // rather than stored, so what is left to check is that the project ends up
    // holding a file with the given text.
    it("should update a source file by source file object", () => {
      const { project } = setup();
      project.createSourceFile("/test.ts", "class Test {}");
      const updated = project.updateSourceFile(ts.createSourceFile("/test.ts", "class Other {}", ts.ScriptTarget.Latest));
      expect(updated.text).to.equal("class Other {}");
      expect(project.getSourceFileOrThrow("/test.ts")).to.equal(updated);
      assertProjectHasSourceFiles(project, [updated]);
    });
  });

  describe(nameof<Project>("addSourceFileAtPath"), () => {
    describe("async", () => doTestsForMethod((project, filePath, options) => project.addSourceFileAtPath(filePath, options)));
    describe("sync", () => doTestsForMethod((project, filePath, options) => Promise.resolve(project.addSourceFileAtPath(filePath, options))));

    function doTestsForMethod(action: (project: Project, filePath: string, options?: { scriptKind?: ts.ScriptKind }) => Promise<ts.SourceFile>) {
      it("should add files that exist", async () => {
        const { project } = setup();
        project.fileSystem.writeFileSync("/file1.ts", "class Test {}");
        project.fileSystem.writeFileSync("/file2.ts", "class Test {}");
        assertProjectHasSourceFiles(project, []);
        const file1 = await action(project, "/file1.ts");
        const file2 = await action(project, "file2.ts", { scriptKind: ts.ScriptKind.TSX });

        assertProjectHasSourceFiles(project, [file1, file2]);
        // scriptKind is accepted and ignored: tsgo derives it from the file extension,
        // so a .ts file is TS however the caller asks for it
        expect((file2 as any).scriptKind).to.equal(ts.ScriptKind.TS);
      });

      it("should throw if a file doesn't exist", async () => {
        const { project } = setup();
        try {
          await action(project, "file1.ts");
          expect.fail("should have thrown.");
        } catch (err: any) {
          expect(err.message).to.equal("File not found: /file1.ts");
        }
      });
    }
  });

  describe(nameof<Project>("addSourceFileAtPathIfExists"), () => {
    describe("async", () => doTestsForMethod((project, filePath, options) => project.addSourceFileAtPathIfExists(filePath, options)));
    describe("sync", () => doTestsForMethod((project, filePath, options) => Promise.resolve(project.addSourceFileAtPathIfExists(filePath, options))));

    function doTestsForMethod(
      action: (project: Project, filePath: string, options?: { scriptKind?: ts.ScriptKind }) => Promise<ts.SourceFile | undefined>,
    ) {
      it("should add files that exist", async () => {
        const { project } = setup();
        project.fileSystem.writeFileSync("/file1.ts", "class Test {}");
        project.fileSystem.writeFileSync("/file2.ts", "class Test {}");
        assertProjectHasSourceFiles(project, []);
        const file1 = await action(project, "/file1.ts");
        const file2 = await action(project, "file2.ts", { scriptKind: ts.ScriptKind.TSX });

        assertProjectHasSourceFiles(project, [file1!, file2!]);
        // scriptKind is accepted and ignored: tsgo derives it from the file extension,
        // so a .ts file is TS however the caller asks for it
        expect((file2 as any).scriptKind).to.equal(ts.ScriptKind.TS);
      });

      it("should return undefined if it doesn't exist", async () => {
        const { project } = setup();
        expect(await action(project, "file1.ts")).to.be.undefined;
      });
    }
  });

  describe(nameof<Project>("addSourceFilesFromTsConfig"), () => {
    describe("async", () => doTestsForMethod((project, filePath) => project.addSourceFilesFromTsConfig(filePath)));
    describe("sync", () => doTestsForMethod((project, filePath) => Promise.resolve(project.addSourceFilesFromTsConfigSync(filePath))));

    function doTestsForMethod(action: (project: Project, tsConfigFilePath: string) => Promise<ts.SourceFile[]>) {
      it("should throw if the tsconfig doesn't exist", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        const project = await createProject({ fileSystem });
        try {
          await action(project, "tsconfig.json");
          expect.fail("should have thrown");
        } catch (err: any) {
          expect(err.message).to.equal("File not found: /tsconfig.json");
        }
      });

      it("should add the files from tsconfig.json", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync(
          "tsconfig.json",
          `{ "compilerOptions": { "rootDir": "test", "target": "ES5" }, "include": ["test"], "exclude": ["/test/exclude"] }`,
        );
        fileSystem.writeFileSync("/otherFile.ts", "");
        fileSystem.writeFileSync("/test/file.ts", "");
        fileSystem.writeFileSync("/test/test2/file2.ts", "");
        fileSystem.writeFileSync("/test/exclude/file.ts", "");
        const project = await createProject({ fileSystem, skipLoadingLibFiles: true });
        expect(project.getSourceFiles()).to.deep.equal([]);
        const returnedFiles = await action(project, "tsconfig.json");
        const expectedFiles = ["/test/file.ts", "/test/test2/file2.ts"].sort();
        expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(expectedFiles);
        expect(returnedFiles.map(s => s.fileName).sort()).to.deep.equal(expectedFiles);
        // the project's target used to be checked through the files here; a source
        // file no longer reports a languageVersion of its own
      });
    }
  });

  describe(nameof<Project>("addSourceFilesByPaths"), () => {
    describe("async", () => doTestsForMethod((project, globs) => project.addSourceFilesByPaths(globs)));
    describe("sync", () => doTestsForMethod((project, globs) => Promise.resolve(project.addSourceFilesByPathsSync(globs))));

    function doTestsForMethod(action: (project: Project, globs: string | readonly string[]) => Promise<ts.SourceFile[]>) {
      it("should add the source files based on a file glob", async () => {
        const fileSystem = new InMemoryFileSystemHost();
        fileSystem.writeFileSync("/otherFile.ts", "");
        fileSystem.writeFileSync("/test/file.ts", "");
        fileSystem.writeFileSync("/test/test2/file2.ts", "");
        fileSystem.writeFileSync("/test/other/file.ts", "");
        const project = await createProject({ fileSystem, skipLoadingLibFiles: true });
        expect(project.getSourceFiles()).to.deep.equal([]);
        const returnedFiles = await action(project, "/test/**/*.ts");
        const expectedFiles = ["/test/file.ts", "/test/test2/file2.ts", "/test/other/file.ts"].sort();
        expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(expectedFiles);
        expect(returnedFiles.map(s => s.fileName).sort()).to.deep.equal(expectedFiles);
      });
    }
  });

  describe(nameof<Project>("resolveSourceFileDependencies"), () => {
    it("should resolve file dependencies once specified and include those in the node_modules folder", async () => {
      const { project, initialFiles, resolvedFiles, nodeModuleFiles } = await fileDependencyResolutionSetup(
        { skipFileDependencyResolution: true },
        createProject,
      );
      expect(project.getSourceFiles().map(s => s.fileName)).to.deep.equal([...initialFiles]);
      project.resolveSourceFileDependencies();
      assertProjectHasSourceFilePaths(project, [...initialFiles, ...resolvedFiles, ...nodeModuleFiles]);
    });
  });

  async function fileDependencyResolutionSetup(options: ProjectOptions = {}, create: (options: ProjectOptions) => Promise<Project>) {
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
    fileSystem.writeFileSync("/src/main.ts", "/// <reference path='../other/referenced-file.d.ts' />\n\nimport { Test } from 'library'; something();");
    fileSystem.writeFileSync("/other/referenced-file.d.ts", "declare function something(): void;");
    fileSystem.writeFileSync("/tsconfig.json", `{ "files": ["src/main.ts"] }`);

    const project = await create({ tsConfigFilePath: "tsconfig.json", fileSystem, ...options, skipLoadingLibFiles: true });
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

  describe(nameof<Project>("formatDiagnosticsWithColorAndContext"), () => {
    function setup() {
      const project = createProjectSync({ useInMemoryFileSystem: true });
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
      const text = project.formatDiagnosticsWithColorAndContext(ts.getPreEmitDiagnostics(project.createProgram()));
      if (EOL === "\n")
        testForLineFeed(text);
      if (EOL === "\r\n")
        testForCarriageReturnLineFeed(text);
    });

    it("should use line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(ts.getPreEmitDiagnostics(project.createProgram()), { newLineChar: "\n" });
      testForLineFeed(text);
    });

    it("should use carriage return line feeds when passed in", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(ts.getPreEmitDiagnostics(project.createProgram()), { newLineChar: "\r\n" });
      testForCarriageReturnLineFeed(text);
    });

    it("should include ANSI color escapes, source context, and squiggle underline", () => {
      const project = setup();
      const text = project.formatDiagnosticsWithColorAndContext(ts.getPreEmitDiagnostics(project.createProgram()), { newLineChar: "\n" });
      expect(text).to.include("\u001b[");
      expect(text).to.include("const t; const u;");
      expect(text).to.include("~");
    });
  });

  describe(nameof<Project>("getModuleResolutionHost"), () => {
    function setup() {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      const moduleResolutionHost = project.getModuleResolutionHost();
      return {
        project,
        fileSystem: project.fileSystem,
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
      project.createSourceFile("/dir/test.ts", "class Test {}");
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
      fileSystem.mkdirSync("/dir2");
      fileSystem.writeFileSync("/file.ts", "");
      project.createSourceFile("/dir3/test.ts");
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

    it("should not track the in-memory lib folder when loading default lib files", () => {
      const { moduleResolutionHost, project } = setup();
      project.createSourceFile("/a.ts", "const value: String = '';");
      project.createProgram();
      expect(moduleResolutionHost.getDirectories!("/")).to.deep.equal([]);
      expect(moduleResolutionHost.directoryExists!("/node_modules")).to.be.false;
      expect(moduleResolutionHost.directoryExists!("/node_modules/typescript/lib")).to.be.false;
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

  describe("initializeWasm", () => {
    it("should be re-exported from the package root and resolve", async () => {
      expect(typeof initializeWasm).to.equal("function");
      await initializeWasm();
      const project = createProjectSync({ useInMemoryFileSystem: true, skipLoadingLibFiles: true, initialHeapSize: 0 });
      project.createSourceFile("test.ts", "export const v = 1;");
      expect(project.createProgram().getSemanticDiagnostics().length).to.equal(0);
    });
  });

  describe(nameof<Project>("createProgram"), () => {
    it("should create a program and get a type checker", () => {
      const { project } = setup();
      const sourceFile = project.createSourceFile("./test.ts", "export const t = 5;");
      const program = project.createProgram();
      const typeChecker = program.getProject().checker;
      const symbol = typeChecker.getSymbolAtLocation(sourceFile)!;
      // `exports` is now `getExports()`, which fetches the table from the checker
      const tExport = symbol.getExports().get(ts.escapeLeadingUnderscores("t"))!;
      // a symbol carries its name as a field rather than behind getName()
      expect(tExport.name).to.equal("t");
    });
  });

  describe(nameof<Project>("getTypeChecker"), () => {
    it("should get a type checker that stays valid across file edits", () => {
      const { project } = setup();
      const typeChecker = project.getTypeChecker();
      const sourceFile = project.createSourceFile("./test.ts", "export const t = 5;");
      const symbol = typeChecker.getSymbolAtLocation(sourceFile)!;
      expect(symbol.getExports().get(ts.escapeLeadingUnderscores("t"))?.name).to.equal("t");

      const updated = project.updateSourceFile("./test.ts", "export const u = 6;");
      expect(project.getTypeChecker()).to.equal(typeChecker);
      const updatedSymbol = typeChecker.getSymbolAtLocation(updated)!;
      expect(updatedSymbol.getExports().get(ts.escapeLeadingUnderscores("u"))?.name).to.equal("u");
    });

    it("should not throw DirectoryNotFoundError when creating a program with unsaved files under /node_modules/@types", () => {
      const project = createProjectSync({
        useInMemoryFileSystem: true,
        compilerOptions: { types: ["*"] },
      });
      project.createSourceFile("/node_modules/@types/custom/index.d.ts", "declare const CUSTOM_GLOBAL: string;");
      project.createSourceFile("file.ts", "export const value: string = CUSTOM_GLOBAL;");

      const program = project.createProgram();
      expect(ts.getPreEmitDiagnostics(program)).to.deep.equal([]);
    });

    it("should resolve ESM-only conditional package exports under NodeNext", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/package.json", JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync(
        "/node_modules/packageA/package.json",
        JSON.stringify({ name: "packageA", exports: { ".": { import: "./lib/index.js" } } }),
      );
      fileSystem.writeFileSync("/node_modules/packageA/lib/index.d.ts", `export type Foo = "Foo";`);

      const project = createProjectSync({
        fileSystem,
        compilerOptions: { module: ts.ModuleKind.NodeNext, types: [] },
      });
      const sourceFile = project.createSourceFile("/test.ts", `import type { Foo } from "packageA";\nexport const value: Foo = "Foo";`);
      const program = project.createProgram();

      expect(program.getSemanticDiagnostics(sourceFile.fileName)).to.deep.equal([]);
      const typeChecker = project.getTypeChecker();
      const importDecl = sourceFile.statements[0] as ts.ImportDeclaration;
      const specifierSymbol = typeChecker.getSymbolAtLocation(importDecl.moduleSpecifier);
      expect(specifierSymbol).to.not.be.undefined;
      expect(specifierSymbol!.valueDeclaration?.path).to.equal("/node_modules/packageA/lib/index.d.ts");
      const fooExport = specifierSymbol!.getExports().get(ts.escapeLeadingUnderscores("Foo"));
      expect(fooExport?.name).to.equal("Foo");
    });

    it("should update impliedNodeFormat when package.json is added, modified, or removed after creating source files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fileSystem.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      fileSystem.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);

      const project = createProjectSync({
        fileSystem,
        compilerOptions: { module: ts.ModuleKind.NodeNext, types: [] },
      });

      function getResolvedImportFile(filePath: string) {
        const sf = project.createProgram().getSourceFile(filePath)!;
        const importDecl = sf.statements[0] as ts.ImportDeclaration;
        const symbol = project.getTypeChecker().getSymbolAtLocation(importDecl.moduleSpecifier);
        return symbol?.valueDeclaration?.path;
      }

      project.createSourceFile("/esm/test.ts", `import type { Value } from "example";\nexport type T = Value;`);
      expect(getResolvedImportFile("/esm/test.ts")).to.equal("/node_modules/example/require.d.cts");

      project.createSourceFile("/esm/package.json", JSON.stringify({ type: "module" }));
      expect(getResolvedImportFile("/esm/test.ts")).to.equal("/node_modules/example/import.d.mts");

      project.updateSourceFile("/esm/package.json", JSON.stringify({ type: "commonjs" }));
      expect(getResolvedImportFile("/esm/test.ts")).to.equal("/node_modules/example/require.d.cts");

      project.updateSourceFile("/esm/package.json", JSON.stringify({ type: "module" }));
      expect(getResolvedImportFile("/esm/test.ts")).to.equal("/node_modules/example/import.d.mts");

      project.removeSourceFile("/esm/package.json");
      expect(getResolvedImportFile("/esm/test.ts")).to.equal("/node_modules/example/require.d.cts");

      // ensure removed in-memory package.json does not linger in the document registry for new files
      project.createSourceFile("/esm/afterRemove.ts", `import type { Value } from "example";\nexport type T = Value;`);
      expect(getResolvedImportFile("/esm/afterRemove.ts")).to.equal("/node_modules/example/require.d.cts");
    });

    it("should update impliedNodeFormat when package.json is written directly to the file system after creating source files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fileSystem.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      fileSystem.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);

      const project = createProjectSync({
        fileSystem,
        compilerOptions: { module: ts.ModuleKind.NodeNext, types: [] },
      });
      project.createSourceFile("/esm/test.ts", `import type { Value } from "example";\nexport type T = Value;`);

      const cjsProgram = project.createProgram();
      const cjsImport = cjsProgram.getSourceFile("/esm/test.ts")!.statements[0] as ts.ImportDeclaration;
      expect(project.getTypeChecker().getSymbolAtLocation(cjsImport.moduleSpecifier)?.valueDeclaration?.path)
        .to.equal("/node_modules/example/require.d.cts");

      project.fileSystem.writeFileSync("/esm/package.json", JSON.stringify({ type: "module" }));

      const esmProgram = project.createProgram();
      const esmImport = esmProgram.getSourceFile("/esm/test.ts")!.statements[0] as ts.ImportDeclaration;
      expect(project.getTypeChecker().getSymbolAtLocation(esmImport.moduleSpecifier)?.valueDeclaration?.path)
        .to.equal("/node_modules/example/import.d.mts");
    });

    it("should update impliedNodeFormat when compilerOptions change after creating source files", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/package.json", JSON.stringify({ type: "module" }));
      fileSystem.writeFileSync(
        "/node_modules/packageA/package.json",
        JSON.stringify({ name: "packageA", exports: { ".": { import: "./lib/index.js" } } }),
      );
      fileSystem.writeFileSync("/node_modules/packageA/lib/index.d.ts", `export type Foo = "Foo";`);

      const project = createProjectSync({ fileSystem, compilerOptions: { types: [] } });
      project.createSourceFile("/test.ts", `import type { Foo } from "packageA";\nexport const value: Foo = "Foo";`);
      expect(project.createProgram().getSourceFileMetadata("/test.ts")?.impliedNodeFormat).to.not.equal(ts.ModuleKind.ESNext);

      project.compilerOptions.set({ module: ts.ModuleKind.NodeNext, types: [] });
      const updated = project.getSourceFile("/test.ts")!;
      const program = project.createProgram();
      expect(program.getSourceFileMetadata("/test.ts")?.impliedNodeFormat).to.equal(ts.ModuleKind.ESNext);
      expect(program.getSemanticDiagnostics(updated.fileName)).to.deep.equal([]);
    });
  });

  describe(nameof<Project>("getLanguageService"), () => {
    it("should create a language service", () => {
      const { project } = setup();
      const languageSerivce = project.getLanguageService(); // define it first
      const sourceFile = project.createSourceFile("./test.ts", "const t = 5;");
      const declaration = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0];
      // `findRenameLocations` is spelled `rename` and computes a rename rather than
      // locating one, so it takes the new name and answers with the edits that
      // perform it. See "Language service operations whose signature changed" in
      // tsgo-wasm/BREAKING-CHANGES.md.
      const result = languageSerivce.rename(sourceFile.fileName, declaration.getStart(), "u");
      expect(result.length).to.equal(1);
      expect(result[0].fileName).to.equal(sourceFile.fileName);
      expect(result[0].edits.length).to.equal(1);
      expect(result[0].edits[0].pos).to.equal(6);
      expect(result[0].edits[0].end).to.equal(7);
      expect(result[0].edits[0].newText).to.equal("u");
    });

    it("should return the same reference each time", () => {
      const { project } = setup();
      const languageService = project.getLanguageService();
      // still the same object after a change, which is the point: the compiler's
      // project is replaced with every snapshot, so what is handed out stands in
      // for it rather than being it
      project.createSourceFile("./test.ts", "const t = 5;");
      expect(project.getLanguageService()).to.equal(languageService);
    });
  });

  describe(nameof<Project>("getSourceFile"), () => {
    it("should get the first match based on the directory structure", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("file.ts")!.fileName).to.equal(expectedFile.fileName);
    });

    it("should get the first match based on the directory structure when specifying a dot slash", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("./file.ts")!.fileName).to.equal(expectedFile.fileName);
    });

    it("should get the first match based on the directory structure when using ../", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("dir/file.ts");
      project.createSourceFile("file.ts");
      expect(project.getSourceFile("dir/../dir/file.ts")!.fileName).to.equal(expectedFile.fileName);
    });

    it("should get the first match based on a file name", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      project.createSourceFile("file.ts");
      const expectedFile = project.createSourceFile("dir/file2.ts");
      expect(project.getSourceFile("file2.ts")!.fileName).to.equal(expectedFile.fileName);
    });

    it("should get when specifying an absolute path", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      project.createSourceFile("dir/file.ts");
      const expectedFile = project.createSourceFile("file.ts");
      expect(project.getSourceFile("/file.ts")!.fileName).to.equal(expectedFile.fileName);
    });

    it("should get the first match based on the directory structure when swapping the order of what was created first", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      const expectedFile = project.createSourceFile("file.ts");
      project.createSourceFile("dir/file.ts");
      expect(project.getSourceFile("file.ts")!.fileName).to.equal(expectedFile.fileName);
    });
  });

  describe(nameof<Project>("getSourceFileOrThrow"), () => {
    it("should throw when it can't find the source file based on a provided file name", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("fileName.ts")).to.throw(
        "Could not find source file in project with the provided file name: fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided relative path", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      // this should show the absolute path in the error message
      expect(() => project.getSourceFileOrThrow("src/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /src/fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided absolute path", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow("/fileName.ts")).to.throw(
        "Could not find source file in project at the provided path: /fileName.ts",
      );
    });

    it("should throw when it can't find the source file based on a provided condition", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      expect(() => project.getSourceFileOrThrow(() => false)).to.throw(
        "Could not find source file in project based on the provided condition.",
      );
    });

    it("should not throw when it finds the file", () => {
      const project = createProjectSync({ useInMemoryFileSystem: true });
      project.createSourceFile("myFile.ts", "");
      expect(project.getSourceFileOrThrow("myFile.ts").fileName).to.contain("myFile.ts");
    });
  });

  describe(nameof<ts.Program>("getConfigFileParsingDiagnostics"), () => {
    it("should get the diagnostics found when parsing the tsconfig.json", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/tsconfig.json", `{ "fies": [] }`);
      const project = createProjectSync({ fileSystem, tsConfigFilePath: "/tsconfig.json" });
      expect(project.createProgram().getConfigFileParsingDiagnostics().map(d => d.text)).to.deep.equal([
        `No inputs were found in config file '/tsconfig.json'. Specified 'include' paths were '[\"**/*\"]' and 'exclude' paths were '[]'.`,
      ]);
    });
  });

  describe(nameof<Project>("dispose"), () => {
    it("should be idempotent and throw on compiler operations after disposal", () => {
      const { project } = setup();
      project.createSourceFile("file.ts", "export const x = 1;");
      project.getLanguageService();

      project.dispose();
      expect(() => project.dispose()).to.not.throw();
      expect(() => project.getLanguageService()).to.throw(errors.InvalidOperationError);
    });

    it("should not open a compiler snapshot if disposed before semantic queries", () => {
      const fileSystem = new InMemoryFileSystemHost();
      const project = createProjectSync({ fileSystem, skipLoadingLibFiles: true });
      let getCurrentDirectoryCalls = 0;
      const originalGetCurrentDirectory = fileSystem.getCurrentDirectory.bind(fileSystem);
      fileSystem.getCurrentDirectory = () => {
        getCurrentDirectoryCalls++;
        return originalGetCurrentDirectory();
      };

      project.dispose();
      expect(getCurrentDirectoryCalls).to.equal(0);
    });

    it("should clear cached source files and throw on compiler operations after disposal", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/existing.ts", "export const a = 1;");
      const project = createProjectSync({ fileSystem, skipLoadingLibFiles: true });
      project.createSourceFile("/file.ts", "export const x = 1;");
      project.createProgram();
      expect(project.getSourceFiles()).to.have.lengthOf(1);

      project.dispose();

      expect(project.getSourceFiles()).to.deep.equal([]);
      expect(project.getSourceFile("/file.ts")).to.be.undefined;
      expect(fileSystem.fileExistsSync("/existing.ts")).to.be.true;

      expect(() => project.createProgram()).to.throw(errors.InvalidOperationError);
      expect(() => project.getLanguageService()).to.throw(errors.InvalidOperationError);
    });

    it("should dispose via Symbol.dispose and using declarations", () => {
      const directProject = createProjectSync({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      directProject.createSourceFile("a.ts", "export const a = 1;");
      directProject[Symbol.dispose]();
      expect(() => directProject.createProgram()).to.throw(errors.InvalidOperationError);

      let capturedProject!: Project;
      {
        using scopedProject = createProjectSync({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
        capturedProject = scopedProject;
        scopedProject.createSourceFile("b.ts", "export const b = 2;");
        expect(scopedProject.createProgram().getSourceFile("/b.ts")).to.not.be.undefined;
      }

      expect(() => capturedProject.createProgram()).to.throw(errors.InvalidOperationError);
      expect(() => capturedProject.getLanguageService()).to.throw(errors.InvalidOperationError);
    });
  });

  describe("compilerOptions path mappings", () => {
    it("should resolve programmatic paths relative to tsConfigFilePath and normalize relative pathsBasePath", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync("/repo/src/tsconfig.json", JSON.stringify({ compilerOptions: {}, include: ["./**/*.ts"] }));
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = createProjectSync({
        fileSystem,
        tsConfigFilePath: "/repo/src/tsconfig.json",
        compilerOptions: {
          pathsBasePath: ".",
          paths: { "vs/*": ["./vs/*"] },
        },
        skipLoadingLibFiles: true,
      });

      const program = project.createProgram();
      const main = program.getSourceFile("/repo/src/vs/editor/main.ts")!;
      const fileA = program.getSourceFile("/repo/src/vs/editor/a.ts")!;
      expect(fileA.fileName).to.equal("/repo/src/vs/editor/a.ts");
      const importDecl = main.statements[0] as ts.ImportDeclaration;
      const symbol = project.getTypeChecker().getSymbolAtLocation(importDecl.moduleSpecifier);
      expect(symbol?.declarations?.[0]?.path).to.equal(fileA.fileName);
    });
  });

  function setup() {
    const project = createProjectSync({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    return { project };
  }

  function assertProjectHasSourceFiles(project: Project, sourceFiles: ts.SourceFile[]) {
    expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(sourceFiles.map(s => s.fileName).sort());
    expect([...project.createProgram().getSourceFileNames()].sort()).to.deep.equal(sourceFiles.map(s => s.fileName).sort());
  }

  function assertProjectHasSourceFilePaths(project: Project, sourceFilePaths: string[]) {
    expect(project.getSourceFiles().map(s => s.fileName).sort()).to.deep.equal(sourceFilePaths.sort());
    expect([...project.createProgram().getSourceFileNames()].sort()).to.deep.equal(sourceFilePaths.sort());
  }
});

/**
 * Writes the compiler's own lib files into `folderPath`, so that a project can be
 * pointed at them with `libFolderPath`. Read off disk because the package no
 * longer carries copies of them — the compiler does.
 */
function writeLibFiles(fileSystem: FileSystemHost, folderPath: string) {
  const libFolderPath = fileURLToPath(new URL("../../../../submodules/typescript-go/tsc/internal/bundled/libs", import.meta.url));
  for (const name of readdirSync(libFolderPath)) {
    if (name.startsWith("lib") && name.endsWith(".d.ts"))
      fileSystem.writeFileSync(`${folderPath}/${name}`, readFileSync(join(libFolderPath, name), "utf-8"));
  }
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
