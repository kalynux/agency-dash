import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Lock, Pencil, Plus, Shield, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { ResponsiveActions } from '@/components/common/ResponsiveActions';
import { EmptyState } from '@/components/common/state-views';
import { PageSection } from '@/components/layout/PageContainer';
import { useLanguage } from '@/i18n/useLanguage';
import { getApiErrorMessage } from '@/lib/errors';
import { teamService } from '@/services/team.service';
import type { TeamCatalog, TeamCustomRole } from '@/types/team.types';
import type { TeamSetup } from './useTeamSetup';
import { RoleEditorDialog } from './RoleEditorDialog';
import { permissionLabel, presetDescription, presetLabel } from './team-labels';

/**
 * Presets are Wi-Mall's and read-only; custom roles are the agency's own. A
 * role somebody holds cannot be deleted (`409 TEAM_ROLE_IN_USE`).
 */
export function RolesTab({ setup }: { setup: TeamSetup }) {
  const { t } = useTranslation(['team', 'common']);
  const { language } = useLanguage();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TeamCustomRole | null>(null);
  const [deleting, setDeleting] = useState<TeamCustomRole | null>(null);
  const { roles, catalog } = setup;

  const openNew = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  return (
    <div className="space-y-8">
      <PageSection
        title={t('roles.customTitle')}
        description={t('roles.customDescription')}
        actions={
          <Button size="sm" onClick={openNew} className="gap-1.5">
            <Plus className="size-4" />
            {t('roles.new')}
          </Button>
        }
      >
        {(roles?.custom ?? []).length === 0 ? (
          <EmptyState icon={Shield} title={t('roles.customEmpty')} description={t('roles.customEmptyBody')} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {roles!.custom.map((role) => (
              <Card key={role.id} className="gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{role.name}</p>
                    {role.description && <p className="text-sm text-muted-foreground">{role.description}</p>}
                  </div>
                  <ResponsiveActions
                    title={role.name}
                    label={t('roles.actionsLabel')}
                    items={[
                      {
                        key: 'edit',
                        label: t('common:actions.edit'),
                        icon: <Pencil className="size-4" />,
                        onSelect: () => {
                          setEditing(role);
                          setEditorOpen(true);
                        },
                      },
                      {
                        key: 'delete',
                        label: t('common:actions.delete'),
                        icon: <Trash2 className="size-4" />,
                        destructive: true,
                        disabled: role.membersCount > 0,
                        hint: role.membersCount > 0 ? t('roles.inUse', { count: role.membersCount }) : undefined,
                        onSelect: () => setDeleting(role),
                      },
                    ]}
                  />
                </div>
                <PermissionChips keys={role.permissions} catalog={catalog} />
                <p className="text-xs text-muted-foreground">{t('roles.heldBy', { count: role.membersCount })}</p>
              </Card>
            ))}
          </div>
        )}
      </PageSection>

      <PageSection title={t('roles.presetsTitle')} description={t('roles.presetsDescription')}>
        <div className="grid gap-3 md:grid-cols-2">
          {(roles?.presets ?? []).map((preset) => (
            <Card key={preset.key} className="gap-2 p-4">
              <div className="flex items-center gap-2">
                <Lock className="size-3.5 text-muted-foreground" />
                <p className="font-semibold">{presetLabel(preset, language)}</p>
              </div>
              <p className="text-sm text-muted-foreground">{presetDescription(t, preset)}</p>
              <PermissionChips keys={preset.permissions} catalog={catalog} />
            </Card>
          ))}
        </div>
      </PageSection>

      <RoleEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        catalog={catalog}
        role={editing}
        onSaved={() => void setup.refreshRoles()}
      />
      <DeleteRoleDialog role={deleting} onClose={() => setDeleting(null)} onDone={() => void setup.refreshRoles()} />
    </div>
  );
}

function PermissionChips({ keys, catalog }: { keys: string[]; catalog: TeamCatalog | null }) {
  const { t } = useTranslation('team');
  return (
    <div className="flex flex-wrap gap-1.5">
      {keys.map((key) => {
        const entry = catalog?.permissions.find((p) => p.key === key);
        return (
          <Badge key={key} variant="outline" className="font-normal">
            {permissionLabel(t, { key, label: entry?.label ?? key })}
          </Badge>
        );
      })}
    </div>
  );
}

function DeleteRoleDialog({
  role,
  onClose,
  onDone,
}: {
  role: TeamCustomRole | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(['team', 'common']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!role) return null;

  const confirm = async () => {
    setSaving(true);
    setError(null);
    try {
      await teamService.deleteRole(role.id);
      toast.success(t('roles.deleted', { name: role.name }));
      onDone();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      disableClose={saving}
      title={t('roles.deleteTitle', { name: role.name })}
      description={t('roles.deleteBody')}
      mobileClassName="h-auto max-h-[92dvh]"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={saving}>
            {saving && <Spinner className="me-2 size-4" />}
            {t('common:actions.delete')}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <span />
      )}
    </ResponsiveModal>
  );
}
