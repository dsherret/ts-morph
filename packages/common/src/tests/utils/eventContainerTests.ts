import { expect } from "chai";
import { EventContainer } from "../../utils";

describe("EventContainer", () => {
  it("should report whether it has subscriptions", () => {
    const container = new EventContainer();
    const first = () => {};
    const second = () => {};
    expect(container.hasSubscriptions()).to.be.false;

    container.subscribe(first);
    expect(container.hasSubscriptions()).to.be.true;

    container.subscribe(second);
    container.unsubscribe(first);
    expect(container.hasSubscriptions()).to.be.true;

    container.unsubscribe(second);
    expect(container.hasSubscriptions()).to.be.false;

    container.subscribe(first);
    container.clear();
    expect(container.hasSubscriptions()).to.be.false;
  });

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

  it("should clear all subscriptions", () => {
    let firedCount = 0;
    const container = new EventContainer();
    container.subscribe(() => firedCount++);
    container.subscribe(() => firedCount++);
    container.clear();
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
    const third = () => {
      called.push("third");
    };
    const first = () => {
      called.push("first");
      container.unsubscribe(second);
    };
    container.subscribe(first);
    container.subscribe(second);
    container.subscribe(third);
    container.fire(undefined);
    expect(called).to.deep.equal(["first", "third"]);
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

  it("should not fire a subscription twice if it unsubscribes and re-subscribes itself during fire", () => {
    const called: string[] = [];
    const container = new EventContainer();
    const first = () => {
      called.push("first");
      container.unsubscribe(first);
      container.subscribe(first);
    };
    const second = () => {
      called.push("second");
    };
    container.subscribe(first);
    container.subscribe(second);
    container.fire(undefined);
    expect(called).to.deep.equal(["first", "second"]);

    container.fire(undefined);
    expect(called).to.deep.equal(["first", "second", "second", "first"]);
  });

  it("should handle nested fire calls cleanly", () => {
    const called: string[] = [];
    const container = new EventContainer<string>();
    const second = (arg: string) => {
      called.push(`second:${arg}`);
    };
    const third = (arg: string) => {
      called.push(`third:${arg}`);
    };
    const first = (arg: string) => {
      called.push(`first:${arg}`);
      if (arg === "outer") {
        container.unsubscribe(second);
        container.fire("inner");
      }
    };
    container.subscribe(first);
    container.subscribe(second);
    container.subscribe(third);
    container.fire("outer");
    expect(called).to.deep.equal(["first:outer", "first:inner", "third:inner", "third:outer"]);
  });
});
