# Shiprocket live route comparison — serviceability and quotes

**Date (UTC):** 2026-11-14  
**Run id:** `60a64491`  
**Runner:** `npx tsx scripts/shiprocket-live-two-routes-quote-test.ts`  
**Machine-readable output:** `docs/SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json`

## Safety and assumptions

| Check                        | Result                                         |
| ---------------------------- | ---------------------------------------------- |
| `SHIPROCKET_ENABLED`         | `true`                                         |
| `SHIPROCKET_BOOKING_ENABLED` | `false` (unchanged)                            |
| Provider host                | `apiv2.shiprocket.in` (live)                   |
| Quote HTTP                   | `GET /v1/external/courier/serviceability` only |
| Mutating requests blocked    | 0                                              |
| Stage 2 / booking            | **Not executed**                               |

**Parcel (both routes):** `PARCEL`, **1 kg**, 10×10×10 cm, quantity 1, prepaid (`cod=0` on query).

**Geocoding:** Forward Google Geocode on address text → coordinates; Doot/Shiprocket PINs from **reverse** geocode at those coordinates (no hardcoded postcodes in provider calls).

**Auth:** Existing cached Shiprocket token was reused; no new login audit row for this run (`authAuditIds: []`).

---

## Summary comparison

| Route                                     | Serviceable | Couriers | Cheapest (INR) | ETA (min) | Doot winner (INR)   | Status |
| ----------------------------------------- | ----------- | -------- | -------------- | --------- | ------------------- | ------ |
| Chandigarh Sector 17 → Panchkula Sector 8 | Yes         | 1        | **121**        | 14        | **121** (score 100) | OK     |
| Mohali Sector 70 → Chandigarh Sector 22   | Yes         | 1        | **105**        | 14        | **105** (score 100) | OK     |

Both routes returned a single option (**Shiprocket Quick**). Cheapest eligible and Doot orchestration winner coincide (only one candidate).

---

## Route 1 — Chandigarh Sector 17 → Panchkula Sector 8

**Correlation id:** `shiprocket-two-routes-60a64491-chd17-pkl08`

### Resolved addresses

| Leg    | Input query                         | Forward (Google)                                             | Reverse PIN | Reverse city / state    |
| ------ | ----------------------------------- | ------------------------------------------------------------ | ----------- | ----------------------- |
| Pickup | Sector 17, Chandigarh, India        | 30.741052, 76.779015 — “Sector 17, Chandigarh, India”        | **160017**  | Chandigarh / Chandigarh |
| Drop   | Sector 8, Panchkula, Haryana, India | 30.699642, 76.844708 — “Sector 8, Panchkula, Haryana, India” | **134109**  | Panchkula / Haryana     |

**Location validation:** Passed (city + sector checks on forward/reverse text).

**PINs sent to Shiprocket:** pickup `160017`, delivery `134109`.

### Courier options (normalized)

| Courier          | Quote (INR) | ETA (min) | Provider quote id  | Eligible |
| ---------------- | ----------: | --------: | ------------------ | -------- |
| Shiprocket Quick |         121 |        14 | Shiprocket Quick-0 | Yes      |

### Pricing and orchestration

|                            | Value                                                      |
| -------------------------- | ---------------------------------------------------------- |
| **Cheapest eligible**      | INR **121**, Shiprocket Quick, 14 min                      |
| **Doot winner**            | INR **121**, Shiprocket Quick, orchestration score **100** |
| **Probe quote**            | Available, INR 121, 14 min                                 |
| **Orchestration eligible** | Yes                                                        |

### Provider audit (`ProviderApiCall`)

| Audit id                               | Operation           | Method | HTTP | Path                                  |
| -------------------------------------- | ------------------- | ------ | ---- | ------------------------------------- |
| `0f67afd2-3231-4158-9368-43a62c487414` | checkServiceability | GET    | 200  | `/v1/external/courier/serviceability` |
| `b629f483-01d6-4ffd-9fe1-7d088e472224` | checkServiceability | GET    | 200  | `/v1/external/courier/serviceability` |

**Sanitized provider response (sample, audit `0f67afd2-…`):** `status: true`, one rate entry: `courier_name` “Shiprocket Quick”, `rates` 121, `distance` 9.57 km, `etd_hours` 1, `etd` “Nov 14, 2026”. Full copy in JSON artifact.

### Errors

None.

---

## Route 2 — Mohali Sector 70 → Chandigarh Sector 22

**Correlation id:** `shiprocket-two-routes-60a64491-moh70-chd22`

### Resolved addresses

| Leg    | Input query                      | Forward (Google)                                                                     | Reverse PIN | Reverse city / state                         |
| ------ | -------------------------------- | ------------------------------------------------------------------------------------ | ----------- | -------------------------------------------- |
| Pickup | Sector 70, Mohali, Punjab, India | 30.696131, 76.715849 — “Sector 70, Sahibzada Ajit Singh Nagar, Punjab 160071, India” | **160071**  | Sahibzada Ajit Singh Nagar (Mohali) / Punjab |
| Drop   | Sector 22, Chandigarh, India     | 30.732039, 76.772633 — “Sector 22, Chandigarh, India”                                | **160022**  | Chandigarh / Chandigarh                      |

**Location validation:** Passed (`mohali` accepted via “Sahibzada Ajit Singh Nagar” + sector 70 in formatted address).

**PINs sent to Shiprocket:** pickup `160071`, delivery `160022`.

### Courier options (normalized)

| Courier          | Quote (INR) | ETA (min) | Provider quote id  | Eligible |
| ---------------- | ----------: | --------: | ------------------ | -------- |
| Shiprocket Quick |         105 |        14 | Shiprocket Quick-0 | Yes      |

### Pricing and orchestration

|                            | Value                                                      |
| -------------------------- | ---------------------------------------------------------- |
| **Cheapest eligible**      | INR **105**, Shiprocket Quick, 14 min                      |
| **Doot winner**            | INR **105**, Shiprocket Quick, orchestration score **100** |
| **Probe quote**            | Available, INR 105, 14 min                                 |
| **Orchestration eligible** | Yes                                                        |

### Provider audit (`ProviderApiCall`)

| Audit id                               | Operation           | Method | HTTP | Path                                  |
| -------------------------------------- | ------------------- | ------ | ---- | ------------------------------------- |
| `af755cd3-e762-4129-9f74-27855e8e8ff5` | checkServiceability | GET    | 200  | `/v1/external/courier/serviceability` |
| `032ab4bb-a100-4db4-80e8-535fb90bbdf3` | checkServiceability | GET    | 200  | `/v1/external/courier/serviceability` |

**Sanitized provider response (sample, audit `af755cd3-…`):** `status: true`, `rates` 105, `distance` 7.27 km, `courier_name` “Shiprocket Quick”. Full copy in JSON artifact.

### Errors

None.

---

## Cross-route notes

1. Each route triggered **two** serviceability GETs (`fetchRates` + `probeQuote`), both audited.
2. Provider returned **one** hyperlocal courier per route; no multi-courier competition on these lanes at test time.
3. ETA normalization in Doot reports **14 minutes**; provider payload also includes `etd_hours: 1` and calendar `etd` string.
4. No orders, AWB, pickup, cancel, or wallet-changing calls were made.

## Stopping point

**Stage 2 not authorized.** Do not enable booking or run lifecycle order creation without explicit approval.
