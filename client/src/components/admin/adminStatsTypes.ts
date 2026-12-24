export interface AdminStatsResponse {
  overview: {
    matches: {
      total: number;
      live: number;
      upcoming: number;
      completed: number;
    };
    teams: {
      total: number;
      active: number;
    };
    players: {
      total: number;
      active: number;
    };
    users: {
      total: number;
      admins: number;
      fans: number;
    };
    balls: {
      total: number;
      fours: number;
      sixes: number;
      wickets: number;
      extras: number;
    };
    commentary: {
      total: number;
      gemini: number;
      fallback: number;
    };
  };
  analytics: {
    matchesByFormat: {
      T20: number;
      ODI: number;
      TEST: number;
    };
    playersByRole: { role: string; count: number }[];
    topTeamsBySquad: { id: string; name: string; shortName: string; players: number }[];
  };
  recentMatches: {
    id: string;
    title: string;
    format: "T20" | "ODI" | "TEST";
    status: "upcoming" | "live" | "completed";
    venue: string;
    startTime: string;
    teams: {
      _id: string;
      name: string;
      shortName: string;
      primaryColor?: string;
      logo?: string;
    }[];
  }[];
  system: {
    simulator: {
      running: boolean;
      intervalMs: number;
      deliveriesGenerated: number;
      lastError: string | null;
    };
    websocket: {
      totalConnections: number;
      activeRooms: number;
    };
    gemini: {
      configured: boolean;
      model: string;
      requests: number;
      successes: number;
      failures: number;
      quotaErrors: number;
      validationRejections: number;
      lastLatencyMs: number | null;
      lastError: string | null;
    };
    elevenlabs?: {
      configured: boolean;
      modelId: string;
      cachedClips: number;
      requests: number;
      successes: number;
      failures: number;
      cacheHits: number;
      droppedStale: number;
      lastLatencyMs: number | null;
      lastError: string | null;
    };
    bullmq?: {
      enabled: boolean;
      error?: string;
      queues: {
        commentary: {
          waiting: number;
          active: number;
          completed: number;
          failed: number;
          delayed: number;
        };
        audio: {
          waiting: number;
          active: number;
          completed: number;
          failed: number;
          delayed: number;
        };
        matchSummary: {
          waiting: number;
          active: number;
          completed: number;
          failed: number;
          delayed: number;
        };
      } | null;
    };
    commentaryQueue: {
      enqueued: number;
      processed: number;
      failed: number;
      deduplicated: number;
      pending: number;
      active: number;
    };
  };
}
