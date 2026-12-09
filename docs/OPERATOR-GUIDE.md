# Operator guide

Everything an administrator or power user needs after installing OP-CB (Operation Civilization
Backup). For building from source see [DEVELOPMENT.md](DEVELOPMENT.md).

**Coming from a version before 0.7.2.** Since 0.7.2 every name is OP-CB — the program, its
files, its data folder (`%APPDATA%\OP-CB`, `OP-CB-data` for a portable copy), its links
(`opcb://`) and its application id. An earlier installation therefore does not update into it:
install OP-CB 0.7.2 once by hand. Its first start moves the earlier data folder into place —
a rename on the same drive, nothing is copied — together with a portable copy's data folder
and the marker of data kept on a drive. If the earlier program is still running, OP-CB says so
and moves nothing; close it and start OP-CB again. Afterwards uninstall the earlier program
from Apps & features (its uninstaller leaves data alone). API keys saved on Linux are asked
for again (the system keyring files them under the program's name); on Windows they carry over.

## Install

Per-user installer (`OP-CB-Setup-<version>.exe`, no admin rights) or the portable
zip (`OP-CB-Portable-<version>.zip`, unzip and run `OP-CB.exe`). Windows 10/11
x64. Verify the download first:

```powershell
Get-FileHash .\OP-CB-Setup-<version>.exe -Algorithm SHA256
# compare against SHA256SUMS.txt from the same release
```

Current builds are unsigned, so SmartScreen warns on first run
([why](releases/KNOWN-LIMITATIONS.md)).

### Where data lives

| Path (`%APPDATA%\OP-CB\`)                            | Contents                                                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `settings.json`                                      | application settings (atomic writes, migrated on upgrade)                                                                       |
| `credentials.json`                                   | API keys, encrypted with Windows DPAPI                                                                                          |
| `collections.json`, `watchzones.json`, `lenses.json` | your saved work                                                                                                                 |
| `cameras.json`                                       | cameras you added (addresses, never passwords)                                                                                  |
| `history/`                                           | observation history, partitioned by type and date                                                                               |
| `worldpacks/`                                        | installed offline packs                                                                                                         |
| `provider-cache/`                                    | provider response cache (only for sources whose policy permits caching)                                                         |
| `tiles/`                                             | map tiles kept for Esri World Imagery, under the cap set in Settings                                                            |
| `logs/`                                              | rotating structured logs, redacted; a warning repeated every poll is written once, then as a `repeated: N` summary every 10 min |

The portable build uses the same paths, so an installed and a portable copy share data. On
Linux the same files are under `~/.config/OP-CB/` (the XDG config folder).

## Providers and credentials

Settings → Sources lists every provider with its state, refresh interval, attribution,
terms link and data policy. Enable or disable each one; changes take effect immediately.

Open a source to configure it. Each provider declares what it accepts in its own
manifest and the panel renders that, so the choices you see are the ones that provider
honours: the USGS feed window and minimum magnitude, CelesTrak catalogue groups, FIRMS
satellites and day range, the NWS contact and state filter, which public-camera packs
are on, and the local ADS-B endpoint. Clearing a field returns the provider to its own
default rather than storing an empty value. Changes apply on the next refresh.

Providers that work with no credentials: USGS earthquakes, CelesTrak satellites, NWS
weather alerts (US), adsb.lol aircraft, Digitraffic Marine AIS ships (the Baltic around
Finland), public camera catalogs, bundled airports.

| Provider                              | Credential          | Where to get it                                                 |
| ------------------------------------- | ------------------- | --------------------------------------------------------------- |
| NASA FIRMS (fires)                    | `firms.mapKey`      | <https://firms.modaps.eosdis.nasa.gov/api/map_key/> (free)      |
| AISStream (vessels)                   | `aisstream.apiKey`  | <https://aisstream.io> — review the terms before commercial use |
| Cesium ion (optional imagery/terrain) | `cesium.ionToken`   | <https://ion.cesium.com> — free tier is non-commercial          |
| Google Map Tiles (optional 3D)        | `google.mapsApiKey` | Google Cloud, your own billing                                  |
| TomTom (optional traffic)             | `tomtom.apiKey`     | <https://developer.tomtom.com>                                  |

Enter keys in Settings → Sources → _provider_ → Credentials. They are written to
OS-protected storage; the interface can ask whether a key exists but can never read it
back, and keys never appear in logs, errors or diagnostics exports. A provider without
its required key sits at `AUTH_REQUIRED` and makes no requests.

Some sources are off by default because their commercial terms are unresolved
([review](legal/COMMERCIAL-DISTRIBUTION-REVIEW.md)). Read the terms before enabling them
in a commercial setting.

## Your own sources (connector definitions)

A feed that publishes JSON, GeoJSON or CSV over HTTPS, or JSON over a WebSocket, can be
added without a release: write a definition file and put it in
`%APPDATA%\OP-CB\connectors\` (one `.json` per source). It is read at the next start
and appears in Settings → Sources under its own name, off until you switch it on, with the
attribution and terms you wrote into it and any credential it names in the Credentials
section. A file that does not validate is skipped and the reason is in the log
(`connector definition rejected`); the other files still load.

What a definition can and cannot do is fixed: it names where the data is and how its
fields map onto an object — nothing in it runs as code — and its data policy is the most
restrictive there is (no redistribution, no offline packs, no export, commercial use
unknown) until the source is reviewed and shipped with the application. The format, the
fields and worked examples are in [connectors/OVERVIEW.md](connectors/OVERVIEW.md); a
developer machine can draft one from a URL with `pnpm connector:add --url …` and check it
with `pnpm connector:test`.

## The Command Center

OP-CB starts by asking how you will work: **Online** or **Offline**. The last choice is
offered first, and the computer's own network state is shown for information; nothing is sent
to the internet until you choose. Then the Command Center opens over the map:

- **Overview**: the mode (switch it here at any time) and readiness — for each capability,
  Ready, Verification required, Setup required, Degraded or Unavailable, and why.
- **World & Maps**: Show the map (everything as before), Sources, Settings, the operating
  profile (Field / Balanced / Docked) and your packs.
- **Knowledge**: your library — ZIM files OP-CB opens itself, books downloaded from the
  Kiwix catalogue, the emergency references — plus an optional Kiwix server and Kolibri.
- **Local Intelligence**: Ollama, the model to use, a test question, and questions answered
  from your library's excerpts (what was retrieved and what the model wrote are labelled apart;
  neither is emergency or medical advice).
- **Communications**: your Meshtastic radio (status, radios heard, the test message) and
  receivers.
- **Preparedness**: your inventory, contacts and notes; due and expired items; a CSV checklist
  and a JSON backup.
- **Resources**: packs, external drives, local service ports, and devices on your own network
  approved for offline use.

To skip the start screen — a kiosk or cyberdeck that starts OP-CB by itself — start it with
`--mode=offline` or `--mode=online`: that is the choice for that launch.

Every section has **How do I set this up?**: a walkthrough with the steps, real controls, a
check after each step that passes only on what is really there, troubleshooting, and a final
test. Progress is kept; Restart starts one again. Esc or **Show the map** closes the Command
Center; the top bar's button or Ctrl+Shift+O opens it.

## Your offline library

Command Center → **Knowledge**.

- **Your library** lists the ZIM files in the library folder (inside OP-CB's data folder, so
  on your external drive when the data is there). **Open** shows a book's start page in the
  reader window; **Find** looks for pages by the start of their title across every book
  ("Water" finds "Water purification"). The reader runs no page scripts and loads nothing from
  the internet; Alt+Left / Alt+Right (or the mouse's side buttons) go back and forward.
- **Books on a drive with a portable OP-CB** are on the shelf too while the drive is plugged in:
  OP-CB looks at `OP-CB\OP-CB-data\library` at the top of each drive (Windows D: to Z:; Linux
  and macOS removable drives) and reads the books there, without copying them or writing
  anything on the drive. Unplug it and they go; plug it in and press **Look again**. A book in
  both places is shown once. The drive's emergency-reference PDFs are not included.
- **Get books from the Kiwix library** (Online mode): search the catalogue, then **Download**.
  The file goes into the library folder and is checked (size, SHA-256, and the checksum inside
  the file) before it appears. Stop it, close OP-CB, lose the connection — the next
  Download of the same book carries on. Sizes run from a few MB to about 100 GB (English
  Wikipedia with pictures); "nopic" and "mini" versions are much smaller.
- **By subject** shows what the library holds under ten subjects (medicine, farming, food and
  water, building, trades, engineering, survival, radio and navigation, teaching, science).
  Its find box looks through the titles and topics of every book and guide (try _splint_,
  _canning_, _antenna_), and through the pages of every downloaded guide: _Inside the guides_
  lists each page with all your words, its page number and the words around them. The first
  search after a download reads the guides once (a few seconds). Article titles inside a Kiwix
  book are found by the library search above.
- **Starter collection** (Online mode): choose how much room — the free space on the library's
  drive, or a drive size from 32 GB to 2 TB — and **Look up the collection**. OP-CB finds
  twenty-five Kiwix books in the live catalogue (survival, water, medicine, canning, cooking,
  gardening, energy, repair, vehicles, radio, travel, textbooks, Wikipedia, Project
  Gutenberg…), takes the essentials first and
  the fullest edition of each that fits, and lists what is too big or no longer offered.
  Choose subjects to narrow it; **Download** fetches them one after another, each checked as
  above. A book that fails is noted and the next begins.
- **Emergency references**: **Download all** fetches fifteen public-domain guides (FEMA, the
  U.S. Army, the CDC, and the USDA's home canning guide); **Open** shows one in your PDF
  viewer, offline.
- Files you already have: **Open the library folder**, copy `.zim` files in, **Look again**.
  Files made before about 2021 (older xz format) are listed but need kiwix-serve.

## The library on phones and tablets

Command Center → **Knowledge** → **On phones and tablets**: choose how long (30 minutes to 12
hours) and **Share the library**. Point a phone's camera at the QR code, or type one of the
addresses shown into its browser; the phone must be on the same Wi-Fi or network. It can read
every book, open the downloaded guides and search both — nothing else of OP-CB's, and nothing
can be changed from it.

- The address holds a code made fresh each time; **New address** makes another and the old one
  stops working. **Stop sharing** ends it at once; it also ends at the time chosen and when
  OP-CB closes, and is off whenever OP-CB starts.
- On Windows the firewall may ask the first time: allow OP-CB on **private** networks only.
- Plain HTTP: someone who can watch the network can see the pages. The private folder is never
  shared.

## The private folder

Command Center → **Prepare** → **Private folder**: your own documents (IDs, deeds,
prescriptions, insurance, contacts) kept encrypted inside OP-CB's data folder, so they travel
with it to a drive and a lost drive gives nothing away.

- **Set up**: choose a passphrase (at least 8 characters; four or five ordinary words are
  easy to remember and hard to guess). **There is no way back in without it.** Write it down.
- **Add a file…** puts a copy in; the original stays where it was (delete it yourself if it
  should not stay). **Save a copy…** writes a decrypted copy where you choose — an ordinary
  file, so delete it when done. **Remove** asks twice, then deletes the encrypted copy.
- The folder closes itself after fifteen minutes unused, and when OP-CB closes. **Change
  passphrase** keeps every file.
- After five wrong passphrases in a row, each try waits a little longer (up to a minute).

## Keeping OP-CB on an external drive

Command Center → Resources → **Where OP-CB keeps its data** shows the folder that holds
everything OP-CB writes — settings, history, saved places, downloaded maps, the inventory,
stored keys and logs — and the room left there. Two ways to put it all on an external SSD:

- **Move it** (Windows or Linux, app installed as usual): **Keep all OP-CB data on a
  drive…**, choose an empty folder on the drive (or one OP-CB already uses) and restart.
  Settings, places, zones, walkthroughs, the inventory, keys, each source's settings, your own
  source definitions and the private folder are copied; history and installed packs stay in the
  old folder — download maps again with **Save to** that drive.
  If the drive is not plugged in at the next start, OP-CB says so and offers this
  computer's own data instead; it never writes into an empty mount point.
- **Portable** (Windows): unzip `OP-CB-Portable-<version>.zip` onto the drive. The zip holds a
  folder named `OP-CB-data` beside `OP-CB.exe`; while it is there, that copy keeps everything in
  it and runs from the drive on any Windows computer, without touching the computer's own
  OP-CB data (and alongside an installed OP-CB). Remove the folder to share the computer's
  data instead. A portable copy is told about updates rather than updating itself (unzip the
  new portable zip over the old one; `OP-CB-data` is kept). On Linux the `.deb` installs into
  `/opt`; move the data instead.

Stored keys are encrypted by the operating system for one user on one computer: on another
computer they are asked for again.

**A drive that starts any computer**: Resources → the walkthrough of that name puts Ubuntu,
OP-CB and its data on one USB drive with Ventoy, so it boots most PCs — even one whose own
system will not start — into your own OP-CB, maps and library.

## Working offline

Settings → Network → **Work offline** makes OP-CB ask nothing of the internet, whether
or not the computer is connected. Sources on the internet pause (Sources says Offline), the
top bar reads OFFLINE, and every request that would leave the computer — a map tile, an
imagery frame, a place lookup, an update check, the reachability probe — is refused before
it is sent (`apps/desktop/src/main/network-gate.ts`; the log notes each host once under
`offline`). What keeps working:

- the map from what is on disk: the bundled Natural Earth world, the tile cache (Settings →
  Map tile cache; the preload fills it for the whole globe down to zoom 7 where the source
  allows it) and an installed pack's basemap;
- the timeline, replay, tracks and History, from recorded history;
- search, from the objects you have and the built-in places (countries, regions, 7,342
  cities and towns) plus a pack's places;
- satellites, moved on from the last element sets by SGP4;
- sources on this computer or your own network (a local receiver, an MQTT broker, Home
  Assistant, the camera relay). A source OP-CB asks over HTTP on another device — readsb
  on a Raspberry Pi, a weather station — needs that device approved under Command Center →
  Resources → Local network: one host at a time, private addresses and local names only.

Offline stops OP-CB's own requests; it is not a firewall, and programs you run beside it
are not affected.

Turn it off to go back online; sources resume on their next poll.

## Offline packs

**Download a map** (Command Center → World & Maps, Online mode): the whole world down to a
level of detail (zoom 6: cities and main roads; zoom 8: towns; zoom 10: most streets), the
world plus the area on the map now in street detail, or the whole planet (over 100 GB, for an
external drive). **Check the size** says exactly how big it is and how much room there is;
**Download** fetches it, checks it and installs it as a pack like any other. Download again
later for a newer map: it replaces the older one of the same kind. Map data © OpenStreetMap
contributors (ODbL), built by Protomaps.

Settings → Offline → Install pack, or:

```
pnpm worldpack build --region hawaii --include map,places,airports,earthquakes
pnpm worldpack verify hawaii.worldpack
```

Presets: `hawaii`, `japan`, `california`, `uk`, `western-europe`, `australia-east`,
`us-gulf-coast`; or `--bbox west,south,east,north`. A basemap needs a PMTiles extract
you supply (`--pmtiles`), because no basemap is bundled by default — see
[OFFLINE-PACKS.md](OFFLINE-PACKS.md) for a legal source and the exact commands.

With a pack installed, the 2D map's **OP-CB dark** and **OP-CB light** basemaps draw
its PMTiles extract, online or off; without one they are listed but cannot be chosen.

Import verifies structure, paths, checksums and source policies before writing
anything; a tampered or hostile pack is refused and leaves nothing behind. Packs
contain data only — never code.

## Connections

The **Connections** tab (right rail; or "Connections" in the command palette) has your own
receivers and servers in one place, each with its switch, whether it is answering and how many
things it has on the map:

- **Home Assistant**: the address (`http://homeassistant.local:8123`, `192.168.1.20`,
  `https://ha.example.lan`) and a long-lived access token once, for all four Home Assistant
  sources, and which to show — zones, weather, sensors, and the people of your household and
  their phones (off unless you choose it; not kept in history). **Connect** saves the token to
  the operating system's secure store and switches the chosen ones on.
- **Radios**: an RTL-SDR decoding aircraft (readsb or dump1090) or ships (an AIS decoder
  sending NMEA over TCP), and a Meshtastic node on your network — or plugged in by
  USB. **Address** opens each one's own settings.
- **Boat**: NMEA 2000 through your gateway.
- **Weather station and air**: a Davis WeatherLink Live and a PurpleAir sensor.

Only the address you give is contacted; nothing on your network is searched for. The
receivers (RTL-SDR, AIS) only receive. A Meshtastic radio transmits one thing for OP-CB: a
test message to one node, when you press Send in the Command Center's Meshtastic walkthrough
(refused while the radio has no region set). Each is also a source in the Sources tab, with its
full detail.

## Local ADS-B (readsb / dump1090)

Run readsb or dump1090-fa yourself, with its JSON output enabled. In Settings → Sources
→ Local ADS-B set the endpoint (default `http://127.0.0.1:8080/data/aircraft.json`).
OP-CB probes that one endpoint — it never scans your network. Aircraft from your own
receiver keep updating when the internet is down, and merge with remote sources on
ICAO24 without duplicating.

For a receiver on another machine on your LAN, set the trusted host explicitly; plain
HTTP is allowed only to loopback and to a host you name.

## Meshtastic (your own mesh)

If one of your Meshtastic nodes has Wi-Fi or Ethernet with its network API on (or you run
`meshtasticd` on this computer), Settings → Sources → Meshtastic mesh reads your mesh through
it: set the node's name or address (blank = this computer) and the port (4403 unless you
changed it), then switch the source on. OP-CB connects to that one node — it never
searches your network — asks it once for its node list, and from then on draws every node
that shares its position as a sensor, with its name, battery, voltage, signal, hops and any
environment readings, updated as the node hears them. A position the sender coarsened is drawn
with its uncertainty. Nodes without a position are counted in Source Health but not drawn.

Text messages are never read: their words reach no record, log or observation. The mesh can
carry other people's nodes, so this source's data stays on the computer — no export, packs or
redistribution. A node can also be plugged in by USB, with no network at all: put its serial port
in the source's "Node plugged in by USB" setting — on Windows its COM port (e.g. `COM5`; Settings →
Diagnostics lists them), on Linux its `/dev/serial/by-id/…` name. On Windows OP-CB opens the
port through Windows PowerShell (built into Windows 10 and 11). Only one program can use the port:
close the Meshtastic web app or CLI first. A node over Bluetooth is not read.

The radio's firmware version, region and preset are shown in the source's status. OP-CB
transmits one thing through it: a test message to one radio, from Command Center →
Communications, only when you press Transmit, and refused while the radio's region is unset or
its transmit is off. It shows apart whether your radio accepted it, another radio repeated it
and the radio it was for acknowledged it.

## NMEA 2000 (your boat)

If your boat's NMEA 2000 network has a gateway that serves it as Yacht Devices RAW over TCP
(a Yacht Devices YDWG-02 or YDEN-02, or another gateway or multiplexer that offers "YD RAW"),
Settings → Sources → Your boat (NMEA 2000 gateway) reads it: on the gateway's web page set one
of its servers to TCP and RAW, then give the gateway's address and that server's port here
(blank = this computer; 1457 by default) and switch the source on. OP-CB connects to that
one gateway, never searches the network, and only reads: nothing is sent onto the boat's bus.

The boat appears as a vessel at its GNSS position with its course and speed over ground, its
heading (magnetic headings are made true when the network gives the variation), depth, speed
through water, apparent and true wind, water and air temperature and pressure — whatever its
instruments send — and the Readings tab plots them over time. With two GNSS receivers on the
bus, one is used until it falls silent for 30 seconds. Ships your boat's own AIS receiver hears
are drawn as from any AIS source, named once their static reports arrive. Give your boat's MMSI
(optional) and it is the same object as when another AIS source hears it, its flag is shown,
and your transponder's reports of itself are not drawn as a second ship. Only RAW over TCP is
read: Actisense and other formats, and gateways on USB, are not.

With the boat on the map, another vessel's panel opens with **From your boat**: its range and
bearing now, and its closest point of approach (CPA) and how long until it — "2.3 nm 045° NE ·
CPA 0.4 nm in 12 min", or "opening" once it is past, or "range holding" when the two move
together. Both are carried forward from their last report on their course and speed over
ground (not their heading), and a report more than ten minutes old gives nothing. "Close" marks
a CPA under half a nautical mile within half an hour. It is worked out here, in a flat plane
round the boat, from what the two broadcast: no alarm sounds, and it is no substitute for a
lookout, radar or the AIS display's own CPA.

## Cameras

Public catalogs (Fintraffic, Live Traffic NSW, QLDTraffic, TfL JamCams, Ontario 511, DriveBC, City of Calgary, Hong Kong
Transport Department, Vegagerðin, Taiwan, IDOT's Illinois Gateway cameras, and Singapore's LTA as a source of its own) need no configuration and are on by default; Sweden (Trafikverket) needs your own
free API key, pasted in Sources → Public cameras → Credentials, and Spain (DGT) is off until you turn it on. Catalogs whose image licence is not
confirmed (Caltrans, Austin, New York City, Iowa, NZTA, Washington State, Lithuania, and — each with your own free key — 511NY, UDOT, AZ511, 511GA and Idaho 511) are a separate source, off by default, that you can switch on in Sources. For your own cameras, Settings → Cameras → Add: MJPEG, HLS and JPEG snapshot
URLs work directly. RTSP needs the optional go2rtc sidecar: download and verify it
yourself, then give Settings → Cameras the absolute path to the binary. Nothing is
downloaded on your behalf and nothing starts until an RTSP camera is actually used; an
empty path means RTSP cameras are refused rather than accepted and left dead. See
[operator/cameras.md](operator/cameras.md) for the pinned version, checksum
verification and what the sidecar is allowed to do. Credentials embedded in a camera URL are moved into protected storage on
registration. Frames are relayed through a loopback-only endpoint, are not stored, and
nothing analyses their content.

## Search

The box at the top searches as you type, on this machine only: objects on the map (callsign,
registration, MMSI, name), events, places in the built-in gazetteer (cities, airports by
name or code, coordinates such as `21.3, -157.9`, `21°18'25"N 157°51'30"W`, `21:18:25N
157:51:30W` or `21.3N157.8W` (written together, both halves need their N/S/E/W), an MGRS reference
such as `4QFJ1234567890`, a UTM one such as `4Q 612345 2358765`, or a geo URI such as
`geo:21.3069,-157.8583` as a phone shares a location, or a Google Maps link — read here, not
sent anywhere), your own places — the
locations in your collections, by title or tag ("Collected · Big Island trip"), and your watch
zones by name — commands ("switch to 3D", "source health", "aviation lens") and queries ("M5+ earthquakes last 24 hours", "earthquakes near
Japan"). Enter picks the first row: a command or query named in full runs (a query with one
match selects it, with several frames them); a place or an object flies there.

An MGRS reference goes to the middle of the square it names (1 m for ten figures, 1 km for
four). The letters are checked against the zone and latitude band, and a UTM coordinate's
point against its band letter; one that cannot be right is not flown to, and the line under
the list says why. N and S after a UTM zone are read as the hemisphere only when they cannot be
the band: `18S 585628 4511322` (S for band S, or for south?) is refused as ambiguous — write the
band (`18T`) or use MGRS. Written as the HUD writes it, with mE and mN (`33S 300000mE
3800000mN`), S is the band, so what the HUD shows can be pasted back. A UPS coordinate as the
HUD writes it (`UPS N 2000000mE 1444542mN`) is read too, inside its polar cap. Settings → Rendering → Grid reference in the HUD shows the view
centre in MGRS or UTM and gives the pointer's position (CUR) in it. Beyond 84° N and 80° S the
polar grid takes over: MGRS's bands Y and Z (north) and A and B (south), and UPS in place of
UTM. A polar MGRS reference typed in the search box needs six figures or more, or spaces
(`Z AB 12 34`), so that a callsign such as `BAW1234` is still a flight.

Nothing leaves the machine while you type. For an address or a place the gazetteer does not
know, the list offers **Search places online for …**; Enter (or a click) on it sends that one
request to OpenStreetMap's Nominatim (or Photon, Settings → Search), at most one a second,
and the answer is kept for a day. "fly to", "go to" and "take me to" are not sent: "fly to
Hilo" asks for Hilo, and "fly to" alone asks where to. Settings → Search switches online
search off. Ctrl+K opens the command palette; `/` puts the cursor in the search box.

### Links to a view

A `opcb://` link opens OP-CB at the place it names, from an email, a chat or a web
page; the installer registers the scheme (the portable copy registers itself the first time it
starts). **Copy a link to this view** in the command palette (Ctrl+K) puts the view on the
clipboard: the place, the zoom (2D) or camera height (3D), the lens and the selection. A link
pasted into the search box opens the same way.

    opcb://view?lat=19.4069&lon=-155.2834&z=11&mode=3d&show=disasters&select=…

`lat` and `lon` are needed; `z` (zoom 0–22) or `alt` (camera height in metres), `mode` (`2d` or
`3d`), `lens`, `show` and `hide` (layer ids, comma-separated) and `select` (an object or event id)
are optional. A link only moves the view and turns those switches: nothing in it is fetched or
run. One that cannot be read is refused, with the reason, and parameters this version does not
read are named in a notice rather than half read.

## Map tools

- **HUD** (H, Settings → Rendering): the view centre in degrees and degrees-minutes-seconds,
  the point under the pointer (CUR), altitude or zoom, heading, pitch and the UTC time of what
  the map shows. Closer in than 2,000 km (zoom 4 in 2D), NEAR says where the middle of the view
  is from the nearest town (`41.4 KM WNW HILO`), looked up offline once the view rests. With something selected, RNG gives the distance and bearing from it to the
  pointer. Settings → Rendering → Grid reference in the HUD adds the centre's MGRS or UTM
  reference and gives CUR, and the selection's Position, in it. With the Wind layer on (under
  Weather), WND gives the wind at the middle of the view, from where it blows (`FROM 274° 7.4 M/S`).
  Settings → Rendering → Contact sonar in the HUD (or the palette's Show the contact sonar,
  which turns the HUD on with it) adds a small north-up scope above the readout:
  what is round the selection (SEL), or the middle of the view (VIEW), as blips at their bearing
  and range out to the range rings' outer ring, the nearest 48 of the shown layers, dimmer when not
  seen lately, with a sweep (none with reduced motion).
- **Grid** (G): latitude and longitude lines spaced for the view, each named once.
- **Day and night** (N): the night side shaded, and two points on it — where the Sun stands
  overhead, and where the Moon does, with how much of it is lit — moved once a minute. With the
  timeline replaying or scrubbed back, they are for the timeline's time.
- **Satellite footprint**: a selected satellite gets two rings round the point beneath it —
  where it is above the horizon (dashed) and where it is at least 10° up, the elevation its
  listed passes start at. A selected aircraft in the air (300 m up or more) gets one dashed
  ring, its **radio horizon**: inside it a receiver at sea level has a line of sight to it
  with standard refraction — about 425 km at 35,000 ft — the best an ADS-B receiver on the
  ground could do; hills, the antenna and the receiver's own height change it.
- **Range rings** (R): four rings round the selection at a round spacing chosen from the view,
  each labelled with its distance; they follow the selection as it moves.
- **Course vector**: a selected ship or aircraft that is moving gets a dashed line from its last
  report to where it will be if nothing changes — 12 minutes ahead for a ship along its course
  over ground, with a tick every 3; 5 minutes for an aircraft along its track, a tick every
  minute. Nothing is drawn on the ground, for a ship under 1 knot or one that sends no course,
  or from a report more than ten minutes old. With your boat on the map (NMEA 2000) and another
  vessel selected, the boat's vector is drawn too, and where the two will be at their closest
  point of approach, joined and named ("CPA 0.4 nm · 12 min"; red under half a mile within half
  an hour).
- **Measure** (M, or the ruler beside 2D/3D): every click adds a point; the panel gives each
  leg's distance and initial bearing and the total. **Area** closes the shape back to the first
  point and gives the area it encloses (hectares and acres for a field, nmi² and mi² beyond),
  or says the outline crosses itself. Distances, bearings and areas are on the WGS84 ellipsoid
  and agree with GeographicLib (areas within 0.01% for a shape 1,000 km across, 0.2% for one
  the size of a continent); within a fraction of a degree of the antipode a distance is the
  spherical one, within 0.1%. The line is drawn along the great circle. **Export** saves the
  line — or with Area on, the shape — as a GPX route, KML (Google Earth, ATAK) or GeoJSON.
  With Area on, **Watch** makes the shape a watch zone (one across the 180° meridian too).
- **The map by keyboard**: Tab to the map (or click it); then the arrow keys move the view, the
  plus and minus keys zoom, and Shift with the arrows turns and tilts it — on the globe and the
  2D map alike. `]` selects the next object out from the middle of the view and `[` the one
  before (a screen reader hears what was selected). What's here is in the command palette
  (Ctrl+K) for the middle of the view.
- **Files on the map.** Drop a GeoJSON, TopoJSON, KML, KMZ or GPX file onto the map (or
  "Draw a file on the map…" in the command palette) and its shapes are drawn for this session,
  each file in a colour of its own, with names as labels — a point's beside it, a named line's
  or area's at a small dot on it; the view goes to it. A card at
  the lower left lists the files: tick one off to hide it, go to it, or remove it. Only shapes
  and names are read — a KML's network links, remote icons, overlays and balloons are left out,
  so a file never makes the app fetch anything — and nothing is kept when the app closes. To
  keep a file as a source that updates, use a connector definition (docs/connectors/files.md).
- **What's here** (right-click the map, or "What's here?" in the command palette for the
  middle of the view): a card beside the point naming the nearest town and how far and which
  way the point is from it ("41.4 km WNW of Hilo"), the point's coordinates in degrees and
  degrees-minutes-seconds and its MGRS (or UTM, as chosen for the HUD) — click one to select it
  whole, then Ctrl+C — how far it is from home and from the selection, and where the Sun and the
  Moon are there; with a satellite selected, its next pass over the point and whether it can be
  seen with the eye; and with a WMS overlay drawn (weather radar, infrared, lightning density), what
  its source says lies under the point ("Reflectivity 35 dBZ" for the radar; the service's own
  name where nothing more is known), with its credit and the frame it is for. From it: **Centre here**, **Measure from here** (starts the measure tool at
  the point), **Watch here** (a 50 km watch zone round it) and **Collect** (into the active
  collection). Esc, its close button or a click on the map puts it away. The town comes from
  the lists bundled with the app (the built-in places and Natural Earth's 7,342 cities and
  towns) and, within 100 km, the places of an installed worldpack — all offline.
- **Sun and Moon** (in the selection panel, for anything with a position but a satellite):
  where the Sun and the Moon stand from there — degrees up or below the horizon, and bearing —
  the next sunset, sunrise, and civil dusk and dawn (the Sun 6° down), how much of the Moon is
  lit and its phase, and the next moonrise and moonset. Times are UTC to the minute, with how
  long until each. Where the Sun or the Moon does not rise or set in the next two days (polar
  day or night, white nights) the panel says so. Replaying or scrubbed back, it is for the
  timeline's time (What's here too; a satellite's next passes stay from now). Worked out offline, for the
  ground at sea level; it agrees with Astronomy Engine within seconds for the Sun and a couple
  of minutes for the Moon, more loosely beyond the polar circles.

**Street view** on the card asks Panoramax — the open, federated street-level imagery project,
no key — for pictures within 150 m, on that press only, and shows the nearest with when it was
taken, how far and which way it looks, its author and its own licence (mostly CC BY-SA 4.0); a
click opens it on Panoramax, Previous and Next step through the rest. Where Panoramax has
nothing within reach, KartaView (Grab's open street-level imagery, CC BY-SA 4.0, no key) is
asked next, and its pictures are shown the same way. Pictures are shown live and never kept.
Off with online lookups (Settings → Search) and offline.

## The sky overhead

The **Sky** tab (on in the Space lens; anywhere from the command palette, "Open the sky")
shows the satellites above the horizon now, from your home view or the middle of the map: a
polar plot — the zenith in the middle, the horizon round the edge, north up and east right,
as on the map — with the Sun and the Moon when they are up, and the highest thirty listed
with how high they stand, their bearing and how far away they are. A bright dot is lit by the
Sun, a dim one is in the Earth's shadow; "could be seen" marks one sunlit, 10° up or more, in
a sky dark enough (the Sun 6° or more down). **Leave out Starlink** thins the plot; **Only
those you could see** keeps the ones to look up for. Both are applied before anything is
counted or cut, so the line under the title counts the whole sky with them; up to 500 are
drawn (the tab says when there are more) and **Show all** lists every one drawn. Picking one
selects it. It is worked out on this computer every five seconds from the positions the
satellite source propagated, for the CelesTrak groups it loads (Sources), carried to now;
nothing is looked up. A satellite whose position is more than a minute behind (the source has
stopped working positions out — see Sources) is left out rather than drawn where it was, and
the tab says how many. From the middle of the map, the place is taken once the view has
rested for a moment, and every five seconds while it keeps moving (following a satellite).
It is always the sky now: with the timeline replaying, the tab says so.

With the **Aurora forecast** source on (Sources; NOAA SWPC, off by default), a green line
above the plot gives the chance of aurora overhead at the same place — "Aurora: 10–30% chance
overhead at 20:08 UTC", the band of SWPC's forecast the place lies in and the time it is for —
and says when the sky there is not dark enough to see it. The same areas are drawn faintly on
the map. Outside every area, or with the source off, there is no line.

The line under it is the **planetary K index**: how disturbed the Earth's magnetic field is,
0 to 9 for the whole planet, for the latest three hours — "Kp 3.3 (unsettled)", and from Kp 5 a
geomagnetic storm on NOAA's scale (G1–G5), when aurora reaches lower latitudes. It is asked of
NOAA SWPC only while the Sky tab is open, at most every 15 minutes, and not while offline.

## Watch zones and notifications

The Watch zones tab of the right-hand rail: a circle round the middle of the view with a
radius, or a polygon from typed coordinates. A zone watches the event types you tick (earthquakes, warnings,
storms, objects entering it …) at or above its minimum severity. Every hit is an event in the
feed. Whether it also interrupts you is the zone's to say:

- **In-app** shows a notice in the window.
- **Desktop** shows a Windows notification, only for hits at or above the zone's desktop
  minimum severity (INFO ones make no sound). One hit raises one notification.
- **Quiet hours** hold back both for anything below SEVERE; the event is still listed.

The same object or event in the same zone notifies once in six hours unless its severity
rises.

Zones also come from elsewhere: **What's here → Watch here** (50 km round a point), the measure
tool's **Watch** (its shape, with Area on), and the tab's **import** button, which reads the
shapes of a KML or GeoJSON file — an area drawn in Google Earth, ATAK or QGIS — as new zones
(points and lines are left out, and the notice says so; a shape across the 180° meridian is kept). The
**export** button writes every zone to KML or GeoJSON; a circle goes out as a polygon with its
centre and radius alongside, and comes back a circle from either.

**Pass alerts.** On a satellite's panel, **Alert me before it passes over home** (a home view
must be set) gives a notice a few minutes before it rises over your home view — by default
only for passes you can see with the eye (the satellite sunlit, the sky dark), 10 minutes
ahead, in the app; the same switches choose the lead (2–60 minutes), every pass, and a Windows
notification too. Up to 20 satellites; Settings → Home view lists them and stops any. The
passes are worked out on this computer from the element sets it keeps, and the alerts come
only while OP-CB is running.

**Aircraft emergencies.** An aircraft that squawks 7700 (general emergency), 7600 (radio
failure) or 7500 (unlawful interference), or sends the ADS-B emergency status (minimum fuel,
downed among them), is an event in the feed and on the map, red, under the Overview and
Aviation lenses, named by its callsign: "UAL123: general emergency (squawk 7700)". It is drawn
on the aircraft, and only while it goes on; it ends when the code is cleared or the aircraft
has not been heard for fifteen minutes, and an aircraft heard again within half an hour
carries on the same event. Tick **An aircraft broadcasts an emergency** in a zone to be told of
one inside it. It is what the aircraft broadcasts: a squawk is set by hand and is sometimes
set by mistake and cleared within minutes.

**GPS interference.** Where aircraft report degraded satellite navigation — two or more in a
0.5° square, at least 2 % of the aircraft there with a navigation integrity — the square is
drawn in amber under the Overview and Aviation lenses: "GNSS interference likely near 33.25°N
44.25°E", MINOR at 2–10 % and MODERATE above 10 %, gpsjam.org's bands, over the last ten minutes.
It is read from what the aircraft broadcast (NIC and NACp, and when its GPS fix was last good —
an aircraft that has lost GPS is still placed, by multilateration), so it covers only where
aircraft fly with ADS-B, and an aircraft's own receiver can
fault: a sign of jamming or spoofing, not proof. Tick **Aircraft report degraded GPS** in a
zone to be told of one inside it.

**Distress beacons.** An AIS-SART, a man-overboard device or an EPIRB-AIS that any AIS source
hears transmitting as active is an event, SEVERE, under the Overview and Maritime lenses:
"Man overboard: 972111222". It is drawn on the beacon as it drifts, and ends when the beacon
stops or has not been heard for ten minutes. Their test transmissions, and reports that do not say
the beacon is active, raise nothing. OP-CB tells no coastguard: on the water, the VHF and
the coastguard come first.

## Diagnostics

Help → Diagnostics shows version and channel, runtime, per-provider health, database
backend and size, installed packs, renderer and GPU, sidecar status, updater state and
disk usage. **Export Diagnostics** writes a redacted bundle (secrets removed, home
directory replaced with `~`) — review it before sharing.

From a source checkout, `pnpm run doctor` checks the machine: Node version, installed
dependencies, Cesium assets, DuckDB availability, bundled data, provider configuration,
write permissions, and optional sidecars. Checks that cannot run report `SKIP` with the
reason rather than a false pass.

## Updates

OP-CB keeps itself current. Shortly after it starts, and every four hours while it runs, it
asks the project's GitHub releases whether there is a newer version. On Windows a newer version
downloads in the background, and a card over the map says **OP-CB X is ready — Restart to
update**: press it and the app closes, installs the update without the installer's wizard and
opens again; press **Later** and it installs the next time you quit. Nothing is asked while
working offline.

The version running is under the OP-CB wordmark at the top left — on the start screen, the map
and the Command Center — as `v0.7.4 · f021db71`: the version and the build's commit. It is read
from the program each time it starts, so after an update it is the new one. The commit tells a
test build of a branch from the release with the same number.

Settings → Updates: **Update automatically** (on by default; off, the card offers **Download and
restart** instead), **Include pre-release builds**, and **Check now**. Builds are not code-signed
yet: a download is checked against the hash the release itself publishes, the same check as
downloading the installer by hand. A prerelease never replaces a stable installation unless you
opt in, and an older version never replaces a newer one (ADR-012). On Linux the `.deb` is
installed by the package manager, so the card only says a new version exists.

## Backups

Everything worth keeping is JSON or Parquet under `%APPDATA%\OP-CB\`. Copy that
directory while the app is closed. To move to another machine, copy it across —
`credentials.json` will not decrypt there (it is bound to the Windows account), so
re-enter keys. Collections and lenses can also be exported individually from the
Collections panel.

A collection's export button offers four files: the **collection file** (everything in it,
to import again — a collected object whose sources do not allow export, or that has left the
map, keeps its name but not its position), and its places as **GPX** waypoints (GPS units and navigation apps),
**KML** placemarks (Google Earth, ATAK) or **GeoJSON** points (QGIS). Your own places always
go out; a collected aircraft, ship or other object only while it is on the map and every
source behind it allows export — the notice says how many were left out. **Import** takes
the same files back: a collection file as it was, or a GPX, KML or GeoJSON file as a new
collection of its waypoints, placemarks or points (named after the file; tracks, routes and
shapes are not places and are left out, and the notice says how many). Importing the same
file again changes nothing.

What is on the map goes to a file from the command palette (Ctrl+K): **Export visible objects**
as GeoJSON, CSV or KML (placemarks for Google Earth or ATAK, a folder per type), and **Export
last search** the same way; a selected object's recorded track goes out from its History
section as GPX (each point timed, for GPS tools and replay elsewhere), KML, GeoJSON or CSV.
Each source's terms decide: objects from a source that does not
allow export are left out, and the notice names it.

To reset a corrupt installation: close the app, rename `settings.json`, reopen.
OP-CB preserves a corrupt file as `settings.corrupt-<timestamp>.json`, starts from
defaults and reports the finding in Diagnostics rather than deleting your data.
