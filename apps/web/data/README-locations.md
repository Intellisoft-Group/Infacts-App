# India locations

Infacts stores places in Postgres (`Location`). The Reader never downloads the full catalog.

**Enum:** `LOCALITY` (API/DB). **UI label:** Town/Village.  
**News hierarchy:** `State › District › Mandal › Town/Village` (PIN is search-only).

## One-shot import (VPS / local) — wipe + full rebuild

Long-running (LGD villages alone are hundreds of thousands of rows). Use `tmux` or `screen` on the VPS.

```bash
cd /var/www/infacts && git pull
cd apps/web && npm ci && npx prisma db push
# Recommended with wipe+full so posts aren’t pointing at deleted places:
npm run db:reset-articles -- --apply
npm run db:import-places-all -- --fresh
npm run build && pm2 restart infacts-web --update-env
```

`db:import-places-all -- --fresh` wipes every `Location` row then rebuilds (includes LGD villages + dedupe). Do **not** run without `--fresh` for a full hierarchy rebuild.

Or wipe places only (stories kept, their `locationId` cleared):

```bash
npm run db:wipe-places            # dry-run
npm run db:wipe-places -- --apply
npm run db:import-places-all -- --fresh
```

### Pipeline order

1. **`db:wipe-places`** — only when `--fresh`
2. **`db:import-india`** — states + districts + GeoNames localities
3. **`db:import-mandals`** — LGD sub-districts as **MANDAL** + reparent localities under mandals
4. **`db:import-villages`** — LGD villages as **LOCALITY** under the matching mandal
5. **`db:import-pincodes`** — India Post PIN offices as searchable **LOCALITY** + **PINCODE** rows
6. **`db:import-mandals`** again — reparent PIN localities off district fallbacks
7. **`db:bind-oneindia-locations`** — attach OneIndia state/city desks to Location ids
8. **`db:dedupe-towns -- --apply`** — merge LOCALITY spelling clusters
9. Prints counts by level

### Expected scale (approx.)

| Level | Rough count |
|-------|-------------|
| STATE | ~36 |
| DISTRICT | ~700+ |
| MANDAL | ~6k–7k (LGD sub-districts + district fallbacks) |
| LOCALITY | hundreds of thousands (LGD villages + GeoNames + PIN offices), each under a mandal |
| PINCODE | ~100k+ (search/GPS only — never a news place) |

## Individual scripts

```bash
npm run db:import-india                 # states + districts + GeoNames
npm run db:import-india -- --admin-only # hierarchy only
npm run db:import-mandals               # LGD mandals + reparent localities
npm run db:import-villages              # LGD villages → LOCALITY
npm run db:import-pincodes              # PIN localities + PINCODE rows
npm run db:bind-oneindia-locations      # desk feed → Location
```

## Sources

- **States/districts:** [Indian-States-And-Districts](https://github.com/sab99r/Indian-States-And-Districts)
- **Mandals / sub-districts:** [LGD](https://github.com/planemad/india-local-government-directory) (`3-subdistrict.csv`)
- **Villages:** same LGD repo (`4-village.csv.zip`) → `LOCALITY` with `externalCode` `in:lgd-village:{code}`
- **Towns + coordinates:** [GeoNames IN](https://download.geonames.org/export/dump/IN.zip) (populated places)
- **PIN localities:** [pincodes-india CSV](https://github.com/dropdevrahul/pincodes-india) (Latin office names → LOCALITY + PINCODE)
- Idempotent via `externalCode`
- Creates `pg_trgm` indexes when permitted

Caches under `data/cache/` (large GeoNames / CSV files; keep out of git if needed).

## Enum rename note

Schema uses `LocationLevel.LOCALITY` (replaces `TOWN`). On an existing DB before wipe:

```sql
-- If enum still has TOWN (pre-rebuild):
ALTER TYPE "LocationLevel" RENAME VALUE 'TOWN' TO 'LOCALITY';
```

Prefer wipe + `npx prisma db push` for the full rebuild path.

## Runtime

- **News places:** `STATE → DISTRICT → MANDAL → LOCALITY` only. Feed ranks exact → reverse tree → national.
- **PINCODE:** search/GPS lookup only — never stored as reader/story place (`newsPlaceId` / `resolveNewsPlaceId`).
- Browse: `GET /api/v1/locations` · `?parentId=` (exact children) · optional `level=MANDAL|LOCALITY|…`
- Desk town/village search: **mandal `parentId` only** — localities are never listed under a district
- Reader: search/PIN/GPS; PIN resolves to a news place before save
