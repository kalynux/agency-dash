import { Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/state-views';

/**
 * "You don't have access" — a team member on a screen their roles do not
 * cover (`403 AUTH_TEAM_PERMISSION_FORBIDDEN`). Never a sign-out: the session
 * is fine, it simply may not do this. The owner can change their roles.
 */
export function NoAccess({ className }: { className?: string }) {
  const { t } = useTranslation('team');
  return (
    <EmptyState
      icon={Lock}
      title={t('noAccess.title')}
      description={t('noAccess.body')}
      className={className}
    />
  );
}
