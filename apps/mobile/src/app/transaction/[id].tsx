import type { Recurring, Transaction, TransactionKind } from "@guilders/api/types";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { Stack } from "expo-router/stack";
import { useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";

import { DateRow } from "@/components/date-row";
import { EmptyState } from "@/components/empty-state";
import { TransactionLogo } from "@/components/logos";
import { Money } from "@/components/money";
import { SheetClose } from "@/components/sheet";
import { RowsSkeleton } from "@/components/skeleton";
import { Card, FieldRow, Input, Note, Row, Screen, Section } from "@/components/ui";
import { api, rpcJson } from "@/lib/api";
import { formatDay } from "@/lib/date-range";
import { isDateOnlyTimestamp, useFormattedTime } from "@/lib/format-time";
import { toolbarIcon } from "@/lib/icons";
import { parseAmount } from "@/lib/money";
import { showTransactions } from "@/lib/navigate";
import { pick } from "@/lib/picker";
import { pickCategory } from "@/lib/pickers";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useAddRecurring, useDecideRecurring, useRecurring } from "@/lib/queries/useInsights";
import { useMerchants } from "@/lib/queries/useMerchants";
import { useTags } from "@/lib/queries/useTags";
import {
  queryKey,
  useBulkUpdateTransactions,
  useRemoveTransaction,
  useSaveTransaction,
} from "@/lib/queries/useTransactions";
import { CADENCE_LABEL } from "@/lib/recurring";
import { colors } from "@/theme/colors";

const KINDS: Record<TransactionKind, { label: string; detail: string }> = {
  standard: { label: "Payment", detail: "Counts as spending or income" },
  transfer: { label: "Transfer", detail: "Between your own accounts, so it counts as neither" },
  refund: { label: "Refund", detail: "Money back, which lowers spending" },
};

const REASON: Record<string, string> = {
  rule: "Filed by one of your rules.",
  history: "Where you put this shop before.",
  known: "A shop Guilders knows.",
  ai: "A guess. Choose a category to confirm or correct it.",
};

export default function TransactionScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const {
    data: transaction,
    isLoading,
    error,
  } = useQuery({
    queryKey: [...queryKey, "one", id],
    queryFn: async () =>
      rpcJson<Transaction>(await api.transaction[":id"].$get({ param: { id: String(id) } })),
  });

  return (
    <>
      <SheetClose />
      {transaction ? (
        <Details transaction={transaction} />
      ) : isLoading ? (
        <Screen>
          <Card>
            <RowsSkeleton rows={5} />
          </Card>
        </Screen>
      ) : (
        <EmptyState
          symbol="exclamationmark.triangle"
          title="Transaction not found"
          message={error?.message ?? "It may have been deleted."}
        />
      )}
    </>
  );
}

function Details({ transaction }: { transaction: Transaction }) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: merchants } = useMerchants();
  const { data: tags } = useTags();
  const save = useSaveTransaction(transaction);
  const change = useBulkUpdateTransactions();
  const remove = useRemoveTransaction();
  const account = accounts?.find((item) => item.id === transaction.account_id);
  const category = categories?.find((item) => item.id === transaction.category_id);
  const merchant = merchants?.find((item) => item.id === transaction.merchant_id);
  const other = accounts?.find((item) => item.id === transaction.other_side?.account_id);
  const amount = Number(transaction.amount);
  const isTransfer = transaction.kind === "transfer";
  // What a bank sent stays as the bank said it.
  const manual =
    transaction.provider_transaction_id == null && account?.institution_connection_id == null;
  const title = isTransfer
    ? other
      ? `${amount < 0 ? "To" : "From"} ${other.name}`
      : "Transfer"
    : (merchant?.name ?? transaction.description);
  const day = String(transaction.timestamp).slice(0, 10);
  const time = useFormattedTime(new Date(transaction.timestamp));
  const [amountText, setAmountText] = useState(Math.abs(amount).toFixed(2));
  const [description, setDescription] = useState(transaction.description);
  const [notes, setNotes] = useState(transaction.notes);
  const target = { ids: [transaction.id] };
  const saveNotes = save.mutate;
  const savedNotes = transaction.notes;

  // A note has no Done key, so it is saved a moment after the typing stops.
  useEffect(() => {
    if (notes === savedNotes) return;
    const timer = setTimeout(() => saveNotes({ notes }), 700);
    return () => clearTimeout(timer);
  }, [notes, savedNotes, saveNotes]);
  // Leaving before that moment still saves it.
  const unsaved = useRef<string | null>(null);
  useEffect(() => {
    unsaved.current = notes === savedNotes ? null : notes;
  }, [notes, savedNotes]);
  useEffect(
    () => () => {
      if (unsaved.current != null) saveNotes({ notes: unsaved.current });
    },
    [saveNotes],
  );

  const confirmDelete = () =>
    Alert.alert(
      "Delete this transaction?",
      manual ? "The account's balance changes with it." : undefined,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => remove.mutate(transaction, { onSuccess: () => router.back() }),
        },
      ],
    );

  const saveAmount = () => {
    const value = Math.abs(parseAmount(amountText) ?? 0);
    if (!value) return setAmountText(Math.abs(amount).toFixed(2));
    const next = (amount < 0 ? -value : value).toFixed(2);
    if (Number(next) !== amount) save.mutate({ amount: next });
  };

  return (
    <>
      <Stack.Toolbar placement="right" tintColor={colors.label}>
        <Stack.Toolbar.Button
          icon={toolbarIcon("trash")}
          accessibilityLabel="Delete transaction"
          onPress={confirmDelete}
        />
      </Stack.Toolbar>
      <Screen>
        <View style={{ alignItems: "center", gap: 8, paddingTop: 4 }}>
          <TransactionLogo
            size={60}
            item={{
              amount: transaction.amount,
              kind: transaction.kind,
              image: transaction.image,
              description: transaction.description,
              title,
              merchant,
            }}
          />
          <Text
            numberOfLines={2}
            style={{ fontSize: 20, fontWeight: "600", color: colors.label, textAlign: "center" }}
          >
            {title}
          </Text>
          <Money
            testID="transaction-amount"
            value={amount}
            currency={transaction.currency}
            signed={!isTransfer}
            style={{ fontSize: 36, fontWeight: "700" }}
          />
          <Text style={{ fontSize: 15, color: colors.secondaryLabel }}>
            {formatDay(day, { weekday: true, year: true })}
            {/* A bank that only says the day gets no time: noon would be made up. */}
            {isDateOnlyTimestamp(new Date(transaction.timestamp)) ? "" : ` at ${time}`}
          </Text>
        </View>

        <Section
          footer={
            isTransfer
              ? undefined
              : transaction.category_id == null
                ? "Choose a category and the rest of this shop's payments follow."
                : (REASON[transaction.category_source ?? ""] ?? undefined)
          }
        >
          {isTransfer ? null : (
            <Row
              testID="choose-category"
              title="Category"
              value={category?.name ?? "Choose"}
              chevron
              onPress={() =>
                pickCategory({
                  categories: categories?.filter(
                    (item) =>
                      item.classification ===
                      (amount > 0 && transaction.kind === "standard" ? "income" : "expense"),
                  ),
                  value: transaction.category_id,
                  onSelect: (categoryId) =>
                    change.mutate({ target, change: { category_id: categoryId } }),
                })
              }
            />
          )}
          <Row
            testID="choose-kind"
            title="Counts as"
            value={KINDS[transaction.kind].label}
            chevron
            onPress={() =>
              pick<TransactionKind>({
                title: "Counts as",
                value: transaction.kind,
                options: (Object.keys(KINDS) as TransactionKind[]).map((kind) => ({
                  value: kind,
                  label: KINDS[kind].label,
                  detail: KINDS[kind].detail,
                })),
                onSelect: (kind) => change.mutate({ target, change: { kind } }),
              })
            }
          />
          {transaction.kind === "standard" && transaction.merchant_id != null ? (
            <Repeats transaction={transaction} />
          ) : null}
        </Section>

        <Section>
          {account ? <Row title="Account" value={account.name} /> : null}
          {manual ? (
            <FieldRow
              testID="edit-amount"
              label="Amount"
              value={amountText}
              onChangeText={setAmountText}
              onEndEditing={saveAmount}
              keyboardType="decimal-pad"
            />
          ) : null}
          {manual ? (
            <DateRow
              value={day}
              onChange={(next) => save.mutate({ timestamp: new Date(`${next}T12:00:00.000Z`) })}
            />
          ) : null}
          {manual ? (
            <FieldRow
              testID="edit-description"
              label="For"
              value={description}
              onChangeText={setDescription}
              onEndEditing={() => {
                const next = description.trim();
                if (next && next !== transaction.description) save.mutate({ description: next });
                else setDescription(transaction.description);
              }}
              maxLength={200}
            />
          ) : (
            <View style={{ padding: 16, gap: 4 }}>
              <Text style={{ fontSize: 13, color: colors.secondaryLabel }}>From your bank</Text>
              <Text selectable style={{ fontSize: 15, lineHeight: 20, color: colors.label }}>
                {transaction.description}
              </Text>
            </View>
          )}
        </Section>

        {tags?.length ? (
          <Section title="Tags">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12 }}>
              {tags.map((tag) => {
                const on = transaction.tags.some((item) => item.id === tag.id);
                const ids = transaction.tags.map((item) => item.id);
                return (
                  <Text
                    key={tag.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() =>
                      save.mutate({
                        tag_ids: on ? ids.filter((item) => item !== tag.id) : [...ids, tag.id],
                      })
                    }
                    style={{
                      overflow: "hidden",
                      fontSize: 15,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 16,
                      color: on ? colors.onAccent : colors.label,
                      backgroundColor: on ? colors.accent : colors.fill,
                    }}
                  >
                    {tag.name}
                  </Text>
                );
              })}
            </View>
          </Section>
        ) : null}

        <Section title="Notes">
          <Input
            testID="notes"
            value={notes}
            onChangeText={setNotes}
            placeholder="Add a note"
            multiline
            style={{ minHeight: 80, textAlignVertical: "top" }}
          />
        </Section>

        {merchant && !isTransfer ? (
          <Section>
            <Row
              title={`Everything from ${merchant.name}`}
              chevron
              titleStyle={{ color: colors.accent }}
              onPress={() => {
                router.back();
                showTransactions({ merchant: merchant.id });
              }}
            />
          </Section>
        ) : null}
        {save.isPending || change.isPending ? (
          <Note style={{ textAlign: "center" }}>Saving…</Note>
        ) : null}
      </Screen>
    </>
  );
}

/** Whether a payment comes back, which can be said before there's a pattern to detect. */
function Repeats({ transaction }: { transaction: Transaction }) {
  const { data: recurring } = useRecurring();
  const add = useAddRecurring();
  const decide = useDecideRecurring();
  const item = recurring?.find((candidate) =>
    candidate.history.some((payment) => payment.transaction_id === transaction.id),
  );
  const cadence = add.isPending ? add.variables.cadence : item?.cadence;
  return (
    <Row
      testID="choose-repeats"
      title="Repeats"
      value={cadence ? CADENCE_LABEL[cadence] : "No"}
      chevron
      onPress={() =>
        pick<Recurring["cadence"] | null>({
          title: "Repeats",
          value: cadence ?? null,
          options: [
            { value: null, label: "No" },
            ...(Object.keys(CADENCE_LABEL) as Recurring["cadence"][]).map((value) => ({
              value,
              label: CADENCE_LABEL[value],
            })),
          ],
          onSelect: (value) => {
            if (value) add.mutate({ transaction_id: transaction.id, cadence: value });
            else if (item) decide.mutate({ keys: [item.key], status: "dismissed" });
          },
        })
      }
    />
  );
}
