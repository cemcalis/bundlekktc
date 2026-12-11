import { type AccountSession, ApiError } from "@ada/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { AppText, Button, Icon, ScreenTopBar, useGutter, useToast } from "@/components";
import { track } from "@/data";
import { useNav } from "@/features/common/nav";
import { useTheme } from "@/theme";
import {
  acceptSignIn,
  accounts,
  clearSession,
  getSession,
  loadSession,
  pullRemoteSaved,
  subscribeSession,
} from "./session";
import { donePrompt } from "./store";
import { useG } from "./strings";

type Phase = "email" | "code";

/** Hesap: sign in with an emailed 6-digit code (no password), see devices, sign out, export or delete. */
export default function AccountScreen() {
  const g = useG();
  const nav = useNav();
  const gutter = useGutter();
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  useEffect(() => {
    void loadSession();
  }, []);
  return (
    <View style={styles.flex}>
      <ScreenTopBar title={g("growth.acc.title")} onBack={nav.back} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.body, { paddingHorizontal: gutter }]}
        >
          {session.signedIn ? <SignedIn /> : <SignedOut />}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function errorKey(
  e: unknown,
): "growth.acc.wrongCode" | "growth.acc.tooMany" | "growth.acc.emailOff" | "growth.acc.failed" {
  if (e instanceof ApiError) {
    if (e.status === 429) return "growth.acc.tooMany";
    if (e.status === 400 || e.status === 401) return "growth.acc.wrongCode";
    if (e.status === 404 || e.status === 501 || e.status === 503) return "growth.acc.emailOff";
  }
  return "growth.acc.failed";
}

function SignedOut() {
  const g = useG();
  const { colors, radii, text } = useTheme();
  const qc = useQueryClient();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      await (await accounts()).requestCode(email.trim(), g.locale);
      setHint(email.trim());
      setPhase("code");
    } catch (e) {
      setErr(g(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await (await accounts({ device: true })).verifyCode(hint, code.trim());
      await acceptSignIn(res.session.token, res.account);
      await donePrompt("account");
      track("account_signin", { created: res.created, method: "email" });
      toast.show({ message: res.created ? g("growth.acc.welcome") : g("growth.acc.signedIn") });
      if (res.merged.bookmarks + res.merged.follows > 0)
        toast.show({
          message: g("growth.acc.merged", { bookmarks: res.merged.bookmarks, follows: res.merged.follows }),
        });
      await pullRemoteSaved();
      void qc.invalidateQueries();
    } catch (e) {
      setErr(g(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };
  const field = [
    text("bodyLg"),
    styles.input,
    {
      color: colors.text1,
      backgroundColor: colors.surface,
      borderColor: colors.borderStrong,
      borderRadius: radii.lg,
    },
  ];

  return (
    <>
      <AppText variant="body" color="text2">
        {g("growth.acc.intro")}
      </AppText>
      {phase === "email" ? (
        <>
          <AppText variant="label">{g("growth.acc.emailLabel")}</AppText>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={g("growth.acc.emailPlaceholder")}
            placeholderTextColor={colors.text3}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => void send()}
            accessibilityLabel={g("growth.acc.emailLabel")}
            style={field}
          />
          <Button
            block
            label={g("growth.acc.sendCode")}
            loading={busy}
            disabled={!email.includes("@")}
            onPress={() => void send()}
          />
        </>
      ) : (
        <>
          <AppText variant="body" accessibilityLiveRegion="polite">
            {g("growth.acc.codeSent", { hint })}
          </AppText>
          <AppText variant="label">{g("growth.acc.codeLabel")}</AppText>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            returnKeyType="done"
            onSubmitEditing={() => code.length === 6 && void verify()}
            accessibilityLabel={g("growth.acc.codeLabel")}
            style={[field, styles.code]}
          />
          <Button
            block
            label={g("growth.acc.verify")}
            loading={busy}
            disabled={code.length !== 6}
            onPress={() => void verify()}
          />
          <View style={styles.row}>
            <Button variant="ghost" label={g("growth.acc.resend")} onPress={() => void send()} />
            <Button
              variant="ghost"
              label={g("growth.acc.changeEmail")}
              onPress={() => {
                setPhase("email");
                setCode("");
                setErr(null);
              }}
            />
          </View>
        </>
      )}
      {err ? (
        <AppText variant="body" color="danger" accessibilityLiveRegion="polite" accessibilityRole="alert">
          {err}
        </AppText>
      ) : null}
      <AppText variant="caption" color="text3">
        {g("growth.acc.privacy")}
      </AppText>
    </>
  );
}

function SignedIn() {
  const g = useG();
  const nav = useNav();
  const { colors } = useTheme();
  const toast = useToast();
  const { account } = useSyncExternalStore(subscribeSession, getSession, getSession);
  const [sessions, setSessions] = useState<AccountSession[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setSessions((await (await accounts()).sessions()).items);
    } catch {
      setSessions([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const out = async (all: boolean) => {
    setBusy(true);
    try {
      await (await accounts()).signOut(all);
    } catch {
      /* the token may already be gone: signing out locally is what matters */
    }
    await clearSession();
    setBusy(false);
  };
  const exportData = async () => {
    try {
      const data = await (await accounts()).export();
      await Share.share({ message: JSON.stringify(data, null, 2) });
    } catch {
      toast.show({ message: g("growth.acc.failed") });
    }
  };
  const remove = () =>
    Alert.alert(g("growth.acc.deleteTitle"), g("growth.acc.deleteBody"), [
      { text: g("growth.acc.keep"), style: "cancel" },
      {
        text: g("growth.acc.deleteConfirm"),
        style: "destructive",
        onPress: () =>
          void (async () => {
            try {
              await (await accounts()).remove();
              await clearSession();
              toast.show({ message: g("growth.acc.deleted") });
              nav.back();
            } catch {
              toast.show({ message: g("growth.acc.failed") });
            }
          })(),
      },
    ]);

  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name="UserRound" size={22} color={colors.brand} />
        <View style={styles.flex}>
          <AppText variant="label">{g("growth.acc.yours")}</AppText>
          <AppText variant="body" color="text2">
            {account?.emailHint ?? g("growth.acc.signedIn")}
          </AppText>
        </View>
      </View>

      <AppText variant="h2" accessibilityRole="header">
        {g("growth.acc.devices")}
      </AppText>
      {sessions === null ? (
        <AppText variant="body" color="text3">
          {g("growth.acc.loading")}
        </AppText>
      ) : (
        sessions.map((s) => (
          <View
            key={s.id}
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <View style={styles.flex}>
              <AppText variant="label">
                {s.label}
                {s.current ? ` · ${g("growth.acc.thisDevice")}` : ""}
              </AppText>
              <AppText variant="caption" color="text3">
                {g("growth.acc.lastUsed", { time: new Date(s.lastUsedAt).toLocaleDateString(g.locale) })}
              </AppText>
            </View>
            {s.current ? null : (
              <Button
                variant="ghost"
                label={g("growth.acc.signOutDevice")}
                onPress={() =>
                  void (async () => {
                    try {
                      await (await accounts()).endSession(s.id);
                    } catch {
                      /* already gone */
                    }
                    void load();
                  })()
                }
              />
            )}
          </View>
        ))
      )}
      <Button
        block
        variant="secondary"
        label={g("growth.acc.signOut")}
        loading={busy}
        onPress={() => void out(false)}
      />
      <Button
        block
        variant="secondary"
        label={g("growth.acc.signOutAll")}
        disabled={busy}
        onPress={() => void out(true)}
      />
      <AppText variant="caption" color="text3">
        {g("growth.acc.signOutNote")}
      </AppText>

      <AppText variant="h2" accessibilityRole="header">
        {g("growth.acc.dataTitle")}
      </AppText>
      <Button
        block
        variant="secondary"
        icon="Download"
        label={g("growth.acc.export")}
        onPress={() => void exportData()}
      />
      <AppText variant="caption" color="text3">
        {g("growth.acc.exportNote")}
      </AppText>
      <Button block variant="ghost" icon="Trash2" label={g("growth.acc.delete")} onPress={remove} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 12, paddingBottom: 56, paddingTop: 8 },
  input: { borderWidth: 1.5, paddingHorizontal: 16, minHeight: 52 },
  code: { letterSpacing: 8, textAlign: "center" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 16,
  },
});
