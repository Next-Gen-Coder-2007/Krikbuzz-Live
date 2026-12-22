export type UserRole = "fan" | "admin";

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface UserWritePayload {
  name: string;
  email: string;
  role: UserRole;
  password?: string;
}

export interface UserFormValues {
  name: string;
  email: string;
  role: UserRole;
  password: string;
}

export type UserFormErrors = Partial<Record<keyof UserFormValues, string>>;

export const USER_ROLES: { value: UserRole; label: string }[] = [
  { value: "fan", label: "Fan" },
  { value: "admin", label: "Admin" },
];
