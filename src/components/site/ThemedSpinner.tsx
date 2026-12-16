import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemedSpinner({
  label,
  size = "sm",
  tone = "primary",
  className,
}: {
  label: string;
  size?: "sm" | "md";
  tone?: "primary" | "inverse";
  className?: string;
}) {
  const iconSize = size === "md" ? "size-5" : "size-4";

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2",
        tone === "primary" ? "text-primary" : "text-primary-foreground",
        className,
      )}
    >
      <span
        className={cn(
          "grid shrink-0 place-items-center rounded-full border border-primary/30 bg-primary/10",
          tone === "inverse" && "border-primary-foreground/30 bg-primary-foreground/10",
          size === "md" ? "size-9" : "size-7",
        )}
      >
        <LoaderCircle
          aria-hidden="true"
          className={cn(
            "animate-spin",
            iconSize,
            tone === "primary" ? "text-primary" : "text-primary-foreground",
          )}
        />
      </span>
      <span>{label}</span>
    </span>
  );
}
