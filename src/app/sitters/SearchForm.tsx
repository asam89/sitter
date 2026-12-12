"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui";

const pad = (n: number) => String(n).padStart(2, "0");
const TIMES = Array.from(
  { length: 48 },
  (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`,
);

function clock(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "a.m." : "p.m."}`;
}

function addHours(t: string, hours: number): string {
  const [h, m] = t.split(":");
  return `${pad((Number(h) + hours) % 24)}:${m}`;
}

export type SearchValues = {
  postal: string;
  date: string;
  start: string;
  hours: number | null;
  children: number;
  ages: string;
  language: string;
  maxRate: string;
};

// A plain GET form, so every search is a link that can be shared. Only the end
// times need the browser: they follow the chosen start, in whole hours.
export function SearchForm({
  values,
  today,
  minHours,
  maxHours,
}: {
  values: SearchValues;
  today: string;
  minHours: number;
  maxHours: number;
}) {
  const [date, setDate] = useState(values.date);
  const [start, setStart] = useState(values.start || "18:00");
  const [hours, setHours] = useState(values.hours ?? Math.max(minHours, 4));
  const input =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  const choices: number[] = [];
  for (let h = minHours; h <= maxHours; h++) choices.push(h);
  const startHour = Number(start.slice(0, 2)) + Number(start.slice(3)) / 60;

  return (
    <form action="/sitters" method="get" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <label className="col-span-2 block text-sm font-medium lg:col-span-1">
          Postal code or area
          <input
            name="postal"
            defaultValue={values.postal}
            maxLength={60}
            placeholder="e.g. M1B or Scarborough"
            autoComplete="off"
            className={input}
          />
        </label>
        <label className="col-span-2 block text-sm font-medium lg:col-span-1">
          Date
          <input
            type="date"
            name="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={input}
          />
        </label>
        {/* Times only mean something with a date, so they're sent only then. */}
        <label className="block text-sm font-medium">
          From
          <select
            name={date ? "start" : undefined}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={input}
          >
            {TIMES.map((t) => (
              <option key={t} value={t}>
                {clock(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Until
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className={input}
          >
            {choices.map((h) => (
              <option key={h} value={h}>
                {clock(addHours(start, h))}
                {startHour + h >= 24 ? " next day" : ""} ({h}h)
              </option>
            ))}
          </select>
          {date && (
            <input type="hidden" name="end" value={addHours(start, hours)} />
          )}
        </label>
        <label className="block text-sm font-medium">
          Children
          <select
            name="children"
            defaultValue={values.children}
            className={input}
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Their ages
          <input
            name="ages"
            defaultValue={values.ages}
            maxLength={40}
            placeholder="e.g. 2-5"
            autoComplete="off"
            className={input}
          />
        </label>
        <label className="block text-sm font-medium">
          Language (optional)
          <input
            name="language"
            defaultValue={values.language}
            maxLength={40}
            placeholder="e.g. Urdu"
            className={input}
          />
        </label>
        <label className="block text-sm font-medium">
          Most per hour (optional)
          <input
            type="number"
            name="maxRate"
            min={1}
            max={500}
            defaultValue={values.maxRate}
            placeholder="$"
            className={input}
          />
        </label>
      </div>
      <button type="submit" className={buttonClass()}>
        Search sitters
      </button>
    </form>
  );
}
