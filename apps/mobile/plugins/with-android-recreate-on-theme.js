const { withAndroidManifest } = require("expo/config-plugins");

/**
 * Let Android recreate MainActivity when the app switches light/dark (Appearance.setColorScheme).
 * Expo's default `configChanges` includes `uiMode`, which keeps the activity alive, so the
 * Material You PlatformColors the theme uses never re-resolve and the UI stays on the old theme.
 */
module.exports = function withAndroidRecreateOnTheme(config) {
  return withAndroidManifest(config, (mod) => {
    const activity = mod.modResults.manifest.application?.[0]?.activity?.find(
      (a) => a.$["android:name"] === ".MainActivity",
    );
    if (activity) {
      activity.$["android:configChanges"] = activity.$["android:configChanges"]
        .split("|")
        .filter((change) => change !== "uiMode")
        .join("|");
    }
    return mod;
  });
};
