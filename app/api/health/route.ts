import { appConfig, getServerEnvIssues } from "@/lib/app-config";
import { dbPath, readStore } from "@/lib/progress-store";

export async function GET() {
  try {
    const store = await readStore();
    const envIssues = getServerEnvIssues();

    return Response.json({
      ok: envIssues.length === 0,
      environment: appConfig.nodeEnv,
      databasePath: dbPath,
      envIssues,
      profiles: store.profiles.length,
      users: store.users.length,
      sessions: store.sessions.length,
      timestamp: new Date().toISOString(),
    }, { status: envIssues.length === 0 ? 200 : 503 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Health check failed.";
    return Response.json(
      {
        ok: false,
        error: message,
        timestamp: new Date().toISOString(),
      },
      { status: 500 },
    );
  }
}
