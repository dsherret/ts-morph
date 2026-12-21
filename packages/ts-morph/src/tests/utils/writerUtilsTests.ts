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
      for (
        const name of [
          "foo",
          "_foo",
          "_1",
          "$foo",
          "Foo123",
          "café",
          "π",
          "𐐀",
          "a𐐀",
          "a\u200Cb",
          "a\u200Db",
          "\\u0061",
          "\\u{61}",
          "\\u{00000061}",
          "\\u{10400}",
          "a\\u0030",
          "foo\\u0061",
          "a\\u{200C}",
          "\\u0064o",
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should quote invalid unicode or escaped identifiers", () => {
      doTest("\u200Ca", `"\u200Ca"`);
      doTest("\u200Da", `"\u200Da"`);
      doTest("\uD800", `"\uD800"`);
      doTest("\uDC00", `"\uDC00"`);
      doTest("\\u0030", `"\\\\u0030"`);
      doTest("\\uD801\\uDC00", `"\\\\uD801\\\\uDC00"`);
      doTest("\\u{110000}", `"\\\\u{110000}"`);
      doTest("\\u{10000000000000000}", `"\\\\u{10000000000000000}"`);
      doTest("\\u{}", `"\\\\u{}"`);
      doTest("\\u{61", `"\\\\u{61"`);
      doTest("\\u006", `"\\\\u006"`);
      doTest("\\u006g", `"\\\\u006g"`);
      doTest("\\x61", `"\\\\x61"`);
      doTest("\\u0020", `"\\\\u0020"`);
      doTest("a\\u002D", `"a\\\\u002D"`);
    });

    it("should not quote keywords", () => {
      for (const name of ["default", "delete", "class", "return", "for", "in", "if", "true", "false", "null", "type", "async", "await", "get", "set"])
        doTest(name, name);
    });

    it("should not quote valid numeric literals", () => {
      for (
        const name of [
          "0",
          "123",
          "0.",
          "1.",
          "0.0",
          "0.5",
          "1.5",
          ".0",
          ".5",
          ".5_5",
          "0.0_1",
          "1_0.2_0",
          "0x0",
          "0x10",
          "0X1_f",
          "0xDEAD_beef",
          "0x0_1",
          "0b0",
          "0b101",
          "0B10_10",
          "0b0_1",
          "0o0",
          "0o77",
          "0O7_0",
          "0o0_7",
          "0e0",
          "0.e5",
          "1.e5",
          "1e5",
          "1E5",
          "1e+5",
          "1e-5",
          "1e00",
          "1e0_1",
          "1_0.2_0e+1_0",
          ".5e-2",
          "1_000",
          "1_000_000",
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should quote invalid numeric-like strings", () => {
      for (
        const name of [
          "-1",
          "+1",
          "-0",
          "+0",
          ".",
          "123abc",
          "1.2.3",
          "1..2",
          "0123",
          "01",
          "08",
          "09",
          "00",
          "00.5",
          "08.5",
          "00e1",
          "0_0",
          "0_1",
          "0x",
          "0X",
          "0x_1",
          "0x1_",
          "0x1__2",
          "0x1g",
          "0x1.5",
          "0x1p5",
          "0b",
          "0B",
          "0b2",
          "0b_1",
          "0b1_",
          "0b1__0",
          "0o",
          "0O",
          "0o8",
          "0o_1",
          "0o1_",
          "0o1__0",
          "._5",
          ".5_",
          ".e5",
          "1._5",
          "1_.5",
          "1.5_",
          "1_e5",
          "1e",
          "1e+",
          "1e-",
          "1e++1",
          "1e_5",
          "1e+_5",
          "1e5_",
          "1.5a",
          "1e5a",
          "1_",
          "1__0",
          "1_0_",
          "1n",
          "0n",
          "1_0n",
          "0x1n",
          "0b1n",
          "0o1n",
          "1.5n",
          "1e5n",
        ]
      ) {
        doTest(name, `"${name}"`);
      }
    });

    it("should not quote already-quoted valid string literals", () => {
      for (
        const name of [
          `"foo"`,
          `'foo'`,
          `""`,
          `''`,
          `"a\\"b"`,
          `"a\\\\"`,
          `"a\\\\\\""`,
          `"quote-key"`,
          `'quote-key'`,
          `"\\0"`,
          `"\\0a"`,
          `"\\x41"`,
          `"\\u0041"`,
          `"\\u{10FFFF}"`,
          `"a\\\nb"`,
          `"a\\\u2028b"`,
          `"a\u2028b"`,
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should quote malformed or multi-token quoted strings", () => {
      doTest(`"`, `"\\""`);
      doTest(`'`, `"'"`);
      doTest(`"foo`, `"\\"foo"`);
      doTest(`"foo'`, `"\\"foo'"`);
      doTest(`'a' + 'b'`, `"'a' + 'b'"`);
      doTest(`"a""b"`, `"\\"a\\"\\"b\\""`);
      doTest(`"a\\"`, `"\\"a\\\\\\""`);
      doTest(`"a\\\\\\"`, `"\\"a\\\\\\\\\\\\\\""`);
      doTest(`"\\x4"`, `"\\"\\\\x4\\""`);
      doTest(`"\\u004"`, `"\\"\\\\u004\\""`);
      doTest(`"\\u{110000}"`, `"\\"\\\\u{110000}\\""`);
      doTest(`"\\01"`, `"\\"\\\\01\\""`);
      doTest(`"\\8"`, `"\\"\\\\8\\""`);
      doTest("`foo`", "\"`foo`\"");
    });

    it("should not quote valid computed property names", () => {
      for (
        const name of [
          "[foo]",
          "[ foo ]",
          "[Symbol.iterator]",
          "[ Symbol . iterator ]",
          "[a.b.c]",
          "[a\n  .b]",
          "[obj.default]",
          "[obj.class]",
          "[café.π]",
          "[𐐀]",
          "[a𐐀]",
          "[a + b]",
          "[-1]",
          `["foo"]`,
          `['foo']`,
          `["a" + "b"]`,
          `["a]b" + c]`,
          `['a]b' + c]`,
          "[`foo_${bar}`]",
          "[`a]b`]",
          "[0]",
          "[0x10]",
          "[.5]",
          "[a[0]]",
          "[fn(1, 2)]",
          "[{ a: 1 }.a]",
          "[(1, 2)]",
          "[cond ? a : b]",
          "[a?.b ?? c]",
          "[/* ] */ foo]",
          "[// ]\nfoo]",
          "[foo // comment\n]",
          `["a]b"]`,
          "[/]/]",
          "[a as const]",
          "[a as [number, string]]",
          "[a satisfies string]",
          "[\n  a\n]",
          "[this]",
          "[this.a]",
          "[true]",
          "[false]",
          "[null]",
          "[super.a]",
          "[import.meta]",
          "[new.target]",
          "[let]",
          "[yield]",
          "[async]",
          "[await]",
          "[\\u0061]",
          "[a.\\u0064o]",
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should quote invalid bracketed strings", () => {
      doTest("[]", `"[]"`);
      doTest("[ ]", `"[ ]"`);
      doTest("[\t\n\r]", `"[\t\\n\\\n\r]"`);
      doTest("[foo", `"[foo"`);
      doTest("[invalid", `"[invalid"`);
      doTest("invalid]", `"invalid]"`);
      doTest("[a] + [b]", `"[a] + [b]"`);
      doTest("[a][b]", `"[a][b]"`);
      doTest("[a]]", `"[a]]"`);
      doTest("[[a]", `"[[a]"`);
      doTest("[(a]", `"[(a]"`);
      doTest("[a)]", `"[a)]"`);
      doTest("[{a]", `"[{a]"`);
      doTest("[a}]", `"[a}]"`);
      doTest(`[a] + "b"`, `"[a] + \\"b\\""`);
      doTest(`[a) + "("]`, `"[a) + \\"(\\"]"`);
      doTest("[a, b]", `"[a, b]"`);
      doTest("[1,2,3]", `"[1,2,3]"`);
      doTest("[object Object]", `"[object Object]"`);
      doTest("[key: string]", `"[key: string]"`);
      doTest("[a b]", `"[a b]"`);
      doTest("[a; b]", `"[a; b]"`);
      doTest("[a.]", `"[a.]"`);
      doTest("[.a]", `"[.a]"`);
      doTest("[a..b]", `"[a..b]"`);
      doTest("[a.1]", `"[a.1]"`);
      doTest("[a.?b]", `"[a.?b]"`);
      doTest("[a\\u0020b]", `"[a\\\\u0020b]"`);
      doTest("[class]", `"[class]"`);
      doTest("[class.a]", `"[class.a]"`);
      doTest("[return]", `"[return]"`);
      doTest("[do]", `"[do]"`);
      doTest("[default]", `"[default]"`);
      doTest("[super]", `"[super]"`);
      doTest("[import]", `"[import]"`);
      doTest("[new]", `"[new]"`);
      doTest("[\\u0064o]", `"[\\\\u0064o]"`);
      doTest("[\\u0063lass]", `"[\\\\u0063lass]"`);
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
      doTest("#𐐀", "#𐐀", { allowPrivateIdentifier: true });
      doTest("#a𐐀", "#a𐐀", { allowPrivateIdentifier: true });
      doTest("#\\u0061", "#\\u0061", { allowPrivateIdentifier: true });
      doTest("#\\u{61}", "#\\u{61}", { allowPrivateIdentifier: true });
      doTest("#do", "#do", { allowPrivateIdentifier: true });
      doTest("#default", "#default", { allowPrivateIdentifier: true });
      doTest("#a\u200Cb", "#a\u200Cb", { allowPrivateIdentifier: true });
      doTest("#", `"#"`, { allowPrivateIdentifier: true });
      doTest("#123", `"#123"`, { allowPrivateIdentifier: true });
      doTest("#foo-bar", `"#foo-bar"`, { allowPrivateIdentifier: true });
      doTest("##foo", `"##foo"`, { allowPrivateIdentifier: true });
      doTest("#!foo", `"#!foo"`, { allowPrivateIdentifier: true });
      doTest("#\\u0030", `"#\\\\u0030"`, { allowPrivateIdentifier: true });
      doTest("#\\u{110000}", `"#\\\\u{110000}"`, { allowPrivateIdentifier: true });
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

  describe(nameof(WriterUtils, "writeModuleExportName"), () => {
    function doTest(text: string, expected: string, options?: { useSingleQuote?: boolean }) {
      const writer = new CodeBlockWriter({ useSingleQuote: options?.useSingleQuote });
      WriterUtils.writeModuleExportName(writer, text);
      expect(writer.toString()).to.equal(expected);
    }

    it("should not quote valid identifiers", () => {
      for (const name of ["foo", "_foo", "$foo", "Foo123", "café", "π", "𐐀", "a𐐀", "a\u200Cb", "\\u0061", "\\u{61}", "\\u{10400}", "\\u0064o"])
        doTest(name, name);
    });

    it("should not quote keywords", () => {
      for (const name of ["default", "delete", "class", "return", "for", "in", "if", "true", "false", "null", "type", "async", "await", "get", "set"])
        doTest(name, name);
    });

    it("should not quote already-quoted valid string literals", () => {
      for (const name of [`"foo"`, `'foo'`, `""`, `''`, `"a\\"b"`, `"a\\\\"`, `"a-b"`, `'a-b'`, `"\\x41"`, `"\\u0041"`, `"\\u{10FFFF}"`])
        doTest(name, name);
    });

    it("should quote numeric literals, private identifiers, and computed property names", () => {
      doTest("0", `"0"`);
      doTest("123", `"123"`);
      doTest("1.5", `"1.5"`);
      doTest("0x10", `"0x10"`);
      doTest("1n", `"1n"`);
      doTest("#foo", `"#foo"`);
      doTest("#café", `"#café"`);
      doTest("[x]", `"[x]"`);
      doTest("[Symbol.iterator]", `"[Symbol.iterator]"`);
      doTest(`["foo"]`, `"[\\"foo\\"]"`);
    });

    it("should quote invalid or malformed names", () => {
      doTest("a-b", `"a-b"`);
      doTest("foo bar", `"foo bar"`);
      doTest("a.b", `"a.b"`);
      doTest("", `""`);
      doTest(" ", `" "`);
      doTest(" foo", `" foo"`);
      doTest("foo ", `"foo "`);
      doTest("foo\u2028", `"foo\u2028"`);
      doTest("\u0085foo", `"\u0085foo"`);
      doTest("\u200Ca", `"\u200Ca"`);
      doTest("\\uD801\\uDC00", `"\\\\uD801\\\\uDC00"`);
      doTest("\\u{110000}", `"\\\\u{110000}"`);
      doTest("\\u{10000000000000000}", `"\\\\u{10000000000000000}"`);
      doTest(`"`, `"\\""`);
      doTest(`'a' + 'b'`, `"'a' + 'b'"`);
      doTest(`"a""b"`, `"\\"a\\"\\"b\\""`);
      doTest(`"\\x4"`, `"\\"\\\\x4\\""`);
      doTest(`"\\u004"`, `"\\"\\\\u004\\""`);
      doTest(`"\\u{110000}"`, `"\\"\\\\u{110000}\\""`);
      doTest(`"\\01"`, `"\\"\\\\01\\""`);
      doTest(`"\\8"`, `"\\"\\\\8\\""`);
      doTest("`foo`", "\"`foo`\"");
      doTest(`"a" /* c */`, `"\\"a\\" /* c */"`);
      doTest("foo // bar", `"foo // bar"`);
      doTest("foo /* c */", `"foo /* c */"`);
      doTest(`"a"\n`, `"\\"a\\"\\n\\\n"`);
      doTest(`a" + "b`, `"a\\" + \\"b"`);
      doTest(`a\\nb`, `"a\\\\nb"`);
      doTest("foo\nbar", `"foo\\n\\\nbar"`);
    });

    it("should respect single quote writer setting", () => {
      doTest("a-b", `'a-b'`, { useSingleQuote: true });
      doTest("123", `'123'`, { useSingleQuote: true });
      doTest("#foo", `'#foo'`, { useSingleQuote: true });
      doTest("[x]", `'[x]'`, { useSingleQuote: true });
      doTest("a'b", `'a\\'b'`, { useSingleQuote: true });
      doTest("", `''`, { useSingleQuote: true });
    });
  });

  describe(nameof(WriterUtils, "writeEnumMemberName"), () => {
    function doTest(text: string, expected: string, options?: { useSingleQuote?: boolean }) {
      const writer = new CodeBlockWriter({ useSingleQuote: options?.useSingleQuote });
      WriterUtils.writeEnumMemberName(writer, text);
      expect(writer.toString()).to.equal(expected);
    }

    it("should not quote valid identifiers and contextual keywords", () => {
      for (
        const name of [
          "foo",
          "_foo",
          "_1",
          "$foo",
          "Foo123",
          "café",
          "π",
          "𐐀",
          "a𐐀",
          "a\u200Cb",
          "\\u0061",
          "\\u{61}",
          "\\u{10400}",
          "\\u0074ype",
          "\\u0064o1",
          "d\\u006f_",
          "abstract",
          "accessor",
          "any",
          "as",
          "assert",
          "asserts",
          "async",
          "await",
          "bigint",
          "boolean",
          "constructor",
          "declare",
          "defer",
          "from",
          "get",
          "global",
          "infer",
          "intrinsic",
          "is",
          "keyof",
          "module",
          "namespace",
          "never",
          "number",
          "object",
          "of",
          "out",
          "override",
          "readonly",
          "require",
          "satisfies",
          "set",
          "string",
          "symbol",
          "type",
          "undefined",
          "unique",
          "unknown",
          "using",
        ]
      ) {
        doTest(name, name);
      }
    });

    it("should not quote already-quoted valid string literals", () => {
      for (const name of [`"foo"`, `'foo'`, `"a-b"`, `'a-b'`, `"a\\"b"`, `"\\x41"`, `"\\u0041"`, `"\\u{10FFFF}"`])
        doTest(name, name);
    });

    it("should quote all reserved and future reserved words including unicode-escaped forms", () => {
      for (
        const name of [
          "break",
          "case",
          "catch",
          "class",
          "const",
          "continue",
          "debugger",
          "default",
          "delete",
          "do",
          "else",
          "enum",
          "export",
          "extends",
          "false",
          "finally",
          "for",
          "function",
          "if",
          "import",
          "in",
          "instanceof",
          "new",
          "null",
          "return",
          "super",
          "switch",
          "this",
          "throw",
          "true",
          "try",
          "typeof",
          "var",
          "void",
          "while",
          "with",
          "implements",
          "interface",
          "let",
          "package",
          "private",
          "protected",
          "public",
          "static",
          "yield",
        ]
      ) {
        doTest(name, `"${name}"`);
      }

      doTest("\\u0064o", `"\\\\u0064o"`);
      doTest("d\\u006f", `"d\\\\u006f"`);
      doTest("\\u{64}o", `"\\\\u{64}o"`);
      doTest("\\u{00000064}o", `"\\\\u{00000064}o"`);
      doTest("\\u0065num", `"\\\\u0065num"`);
      doTest("\\u0063lass", `"\\\\u0063lass"`);
      doTest("\\u006cet", `"\\\\u006cet"`);
      doTest("\\u0079ield", `"\\\\u0079ield"`);
    });

    it("should quote numeric literals, private identifiers, bracketed names, and invalid names", () => {
      doTest("0", `"0"`);
      doTest("123", `"123"`);
      doTest("1abc", `"1abc"`);
      doTest("#foo", `"#foo"`);
      doTest("[foo]", `"[foo]"`);
      doTest("a-b", `"a-b"`);
      doTest("", `""`);
      doTest(`'a' + 'b'`, `"'a' + 'b'"`);
      doTest(`"\\x4"`, `"\\"\\\\x4\\""`);
      doTest(`"\\u{110000}"`, `"\\"\\\\u{110000}\\""`);
      doTest(`"\\01"`, `"\\"\\\\01\\""`);
      doTest(`"\\8"`, `"\\"\\\\8\\""`);
      doTest(`"a" /* c */`, `"\\"a\\" /* c */"`);
      doTest("foo // bar", `"foo // bar"`);
      doTest("foo /* c */", `"foo /* c */"`);
      doTest(`"a"\n`, `"\\"a\\"\\n\\\n"`);
      doTest(`a" + "b`, `"a\\" + \\"b"`);
      doTest(`a\\nb`, `"a\\\\nb"`);
      doTest("foo\nbar", `"foo\\n\\\nbar"`);
    });

    it("should respect single quote writer setting", () => {
      doTest("a-b", `'a-b'`, { useSingleQuote: true });
      doTest("123", `'123'`, { useSingleQuote: true });
      doTest("do", `'do'`, { useSingleQuote: true });
    });
  });

  describe(nameof(WriterUtils, "isValidStringLiteral"), () => {
    it("should return true for valid quoted string literals", () => {
      for (
        const text of [
          `"foo"`,
          `'foo'`,
          `""`,
          `''`,
          `"a'b"`,
          `'a"b'`,
          `"a\\"b"`,
          `'a\\'b'`,
          `"a\\\\"`,
          `"a\\\\\\""`,
          `"\\b\\t\\n\\v\\f\\r"`,
          `"\\0"`,
          `"\\0a"`,
          `"\\0\\0"`,
          `"\\a"`,
          `"\\q"`,
          `"\\x00"`,
          `"\\x41"`,
          `"\\xFF"`,
          `"\\xff"`,
          `"\\xAb"`,
          `"\\u0000"`,
          `"\\u0041"`,
          `"\\uFFFF"`,
          `"\\uD801\\uDC00"`,
          `"\\uD800"`,
          `"\\u{0}"`,
          `"\\u{41}"`,
          `"\\u{00000041}"`,
          `"\\u{10FFFF}"`,
          `"\\u{10ffff}"`,
          `"\\u{41}}"`,
          `"a\\\nb"`,
          `"a\\\rb"`,
          `"a\\\r\nb"`,
          `"a\\\u2028b"`,
          `"a\\\u2029b"`,
          `"\\\r"`,
          `"\\\r\n"`,
          `"\\\n"`,
          `"a\u2028b"`,
          `"a\u2029b"`,
          `"a\u0085b"`,
        ]
      ) {
        expect(WriterUtils.isValidStringLiteral(text), text).to.be.true;
      }
    });

    it("should return false for invalid or non-string-literal inputs", () => {
      for (
        const text of [
          "",
          `"`,
          `'`,
          `"foo`,
          `"foo'`,
          `'foo"`,
          `'a' + 'b'`,
          `"a""b"`,
          `"a\\"`,
          `"a\\\\\\"`,
          `"a\nb"`,
          `"a\rb"`,
          `"a\r\nb"`,
          `"\\00"`,
          `"\\01"`,
          `"\\07"`,
          `"\\08"`,
          `"\\09"`,
          `"\\1"`,
          `"\\7"`,
          `"\\8"`,
          `"\\9"`,
          `"\\x"`,
          `"\\x4"`,
          `"\\x4g"`,
          `"\\xG0"`,
          `"\\u"`,
          `"\\u0"`,
          `"\\u00"`,
          `"\\u004"`,
          `"\\u004g"`,
          `"\\u{"`,
          `"\\u{}"`,
          `"\\u{41"`,
          `"\\u{110000}"`,
          `"\\u{10000000000000000}"`,
          `"\\u{4g}"`,
          `"\\u{4_1}"`,
          `"foo" `,
          ` "foo"`,
          `\u2028"foo"`,
          `"foo"\u2028`,
          `\u2029"foo"`,
          `"foo"\u2029`,
          `\u0085"foo"`,
          `"foo"\u0085`,
          "`foo`",
          "foo",
        ]
      ) {
        expect(WriterUtils.isValidStringLiteral(text), text).to.be.false;
      }
    });
  });
});
