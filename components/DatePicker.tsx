"use client";

import { useEffect, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import type { Locale } from "react-day-picker";
import "react-day-picker/style.css";
import { todayJst } from "@/lib/feedback";

// Calendar texts (month names, weekdays) per site locale, loaded when the calendar is first opened
const LOADERS: Record<string, () => Promise<Locale>> = {
  en: () => import("react-day-picker/locale/en-US").then((m) => m.enUS),
  ja: () => import("react-day-picker/locale/ja").then((m) => m.ja),
  "zh-TW": () => import("react-day-picker/locale/zh-TW").then((m) => m.zhTW),
  ko: () => import("react-day-picker/locale/ko").then((m) => m.ko),
  "zh-CN": () => import("react-day-picker/locale/zh-CN").then((m) => m.zhCN),
  vi: () => import("react-day-picker/locale/vi").then((m) => m.vi),
  ru: () => import("react-day-picker/locale/ru").then((m) => m.ru),
  es: () => import("react-day-picker/locale/es").then((m) => m.es),
  "pt-BR": () => import("react-day-picker/locale/pt-BR").then((m) => m.ptBR),
  de: () => import("react-day-picker/locale/de").then((m) => m.de),
  fr: () => import("react-day-picker/locale/fr").then((m) => m.fr),
  pl: () => import("react-day-picker/locale/pl").then((m) => m.pl),
  th: () => import("react-day-picker/locale/th").then((m) => m.th),
  it: () => import("react-day-picker/locale/it").then((m) => m.it),
  id: () => import("react-day-picker/locale/id").then((m) => m.id),
};

const FIRST_DATE = new Date(2020, 0, 1);

// A local calendar date <-> "yyyy-MM-dd" (never through UTC, which can shift the day)
function toValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromValue(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// A date field with a calendar popup. The chosen date goes into a hidden input named `name`
// ("yyyy-MM-dd", empty when none), so a plain <form> reads it like any other field.
export default function DatePicker({
  id,
  name,
  locale,
  label,
  invalid,
  value,
  onChange,
}: {
  id: string;
  name: string;
  locale: string;
  // Accessible name of the field and of its clear button
  label: string;
  invalid?: boolean;
  // The chosen date, "yyyy-MM-dd", or "" when none. The parent owns it (so it survives a language switch).
  value: string;
  onChange: (value: string) => void;
}) {
  const selected = value ? fromValue(value) : undefined;
  const [open, setOpen] = useState(false);
  // Latest selectable day (today in Japan, the same limit the server applies). Read when the
  // calendar opens, not while rendering: the current time must not be used during prerender.
  const [maxDate, setMaxDate] = useState<Date | undefined>();
  const [dayLocale, setDayLocale] = useState<Locale | undefined>();
  const rootRef = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      setMaxDate(fromValue(todayJst()));
      (LOADERS[locale] ?? LOADERS.en)().then(setDayLocale);
    }
    setOpen(!open);
  }

  function select(date: Date | undefined) {
    setOpen(false);
    onChange(date ? toValue(date) : "");
  }

  const text = selected
    ? new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric" }).format(selected)
    : "";

  return (
    <div ref={rootRef} className="relative max-w-xs">
      <input type="hidden" name={name} value={value} />
      <div className="relative">
        <button
          type="button"
          id={id}
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={label}
          className={`flex w-full cursor-pointer items-center gap-3 rounded border bg-[#05070d] py-3 pr-10 pl-4 text-left text-base text-gothic-body transition-all focus:border-[#bfae67] focus:ring-1 focus:ring-[#bfae67] focus:outline-none ${invalid ? "border-red-500/80" : "border-[#97691a]/60"}`}
        >
          <i className="fa-regular fa-calendar text-gothic-gold" aria-hidden="true" />
          <span className={text ? "" : "text-gothic-body/40"}>{text || "----/--/--"}</span>
        </button>
        {selected && (
          <button
            type="button"
            aria-label={label}
            onClick={() => select(undefined)}
            className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-gothic-body transition-colors hover:text-gothic-gold"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="gothic-calendar absolute top-full left-0 z-30 mt-2 rounded-xl border border-[#97691a]/60 bg-[#0c1220] p-3 shadow-royal-box"
        >
          <DayPicker
            mode="single"
            selected={selected}
            onSelect={select}
            locale={dayLocale}
            captionLayout="dropdown"
            startMonth={FIRST_DATE}
            endMonth={maxDate}
            defaultMonth={selected ?? maxDate}
            disabled={maxDate ? { after: maxDate } : undefined}
            showOutsideDays
            fixedWeeks
          />
        </div>
      )}
    </div>
  );
}
