"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { errMsg, toast } from "@/components/ui";
import { uploadImage } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ImagePicker({ storeId, value, onChange, className, label = "Upload image" }: { storeId: string; value: string; onChange: (url: string) => void; className?: string; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border-2 border-dashed border-zpurple-soft/70 bg-zpink-50/40", className)}>
      {value ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="" className="size-full object-cover" />
          <button type="button" onClick={() => onChange("")} className="absolute right-2 top-2 rounded-full bg-white/90 p-1 shadow hover:bg-white" aria-label="Remove image">
            <X className="size-4" />
          </button>
        </>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} className="flex size-full flex-col items-center justify-center gap-1 text-xs font-semibold text-zpurple">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          {busy ? "Uploading…" : label}
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try {
            onChange(await uploadImage(storeId, f));
          } catch (err) {
            toast.error(errMsg(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
