import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

export function Spinner({ className, ...props }) {
  // Decorative: the loading state is always conveyed by adjacent text or an
  // aria-label/aria-busy on the invoking control, so hide the icon itself
  // from assistive tech instead of exposing a nameless graphic.
  return <Loader2 aria-hidden="true" className={cn("h-4 w-4 animate-spin", className)} {...props} />;
}

export function PageLoader({ label = "Loading..." }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-primary" />
      <p className="text-sm">{label}</p>
    </div>
  );
}
