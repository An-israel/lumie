// Cart persistence in localStorage. Every access is wrapped in try/catch:
// private browsing, blocked storage or a full disk must never break the page,
// the cart just lives in memory instead. Only product ids and quantities are
// stored; prices always come from the server.
import { normaliseLines, type CartLine } from "./pricing";

export const CART_STORAGE_KEY = "lumie.cart.v1";

type Stored = { version: 1; lines: CartLine[] };

/** Parse whatever is in storage; anything unexpected becomes an empty cart. */
export function parseStoredCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as Partial<Stored>;
    if (!value || value.version !== 1 || !Array.isArray(value.lines)) return [];
    return normaliseLines(
      value.lines.filter(
        (line): line is CartLine =>
          typeof line === "object" && line !== null && typeof line.productId === "string" && typeof line.quantity === "number",
      ),
    );
  } catch {
    return [];
  }
}

export function serialiseCart(lines: CartLine[]): string {
  return JSON.stringify({ version: 1, lines: normaliseLines(lines) } satisfies Stored);
}

// A tiny external store so every component (header count, drawer, cart page)
// shares one cart and stays in sync across browser tabs.
let memory: CartLine[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function load(): CartLine[] {
  if (!loaded) {
    loaded = true;
    try {
      memory = parseStoredCart(window.localStorage.getItem(CART_STORAGE_KEY));
    } catch {
      memory = [];
    }
  }
  return memory;
}

function emit() {
  for (const listener of listeners) listener();
}

export const cartStore = {
  getSnapshot(): CartLine[] {
    return typeof window === "undefined" ? EMPTY : load();
  },
  getServerSnapshot(): CartLine[] {
    return EMPTY;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key !== CART_STORAGE_KEY) return;
      memory = parseStoredCart(event.newValue);
      emit();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  set(lines: CartLine[]) {
    memory = normaliseLines(lines);
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, serialiseCart(memory));
    } catch {
      // Storage unavailable: keep the cart in memory for this visit.
    }
    emit();
  },
};

const EMPTY: CartLine[] = [];
