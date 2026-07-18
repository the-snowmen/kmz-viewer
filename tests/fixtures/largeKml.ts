export function generatePointKml(count: number): string {
  const rows = new Array<string>(count);
  for (let index = 0; index < count; index += 1) {
    rows[index] = `<Placemark id="p-${index}"><name>Point ${index}</name><ExtendedData><Data name="group"><value>${index % 10}</value></Data></ExtendedData><Point><coordinates>${-120 + (index % 1000) * 0.001},${30 + (index % 500) * 0.001}</coordinates></Point></Placemark>`;
  }
  return `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${count} points</name>${rows.join('')}</Document></kml>`;
}

export function generateMixedKml(count: number): string {
  const rows = new Array<string>(count);
  for (let index = 0; index < count; index += 1) {
    const lon = -120 + (index % 1000) * 0.001;
    const lat = 30 + (index % 500) * 0.001;
    let geometry: string;
    if (index % 5 === 0) {
      geometry = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${lon},${lat} ${lon + 0.001},${lat} ${lon + 0.001},${lat + 0.001} ${lon},${lat + 0.001} ${lon},${lat}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
    } else if (index % 5 === 1) {
      geometry = `<LineString><coordinates>${lon},${lat} ${lon + 0.01},${lat + 0.01}</coordinates></LineString>`;
    } else {
      geometry = `<Point><coordinates>${lon},${lat}</coordinates></Point>`;
    }
    rows[index] = `<Placemark id="m-${index}"><name>Feature ${index}</name>${geometry}</Placemark>`;
  }
  return `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${count} mixed features</name>${rows.join('')}</Document></kml>`;
}
