import { useRef, useState, type ChangeEvent } from "react";
import { Loader2, Trash2, UploadCloud } from "lucide-react";
import { api, getApiErrorMessage } from "../api/client.ts";

interface ImageUploadProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  error?: string | undefined;
  required?: boolean;
  hint?: string;
}

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_SIZE_BYTES = 2 * 1024 * 1024;

export default function ImageUpload({
  label,
  value,
  onChange,
  onUploadingChange,
  error,
  required = false,
  hint = "PNG, JPG, WebP, or GIF up to 2 MB. Stored in MongoDB GridFS.",
}: ImageUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const setLoading = (next: boolean) => {
    setUploading(next);
    onUploadingChange?.(next);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);

    if (!ALLOWED_TYPES.has(file.type)) {
      setUploadError("Only PNG, JPEG, WebP, and GIF images are allowed.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setUploadError("Image must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("image", file);

    setLoading(true);
    try {
      const { data } = await api.post<{ url: string }>("/uploads", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      onChange(data.url);
    } catch (err) {
      setUploadError(getApiErrorMessage(err, "Failed to upload image."));
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  const displayedError = uploadError || error;

  return (
    <div>
      <span className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]">
        {label} {required && <span className="text-[#DC2626]">*</span>}
      </span>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => void handleFileChange(e)}
        className="sr-only"
      />

      <div
        className={`flex items-center gap-4 rounded-lg border p-3.5 transition-colors ${
          displayedError
            ? "border-[#DC2626] bg-[#FEF2F2]/40"
            : "border-[#E2E8F0] bg-[#F8FAFC]"
        }`}
      >
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#CBD5E1] bg-white">
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" strokeWidth={2} />
          ) : value ? (
            <img src={value} alt={`${label} preview`} className="h-full w-full object-contain p-1" />
          ) : (
            <UploadCloud className="h-6 w-6 text-[#94A3B8]" strokeWidth={1.75} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#F1F5F9] disabled:opacity-60 cursor-pointer"
            >
              <UploadCloud className="h-3.5 w-3.5" strokeWidth={2} />
              {uploading ? "Uploading..." : value ? "Replace Image" : "Upload Image"}
            </button>
            {value && !uploading && (
              <button
                type="button"
                onClick={() => {
                  setUploadError(null);
                  onChange("");
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#FECACA] bg-white px-2.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEF2F2] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                Remove
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-[#64748B]">{hint}</p>
        </div>
      </div>

      {displayedError && (
        <p className="mt-1 text-xs font-medium text-[#DC2626]">{displayedError}</p>
      )}
    </div>
  );
}
