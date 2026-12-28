import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import type { ImageKeys, LogItem, LogRole } from '@/lib/log-render/message';
import { needsImageKey } from '@/lib/log-render/message';
import { characterKey, EMPTY_DOCUMENT, loadColors, type LogCharacter, type LogDocument, saveColors, withItems } from '@/lib/log-render/model';
import { carryOver, logText, parseLogText } from '@/lib/log-render/text';

export interface LogMeta { name: string; groupName?: string; active: boolean }
interface LogResponse extends LogMeta { total: number; lastId: number; items: LogItem[] }

const POLL_MS = 3000;
const PARSE_MS = 400;

/**
 * 正在查看的日志。@p endpoint 是读取消息的接口（为空时没有载入日志，可以导入文件）。
 * 进行中的日志会持续取得新消息；这里的修改都不会写回。
 */
export function useLogDocument(endpoint: string, offsetMinutes: number) {
  const [doc, setDoc] = useState<LogDocument>(EMPTY_DOCUMENT);
  const [meta, setMeta] = useState<LogMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(endpoint ? 'loading' : 'ready');
  /** 编辑框里的文字；为 null 时由消息生成。 */
  const [draft, setDraft] = useState<string | null>(null);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const [paused, setPaused] = useState(false);
  /** 每收到一批新消息加一。 */
  const [arrivals, setArrivals] = useState(0);
  const colors = useRef<Map<string, string>>();
  colors.current ??= loadColors();
  /** 服务器上已知的消息编号；在这里删掉的消息仍算已知，不会被重新加回来。 */
  const known = useRef(new Set<number>());
  const generation = useRef(0);

  const commit = useCallback((change: (doc: LogDocument, colors: Map<string, string>) => LogDocument) => {
    setDoc((old) => change(old, colors.current!));
  }, []);
  /** 改动消息或角色；编辑框随之重新生成。 */
  const update = useCallback((change: (doc: LogDocument) => LogDocument) => { setDraft(null); commit(change); }, [commit]);
  useEffect(() => { if (doc.characters.length) saveColors(colors.current!); }, [doc.characters]);

  const load = useCallback(async () => {
    if (!endpoint) return;
    const turn = ++generation.current;
    setStatus('loading');
    try {
      const { data } = await apiClient.get<LogResponse>(endpoint);
      if (turn !== generation.current) return;
      known.current = new Set(data.items.map((item) => item.id));
      setMeta({ name: data.name, groupName: data.groupName, active: data.active });
      setDraft(null);
      commit((old, palette) => withItems({ ...old, head: '' }, data.items, palette));
      setStatus('ready');
      setArrivals((count) => count + 1);
    } catch {
      if (turn === generation.current) setStatus('error');
    }
  }, [endpoint, commit]);
  useEffect(() => { void load(); return () => { generation.current += 1; }; }, [load]);

  const offset = useRef(offsetMinutes);
  offset.current = offsetMinutes;
  const poll = useCallback(async () => {
    const turn = generation.current;
    let lastId = 0;
    for (const id of known.current) if (id > lastId) lastId = id;
    let { data } = await apiClient.get<LogResponse>(`${endpoint}?after=${lastId}`);
    // 总数对不上：有消息被撤回或删除，重新取一遍，去掉已经不在的。
    const gone = data.total !== known.current.size + data.items.length;
    if (gone) data = (await apiClient.get<LogResponse>(endpoint)).data;
    if (turn !== generation.current) return;
    setMeta({ name: data.name, groupName: data.groupName, active: data.active });
    const fresh = data.items.filter((item) => !known.current.has(item.id));
    const current = gone ? new Set(data.items.map((item) => item.id)) : null;
    if (current) known.current = current;
    else for (const item of fresh) known.current.add(item.id);
    if (!fresh.length && !gone) return;
    commit((old, palette) => withItems(old, [...(current ? old.items.filter((item) => item.id < 0 || current.has(item.id)) : old.items), ...fresh], palette));
    if (current) setDraft(null);
    else setDraft((text) => (text === null ? null : `${text.trimEnd()}\n\n${logText({ head: '', items: fresh }, offset.current)}`));
    if (fresh.length) setArrivals((count) => count + 1);
  }, [endpoint, commit]);

  const live = status === 'ready' && !!endpoint && !!meta?.active;
  useEffect(() => {
    if (!live || paused) return;
    let timer = 0, stopped = false;
    const run = async () => {
      if (!document.hidden) try { await poll(); } catch { /* 连不上时下一次再试。 */ }
      if (!stopped) timer = window.setTimeout(run, POLL_MS);
    };
    timer = window.setTimeout(run, POLL_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [live, paused, poll]);

  // ─── 文字编辑与导入 ────────────────────────────────────────
  const parsing = useRef(0);
  const applyText = useCallback((text: string, keep: boolean) => {
    const parsed = text.trim() ? parseLogText(text, offset.current) : { head: '', items: [] };
    if (!parsed) return false;
    commit((old, palette) => withItems(keep ? old : { ...old, characters: [], links: {} },
      keep ? carryOver(old.items, parsed.items) : parsed.items, palette, parsed.head));
    return true;
  }, [commit]);
  /** 编辑框的内容改变：稍后重新解析，角色与预览随之更新。 */
  const editText = useCallback((text: string) => {
    setDraft(text);
    window.clearTimeout(parsing.current);
    parsing.current = window.setTimeout(() => {
      // 等待期间可能又收到新消息，以最新的文字为准。
      const current = latestDraft.current ?? text;
      if (!applyText(current, true)) commit((old) => ({ ...EMPTY_DOCUMENT, characters: old.characters, head: current }));
    }, PARSE_MS);
  }, [applyText, commit]);
  useEffect(() => () => window.clearTimeout(parsing.current), []);
  /** 立即解析还没处理的修改，并把编辑框整理成标准格式。 */
  const normalize = useCallback(() => {
    window.clearTimeout(parsing.current);
    setDraft((text) => (text === null || applyText(text, true) ? null : text));
  }, [applyText]);
  const importText = useCallback((text: string, name: string) => {
    window.clearTimeout(parsing.current);
    if (!applyText(text, false)) return false;
    generation.current += 1;
    setDraft(null);
    setStatus('ready');
    setMeta({ name, active: false });
    return true;
  }, [applyText]);

  const text = useMemo(() => draft ?? logText(doc, offsetMinutes), [draft, doc, offsetMinutes]);

  const setColor = useCallback((change: (who: LogCharacter) => string) => commit((old, palette) => ({
    ...old, characters: old.characters.map((who) => {
      const color = change(who);
      if (color === who.color) return who;
      palette.set(who.name, color);
      return { ...who, color };
    }),
  })), [commit]);
  const setRole = useCallback((key: string, role: LogCharacter['role']) => commit((old) => ({
    ...old, characters: old.characters.map((who) => (characterKey(who) === key ? { ...who, role } : who)),
  })), [commit]);

  /** 隐藏之前的类型，重新显示时还原。 */
  const roleBefore = useRef(new Map<string, LogRole>());
  const toggleHidden = useCallback((who: LogCharacter) => {
    const key = characterKey(who);
    if (who.role === 'hidden') return setRole(key, roleBefore.current.get(key) ?? 'player');
    roleBefore.current.set(key, who.role);
    setRole(key, 'hidden');
  }, [setRole]);

  return { doc, meta, status, live, paused, setPaused, arrivals, text, load, update, editText, normalize, importText, setColor, setRole, toggleHidden };
}

export type LogDocumentState = ReturnType<typeof useLogDocument>;

/** 日志里有新版 QQ 图床的图片时，取得显示它们所需的密钥。 */
export function useImageKeys(items: LogItem[]): ImageKeys | null {
  const [keys, setKeys] = useState<ImageKeys | null>(null);
  const needed = useMemo(() => items.some((item) => item.message.includes('.qq.com.cn') || (item.message.includes('gchat.qpic.cn') && needsImageKey(item.message))), [items]);
  useEffect(() => {
    if (!needed) return;
    let stopped = false;
    apiClient.get<ImageKeys>('/logs/image-keys').then(({ data }) => { if (!stopped) setKeys(data); }).catch(() => undefined);
    return () => { stopped = true; };
  }, [needed]);
  return keys;
}
