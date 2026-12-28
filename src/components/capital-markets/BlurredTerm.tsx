/** Stands in for a term a Standard member can't see. The value itself is never sent to the browser. */
export function BlurredTerm() {
  return (
    <span className="inline-flex h-5 items-center">
      <span className="sr-only">Shown with Pier+</span>
      <span aria-hidden className="block h-3 w-[84px] rounded-full bg-ink/[0.09]" />
    </span>
  );
}
