# ada-widgets (Android)

Local Expo module (autolinked from `apps/mobile/modules`): AppWidgets (top news list, single story, Haber Merkezi),
WorkManager refresh, optional ongoing "Haber Merkezi" notification, Quick Settings tile and the JS bridge
(`AdaWidgets`). Everything user-visible is documented in `docs/WIDGETS.md`. Colors in `res/values*/ada_colors.xml`
are generated from `packages/design-tokens` by `plugins/android-colors.js` (checked by `test/widgets-config.test.ts`).
The launcher shortcuts (`res/xml/ada_shortcuts.xml` of the app) and the manifest meta-data are written by the config
plugin `plugins/withAdaWidgets.ts` on every prebuild.
