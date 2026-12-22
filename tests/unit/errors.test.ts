import { describe, expect, it } from "vitest";
import { parseDbError } from "@/lib/errors";

describe("parseDbError", () => {
  it("maps known database error codes to plain messages", () => {
    expect(parseDbError({ message: "LUMIE:cod_not_allowed" }).code).toBe("cod_not_allowed");
    expect(parseDbError({ message: "ERROR: LUMIE:out_of_stock" }).message).toMatch(/sold out/);
  });

  it("never leaks unknown database errors", () => {
    const result = parseDbError({ message: 'relation "orders" violates something internal' });
    expect(result.code).toBe("unknown");
    expect(result.message).not.toMatch(/relation/);
  });
});
