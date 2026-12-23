#!/usr/bin/env python3
"""Extract healthcare elements from a Geofabrik OSM PBF into Overpass-style JSON.

Bulk OpenStreetMap data must not be harvested from the public Overpass
instance, so the India directory is built from Geofabrik zonal extracts
(e.g. https://download.geofabrik.de/asia/india/eastern-zone-latest.osm.pbf)
processed locally with pyosmium:

    py -3.12 -m pip install osmium
    python scripts/extract-osm-healthcare.py <zone.osm.pbf> <zone.json>

Everything tagged healthcare=* (any value; the Node builder keeps only the
supported set and drops unnamed elements) plus amenity=hospital|clinic|
doctors is kept, with an allowlisted tag set. Node coordinates are used
directly; way/relation coordinates are the centroid of their member nodes
(second pass collects only referenced nodes, so memory stays small).
Output matches the {elements:[...]} shape of an Overpass response, which
scripts/build-osm-india-directory.mjs consumes via --input-dir.
"""

import json
import sys

import osmium

ALLOWED_TAGS = {
    "name", "name:en", "healthcare", "amenity",
    "healthcare:speciality", "healthcare:specialty",
    "addr:housenumber", "addr:street", "addr:suburb", "addr:city",
    "addr:town", "addr:village", "addr:postcode", "addr:district",
    "wikidata", "phone", "contact:phone", "website", "contact:website",
}


def is_healthcare(tags) -> bool:
    return "healthcare" in tags or tags.get("amenity") in ("hospital", "clinic", "doctors")


def clean_tags(tags) -> dict:
    cleaned = {}
    for tag in tags:
        if tag.k in ALLOWED_TAGS and tag.v and tag.v.strip():
            cleaned[tag.k] = tag.v.strip()
    return cleaned


class FirstPass(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes = []
        self.ways = []
        self.relations = []
        self.wanted_nodes = set()

    def node(self, obj):
        if is_healthcare(obj.tags):
            self.nodes.append({
                "type": "node", "id": obj.id,
                "lat": obj.location.lat, "lon": obj.location.lon,
                "tags": clean_tags(obj.tags),
            })

    def way(self, obj):
        if is_healthcare(obj.tags):
            refs = [n.ref for n in obj.nodes]
            self.wanted_nodes.update(refs)
            self.ways.append({"type": "way", "id": obj.id, "refs": refs, "tags": clean_tags(obj.tags)})

    def relation(self, obj):
        if is_healthcare(obj.tags):
            refs = [m.ref for m in obj.members if m.type == "n"]
            self.wanted_nodes.update(refs)
            self.relations.append(
                {"type": "relation", "id": obj.id, "refs": refs, "tags": clean_tags(obj.tags)}
            )


class NodeCollector(osmium.SimpleHandler):
    def __init__(self, wanted):
        super().__init__()
        self.wanted = wanted
        self.locations = {}

    def node(self, obj):
        if obj.id in self.wanted:
            self.locations[obj.id] = (obj.location.lat, obj.location.lon)


def with_center(element, locations):
    points = [locations[ref] for ref in element["refs"] if ref in locations]
    refs, tags = element.pop("refs"), element["tags"]
    if not points:
        return None
    element["center"] = {
        "lat": sum(p[0] for p in points) / len(points),
        "lon": sum(p[1] for p in points) / len(points),
    }
    return element


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    source, dest = sys.argv[1], sys.argv[2]

    first = FirstPass()
    first.apply_file(source)
    collector = NodeCollector(first.wanted_nodes)
    collector.apply_file(source)

    elements = list(first.nodes)
    for element in first.ways + first.relations:
        finished = with_center(dict(element), collector.locations)
        if finished:
            elements.append(finished)

    with open(dest, "w", encoding="utf-8") as handle:
        json.dump({"elements": elements}, handle)
    print(f"{dest}: {len(elements)} healthcare elements "
          f"({len(first.nodes)} nodes, {len(first.ways)} ways, {len(first.relations)} relations)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
