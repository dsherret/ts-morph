import { expect } from "chai";
import { ResolutionHosts } from "../../compiler";
import { InMemoryFileSystemHost, TransactionalFileSystem } from "../../fileSystem";
import { ts } from "../../typescript";

describe("ResolutionHosts", () => {
  describe("deno", () => {
    it("should preserve 1-to-1 positional undefined entries for unresolved modules", () => {
      const fs = new InMemoryFileSystemHost();
      fs.writeFileSync("/existing.ts", "export const a = 1;");
      const tfs = new TransactionalFileSystem({ fileSystem: fs, skipLoadingLibFiles: true, libFolderPath: undefined });
      const moduleResolutionHost: ts.ModuleResolutionHost = {
        fileExists: fileName => tfs.fileExistsSync(tfs.getStandardizedAbsolutePath(fileName)),
        readFile: fileName => tfs.readFileIfExistsSync(tfs.getStandardizedAbsolutePath(fileName), "utf-8"),
      };

      const host = ResolutionHosts.deno(moduleResolutionHost, () => ({}));
      const results = host.resolveModuleNames!(
        ["./missing1.ts", "./existing.ts", "./missing2.ts"],
        "/main.ts",
        undefined,
        undefined,
        {},
      );

      expect(results.length).to.equal(3);
      expect(results[0]).to.be.undefined;
      expect(results[1]?.resolvedFileName).to.equal("/existing.ts");
      expect(results[2]).to.be.undefined;
    });
  });
});
