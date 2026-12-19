import type { Recurring } from "@guilders/api/types";
import { router } from "expo-router";
import { View } from "react-native";

import { MerchantLogo } from "@/components/logos";
import { useMoneyText } from "@/components/money";
import { Days } from "@/components/plain/charts";
import {
  BackTop,
  CategoryMark,
  Fact,
  Heading,
  Headline,
  Page,
  Under,
  Words,
} from "@/components/plain/kit";
import { EDGE, usePlain } from "@/components/plain/theme";
import { formatDay, formatMonth, today } from "@/lib/date-range";
import { useCategories } from "@/lib/queries/useCategories";
import { useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useUser } from "@/lib/queries/useUser";
import { daysUntil, occurrencesIn } from "@/lib/recurring";

/** What still has to be paid this month, and everything that keeps coming back. */
export default function BillsPage() {
  const { data } = useRecurring();
  const { data: user } = useUser();
  const { data: merchants } = useMerchants();
  const { data: categories } = useCategories();
  const moneyText = useMoneyText();
  const plain = usePlain();
  const currency = user?.currency ?? "EUR";
  const month = today().slice(0, 7);
  const byNext = (a: Recurring, b: Recurring) => a.next_date.localeCompare(b.next_date);
  const bills = (data ?? []).filter((item) => item.last_amount < 0).toSorted(byNext);
  const income = (data ?? []).filter((item) => item.last_amount >= 0).toSorted(byNext);
  const monthly = (items: Recurring[]) =>
    items.reduce((sum, item) => sum + Math.abs(item.monthly_converted), 0);

  let paid = 0;
  let coming = 0;
  const days = new Map<number, { paid: number; coming: number }>();
  for (const item of bills) {
    // Amounts are in the payment's own currency; this is what one of them is in the user's.
    const rate = item.monthly_amount ? item.monthly_converted / item.monthly_amount : 1;
    for (const occurrence of occurrencesIn(item, month)) {
      const amount = Math.abs(occurrence.amount * rate);
      const number = Number(occurrence.day.slice(8));
      const day = days.get(number) ?? { paid: 0, coming: 0 };
      if (occurrence.paid) {
        paid += amount;
        day.paid += amount;
      } else {
        coming += amount;
        day.coming += amount;
      }
      days.set(number, day);
    }
  }
  const money = (amount: number) => moneyText(amount, currency, { cents: false });

  if (data?.length === 0) {
    return (
      <Page top={<BackTop />}>
        <Headline>No bills</Headline>
        <View style={{ paddingHorizontal: EDGE, paddingTop: 12 }}>
          <Words quiet size={20}>
            They show up here once they have come by a few times. Or open a payment and say that it
            repeats.
          </Words>
        </View>
      </Page>
    );
  }

  const paidOn = (item: Recurring) =>
    item.history.findLast((payment) => payment.date.startsWith(month))?.date;
  const rows = (items: Recurring[]) =>
    items.map((item) => {
      const merchant = merchants?.find((candidate) => candidate.id === item.merchant_id);
      const category = categories?.find((candidate) => candidate.id === item.category_id);
      return (
        <Fact
          key={item.key}
          testID={`recurring-${item.key}`}
          size={17}
          leading={
            <MerchantLogo
              name={merchant?.name ?? "?"}
              logoUrl={merchant?.logo_url}
              size={44}
              disc={plain.soft}
              fallback={category ? <CategoryMark icon={category.icon} size={44} /> : undefined}
            />
          }
          label={merchant?.name ?? "Payment"}
          note={
            item.missed_date
              ? `Expected ${formatDay(item.missed_date)}, not seen since`
              : paidOn(item)
                ? `Paid ${formatDay(paidOn(item)!)}, next ${formatDay(item.next_date)}`
                : `${formatDay(item.next_date)}, ${daysUntil(item.next_date)}`
          }
          noteColor={item.missed_date ? plain.ink : undefined}
          amount={item.last_amount}
          currency={item.currency}
          cents
          sign
          onPress={() => router.push({ pathname: "/recurring/[key]", params: { key: item.key } })}
        />
      );
    });

  return (
    <Page top={<BackTop />}>
      <Headline>{data ? money(coming || paid) : " "}</Headline>
      <Under
        first={data ? `${coming ? "to pay" : "paid"} in ${formatMonth(month)}` : null}
        rest={coming && paid ? `${money(paid)} paid` : null}
      />
      <View style={{ height: 150, marginTop: 28 }}>
        {data ? <Days month={month} days={days} height={150} /> : null}
      </View>
      {data ? (
        <>
          <View style={{ marginTop: 24 }}>
            <Fact label="Bills a month" amount={monthly(bills)} currency={currency} />
            {income.length ? (
              <Fact label="Income a month" amount={monthly(income)} currency={currency} />
            ) : null}
          </View>
          <View style={{ marginTop: 20 }}>{rows(bills)}</View>
          {income.length ? (
            <>
              <Heading>Income</Heading>
              {rows(income)}
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
