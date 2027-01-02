const NONE = /^(none|no|n\/?a|nil|-)\.?$/i;

export function Allergies({ value }: { value: string | null }) {
  if (value === null) return null;
  return NONE.test(value) ? (
    <span className="text-slate-500">No allergies</span>
  ) : (
    <strong className="text-red-700">{value}</strong>
  );
}
