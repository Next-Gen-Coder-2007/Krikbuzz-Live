import { Route, Routes } from "react-router-dom";
import AdminLayout from "../components/admin/AdminLayout.tsx";
import AdminAnalyticsPage from "../components/admin/AdminAnalyticsPage.tsx";
import AdminDashboardPage from "../components/admin/AdminDashboardPage.tsx";
import ChatModerationPage from "../components/admin/moderation/ChatModerationPage.tsx";
import SettingsPage from "../components/admin/settings/SettingsPage.tsx";
import TeamDetailsPage from "../components/admin/teams/TeamDetailsPage.tsx";
import TeamsPage from "../components/admin/teams/TeamsPage.tsx";
import PlayerDetailsPage from "../components/admin/players/PlayerDetailsPage.tsx";
import PlayersPage from "../components/admin/players/PlayersPage.tsx";
import UsersPage from "../components/admin/users/UsersPage.tsx";
import MatchDetailsPage from "../components/admin/matches/MatchDetailsPage.tsx";
import MatchesListPage from "../components/admin/matches/MatchesListPage.tsx";
import LiveControlPage from "../components/admin/live/LiveControlPage.tsx";
import BallSimulatorPage from "../components/admin/live/BallSimulatorPage.tsx";

export default function Admin() {
  return (
    <AdminLayout>
      {(user) => (
        <Routes>
          <Route path="/" element={<AdminDashboardPage userName={user.name} />} />
          <Route path="matches" element={<MatchesListPage />} />
          <Route path="matches/:id" element={<MatchDetailsPage />} />
          <Route path="live-control" element={<LiveControlPage />} />
          <Route path="ball-simulator" element={<BallSimulatorPage />} />
          <Route path="teams" element={<TeamsPage />} />
          <Route path="teams/:id" element={<TeamDetailsPage />} />
          <Route path="players" element={<PlayersPage />} />
          <Route path="players/:id" element={<PlayerDetailsPage />} />
          <Route path="users" element={<UsersPage currentUserId={user.id} />} />
          <Route path="chat-moderation" element={<ChatModerationPage />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Routes>
      )}
    </AdminLayout>
  );
}
