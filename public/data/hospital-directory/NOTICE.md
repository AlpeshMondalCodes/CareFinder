# National Hospital Directory data notice

Source: [data.gov.in National Hospital Directory](https://www.data.gov.in/resource/national-hospital-directory-geo-code-and-additional-parameters-updated-till-last-month)
Credit: data.gov.in National Hospital Directory
Licence: GODL-India (https://www.data.gov.in/terms-of-use)
Retrieved: 2026-12-23T02:52:49.949Z

Licensed under the Government Open Data License - India (GODL-India) as stated in the data.gov.in Terms of Use (accessed 2026-12-23). The resource's own license metadata field is blank; attribution is retained as required by GODL-India.

Published fields: facility name, broad category, sanitized address, district (and village where present), public facility phone number where the source lists one, and coordinates only when the point is confirmed against the reported state/district and is not a shared placeholder. Records without a confirmed point omit coordinates and are marked `"locationConfirmed": false`; the app labels them "location unconfirmed", shows no distance and excludes them from radius results. Emails, websites, named contacts, nodal-person numbers, staffing, bed counts and registration identifiers are excluded.

## Processing diagnostics

- Source rows: 30273; retained: 30261; duplicates removed: 12
- Location confirmed: 5477; location unconfirmed: 24784
- Missing coordinates in source: 19601; shared/placeholder coordinates rejected: 4333
- Rejected by 2011 district-boundary validation: outside boundaries 76, state mismatch 448, district mismatch 333
- Literal backslash-n/t/r sequences cleaned in text fields: 175; public facility phones retained: 1810

Coverage limits: the source has no rows for Delhi or Ladakh, and rows for several states carry no coordinates at all. State layers with no confirmed points have a null bounding box and are never loaded for radius searches. The source is an older facility directory; a listed facility is not proof that it is currently open.

| State layer | Records | Confirmed location | Location unconfirmed | Retrieved |
|---|---:|---:|---:|---|
| Hospital directory - Andaman and Nicobar Islands | 5 | 0 | 5 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Andhra Pradesh | 1380 | 431 | 949 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Arunachal Pradesh | 10 | 3 | 7 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Assam | 183 | 55 | 128 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Bihar | 1039 | 262 | 777 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Chandigarh | 59 | 23 | 36 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Chhattisgarh | 445 | 102 | 343 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Dadra and Nagar Haveli | 18 | 0 | 18 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Daman and Diu | 5 | 4 | 1 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Goa | 84 | 14 | 70 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Gujarat | 3806 | 647 | 3159 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Haryana | 1666 | 379 | 1287 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Himachal Pradesh | 481 | 184 | 297 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Jammu and Kashmir | 96 | 20 | 76 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Jharkhand | 478 | 166 | 312 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Karnataka | 2226 | 909 | 1317 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Kerala | 890 | 381 | 509 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Lakshadweep | 1 | 0 | 1 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Madhya Pradesh | 898 | 351 | 547 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Maharashtra | 4806 | 1546 | 3260 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Manipur | 19 | 0 | 19 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Meghalaya | 62 | 0 | 62 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Mizoram | 86 | 0 | 86 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Nagaland | 14 | 0 | 14 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Odisha | 718 | 0 | 718 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Puducherry | 47 | 0 | 47 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Punjab | 1201 | 0 | 1201 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Rajasthan | 1209 | 0 | 1209 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Sikkim | 2 | 0 | 2 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Tamil Nadu | 2399 | 0 | 2399 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Telangana | 1175 | 0 | 1175 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Tripura | 41 | 0 | 41 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Uttar Pradesh | 3157 | 0 | 3157 | 2026-12-23T02:52:49.949Z |
| Hospital directory - Uttarakhand | 390 | 0 | 390 | 2026-12-23T02:52:49.949Z |
| Hospital directory - West Bengal | 1165 | 0 | 1165 | 2026-12-23T02:52:49.949Z |

Policy: https://www.data.gov.in/terms-of-use
