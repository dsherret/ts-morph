/**
 * Event container subscription type
 */
export type EventContainerSubscription<EventArgType> = (arg: EventArgType) => void;

/**
 * Event container for event subscriptions.
 */
export class EventContainer<EventArgType = undefined> {
  readonly #subscriptions = new Set<EventContainerSubscription<EventArgType>>();

  /**
   * Gets if there are any subscriptions.
   */
  hasSubscriptions() {
    return this.#subscriptions.size > 0;
  }

  /**
   * Subscribe to an event being fired.
   * @param subscription - Subscription.
   */
  subscribe(subscription: EventContainerSubscription<EventArgType>) {
    this.#subscriptions.add(subscription);
  }

  /**
   * Unsubscribe to an event being fired.
   * @param subscription - Subscription.
   */
  unsubscribe(subscription: EventContainerSubscription<EventArgType>) {
    this.#subscriptions.delete(subscription);
  }

  /**
   * Clears all subscriptions.
   */
  clear() {
    this.#subscriptions.clear();
  }

  /**
   * Fire an event.
   */
  fire(arg: EventArgType) {
    if (this.#subscriptions.size === 0)
      return;

    for (const subscription of [...this.#subscriptions]) {
      if (this.#subscriptions.has(subscription))
        subscription(arg);
    }
  }
}
