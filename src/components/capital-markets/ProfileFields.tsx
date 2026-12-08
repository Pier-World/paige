import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { CHAPTERS, FEATURED_CHAPTER_NAMES, chapterFor, type Chapter } from '../../lib/chapters';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { formatCompactUsd, formatCurrencyInput, parseCurrencyInput } from '../../lib/profilePreferences';
import { cn } from '../../lib/utils';

/* ------------------------------------------------------------------ bubbles */

/** One toggleable pill. Selected pills are ink with a check; others are quiet outlines. */
export function Bubble({
  selected,
  onToggle,
  children,
  removable = false,
}: {
  selected: boolean;
  onToggle: () => void;
  children: string;
  /** Show an × instead of a check (used for custom entries). */
  removable?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={cn(
        'group inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] leading-none',
        'transition-[background-color,border-color,color,box-shadow] duration-200 ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        selected
          ? 'border-ink bg-ink text-parchment shadow-[0_1px_2px_rgb(23_24_22/0.12)]'
          : 'border-limestone bg-porcelain text-ink/75 hover:border-ink/35 hover:text-ink'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'inline-flex w-3.5 items-center justify-center transition-[opacity,transform] duration-200 ease-out',
          selected ? 'scale-100 opacity-100' : 'scale-75 opacity-45 group-hover:opacity-80'
        )}
      >
        {selected ? (
          removable ? (
            <X className="h-3 w-3" strokeWidth={2} />
          ) : (
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
          )
        ) : (
          <Plus className="h-3 w-3" strokeWidth={2} />
        )}
      </span>
      {children}
    </button>
  );
}

function FieldHeading({ label, hint, count }: { label: string; hint?: string; count: number }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <p className="eyebrow">{label}</p>
      <p className="text-[12px] text-slate">
        {count > 0 ? `${count} selected` : hint ?? 'Select any that apply'}
      </p>
    </div>
  );
}

function toggleIn(list: readonly string[], item: string) {
  return list.some((value) => value.toLowerCase() === item.toLowerCase())
    ? list.filter((value) => value.toLowerCase() !== item.toLowerCase())
    : [...list, item];
}

function includesItem(list: readonly string[], item: string) {
  return list.some((value) => value.toLowerCase() === item.toLowerCase());
}

/** Multi-select as pills. Values outside `options` (saved earlier) stay visible and removable. */
export function BubbleMultiSelect({
  label,
  options,
  value,
  onChange,
  hint,
}: {
  label: string;
  options: readonly string[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  hint?: string;
}) {
  const extras = value.filter((item) => !includesItem(options, item));
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <FieldHeading label={label} hint={hint} count={value.length} />
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Bubble key={option} selected={includesItem(value, option)} onToggle={() => onChange(toggleIn(value, option))}>
            {option}
          </Bubble>
        ))}
        {extras.map((item) => (
          <Bubble key={item} selected removable onToggle={() => onChange(toggleIn(value, item))}>
            {item}
          </Bubble>
        ))}
      </div>
    </fieldset>
  );
}

/* ------------------------------------------------------------------ chapters */

const REGION_ORDER: Chapter['region'][] = ['North America', 'Europe', 'Middle East'];

/**
 * City chapters: featured chapters as quick picks, every chapter behind
 * "See all chapters" (searchable, grouped by region), plus a way to add a
 * city Pier has no chapter in yet.
 */
export function ChapterPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const reduce = useReducedMotion();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState('');

  // Quick row: featured chapters, then anything selected that isn't featured,
  // so a choice made inside "See all" stays visible when the panel closes.
  const quick = useMemo(() => {
    const extra = value.filter((item) => !includesItem(FEATURED_CHAPTER_NAMES, item));
    return [...FEATURED_CHAPTER_NAMES, ...extra];
  }, [value]);

  const needle = query.trim().toLowerCase();
  const grouped = REGION_ORDER.map((region) => ({
    region,
    chapters: CHAPTERS.filter(
      (chapter) =>
        chapter.region === region &&
        (!needle ||
          chapter.name.toLowerCase().includes(needle) ||
          chapter.aliases?.some((alias) => alias.toLowerCase().includes(needle)))
    ),
  })).filter((group) => group.chapters.length > 0);

  function addCustom() {
    const typed = custom.trim().replace(/\s+/g, ' ');
    if (!typed) return;
    const name = chapterFor(typed) ?? typed;
    if (!includesItem(value, name)) onChange([...value, name]);
    setCustom('');
  }

  function onCustomKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustom();
    }
  }

  const isChapter = (name: string) => chapterFor(name) !== null;

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <FieldHeading label={label} hint="Pick every city you'd travel for" count={value.length} />
      <div className="flex flex-wrap gap-2">
        {quick.map((name) => (
          <Bubble
            key={name}
            selected={includesItem(value, name)}
            removable={!isChapter(name)}
            onToggle={() => onChange(toggleIn(value, name))}
          >
            {name}
          </Bubble>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-[13px] leading-none',
            'transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            open ? 'border-ink/50 text-ink' : 'border-ink/30 text-slate hover:border-ink/50 hover:text-ink'
          )}
        >
          {open ? 'Hide chapters' : `See all ${CHAPTERS.length} chapters`}
          <ChevronDown
            aria-hidden
            className={cn('h-3.5 w-3.5 transition-transform duration-200 ease-out', open && 'rotate-180')}
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={panelId}
            key="all-chapters"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0 : MOTION.disclosure + 0.07, ease: EASE_ENTER }}
            className="overflow-hidden"
          >
            <div className="mt-4 rounded-pier-lg border border-limestone/80 bg-paper/60 p-4 sm:p-5">
              <label className="relative block">
                <span className="sr-only">Search chapters</span>
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search chapters"
                  className="w-full rounded-pier-md border border-border bg-porcelain py-2 pl-9 pr-3 text-[14px] text-ink placeholder:text-slate focus:border-ink/30 focus:outline-none"
                />
              </label>

              <div className="mt-4 space-y-4">
                {grouped.length === 0 ? (
                  <p className="text-[13px] text-slate">
                    No chapter matches “{query.trim()}”. Add it below and we’ll note your interest.
                  </p>
                ) : (
                  grouped.map((group) => (
                    <div key={group.region}>
                      <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-slate">{group.region}</p>
                      <div className="flex flex-wrap gap-2">
                        {group.chapters.map((chapter) => (
                          <Bubble
                            key={chapter.name}
                            selected={includesItem(value, chapter.name)}
                            onToggle={() => onChange(toggleIn(value, chapter.name))}
                          >
                            {chapter.name}
                          </Bubble>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-5 border-t border-limestone/70 pt-4">
                <p className="mb-2 text-[13px] text-slate">
                  Don’t see your city? Add it and we’ll let you know when a chapter opens.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={custom}
                    onChange={(event) => setCustom(event.target.value)}
                    onKeyDown={onCustomKey}
                    placeholder="e.g. Lisbon"
                    aria-label="Add another city"
                    className="min-w-0 flex-1 rounded-pier-md border border-border bg-porcelain px-3 py-2 text-[14px] text-ink placeholder:text-slate focus:border-ink/30 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustom}
                    disabled={!custom.trim()}
                    className="shrink-0 rounded-pier-md border border-ink/80 px-4 text-[13px] text-ink transition-colors duration-150 hover:bg-ink hover:text-parchment disabled:cursor-not-allowed disabled:border-border disabled:text-slate/60 disabled:hover:bg-transparent"
                  >
                    Add city
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </fieldset>
  );
}

/* ------------------------------------------------------------------ currency */

/** USD amount input: "$" prefix, live digit grouping, compact read-back ("≈ $625K"). */
export function CurrencyInput({
  label,
  value,
  onChange,
  hint,
  placeholder = '500,000',
  className,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: string;
  placeholder?: string;
  className?: string;
}) {
  const inputId = useId();
  const hintId = useId();
  return (
    <div className={className}>
      <label htmlFor={inputId} className="eyebrow mb-1 block">
        {label}
      </label>
      <div className="relative">
        <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-slate">
          $
        </span>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={formatCurrencyInput(value)}
          onChange={(event) => onChange(parseCurrencyInput(event.target.value))}
          placeholder={placeholder}
          aria-describedby={hintId}
          className="w-full rounded-pier-md border border-border bg-parchment py-2 pl-7 pr-16 text-[14px] tabular-nums text-ink placeholder:text-slate focus:border-ink/30 focus:outline-none"
        />
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] tracking-[0.08em] text-slate">
          USD
        </span>
      </div>
      <AnimatePresence initial={false} mode="wait">
        <motion.p
          key={value ? 'amount' : 'hint'}
          id={hintId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: MOTION.state, ease: EASE_HOUSE }}
          className="mt-1.5 text-[12px] text-slate"
        >
          {value ? `Shown to managers as ${formatCompactUsd(value)} average check` : hint}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}
