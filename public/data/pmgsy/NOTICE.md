# PMGSY Rural Facilities notice

The files in `public/data/pmgsy/india-directory/` are derived from the PMGSY Rural Facilities dataset, Ministry of Rural Development, 2020.

- Source repository: https://github.com/pratapvardhan/rural-facilities-pmgsy (cleaned state CSV files; original portal http://omms.nic.in)
- Licence: Government Open Data License - India (GODL-India), as stated by the source repository; data.gov.in Terms of Use: https://www.data.gov.in/terms-of-use
- Data date: 2020-12-21 (downloaded 2026-12-23)
- Attribution: PMGSY Rural Facilities Dataset, Ministry of Rural Development 2020

Only rows in the `Medical` facility category with the subcategories `Primary Health Centre`, `Community Health Centre` and `Bedded Hospital` are imported. `Veterinary Hospital` rows are excluded, and names that clearly describe non-health places (veterinary/animal, school, bank, panchayat office, market, bus stand) are removed after review; medical colleges and mixed health names are retained.

Coordinates are validated against the DataMeet Census 2011 district reference (CC BY 4.0). Records whose point cannot be confirmed are kept in `unconfirmed.json` with their reported state and district, but without coordinates, distance or a map pin. The same by-district browser also lists location-unconfirmed National Hospital Directory rows, loaded one state at a time.
