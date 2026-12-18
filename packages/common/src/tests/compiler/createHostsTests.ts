import { expect } from "chai";
import { createHosts, TsSourceFileContainer } from "../../compiler";
import { InMemoryFileSystemHost, StandardizedFilePath, TransactionalFileSystem } from "../../fileSystem";
import { CompilerOptionsContainer } from "../../options";
import { ts } from "../../typescript";

describe("createHosts", () => {
  function setup(options: {
    files: Record<string, string>;
    compilerOptions?: ts.CompilerOptions;
    projectReferences?: ReadonlyArray<ts.ProjectReference>;
  }) {
    const fileSystem = new InMemoryFileSystemHost();
    for (const [filePath, text] of Object.entries(options.files))
      fileSystem.writeFileSync(filePath, text);
    const transactionalFileSystem = new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: true,
    });
    const compilerOptions = new CompilerOptionsContainer();
    if (options.compilerOptions != null)
      compilerOptions.set(options.compilerOptions);

    const sourceFiles = new Map<StandardizedFilePath, ts.SourceFile>();
    const sourceFileContainer: TsSourceFileContainer = {
      containsSourceFileAtPath: path => sourceFiles.has(path),
      getSourceFilePaths: () => sourceFiles.keys(),
      getSourceFileVersion: () => "0",
      getSourceFileFromCacheFromFilePath: path => sourceFiles.get(path),
      addOrGetSourceFileFromFilePath: async path => sourceFiles.get(path),
      addOrGetSourceFileFromFilePathSync: path => sourceFiles.get(path),
      containsDirectoryAtPath: () => false,
      getChildDirectoriesOfDirectory: () => [],
    };

    const hosts = createHosts({
      transactionalFileSystem,
      sourceFileContainer,
      compilerOptions,
      getNewLine: () => "\n",
      resolutionHost: {},
      getProjectReferences: options.projectReferences != null ? () => options.projectReferences : undefined,
      skipLoadingLibFiles: true,
    });
    return { ...hosts, fileSystem, compilerOptions };
  }

  it("should expose getProjectReferences, readDirectory, and getParsedCommandLine on the hosts", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const { languageServiceHost, compilerHost } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { outDir: "dist" }, references: [{ path: "../lib" }] }),
        "/lib/tsconfig.json": JSON.stringify({ compilerOptions: { composite: true, outDir: "dist" } }),
        "/lib/index.ts": "export const x = 1;",
      },
      compilerOptions: { outDir: "/app/dist", configFilePath: "/app/tsconfig.json" },
      projectReferences,
    });

    expect(languageServiceHost.getProjectReferences?.()).to.equal(projectReferences);
    expect(compilerHost.readDirectory?.("/lib", [".ts"], undefined, ["**/*"])).to.deep.equal(["/lib/index.ts"]);
    expect(languageServiceHost.readDirectory?.("/lib", [".ts"], undefined, ["**/*"])).to.deep.equal(["/lib/index.ts"]);

    const parsed = compilerHost.getParsedCommandLine?.("/lib/tsconfig.json");
    expect(parsed).to.not.be.undefined;
    expect(parsed!.fileNames).to.deep.equal(["/lib/index.ts"]);
    expect(parsed!.options.composite).to.be.true;
    expect(parsed!.options.configFile).to.not.be.undefined;
    expect(compilerHost.getParsedCommandLine?.("/missing/tsconfig.json")).to.be.undefined;
    expect(languageServiceHost.readFile("/missing/file.ts")).to.be.undefined;
  });

  it("should attach configFile on languageServiceHost compilation settings when project references are present and refresh on compilerOptions change", () => {
    const projectReferences: ts.ProjectReference[] = [{ path: "/lib", originalPath: "../lib" }];
    const { languageServiceHost, compilerOptions } = setup({
      files: {
        "/app/tsconfig.json": JSON.stringify({ compilerOptions: { strict: false }, references: [{ path: "../lib" }] }),
      },
      compilerOptions: { strict: false, configFilePath: "/app/tsconfig.json" },
      projectReferences,
    });

    const firstSettings = languageServiceHost.getCompilationSettings();
    const secondSettings = languageServiceHost.getCompilationSettings();
    const parsedFromHost = languageServiceHost.getParsedCommandLine?.("/app/tsconfig.json");
    expect(firstSettings.configFile).to.not.be.undefined;
    expect(firstSettings.configFile).to.equal(secondSettings.configFile);
    expect(firstSettings.configFile).to.equal(parsedFromHost?.options.configFile);

    compilerOptions.set({ strict: true });
    const updatedSettings = languageServiceHost.getCompilationSettings();
    const updatedParsedFromHost = languageServiceHost.getParsedCommandLine?.("/app/tsconfig.json");
    expect(updatedSettings.configFile).to.not.equal(firstSettings.configFile);
    expect(updatedSettings.configFile).to.equal(updatedParsedFromHost?.options.configFile);
  });
});
