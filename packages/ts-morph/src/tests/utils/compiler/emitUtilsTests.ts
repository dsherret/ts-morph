import { StandardizedFilePath } from "@ts-morph/common";
import { expect } from "chai";
import {
  decodeBase64Utf8,
  encodeBase64Utf8,
  isDtsMapOutputFile,
  isDtsOutputFile,
  isJsMapOutputFile,
  isJsonOutputFile,
  isJsOutputFile,
  isUrlOrAbsolutePath,
  updateInlineSourceMapSources,
  updateSourceMapSources,
} from "../../../utils";

describe("emitUtils", () => {
  describe("output file predicates", () => {
    it("should identify JavaScript output files", () => {
      expect(isJsOutputFile("/dir/file.js")).to.be.true;
      expect(isJsOutputFile("/dir/file.mjs")).to.be.true;
      expect(isJsOutputFile("/dir/file.cjs")).to.be.true;
      expect(isJsOutputFile("/dir/file.jsx")).to.be.true;
      expect(isJsOutputFile("/dir/file.JS")).to.be.true;

      expect(isJsOutputFile("/dir/file.js.map")).to.be.false;
      expect(isJsOutputFile("/dir/file.ts")).to.be.false;
      expect(isJsOutputFile("/dir/file.d.ts")).to.be.false;
      expect(isJsOutputFile("/dir/file.json")).to.be.false;
    });

    it("should identify JSON output files", () => {
      expect(isJsonOutputFile("/dir/data.json")).to.be.true;
      expect(isJsonOutputFile("/dir/data.JSON")).to.be.true;

      expect(isJsonOutputFile("/dir/data.d.json.ts")).to.be.false;
      expect(isJsonOutputFile("/dir/data.js")).to.be.false;
    });

    it("should identify JavaScript source map output files", () => {
      expect(isJsMapOutputFile("/dir/file.js.map")).to.be.true;
      expect(isJsMapOutputFile("/dir/file.mjs.map")).to.be.true;
      expect(isJsMapOutputFile("/dir/file.cjs.map")).to.be.true;
      expect(isJsMapOutputFile("/dir/file.jsx.map")).to.be.true;

      expect(isJsMapOutputFile("/dir/file.js")).to.be.false;
      expect(isJsMapOutputFile("/dir/file.d.ts.map")).to.be.false;
    });

    it("should identify declaration output files", () => {
      expect(isDtsOutputFile("/dir/file.d.ts")).to.be.true;
      expect(isDtsOutputFile("/dir/file.d.mts")).to.be.true;
      expect(isDtsOutputFile("/dir/file.d.cts")).to.be.true;
      expect(isDtsOutputFile("/dir/data.d.json.ts")).to.be.true;

      expect(isDtsOutputFile("/dir/file.ts")).to.be.false;
      expect(isDtsOutputFile("/dir/file.d.ts.map")).to.be.false;
    });

    it("should identify declaration map output files", () => {
      expect(isDtsMapOutputFile("/dir/file.d.ts.map")).to.be.true;
      expect(isDtsMapOutputFile("/dir/file.d.mts.map")).to.be.true;
      expect(isDtsMapOutputFile("/dir/file.d.cts.map")).to.be.true;
      expect(isDtsMapOutputFile("/dir/data.d.json.ts.map")).to.be.true;

      expect(isDtsMapOutputFile("/dir/file.d.ts")).to.be.false;
      expect(isDtsMapOutputFile("/dir/file.js.map")).to.be.false;
    });
  });

  describe("isUrlOrAbsolutePath", () => {
    it("should identify URLs and absolute paths", () => {
      expect(isUrlOrAbsolutePath("/abs/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("C:/abs/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("http://example.com/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("https://example.com/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("file:///abs/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("webpack:///src/file.ts")).to.be.true;
      expect(isUrlOrAbsolutePath("data:application/json;base64,e30=")).to.be.true;

      expect(isUrlOrAbsolutePath("file.ts")).to.be.false;
      expect(isUrlOrAbsolutePath("./file.ts")).to.be.false;
      expect(isUrlOrAbsolutePath("../file.ts")).to.be.false;
    });
  });

  describe("updateSourceMapSources", () => {
    it("should rewrite relative sources when relocated to a different directory", () => {
      const sourceMap = JSON.stringify({
        version: 3,
        file: "file.js",
        sources: ["file.ts", "../shared.ts", "https://example.com/ext.ts", "/abs/file.ts", ""],
      });

      const updated = updateSourceMapSources(
        sourceMap,
        "/project/src/file.js.map" as StandardizedFilePath,
        "/project/dist/nested/file.js.map" as StandardizedFilePath,
      );

      expect(JSON.parse(updated).sources).to.deep.equal([
        "../../src/file.ts",
        "../../shared.ts",
        "https://example.com/ext.ts",
        "/abs/file.ts",
        "",
      ]);
    });

    it("should return the original text when the directory has not changed", () => {
      const sourceMap = JSON.stringify({ version: 3, sources: ["file.ts"] });
      const result = updateSourceMapSources(
        sourceMap,
        "/project/a.js.map" as StandardizedFilePath,
        "/project/b.js.map" as StandardizedFilePath,
      );
      expect(result).to.equal(sourceMap);
    });

    it("should return the original text for invalid JSON, non-objects, missing sources, or non-empty sourceRoot", () => {
      const original = "/project/file.js.map" as StandardizedFilePath;
      const relocated = "/project/dist/file.js.map" as StandardizedFilePath;

      expect(updateSourceMapSources("not json", original, relocated)).to.equal("not json");
      expect(updateSourceMapSources("null", original, relocated)).to.equal("null");
      expect(updateSourceMapSources(JSON.stringify({ version: 3 }), original, relocated)).to.equal(JSON.stringify({ version: 3 }));

      const withSourceRoot = JSON.stringify({ version: 3, sourceRoot: "https://example.com/", sources: ["file.ts"] });
      expect(updateSourceMapSources(withSourceRoot, original, relocated)).to.equal(withSourceRoot);
    });

    it("should return the original text when no sources change", () => {
      const sourceMap = JSON.stringify({
        version: 3,
        sources: ["https://example.com/ext.ts", "/abs/file.ts", "", null],
      });
      const result = updateSourceMapSources(
        sourceMap,
        "/project/src/file.js.map" as StandardizedFilePath,
        "/project/dist/file.js.map" as StandardizedFilePath,
      );
      expect(result).to.equal(sourceMap);
    });
  });

  describe("updateInlineSourceMapSources", () => {
    it("should rewrite sources inside an inline base64 source map with UTF-8 paths", () => {
      const sourceMap = JSON.stringify({ version: 3, file: "café.js", sources: ["café-🚀.ts"] });
      const jsText = `export const x = 1;\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,${encodeBase64Utf8(sourceMap)}\n`;

      const updated = updateInlineSourceMapSources(
        jsText,
        "/project/src/café.js" as StandardizedFilePath,
        "/project/dist/café.js" as StandardizedFilePath,
      );

      const prefix = "export const x = 1;\n//# sourceMappingURL=data:application/json;charset=utf-8;base64,";
      expect(updated.startsWith(prefix)).to.be.true;
      expect(updated.endsWith("\n")).to.be.true;
      const decoded = JSON.parse(decodeBase64Utf8(updated.slice(prefix.length, -1)));
      expect(decoded.sources).to.deep.equal(["../src/café-🚀.ts"]);
    });

    it("should leave text unchanged when there is no inline source map or base64 is invalid", () => {
      const original = "/project/file.js" as StandardizedFilePath;
      const relocated = "/project/dist/file.js" as StandardizedFilePath;

      const noMap = "export const x = 1;\n";
      expect(updateInlineSourceMapSources(noMap, original, relocated)).to.equal(noMap);

      const malformedComment = "export const x = 1;\n//# sourceMappingURL=data:application/json;base64,!!!invalid!!!\n";
      expect(updateInlineSourceMapSources(malformedComment, original, relocated)).to.equal(malformedComment);

      // base64-alphabet payload with invalid length matches the regex and fails inside atob
      const badBase64Payload = "abcde";
      expect(() => decodeBase64Utf8(badBase64Payload)).to.throw();
      const badBase64 = `export const x = 1;\n//# sourceMappingURL=data:application/json;base64,${badBase64Payload}\n`;
      expect(updateInlineSourceMapSources(badBase64, original, relocated)).to.equal(badBase64);
    });
  });
});
