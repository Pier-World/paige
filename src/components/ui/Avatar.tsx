/** Initials on ink. Decorative: the name always sits beside it or in the control's label. */
export function Avatar({ initials }: { initials: string }) {
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-[12.5px] font-medium text-parchment"
    >
      {initials}
    </span>
  );
}
