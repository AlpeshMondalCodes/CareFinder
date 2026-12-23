import { useMemo, useState } from "react";
import type { PmgsyUnconfirmedRecord } from "../lib/adapters/pmgsyRural";

type DistrictGroup = {
  key: string;
  state: string;
  district: string;
  records: PmgsyUnconfirmedRecord[];
};

function groupByDistrict(records: PmgsyUnconfirmedRecord[]): DistrictGroup[] {
  const groups = new Map<string, DistrictGroup>();
  for (const record of records) {
    const key = `${record.reportedState}|${record.reportedDistrict}`;
    const group = groups.get(key) ?? {
      key,
      state: record.reportedState,
      district: record.reportedDistrict,
      records: [],
    };
    group.records.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.state.localeCompare(b.state) ||
      a.district.localeCompare(b.district) ||
      b.records.length - a.records.length,
  );
}

export default function UnconfirmedLocations() {
  const [records, setRecords] = useState<PmgsyUnconfirmedRecord[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [openDistrict, setOpenDistrict] = useState<string | null>(null);

  const groups = useMemo(() => groupByDistrict(records ?? []), [records]);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleGroups = normalizedQuery
    ? groups
        .map((group) => ({
          ...group,
          records: group.records.filter(
            (record) =>
              group.district.toLowerCase().includes(normalizedQuery) ||
              group.state.toLowerCase().includes(normalizedQuery) ||
              record.name.toLowerCase().includes(normalizedQuery) ||
              record.facilityType.toLowerCase().includes(normalizedQuery),
          ),
        }))
        .filter((group) => group.records.length > 0)
    : groups;
  const total = records?.length ?? 0;

  async function load() {
    if (records || loading) return;
    setLoading(true);
    setError("");
    try {
      const { loadPmgsyUnconfirmed } = await import("../lib/adapters/pmgsyRural");
      const file = await loadPmgsyUnconfirmed();
      setRecords(file.records);
    } catch {
      setError("The unconfirmed list could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      className="unconfirmed-panel"
      onToggle={(event) => {
        if (event.currentTarget.open) void load();
      }}
    >
      <summary>
        <span className="unconfirmed-title">Location unconfirmed</span>
        <span className="unconfirmed-summary">
          {records ? `${total.toLocaleString("en-IN")} records · browse by district` : "browse by district"}
        </span>
      </summary>
      <div className="unconfirmed-body">
        {loading && <p className="unconfirmed-status">Loading records…</p>}
        {error && <p className="unconfirmed-status" role="alert">{error}</p>}
        {records && (
          <>
            <label className="unconfirmed-search">
              <span>Filter by district, state or facility</span>
              <input
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. Purba Medinipur"
                type="search"
                value={query}
              />
            </label>
            <p className="unconfirmed-note">
              These records have no confirmed point, so they are not given a distance or shown on the map.
            </p>
            <ul className="unconfirmed-groups">
              {visibleGroups.map((group) => {
                const open = openDistrict === group.key;
                return (
                  <li key={group.key}>
                    <button
                      aria-expanded={open}
                      className="unconfirmed-group-button"
                      onClick={() => setOpenDistrict(open ? null : group.key)}
                      type="button"
                    >
                      <span className="unconfirmed-district">{group.district}</span>
                      <span className="unconfirmed-state">{group.state}</span>
                      <span className="unconfirmed-count">{group.records.length}</span>
                    </button>
                    {open && (
                      <ul className="unconfirmed-records">
                        {group.records.map((record) => (
                          <li key={record.id}>
                            <strong>{record.name}</strong>
                            <span>{record.facilityType}</span>
                            {(record.habitation || record.block || record.address) && (
                              <span>
                                {[record.habitation, record.block, record.address]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            {visibleGroups.length === 0 && (
              <p className="unconfirmed-status">No unconfirmed records match that filter.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
