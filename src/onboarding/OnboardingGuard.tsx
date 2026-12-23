import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useOnboarding } from '@/onboarding/store/onboarding.store';
import { OnboardingSkeleton } from "./OnboardingSkeleton";
import { signOutDestination } from '@/lib/roleClosure';


interface OnboardingGuardProps {
    children: React.ReactNode;
    /**
     * When true: dashboard mode — an incomplete vendor is redirected back to /onboarding.
     * When false (default): onboarding mode — an unauthenticated user goes to /login,
     * a complete vendor goes to /dashboard.
     */
    requireComplete?: boolean;
    /**
     * Session required, onboarding step ignored — for screens that belong to
     * neither the onboarding flow nor the dashboard (the workspace picker).
     */
    anyStep?: boolean;
}

export function OnboardingGuard({ children, requireComplete = false, anyStep = false }: OnboardingGuardProps) {
    const { session, isInitializing, currentStep, initialize } = useOnboarding();
    const location = useLocation();
    const navigate = useNavigate();

    // Boot the auth check exactly once per provider mount.
    // The store's initCalled ref prevents double-firing in StrictMode.
    useEffect(() => {
        initialize();
    }, [initialize]);

    // Listen for hard-logout events dispatched by the API client on terminal
    // refresh failure so this guard reacts even if it is not unmounted.
    // Routed through `signOutDestination` so it agrees with App's listener —
    // after a closure the two must not race to different screens.
    useEffect(() => {
        const handler = (event: Event) => {
            const cause = (event as CustomEvent<{ code?: string; hint?: string } | undefined>).detail;
            const { to, state } = signOutDestination(cause?.code, cause?.hint);
            navigate(to, { replace: true, state });
        };
        window.addEventListener('auth:logout', handler);
        return () => window.removeEventListener('auth:logout', handler);
    }, [navigate]);

    // Block render while auth check is in flight — no partial dashboard flash.
    if (isInitializing) {
        return <OnboardingSkeleton />;
    }

    // Not authenticated
    if (!session) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (anyStep) {
        return <>{children}</>;
    }

    if (requireComplete) {
        // Dashboard mode: vendor who hasn't finished onboarding should not be here
        if (currentStep !== 0) {
            return <Navigate to="/onboarding" replace />;
        }
    } else {
        // Onboarding mode: fully onboarded vendors should go straight to dashboard
        if (currentStep === 0) {
            return <Navigate to="/dashboard" replace />;
        }
    }

    return <>{children}</>;
}
