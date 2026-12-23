"use client";

import { useId, useMemo, useState } from "react";
import type { DeliveryOption } from "@/lib/data/types";
import { formatNaira } from "@/lib/money";
import { UNLISTED_AREA } from "@/lib/checkout/schema";

type Props = {
  options: DeliveryOption[];
  value: string;
  unlistedText: string;
  onChange: (areaId: string) => void;
  onUnlistedTextChange: (text: string) => void;
  error?: string;
  unlistedError?: string;
};

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Searchable area list grouped by zone: a search box filtering native radio
 * buttons (one fieldset per zone). Native controls keep it accessible and
 * light; aliases such as "VI" or "Lekki Ph 1" match too.
 */
export function AreaPicker({ options, value, unlistedText, onChange, onUnlistedTextChange, error, unlistedError }: Props) {
  const id = useId();
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const q = normalise(query);
    const matches = options.filter(
      (option) => !q || [option.area_name, option.zone_name, ...option.aliases].some((text) => normalise(text).includes(q)),
    );
    const result: { zone: string; state: string; options: DeliveryOption[] }[] = [];
    for (const option of matches) {
      const group = result.find((g) => g.zone === option.zone_name);
      if (group) group.options.push(option);
      else result.push({ zone: option.zone_name, state: option.state, options: [option] });
    }
    return result;
  }, [options, query]);

  return (
    <div>
      <label htmlFor={`${id}-search`} className="font-semibold">
        Delivery area
      </label>
      <input
        id={`${id}-search`}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Type your area, e.g. Yaba or VI"
        className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base"
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      <div className="mt-2 max-h-80 overflow-y-auto rounded-lg border border-mist" role="group" aria-label="Delivery areas">
        {groups.map((group) => (
          <fieldset key={group.zone} className="border-b border-mist last:border-b-0">
            <legend className="sr-only">
              {group.zone}, {formatNaira(group.options[0].fee_kobo)}
            </legend>
            <p aria-hidden="true" className="flex justify-between bg-mist px-3 py-1 text-sm font-semibold text-muted">
              <span>
                {group.zone}
                {group.state !== "Lagos" && ` (${group.state}, prepaid only)`}
              </span>
              <span>{formatNaira(group.options[0].fee_kobo)}</span>
            </p>
            {group.options.map((option) => (
              <label key={option.area_id} className="flex min-h-tap cursor-pointer items-center gap-3 px-3 hover:bg-mist/60">
                <input
                  type="radio"
                  name={`${id}-area`}
                  value={option.area_id}
                  checked={value === option.area_id}
                  onChange={() => onChange(option.area_id)}
                  className="h-5 w-5 accent-breeze-strong"
                />
                <span>{option.area_name}</span>
              </label>
            ))}
          </fieldset>
        ))}
        {groups.length === 0 && <p className="px-3 py-3 text-muted">No match. Choose &ldquo;My area isn&apos;t listed&rdquo; below.</p>}
        <label className="flex min-h-tap cursor-pointer items-center gap-3 border-t border-mist px-3 font-semibold hover:bg-mist/60">
          <input
            type="radio"
            name={`${id}-area`}
            value={UNLISTED_AREA}
            checked={value === UNLISTED_AREA}
            onChange={() => onChange(UNLISTED_AREA)}
            className="h-5 w-5 accent-breeze-strong"
          />
          <span>My area isn&apos;t listed</span>
        </label>
      </div>
      {value === UNLISTED_AREA && (
        <div className="mt-3">
          <label htmlFor={`${id}-unlisted`} className="font-semibold">
            Your area
          </label>
          <input
            id={`${id}-unlisted`}
            value={unlistedText}
            onChange={(event) => onUnlistedTextChange(event.target.value)}
            placeholder="e.g. Festac Town"
            className="mt-1 min-h-tap w-full rounded-lg border border-muted/40 bg-white px-3 text-base"
            aria-invalid={Boolean(unlistedError)}
            aria-describedby={unlistedError ? `${id}-unlisted-error` : `${id}-unlisted-help`}
          />
          {unlistedError ? (
            <p id={`${id}-unlisted-error`} className="mt-1 text-sm font-semibold text-[#B42318]">
              {unlistedError}
            </p>
          ) : (
            <p id={`${id}-unlisted-help`} className="mt-1 text-sm text-muted">
              We&apos;ll confirm the delivery fee on WhatsApp before dispatch. Pay on delivery only. No fee is charged until you agree it.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
