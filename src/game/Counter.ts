import { GameConfig } from "./config";
import { Customer } from "./Customer";
import type { ChaiId, CustomerSnapshot, ServeResult } from "./types";

export interface CounterEvent {
  type: "timed_out" | "cleared";
  seatIndex: number;
}

/**
 * Manages the 3 counter seats and customer seating lifecycle (SRP).
 */
export class Counter {
  private seats: (Customer | null)[];
  private nextCustomerId = 1;

  constructor(seatCount: number = GameConfig.SEAT_COUNT) {
    this.seats = new Array<Customer | null>(seatCount).fill(null);
  }

  getSeatCount(): number {
    return this.seats.length;
  }

  resize(seatCount: number): void {
    const clamped = Math.max(3, Math.min(6, seatCount));
    this.seats = new Array<Customer | null>(clamped).fill(null);
  }

  reset(): void {
    this.seats.fill(null);
  }

  hasEmptySeat(): boolean {
    return this.seats.some((seat) => seat === null);
  }

  getEmptySeatIndices(): number[] {
    const empty: number[] = [];
    for (let i = 0; i < this.seats.length; i += 1) {
      if (this.seats[i] === null) {
        empty.push(i);
      }
    }
    return empty;
  }

  getCustomer(seatIndex: number): Customer | null {
    return this.seats[seatIndex] ?? null;
  }

  seatRandomCustomer(
    patienceMs: number,
    rng: () => number = Math.random
  ): Customer | null {
    const emptyIndices = this.getEmptySeatIndices();
    if (emptyIndices.length === 0) return null;

    const seatIndex = emptyIndices[Math.floor(rng() * emptyIndices.length)];
    const avatar =
      GameConfig.CUSTOMER_AVATARS[Math.floor(rng() * GameConfig.CUSTOMER_AVATARS.length)];
    const orderType =
      GameConfig.CHAI_TYPES[Math.floor(rng() * GameConfig.CHAI_TYPES.length)];

    const customer = new Customer({
      id: this.nextCustomerId++,
      seatIndex,
      avatar,
      orderType,
      patienceMs
    });

    this.seats[seatIndex] = customer;
    return customer;
  }

  serveSeat(seatIndex: number, chaiId: ChaiId): ServeResult {
    const customer = this.getCustomer(seatIndex);
    if (!customer) {
      return { handled: false };
    }
    return customer.serve(chaiId);
  }

  update(dtMs: number): CounterEvent[] {
    const events: CounterEvent[] = [];
    for (let i = 0; i < this.seats.length; i += 1) {
      const customer = this.seats[i];
      if (!customer) continue;
      const status = customer.update(dtMs);
      if (status === "timed_out") {
        events.push({ type: "timed_out", seatIndex: i });
      } else if (status === "exited") {
        this.seats[i] = null;
        events.push({ type: "cleared", seatIndex: i });
      }
    }
    return events;
  }

  toSnapshots(): readonly (CustomerSnapshot | null)[] {
    return this.seats.map((seat) => (seat ? seat.toSnapshot() : null));
  }
}
