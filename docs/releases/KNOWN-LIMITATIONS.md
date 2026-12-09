# Known limitations — 0.7.10

Each line is a limitation a user or operator can run into. Classification follows the
directive's blocker taxonomy: `SIGNING_REQUIRED`, `AUTH_REQUIRED`, `HARDWARE_REQUIRED`,
`REMOTE_ACCESS_REQUIRED`, `LICENSE_REVIEW_REQUIRED`.

- In 2D the visual styles are drawn by the browser over the map canvas, so a screenshot
  exported from the 2D map shows the map without the style; on the globe the style is part
  of the picture and is exported with it. The 2D CRT style has no barrel distortion.
- Dragging the 2D map ends a follow (a pan and a follow would fight over the centre); on the
  globe dragging turns the camera round the object instead.
- On the verification machine the OpenStreetMap basemap looked faded (land and sea near
  white) in 0.1.8; the likely cause was other maps (TopPlusOpen, USGS topo) stacked over it,
  which 0.1.9 stops. Seen again on 2026-09-30 (`1ee0804`), globe and 2D at world zoom: the
  sea is OpenStreetMap's light blue and the land its pale cream, as the tiles are drawn —
  not compared tile for tile against openstreetmap.org.
- Queensland cameras use QLDTraffic's shared public key, which is refused for about half of
  each day (seen 12:00–00:00 UTC on 2026-09-28 and 29). The cameras stay on the map from
  their last good list for up to a day, including after a restart; a first start during that
  window, with no list from the day before, shows none until it lifts. A personal key (Settings → Providers → Public cameras → Credentials) avoids it.
  `AUTH_REQUIRED`
- Live camera previews: HLS cameras play in a preview only where Chromium plays HLS itself;
  elsewhere they preview as stills. The demo build's previews show its synthetic still, not
  a camera.
- The 3D models close in stand in for a class, not a type: every narrow-body jet is the 747
  model drawn at an A320's length, every fast jet the private-jet model at fighter size, and
  every ship the same cargo ship, at its AIS length where it broadcasts one (120 m where not). A
  ship's bow direction was read from the model's geometry and has not been checked on screen.
  With 3D terrain on, a ship or an aircraft on the ground is placed on the terrain, which
  Cesium re-samples every frame for those models.
- The 3D models are drawn only while the map is at full detail. After a long fly-to the map
  sheds detail for a while (about 20–40 s on the Radeon 740M laptop) while the frame rate
  recovers; aircraft are plain markers then, and the models come back with the icons. The
  `models` field of the `renderer perf` log line shows what the model layer is doing.
- The imagery comparison splits the view side by side on the globe only; the 2D map fades
  between the two sources as the divider moves, because MapLibre cannot draw a layer on part
  of the screen. A frame being handed over (a new day or radar frame arriving) keeps its old
  opacity in 2D for the four seconds of the handover.
- A Martin tile server (Settings → Rendering) is drawn in 2D only, and only from this
  computer or over https: a server elsewhere on the network over plain http is listed but
  not drawn, because the map's content security policy does not allow plain http beyond
  this computer. It has not been tried against a real Martin yet.
- True colour (GIBS VIIRS) shows the last finished UTC day, not today: today's mosaic is
  listed from its first swath and is mostly black until the day ends. "Yesterday against
  the day before" needs one of the two layers' Frame time set to `previous` by hand
  (Sources); the comparison does not set it.
- LICENSE_REVIEW_REQUIRED — online place search uses the public Nominatim and Photon
  services, which ask that the traffic of all an application's users together stay within
  their limits (Nominatim: one request a second). Each installation keeps to that on its
  own; a large number of installations would need a geocoder of its own. Settings → Search
  switches it off or to the other service.
- Offline place search knows every country, 4,557 states and regions and 7,342 cities and
  towns in 228 countries and territories (Natural Earth's populated places: every capital,
  505 cities over a million, 3,089 over 100,000). Smaller towns, neighbourhoods and streets
  are found by the online place search (Enter once to ask, again to fly) or from an
  installed world pack's place index.
- Scrubbing the timeline back shows the state at that time only once history has been read;
  until then the live state stays on screen under the HISTORICAL label. Each type is read only
  as far back as it lasts (aircraft ten minutes, satellites seven days), and a read over half a
  second is logged ("historical projection slow", with each read's rows and time). On the
  laptop on 2026-10-04 a scrub took 7–9 s, nearly all of it the satellites: the history of
  2026-09-28/29 holds about 650,000 satellite rows (700 MB) written before write-time dedupe,
  and they stay inside the seven-day window until 2026-10-06. Since then satellites add about
  20 MB a day. On feature/next the NDJSON read parses only the rows that can be the answer
  (newest partitions first; an older position of an object already found is skipped
  unparsed) and splits lines without readline. On the laptop, same history, 2026-10-05: a
  scrub took 2.2–2.9 s (satellites 1.2–1.9 s) against 7.2 s on the build before.
- GDACS gives a tropical cyclone's strongest wind so far, not its wind now; the map labels it
  "peak" and the panel "Peak wind (its life so far)". NHC's storms carry their current wind.
- SIGNING_REQUIRED — builds are unsigned: Windows SmartScreen warns on first run. The updater
  installs updates anyway on Windows (ADR-012 amendment 2026-10-20), checking each download
  against the SHA-512 its GitHub release publishes; there is no code signature to check until a
  certificate is configured.
- An installation older than the first version with automatic updates (0.5.0 and earlier) has
  to be updated once by hand, or from Settings → Updates; from then on it updates itself.
- AUTH_REQUIRED — NASA FIRMS needs a free MAP_KEY; without it the fire provider reports
  AUTH_REQUIRED and stays idle.
- AUTH_REQUIRED — AISStream needs an API key; the maritime provider is off by default and
  its commercial terms are still under review.
- Ships without a key come from Digitraffic Marine AIS (Fintraffic) and cover the Baltic
  around Finland only — the Gulf of Finland, the Archipelago and Bothnian Seas and the
  northern Baltic Proper. Elsewhere ships need AISStream (your key) or your own AIS receiver.
  Norway's open AIS stream is a raw TCP connection to a public address, which providers are
  not allowed to open, and the other open sources found are historical or need membership
  (docs/legal/DATA-SOURCE-LICENSES.md, "Ship and aircraft sources considered on 2026-09-28").
- The Meshtastic source reads a node over TCP (Wi-Fi or Ethernet, or `meshtasticd`) or over USB
  on Linux and Windows (0.7.9); a node over Bluetooth, or over USB on macOS, is not read. Its decoder is tested against messages encoded by
  Meshtastic's own code, not yet against a running node. `HARDWARE_REQUIRED`
- The NMEA 2000 source reads Yacht Devices RAW over TCP only (not Actisense or other formats,
  not a gateway on USB) and fifteen PGNs: position (129025, 129029), course and speed, heading,
  depth, speed through water, wind, temperatures and pressure, and AIS reports (129038/39,
  129794, 129809/10). Its decoder was checked against CANboat's analyzer on invented frames, not
  yet against a boat. `HARDWARE_REQUIRED`
- Course vectors and the closest point of approach are straight lines on each one's course and
  speed over ground from its last report (no older than ten minutes): a ship that turns, slows
  or follows a channel is not foreseen, and a ship that sends no course gets none. They are
  worked out here from what the ships broadcast, give no alarm, and are no substitute for a
  lookout, radar or the AIS display's own CPA. The closest point needs the boat from NMEA
  2000 on screen or near the selected vessel.
- Grid references are WGS84 only, in the current MGRS lettering: a reference from an old map
  on another datum (NAD27, ED50) comes out tens to hundreds of metres off, and one in the old
  "AL" lettering names a different square or is refused. In the search box a polar MGRS
  reference (bands A, B, Y, Z) needs six figures or more, or spaces in it — `BAW1234` is read
  as a flight's callsign. A UPS coordinate is read from the search box only inside its polar
  cap (beyond 84° N or 80° S).
- GPX, KML and GeoJSON: a collected aircraft, ship or other object goes out with its position
  only while it is on the map and every source behind it allows export (in the collection file
  too, where it otherwise keeps just its name). A GeoJSON shape across 180° (a watch zone over
  Fiji, say) is written whole, each edge the short way round, as OP-CB reads it back; RFC 7946
  asks for it to be cut in two there, so another tool (QGIS) may draw it the long way round (a
  line is cut there). Holes in an imported polygon are not kept.
- What's here names the nearest of the places bundled with the app — Natural Earth's 7,342
  cities and towns and the built-in list — and an installed worldpack's places within 100 km,
  so without a pack, in thinly settled country, the "nearest town" can be a long way off and a
  village is never named. The window may not write to the clipboard, so a reference is
  copied by selecting it (one click) and pressing Ctrl+C. Its Sun and Moon lines are for the
  ground at sea level.
- Distress beacons are seen only where an AIS source hears them — without a key, the Baltic
  (Digitraffic) and your own receiver or boat — and only when their reports say "active"; a
  beacon whose receiver chain drops the navigational status is not raised. Nothing is passed
  to a coastguard.
- Aircraft emergencies are what the aircraft broadcast and adsb.lol (or your own receiver)
  passes on: one outside their coverage is not seen (adsb.lol's worldwide squawk lists are
  asked for once a minute, 7700 every other time, so an emergency anywhere adsb.lol hears is
  seen within about two minutes, a 7600 or 7500 within about four), a squawk set
  by mistake is raised like any other, and one whose aircraft has gone quiet ends 15 minutes
  after it was last heard (to within a minute). An ADS-B minimum-fuel or downed status a later
  report leaves out is kept until a report says otherwise.
- Aircraft have one keyless source, adsb.lol. airplanes.live and adsb.fi were considered as a
  second source for areas adsb.lol covers thinly; both limit their free data to non-commercial
  use, so neither is shipped.
- LICENSE_REVIEW_REQUIRED — 18 providers are marked conditional and 9 manual-review in
  `config/licenses/providers.json`; they are off by default until legal sign-off
  (docs/legal/COMMERCIAL-DISTRIBUTION-REVIEW.md, blockers LR-01…LR-19).
- Offline 3D terrain is ellipsoid only: no legally clear terrain source is bundled, so a
  3D view offline shows a smooth globe. Offline 2D is a full PMTiles map (ADR-007).
- No basemap is bundled in a worldpack by default — you supply a PMTiles extract
  (docs/OFFLINE-PACKS.md §5). Packs built without one report `localMap: false` honestly.
- Google Photorealistic 3D Tiles are an optional adapter that needs your own key; they
  are never the default and never cached.
- OpenSky is not shipped: its licence is non-commercial (docs/legal/DATA-SOURCE-LICENSES.md).
- The legend's radar scale is the standard NWS reflectivity palette, which nowCOAST's style
  follows; it has not been compared pixel by pixel with the live tiles.
- Satellite infrared covers the globe between 60° N and 60° S in five slices (GOES-West,
  GOES-East, Meteosat 0°, Meteosat-9 IODC, Himawari-9), thinning out from 50°, none towards
  the poles. Over Europe, Africa, the Middle East and the Indian Ocean (37.5° W to 93° E) the Meteosat frames come every
  15 minutes rather than 10, from EUMETSAT's EUMETView. Its tile cache renders tiles on demand,
  so a new frame can take several seconds longer to fill in than the NASA layers; the previous
  frame stays underneath until it has (up to 30 seconds). Their clouds-only threshold (`fadeBelow` 80,130) comes from a brightness scale inferred from sampled
  values, not a published one; if their clear sky looks different from the GIBS slices beside them,
  tune it (docs/connectors/hazards.md). The credit names the year 2026, as EUMETSAT's attribution
  form asks for the year of distribution: revise it with each year's release.
- At 180° the Himawari and GOES-West infrared slices cross-fade over 5° like the other seams
  (each drawn past 180° as a second layer). Himawari's tiles can be coarser than GOES-West's
  there, so the blend may mix two sharpnesses. The thin dark line that ran along 180° until
  2026-10-04 is gone (a darkened pixel column in NASA GIBS's tiles, now mended).
- The infrared clouds are as sharp as their source: the Meteosat tiles stop at about 2.4 km a
  pixel (Meteosat's infrared is 3 km), so closer than a few hundred kilometres the edge of a
  cloud shows its pixels as soft steps.
- Satellite frames are 20 to 50 minutes old when they appear (GIBS's processing), and
  IMERG precipitation about four hours. A new GIBS frame is drawn only once one of its tiles
  answers (GIBS lists frames a minute or two before they are whole), so it can appear a poll
  later than GIBS lists it. IMERG (about 10 km a pixel) is hidden from zoom 9 in, where it
  would be large squares over a town. All GIBS and EUMETSAT definitions were checked live on
  the reference laptop on 2026-09-29.
- Lightning (nowCOAST strike density): its legend scale is God's Eye View's key for the
  style, not compared with the live tiles. It covers
  25° S to 80° N from 110° E across the Pacific and the Americas to 0°: none over Europe,
  Africa, the Middle East, most of Asia or the Indian Ocean. It is a 15-minute density on an
  8 km grid, not individual strikes.
- NHC's layers carry over from one advisory to the next: the past track's segments are keyed
  by storm, strength and where each begins, forecast positions by the storm's slot and
  forecast hour, and the wind field by storm, hour and radius. A segment NHC redraws from a
  revised best track starts somewhere new and is replaced. The wind field is the current one
  only; NHC's forecast wind radii and wind-speed probabilities (layers 15 and 29–32) are not
  read.
- A storm glyph's label is drawn when the renderer's label placement has room for it; where
  labels collide the lower-priority one is dropped, so two storms close together can show one
  label until zoomed in. Labels from different layers (a storm and its forecast points)
  compete for the same space.
- There is no radar outside the US: no openly licensed global radar mosaic was found
  (RainViewer's free API is for personal and educational use only).
- Tropical cyclones outside the NHC's basins (the western Pacific, the Indian Ocean, the
  southern hemisphere) come only from GDACS, which is off by default (no reuse licence); JTWC
  publishes its warnings as bulletins and KMZ files, which no connector reads. Their clouds
  show on the satellite layers regardless.
- Warnings (tornado, severe thunderstorm, flash flood, hurricane) come from the NWS alerts
  source, on by default. Without a contact of your own the User-Agent api.weather.gov asks
  for names OP-CB's project page; if the service ever refuses it, set a contact in
  Sources.
- Storm reports (tornado, hail, thunderstorm wind) come from the NWS local storm reports
  map service, not from SPC's own daily list, and show only what that service holds. On
  2026-10-04 SPC listed 106 reports (4 tornadoes near Lubbock TX and Effingham IL, 46 hail,
  56 wind) while the service's last 24 hours held 39 records, none of those types, so the map
  showed no storm reports. Taking SPC's daily report files as a source would close the gap;
  it is a new source and needs its own licence record first.
- LICENSE_REVIEW_REQUIRED — GDACS alerts are shipped off: GDACS states no reuse licence,
  only a disclaimer and a request to credit it.
- NWS zone-based alerts (no polygon of their own) are drawn from the outlines of the
  zones they name, fetched from api.weather.gov and cached for a month. A cold start
  resolves at most 20 new zones per poll, so on the first few polls after installation
  some zone-based alerts are still missing; they appear as the outlines resolve, and the
  count of unresolved zones is in the provider's log rather than being hidden. An alert
  is drawn only when _every_ zone it names is resolved — a partial outline would
  understate where it applies — and an alert built this way is labelled `zone-geometry`
  so its shape is never mistaken for one a forecaster drew.
- A watch zone's "Something enters the zone" counts crossings: for the first minute after the
  app starts, the zone is made or the rule is turned on, what is inside is taken as already
  there and raises nothing. An aircraft that switches its transponder on inside the zone
  after that minute counts as entering.
- RTSP cameras need the optional go2rtc sidecar, which the operator installs separately;
  MJPEG, HLS and JPEG snapshot cameras work without it.
- Most public road cameras publish stills, not video: a new picture every half-minute to ten
  minutes. For those the panel says "Stills only" and fetches each new picture as it is due;
  there is no "Live" to press. Live video plays where the agency publishes it — Taiwan's
  highway and freeway cameras (MJPEG), Caltrans and Iowa DOT (HLS, in the unverified source,
  off by default) — and TfL's JamCams publish a ten-second clip every few minutes, shown as a
  clip, not as live.
- Camera catalogues added on 2026-09-27 (Illinois, Spain, Washington State, Lithuania, and
  the 511 sites of New York State, Utah, Arizona, Georgia and Idaho) were built from their
  published shapes and checked by reading one answer each, not by running OP-CB against
  them; the 511 catalogues need a key and were not fetched at all. Illinois' list is read
  and drawn on the reference laptop (about 2,100 cameras on 2026-09-29); its ~900 Lake County
  PASSAGE views are left out, since that agency's own image host publishes no reuse terms. A
  changed shape shows as `camera pack failed` or `rejected camera rows` in app.log, and the
  other packs carry on.
- HLS plays with Chromium's own HLS player, which OP-CB switches on at startup
  (`BuiltInHlsPlayer`); whether this build's Chromium honoured that is logged as
  `renderer media` in app.log. Where it cannot, the panel says so and the stills remain. No
  third-party player is bundled. WebRTC streams do not play in the window.
- Worldpacks are integrity-checked and can be signed (Ed25519), but no publisher ships with
  the app: you decide whose packs to trust (docs/OFFLINE-PACKS.md §4a).
- Aircraft come from adsb.lol, which answers only "within 250 nm of a point" or "every
  aircraft of one type", and at a rate it does not publish. OP-CB finds that rate as it
  goes (four to six requests a minute; less after a 429), so a region is filled in circle by
  circle: over the contiguous United States or Europe the busiest airspace is on the map
  within two or three minutes, the whole view within about ten, and an aircraft's position
  can be up to several minutes old between refreshes of its circle (it is moved along its
  last track meanwhile). When adsb.lol is busy and allows less, a pass takes longer; Sources
  shows the current rate and pass time. A 429 now and then is still expected — the rate is
  only found by meeting it — but far less often than one a few minutes.
- Zoomed out past about 80 circles (wider than a continent), the map shows every aircraft
  within 250 nm of the view centre plus about fifty common airliner, regional and business-jet
  types worldwide, fetched one type a poll in turn — so the world fills in over a few minutes,
  and light aircraft and helicopters elsewhere appear only when zoomed in (Sources says so).
  Military aircraft are the exception: adsb.lol's worldwide military list is fetched once a
  minute at that zoom. "Military" is adsb.lol's database flag; an aircraft it does not
  list is drawn as civil. Aircraft squawking an emergency are the other exception: at any
  zoom, one of the three emergency codes is fetched worldwide each minute (7700 every other
  minute, 7600 and 7500 every fourth), so an emergency is noticed within about two minutes of
  the aircraft squawking it, and a 7600 or 7500 within about four.
- adsb.lol has no API key, token or feeder tier today (its documentation says one will be
  required "in the future"), so there is nothing to enter to raise the rate; OP-CB
  identifies itself with its own User-Agent. If adsb.lol starts requiring a key, aircraft
  positions stop until support for it is added.
- A selected aircraft's earlier track is filled in from the trace file adsb.lol's own map
  uses (`adsb.lol/data/traces/…`), which is not part of its documented API: if adsb.lol
  moves or blocks it, the track is OP-CB's own recording only, with nothing said beyond
  the missing "Filled in" line. Only ICAO addresses are looked up (not TIS-B `~` addresses).
- A selected flight's route is the planned route adsb.lol's route database holds for its
  callsign — a schedule, not today's flight plan. A charter, a diversion, a positioning
  flight or a callsign reused for another route shows the wrong airports; the panel says so
  when the aircraft is far off the route's great circle, but not always. Routes come from
  adsb.lol's static route files (its route API went empty on 2026-09-29); only the callsign
  is sent to look one up. Callsigns that are not an airline designator plus a flight number (private
  aircraft flying their registration, many military callsigns) are not looked up at all.
- "Flown", "To go" and the arrival estimate are great-circle distances and the current
  ground speed: real routings are longer and aircraft slow down to land, so the estimate is
  usually early, by more on short flights. There is no estimate on the ground or below about
  50 kt.
- Airline and aircraft type names come from Virtual Radar Server's standing data. Where one
  type designator covers civil and military variants the name can be a variant's (B06 reads
  "Bell OH-58 Kiowa"); the designator is always shown beside it.
- Aircraft silhouettes come from the ICAO type designator (short tables of common types)
  or, failing that, the ADS-B emitter category; a type in neither is drawn as the generic
  jet, and an aircraft with neither as the generic jet too.
- A satellite's category comes from CelesTrak's `military` and `gnss` lists, the group it
  was fetched in, or its name; anything else is "Other / not known". CelesTrak's military
  list is its "Miscellaneous Military" group, not every military satellite.
- The selected satellite's predicted path is one orbital period of SGP4 positions over the
  rotating Earth, drawn on the globe at the satellite's height (on the 2D map as its ground
  track), so it does not close on itself: after one period it ends ~23° west of where it
  began for a low orbit. It is re-fetched when the
  satellite has flown most of it.
- Between reports, aircraft and ships are drawn where their last reported speed and track
  carry them, at most a minute (ships two) ahead of the report; a turn shows when the next
  report arrives. In 2D only the markers in view move, and none when more than 1,500 are in
  view (zoomed out that far a step is under a pixel).
- The local weather-station and air-quality sources are built to the devices' documented
  formats and have not yet been run against real hardware.
- deck.gl is not used: the native adapters meet the performance targets, and a second
  renderer would add risk without evidence (ADR-008).
- Pass alerts come only while OP-CB is running, need a home view, and are as good as the
  element set the passes are worked out from (minutes off for one several days old); a pass
  is looked for up to three hours ahead, every twenty minutes.
- The Sky tab is the sky now, from the satellites the CelesTrak groups loaded in Sources (not
  the whole catalogue), carried from their last propagated positions; it does not follow the
  timeline back. "Could be seen" is sunlit, 10° up or more, with the Sun 6° or more down — the
  Earth's shadow a cylinder — and says nothing about cloud, the Moon or how bright the
  satellite is. Up to 500 are drawn.
- A satellite's passes are computed for the middle of the view at the moment they were
  asked for, or for the home view when "Passes over my home view" is pressed, and are only as good as its element set: seconds for a fresh one, minutes for
  one several days old. Each pass says which part of it can be seen with the eye — the
  satellite in sunlight while the Sun is 6° or more below the horizon — with the Earth's
  shadow taken as a cylinder (no penumbra), to ten seconds at each end; it says nothing about
  cloud, the Moon or how bright the satellite is.
- The SATCAT record reader was written from CelesTrak's format documentation and checked
  against live answers on 2026-11-08 (same fields and types). Its code lists (owners, launch
  sites) are a snapshot of September 2026; a newer code shows as the code.
- A ship's destination is shown as the text it broadcasts. No line is drawn to the port: the
  text is free-form ("NL RTM", "ROTTERDAM", "FOR ORDERS"), and without a bundled, openly
  licensed port list whose positions could be checked here it cannot be resolved without
  guessing. The flag is read from the MMSI's first digits; a wrong or borrowed MMSI shows
  the wrong flag.
- The satellite propagator uses satellite.js SGP4; positions are propagated from the
  cached element set and are not a substitute for an operational catalogue.
- History is kept in DuckDB/Parquet (on feature/next; Settings → History → Storage, read at
  start). History recorded as NDJSON before the switch is read beside it until it ages out,
  never converted or deleted for the switch. When the native module cannot load, history
  falls back to NDJSON and Diagnostics shows the reason; NDJSON then does not see what was
  written as Parquet (it stays on disk, outside its size cap, until DuckDB runs again). `@duckdb/node-api` is pinned to
  `1.4.5-r.1` (the `lts-v1.4` line): every release of that package carries an `-r.N`
  prerelease suffix, so an ordinary semver range such as `>=1.2.0` matches nothing at
  all and fails the install. Moving to the `1.5.x` line means changing the pin, not the
  range.
- Connector definitions (sources as data) load from `%APPDATA%\OP-CB\connectors\`.
  Sources shows them in its Definitions section (reload, switch, reasons a file was
  refused) and Add source drafts one from an https address; editing a definition's JSON is
  still done in your own editor.
- The ArcGIS, OGC, STAC, file, MQTT, Home Assistant, Traccar and ingest examples are not bundled with the app: they are in
  `connectors/examples/` in the source. Copy one into your connectors folder and restart; it
  loads disabled until you switch it on in Sources. A file source reads only the folder you
  name in its settings, and shows nothing until you do.
- LICENSE_REVIEW_REQUIRED — the wind layer (NOAA GFS 10 m wind from NOAA CoastWatch's ERDDAP,
  `connectors/examples/weather/noaa-gfs-wind.json`) and the seven transit feeds (MBTA, CapMetro,
  Metro Transit, OVapi, Entur, TransLink, HSL in `connectors/examples/transit/`) are examples,
  off, until each licence's wording is confirmed: copy one into your connectors folder to use it.
  The demo build draws a synthetic trade-wind field. Wind is drawn as arrows every 10°, not as
  moving particles.
- Shapefile, GeoPackage and the other GDAL formats need GDAL's `ogr2ogr` on `PATH`; it is
  not bundled, and the conversion has been tested only against a stand-in program.
- The 2D map draws a WMTS layer only when its tile matrix set is Web Mercator; others are
  reported in Sources and drawn on the 3D globe only.
- A WMS/WMTS layer without an `extent` paints its service's blank tiles outside its
  coverage; the shipped examples set one.
- CelesTrak rate-limits by address (after several restarts in a short time it answers 403)
  and has outages (503s and timeouts on 2026-10-05). Meanwhile satellites are propagated from
  the element sets kept on disk — up to seven days old, labelled cached, the source STALE — and
  CelesTrak is asked again every ten minutes. Past seven days there are none.
- The local-network sources (MQTT, Home Assistant, Traccar, HTTP ingest) have been tested
  against scripted servers and fixtures, not yet against a real broker, Home Assistant,
  Traccar server or Node-RED. Home Assistant's `person` and `device_tracker` entities are
  never read (a privacy decision still open for the operator).
- `pnpm basemap:build` makes a PMTiles pack from your own extract (the 2D map draws an
  installed pack's basemap, checked by tests and not yet on the reference laptop), and packing needs the `osm-protomaps-planetiler`
  licence record, which is not in the registry until you confirm its terms (use
  `--pmtiles-only` meanwhile). A Martin server can be read by the tool, not chosen as the
  app's basemap.

## 0.7.10

- Books on a drive plugged in are found only in a portable OP-CB's library folder at the top of the
  drive (`OP-CB\OP-CB-data\library`); books elsewhere on a drive are not looked for. The drive's
  emergency-reference PDFs are not read from there.
- A drive is looked for when the library is read (opening Knowledge, Look again); plugging one in
  does not refresh the shelf by itself.

## 0.7.9

- On Windows a Meshtastic node over USB is read through Windows PowerShell (`System.IO.Ports`);
  where PowerShell is removed or blocked by policy, the source says so and the node must be read
  over Wi-Fi. It is tested against a stand-in for the bridge, not yet against a radio on a real
  COM port (the T-Beam was not to hand). `HARDWARE_REQUIRED`
- Settings → Diagnostics on Windows lists COM ports and RTL-SDR sticks (with whether the stick
  has the WinUSB driver) from the Plug and Play list, through Windows PowerShell; it is refreshed at
  most every 30 s.

## 0.7.8

Nothing new: 0.7.8 fixes two details of library answers. The 0.7.7 limitations below still hold.

## 0.7.7

- Ask the library reads every page only of small practical books (under 20,000 entries); in the big
  ones (Wikipedia, WikiMed, the Q&A sites) it still finds pages by their titles, so a subject that is
  only inside a long article of a big book is missed. There is still no full-text index.
- On a laptop without a graphics card a library answer takes two to three minutes with qwen3:8b
  (about 6 tokens a second on the reference laptop); the search itself is up to 40 s on a USB drive.
- The first look at a library of about 90 books on a USB drive takes one to two minutes after each
  start of the app; later looks are quick.

## 0.7.6

- The library's wall of covers, its shelves and Ask the library are checked by unit tests and a
  styled page mock-up; the first run on a screen is on the reference laptop after this release.
- Ask the library finds book pages by title only (no full-text index over the books): a question
  whose words match no article title is answered from the emergency references alone, or not at all.
- A reasoning model (qwen3) thinks before it answers; on a laptop without a graphics card a
  library answer can take a minute or more.

## 0.7.5

- Run on a screen before this release: 0.7.4 (the automatic update from 0.7.3 included) and a
  build of this branch at `f021db71` (2026-11-13). Everything after that — the version at the
  top left, quitting that waits for the runtime (at most 4 s), a launch during the quit starting
  the app again, online in seconds after the start screen — is checked by tests only, not yet in
  the installed app.
- "Restart to update" has not been seen since quitting started to wait for the runtime: the
  installer is already running while the app finishes stopping.
- A connector definition whose times carry no zone (`2026-09-23T10:00:00`) now reads them as UTC,
  with `T` or a space alike; before, the `T` form was read in the computer's own zone. A device
  that writes its local time without saying so is misread by hours either way: map such a time
  with `unambiguousTimestamp`, which refuses it, or a `timestamp:` pattern with the offset.
- With very many objects (150,000 aircraft) the search box takes 0.1–0.4 s a keystroke, and the
  GNSS interference rule about 0.3 s each time aircraft change; at realistic counts (15,000) a
  tenth of that.

## 0.7.4

- The Kiwix catalogue, its Metalink files, kiwix-serve's search, KartaView's answer and the six
  reference addresses were read live on 2026-11-08 from a browser on the operator's network;
  the app's own requests (Electron's network stack, the build's browser user agent) have not
  yet been seen to get the same answers. If cdc.gov or irp.fas.org still refuse the app, that
  reference says so and the Army's own copy or the next address is tried.
- Street view asks KartaView only when Panoramax has nothing within 150 m.
- The portable zip's `OP-CB-data` folder is added after electron-builder by the packaging
  script; the release gate checks it is there, and the first build that runs it is the next.
- A portable copy of 0.7.2 or 0.7.3 kept its data in the computer's `%APPDATA%\OP-CB`. The new
  zip unzipped over it starts portable with empty data; nothing is moved or lost, and removing
  the new `OP-CB-data` folder goes back to the computer's data. OP-CB does not offer to copy it
  across.
- True colour (Suomi NPP) shows 2 November 2026: NASA GIBS has no newer day for it (seen
  2026-11-08), while the NOAA-20 true colour is current. The Map bar says so ("True colour ·
  Suomi NPP · from 2 Nov"), as it does for any followed picture more than two days old.
- Finnish road cameras (Fintraffic) show no municipality or province: the station list stopped
  carrying them (seen 2026-11-08); the cameras and their pictures are unaffected.
- Wind on the globe waits on one saved answer from NOAA's ERDDAP (the shape of its JSON grid),
  which could not be fetched from where this was built.

## 0.7.3

- The whole-planet fix was checked against a synthetic archive in Protomaps' layout and against
  the real planet build's header (2026-11-08: its sections end at the file's size), not yet
  against a real planet download. A kept download is checked again only while its build is the
  newest Protomaps build (they are daily); after that a new download starts.

## 0.7.2

- An installation from before 0.7.2 does not update into it (new application id): install
  OP-CB once by hand. Uninstall the earlier program first: both put an `OP-CB` shortcut in the
  Start menu, and uninstalling the earlier one afterwards removes the new one's shortcut
  (reinstalling OP-CB brings it back). Its uninstaller leaves the data alone.
- An earlier copy that updates itself may install OP-CB beside itself; the earlier program then
  stays installed until it is uninstalled.
- On Linux, API keys saved before 0.7.2 are asked for again: the keyring files the encryption key
  under the program's name, which changed. On Windows they carry over.
- Old `worldview://` links are not opened by OP-CB; MCP clients and scripts that used the local
  API need its new names (`opcb_*`, `opcb-mcp.cjs`, `OPCB_API`).
- Identifiers inside data already on disk keep their old spelling and are never shown: pack
  signature and format tags, the seed and reference sources' ids, and the source id of derived
  events in history.
- The data move was checked in the build container with real folders, then on Windows on
  2026-11-01 (WorldView 0.2.2 uninstalled, OP-CB 0.7.3 installed: its data moved from
  `@worldview\desktop` to `OP-CB` and its log carried on). Not yet with the earlier program
  still running, nor from a portable copy.

## 0.7.1

- Electron and the dependency updates were checked by CI (all 15 checks) and the release build;
  the portable copy was first seen on a screen on 2026-10-30, and the screen test's findings
  (catalogue search, five references, portable data, a port clash) are fixed on
  feature/field-fixes.

## 0.7.0

- The rename to OP-CB was in everything shown, not yet in file names, the program, the data
  folder or the links (all renamed in 0.7.2).
- The new look was checked in the browser demo only; the 3D globe and 2D map keep their own
  colours.

## 0.6.1

- The built-in library reader opens ZIM files whose clusters are zstd-compressed (every Kiwix
  file made since about 2021) and finds pages by **title** only. Files in the older xz format,
  and full-text search, need kiwix-serve. It was tested against the openZIM test files (a 2024
  Kiwix Wikipedia selection among them) in the container, not yet in the packaged app or with a
  100 GB Wikipedia. The Kiwix catalogue's answer and the Metalink files were written from
  libkiwix's own tests and RFC 5854; on a real screen (2026-10-30) every catalogue search came
  back empty, because the live catalogue's downloads are on `lb.download.kiwix.org` and its
  sizes are rounded up to a KiB — read live and fixed on feature/field-fixes. Pages open with
  page scripts off: a book that needs JavaScript (some interactive ones) shows its text only.
- The emergency references are fetched from their publishers when you press Download, never
  bundled. On a real screen (2026-10-30) five of six failed: cdc.gov answered 403 and irp.fas.org
  a browser check to the app's plain fetch (fixed on feature/field-fixes). If a publisher moves
  a file, that reference says so and the others still download.
- The whole-planet map download continues only with the same day's Protomaps build; builds are
  kept about two months. Nothing has been downloaded from Protomaps for real yet.
- Keeping the data on an external drive (moved or portable) is tested in the container with
  temporary folders only, not yet in the packaged app on a real SSD. Stored keys do not travel
  between computers; history and installed packs are not copied when the data is moved. The
  Linux `.deb` itself cannot run from the drive (its sandbox helper must be installed in `/opt`).

- The Command Center's local services (Ollama, kiwix-serve, Kolibri) were built from each
  project's documented answers and tested against them, not against running copies; the
  Meshtastic test message was tested against encoded frames, not a radio. Each walkthrough's
  final test is the proof on real equipment. `HARDWARE_REQUIRED`
- Offline mode stops OP-CB's own requests only; services you run beside it (Ollama, a
  library server) are not stopped from reaching the internet by it.
- Map downloads were tested against a fake build server and the PMTiles sample archive. The
  operator's real whole-planet download (2026-10-30) found the check that 0.7.3 fixed, not yet
  proven on a second real download; the real build's index was read by byte ranges on
  2026-11-08. Only one map pack is drawn at a time (the newest); an area download
  includes the world at lower detail for that reason. No world map is shipped inside the
  installer yet (a world to zoom 5 measures 15 MB, to zoom 6 45 MB).
- The Command Center is dark only, like the rest of OP-CB.
- Library pages open in your browser, one book is searched at a time, and "Ask with your
  library" gives the model search excerpts rather than whole articles.
- Until a mode is chosen on the start screen nothing is asked of the internet: sources show
  Offline behind the start screen for those first seconds.

- The first start of 0.6.0 turns Update automatically on, once, in every settings file — an
  operator who had switched it off before cannot be told from one who never touched it, since
  the file holds every setting either way. Switch it off again; from then on it stays off.
- Automatic updates on Windows have run for real once: 0.7.3 to 0.7.4 on the operator's
  desktop (2026-11-13) — found 3 s after going online, downloaded in 7 s, "Restart to update",
  back as 0.7.4 in about 15 s. Not yet seen: a portable copy told of an update, a prerelease
  offered to an opted-in install, and an update after a quit that waits for the runtime to stop.
- The MCP server and the local API's Windows named pipe have been tested with fakes and over
  stdio in the container, not yet from a real MCP client against a running app.
- The people of a Home Assistant household are shown only while `home-assistant-people` is on;
  where they were is not kept in history, so the timeline cannot replay them.

## 0.5.0

- When a source that listed alerts answers nothing, its alerts are ended only by a second empty
  answer in a row (up to one poll interval late: 30 minutes for volcanoes).
- A record a source lists without a position is left out without making the read partial; any
  other record refused makes it partial, and while a feed keeps refusing one, what that feed
  stops listing is not ended until its reading goes stale.
- An alert from a source read by area (wildfire perimeters, which follow the view) is not ended
  when the view moves away from it: only a complete read of a source ends what it leaves out.
  Such an alert ends when its reading goes stale.
- A river gauge in flood is dated from when OP-CB first saw it in flood (NWPS gives no
  onset); after a restart, from the first reading then.
- River gauges whose flood stage is under 0.15 ft are left out as placeholders; a real gauge with
  a flood stage that low would be left out too.
- What's here shows an overlay's value as the service gives it, named and with a unit only where
  the source's definition says: radar as "Reflectivity 35 dBZ" (nowCOAST's layer description
  says its colours are dBZ, and its answers, seen 2026-10-16, are whole numbers from 0 to the
  mid 30s under `Band1`), lightning as "Strike density" with no unit (none is published), and
  GOES infrared as the service's `Band1`, a scaled number (63–123 seen) that is not a temperature.
  WMTS overlays (the GIBS imagery, Night lights) have no value at a point.
- The aurora forecast is drawn as areas at four fixed levels (10, 30, 50, 70%), not as a
  continuous field, and its outlines follow a 1° grid. The planetary K index is not shown: it
  has no place on the map, and where it should live is an open decision (ROADMAP).
- Canada's AQHI is the observed hourly index at about 120 stations, not the forecast and not
  a map between them; ECCC lists a station as latest even when its last reading is days old, and
  such a station is left off. The AQHI and the US AQI are different scales and are never compared.
- A dropped file is drawn with its shapes and names only: its own colours, icons, line widths and
  descriptions are not used, a KML ground overlay or 3D model is not drawn, and its shapes cannot
  be selected. At most 12 files and 50,000 shapes, 25 MB a file (a KMZ's KML unpacked too); they
  are gone when the app closes. A large file is read on a worker thread, so the app keeps going
  while it is read (a 17 MB GeoJSON: about 1.6 s in the container); a file it cannot read in a
  minute is reported as not read. Only if the thread cannot start is the file read in the main
  process, as before, and the app waits for it.
- GPS interference squares cover only where aircraft fly with ADS-B version 1 or 2 and are
  heard; at night over an ocean there may be one aircraft in a square, and it takes two degraded
  ones to raise it. adsb.lol's view query is shared with everything else asked of it, so a square
  away from the view is seen only when its aircraft are in another answer. The thresholds are
  gpsjam.org's, over ten minutes rather than its day.
- A buoy is named by its station id (`51202`), not its place: NDBC's latest-observations file
  carries no names. Each report is as old as the station's last transmission; a buoy that has
  stopped reporting leaves when NDBC drops it from the file, or a day after its last report,
  whichever comes first (how long NDBC keeps a silent station listed is not known here).
- Volcano alerts are the USGS's for US volcanoes (Alaska, the Cascades, California, Hawaii, the
  Northern Mariana Islands, Yellowstone); elsewhere GDACS's volcano alerts (off by default) are
  the only source. The status service says it is meant for USGS applications, with no promise
  it stays.
- A launch's time is what Launch Library 2 held when it was read, every thirty minutes; a scrub
  or a slip shows at the next read. Only the next thirty launches are listed, which is about six
  weeks ahead. Launch Library is kept by volunteers from public sources; without a key it allows
  fifteen requests an hour from one address, and the app uses two.
- The question is one request to the overlay's source counted against its own rate budget; asked
  right after a poll, it can be refused and the row is simply absent.

## 0.4.0

- The selected aircraft's and satellite's trail, predicted path and route are drawn at their
  heights on the globe (the 2D map keeps the ground track); a position with no height takes its
  neighbour's. With a terrain source chosen, an aircraft on the ground at 0 m barometric is drawn
  at the ellipsoid, under high ground, as its marker already was.
- adsb.lol's emergency squawk lists are one request a minute out of the view's own, so a point
  or circle query is refreshed one poll in six less often than in 0.3.0; a 7600 or 7500 is seen
  within about four minutes, a 7700 within about two.
- Night lights is NASA's 2016 Black Marble composite (2012 by setting), a still picture, not
  tonight's: a blackout or a new town is not in it.
- An element set whose perigee is below the surface is now refused; an object that has in fact
  come down is gone from the map as soon as CelesTrak's elements say so, rather than drawn
  somewhere meaningless.
- A test notification says whether the operating system showed one, not whether the operator
  saw it: Windows' Focus assist and notification settings still decide that.

## Linux and the cyberdeck (0.3.0)

0.3.0 went to `main` on the operator's decision before its installer checklist and before the
hardware checks; what that leaves unproven is listed here and, line by line, in
docs/cyberdeck/READINESS.md.

- The Linux `.deb` is built, installed and smoke-tested by CI under a virtual display with no
  GPU: the window starts and the shell mounts, but the map has never been seen drawing on a real
  Linux GPU (the reference is the P16s's Radeon 740M). `HARDWARE_REQUIRED`
- An RTL-SDR and a T-Beam on real USB, an external SSD pulled while running, sleep and wake, and
  the battery and memory figures have been tested only against stand-ins (a decoder fed recorded
  frames, a pseudo-terminal, folders, a fake `/sys`). `HARDWARE_REQUIRED`
- The Windows installer checklist (docs/releases/QA-CHECKLIST-0.2.0.md) was not walked for
  0.3.0; CI built the Windows installer and ran every test on it.
- Linux builds are unsigned and do not update themselves; install a newer `.deb` by hand.
- USB serial (a Meshtastic node by cable), the local API and the USB diagnostics are Linux only;
  on Windows a Meshtastic node is read over the network as before. On Windows the field status
  strip shows mains or battery without a percentage.
- How often a node's firmware reports its own position to a USB client, how it reports a lost
  fix, and whether opening the port resets the board are not yet known from a real T-Beam: a fix
  older than five minutes is shown STALE.
- The local API answers what the app holds now, not history beyond one object's track; it is
  not offered on Windows.
