"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/States";

/** Route error boundary: designed state with retry; the digest goes to the console for log correlation. */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="ada-container">
      <ErrorState onRetry={reset} />
    </div>
  );
}
