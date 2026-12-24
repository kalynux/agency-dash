// ─── Media Library ────────────────────────────────────────────────────────────
// The agency's media manager, driven entirely by the shared File Management
// Service (api-doc/agency/file-management.md). Files are FLAT (no folders).
//
// An inspector resolves exactly where each file is attached — profile avatar,
// magazin logo, ticket attachment, agent delivery proof — from the `usage`
// references, never from `usageCount`. A file is only deletable once nothing
// references it, so the inspector is the place that tells you what to detach.

import { formatDate } from '@/lib/format';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Grid3X3,
  HardDrive,
  Image as ImageIcon,
  Inbox,
  Layers,
  LifeBuoy,
  Link2,
  List,
  Loader2,
  Music,
  Package,
  Paperclip,
  Pencil,
  Play,
  Store,
  Trash2,
  Truck,
  Upload,
  User,
  UserCircle,
  Video,
  X,
  Lock,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState, LoadingState } from '@/components/common/state-views';
import { PageHeader } from '@/components/layout/PageContainer';
import { usePageRefresh } from '@/store/pageRefresh.store';
import { UploadSourceSheet } from '@/components/common/UploadSourceSheet';
import { nativeMediaAvailable } from '@/platform/media';
import {
  FilterOptionGroup,
  FilterSection,
  SearchFilterBar,
} from '@/components/common/SearchFilterBar';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn, formatFileSize, storageBarColor, storagePercent } from '@/lib/utils';
import { getApiErrorMessage, isTeamPermissionError } from '@/lib/errors';
import { useTeamContext } from '@/store/teamContext.store';
import { MEDIA_LIBRARY_PERMISSION } from '@/types/workspace.types';
import { tx, txStatic, type AnyTFunction } from '@/i18n/tx';
import { getUploadErrorMessage } from '@/lib/uploadErrors';
import { ApiError } from '@/types/api';
import {
  categoryFromKind,
  deleteFile,
  getFile,
  getFilesUsage,
  isQuotaBlockedFile,
  kindFromMime,
  listFiles,
  resolveFileUrl,
  updateFileName,
  uploadMediaWithProgress,
  validateMediaSelection,
  MAX_FILES_PER_UPLOAD,
  MAX_VIDEOS_PER_UPLOAD,
} from '@/services/files.service';
import { QuotaBlockedMedia } from '@/components/common/QuotaBlockedMedia';
import type {
  ApiFile,
  ApiFileDetail,
  FileKind,
  FilePagination,
  FileReference,
  FileSortField,
  StorageProvider,
  StorageUsage,
} from '@/types/file.types';

const PAGE_LIMIT = 24;
const SEARCH_DEBOUNCE_MS = 300;

const KIND_ICONS: Record<FileKind, typeof ImageIcon> = {
  image: ImageIcon,
  video: Video,
  audio: Music,
  document: FileText,
};

const KIND_TINTS: Record<FileKind, string> = {
  image: 'bg-tag-blue-500/10 text-tag-blue-600',
  video: 'bg-tag-purple-500/10 text-tag-purple-600',
  audio: 'bg-success-500/10 text-success-700',
  document: 'bg-tag-orange-500/10 text-tag-orange-700',
};

const KIND_FILTER_VALUES: (FileKind | 'all')[] = ['all', 'image', 'video', 'audio', 'document'];

const PROVIDERS: StorageProvider[] = ['local', 's3', 'gcs', 'r2', 'firebase', 'cloudinary'];

const ALL_PROVIDERS = '__all__';

type SortValue = `${FileSortField}:${'asc' | 'desc'}`;

/** Sort choices, with their copy as keys — this table is module-scope data. */
const SORT_OPTIONS: { value: SortValue; labelKey: string }[] = [
  { value: 'createdAt:desc', labelKey: 'media:sort.newest' },
  { value: 'createdAt:asc', labelKey: 'media:sort.oldest' },
  { value: 'originalName:asc', labelKey: 'media:sort.nameAsc' },
  { value: 'originalName:desc', labelKey: 'media:sort.nameDesc' },
  { value: 'size:desc', labelKey: 'media:sort.largest' },
  { value: 'size:asc', labelKey: 'media:sort.smallest' },
];

// ─── Usage references ─────────────────────────────────────────────────────────

interface ReferenceVisual {
  Icon: typeof Package;
  typeLabel: string;
  /** Where the agency goes to detach it, when they can. */
  detachHint: string;
}

/**
 * Describe one `usage.references[]` entry. The visual slot (`field`) wins over the
 * raw entity type — an agency recognises "Business logo" long before "magazin".
 * Anything unknown falls back to a generic row rather than breaking.
 */
function describeReference(ref: FileReference, t: AnyTFunction): ReferenceVisual {
  const label = (key: string, hintKey: string) => ({
    typeLabel: tx(t, `media:references.${key}`),
    detachHint: tx(t, `media:references.${hintKey}`),
  });

  switch (ref.field) {
    case 'avatar':
      return { Icon: UserCircle, ...label('avatar', 'avatarHint') };
    case 'logo':
      return { Icon: Store, ...label('logo', 'logoHint') };
    case 'banner':
    case 'cover':
      return {
        Icon: ImageIcon,
        ...label(ref.field === 'cover' ? 'cover' : 'banner', 'bannerHint'),
      };
    case 'delivery_proof':
      return { Icon: Truck, ...label('deliveryProof', 'deliveryProofHint') };
    case 'attachment':
      return { Icon: Paperclip, ...label('ticketAttachment', 'ticketAttachmentHint') };
  }

  switch (ref.entityType) {
    case 'shipment':
      return { Icon: Truck, ...label('shipment', 'shipmentHint') };
    case 'ticket':
      return { Icon: LifeBuoy, ...label('ticket', 'ticketAttachmentHint') };
    case 'agency':
    case 'magazin':
      return { Icon: Building2, ...label('agency', 'agencyHint') };
    case 'agent':
      return { Icon: User, ...label('agent', 'agentHint') };
    case 'product':
      return { Icon: Package, ...label('product', 'productHint') };
    default:
      return { Icon: Link2, ...label('generic', 'genericHint') };
  }
}

// ─── File artwork ─────────────────────────────────────────────────────────────

function FileArtwork({
  file,
  className,
  controls = false,
}: {
  file: ApiFile;
  className?: string;
  /** Detail view renders a full player; a thumbnail shows a poster + play badge. */
  controls?: boolean;
}) {
  const kind = kindFromMime(file.mimeType);
  const Icon = KIND_ICONS[kind];
  const [broken, setBroken] = useState(false);
  // `null` when the file has no public URL at all — one of the three authorized
  // storage trees (api-doc/files/private-files.md). Folded into the same branch
  // as a load failure because the outcome for this component is identical: fall
  // back to the kind icon rather than mount a media element that cannot paint.
  const url = resolveFileUrl(file);

  // ...with one exception, which must be tested BEFORE the kind-icon fallback.
  // A quota-blocked file also has no URL, but a kind icon there says "this is a
  // JPEG" when what the owner needs to know is "your plan is full and this is
  // coming back". Same reason the backend gave it a value of its own rather
  // than reusing `authorized`.
  if (isQuotaBlockedFile(file)) {
    return <QuotaBlockedMedia className={className} showAction={controls} />;
  }

  // Local-provider files are served by the API behind the session cookie, so the
  // media elements have to send credentials.
  if (kind === 'image' && !broken && url) {
    return (
      <img
        src={url}
        alt={file.originalName ?? txStatic('media:preview.fileAlt')}
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn('h-full w-full object-cover', className)}
        draggable={false}
      />
    );
  }

  if (kind === 'video' && !broken && url) {
    if (controls) {
      return (
        <video
          src={url}
          controls
          preload="metadata"
          playsInline
          onError={() => setBroken(true)}
          className={cn('h-full w-full bg-black object-contain', className)}
        />
      );
    }
    return (
      <div className={cn('relative h-full w-full bg-black', className)}>
        <video
          src={url}
          muted
          preload="metadata"
          playsInline
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-full bg-black/55 p-2 text-white backdrop-blur-sm">
            <Play className="h-5 w-5" />
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex h-full w-full items-center justify-center', className)}>
      <div className={cn('rounded-xl p-4', KIND_TINTS[kind])}>
        <Icon className="h-8 w-8" />
      </div>
    </div>
  );
}

/** Rich preview for the inspector — documents hand off to a new tab (e.g. PDFs). */
function FilePreview({ file }: { file: ApiFile }) {
  const { t } = useTranslation('media');
  const kind = kindFromMime(file.mimeType);
  const url = resolveFileUrl(file);

  // Before the per-kind branches: a blocked file of ANY kind has the same
  // answer, and it is the one screen with room to give the whole explanation.
  if (isQuotaBlockedFile(file)) return <QuotaBlockedMedia />;

  if (kind === 'image' || kind === 'video') return <FileArtwork file={file} controls />;

  if (kind === 'audio') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-6">
        <div className={cn('rounded-xl p-4', KIND_TINTS.audio)}>
          <Music className="h-8 w-8" />
        </div>
        {url && <audio src={url} controls className="w-full max-w-sm" />}
      </div>
    );
  }

  // A document with no public URL has nothing to open — render the same tile
  // without the link rather than an anchor with no `href`, which is focusable,
  // looks clickable, and does nothing.
  if (!url) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className={cn('rounded-xl p-4', KIND_TINTS.document)}>
          <FileText className="h-8 w-8" />
        </div>
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="group flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center transition-colors hover:bg-muted"
    >
      <div className={cn('rounded-xl p-4', KIND_TINTS.document)}>
        <FileText className="h-8 w-8" />
      </div>
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
        <ExternalLink className="h-4 w-4" />
        {t('preview.openInNewTab')}
      </span>
    </a>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

/**
 * The file library is not every team member's (owner decision O-25): listing,
 * viewing, renaming and deleting library files needs `magazin.edit`. A staff
 * session without it gets "You don't have access" here — no list request is
 * even made — while uploading from any form keeps working (MediaPicker's
 * upload-only mode). Owners hold every key, so for them nothing changes.
 *
 * The server is the judge either way: a `403 AUTH_TEAM_PERMISSION_FORBIDDEN`
 * naming `magazin.edit` from any library call (a role changed mid-session)
 * flips this to the same screen. Never a sign-out.
 */
export function MediaLibrary() {
  const { status, can } = useTeamContext();
  const [refused, setRefused] = useState(false);

  // Unknown yet — asking now could only produce a 403 to throw away.
  if (status === 'loading') return <LoadingState className="py-24" />;
  if (refused || !can(MEDIA_LIBRARY_PERMISSION)) return <MediaLibraryNoAccess />;
  return <MediaLibraryContent onRefused={() => setRefused(true)} />;
}

function MediaLibraryNoAccess() {
  const { t } = useTranslation('media');
  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title={t('page.title')}
        description={t('page.description')}
        shortDescription={t('page.descriptionShort')}
      />
      <EmptyState icon={Lock} title={t('noAccess.title')} description={t('noAccess.body')} />
    </div>
  );
}

function MediaLibraryContent({ onRefused }: { onRefused: () => void }) {
  const { t } = useTranslation(['media', 'common']);
  const isMobile = useIsMobile();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Server-driven list state
  const [files, setFiles] = useState<ApiFile[]>([]);
  const [pagination, setPagination] = useState<FilePagination | null>(null);
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<FileKind | 'all'>('all');
  const [provider, setProvider] = useState<StorageProvider | 'all'>('all');
  const [sort, setSort] = useState<SortValue>('createdAt:desc');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Account-wide usage + plan limit, embedded in the file listing.
  const [storage, setStorage] = useState<StorageUsage | null>(null);

  // Reference-based enrichment cache — the source of attachment truth.
  const [detailCache, setDetailCache] = useState<Record<string, ApiFileDetail>>({});

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [inspectId, setInspectId] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadLabel, setUploadLabel] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);

  const [sortBy, sortOrder] = sort.split(':') as [FileSortField, 'asc' | 'desc'];

  // Debounce the search box into the applied query. Every query change resets to
  // page 1 alongside the change itself, so a filter switch is a single refetch.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listFiles({
        page,
        limit: PAGE_LIMIT,
        search: search || undefined,
        category: kind === 'all' ? undefined : categoryFromKind(kind),
        provider: provider === 'all' ? undefined : provider,
        sortBy,
        sortOrder,
      });
      setFiles(res.files);
      setPagination(res.pagination);
      if (res.storage) setStorage(res.storage);
      setIsLoading(false);

      // Enrich the page with usage references so attachment status is real. This
      // is one request per file, so it runs *after* the grid is on screen — each
      // card shows a spinner in place of its status chip until its detail lands.
      const ids = res.files.map((f) => f.id);
      if (ids.length > 0) {
        const map = await getFilesUsage(ids);
        setDetailCache((prev) => ({ ...prev, ...map }));
      }
    } catch (err) {
      if (isTeamPermissionError(err, MEDIA_LIBRARY_PERMISSION)) {
        onRefused();
        return;
      }
      setError(getApiErrorMessage(err));
      setIsLoading(false);
    }
  }, [page, search, kind, provider, sortBy, sortOrder, onRefused]);

  useEffect(() => {
    load();
  }, [load]);

  usePageRefresh(load, isLoading);

  const pageStats = useMemo(() => {
    let attached = 0;
    let unused = 0;
    let resolved = 0;
    for (const f of files) {
      const d = detailCache[f.id];
      if (!d) continue;
      resolved += 1;
      if (d.usage.totalReferences > 0) attached += 1;
      else unused += 1;
    }
    return { attached, unused, resolved };
  }, [files, detailCache]);

  const inspectFile = inspectId ? files.find((f) => f.id === inspectId) : undefined;
  const inspectDetail = inspectId ? (detailCache[inspectId] ?? null) : null;

  const hasFilters = !!search || kind !== 'all' || provider !== 'all';

  const kindFilters = useMemo(
    () =>
      KIND_FILTER_VALUES.map((v) => ({
        value: v,
        label: v === 'all' ? t('filters.all') : t(`kinds.${v}` as const),
      })),
    [t],
  );

  const providerFilters = useMemo(
    () => [
      { value: ALL_PROVIDERS as StorageProvider | typeof ALL_PROVIDERS, label: t('filters.allProviders') },
      // Provider names are product names, not copy — they stay upper-cased as-is.
      ...PROVIDERS.map((p) => ({ value: p, label: p.toUpperCase() })),
    ],
    [t],
  );

  const sortOptions = useMemo(
    () => SORT_OPTIONS.map((o) => ({ value: o.value, label: tx(t, o.labelKey) })),
    [t],
  );

  /** Sort counts too — it changes which files land on the page you're looking at. */
  const activeFilterCount =
    (kind === 'all' ? 0 : 1) + (provider === 'all' ? 0 : 1) + (sort === 'createdAt:desc' ? 0 : 1);

  // ─── Upload ─────────────────────────────────────────────────────────────────

  const handleFiles = useCallback(
    async (picked: FileList | File[]) => {
      const arr = Array.from(picked);
      if (arr.length === 0) return;

      const invalid = validateMediaSelection(arr);
      if (invalid) {
        toast.error(invalid);
        return;
      }

      setUploading(true);
      setUploadPercent(0);
      setUploadLabel(
        arr.length === 1 ? arr[0].name : t('upload.fileCount', { count: arr.length }),
      );
      try {
        await uploadMediaWithProgress(arr, setUploadPercent);
        toast.success(t('upload.succeeded', { count: arr.length }));
        // Newest-first is the default, so land the user where the files are.
        if (page !== 1) setPage(1);
        else await load();
      } catch (err) {
        toast.error(getUploadErrorMessage(err, arr));
      } finally {
        setUploading(false);
        setUploadPercent(0);
        setUploadLabel('');
      }
    },
    [page, load, t],
  );

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleFiles(e.target.files);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (uploading) return;
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  };

  // On a device the Upload buttons open the source sheet (camera / library /
  // files); on the web they click the same hidden input they always did (P4.3).
  const requestUpload = () => {
    if (nativeMediaAvailable) setSourceOpen(true);
    else fileInputRef.current?.click();
  };

  // ─── Inspect / mutate ───────────────────────────────────────────────────────

  const openInspector = useCallback(
    async (id: string) => {
      setInspectId(id);
      if (detailCache[id]) return;
      try {
        const detail = await getFile(id);
        setDetailCache((prev) => ({ ...prev, [id]: detail }));
      } catch (err) {
        if (isTeamPermissionError(err, MEDIA_LIBRARY_PERMISSION)) onRefused();
        else toast.error(getApiErrorMessage(err));
      }
    },
    [detailCache, onRefused],
  );

  const handleRename = useCallback(async (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateFileName(id, trimmed);
      setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, originalName: trimmed } : f)));
      setDetailCache((prev) =>
        prev[id] ? { ...prev, [id]: { ...prev[id], originalName: trimmed } } : prev,
      );
      toast.success(t('inspector.renamed'));
    } catch (err) {
      if (isTeamPermissionError(err, MEDIA_LIBRARY_PERMISSION)) onRefused();
      else toast.error(getApiErrorMessage(err));
    }
  }, [t, onRefused]);

  const handleDelete = useCallback(
    async (id: string) => {
      const detail = detailCache[id];
      if (detail && detail.usage.totalReferences > 0) {
        toast.error(t('inspector.detachFirst'));
        return;
      }
      if (!window.confirm(t('inspector.confirmDelete'))) return;

      const removed = files.find((f) => f.id === id);
      try {
        await deleteFile(id);
        setFiles((prev) => prev.filter((f) => f.id !== id));
        // Keep the usage bar honest without a full re-list.
        if (removed) {
          setStorage((prev) =>
            prev
              ? {
                  ...prev,
                  usedBytes: Math.max(0, prev.usedBytes - removed.size),
                  remainingBytes:
                    prev.remainingBytes !== null ? prev.remainingBytes + removed.size : null,
                }
              : prev,
          );
        }
        setDetailCache((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        if (inspectId === id) setInspectId(null);
        toast.success(t('inspector.deleted'));
      } catch (err) {
        // The backend answers 409 with CATALOG_FILE_STILL_REFERENCED (older
        // builds: FILE_IN_USE) — branch on the status, not the code.
        if (err instanceof ApiError && err.status === 409) {
          toast.error(t('inspector.stillInUse'));
        } else if (isTeamPermissionError(err, MEDIA_LIBRARY_PERMISSION)) {
          onRefused();
        } else {
          toast.error(getApiErrorMessage(err));
        }
      }
    },
    [files, detailCache, inspectId, t, onRefused],
  );

  // ─── Render ─────────────────────────────────────────────────────────────────

  const StatusChip = ({ fileId }: { fileId: string }) => {
    const d = detailCache[fileId];
    if (!d) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[11px] text-muted-foreground backdrop-blur">
          <Loader2 className="h-3 w-3 animate-spin" />
        </span>
      );
    }
    const n = d.usage.totalReferences;
    return n > 0 ? (
      <Badge className="gap-1 bg-primary text-[11px] text-primary-foreground">
        <Link2 className="h-3 w-3" />
        {n}
      </Badge>
    ) : (
      <Badge variant="secondary" className="text-[11px]">
        {t('list.unused')}
      </Badge>
    );
  };

  // `key` remounts the inspector when the selected file changes, so its rename
  // draft resets without an effect.
  const inspector = (
    <InspectorBody
      key={inspectId}
      fileId={inspectId!}
      file={inspectFile}
      detail={inspectDetail}
      onRename={handleRename}
      onDelete={handleDelete}
      onClose={() => setInspectId(null)}
    />
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div
        className="space-y-5 animate-fade-in"
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading) setDragActive(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragActive(false);
        }}
        onDrop={onDrop}
      >
        <input ref={fileInputRef} type="file" multiple className="hidden" onChange={onInputChange} />
        <UploadSourceSheet
          open={sourceOpen}
          onOpenChange={setSourceOpen}
          onPicked={handleFiles}
          onBrowseFiles={() => fileInputRef.current?.click()}
          multiple
          // The same ceiling `validateMediaSelection` enforces, applied while
          // selecting rather than after.
          limit={MAX_FILES_PER_UPLOAD}
          allowVideo
        />

        <PageHeader
          title={t('page.title')}
          description={t('page.description')}
          shortDescription={t('page.descriptionShort')}
          actionItems={[
            {
              id: 'upload',
              label: t('upload.button'),
              icon: Upload,
              onSelect: requestUpload,
              busy: uploading,
              primary: true,
            },
          ]}
        />

        {/* Upload progress */}
        {uploading && (
          <Card>
            <CardContent className="space-y-2 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="truncate font-medium">
                  {t('upload.progress', { what: uploadLabel })}
                </span>
                <span className="text-muted-foreground">
                  {t('common:units.percent', { value: uploadPercent })}
                </span>
              </div>
              <Progress value={uploadPercent} />
            </CardContent>
          </Card>
        )}

        {/* Overview */}
        <LibraryOverview
          total={pagination ? pagination.total : null}
          pageStats={pageStats}
          storage={storage}
        />

        {/* Toolbar */}
        <SearchFilterBar
          value={searchInput}
          onChange={setSearchInput}
          placeholder={t('filters.searchPlaceholder')}
          searchLabel={t('filters.searchLabel')}
          activeCount={activeFilterCount}
          onReset={() => {
            setKind('all');
            setProvider('all');
            setSort('createdAt:desc');
            setPage(1);
          }}
          filterDescription={t('filters.description')}
          resultCount={pagination?.total}
          resultNounKey="common:nouns.file"
          trailing={
            <Tabs
              value={viewMode}
              onValueChange={(v) => setViewMode(v as 'grid' | 'list')}
              className="flex-shrink-0"
            >
              <TabsList className="h-11">
                <TabsTrigger value="grid" aria-label={t('filters.gridView')}>
                  <Grid3X3 className="h-4 w-4" />
                </TabsTrigger>
                <TabsTrigger value="list" aria-label={t('filters.listView')}>
                  <List className="h-4 w-4" />
                </TabsTrigger>
              </TabsList>
            </Tabs>
          }
        >
          <FilterSection label={t('filters.fileType')}>
            <FilterOptionGroup
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(1);
              }}
              options={kindFilters}
            />
          </FilterSection>

          <FilterSection label={t('filters.storageProvider')}>
            <FilterOptionGroup
              value={provider === 'all' ? ALL_PROVIDERS : provider}
              onChange={(v) => {
                setProvider(v === ALL_PROVIDERS ? 'all' : (v as StorageProvider));
                setPage(1);
              }}
              options={providerFilters}
            />
          </FilterSection>

          <FilterSection label={t('filters.sortBy')}>
            <FilterOptionGroup
              value={sort}
              onChange={(v) => {
                setSort(v);
                setPage(1);
              }}
              options={sortOptions}
            />
          </FilterSection>
        </SearchFilterBar>

        {/* Library + persistent inspector (desktop) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            {isLoading ? (
              <LibrarySkeleton viewMode={viewMode} />
            ) : error ? (
              <div className="flex flex-col items-center gap-3 rounded-lg md:border md:border-dashed py-16 text-center">
                <ImageIcon className="h-10 w-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{error}</p>
                <Button variant="outline" size="sm" onClick={load}>
                  {t('common:actions.retry')}
                </Button>
              </div>
            ) : files.length === 0 ? (
              <EmptyState
                icon={ImageIcon}
                title={hasFilters ? t('list.emptyFilteredTitle') : t('list.emptyTitle')}
                description={
                  hasFilters ? t('list.emptyFilteredDescription') : t('list.emptyDescription')
                }
                action={
                  hasFilters ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchInput('');
                        setKind('all');
                        setProvider('all');
                        setPage(1);
                      }}
                    >
                      {t('filters.clear')}
                    </Button>
                  ) : (
                    <Button onClick={requestUpload} className="gap-2">
                      <Upload className="h-4 w-4" />
                      {t('upload.uploadFiles')}
                    </Button>
                  )
                }
              />
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {files.map((file) => (
                  <button
                    key={file.id}
                    onClick={() => openInspector(file.id)}
                    className={cn(
                      'group relative overflow-hidden rounded-xl border bg-card text-start transition-all hover:shadow-md',
                      inspectId === file.id && 'ring-2 ring-primary',
                    )}
                  >
                    <div className="relative aspect-square bg-muted">
                      <FileArtwork file={file} />
                      <div className="absolute end-2 top-2">
                        <StatusChip fileId={file.id} />
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                        <span className="rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-black">
                          {t('list.inspect')}
                        </span>
                      </div>
                    </div>
                    <div className="p-3">
                      <p className="truncate text-sm font-medium">
                        {file.originalName ?? t('list.untitled')}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('list.meta', {
                          size: formatFileSize(file.size),
                          date: formatDate(file.createdAt),
                        })}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <div className="divide-y">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        onClick={() => openInspector(file.id)}
                        className={cn(
                          'flex cursor-pointer items-center gap-3 p-3 transition-colors hover:bg-muted/50',
                          inspectId === file.id && 'bg-primary/5',
                        )}
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border bg-muted">
                          <FileArtwork file={file} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {file.originalName ?? t('list.untitled')}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {t('list.metaWithKind', {
                              kind: t(`kinds.${kindFromMime(file.mimeType)}` as const),
                              size: formatFileSize(file.size),
                              date: formatDate(file.createdAt),
                            })}
                          </p>
                        </div>
                        <StatusChip fileId={file.id} />
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={t('list.fileActions')}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                openInspector(file.id);
                              }}
                            >
                              <Link2 className="me-2 h-4 w-4" />
                              {t('list.inspect')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(file.id);
                              }}
                            >
                              <Trash2 className="me-2 h-4 w-4" />
                              {t('common:actions.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Pagination */}
            {pagination && files.length > 0 && (
              <div className="mt-4 flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
                <span>
                  {t('common:pagination.showingRange', {
                    from: (pagination.page - 1) * pagination.limit + 1,
                    to: (pagination.page - 1) * pagination.limit + files.length,
                    total: pagination.total,
                  })}
                </span>
                {pagination.pages > 1 && (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || isLoading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span>
                      {t('common:pagination.pageOf', {
                        page: pagination.page,
                        total: pagination.pages,
                      })}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= pagination.pages || isLoading}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Persistent inspector — desktop only */}
          {!isMobile && (
            <aside className="sticky top-6 hidden h-fit lg:block">
              <Card className="overflow-hidden">
                <CardContent className="p-0">
                  {inspectId ? (
                    inspector
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
                      <div className="rounded-full bg-muted p-4">
                        <ImageIcon className="h-8 w-8 text-muted-foreground" />
                      </div>
                      <p className="text-sm text-muted-foreground">{t('inspector.placeholder')}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </aside>
          )}
        </div>

        {/* Inspector as a slide-over below lg */}
        {isMobile && (
          <Sheet open={!!inspectId} onOpenChange={(o) => !o && setInspectId(null)}>
            <SheetContent
              side="bottom"
              className="flex h-[90vh] flex-col gap-0 overflow-hidden rounded-t-2xl p-0"
            >
              <SheetTitle className="border-b p-4 pe-12">{t('inspector.sheetTitle')}</SheetTitle>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {inspectId && (
                  <InspectorBody
                    key={inspectId}
                    fileId={inspectId}
                    file={inspectFile}
                    detail={inspectDetail}
                    onRename={handleRename}
                    onDelete={handleDelete}
                    onClose={() => setInspectId(null)}
                    hideClose
                  />
                )}
              </div>
            </SheetContent>
          </Sheet>
        )}

        {/* Drag overlay */}
        {dragActive && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-primary/10 backdrop-blur-sm">
            <div className="rounded-2xl border-2 border-dashed border-primary bg-background px-10 py-8 text-center shadow-lg">
              <Upload className="mx-auto mb-3 h-10 w-10 text-primary" />
              <p className="text-lg font-semibold">{t('upload.dropTitle')}</p>
              <p className="text-sm text-muted-foreground">
                {t('upload.dropHint', {
                  files: MAX_FILES_PER_UPLOAD,
                  videos: MAX_VIDEOS_PER_UPLOAD,
                })}
              </p>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}

// ─── Overview strip ───────────────────────────────────────────────────────────

/**
 * The library's headline figures as one strip. Four tiles plus a full-width bar
 * cost ~250px before the first thumbnail — on a page whose whole point is the
 * grid below it. The counts are what the agency reads, so they keep the type
 * scale; storage is the only figure with a ceiling, so it is the only one that
 * gets a gauge, shrunk to a hairline under its own number instead of a band
 * across the page.
 */
function LibraryOverview({
  total,
  pageStats,
  storage,
}: {
  total: number | null;
  pageStats: { attached: number; unused: number; resolved: number };
  storage: StorageUsage | null;
}) {
  const { t } = useTranslation(['media', 'common']);
  const na = t('common:values.notAvailable');
  const resolved = pageStats.resolved > 0;
  // `limitBytes: null` is an uncapped plan — a bar with no ceiling means nothing,
  // so that case shows the figure alone.
  const capped = !!storage && storage.limitBytes !== null;
  const pct = storage ? storagePercent(storage.usedBytes, storage.limitBytes) : 0;

  return (
    <Card className="py-0 max-md:rounded-lg max-md:shadow-none">
      <CardContent className="flex flex-col gap-3 p-4 max-md:px-3 max-md:py-2.5 md:flex-row md:items-center md:gap-6">
        <div className="grid grid-cols-3 gap-2 md:flex md:items-center md:gap-6">
          <OverviewMetric
            icon={Layers}
            label={t('stats.totalFiles')}
            value={total === null ? na : String(total)}
          />
          <OverviewMetric
            icon={Link2}
            label={t('stats.attachedOnPage')}
            value={resolved ? String(pageStats.attached) : na}
          />
          <OverviewMetric
            icon={Inbox}
            label={t('stats.unusedOnPage')}
            value={resolved ? String(pageStats.unused) : na}
          />
        </div>

        <div className="min-w-0 flex-1 border-t pt-3 md:border-s md:border-t-0 md:ps-6 md:pt-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <HardDrive className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('storage.title')}</span>
            </span>
            {/* The number never truncates — it is the part they came for. */}
            <span className="shrink-0 text-sm font-semibold tabular-nums">
              {!storage
                ? na
                : capped
                  ? t('storage.usage', {
                      used: formatFileSize(storage.usedBytes),
                      limit: formatFileSize(storage.limitBytes ?? 0),
                      percent: pct,
                    })
                  : formatFileSize(storage.usedBytes)}
            </span>
          </div>
          {capped && (
            <>
              <Progress
                value={pct}
                className="mt-2 h-1.5"
                indicatorClassName={storageBarColor(pct)}
              />
              {pct >= 80 && (
                <p
                  className={cn(
                    'mt-1.5 text-[11px]',
                    pct >= 90 ? 'text-destructive' : 'text-warning-700',
                  )}
                >
                  {pct >= 100 ? t('storage.full') : t('storage.nearlyFull')}
                </p>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function OverviewMetric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Layers;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {/* Three labels plus three chips don't fit a phone's width — the labels win. */}
      <span className="rounded-md bg-primary/10 p-1.5 text-primary max-md:hidden">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block text-base font-semibold tabular-nums md:text-lg">{value}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}

// ─── Inspector ────────────────────────────────────────────────────────────────

function InspectorBody({
  fileId,
  file,
  detail,
  onRename,
  onDelete,
  onClose,
  hideClose,
}: {
  fileId: string;
  file?: ApiFile;
  detail: ApiFileDetail | null;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
  hideClose?: boolean;
}) {
  const { t } = useTranslation(['media', 'common']);
  // Callers pass `key={fileId}`, so remounting on a new file resets the draft —
  // no effect needed to keep this in sync.
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(() => file?.originalName ?? '');

  const display = file ?? detail;
  if (!display) {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="aspect-video w-full rounded-lg" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  const kind = kindFromMime(display.mimeType);
  const loadingUsage = !detail;
  const attached = detail ? detail.usage.totalReferences > 0 : false;
  const references = detail?.usage.references ?? [];

  return (
    <div className="flex flex-col">
      {/* Preview */}
      <div className="relative aspect-video w-full bg-muted">
        <FilePreview file={display} />
        {!hideClose && (
          <Button
            variant="secondary"
            size="icon"
            className="absolute end-2 top-2 h-7 w-7"
            onClick={onClose}
            aria-label={t('inspector.close')}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="space-y-5 p-4">
        {/* Name + rename */}
        {editing ? (
          <div className="flex items-center gap-2">
            <Input
              value={nameDraft}
              autoFocus
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onRename(fileId, nameDraft);
                  setEditing(false);
                }
                if (e.key === 'Escape') setEditing(false);
              }}
              className="h-8"
            />
            <Button
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => {
                onRename(fileId, nameDraft);
                setEditing(false);
              }}
              aria-label={t('inspector.saveName')}
            >
              <Check className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <h3 className="break-words text-base font-semibold leading-tight">
              {display.originalName ?? t('list.untitled')}
            </h3>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              onClick={() => {
                setNameDraft(display.originalName ?? '');
                setEditing(true);
              }}
              aria-label={t('inspector.rename')}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Metadata */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Meta label={t('inspector.meta.type')} value={t(`kinds.${kind}` as const)} />
          <Meta label={t('inspector.meta.size')} value={formatFileSize(display.size)} />
          <Meta
            label={t('inspector.meta.mime')}
            value={<span className="break-all">{display.mimeType}</span>}
          />
          <Meta
            label={t('inspector.meta.provider')}
            value={<span className="uppercase">{display.provider}</span>}
          />
          <Meta label={t('inspector.meta.uploaded')} value={formatDate(display.createdAt)} />
          <Meta
            label={t('inspector.meta.references')}
            value={detail ? String(detail.usage.totalReferences) : '…'}
          />
        </dl>

        {/* Where it's used */}
        <div>
          <h4 className="mb-2 text-sm font-semibold">{t('inspector.whereUsed')}</h4>
          {loadingUsage ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : !attached ? (
            <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {t('inspector.notAttached')}
            </div>
          ) : references.length > 0 ? (
            <div className="space-y-2">
              {references.map((ref, i) => {
                const { Icon, typeLabel, detachHint } = describeReference(ref, t);
                return (
                  <UsageRow
                    key={`${ref.entityType}-${ref.entityId}-${ref.field}-${i}`}
                    file={display}
                    icon={Icon}
                    typeLabel={typeLabel}
                    name={ref.label}
                    hint={detachHint}
                  />
                );
              })}
            </div>
          ) : (
            // `references` is optional — an older backend reports only the count.
            <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {t('inspector.usedInPlaces', { count: detail!.usage.totalReferences })}
            </div>
          )}
        </div>

        {/* Delete */}
        <div className="border-t pt-4">
          {attached ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="block">
                  <Button variant="outline" disabled className="w-full gap-2">
                    <Trash2 className="h-4 w-4" />
                    {t('common:actions.delete')}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{t('inspector.deleteDisabledHint')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button
              variant="outline"
              onClick={() => onDelete(fileId)}
              disabled={loadingUsage}
              className="w-full gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
              {t('inspector.deleteFile')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function UsageRow({
  file,
  icon: Icon,
  typeLabel,
  name,
  hint,
}: {
  file: ApiFile;
  icon: typeof Package;
  typeLabel: string;
  name: string;
  hint: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border p-2">
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border bg-muted">
        <FileArtwork file={file} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
            {typeLabel}
          </span>
        </div>
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function LibrarySkeleton({ viewMode }: { viewMode: 'grid' | 'list' }) {
  if (viewMode === 'list') {
    return (
      <Card>
        <CardContent className="space-y-3 p-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-11 w-11 rounded-md" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border">
          <Skeleton className="aspect-square" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
