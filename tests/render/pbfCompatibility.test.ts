import { describe, expect, it } from 'vitest';
import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import Pbf from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import { parseKml } from '../../src/parser/parseKml.ts';
import { documentToGeoJSON } from '../../src/render/maplibre/toGeoJSON.ts';

describe('MapLibre vector-tile compatibility', () => {
  it('round-trips point render data through the same PBF stack', () => {
    const document = parseKml(`<kml>
      <Placemark><Point><coordinates>-96.8,32.8,0</coordinates></Point></Placemark>
      <Placemark><Point><coordinates>-96.7,32.7,0</coordinates></Point></Placemark>
    </kml>`);
    const points = documentToGeoJSON(document).points;
    const index = new GeoJSONVT(points, {});
    let decodedFeatures = 0;
    for (let zoom = 0; zoom <= 14; zoom += 1) {
      const scale = 2 ** zoom;
      const x = Math.floor((-96.75 + 180) / 360 * scale);
      const latitude = 32.75 * Math.PI / 180;
      const y = Math.floor((1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2 * scale);
      const tile = index.getTile(zoom, x, y);
      if (!tile) continue;
      const bytes = fromGeojsonVt({ points: tile });
      const decoded = new VectorTile(new Pbf(bytes));
      const layer = decoded.layers.points;
      if (!layer || layer.length === 0) continue;
      decodedFeatures += layer.length;
      expect(layer.feature(0).properties.featureId).toBeTruthy();
    }
    expect(decodedFeatures).toBeGreaterThan(2);
  });
});
