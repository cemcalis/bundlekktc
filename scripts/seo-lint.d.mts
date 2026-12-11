export interface LintIssue {
  level: "error" | "warn";
  code: string;
  msg: string;
}
export function lintPage(
  html: string,
  pageUrl: string,
  opts?: { expectIndex?: boolean },
): {
  issues: LintIssue[];
  title: string;
  hreflang: Array<{ lang: string; href: string }>;
  internal: string[];
  noindex: boolean;
  canonical: string | null;
};
export function parseJsonLd(html: string): { nodes: Array<Record<string, unknown>>; errors: string[] };
export function checkHreflang(pages: Map<string, Array<{ lang: string; href: string }>>): LintIssue[];
export function checkSitemapEntries(
  entries: Array<{ loc: string; lastmod?: string }>,
  opts?: { limit?: number; noindexUrls?: Set<string> },
): LintIssue[];
export function parseSitemapXml(xml: string): {
  isIndex: boolean;
  entries: Array<{ loc: string; lastmod: string }>;
};
export function run(argv: string[]): Promise<number>;
