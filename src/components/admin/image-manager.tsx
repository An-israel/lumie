"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/webp", "image/avif", "image/jpeg", "image/png"];

/** Upload photos to the media bucket; the order here is the order on the site. */
export function ImageManager({
  name,
  initial,
  folder,
  legend = "Photos",
  max = 12,
  hint = "Square photos look best. Up to 12, 5 MB each. Save the product after adding.",
  emptyText = "No photos yet. The site shows a placeholder.",
}: {
  name: string;
  initial: string[];
  /** Storage folder, e.g. "products/<slug>" or "home". */
  folder: string;
  legend?: string;
  max?: number;
  hint?: string;
  emptyText?: string;
}) {
  const [images, setImages] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    setBusy(true);
    const supabase = supabaseBrowser();
    const added: string[] = [];
    for (const file of Array.from(files)) {
      if (!TYPES.includes(file.type)) { setError("Use JPG, PNG, WebP or AVIF images."); continue; }
      if (file.size > MAX_BYTES) { setError("Each image must be under 5 MB."); continue; }
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${folder}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
      if (uploadError) { setError("Upload failed. Try again."); continue; }
      added.push(supabase.storage.from("media").getPublicUrl(path).data.publicUrl);
    }
    setImages((current) => [...current, ...added].slice(0, max));
    setBusy(false);
  }

  const move = (index: number, by: number) =>
    setImages((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(Math.max(0, Math.min(next.length, index + by)), 0, item);
      return next;
    });

  return (
    <fieldset>
      <legend className="font-semibold">{legend}</legend>
      <input type="hidden" name={name} value={JSON.stringify(images)} />
      {images.length === 0 && <p className="text-sm text-muted">{emptyText}</p>}
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((src, index) => (
          <li key={src} className="rounded-lg border border-mist p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Photo ${index + 1}`} className="aspect-square w-full rounded object-cover" />
            <div className="mt-1 flex justify-between text-sm">
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className="min-h-tap px-2 underline disabled:opacity-40">Earlier</button>
              <button type="button" onClick={() => setImages((c) => c.filter((s) => s !== src))} className="min-h-tap px-2 underline">Remove</button>
            </div>
          </li>
        ))}
      </ul>
      <label className="mt-3 inline-flex min-h-tap cursor-pointer items-center rounded-full border-2 border-night px-4 font-semibold">
        {busy ? "Uploading…" : "Add photos"}
        <input type="file" accept={TYPES.join(",")} multiple className="sr-only" disabled={busy || images.length >= max} onChange={(e) => upload(e.target.files)} />
      </label>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      {error && <p role="alert" className="font-semibold text-[#B42318]">{error}</p>}
    </fieldset>
  );
}
