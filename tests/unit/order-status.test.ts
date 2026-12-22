import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ORDER_STATUSES, ORDER_TRANSITIONS, canTransition, customerStage } from "@/lib/orders/status";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261222100200_orders.sql", import.meta.url),
  "utf8",
);

function sqlTransitions(): Set<string> {
  const block = migration.slice(migration.indexOf("insert into public.order_transitions"));
  const values = block.slice(0, block.indexOf(";"));
  return new Set([...values.matchAll(/\('([a-z_]+)', '([a-z_]+)'\)/g)].map((m) => `${m[1]}->${m[2]}`));
}

describe("order status flow", () => {
  it("matches the database transition table exactly", () => {
    const ts = new Set(
      Object.entries(ORDER_TRANSITIONS).flatMap(([from, tos]) => tos.map((to) => `${from}->${to}`)),
    );
    expect(ts).toEqual(sqlTransitions());
  });

  it("lists the same statuses as the database enum", () => {
    const enumBlock = migration.match(/create type public\.order_status as enum \(([^)]+)\)/)?.[1] ?? "";
    const statuses = [...enumBlock.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(statuses).toEqual([...ORDER_STATUSES]);
  });

  it("rejects invalid transitions", () => {
    expect(canTransition("pending_confirmation", "delivered")).toBe(false);
    expect(canTransition("delivered", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
    expect(canTransition("awaiting_payment", "confirmed")).toBe(false);
  });

  it("allows the normal pay-on-delivery path", () => {
    expect(canTransition("pending_confirmation", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "dispatched")).toBe(true);
    expect(canTransition("dispatched", "delivered")).toBe(true);
  });

  it("maps statuses to the customer timeline", () => {
    expect(customerStage("pending_fee")).toBe("Received");
    expect(customerStage("dispatched")).toBe("Dispatched");
    expect(customerStage("cancelled_no_response")).toBe("Cancelled");
  });
});
