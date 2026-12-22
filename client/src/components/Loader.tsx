interface LoaderProps {
  fullScreen?: boolean;
  size?: "sm" | "md" | "lg";
  text?: string;
  className?: string;
}

const SIZES = {
  sm: "h-4 w-4 border-2",
  md: "h-8 w-8 border-[3px]",
  lg: "h-12 w-12 border-4",
};

export default function Loader({
  fullScreen = false,
  size = "md",
  text,
  className = "",
}: LoaderProps) {
  const spinner = (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`block rounded-full border-[#E5E7EB] border-t-[#3B82F6] animate-spin ${SIZES[size]}`}
      />
      {text ? (
        <span className="text-sm font-medium text-[#6B7280]">{text}</span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <main className="min-h-screen w-full bg-white flex items-center justify-center px-4">
        {spinner}
      </main>
    );
  }

  return spinner;
}
