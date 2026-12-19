import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Pill, Press, Words } from "@/components/plain/kit";
import { ADD_BUTTON, barBottom } from "@/components/plain/tab-bar";
import { BOLD, EDGE, fitSize, TIGHT, usePlain } from "@/components/plain/theme";
import { SymbolView } from "@/components/symbol";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { type Day, formatDay, fromDay, toDay, today } from "@/lib/date-range";
import type { AppSymbol } from "@/lib/icons";
import { currencySymbol, formatMoney } from "@/lib/money";
import { pick } from "@/lib/picker";
import { accountOptions, pickCategory } from "@/lib/pickers";
import { useAccounts } from "@/lib/queries/useAccounts";
import { useCategories } from "@/lib/queries/useCategories";
import { useAddTransaction } from "@/lib/queries/useTransactions";

const KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  [".", "0", "back"],
];

/** The colour of the text, let through by the page behind it. */
function faint(color: string, opacity: number) {
  return (
    color +
    Math.round(opacity * 255)
      .toString(16)
      .padStart(2, "0")
  );
}

/** What an amount becomes with one more key, or null when that key makes no sense. */
function typed(amount: string, key: string): string | null {
  if (key === "back") return amount.slice(0, -1);
  if (key === ".") return amount.includes(".") ? null : `${amount || "0"}.`;
  const next = amount === "0" ? key : amount + key;
  return /^\d{1,7}(\.\d{0,2})?$/.test(next) ? next : null;
}

/** "1234.5" as it is read: "1,234.5". */
function grouped(amount: string) {
  const [whole = "", cents] = amount.split(".");
  const thousands = (whole || "0").replace(/\B(?=(\d{3})+$)/g, ",");
  return cents == null ? thousands : `${thousands}.${cents}`;
}

/** First how much, then what for. The only page in colour. */
export default function NewTransaction() {
  const plain = usePlain();
  const params = useLocalSearchParams<{ account?: string }>();
  const { data: allAccounts } = useAccounts();
  const { data: categories } = useCategories();
  const add = useAddTransaction();
  const insets = useSafeAreaInsets();
  // Money goes in and out of accounts, not of the shares inside one.
  const accounts = (allAccounts ?? []).filter((item) => item.parent == null && item.ticker == null);
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"out" | "in" | null>(null);
  const [description, setDescription] = useState("");
  const [chosenAccount, setAccount] = useState<number | undefined>(
    params.account ? Number(params.account) : undefined,
  );
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [day, setDay] = useState(today());
  // Most people spend from one account, so start there.
  const account =
    accounts.find((item) => item.id === chosenAccount) ??
    accounts.find((item) => item.subtype === "depository") ??
    accounts[0];
  const category = categories?.find((item) => item.id === categoryId);
  const none = allAccounts != null && accounts.length === 0;

  return (
    <Reveal>
      {(close) => {
        const back = () => (direction ? setDirection(null) : close());
        const submit = () => {
          if (!account || !direction || !description.trim()) return;
          const value = Number(amount);
          // Noon, so the day is the same in every time zone.
          add.mutate(
            {
              account_id: account.id,
              amount: (direction === "out" ? -value : value).toFixed(2),
              currency: account.currency,
              description: description.trim(),
              category_id: categoryId,
              timestamp: new Date(`${day}T12:00:00.000Z`),
            },
            {
              onSuccess: () => {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                close();
              },
            },
          );
        };
        return (
          <View style={{ flex: 1, paddingTop: insets.top }}>
            <View style={{ paddingHorizontal: EDGE - 8, height: 44, justifyContent: "center" }}>
              <IconButton
                symbol={direction ? "chevron.left" : "xmark"}
                label={direction ? "Back to the amount" : "Close"}
                onPress={back}
              />
            </View>
            {none ? (
              <View style={{ flex: 1, justifyContent: "center", padding: EDGE, gap: 24 }}>
                <Words bold size={44} color={plain.onAccent}>
                  Add an account first.
                </Words>
                <Pill
                  title="Add an account"
                  color={plain.onAccent}
                  ink={plain.accent}
                  onPress={() => router.replace("/account/new")}
                />
              </View>
            ) : direction ? (
              <Details
                key="details"
                amount={formatMoney(Number(amount), account?.currency ?? "EUR", {
                  cents: amount.includes("."),
                  sign: direction === "in",
                })}
                direction={direction}
                description={description}
                setDescription={setDescription}
                saving={add.isPending}
                onSubmit={submit}
              >
                <Choice
                  testID="choose-category"
                  label={category?.name ?? "Any category"}
                  onPress={() =>
                    pickCategory({
                      categories: categories?.filter(
                        (item) =>
                          item.classification === (direction === "out" ? "expense" : "income"),
                      ),
                      value: categoryId,
                      none: "Work it out for me",
                      onSelect: setCategoryId,
                    })
                  }
                />
                <DayChoice value={day} onChange={setDay} />
                <Choice
                  testID="choose-account"
                  label={account?.name ?? "Account"}
                  onPress={() =>
                    pick({
                      title: "Account",
                      value: account?.id,
                      options: accountOptions(accounts),
                      onSelect: setAccount,
                    })
                  }
                />
              </Details>
            ) : (
              <Keypad
                key="keypad"
                symbol={currencySymbol(account?.currency ?? "EUR")}
                amount={amount}
                onChange={setAmount}
                onDone={setDirection}
                bottom={insets.bottom}
              />
            )}
          </View>
        );
      }}
    </Reveal>
  );
}

/** The round button grows until it is the page, and shrinks back into it when it closes. */
function Reveal({ children }: { children: (close: () => void) => ReactNode }) {
  // The page is dark in light mode, and the other way around.
  const scheme = useColorScheme();
  const plain = usePlain();
  const { width, height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const radius = ADD_BUTTON.size / 2;
  const x = width - ADD_BUTTON.right - radius;
  const y = height - barBottom(bottom) - radius;
  const full = Math.hypot(x, y) + 40;
  const open = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  const circle = useAnimatedStyle(() => ({
    transform: [{ scale: (radius + (full - radius) * open.get()) / full }],
  }));
  const close = () => {
    if (closing) return;
    setClosing(true);
    open.set(
      withTiming(0, { duration: 300, easing: Easing.inOut(Easing.cubic) }, () =>
        scheduleOnRN(router.back),
      ),
    );
  };
  return (
    <View
      style={{ flex: 1, overflow: "hidden" }}
      onLayout={() =>
        open.set(withTiming(1, { duration: 380, easing: Easing.inOut(Easing.cubic) }))
      }
    >
      <StatusBar style={scheme === "dark" ? "dark" : "light"} />
      <Animated.View
        style={[
          {
            position: "absolute",
            left: x - full,
            top: y - full,
            width: full * 2,
            height: full * 2,
            borderRadius: full,
            backgroundColor: plain.accent,
          },
          circle,
        ]}
      />
      {closing ? null : (
        <Animated.View
          entering={FadeIn.delay(200).duration(180)}
          exiting={FadeOut.duration(100)}
          style={{ flex: 1 }}
        >
          {children(close)}
        </Animated.View>
      )}
    </View>
  );
}

function IconButton({
  symbol,
  label,
  onPress,
}: {
  symbol: AppSymbol;
  label: string;
  onPress: () => void;
}) {
  const plain = usePlain();
  return (
    <Press accessibilityLabel={label} scale={0.85} hitSlop={8} onPress={onPress}>
      <View style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}>
        <SymbolView name={symbol} size={22} weight="bold" tintColor={plain.onAccent} />
      </View>
    </Press>
  );
}

function Keypad({
  symbol,
  amount,
  onChange,
  onDone,
  bottom,
}: {
  symbol: string;
  amount: string;
  onChange: (amount: string) => void;
  onDone: (direction: "out" | "in") => void;
  bottom: number;
}) {
  const plain = usePlain();
  const { width } = useWindowDimensions();
  const shake = useSharedValue(0);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const refuse = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    const step = (to: number) => withTiming(to, { duration: 50 });
    shake.set(withSequence(step(-10), step(10), step(-6), step(6), step(0)));
  };
  const press = (key: string) => {
    const next = typed(amount, key);
    if (next == null) return refuse();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange(next);
  };
  const done = (direction: "out" | "in") => (Number(amount) > 0 ? onDone(direction) : refuse());
  const text = symbol + grouped(amount);
  const size = fitSize(text, width - EDGE * 2, 128);
  return (
    <View style={{ flex: 1, paddingBottom: barBottom(bottom) }}>
      <View style={{ flex: 1, justifyContent: "center" }} accessibilityLabel={text} accessible>
        <Animated.View style={[{ flexDirection: "row", justifyContent: "center" }, shaking]}>
          {[...text].map((character, index) => (
            <Animated.View
              key={`${index}-${character}`}
              entering={amount ? ZoomIn.duration(140).easing(Easing.out(Easing.quad)) : undefined}
              // Set closer by the box, not by letter spacing, which would cut the digit off.
              style={{ marginHorizontal: (-size * TIGHT) / 2 }}
              layout={LinearTransition.duration(140)}
            >
              <Text
                allowFontScaling={false}
                style={{
                  fontFamily: BOLD,
                  fontSize: size,
                  lineHeight: Math.round(size * 1.2),
                  color: plain.onAccent,
                }}
              >
                {character}
              </Text>
            </Animated.View>
          ))}
        </Animated.View>
      </View>
      <View style={{ paddingHorizontal: EDGE }}>
        {KEYS.map((row) => (
          <View key={row[0]} style={{ flexDirection: "row" }}>
            {row.map((key) => (
              <Press
                key={key}
                testID={`key-${key}`}
                accessibilityLabel={key === "back" ? "Delete" : key === "." ? "Point" : key}
                scale={0.8}
                onPress={() => press(key)}
                onLongPress={key === "back" ? () => onChange("") : undefined}
                style={{ flex: 1 }}
              >
                <View style={{ height: 76, alignItems: "center", justifyContent: "center" }}>
                  {key === "back" ? (
                    <SymbolView
                      name="chevron.left"
                      size={24}
                      weight="bold"
                      tintColor={plain.onAccent}
                    />
                  ) : (
                    <Words bold size={30} color={plain.onAccent} allowFontScaling={false}>
                      {key}
                    </Words>
                  )}
                </View>
              </Press>
            ))}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: EDGE, paddingTop: 16 }}>
        <Pill
          wide
          testID="received"
          title="Received"
          color={faint(plain.onAccent, 0.14)}
          ink={plain.onAccent}
          onPress={() => done("in")}
        />
        <Pill
          wide
          testID="spent"
          title="Spent"
          color={plain.onAccent}
          ink={plain.accent}
          onPress={() => done("out")}
        />
      </View>
    </View>
  );
}

function Details({
  amount,
  direction,
  description,
  setDescription,
  saving,
  onSubmit,
  children,
}: {
  amount: string;
  direction: "out" | "in";
  description: string;
  setDescription: (text: string) => void;
  saving: boolean;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const plain = usePlain();
  const insets = useSafeAreaInsets();
  const ready = description.trim() !== "" && !saving;
  const line = {
    fontFamily: BOLD,
    fontSize: 44,
    letterSpacing: -1.6,
    color: plain.onAccent,
  } as const;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: EDGE, paddingTop: 20 }}
      >
        <Text style={line}>
          {amount}
          <Text style={{ color: faint(plain.onAccent, 0.6) }}>
            {direction === "out" ? " on" : " from"}
          </Text>
        </Text>
        <TextInput
          testID="description"
          value={description}
          onChangeText={setDescription}
          autoFocus
          multiline
          scrollEnabled={false}
          maxLength={200}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={onSubmit}
          placeholder={direction === "out" ? "groceries" : "a friend"}
          placeholderTextColor={faint(plain.onAccent, 0.45)}
          selectionColor={plain.onAccent}
          cursorColor={plain.onAccent}
          style={[line, { padding: 0, minHeight: 60 }]}
        />
      </ScrollView>
      <View style={{ gap: 12, paddingBottom: Platform.OS === "ios" ? 12 : 12 + insets.bottom }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: EDGE }}
        >
          {children}
        </ScrollView>
        <View style={{ paddingHorizontal: EDGE, opacity: ready ? 1 : 0.35 }}>
          <Pill
            testID="save-transaction"
            title={saving ? "Adding" : "Add"}
            color={plain.onAccent}
            ink={plain.accent}
            onPress={onSubmit}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Choice({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const plain = usePlain();
  return (
    <Press onPress={onPress} testID={testID} scale={0.94}>
      <View
        style={{
          height: 40,
          borderRadius: 20,
          paddingHorizontal: 16,
          justifyContent: "center",
          backgroundColor: faint(plain.onAccent, 0.14),
        }}
      >
        <Words bold size={15} color={plain.onAccent} numberOfLines={1} style={{ maxWidth: 180 }}>
          {label}
        </Words>
      </View>
    </Press>
  );
}

function DayChoice({ value, onChange }: { value: Day; onChange: (day: Day) => void }) {
  return (
    <Choice
      testID="choose-day"
      label={value === today() ? "Today" : formatDay(value, { weekday: true })}
      onPress={() => {
        // Far enough back for what someone still remembers.
        const days = Array.from({ length: 62 }, (_, ago) => {
          const date = fromDay(today());
          date.setDate(date.getDate() - ago);
          return toDay(date);
        });
        pick({
          title: "Day",
          value,
          options: days.map((day, ago) => ({
            value: day,
            label:
              ago === 0 ? "Today" : ago === 1 ? "Yesterday" : formatDay(day, { weekday: true }),
          })),
          onSelect: onChange,
        });
      }}
    />
  );
}
