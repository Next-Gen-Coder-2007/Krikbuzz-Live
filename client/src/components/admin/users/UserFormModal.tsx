import { useEffect, useId, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import Modal from "../../Modal.tsx";
import {
  USER_ROLES,
  type ManagedUser,
  type UserFormErrors,
  type UserFormValues,
  type UserRole,
  type UserWritePayload,
} from "./types.ts";

interface UserFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialUser?: ManagedUser | null;
  currentUserId: string;
  submitting?: boolean;
  onClose: () => void;
  onSave: (values: UserWritePayload, editingId?: string) => void;
}

const DEFAULT_VALUES: UserFormValues = {
  name: "",
  email: "",
  role: "fan",
  password: "",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function UserFormModal({
  open,
  mode,
  initialUser,
  currentUserId,
  submitting = false,
  onClose,
  onSave,
}: UserFormModalProps) {
  const formId = useId();
  const [values, setValues] = useState<UserFormValues>(DEFAULT_VALUES);
  const [errors, setErrors] = useState<UserFormErrors>({});
  const [showPassword, setShowPassword] = useState(false);

  const isEditingSelf = mode === "edit" && initialUser?.id === currentUserId;

  useEffect(() => {
    if (!open) return;
    setValues(
      mode === "edit" && initialUser
        ? {
            name: initialUser.name,
            email: initialUser.email,
            role: initialUser.role,
            password: "",
          }
        : DEFAULT_VALUES,
    );
    setErrors({});
    setShowPassword(false);
  }, [open, mode, initialUser]);

  const setField = <K extends keyof UserFormValues>(key: K, value: UserFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const validate = (): UserFormErrors => {
    const next: UserFormErrors = {};
    const name = values.name.trim();
    const email = values.email.trim().toLowerCase();
    const password = values.password;

    if (!name) {
      next.name = "Name is required.";
    } else if (name.length < 2) {
      next.name = "Name must be at least 2 characters.";
    } else if (name.length > 80) {
      next.name = "Name must be 80 characters or fewer.";
    }

    if (!email) {
      next.email = "Email is required.";
    } else if (!EMAIL_RE.test(email)) {
      next.email = "Enter a valid email address.";
    }

    if (mode === "create") {
      if (!password) {
        next.password = "Password is required.";
      } else if (password.length < 6) {
        next.password = "Password must be at least 6 characters.";
      }
    } else if (password && password.length < 6) {
      next.password = "New password must be at least 6 characters.";
    }

    if (isEditingSelf && values.role !== "admin") {
      next.role = "You cannot remove admin access from your own account.";
    }

    return next;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const payload: UserWritePayload = {
      name: values.name.trim(),
      email: values.email.trim().toLowerCase(),
      role: values.role,
    };

    if (values.password) {
      payload.password = values.password;
    }

    onSave(payload, mode === "edit" ? initialUser?.id : undefined);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      eyebrow={mode === "create" ? "New Account" : "Update Account"}
      title={mode === "create" ? "Add New User" : `Edit ${initialUser?.name ?? "User"}`}
      closeOnBackdrop={!submitting}
      closeOnEscape={!submitting}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-60 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
          >
            {submitting
              ? mode === "create"
                ? "Creating..."
                : "Saving..."
              : mode === "create"
                ? "Create User"
                : "Save Changes"}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="user-name"
            className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
          >
            Full Name <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id="user-name"
            type="text"
            value={values.name}
            onChange={(e) => setField("name", e.target.value)}
            placeholder="e.g. Rahul Sharma"
            aria-invalid={Boolean(errors.name)}
            className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
              errors.name
                ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
            }`}
          />
          {errors.name && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="user-email"
            className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
          >
            Email <span className="text-[#DC2626]">*</span>
          </label>
          <input
            id="user-email"
            type="email"
            value={values.email}
            onChange={(e) => setField("email", e.target.value)}
            placeholder="name@example.com"
            aria-invalid={Boolean(errors.email)}
            className={`h-10 w-full rounded-lg border px-3 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
              errors.email
                ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
            }`}
          />
          {errors.email && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.email}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="user-role"
            className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
          >
            Role
          </label>
          <select
            id="user-role"
            value={values.role}
            disabled={isEditingSelf}
            onChange={(e) => setField("role", e.target.value as UserRole)}
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#111827] focus:border-[#3B82F6] focus:outline-none disabled:bg-[#F8FAFC] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
          >
            {USER_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          {isEditingSelf && (
            <p className="mt-1 text-xs text-[#64748B]">
              You cannot change your own role from Admin.
            </p>
          )}
          {errors.role && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.role}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="user-password"
            className="mb-1.5 block text-xs font-bold uppercase tracking-[0.08em] text-[#334155]"
          >
            {mode === "create" ? (
              <>
                Password <span className="text-[#DC2626]">*</span>
              </>
            ) : (
              <>
                New Password <span className="font-normal text-[#94A3B8]">(optional reset)</span>
              </>
            )}
          </label>
          <div className="relative">
            <input
              id="user-password"
              type={showPassword ? "text" : "password"}
              value={values.password}
              onChange={(e) => setField("password", e.target.value)}
              placeholder={
                mode === "create" ? "Minimum 6 characters" : "Leave blank to keep current password"
              }
              aria-invalid={Boolean(errors.password)}
              autoComplete="new-password"
              className={`h-10 w-full rounded-lg border pl-3 pr-10 text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none ${
                errors.password
                  ? "border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]"
                  : "border-[#E2E8F0] bg-white focus:border-[#3B82F6]"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#64748B] hover:text-[#111827] cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={2} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{errors.password}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
