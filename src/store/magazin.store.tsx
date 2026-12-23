import { createContext, useContext, type ReactNode } from 'react';
import { magazinService } from '@/services/magazin.service';
import { useResource, type Resource } from '@/hooks/useResource';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { isTeamPermissionError } from '@/lib/errors';
import type { AgencyMagazin } from '@/types/magazin.types';
import type { AgencyRoleEntity } from '@/types/api';

// ─── The agency's business identity (name, logo, support contacts), fetched once
// per dashboard session. The magazin — not `session.role_entity` — is the source
// of truth for the business name and logo: the logo in particular only exists as
// a magazin file, so app chrome reading the session can never show it.
//
// Consumed by the sidebar's identity block, the depot pickers and every other
// reader of `headquartersAddresses`. The Account → Store and Account → Locations
// editors write back through `setData`, so a rename, a new logo or a new depot
// (with its server `_id`) lands everywhere immediately, without a refetch or a
// reload. An editor must never keep a private copy of the magazin — its saves
// would then be invisible to everything else until a reload.
//
// ─── Team members without `magazin.edit` ────────────────────────────────────
//
// Since the backend release after 2026-12-23, `GET /api/agency/magazin` answers
// EVERY member, whatever their roles; only `PATCH` still needs `magazin.edit`
// (api-doc/agency/magazin.md). The editors that write it — Account → Store and
// Account → Locations — are behind that key in the route gate and the menu.
//
// TRANSITIONAL: until that release is live a member without `magazin.edit` is
// still refused the read, and the session's business profile stands in —
// read-only, no logo, depots from the deprecated `headquarters_addresses`. The
// real read is always tried first, so once the server answers it this branch
// is never reached. Delete `magazinFromProfile` when the backend confirms the
// release is out.

/** The magazin as a standard resource — same shape `useResource` hands back. */
export type MagazinState = Resource<AgencyMagazin>;

const MagazinContext = createContext<MagazinState | null>(null);

/**
 * A read-only magazin built from the session's business profile, for a team
 * member who may not read the real one. `version: -1` marks it: nothing may
 * be saved from it (the editors are behind `magazin.edit` anyway).
 */
export function magazinFromProfile(entity: AgencyRoleEntity | null | undefined): AgencyMagazin | null {
  if (!entity?._id) return null;
  return {
    id: '',
    agencyId: entity._id,
    name: entity.agency_name ?? '',
    logo: null,
    description: null,
    supportEmail: entity.email ?? null,
    supportPhone: entity.phone ?? null,
    supportWhatsapp: null,
    coverageAreas: entity.coverage_areas ?? [],
    headquartersAddresses: entity.headquarters_addresses ?? [],
    version: -1,
    createdAt: '',
    updatedAt: '',
  };
}

export function MagazinProvider({ children }: { children: ReactNode }) {
  const { session } = useOnboarding();
  const magazin = useResource(async () => {
    try {
      return await magazinService.getMagazin();
    } catch (err) {
      const fallback = isTeamPermissionError(err) ? magazinFromProfile(session?.role_entity) : null;
      if (fallback) return fallback;
      throw err;
    }
  }, []);
  return <MagazinContext.Provider value={magazin}>{children}</MagazinContext.Provider>;
}

export function useMagazin(): MagazinState {
  const ctx = useContext(MagazinContext);
  if (!ctx) throw new Error('useMagazin must be used within a MagazinProvider');
  return ctx;
}
