import { useLocation } from "react-router-dom";
import AdminLayout from "../components/admin/AdminLayout.tsx";
import AdminAnalyticsPage from "../components/admin/AdminAnalyticsPage.tsx";
import AdminDashboardPage from "../components/admin/AdminDashboardPage.tsx";
import ChatModerationPage from "../components/admin/moderation/ChatModerationPage.tsx";
import SettingsPage from "../components/admin/settings/SettingsPage.tsx";
import TeamsPage from "../components/admin/teams/TeamsPage.tsx";
import PlayersPage from "../components/admin/players/PlayersPage.tsx";
import UsersPage from "../components/admin/users/UsersPage.tsx";
import MatchesRouter from "../components/admin/matches/MatchesRouter.tsx";
import LiveControlPage from "../components/admin/live/LiveControlPage.tsx";
import BallSimulatorPage from "../components/admin/live/BallSimulatorPage.tsx";

export default function Admin() {
  const location = useLocation();
  const isAnalyticsRoute = location.pathname.startsWith("/admin/analytics");
  const isChatModerationRoute = location.pathname.startsWith("/admin/chat-moderation");
  const isSettingsRoute = location.pathname.startsWith("/admin/settings");
  const isTeamsRoute = location.pathname.startsWith("/admin/teams");
  const isPlayersRoute = location.pathname.startsWith("/admin/players");
  const isUsersRoute = location.pathname.startsWith("/admin/users");
  const isMatchesRoute = location.pathname.startsWith("/admin/matches");
  const isLiveControlRoute = location.pathname.startsWith("/admin/live-control");
  const isSimulatorRoute = location.pathname.startsWith("/admin/ball-simulator");

  return (
    <AdminLayout>
      {(user) =>
        isAnalyticsRoute ? (
          <AdminAnalyticsPage />
        ) : isChatModerationRoute ? (
          <ChatModerationPage />
        ) : isSettingsRoute ? (
          <SettingsPage />
        ) : isSimulatorRoute ? (
          <BallSimulatorPage />
        ) : isLiveControlRoute ? (
          <LiveControlPage />
        ) : isMatchesRoute ? (
          <MatchesRouter />
        ) : isTeamsRoute ? (
          <TeamsPage />
        ) : isPlayersRoute ? (
          <PlayersPage />
        ) : isUsersRoute ? (
          <UsersPage currentUserId={user.id} />
        ) : (
          <AdminDashboardPage userName={user.name} />
        )
      }
    </AdminLayout>
  );
}
