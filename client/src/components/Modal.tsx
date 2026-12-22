import { useEffect, useId, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

export type ModalSize = "sm" | "md" | "lg" | "xl";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: string;
  description?: ReactNode;
  icon?: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
  role?: "dialog" | "alertdialog";
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  hideCloseButton?: boolean;
  bodyClassName?: string;
  className?: string;
  children?: ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

export default function Modal({
  open,
  onClose,
  title,
  eyebrow,
  description,
  icon,
  footer,
  size = "md",
  role = "dialog",
  closeOnBackdrop = true,
  closeOnEscape = true,
  hideCloseButton = false,
  bodyClassName = "px-5 py-5 sm:px-6",
  className = "",
  children,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open || !closeOnEscape) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeOnEscape, onClose]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role={role}
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={closeOnBackdrop ? onClose : undefined}
            aria-hidden="true"
            className="fixed inset-0 bg-[#0F172A]/50"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={`relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl border border-[#CBD5E1] bg-white ${SIZE_CLASSES[size]} ${className}`}
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#E2E8F0] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-start gap-3.5">
                {icon && <div className="shrink-0">{icon}</div>}
                <div className="min-w-0">
                  {eyebrow && (
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
                      {eyebrow}
                    </p>
                  )}
                  <h2
                    id={titleId}
                    className={`text-lg sm:text-xl font-extrabold tracking-tight text-[#111827] ${
                      eyebrow ? "mt-0.5" : ""
                    }`}
                  >
                    {title}
                  </h2>
                  {description && (
                    <div
                      id={descriptionId}
                      className="mt-1 text-sm leading-relaxed text-[#64748B]"
                    >
                      {description}
                    </div>
                  )}
                </div>
              </div>

              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              )}
            </div>

            {children !== undefined && (
              <div className={`min-h-0 flex-1 overflow-y-auto ${bodyClassName}`}>
                {children}
              </div>
            )}

            {footer && (
              <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5 sm:px-6">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
