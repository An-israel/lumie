"use client";

import { unzipSync } from "fflate";
import { useEffect, useRef, useState } from "react";
import { hideProductsNotIn, importBatch } from "@/app/admin/(panel)/products/import/actions";
import { supabaseBrowser } from "@/lib/supabase/browser";

type Entry = {
  slug: string;
  name: string;
  category: string;
  price_naira: number;
  description: string;
  sort_order: number;
  images: string[];
  supplier_url?: string;
  supplier_price_naira?: number;
  supplier_note?: string;
};

const BATCH = 10;

/**
 * Reads the catalogue zip (catalogue.json + images/) in the browser, uploads
 * each photo to the media bucket, then creates the products in batches.
 * Safe to run again: photos are overwritten and existing products updated.
 */
export function CatalogueImporter() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  // A file picked before the page finished loading still counts.
  useEffect(() => setFile(input.current?.files?.[0] ?? null), []);
  const [stock, setStock] = useState("10");
  const [updatePrices, setUpdatePrices] = useState(false);
  const [publishReady, setPublishReady] = useState(true);
  const [hideOthers, setHideOthers] = useState(true);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const say = (line: string) => setLog((l) => [...l, line]);

  async function run() {
    if (!file) return;
    setBusy(true);
    setLog([]);
    try {
      const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const jsonName = Object.keys(files).find((n) => n.endsWith("catalogue.json"));
      if (!jsonName) throw new Error("This zip has no catalogue.json.");
      const root = jsonName.slice(0, -"catalogue.json".length);
      const entries = JSON.parse(new TextDecoder().decode(files[jsonName])) as Entry[];
      if (!Array.isArray(entries) || !entries.length) throw new Error("catalogue.json is empty.");
      const supabase = supabaseBrowser();
      setProgress({ done: 0, total: entries.length });
      let created = 0;
      let updated = 0;
      let published = 0;
      const notReady: string[] = [];
      for (let start = 0; start < entries.length; start += BATCH) {
        const chunk = entries.slice(start, start + BATCH);
        const items = [];
        for (const entry of chunk) {
          const urls: string[] = [];
          for (const image of entry.images) {
            const bytes = files[`${root}images/${image}`];
            if (!bytes) throw new Error(`Missing photo ${image} for ${entry.name}.`);
            const path = `products/${entry.slug}/${image}`;
            const { error } = await supabase.storage
              .from("media")
              .upload(path, new Blob([bytes.slice().buffer as ArrayBuffer], { type: "image/jpeg" }), { contentType: "image/jpeg", cacheControl: "31536000", upsert: true });
            if (error) throw new Error(`Upload failed for ${image}: ${error.message}`);
            urls.push(supabase.storage.from("media").getPublicUrl(path).data.publicUrl);
          }
          items.push({ ...entry, images: urls });
        }
        const result = await importBatch({ items, stock: Number(stock) || 0, updatePrices, publishReady });
        if (!result.ok) throw new Error(result.message);
        created += result.created ?? 0;
        updated += result.updated ?? 0;
        published += result.published ?? 0;
        notReady.push(...(result.notReady ?? []));
        setProgress({ done: Math.min(entries.length, start + BATCH), total: entries.length });
      }
      say(`Done: ${created} products added, ${updated} updated, ${published} published.`);
      if (notReady.length) say(`Kept hidden, not ready yet: ${notReady.join("; ")}.`);
      if (hideOthers) {
        const hidden = await hideProductsNotIn(entries.map((e) => e.slug));
        if (!hidden.ok) throw new Error(hidden.message);
        say(`${hidden.updated ?? 0} products not in this file were hidden (nothing deleted).`);
      }
    } catch (error) {
      say(`Stopped: ${(error as Error).message} Fix it and run the import again; finished products are kept.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <label className="block font-semibold">
        Catalogue file (.zip)
        <input ref={input} type="file" accept=".zip,application/zip" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block" />
      </label>
      <label className="block font-semibold">
        Starting stock for each new product
        <input type="number" min={0} max={100000} value={stock} onChange={(e) => setStock(e.target.value)} disabled={busy} className="mt-1 block min-h-tap w-32 rounded-lg border border-muted/40 px-3" />
        <span className="block text-sm font-normal text-muted">How many of each you have or can get quickly. You can change each one later.</span>
      </label>
      <label className="flex min-h-tap items-center gap-2">
        <input type="checkbox" checked={updatePrices} onChange={(e) => setUpdatePrices(e.target.checked)} disabled={busy} />
        Also reset prices of products already imported to the file&apos;s prices
      </label>
      <label className="flex min-h-tap items-center gap-2">
        <input type="checkbox" checked={publishReady} onChange={(e) => setPublishReady(e.target.checked)} disabled={busy} />
        Publish products that are ready (price, photo, no placeholder text)
      </label>
      <label className="flex min-h-tap items-center gap-2">
        <input type="checkbox" checked={hideOthers} onChange={(e) => setHideOthers(e.target.checked)} disabled={busy} />
        Hide every product that isn&apos;t in this file (nothing is deleted)
      </label>
      <button type="button" onClick={run} disabled={!file || busy} className="min-h-tap rounded-full bg-action px-6 font-bold text-white disabled:opacity-50">
        {busy ? `Importing… ${progress.done} of ${progress.total}` : "Import products"}
      </button>
      <div role="status" aria-live="polite" className="space-y-1">
        {log.map((line) => (
          <p key={line} className={line.startsWith("Stopped") || line.startsWith("Kept hidden") ? "font-semibold text-[#B42318]" : "font-semibold text-[#15803D]"}>{line}</p>
        ))}
      </div>
    </div>
  );
}
