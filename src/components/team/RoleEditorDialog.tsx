import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { getApiErrorMessage } from '@/lib/errors';
import { teamService } from '@/services/team.service';
import type { TeamCatalog, TeamCustomRole } from '@/types/team.types';
import { permissionDescription, permissionLabel } from './team-labels';

export interface RoleDraft {
  name: string;
  description: string;
  permissions: string[];
}

interface RoleEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: TeamCatalog | null;
  /** Editing this role; absent = a new one. */
  role?: TeamCustomRole | null;
  /** A new role's starting point (the Accountant hint pre-ticks `money.read`). */
  initial?: Partial<RoleDraft>;
  onSaved: (role: TeamCustomRole) => void;
}

const NAME_MAX = 60;
const DESCRIPTION_MAX = 300;

/**
 * Create or edit one of the agency's own roles. The permission list is the
 * server's grantable catalog (`GET /permissions`): owner-only keys are never in
 * it, and `financial` ones are marked because they are never in a preset.
 */
export function RoleEditorDialog(props: RoleEditorDialogProps) {
  // Re-keyed per opening so a draft never leaks from one role into the next.
  if (!props.open) return null;
  return <RoleEditorForm key={props.role?.id ?? 'new'} {...props} />;
}

function RoleEditorForm({ open, onOpenChange, catalog, role, initial, onSaved }: RoleEditorDialogProps) {
  const { t } = useTranslation(['team', 'common']);
  const [name, setName] = useState(role?.name ?? initial?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? initial?.description ?? '');
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(role?.permissions ?? initial?.permissions ?? []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (key: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const canSave = name.trim().length > 0 && selected.size > 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const input = {
      name: name.trim(),
      description: description.trim() || null,
      permissions: [...selected],
    };
    try {
      const saved = role ? await teamService.updateRole(role.id, input) : await teamService.createRole(input);
      toast.success(role ? t('roles.editor.updated') : t('roles.editor.created'));
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const permissions = catalog?.permissions ?? [];

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      disableClose={saving}
      title={role ? t('roles.editor.editTitle') : t('roles.editor.newTitle')}
      description={t('roles.editor.description')}
      desktopClassName="sm:max-w-xl"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={save} disabled={!canSave}>
            {saving && <Spinner className="me-2 size-4" />}
            {t('roles.editor.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="team-role-name">{t('roles.editor.name')}</Label>
          <Input
            id="team-role-name"
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('roles.editor.namePlaceholder')}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="team-role-description">{t('roles.editor.descriptionLabel')}</Label>
          <Textarea
            id="team-role-description"
            value={description}
            maxLength={DESCRIPTION_MAX}
            rows={2}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('roles.editor.permissions')}</legend>
          <p className="text-xs text-muted-foreground">{t('roles.editor.permissionsHint')}</p>
          <ul className="divide-y rounded-xl border">
            {permissions.map((permission) => {
              const id = `team-perm-${permission.key}`;
              return (
                <li key={permission.key} className="flex items-start gap-3 p-3">
                  <Checkbox
                    id={id}
                    checked={selected.has(permission.key)}
                    onCheckedChange={(v) => toggle(permission.key, v === true)}
                    className="mt-0.5"
                  />
                  <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {permissionLabel(t, permission)}
                      {permission.financial && <Badge variant="outline">{t('roles.financial')}</Badge>}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {permissionDescription(t, permission)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </ResponsiveModal>
  );
}
