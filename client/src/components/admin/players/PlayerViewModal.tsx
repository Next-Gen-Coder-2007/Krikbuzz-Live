import { Calendar, Globe2, Link2, Pencil, Ruler, Shield, Users } from "lucide-react";
import Modal from "../../Modal.tsx";
import TeamLogo from "../teams/TeamLogo.tsx";
import PlayerAvatar from "./PlayerAvatar.tsx";
import PlayerStatusBadge from "./PlayerStatusBadge.tsx";
import {
  BATTING_STYLE_LABELS,
  BOWLING_STYLE_LABELS,
  PLAYER_GENDER_LABELS,
  PLAYER_ROLE_LABELS,
  type Player,
} from "./types.ts";

interface PlayerViewModalProps {
  player: Player | null;
  onClose: () => void;
  onEdit: (player: Player) => void;
}

export default function PlayerViewModal({ player, onClose, onEdit }: PlayerViewModalProps) {
  return (
    <Modal
      open={Boolean(player)}
      onClose={onClose}
      size="md"
      bodyClassName="p-0"
      icon={
        player && (
          <PlayerAvatar
            name={player.displayName}
            imageUrl={player.profileImage}
            size="lg"
          />
        )
      }
      title={player ? player.displayName : "Player Details"}
      description={
        player && (
          <span className="inline-flex flex-wrap items-center gap-2 pt-0.5">
            <PlayerStatusBadge status={player.status} />
            <span className="text-xs font-semibold text-[#64748B]">
              {player.fullName} · {PLAYER_ROLE_LABELS[player.role]} ·{" "}
              {PLAYER_GENDER_LABELS[player.gender]}
            </span>
          </span>
        )
      }
      footer={
        player && (
          <>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#111827] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(player);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Pencil className="h-4 w-4" strokeWidth={2} />
              Edit Player
            </button>
          </>
        )
      }
    >
      {player && (
        <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0">
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:border-r sm:px-6">
            <Globe2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Nationality
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {player.nationality} ({player.countryCode})
              </p>
              {(player.city || player.state) && (
                <p className="text-xs font-medium text-[#64748B]">
                  {[player.city, player.state].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
            <Shield className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Styles
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {[
                  player.battingStyle !== "none"
                    ? `${BATTING_STYLE_LABELS[player.battingStyle]} Bat`
                    : null,
                  player.bowlingStyle !== "none"
                    ? BOWLING_STYLE_LABELS[player.bowlingStyle]
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Not specified"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:border-r sm:px-6">
            <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Date of Birth
              </p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {player.dateOfBirth || "Not specified"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
            <Ruler className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Height
              </p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {player.height !== undefined ? `${player.height} cm` : "Not specified"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
            {player.team ? (
              <TeamLogo
                name={player.team.name}
                shortName={player.team.shortName}
                accentColor={player.team.primaryColor || "#2563EB"}
                logoUrl={player.team.logo}
                size="sm"
              />
            ) : (
              <Users className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            )}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Team
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {player.team
                  ? `${player.team.name} (${player.team.shortName})`
                  : "Unassigned"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
            <Link2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Slug
              </p>
              <p className="truncate text-sm font-bold text-[#111827]">{player.slug}</p>
            </div>
          </div>

          {player.biography && (
            <div className="border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Biography
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#334155]">{player.biography}</p>
            </div>
          )}

          <div className="flex items-center gap-3 px-5 py-3.5 sm:col-span-2 sm:px-6">
            <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Last Updated
              </p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {player.updatedAt.slice(0, 10)}
              </p>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
