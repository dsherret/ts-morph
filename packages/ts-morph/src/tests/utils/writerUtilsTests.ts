import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { WritePropertyNameOptions, WriterUtils } from "../../utils";

describe("WriterUtils", () => {
  describe(nameof(WriterUtils, "getLastCharactersToPos"), () => {
    it("should get the last characters to the provided position when at the start", () => {
      const writer = new CodeBlockWriter();
      writer.write("0123");
      expect(WriterUtils.getLastCharactersToPos(writer, 0)).to.equal("0123");
    });

    it("should get the last characters to the provided position when in the middle", () => {
      const writer = new CodeBlockWriter();
      writer.write("0123");
      expect(WriterUtils.getLastCharactersToPos(writer, 2)).to.equal("23");
    });

    it("should get the last characters to the provided position when at the end", () => {
      const writer = new CodeBlockWriter();
      writer.write("0123");
      expect(WriterUtils.getLastCharactersToPos(writer, 4)).to.equal("");
    });
  });

  describe(nameof(WriterUtils, "writePropertyName"), () => {
    function doTest(text: string, expected: string, options?: WritePropertyNameOptions & { useSingleQuote?: boolean }) {
      const writer = new CodeBlockWriter({ useSingleQuote: options?.useSingleQuote });
      WriterUtils.writePropertyName(writer, text, options);
      expect(writer.toString()).to.equal(expected);
    }

    it("should not quote valid identifiers", () => {
      for (const name of ["foo", "_foo", "$foo", "Foo123", "café", "π", "𐐀", "\\u0061", "\\u{61}"])
        doTest(name, name);
    });

    it("should not quote keywords", () => {
      for (const name of ["default", "delete", "class", "return", "for", "in", "if", "true", "false", "null", "type", "async", "await", "get", "set"])
        doTest(name, name);
    });

    it("should not quote valid numeric literals", () => {
      for (const name of ["0", "123", "1.5", ".5", "1.", "0x10", "0b101", "0o77", "1e5", "1e+5", "1e-5", "1_000"])
        doTest(name, name);
    });

    it("should quote invalid numeric-like strings", () => {
      doTest("-1", `"-1"`);
      doTest("+1", `"+1"`);
      doTest("123abc", `"123abc"`);
      doTest("1.2.3", `"1.2.3"`);
      doTest("0123", `"0123"`);
      doTest("08", `"08"`);
      doTest("00", `"00"`);
      doTest("0x", `"0x"`);
      doTest("0b2", `"0b2"`);
      doTest("1e+", `"1e+"`);
      doTest("1__0", `"1__0"`);
      doTest("1_0_", `"1_0_"`);
      doTest("1n", `"1n"`);
      doTest("0n", `"0n"`);
    });

    it("should not quote already-quoted valid string literals", () => {
      for (const name of [`"foo"`, `'foo'`, `""`, `''`, `"a\\"b"`, `"a\\\\"`, `"quote-key"`, `'quote-key'`])
        doTest(name, name);
    });

    it("should quote malformed or multi-token quoted strings", () => {
      doTest(`"`, `"\\""`);
      doTest(`'`, `"'"`);
      doTest(`"foo`, `"\\"foo"`);
      doTest(`'a' + 'b'`, `"'a' + 'b'"`);
      doTest(`"a""b"`, `"\\"a\\"\\"b\\""`);
      doTest(`"a\\"`, `"\\"a\\\\\\""`);
      doTest("`foo`", "\"`foo`\"");
    });

    it("should not quote valid computed property names", () => {
      for (
        const name of [
          "[foo]",
          "[Symbol.iterator]",
          "[a + b]",
          `["foo"]`,
          `['foo']`,
          "[`foo_${bar}`]",
          "[0]",
          "[a[0]]",
          "[fn(1, 2)]",
          "[{ a: 1 }.a]",
          "[(1, 2)]",
          "[cond ? a : b]",
          "[a?.b ?? c]",
          "[/* ] */ foo]",
          `["a]b"]`,
          "[/]/]",
          "[a as const]",
          "[a satisfies string]",
          "[\n  a\n]",
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should quote invalid bracketed strings", () => {
      doTest("[]", `"[]"`);
      doTest("[ ]", `"[ ]"`);
      doTest("[invalid", `"[invalid"`);
      doTest("invalid]", `"invalid]"`);
      doTest("[a] + [b]", `"[a] + [b]"`);
      doTest("[a][b]", `"[a][b]"`);
      doTest("[a]]", `"[a]]"`);
      doTest("[[a]", `"[[a]"`);
      doTest("[a, b]", `"[a, b]"`);
      doTest("[1,2,3]", `"[1,2,3]"`);
      doTest("[object Object]", `"[object Object]"`);
      doTest("[key: string]", `"[key: string]"`);
      doTest("[a b]", `"[a b]"`);
      doTest("[a; b]", `"[a; b]"`);
      doTest("[return 1]", `"[return 1]"`);
      doTest("[a +]", `"[a +]"`);
      doTest("[...arr]", `"[...arr]"`);
      doTest("[a]: 1, [b]", `"[a]: 1, [b]"`);
      doTest("[foo] ", `"[foo] "`);
      doTest(" [foo]", `" [foo]"`);
    });

    it("should handle private identifiers based on allowPrivateIdentifier", () => {
      doTest("#foo", `"#foo"`);
      doTest("#foo", `"#foo"`, { allowPrivateIdentifier: false });
      doTest("#foo", "#foo", { allowPrivateIdentifier: true });
      doTest("#café", "#café", { allowPrivateIdentifier: true });
      doTest("#", `"#"`, { allowPrivateIdentifier: true });
      doTest("#123", `"#123"`, { allowPrivateIdentifier: true });
      doTest("#foo-bar", `"#foo-bar"`, { allowPrivateIdentifier: true });
      doTest("##foo", `"##foo"`, { allowPrivateIdentifier: true });
    });

    it("should quote non-identifier property names", () => {
      doTest("quote-key", `"quote-key"`);
      doTest("foo bar", `"foo bar"`);
      doTest("a.b", `"a.b"`);
      doTest("a/b", `"a/b"`);
      doTest("@foo", `"@foo"`);
      doTest("", `""`);
      doTest(" ", `" "`);
      doTest(" foo", `" foo"`);
      doTest("foo ", `"foo "`);
      doTest("//foo", `"//foo"`);
      doTest("/*a*/foo", `"/*a*/foo"`);
      doTest("\uFEFFfoo", `"\uFEFFfoo"`);
      doTest("\u2028foo", `"\u2028foo"`);
      doTest("foo\u2028", `"foo\u2028"`);
      doTest("\u2029foo", `"\u2029foo"`);
      doTest("foo\u2029", `"foo\u2029"`);
      doTest("\u0085foo", `"\u0085foo"`);
      doTest("foo\u0085", `"foo\u0085"`);
      doTest(`"foo"\u2028`, `"\\"foo\\"\u2028"`);
      doTest(`"foo"\u2029`, `"\\"foo\\"\u2029"`);
      doTest(`"foo"\u0085`, `"\\"foo\\"\u0085"`);
      doTest("#foo\u2028", `"#foo\u2028"`, { allowPrivateIdentifier: true });
      doTest("#foo\u2029", `"#foo\u2029"`, { allowPrivateIdentifier: true });
      doTest("#foo\u0085", `"#foo\u0085"`, { allowPrivateIdentifier: true });
    });

    it("should respect single quote writer setting", () => {
      doTest("quote-key", `'quote-key'`, { useSingleQuote: true });
      doTest("'a' + 'b'", `'\\'a\\' + \\'b\\''`, { useSingleQuote: true });
      doTest("", `''`, { useSingleQuote: true });
    });
  });

  describe(nameof(WriterUtils, "isValidStringLiteral"), () => {
    it("should return true for valid quoted string literals", () => {
      expect(WriterUtils.isValidStringLiteral(`"foo"`)).to.be.true;
      expect(WriterUtils.isValidStringLiteral(`'foo'`)).to.be.true;
      expect(WriterUtils.isValidStringLiteral(`""`)).to.be.true;
      expect(WriterUtils.isValidStringLiteral(`''`)).to.be.true;
      expect(WriterUtils.isValidStringLiteral(`"a\\"b"`)).to.be.true;
    });

    it("should return false for invalid or non-string-literal inputs", () => {
      expect(WriterUtils.isValidStringLiteral("")).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`'`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`'a' + 'b'`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"a""b"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"foo" `)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(` "foo"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`\u2028"foo"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"foo"\u2028`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`\u2029"foo"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"foo"\u2029`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`\u0085"foo"`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral(`"foo"\u0085`)).to.be.false;
      expect(WriterUtils.isValidStringLiteral("`foo`")).to.be.false;
      expect(WriterUtils.isValidStringLiteral("foo")).to.be.false;
    });
  });
});
