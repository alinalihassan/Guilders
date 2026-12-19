import { type DimensionValue, View, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { colors } from "@/theme/colors";

interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: ViewStyle;
}

/** Pulsing placeholder block. */
export function Skeleton({ width = "100%", height, radius = 8, style }: SkeletonProps) {
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          borderCurve: "continuous",
          backgroundColor: colors.fill,
        },
        style,
        {
          animationName: { from: { opacity: 1 }, to: { opacity: 0.45 } },
          animationDuration: "800ms",
          animationIterationCount: "infinite",
          animationDirection: "alternate",
        },
      ]}
    />
  );
}

/** A few list rows that are still loading. */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ padding: 16, gap: 18 }}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Skeleton width={36} height={36} radius={18} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="55%" height={15} />
            <Skeleton width="35%" height={12} />
          </View>
          <Skeleton width={64} height={15} />
        </View>
      ))}
    </View>
  );
}
