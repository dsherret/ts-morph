import { expect } from "chai";
import { InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";
import { getNormalizedCompilerOptions } from "../../tsgo";

describe("getNormalizedCompilerOptions", () => {
  function getFileSystem(cwd = "/") {
    const fileSystem = new InMemoryFileSystemHost();
    fileSystem.getCurrentDirectory = () => cwd;
    return new TransactionalFileSystem({
      fileSystem,
    });
  }

  it("should return the same object when no relative pathsBasePath is present", () => {
    const fs = getFileSystem("/repo");
    const options = { pathsBasePath: "/repo/src", allowJs: true };
    expect(getNormalizedCompilerOptions(options, fs)).to.equal(options);
  });

  it("should resolve relative pathsBasePath against the current working directory", () => {
    const fs = getFileSystem("/repo");
    const options = { pathsBasePath: "sub", paths: { "vs/*": ["./vs/*"] } };
    expect(getNormalizedCompilerOptions(options, fs)).to.deep.equal({
      pathsBasePath: "/repo/sub",
      paths: { "vs/*": ["./vs/*"] },
    });
    expect(options.pathsBasePath).to.equal("sub");
  });

  it("should resolve relative pathsBasePath against the configFilePath directory", () => {
    const fs = getFileSystem("/other");
    const options = {
      configFilePath: "/repo/src/tsconfig.json",
      pathsBasePath: "./custom",
      paths: { "vs/*": ["./vs/*"] },
    };
    expect(getNormalizedCompilerOptions(options, fs)).to.deep.equal({
      configFilePath: "/repo/src/tsconfig.json",
      pathsBasePath: "/repo/src/custom",
      paths: { "vs/*": ["./vs/*"] },
    });
  });

  it("should set pathsBasePath from a relative or absolute configFilePath when paths are provided without pathsBasePath", () => {
    const fs = getFileSystem("/repo");
    expect(getNormalizedCompilerOptions({
      configFilePath: "src/tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
    }, fs)).to.deep.equal({
      configFilePath: "src/tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
      pathsBasePath: "/repo/src",
    });

    expect(getNormalizedCompilerOptions({
      configFilePath: "/other/src/tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
    }, fs)).to.deep.equal({
      configFilePath: "/other/src/tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
      pathsBasePath: "/other/src",
    });
  });

  it("should normalize relative backslash pathsBasePath and configFilePath values", () => {
    const fs = getFileSystem("/repo");
    expect(getNormalizedCompilerOptions({
      pathsBasePath: ".\\custom",
      paths: { "vs/*": ["./vs/*"] },
    }, fs)).to.deep.equal({
      pathsBasePath: "/repo/custom",
      paths: { "vs/*": ["./vs/*"] },
    });

    expect(getNormalizedCompilerOptions({
      configFilePath: "src\\tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
    }, fs)).to.deep.equal({
      configFilePath: "src\\tsconfig.json",
      paths: { "vs/*": ["./vs/*"] },
      pathsBasePath: "/repo/src",
    });
  });
});
