import { errors } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import * as path from "path";
import {
  ArgumentError,
  ArgumentNullOrWhitespaceError,
  ArgumentOutOfRangeError,
  ArgumentTypeError,
  BaseError,
  DirectoryNotFoundError,
  FileNotFoundError,
  InMemoryFileSystemHost,
  InvalidOperationError,
  NotImplementedError,
  NotSupportedError,
  PathNotFoundError,
  Project,
  StandardizedFilePath,
} from "../../main";

describe("tests for issue #1552", () => {
  it("should export error classes as values and types from main", () => {
    const filePath = "/missing.ts" as StandardizedFilePath;
    const error: FileNotFoundError = new FileNotFoundError(filePath);
    expect(error).to.be.instanceOf(errors.FileNotFoundError);
    expect(error).to.be.instanceOf(FileNotFoundError);
    expect(error).to.be.instanceOf(PathNotFoundError);
    expect(error).to.be.instanceOf(BaseError);

    assert<IsExact<ArgumentError, errors.ArgumentError>>(true);
    assert<IsExact<ArgumentNullOrWhitespaceError, errors.ArgumentNullOrWhitespaceError>>(true);
    assert<IsExact<ArgumentOutOfRangeError, errors.ArgumentOutOfRangeError>>(true);
    assert<IsExact<ArgumentTypeError, errors.ArgumentTypeError>>(true);
    assert<IsExact<BaseError, errors.BaseError>>(true);
    assert<IsExact<DirectoryNotFoundError, errors.DirectoryNotFoundError>>(true);
    assert<IsExact<FileNotFoundError, errors.FileNotFoundError>>(true);
    assert<IsExact<InvalidOperationError, errors.InvalidOperationError>>(true);
    assert<IsExact<NotImplementedError, errors.NotImplementedError>>(true);
    assert<IsExact<NotSupportedError, errors.NotSupportedError>>(true);
    assert<IsExact<PathNotFoundError, errors.PathNotFoundError>>(true);

    expect(ArgumentError).to.equal(errors.ArgumentError);
    expect(ArgumentNullOrWhitespaceError).to.equal(errors.ArgumentNullOrWhitespaceError);
    expect(ArgumentOutOfRangeError).to.equal(errors.ArgumentOutOfRangeError);
    expect(ArgumentTypeError).to.equal(errors.ArgumentTypeError);
    expect(DirectoryNotFoundError).to.equal(errors.DirectoryNotFoundError);
    expect(InvalidOperationError).to.equal(errors.InvalidOperationError);
    expect(NotImplementedError).to.equal(errors.NotImplementedError);
    expect(NotSupportedError).to.equal(errors.NotSupportedError);
  });

  it("should allow custom FileSystemHost implementations to throw exported FileNotFoundError", () => {
    class CustomFileSystemHost extends InMemoryFileSystemHost {
      override readFileSync(filePath: string): string {
        throw new FileNotFoundError(filePath as StandardizedFilePath);
      }

      override async readFile(filePath: string): Promise<string> {
        throw new FileNotFoundError(filePath as StandardizedFilePath);
      }
    }

    const project = new Project({ fileSystem: new CustomFileSystemHost() });
    expect(project.addSourceFileAtPathIfExists("/missing.ts")).to.be.undefined;
  });

  it("should export error classes in the generated ts-morph.d.ts file", () => {
    const project = new Project({ skipAddingFilesFromTsConfig: true });
    // @ts-ignore
    const declFilePath = path.join(import.meta.dirname, "../../../lib/ts-morph.d.ts");
    const declFile = project.addSourceFileAtPath(declFilePath);
    const exportedDeclarations = declFile.getExportedDeclarations();

    const expectedErrorNames = [
      "ArgumentError",
      "ArgumentNullOrWhitespaceError",
      "ArgumentOutOfRangeError",
      "ArgumentTypeError",
      "BaseError",
      "DirectoryNotFoundError",
      "FileNotFoundError",
      "InvalidOperationError",
      "NotImplementedError",
      "NotSupportedError",
      "PathNotFoundError",
    ];

    for (const errorName of expectedErrorNames) {
      const decls = exportedDeclarations.get(errorName);
      expect(decls, `Expected ${errorName} to be exported`).to.not.be.undefined;
      expect(decls!.length).to.equal(2);
    }
  });
});
