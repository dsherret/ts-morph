import { expect } from "chai";
import { Memoize } from "../../decorators";

describe("Memoize", () => {
  let val = 0;
  let argIncrement = 0;
  class MyClass {
    @Memoize
    getNumber() {
      return ++val;
    }

    @Memoize
    getArgumentedValue(argValue: boolean) {
      argIncrement++;
      return argValue.toString() + argIncrement;
    }

    @Memoize
    getMultiArgValue(a: string, b?: number) {
      argIncrement++;
      return `${a}:${b}:${argIncrement}`;
    }

    @Memoize
    getUndefinedValue() {
      argIncrement++;
      return undefined;
    }

    @Memoize
    getOptionalArgValue(arg?: unknown) {
      argIncrement++;
      return `${String(arg)}:${argIncrement}`;
    }

    @Memoize
    get value() {
      return ++val;
    }
  }

  const a = new MyClass();
  const b = new MyClass();

  it("method should be memoized", () => {
    expect(a.getNumber()).to.equal(a.getNumber());
  });

  it("accessor should be memoized", () => {
    expect(a.value).to.equal(a.value);
  });

  it("multiple instances shouldn't share values for methods", () => {
    expect(a.getNumber()).to.not.equal(b.getNumber());
  });

  it("multiple instances shouldn't share values for accessors", () => {
    expect(a.value).to.not.equal(b.value);
  });

  it("should work when supplying arguments", () => {
    const val1 = a.getArgumentedValue(false);
    const val2 = a.getArgumentedValue(true);
    expect("false1").to.equal(a.getArgumentedValue(false));
    expect("true2").to.equal(a.getArgumentedValue(true));
    expect(val1).to.equal(a.getArgumentedValue(false));
    expect(val2).to.equal(a.getArgumentedValue(true));
  });

  it("should memoize undefined return values", () => {
    const before = argIncrement;
    expect(a.getUndefinedValue()).to.equal(undefined);
    expect(a.getUndefinedValue()).to.equal(undefined);
    expect(argIncrement).to.equal(before + 1);
  });

  it("should distinguish 0 args, undefined, null, boolean, string, object, and multi-arg calls", () => {
    const noArg = a.getOptionalArgValue();
    const undefArg = a.getOptionalArgValue(undefined);
    const nullArg = a.getOptionalArgValue(null);
    const boolTrue = a.getOptionalArgValue(true);
    const strTrue = a.getOptionalArgValue("true");
    const objFalse = a.getOptionalArgValue({ isAmbient: false });
    const objTrue = a.getOptionalArgValue({ isAmbient: true });
    const multi1 = a.getMultiArgValue("x", 1);
    const multi2 = a.getMultiArgValue("x", 2);

    expect(a.getOptionalArgValue()).to.equal(noArg);
    expect(a.getOptionalArgValue(undefined)).to.equal(undefArg);
    expect(a.getOptionalArgValue(null)).to.equal(nullArg);
    expect(a.getOptionalArgValue(true)).to.equal(boolTrue);
    expect(a.getOptionalArgValue("true")).to.equal(strTrue);
    expect(a.getOptionalArgValue({ isAmbient: false })).to.equal(objFalse);
    expect(a.getOptionalArgValue({ isAmbient: true })).to.equal(objTrue);
    expect(a.getMultiArgValue("x", 1)).to.equal(multi1);
    expect(a.getMultiArgValue("x", 2)).to.equal(multi2);

    expect(new Set([noArg, undefArg, nullArg, boolTrue, strTrue, objFalse, objTrue]).size).to.equal(7);
    expect(multi1).to.not.equal(multi2);
  });

  it("should throw when using memoize on a set accessor", () => {
    expect(() => {
      class OtherClass {
        private value: string | undefined;
        @Memoize
        set test(value: string) {
          this.value = value;
        }
      }
    }).to.throw(Error);
  });
});
