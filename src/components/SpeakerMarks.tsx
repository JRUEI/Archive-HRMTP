'use client';

// 邊聽邊標說話者錯誤，聽完一次套用、寫回 Markdown。只在本機 npm run dev 出現。
// 寫回走 src/app/api/speakers/route.dev.ts，正式站（靜態匯出）沒有這支 API。
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Check, ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import type { TranscriptLine } from '@/lib/markdown';

export const SPEAKER_TOOLS = process.env.NODE_ENV === 'development';

const HOST = '福嶋晴菜';
const STAFF = '工作人員';

type MarkType = 'start' | 'end' | 'one' | 'check';
interface Mark { id: number; type: MarkType; i: number; ok?: boolean }
interface Group { kind: 'range' | 'one' | 'check' | 'warn'; ms: Mark[]; msg?: string }

let seq = 0;

const MK: Record<MarkType, string> = { start: '對調起點', end: '對調終點', one: '單句對調', check: '待查' };
const KEYS: Record<string, MarkType> = { '[': 'start', ']': 'end', s: 'one', S: 'one', '?': 'check' };
const TAG_CLASS: Record<MarkType, string> = {
  start: 'bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)]',
  end: 'bg-[var(--nb-cover-band-bg)] text-[var(--nb-cover-band-fg)]',
  one: 'bg-[var(--nb-lime)] text-[var(--nb-on-lime)]',
  check: 'bg-red-700 text-white',
};

function pairMarks(marks: Mark[]): Group[] {
  const ord: Record<MarkType, number> = { start: 0, one: 1, check: 1, end: 2 };
  const ms = [...marks].sort((a, b) => a.i - b.i || ord[a.type] - ord[b.type]);
  const out: Group[] = [];
  let open: Mark | null = null;
  for (const m of ms) {
    if (m.type === 'start') {
      if (open) out.push({ kind: 'warn', ms: [open], msg: '起點沒有配到終點' });
      open = m;
    } else if (m.type === 'end') {
      if (open) {
        out.push({ kind: 'range', ms: [open, m] });
        open = null;
      } else {
        out.push({ kind: 'warn', ms: [m], msg: '終點前面沒有起點' });
      }
    } else {
      out.push({ kind: m.type, ms: [m] });
    }
  }
  if (open) out.push({ kind: 'warn', ms: [open], msg: '還沒按終點' });
  return out.sort((a, b) => a.ms[0].i - b.ms[0].i);
}

export function useSpeakerTools(id: string, lines: TranscriptLine[], activeIndex: number) {
  const guest = useMemo(() => {
    const count = new Map<string, number>();
    for (const l of lines) {
      if (l.speaker !== HOST && l.speaker !== STAFF && !l.speaker.includes('＆')) {
        count.set(l.speaker, (count.get(l.speaker) ?? 0) + 1);
      }
    }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }, [lines]);

  const enabled = SPEAKER_TOOLS && guest !== null;
  const swap = useCallback((s: string) => (s === HOST ? guest! : s === guest ? HOST : s), [guest]);
  const cycleOrder = useMemo(() => [HOST, guest!, `${HOST}＆${guest}`, STAFF], [guest]);

  const [file, setFile] = useState(() => lines.map((l) => l.speaker));
  const [cur, setCur] = useState(file);
  const [undo, setUndo] = useState<string[][]>([]);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);

  const storeKey = `harumatope_speaker_marks_${id}`;
  const [marks, setMarks] = useState<Mark[]>(() => {
    if (!SPEAKER_TOOLS) return [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(storeKey) ?? '[]') as {
        type: MarkType;
        i: number;
        t: string;
        ok?: boolean;
      }[];
      const seen = new Set<string>();
      return saved
        .filter((m) => lines[m.i]?.time === m.t && !seen.has(`${m.type}@${m.i}`) && seen.add(`${m.type}@${m.i}`))
        .map((m) => ({ type: m.type, i: m.i, ok: m.ok, id: seq++ }));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!enabled) return;
    try {
      window.localStorage.setItem(
        storeKey,
        JSON.stringify(marks.map((m) => ({ type: m.type, i: m.i, t: lines[m.i].time, ok: m.ok }))),
      );
    } catch {
      // ignore
    }
  }, [enabled, marks, storeKey, lines]);

  const say = useCallback((text: string) => setToast((t) => ({ text, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(h);
  }, [toast]);

  const activeRef = useRef(activeIndex);
  useEffect(() => {
    activeRef.current = activeIndex;
  }, [activeIndex]);

  const marksRef = useRef(marks);
  useEffect(() => {
    marksRef.current = marks;
  }, [marks]);

  const addMark = useCallback(
    (type: MarkType, at?: number) => {
      const i = at ?? activeRef.current;
      if (i < 0) {
        say('影片還沒開始播');
        return;
      }
      const has = marksRef.current.some((m) => m.type === type && m.i === i);
      setMarks((ms) => (has ? ms.filter((m) => !(m.type === type && m.i === i)) : [...ms, { type, i, id: seq++ }]));
      say(`${lines[i].time} ${has ? '取消' : ''}${MK[type]}`);
    },
    [lines, say],
  );

  const [menu, setMenu] = useState<{ i: number; x: number; y: number } | null>(null);
  const openMenu = useCallback(
    (e: React.MouseEvent, i: number) => {
      if (!enabled) return;
      e.preventDefault();
      setMenu({ i, x: e.clientX, y: e.clientY });
    },
    [enabled],
  );
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const type = KEYS[e.key];
      if (type) {
        e.preventDefault();
        addMark(type);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, addMark]);

  const groups = useMemo(() => pairMarks(marks), [marks]);

  const edit = useCallback(
    (idx: number[], fn: (s: string) => string) => {
      const next = cur.slice();
      idx.forEach((i) => {
        next[i] = fn(next[i]);
      });
      if (next.some((s, i) => s !== cur[i])) {
        setUndo((u) => [...u, cur]);
        setCur(next);
      }
    },
    [cur],
  );

  const apply = useCallback(() => {
    const idx: number[] = [];
    const swappable = groups.filter((g) => g.kind === 'range' || g.kind === 'one');
    const picked = swappable.some((g) => g.ms.every((m) => m.ok))
      ? swappable.filter((g) => g.ms.every((m) => m.ok))
      : swappable;
    for (const g of picked) {
      if (g.kind === 'range') for (let k = g.ms[0].i; k <= g.ms[1].i; k++) idx.push(k);
      if (g.kind === 'one') idx.push(g.ms[0].i);
    }
    edit(idx, swap);
    const used = new Set(picked.flatMap((g) => g.ms.map((m) => m.id)));
    setMarks((ms) => ms.filter((m) => !used.has(m.id)));
  }, [groups, edit, swap]);

  const cycle = useCallback(
    (i: number) => {
      edit([i], (s) => cycleOrder[(cycleOrder.indexOf(s) + 1) % cycleOrder.length]);
    },
    [edit, cycleOrder],
  );

  const changed = useMemo(() => cur.map((s, i) => (s !== file[i] ? i : -1)).filter((i) => i >= 0), [cur, file]);

  const [saving, setSaving] = useState(false);
  const save = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/speakers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          changes: changed.map((i) => ({ i, time: lines[i].time, from: file[i], to: cur[i] })),
        }),
      });
      const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      if (!res.ok) {
        say(`沒寫進去：${body.error}`);
        return;
      }
      setFile(cur);
      setUndo([]);
      say(`已寫回 ${body.written} 列到 ${id}.md`);
    } catch {
      say('沒寫進去：連不到開發伺服器');
    } finally {
      setSaving(false);
    }
  }, [id, changed, lines, file, cur, say]);

  return {
    enabled,
    speakers: cur,
    file,
    marks,
    groups,
    changed,
    toast,
    saving,
    addMark,
    apply,
    cycle,
    save,
    menu,
    openMenu,
    closeMenu: () => setMenu(null),
    canUndo: undo.length > 0,
    undo: () => {
      if (undo.length) {
        setCur(undo[undo.length - 1]);
        setUndo((u) => u.slice(0, -1));
      }
    },
    nudge: (mid: number, d: number) =>
      setMarks((ms) =>
        ms.map((m) => (m.id === mid ? { ...m, ok: false, i: Math.max(0, Math.min(lines.length - 1, m.i + d)) } : m)),
      ),
    toggleOk: (ids: number[]) =>
      setMarks((ms) => {
        const all = ms.filter((m) => ids.includes(m.id)).every((m) => m.ok);
        return ms.map((m) => (ids.includes(m.id) ? { ...m, ok: !all } : m));
      }),
    remove: (ids: number[]) => setMarks((ms) => ms.filter((m) => !ids.includes(m.id))),
  };
}

export type SpeakerTools = ReturnType<typeof useSpeakerTools>;

export function MarkTags({ tools, i }: { tools: SpeakerTools; i: number }) {
  if (!tools.enabled) return null;
  const was = tools.speakers[i] !== tools.file[i] ? tools.file[i] : null;
  return (
    <>
      {was && <span className="text-[length:var(--fs-meta)] text-[var(--nb-sub)] line-through">{was}</span>}
      {tools.marks
        .filter((m) => m.i === i)
        .map((m) => (
          <span key={m.id} className={`text-[length:var(--fs-meta)] font-extrabold px-2 py-0.5 ${TAG_CLASS[m.type]}`}>
            {MK[m.type]}
          </span>
        ))}
    </>
  );
}

const btn =
  'inline-flex items-center justify-center gap-1.5 min-h-11 px-3 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap';
const kbd = 'font-mono text-[length:var(--fs-meta)] px-1.5 border border-[var(--nb-ink)] bg-[var(--nb-paper)]';
const MARK_KEYS: [MarkType, string, string][] = [
  ['start', '[', '起點'],
  ['end', ']', '終點'],
  ['one', 'S', '單句'],
  ['check', '?', '待查'],
];

export function MarkButtons({ tools }: { tools: SpeakerTools }) {
  if (!tools.enabled) return null;
  return (
    <div
      role="group"
      aria-label="人工標記（僅本機開發模式）"
      className="flex flex-wrap items-center gap-1.5 p-1.5 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper-alt)]"
    >
      <span className="max-sm:hidden px-2 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] whitespace-nowrap">
        人工標記
      </span>
      <span aria-hidden="true" className="max-sm:hidden mx-1 h-5 w-0.5 shrink-0 bg-[var(--nb-rule)]" />
      {MARK_KEYS.map(([t, k, label]) => (
        <button
          key={t}
          type="button"
          onClick={() => tools.addMark(t)}
          aria-label={`${MK[t]}（快捷鍵 ${k}）`}
          className="inline-flex min-h-11 items-center gap-1.5 px-2.5 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer whitespace-nowrap"
        >
          <span className={kbd}>{k}</span>
          <span>{label}</span>
        </button>
      ))}
      <span className="min-w-0 flex-1" />
      <span className="hidden sm:inline px-2 text-[length:var(--fs-meta)] text-[var(--nb-sub)] whitespace-nowrap">
        標正在播的那句・僅本機
      </span>
    </div>
  );
}

export function MarkMenu({ tools }: { tools: SpeakerTools }) {
  const m = tools.menu;
  if (!tools.enabled || !m) return null;
  const W = 200;
  const H = 4 * 46 + 12;
  return (
    <div
      role="menu"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: Math.min(m.x, window.innerWidth - W - 8),
        top: Math.min(m.y, window.innerHeight - H - 8),
        width: W,
      }}
      className="fixed z-[70] p-1 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] flex flex-col"
    >
      {MARK_KEYS.map(([t, k]) => {
        const on = tools.marks.some((x) => x.type === t && x.i === m.i);
        return (
          <button
            key={t}
            type="button"
            role="menuitemcheckbox"
            aria-checked={on}
            onClick={() => {
              tools.addMark(t, m.i);
              tools.closeMenu();
            }}
            className="flex items-center gap-2 min-h-11 px-2.5 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer"
          >
            <span className={kbd}>{k}</span>
            <span className="flex-1 text-left">{MK[t]}</span>
            {on && <Check size={16} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

export function SpeakerPanel({
  tools,
  lines,
  onSeek,
  onFix,
}: {
  tools: SpeakerTools;
  lines: TranscriptLine[];
  onSeek: (i: number) => void;
  onFix: (i: number) => void;
}) {
  if (!tools.enabled) return null;
  const { groups, changed } = tools;
  const ranges = groups.filter((g) => g.kind === 'range').map((g) => [g.ms[0].i, g.ms[1].i]);
  const inRange = (i: number) => ranges.some(([a, b]) => i >= a && i <= b);
  const swappable = groups.filter((g) => g.kind === 'range' || g.kind === 'one');
  const ready = swappable.length;
  const readyOk = swappable.filter((g) => g.ms.every((m) => m.ok)).length;

  const okCount = groups.filter((g) => g.ms.every((m) => m.ok)).length;
  const nud = (m: Mark) => (
    <span className="inline-flex items-center">
      <button type="button" onClick={() => tools.nudge(m.id, -1)} className={`${btn} px-2`} aria-label="往前一列">
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onSeek(m.i)}
        aria-label={`跳至 ${lines[m.i].time} 播放`}
        className={`${btn} px-2.5 -mx-0.5 tabular-nums`}
      >
        {lines[m.i].time}
      </button>
      <button type="button" onClick={() => tools.nudge(m.id, 1)} className={`${btn} px-2`} aria-label="往後一列">
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </span>
  );

  const ok = (g: Group) => {
    const on = g.ms.every((m) => m.ok);
    return (
      <button
        type="button"
        onClick={() => tools.toggleOk(g.ms.map((m) => m.id))}
        aria-pressed={on}
        aria-label={on ? '取消已核對' : '標成已核對'}
        className={`${btn} @max-[640px]:order-3 ${on ? 'bg-[var(--nb-lime)] text-[var(--nb-on-lime)]' : ''}`}
      >
        <Check size={16} aria-hidden="true" />
        <span>已核對</span>
      </button>
    );
  };

  const del = (g: Group) => (
    <button
      type="button"
      onClick={() => tools.remove(g.ms.map((m) => m.id))}
      className={`${btn} @max-[640px]:order-4 px-2.5`}
      aria-label="刪除標記"
    >
      <X size={16} aria-hidden="true" />
    </button>
  );

  const toast = tools.toast && (
    <div
      key={tools.toast.n}
      role="status"
      className="nb-dark-surface fixed left-1/2 bottom-6 -translate-x-1/2 z-[60] text-[length:var(--fs-meta)] font-bold px-4 py-2.5 border-2 border-[var(--nb-lime)] pointer-events-none"
    >
      {tools.toast.text}
    </div>
  );

  if (!tools.marks.length && !changed.length && !tools.canUndo) return toast;

  return (
    <div className="@container flex bg-[var(--nb-paper)] border-2 border-[var(--nb-ink)] p-4 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-meta)]">
        <span className="font-extrabold text-[var(--nb-ink)]">標記清單</span>
        <span className="text-[var(--nb-sub)]">
          {tools.marks.length} 筆標記・已核對 {okCount}/{groups.length}
        </span>
      </div>

      {groups.length > 0 && (
        <div className="flex flex-col divide-y divide-[var(--nb-rule)]">
          {groups.map((g) => (
            <div key={g.ms.map((m) => m.id).join('-')} className="flex flex-wrap items-center gap-2 py-2.5 text-[length:var(--fs-meta)]">
              <button
                type="button"
                onClick={() => onSeek(g.ms[0].i)}
                className={`${btn} px-2.5`}
                aria-label={`從 ${lines[g.ms[0].i].time} 開始播放`}
              >
                <Play size={14} fill="currentColor" aria-hidden="true" />
              </button>
              <span
                className={`font-extrabold min-w-20 @max-[640px]:flex-1 ${
                  g.kind === 'warn' ? 'text-[var(--nb-danger)]' : 'text-[var(--nb-ink)]'
                }`}
              >
                {g.kind === 'range' ? '段落對調' : MK[g.ms[0].type]}
              </span>
              <span className="flex flex-wrap items-center gap-2 @max-[640px]:order-5 @max-[640px]:basis-full">
                {nud(g.ms[0])}
                {g.kind === 'range' && (
                  <>
                    <span>–</span>
                    {nud(g.ms[1])}
                    <span className="text-[var(--nb-sub)]">{g.ms[1].i - g.ms[0].i + 1} 列</span>
                  </>
                )}
              </span>
              <span className="flex-1 @max-[640px]:hidden" />
              {g.kind === 'warn' && (
                <span className="font-extrabold text-[var(--nb-danger)] @max-[640px]:order-6 @max-[640px]:basis-full">
                  {g.msg}
                </span>
              )}
              {g.kind === 'one' && inRange(g.ms[0].i) && (
                <span className="font-extrabold text-[var(--nb-danger)] @max-[640px]:order-6 @max-[640px]:basis-full">
                  在對調段落裡，套用後會換回原樣
                </span>
              )}
              {g.kind === 'check' && (
                <button type="button" onClick={() => onFix(g.ms[0].i)} className={`${btn} @max-[640px]:order-3`}>
                  去改
                </button>
              )}
              {ok(g)}
              {del(g)}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-3 border-t-2 border-[var(--nb-rule)]">
        <span className="text-[length:var(--fs-meta)] text-[var(--nb-sub)] flex-1 min-w-48 @max-[640px]:basis-full">
          {tools.marks.length
            ? `${ready} 項可套用${readyOk ? `，勾了 ${readyOk} 項，只套用勾的` : ''}${
                groups.some((g) => g.kind === 'warn') ? '，紅色的要先補齊' : ''
              }。`
            : '還沒有標記。'}
          {changed.length ? (
            <>
              {' '}
              未寫回 <b className="text-[var(--nb-guest-text)]">{changed.length}</b> 列。
            </>
          ) : null}{' '}
          抽屜裡點人名可以單列切換。
        </span>
        <button
          type="button"
          onClick={tools.apply}
          disabled={!ready}
          className={`${btn} @max-[640px]:flex-1 bg-[var(--nb-lime)] text-[var(--nb-on-lime)]`}
        >
          {readyOk ? `套用已核對（${readyOk}）` : '全部套用'}
        </button>
        <button type="button" onClick={tools.undo} disabled={!tools.canUndo} className={`${btn} @max-[640px]:flex-1`}>
          復原
        </button>
        <button
          type="button"
          onClick={tools.save}
          disabled={!changed.length || tools.saving}
          className="nb-btn nb-btn-sm @max-[640px]:flex-1"
        >
          寫回 Markdown
        </button>
      </div>

      {changed.length > 0 && (
        <pre className="m-0 max-h-48 overflow-auto bg-[var(--nb-paper-alt)] border-2 border-[var(--nb-rule)] p-3 font-mono text-[length:var(--fs-meta)] leading-relaxed whitespace-pre-wrap">
          {changed.map((i) => (
            <span key={i}>
              <span className="text-[var(--nb-danger)]">
                - [{lines[i].time}] [{tools.file[i]}]
              </span>
              {'\n'}
              <span className="text-[var(--nb-accent-text)]">
                + [{lines[i].time}] [{tools.speakers[i]}]
              </span>
              {'\n'}
            </span>
          ))}
        </pre>
      )}

      {toast}
    </div>
  );
}
