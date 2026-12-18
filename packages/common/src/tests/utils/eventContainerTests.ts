import { expect } from "chai";
import { EventContainer } from "../../utils";

describe("EventContainer", () => {
  it("should support subscribing", () => {
    let firedCount = 0;
    const container = new EventContainer();
    container.subscribe(() => firedCount++);
    container.fire(undefined);
    expect(firedCount).to.equal(1);
  });

  it("should pass in the arg when firing", () => {
    let capturedArg: string = "";
    const container = new EventContainer<string>();
    container.subscribe(arg => capturedArg = arg);
    container.fire("test");
    expect(capturedArg).to.equal("test");
  });

  it("should only fire the subscription once if subscribed multiple times with the same subscription", () => {
    let firedCount = 0;
    const subscription = () => firedCount++;
    const container = new EventContainer();
    container.subscribe(subscription);
    container.subscribe(subscription);
    container.fire(undefined);
    expect(firedCount).to.equal(1);
  });

  it("should support unsubscribing", () => {
    let firedCount = 0;
    const subscription = () => firedCount++;
    const container = new EventContainer();
    container.subscribe(subscription);
    container.unsubscribe(subscription);
    container.fire(undefined);
    expect(firedCount).to.equal(0);
  });

  it("should not skip subsequent subscriptions when a subscription unsubscribes itself during fire", () => {
    const called: string[] = [];
    const container = new EventContainer();
    const first = () => {
      called.push("first");
      container.unsubscribe(first);
    };
    const second = () => {
      called.push("second");
    };
    container.subscribe(first);
    container.subscribe(second);
    container.fire(undefined);
    expect(called).to.deep.equal(["first", "second"]);

    container.fire(undefined);
    expect(called).to.deep.equal(["first", "second", "second"]);
  });

  it("should not fire a later subscription if an earlier one unsubscribes it during fire", () => {
    const called: string[] = [];
    const container = new EventContainer();
    const second = () => {
      called.push("second");
    };
    const first = () => {
      called.push("first");
      container.unsubscribe(second);
    };
    container.subscribe(first);
    container.subscribe(second);
    container.fire(undefined);
    expect(called).to.deep.equal(["first"]);
  });

  it("should not fire a subscription added during fire in the same fire call", () => {
    const called: string[] = [];
    const container = new EventContainer();
    const second = () => {
      called.push("second");
    };
    const first = () => {
      called.push("first");
      container.subscribe(second);
    };
    container.subscribe(first);
    container.fire(undefined);
    expect(called).to.deep.equal(["first"]);

    container.fire(undefined);
    expect(called).to.deep.equal(["first", "first", "second"]);
  });
});
