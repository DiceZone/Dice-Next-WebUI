import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, MessagesSquare, RefreshCw, Send, Paperclip, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useTourActive } from '@/components/onboarding/tour-data';
import apiClient, { ApiError } from '@/lib/api-client';
import { useCoreTime } from '@/lib/core-time';

type Ticket = {
  id: string;
  title: string;
  status: string;
  updated: number;
  sync?: string;
  unread?: boolean;
  linked?: string;
  source?: string;
  name?: string;
  uid?: string;
  group?: string;
  platform?: string;
  version?: string;
  issue?: string;
  messages?: Array<{ role: string; text: string; time: number }>;
};
type ListResult = { items: Ticket[]; more: boolean; enabled: boolean; environment?: Record<string, string> };
type FileData = { name: string; type: string; data: string };
const blank = { category: 'bug', module: 'web', title: '', text: '', contact: '', environment: true };
const sel = 'rounded-md border border-input bg-background p-2 text-sm';
const request = async <T,>(data: object) =>
  (await apiClient.post<T>('/feedback', data, { timeoutMs: 30000 })).data;
export function redactReport(value: string) {
  return value
    .replace(/\b(?:authorization|cookie|set-cookie)\s*:[^\n]*/gi, '[redacted]')
    .replace(
      /\b(?:api[_-]?key|password|token|secret)["']?\s*[:=]\s*("[^"]*"|'[^']*'|[^\s&]+)/gi,
      '[redacted]',
    )
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]')
    .replace(/\b\d{5,16}\b/g, '[ID]');
}
async function screenshot(f: File): Promise<FileData> {
  if (!['image/png', 'image/jpeg'].includes(f.type) || f.size > 3 * 1024 * 1024) throw Error('size');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error('size'));
    reader.onload = () =>
      resolve({
        name: 'screenshot.' + (f.type === 'image/png' ? 'png' : 'jpg'),
        type: f.type,
        data: String(reader.result).split(',')[1],
      });
    reader.readAsDataURL(f);
  });
}
export function FeedbackPage() {
  const { t } = useTranslation();
  const coreTime = useCoreTime();
  const label = (key: string) => t('feedbackCenter.' + key);
  const tour = useTourActive();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [note, setNote] = useState('');
  const [items, setItems] = useState<Ticket[]>([]),
    [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState<Ticket>(),
    [source, setSource] = useState<Ticket>();
  const [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [reply, setReply] = useState('');
  const [view, setView] = useState('inbox'),
    [modal, setModal] = useState('');
  const [draft, setDraft] = useState(blank),
    [files, setFiles] = useState<FileData[]>([]);
  const [environment, setEnvironment] = useState('');
  const [full, setFull] = useState(false);
  const refresh = async () => {
    const next: Ticket[] = [];
    for (let page = 0; ; page++) {
      const r = await request<ListResult>({ action: 'list', page });
      if (!Array.isArray(r?.items)) throw Error('unavailable');
      next.push(...r.items);
      setEnabled(r.enabled);
      setEnvironment(
        Object.values(r.environment ?? {})
          .filter(Boolean)
          .join(' · '),
      );
      if (!r.more) break;
    }
    setItems(next);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote('');
    setError('');
    try {
      await fn();
    } catch (err) {
      const k = err instanceof ApiError ? err.responseMessage : err instanceof Error ? err.message : '';
      setError(
        [
          'size',
          'invalid',
          'unavailable',
          'disabled',
          'missing',
          'rate',
          'limit',
          'pending',
          'duplicate',
          'closed',
        ].includes(k)
          ? k
          : 'unavailable',
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (tour) return;
    void run(async () => {
      const auth = await apiClient.get<{ role: string }>('/auth/status');
      if (auth.data.role !== 'full') {
        setError('readOnly');
        return;
      }
      setFull(true);
      await refresh();
    });
  }, [tour]);
  function go(tab: string) {
    setActive(undefined);
    setSource(undefined);
    setView(tab);
    setFilter('all');
    setSearch('');
    setError('');
    setNote('');
    setReply('');
    setDraft(blank);
    setFiles([]);
  }
  async function detail(id: string) {
    const ticket = await request<Ticket>({ action: 'detail', id });
    setActive(ticket);
    setItems((rows) => rows.map((r) => (r.id === id ? ticket : r)));
  }
  function compose(from?: Ticket) {
    go('new');
    if (from) {
      setSource(from);
      setDraft({
        ...blank,
        module: 'core',
        title: redactReport(from.title),
        text: redactReport(from.messages?.[0]?.text ?? ''),
      });
    }
  }
  async function update(action: string, status?: string) {
    if (!active) return;
    const result = await request<Ticket>({
      action,
      status,
      id: active.id,
      ...(action === 'reply' ? { text: reply.trim() } : {}),
    });
    setModal('');
    setReply('');
    if (action === 'delete' || action === 'retry') setActive(undefined);
    else setActive(result);
    setNote(result.sync === 'queued' ? 'queued' : 'done');
    await refresh();
  }
  async function review() {
    const encoder = new TextEncoder();
    if (
      !draft.text.trim() ||
      !draft.title.trim() ||
      encoder.encode(draft.text).length > 6000 ||
      encoder.encode(draft.title).length > 240 ||
      encoder.encode(draft.contact).length > 240
    )
      throw Error('invalid');

    setModal('send');
  }
  async function send() {
    await request<Ticket>({
      ...draft,
      attachments: files,
      action: source ? 'forward' : 'submit',
      id: source?.id,
    });
    setModal('');
    go('mine');
    setNote('queued');
    await refresh();
  }
  const local = active?.id.startsWith('M');
  const open = active && !['closed', 'ignored'].includes(active.status);
  const state = (d: Ticket) => label(d.sync === 'queued' || d.sync === 'failed' ? d.sync : d.status);
  const filtered = items.filter(
    (d) =>
      d.id.startsWith(view === 'inbox' ? 'M' : 'D') &&
      (filter === 'all' || d.status === filter) &&
      [d.title, d.id, d.name, d.uid].join(' ').toLowerCase().includes(search.toLowerCase()),
  );
  const unread = items.filter((d) => d.unread && d.id.startsWith('M')).length;
  const teamUnread = items.filter((d) => d.unread && d.id.startsWith('D')).length;
  const disabled = busy || !full || tour;
  return (
    <div className="space-y-4" data-setting-anchor="page-feedback">
      <PageHeader
        icon={MessagesSquare}
        title={t('feedbackCenter.title')}
        description={t('feedbackCenter.help')}
        help={t('feedbackCenter.privacy')}
        actions={
          <Button
            disabled={disabled}
            variant="outline"
            onClick={() => run(() => (active ? detail(active.id) : refresh()))}
          >
            <RefreshCw />
            {label('refresh')}
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          data-tour="feedback-inbox"
          variant={view === 'inbox' ? 'secondary' : 'ghost'}
          disabled={busy}
          onClick={() => go('inbox')}
        >
          {label('inbox')}
          {unread > 0 ? ' · ' + unread : ''}
        </Button>
        <Button variant={view === 'mine' ? 'secondary' : 'ghost'} disabled={busy} onClick={() => go('mine')}>
          {label('mine')}
          {teamUnread > 0 ? ' · ' + teamUnread : ''}
        </Button>
        <Button data-tour="feedback-new" disabled={disabled || !enabled} onClick={() => compose()}>
          <Send />
          {label('new')}
        </Button>
      </div>
      {error && !modal && (
        <p role="alert" className="text-sm text-destructive">
          {label(error)}
        </p>
      )}
      {note && (
        <p role="status" className="text-sm text-primary">
          {label(note)}
        </p>
      )}
      {(active || view === 'new') && (
        <Button variant="ghost" disabled={busy} onClick={() => go(view === 'mine' ? 'mine' : 'inbox')}>
          <ArrowLeft />
          {label('back')}
        </Button>
      )}
      {view === 'new' ? (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{label(source ? 'forward' : 'new')}</h2>
          {source && <p className="text-sm text-muted-foreground">{label('forwardHint')}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {(['category', 'module'] as const).map((k) => (
              <label key={k} className="grid gap-2 text-sm">
                {label(k === 'category' ? 'type' : 'module')}
                <select
                  className={sel}
                  value={draft[k]}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                >
                  {(k === 'category'
                    ? ['bug', 'idea', 'other']
                    : ['core', 'web', 'app', 'adapter', 'other']
                  ).map((v) => (
                    <option key={v} value={v}>
                      {v === 'web' ? 'WebUI' : v === 'app' ? 'APP' : label(v)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <label className="grid gap-2 text-sm">
            {label('subject')}
            <Input
              value={draft.title}
              maxLength={80}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <label className="grid gap-2 text-sm">
            {label('details')}
            <Textarea
              rows={6}
              placeholder={label('hint')}
              maxLength={2000}
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            />
          </label>
          <label className="grid gap-2 text-sm">
            {label('contact')}
            <Input
              value={draft.contact}
              maxLength={80}
              onChange={(e) => setDraft({ ...draft, contact: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.environment}
              onCheckedChange={(v) => setDraft({ ...draft, environment: v === true })}
            />
            {label('env')}
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <Paperclip className="size-4" />
            {label('image')}
            <input
              type="file"
              className="max-w-full"
              accept="image/png,image/jpeg"
              multiple
              onChange={(e) => {
                const selected = Array.from(e.target.files ?? []);
                e.target.value = '';
                void run(async () => {
                  if (
                    selected.length + files.length > 5 ||
                    selected.reduce((a, f) => a + f.size, 0) +
                      files.reduce((a, f) => a + f.data.length * 0.75, 0) >
                      3145728
                  )
                    throw Error('size');
                  setFiles([...files, ...(await Promise.all(selected.map(screenshot)))]);
                });
              }}
            />
          </label>
          {files.map((f, i) => (
            <Button
              variant="outline"
              key={f.data.slice(-32) + i}
              onClick={() => setFiles(files.filter((x) => x !== f))}
            >
              {label('remove')} {f.name}
            </Button>
          ))}
          <p className="text-sm text-muted-foreground">{label('privacy')}</p>
          <Button
            disabled={disabled || !draft.title.trim() || !draft.text.trim()}
            onClick={() => run(review)}
          >
            {label('preview')}
          </Button>
        </Card>
      ) : active ? (
        <Card className="space-y-4 p-5">
          <div className="text-sm text-muted-foreground">
            #{active.id} · {state(active)} {active.linked && ' · #' + active.linked}
          </div>
          <h2 className="break-words font-semibold">{active.title}</h2>
          {local && (
            <p className="break-words text-sm">
              {active.name} ({active.uid}) · {active.platform} {active.group}
            </p>
          )}
          {active.version && (
            <p>
              {label('version')} {active.version}
            </p>
          )}
          {active.issue && /^https:\/\/github\.com\/DiceZone\/[\w.-]+\/issues\/\d+$/.test(active.issue) && (
            <a
              href={active.issue}
              target="_blank"
              rel="noreferrer"
              className="break-all text-sm text-primary underline"
            >
              {active.issue}
            </a>
          )}
          {active.messages?.map((m, i) => (
            <div className="rounded-lg bg-muted/50 p-3" key={m.time + '-' + i}>
              <div className="text-xs text-muted-foreground">
                {label(m.role)} · {coreTime(m.time)}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p>
            </div>
          ))}
          {open && (
            <Textarea
              placeholder={label('reply')}
              value={reply}
              maxLength={2000}
              onChange={(e) => setReply(e.target.value)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            {open && (
              <Button disabled={disabled || !reply.trim()} onClick={() => run(() => update('reply'))}>
                {label('send')}
              </Button>
            )}
            {active.sync === 'failed' && (
              <Button disabled={disabled} onClick={() => run(() => update('retry'))}>
                {label('retry')}
              </Button>
            )}
            {local && enabled && !active.linked && (
              <Button variant="outline" disabled={disabled} onClick={() => compose(active)}>
                {label('forward')}
              </Button>
            )}
            {local && active.status === 'open' && (
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => run(() => update('status', 'processing'))}
              >
                {label('start')}
              </Button>
            )}
            {open && (
              <Button variant="outline" disabled={disabled} onClick={() => run(() => update('close'))}>
                {label('close')}
              </Button>
            )}
            {local && (
              <Button
                variant="outline"
                disabled={disabled}
                onClick={() => run(() => update('status', open ? 'ignored' : 'open'))}
              >
                {label(open ? 'ignore' : 'reopen')}
              </Button>
            )}
            <Button variant="ghost" disabled={disabled} onClick={() => setModal('delete')}>
              <Trash2 />
              {label('delete')}
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {full && view === 'inbox' && (
            <Card className="flex items-center justify-between gap-5 p-4">
              <div>
                <h2 className="text-sm font-medium">{label('allow')}</h2>
                <p className="text-xs text-muted-foreground">{label('allowHint')}</p>
              </div>
              <Checkbox
                aria-label={label('allow')}
                disabled={disabled}
                checked={enabled}
                onCheckedChange={(v) =>
                  run(async () => {
                    await request({ action: 'settings', enabled: v === true });
                    setEnabled(v === true);
                  })
                }
              />
            </Card>
          )}
          <Card className="divide-y">
            <div className="flex flex-wrap items-center gap-2 p-4">
              <Input
                placeholder={label('search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-w-36 flex-1"
              />
              <select
                className={sel}
                aria-label={label('filter')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {['all', 'open', 'processing', 'closed', 'ignored'].map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </div>
            {!busy && !error && !filtered.length && (
              <p className="p-10 text-center text-muted-foreground">{label('empty')}</p>
            )}
            {filtered.map((d) => (
              <button
                type="button"
                key={d.id}
                disabled={disabled}
                onClick={() => run(() => detail(d.id))}
                className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {d.unread && <span className="mr-2 inline-block size-2 rounded-full bg-primary" />}
                    {d.title}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    #{d.id} · {d.name || d.source || 'Dice!Next'} · {coreTime(d.updated)}
                  </p>
                </div>
                <span className="text-xs text-primary">{state(d)}</span>
              </button>
            ))}
          </Card>
        </>
      )}
      <Dialog
        open={!!modal}
        onOpenChange={(o) => {
          if (!o && !busy) setModal('');
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{label(modal === 'delete' ? 'delete' : 'preview')}</DialogTitle>
            <DialogDescription>{label(modal === 'delete' ? 'deleteHint' : 'privacy')}</DialogDescription>
          </DialogHeader>
          {modal === 'send' && (
            <>
              <strong className="break-words">{draft.title}</strong>
              <p className="whitespace-pre-wrap break-words">{draft.text}</p>
              <p>{draft.contact}</p>
              {draft.environment && <p>{environment}</p>}
              {files.map((f, i) => (
                <img key={f.name + i} alt={f.name} src={'data:' + f.type + ';base64,' + f.data} />
              ))}
            </>
          )}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {label(error)}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setModal('')}>
              {label('cancel')}
            </Button>
            <Button
              disabled={disabled}
              onClick={() => run(modal === 'delete' ? () => update('delete') : send)}
            >
              {label('confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
