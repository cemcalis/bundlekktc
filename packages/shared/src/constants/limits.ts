/** Hard limits shared by API and clients (CONTENT-POLICY §3, §5; stricter policy value wins over BRIEF). */
export const LIMITS = {
  excerptHardCap: 300,
  excerptDisplay: 180,
  /** CONTENT-POLICY §5.4 (stricter than BRIEF §5's 90): summary at most 60 words. */
  aiSummaryMaxWords: 60,
  aiKeyPointsMax: 5,
  aiKeyPointWords: 18,
  aiCopiedRunWords: 8,
  synthesisMinWords: 150,
  synthesisMaxWords: 350,
  articleBodyMinChars: 600,
  thinEvidenceExcerptChars: 120,
  headlineMax: 200,
  slugMax: 80,
  historyMax: 200,
  bookmarksMax: 500,
  followsMax: 200,
  mutesMax: 300,
  askQuestionMax: 300,
  pageDefault: 20,
  pageMax: 50,
  eventsPerBatch: 50,
  maxPushPerDay: 3,
  breakingMaxAgeHours: 12,
  itemRetentionDays: 90,
  quietHoursDefault: { from: "23:00", to: "07:00" },
} as const;

/** Privacy retention windows in days (docs/REQUESTS.md legal request). */
export const RETENTION_DAYS = {
  inactiveProfile: 365,
  pushToken: 60,
  rawAnalytics: 90,
  askLogs: 30,
  moderationLog: 365 * 5,
  articles: 90,
} as const;

export const UTM = { utm_source: "ada", utm_medium: "referral", utm_campaign: "news" } as const;
export const USER_AGENT = "AdaBot/0.1 (+https://adahaber.example/bot)";
export const TAKEDOWN_SLA_HOURS = { acknowledge: 12, interimMeasure: 24, decisionBusinessDays: 5 } as const;
