import { errors, nameof } from "@ts-morph/common";
import { expect } from "chai";
import { ApplicableRefactorInfo, RefactorActionInfo } from "../../../../compiler";

describe("ApplicableRefactorInfo", () => {
  describe(nameof<ApplicableRefactorInfo>("isInlineable"), () => {
    it("should default to true when inlineable is undefined", () => {
      const info = new ApplicableRefactorInfo({
        name: "TestRefactor",
        description: "Test description",
        actions: [],
      });

      expect(info.compilerObject.name).to.equal("TestRefactor");
      expect(info.getName()).to.equal("TestRefactor");
      expect(info.getDescription()).to.equal("Test description");
      expect(info.isInlineable()).to.be.true;
      expect(info.getActions()).to.deep.equal([]);
    });

    it("should return false when inlineable is explicitly false", () => {
      const info = new ApplicableRefactorInfo({
        name: "TestRefactor",
        description: "Test description",
        inlineable: false,
        actions: [{
          name: "action1",
          description: "Action 1",
        }],
      });

      expect(info.isInlineable()).to.be.false;
      const actions = info.getActions();
      expect(actions).to.have.lengthOf(1);
      expect(info.getActions()).to.equal(actions);
      expect(actions[0].getName()).to.equal("action1");
    });
  });
});

describe("RefactorActionInfo", () => {
  it("should expose all properties when defined", () => {
    const range = {
      start: { line: 1, offset: 2 },
      end: { line: 3, offset: 4 },
    };
    const action = new RefactorActionInfo({
      name: "extract_function",
      description: "Extract to function",
      kind: "refactor.extract.function",
      notApplicableReason: "Cannot extract here",
      isInteractive: true,
      range,
    });

    expect(action.compilerObject.name).to.equal("extract_function");
    expect(action.getName()).to.equal("extract_function");
    expect(action.getDescription()).to.equal("Extract to function");
    expect(action.getKind()).to.equal("refactor.extract.function");
    expect(action.getKindOrThrow()).to.equal("refactor.extract.function");
    expect(action.getNotApplicableReason()).to.equal("Cannot extract here");
    expect(action.getNotApplicableReasonOrThrow()).to.equal("Cannot extract here");
    expect(action.isInteractive()).to.be.true;
    expect(action.getRange()).to.deep.equal(range);
    expect(action.getRangeOrThrow()).to.deep.equal(range);
  });

  it("should handle undefined optional properties and throw from OrThrow companions", () => {
    const action = new RefactorActionInfo({
      name: "simple_action",
      description: "Simple action",
    });

    expect(action.getKind()).to.be.undefined;
    expect(() => action.getKindOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => action.getKindOrThrow("custom kind msg")).to.throw(errors.InvalidOperationError, "custom kind msg");
    expect(() => action.getKindOrThrow(() => "fn kind msg")).to.throw(errors.InvalidOperationError, "fn kind msg");

    expect(action.getNotApplicableReason()).to.be.undefined;
    expect(() => action.getNotApplicableReasonOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => action.getNotApplicableReasonOrThrow("custom reason msg")).to.throw(errors.InvalidOperationError, "custom reason msg");

    expect(action.isInteractive()).to.be.false;

    expect(action.getRange()).to.be.undefined;
    expect(() => action.getRangeOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => action.getRangeOrThrow("custom range msg")).to.throw(errors.InvalidOperationError, "custom range msg");
  });
});
