import type { RequestHandler } from "express";
import { Ball } from "../models/ball.model.js";
import { Commentary } from "../models/commentary.model.js";
import { Match } from "../models/match.model.js";
import { Player } from "../models/player.model.js";
import { Team } from "../models/team.model.js";
import { User } from "../models/user.model.js";
import { getCommentaryQueueStats } from "../services/commentary.queue.js";
import { getDemoSimulatorStatus } from "../services/demoSimulator.service.js";
import { getGeminiMetrics } from "../services/gemini.service.js";
import { getElevenLabsMetrics } from "../services/elevenlabs.service.js";
import { getRedisMetrics, getRedisServerInfo } from "../config/redis.js";
import { getBullMQDetailedAnalytics, getBullMQMetrics } from "../queues/bullmq.js";
import { getBullMQWorkerStatus } from "../queues/workers.js";
import { getWebSocketStats } from "../websocket/matchSocket.js";

export const getAdminStats: RequestHandler = async (_req, res) => {
  try {
    const [
      totalMatches,
      liveMatches,
      upcomingMatches,
      completedMatches,
      totalTeams,
      activeTeams,
      totalPlayers,
      activePlayers,
      totalUsers,
      adminUsers,
      totalBalls,
      fours,
      sixes,
      wickets,
      extrasBalls,
      totalCommentary,
      geminiCommentary,
      matchesByFormatRaw,
      playersByRoleRaw,
      topTeamsRaw,
      recentMatches,
    ] = await Promise.all([
      Match.countDocuments(),
      Match.countDocuments({ status: "live" }),
      Match.countDocuments({ status: "upcoming" }),
      Match.countDocuments({ status: "completed" }),
      Team.countDocuments(),
      Team.countDocuments({ status: "active" }),
      Player.countDocuments(),
      Player.countDocuments({ status: "active" }),
      User.countDocuments(),
      User.countDocuments({ role: "admin" }),
      Ball.countDocuments(),
      Ball.countDocuments({ boundaryType: "four" }),
      Ball.countDocuments({ boundaryType: "six" }),
      Ball.countDocuments({ "wicket.isWicket": true }),
      Ball.countDocuments({ "extras.type": { $ne: "none" } }),
      Commentary.countDocuments(),
      Commentary.countDocuments({ generatedBy: "gemini" }),
      Match.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$format", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Player.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$role", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Player.aggregate<{ _id: string; count: number; name: string; shortName: string }>([
        { $match: { team: { $ne: null } } },
        { $group: { _id: "$team", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
        {
          $lookup: {
            from: "teams",
            localField: "_id",
            foreignField: "_id",
            as: "teamDoc",
          },
        },
        { $unwind: "$teamDoc" },
        {
          $project: {
            _id: { $toString: "$_id" },
            count: 1,
            name: "$teamDoc.name",
            shortName: "$teamDoc.shortName",
          },
        },
      ]),
      Match.find()
        .sort({ startTime: -1, createdAt: -1 })
        .limit(5)
        .select("title format status venue startTime teams")
        .populate("teams", "name shortName primaryColor logo")
        .lean(),
    ]);

    const formatCounts = { T20: 0, ODI: 0, TEST: 0 };
    for (const row of matchesByFormatRaw) {
      if (row._id in formatCounts) {
        formatCounts[row._id as keyof typeof formatCounts] = row.count;
      }
    }

    res.status(200).json({
      overview: {
        matches: {
          total: totalMatches,
          live: liveMatches,
          upcoming: upcomingMatches,
          completed: completedMatches,
        },
        teams: {
          total: totalTeams,
          active: activeTeams,
        },
        players: {
          total: totalPlayers,
          active: activePlayers,
        },
        users: {
          total: totalUsers,
          admins: adminUsers,
          fans: Math.max(0, totalUsers - adminUsers),
        },
        balls: {
          total: totalBalls,
          fours,
          sixes,
          wickets,
          extras: extrasBalls,
        },
        commentary: {
          total: totalCommentary,
          gemini: geminiCommentary,
          fallback: Math.max(0, totalCommentary - geminiCommentary),
        },
      },
      analytics: {
        matchesByFormat: formatCounts,
        playersByRole: playersByRoleRaw.map((r) => ({
          role: r._id || "unknown",
          count: r.count,
        })),
        topTeamsBySquad: topTeamsRaw.map((t) => ({
          id: t._id,
          name: t.name,
          shortName: t.shortName,
          players: t.count,
        })),
      },
      recentMatches: recentMatches.map((m) => ({
        id: m._id.toString(),
        title: m.title,
        format: m.format,
        status: m.status,
        venue: m.venue,
        startTime: m.startTime.toISOString(),
        teams: m.teams,
      })),
      system: {
        simulator: getDemoSimulatorStatus(),
        websocket: getWebSocketStats(),
        gemini: getGeminiMetrics(),
        elevenlabs: getElevenLabsMetrics(),
        bullmq: await getBullMQMetrics(),
        commentaryQueue: getCommentaryQueueStats(),
      },
    });
  } catch (err) {
    console.error("Failed to fetch admin stats:", err);
    res.status(500).json({ error: "Failed to fetch admin statistics." });
  }
};

export const getAdminQueueAnalytics: RequestHandler = async (_req, res) => {
  try {
    const [redisInfo, bullmq] = await Promise.all([
      getRedisServerInfo(),
      getBullMQDetailedAnalytics(),
    ]);

    res.status(200).json({
      redis: getRedisMetrics(),
      redisInfo,
      workers: getBullMQWorkerStatus(),
      bullmq,
      elevenlabs: getElevenLabsMetrics(),
      websocket: getWebSocketStats(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Failed to fetch queue analytics:", err);
    res.status(500).json({ error: "Failed to load Redis and BullMQ analytics." });
  }
};
