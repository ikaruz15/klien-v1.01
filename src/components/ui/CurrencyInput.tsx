import { formatInputThousands, parseDigits } from '../../utils/format';

interface CurrencyInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

/**
 * Automatic Rupiah currency input with thousand separators (e.g., Rp 1.250.000).
 */
export function CurrencyInput({
  id,
  value,
  onChange,
  placeholder = '0',
  disabled = false,
  required = false,
  className = '',
}: CurrencyInputProps) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <span className="absolute left-3 text-sm font-medium text-slate-500 select-none pointer-events-none">
        Rp
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={value === 0 ? '' : formatInputThousands(value)}
        onChange={(e) => onChange(parseDigits(e.target.value))}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className="w-full h-11 lg:h-10 pl-10 pr-3 rounded-md border border-slate-300 bg-white text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-800/20 focus:border-blue-800 disabled:bg-slate-100 disabled:text-slate-500"
      />
    </div>
  );
}
