"use client";

import { useId, useState } from "react";
import type { DeliveryOption } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";

const UNLISTED = "__unlisted__";

type Group = { zone: string; state: string; options: DeliveryOption[] };

function groupByZone(options: DeliveryOption[]): Group[] {
  const groups: Group[] = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.zone === option.zone_name) last.options.push(option);
    else groups.push({ zone: option.zone_name, state: option.state, options: [option] });
  }
  return groups;
}

/** "Delivery to your area": pick an area, see the fee, time and payment options. */
export function DeliveryChecker({ options, launchLabel = null }: { options: DeliveryOption[]; launchLabel?: string | null }) {
  const id = useId();
  const [areaId, setAreaId] = useState("");
  const selected = options.find((option) => option.area_id === areaId);

  return (
    <div className="rounded-2xl border border-mist bg-mist p-4">
      <label htmlFor={id} className="block font-semibold">
        Delivery to your area
      </label>
      <select
        id={id}
        value={areaId}
        onChange={(event) => setAreaId(event.target.value)}
        className="mt-2 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base"
      >
        <option value="">Choose your area</option>
        {groupByZone(options).map((group) => (
          <optgroup key={group.zone} label={`${group.zone}${group.state !== "Lagos" ? ` (${group.state})` : ""}`}>
            {group.options.map((option) => (
              <option key={option.area_id} value={option.area_id}>
                {option.area_name}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={UNLISTED}>My area isn&apos;t listed</option>
      </select>

      <div aria-live="polite" className="mt-3 min-h-12 text-sm">
        {selected && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-muted">Delivery fee</dt>
            <dd className="font-bold">{formatNaira(selected.fee_kobo)}</dd>
            {(launchLabel || selected.delivery_time_text) && (
              <>
                <dt className="text-muted">Delivery time</dt>
                <dd>{launchLabel ? `From ${launchLabel} (pre-order)` : selected.delivery_time_text}</dd>
              </>
            )}
            <dt className="text-muted">Payment</dt>
            <dd>{launchLabel ? "Pay online now (pre-order)" : selected.cod_allowed ? "Pay on delivery or pay now" : "Pay now only (Paystack)"}</dd>
          </dl>
        )}
        {areaId === UNLISTED && launchLabel && (
          <p>Chat with us on WhatsApp and we&apos;ll tell you the delivery fee for your area.</p>
        )}
        {areaId === UNLISTED && !launchLabel && (
          <p>
            You can still order with <strong>pay on delivery</strong>. We&apos;ll confirm your delivery fee on WhatsApp
            before we send anything. No fee is charged until you agree it.
          </p>
        )}
      </div>
    </div>
  );
}
