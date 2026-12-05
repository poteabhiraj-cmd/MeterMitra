export interface LatLng {
  lat: number;
  lng: number;
}

export const PUNE_PCMC_BOUNDS = {
  minLat: 18.3,
  maxLat: 18.75,
  minLng: 73.65,
  maxLng: 74.15,
} as const;

export function isInsidePunePcmc(lat: number, lng: number): boolean {
  return (
    lat >= PUNE_PCMC_BOUNDS.minLat &&
    lat <= PUNE_PCMC_BOUNDS.maxLat &&
    lng >= PUNE_PCMC_BOUNDS.minLng &&
    lng <= PUNE_PCMC_BOUNDS.maxLng
  );
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function encodePolyline(points: LatLng[]): string {
  let prevLat = 0;
  let prevLng = 0;
  let output = '';

  const encodeValue = (v: number) => {
    let val = v < 0 ? ~(v << 1) : v << 1;
    let str = '';
    while (val >= 0x20) {
      str += String.fromCharCode((0x20 | (val & 0x1f)) + 63);
      val >>= 5;
    }
    str += String.fromCharCode(val + 63);
    return str;
  };

  for (const pt of points) {
    const lat = Math.round(pt.lat * 1e5);
    const lng = Math.round(pt.lng * 1e5);
    output += encodeValue(lat - prevLat);
    output += encodeValue(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return output;
}

export const PUNE_LANDMARKS: { label: string; lat: number; lng: number }[] = [
  { label: 'FC Road, Shivajinagar', lat: 18.5226, lng: 73.8414 },
  { label: 'Swargate Bus Stand, Pune', lat: 18.5018, lng: 73.8636 },
  { label: 'Shivajinagar Metro, Pune', lat: 18.5308, lng: 73.8475 },
  { label: 'Civil Court Metro, Pune', lat: 18.5236, lng: 73.8548 },
  { label: 'PCMC Bhavan, Pimpri-Chinchwad', lat: 18.6279, lng: 73.8031 },
  { label: 'Pune Railway Station', lat: 18.5289, lng: 73.8744 },
  { label: 'Vanaz Metro, Kothrud', lat: 18.5089, lng: 73.8041 },
  { label: 'Ramwadi Metro, Nagar Road', lat: 18.5529, lng: 73.9096 },
  { label: 'Nal Stop Metro, Erandwane', lat: 18.5112, lng: 73.8295 },
  { label: 'Mandai Metro, Kasba Peth', lat: 18.5125, lng: 73.8562 },
];
