# Approximate pincode zone notice

The files in `public/data/pincode/` are derived from the India Post pincode boundary GeoJSON published on data.gov.in.

- Original source: https://www.data.gov.in/catalog/all-india-pincode-boundary-geo-json
- Working mirror used for the download: https://github.com/purushottammohanty/indiapost-gis (cleaned boundary GeoJSON)
- Licence: Government Open Data License - India (GODL-India), https://www.data.gov.in/terms-of-use
- Attribution: India Post pincode boundaries via data.gov.in
- Downloaded: 2026-12-23

Processing: only pincodes referenced by location-unconfirmed records are kept, rings are simplified, and files are split by the Census 2011 district containing each pincode centroid. These are approximate zones, not facility locations. No facility pin, distance or directions are derived from them.

District reference points come from DataMeet Census 2011 boundaries (CC BY 4.0); see `public/data/reference/NOTICE.md`.
