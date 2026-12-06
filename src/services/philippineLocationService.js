const API = 'https://psgc.gitlab.io/api';

async function getLocations(path, signal) {
  const response = await fetch(`${API}/${path}/`, { signal });
  if (!response.ok) throw new Error('Unable to load Philippine locations.');
  return response.json();
}

export async function listProvinces(signal) {
  const provinces = await getLocations('provinces', signal);
  return [
    ...provinces.map((item) => ({ code: item.code, name: item.name, parentType: 'province' })),
    { code: '130000000', name: 'Metro Manila (NCR)', parentType: 'region' },
  ].sort((a, b) => a.name.localeCompare(b.name));
}

export async function listCities(parent, signal) {
  const path = parent.parentType === 'region'
    ? `regions/${parent.code}/cities-municipalities`
    : `provinces/${parent.code}/cities-municipalities`;
  const locations = await getLocations(path, signal);
  return locations.map(({ code, name }) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listBarangays(cityCode, signal) {
  const locations = await getLocations(`cities-municipalities/${cityCode}/barangays`, signal);
  return locations.map(({ code, name }) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));
}