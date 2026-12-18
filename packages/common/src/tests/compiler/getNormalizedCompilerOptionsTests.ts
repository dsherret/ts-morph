import { expect } from "chai";
import { getNormalizedCompilerOptions } from "../../compiler";
import { InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";

describe("getNormalizedCompilerOptions", () => {
  function getFileSystem(cwd = "/") {
    const fileSystem = new InMemoryFileSystemHost();
    fileSystem.getCurrentDirectory = () => cwd;
    return new TransactionalFileSystem({
      fileSystem,
      libFolderPath: undefined,
      skipLoadingLibFiles: true,
    });
  }

  it("should return the same object when no relative baseUrl or pathsBasePath is present", () => {
    const fs = getFileSystem("/repo");
    const options = { baseUrl: "/repo/src", pathsBasePath: "/repo/src", allowJs: true };
    expect(getNormalizedCompilerOptions(options, fs)).to.equal(options);
  });

  it("should resolve relative baseUrl and pathsBasePath against the current working directory", () => {
    const fs = getFileSystem("/repo");
    const options = { baseUrl: "./src", pathsBasePath: "sub", paths: { "vs/*": ["./vs/*"] } };
    expect(getNormalizedCompilerOptions(options, fs)).to.deep.equal({
      baseUrl: "/repo/src",
      pathsBasePath: "/repo/sub",
      paths: { "vs/*": ["./vs/*"] },
    });
    expect(options.baseUrl).to.equal("./src");
  });

  it("should resolve relative baseUrl and pathsBasePath against the configFilePath directory", () => {
    const fs = getFileSystem("/other");
    const options = {
      configFilePath: "/repo/src/tsconfig.json",
      baseUrl: ".",
      pathsBasePath: "./custom",
      paths: { "vs/*": ["./vs/*"] },
    };
    expect(getNormalizedCompilerOptions(options, fs)).to.deep.equal({
      configFilePath: "/repo/src/tsconfig.json",
      baseUrl: "/repo/src",
      pathsBasePath: "/repo/src/custom",
      paths: { "vs/*": ["./vs/*"] },
    });
  });
});
