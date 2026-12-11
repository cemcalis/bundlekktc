// QA only (EXPO_PUBLIC_QA_HOOK=1 at bundle time, see metro.config.js): a minimal React DevTools hook so the QA remote
// driver (src/lib/QaRemote.tsx) can walk the fiber tree in Release builds, where no hook exists. Never in store builds.
if (!globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__) {
  const roots = new Map();
  const renderers = new Map();
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    renderers,
    inject(renderer) {
      const id = renderers.size + 1;
      renderers.set(id, renderer);
      roots.set(id, new Set());
      return id;
    },
    getFiberRoots(id) {
      return roots.get(id) ?? new Set();
    },
    onCommitFiberRoot(id, root) {
      if (!roots.has(id)) roots.set(id, new Set());
      roots.get(id).add(root);
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
}
