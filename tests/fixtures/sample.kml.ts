/** A hand-written KML string exercising the features the parser must preserve. */
export const SAMPLE_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document id="doc1">
    <name>Sample</name>
    <Style id="redLine">
      <LineStyle><color>ff0000ff</color><width>4</width></LineStyle>
      <PolyStyle><color>7f0000ff</color><fill>1</fill><outline>1</outline></PolyStyle>
    </Style>
    <Style id="highlightLine">
      <LineStyle><color>ff00ffff</color><width>6</width></LineStyle>
    </Style>
    <StyleMap id="lineMap">
      <Pair><key>normal</key><styleUrl>#redLine</styleUrl></Pair>
      <Pair><key>highlight</key><styleUrl>#highlightLine</styleUrl></Pair>
    </StyleMap>

    <Folder>
      <name>Points</name>
      <open>1</open>
      <Placemark id="p1">
        <name>Origin</name>
        <description><![CDATA[<b>Hello</b>]]></description>
        <Point><coordinates>-122.4,37.8,0</coordinates></Point>
        <ExtendedData>
          <Data name="type"><value>hq</value></Data>
        </ExtendedData>
      </Placemark>
    </Folder>

    <Folder>
      <name>Shapes</name>
      <Placemark>
        <name>Path</name>
        <styleUrl>#lineMap</styleUrl>
        <LineString><coordinates>-1,0 0,1 1,0</coordinates></LineString>
      </Placemark>
      <Placemark>
        <name>Area</name>
        <styleUrl>#redLine</styleUrl>
        <Polygon>
          <outerBoundaryIs><LinearRing>
            <coordinates>0,0 2,0 2,2 0,2</coordinates>
          </LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>
      <Placemark>
        <name>Cluster</name>
        <MultiGeometry>
          <Point><coordinates>5,5</coordinates></Point>
          <Point><coordinates>6,6</coordinates></Point>
        </MultiGeometry>
      </Placemark>
    </Folder>

    <GroundOverlay>
      <name>Overlay</name>
      <Icon><href>files/overlay.png</href></Icon>
      <LatLonBox>
        <north>10</north><south>0</south><east>10</east><west>0</west>
        <rotation>0</rotation>
      </LatLonBox>
    </GroundOverlay>

    <ScreenOverlay id="legend1">
      <name>Sales legend</name>
      <Icon><href>files/legend.png</href></Icon>
      <overlayXY x="0" y="0" xunits="fraction" yunits="fraction"/>
      <screenXY x="0.98" y="0.04" xunits="fraction" yunits="fraction"/>
    </ScreenOverlay>

    <NetworkLink><name>remote</name><Link><href>http://x/y.kml</href></Link></NetworkLink>
  </Document>
</kml>`;
