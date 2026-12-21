import { errors, ModuleKind, nameof, ResolutionMode, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { FileReference } from "../../../../../compiler";
import { ResolutionMode as MainResolutionMode } from "../../../../../main";
import { getInfoFromText } from "../../../testHelpers";

describe("FileReference", () => {
  describe(nameof<FileReference>("getFileName"), () => {
    it("should get the referenced file name", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference path="./a.d.ts" />\n`
          + `/// <reference types="foo" />\n`
          + `/// <reference lib="es2020" />`,
      );
      expect(sourceFile.getPathReferenceDirectives()[0].getFileName()).to.equal("./a.d.ts");
      expect(sourceFile.getTypeReferenceDirectives()[0].getFileName()).to.equal("foo");
      expect(sourceFile.getLibReferenceDirectives()[0].getFileName()).to.equal("es2020");
    });
  });

  describe(nameof<FileReference>("getResolutionMode"), () => {
    it("should get ESNext for resolution-mode='import'", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" resolution-mode="import" preserve="true" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      const resolutionMode = directive.getResolutionMode();
      assert<IsExact<typeof resolutionMode, ResolutionMode>>(true);
      assert<IsExact<MainResolutionMode, ts.ResolutionMode>>(true);
      expect(resolutionMode).to.equal(ModuleKind.ESNext);
    });

    it("should get CommonJS for resolution-mode='require'", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" resolution-mode="require" preserve="false" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      expect(directive.getResolutionMode()).to.equal(ModuleKind.CommonJS);
    });

    it("should get undefined when resolution-mode is not specified", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference types="foo" />\n`
          + `/// <reference path="./a.d.ts" />\n`
          + `/// <reference lib="es2020" />`,
      );
      expect(sourceFile.getTypeReferenceDirectives()[0].getResolutionMode()).to.be.undefined;
      expect(sourceFile.getPathReferenceDirectives()[0].getResolutionMode()).to.be.undefined;
      expect(sourceFile.getLibReferenceDirectives()[0].getResolutionMode()).to.be.undefined;
    });

    it("should throw when forgotten", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" resolution-mode="import" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      sourceFile.replaceWithText("");
      expect(() => directive.getResolutionMode()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<FileReference>("getResolutionModeOrThrow"), () => {
    it("should return the resolution mode when specified", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference types="foo" resolution-mode="import" />\n`
          + `/// <reference types="bar" resolution-mode="require" />`,
      );
      const [importRef, requireRef] = sourceFile.getTypeReferenceDirectives();
      const importMode = importRef.getResolutionModeOrThrow();
      assert<IsExact<typeof importMode, ModuleKind.ESNext | ModuleKind.CommonJS>>(true);
      expect(importMode).to.equal(ModuleKind.ESNext);
      expect(requireRef.getResolutionModeOrThrow()).to.equal(ModuleKind.CommonJS);
    });

    it("should throw with default or custom message when resolution-mode is not specified", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      expect(() => directive.getResolutionModeOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find a resolution mode on the file reference.");
      expect(() => directive.getResolutionModeOrThrow("Custom mode error"))
        .to.throw(errors.InvalidOperationError, "Custom mode error");
      expect(() => directive.getResolutionModeOrThrow(() => "Custom lazy mode error"))
        .to.throw(errors.InvalidOperationError, "Custom lazy mode error");
    });

    it("should throw when forgotten", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" resolution-mode="import" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      sourceFile.replaceWithText("");
      expect(() => directive.getResolutionModeOrThrow()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<FileReference>("isPreserved"), () => {
    it("should return true when preserve='true' is specified", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference types="foo" resolution-mode="import" preserve="true" />\n`
          + `/// <reference path="./a.d.ts" preserve="true" />\n`
          + `/// <reference lib="es2020" preserve="true" />`,
      );
      const typePreserved = sourceFile.getTypeReferenceDirectives()[0].isPreserved();
      assert<IsExact<typeof typePreserved, boolean>>(true);
      expect(typePreserved).to.be.true;
      expect(sourceFile.getPathReferenceDirectives()[0].isPreserved()).to.be.true;
      expect(sourceFile.getLibReferenceDirectives()[0].isPreserved()).to.be.true;
    });

    it("should return false when preserve='false' or omitted", () => {
      const { sourceFile } = getInfoFromText(
        `/// <reference types="foo" resolution-mode="require" preserve="false" />\n`
          + `/// <reference types="bar" />\n`
          + `/// <reference path="./a.d.ts" preserve="false" />\n`
          + `/// <reference path="./b.d.ts" />\n`
          + `/// <reference lib="es2020" preserve="false" />\n`
          + `/// <reference lib="dom" />`,
      );
      expect(sourceFile.getTypeReferenceDirectives().map(d => d.isPreserved())).to.deep.equal([false, false]);
      expect(sourceFile.getPathReferenceDirectives().map(d => d.isPreserved())).to.deep.equal([false, false]);
      expect(sourceFile.getLibReferenceDirectives().map(d => d.isPreserved())).to.deep.equal([false, false]);
    });

    it("should throw when forgotten", () => {
      const { sourceFile } = getInfoFromText(`/// <reference types="foo" preserve="true" />`);
      const directive = sourceFile.getTypeReferenceDirectives()[0];
      sourceFile.replaceWithText("");
      expect(() => directive.isPreserved()).to.throw(errors.InvalidOperationError);
    });
  });
});
