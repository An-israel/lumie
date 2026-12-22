"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** One uploaded file (hero video or poster); its public URL goes in a hidden input. */
export function MediaField({ name, label, initial, accept, maxMb, hint }: {
  name: string; label: string; initial: string; accept: string[]; maxMb: number; hint?: string;
}) {
  const [url, setUrl] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `media-${name}`;

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!accept.includes(file.type)) return setError(`Use ${accept.map((t) => t.split("/")[1].toUpperCase()).join(" or ")}.`);
    if (file.size > maxMb * 1024 * 1024) return setError(`Must be under ${maxMb} MB.`);
    setBusy(true);
    const supabase = supabaseBrowser();
    const path = `site/${name}-${crypto.randomUUID()}.${file.type.split("/")[1].replace("jpeg", "jpg")}`;
    const { error: uploadError } = await supabase.storage.from("media").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setBusy(false);
    if (uploadError) return setError("Upload failed. Try again.");
    setUrl(supabase.storage.from("media").getPublicUrl(path).data.publicUrl);
  }

  return (
    <div>
      <p className="font-semibold">{label}</p>
      <input type="hidden" name={name} value={url} />
      <p className="break-all text-sm text-muted">{url ? <a href={url} target="_blank" rel="noopener noreferrer">Current file</a> : "None"}</p>
      <div className="mt-1 flex flex-wrap gap-3">
        <label htmlFor={id} className="inline-flex min-h-tap cursor-pointer items-center rounded-full border-2 border-night px-4 font-semibold">
          {busy ? "Uploading…" : url ? "Replace" : "Upload"}
        </label>
        <input id={id} type="file" accept={accept.join(",")} className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        {url && <button type="button" onClick={() => setUrl("")} className="min-h-tap underline">Remove</button>}
      </div>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {error && <p role="alert" className="font-semibold text-[#B42318]">{error}</p>}
    </div>
  );
}
