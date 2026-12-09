import { useEffect, useId, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight,
  ChevronDown,
  Inbox,
  KeyRound,
  Layers,
  Network,
  Radar,
  Telescope,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminToolsFor, type AdminTool, type AdminToolIcon } from '../../lib/adminTools';
import { EASE_ENTER, EASE_HOUSE, MOTION } from '../../lib/motion';
import { cn } from '../../lib/utils';

const ICONS: Record<AdminToolIcon, LucideIcon> = {
  applications: Inbox,
  venture: Telescope,
  atlas: Network,
  radar: Radar,
  deals: Layers,
  'new-member': UserPlus,
};

const OPEN_KEY = 'pier_admin_tools_open';

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) !== '0';
  } catch {
    return true;
  }
}

const rowClass =
  'group flex items-start gap-3 rounded-pier px-3 py-2 transition-colors duration-150 hover:bg-porcelain/60';

function ToolRow({ tool, onNavigate }: { tool: AdminTool; onNavigate?: () => void }) {
  const Icon = ICONS[tool.icon];
  const body = (
    <>
      <Icon className="mt-[3px] h-3.5 w-3.5 flex-shrink-0 stroke-[1.25] text-slate group-hover:text-ink" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[13px] tracking-[-0.01em] text-ink/80 group-hover:text-ink">
          {tool.label}
          {tool.kind === 'external' ? (
            <ArrowUpRight className="h-3 w-3 stroke-[1.5] text-slate" aria-label="opens in a new tab" />
          ) : null}
        </span>
        <span className="block truncate text-[11px] leading-snug text-slate">{tool.description}</span>
      </span>
    </>
  );

  if (tool.kind === 'external') {
    return (
      <a href={tool.url} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className={rowClass}>
        {body}
      </a>
    );
  }
  return (
    <NavLink to={tool.path} onClick={onNavigate} className={rowClass}>
      {body}
    </NavLink>
  );
}

/**
 * Admin-only block in the side nav. Renders nothing for anyone whose
 * members.role is not 'admin', so members never see that it exists.
 * The tool list comes from src/lib/adminTools.ts.
 */
export function AdminToolsNav({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const tools = adminToolsFor(user);
  const [open, setOpen] = useState(readOpen);
  const listId = useId();
  const reduce = useReducedMotion();

  useEffect(() => {
    try {
      window.localStorage.setItem(OPEN_KEY, open ? '1' : '0');
    } catch {
      // Private mode: the menu still works, it just forgets its state.
    }
  }, [open]);

  if (tools.length === 0) return null;

  return (
    <div className="mx-3 mb-3 rounded-pier-md border border-dashed border-limestone bg-porcelain/40">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left"
      >
        <KeyRound className="h-3.5 w-3.5 stroke-[1.25] text-slate" aria-hidden />
        <span className="flex-1 text-[10px] font-medium uppercase tracking-[0.14em] text-slate">
          Admin tools
        </span>
        <span className="text-[10px] tabular-nums text-slate/80">{tools.length}</span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 text-slate transition-transform duration-200', open ? 'rotate-180' : 'rotate-0')}
          aria-hidden
        />
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.nav
            id={listId}
            aria-label="Admin tools"
            className="overflow-hidden"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{
              duration: reduce ? 0 : MOTION.popover,
              ease: EASE_ENTER,
              exit: { duration: reduce ? 0 : MOTION.micro, ease: EASE_HOUSE },
            }}
          >
            <ul className="space-y-0.5 border-t border-dashed border-limestone px-0 py-1.5">
              {tools.map((tool) => (
                <li key={tool.id}>
                  <ToolRow tool={tool} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
