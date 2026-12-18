import { expect } from "chai";
import { decodeBase64Utf8, encodeBase64Utf8 } from "../../utils";

describe("base64", () => {
  it("should encode and decode empty strings", () => {
    expect(encodeBase64Utf8("")).to.equal("");
    expect(decodeBase64Utf8("")).to.equal("");
  });

  it("should encode and decode ASCII strings", () => {
    const text = "hello world";
    const encoded = encodeBase64Utf8(text);
    expect(encoded).to.equal("aGVsbG8gd29ybGQ=");
    expect(decodeBase64Utf8(encoded)).to.equal(text);
  });

  it("should round-trip multi-byte UTF-8 strings", () => {
    const text = "café 日本語 привет العربية €";
    const encoded = encodeBase64Utf8(text);
    expect(decodeBase64Utf8(encoded)).to.equal(text);
  });

  it("should round-trip emoji and surrogate pairs", () => {
    const text = "src/🚀/file-🎉-👨‍👩‍👧‍👦.ts";
    const encoded = encodeBase64Utf8(text);
    expect(decodeBase64Utf8(encoded)).to.equal(text);
  });

  it("should round-trip multi-chunk strings exceeding 32KB", () => {
    const largeAscii = "a".repeat(0x8000 * 2 + 123);
    expect(decodeBase64Utf8(encodeBase64Utf8(largeAscii))).to.equal(largeAscii);

    // ensure multi-byte UTF-8 sequences crossing 32KB chunk boundaries round-trip intact
    const largeUtf8 = "x".repeat(0x8000 - 1) + "🚀日本語café" + "y".repeat(0x8000 + 17) + "🎉";
    expect(decodeBase64Utf8(encodeBase64Utf8(largeUtf8))).to.equal(largeUtf8);
  });

  it("should throw when decoding invalid base64", () => {
    expect(() => decodeBase64Utf8("%%%not-valid-base64%%%")).to.throw();
  });
});
