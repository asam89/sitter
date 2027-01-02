"use client";

import { useState } from "react";
import Link from "next/link";

// For a parent with no pass to hand. Matches the child's or parent's name.
export function FindChild({
  kids,
}: {
  kids: { token: string; name: string; age: number; parentName: string }[];
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = q
    ? kids.filter((k) =>
        `${k.name} ${k.parentName}`.toLowerCase().includes(q),
      )
    : [];
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">
        No pass? Find by child or parent name
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
        />
      </label>
      {q && found.length === 0 && (
        <p className="text-sm text-slate-500">
          Nobody waiting to check in matches. Ask the parent to fill in
          riaya.ca/check-in.
        </p>
      )}
      <ul className="divide-y divide-brand-teal/10">
        {found.slice(0, 20).map((k) => (
          <li key={k.token}>
            <Link href={`/admin/care/${k.token}`} className="block py-3">
              <strong>{k.name}</strong>, age {k.age}
              <span className="block text-sm text-slate-500">
                Parent: {k.parentName}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
