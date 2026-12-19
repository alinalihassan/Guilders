import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform } from "react-native";

import { Row } from "@/components/ui";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { type Day, formatDay, fromDay, toDay } from "@/lib/date-range";

/** A row to choose a day: the compact picker on iOS, the calendar dialog on Android. */
export function DateRow({
  label = "Date",
  value,
  onChange,
}: {
  label?: string;
  value: Day;
  onChange: (day: Day) => void;
}) {
  const [open, setOpen] = useState(false);
  const scheme = useColorScheme();
  if (Platform.OS === "ios") {
    return (
      <Row
        title={label}
        trailing={
          <DateTimePicker
            value={fromDay(value)}
            mode="date"
            themeVariant={scheme}
            display="compact"
            onValueChange={(_event, date) => onChange(toDay(date))}
          />
        }
      />
    );
  }
  return (
    <>
      <Row
        title={label}
        value={formatDay(value, { weekday: true, year: true })}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <DateTimePicker
          value={fromDay(value)}
          mode="date"
          themeVariant={scheme}
          onDismiss={() => setOpen(false)}
          onValueChange={(_event, date) => {
            setOpen(false);
            onChange(toDay(date));
          }}
        />
      ) : null}
    </>
  );
}
