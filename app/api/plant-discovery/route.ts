import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const revalidate = 3600;

const NIGERIAN_STATES = new Set([
  'Abia State', 'Adamawa State', 'Akwa Ibom State', 'Anambra State', 'Bauchi State',
  'Bayelsa State', 'Benue State', 'Borno State', 'Cross River State', 'Delta State',
  'Ebonyi State', 'Edo State', 'Ekiti State', 'Enugu State', 'Federal Capital Territory',
  'Gombe State', 'Imo State', 'Jigawa State', 'Kaduna State', 'Kano State',
  'Katsina State', 'Kebbi State', 'Kogi State', 'Kwara State', 'Lagos State',
  'Nasarawa State', 'Niger State', 'Ogun State', 'Ondo State', 'Osun State',
  'Oyo State', 'Plateau State', 'Rivers State', 'Sokoto State', 'Taraba State',
  'Yobe State', 'Zamfara State',
]);

type OverpassElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function classify(tags: Record<string, string>) {
  const text = [tags.name, tags.industrial, tags.shop, tags.amenity, tags['fuel:lpg']].join(' ').toLowerCase();
  if (/terminal|depot|tank farm|storage/.test(text)) return 'LPG depot / terminal';
  if (/processing|production|industrial/.test(text)) return 'LPG processing / production lead';
  if (/distribut|supplier|wholesale/.test(text)) return 'LPG supplier / distributor lead';
  return 'Possible LPG refill / gas business';
}

export async function GET(request: NextRequest) {
  const state = (request.nextUrl.searchParams.get('state') || '').trim();
  if (!NIGERIAN_STATES.has(state)) {
    return NextResponse.json({ error: 'Choose a valid Nigerian state or the FCT.' }, { status: 400 });
  }

  const areaName = state.replace(/\\/g, '').replace(/"/g, '');
  const query = `[out:json][timeout:20];
area["name"="${areaName}"]["admin_level"="4"]->.ogasState;
(
  nwr(area.ogasState)["fuel:lpg"~"yes|true|designated",i];
  nwr(area.ogasState)["name"~"lpg|liquefied petroleum|cooking gas|gas plant|gas depot|gas terminal|gas filling|gas refill",i];
);
out center tags 120;`;

  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: new URLSearchParams({ data: query }).toString(),
      signal: AbortSignal.timeout(25000),
      next: { revalidate: 3600 },
    });
    if (!response.ok) {
      return NextResponse.json({ error: 'The public map service is temporarily unavailable. Please try again shortly.' }, { status: 503 });
    }
    const payload = await response.json() as { elements?: OverpassElement[] };
    const seen = new Set<string>();
    const businesses = (payload.elements || []).flatMap((element) => {
      const tags = element.tags || {};
      const name = (tags.name || tags.operator || '').trim();
      const lat = element.lat ?? element.center?.lat;
      const lon = element.lon ?? element.center?.lon;
      if (!name || typeof lat !== 'number' || typeof lon !== 'number') return [];
      const id = `${element.type}-${element.id}`;
      if (seen.has(id)) return [];
      seen.add(id);
      const address = [
        tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'],
        tags['addr:city'] || tags['addr:town'] || tags['addr:village'], state, 'Nigeria',
      ].filter(Boolean).join(', ');
      return [{
        id,
        name,
        address: address || state + ', Nigeria',
        state,
        latitude: lat,
        longitude: lon,
        category: classify(tags),
        source: 'OpenStreetMap',
        sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        verificationStatus: 'unverified_map_lead',
        canReceiveOrders: false,
      }];
    });
    return NextResponse.json({
      state,
      count: businesses.length,
      businesses,
      attribution: '© OpenStreetMap contributors',
      notice: 'Map listings are discovery leads only. OGas has not verified facility identity, licensing, ownership, operating status, stock or prices.',
    }, { headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
  } catch (error) {
    console.error('OSM LPG discovery failed:', error);
    return NextResponse.json({ error: 'Plant discovery timed out or is temporarily unavailable. Please try again.' }, { status: 503 });
  }
}
