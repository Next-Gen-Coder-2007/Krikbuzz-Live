import { useLocation } from "react-router-dom";
import AdminLayout from "../components/admin/AdminLayout.tsx";
import { ADMIN_NAV_ITEMS } from "../components/admin/adminNav.ts";
import TeamsPage from "../components/admin/teams/TeamsPage.tsx";
import PlayersPage from "../components/admin/players/PlayersPage.tsx";
import UsersPage from "../components/admin/users/UsersPage.tsx";
import MatchesRouter from "../components/admin/matches/MatchesRouter.tsx";
import LiveControlPage from "../components/admin/live/LiveControlPage.tsx";
import BallSimulatorPage from "../components/admin/live/BallSimulatorPage.tsx";

export default function Admin() {
  const location = useLocation();
  const isTeamsRoute = location.pathname.startsWith("/admin/teams");
  const isPlayersRoute = location.pathname.startsWith("/admin/players");
  const isUsersRoute = location.pathname.startsWith("/admin/users");
  const isMatchesRoute = location.pathname.startsWith("/admin/matches");
  const isLiveControlRoute = location.pathname.startsWith("/admin/live-control");
  const isSimulatorRoute = location.pathname.startsWith("/admin/ball-simulator");
  const activeItem =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? ADMIN_NAV_ITEMS[0]!;
  const Icon = activeItem.icon;

  return (
    <AdminLayout>
      {(user) =>
        isSimulatorRoute ? (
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
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-4">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] shrink-0">
                <Icon className="h-6 w-6" strokeWidth={2} />
              </span>
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight text-[#111827]">
                  {activeItem.label}
                </h2>
                <p className="mt-0.5 text-sm text-[#64748B]">
                  Signed in as <strong className="text-[#111827]">{user.name}</strong> ({user.email}).
                </p>
              </div>
            </div>
          </section>
        )
      }
    </AdminLayout>
  );
}
