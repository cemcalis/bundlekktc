import { Tabs } from "expo-router";
import { AdaTabBar, BlurSource, TabSceneClearance } from "@/components";

/**
 * Five tabs, plus Kısa when config.tabs enables it (labels come from the i18n dictionary inside AdaTabBar).
 * Order: Akış, Rehber, Keşfet, Kısa, Ara, Ben. The tab bar floats (absolute) over the scenes: each scene is
 * wrapped in a clearance provider (bottom space for the bar) and, on Android, a blur source the glass samples.
 */
export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <AdaTabBar {...props} />}
      screenOptions={{ headerShown: false, lazy: true }}
      screenLayout={({ route, children }) => (
        <BlurSource name={route.name}>
          <TabSceneClearance>{children}</TabSceneClearance>
        </BlurSource>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="rehber" />
      <Tabs.Screen name="kesfet" />
      <Tabs.Screen name="kisa" />
      <Tabs.Screen name="ara" />
      <Tabs.Screen name="ben" />
    </Tabs>
  );
}
