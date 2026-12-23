import { usePermissionGate } from '@/store/teamContext.store';
import { PERMISSION } from '@/types/workspace.types';
import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import { inventoryService } from '@/services/inventory.service';
import { toApiError } from '@/hooks/useResource';
import { ApiError } from '@/types/api';

// ─── How many stock adjustments are waiting on our signature.
//
// DELIBERATELY THIN. This provider owns the badge and nothing else: the count has
// to be correct from any route, which is the whole reason it is global, but the
// inbox itself carries page/status/direction state that only the tab can own.
// Putting the list here would give the tab two sources of truth about which page
// it is on. So the tab does its own `useResource` paging and calls `refetch()`
// after every approve/reject/withdraw, which is what keeps the badge, the inbox
// and the inventory rows from disagreeing.

const POLL_INTERVAL_MS = 60_000;

export interface StockRequestsState {
  /**
   * Requests the VENDOR raised that are still pending — the unfiltered inventory
   * summary's `awaitingMyDecisionCount`, the one number the API says the badge and
   * the Stock tab header both read. Never a total: the inbox carries the ones we
   * raised ourselves too, and badging those would tell the agency to answer itself.
   */
  awaitingCount: number;
  isLoading: boolean;
  error: ApiError | null;
  refetch: () => Promise<void>;
}

const StockRequestsContext = createContext<StockRequestsState | null>(null);

export function StockRequestsProvider({ children }: { children: ReactNode }) {
  const [awaitingCount, setAwaitingCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlight = useRef(false);
  // Team accounts: a staff session without the key is never sent the request.
  const gate = usePermissionGate(PERMISSION.inventoryManage);

  const refetch = useCallback(async () => {
    if (gate !== 'yes') {
      if (gate === 'no') setIsLoading(false);
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const { data } = await inventoryService.summary({});
      setAwaitingCount(data.awaitingMyDecisionCount ?? 0);
    } catch (err) {
      setError(toApiError(err, 'STOCK_REQUESTS_FETCH_FAILED', 'Failed to load stock requests'));
    } finally {
      setIsLoading(false);
      inFlight.current = false;
    }
  }, [gate]);

  useEffect(() => {
    refetch();
    if (gate !== 'yes') return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      refetch();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refetch, gate]);

  return (
    <StockRequestsContext.Provider value={{ awaitingCount, isLoading, error, refetch }}>
      {children}
    </StockRequestsContext.Provider>
  );
}

export function useStockRequests(): StockRequestsState {
  const ctx = useContext(StockRequestsContext);
  if (!ctx) throw new Error('useStockRequests must be used within a StockRequestsProvider');
  return ctx;
}
