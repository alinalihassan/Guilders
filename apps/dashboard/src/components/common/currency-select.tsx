import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCurrencies } from "@/lib/queries/useCurrencies";
import { sortCurrencies } from "@/lib/utils/currencies";

export function CurrencySelect({
  value,
  onChange,
  id,
  showName = false,
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  id?: string;
  showName?: boolean;
  className?: string;
}) {
  const { data: currencies } = useCurrencies();
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label="Currency" className={className}>
        <SelectValue placeholder="Currency" />
      </SelectTrigger>
      <SelectContent>
        {sortCurrencies(currencies).map((currency) => (
          <SelectItem key={currency.code} value={currency.code}>
            {showName ? `${currency.code} – ${currency.name}` : currency.code}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
