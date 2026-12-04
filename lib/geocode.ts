const ARCGIS_FIND = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/find';
const NWS_POINTS = 'https://api.weather.gov/points';
const USER_AGENT = '(weatherstar-installer, https://github.com/ryan-warner/weatherstar)';

export interface Place {
	name: string;
	lat: number;
	lon: number;
	kind: string;
}

export interface NwsPoint {
	city: string;
	state: string;
	office: string;
	radar: string;
	timeZone: string;
}

export const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

export async function searchPlaces(query: string): Promise<Place[]> {
	const url = `${ARCGIS_FIND}?${new URLSearchParams({
		text: query,
		f: 'json',
		maxLocations: '8',
		outFields: 'Match_addr,Addr_type',
	})}`;
	const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
	if (!res.ok) throw new Error(`ArcGIS answered ${res.status}`);
	const data = (await res.json()) as {
		locations?: { name?: string; feature?: { geometry?: { x: number; y: number }; attributes?: { Addr_type?: string } } }[];
	};
	return (data.locations ?? []).flatMap((location) => {
		const geometry = location.feature?.geometry;
		if (!geometry) return [];
		return [{
			name: location.name ?? query,
			lat: geometry.y,
			lon: geometry.x,
			kind: location.feature?.attributes?.Addr_type ?? '',
		}];
	});
}

export async function nwsPoint(lat: number, lon: number): Promise<NwsPoint | null> {
	const res = await fetch(`${NWS_POINTS}/${round4(lat)},${round4(lon)}`, {
		headers: { 'User-Agent': USER_AGENT, Accept: 'application/geo+json' },
		signal: AbortSignal.timeout(15000),
	});
	if (!res.ok) return null;
	const data = (await res.json()) as {
		properties?: { forecastOffice?: string; radarStation?: string; timeZone?: string; relativeLocation?: { properties?: { city?: string; state?: string } } };
	};
	const location = data.properties?.relativeLocation?.properties;
	if (!location?.city) return null;
	const props = data.properties!;
	return {
		city: location.city,
		state: location.state ?? '',
		office: props.forecastOffice?.split('/').pop() ?? '?',
		radar: props.radarStation ?? '?',
		timeZone: props.timeZone ?? '',
	};
}
