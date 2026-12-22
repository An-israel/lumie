/**
 * A small circuit breaker for calls to outside services (Paystack, email).
 * After `threshold` failures in a row it opens for `cooldownMs`: calls fail
 * at once with CircuitOpenError instead of waiting on a service that is down,
 * and callers queue the work for later. One trial call is let through after
 * the cool-down (half-open); success closes the circuit again.
 *
 * State is per server instance, which is enough to stop a burst of slow
 * calls; it is not shared across Vercel instances.
 */
export class CircuitOpenError extends Error {
  constructor(public readonly service: string) {
    super(`${service} is temporarily unavailable`);
    this.name = "CircuitOpenError";
  }
}

type State = { failures: number; openedAt: number | null; trialInFlight: boolean };

export class CircuitBreaker {
  private state: State = { failures: 0, openedAt: null, trialInFlight: false };

  constructor(
    private readonly service: string,
    private readonly threshold = 5,
    private readonly cooldownMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  get isOpen(): boolean {
    return this.state.openedAt !== null && this.now() - this.state.openedAt < this.cooldownMs;
  }

  async run<T>(call: () => Promise<T>, isFailure: (error: unknown) => boolean = () => true): Promise<T> {
    const { openedAt } = this.state;
    if (openedAt !== null) {
      if (this.now() - openedAt < this.cooldownMs || this.state.trialInFlight) throw new CircuitOpenError(this.service);
      this.state.trialInFlight = true; // half-open: one trial call
    }
    try {
      const result = await call();
      this.state = { failures: 0, openedAt: null, trialInFlight: false };
      return result;
    } catch (error) {
      if (isFailure(error)) {
        const failures = this.state.failures + 1;
        this.state = {
          failures,
          openedAt: failures >= this.threshold || openedAt !== null ? this.now() : null,
          trialInFlight: false,
        };
      } else {
        this.state.trialInFlight = false;
      }
      throw error;
    }
  }
}
