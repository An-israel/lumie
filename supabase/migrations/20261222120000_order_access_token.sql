-- Order numbers are sequential (LUM-000123), so they are guessable. The
-- thank-you page therefore needs this per-order secret as well as the number;
-- it is only ever given to the customer who placed the order.
alter table public.orders
  add column access_token uuid not null default gen_random_uuid();

create unique index orders_access_token_idx on public.orders (access_token);
