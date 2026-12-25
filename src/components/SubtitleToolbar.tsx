'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import {
  Bold,
  Captions,
  CaseSensitive,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  MoveVertical,
  Palette,
  Pin,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Tag,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import {
  SUBTITLE_DEFAULT_STYLE,
  SUBTITLE_NAME_MAX,
  SUBTITLE_RANGE,
  type SubtitleState,
  type SubtitleStyle,
} from '@/lib/subtitle';

const SKIP_SECONDS = 5;

type Tool = 'style' | 'offset' | 'slots';
type Change = (patch: Partial<SubtitleState>) => void;

const TOOLS: { id: Tool; name: string; Icon: LucideIcon }[] = [
  { id: 'style', name: '樣式', Icon: SlidersHorizontal },
  { id: 'offset', name: '延遲', Icon: Timer },
  { id: 'slots', name: '快捷', Icon: Star },
];

export const BAR_BTN =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-2.5 border border-transparent text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer aria-expanded:bg-[var(--nb-lime)] aria-expanded:text-[var(--nb-on-lime)] aria-pressed:bg-[var(--nb-lime)] aria-pressed:text-[var(--nb-on-lime)] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap';

export const LABEL = 'hidden @min-[620px]:inline';

const SWITCH_BTN =
  'inline-flex min-h-11 shrink-0 items-center gap-2 px-2 text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer whitespace-nowrap';

export function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className="nb-switch" data-on={on ? 'true' : 'false'}>
      <span className="nb-switch-thumb" />
    </span>
  );
}

const MINI_BTN =
  'inline-flex min-h-11 items-center justify-center px-3 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)] cursor-pointer aria-pressed:bg-[var(--nb-lime)] aria-pressed:text-[var(--nb-on-lime)] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap';

const NOTE = 'm-0 -mt-1 text-[length:var(--fs-meta)] leading-relaxed text-[var(--nb-sub)]';

const describeOffset = (ms: number) => `${ms > 0 ? '提前' : '延後'} ${(Math.abs(ms) / 1000).toFixed(2)} 秒`;
const formatOffset = (ms: number) => (ms === 0 ? '0 秒' : describeOffset(ms));

/**
 * 影片下方的筆記本工具列：字幕開關、字幕群開關、倒退／快轉、三個字幕設定鈕、畫面定位與完整字幕、全螢幕。
 */
export default function SubtitleToolbar({
  state,
  stageRef,
  isFullscreen,
  onChange,
  groupOn,
  onGroupChange,
  onSkip,
  children,
}: {
  state: SubtitleState;
  stageRef: RefObject<HTMLElement | null>;
  isFullscreen: boolean;
  onChange: Change;
  groupOn: boolean;
  onGroupChange: (on: boolean) => void;
  onSkip: (delta: number) => void;
  children?: ReactNode;
}) {
  const { on, cur, offset, byVoice, nameTag } = state;
  const uid = useId();
  const [open, setOpen] = useState<Tool | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Partial<Record<Tool, HTMLButtonElement | null>>>({});
  const active = on ? open : null;

  useEffect(() => {
    if (!active) return;
    const close = () => setOpen(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (rootRef.current?.contains(document.activeElement)) buttonRefs.current[active]?.focus();
      close();
    };
    const onBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [active]);

  useEffect(() => {
    if (active) panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else stageRef.current?.requestFullscreen().catch(() => {});
  };

  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled;
  const setStyle = (patch: Partial<SubtitleStyle>) => onChange({ cur: { ...cur, ...patch } });

  let panel: ReactNode = null;
  if (active === 'style') {
    panel = (
      <>
        <Slider
          label="位置"
          Icon={MoveVertical}
          value={cur.sb}
          range={SUBTITLE_RANGE.sb}
          format={(v) => `${v}%`}
          onChange={(sb) => setStyle({ sb })}
        />
        <Slider
          label="字號"
          Icon={CaseSensitive}
          value={cur.sf}
          range={SUBTITLE_RANGE.sf}
          format={(v) => v.toFixed(1)}
          onChange={(sf) => setStyle({ sf })}
        />
        <Slider
          label="粗細"
          Icon={Bold}
          value={cur.sw}
          range={SUBTITLE_RANGE.sw}
          format={String}
          onChange={(sw) => setStyle({ sw })}
        />
        <button
          type="button"
          role="switch"
          aria-checked={byVoice}
          onClick={() => onChange({ byVoice: !byVoice })}
          className="flex min-h-11 items-center justify-between gap-3 text-[length:var(--fs-meta)] cursor-pointer"
        >
          <span className="flex items-center gap-2 font-extrabold text-[var(--nb-ink)]">
            <Palette size={16} aria-hidden="true" className="shrink-0" />
            <span>依說話者上色</span>
          </span>
          <SwitchTrack on={byVoice} />
        </button>
        <p className={NOTE}>主持人紫字、來賓琥珀字，其他白字</p>

        <button
          type="button"
          role="switch"
          aria-checked={nameTag}
          onClick={() => onChange({ nameTag: !nameTag })}
          className="flex min-h-11 items-center justify-between gap-3 text-[length:var(--fs-meta)] cursor-pointer"
        >
          <span className="flex items-center gap-2 font-extrabold text-[var(--nb-ink)]">
            <Tag size={16} aria-hidden="true" className="shrink-0" />
            <span>常駐人名標</span>
          </span>
          <SwitchTrack on={nameTag} />
        </button>
        <p className={NOTE}>主持人在左、來賓在右，字幕跟著靠邊</p>

        <SaveSlot state={state} onChange={onChange} />
      </>
    );
  } else if (active === 'offset') {
    panel = (
      <>
        <Slider
          label="延遲"
          Icon={Timer}
          value={offset}
          range={SUBTITLE_RANGE.offset}
          format={formatOffset}
          wide
          onChange={(v) => onChange({ offset: v })}
        />
        <p className="m-0 grid gap-1 text-[length:var(--fs-meta)] text-[var(--nb-sub)]">
          <span>字幕比聲音慢 → 往右拉（提前）</span>
          <span>字幕比聲音快 → 往左拉（延後）</span>
        </p>
      </>
    );
  } else if (active === 'slots') {
    panel = <SlotsPanel state={state} onChange={onChange} />;
  }

  return (
    <div ref={rootRef} className="@container relative z-[41]">
      <div className="border-2 border-[var(--nb-ink)] bg-[var(--nb-paper-alt)]">
        <div role="group" aria-label="播放與字幕控制" className="flex flex-wrap items-center gap-1 p-1.5">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label="影片字幕"
            onClick={() => {
              setOpen(null);
              onChange({ on: !on });
            }}
            className={SWITCH_BTN}
          >
            <Captions size={18} aria-hidden="true" />
            <span className={LABEL}>字幕</span>
            <SwitchTrack on={on} />
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={groupOn}
            aria-label="即時字幕群"
            onClick={() => onGroupChange(!groupOn)}
            className={SWITCH_BTN}
          >
            <List size={18} aria-hidden="true" />
            <span className={LABEL}>字幕群</span>
            <SwitchTrack on={groupOn} />
          </button>

          <span aria-hidden="true" className="hidden @min-[620px]:block h-5 w-0.5 bg-[var(--nb-rule)] mx-0.5" />

          <button
            type="button"
            onClick={() => onSkip(-SKIP_SECONDS)}
            aria-label={`倒退 ${SKIP_SECONDS} 秒`}
            className={BAR_BTN}
          >
            <ChevronLeft size={18} aria-hidden="true" className="shrink-0" />
            <span className={LABEL}>{SKIP_SECONDS}秒</span>
          </button>
          <button
            type="button"
            onClick={() => onSkip(SKIP_SECONDS)}
            aria-label={`快轉 ${SKIP_SECONDS} 秒`}
            className={BAR_BTN}
          >
            <span className={LABEL}>{SKIP_SECONDS}秒</span>
            <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
          </button>

          <span aria-hidden="true" className="hidden @min-[620px]:block h-5 w-0.5 bg-[var(--nb-rule)] mx-0.5" />

          {TOOLS.map(({ id, name, Icon }) => (
            <button
              key={id}
              ref={(el) => {
                buttonRefs.current[id] = el;
              }}
              type="button"
              disabled={!on}
              aria-label={name}
              aria-expanded={active === id}
              aria-controls={`${uid}-${id}`}
              onClick={() => setOpen(active === id ? null : id)}
              className={BAR_BTN}
            >
              <Icon size={18} aria-hidden="true" className="shrink-0" />
              <span className={LABEL}>{name}</span>
            </button>
          ))}

          {children}

          {canFullscreen && (
            <button
              type="button"
              aria-label={isFullscreen ? '離開全螢幕' : '全螢幕'}
              onClick={toggleFullscreen}
              className={`${BAR_BTN} @max-[619px]:pointer-coarse:hidden`}
            >
              {isFullscreen ? (
                <Minimize size={18} aria-hidden="true" className="shrink-0" />
              ) : (
                <Maximize size={18} aria-hidden="true" className="shrink-0" />
              )}
              <span className={LABEL}>全螢幕</span>
            </button>
          )}
        </div>
      </div>

      {active && (
        <div
          ref={panelRef}
          id={`${uid}-${active}`}
          role="group"
          aria-label={`${TOOLS.find((t) => t.id === active)?.name}設定`}
          className="absolute left-0 top-[calc(100%+8px)] z-[45] scroll-mb-4 grid w-[min(100%,28rem)] gap-3 border-2 border-[var(--nb-ink)] bg-[var(--nb-paper)] p-4 text-[var(--nb-ink)]"
        >
          {panel}
        </div>
      )}
    </div>
  );
}

function Slider({
  label,
  Icon,
  value,
  range: [min, max, step],
  format,
  onChange,
  wide,
}: {
  label: string;
  Icon: LucideIcon;
  wide?: boolean;
  value: number;
  range: readonly [number, number, number];
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <label
      className={`grid items-center gap-3 min-h-11 text-[length:var(--fs-meta)] ${
        wide ? 'grid-cols-[4.2rem_minmax(0,1fr)_5.6rem]' : 'grid-cols-[4.2rem_minmax(0,1fr)_2.8rem]'
      }`}
    >
      <span className="flex items-center gap-1.5 font-extrabold text-[var(--nb-ink)]">
        <Icon size={16} aria-hidden="true" className="shrink-0" />
        <span>{label}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-flat h-8 w-full cursor-pointer"
        style={{ '--p': (value - min) / (max - min) } as CSSProperties}
      />
      <output className="whitespace-nowrap text-right font-extrabold tabular-nums">{format(value)}</output>
    </label>
  );
}

const FLASH_TEXT = { reset: '已還原', def: '已設預設', slot: '已存快捷' };

function SaveSlot({ state: { cur, slots, names, def }, onChange }: { state: SubtitleState; onChange: Change }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [flash, setFlash] = useState<keyof typeof FLASH_TEXT | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const ping = (k: keyof typeof FLASH_TEXT) => {
    clearTimeout(flashTimer.current);
    setFlash(k);
    flashTimer.current = setTimeout(() => setFlash(null), 1400);
  };

  const face = (k: keyof typeof FLASH_TEXT, Icon: LucideIcon, text: string) =>
    flash === k ? (
      <>
        <Check size={16} strokeWidth={3} aria-hidden="true" />
        <span>{FLASH_TEXT[k]}</span>
      </>
    ) : (
      <>
        <Icon size={16} aria-hidden="true" />
        <span>{text}</span>
      </>
    );

  const btn = (k: keyof typeof FLASH_TEXT) =>
    `${MINI_BTN} flex-1 gap-1.5 ${
      flash === k ? 'animate-[btn-pop_0.35s_ease-out] bg-[var(--nb-lime)] text-[var(--nb-on-lime)]' : ''
    }`;

  const free = slots.indexOf(null);
  const done = () => {
    const n = name.trim().slice(0, SUBTITLE_NAME_MAX);
    if (free < 0) return;
    onChange({
      slots: slots.map((s, j) => (j === free ? { ...cur } : s)),
      names: names.map((x, j) => (j === free ? n : x)),
    });
    setNaming(false);
    setName('');
    ping('slot');
  };

  const target = def ?? (free < 0 ? null : free);
  const saveDefault = () => {
    if (target === null) return;
    onChange({ slots: slots.map((s, j) => (j === target ? { ...cur } : s)), def: target });
    ping('def');
  };

  if (!naming) {
    return (
      <div className="flex flex-wrap gap-2 border-t-2 border-[var(--nb-rule)] pt-3">
        <button
          type="button"
          aria-label={def === null ? '還原預設字幕樣式' : `還原成預設快捷：${names[def] || `快捷 ${def + 1}`}`}
          onClick={() => {
            onChange({ cur: (def !== null && slots[def]) || SUBTITLE_DEFAULT_STYLE });
            ping('reset');
          }}
          className={btn('reset')}
        >
          {face('reset', RotateCcw, '還原')}
        </button>
        <button
          type="button"
          disabled={target === null}
          aria-label="把目前樣式存成預設快捷"
          onClick={saveDefault}
          className={btn('def')}
        >
          {face('def', Pin, '存成預設')}
        </button>
        <button
          type="button"
          disabled={free < 0}
          aria-label="把目前樣式存成一組快捷"
          onClick={() => setNaming(true)}
          className={btn('slot')}
        >
          {face('slot', Star, '存成快捷')}
        </button>
        {free < 0 && (
          <p className="m-0 w-full text-[length:var(--fs-meta)] leading-relaxed text-[var(--nb-sub)]">
            三格都滿了，到「快捷」清除一格才能再存。
          </p>
        )}
        <span role="status" className="sr-only">
          {flash && FLASH_TEXT[flash]}
        </span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
      className="grid gap-2 border-t-2 border-[var(--nb-rule)] pt-3"
    >
      <label className="text-[length:var(--fs-meta)] font-extrabold text-[var(--nb-ink)]" htmlFor="slot-name">
        替這組快捷取個名字
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="slot-name"
          autoFocus
          value={name}
          maxLength={SUBTITLE_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setNaming(false))}
          placeholder={`快捷 ${free + 1}`}
          className="nb-input min-w-0 flex-1"
        />
        <button type="submit" className={`${MINI_BTN} bg-[var(--nb-lime)] text-[var(--nb-on-lime)]`}>
          存好
        </button>
        <button type="button" onClick={() => setNaming(false)} className={MINI_BTN}>
          取消
        </button>
      </div>
    </form>
  );
}

function SlotsPanel({ state: { cur, slots, names, def }, onChange }: { state: SubtitleState; onChange: Change }) {
  const [editing, setEditing] = useState<number | null>(null);
  const put = (i: number, value: SubtitleStyle | null) =>
    onChange({
      slots: slots.map((slot, j) => (j === i ? value : slot)),
      ...(value === null && def === i && { def: null }),
    });
  const rename = (i: number, name: string) => {
    setEditing(null);
    onChange({
      names: names.map((n, j) => (j === i ? name.trim().slice(0, SUBTITLE_NAME_MAX) : n)),
    });
  };

  return (
    <div className="grid gap-2.5">
      {slots.map((slot, i) => (
        <div
          key={i}
          className="flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--nb-rule)] bg-[var(--nb-paper-alt)] p-3"
        >
          <div className="grid min-w-0 gap-0.5">
            <div className="flex items-center gap-1.5 text-[length:var(--fs-meta)]">
              {editing === i ? (
                <input
                  autoFocus
                  defaultValue={names[i]}
                  maxLength={SUBTITLE_NAME_MAX}
                  placeholder={`快捷 ${i + 1}`}
                  aria-label={`快捷 ${i + 1} 的名稱`}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => rename(i, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    else if (e.key === 'Escape') setEditing(null);
                  }}
                  className="min-h-11 w-32 min-w-0 border-b-2 border-[var(--nb-ink)] bg-transparent px-1 text-[length:var(--fs-meta)] font-extrabold outline-none"
                />
              ) : (
                <button
                  type="button"
                  aria-label={`改名稱：${names[i] || `快捷 ${i + 1}`}`}
                  onClick={() => setEditing(i)}
                  className="min-h-11 truncate text-left font-extrabold underline underline-offset-4 cursor-pointer"
                >
                  {names[i] || `快捷 ${i + 1}`}
                </button>
              )}
            </div>
            <span className="text-[length:var(--fs-meta)] tabular-nums text-[var(--nb-sub)]">
              {def === i && (
                <span className="mr-2 bg-[var(--nb-lime)] text-[var(--nb-on-lime)] px-1.5 py-0.5 font-extrabold">
                  預設
                </span>
              )}
              {slot ? `${slot.sf.toFixed(1)}・${slot.sw}・${slot.sb}%` : '空'}
            </span>
          </div>

          <div className="flex flex-wrap shrink-0 gap-1.5">
            <button
              type="button"
              disabled={!slot}
              aria-label={`套用快捷 ${i + 1}`}
              onClick={() => slot && onChange({ cur: { ...slot } })}
              className={MINI_BTN}
            >
              套用
            </button>
            <button
              type="button"
              aria-label={`存入快捷 ${i + 1}`}
              onClick={() => put(i, { ...cur })}
              className={MINI_BTN}
            >
              存入
            </button>
            <button
              type="button"
              disabled={!slot}
              aria-pressed={def === i}
              aria-label={`設為預設：快捷 ${i + 1}`}
              onClick={() => onChange({ def: def === i ? null : i })}
              className={MINI_BTN}
            >
              預設
            </button>
            <button
              type="button"
              disabled={!slot}
              aria-label={`清除快捷 ${i + 1}`}
              onClick={() => put(i, null)}
              className={MINI_BTN}
            >
              清
            </button>
          </div>
        </div>
      ))}
      <p className="m-0 text-[length:var(--fs-meta)] leading-relaxed text-[var(--nb-sub)]">
        點名稱可以改名。設成「預設」後，樣式的「還原」會回到那一組，再按一次取消。
      </p>
    </div>
  );
}
