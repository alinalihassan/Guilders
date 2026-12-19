import type { Recurring } from "@guilders/api/types";

import { useCategories } from "@/lib/queries/useCategories";
import { useMerchants } from "@/lib/queries/useMerchants";
import { cn } from "@/lib/utils";

import { CategoryColorIcon } from "./category-color-icon";
import { MerchantLogo } from "./merchant-logo";

/** The company's logo, or else what kind of payment it is. */
export function RecurringLogo({
  item,
  className,
}: {
  item: Pick<Recurring, "merchant_id" | "category_id">;
  className?: string;
}) {
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
  const category = categories?.find((candidate) => candidate.id === item.category_id);
  return (
    <MerchantLogo
      key={merchant?.logo_url}
      name={merchant?.name ?? ""}
      logoUrl={merchant?.logo_url}
      className={className}
      fallback={
        category && (
          <CategoryColorIcon
            category={category}
            className={cn("size-8 p-0 [&>svg]:size-[56%]", className)}
          />
        )
      }
    />
  );
}
