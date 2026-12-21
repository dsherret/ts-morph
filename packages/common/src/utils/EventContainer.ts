/**
 * Event container subscription type
 */
export type EventContainerSubscription<EventArgType> = (arg: EventArgType) => void;

/**
 * Event container for event subscriptions.
 */
export class EventContainer<EventArgType = undefined> {
  #singleSubscription: EventContainerSubscription<EventArgType> | undefined;
  #subscriptions: Set<EventContainerSubscription<EventArgType>> | undefined;
  #snapshot: EventContainerSubscription<EventArgType>[] | undefined;

  /**
   * Subscribe to an event being fired.
   * @param subscription - Subscription.
   */
  subscribe(subscription: EventContainerSubscription<EventArgType>) {
    if (this.#subscriptions != null) {
      if (!this.#subscriptions.has(subscription)) {
        this.#subscriptions.add(subscription);
        this.#snapshot = undefined;
      }
      return;
    }

    if (this.#singleSubscription == null)
      this.#singleSubscription = subscription;
    else if (this.#singleSubscription !== subscription) {
      this.#subscriptions = new Set([this.#singleSubscription, subscription]);
      this.#singleSubscription = undefined;
      this.#snapshot = undefined;
    }
  }

  /**
   * Unsubscribe to an event being fired.
   * @param subscription - Subscription.
   */
  unsubscribe(subscription: EventContainerSubscription<EventArgType>) {
    if (this.#subscriptions != null) {
      if (this.#subscriptions.delete(subscription))
        this.#snapshot = undefined;
      return;
    }

    if (this.#singleSubscription === subscription)
      this.#singleSubscription = undefined;
  }

  /**
   * Clears all subscriptions.
   */
  clear() {
    this.#singleSubscription = undefined;
    this.#subscriptions = undefined;
    this.#snapshot = undefined;
  }

  /**
   * Fire an event.
   */
  fire(arg: EventArgType) {
    const single = this.#singleSubscription;
    if (single != null) {
      single(arg);
      return;
    }

    let snapshot = this.#snapshot;
    if (snapshot == null) {
      const subscriptions = this.#subscriptions;
      if (subscriptions == null || subscriptions.size === 0)
        return;
      snapshot = Array.from(subscriptions);
      this.#snapshot = snapshot;
    }

    for (let i = 0; i < snapshot.length; i++) {
      const subscription = snapshot[i];
      // skip Set#has when subscriptions have not changed since snapshot was captured
      if (this.#snapshot === snapshot || this.#hasSubscription(subscription))
        subscription(arg);
    }
  }

  #hasSubscription(subscription: EventContainerSubscription<EventArgType>) {
    return this.#subscriptions != null ? this.#subscriptions.has(subscription) : this.#singleSubscription === subscription;
  }
}
