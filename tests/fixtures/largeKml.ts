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

/**
 * Repeatable pseudo-random numbers in [0, 1), so every run builds the same
 * file and benchmark results can be compared between commits.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Long wandering lines: the coordinate-heavy case (GPS tracks, routes). */
export function generateLineKml(lines: number, coordinatesPerLine: number): string {
  const random = seededRandom(20261204);
  const rows = new Array<string>(lines);
  for (let index = 0; index < lines; index += 1) {
    let lon = -97 + random();
    let lat = 32 + random();
    const coordinates = new Array<string>(coordinatesPerLine);
    for (let point = 0; point < coordinatesPerLine; point += 1) {
      lon += (random() - 0.5) * 0.001;
      lat += (random() - 0.5) * 0.001;
      coordinates[point] = `${lon.toFixed(7)},${lat.toFixed(7)},0`;
    }
    rows[index] = `<Placemark id="l-${index}"><name>Line ${index}</name><LineString><coordinates>${coordinates.join(' ')}</coordinates></LineString></Placemark>`;
  }
  return `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${lines} lines</name>${rows.join('')}</Document></kml>`;
}

/** Many-sided polygons, every fourth one with a hole (parcels, zones). */
export function generatePolygonKml(polygons: number, verticesPerRing: number): string {
  const random = seededRandom(20261205);
  const ring = (lon: number, lat: number, radius: number): string => {
    const coordinates = new Array<string>(verticesPerRing + 1);
    for (let vertex = 0; vertex < verticesPerRing; vertex += 1) {
      const angle = (vertex / verticesPerRing) * Math.PI * 2;
      coordinates[vertex] = `${(lon + Math.cos(angle) * radius).toFixed(7)},${(lat + Math.sin(angle) * radius).toFixed(7)},0`;
    }
    coordinates[verticesPerRing] = coordinates[0]!;
    return coordinates.join(' ');
  };
  const rows = new Array<string>(polygons);
  for (let index = 0; index < polygons; index += 1) {
    const lon = -97 + random();
    const lat = 32 + random();
    const radius = 0.0005 + random() * 0.002;
    const hole = index % 4 === 0
      ? `<innerBoundaryIs><LinearRing><coordinates>${ring(lon, lat, radius / 2)}</coordinates></LinearRing></innerBoundaryIs>`
      : '';
    rows[index] = `<Placemark id="g-${index}"><name>Polygon ${index}</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring(lon, lat, radius)}</coordinates></LinearRing></outerBoundaryIs>${hole}</Polygon></Placemark>`;
  }
  return `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${polygons} polygons</name>${rows.join('')}</Document></kml>`;
}
