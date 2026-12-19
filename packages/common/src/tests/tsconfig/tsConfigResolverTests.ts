import { expect } from "chai";
import { errors } from "../../errors";
import { FileSystemHost, InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";
import { TsConfigResolver } from "../../tsconfig";
import { nameof } from "../../utils";

describe("TsConfigResolver", () => {
  function getResolver(fileSystem: FileSystemHost, tsConfigPath = "/tsconfig.json") {
    const fileSystemWrapper = new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: false,
    });
    return new TsConfigResolver(
      fileSystemWrapper,
      fileSystemWrapper.getStandardizedAbsolutePath(tsConfigPath),
      "utf-8",
    );
  }

  describe(nameof<TsConfigResolver>("getParsedCommandLine"), () => {
    function getParsedCommandLine(fileSystem: FileSystemHost, tsConfigPath = "/tsconfig.json") {
      return getResolver(fileSystem, tsConfigPath).getParsedCommandLine();
    }

    it("should throw an error when the path doesn't exist", () => {
      const host = new InMemoryFileSystemHost();
      expect(() => getParsedCommandLine(host)).to.throw(errors.FileNotFoundError, `File not found: /tsconfig.json`);
    });

    it("should throw an error when the file doesn't parse", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", "*&($%0583$#@%");
      expect(() => getParsedCommandLine(host)).to.throw(Error);
    });

    it("should get the parsed command line with options, errors, fileNames, projectReferences, and other tsconfig properties", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "/packages/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            rootDir: "src",
            target: "ES5",
            strict: true,
          },
          include: ["./src"],
          references: [
            { path: "../lib" },
            { path: "../shared/tsconfig.shared.json", circular: true },
          ],
          compileOnSave: true,
        }),
      );
      fs.writeFileSync("/packages/app/src/index.ts", "");
      fs.writeFileSync("/packages/app/other.ts", "");

      const parsed = getParsedCommandLine(fs, "/packages/app/tsconfig.json");
      expect(parsed.options).to.deep.equal({
        rootDir: "/packages/app/src",
        target: 1,
        strict: true,
        configFilePath: "/packages/app/tsconfig.json",
      });
      expect(parsed.errors).to.deep.equal([]);
      expect(parsed.fileNames).to.deep.equal(["/packages/app/src/index.ts"]);
      expect(parsed.projectReferences).to.deep.equal([
        {
          path: "/packages/lib",
          originalPath: "../lib",
          prepend: undefined,
          circular: undefined,
        },
        {
          path: "/packages/shared/tsconfig.shared.json",
          originalPath: "../shared/tsconfig.shared.json",
          prepend: undefined,
          circular: true,
        },
      ]);
      expect(parsed.compileOnSave).to.equal(true);
      expect("directories" in parsed).to.equal(false);
    });

    it("should include errors in the parsed command line when specifying an invalid compiler option", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "FUN" } }`);
      fs.writeFileSync("main.ts", "");

      const parsed = getParsedCommandLine(fs);
      expect(parsed.options).to.deep.equal({ target: undefined, configFilePath: "/tsconfig.json" });
      expect(parsed.errors.length).to.equal(1);
      expect(parsed.fileNames).to.deep.equal(["/main.ts"]);
    });

    it("should resolve extended configs", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "/repo/tsconfig.base.json",
        JSON.stringify({
          compilerOptions: {
            strict: true,
            paths: { "vs/*": ["./src/vs/*"] },
          },
          include: ["./app/src"],
        }),
      );
      fs.writeFileSync(
        "/repo/app/tsconfig.json",
        JSON.stringify({
          extends: "../tsconfig.base.json",
          compilerOptions: {
            target: "ES5",
          },
          references: [{ path: "../lib" }],
        }),
      );
      fs.writeFileSync("/repo/app/src/main.ts", "");
      fs.writeFileSync("/repo/other/ignored.ts", "");

      const parsed = getParsedCommandLine(fs, "/repo/app/tsconfig.json");
      expect(parsed.options).to.deep.equal({
        strict: true,
        target: 1,
        paths: { "vs/*": ["./src/vs/*"] },
        pathsBasePath: "/repo",
        configFilePath: "/repo/app/tsconfig.json",
      });
      expect(parsed.errors).to.deep.equal([]);
      expect(parsed.fileNames).to.deep.equal(["/repo/app/src/main.ts"]);
      expect(parsed.projectReferences).to.deep.equal([
        {
          path: "/repo/lib",
          originalPath: "../lib",
          prepend: undefined,
          circular: undefined,
        },
      ]);
    });

    it("should memoize the returned parsed command line and keep other getters working", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "/tsconfig.json",
        JSON.stringify({
          compilerOptions: { strict: true },
          include: ["./src"],
          references: [{ path: "./sub" }],
        }),
      );
      fs.writeFileSync("/src/index.ts", "");

      const resolver = getResolver(fs);
      const parsed = resolver.getParsedCommandLine();
      expect(resolver.getParsedCommandLine()).to.equal(parsed);
      expect(resolver.getCompilerOptions()).to.equal(parsed.options);
      expect(resolver.getErrors()).to.equal(parsed.errors);
      expect(resolver.getPaths()).to.deep.equal({
        filePaths: ["/src/index.ts"],
        directoryPaths: ["/src"],
      });
    });
  });

  describe(nameof<TsConfigResolver>("getCompilerOptions"), () => {
    function getCompilerOptions(fileSystem: FileSystemHost) {
      return getResolver(fileSystem).getCompilerOptions();
    }

    it("should throw an error when the path doesn't exist", () => {
      const host = new InMemoryFileSystemHost();
      expect(() => getCompilerOptions(host)).to.throw(errors.FileNotFoundError, `File not found: /tsconfig.json`);
    });

    it("should throw an error when the file doesn't parse", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", "*&($%0583$#@%");
      expect(() => getCompilerOptions(host)).to.throw(Error);
    });

    it("should get the compiler options plus the defaults when providing some", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`);
      expect(getCompilerOptions(host)).to.deep.equal({ rootDir: "/test", target: 1, configFilePath: "/tsconfig.json" });
    });

    it("should return an undefined target when it specifies something else", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "FUN" } }`);
      expect(getCompilerOptions(host)).to.deep.equal({ target: undefined, configFilePath: "/tsconfig.json" });
    });

    it("should get compiler options when using extends", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "es5" }, "extends": "./base" }`);
      fs.writeFileSync("base.json", `{ "compilerOptions": { "rootDir": "/test" } }`);
      expect(getCompilerOptions(fs)).to.deep.equal({ rootDir: "/test", target: 1, configFilePath: "/tsconfig.json" });
    });

    it("should get paths, pathsBasePath, and baseUrl compiler options", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "/repo/src/tsconfig.json",
        `{ "compilerOptions": { "baseUrl": ".", "paths": { "vs/*": ["./vs/*"] } } }`,
      );
      const fileSystemWrapper = new TransactionalFileSystem({
        fileSystem: fs,
        libFolderPath: undefined,
        skipLoadingLibFiles: false,
      });
      const resolver = new TsConfigResolver(
        fileSystemWrapper,
        fileSystemWrapper.getStandardizedAbsolutePath("/repo/src/tsconfig.json"),
        "utf-8",
      );
      expect(resolver.getCompilerOptions()).to.deep.equal({
        baseUrl: "/repo/src",
        paths: { "vs/*": ["./vs/*"] },
        pathsBasePath: "/repo/src",
        configFilePath: "/repo/src/tsconfig.json",
      });
    });

    it("should get paths and pathsBasePath from an extended base tsconfig in another directory", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/repo/tsconfig.base.json", `{ "compilerOptions": { "paths": { "vs/*": ["./src/vs/*"] } } }`);
      fs.writeFileSync("/repo/src/tsconfig.json", `{ "extends": "../tsconfig.base.json" }`);
      const fileSystemWrapper = new TransactionalFileSystem({
        fileSystem: fs,
        libFolderPath: undefined,
        skipLoadingLibFiles: false,
      });
      const resolver = new TsConfigResolver(
        fileSystemWrapper,
        fileSystemWrapper.getStandardizedAbsolutePath("/repo/src/tsconfig.json"),
        "utf-8",
      );
      expect(resolver.getCompilerOptions()).to.deep.equal({
        paths: { "vs/*": ["./src/vs/*"] },
        pathsBasePath: "/repo",
        configFilePath: "/repo/src/tsconfig.json",
      });
    });
  });

  describe(nameof<TsConfigResolver>("getErrors"), () => {
    function getErrors(fileSystem: FileSystemHost) {
      return getResolver(fileSystem).getErrors();
    }

    it("should get no errors when there are none", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`);
      host.writeFileSync("main.ts", "");
      expect(getErrors(host)).to.deep.equal([]);
    });

    it("should get the error when specifying an invalid compiler option", () => {
      const host = new InMemoryFileSystemHost();
      host.writeFileSync("tsconfig.json", `{ "compilerOptions": { "target": "FUN" } }`);
      host.writeFileSync("main.ts", "");
      expect(getErrors(host).length).to.equal(1);
    });
  });

  describe(nameof<TsConfigResolver>("getProjectReferences"), () => {
    function getProjectReferences(fileSystem: FileSystemHost, tsConfigPath = "/tsconfig.json") {
      const fileSystemWrapper = new TransactionalFileSystem({
        fileSystem,
        libFolderPath: undefined,
        skipLoadingLibFiles: false,
      });
      const resolver = new TsConfigResolver(
        fileSystemWrapper,
        fileSystemWrapper.getStandardizedAbsolutePath(tsConfigPath),
        "utf-8",
      );
      return resolver.getProjectReferences();
    }

    it("should return undefined when there are no references", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/tsconfig.json", `{ "compilerOptions": {} }`);
      expect(getProjectReferences(fs)).to.be.undefined;
    });

    it("should return undefined when references is empty", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/tsconfig.json", `{ "references": [] }`);
      expect(getProjectReferences(fs)).to.be.undefined;
    });

    it("should resolve directory and explicit config file reference paths relative to the tsconfig directory", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "/packages/app/tsconfig.json",
        JSON.stringify({
          references: [
            { path: "../lib" },
            { path: "../shared/tsconfig.shared.json", circular: true },
          ],
        }),
      );
      expect(getProjectReferences(fs, "/packages/app/tsconfig.json")).to.deep.equal([
        {
          path: "/packages/lib",
          originalPath: "../lib",
          prepend: undefined,
          circular: undefined,
        },
        {
          path: "/packages/shared/tsconfig.shared.json",
          originalPath: "../shared/tsconfig.shared.json",
          prepend: undefined,
          circular: true,
        },
      ]);
    });

    it("should memoize the returned project references", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/tsconfig.json", JSON.stringify({ references: [{ path: "./sub" }] }));
      const resolver = getResolver(fs);
      expect(resolver.getProjectReferences()).to.equal(resolver.getProjectReferences());
    });
  });

  describe(nameof<TsConfigResolver>("getPaths"), () => {
    function getPaths(fileSystem: FileSystemHost) {
      return getResolver(fileSystem).getPaths();
    }

    function doTest(fileSystem: FileSystemHost, expectedPaths: { files: string[]; dirs: string[] }) {
      expect(getPaths(fileSystem)).to.deep.equal({
        filePaths: expectedPaths.files.sort(),
        directoryPaths: expectedPaths.dirs.sort(),
      });
    }

    it("should get the file paths when there are none", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "compilerOptions": { "rootDir": "test", "target": "ES5" } }`);
      doTest(fs, {
        files: [],
        dirs: ["/"],
      });
    });

    it("should add the files from tsconfig.json when there are no options", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ }`);
      fs.writeFileSync("/otherFile.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      doTest(fs, {
        files: ["/otherFile.ts", "/test/file.ts"],
        dirs: ["/", "/test"],
      });
    });

    it("should add the files from tsconfig.json, but exclude the outDir", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "compilerOptions": { "outDir": "test2" } }`);
      fs.writeFileSync("/otherFile.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test2/file2.ts", "");
      doTest(fs, {
        files: ["/otherFile.ts", "/test/file.ts"],
        dirs: ["/", "/test"],
      });
    });

    it("should add the files from tsconfig.json, but exclude the specified exclude", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "exclude": ["test2"] }`);
      fs.writeFileSync("/otherFile.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test2/file2.ts", "");
      doTest(fs, {
        files: ["/otherFile.ts", "/test/file.ts"],
        dirs: ["/", "/test"],
      });
    });

    it("should get include files when an exclude is also specified", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "tsconfig.json",
        `{
              "compilerOptions": {},
              "include": [ "./src" ],
              "exclude": [ "./src/file2.ts" ]
            }`,
      );
      fs.writeFileSync("/src/file1.ts", "");
      fs.writeFileSync("/src/file2.ts", "");
      doTest(fs, {
        files: ["/src/file1.ts"],
        dirs: ["/src"],
      });
    });

    it("should add the files from tsconfig.json, but only include the specified include", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "include": ["test2"] }`);
      fs.writeFileSync("/otherFile.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test2/file2.ts", "");
      doTest(fs, {
        files: ["/test2/file2.ts"],
        dirs: ["/test2"],
      });
    });

    it("should add the files from tsconfig.json when using include", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/tsconfig.json", `{ "include": ["./test"] }`);
      fs.writeFileSync("/otherFile.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test/test2/file2.ts", "");
      doTest(fs, {
        files: ["/test/file.ts", "/test/test2/file2.ts"],
        dirs: ["/test", "/test/test2"],
      });
    });

    it("should add the files from tsconfig.json when using multiple includes", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "include": ["/test/test1", "/test/test2"] }`);
      fs.writeFileSync("/file.ts", "");
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test/test1/file1.ts", "");
      fs.writeFileSync("/test/test2/file2.ts", "");
      fs.writeFileSync("/test/test2/sub/file3.ts", "");
      doTest(fs, {
        files: ["/test/test1/file1.ts", "/test/test2/file2.ts", "/test/test2/sub/file3.ts"],
        dirs: ["/test/test1", "/test/test2", "/test/test2/sub"],
      });
    });

    it(`should get files in the "files" array`, () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "tsconfig.json",
        `{
              "compilerOptions": { },
              "files": [ "./file1.ts", "./file2.ts", "./subDir/file4.ts" ]
            }`,
      );
      fs.writeFileSync("/file1.ts", "");
      fs.writeFileSync("/file2.ts", "");
      fs.writeFileSync("/file3.ts", "");
      fs.writeFileSync("/subDir/file4.ts", "");
      doTest(fs, {
        files: ["/file1.ts", "/file2.ts", "/subDir/file4.ts"],
        dirs: [
          "/",
          "/subDir",
        ],
      });
    });

    it("should get root dir files when it's also specified as an include", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "tsconfig.json",
        `{
              "compilerOptions": { "rootDir": "./src" },
              "include": [ "./src" ]
            }`,
      );
      fs.writeFileSync("/src/file1.ts", "");
      fs.writeFileSync("/src/file2.ts", "");
      doTest(fs, {
        files: ["/src/file1.ts", "/src/file2.ts"],
        dirs: ["/src"],
      });
    });

    it(`should parse "files" absolutely`, () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync(
        "tsconfig.json",
        `{
              "compilerOptions": {"rootDirs": ["/test/test1", "/test/test2"] },
              "files": [ "./file1.ts", "./file2.ts" ]
            }`,
      );
      // these files will be ignored because they aren't properly specified in "files"
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test/test1/file1.ts", "");
      fs.writeFileSync("/test/test2/file2.ts", "");
      doTest(fs, {
        files: [],
        dirs: [],
      });
    });

    it("should add the include from the base tsconfig.json when using extends", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "extends": "./base", "compilerOptions": { } }`);
      fs.writeFileSync("base.json", `{ "include": ["/test"] }`);
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test2/file2.ts", "");
      doTest(fs, {
        files: ["/test/file.ts"],
        dirs: ["/test"],
      });
    });

    it("should overwrite the include from the base tsconfig.json when using extends", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("tsconfig.json", `{ "extends": "./base", "include": ["/test2"] }`);
      fs.writeFileSync("base.json", `{ "include": ["/test"] }`);
      fs.writeFileSync("/test/file.ts", "");
      fs.writeFileSync("/test2/file2.ts", "");
      doTest(fs, {
        files: ["/test2/file2.ts"],
        dirs: ["/test2"],
      });
    });
  });
});
