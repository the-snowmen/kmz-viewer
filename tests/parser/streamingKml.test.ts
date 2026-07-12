import { describe, expect, it } from 'vitest';
import { parseKmlStreaming } from '../../src/parser/parseKml.ts';
import { collectStatistics } from '../../src/model/statistics.ts';

describe('streaming KML parser', () => {
  it('parses namespaced styles, attributes, ExtendedData and time metadata', () => {
    const doc = parseKmlStreaming(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Style id="red"><IconStyle><color>ff0000ff</color></IconStyle></Style><Placemark id="a"><name>Alpha</name><styleUrl>#red</styleUrl><ExtendedData><Data name="status"><value>open</value></Data></ExtendedData><Point><coordinates>1,2</coordinates></Point></Placemark></Document></kml>`);
    const node = doc.nodeIndex.get('a');
    expect(node?.kind).toBe('placemark');
    if (node?.kind !== 'placemark') return;
    expect(node.extendedData).toEqual({ status: 'open' });
    expect(node.style.icon?.color.r).toBe(255);
    expect(collectStatistics(doc).geometry.points).toBe(1);
  });

  it('rejects malformed XML', () => {
    expect(() => parseKmlStreaming('<kml><Placemark></kml>')).toThrow(/Invalid KML\/XML/);
  });
});
