import { type ReactNode, useState } from "react";

import { cn } from "@/lib/utils";

type MerchantLogoProps = {
  name: string;
  logoUrl?: string | null;
  className?: string;
  imageClassName?: string;
  /** Shown without a logo, in place of the first letter. */
  fallback?: ReactNode;
};

/** The icon service answers with a tiny globe when a website has no icon of its own. */
const SMALLEST = 16;

export function MerchantLogo({
  name,
  logoUrl,
  className,
  imageClassName,
  fallback,
}: MerchantLogoProps) {
  const [failed, setFailed] = useState(false);
  const initial = name.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? "?";

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt=""
        loading="lazy"
        onLoad={({ currentTarget: image }) => {
          if (image.naturalWidth && image.naturalWidth <= SMALLEST) setFailed(true);
        }}
        onError={() => setFailed(true)}
        className={cn(
          "size-8 shrink-0 rounded-full border bg-white object-cover",
          className,
          imageClassName,
        )}
      />
    );
  }

  if (fallback) return fallback;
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
