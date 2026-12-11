export interface LinkTab {
  href: string;
  label: string;
  /** Match exactly instead of by prefix (use for "/"). */
  exact?: boolean;
  /** Treated as active when the pathname starts with any of these as well. */
  match?: string[];
}

export function isTabActive(pathname: string, tab: Pick<LinkTab, "href" | "exact" | "match">): boolean {
  if (tab.exact) return pathname === tab.href;
  const roots = [tab.href, ...(tab.match ?? [])];
  return roots.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}
