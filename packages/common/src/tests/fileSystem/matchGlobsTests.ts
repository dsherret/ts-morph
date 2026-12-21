import { expect } from "chai";
import { matchGlobs } from "../../fileSystem";

describe("matchGlobs", () => {
  it("should match positive and negated globs in order and deduplicate results", () => {
    const paths = [
      "/workspace/packages/pkg-0/src/index.ts",
      "/workspace/packages/pkg-0/src/index.ts",
      "/workspace/packages/pkg-0/src/index.test.ts",
      "/workspace/packages/pkg-9/src/index.ts",
      "/workspace/packages/pkg-1/src/sub/util.ts",
      "/workspace/packages/pkg-1/src/.hidden.ts",
      "/workspace/packages/.git/src/file.ts",
    ];

    expect(matchGlobs(paths, ["**/src/**/*.ts", "!**/pkg-9/**", "!**/*.test.ts"], "/workspace")).to.deep.equal([
      "/workspace/packages/pkg-0/src/index.ts",
      "/workspace/packages/pkg-1/src/sub/util.ts",
    ]);

    // re-including after a negation
    expect(matchGlobs(paths, ["**/src/**/*.ts", "!**/*.test.ts", "**/index.test.ts"], "/workspace")).to.deep.equal([
      "/workspace/packages/pkg-0/src/index.ts",
      "/workspace/packages/pkg-0/src/index.test.ts",
      "/workspace/packages/pkg-9/src/index.ts",
      "/workspace/packages/pkg-1/src/sub/util.ts",
    ]);
  });

  it("should match minimatch semantics for trailing globstars, dot files, braces, and extglobs", () => {
    const paths = [
      "/workspace/pkg",
      "/workspace/pkg/a.ts",
      "/workspace/pkg/a.tsx",
      "/workspace/pkg/a.js",
      "/workspace/pkg/.hidden/b.ts",
      "/workspace/pkg/sub/c.ts",
    ];

    // trailing ** requires at least one segment after the directory
    expect(matchGlobs(paths, "/workspace/pkg/**", "/workspace")).to.deep.equal([
      "/workspace/pkg/a.ts",
      "/workspace/pkg/a.tsx",
      "/workspace/pkg/a.js",
      "/workspace/pkg/sub/c.ts",
    ]);

    // brace expansion fallback
    expect(matchGlobs(paths, "/workspace/pkg/*.{ts,tsx}", "/workspace")).to.deep.equal([
      "/workspace/pkg/a.ts",
      "/workspace/pkg/a.tsx",
    ]);

    // explicit dot segment matching
    expect(matchGlobs(paths, "/workspace/pkg/.hidden/*.ts", "/workspace")).to.deep.equal([
      "/workspace/pkg/.hidden/b.ts",
    ]);

    // all-negated or empty patterns return empty array
    expect(matchGlobs(paths, ["!**/*.ts"], "/workspace")).to.deep.equal([]);
    expect(matchGlobs(paths, [], "/workspace")).to.deep.equal([]);
    expect(matchGlobs([], ["**/*.ts"], "/workspace")).to.deep.equal([]);
  });

  it("should handle more than 256 distinct patterns without stale matches", () => {
    for (let i = 0; i < 300; i++) {
      const target = `/workspace/dir-${i}/file-${i}.ts`;
      const other = `/workspace/dir-${i}/other.js`;
      expect(matchGlobs([target, other], `**/dir-${i}/*.ts`, "/workspace")).to.deep.equal([target]);
    }
  });

  it("should match minimatch semantics for dot segments, leading-dot wildcards, and astral characters", () => {
    expect(matchGlobs(["/a/./b.ts", "/a/x/../b.ts"], "/a/*.ts", "/")).to.deep.equal([]);
    expect(matchGlobs(["/a/./b.ts"], "/a/b.ts", "/")).to.deep.equal([]);
    expect(matchGlobs(["/a/./b.ts", "/a/b.ts"], "/a/./*.ts", "/")).to.deep.equal(["/a/./b.ts"]);
    expect(matchGlobs(["/a/.", "/a/..", "/a/.env"], "/a/.*", "/")).to.deep.equal(["/a/.env"]);
    expect(matchGlobs(["/a/.", "/a/..", "/a/.a"], "/a/.?", "/")).to.deep.equal(["/a/.a"]);
    expect(matchGlobs(["/😀", "/a"], "/?", "/")).to.deep.equal(["/😀", "/a"]);
    expect(matchGlobs(["/😀", "/ab"], "/??", "/")).to.deep.equal(["/ab"]);
    expect(matchGlobs(["/a😀b", "/ab"], "/*?b", "/")).to.deep.equal(["/a😀b", "/ab"]);
  });
});
