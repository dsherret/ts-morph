import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { Writers } from "../../structurePrinters/Writers";
import { TypeElementMemberedNodeStructure } from "../../structures";
import { WriterFunction } from "../../types";
import { MakeRequired } from "../../typings";

describe("Writers", () => {
  function getWriter() {
    return new CodeBlockWriter();
  }

  function doWriterTest(action: (writer: CodeBlockWriter, writerFunctions: typeof Writers) => void, expected: string) {
    const writer = getWriter();
    action(writer, Writers);
    expect(writer.toString()).to.equal(expected);
  }

  describe(nameof(Writers, "object"), () => {
    function doTest(
      obj: { [key: string]: string | number | WriterFunction | undefined },
      expected: string,
      options?: { useNewLines?: boolean },
    ) {
      doWriterTest((writer, { object }) => object(obj, options)(writer), expected);
    }

    it("should write an object with keys", () => {
      doTest(
        {
          key1: "'testing'",
          key2: 5,
          key3: undefined,
          key4: writer => writer.write("6"),
          key5: "undefined",
        },
        `{
    key1: 'testing',
    key2: 5,
    key3,
    key4: 6,
    key5: undefined
}`,
      );
    });

    it("should write an object without keys on the same line", () => {
      doTest({}, `{}`);
    });

    it("should quote keys that are not valid unquoted property names", () => {
      doTest(
        {
          "quote-key": 2,
          "foo bar": "'hello'",
          "a.b": "myVar",
          "123abc": "1 + 2",
          "-1": "() => 5",
          "": "null",
          "#fff": "'white'",
          "'a' + 'b'": 1,
          "[a] + [b]": 2,
          "[invalid": 3,
          "[object Object]": 4,
        },
        `{
    "quote-key": 2,
    "foo bar": 'hello',
    "a.b": myVar,
    "123abc": 1 + 2,
    "-1": () => 5,
    "": null,
    "#fff": 'white',
    "'a' + 'b'": 1,
    "[a] + [b]": 2,
    "[invalid": 3,
    "[object Object]": 4
}`,
      );
    });

    it("should preserve valid identifiers, keywords, numeric literals, already-quoted strings, and computed property names", () => {
      doTest(
        {
          foo: 1,
          default: 2,
          class: 3,
          0: 4,
          1.5: 5,
          "0x10": 6,
          "\"already-quoted\"": 7,
          "'single-quoted'": 8,
          "[Symbol.iterator]": "() => {}",
          "[a + b]": "value",
        },
        `{
    0: 4,
    foo: 1,
    default: 2,
    class: 3,
    1.5: 5,
    0x10: 6,
    "already-quoted": 7,
    'single-quoted': 8,
    [Symbol.iterator]: () => {},
    [a + b]: value
}`,
      );
    });

    it("should respect single quote writer setting when quoting keys", () => {
      const writer = new CodeBlockWriter({ useSingleQuote: true });
      Writers.object({ "quote-key": 2, "a'b": 3 })(writer);
      expect(writer.toString()).to.equal(`{\n    'quote-key': 2,\n    'a\\'b': 3\n}`);
    });

    it("should write raw keys without quoting when value is undefined", () => {
      doTest(
        {
          "...other": undefined,
          shorthand: undefined,
          "quote-key": 2,
        },
        `{
    ...other,
    shorthand,
    "quote-key": 2
}`,
      );
    });

    it("should write an object with keys on multiple lines when useNewLines is true", () => {
      doTest(
        {
          type: "'string'",
          optional: "true",
        },
        `{
    type: 'string',
    optional: true
}`,
        { useNewLines: true },
      );
    });

    it("should write an object with keys on a single line when useNewLines is false", () => {
      doTest(
        {
          key1: "'testing'",
          key2: 5,
          key3: undefined,
          key4: writer => writer.write("6"),
          key5: "undefined",
        },
        `{ key1: 'testing', key2: 5, key3, key4: 6, key5: undefined }`,
        { useNewLines: false },
      );
    });

    it("should write a single-property object on a single line when useNewLines is false", () => {
      doTest({ type: "'string'" }, `{ type: 'string' }`, { useNewLines: false });
    });

    it("should write an empty object on the same line when useNewLines is false", () => {
      doTest({}, `{}`, { useNewLines: false });
    });

    it("should write nested inline objects when useNewLines is false", () => {
      doTest(
        {
          a: 1,
          nested: Writers.object({ b: 2, c: 3 }, { useNewLines: false }),
        },
        `{ a: 1, nested: { b: 2, c: 3 } }`,
        { useNewLines: false },
      );
    });

    it("should write an inline nested object inside a multi-line object", () => {
      doTest(
        {
          a: 1,
          nested: Writers.object({ b: 2, c: 3 }, { useNewLines: false }),
        },
        `{
    a: 1,
    nested: { b: 2, c: 3 }
}`,
      );
    });

    it("should write a multi-line nested object inside an inline object", () => {
      doTest(
        {
          a: 1,
          nested: Writers.object({ b: 2, c: 3 }),
        },
        `{ a: 1, nested: {
    b: 2,
    c: 3
} }`,
        { useNewLines: false },
      );
    });

    it("should not emit a stray space before the closing brace when a value writer ends with a newline", () => {
      doTest(
        {
          a: writer => writer.write("1").newLine(),
        },
        `{ a: 1\n}`,
        { useNewLines: false },
      );
    });
  });

  describe(nameof(Writers, "objectType"), () => {
    function doTest(obj: TypeElementMemberedNodeStructure, expected: string) {
      doWriterTest((writer, { objectType }) => objectType(obj)(writer), expected);
    }

    it("should write an object type with only properties", () => {
      doTest(
        {
          properties: [{ name: "prop" }],
        },
        `{
    prop;
}`,
      );
    });

    it("should write an object type with only methods", () => {
      doTest(
        {
          methods: [{ name: "method" }],
        },
        `{
    method();
}`,
      );
    });

    it("should write an object type with only call signatures", () => {
      doTest(
        {
          callSignatures: [{}],
        },
        `{
    (): void;
}`,
      );
    });

    it("should write an object type with only construct signatures", () => {
      doTest(
        {
          constructSignatures: [{}],
        },
        `{
    new();
}`,
      );
    });

    it("should write an object type with only index signatures", () => {
      doTest(
        {
          indexSignatures: [{}],
        },
        `{
    [key: string];
}`,
      );
    });

    it("should write an object type with everything", () => {
      const structure: MakeRequired<TypeElementMemberedNodeStructure> = {
        callSignatures: [{}],
        constructSignatures: [{}],
        indexSignatures: [{}],
        properties: [{ name: "prop" }],
        methods: [{ name: "method" }],
        getAccessors: [{ name: "getAccessor" }],
        setAccessors: [{ name: "setAccessor" }],
      };

      doTest(
        structure,
        `{
    (): void;
    new();
    [key: string];
    get getAccessor();
    set setAccessor();
    prop;
    method();
}`,
      );
    });

    it("should write an object without keys on the same line", () => {
      doTest({}, `{}`);
    });

    it("should quote invalid member names while preserving valid ones", () => {
      doTest(
        {
          properties: [
            { name: "prop", type: "string" },
            { name: "quote-key", type: "number" },
            { name: "default", type: "boolean" },
            { name: "0", type: "string" },
            { name: "'already-quoted'", type: "string" },
            { name: "[Symbol.toStringTag]", type: "string" },
            { name: "#fff", type: "string" },
          ],
          methods: [
            { name: "method-1", returnType: "void" },
            { name: "[Symbol.iterator]", returnType: "Iterator<string>" },
          ],
          getAccessors: [
            { name: "get-1", returnType: "string" },
            { name: "#get", returnType: "string" },
            { name: "[key]", returnType: "string" },
          ],
          setAccessors: [
            { name: "set-1", parameters: [{ name: "v", type: "string" }] },
            { name: "#set", parameters: [{ name: "v", type: "string" }] },
          ],
        },
        `{
    get "get-1"(): string;
    get "#get"(): string;
    get [key](): string;
    set "set-1"(v: string);
    set "#set"(v: string);
    prop: string;
    "quote-key": number;
    default: boolean;
    0: string;
    'already-quoted': string;
    [Symbol.toStringTag]: string;
    "#fff": string;
    "method-1"(): void;
    [Symbol.iterator](): Iterator<string>;
}`,
      );
    });
  });

  describe(nameof(Writers, "unionType"), () => {
    it("should write when only specifying two types", () => {
      doWriterTest((writer, { unionType }) => unionType("C", "A")(writer), "C | A");
    });

    it("should write when specifying more than two types", () => {
      doWriterTest((writer, { unionType }) => unionType("C", "A", w => w.write("5"), 7)(writer), "C | A | 5 | 7");
    });
  });

  describe(nameof(Writers, "intersectionType"), () => {
    it("should write when only specifying two types", () => {
      doWriterTest((writer, { intersectionType }) => intersectionType("C", "A")(writer), "C & A");
    });

    it("should write when specifying more than two types", () => {
      doWriterTest((writer, { intersectionType }) => intersectionType("C", "A", w => w.write("5"), 7)(writer), "C & A & 5 & 7");
    });
  });

  describe(nameof(Writers, "assertion"), () => {
    it("should write when specifying writer functions", () => {
      doWriterTest((writer, { assertion }) => assertion(w => w.write("a"), w => w.write("b"))(writer), "a as b");
    });

    it("should write when specifying strings", () => {
      doWriterTest((writer, { assertion }) => assertion("a", "b")(writer), "a as b");
    });
  });

  describe(nameof(Writers, "returnStatement"), () => {
    it("should write when specifying some value", () => {
      doWriterTest((writer, { returnStatement }) => returnStatement("A")(writer), "return A;");
    });

    it("should write with hanging indentation when not using a block", () => {
      doWriterTest((writer, { returnStatement }) => returnStatement("A\n&& B")(writer), "return A\n    && B;");
    });

    it("should not write with hanging indentation when using a block", () => {
      doWriterTest(
        (writer, { returnStatement }) => returnStatement(() => writer.inlineBlock(() => writer.write("prop")))(writer),
        "return {\n    prop\n};",
      );
    });
  });
});
