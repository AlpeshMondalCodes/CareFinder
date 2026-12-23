import { useMemo, useState } from "react";
import type { PmgsyUnconfirmedRecord } from "../lib/adapters/pmgsyRural";
import type {
  HospitalUnconfirmedState,
  UnconfirmedHospitalRecord,
} from "../lib/adapters/dataGovStatic";
import {
  loadNearbyUnconfirmedDistricts,
  loadUnconfirmedDistrictRecords,
  type UnconfirmedDistrict,
  type UnconfirmedMapRecord,
} from "../lib/unconfirmedMap";
import type { Coordinates } from "../lib/places";

type DistrictGroup<T> = {
  key: string;
  state: string;
  district: string;
  records: T[];
};

function groupPmgsy(records: PmgsyUnconfirmedRecord[]): DistrictGroup<PmgsyUnconfirmedRecord>[] {
  const groups = new Map<string, DistrictGroup<PmgsyUnconfirmedRecord>>();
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

function groupHospital(records: UnconfirmedHospitalRecord[]): DistrictGroup<UnconfirmedHospitalRecord>[] {
  const groups = new Map<string, DistrictGroup<UnconfirmedHospitalRecord>>();
  for (const record of records) {
    const district = record.district || "District not listed";
    const key = district;
    const group = groups.get(key) ?? {
      key,
      state: "",
      district,
      records: [],
    };
    group.records.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.records.length - a.records.length || a.district.localeCompare(b.district),
  );
}

export default function UnconfirmedLocations({
  origin,
  radiusKm,
}: {
  origin: Coordinates | null;
  radiusKm: number;
}) {
  const [source, setSource] = useState<"pmgsy" | "hospital">("pmgsy");
  const [browseAll, setBrowseAll] = useState(false);
  const [nearby, setNearby] = useState<UnconfirmedDistrict[] | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [openScopedKey, setOpenScopedKey] = useState<string | null>(null);
  const [scopedRecords, setScopedRecords] = useState<UnconfirmedMapRecord[] | null>(null);
  const [pmgsyRecords, setPmgsyRecords] = useState<PmgsyUnconfirmedRecord[] | null>(null);
  const [hospitalIndex, setHospitalIndex] = useState<HospitalUnconfirmedState[] | null>(null);
  const [hospitalStates, setHospitalStates] = useState<Record<string, UnconfirmedHospitalRecord[]>>({});
  const [openHospitalState, setOpenHospitalState] = useState<string | null>(null);
  const [loadingStateId, setLoadingStateId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [openDistrict, setOpenDistrict] = useState<string | null>(null);

  const pmgsyGroups = useMemo(() => groupPmgsy(pmgsyRecords ?? []), [pmgsyRecords]);
  const hospitalTotal = useMemo(
    () => (hospitalIndex ?? []).reduce((total, state) => total + state.count, 0),
    [hospitalIndex],
  );
  const total = (pmgsyRecords?.length ?? 0) + hospitalTotal;
  const normalizedQuery = query.trim().toLowerCase();

  const visiblePmgsyGroups = normalizedQuery
    ? pmgsyGroups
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
    : pmgsyGroups;

  const openState = (hospitalIndex ?? []).find((state) => state.id === openHospitalState);
  const openStateRecords = openHospitalState ? hospitalStates[openHospitalState] ?? [] : [];
  const hospitalGroups = useMemo(
    () => groupHospital(openStateRecords),
    [openStateRecords],
  );
  const stateMatchesQuery =
    Boolean(openState) && openState!.state.toLowerCase().includes(normalizedQuery);
  const visibleHospitalGroups = normalizedQuery && !stateMatchesQuery
    ? hospitalGroups
        .map((group) => ({
          ...group,
          records: group.records.filter(
            (record) =>
              group.district.toLowerCase().includes(normalizedQuery) ||
              record.name.toLowerCase().includes(normalizedQuery) ||
              (record.village ?? "").toLowerCase().includes(normalizedQuery) ||
              (record.address ?? "").toLowerCase().includes(normalizedQuery),
          ),
        }))
        .filter((group) => group.records.length > 0)
    : hospitalGroups;

  const visibleHospitalStates = normalizedQuery
    ? (hospitalIndex ?? []).filter(
        (state) =>
          state.state.toLowerCase().includes(normalizedQuery) ||
          (hospitalStates[state.id] ?? []).some(
            (record) =>
              record.name.toLowerCase().includes(normalizedQuery) ||
              (record.district ?? "").toLowerCase().includes(normalizedQuery),
          ),
      )
    : hospitalIndex ?? [];

  async function loadGlobal() {
    if (!pmgsyRecords && !loading) {
      setLoading(true);
      setError("");
      try {
        const { loadPmgsyUnconfirmed } = await import("../lib/adapters/pmgsyRural");
        const file = await loadPmgsyUnconfirmed();
        setPmgsyRecords(file.records);
      } catch {
        setError("The unconfirmed list could not be loaded. Please try again.");
      } finally {
        setLoading(false);
      }
    }
    if (!hospitalIndex) {
      try {
        const { loadHospitalUnconfirmedIndex } = await import("../lib/adapters/dataGovStatic");
        setHospitalIndex(await loadHospitalUnconfirmedIndex());
      } catch {
        setError("The hospital directory index could not be loaded. Please try again.");
      }
    }
  }

  async function load() {
    if (origin && !browseAll && !nearby && !nearbyLoading) {
      setNearbyLoading(true);
      setError("");
      try {
        setNearby(await loadNearbyUnconfirmedDistricts(origin, radiusKm));
      } catch {
        setError("Nearby unconfirmed records could not be loaded. Please try again.");
      } finally {
        setNearbyLoading(false);
      }
    }
    if (browseAll || !origin) await loadGlobal();
  }

  async function openScopedDistrict(district: UnconfirmedDistrict) {
    if (openScopedKey === district.key) {
      setOpenScopedKey(null);
      return;
    }
    setOpenScopedKey(district.key);
    setScopedRecords(null);
    try {
      setScopedRecords(await loadUnconfirmedDistrictRecords(district.state, district.district));
    } catch {
      setScopedRecords([]);
    }
  }

  async function toggleHospitalState(state: HospitalUnconfirmedState) {
    if (openHospitalState === state.id) {
      setOpenHospitalState(null);
      return;
    }
    setOpenHospitalState(state.id);
    setOpenDistrict(null);
    if (hospitalStates[state.id]) return;
    setLoadingStateId(state.id);
    setError("");
    try {
      const { loadHospitalUnconfirmedState } = await import("../lib/adapters/dataGovStatic");
      const records = await loadHospitalUnconfirmedState(state.id);
      setHospitalStates((current) => ({ ...current, [state.id]: records }));
    } catch {
      setError(`Records for ${state.state} could not be loaded. Please try again.`);
    } finally {
      setLoadingStateId(null);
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
          {total > 0
            ? `${total.toLocaleString("en-IN")} records · browse by district`
            : "browse by district"}
        </span>
      </summary>
      <div className="unconfirmed-body">
        {error && <p className="unconfirmed-status" role="alert">{error}</p>}
        {origin && !browseAll && (
          <div className="unconfirmed-scoped">
            <div className="unconfirmed-scope-head">
              <span>Within {radiusKm} km of the search point</span>
              <button
                onClick={() => {
                  setBrowseAll(true);
                  void loadGlobal();
                }}
                type="button"
              >
                Browse all India
              </button>
            </div>
            {nearbyLoading && <p className="unconfirmed-status">Loading nearby districts…</p>}
            {nearby && nearby.length === 0 && (
              <p className="unconfirmed-status">No unconfirmed records in nearby districts.</p>
            )}
            <ul className="unconfirmed-groups">
              {(nearby ?? []).map((district) => {
                const open = openScopedKey === district.key;
                return (
                  <li key={district.key}>
                    <button
                      aria-expanded={open}
                      className="unconfirmed-group-button"
                      onClick={() => void openScopedDistrict(district)}
                      type="button"
                    >
                      <span className="unconfirmed-district">{district.district}</span>
                      <span className="unconfirmed-state">{district.state}</span>
                      <span className="unconfirmed-count">{district.count}</span>
                    </button>
                    {open && scopedRecords === null && (
                      <p className="unconfirmed-status">Loading places…</p>
                    )}
                    {open && scopedRecords && (
                      <ul className="unconfirmed-records">
                        {scopedRecords.map((record) => (
                          <li key={record.id}>
                            <strong>{record.name}</strong>
                            <span>Approximate location: {record.zone}</span>
                            <span>
                              {record.source}
                              {record.detail ? ` · ${record.detail}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {loading && !pmgsyRecords && <p className="unconfirmed-status">Loading records…</p>}
        {(browseAll || !origin) && (pmgsyRecords || hospitalIndex) && (
          <>
            <div className="unconfirmed-scope-head">
              <span>All India</span>
              {origin && (
                <button onClick={() => setBrowseAll(false)} type="button">
                  Back to nearby
                </button>
              )}
            </div>
            <div
              aria-label="Unconfirmed record source"
              className="unconfirmed-tabs"
              role="group"
            >
              <button
                aria-pressed={source === "pmgsy"}
                className={source === "pmgsy" ? "selected" : ""}
                onClick={() => {
                  setSource("pmgsy");
                  setOpenDistrict(null);
                }}
                type="button"
              >
                PMGSY <span>{pmgsyRecords?.length.toLocaleString("en-IN") ?? "…"}</span>
              </button>
              <button
                aria-pressed={source === "hospital"}
                className={source === "hospital" ? "selected" : ""}
                onClick={() => {
                  setSource("hospital");
                  setOpenDistrict(null);
                }}
                type="button"
              >
                Hospital directory <span>{hospitalTotal.toLocaleString("en-IN")}</span>
              </button>
            </div>
            <label className="unconfirmed-search">
              <span>Filter by district, state or facility</span>
              <input
                onChange={(event) => setQuery(event.target.value)}
                placeholder={source === "pmgsy" ? "e.g. Purba Medinipur" : "e.g. Maharashtra"}
                type="search"
                value={query}
              />
            </label>
            <p className="unconfirmed-note">
              These records have no confirmed point, so they are not given a distance or shown on the map.
            </p>

            {source === "pmgsy" && (
              <ul className="unconfirmed-groups">
                {visiblePmgsyGroups.map((group) => {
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
            )}

            {source === "hospital" && (
              <ul className="unconfirmed-groups">
                {visibleHospitalStates.map((state) => {
                  const stateOpen = openHospitalState === state.id;
                  return (
                    <li key={state.id}>
                      <button
                        aria-expanded={stateOpen}
                        className="unconfirmed-group-button"
                        onClick={() => void toggleHospitalState(state)}
                        type="button"
                      >
                        <span className="unconfirmed-district">{state.state}</span>
                        <span className="unconfirmed-state">state / UT</span>
                        <span className="unconfirmed-count">{state.count}</span>
                      </button>
                      {stateOpen && loadingStateId === state.id && (
                        <p className="unconfirmed-status">Loading {state.state}…</p>
                      )}
                      {stateOpen && hospitalStates[state.id] && (
                        <ul className="unconfirmed-groups unconfirmed-nested">
                          {visibleHospitalGroups.map((group) => {
                            const key = `${state.id}|${group.key}`;
                            const open = openDistrict === key;
                            return (
                              <li key={key}>
                                <button
                                  aria-expanded={open}
                                  className="unconfirmed-group-button"
                                  onClick={() => setOpenDistrict(open ? null : key)}
                                  type="button"
                                >
                                  <span className="unconfirmed-district">{group.district}</span>
                                  <span className="unconfirmed-state">district</span>
                                  <span className="unconfirmed-count">{group.records.length}</span>
                                </button>
                                {open && (
                                  <ul className="unconfirmed-records">
                                    {group.records.map((record) => (
                                      <li key={record.id}>
                                        <strong>{record.name}</strong>
                                        {(record.village || record.address) && (
                                          <span>
                                            {[record.village, record.address]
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
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {source === "pmgsy" && visiblePmgsyGroups.length === 0 && (
              <p className="unconfirmed-status">No unconfirmed records match that filter.</p>
            )}
            {source === "hospital" && visibleHospitalStates.length === 0 && (
              <p className="unconfirmed-status">No unconfirmed records match that filter.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
