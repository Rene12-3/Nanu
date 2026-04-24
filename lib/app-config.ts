const nodeEnv = process.env.NODE_ENV || "development";
const isProduction = nodeEnv === "production";

function isLocalAppUrl(url: string) {
  return (
    url.startsWith("http://localhost:") ||
    url === "http://localhost" ||
    url.startsWith("http://127.0.0.1:") ||
    url === "http://127.0.0.1"
  );
}

export const appConfig = {
  nodeEnv,
  isProduction,
  storageMode: process.env.STORAGE_MODE === "memory" ? "memory" : "sqlite",
  cookieName: process.env.SESSION_COOKIE_NAME || "learning_bridge_session",
  dbPath: process.env.DATABASE_PATH || "",
  appUrl: process.env.APP_URL || "http://localhost:3000",
  openAiApiKey: process.env.OPENAI_API_KEY || "",
  openAiModel: process.env.OPENAI_MODEL || "gpt-4.1-mini",
};

export function sessionCookieOptions(expiresAt: string) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: appConfig.isProduction,
    path: "/",
    expires: new Date(expiresAt),
  };
}

export function getServerEnvIssues() {
  const issues: string[] = [];

  if (!appConfig.openAiApiKey) {
    issues.push("OPENAI_API_KEY is missing");
  }

  if (
    appConfig.isProduction &&
    !appConfig.appUrl.startsWith("https://") &&
    !isLocalAppUrl(appConfig.appUrl)
  ) {
    issues.push("APP_URL should use https in production");
  }

  return issues;
}

export function assertServerEnv() {
  const issues = getServerEnvIssues();
  if (issues.length) {
    throw new Error(`Server configuration is incomplete: ${issues.join("; ")}`);
  }
}
