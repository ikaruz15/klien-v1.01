import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
  keywords?: string;
}

interface SearchableSelectProps {
  id?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  emptyText?: string;
  clearable?: boolean;
  clearValue?: string;
  clearLabel?: string;
  size?: 'md' | 'sm';
  className?: string;
  ariaLabel?: string;
}

/**
 * Reusable searchable combobox/autocomplete with substring filtering,
 * keyboard navigation (ArrowUp/ArrowDown/Enter/Escape), and clear button.
 * Always emits the real option `value` (ID/key), never just display text.
 */
export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  placeholder = 'Pilih item...',
  searchPlaceholder = 'Ketik untuk mencari...',
  disabled = false,
  emptyText = 'Tidak ada hasil yang cocok.',
  clearable = false,
  clearValue = '',
  clearLabel = 'Hapus pilihan',
  size = 'md',
  className = '',
  ariaLabel,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.subtitle ?? ''} ${o.keywords ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
      const selectedIdx = filtered.findIndex((o) => o.value === value);
      setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      setQuery('');
    }
    return () => document.removeEventListener('mousedown', handleOutside);
    // Reset activeIndex when opening; filtering has its own effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  function selectOption(nextValue: string) {
    onChange(nextValue);
    setOpen(false);
    setQuery('');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % filtered.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered.length === 1) {
        selectOption(filtered[0].value);
      } else if (filtered[activeIndex]) {
        selectOption(filtered[activeIndex].value);
      }
    }
  }

  const showClear = clearable && !disabled && value !== clearValue && Boolean(value);
  const triggerSizeClass =
    size === 'sm' ? 'h-9 px-2.5 text-xs' : 'min-h-11 lg:min-h-10 px-3 text-sm';

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`w-full ${triggerSizeClass} rounded-md border border-slate-300 bg-white text-left flex items-center justify-between gap-2 text-slate-900 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer transition-colors`}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-label={ariaLabel}
      >
        <span className="truncate min-w-0">
          {selected ? (
            <>
              <span className="font-medium">{selected.label}</span>
              {selected.subtitle && (
                <span className="text-slate-500 font-normal"> · {selected.subtitle}</span>
              )}
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {showClear && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={clearLabel}
              onClick={(e) => {
                e.stopPropagation();
                onChange(clearValue);
                setQuery('');
              }}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-40 min-w-[220px] bg-white border border-slate-300 rounded-md shadow-md overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={searchPlaceholder}
              aria-autocomplete="list"
              aria-controls={listboxId}
              aria-activedescendant={
                filtered[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined
              }
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="max-h-60 overflow-y-auto divide-y divide-slate-100"
          >
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-xs text-slate-500 text-center">{emptyText}</div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    id={`${listboxId}-opt-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOption(opt.value)}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 ${
                      size === 'sm' ? 'text-xs' : 'text-sm'
                    } cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 text-blue-900'
                        : isActive
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{opt.label}</p>
                      {opt.subtitle && (
                        <p className="text-xs text-slate-500 truncate">{opt.subtitle}</p>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-blue-800 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {query.trim() && filtered.length > 0 && (
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
              <span>{filtered.length} hasil cocok</span>
              <span>↑↓ pilih · Enter konfirmasi</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
