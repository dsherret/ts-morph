import { expect } from "chai";
import { verifyAndGetIndex, verifyAndGetRemovalIndex } from "../../manipulation";

describe("verifyAndGetIndex", () => {
  it("should get the index when zero and length is zero", () => {
    expect(verifyAndGetIndex(0, 0)).to.equal(0);
  });

  it("should get the index when equal to length", () => {
    expect(verifyAndGetIndex(1, 1)).to.equal(1);
  });

  it("should get the index when equal to length * 1", () => {
    expect(verifyAndGetIndex(-1, 1)).to.equal(0);
  });

  it("should throw the index greater than length", () => {
    expect(() => verifyAndGetIndex(2, 1)).to.throw();
  });

  it("should throw the index greater than length * -1", () => {
    expect(() => verifyAndGetIndex(-2, 1)).to.throw();
  });
});

describe("verifyAndGetRemovalIndex", () => {
  it("should resolve valid positive and negative indices", () => {
    expect(verifyAndGetRemovalIndex(0, 3)).to.equal(0);
    expect(verifyAndGetRemovalIndex(2, 3)).to.equal(2);
    expect(verifyAndGetRemovalIndex(-1, 3)).to.equal(2);
    expect(verifyAndGetRemovalIndex(-3, 3)).to.equal(0);
  });

  it("should throw when out of range", () => {
    expect(() => verifyAndGetRemovalIndex(0, 0)).to.throw("Invalid index: Cannot remove from an empty list, but 0 was specified.");
    expect(() => verifyAndGetRemovalIndex(-1, 0)).to.throw("Invalid index: Cannot remove from an empty list, but -1 was specified.");
    expect(() => verifyAndGetRemovalIndex(3, 3)).to.throw();
    expect(() => verifyAndGetRemovalIndex(-4, 3)).to.throw();
  });
});
