# SRS §9 — API verification (Member 2 / Lane B)

Sasipreetam Sajja · 2026-11-27 · Documentation review, no live account/API calls.

| Item | Documentation finding | Remaining action |
| --- | --- | --- |
| Quota | 100 search calls/day separate from 10,000 general units/day; 1 per list, 50 per playlist write; midnight Pacific reset | Owner verifies actual Cloud Console project quota |
| OAuth | Public reads use API key; readonly for account reads per SRS; force-ssl accepted for both playlist writes; desktop incremental auth unsupported | Lane C tests actual account read scopes and full reauthorization, with test account |
| Retention | Non-authorized API data limited to necessary storage and at most 30 calendar days; refresh/delete after limit | Use 15-minute memory-only public cache; no account persistence; review user-data deletion path |
| Similarity and analytics | Developer Policies III.E.4.h prohibits replacing API data and creating derived data or metrics; disclosure covers information not based on API data | Implement FR-02/03 discovery using literal shared-word ordering without numerical scores; TF-IDF/cosine on synthetic fixtures only. Keep API metadata unchanged. This selection-only interpretation is not formal approval; if incompatible, use native search ordering and raise the SRS comparison limitation. No analytics amendment assumed. |

## Evidence

- [Google quota calculator](https://developers.google.com/youtube/data/determine_quota_cost), updated 2026-11-12; accessed 2026-11-27.
- [YouTube authorization guide](https://developers.google.com/youtube/data/guides/authentication), [desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [playlists.insert](https://developers.google.com/youtube/data/reference/rest/v3/playlists/insert), [playlistItems.insert](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/insert); accessed 2026-11-27.
- [YouTube Developer Policies](https://developers.google.com/youtube/terms/developer-policies), III.E.4.d–h; accessed 2026-11-27. User deletion requests for stored related data must be fulfilled promptly and within seven calendar days under III.E.4.g. Coordinate with Lane C; no claim of full compliance certification.

## Conclusion

SRS quota assumptions match current documented defaults. The scope choice for write calls is supported by method docs; exact account-read behavior remains untested. The retention design is deliberately stricter than the public-data maximum. The authoritative submitted SRS is unchanged; this record documents findings and outstanding verification rather than falsely closing §9.
