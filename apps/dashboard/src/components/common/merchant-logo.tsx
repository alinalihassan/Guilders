import { useState } from "react";

import { cn } from "@/lib/utils";

type MerchantLogoProps = {
  name: string;
  logoUrl?: string | null;
  className?: string;
  imageClassName?: string;
};

export function MerchantLogo({ name, logoUrl, className, imageClassName }: MerchantLogoProps) {
  const [failed, setFailed] = useState(false);
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn(
          "size-8 shrink-0 rounded-full border bg-white object-cover",
          className,
          imageClassName,
        )}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        "bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full font-medium",
        className,
      )}
    >
      {initial}
    </span>
  );
}
