import { Children, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewProps,
  type StyleProp,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";

import { SymbolView } from "@/components/symbol";
import type { AppSymbol } from "@/lib/icons";
import { colors, RADIUS } from "@/theme/colors";

const IOS = Platform.OS === "ios";

/** A scrolling page on the grouped background, with pull to refresh. */
export function Screen({
  children,
  onRefresh,
  refreshing = false,
  contentContainerStyle,
  ...rest
}: ScrollViewProps & { onRefresh?: () => void; refreshing?: boolean }) {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      style={{ flex: 1, backgroundColor: colors.groupedBackground }}
      contentContainerStyle={[{ padding: 16, paddingBottom: 40, gap: 20 }, contentContainerStyle]}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
      }
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.groupedCard,
          borderRadius: RADIUS,
          borderCurve: "continuous",
          overflow: "hidden",
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ inset = 16 }: { inset?: number }) {
  return <View style={{ height: 1, marginLeft: inset, backgroundColor: colors.separator }} />;
}

/** A titled card of rows, with a line between each. */
export function Section({
  title,
  action,
  footer,
  inset = 16,
  children,
}: {
  title?: string;
  /** Sits opposite the title: a total, or a link. */
  action?: ReactNode;
  footer?: string;
  /** Where the lines between rows start. Past the icon, for rows that have one. */
  inset?: number;
  children: ReactNode;
}) {
  const rows = Children.toArray(children);
  return (
    <View style={{ gap: 8 }}>
      {title || action ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "baseline",
            justifyContent: "space-between",
            paddingHorizontal: IOS ? 16 : 4,
            gap: 12,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: "700", color: colors.label, flexShrink: 1 }}>
            {title}
          </Text>
          {action}
        </View>
      ) : null}
      <Card>
        {rows.map((row, index) => (
          <View key={index}>
            {index > 0 && IOS ? <Divider inset={inset} /> : null}
            {row}
          </View>
        ))}
      </Card>
      {footer ? (
        <Text style={{ fontSize: 13, color: colors.secondaryLabel, paddingHorizontal: 16 }}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/** A small link opposite a section title. */
export function SectionLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      {({ pressed }) => (
        <Text style={{ fontSize: 15, color: colors.accent, opacity: pressed ? 0.6 : 1 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

type RowProps = {
  title: string;
  subtitle?: string | null;
  /** Shown before the title: a logo or an icon. */
  leading?: ReactNode;
  /** Shown at the end: an amount, a value or a switch. */
  trailing?: ReactNode;
  value?: string | null;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  titleStyle?: StyleProp<TextStyle>;
  testID?: string;
};

/** One line of a list: what it is, and what it comes to. */
export function Row({
  title,
  subtitle,
  leading,
  trailing,
  value,
  onPress,
  onLongPress,
  chevron = false,
  destructive = false,
  titleStyle,
  testID,
}: RowProps) {
  const content = (
    <>
      {leading}
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text
          numberOfLines={1}
          style={[
            { fontSize: IOS ? 17 : 16, color: destructive ? colors.destructive : colors.label },
            titleStyle,
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ fontSize: 14, color: colors.secondaryLabel }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value != null ? (
        <Text
          numberOfLines={1}
          style={{ fontSize: IOS ? 17 : 16, color: colors.secondaryLabel, maxWidth: "55%" }}
        >
          {value}
        </Text>
      ) : null}
      {trailing}
      {chevron && IOS ? (
        <SymbolView
          name="chevron.right"
          size={13}
          weight="semibold"
          tintColor={colors.tertiaryLabel as string}
        />
      ) : null}
    </>
  );
  const style: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: subtitle ? 60 : IOS ? 48 : 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  };
  if (!onPress && !onLongPress) {
    return (
      <View style={style} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: colors.fill as string }}
      style={({ pressed }) => [style, IOS && pressed ? { backgroundColor: colors.fill } : null]}
    >
      {content}
    </Pressable>
  );
}

/** A round spot with an icon, for rows that have no logo. */
export function IconBadge({
  symbol,
  color,
  size = 36,
}: {
  symbol: AppSymbol;
  color?: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.fill,
      }}
    >
      <SymbolView
        name={symbol}
        size={size * 0.5}
        tintColor={color ?? (colors.secondaryLabel as string)}
      />
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: "primary" | "tinted" | "plain" | "destructive";
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Button({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  style,
  testID,
}: ButtonProps) {
  const filled = variant === "primary";
  const tint =
    variant === "destructive"
      ? colors.destructive
      : filled
        ? Platform.select({ ios: "#ffffff", default: "#ffffff" })
        : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      testID={testID}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 50,
          borderRadius: IOS ? 14 : 25,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 20,
          backgroundColor: filled
            ? colors.accent
            : variant === "plain"
              ? "transparent"
              : colors.groupedCard,
          opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} />
      ) : (
        <Text
          style={{
            fontSize: 17,
            fontWeight: "600",
            color: filled && !IOS ? (colors.onAccent as string) : tint,
          }}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** A text field that fills a row of a card. */
export function Input({ style, ...rest }: TextInputProps & { ref?: React.Ref<TextInputInstance> }) {
  return (
    <TextInput
      placeholderTextColor={colors.tertiaryLabel as string}
      {...rest}
      style={[
        {
          fontSize: 17,
          color: colors.label,
          minHeight: IOS ? 48 : 56,
          paddingHorizontal: 16,
          paddingVertical: 10,
        },
        style,
      ]}
    />
  );
}

/** A row with a name on the left and a field on the right. */
export function FieldRow({ label, ...rest }: TextInputProps & { label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 16 }}>
      <Text style={{ fontSize: IOS ? 17 : 16, color: colors.label, width: 104 }}>{label}</Text>
      <Input {...rest} style={{ flex: 1, textAlign: "right" }} />
    </View>
  );
}

/** A line of small grey text. */
export function Note({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ fontSize: 14, lineHeight: 20, color: colors.secondaryLabel }, style]}>
      {children}
    </Text>
  );
}
