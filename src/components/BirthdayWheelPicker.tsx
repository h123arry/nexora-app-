import React, { useEffect, useMemo, useRef } from 'react';

const ROW_HEIGHT = 40;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const YEARS = Array.from({ length: new Date().getFullYear() - 1899 }, (_, index) => new Date().getFullYear() - index);

interface WheelColumnProps {
  label: string;
  values: Array<string | number>;
  selectedIndex: number;
  onSelect: (index: number) => void;
}

function WheelColumn({ label, values, selectedIndex, onSelect }: WheelColumnProps) {
  const ref = useRef<HTMLDivElement>(null);
  const scrolling = useRef(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || scrolling.current) return;
    element.scrollTop = (selectedIndex + 2) * ROW_HEIGHT;
  }, [selectedIndex, values.length]);

  const selectFromScroll = () => {
    const element = ref.current;
    if (!element) return;
    const next = Math.max(0, Math.min(values.length - 1, Math.round(element.scrollTop / ROW_HEIGHT) - 2));
    onSelect(next);
  };

  return (
    <div className="min-w-0 flex-1">
      <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <div className="relative h-[200px] overflow-hidden rounded-2xl border border-white/10 bg-[#080d19]">
        <div className="pointer-events-none absolute inset-x-1 top-1/2 z-10 h-10 -translate-y-1/2 rounded-xl border border-violet-400/30 bg-violet-500/[0.10]" />
        <div
          ref={ref}
          role="listbox"
          aria-label={label}
          tabIndex={0}
          onScroll={selectFromScroll}
          onPointerDown={() => { scrolling.current = true; }}
          onPointerUp={() => { scrolling.current = false; }}
          onTouchEnd={() => { scrolling.current = false; }}
          className="relative z-0 h-full snap-y snap-mandatory overflow-y-auto overscroll-contain text-center [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ paddingTop: ROW_HEIGHT * 2, paddingBottom: ROW_HEIGHT * 2 }}
        >
          {values.map((value, index) => (
            <button
              key={String(value)}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              onClick={() => {
                onSelect(index);
                if (ref.current) ref.current.scrollTo({ top: (index + 2) * ROW_HEIGHT, behavior: 'smooth' });
              }}
              className={`flex h-10 w-full snap-center items-center justify-center px-1 text-xs transition-colors ${index === selectedIndex ? 'font-extrabold text-white' : 'font-medium text-zinc-500'}`}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-14 bg-gradient-to-b from-[#080d19] to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-14 bg-gradient-to-t from-[#080d19] to-transparent" />
      </div>
    </div>
  );
}

interface BirthdayWheelPickerProps {
  value: string;
  onChange: (value: string) => void;
}

export default function BirthdayWheelPicker({ value, onChange }: BirthdayWheelPickerProps) {
  const parsed = useMemo(() => {
    const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(value);
    return match ? { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) } : null;
  }, [value]);
  const [month, setMonth] = React.useState(parsed?.month ?? 0);
  const [day, setDay] = React.useState(parsed?.day ? parsed.day - 1 : 0);
  const [year, setYear] = React.useState(parsed?.year ?? 2000);
  const [touchedMonth, setTouchedMonth] = React.useState(Boolean(value));
  const [touchedDay, setTouchedDay] = React.useState(Boolean(value));
  const [touchedYear, setTouchedYear] = React.useState(Boolean(value));

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days = useMemo(() => Array.from({ length: daysInMonth }, (_, index) => index + 1), [daysInMonth]);
  const years = YEARS;

  useEffect(() => {
    if (day >= daysInMonth) setDay(daysInMonth - 1);
  }, [day, daysInMonth]);

  useEffect(() => {
    if (!touchedMonth || !touchedDay || !touchedYear) return;
    const date = new Date(Date.UTC(year, month, day + 1));
    onChange(date.toISOString().slice(0, 10));
  }, [month, day, year, touchedMonth, touchedDay, touchedYear, onChange]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <WheelColumn label="Month" values={MONTHS} selectedIndex={month} onSelect={index => { setTouchedMonth(true); setMonth(index); }} />
        <WheelColumn label="Day" values={days} selectedIndex={day} onSelect={index => { setTouchedDay(true); setDay(index); }} />
        <WheelColumn label="Year" values={years} selectedIndex={Math.max(0, years.indexOf(year))} onSelect={index => { setTouchedYear(true); setYear(years[index]); }} />
      </div>
      <p className="text-center text-[11px] text-zinc-500">Scroll each column vertically to select your month, day and year.</p>
      {value && <p className="text-center text-xs font-semibold text-violet-200">{new Date(value + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
    </div>
  );
}
