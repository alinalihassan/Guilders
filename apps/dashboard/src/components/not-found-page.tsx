import { Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  useEffect(() => {
    document.title = "Page not found · Guilders";
  }, []);

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center px-5">
      <h1 className="text-2xl font-semibold tracking-tight">This page doesn’t exist</h1>
      <p className="text-muted-foreground mt-2">
        The link may be old, or what it pointed to was deleted.
      </p>
      <Button asChild className="mt-6 self-start">
        <Link to="/">Go to Home</Link>
      </Button>
    </div>
  );
}
