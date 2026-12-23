import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserPlus } from 'lucide-react';
import { SubPageHeader } from '@/components/layout/PageContainer';
import { TabSwipeArea } from '@/components/layout/TabSwipeArea';
import { ErrorState, LoadingState } from '@/components/common/state-views';
import { MembersTab } from '@/components/team/MembersTab';
import { RolesTab } from '@/components/team/RolesTab';
import { ActivityTab } from '@/components/team/ActivityTab';
import { useTeamSetup } from '@/components/team/useTeamSetup';

const TABS = ['members', 'roles', 'activity'] as const;
type TeamTab = (typeof TABS)[number];

/**
 * The owner's team screen (team accounts — api-doc/agency/team.md): who works
 * in the agency, with which roles and at which depots; the agency's own roles;
 * and who did what. Every route behind it is owner-only, and the dashboard's
 * route gate keeps a staff session out before it asks.
 */
export function Team() {
  const { t } = useTranslation('team');
  const { tab } = useParams<{ tab: string }>();
  const activeTab: TeamTab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as TeamTab) : 'members';
  const setup = useTeamSetup();
  const [inviteOpen, setInviteOpen] = useState(false);

  const seats = setup.seats;
  const canInvite = !!seats && seats.limit > 0 && seats.used < seats.limit;

  return (
    <TabSwipeArea
      tabs={TABS}
      active={activeTab}
      toPath={(next) => `/dashboard/team/${next}`}
      className="space-y-6 animate-fade-in"
    >
      <SubPageHeader
        path={`/dashboard/team/${activeTab}`}
        description={t(`tabs.${activeTab}.description`)}
        shortDescription={t(`tabs.${activeTab}.short`)}
        actionItems={
          activeTab === 'members' && canInvite
            ? [
                {
                  id: 'invite',
                  label: t('members.invite'),
                  icon: UserPlus,
                  primary: true,
                  onSelect: () => setInviteOpen(true),
                },
              ]
            : undefined
        }
      />

      {setup.isLoading && !setup.roles ? (
        <LoadingState className="py-16" />
      ) : setup.error && !setup.roles ? (
        <ErrorState error={setup.error} onRetry={() => void setup.refetch()} />
      ) : (
        <>
          {activeTab === 'members' && (
            <MembersTab setup={setup} inviteOpen={inviteOpen} onInviteOpenChange={setInviteOpen} />
          )}
          {activeTab === 'roles' && <RolesTab setup={setup} />}
          {activeTab === 'activity' && <ActivityTab setup={setup} />}
        </>
      )}
    </TabSwipeArea>
  );
}
