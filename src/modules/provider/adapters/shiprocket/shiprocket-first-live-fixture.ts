/**
 * Mohali Sector 70 → Chandigarh Sector 22 fixture (from SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json).
 * Coordinates and PINs are historical evidence — preflight must re-quote at runtime.
 */
export const SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 = {
  id: "moh70-chd22",
  label: "Mohali Sector 70 → Chandigarh Sector 22",
  pickup: {
    query: "Sector 70, Mohali, Punjab, India",
    latitude: 30.6961314,
    longitude: 76.7158492,
    addressText: "Mohali Sector 70, Sahibzada Ajit Singh Nagar, Punjab 160071, India",
    postalCode: "160071",
    city: "Sahibzada Ajit Singh Nagar",
    state: "Punjab",
  },
  drop: {
    query: "Sector 22, Chandigarh, India",
    latitude: 30.7320385,
    longitude: 76.77263339999999,
    addressText: "Chandigarh Sector 22, Chandigarh 160022, India",
    postalCode: "160022",
    city: "Chandigarh",
    state: "Chandigarh",
  },
  parcel: {
    /** Provider contract uses OTHER; 1 kg parcel dimensions for the live test. */
    packageType: "OTHER" as const,
    weightKg: 1,
    lengthCm: 10,
    widthCm: 10,
    heightCm: 10,
    quantity: 1,
  },
} as const;
