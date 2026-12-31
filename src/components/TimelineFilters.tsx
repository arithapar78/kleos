interface Props {
  search: string
  category: string
  // Only the categories that have something in them, so the row does not
  // fill up with empty ones.
  categoriesInUse: string[]
  onSearch: (value: string) => void
  onCategory: (value: string) => void
  // Left out when there is nothing to export yet.
  onExport?: () => void
}

export default function TimelineFilters({ search, category, categoriesInUse, onSearch, onCategory, onExport }: Props) {
  const options = ['All', ...categoriesInUse]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <svg
            width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            placeholder="Search"
            aria-label="Search achievements"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="w-full rounded-2xl bg-surface py-3 pl-11 pr-4 shadow-card ring-1 ring-line placeholder:text-ink/40"
          />
        </div>
        {/* Beside the search box, so it adds no height to the page. */}
        {onExport && (
          <button
            type="button"
            onClick={onExport}
            aria-label="Export or back up"
            className="flex w-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-ink/70 shadow-card ring-1 ring-line transition-colors active:bg-ink/5"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
            </svg>
          </button>
        )}
      </div>
      {/* Scrolls sideways so the chips never wrap and push the list down. */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Category filter">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={category === option}
            onClick={() => onCategory(option)}
            className={`shrink-0 rounded-pill px-4 py-2 text-sm font-medium transition-colors ${
              category === option
                ? 'bg-accent text-accent-on shadow-card'
                : 'bg-surface text-ink/70 ring-1 ring-line active:bg-ink/5'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}
