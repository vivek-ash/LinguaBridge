import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  History, Search, Trash2, Star, ArrowRight, Copy, Check, Download,
  ArrowUpRight, CheckSquare, Square, X, CloudOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { getHistory, getFavorites, deleteHistoryItem, toggleFavorite, clearAllHistory } from '@/lib/api';
import { useTranslationStore } from '@/store/useTranslationStore';
import { EmptyState, SkeletonCard } from '@/components/common/EmptyState';
import { Tip } from '@/components/common/Tip';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader, Segmented, languageName } from '@/components/common/ui';
import { formatDate, copyToClipboard, cn } from '@/lib/utils';
import type { HistoryItem } from '@/types';

/** Today, Yesterday, or the date. Entries arrive newest first. */
function dayLabel(iso?: string) {
  if (!iso) return 'Earlier';
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function HistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const translationStore = useTranslationStore();

  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pairFilter, setPairFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Batch selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showClearModal, setShowClearModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    loadHistory();
  }, [tab]);

  const loadHistory = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = tab === 'favorites' ? await getFavorites() : await getHistory(1, 100);
      setItems(data.items || []);
    } catch {
      setItems([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteHistoryItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      toast.success('Translation removed from history');
    } catch {
      toast.error('Could not delete history item');
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setIsDeleting(true);
    try {
      const toDelete = Array.from(selectedIds);
      await Promise.all(toDelete.map((id) => deleteHistoryItem(id)));
      setItems((prev) => prev.filter((i) => !selectedIds.has(i.id)));
      setSelectedIds(new Set());
      toast.success(`Removed ${toDelete.length} translation(s)`);
    } catch {
      toast.error('Failed to delete some selected items');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleClearAll = async () => {
    setIsDeleting(true);
    try {
      await clearAllHistory();
      setItems([]);
      setSelectedIds(new Set());
      setShowClearModal(false);
      toast.success('Translation history cleared');
    } catch {
      toast.error('Failed to clear history');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleFavorite = async (id: number) => {
    try {
      const result = await toggleFavorite(id);
      setItems((prev) =>
        prev.map((i) => (i.id === id ? { ...i, is_favorite: result.is_favorite } : i))
      );
      toast.success(result.is_favorite ? 'Added to favorites' : 'Removed from favorites');
    } catch {
      toast.error('Could not update favorite status');
    }
  };

  const handleCopy = async (id: number, text: string) => {
    await copyToClipboard(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast.success('Copied to clipboard');
  };

  const handleOpenInTranslator = (item: HistoryItem) => {
    translationStore.setSourceLang(item.source_lang);
    translationStore.setTargetLang(item.target_lang);
    translationStore.setSourceText(item.source_text);
    translationStore.setTargetText(item.target_text);
    navigate('/translate');
    toast.info('Loaded into translation studio');
  };

  // Export handlers
  const handleExport = (format: 'json' | 'csv' | 'txt') => {
    if (items.length === 0) {
      toast.error('No history records to export');
      return;
    }

    let mimeType = 'text/plain';
    let dataStr = '';
    const dateStr = new Date().toISOString().split('T')[0];

    if (format === 'json') {
      mimeType = 'application/json';
      dataStr = JSON.stringify(items, null, 2);
    } else if (format === 'csv') {
      mimeType = 'text/csv';
      const header = 'id,source_lang,target_lang,source_text,target_text,created_at\n';
      const rows = items.map((i) =>
        `"${i.id}","${i.source_lang}","${i.target_lang}","${(i.source_text || '').replace(/"/g, '""')}","${(i.target_text || '').replace(/"/g, '""')}","${i.created_at || ''}"`
      ).join('\n');
      dataStr = header + rows;
    } else {
      dataStr = items.map((i, idx) =>
        `[${idx + 1}] (${i.source_lang} -> ${i.target_lang})\nSource: ${i.source_text}\nTranslation: ${i.target_text}\nDate: ${i.created_at}\n`
      ).join('\n---\n\n');
    }

    const blob = new Blob([dataStr], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `linguabridge_history_${dateStr}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported history as .${format.toUpperCase()}`);
  };

  // Derived statistics
  const stats = useMemo(() => {
    const total = items.length;
    const favs = items.filter((i) => i.is_favorite).length;
    let totalChars = 0;
    const pairCounts: Record<string, number> = {};

    items.forEach((i) => {
      totalChars += (i.source_text || '').length + (i.target_text || '').length;
      const key = `${languageName(i.source_lang)} to ${languageName(i.target_lang)}`;
      pairCounts[key] = (pairCounts[key] || 0) + 1;
    });

    let topPair = '';
    let maxCount = 0;
    Object.entries(pairCounts).forEach(([pair, count]) => {
      if (count > maxCount) {
        maxCount = count;
        topPair = pair;
      }
    });

    return { total, favs, totalChars, topPair };
  }, [items]);

  // Unique language pairs for filter dropdown
  const uniquePairs = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => set.add(`${i.source_lang}-${i.target_lang}`));
    return Array.from(set);
  }, [items]);

  // Filtered items
  const filtered = items.filter((i) => {
    const matchSearch =
      !searchQuery ||
      i.source_text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.target_text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.source_lang.toLowerCase().includes(searchQuery.toLowerCase()) ||
      i.target_lang.toLowerCase().includes(searchQuery.toLowerCase());

    const matchPair =
      pairFilter === 'all' || `${i.source_lang}-${i.target_lang}` === pairFilter;

    return matchSearch && matchPair;
  });

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((i) => i.id)));
    }
  };

  const toggleSelectItem = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const rowButton =
    'grid size-9 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.96]';
  const allSelected = filtered.length > 0 && selectedIds.size === filtered.length;
  const isFiltering = Boolean(searchQuery) || pairFilter !== 'all';

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader title={t('nav.history')} description="Find, reuse and export what you have translated.">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: 'All' },
            { value: 'favorites', label: 'Starred', icon: Star },
          ]}
        />
      </PageHeader>

      {/* Summary: one line, real numbers */}
      {!loading && items.length > 0 && (
        <p className="text-sm text-muted-foreground">
          <strong className="font-semibold text-foreground">{stats.total.toLocaleString()}</strong>{' '}
          {stats.total === 1 ? 'translation' : 'translations'},{' '}
          <strong className="font-semibold text-foreground">{stats.favs}</strong> starred,{' '}
          <strong className="font-semibold text-foreground">{stats.totalChars.toLocaleString()}</strong> characters.
          {stats.topPair && <> Most used: {stats.topPair}.</>}
        </p>
      )}

      {/* Toolbar */}
      {(items.length > 0 || loading) && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="app-input flex h-11 min-w-[220px] flex-1 items-center gap-2.5 !rounded-full px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your translations"
              aria-label="Search your translations"
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="grid size-7 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {uniquePairs.length > 1 && (
            <select
              value={pairFilter}
              onChange={(e) => setPairFilter(e.target.value)}
              aria-label="Filter by language pair"
              className="h-11 cursor-pointer rounded-full border border-input bg-card px-4 text-sm text-foreground"
            >
              <option value="all">All languages</option>
              {uniquePairs.map((p) => {
                const [src, tgt] = p.split('-');
                return (
                  <option key={p} value={p}>
                    {languageName(src)} to {languageName(tgt)}
                  </option>
                );
              })}
            </select>
          )}

          <div className="flex h-11 items-center gap-0.5 rounded-full bg-card px-1.5" role="group" aria-label="Export history">
            <Download className="ml-2 mr-1 size-4 text-muted-foreground" aria-hidden />
            {(['csv', 'json', 'txt'] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => handleExport(fmt)}
                className="cursor-pointer rounded-full px-2.5 py-1.5 text-xs font-semibold uppercase text-foreground transition-colors hover:bg-muted"
                title={`Export as ${fmt.toUpperCase()}`}
              >
                {fmt}
              </button>
            ))}
          </div>

          {items.length > 0 && (
            <button
              onClick={() => setShowClearModal(true)}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold text-rose transition-colors hover:bg-rose-soft"
            >
              <Trash2 className="size-4" />
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Selection */}
      {filtered.length > 0 && !loading && (
        <div className="flex min-h-9 items-center justify-between px-1 text-sm text-muted-foreground">
          <button onClick={toggleSelectAll} className="flex cursor-pointer items-center gap-2 font-medium hover:text-foreground">
            {allSelected ? <CheckSquare className="size-4.5 text-primary" /> : <Square className="size-4.5" />}
            {selectedIds.size > 0 ? `${selectedIds.size} of ${filtered.length} selected` : 'Select all'}
          </button>
          {selectedIds.size > 0 && (
            <button
              onClick={handleBulkDelete}
              disabled={isDeleting}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              <Trash2 className="size-4" />
              Delete {selectedIds.size}
            </button>
          )}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3" role="status" aria-label="Loading history">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : loadFailed ? (
        <EmptyState
          icon={CloudOff}
          title="History is not reachable"
          description="The translation engine is not answering. Start it, then try again. Your saved translations are safe."
          action={{ label: 'Try again', onClick: loadHistory }}
        />
      ) : filtered.length === 0 ? (
        isFiltering ? (
          <EmptyState
            icon={Search}
            title="No matches"
            description="Nothing in your history fits this search and language filter."
            action={{
              label: 'Clear filters',
              onClick: () => {
                setSearchQuery('');
                setPairFilter('all');
              },
            }}
          />
        ) : tab === 'favorites' ? (
          <EmptyState
            icon={Star}
            title="No starred phrases"
            description="Star a translation in your history to keep it here for quick reference."
            action={{ label: 'Show all history', onClick: () => setTab('all') }}
          />
        ) : (
          <EmptyState
            icon={History}
            title="No translations yet"
            description="Everything you translate is saved here automatically."
            action={{ label: 'Start translating', onClick: () => navigate('/translate') }}
          />
        )
      ) : (
        <ul className="space-y-2">
          <AnimatePresence>
            {filtered.map((item, i) => {
              const isSelected = selectedIds.has(item.id);
              const day = dayLabel(item.created_at);
              return (
                <motion.li
                  key={item.id}
                  layout="position"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.35, delay: Math.min(i, 8) * 0.04, ease: [0.16, 1, 0.3, 1] } }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                >
                  {day !== (filtered[i - 1] && dayLabel(filtered[i - 1].created_at)) && (
                    <h2 className="mb-2 mt-5 px-1 text-lg font-bold text-foreground">{day}</h2>
                  )}
                  <div className={cn('panel overflow-hidden ring-2 transition-shadow', isSelected ? 'ring-primary' : 'ring-transparent')}>
                  <div className="flex items-center gap-3 px-4 pt-3 sm:px-5">
                    <button
                      onClick={() => toggleSelectItem(item.id)}
                      aria-pressed={isSelected}
                      aria-label="Select translation"
                      className="-ml-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-primary"
                    >
                      {isSelected ? <CheckSquare className="size-4.5 text-primary" /> : <Square className="size-4.5" />}
                    </button>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-sm">
                      <span className="flex items-center gap-1.5 font-semibold text-foreground">
                        {languageName(item.source_lang)}
                        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
                        {languageName(item.target_lang)}
                      </span>
                      {item.created_at && <span className="text-xs text-muted-foreground">{formatDate(item.created_at)}</span>}
                    </span>
                    <span className="-mr-2 flex shrink-0 items-center">
                      <Tip label="Open in translator">
                        <button onClick={() => handleOpenInTranslator(item)} className={rowButton} aria-label="Open in translator">
                          <ArrowUpRight className="size-4.5" />
                        </button>
                      </Tip>
                      <Tip label={item.is_favorite ? 'Remove star' : 'Star'}>
                        <button
                          onClick={() => handleToggleFavorite(item.id)}
                          aria-pressed={item.is_favorite}
                          className={rowButton}
                          aria-label={item.is_favorite ? 'Remove star' : 'Star'}
                        >
                          <Star
                              key={String(item.is_favorite)}
                              className={cn('size-4.5', item.is_favorite && 'animate-in zoom-in-50 fill-primary text-primary')}
                            />
                        </button>
                      </Tip>
                      <Tip label="Copy translation">
                        <button onClick={() => handleCopy(item.id, item.target_text)} className={rowButton} aria-label="Copy translation">
                          {copiedId === item.id ? <Check className="size-4.5 animate-in zoom-in-50 text-mint" /> : <Copy className="size-4.5" />}
                        </button>
                      </Tip>
                      <Tip label="Delete">
                        <button
                          onClick={() => handleDelete(item.id)}
                          className={cn(rowButton, 'hover:bg-rose-soft hover:text-rose')}
                          aria-label="Delete"
                        >
                          <Trash2 className="size-4.5" />
                        </button>
                      </Tip>
                    </span>
                  </div>
                  <div className="mt-2 grid select-text gap-2 whitespace-pre-wrap p-2 pt-0 text-xl leading-snug md:grid-cols-2">
                    <p className="px-3 py-3 text-foreground sm:px-4">{item.source_text}</p>
                    <p className="rounded-xl bg-marigold-soft px-4 py-3 font-semibold text-foreground dark:text-marigold-strong">{item.target_text}</p>
                  </div>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ConfirmDialog
        open={showClearModal}
        title="Delete all history?"
        body={`All ${items.length} saved translations, including starred ones, will be permanently deleted. This cannot be undone.`}
        confirmLabel={isDeleting ? 'Deleting' : 'Delete everything'}
        busy={isDeleting}
        onConfirm={handleClearAll}
        onCancel={() => setShowClearModal(false)}
      />
    </div>
  );
}
