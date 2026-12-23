import { useCallback } from 'react';
import { useResource } from '@/hooks/useResource';
import { teamService } from '@/services/team.service';
import type { TeamCatalog, TeamLocation, TeamRoles, TeamSeats } from '@/types/team.types';
import type { ApiError } from '@/types/api';

/**
 * What every tab of the team screen reads: roles, the permission catalog, the
 * depots and the seat count. Loaded once per visit to the screen; the dialogs
 * call `refreshRoles` / `refreshSeats` after a change instead of reloading all.
 */
export interface TeamSetup {
  roles: TeamRoles | null;
  catalog: TeamCatalog | null;
  locations: TeamLocation[];
  seats: TeamSeats | null;
  isLoading: boolean;
  error: ApiError | null;
  refetch: () => Promise<void>;
  refreshRoles: () => Promise<void>;
  refreshSeats: () => Promise<void>;
}

export function useTeamSetup(): TeamSetup {
  const base = useResource(async () => {
    const [catalog, locations] = await Promise.all([teamService.catalog(), teamService.locations()]);
    return { catalog, locations };
  }, []);
  const roles = useResource(() => teamService.roles(), []);
  const seats = useResource(() => teamService.seats(), []);

  const refetch = useCallback(async () => {
    await Promise.all([base.refetch(), roles.refetch(), seats.refetch()]);
  }, [base, roles, seats]);

  return {
    roles: roles.data,
    catalog: base.data?.catalog ?? null,
    locations: base.data?.locations ?? [],
    seats: seats.data,
    isLoading: base.isLoading || roles.isLoading || seats.isLoading,
    error: base.error ?? roles.error ?? seats.error,
    refetch,
    refreshRoles: roles.refetch,
    refreshSeats: seats.refetch,
  };
}
