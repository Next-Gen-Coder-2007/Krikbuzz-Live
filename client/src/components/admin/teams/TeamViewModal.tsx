import { Calendar, Globe2, Link2, MapPin, Pencil } from "lucide-react";
import Modal from "../../Modal.tsx";
import TeamLogo from "./TeamLogo.tsx";
import TeamStatusBadge from "./TeamStatusBadge.tsx";
import { TEAM_GENDER_LABELS, TEAM_TYPE_LABELS, type Team } from "./types.ts";

interface TeamViewModalProps {
  team: Team | null;
  onClose: () => void;
  onEdit: (team: Team) => void;
}

export default function TeamViewModal({ team, onClose, onEdit }: TeamViewModalProps) {
  return (
    <Modal
      open={Boolean(team)}
      onClose={onClose}
      size="md"
      bodyClassName="p-0"
      icon={
        team && (
          <TeamLogo
            name={team.name}
            shortName={team.shortName}
            accentColor={team.primaryColor || "#2563EB"}
            logoUrl={team.logo}
            size="lg"
          />
        )
      }
      title={
        team && (
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate">{team.name}</span>
            <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-extrabold tracking-wider text-[#111827] tabular-nums">
              {team.shortName}
            </span>
          </span>
        )
      }
      description={
        team && (
          <span className="inline-flex flex-wrap items-center gap-2 pt-0.5">
            <TeamStatusBadge status={team.status} />
            <span className="text-xs font-semibold text-[#64748B]">
              {TEAM_TYPE_LABELS[team.teamType]} · {TEAM_GENDER_LABELS[team.gender]}
            </span>
          </span>
        )
      }
      footer={
        team && (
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
                onEdit(team);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Pencil className="h-4 w-4" strokeWidth={2} />
              Edit Team
            </button>
          </>
        )
      }
    >
      {team && (
        <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] sm:grid-cols-2 sm:divide-y-0">
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:border-r sm:px-6">
            <Globe2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Country
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {team.country} ({team.countryCode})
              </p>
              {(team.city || team.state) && (
                <p className="text-xs font-medium text-[#64748B]">
                  {[team.city, team.state].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
            <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Founded Year
              </p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {team.foundedYear ?? "Not specified"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
            <Link2 className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Slug
              </p>
              <p className="truncate text-sm font-bold text-[#111827]">{team.slug}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
            <MapPin className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Home Ground
              </p>
              <p className="text-sm font-bold text-[#111827]">
                {team.homeGround || "Not specified"}
              </p>
            </div>
          </div>

          {(team.primaryColor || team.secondaryColor) && (
            <div className="flex items-center gap-6 border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
              {team.primaryColor && (
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: team.primaryColor }}
                    className="h-5 w-5 rounded border border-[#CBD5E1]"
                  />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                      Primary
                    </p>
                    <p className="text-xs font-bold text-[#111827] tabular-nums">
                      {team.primaryColor}
                    </p>
                  </div>
                </div>
              )}
              {team.secondaryColor && (
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: team.secondaryColor }}
                    className="h-5 w-5 rounded border border-[#CBD5E1]"
                  />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                      Secondary
                    </p>
                    <p className="text-xs font-bold text-[#111827] tabular-nums">
                      {team.secondaryColor}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {team.description && (
            <div className="border-b border-[#E2E8F0] px-5 py-3.5 sm:col-span-2 sm:px-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Description
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#334155]">{team.description}</p>
            </div>
          )}

          <div className="flex items-center gap-3 px-5 py-3.5 sm:col-span-2 sm:px-6">
            <Calendar className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#64748B]">
                Last Updated
              </p>
              <p className="text-sm font-bold text-[#111827] tabular-nums">
                {team.updatedAt.slice(0, 10)}
              </p>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
