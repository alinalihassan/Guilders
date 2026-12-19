import { useFonts } from "expo-font";
import { NativeTabs } from "expo-router/native-tabs";
import { View } from "react-native";

import { TabBar } from "@/components/plain/tab-bar";
import { PLAIN_FONTS, usePlain } from "@/components/plain/theme";

export default function AppTabs() {
  const plain = usePlain();
  const [loaded, failed] = useFonts(PLAIN_FONTS);
  if (!loaded && !failed) return <View style={{ flex: 1, backgroundColor: plain.page }} />;
  return (
    <View style={{ flex: 1, backgroundColor: plain.page }}>
      {/* The tabs still do the work. What is seen of them is our own bar. */}
      <NativeTabs hidden>
        <NativeTabs.Trigger name="(home)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Money</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(insights)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Spending</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(transactions)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      <TabBar />
    </View>
  );
}
