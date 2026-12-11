import { File, Paths } from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { LogBox, Platform } from "react-native";
import { QA_ENABLED } from "./env";

/**
 * QA-only remote driver for native runs where no tap injection is available (simulator without an input tool).
 * Active only when the bundle was built with EXPO_PUBLIC_QA=1 (never in store builds; the flag is inlined at
 * build time). Polls `<Documents>/qa-route.txt` once a second; when its content changes the command runs:
 *
 *   /story/<ref>              navigate (bare route, as before)
 *   route /x                  same, explicit
 *   press <text>[#n]          call onPress of the n-th pressable whose label or text contains <text> (case-insensitive);
 *                             Switch controls toggle through onValueChange
 *   input <placeholder>|<txt> type into the TextInput whose placeholder contains <placeholder> (+ submit)
 *   scroll v|h <offset>       scroll the first (v) / last (h) scroll view of that axis to the offset
 *   scrollby v|h <delta>      relative scroll
 *   dump                      write qa-dump.txt: pressables with labels and window frames (tap-size and VoiceOver audit)
 *   texts                     write qa-texts.txt: all visible text strings
 *
 * Append `#<n>` to run the same command twice. It walks the React fiber tree through the DevTools hook (dev builds).
 */
type Fiber = {
  child: Fiber | null;
  sibling: Fiber | null;
  memoizedProps: Record<string, unknown> | null;
  stateNode: unknown;
  type: unknown;
};

function roots(): Fiber[] {
  const hook = (
    globalThis as {
      __REACT_DEVTOOLS_GLOBAL_HOOK__?: { getFiberRoots?: (id: number) => Set<{ current: Fiber }> };
    }
  ).__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const out: Fiber[] = [];
  if (!hook?.getFiberRoots) return out;
  for (let id = 1; id <= 4; id++) for (const r of hook.getFiberRoots(id) ?? []) out.push(r.current);
  return out;
}

function walk(f: Fiber | null, cb: (f: Fiber) => boolean | void): void {
  const stack: Fiber[] = [];
  if (f) stack.push(f);
  while (stack.length) {
    const n = stack.pop() as Fiber;
    if (cb(n) === false) continue;
    if (n.sibling) stack.push(n.sibling);
    if (n.child) stack.push(n.child);
  }
}

function textOf(f: Fiber): string {
  const parts: string[] = [];
  walk(f.child, (n) => {
    const c = n.memoizedProps?.children;
    if (typeof c === "string" || typeof c === "number") parts.push(String(c));
    else if (Array.isArray(c))
      for (const x of c) if (typeof x === "string" || typeof x === "number") parts.push(String(x));
    return true;
  });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function pub(f: Fiber): Record<string, unknown> | null {
  const s = f.stateNode as { canonical?: { publicInstance?: unknown }; publicInstance?: unknown } | null;
  const p = (s?.canonical?.publicInstance ?? s?.publicInstance ?? s) as Record<string, unknown> | null;
  return p && typeof p === "object" ? p : null;
}

function pressables() {
  const list: { f: Fiber; label: string; text: string; kind: "press" | "toggle" }[] = [];
  for (const r of roots())
    walk(r, (n) => {
      const p = n.memoizedProps;
      if (!p) return true;
      // Only real controls: wrapper components (StoryCard onPress(story)) have no accessibilityRole and expect other arguments.
      const press =
        typeof p.onPress === "function" && p.disabled !== true && p.accessibilityRole !== undefined;
      const toggle = typeof p.onValueChange === "function";
      if (press || toggle) {
        list.push({
          f: n,
          label: String(p.accessibilityLabel ?? p["aria-label"] ?? ""),
          text: textOf(n),
          kind: toggle ? "toggle" : "press",
        });
      }
      return true;
    });
  return list;
}

function frame(f: Fiber): Promise<[number, number, number, number] | null> {
  return new Promise((resolve) => {
    let host: Fiber | null = f;
    while (host && typeof host.type !== "string") host = host.child;
    const p = host ? pub(host) : null;
    const m = p?.measureInWindow as
      | ((cb: (x: number, y: number, w: number, h: number) => void) => void)
      | undefined;
    if (!m) return resolve(null);
    const t = setTimeout(() => resolve(null), 500);
    m.call(p, (x, y, w, h) => {
      clearTimeout(t);
      resolve([Math.round(x), Math.round(y), Math.round(w), Math.round(h)]);
    });
  });
}

function scrollers(axis: "v" | "h") {
  const out: { call: (o: Record<string, unknown>) => void; props: Record<string, unknown> }[] = [];
  for (const r of roots())
    walk(r, (n) => {
      const p = n.memoizedProps;
      if (typeof n.type === "string" && p) {
        const inst = pub(n);
        if (inst && typeof inst.scrollTo === "function") {
          const horizontal = p.horizontal === true;
          if ((axis === "h") === horizontal)
            out.push({ call: (o) => (inst.scrollTo as (o: unknown) => void)(o), props: p });
        }
      }
      return true;
    });
  return out;
}

const offsets: Record<string, number> = { v: 0, h: 0 };

export async function runQaCommand(raw: string, navigate: (r: string) => void, dir: File["parentDirectory"]) {
  const cmd = raw.replace(/#\d+$/, "").trim();
  if (cmd.startsWith("/")) return navigate(cmd);
  const [verb, ...rest] = cmd.split(" ");
  const arg = rest.join(" ");
  if (verb === "route") return navigate(arg);
  if (verb === "press") {
    const m = arg.match(/^(.*?)(?:#(\d+))?$/);
    const needle = (m?.[1] ?? arg).toLowerCase();
    const nth = Number(m?.[2] ?? 0);
    const hits = pressables().filter((x) => `${x.label} ${x.text}`.toLowerCase().includes(needle));
    const hit = hits[nth];
    if (!hit) return write(dir, "qa-result.txt", `press: no match for "${arg}" (${hits.length} hits)`);
    const p = hit.f.memoizedProps as Record<string, unknown>;
    if (hit.kind === "toggle") (p.onValueChange as (v: boolean) => void)(!p.value);
    else
      (p.onPress as (e: unknown) => void)({
        nativeEvent: {},
        persist() {},
        preventDefault() {},
        stopPropagation() {},
      });
    return write(dir, "qa-result.txt", `press ok: ${hit.label || hit.text}`);
  }
  if (verb === "input") {
    const [ph, ...t] = arg.split("|");
    const text = t.join("|");
    let done = "";
    for (const r of roots())
      walk(r, (n) => {
        const p = n.memoizedProps;
        if (
          !done &&
          p &&
          typeof p.onChangeText === "function" &&
          String(p.placeholder ?? "")
            .toLowerCase()
            .includes(ph.toLowerCase())
        ) {
          (p.onChangeText as (s: string) => void)(text);
          if (typeof p.onSubmitEditing === "function")
            setTimeout(() => (p.onSubmitEditing as (e: unknown) => void)({ nativeEvent: { text } }), 300);
          done = String(p.placeholder);
        }
        return true;
      });
    return write(dir, "qa-result.txt", done ? `input ok: ${done}` : `input: no TextInput for "${ph}"`);
  }
  if (verb === "scroll" || verb === "scrollby") {
    const [ax, val] = arg.split(" ");
    const axis = ax === "h" ? "h" : "v";
    const list = scrollers(axis);
    const target = axis === "h" ? list[list.length - 1] : list[0];
    if (!target) return write(dir, "qa-result.txt", "scroll: no scroller");
    offsets[axis] = verb === "scroll" ? Number(val) : offsets[axis] + Number(val);
    target.call(axis === "h" ? { x: offsets[axis], animated: true } : { y: offsets[axis], animated: true });
    return write(dir, "qa-result.txt", `scroll ${axis} -> ${offsets[axis]} (${list.length} scrollers)`);
  }
  if (verb === "roots") {
    const hook = (
      globalThis as {
        __REACT_DEVTOOLS_GLOBAL_HOOK__?: {
          renderers?: Map<number, unknown>;
          getFiberRoots?: (id: number) => Set<unknown>;
        };
      }
    ).__REACT_DEVTOOLS_GLOBAL_HOOK__;
    const info = [...(hook?.renderers?.keys() ?? [])].map((id) => `${id}:${hook?.getFiberRoots?.(id)?.size}`);
    return write(dir, "qa-result.txt", `renderers ${info.join(" ")} roots ${roots().length}`);
  }
  if (verb === "names") {
    const out: string[] = [];
    const re = new RegExp(arg || "Story", "i");
    for (const r of roots())
      walk(r, (n) => {
        const t = n.type as { displayName?: string; name?: string } | string | null;
        const nm =
          typeof t === "function" || (t && typeof t === "object")
            ? ((t as { displayName?: string }).displayName ?? (t as { name?: string }).name ?? "")
            : "";
        if (nm && re.test(nm))
          out.push(
            `${nm} ${JSON.stringify(Object.fromEntries(Object.entries(n.memoizedProps ?? {}).filter(([, v]) => typeof v === "string" || typeof v === "number" || typeof v === "boolean")))}`.slice(
              0,
              220,
            ),
          );
        return true;
      });
    return write(dir, "qa-names.txt", out.join("\n"));
  }
  if (verb === "texts") {
    const all: string[] = [];
    for (const r of roots())
      walk(r, (n) => {
        if (typeof n.type === "string" && /text/i.test(n.type)) {
          const t = textOf(n);
          if (t) all.push(t);
        }
        return true;
      });
    return write(dir, "qa-texts.txt", all.join("\n"));
  }
  if (verb === "dump") {
    const rows: string[] = [];
    const byKey = new Map<string, string>();
    for (const x of pressables()) {
      const fr = await frame(x.f);
      const key = `${fr?.join(",")}|${x.kind}`;
      const t = x.text.split(" ").slice(0, 8).join(" ");
      const hs = (x.f.memoizedProps?.hitSlop ?? {}) as Record<string, number> | number;
      const hv = typeof hs === "number" ? hs * 2 : (hs.top ?? 0) + (hs.bottom ?? 0);
      const hh = typeof hs === "number" ? hs * 2 : (hs.left ?? 0) + (hs.right ?? 0);
      const small =
        fr && (fr[2] + hh < 44 || fr[3] + hv < 44) ? ` SMALL(hit ${fr[2] + hh}x${fr[3] + hv})` : "";
      byKey.set(key, `${x.kind} [${fr?.join(" ") ?? "?"}]${small} label="${x.label}" text="${t}"`); // the deepest (inner) pressable wins: it carries the real hitSlop
    }
    rows.push(...byKey.values());
    return write(dir, "qa-dump.txt", rows.join("\n"));
  }
  return write(dir, "qa-result.txt", `unknown command: ${cmd}`);
}

function write(dir: unknown, name: string, body: string) {
  try {
    const f = new File(Paths.document, name);
    if (f.exists) f.delete();
    f.create();
    f.write(body);
  } catch {
    // QA helper
  }
  void dir;
}

export function QaRemote() {
  const router = useRouter();
  useEffect(() => {
    if (!QA_ENABLED || Platform.OS === "web") return;
    LogBox.ignoreAllLogs(true); // QA screenshots: the dev warning toast covers the tab bar
    const file = new File(Paths.document, "qa-route.txt");
    let last = "";
    let busy = false;
    const id = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        if (!file.exists) return;
        const cmd = (await file.text()).trim();
        if (cmd && cmd !== last) {
          last = cmd;
          await runQaCommand(cmd, (r) => router.navigate(r as never), file.parentDirectory);
        }
      } catch (e) {
        write(null, "qa-result.txt", `error: ${String(e)}`);
      } finally {
        busy = false;
      }
    }, 700);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
