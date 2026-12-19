import typescript from "@rollup/plugin-typescript";
const isDeno = process.env.BUILD === "deno";
const outputFolder = isDeno ? "./dist-deno" : "./dist";

export default {
  input: "./src/main.ts",
  external: [
    "code-block-writer",
    "@ts-morph/common",
  ],
  output: {
    file: outputFolder + "/ts-morph.js",
    format: "es",
  },
  plugins: [
    typescript({
      tsconfig: "tsconfig.rollup.json",
      outDir: outputFolder,
    }),
  ],
};
