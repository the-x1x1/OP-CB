# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versioning: [semantic versioning](https://semver.org/).

## [Unreleased]

## [0.7.10] — 2026-12-09

- **The installed app reads the books on a drive plugged in.** When a drive carries a portable OP-CB
  with books (`OP-CB\OP-CB-data\library` at the top of the drive), its books appear in Your library,
  in search and in Ask the library while the drive is plugged in — no need to start the drive's own
  copy of the app. They are read where they are, nothing is written to the drive, and they go when it
  is unplugged. Your library says which folder they come from. (The drive's emergency-reference PDFs
  are not included.)

## [0.7.9] — 2026-12-06

- **A Meshtastic radio over USB on Windows.** Settings → Sources → Meshtastic mesh → "Node plugged
  in by USB" now takes a COM port (e.g. `COM5`) on Windows as well as a `/dev/serial/by-id` name on
  Linux, so a radio on its cable shows on the map with no Wi-Fi and no network. Windows has no
  serial API Node can use and OP-CB adds no native module, so the port is opened by Windows
  PowerShell's built-in serial class, started with a fixed script that only passes bytes (ADR-003
  amendment 2026-12-06). DTR and RTS are held off so opening the port does not restart an ESP32. A
  busy port says another program has it (close the Meshtastic web app first). Tested against a
  stand-in for the bridge; not yet against a radio on a real COM port.
- **Diagnostics on Windows lists the radios plugged in.** Settings → Diagnostics now shows each COM
  port (naming the CP210x/CH9102 chips ESP32 radios use, and the setting to put it in) and any
  RTL-SDR stick, with whether it has the WinUSB driver SDR programs need or what to do in Zadig.
  Before, this was Linux only.

## [0.7.8] — 2026-12-05

From retesting 0.7.7 on the drive.

- **One article once in a library answer.** WikiMed and MDWiki are the same encyclopedia, so 0.7.7 could
  give “Safe drinking water” from both and spend two of the eight places on one article. Pages with the
  same title are now given once.
- **Bullet lists in an answer show their bullets.** The base style took the marks off every list, so a
  model's “Warnings” list read as loose lines.

## [0.7.7] — 2026-12-05

What testing 0.7.6 on the drive with 91 books found, fixed.

- **Ask the library finds the right pages.** A question is cut to its subject words; titles are looked
  up by those words and their pairs, the likely pages and every page of a small practical book
  (Hesperian's guides, the drive guide) are read, and each is scored by the words its text holds
  (ADR-015 amendment). 0.7.6 answered “How do I make water safe to drink?” from the articles titled
  “Make” and “Safe”. The model now gets the part of each page about the question, not its first lines.
- **Answers read as written.** The model's headings, lists, bold and italics are shown as such, not as
  `**` marks; still as text, never as markup.
- **The first look at a large library** says “Reading the library…” instead of “No books in the library
  yet”, and waits up to five minutes (91 books on a USB drive took about two; the request gave up at
  one). The readiness check says the library is still being read.
- **A blank cover picture** (all white or see-through) shows the book's letters instead.

## [0.7.6] — 2026-12-04

The library made to browse: covers by subject, a start-here banner and questions answered from
the books.

- **The library as a wall of covers.** Your library opens on a search box, a row of shelf chips, a
  "Start here" banner (the drive guide, or the essentials on the shelf), the books opened last, and one
  sideways-scrolling row of covers per subject — Emergency & medical, Survival & practical skills,
  Encyclopedias & reference, Science, math & textbooks, Technology & computers, Video courses & talks,
  Books, literature & culture. A cover shows the book's own picture (`Illustration_48x48@1`, new
  optional `LibraryBook.illustration`), its title and size; hovering shows what it is for.
- **Ask the library** (ADR-015). A question in your own words is answered by your local AI from pages
  OP-CB finds in your books and emergency references, and only from those: the answer lists the pages,
  each opens in the reader, and when nothing matches the model is not asked at all.

## [0.7.5] — 2026-11-23

What the first look at 0.7.4 on a screen found, fixed: online in seconds after the start
screen, the running version shown at the top left, quitting that waits for the history to be
written, and a watch zone or a circle that crosses 180° or a pole. Then testing since 0.7.4 in the
build container — fuzzing every feed reader, importer and request, the app run with 150,000
aircraft and under other time zones — and what it found: searches and queries that failed or
crawled with very many objects, times read in the computer's own zone, feed numbers too large to
mean anything, and memory a busy watch zone never gave back.

After the first cut of 0.7.5 (2026-11-14), held back before it was published: every function
tested on its own and in generated runs, and what that found — changes asked for together that
undid one another, list and key files that did not read being taken as empty and written over,
a clock put back holding sources off, late answers undoing what came after them, and failures
shown as "internal error" or as nothing at all. And, to carry what a survival drive carries: the
library by subject with a starter collection fitted to a drive, search inside the downloaded
references, an encrypted private folder, the library on phones and tablets, and a walkthrough for
a drive that starts any computer. Checked in the build container (the full test suite,
typecheck, licence, boundary and connector checks) and with the repository's own formatter on
the operator's computer; 0.7.4 and a build from 2026-11-13 were run on the operator's computer,
this release itself not yet.

### Added

- **The library on phones and tablets** (Command Center → Knowledge → On phones and tablets):
  for 30 minutes to 12 hours, phones and tablets on the same network read every book, open the
  downloaded guides and search both in their browser, read only. A QR code of the address (the
  encoder is OP-CB's own; every version and mask checked against OpenCV's decoder) or the address
  typed. Off at every start; ends at Stop, at the time chosen and when OP-CB closes. A fresh
  code in every address (twenty wrong ones and a device is not answered), private networks only,
  the computer's own address as `Host` only, GET only, no script in pages, no referrer. Threat
  model T20.

- **Search inside the emergency references** (Command Center → Knowledge → By subject): the
  find box also searches the pages of every downloaded guide, and lists each page that holds
  every word — guide, page number and the words around the match — with Open beside it
  (`library.references.search`). Each PDF's text is read once, after its download or at the
  first search, into `<id>.text.json` beside it, tied to the PDF's SHA-256, size and time: a
  file changed or downloaded again is read again. Encrypted guides and guides whose pages are
  pictures are named as not searched. The PDF reader is OP-CB's own
  (`packages/offline/src/pdf-text.ts`; no new dependency): classic and compressed
  cross-references, object streams, Flate/ASCIIHex/ASCII85, simple fonts with their encodings
  and widths, composite fonts through their Unicode maps, forms and annotation appearances;
  every size bounded, never throws. Run over the 1,104 real-world PDFs of Mozilla pdf.js's test
  corpus: no failure or hang (slowest 0.6 s), 98.3 % of the words poppler's pdftotext finds.

- **Walkthrough: a drive that starts any computer** (Command Center → Resources). How to put
  Ubuntu, OP-CB and OP-CB's data — maps, library, private folder — on one USB drive with Ventoy
  and a persistence file, so it boots most PCs (and Intel Macs), even one whose own system no
  longer starts, and also carries the Windows portable copy. Secure Boot's one-time key
  enrolment, start-up menu keys, and what cannot start it (Apple-chip Macs, Chromebooks) are
  said; the last step checks the library on the drive holds a book.

- **A private folder for your own documents** (Command Center → Prepare): IDs, deeds,
  prescriptions, insurance, contacts — encrypted inside OP-CB's data folder with a passphrase
  only you know (AES-256-GCM under a random data key, the key wrapped with scrypt), names and
  dates included. Files go in through the open dialog and come out as a copy through the save
  dialog; the folder closes itself after fifteen minutes unused and at quit; changing the
  passphrase keeps every file; wrong passphrases are slowed after the fifth. Moving the data to a
  drive carries it along. No recovery without the passphrase — said before setup. Threat model
  T19.

- **Nine more public-domain references**: the USDA _Complete Guide to Home Canning_ (2015
  revision), its seven guides — principles, fruit, tomatoes, vegetables, meat and fish, pickles,
  jams; the Army's FM 5-426 _Carpentry_ (1995) and FM 3-25.26 _Map Reading and Land Navigation_
  (2001), both approved for public release. Fifteen in all, downloaded and checked like the
  first six. Copies whose distribution is limited (TC 3-25.26, FM 24-18) were left out.

- **The library by subject, and a starter collection fitted to a drive** (Command Center →
  Knowledge). _By subject_ has a find box over the titles and topics of every book and
  downloaded reference (word starts, any case, accents ignored, title matches first; inside a
  subject when one is chosen), and puts the books and downloaded references under ten subjects —
  medicine, farming, food and water, building, trades and repair, engineering, survival and
  defence, radio and navigation, teaching, science — and opens them from there. _Starter
  collection_ looks twenty-five Kiwix books up in the live catalogue — post-disaster, water,
  the medical library, FAS Military Medicine, WikiMed, the USDA canning guide, food
  preparation, knots, Appropedia, Gardenology, Energypedia, Wikipedia, iFixit, Wikivoyage,
  Wikibooks, the Arch Linux wiki, Project Gutenberg, and the Stack Exchange answers on the
  outdoors, amateur radio, gardening, cooking, sustainable living, vehicle mechanics, home
  improvement and electronics; every name checked against the catalogue on 2026-11-22 — by
  exact file name, fits them to the free space or a drive size (32 GB to 2 TB;
  a tenth kept back), the essentials first and the fullest edition that fits, skips what the
  library holds, names what is too big or no longer in the catalogue, and downloads them one
  after another with the same checks as a single book (`library.collection.lookup`,
  `library.download.start` `kind: 'collection'`, at most 30). A book that fails is noted and the
  next begins; a stop keeps what is there.

- **Search reads two more ways of writing a position:** degrees, minutes and seconds with colons
  (`21:18:25N 157:51:30W`), and the two halves written together when each has its own letter
  (`21.3N157.8W`, `N21.3W157.8`). Without both letters (`21.3N157.8`) it still declines.
- **The running version at the top left**, under the wordmark on the start screen, the map
  and in the Command Center: `v0.7.4 · f021db71` — the build's own version and commit, read at start, so after an
  update it is the new one; the commit tells a test build from the release it follows.
- **Contact sonar in the HUD** (Settings → Rendering): a small north-up scope above the
  readout showing what is round the selection, or the middle of the view, at its bearing and range
  out to the range rings' outer ring, with a sweep. Off by default; also Show the contact sonar in
  the palette.
- **Wind on the globe**: a `wind` layer of arrows — every 10° of NOAA's GFS 10 m wind, read
  from NOAA CoastWatch's ERDDAP server without a key — pointing where the wind blows, longer
  and warmer the stronger it is, a Wind layer under Weather; with it on, the HUD's WND row gives the
  wind at the middle of the view. Each arrow is named by its place ("Wind at 25°N 165°W") and,
  selected, says the wind the way a forecast does: "7.0 m/s (14 kn) from ENE (075°)", its Beaufort
  force and the forecast step. Add a source drafts a pasted ERDDAP wind URL as a wind source, and reads
  any ERDDAP table (buoys, stations) by column name. The definition is in `connectors/examples/weather/`, off
  until its licence wording is confirmed.
- **Live transit vehicles from GTFS Realtime feeds**: a `gtfs-rt` connector reads an agency's
  vehicle positions (protobuf, decoded without a new dependency) — route, trip, stop, status,
  occupancy, speed and heading. Definitions for the seven feeds with licence records (MBTA,
  CapMetro, Metro Transit, OVapi, Entur, TransLink, HSL) are in `connectors/examples/transit/`,
  off until each licence is confirmed. MBTA's, Entur's, Metro Transit's and OVapi's feeds have
  been read live; four MBTA vehicles are kept as a recorded test. A selected vehicle
  has a Transit section: its route, trip, where it is on the trip, how full it is and whether it
  is accessible, in words. Add a source recognises a pasted GTFS Realtime URL and drafts it with the same
  mapping.
- **A Traccar server on your own computer or network can push positions live**, as a public
  one could: a local definition may have a `websocket` whose URL is
  `ws://localhost/api/socket`, and the socket opened is `ws://` to the host and port in the
  source's settings, with the same token. Plain `ws://` goes only to this computer or the host
  you named.

### Changed

- Public cameras: a pinned frame path is held as a folder even when written without its
  closing slash (`host/snap` no longer admits `/snapshots-private/…`). Every pack's entries
  end in a slash today, so no camera changes.
- When an RTSP camera cannot be handed to go2rtc, the error says only that go2rtc could not
  be reached or did not answer. The request that failed carries the camera's login in its
  address, and the error used to be built from whatever the failure said.
- A camera's HLS playlist is rewritten more strictly before the player sees it: a carriage
  return on its own counts as a line ending, and a tag whose `URI=` value is not in quotes
  is left out. Neither is valid HLS, and a reference hidden that way went to the player as
  written rather than through the relay. A test now runs 4,000 hostile playlists through
  the rewrite and through what the relay would then fetch.
- A map archive whose directory does not decompress is refused as a damaged map archive,
  in those words, rather than with the compression library's own ("incorrect data check").
  The library, map-archive and pack readers are now tested against damaged files.
- A longitude already between -180° and 180° is no longer put through the arithmetic that
  brings others into range, which cost it its last digit (-179.9999 came back a hair west of
  itself, and so outside a box whose edge it was). Nothing shown moves by an amount that can
  be seen; the helpers now agree with each other exactly, and a test holds them to it.
- The live spatial index answers a question whose south edge is exactly 90°N, or whose west
  edge is exactly 180°E, with what lies on that edge; it looked one row or column past the
  grid and found nothing. No screen asks such a question in ordinary use. The index is now
  tested against a plain search of everything it holds.
- The map's presentation pass leaves out an object whose position is not on the globe, and
  turns no icon by a heading that is not a number. Positions are checked where they come in,
  so this is a second line: one such value handed to the 3D globe is an error on every frame.
- Tables keyed by an object type or a source id are read by their own entries only, so a
  name every JavaScript object already answers to (`constructor`) is an ordinary name there.
  A source can be given that id and worked before this too (there is now a test that runs
  one end to end); an object type cannot, since a definition's type must be one of the world
  model's, so the faults this removes — an object that could not be sent to the page, a
  motion towards nowhere, a count that came out as text — could not be reached.

- **Taking in a large poll is faster:** the list of the 5,000 most recent observations was
  trimmed at every one, moving all 5,000 along each time; it is trimmed in batches now (150,000
  aircraft taken in: 1.5 s instead of 2.4 s).

- **Search and queries over many objects are faster:** when only the first few are wanted (a
  search row's count and its first match), the best few are kept as the objects are read instead
  of sorting them all — 150,000 aircraft with different times: about 0.1 s a query instead of 2 s.
  A search by name builds rows only for the matches it shows.

- **Search says a calendar day is UTC:** "fires today" is titled "Fires (today, UTC)", and so
  are yesterday, this week and this month — as every time in the app, they are UTC days.

- **A watch zone can cross the 180° meridian**: the measure tool's Watch and the zone import keep
  a shape over the Aleutians or Fiji as drawn, instead of refusing it and asking for one shape
  each side.

### Fixed

- Command Center: a status answer that came back after a later press (a download's Start or
  Stop, a mode chosen, the shelf read again) no longer undoes it. A poll still saying "idle"
  after Start showed the download as not running and stopped following it. In 0.7.4 too.
- Choosing one thing on the map and then another before the first had loaded could show the
  second as gone ("no longer in the live world") when the first turned out to be: the late
  answer was applied to whatever was chosen by then. In 0.7.4 too.
- Keeping all data on a drive now copies each source's settings (a Home Assistant address, a
  receiver's port) and the operator's own source definitions along with the rest. They were
  left behind: on the drive those sources came up unconfigured, or were gone, while their keys
  had come along. In 0.7.4 too.
- Map tile cache: a tile used again while the cache was being trimmed to its size is kept;
  it was deleted from under the map and, fetched again, counted wrong until the next start.
  In 0.7.4 too.
- Clearing the map tile cache when some tiles could not be removed (one held open on
  Windows) shows what is left instead of an empty cache, and the size cap counts it again; the
  tiles left were counted nowhere until the next start. In 0.7.4 too.
- A walkthrough started over when the change could not be saved says that it may come back at
  the next start, instead of looking done. In 0.7.4 too.
- Preparedness inventory: a record that could not be saved says why (it said "check the
  fields"), a removal that failed says so (it did nothing without a word), and an export to a
  file that could not be written says so instead of looking like a cancelled dialog. In 0.7.4
  too.
- Library: a library folder that cannot be read (on a drive that is gone, or not a folder)
  says so beside the books, and a search says why, instead of "internal error" or an empty
  shelf with no reason. In 0.7.4 too.
- Air sensor (PurpleAir on the local network): a time that does not exist (30 February, 24:00)
  is no longer moved into the next day; the reading is marked with the time it was fetched,
  as for a sensor that gives no time. In 0.7.4 too.
- History: an observation dated before the year 1000 (`0001-01-01`, the date some feeds send
  for "none") made a partition name that cannot be written, so its write failed, was logged as
  an error and showed history as failing. It is stored by its day and swept by its age. In
  0.7.4 too.
- Satellites: an orbit whose epoch names a date or time that does not exist (30 February,
  24:00) is refused, not moved into the next day and drawn where the satellite is not. In
  0.7.4 too.
- Looking through a few sources' details no longer uses up the ten-a-minute budget the key
  channels share, so the key typed next is not refused as "rate limited". Each key's presence
  is asked once in half a minute instead of at every look (twice per source). In 0.7.4 too.
- Saving a source from an address when its definition cannot be written says why instead
  of "internal error"; a file cut short (a full drive) is taken away rather than left in the
  folder as one that does not load. In 0.7.4 too.
- A key that could not be saved (the key file held by another program) says so, and that it
  is in use and saved with the next change, instead of "internal error"; the key's field then
  shows it as stored. In 0.7.4 too.
- A settings change that could not be saved (the file held by another program) says so,
  and that the change is in use and saved with the next one. It was shown as a refused change
  with the system's own message, or as "internal error" from a vault, a mode or a source
  switch. The window is told of the change in use, so it no longer shows the settings from
  before it. In 0.7.4 too.
- Moving the data folder when the drive's mark or the note pointing at it cannot be written
  says so (the button showed nothing). A mark that fails takes back what was copied; a note
  that fails leaves the folder ready, taken as it is when chosen again. In 0.7.4 too.
- Command Center downloads: starting or stopping a map download, or stopping a library
  download, whose request fails says why beside the buttons, instead of nothing. In 0.7.4 too.
- Command Center library: a search by title, a search of a book, a question to the library
  and opening a page that fail say why, instead of showing nothing. A book search is held to
  the 200 characters the server takes; a longer one was refused without a word. In 0.7.4 too.
- The local AI test and the radio test say so when their request fails (Command Center),
  instead of the button going back with nothing shown. For the radio, the window says it is
  not known whether anything was sent, and shows no report the radio did not give. In 0.7.4 too.
- A file or folder dialog left open for more than a minute no longer ends its request with
  "request timed out" while the export or import goes on after the choice. The local AI test
  gets its three minutes, and the radio test its minute for the delivery report: both were
  cut off at a minute, and the radio's report of what it did was lost. In 0.7.4 too.
- Going back to this computer's own data folder when the note naming the drive's folder
  cannot be removed (held open by another program) says so and changes nothing. The button
  showed nothing, and the next start went to the drive all the same. In 0.7.4 too.
- A link, a local service's page or a folder that the system cannot open (no program for
  it, or a folder that cannot be made) says what could not be opened and why, instead of
  "internal error". A local service's page (the library, Kolibri) said nothing at all: the
  Command Center now shows the reason beside the control pressed. In 0.7.4 too.
- Importing a collection when a thousand imported copies of it already exist says so, and
  that removing some lets it import again, instead of "internal error". In 0.7.4 too.
- On Windows, the settings, the key file, the lists and each source's settings are read again
  for a moment when a virus scanner, OneDrive or the search indexer has the file open right
  then, as saving already did. Settings held at start stopped the app starting; the others
  read as unreadable until the next change. In 0.7.4 too.
- **A computer clock set years ahead deleted all movement history at the next sweep**: ages
  are taken from the clock, so every record looked expired. When the clock is more than a week
  past the newest history there is, the sweep now deletes and thins nothing by age, and says
  so in the log, until data comes in near the clock's time again (which, with any source
  running, is within minutes once the clock is right). The size cap, which does not read the
  clock, still applies. History also stops being trimmed by age while every source is off for
  more than a week. In 0.7.4 too.
- **A key in an address pasted to add a source** (`?appid=…`, `?key=…`, `?token=…`) is taken
  out of the address when the source is drafted, kept in the key store (the OS-protected one)
  and named in the definition as the credential the source sends with each request; the draft
  the window shows never holds it. Before, the window refused such an address ("leave the key
  out"), and a few names it did not know (`jwt`, `pass`, `passwd`, `session`) went through and
  were written into the definition file as typed, a key on disk in plain text (in 0.7.4 too).
  The window and the drafting now go by the same names. An address with two keys is refused (a
  definition attaches one), as is a definition saved from the app with a key typed into its
  address. Definition files already in the folder are read as before.
- **A source switched on and then off again before it had finished starting came back on at
  the next start.** The switch-off took effect and the Sources panel showed it off, but the
  switch-on, finishing last, wrote "on" to the settings file. Each switch now writes what the
  source is when it finishes, not what that request asked; the same for a connector
  definition's switch. In 0.7.4 too.
- **A camera removed, or saved again without its login, while it was still being saved with
  one came back as it was before.** A camera with a login waits for the secure store before
  it is listed; a change asked for during that wait finished first and was then undone: the
  camera came back to the list, or with the login it had just been saved without.
  Camera changes now take turns in the order asked. In 0.7.4 too.
- After the computer's clock was put back, a watch zone's new entries were folded into a toast
  of the same zone still on screen from before the change, however long ago that was by the
  clock, rather than raising one of their own. In 0.7.4 too.
- Adding a source from an address whose answer could not be drafted (a web page, JSON with
  no list of records in it) said only "internal error (details are in the application log)".
  It now says why: the sample is neither JSON nor CSV, no array of records was found, and so
  on. In 0.7.4 too.
- Adding a 65th pack publisher from a key file said "internal error" rather than that 64 is
  the most there can be. In 0.7.4 too.
- **A list file that was there but could not be read was taken as empty, and the next save
  wrote over it.** Collections, watch zones, lenses, walkthroughs, the preparedness inventory
  and the camera list: if the file was held by another program when the app started (OneDrive
  and virus scanners do this on Windows), or could not be read for another reason, the list
  showed empty and the first change wrote the one new item over the whole file. Now the list
  shows empty but nothing is written over the file; the first time the window asks for it, a
  notice says why and that what it holds is kept; a change is refused with the reason until
  the file reads, and it is read again at each try. An unreadable file that cannot be set
  aside is treated the same way. In 0.7.4 too.
- **A change to one of those lists that could not be written to disk was answered as saved**,
  and was gone at the next start. It now says the file could not be written. In 0.7.4 too.
- The same for each source's own settings (`provider-settings.json`: a Home Assistant address
  and the sources picked from it, a receiver's host, the local camera list): read as none when
  the file was there but did not read, the next source setting saved wrote over all the
  others, and a damaged file was written over without being kept. It is now kept beside as
  `provider-settings.json.corrupt-<time>`, an unreadable one is not written over (a notice
  says so when the sources are first listed), and a write that fails says so. In 0.7.4 too.
- **A damaged key file was said to be kept, and was written over by the next key stored.**
  The startup warning read "credential file unreadable; stored keys must be entered again
  (file preserved)", but nothing set it aside. It is now renamed to
  `credentials.json.corrupt-<time>` before anything is stored; if that rename fails, no key is
  stored until it succeeds. In 0.7.4 too.
- **A pack trust file that did not read lost every publisher at the next trust change.** The
  change read it as no publishers and "only trusted publishers" off, and wrote that back with
  itself. A trust change now refuses, saying the file does not read, until it reads again;
  nothing is written over it. In 0.7.4 too.
- The same for the packs' own record of which are switched off and which drive each is on
  (`state.json`): a scan no longer writes back a file it could not read, and installing,
  removing or switching a pack says the file does not read instead of replacing it with a
  guess (every pack back on, vault packs no longer tied to their drive). In 0.7.4 too.
- **Moving the data folder went on when one of the small files could not be copied** (a full
  drive, a refused read): the move was reported done, and the next start, in the new folder,
  was without that file — the settings, the keys, the places. Only a file that is not there is
  passed over now; any other failure stops the move, takes back what was copied and says
  which file. In 0.7.4 too.
- **An export to a file that could not be written said only "internal error".** On Windows
  that is what saving a checklist over a CSV still open in a spreadsheet did; the same for a
  folder since removed, a full or read-only drive, or a place the account may not write.
  Every export (objects, tracks, readings, a measured line, collections, watch zones, the
  preparedness inventory, a picture of the map, the diagnostics bundle) now says the file
  could not be written and why. In 0.7.4 too.
- A key written into a source's address under a name other than `key` or `token` stayed in
  log lines and error text that quoted the address: `appid=`, `app_key=`, `api-key=`,
  `subscription-key=`, `auth=`, `auth_token=`, `private_token=`, `license_key=`, `user_key=`,
  `jwt=`, `client_secret=` and `signature=` are now removed like the others.
- When storing a key failed, the failure was written to the application log in its own
  words, and a failure that quoted the value being stored would have put the key there. The
  value is now removed from the error before it is logged or answered.
- A source's key could reach a log or an error through the request's own address. Keys
  are removed from text by the names they usually go under (`key=`, `token=`); a service that
  takes its key as `appid=` or `subscription-key=`, or in the path, has it in the address
  under no such name, so an error that quotes the address would carry the key into the
  source's error and whatever recorded it. (Node's own network errors name the host, not the
  address; none was seen to do this.) The HTTP layer, which knows the key it added, now
  removes it by value from every error it raises, and keeps the underlying error as text
  only.
- The same for a live feed whose token goes in its address: a socket that could not be
  made is reported without the address, and a closing reason from the far end has the token
  taken out of it by value before the source sees it. (No such error or reason was seen.)
- **A password with an @ in it was only half removed from logs and error messages.** A camera
  or broker address typed as `rtsp://admin:p@ssword@192.168.1.20/` was redacted up to the
  first @, leaving `ssword` in the log line and in the source's error text. The password is
  now taken to the last @ before the path. A bearer token is removed to its end whatever
  characters it holds.
- A pack signed by a trusted publisher read as "signed, not trusted" when its signature file
  wrote the publisher's key without its base64 padding. A publisher is now matched by the
  key itself. The signature check is tested against 6,000 tamperings of a manifest and its
  signature file: none reads as signed by anyone else, or as trusted when it is not.
- **A clock put back stopped sources for as long as it had been fast.** A computer whose
  clock ran hours ahead and was then corrected (a time sync, or a second system that keeps
  the hardware clock differently) left every "not before" and "last asked" time in the
  future, and waits of thirty seconds lasted hours: aircraft stood still, rate-limited hosts
  were not asked, an open circuit stayed open, a local receiver was not looked for, a silent
  ship feed was not noticed, files were not re-read, the Kp index, the connection check and
  the satellite catalogue details were not refreshed. Each of those waits now lasts its own
  length whatever the clock does.
- **After the clock was put back, a local receiver delivered a second's worth of messages
  and then nothing, for as long as the clock had been fast.** Ship and NMEA lines, serial
  bytes and MQTT messages are counted by the second to hold back a flood, and the second
  was ended by subtraction from the wall clock: put back, it did not end, and everything
  past the limit was dropped. A second that began ahead of the clock now ends at once.
- The same, in more places. Place search and street-level pictures: a request waited
  for a turn set before the clock went back (so for as long as the clock had been fast) and
  an answer was kept that long instead of its day or hour; the list of street-level hosts
  was not read again. A Home Assistant connection that had gone quiet was not noticed. A
  camera pack's last good list, an answer kept to cover a failed request, and what a source
  keeps on disk for a set time were used past their time. Traccar's device list and
  Digitraffic's ship details were not read again, nor a WFS service's capabilities, an
  ArcGIS layer's description, a flight's route or an aircraft's trace; the satellite
  catalogue was not asked for again after a kept copy was used; watch zones reported no
  entries; a map error shown once was not shown again; a download's progress stood still
  until it finished. A warning that kept repeating was counted but not written to the log.
  Also: aircraft answers kept past their time, weather zones and satellite catalogues not
  asked for again after a failure, the Martin basemap list, a history file not rolled by
  age, a vault's write check.
  None of those now outlasts its own length.
- The small document stores (collections, watch zones, lenses, guides, prepared records, the
  camera list) could lose a change to another made at the same moment. Guides, prepared
  records and the camera list are first read when first used, and two requests arriving
  during that read each read the file: a save by the first was dropped when the second's read
  finished. (Collections, watch zones and lenses are read at start, before any request.)
  Several removals made in one turn of the program each started from the same list, so only
  the last held; requests from the window arrive one at a time and did not meet this. Each
  change now works on the list as it is when its turn comes, and the first read is shared.
- In the window, two changes to one collection, or to one source's settings, made one
  straight after the other could lose the first: each was built from what the window showed
  and saved whole, and the second was built before the first had come back. Ticking two
  camera regions quickly could leave only the second ticked; a second place added to a
  collection could replace the first. Such changes now wait their turn, and an object asked
  for twice is still collected once. The same for satellites added to pass alerts (three
  added quickly kept only the last) and for the home view and its fly-on-start setting.
- A preparedness record saved and then deleted straight away (a quantity changed, then
  Delete) could come back: the save checked the record limit first, which took a moment,
  and the deletion was applied before it. Likewise a lens deleted and saved again under
  the same id. Each is now applied in the order asked.
- Two lenses chosen one straight after the other: the first lens's events, arriving late,
  were added to what the window held under the second, for up to two minutes until the
  next events refresh.
- Command Center walkthroughs: a check that took a while to come back undid what was done
  while it ran — Back, Skip or another step chosen — and put the walkthrough back on the
  step that was checked. The result is now recorded on that step in the walkthrough as it
  is, and shown only on that step.
- Timeline: going into the past, back to live and into the past again before the first
  reading of history had ended left the map showing live objects under a timeline in the
  past, until the cursor was next moved. The second reading was dropped with the first; it
  is now made.
- A live feed that was still connecting when the network dropped and came back could end
  up connected twice, and one still connecting when its source was switched off could stay
  connected, where the source did not itself give up on being told to stop. A connection
  that completes after it was given up is now closed at once by the host, and one that
  fails after it was given up is not reported as the source failing or tried again while
  offline.
- A source switched off while its map layers were being read (a WMS or WMTS service slow
  to answer) could have those layers put back in the layer list after it was off. An
  answer that arrives after the source stopped, or after a later asking, is now dropped.
- A source switched off while it was being asked could put its objects back on the map when
  the answer came, if the source did not itself stop on being told to. An answer for a
  source that has stopped is now dropped, and a source switched off and on again during
  that time is asked afresh.
- Camera relay: a request whose first line is not an address (`GET //`) was never answered
  and its connection stayed open until the other end gave up; it is answered 400. (The
  relay listens on this computer only.)
- **A measured line across 180° exported as GeoJSON ran the long way round the world.** The
  line was cut at 180° as GeoJSON asks, but the end of the first piece was then written as
  −180, so that piece ran back across the whole map; a point exactly on 180° did the same to
  a line that was not cut. GeoJSON now keeps 180 as it is (GPX still writes −180, as it
  must). In 0.7.4 too.
- A map download whose pack folder could not be made (no permission, a drive gone) stood at
  "downloading" for good and no other could be started; it now ends as failed and says why.
  The same for the emergency references when the library folder could not be made.
  An MQTT source whose password could not be read from the secure store waited out its
  connection timeout; it now fails at once.
- Trusting a publisher and switching "only trusted publishers" on at the same moment could
  leave the switch off, or lose the publisher: both rewrote the trust file from what each had
  read. They now take turns.
- **The app could not start when the history index file held the single word `null`** (valid
  JSON, though nothing the app writes): reading it threw before the runtime was built. It is now read as an index in an unknown format, reported, and rebuilt
  from the history files. A test now starts the whole runtime on its own data folder damaged
  in every file, and checks that it starts, answers, polls and goes on saving.
- A history index entry whose times were damaged (a date cut off, leaving "28:00:00.000Z") was
  taken as it stood, and the timeline was then told history was available from a time that is
  not one. Such an entry is now skipped and rebuilt from the files, like one with a damaged
  name. The history folder is now tested damaged in every part: it opens, and still records.
- On the 2D map, a circle large enough to reach past both poles (a watch zone drawn with a
  radius over about 10,000 km) was filled only up to the latitude of the small cap it leaves
  out, as a band the width of the map. It now fills the map, which is what it covers but for
  that cap. A density cell or box across the 180th meridian is drawn across it rather than
  the long way round.
- A mesh node that sent a reading that is not a number (a failed sensor's NaN for
  temperature, humidity, voltage or signal) or an impossible altitude disappeared from the
  map: the whole node was refused for the one value. Such a value is now treated as not sent.
- An aircraft whose receiver reported an impossible altitude (beyond 200,000 ft, or far below
  sea level) was admitted by its source and then refused by the world model, so it never
  appeared. It is now kept and drawn without a height. An earthquake with a depth that is
  not one (beyond 1,000 km) is rejected by the source with that reason, rather than refused
  later for its altitude.
- A transit vehicle whose feed gave a bearing, speed or odometer that is not a number (a
  float's NaN or infinity, which the format allows) was refused whole. The reader now treats
  such a field as not set, and a mapping leaves a property that is not a number out of the
  record rather than losing the record.
- An event made from a source's own words could be refused by the event store and never
  appear: a title over 300 characters or a summary over 2,000 (an alert's long headline), a
  blank title, or an end time before the start. Titles and summaries are now cut to length, a
  blank title takes the event's type, and an end before the start is left off so the event
  shows as open.
- A fire cluster whose detections carried an impossible radiative power (a source's fill
  value) was refused whole. Such values are now left out of the cluster's total.
- A record from a connector source with a good position and a malformed shape (a point with
  no coordinates, a polygon with no ring, a coordinate of 500°) was dropped whole, for a
  reason nobody could act on. The shape is now left off and the record kept; a record that
  has only the bad shape is refused as having no position.
- The 3D globe no longer asks Cesium to pick from a globe that has no size on screen or is
  hidden behind the 2D map, and a pick that fails is a pointer over nothing. The app's log has
  "normalized result is not a number" from Cesium at a start and at a switch to 2D; this is
  the likely path (the logged stack is cut short), not a confirmed one.
- When a frame of the 3D globe fails, the globe no longer stays a still picture until the app
  is restarted. The first failure takes the areas off the globe (polygons, circles, density
  cells — the shapes whose geometry can make Cesium fail), says so, and goes on drawing
  markers, lines and labels; a second failure is reported as the globe having stopped.
  Cesium's own error panel is no longer shown over the map. Not yet tried in a built app.
- The 3D globe stopped drawing ("An error occurred while rendering. Rendering has stopped",
  twice on 2026-11-14 with 0.7.4) until the app was restarted. An area's edge is drawn as a line
  on the ground, and a line whose points are one place written two ways — 180° and then -180°
  on the antimeridian, or two longitudes at a pole — makes Cesium's geometry worker fail. Such
  a repeat is now written once, and an edge that is then a single place, or that steps between
  opposite sides of the globe, is not drawn. Reproduced with Cesium 1.145 and those positions;
  which shape it was on the day is not known.
- A saved lens whose rule named the icon `constructor` stopped the 3D globe's models from
  drawing (an error on every frame). An icon with no model of its own now has none.
- The licence audit read a shipped definition whose `review` it did not know as "manual
  review required", which a registry record saying the same would have passed. An unknown
  review is now an error.
- The sky panel failed to draw when the Kp index came with a time that is not one; the time
  is now left out. A map download whose total was not yet known showed a negative time left,
  and one just under a gigabyte read "1000 MB". An airport with an empty IATA code was
  labelled with nothing.
- An object whose id has no provider and type before its value, and no label, was shown
  with an empty name; an empty callsign hid the name beside it. The first label that says
  something is used, then the id.
- A source's folder setting refused a whole drive written as `C:\` or `/`, but took it
  written as `C:\.` or `/.`, through a device path (`\\?\…`), or through a link that leads
  to the root. Each is now refused: a source is granted a folder, never a drive.
- A style class named after something every object has (`constructor`, from a saved lens)
  was given that thing as its colours, in place of the fallback colours.
- A satellite whose next position came out as not-a-number was still handed to the map to
  animate towards; a size rule over a value that is not a finite number sized the mark NaN.
- A TopoJSON file of a megabyte could ask for a thousand million positions in memory (many
  shapes all naming one long shared arc) and take the app down. A topology whose shapes
  come to more than two million positions is now refused, with that reason.
- A map layer whose name held a long run of hyphens took seconds to give an id (80,000
  hyphens: two and a half seconds; twice as many, four times that).
- A file with an extension such as `.constructor` was given a format that is not one.
- Importing the same collection file twice, when a different collection of that id is
  already kept, made a second copy ("imported 2"). The copy made the first time is now
  recognised and kept as it is.
- A large MQTT message arriving in network-sized pieces was copied whole on every piece: a
  4 MB message took up to two seconds of copying, during which nothing else was read. The
  pieces are now joined once, when the message is complete (about 50 ms).
- A saved watch zone, collection, lens or camera with a time that is not a date and time
  ("1", which reads as the year 2001), a box whose south is above its north or whose
  latitude is off the globe, or a severity named after something every object has
  ("constructor") is no longer loaded as valid.
- A library download whose address has a stray "%" in its file name is reported as having no
  download, in place of an error.
- An ArcGIS polygon with thousands of parts, each with a hole, took eight seconds to read (and
  four times that for twice as many): every hole was tested against every part. A hole is now
  tested only against the parts whose box holds it — the same polygon in a sixth of a second.
- A map-service definition's `valueNames` / `valueUnits` with a long run of spaces took thirty
  seconds to check; a KML file with a megabyte of blank lines in a coordinate list took
  minutes. Both are read in one pass.
- Four more places where text from a server could hold the app, each read in one pass now: a
  basemap server's attribution line and a camera's credit line (markup removed), a map
  service's tile-level names, and a plain-text "what is here" answer.
- **The library catalogue, a download's Metalink file and library search could hold the app.**
  They were read with patterns that start again from every opening tag when the closing tag
  is missing: 700 kB of such text took twelve seconds, a megabyte half a minute, and the
  answers were read whole whatever their size. They are read in one pass now (a few
  milliseconds for the same text) and an answer is refused once it passes a few megabytes.
- A time in a GPX or KML file on a day that does not exist (30 February) is not read as the
  day it would roll over to; the point simply has no time.
- A long description cut to fit no longer ends in half an emoji.
- **A library page could hold the app for a minute.** Turning an offline-library article into
  text (for search results and the assistant) used a chain of patterns that took 21 seconds on
  a megabyte of `<script>` with no end tag, and far longer on other broken pages. It is one
  pass now: a megabyte of anything takes a few milliseconds. `&amp;lt;` reads as the text
  `&lt;` (it was decoded twice), `a < b` keeps its `<`, and comments are skipped whole.
- A map download refuses a server that offers more bytes than were asked for before reading
  them, and no longer waits four seconds after its last failed try.
- A place search asked for a kind of place a map pack has none of returns nothing, not every
  kind.
- **A key that goes in the address path.** For a source whose key is part of the path
  (`https://host/{TOKEN}/…`), an address typed with a capital letter in the host, or with a
  user name in it, was put back together one character out: `API.Example.com` became
  `api.example.comm`, so the source failed with a name that could not be found — and the
  request carrying the key was aimed at that other name. The address is rebuilt correctly, a
  request is checked against the allowed hosts again after its key is added, and a
  definition with `{TOKEN}` in the host is refused.
- A connector address in a range that is not a public service (198.18.x, multicast, broadcast)
  is refused like the private ranges.
- A field path with a quoted key that contains `]` (`["c[0]"]`) is read as written.
- **Secrets in logs and error messages.** The redaction that keeps keys and passwords out of
  the log, the Sources panel and the diagnostics export missed several ways they are written:
  `Authorization: Basic …` (the word was replaced and the credentials left), `user:password@`
  in an `mqtt://`, `ws://` or `ftp://` address, `password=…` or `"password":"…"` outside a
  URL's query, an `x-api-key` header, `client_secret`, `refresh_token`, signed-URL parameters
  and cookies. All are replaced now, by the same rules in both places.
- A live camera stream that went quiet without closing (the camera stops sending but keeps
  the connection) was never let go when its viewer closed: the read waited for a next chunk
  that did not come. Closing the viewer, or the timeout, now ends the read at once.
- A camera still whose download was cut off by the timeout between two chunks could be taken
  as the whole picture. It is an error now.
- Taking the first frame of an MJPEG stream no longer copies everything received so far each
  time a chunk arrives.
- **Diagnostics export and your account name.** The export replaces your user folder with `~`,
  but it missed the folder written in another letter case (`c:\users\name`), written with
  doubled backslashes (a path inside JSON inside a log line), under `Documents and Settings`,
  or as a key rather than a value; and for a name with a space in it (`Jane Doe`) it left the
  second word. All of those are now replaced.
- **Approved local devices.** An IPv6 address approved for offline use in any spelling other
  than the shortest one (`fd00:0:0:0:0:0:0:1`) never matched the requests it was approved for;
  it is compared in one form now. An address written with leading zeros (`010.1.2.3`) or as a
  bare number is refused when entered, because a request to it goes somewhere else (they were
  never let through; the entry just could not work).
- A camera or image label from a source has line breaks and text-direction characters removed,
  like every other label.
- A share just under zero reads `0%`, not `-0%`.
- Typing `last 5 constructor` (or `__proto__`) in search stopped the search with an error, and
  `aircraft over 5 constructor` built a filter on nothing. The same mistake — a word, code or
  name from outside looked up in a table and finding what every JavaScript object has — is
  closed in the other places it could happen: a connector transform named `constructor` passed
  the definition check, an XML entity `&constructor;` put program text into a title, a Home
  Assistant unit, a fire instrument, an aircraft category, a squawk, a storm classification, a
  satellite catalogue code, a reading's name, an object type's freshness and retention, and a
  provider cache key.
- A provider's cache file that holds something other than cache entries is read for the
  entries it does hold, instead of handing back empty values.
- A numeric character reference for half a surrogate pair (`&#xD800;`) in a map service's XML
  is left as written rather than turned into a character that is not text.
- A file save that failed (a full disk, a file that could not be replaced) left a hidden
  `.name….tmp` file behind each time it was tried. The temporary file is removed. On Windows,
  replacing a file that a virus scanner or indexer has open for a moment is tried again for
  up to about 0.4 s before the save fails.
- Sorting a column that holds both numbers and numbers written as text (a CSV source beside a
  JSON one) gave an order that depended on the order the rows arrived in: `"10"` came before
  `"9"` as text while both compared with `9.5` as numbers. Numeric text now sorts as the
  number it is, everywhere.
- A filter or sort on a field named `constructor`, `toString` or the like read what every
  JavaScript object has instead of what the source sent, so `constructor exists` matched
  everything. A field path reads the object's own values only, and `list.` no longer reads a
  list's first element.
- Fire detections a few kilometres apart on either side of the 180° meridian (Chukotka, Fiji)
  were never joined into one cluster. They are now, and a cluster that lies across 180° gets a
  footprint, bounds and area of its real size.
- A coordinate label within 0.00005° south or west of zero reads `0.0000° N` / `0.0000° E`,
  not `0.0000° S` / `0.0000° W`.
- An object replayed from history gets its labels and heading the way a live one does: no
  control or text-direction characters in a label, and no `114.80000000000001` heading.
- A damaged entry in the history index (a key that is not a partition's) is skipped and
  reported when the index is read; it used to make every history read that reached it fail.
- History read for a time range written without milliseconds (`…T08:00:00Z`) kept the row
  exactly at its start out and took in rows up to 999 ms after its end. The range is now read
  as the times it names, in both history backends.
- A wind direction or a measured bearing given as a negative angle (−15°) is written 0–359
  (`345°`), not `-15°` or an empty compass point.
- A temperature just below zero reads `0.0 °C`, not `-0.0 °C`.
- Connector definitions: `isoTimestamp` reads the looser date forms with no zone
  (`2026/09/23 10:00`, `23 Sep 2026 10:00:00`) as UTC as well; they were still read in the
  computer's own zone.
- Connector definitions: a date that does not exist (`2026-02-30`, `25:61`) gives no time with
  `isoTimestamp` and `timestamp:<pattern>`; it was carried over into 2 March or the next day.
- A damaged or hostile map file (PMTiles) whose directory claims millions of entries in a few
  bytes is refused at once; reading it took hundreds of megabytes of memory before failing.
- Online place search: a name or address field from Nominatim or Photon is held to 160
  characters and loses control characters (a right-to-left override included) before it is a
  search row.
- An object's name, callsign or title from any source loses control characters and direction
  marks (a right-to-left override, a line break) where the label is made, so it reads the same
  on the map, in lists and in search.
- CSV sources: a header name used twice gives two columns (`name`, `name_2`) instead of one
  key both were written to, where which cell a row kept depended on which was empty.
- A key named `__proto__` in data from outside (a table's column, a record checked by the shared
  validator) is refused or left out: an object under it became the record's prototype, and its
  keys then read as the record's own without having been checked.

- **HUD: a position or heading that is not a number shows a dash,** as altitude and the grid
  reference already did, instead of `NaN°NaN′0NaN″`.

- **Watch zones no longer remember every aircraft or ship that ever entered.** Each entry was
  kept for as long as the app ran, to stop the same one being announced twice within six hours;
  past those six hours it is now forgotten (checked once an hour). An event's entry is kept, so
  an alert upgraded days later is still told as an upgrade.

- **Local API: `since`, `from` and `to` with no zone are UTC,** not the computer's local time (in
  Hawaii `since` a minute before the objects was read as ten hours after them, and nothing came
  back).

- **Connector definitions: a time with no zone is UTC however it is written.** With
  `isoTimestamp`, or an `observedAt` mapped with no transform, `2026-09-23 10:00:00` was read as
  UTC but `2026-09-23T10:00:00` as the computer's local time — ten hours later in Hawaii. Both are
  UTC now (`unambiguousTimestamp` still refuses a zone-less time). A number too large to be a
  date no longer throws (it lost the whole poll), and a unit conversion or `scale:` that
  overflows gives no value instead of Infinity.

- **Counts read the same on any system:** the layer list, library, map download and Settings
  wrote numbers in the system's own style (`1.234` on a German Windows) beside the rest of the
  app's `1,234`.

- **Aircraft and ship feeds: a number too large to mean anything is dropped.** In adsb.lol and
  readsb, one (a snapshot time, say) could make a time with no date and throw, losing the whole
  poll, or overflow an altitude or speed to infinity. In AIS static data, a ship's length,
  beam, draught and IMO number are kept only inside their message fields' ranges (A and B 0–511 m,
  C and D 0–63 m, draught up to 25.5 m). Found by feeding thousands of altered recorded answers
  through each reader.

- **Very large lists no longer fail with "Maximum call stack size exceeded".** Joining one list
  onto another passed every item as an argument, which breaks past about 125,000: a query or
  search over more aircraft than that ("aircraft above 30000 ft" with 150,000 on hand), a long
  history read, a big map download's tile list, a shape with that many points. They are added
  one at a time now (search, events, history, the tile cache, geometry, FIRMS, CelesTrak,
  cameras, weather zones, MQTT).

- **A satellite's catalogue number written with leading zeros** (`00005`, as in a TLE) is the
  same satellite as `5`; a source (a connector definition, say) writing it that way would have made a second copy of it on the map.

- **Search: a time span longer than there is data** ("earthquakes last 99999999999 days") starts
  at 1970; it made the search fail with "Invalid time value".

- **Connection badge: a key refused for a source already waiting for one** changes the badge at
  once, not at the connection check up to 30 s later (the source's status did not change, so it was not told).

- **A grid reference copied from the HUD reads back in search everywhere.** UTM in latitude band
  S (32°–40° N: the southern United States, the Mediterranean, Iran, China, Japan) was refused
  as "band S or south?" even as the HUD wrote it; written with mE and mN it is now the band.
  UPS (beyond 84° N and 80° S) was not read at all; it is now, inside its polar cap. A test
  pastes the HUD's decimal, DMS, MGRS and UTM for 400 points back into search.

- A circle's bounds now hold the whole circle: one reaching a pole takes in every longitude, and
  wide circles use the exact width (the old estimate fell short, ±40° instead of ±43° at 60°N for
  a 2,200 km circle), so a watch zone or search circle no longer misses what lies near its edge.
- A circular watch zone exported to KML comes back a circle (its centre and radius go along as
  ExtendedData, which other tools ignore); before, only GeoJSON kept it.
- The app no longer goes offline as a whole when only its reachability check fails (one host,
  USGS) while other sources still answer: an outage or a filter on that host showed OFFLINE and
  stopped every internet source. It is now DEGRADED and the sources keep running.
- Quitting waits (up to 4 s) for history, settings and zones to be written; before, the app
  could end first, and every start repaired the history index.
- Command Center: the aircraft/ship receiver row says "Setup required" (none found yet) when
  the receiver source, on by default, has never found one; "Degraded" is for one that answered
  and stopped.
- An app that starts offline (the start screen not yet answered, Work offline, no network) no
  longer lets each internet source try once and log the refusal before it knows.
- A public camera pack whose catalogue comes back empty says so in the log, instead of calling
  it an unexpected shape (Taiwan's Highway Bureau served a 0-byte list on 2026-11-13).
- The search list's "Search places online" row says Enter only when Enter takes it; under a
  local answer (a pasted coordinate, a satellite by name) it says "online" instead.
- Enter on a satellite's name selects it when the name has a second one in brackets ("NOAA 20"
  or "JPSS-1" for NOAA 20 (JPSS-1)); before, the online place search was first and Enter asked
  OpenStreetMap.
- Choosing Online on the start screen brings live data in seconds; before, the connection
  monitor waited for a second check 30 s later (and the throttled probe could spoil that one),
  so the map stayed offline for up to a minute and a half (seen on jconn, 2026-11-13).
- Search reads coordinates pasted from Wikipedia (its typeset minus sign), a pair in round
  brackets, and a Google Maps link (the map's centre or a `q=` point) — the link read here
  rather than sent to the online place search as text.
- A local `.tsv` file is read as tab-separated; before, without a delimiter in its definition,
  each row was read as one column and nothing had a position.
- Searching for a place that crosses 180° (Fiji, Russia, Kiribati) goes to the place instead of
  framing a strip round the whole world: both geocoders box such places from −180 to 180.
- Place search from a view across 180° (Fiji, the Aleutians) favours places there, not ones
  near longitude 0 off West Africa.
- A weather alert or other area drawn across 180° now reaches the watch zones inside it; before,
  it was taken as covering the rest of the world and matched none of them.
- Areas that cross 180° (an alert or watch zone over the Aleutians or Fiji) now match the
  objects inside them, report the right bounds, and centre their label on the area instead of
  halfway round the world.
- On the flat map, a circle round a pole (a polar satellite's footprint, range rings near a pole)
  is drawn over the pole instead of closing straight across the map, and an area that crosses
  180° (an alert over the Aleutians or Fiji) is no longer drawn the long way across the map.
- The map's credit line credits every source with something drawn. It stopped at the first three
  sources found among all objects, drawn or not, so a fourth (in the demo: ADS-B, AIS, CelesTrak
  and the wind field) went uncredited on screen. A saved picture of the map carries every credit, unfolded, even when
  the credits are folded away on screen.
- Export visible objects and the ] and [ keys follow the layer switches: with a layer off, its
  objects are no longer exported or stepped to.
- A CSV export of the objects on the map writes negative latitudes, longitudes and altitudes as
  numbers: the guard against spreadsheet formulas turned every one west of Greenwich or south of
  the equator into text (`'-157.86`).
- Screen readers are no longer pointed at parts of the window that are not there: the search
  box, the menu button, the lens rail's group buttons and every tab strip named their list,
  popover, group or panel even while it was closed (an automated accessibility check of the
  renderer, docs/releases/A11Y-CHECK-2026-11-10.md).
- A WebSocket JSON source whose connection fails waits the right time before trying again: one
  failure, reported as an error and then a close, doubled the wait twice.
- The build refuses to stage Cesium's workers from a different engine than the one the app
  bundles (a `cesium` update on its own would have mixed them).

## [0.7.4] — 2026-11-08

The first screen test's findings fixed, every keyless source read live, and an independent
review of the changes. Checked in the build container (full test suite, typecheck, licence and
boundary checks) and, for the services, against their live answers from a browser on the
operator's network; not yet run as an installed app on a screen.

### Fixed

- **The Kiwix catalogue search returns books again.** Every search came back "Nothing in the
  catalogue matched" because the live catalogue (read 2026-11-08) puts its downloads on
  `lb.download.kiwix.org`, which the reader did not accept, and gives each book's size rounded up
  to a whole KiB, which the download check treated as a disagreement with the exact size in the
  Metalink file. Kiwix's own download hosts are accepted; the exact size comes from the Metalink
  file, or from the server when there is none, and the catalogue's rounded figure only has to fit.
- **The emergency references download.** cdc.gov answered 403 and irp.fas.org a browser-check
  page to the plain fetch the downloads used; they now go through the same network stack as the
  app's windows, with this build's browser user agent (the app named in it), which those sites
  answer like a browser. The two Army manuals come from the
  Army Publishing Directorate first (irp.fas.org stays as the survival manual's fallback), and
  FEMA's guide from the address ready.gov keeps it at now.

- **The portable zip is portable as unzipped.** It now holds an `OP-CB-data` folder beside
  `OP-CB.exe` (with a short note inside), so the copy keeps its data there from the first start
  instead of using the computer's own OP-CB data — which also let it start beside an installed
  OP-CB, where before it exited at once (one data folder, one instance). Unzipped over a
  WorldView-era portable copy, the old `WorldView-data` moves into it. Unzipped over a 0.7.2 or
  0.7.3 portable copy, which used the computer's OP-CB data, it starts with empty data of its
  own; the earlier data is untouched in `%APPDATA%\OP-CB`, and removing the new `OP-CB-data`
  folder (as its note says) goes back to it. The release gate
  (`release:assert-version`, run by every build) reads the zip's entry list and fails when the
  exe is not at its root or the data folder is missing.

- **Searching a book in a local kiwix-serve finds pages.** It named the book to the server by
  the catalogue's `name` (`wikipedia_en_chemistry`), which a real kiwix-serve does not know as a
  book ("No such book", read on browse.library.kiwix.org 2026-11-08); it now names it by its
  catalogue id, which the server answers to, and the walkthrough's check says the book's title.
  Books the server lists without a full-text index (`_ftindex:no`) are no longer offered for
  searching, since the server cannot search them.

- The Kiwix catalogue's results say what each edition holds — "full, with pictures",
  "full text, no pictures", "introductions only" — where they showed openZIM's codes (`maxi`,
  `nopic`, `mini`) beside three books all titled "Wikipedia"; and when more books match than one
  page holds (50 of 65 for "wikipedia" in English), the panel says so.

- The Map bar says when an imagery layer's newest picture is more than two days old ("True
  colour · Suomi NPP · from 2 Nov"): NASA stopped Suomi NPP's true colour on 2 November 2026
  and the bar went on offering it as today's picture.

- With the CRT style on the globe, a click near the edge of the view selects the marker drawn
  under the pointer: clicks, the right-click menu, hover and the pointer's position now follow
  the picture's bend (1.5 % at the corners), where they used to land on the unbent picture a
  few pixels away.

- A source that both polls and listens (a Traccar server, say) retries its live connection
  after a failure again: the next poll's schedule used to clear the retry, so the connection
  stayed down until the source was restarted. Going offline cancelled the poll and, with it,
  an open connection's abort signal by accident, and never opened it again: going offline now
  closes a live stream from the internet on purpose (AISStream's, say) and coming back online
  opens it again.

### Added

- **Street view asks KartaView when Panoramax has nothing within reach.** KartaView (Grab's
  open street-level imagery, no key, street images CC BY-SA 4.0 by its terms) covers places
  Panoramax does not; its pictures are shown the same way — live, with licence and author, never
  kept, the contributor named — and a press costs a second request only when the first found
  nothing. Its answer shape was read live on 2026-11-08 (it had been waiting on that).

- **Settings → Offline packs credits each pack's sources**: the credit its manifest recorded for
  every provider at build time (a basemap cut from a Protomaps build: "© OpenStreetMap
  contributors (ODbL)"), and each licence in full on hover. Packs from older hosts show no line.

### Changed

- The Kiwix server's default port in OP-CB (and in the Knowledge walkthrough's `kiwix-serve`
  line) is **8090**, not 8080: 8080 is Kolibri's default and often readsb's web page, so the
  three collided (first screen test, 2026-10-30). A kiwix-serve still running on 8080 is found
  there while no port of your own is set, searched there, and its status says to set the port.

- CI runs on the current actions majors (checkout v7, setup-node v7, upload-artifact v7,
  pnpm/action-setup v6, action-gh-release v3), all on the Node 24 runtime; the v4/v2 ones ran on
  Node 20, which GitHub is retiring. The CI jobs are pinned to `ubuntu-24.04` like the Linux
  build, so `ubuntu-latest` moving to a newer LTS cannot change a release's environment unnoticed.
- The Army's **first aid** reference is now **ATP 4-02.11 Casualty Response, Tactical Combat
  Casualty Care, and First Aid (23 March 2026)**, which replaced TC 4-02.1 and, before it, the
  FM 4-25.11 of 2002 that was listed. A downloaded FM 4-25.11 stays in the references folder
  but is no longer listed.
- The New Zealand camera pack's description under Public cameras (licence not confirmed) now
  says what NZTA's copyright statement says: personal use only, and photography and imagery
  are left out of that permission. The pack is unchanged and still off by default.

## [0.7.3] — 2026-10-30

A fix for the whole-planet map download. Checked in the build container (full test suite with
a planet laid out as Protomaps builds it); not yet a real 140 GB download.

### Fixed

- **A finished whole-planet download no longer fails with "the file size does not match its
  header".** Protomaps' planet builds put their leaf directories after the tile data, which the
  PMTiles specification allows and the check after downloading did not; it now accepts the
  sections in any order, each inside the file. The failure also deleted the downloaded file.
- A complete planet download whose bytes match the build list's MD5 is kept if a later check
  fails; the next Download of the same build checks it again without fetching it.

## [0.7.2] — 2026-10-30

Every name is OP-CB now, the hidden application id included: the program, its downloads,
the Start menu, Task Manager, the data folder, links and the update feed. Because the
application id changed, an earlier installation does not update into this one — install it
once by hand; its first start moves the earlier data into place. Checked in the build container
(full test suite, typecheck, licence, boundary and resource checks, an independent review of the
data move); not yet installed on a screen.

### Changed

- **No more WorldView.** The program is `OP-CB.exe` (Linux `/opt/OP-CB/opcb`, command `opcb`),
  the downloads `OP-CB-Setup-<version>.exe`, `OP-CB-Portable-<version>.zip` and
  `opcb_<version>_amd64.deb` (package `opcb`), the application id `com.opcb.desktop`, links
  `opcb://view?…`, the data folder `%APPDATA%\OP-CB` (`~/.config/OP-CB`), a portable copy's
  folder `OP-CB-data`, the user agent `OP-CB/<version>`, the local API `\\.\pipe\opcb-api-<user>`
  (`$XDG_RUNTIME_DIR/opcb/api.sock`, `OPCB_API`) and the MCP tools `opcb_*` (`opcb-mcp.cjs`).
  Updates come from github.com/the-x1x1/OP-CB.
- **The first start moves the earlier data** (`%APPDATA%\@worldview\desktop` →
  `%APPDATA%\OP-CB`, Linux likewise): one rename on the same drive, nothing copied, finished at
  the next start if it is interrupted. `WorldView-data` beside the program becomes `OP-CB-data`
  (a portable copy leaves the computer's own data alone), and a drive folder's marker is renamed.
  While the earlier program is still running OP-CB says so and moves nothing.
- A chosen built-in vector basemap keeps its choice under its new id (settings migration 009).
- Data vaults and drive folders set up before the rename are still recognised.

### Fixed

- A stored key that cannot be decrypted on this computer is shown as not stored, so it is asked
  for again instead of failing quietly in its source.

## [0.7.1] — 2026-10-30

Security and maintenance on top of 0.7.0; nothing changes in how OP-CB looks or works.

### Security

- **Electron 44.10** (from 44.5.1), which carries Electron's fix for GHSA-jr5w-w6x2-84p9.
- **DOMPurify 3.4.17** under the 3D globe (GHSA-cg2g-xh64-v4q7, GHSA-mrv2-3pqr-j5jr), and patched
  undici, zod and fast-uri in the build tools; Vite 8.3.5. `pnpm audit --audit-level high`
  reports no known vulnerabilities.

### Fixed

- The checks CI runs on every push (formatting, lint, the dependency audit) pass again; they
  had failed since 0.6.0 while the release builds stayed green.

## [0.7.0] — 2026-10-30

WorldView is now **OP-CB — Operation Civilization Backup**: the operator's wordmark and mark,
the mark as the app icon, the new name everywhere it is shown, and a new look (near-black,
warm off-white, hazard yellow, Chakra Petch captions). Installs over 0.5.0 and 0.6.1 in place
and keeps its data: the data folder, links, update channel and download file names are
unchanged. Checked in the build container (full test suite, typecheck, licence and boundary
checks, the new look screenshotted in the browser demo); not yet seen in the installed app.

### Changed

- **WorldView is now OP-CB — Operation Civilization Backup.** The new wordmark and mark in the
  top bar, the Command Center, the start screen and the splash; the mark as the app icon; the
  name in window titles, messages, the Start menu and Apps & features. A new look to go with
  it: near-black, warm off-white text, hazard-yellow accents, and Chakra Petch for captions and
  section titles (bundled, SIL OFL). The data folder, `worldview://` links, the update channel
  and the downloaded file names are unchanged, so an installed copy upgrades in place and keeps
  its data.

## [0.6.1] — 2026-10-30

0.6.0 was tagged but its build failed and it was never published: one test read a Linux
socket path with Windows separators, and the Linux network-trace control could not reach out
because nobody chose a mode on the new start screen. 0.6.1 is 0.6.0 with those two fixed, and a
new launch option: `--mode=online` or `--mode=offline` is the start screen's choice for that
launch (for a kiosk or cyberdeck that starts WorldView itself). What 0.6.0 brought:

The Command Center: WorldView starts by asking Online or Offline and opens on what will still
work without the internet, with guided walkthroughs whose checks pass only on real evidence.
Offline content now comes with the app's own tools: the world map downloaded in the app (down
to the whole planet, continued when it stops), a library WorldView reads itself (ZIM files from
the Kiwix catalogue, checked three ways), six public-domain emergency references, and all of
WorldView's data on an external drive or a portable copy. Also a Meshtastic test message, a
preparedness inventory, local AI and library answers with their sources, links to a view, an
MCP server, the K index, a Connections tab and self-updating on Windows. Released on the
operator's decision so it can be installed and tested: checked in the build container only
(full test suite, typecheck, licence and boundary checks, the Command Center screenshotted in
the browser demo). Not yet seen on the Windows test laptop or in the packaged app — the reader
window, a real Kiwix, reference or planet download, and a real external drive are all
unverified; the laptop gate and the 0.3.0 checklist are still open.

### Added

- **The Command Center and a start screen.** WorldView now starts by asking Online or Offline
  (the last choice offered first; the computer's own network state shown, never deciding), and
  sends nothing to the internet until you choose. Then the Command Center opens over the map:
  Overview (what will still work if the internet goes, and why the rest will not), World &
  Maps, Knowledge, Local Intelligence, Communications, Preparedness and Resources. The map and
  everything on it are one press away (Esc, or **Show the map**); the top bar's new button and
  Ctrl+Shift+O bring it back. Switch modes at any time without a restart
  (docs/architecture/COMMAND-CENTER.md).
- **Download the world map for offline use.** World & Maps → Download a map: the whole world to
  the level of detail you choose, the world plus an area in full street detail, or the whole
  planet onto an external drive. The exact size is shown before anything is downloaded; the
  file is checked after, then installed as a world pack. Map data from Protomaps' daily
  OpenStreetMap build, © OpenStreetMap contributors (ODbL). `pnpm basemap:extract` does the same
  from the command line.
- **A library WorldView reads itself.** Knowledge → Your library: ZIM files (Wikipedia,
  WikiMed, iFixit, Wikivoyage, survival and medicine collections) open in WorldView with no
  Kiwix program. Find pages by title across every book; pages open in a separate reader window
  with page scripts off and nothing loaded from the internet. Get books from the Kiwix catalogue
  in the app: searched online, downloaded into the library folder, checked against the
  catalogue's size, its SHA-256 and the checksum every ZIM file ends with; a download that stops
  carries on where it left off, even after a restart. Questions to a local AI model can now be
  answered from these books too. kiwix-serve is optional (full-text search, older files).
- **Emergency references.** Knowledge → Emergency references: one press downloads six
  public-domain guides — FEMA's _Are You Ready?_, the U.S. Army's _Survival_ (ATP 3-50.21) and
  _First Aid_ (FM 4-25.11), and CDC sheets on safe water, wound care and practical skills —
  into the library, each checked to be a PDF and its SHA-256 recorded; they open offline in the
  computer's PDF viewer.
- **The whole-planet map carries on.** A stopped or failed whole-planet download (about
  140 GB) is kept: Check the size and Download again continue from where it was, after a
  restart too, as long as Protomaps still offers that day's build.
- **All of WorldView on an external drive.** Resources → Where WorldView keeps its data: move
  everything (settings, history, maps, inventory, keys, logs) to a folder on an external SSD from
  the next start, or run the portable copy from the drive with a `WorldView-data` folder beside
  it. An unplugged drive is never written to: WorldView asks before falling back to this
  computer's own data.
- **Guided setup walkthroughs** for offline maps, an offline library (Kiwix), courses
  (Kolibri), a local AI model (Ollama), a Meshtastic radio, an RTL-SDR receiver and a
  preparedness inventory: what it does, what you need, the steps with real controls, checks
  that pass only on what is really there, troubleshooting, and a final test. Progress is kept;
  a skipped check leaves a walkthrough "not verified", and the Overview calls a capability Ready
  only when its final test passed.
- **Devices on your own network while offline.** Resources → Local network: approve one host
  at a time (a private address or a `.local` name, never a range) and Offline mode lets
  WorldView reach it, so a receiver on a Raspberry Pi keeps working.
- **Local services**: Ollama, kiwix-serve and Kolibri are found on this computer (loopback
  only, on the ports you set) — never installed, started or stopped by WorldView. Search your
  library and open pages; ask a local model, also from your library's excerpts with retrieved
  and generated parts labelled apart.
- **A Meshtastic test message** (the operator's decision of 2026-10-30): one short text to one
  radio, only when you press Transmit, refused while your radio's region is unset or transmit
  is off. WorldView shows separately whether your radio accepted it, another radio repeated it
  and the radio it was for acknowledged it. The radio's firmware version, region and preset are
  now shown. Receivers (RTL-SDR, AIS, ADS-B) still never transmit.
- **Preparedness inventory**: supplies with quantities, expiry and check dates, emergency
  contacts and notes, kept on this computer only; due and expired items on the Overview; a CSV
  checklist to print and a JSON backup, written only where you choose.

- **Links to a view.** A `worldview://view?lat=…&lon=…` link opens WorldView at that place from an
  email, a chat or a web page: the zoom or camera height, 2D or 3D, the lens, layers shown or
  hidden and one thing to select, all optional. The installer registers the scheme (a portable
  copy registers itself); **Copy a link to this view** in the command palette puts the view on
  the clipboard, and a link pasted into search opens the same way. A link only moves the view
  and turns switches — nothing in it is fetched or run — and one that cannot be read is refused
  with the reason (docs/OPERATOR-GUIDE.md, "Links to a view").
- **Home Assistant ships with the app.** Its zones, weather, sensors and — new — the people of
  your household and their phones (`home-assistant-people`) are in Sources, off until you give
  your server's address and token. The people definition is the operator's decision of
  2026-10-20 for their own household (docs/PRODUCT-BOUNDARIES.md): every other definition still
  drops `person` and `device_tracker` entities, and where people were is not written to history,
  put in a pack or shared.

- **Street view in What's here.** Pictures taken at street level near the point, from Panoramax
  (the open, federated imagery project; no key), on the operator's press only: the nearest
  first, with when it was taken, how far and which way it looks, its author and its own licence,
  and a click opens it on Panoramax. Shown live, never kept, packed or exported.
- **An MCP server, and the local API on Windows.** Formicaria's tools or any Model Context
  Protocol client on this computer can read what WorldView holds — status, sources,
  objects near a place, a track, offline readiness, this computer's position by its own
  permission — as read-only tools (docs/cyberdeck/LOCAL-API.md has the client configuration).
  Each tool is one read of the local API, which now also runs on Windows, on a named pipe only
  your user can write to; it stays off until Settings → Local API is turned on (ADR-014
  amendment 2026-10-20).
- **The planetary K index in the Sky tab.** How disturbed the Earth's magnetic field is, 0 to 9,
  for the latest three hours, and the geomagnetic storm level from Kp 5 (NOAA SWPC, public
  domain): asked only while the Sky tab is open, at most every 15 minutes, never offline.
- **A Connections tab.** Your own receivers and servers in one place: Home Assistant's address and
  token once for all of its sources, the RTL-SDR's aircraft (readsb) and ships (AIS), a
  Meshtastic node, NMEA 2000, the weather station and air sensor — each with its switch, whether
  it is answering and how many things it has on the map (docs/OPERATOR-GUIDE.md, "Connections").
- **WorldView updates itself.** Shortly after it starts and every four hours, it asks the GitHub
  releases for a newer version; on Windows the new version downloads in the background and a
  card over the map offers **Restart to update** (or it installs when you next quit). Update
  automatically is now on by default, also in existing settings (once; switching it off stays
  off). Until builds are signed the download is checked against the release's own SHA-512
  (ADR-012 amendment 2026-10-20). The Linux `.deb` is told about a new version, not updated.

### Changed

- **The shell's bars render only when what they show changes.** The top bar, the lens rail, the
  field strip, the notices and the timeline bar used to render on every world change — the
  whole tree reconciled for a delta that changed nothing they show, which the perf log's
  `shellParts` put at 55–156 ms of "wait" before the shell's first part in the slow windows on
  the test laptop (2026-10-20). Each now reads only the slice of the state it shows
  (`useAppSlice`) and is left alone otherwise. The log also showed `shellParts` cut to 40
  characters in builds before `0d69583`; it is whole now.
- **Home Assistant over plain `ws://`.** A source's socket may now be `ws://` to this computer
  or to the one host you named for it — Home Assistant on your network without TLS goes live
  over its WebSocket API instead of reading `/api/states` once a minute (ADR-003 amendment).

- **The docs name the data folder the app uses**, `%APPDATA%\@worldview\desktop\`
  (`~/.config/@worldview/desktop/` on Linux), not `%APPDATA%\WorldView\`.

## [0.5.0] — 2026-10-20

The world's hazards as sources and What's here on the weather: aurora, Canadian air quality,
US river and coastal flooding, ocean buoys worldwide, US volcano alerts, rocket launches
worldwide and GPS interference from the aircraft, each a JSON definition; What's here reads
the value under a point from the weather radar, infrared and lightning overlays; files dropped
on the map (KML, KMZ, GPX, GeoJSON, TopoJSON) read off the main thread; alerts a source stops
listing end; and a sharper globe on Auto that steps back when the frame rate falls. Released
to `main` on the operator's decision; the Windows installer checklist and the P16s hardware
checks from 0.3.0 are still open (docs/cyberdeck/READINESS.md), and the Linux `.deb` is
attached untested as before. Checked on the Windows test laptop (Radeon 740M): the laptop gate
16/16 at `0d69583`, and on screen the volcano start, the aurora line in the Sky tab, a KML read
through the worker, the sharper globe at about 59 fps, a GNSS interference square and a
launch's end in the panel.

### Added

- **What's here reads the weather overlays.** With a WMS overlay drawn — weather radar, infrared
  satellite, lightning density — What's here asks its source what lies under the point (one
  WMS GetFeatureInfo request for the frame on the map) and shows the answer in the source's own
  names, with its credit and the frame time. Nothing is asked of a basemap, of a layer whose
  service does not offer it in JSON or plain text, or while working offline.
- **What's here names the radar's value.** Reflectivity in dBZ for the US radar, Strike density for
  lightning, from the definitions (`valueNames`, `valueUnits` in a WMS definition's query): the
  service itself calls each `Band1`. Checked against nowCOAST's real answers.
- **Aurora forecast.** NOAA SWPC's OVATION forecast of the chance of aurora overhead in the next
  30 to 90 minutes, drawn as faint nested areas of 10, 30, 50 and 70 percent, green to red, on the
  Weather layer (`swpc-aurora`, public domain, off by default; every ten minutes), and in the Sky
  tab a line with the chance overhead at the place it shows. A REST JSON definition can now read
  a gridded field as areas (`response.contour`).
- **Air quality, Canada.** The latest Air Quality Health Index at each of Environment and Climate
  Change Canada's ~120 stations, as air-quality sensors on the Environment layer, with ECCC's
  risk category; at 7 ("High risk") it is an air-quality event, read on its own scale and never
  as a US AQI (`eccc-aqhi`, ECCC's data licence, credited; every half hour).
- **Drop a file on the map.** GeoJSON, TopoJSON, KML, KMZ or GPX, dropped on the map or chosen
  from the palette, drawn for the session in a colour per file, named where the file names its
  points, lines and areas, with a card to hide, go to or remove each. Only shapes and names are read; nothing in the file is fetched and nothing is kept.
- **GPS interference from the aircraft.** Squares of 0.5° where aircraft report degraded
  satellite navigation (NIC below 7, NACp below 8, or a lost GPS fix) in the last ten minutes,
  in gpsjam.org's bands, as events under the Overview and Aviation lenses and for watch zones.
  adsb.lol and your own receiver now keep each aircraft's navigation integrity, including for an
  aircraft placed by MLAT because it has lost GPS; nothing new is asked for.
- **River and coastal flooding, US.** Every river, lake and tide gauge NOAA's National Water
  Prediction Service has in minor, moderate or major flood, at the gauge in the Disasters layer,
  with the stage, flow, the thresholds of each category and a link to its hydrograph; major
  flooding is a severe alert (`nwps-river-flooding`, U.S. public domain, every fifteen minutes).
- **Ocean buoys and coastal stations, worldwide.** The latest report of each of the ~860 stations
  NOAA's National Data Buoy Center carries, as weather stations on the Weather layer: wind and
  gusts, pressure and its trend, air and water temperature, waves (height, period and the
  direction they come from), visibility and tide, whatever each measures. The station panel has
  rows for water, waves, visibility and tide (`ndbc-observations`, U.S. public domain, every
  fifteen minutes).
- **Column-aligned text in a definition** (`response.csv.delimiter: "whitespace"`, and
  `comment` to skip header lines), for tables like NDBC's.
- **Volcano alerts, US.** Every US volcano the USGS observatories have raised above normal, at
  its summit in the Disasters layer: its aviation colour code and alert level, the latest
  notice's synopsis and a link to it. ORANGE is a severe alert, RED an extreme one, YELLOW
  moderate; a volcano lowered to GREEN leaves at the next read (`usgs-volcanoes`, U.S. public
  domain, every thirty minutes).
- **A lookup table in a definition's mapping** (`map`): a code a source publishes, named as
  WORLDVIEW names it — the volcano colour code as a severity. A closed table, not an expression.
- **Rocket launches, worldwide.** The next thirty launches (orbital and suborbital) from The Space Devs' Launch
  Library 2, each at its pad on the Space layer, with the rocket, who launches it, the mission and
  its orbit, the status and the scheduled time and window; each is a launch event in the feed and
  History. Read every thirty minutes, on by default (`launch-library-2`, free to use and share,
  credited).

- **Search takes a geo URI.** `geo:21.3069,-157.8583` (with `;u=` metres of uncertainty and
  `;crs=wgs84`, or Android's `?z=` and `geo:0,0?q=lat,lon(Label)`), as a phone shares a
  location, flies there; one with an altitude, a place named in words or another CRS is declined
  with the reason. After God's Eye View (11bc2ec).

### Changed

- **A sharper globe on Auto.** The quality Auto picks is now a floor: while the globe draws at
  60 frames a second, it steps up a quarter of a device pixel at a time (to the display's own
  density, 2× at most) and fetches finer imagery tiles; a slow stretch steps it back, and when
  the map has to give up detail the sharpness goes first, all of it. A resting globe is not
  counted (it ticks at 60 whatever a frame costs). A quality chosen in Settings is kept.
- **Thin cloud on the infrared layers.** Each geostationary infrared source has a Thin cloud
  setting in Sources that moves where cloud starts to be drawn: up for only the coldest tops,
  down for thinner, warmer cloud too.

### Fixed

- **A gauge's stage, and a volcano's colour code, in the panel.** A river gauge in flood shows
  its stage, its action, flood, moderate and major stages and its flow; a volcano its aviation
  colour code with when it was set, and its threat ranking. The volcano notice is no longer
  shown twice.
- **NHC forecast cones and tracks** are dated by their own advisory again, not by the first one
  seen (the first-seen start is for sources that ask for it: river gauges, the aurora).
- **A source that suddenly answers nothing** is believed only on its second empty answer in a
  row: a layer that answered nothing while it reloaded ended every alert it had.
- **What's here leaves the radar its requests.** Clicks asked the WMS source through the poll's
  own budget, and four a minute made nowCOAST radar's next poll fail.
- **GNSS interference squares** are sent again only when they change (or once a minute), not
  with every aircraft batch.
- **Dropped files:** a TopoJSON file's names are kept; an over-large KML inside a KMZ says so;
  the reader's thread has its own memory limit and gives up at 45 s, inside the request's 60.
- **Launches** are in the feed, and a launch known only to the month reads "December 2026" in
  the panel, not a minute in it.
- **What's here** stops "asking" after 12 s when a source never answers.
- **An alert the source stops listing ends.** A volcano back to normal, a river gauge below flood
  stage or an aurora level no longer reached stayed drawn on the map, its event never ended.
  Such an event now ends when a complete read of the source leaves it out (not a read of an
  area, an answer the source cut short or whose records were refused, the first read after its
  settings changed, nor a source turned off), and the map draws an alert's or a storm's event
  only while it is in force. An ended event raises no watch-zone notice. An alert with its own
  end (an SPC outlook) ends then, not when its reading would go stale.
- **Volcano and flood alerts keep their start.** A volcano alert starts when its colour code was
  raised (USGS `colorDate`), not at each read; a gauge in flood keeps the start it was first
  seen with instead of restarting at every reading. Neither states an "until" the source never
  gave. Gauges with placeholder flood stages (Devils Lake and Stump Lake, North Dakota: 0.1, 0.2
  and 0.3 ft) are no longer shown as in major flood.
- **Launch times as precise as known.** A launch Launch Library 2 knows only to the day, week,
  month or quarter is summarised as such ("NET October 2026 (the month only)"), not as a minute.
- **Buoys.** A wave period of 0 (no period measured) is left out rather than read "every 0 s",
  and gusts are labelled without a 10-minute period buoys do not use.
- **An event's end in the panel** reads "Ended" only once it is past: "Ends" before then, and
  "Kept until … (unless read again)" for an alert whose end is only how long its reading stays
  fresh (a volcano, a flooding gauge), where it read "Ended" two days ahead.
- **What's here** no longer shows the previous point's overlay values for a moment.
- **Place names give way to labels on the globe.** A sea's or a country's name was drawn
  through an aircraft's callsign over it (the two were decluttered separately).
- **A large dropped file no longer holds the app.** It is read on a worker thread; a 17 MB
  GeoJSON took 1.6 s, during which every window had stood still. If the thread cannot run, the
  file is read as before.
- **A dropped file either side of 180°** (Fiji, the Aleutians) is flown to as one box across
  180°, not a view of the whole world between its two halves.
- **A gridded field across 180°.** A REST JSON definition's `response.contour` now reads a
  regional grid that crosses 180° (the Bering Sea, Fiji), cutting its areas there, where it
  was refused as unevenly spaced.
- **What's here on a WMS 1.1.1 layer that lists only CRS:84** asks in CRS:84, not in an
  EPSG:4326 the layer does not list.
- **A basemap that failed to start comes back by itself.** When Satellite HD (or another online
  map) could not be set up, the globe showed Natural Earth instead, and that stand-in was kept
  as the map's answer for the rest of the session. It is now retried in the background — after
  30 s, doubling to 10 minutes — and replaces the stand-in once it loads; choosing it again asks
  again. As God's Eye View found (d6c1ea0).

- **An aircraft no longer turns to north when a report leaves out its heading.** adsb.lol sends
  the odd row without `track`; the object's motion was replaced by the report's, so the heading
  went while the speed stayed. A report now keeps the last heading or speed it leaves out; a value
  it carries, zero included, replaces it (as God's Eye View found, 557d3bb).

- **A hurricane advisory released early stays on the map.** NHC sometimes publishes an
  advisory up to about an hour before its nominal time; the allowance is now ninety minutes
  (it was one hour, the edge of what happens), as God's Eye View found too.
- **A fly to an area on the globe leaves a margin.** The globe fitted a box edge to edge, under
  the bars at the foot of the map, so a dropped file's line ran off both sides of the view it was
  flown to (seen on the test laptop); it now leaves 12 % of the box on every side, as the 2D map
  leaves 48 px.
- **The globe no longer stops rendering when weather layers are switched off in 2D.** Overlays
  taken off the globe were destroyed, and a globe tile still loading one of their frames threw
  "This object was destroyed" when the 3D view came back, which stopped rendering until the app
  was restarted (seen on the test laptop). Layers are now taken off without being destroyed;
  Cesium's destroy freed nothing anyway.
- **Infrared tiles on the globe give their memory back, and are faded in slices.** Each faded
  tile left its decoded bitmap open and its work canvas full (the 2D map's path did not), and
  tiles arriving together were faded back to back in one task. Both are fixed: bitmaps are
  closed, canvases emptied, and fading runs 8 ms at a time with frames drawn in between. On the
  test laptop with every weather layer on over Alaska, before: JavaScript heap 3–4.4 GB, window
  6.7 GB, 3–4 fps, tasks up to 1 s; after: heap peaking at 1.7 GB while zooming and settling at
  about 0.4 GB, window under 1 GB, 60 fps once tiles are in, the longest task 0.3 s.

## [0.4.0] — 2026-10-12

The map at altitude and the world's emergencies: the selected aircraft's and satellite's lines
drawn up where their markers are, adsb.lol's emergency squawk lists once a minute whatever the
view, NASA's Black Marble as a night-lights view, the high-apogee satellites that were always
stale, and a test notification. Released to `main` on the operator's decision; the Windows
installer checklist and the P16s hardware checks from 0.3.0 are still open
(docs/cyberdeck/READINESS.md), and the Linux `.deb` is attached untested as before. Checked on
the Windows test laptop (Radeon 740M): the laptop gate 16/16 at `eae8c04`, and the trail, the
route, the satellites, Night lights and the status strip on screen.

### Added

- **An aircraft emergency anywhere raises its event.** Once a minute, whatever the view, the
  adsb.lol provider asks for every aircraft squawking one of the emergency codes (`/v2/sqk/`
  7700, 7600 and 7500 in turn, 7700 every other time), so the aircraft-emergency event and
  its notification come for an emergency over the Atlantic while the map is on Hawaii. Still
  one request a poll: the view's own query gives up one poll in six, and the first emergency
  list comes a minute after the first poll so the view's own aircraft are drawn first. Source
  Health says when such a list recently had an aircraft in it.
- **Night lights.** NASA's Black Marble — the Earth at night, a cloud-free composite of a year
  of VIIRS night-time passes (2016; the 2012 composite by setting) — as an imagery view on the
  view bar beside the two true-colour layers (`gibs-black-marble`, NASA GIBS, off by default).
  A still picture, not tonight's: a blackout or a new town is not in it.

### Changed

- **A test notification** (Help → Diagnostics → Notifications → Send a test notification):
  the toast here and, on the desktop, an operating-system notification, the way a watch zone's
  or a pass alert's notice arrives — and it says when the desktop showed none.
- **Diagnostics has a line for the local API** (Help → Diagnostics, under Sidecars): off,
  Linux only, or where it listens with how many requests it has answered and refused and
  when the last came — never what was asked.
- **A setting for another platform says so.** A provider setting can name the platforms it
  works on; on any other the Sources panel shows its label with "Not available on Windows:
  this works on Linux only" instead of a field. The first is the Meshtastic source's "Node
  plugged in by USB", which was editable on Windows with only its description saying Linux
  (seen on the test laptop, 2026-10-12).

### Fixed

- **The selected aircraft's trail is drawn at its recorded altitudes on the globe**, so it now
  meets the aircraft's marker instead of running along the ground below it. A report without
  an altitude takes its neighbour's, so the line does not drop to the ground and back; a track
  with no altitude at all stays on the ground. The selected satellite's trail and predicted
  path are drawn the same way, so its orbit is up where its marker is instead of a ground
  track 400 km beneath it; the 2D map is unchanged. The planned route onward now starts at
  the aircraft too and comes down to the ground at the destination, so the two lines meet at
  the marker.
- **High-apogee satellites no longer freeze and count as stale.** A satellite propagated above
  100,000 km (Chandra and INTEGRAL reach ~140,000 km every orbit; TESS ~375,000 km) was
  rejected as out of range, so the last position below that line stayed on the map for days
  and the Sky panel counted it stale from most of the planet. A position may now be as high
  as the Moon's orbit and a little more (500,000 km), so such a satellite keeps moving.
- **An element set whose perigee is below the Earth's surface is refused** before it is
  propagated: it describes an object that has come down, or elements gone bad, and SGP4
  still answers for it with a position that means nothing. Said in the log like the other
  skipped sets.

## [0.3.0] — 2026-10-09

WORLDVIEW on Linux and the cyberdeck: an installable `.deb` for x86_64 Linux beside the Windows
build, packs on an external drive, your own ADS-B receiver and Meshtastic node by USB with this
computer's own GPS fix, a field status strip and power profiles, and a narrow read-only
connection for other programs on the same computer. Released to `main` on the operator's
decision before the Windows installer checklist and the hardware checks on the P16s
(docs/cyberdeck/READINESS.md); see Known limitations.

### Added

- **Linux (x86_64).** `worldview_0.3.0_amd64.deb` for Ubuntu 24.04 and similar: a menu entry,
  the Chromium sandbox kept on (an AppArmor profile is installed for it; there is no AppImage,
  whose launcher turns the sandbox off), API keys only in a real keyring (GNOME Keyring or
  KWallet; a "basic text" store is refused), files where Linux expects them. Built, installed
  and smoke-tested by CI on every run. docs/cyberdeck/LINUX.md.
- **Data vaults.** Packs can live on an external SSD: a folder you choose, marked as WORLDVIEW's
  vault, checked every 30 s and at once on waking. Pulled out, its packs show as not connected
  and nothing is ever written to the empty mount point; plugged back in, they return. WORLDVIEW
  starts and runs without it. docs/cyberdeck/EXTERNAL-SSD.md, OFFLINE-FIELD.md (the O'ahu
  field bundle, with checksums).
- **Your own aircraft receiver.** The Local ADS-B receiver reads readsb's own API on this
  computer (`http://127.0.0.1:8042/?all`) as well as `aircraft.json`, and each aircraft says it
  was received here on 1090 MHz. Settings → Diagnostics on Linux says whether an RTL-SDR is
  plugged in, held by the TV driver, or not allowed to this user, and the fix.
  docs/cyberdeck/RTL-SDR.md.
- **A Meshtastic node by USB (Linux).** "Node plugged in by USB" reads a T-Beam (or any node) on
  its `/dev/serial/by-id/…` port, besides the network. That node is this computer: its own GPS
  fix is shown with age, satellites and accuracy, STALE after five minutes, "age unknown" when
  dated ahead of the clock, and with NO FIX it comes off the map — never a neighbour's position
  in its place. docs/cyberdeck/T-BEAM.md, USB-DEVICES.md.
- **Field status strip (B).** One line under the top bar: network (LOCAL when working offline),
  GPS, ADS-B, mesh, vault, free disk and battery, with a switch for each receiver, and
  "connected" and "data received" kept apart.
- **Profiles.** Field (Low graphics, the 2D map, the strip, internet sources asked a third as
  often), Balanced and Docked (High, the globe), in Settings and the palette. You choose; nothing
  switches by itself, and sources on this computer are never slowed. docs/cyberdeck/FIELD.md,
  with `apps/desktop/scripts/measure-linux.mjs` for memory, CPU and battery figures.
- **Local read-only API (Linux, off by default).** Settings → Local API lets your own programs
  read sources, objects near a place, a track and offline status over a socket only your user
  can open — never the network — and, with a second permission, this computer's position. Data
  whose source does not allow it out of the app is never given. ADR-014, docs/cyberdeck/LOCAL-API.md.

### Changed

- **Meshtastic positions are no longer kept in history.** The mesh carries other people's precise
  positions; they are shown while connected and not archived (`normalizedRetentionAllowed:
false`). Positions recorded by earlier versions are not deleted.
- Waking from sleep checks the network and the vaults at once; mains and battery changes are
  logged.

### Fixed

- The sandbox and keyring problems a Linux build would have shipped with (an AppImage that
  starts unsandboxed on Ubuntu 24.04+, a keyring Chromium would not use), found in review before
  any release.

### Security

- `source-map-js` 1.2.2 (GHSA-68fv-2mgg-jv7q, build-time only, through Vite).

## [0.2.2] — 2026-10-05

The map as an instrument (measuring, grids and MGRS, What's here, Sun and Moon, course vectors,
the sky overhead), offline work with history in DuckDB, and emergencies and beacons as events.

### Added

- **Closest point of approach from your boat.** With your boat on the map from its NMEA 2000
  gateway, another vessel's panel gives its range and bearing from the boat and how close it
  will pass, and when, if both hold their course and speed over ground — marked "Close" under
  half a mile within half an hour. Worked out here from the two positions; not a collision
  warning.
- **The sky overhead.** A Sky tab (Space lens, or "Open the sky" in the command palette): the
  satellites above the horizon now from your home view or the middle of the map, on a polar
  plot with the Sun and the Moon, the highest listed with elevation, bearing and range — each
  sunlit or in the Earth's shadow, and which you could see with the eye. Picking one selects
  it. "Leave out Starlink" and "Only those you could see" are applied before anything is
  counted or cut, so the counts are over the whole sky; the highest 30 are listed ("Show all"
  for the rest, up to 500 drawn). The middle of the map is asked about once the view rests
  (and every five seconds while following something). A satellite whose position is more than
  a minute behind — its source has stopped working positions out — is left out and the tab
  says how many. Replaying, the tab says it is the sky now.
- **Distress beacons as events.** An AIS-SART, man-overboard device or EPIRB-AIS heard
  transmitting as active is a SEVERE event (Overview and Maritime), followed as it drifts;
  test transmissions raise nothing.
- **Aircraft emergencies as events.** An aircraft squawking 7700, 7600 or 7500, or sending
  the ADS-B emergency status, is an event in the feed and on the map (Overview and Aviation),
  followed once a minute and ended when cleared or no longer heard; a watch zone can subscribe
  to it.
- **Course vectors.** A selected ship or aircraft that is moving gets a dashed line to where it
  will be in 12 minutes (a ship, on its course over ground) or 5 (an aircraft, on its track,
  drawn at its altitude on the globe), ticked by the minutes; with your boat on the map and another vessel selected, the boat's
  vector too and the closest point of approach between them.
- **Day and night at the time shown.** With the timeline replaying or scrubbed back, the night
  shading and the Sun and Moon overhead points (N), a selection's Sun and Moon section and
  What's here give the sky at the timeline's time, not the clock's: replaying last night's
  storm shows it at night. Paused, the live world keeps coming, and so does now.
- **Satellite pass alerts.** "Alert me before it passes over home" on a satellite's panel: a
  notice a few minutes before it rises over your home view — visible passes only unless you
  say otherwise, optionally as a Windows notification too.
- **The HUD names the nearest town.** A NEAR row gives where the middle of the view is from the
  nearest town, looked up offline once the view rests.
- **A recorded track as GPX or KML.** History's Export track offers a GPX track with each
  point's time and elevation (GPS tools, replay elsewhere) and a KML line, beside GeoJSON and
  CSV, under the same export rules.
- **Objects on the map as KML.** "Export visible objects as KML" and "Export last search as
  KML" (command palette) write placemarks for Google Earth or ATAK, a folder per type, under
  the same export rules as GeoJSON and CSV.
- **Watch zones to and from KML and GeoJSON.** Export every zone for Google Earth, ATAK or QGIS;
  import the shapes of a KML or GeoJSON file as new zones.
- **Your own places in search.** The search box finds the locations kept in your collections
  (by title or tag) and your watch zones (by name), and flies to them.
- **A measured line or shape to a file, or a shape to watch.** The measure panel's Export
  saves the line (or, with Area on, the shape) as a GPX route, KML or GeoJSON; with Area on,
  Watch makes the shape a watch zone.
- **A collection's places as GPX, KML or GeoJSON, both ways.** Export a collection as
  waypoints for a GPS unit, placemarks for Google Earth or ATAK, or GeoJSON for QGIS, beside
  the collection file; import such a file as a new collection of its places. Collected objects
  go out only while their sources allow export.
- **Where the Sun and the Moon are overhead.** With day and night on (N), the map marks the
  point beneath the Sun and the point beneath the Moon (with how much of it is lit), moved
  once a minute.
- **An aircraft's radio horizon.** A selected aircraft in the air gets a dashed ring where a
  receiver on the ground has a line of sight to it (standard refraction; about 425 km at
  35,000 ft) — the best an ADS-B receiver could hear it from.
- **The map by keyboard.** Tab to the globe (or click it) and the arrow keys move the view,
  the plus and minus keys zoom, and Shift with the arrows turns and tilts it, as the 2D map
  already did; a ring shows when the globe has the keys. On either map `]` selects the next
  object out from the middle of the view and `[` the one before, and a screen reader hears
  what was selected. Keys pressed quickly add up: each one moves on from where the last was
  going, not from where the globe had got to (a held key moves on from where the globe is,
  and a drag or the wheel takes over from a key's move).
- **What's here.** Right-click the map (or choose "What's here?" in the command palette) for a
  card beside the point: the nearest town and how far and which way the point is from it, its
  coordinates, degrees-minutes-seconds and MGRS or UTM to select and copy, how far it is from
  home and from the selection, the Sun and Moon there, and with a satellite selected its next
  pass over the point — with Centre here, Measure from here, Watch here and Collect. The nearest town is looked up offline, from the places bundled
  with the app.
- **Sun and Moon.** The selection panel has a Sun and Moon section for anything with a
  position (but a satellite): how high the Sun and the Moon stand from there and in which
  direction, the next sunset, sunrise and civil dusk and dawn, how much of the Moon is lit and
  its phase, and the next moonrise and moonset — UTC, to the minute, with how long until each,
  and plain words where nothing rises or sets for two days (polar day and night). Worked out
  offline; checked against Astronomy Engine.
- **Your boat, from its NMEA 2000 network.** A new source, off by default (Settings → Sources
  → Your boat), reads the boat's NMEA 2000 network through a gateway serving Yacht Devices RAW
  over TCP: the boat appears with its GNSS position, course and speed, heading, depth, wind,
  water and air temperature and pressure (plotted in Readings), and the ships its own AIS
  receiver hears appear named as from any AIS source. The boat is drawn in a colour of its own.
  Read only — nothing is sent onto the bus — and only the one gateway named is contacted.
- **A satellite's footprint.** Selecting a satellite draws two rings round the point beneath
  it: where it is above the horizon right now (dashed), and where it is at least 10° up — the
  elevation its listed passes start at. They follow it as it moves. For the ISS the inner ring
  reaches about 1,400 km from the point beneath it; for a geostationary satellite it covers
  most of a hemisphere. Its Next passes also say where it is in the sky right now from the
  place they were worked out for ("Now 34° up from there, bearing 047° NE, 1,120 km away").
- **MGRS and UTM.** The search box reads military grid references — `4QFJ1234567890`,
  `4Q FJ 12345 67890`, two to ten figures — and UTM coordinates (`4Q 612345 2358765`), and
  flies to them; one that cannot be right (square letters that are not in their zone and
  latitude band, a point outside its band, an "S" that could be a band or the southern
  hemisphere) is not guessed at: the list says what is wrong with it. Settings → Rendering →
  Grid reference in the HUD adds the view centre's MGRS or UTM reference to the HUD and gives
  the point under the pointer, and the selection's position, in it. WGS84; beyond 84° N and
  80° S the polar grid (UPS, and MGRS's bands A, B, Y and Z) takes over. The conversions agree
  with GeographicLib to well under a millimetre.
- **Range rings and range to the pointer.** R (or the palette) draws four evenly spaced rings
  round the selected object — a round spacing chosen from the view, each ring labelled with its
  distance — following it as it moves. With the HUD on and something selected, an RNG row gives
  the distance and bearing (on the ellipsoid, as the measure tool) from the selection to the
  point under the pointer.
- **A latitude and longitude grid.** G (or the palette, or Settings → Rendering) draws lines every so
  many degrees over the globe and the flat map — 30° for the whole Earth down to fractions of a
  degree close in, about a dozen across the view — each parallel and meridian named once near
  the middle of the view.
- **Your Meshtastic mesh.** A new source, off by default (Settings → Sources → Meshtastic
  mesh), reads the nodes of your own Meshtastic mesh through one of your nodes over its TCP
  client API (a node with Wi-Fi or Ethernet, or `meshtasticd`; port 4403): every node sharing
  its position appears as a sensor with its name, battery, signal, hops and environment
  readings. Text messages are never read; the data is not exportable. Only the one node you
  name is contacted.
- **Where the pointer is.** The HUD (H) has a CUR row: the latitude and longitude under the
  pointer, on the globe and the flat map, following the pointer and the view as either moves,
  and a dash when the pointer is off the map.
- **Measure distances and areas.** The ruler beside the 2D/3D switch (or M, or the palette)
  turns the measure tool on: each click on the globe or the flat map adds a point, and a panel
  gives the total (km, with nautical and statute miles) and each leg's distance and initial
  bearing, on the WGS84 ellipsoid — the figures GeographicLib gives, to well under a millimetre.
  Area closes the shape back to its first point (dashed) and gives the area it encloses, or says
  the outline crosses itself. Undo, Clear, Area and Done, or Esc. While measuring a click
  selects nothing.
- **Save a picture of the map.** The app menu and the command palette save the map as it is
  on screen — globe or flat map, overlays, labels, HUD and the on-screen credits — as a PNG
  where you choose.
- **History in DuckDB/Parquet by default.** The app now stores history in Parquet files read
  by DuckDB (columnar, compact, fast to scrub), with NDJSON as the fallback and as a choice in
  Settings → History → Storage. History already recorded as NDJSON stays where it is and is
  read beside the Parquet files until it ages out — nothing is converted or deleted.
- **Work offline.** Settings → Network → Work offline: WorldView asks nothing of the
  internet — sources pause, map tiles come only from the cache, packs and the bundled
  world, search uses the built-in places, update checks wait — and refuses every request
  that would leave the computer before it is sent. History, the timeline, satellites and
  sources on this computer or your own network keep working.
- **Satellites keep moving offline.** Without a network (or working offline) satellites were
  paused with the other internet sources and stood still; they are now moved on from the
  kept element sets for up to seven days, labelled cached. The kept catalogue survives a
  restart for the same seven days.
- **A host's request budget shared between definitions.** Definitions that call the same
  host — layers of one ArcGIS server, endpoints of one API — can state what the host allows
  this computer (`hostRequestsPerMinute`); they then share one budget for that host instead
  of each spending its own, and the smallest stated budget holds.
- **Which satellite passes can be seen.** Each predicted pass now says whether, and from when
  to when, the satellite is in sunlight while the sky where you are is dark (the Sun 6° or
  more below the horizon) — "Visible to the eye 00:25:44–00:29:44 UTC", or not visible: in
  daylight or in the Earth's shadow.
- **Point-and-radius sources in REST JSON.** With `boundsQuery`, an endpoint can take where
  the view is centred (`{lat}` `{lon}`) and the radius that reaches the edge of the view
  (`{radiusKm}`, `{radiusNm}` or `{radiusM}`), capped at the source's own limit
  (`boundsMaxRadiusKm`). A source of that shape needed a bespoke provider before.
- **Signed definition sets.** A world pack can carry connector definitions
  (`definitions/<id>.json`, built with `pnpm worldpack build --include definitions`), so a
  set of sources is handed out with the pack's integrity and signature.
  The app loads them only from a pack signed by one of your publishers, as your own
  (user-configured: policy fails closed, switched off until you switch them on); an untrusted
  pack's definitions are listed in Sources → Definitions as refused, with the reason.
  Installing, removing, switching off or trusting the pack brings or takes its sources
  without a restart (docs/OFFLINE-PACKS.md §4b).
- **Offline search knows 7,342 cities and towns**, not 61: Natural Earth's populated places
  (public domain) in 228 countries and territories — every capital, 505 cities over a
  million and 3,089 over 100,000 — shipped with the app (`reference/places.json`, 425 KB)
  and searched without a network. Helsinki and Kansas City, which only the online search
  found on 2026-10-03, are found offline. A city's result names its region and country
  ("City · Missouri · US"), so two Springfields can be told apart, and the larger of two
  places that match the same way is listed first. Former and ASCII names match too:
  "Bombay" finds Mumbai, "Kiev" Kyiv. Where a region is named after the city it surrounds
  (Paris, Tokyo, London, Hamburg), the city is listed first; New York State, whose label
  point is far from the city, keeps its place.

- **Replay of a multi-day window.** Two faster speeds, 600× (an hour in six seconds) and
  3600× (a day in 24); at those the map moves in steps, as fast as history is read. A
  track's history reaches back 3 or 7 days (aircraft and ships are kept 30), and "Replay
  track" picks the slowest speed that plays it in two and a half minutes.
- **What changed is a tab of the Overview**, beside the feed, not only a palette command.

- **A watch zone can act on a reading past its limit.** Where a source declares limits for
  its readings (a telemetry series' `warnHigh`, `critHigh`, `warnLow`, `critLow`), a sensor
  or weather station past one raises "A reading passes its limit": one event per episode,
  MINOR past a warning limit and MODERATE past a critical one, ended when the reading is back
  inside with a small margin (docs/architecture/EVENT-RULES.md). A zone subscribes to it like
  any other event type; it is listed as unavailable until an enabled source declares limits.

- **Export a track.** The track history section's "Export track" writes the selected
  object's recorded track over the shown window as a GeoJSON LineString (with each point's
  time and the sources' attribution) or CSV — only when every source of the track allows
  export; otherwise it says which do not (`export.track`). The Readings section's "Export CSV" does the same
  for a sensor's or station's readings over the shown window (`export.readings`).

- **A mainshock lists its aftershocks.** Selecting an earthquake that others name as their
  mainshock shows how many there are, the largest and over what span, with the newest twelve
  to select in turn. A fire cluster's History draws its detections over time, and a
  storm's its wind, as a small line with the first and last values.

- **Sources as data: pagination by `Link` header.** A REST definition can page through an
  API that names its next page in an RFC 8288 `Link: <…>; rel="next"` header
  (`"pagination": { "strategy": "link-header" }`), followed on the endpoint's own origin only.

### Fixed

- **A ship's "not defined" status from your own receiver or boat.** Navigational status 15
  was dropped by the local AIS and NMEA 2000 sources, so a ship kept the last status it had
  sent — and a distress beacon switched from active to test would have read active. It is
  kept now, as the other AIS sources already did.
- **Satellites when CelesTrak is down.** The element sets kept on disk were used only while the
  app worked offline; when CelesTrak answered an error or timed out (503s and timeouts on the
  test laptop on 2026-10-05) a restart left the map with no satellites at all. They are now
  propagated from the kept elements (up to seven days old, labelled cached), the source reads
  STALE with CelesTrak's error, and CelesTrak is asked again every ten minutes (after a 403,
  the two hours it asks for). ADR-003 amendment: a provider may declare
  `answersFromCacheWhenUnavailable`.
- **A stale track or a faded marker is as faint on the flat map as on the globe.** The 2D map
  applied a feature's opacity twice — once in its colour and again in its layer — so a stale
  object's trail or dot showed at a quarter strength in 2D against half on the globe.

- **The infrared clouds cross-fade at 180° too.** Himawari and GOES-West met along a straight
  line at the antimeridian, the one seam without the 5° blend the others have, because neither
  map draws a box across 180°. Each slice's fade past 180° is now a second layer on the other
  side, on the globe and the flat map.

- **A Windows-1252 file keeps its euro signs and curly quotes.** A local file that is not
  UTF-8 (a spreadsheet's CSV export on Windows), or a GPX/KML file that declares Latin-1, is
  read by the Windows-1252 table itself: some Node builds decode that encoding as plain
  Latin-1, which turned €, “ ” and – into invisible control characters.

- **A very long search text gets an answer instead of silence.** A paste of more than 200
  characters into the search field was sent as it was and refused by the main process (the
  log said "ipc: invalid request"), with nothing shown. The field now takes 200 characters,
  and a longer text is cut (local search) or answered "too long to look up online".
- **A satellite pass of a few seconds is no longer missed.** Passes are found by sampling
  the elevation every 20 s; one that rose and set between two samples was lost. A local
  peak within 2° under the threshold is now searched between its samples, and kept when it
  reaches the threshold.
- **A timeline scrub reads NDJSON history about three times faster.** The read for "where
  was everything at this time" now takes the newest partitions first and skips, without
  parsing, every row that is outside the window or older than the position already found
  for its object; lines are split by hand rather than through readline. The answer is the
  same row for row (a test compares it with a full read). A selected object's track, the
  per-type counts and a range read skip, unparsed, the rows outside their window (and, for a
  track, every other object's rows) in the same way. On a synthetic 370 MB satellite
  history: 3.1 s before, 0.95 s after; on the test laptop's own history, 7.2 s before and
  2.2–2.9 s after.
- **A full world feed drops the least relevant item, not the oldest.** The engine's feed and
  the app's copy are each bounded to 500 items and used to drop the oldest, so on a busy day
  a few hundred minor marine advisories pushed a severe warning from the morning out before
  the relevance ranking ever saw it. Both now drop the item worth least — severity halved
  for every six hours of age, the weights the ranking already used — and the app's first
  request for the feed gets the 200 weightiest rather than the 200 newest.
- **The thin dark line down the Pacific along 180° is gone** (V&V 2026-10-04 #17). NASA GIBS
  draws the last pixel column of its easternmost tiles darker than the one beside it
  (Himawari at zoom 5: 58 against 116), and the brightness fade turned a darker pixel into a
  more transparent one, so that column showed the base map through the clouds. The column is
  now taken from its neighbour before the fade, on the globe and in 2D.
- **Importing a collection never overwrites one you have.** A file whose collection id you
  already have replaced that collection, edits and all. The same file twice still changes
  nothing; over a collection that differs, the import is added beside it as "_name_
  (imported)".
- **Scrubbing the timeline reads less.** With no types named, the snapshot behind the
  timeline read every type for the last 30 days and then kept each type's own window — a
  month of aircraft to keep their last ten minutes. Each type is now read only as far back as
  it lasts, and a read over half a second is logged with each read's rows and time. On the
  laptop's history the satellites still take most of it (KNOWN-LIMITATIONS).
- **The performance budget no longer fails the gate on Windows tidying up.** Removing its
  scratch data folder could fail with ENOTEMPTY while Windows still held a file in it (the
  test laptop's gate on 2026-10-05); the removal is now retried and a leftover folder is not a
  failure.

## [0.2.1] — 2026-10-04

A security release: Electron 44.

### Security

- **Electron 39.8.10 → 44.5.1.** Four high Electron advisories (GHSA-hq2x-r82h-9wj4,
  GHSA-gr2m-v5gq-v685, GHSA-j84w-jfhq-vhvj, GHSA-9qh4-3jw8-366w: sandbox inheritance for
  popups, cross-origin reads through protocol handlers, Node in `<webview>` workers) are fixed
  only on 41.10.6 and later, and 39 is out of support. They had turned CI's dependency audit
  red on develop since 0.1.12. WorldView refuses popups and has no `<webview>`, so the exposure
  was small, but a fix existed.
- The extract-zip pair accepted on 2026-09-22 is gone with Electron's old installer and off the
  ignore list. http-cache-semantics (GHSA-ch52-4w7c-c8xp, no fix published) is accepted: a
  shared-cache flaw, reached only through electron-builder's download of Electron while
  packaging (docs/security/DEPENDENCY-EXCEPTIONS.md).

## [0.2.0] — 2026-10-03

Sources as data, and the whole live world on an ordinary laptop: the first minor release since
0.1.0, closing the 0.1.x series and a full verification of 0.1.15 on the test laptop.

### Fixed

Found in a full verification of 0.1.15 on the test laptop (docs/releases/VV-2026-10-04.md).

- **The timeline shows nothing that was not there.** Scrubbed back to 02:22, the map drew an
  aircraft last heard at 19:22 the day before, still airborne at 102 kt: a snapshot of every
  type at once looked back 30 days for all of them. Each type now keeps only what its own
  expiry allows (aircraft ten minutes, ships three hours).
- **A query's one match is flown to, however deep.** "Earthquakes near Tonga" selected a
  quake 453 km deep and left the camera where it was: the flight aimed at the depth. Flights
  and Follow on the globe aim at the ground above.
- **Follow works on a satellite chosen from search,** also with Space switched off: the
  selected object is drawn whatever its layer, and when the view does not hold it. A
  satellite is looked at from −60° so the Earth fills the view behind it.
- **Search frames its matches the short way round.** United flights from Hawaii to Japan were
  framed over West Africa; matches across more than half the globe show the whole world.
- **Watch zones say what entered, not what was there.** A zone round Frankfurt raised
  "entered" for every aircraft at the airport at each start and when the zone was made; for a
  minute after a zone starts watching, what is inside is taken as already there. A zone's
  notifications within a minute share one toast ("Zone …: 10 new").
- **The command palette lists every command** when nothing is typed (it showed twelve of
  about forty-five), and the highlighted row stays in view.
- **"text scale", "reduced motion" and "graphics quality" open Settings** instead of asking
  OpenStreetMap.
- **Clean view hides the Map/Weather bar too;** the HUD's top line sits below the map
  controls (at text scale 150 % it ran under them) and, paused or in history, shows the
  moment on the map, tagged.
- **2D Noir and Night vision:** the grain lifts black by a few per cent instead of to grey.
- **A source waiting for setup or a key is not counted as failing** in Diagnostics or Source
  health; a network error names its cause; go2rtc set to a missing file is reported as not
  found at once, and a relative path is refused in words.

## [0.1.15] — 2026-10-03

The last release before 0.2.0: the rest of the QA walk's fixes (history no longer grows at
every start, settings and map events stay current, imagery comparison) and a Martin basemap.

### Fixed

- **An alert keeps its outline when the map sheds detail.** When frames come slow the map
  draws every object cheaper, and at its lowest level an alert became a bare dot: its polygon
  was left to the alert's event, which the app loads once at start and five hundred at most.
  On the test laptop, whose 2D map runs at that level with the whole world loaded, a Fire
  Weather Watch over Wyoming was a dot with no outline until it was selected (2026-10-03). The
  polygon now stays at every level; only the sprite and label go.

- **An alert's panel says until when its hazard ends.** It showed only when the NWS message
  expires, which for a watch issued days ahead is long before the hazard: a Fire Weather Watch
  "until October 5 at 6:00 PM MDT" read "Expires … (in 16h)" on 2026-10-03. The panel now
  shows **Until** from the alert's own end time, and the message's expiry beside it only when
  the two differ.

- **A camera you added says whether its picture is being served.** Its panel showed the
  marker's LIVE badge even while every frame failed; the only hint was the "No picture" line
  after a fetch. The panel now has a **Picture** row from the gateway's own health record:
  "Served · last good frame 30s ago", "Failing — upstream timed out · last good frame 10m
  ago" or "Unavailable — connection refused · since …", read when the panel opens and after
  each still. The camera list (`camera.list`) carries that health; it still never carries the
  camera's address or login.

- **Satellite history no longer grows by a full copy at every start.** History keeps one
  row per satellite element set and compacts repeats once per hourly file; but each start of
  the app forgot what it had written and appended every element set again, and a file
  already compacted was never compacted again. On the test laptop one element set sat in a
  file seven times (one per restart that day), and satellites took 1.3 GB of history. An
  append now makes the file a candidate again, so the sweep two minutes after start
  compacts it.

- **Compare imagery starts with the two imagery views, and "Map only" means it.** Started
  with the Weather layers hidden, the comparison chose two hidden weather layers for its sides,
  the chooser dropped them, and both sides read "Map only" — while both VIIRS true-colour
  mosaics covered the whole map. The sides now start from the imagery the comparison can
  offer (true colour before weather), and a view on neither side is not drawn.

- **Source health names the day the true-colour imagery shows.** It named the day before:
  the note for the fallback frame replaced the one for the frame drawn ("time latest:
  2026-10-02" while 2026-10-03 was on the map). With Frame time `previous`, the line saying
  which day that is was lost the same way; it is shown again.

- **A source's setting takes effect at once.** A changed setting was used only at the
  source's next poll — for true colour, up to an hour after choosing Frame time `previous`
  unless Refresh now was pressed. A running source is now asked again within a second.

- **The map's events stay current.** The events behind the map (the newest 500 for the lens)
  were read at start and on a lens change only, and merged: an event that ended stayed on
  the map and one that began later was missing until the lens changed. They are read again
  every two minutes and replace the list.

- **Source Health no longer lists a hundred timestamps.** The nowCOAST radar, infrared and
  lightning entries quoted every frame time the service offers; a long list now reads as
  its count and range ("90 instants, … to …").

### Added

- **A Martin tile server as a 2D basemap.** Settings → Rendering → Martin tile server takes
  the TileJSON URL of a source in the Protomaps basemap schema (and, if needed, the host you
  trust and a credit); the Basemap list then offers it in WORLDVIEW's dark and light styles,
  or says why it cannot. It runs on this computer or over https; a plain-http server
  elsewhere on the network is not drawn. See docs/OFFLINE-BASEMAPS.md.

- **`connector:test --live --setting key=value`.** The live check gave every source empty
  settings, so it could reach a local source (Home Assistant, say) only on the machine it ran
  on; a source's settings can now be named, e.g. `--setting host=192.168.1.20`.

- **A Settings command in the search box.** "settings" offered "Search places online" first
  and Manage providers second, so Enter sent the word to OpenStreetMap. "settings", "open
  settings" and "text scale" now name the Settings command outright. For the same reason the
  Open Diagnostics and Open Source Health commands are now titled Diagnostics and Source
  health: "diagnostics" alone opens the dialog; "open diagnostics" still does too.

## [0.1.14] — 2026-10-03

Fixes from a QA walk on the test laptop: cameras you add show their picture, the 3D models are
credited on screen, search does what Enter suggests, and satellites show their passes again.

### Docs

- **docs/releases/QA-RUN-2026-10-03.md** records a partial walk of the 0.2.0 QA checklist on
  the laptop: what passed, the thirteen defects found and fixed on the way, and what is still
  to walk. ROADMAP's "Outstanding for 0.2.0" and KNOWN-LIMITATIONS follow it.

### Added

- **The performance log says what the 3D models are doing.** Each `renderer perf` line on
  the globe carries a `models` field: on or off, then how many objects had a model, were
  near the camera, were given one, are drawn as one, and how many instances are alive, and
  any model file that failed to load. On 2026-10-03 the models seemed missing close in and
  the log could not say why; it showed they are drawn once the map is back at full detail
  (a few seconds after a long flight across the globe, while the frame rate recovers).

### Fixed

- **A camera you add is on the map at once, and one you remove leaves at once.** Each
  waited for the next half-minute refresh of your camera list, so a camera just added could
  not be found in search for up to 30 s.

- **A camera's panel says why there is no picture.** It said only "No snapshot returned"
  whatever went wrong; the reason ("upstream timed out", "unknown camera id") was in a toast
  that the next one replaced. The panel now shows it too.

- **A camera added in Settings shows its picture.** The panel and the map previews ask for
  an added camera by the reference the app publishes for it (`camera:<id>`), and the camera
  service knew it only by its bare id, so every added camera answered "unknown camera id"
  and never showed a frame (found on 2026-10-03 while checking that a camera's login stays
  secret). The service now accepts both.

- **A warning that has not started yet says when it is expected.** An NWS river flood
  warning's onset is a forecast; the panel labelled it "Began" beside a time still a day away
  (2026-10-03). A future onset now reads "Expected from".

- **The 3D models are credited on screen while they are drawn, and in Data & attribution.**
  The models drawn close in on the globe are CC BY 4.0. Their credits went to the globe's own
  credit container, which the app does not show, so they were credited nowhere on screen
  (seen at Frankfurt on 2026-10-03), and Data & attribution did not list them. The map's
  credit line now names each model drawn — title, author, CC BY 4.0, modified — and Data &
  attribution lists them all, with links to each model's page.

- **Switching between 2D and 3D keeps the same place in the middle.** With the view tilted,
  each switch moved it by the altitude over the tangent of the tilt — 40 km at 255 km up over
  Kyushu on 2026-10-03, with the selected aircraft pushed to the edge of the globe — because
  the globe placed its camera, not its view, where the 2D map had been looking.

- **In 2D a selected aircraft's track is a line, its route dashes.** Both were dashed, so the
  path a flight had flown and the route it still had to fly looked the same (seen with CAL101
  on 2026-10-03). The globe already drew the track nearly solid.

- **A GDACS list with nothing in it is not an error.** GDACS answers 404 when no event of a
  type is current — on 2026-10-03 no volcano was — and Source Health showed GDACS volcanic
  alerts as Error and the connection badge as Degraded. A definition can now name the
  statuses that mean "nothing right now" (`endpoint.emptyStatus`); the six GDACS definitions
  name 404, and the last list is not served from the cache in its place.

- **The HUD's readout is above the view bar.** The degrees-minutes-seconds line, the zoom or
  altitude, the heading and the pitch sat under the view bar at the foot of the map, which
  showed only their top edge (seen on 2026-10-03). The readout now stands on the view bar
  and the credit line, however many rows they wrap to.

- **A GDACS cyclone's wind is labelled as its peak.** GDACS gives the most a storm has reached,
  not its wind now, and the map read "NOLO-26 · Cat 4 eq. · 135 kt" while NHC had Nolo at
  55 kt (2026-10-03). The label now reads "peak Cat 4 eq., 135 kt" and the panel's row "Peak
  wind (its life so far)". NHC's own storms keep their current wind.

- **A satellite's catalogue record and next passes show again.** Selecting a live satellite
  showed its orbit but not the SATCAT details (owner, launch, status, orbit class) or the
  "next passes" list: the panel looked for an element set the page is no longer sent
  (left out to keep satellite refreshes small) or a NORAD id written as text, and CelesTrak
  writes it as a number. Hidden for every live satellite since 2026-09-23, including in
  0.1.12, whose notes listed passes over the home view; found on the laptop on 2026-10-03.

- **A command typed and run at once is run, not searched for online.** Typing "switch to 3D"
  and pressing Enter straight away sent the text to OpenStreetMap, because the local results
  arrive a moment after the last key; the answer, cached for a day, then sat above the Switch
  to 3D command, so the next Enter flew to a road in Texas (seen on 2026-10-03). Enter on the
  first row now waits for the local results, and an online answer never sits above a
  command, a query or an object the text names outright — a callsign such as "CAL101" selects
  the aircraft instead of asking OpenStreetMap, which had offered British postcodes.

- **Two storm reports from one place and minute are both shown.** NWS sometimes lists two
  reports with the same office, time, type and point — two stations, different remarks (seen
  on 2026-09-30 and 2026-10-02). The second was logged as a rejected duplicate and Source
  Health counted it; it is now kept as a report of its own. A definition can ask for this with
  `mapping.duplicates: "number"` (docs/connectors/MAPPING.md).

## [0.1.13] — 2026-09-30

Pacific storms near the date line drawn whole on both maps; fewer false "rejected" and
"duplicate" reports from sources that list a record twice; a stricter command palette.

### Security

- **DOMPurify 3.4.16** (through Cesium), for a low-severity advisory (GHSA-p98j-92pf-mc4p);
  see docs/security/DEPENDENCY-EXCEPTIONS.md.

### Fixed

- **A Pacific storm near the date line is drawn where it is.** NHC splits a storm's forecast
  track, cone and wind field on the 180° meridian. The 2D map drew the track as a line across
  the whole world (seen on 2026-09-30 for Hurricane Nolo), and the cone and wind field kept
  only their first part, so the half west of 180° was missing on both maps. Lines are cut at
  the date line in 2D, and every part of a multi-part shape is drawn.
- **The command palette no longer offers commands for letters strewn across their titles.**
  "selection" listed "Refresh Satellite infrared, Americas and Atlantic" because its letters
  appear there in order; a match now needs at least one letter in three of the stretch it
  covers, which abbreviations such as "src" or "stlt" keep.
- **Iowa's cameras listed twice are one camera, not a rejected row.** Iowa DOT lists a few
  snapshots under two devices; each refresh logged them as "duplicate id". Two rows for the
  same picture are now one camera without complaint; one id for two different pictures is
  still refused.
- **A record a service lists twice is not a rejection.** NOAA's past-track layer lists some
  segments twice, word for word; each poll logged them as rejected and Source Health said "2
  record(s) rejected by the mapping". A repeat with the same id, time and content is now kept
  once and not reported; the same id with different content is still refused.

## [0.1.12] — 2026-09-29

Search that does what you typed, readings that show every value, storm layers that keep their
selection across updates, one desktop notification per watch-zone hit, and an installed world
pack's basemap on the 2D map.

### Changed

- **Readings charts show every reading.** The Readings section sampled history at sixty
  instants across its window and drew the last reading before each, so over 24 hours or a week
  a short spike between two samples was not drawn, and each window took sixty-one history
  reads. It now reads the object's own stored readings in one request (up to 20,000, and says
  when a window held more) and draws them all, thinned for the screen without losing a peak.

- **Readings for any source that describes them.** The Readings charts were drawn only for
  weather stations and sensors; a tracker, an ingest source or any other connector whose
  definition carries a `telemetry` block now gets them too, for the readings it names.

- **A line's or an area's marker sits on it, not on its first point.** A forecast cone's
  marker was on its tip and a track's on the storm's current position (hiding the storm's own
  glyph there); a warning's, a fire perimeter's or an outlook area's on one corner of its
  outline. A line's marker is now half-way along it and an area's inside it — its centroid,
  or the middle of its widest stretch when the centroid falls outside (a crescent, a U), the
  largest part of several — and one across the antimeridian stays on it. Every source whose
  position is read from a geometry (hazards, GeoJSON, ArcGIS, the file formats) gets it.

- **The home view keeps its angle.** A home set looking along a coast at a tilt, or facing
  anything but north, came back from straight above facing north; the tilt and the heading
  are now kept, and the globe returns to the height it was set from. A home set by an earlier
  version still comes back from above.

- **Ships close in are drawn at their own length.** The 3D ship was always 120 m; it is now
  scaled to the length the ship broadcasts (AIS dimensions, from AISStream, Digitraffic or
  your own receiver), so a tug and a tanker side by side no longer look the same size.

- **A selected NHC forecast position stays selected through a new advisory.** Forecast
  positions were keyed by the map service's row number, which every advisory renumbers, so
  each advisory replaced them all and dropped a selection; they are now keyed by the storm's
  slot and forecast hour (the wind field by storm, hour and radius) and move instead.
  Connector definitions can build such an id with `concat` (docs/connectors/MAPPING.md).

- **Queensland cameras survive a restart during the shared key's outage.** Their last good
  list is kept in the provider cache (for up to a day) as well as in memory, so the app
  started while QLDTraffic refuses the shared key still shows them.

- **"Previous" frame time.** A WMTS layer's Frame time can be `previous`: the frame before the
  one `latest` draws — for a true-colour layer, the day before — so yesterday beside today no
  longer needs a date typed in and changed each day.

- **The 2D map draws an installed world pack's basemap.** The offline vector basemaps
  (WORLDVIEW dark and light) were listed once a pack was installed but had no address to read
  the pack from, so the 2D map drew no basemap offline. The app now serves the newest pack's
  PMTiles archive to its window, by byte range, and the basemaps read it.

- **The ingest token can be generated in Sources.** An HTTP ingest source's bearer token is
  checked by the app, never sent, so Credentials now offers **Generate**: a random token,
  stored and shown once to copy into Node-RED or the script that pushes.

- **Satellite passes over your home view.** With a home view set, a satellite's Orbit section
  offers passes over it as well as over the middle of the view.

### Fixed

- **No notice for an overlay tile NASA has not made yet.** One missing tile of an infrared
  frame (a 404 at the widest zoom, while every other tile drew) raised "tiles are failing" on
  screen at each start on the reference laptop (and in 2D, "HTTP 404" with no layer named). A
  failed tile is logged at once, on the globe and in 2D; the notice comes only if the layer has
  delivered no tile at all fifteen seconds later, and names the layer.
- **NHC's past track carries over from one advisory to the next.** Its segments were keyed by
  the map service's row number, which every advisory renumbers, so the whole track was
  replaced each time and a selected segment dropped. A segment is keyed by its storm, its
  strength and the point where it begins now. A `concat` part in a connector definition can
  list alternative paths (a line's or a multi-line's first vertex), the first that holds a
  value used.
- **A watch zone raises one desktop notification, and only when asked.** The desktop shell
  showed an operating-system notification for every in-app one, besides the one the zone's
  Desktop switch asks for: a zone with both switches on raised two, and a zone with Desktop off
  still raised one (at any severity, whatever its desktop minimum). Only the Desktop switch
  reaches the desktop now, above its minimum severity, and an INFO one makes no sound.
- **A selected storm report stays selected when the service republishes.** Storm reports were
  keyed by the map service's row number, which it may renumber every 30 minutes, so a report
  could be replaced by an identical one and a selection dropped. They are keyed by the office,
  time, type and place of the report now. Connector definitions can join words into such an id
  with the new `spacesToUnderscores` transform (docs/connectors/MAPPING.md).
- **A source that lists a backlog keeps all of it.** A connector kept one record per object
  in each response, the first listed, so a station's last few readings added one to history
  and an append-only log (oldest first) never showed anything newer than its first row. Each
  object's readings at different times are now all kept: history has every one and the map
  shows the newest. The same record repeated on two pages still counts once.
- **WSDOT's partner cameras are reported as left out, not as bad rows.** The 95 cameras on
  WSDOT's map whose stills are on their owners' hosts (75 ODOT TripCheck, and a national park,
  a lodge and others) were logged as rejected ("frame url not on the pinned host") at every
  start; they are left out because their owners' terms are not WSDOT's, and are now counted
  as excluded, as Illinois' partner cameras are.
- **A pack's basemap carries its own credit.** The offline vector basemaps credited
  "© OpenMapTiles © OpenStreetMap contributors" whatever the pack held; with a pack installed
  they now credit what its source policy asks for (a Protomaps build: "Protomaps · ©
  OpenStreetMap contributors (ODbL)").
- **Installing a world pack makes its basemap selectable at once.** The list of basemaps was
  read at start only, so after Settings → Offline packs → Install the offline vector basemaps
  still read "unavailable" until a restart (seen on the reference laptop). It is read again
  when the installed packs change or the connection goes on or offline.
- **An icon missing for a frame after a basemap switch is drawn at once.** The 2D map's
  icons are re-added after a new basemap style loads; a feature drawn in between asked for one
  not there yet (a tornado warning's, on the reference laptop). MapLibre's request for a
  missing image is now answered by drawing it — through MapLibre 6's missing-image resolver,
  which is asked in time for the tile that needs the icon (its `styleimagemissing` event comes
  after that tile, and answering only the event still left a "could not be loaded" warning and
  the icon missing until the next redraw).
- **A pack basemap without every layer no longer raises a toast per layer.** A regional
  extract without buildings or land use made MapLibre report each missing layer as an error,
  and each became a notice on screen (four at once on the reference laptop); they are logged
  once instead, and the layer draws nothing.
- **A published release keeps its notes and installers.** The Build desktop workflow, run by
  the tag push, updated the release the operator had just published: on v0.1.9 and v0.1.11
  it replaced the notes with the template and every installer with its own build. A tag that
  already has a release is now left alone.
- **"fly to …" asks the online place search for the place only.** The local search already
  read "fly to Honolulu" as Honolulu, but Enter on "Search places online" sent the whole text,
  and "fly to" alone came back with a travel agency and a car park in Turin (reference
  laptop). The words that say _go there_ are left out of what is sent, and with nothing after
  them there is no online row: Enter asks where to.
- **Enter runs the command or query you named.** "switch to 3D", "source health", "aviation
  lens", "earthquakes near Japan" and "M5+ earthquakes last 24 hours" each listed the online
  place search first, so Enter sent the text to OpenStreetMap instead of doing it (reference
  laptop). A command or query every word names now comes before the online row, as a place
  already did.
- **Known limitations match what was seen.** The Digitraffic ships, the EUMETView infrared and
  the nowCOAST radar and lightning lines said they had not been checked live; all three were,
  on the reference laptop.

## [0.1.11] — 2026-09-29

Clouds that meet cleanly worldwide, weather under the Weather switch and one view bar for maps,
plus fixes found in a seven-hour run: storms, cameras, watch zones and GPU resets.

### Added

- **The globe's overlay stack in the log.** Once a minute while it changes, app.log gets a
  "renderer layers" line naming each overlay on the globe, its place in the layer stack,
  whether it is shown, its opacity, and how many of its tiles arrived, failed, or arrived
  with nothing left to draw once faded. A layer that loads and draws nothing looked exactly
  like a clear sky before.
- **Clouds over Europe, Africa, the Middle East and the Indian Ocean.** The infrared cloud layer
  used to stop at the prime meridian and start again at 80° E, so a Mediterranean storm or an
  Indian Ocean cyclone was invisible. Two new layers from EUMETSAT's EUMETView fill the gap:
  Meteosat's 0° service from 37.5° W to 22.5° E and Meteosat-9 over the Indian Ocean from
  22.5° E to 93° E. Each seam now sits about halfway between two satellites, so every place is
  seen by the satellite with the straightest view of it; the NASA layers beside them were
  trimmed to match.
  both 10.8 µm infrared every 15 minutes, day and night, drawn clouds-only at 85 % like the NASA
  layers beside them. Together the five satellites now go once round the globe between 60° N and
  60° S. On by default: EUMETSAT publishes these images as free and unrestricted data under
  CC BY 4.0, credited on the map as "contains modified EUMETSAT Meteosat product 2026".

### Changed

- **Build and lint tools updated** (the Dependabot pull requests): Vite 8 with the React plugin 5
  and esbuild 0.28 (the renderer now builds in about four seconds, with Rolldown), ESLint 10 with
  the React hooks plugin 7 (ESLint 9 is out of support), and maplibre-gl 6.11.2 for both the 2D
  renderer and the app, so the map worker staged with the app is the library's own version.
  Not taken: TypeScript 7 (the native compiler has no JavaScript API yet, which the lint rules
  and the type-check script both use), @types/node 26 (the app runs on Electron's Node 22, and
  newer typings would allow calls it does not have), and satellite.js 7 (it ships a WebAssembly
  build with a top-level await that the main process's bundle cannot take).

### Fixed

- **Back to live puts everything back.** Returning to live during a fast replay could leave the
  map showing the past: a history read already under way finished after the live objects were
  restored and replaced them again. On the laptop 591 objects became 281, the road cameras
  (which keep no history) gone until each source spoke again. A read begun before the return is
  now discarded, and a cursor moved while history was being read is projected when the read
  ends instead of being dropped. Live also resets the speed to 1x; a 20x left lit from a replay
  read as if live ran fast.
- **Diagnostics' memory trend starts after warm-up.** Memory climbs for the first half hour as
  caches fill (on the laptop: ~110 MB at start, ~1.5 GB at ten minutes, ~1.9 GB at thirty,
  then flat to the hour, idle or in use), and a trend from the first sample showed that as
  "+1,800 MB" — what a leak looks like. It now starts 30 minutes in and says so until then.
- **The map comes back after a graphics driver reset.** On the laptop the GPU process died on a
  switch from the 2D map to the globe (exit code 34), taking the WebGL contexts with it, and the
  map stayed a frozen picture under "The renderer could not start" until WorldView was
  restarted. A lost context is now rebuilt where the camera was, with a notice; three resets in
  ten minutes and it says to restart or lower Graphics quality.
- **Less GPU memory held on Balanced and Low.** The map being left on a 2D/3D switch used to be
  kept, suspended, with its WebGL context and textures, for as long as the app ran; on an
  integrated GPU that memory is shared with everything else. Below High it is now released
  once it has been hidden for two minutes, and built again on the way back (a second or two);
  a quick switch back still finds it as it was. High keeps both for instant switches.
- **Clouds over the Pacific.** GOES-West and Himawari-9 meet at 180°, and each was drawn a
  little past it to cross-fade with the other: a box across the antimeridian, which neither
  renderer draws. The globe fetched two tiles of each and showed next to nothing between
  Asia and the Americas. The two now meet edge to edge at 180°.
- **No blocks where NASA is missing a tile.** GIBS leaves some tiles of a frame missing for a
  long while (a fifth of GOES-East's over South America, ten minutes after the frame was
  listed); the globe filled them from coarser tiles, as blocks. A missing tile is now taken
  from the frame before, on the globe and the 2D map.
- **Sharper infrared clouds on the globe.** The globe draws imagery at about three screen pixels
  a texel on Balanced quality, which a clouds-only layer shows as steps along every cloud edge
  (GOES-East over Colombia came from zoom 4 tiles, magnified three and a half times). From
  zoom 4 in, the infrared layers are now asked for one level more detail, up to the finest
  their source has.
- **Storm clouds are whole, not riddled with holes.** NASA GIBS draws the coldest cloud tops in
  colour, and many of those colours are dark; the clouds-only fade judged pixels by brightness
  alone, so the middle of every storm system was cut out and what was left looked like torn,
  blocky scraps. Colour now counts as cloud too: on a GOES-East tile recorded that morning the
  drawn cloud went from 29 % of the tile to 37 %, the missing part being the storms' cores.
- **Infrared clouds no longer end in a straight line at 60° N and S.** The five satellite slices
  stop there (polar ice beyond reads as storm tops) and were cut straight across, a seam round
  the whole globe. They now thin out over the last ten degrees, 50° to 60°, on the globe and
  the 2D map alike.
- **Labels no longer overlap across layers on the globe.** A hurricane's name and the time on
  its first forecast point were drawn on top of each other: each layer's labels were thinned out
  on their own, and each box was measured at the marker rather than below the icon where the
  label is drawn. All labels now compete in one pass, boxed where they appear, and the
  higher-priority one wins.
- **Quieter camera log.** Illinois' camera list includes about 900 Lake County PASSAGE views
  whose images come from Lake County's own site, which publishes no terms for reuse. They stay
  out (licences fail closed), but are now logged once as left out rather than as a warning
  about rejected rows every five minutes. Any camera catalogue's rejected rows are logged when
  they change, not on every poll.
- **No warnings for a receiver you do not have.** Without a readsb receiver on this machine,
  the log warned "poll failed" hundreds of times a day. A missing local device is now said once,
  as information, and again when it appears or goes away. CelesTrak's few re-entering objects
  that cannot be placed are likewise noted when their number changes, not every poll.
- **The Meteosat cloud layers actually draw.** EUMETView's tile cache refuses every tile in
  the Web Mercator set first chosen, and the time it now advertises has to be sent back with
  milliseconds. The two layers now use its 512-pixel Web Mercator tiles with the frame time in
  the spelling it accepts. WMTS layers in general can now use 512-pixel tile sets and matrix
  names with spaces.
- **A globe layer whose tiles fail now says so.** Cesium reported failed imagery tiles
  nowhere the log could see, so a layer that drew nothing looked like clear sky. The first
  failure of each layer is now reported with its HTTP status (or error) and zoom level.
- **All of Illinois' cameras.** IDOT's camera list has grown past the 3,000 rows first read
  (1,749 two days earlier). It is now read in up to six pages, and the camera sources may ask
  one host for up to eight requests a minute, so the last pages are not refused.
- **A new satellite or radar frame no longer leaves holes.** The previous frame was taken away
  four seconds after the new one arrived, whether or not the new tiles had loaded; on a slow
  connection, or from EUMETView's tile cache which draws tiles on demand, that left gaps. The old
  frame now stays until the map (globe or 2D) has every tile in view, for up to 30 seconds.
- **Flight routes show again.** Where a selected flight is coming from and going to read
  "Unavailable" for every aircraft: adsb.lol's route service began answering with nothing on
  2026-09-29 and now points to static route files. Routes come from those files, and the
  aircraft's position is no longer sent to anyone to look one up. A callsign the database
  does not know now says so instead of "Unavailable".
- **No green wash over a city.** Zoomed in to an airport or a town, the worldwide
  precipitation layer (IMERG, about 10 km per pixel) covered the map in large coloured squares.
  It now steps aside from street-level zooms (zoom 9 in) on the globe and in 2D, and comes back
  when you zoom out; local radar, where there is some, still shows. Any WMTS layer can set this
  with `hideAboveZoom`.
- **The performance log says what the globe costs.** Each `renderer perf` line now carries
  `drawn`, the frames the globe actually drew in the window, beside `fpsAvg` (the render loop's
  rate, which stays near 60 whether or not anything is drawn). A still, paused globe draws once
  per data update, not 60 times a second, and this is now the number to read.
- **No holes when NASA publishes a new satellite frame.** NASA GIBS lists a new infrared
  frame a minute or two before all of its tiles exist; switched to at once, the globe showed
  gaps (most visibly zoomed out) and blocky low-resolution patches where deeper tiles were
  missing. Checking a few tiles was not enough — GIBS fills a frame in over several minutes —
  so infrared now draws the frame before the newest one listed (ten minutes behind), and
  still checks its tiles first, even when GIBS names the newest frame as its default (it
  did on 2026-09-29, with every tile of it missing for half an hour: GOES-East drew nothing
  over the Americas). Until the tiles are there the previous frame stays, and Source Health
  says which one is shown.
- **No white band across the GOES infrared slices.** A frame GIBS is still rendering comes
  with solid white blocks where the picture is not ready yet, and the cloud layer drew them as
  a band of thick cloud (seen over the equatorial Atlantic on 2026-09-29). GIBS's infrared
  palette never reaches pure white otherwise, so for the three GIBS slices pure white is now
  drawn as a gap. EUMETSAT's slices, whose grey scale does reach white, are unchanged.
- **Watch-zone event types follow the sources you turn on and off.** The list was read once at
  start, so with every earthquake source turned off in Settings a zone still offered
  earthquakes (and never raised one). It is now asked for again whenever a source is turned
  off or on.
- **Active hurricanes no longer blink off the map before each advisory.** NHC's storm list
  carries an advisory's nominal time (21:00, 00:00 …) up to half an hour before that time
  comes; anything more than ten minutes ahead was refused as "in the future", so every
  active storm left the map for a while before each advisory (seen at 20:34, 20:47, 23:39,
  23:47 and 02:46 UTC). Up to an hour ahead is now taken, as observed when it was read.
- **Queensland cameras stay through the shared key's daily outage.** QLDTraffic's shared
  public key was refused (HTTP 429) every time from about 12:00 to 00:00 UTC on 2026-09-28
  and 29, and accepted every time from 00:00 to 12:00 — a daily quota everyone who uses it
  shares. The last good catalogue was kept for six hours, so its 137 cameras left the map
  halfway through; it is now kept for a day. A personal QLDTraffic key (Settings → Providers → Public cameras → Credentials)
  avoids the gap altogether.
- **The layer panel widens with the text scale.** At 130 % the group names were cut short
  ("Transporta…", "Environm…"); the panel now grows with the text.
- **Storm reports keep their times.** The tornado, hail and wind reports layer read its report
  time as epoch milliseconds, but the ArcGIS connector hands date fields over as ISO 8601 once
  it has read the layer; the laptop's log warned that every live report would lose its time.
  The definition now reads either form.
- **More Illinois cameras.** About thirty Chicago-area cameras whose device ids name the site
  in parentheses were refused; their ids are now made safe instead.
- **Weather imagery follows the Weather switch.** Satellite clouds, precipitation, radar and
  lightning are now switches inside the layer panel's Weather group, under "Map imagery".
  Turning Weather off takes them all off the map (and out of the legend and the credits); each
  can also be turned off on its own. In a lens other than the Overview they show only if the
  lens is about weather.
- **The source credits fold away.** The credits line at the foot of the map has a button to
  fold it to a single "Sources" chip (the basemap's "Powered by Esri" stays, as Esri's terms
  ask), and it stays folded.
- **Satellite clouds without seams.** The five satellites' cloud pictures now meet without a
  visible line: each slice is drawn 2.5° past its edge and cross-fades with its neighbour over
  5°, and all five are drawn in one grey scale — NASA GIBS colours cold cloud tops green,
  yellow and red and EUMETSAT does not, so the slices changed colour at each seam (and GIBS's
  colours read as rain beside the precipitation layer). A new NASA frame is also checked at a
  third, deeper zoom before it is used, and if it is not whole on start-up the frame before it
  is drawn rather than the capabilities' default, which can be days old.
- **True colour no longer blacks out the globe.** NASA's daily true-colour mosaic is listed
  for today from its first satellite pass, and most of it is black until the day is over;
  switched on in the morning (UTC) it covered the globe in black and hid the weather. A day is
  now shown once it has ended (yesterday's until then), and weather imagery is always drawn
  above other imagery.
- **One bar to choose what the map shows.** A bar at the foot of the map picks, in one place:
  **Map** — one of the basemaps usable in this mode (Satellite HD, Natural Earth, Dark,
  Streets, …), a source's own map, or a full-cover imagery layer from any source or connector
  definition (NASA's daily true colour from NOAA-20 or Suomi NPP) — one at a time, since two
  of these hid each other; **Weather** — clouds, rain, radar and lightning, which lie over any
  map (rain and radar are one choice: the same colours for the same thing); and **Look** — the
  visual style. Imagery sources switched on in Sources no longer pile onto the globe on their
  own; they appear on the bar to be chosen. nowCOAST's GOES infrared, which covers the same sky
  as the satellite slices with a different picture, is drawn only when no slice is.
- **Globe tiles meet again.** On the globe, every tile of a layer drawn clouds-only (the
  infrared slices, true colour) was drawn upside down within its own square: Cesium decodes
  imagery already flipped for upload, and the faded copy handed back was flipped once more. So
  neighbouring tiles did not meet, which showed as hard lines across the clouds at tile edges
  (41° N, for one). The faded tile now goes back in the form Cesium gave it, and meets its
  neighbours as in 2D.
- **No blank window with "No basemap".** With "None" chosen as the map and an imagery layer
  over it, the app started to an empty window ("drew nothing"): the globe put the first overlay
  above a basemap layer that was not there, and the error took the whole window with it.
  Overlays now go in wherever the list starts, and a failure among them is reported as one
  overlay not drawn instead of stopping the app.

## [0.1.10] — 2026-09-28

What God's Eye View and OSIRIS did better, brought over, and the live world filled in: a globe that
rests when nothing moves, visual styles, storms and weather worldwide, flights with their
routes, satellites, ships and cameras with what is known about each.

### Added

- **Storms you can see.** Every active tropical cyclone NHC is advising on is drawn with the
  cyclone symbol in its Saffir–Simpson colour — pale blue for a depression through cyan,
  yellow and orange to red for Category 5 — larger the stronger it is, and labelled with its
  name, category and wind ("Nolo · Cat 4 · 125 kt") even with the whole world in view. With
  GDACS on, cyclones in the other basins are drawn the same way, their category marked "eq."
  (GDACS's winds are the basin centre's). The context panel adds the category beside the
  pressure and motion it already showed.
- **Where a storm is going and where it has been.** Three new NHC layers, on by default:
  the forecast positions along the track, each labelled with NHC's time and the wind forecast
  for it ("Tue 8 AM HST · Cat 3 · 110 kt") and with gusts and expected type in the panel; the
  past track, coloured by how strong the storm was on each stretch; and the storm's current
  wind field, its 34, 50 and 64 kt areas as three faint nested rings with their reach per
  quadrant. U.S. Government data, public domain.
- **Lightning.** NOAA's 15-minute lightning strike density over the Americas and the Pacific
  (nowCOAST), on by default as a light overlay above the radar, with its scale in the weather
  legend. The legend also keys the cyclone categories and wind rings when storms are shown.
- **Tornadoes stand out.** A tornado warning and a tornado storm report are drawn with a
  tornado symbol instead of a dot, a tornado warning is drawn above everything else on the
  map, and in the feed a tornado warning now comes before every other item.
- **Storms quick view** (command palette): switches the Overview to its Weather and Disasters
  layers only and flies to the most severe thing in them — the strongest Category 3 or
  stronger cyclone, else the most urgent tornado warning, else the most severe alert.

- **Ships in the Baltic with no key.** Fintraffic's Digitraffic Marine AIS service — what
  Finland's coastal AIS stations hear, published as open data (CC BY 4.0) — is a new source,
  on by default. Ships from the Gulf of Finland to the northern Baltic Proper appear with
  their name, call sign, IMO number, type, flag, destination, ETA, draught and size, the same
  details AISStream and a local receiver give, and a ship heard by more than one of them is
  one ship. Positions are refreshed once a minute and static details every quarter of an
  hour; the credit "Source: Fintraffic / digitraffic.fi, license CC 4.0 BY" is shown with them.
  Other open ship and aircraft feeds that were checked and not added, and why, are listed in
  docs/legal/DATA-SOURCE-LICENSES.md.
- **3D aircraft and ships close in.** On the globe, once the camera is below about 50 km, the
  nearest aircraft and ships (up to 24, within about 30 km) are drawn as 3D models — an
  airliner, a wide-body, a turboprop, a light aircraft, a helicopter, a business jet, a drone,
  a fast jet or a cargo ship, by the class the icon already shows — turned to their heading,
  pitched with their climb or descent, at their altitude, moving as their icons do. Each
  icon stays until its model has loaded. Picking a model selects the aircraft or ship as
  before. The models are God's Eye View's (CC BY 4.0), shipped with the app and credited on
  the map while one is drawn. On by default at High and Balanced graphics quality, off at
  Low; Settings → Rendering → "3D models when close" turns them on or off either way.
- **Business jets** have a class and an icon of their own (Citation, Learjet, Gulfstream,
  Challenger, Falcon, Phenom and the like), instead of being drawn as airliners.
- **Compare imagery** (command palette): a divider across the map with one imagery source on
  each side — two satellites, one day against another, or a source against the map. Drag
  the handle or use the arrow keys (Shift for bigger steps, Home and End). On the globe it
  is a true side-by-side split; the 2D map cannot split a layer, so there the divider fades
  between the two instead.
- **NASA GIBS true colour, daily** (VIIRS on Suomi NPP and on NOAA-20): the whole Earth in
  daylight as each satellite photographed it, today's filling in as passes arrive. Off by
  default; turn one or both on in Sources, and set a layer's Frame time to an earlier date to
  compare days. U.S. public domain, credited to NASA GIBS.
- **Visual styles**: night vision, thermal, CRT monitor and noir, chosen in Settings → Rendering →
  Visual style or cycled with V (Shift+V goes back). The globe draws each as one full-screen
  pass; the 2D map uses a colour filter and an overlay. None of them animates, so a still
  map with a style on costs nothing more than one without.
- **HUD** (H, or Settings → Rendering → HUD): the point in the middle of the view in decimal
  degrees and degrees-minutes-seconds, altitude on the globe or zoom on the map, heading and
  pitch, the UTC time, the style in use and a small reticle. It takes no clicks and follows
  the text size setting; the night-vision, thermal and CRT styles tint it to match.
- **Day and night** (N, or Settings → Rendering → Day and night): the night side of the Earth is
  shaded from where the Sun is now, updated every minute. The globe is lit by the real Sun;
  the 2D map shades the night side with soft twilight bands under the borders and markers.
  Off, both look exactly as before.
- **Orbit** (O): the view turns slowly round its middle until you touch the map. Not
  offered while reduced motion is on.
- **Follow** (F): the selected aircraft, ship or satellite stays in the middle of the view
  as it moves. On the globe you can still turn round it and zoom; dragging the 2D map lets
  go. It ends when the selection changes or the object disappears.
- **Clean view** (C): hides the bars, rails and timeline, leaving the map, the HUD and the
  credits. Esc brings them back.
- All of these are in the command palette (Ctrl+K) with their keys shown.
- **Military aircraft worldwide.** Zoomed out, the map now shows every aircraft adsb.lol
  lists as military, anywhere in the world, refreshed once a minute within the same request
  budget as before. Military aircraft are drawn in amber at every zoom, and the Aircraft
  section says "Military: Yes". Before, a tanker or transport outside the 250 nm circle
  appeared only if it happened to be one of the common airliner types.
- **A selected aircraft's track starts where its flight did.** Selecting an aircraft fills
  its track — on the map and in History — with the recent positions adsb.lol recorded for
  it, not just the ones WORLDVIEW saw since it came into view. History says how many points
  came from adsb.lol, with the ODbL attribution. Only the selected aircraft is looked up,
  at most once a minute.
- **Where a flight is going.** Selecting an airliner now shows its airline and flight number
  (British Airways, BA 123), where it is flying from and to — airport, city and country,
  with any stop in between — how far it has flown and has to go, and an estimated arrival
  time from its ground speed. The rest of the route is drawn on the map as a dashed line from
  the aircraft to its destination, with the airports marked. The route is the planned one
  from adsb.lol's route database (ODbL, from Virtual Radar Server's CC0 standing data), asked
  for only for the selected aircraft, and the panel says it can be wrong for charter or
  diverted flights. Private aircraft flying their registration are never looked up.
- The Aircraft section also names the aircraft type in full (Boeing 777-300ER, not just
  B77W), spells out emergency squawks (7700 — emergency) and shows altitude, vertical rate
  and ground speed. Airline and type names come from a table bundled with the app, so they
  work offline.
- **Aircraft silhouettes by class**: wide-body, jet, turboprop, light aircraft, helicopter,
  fast jet, glider, balloon and drone each have their own icon, chosen from the aircraft
  type or its transponder's category, still turned to its track. The Aircraft section
  names the class.
- **Satellites by category**: space stations, Starlink, communications, navigation,
  weather, Earth observation, science, military and debris each have their own colour, and
  the Orbit section names the category. It comes from CelesTrak's military and navigation
  lists (two small extra downloads every two hours), the group, or the satellite's name.
- **The selected satellite's orbit**: one orbital period ahead is drawn as a dashed line
  on the globe and the flat map, and History says how far ahead it reaches.
- **What a selected satellite is.** The Orbit section now reads the satellite's record in
  CelesTrak's catalogue (SATCAT): who owns it, when and where it was launched, whether it is
  a working payload, a spent rocket stage or debris, whether it still works, and when it
  came down if it has. It names the orbit — low, medium, geosynchronous (and whether
  geostationary) or highly elliptical — and says in a sentence what satellites of its
  category are for. The record is fetched only for the satellite you select and kept a day,
  so browsing costs CelesTrak one small request per satellite.
- **When a satellite will pass over.** The Orbit section lists the selected satellite's
  next three passes above 10° over the middle of the view: when it rises, how high it gets
  and when, when it sets, and the compass directions. "Passes over the middle of the view
  now" recomputes them after you move the map; the list renews itself when a pass is over.
  They are worked out on this computer from the satellite's element set, so they are as
  good as that set is fresh, and the section says which one was used.
- **What a ship says about itself.** The Vessel section now shows the ship type, navigation
  status and ETA that were being received but not displayed, and the flag its MMSI implies.
  Destination, ETA, draught, size, type, call sign and IMO are marked "as broadcast": the
  crew types them in, and nothing checks them. Class B ships' static reports are read too,
  and a local AIS receiver now passes on the ETA.
- **Earthquakes say more.** The magnitude type is spelled out (moment, local, body-wave…),
  the PAGER alert colour says what impact it stands for, felt reports come with the
  strongest intensity people reported, and the ShakeMap intensity is shown. The tsunami
  flag is explained as what USGS says it is — a large event at sea — not a warning.
- **Live hazard and weather layers, shipped as reviewed source definitions** (Sources lists
  each; docs/connectors/hazards.md):
  - US weather radar (NOAA nowCOAST, MRMS reflectivity) over the map, on by default, moving
    to each new frame every five minutes. GOES infrared satellite imagery for North America
    is there too, off until you switch it on (it covers the map beneath it; it has an
    opacity setting).
  - The forecast cone and forecast track of every active Atlantic and Pacific storm (NOAA
    National Hurricane Center), beside the storm itself. With no storm active there is
    nothing to show.
  - Current US wildfire perimeters in the view (NIFC WFIGS): incident name, burned acres,
    containment and when the fire was discovered. Prescribed burns are left out.
  - GDACS global disaster alerts — earthquakes, tropical cyclones, floods, volcanoes,
    droughts and forest fires — with their green / orange / red alert level as severity
    and a link to the GDACS report. Off by default: GDACS publishes no licence for reuse,
    so they stay off, with export and sharing closed, until that is confirmed.
- An alert now shows a hazard's alert level, burned area, containment, start and advisory
  where its source gives them, and a **Source page** button when it links a report.
- A WMS source definition can ask for `time: "latest"`: each poll pins the newest frame the
  service lists, so a radar or satellite overlay stays current on both maps instead of
  mixing tiles from before and after an update.
- **Weather worldwide** (docs/connectors/hazards.md), all on by default:
  - **Satellite infrared** from GOES-East, GOES-West and Himawari-9 through NASA GIBS: cloud
    tops day and night every 10 minutes (each frame 20–50 minutes old), so hurricanes,
    typhoons and storm systems over the Americas, the Pacific, East Asia and Australia are
    visible as they form. Each satellite draws its own slice of the globe, at 55 % opacity so
    the map reads through. Europe, Africa and the Indian Ocean have no layer yet (see known
    limitations).
  - **Precipitation everywhere** (NASA GPM IMERG, half-hourly, about four hours behind), with
    radar still on top over the US.
  - **Storm reports**: tornado, hail and wind reports from every NWS office over the last 24
    hours as points — tornado red, hail green, wind blue — with size or speed, place and the
    spotter's remarks.
  - **Today's severe weather outlook** (SPC day 1): the thunderstorm, marginal, slight,
    enhanced, moderate and high risk areas in SPC's own colours, faint enough to read through.
- **Warnings you cannot miss.** With NWS alerts on, a tornado warning is a bold red outline,
  a "particularly dangerous situation" brighter and bolder, a tornado emergency magenta and
  boldest; severe thunderstorm, flash flood, extreme wind, hurricane and storm surge warnings
  and the tornado and severe thunderstorm watches each have their own colour. Warning
  outlines are now drawn in their alert's colour (they were always yellow). The alert panel
  shows whether a tornado is radar indicated or observed, the damage threat, and the gusts
  and hail expected.
- **A weather legend** at the bottom left, only for what is on the map: the radar and
  precipitation scales, the outlook categories, the warning kinds and the report types.
- GDACS tropical cyclone alerts (still off by default) show the storm's maximum wind with its
  Saffir–Simpson equivalent; an SPC area its risk level; a storm report its size or speed.
- A WMTS source definition can ask for `time: "latest"` as a WMS one can, and any overlay
  definition can set the opacity it starts at.
- **More public cameras.** Illinois (IDOT's Gateway snapshots, about 1,750 views, CC BY-SA
  2.0) is on by default in Public cameras. Spain (DGT's road cameras, CC BY per Spain's
  traffic data access point) is there too but off until you turn it on, because the
  licence page for the camera list itself could not be read when it was added.
- The cameras whose licence is not confirmed (off by default) gained Washington State
  (WSDOT, about 1,700 cameras, no key), Lithuania (eismoinfo.lt, about 450) and the 511
  sites of New York State, Utah, Arizona, Georgia and Idaho. Each 511 site needs your own
  free developer key in Sources → Credentials and fetches nothing until it has one.
- **Layer panel.** Each category on the left (Aviation, Maritime, Space, …) opens to a
  switch per kind of object in it — Aircraft and Airports, Ships and Ports, and so on — and
  every row counts what is in view and what is on hand. Two options sit under their layer
  and are off until you turn them on: Aircraft → **Military only**, and Public cameras →
  **Live previews**. A category whose source needs a key you have not given lists it as
  "needs key", and clicking it opens that source's settings. The rail scrolls up and down,
  never sideways.
- **Live camera previews** (Infrastructure → Public cameras → Live previews). Zoomed in to
  street level, up to six small pictures appear above the nearest public cameras: at most
  two playing live video, the rest stills refreshed as often as each camera publishes. They
  follow the map as it moves, name the camera and its source when you point at them, and
  open the camera when clicked. Every picture comes through WORLDVIEW's camera gateway, as
  in the camera panel.
- **Online place search.** Addresses and places the built-in gazetteer does not know can be
  looked up online: the search list offers "Search places online for …", and Enter (or a
  click) asks OpenStreetMap's Nominatim, or Photon if Nominatim finds nothing. Nothing is
  sent while you type; at most one request a second goes to each service; answers are kept
  for a day; results carry "© OpenStreetMap contributors (ODbL)". Offline, the list says
  that only the gazetteer is searched. Settings → Search turns it off or puts Photon first.
- **Home view.** Settings → Home view → "Use the current view" remembers where you are
  looking; Home or Shift+H flies back there. The welcome screen (and Settings) can have
  WORLDVIEW fly there at every start — off unless you turn it on. It is only ever a place
  you chose: WORLDVIEW does not look up where you are.
- A short splash with the wordmark while the map draws its first picture; it fades as soon
  as the map is on screen.

### Fixed

- A daily NASA GIBS layer set to follow its newest frame showed the day GIBS's capabilities
  named, which was six weeks old; it now reads the layer's time domain and shows today's.

### Changed

- **A storm or an alert is drawn once.** Its event used to be drawn again over it, in pink
  with its title — along a forecast track, one more "Hurricane Nolo" per point. The event is
  now drawn only when its storm or alert is not (another lens, a filter), or when it is
  selected from the feed.
- **Every aircraft over a region, not just around its centre.** Zoomed out to a country or a
  continent, adsb.lol is now asked for the whole view in 250 nm circles, one at a time: the
  circle you are looking at first, then the busiest airspace (a small built-in list of busy
  terminal areas orders the first pass; after that each circle's own count does), then the
  rest. Each circle's aircraft stay until it is asked again or ten minutes pass. Over the
  contiguous United States (48 circles) or western and central Europe (30), roughly half of
  the aircraft are on the map within two minutes, most within three to five, and the whole
  view within about ten; Sources says how many circles have answered and how long a pass
  takes. Views wider than about 80 circles keep the worldwide rotation of common types and
  the military list.
- **Fewer "HTTP 429" answers from adsb.lol.** adsb.lol publishes no rate limit ("dynamic,
  based on load"), and one request every ten seconds drew frequent 429s. WorldView now finds
  the rate itself: it starts at four requests a minute, adds a little with every answer up to
  six, halves after a 429 and waits out adsb.lol's Retry-After, and approaches the rate that
  drew the last 429 slowly. A poll with nothing to ask answers from what is already held.
- **A selected aircraft's route and track go first.** Looking up a flight's route or earlier
  track no longer waits behind the position requests: it is sent at once, the position polls
  pause while it runs (including its one retry after a short pause), and they make up the
  request afterwards.
- A 429 from adsb.lol now shows in Sources as "rate limited" with the pause it asked for,
  instead of being hidden behind the last answer; the aircraft already on the map stay.
- **NWS weather alerts are on by default.** Warnings — tornado warnings above all — are the
  most important thing the weather view shows. Without a contact of your own, the
  User-Agent api.weather.gov asks for names WorldView and its project page.
- When a new radar or satellite frame arrives, the 2D map now keeps every other overlay as it
  is and loads the new frame over the old one, as the globe does, instead of redrawing all
  of them; the overlays no longer blink every five minutes.
- Ontario 511 cameras are read by the same code as the new US 511 sites (one vendor's
  platform); what Ontario shows is unchanged.
- Flying to a selected object on the globe now arrives at an angle (35° below the horizon),
  with the object in the middle of the view and the ground round it visible, instead of
  looking straight down on a dot. Areas are still framed from above, and the 2D map stays
  flat.
- H toggles the HUD as before; Shift+H now flies to the home view.
- A selected object's track is drawn in pieces where it crosses the 180° meridian, so an
  orbit or a trans-Pacific flight is no longer drawn back across the whole flat map.
- Connector definitions can use a new mapping transform, `unambiguousTimestamp`: a Unix time
  or a date-time that states its zone becomes the observation's time, and a local time with
  no zone is left out rather than guessed. It is the rule the MQTT presets already used, now
  available to any definition (docs/connectors/MAPPING.md).
- Behind the scenes, code the connectors each had their own copy of (size limits, reconnect
  timing, credential lookups, the "rejected by the mapping" message) is now shared, so they
  all behave and report alike; nothing an operator sees changes. The connector guides now
  open with a table of every connector and every definition that ships with the app.

## [0.1.9] — 2026-09-24

The map layering fix.

### Fixed

- Sentinel-2 scene footprints are drawn only for the scene you select (and with a trace of
  fill). Drawn for every scene, hundreds of overlapping 110 km squares covered the map in
  purple.
- **Maps no longer stack.** A source that is a whole map — the USGS topographic map,
  TopPlusOpen — is now a basemap you choose (Settings → Basemap, listed as "(source)"),
  drawn alone, instead of an overlay laid over the chosen basemap and over each other.
  Overlay sources (radar, say) still lie over whichever map is chosen. A definition says
  which it is with `endpoint.query.role`: `basemap` or `overlay` (the default); the USGS
  and TopPlusOpen examples are `basemap`.
- A Sentinel-2 scene now says what it is: "Satellite image", a sentence on what was
  photographed, by which satellite, when and how cloudy, and a preview of the image. It
  listed collection ids and asset keys.
- **Esri World Imagery is the default basemap**, in 2D and 3D. When it cannot be drawn
  (offline with nothing cached) the map falls back to Natural Earth II on the globe and to
  an installed pack in 2D, as before.
- A test that could wait forever no longer freezes the release check: every test has a
  two-minute limit.

## [0.1.8] — 2026-09-24

A verification pass over the installed 0.1.7: fixes for what it found.

### Fixed

- Panning the map made paged bounds sources (ECCC hydrometric stations, Earth Search) fail
  with "client rate limit": each move asked for a new poll every few seconds and ran into
  the source's own request budget. A moved view now waits until the budget has room for
  the pages the last poll needed.
- Sources that need something from you first (WeatherLink and PurpleAir without an
  address, a file source without a folder) read **Needs setup** instead of Error, are not
  retried or logged as failing, and start as soon as you set it.
- Ontario 511 now requires a free developer key; the Ontario camera pack waits for one
  (Credentials → Ontario 511 developer key) instead of failing with HTTP 400.
- Offline packs no longer lists the internal `.index` folder as an invalid pack.
- The OpenStreetMap basemap drew OSM's "Access blocked" tile everywhere: requests went out
  with Chromium's browser User-Agent and no Referer, which the OSMF tile policy refuses.
  Tile requests to tile.openstreetmap.org now name the application
  (`WorldView/<version> (+https://github.com/the-x1x1/oneview)`).
- TopPlusOpen (BKG) and any other Web Mercator WMTS whose zoom levels are named `00`…`18`
  now draw on the 2D map; it said "is not Web Mercator; not drawn in 2D".
- A WMS overlay with an extent (USGS topographic map) stays inside it on the 2D map, as it
  did on the globe; outside the US it painted the whole world white.
- A local AIS receiver that is not running reads **Offline**, like readsb, not Error.
- A source waiting for a key (NASA FIRMS, AISStream) is no longer polled on every map move
  and every network change, or logged as failing each time.
- Settings → Updates: with only pre-releases published, "Check now" said the releases feed
  could not be parsed (HTTP 406). It now says no stable release is published yet and to
  include pre-release builds.
- Diagnostics showed every installed build as channel **dev**; packaged builds report
  `stable` or `prerelease`.
- Sentinel-2 scene footprints are drawn as outlines with a trace of fill. At the default
  area fill, dozens of overlapping scenes stacked into a violet veil over the map.
- Choosing a collection item whose object has left the live world (an earthquake past its
  feed's window) showed "Loading object" forever; it now says it is not in the world now,
  and the camera goes to the saved position.

## [0.1.7] — 2026-09-24

All twelve 0.2.0 phases are in. New sources on your own network — MQTT brokers (rtl_433,
OwnTracks, Meshtastic), Home Assistant, Traccar, and an HTTP listener for anything that
can POST — a Readings section for sensor values over time, the Sources panel's connector
badge, Definitions section and Add source, and a tool to build your own offline basemap.

### Added

- **Build your own offline basemap** (guide in `docs/OFFLINE-BASEMAPS.md`):
  `pnpm basemap:build --region hawaii --out <dir> --osm <file.osm.pbf>`.
  - **What it does:** takes an OpenStreetMap extract you downloaded yourself and runs
    Planetiler with the Protomaps basemap profile on it, cut to the region. The result is
    a PMTiles file in the schema the 2D styles draw, plus a world pack holding it for
    Settings → Offline packs → Install offline pack. The map does not draw a pack's
    basemap yet; the phase brief's amendment requests say what is missing.
  - **What it finds:** Java 21+ and the Protomaps basemap jar, already on the machine
    (`--java`/`JAVA_HOME`/`PATH`, `--jar`/`ONEVIEW_PLANETILER_JAR`/`PATH`). It recognises
    the jar by its contents without running it, and refuses a stock Planetiler jar, whose
    OpenMapTiles layers the styles would not draw.
  - **It downloads nothing:** not Java, not Planetiler, not the extract, not the profile's
    other inputs, and never anything from OpenStreetMap's tile servers. Every input must
    already be on disk, and an extract whose header bounding box misses the region is
    refused. Planetiler runs:
    - with every download, refresh and Wikidata switch off;
    - without `PLANETILER_*` variables or Java's option variables in its environment;
    - in a directory of its own for each run, removed when the run ends, even after
      Ctrl-C (the child is waited for).
  - **Checks:** `--dry-run` checks everything, runs only `java -version`, and prints the
    Java command. The output is checked before it is packed: vector tiles, the Protomaps
    layers, and tiles present.
  - **Report:** the file next to the pack records the extract's SHA-256 and the page it came
    from (`--osm-url`, never fetched), the Java version, the jar's SHA-256, the full
    command, how long it took and what came out.
  - **Licence:** the pack is filed under the registry record `osm-protomaps-planetiler`,
    credited "© OpenStreetMap contributors, ODbL" with the Protomaps licence (BSD-3-Clause,
    design CC0) and ESA WorldCover (CC BY 4.0) for the landcover. Until that record is in
    `config/licenses/providers.json`, packing is refused and `--pmtiles-only` builds the
    file alone.
- **Martin tile sources, read side** (`packages/offline/src/basemaps/martin.ts`). A Martin
  server's source is read through its TileJSON for the tile template, zoom range, bounds
  and attribution, and `/catalog` lists its sources.
  - Only loopback or the one host you trust may be named over http; anything else must be
    https under a public name.
  - Tile templates must keep the server's scheme and origin, redirects are not followed,
    and the document is capped at 1 MiB with a 10 s timeout.
  - A source without the Protomaps layers is refused, and the refusal names the layers it
    has; so is one that credits nobody.
  - The app cannot select a Martin basemap yet: the renderer descriptor, catalog entry, CSP
    origin and package export it needs are amendment requests.
- **MQTT brokers as sources** (phase `mqtt`): the `mqtt` connector subscribes to topics (`+`/`#` filters, QoS 0 or 1) on a broker on this computer (127.0.0.1) or on the one host the operator names in the source's Broker address setting, through the runtime's own MQTT 3.1.1 client. Nothing is published, nothing is discovered. The username is in the definition and the password is a stored credential that only the runtime sees. Each JSON message is mapped as a WebSocket message is (`itemsPath`, message filter, batching by id). The topic reaches the mapping as `_topic` and its levels as `_topic[n]`. A payload that is not JSON is a record `{ raw, topic }`. A retained message is mapped once, not again on every reconnect. A dropped connection is reopened with a back-off from 2 s to a minute.
- **Positions for sensors that send none**: a device is placed from the payload, else from a per-device table in the definition (`mqtt.positions`), else — for a stationary source only — from the operator's `position.fixed` setting. Such observations carry the `configured-position` flag. A device with no position is named in Source Health instead of disappearing.
- **Presets** for `rtl_433` (events topic, device `model:channel:id`, weather station/sensor/other class with tyre-pressure sensors always `other`, one unit per reading, readings merged per device, only unambiguous times), **OwnTracks** (location messages, device from the topic; for the operator's own devices, as the operator decided against the product boundary on phones) and **Meshtastic** JSON gateways (position, node info and telemetry merged per node, 1e-7 degrees; text messages are never read).
- `docs/connectors/mqtt.md`, five example definitions with sidecars (rtl_433 weather stations and sensors, OwnTracks, Meshtastic, a generic GPS tracker), invented fixtures, and `mqtt.test.ts` (the suite's MQTT mode on every example, topic matching, the definition block, connect options, reconnect and back-off, a changed broker address, retained handling, batching, raw payloads, the three position sources, the presets).
- **The definition carries its `mqtt` block** (ADR-013 amendment M1) and `pnpm connector:test` runs MQTT definitions through `testing.FixtureMqtt` (M2), so the five MQTT examples are checked like every other in `connectors/examples/mqtt/`.
- **Home Assistant as a source** (phase `home-assistant`): the `home-assistant` connector shows the operator's own Home Assistant — its zones, its weather entities and the environmental and energy sensors a definition selects — through Home Assistant's documented APIs with a long-lived access token stored under Sources → Credentials and named in the definition only by reference. It reads `GET /api/states`, and over the WebSocket API sends only `auth`, `subscribe_events` for `state_changed`, and `ping`. No service is ever called.
- The instance is the source's own settings (host, port, TLS), under the local-endpoint policy: this computer, or exactly the one host the operator names. A definition never holds an address. Entity patterns and a positions table (a fixed point, or a zone) narrow and place what a definition selects; weather and sensor definitions can fall back to Home Assistant's home location.
- Readings reach the payload in SI units through the transform registry (°F to °C, K to °C for a temperature, mph/km/h/kn to m/s, inHg/Pa/kPa/mmHg/psi to hPa, in to mm, mi/km/ft to m), and only when Home Assistant states the unit.
- `person` and `device_tracker` entities are never read: dropped on arrival, whatever a definition or a setting selects (PRODUCT-BOUNDARIES: no private-device tracking). A zone keeps its place and radius but not who is in it: its person count, its `persons` list and its update times are dropped, and an arrival or departure emits nothing.
- `docs/connectors/home-assistant.md`, three example definitions (zones, weather, sensors) with sidecars, invented fixtures in the APIs' published shapes, and `home-assistant.test.ts` (the shared suite on every example; the socket handshake, events, reconnect and resubscribe, ping and silence, `auth_invalid`; entity selection and positions; unit conversion; and a check that no frame other than the three and no request other than `GET /api/states` is ever sent).
- An instance on plain HTTP is read from `/api/states` once a minute (the host opens only `wss://` sockets; `ws://` to a local host is still a request), and Source Health says why.
- **Traccar as a source** (`traccar` connector, phase `traccar`). A Traccar GPS tracking server's devices appear as objects at their latest positions, with speed (knots converted to m/s), course, altitude, battery, ignition, motion, protocol and — over the socket — the event Traccar raised (geofence entry and exit, alarms, …) on the device's latest observation. The connector reads `/api/devices` (every five minutes) and `/api/positions` by REST with the token as a bearer credential reference, and — on a public https server with a `websocket` — follows `/api/socket` live, the token put in the dialed URL by the host (`?token=`); the poll keeps running underneath, so a server whose socket refuses the token still shows positions (DEGRADED, with the reason). A server on this computer, or on the one host named in the source's `host` setting, is read by REST every 30 seconds under the local-endpoint policy. Devices in Traccar's `person` category are left out, failing closed (nothing is shown until a device list has been read), and a device's `uniqueId`, phone, contact and driver id never reach an observation. Three disabled, user-configured examples (`connectors/examples/traccar/`), invented fixtures, a guide (`docs/connectors/traccar.md`) and 37 tests.
- **HTTP ingest (`http-ingest`).** Anything that can POST — a Node-RED flow, a script, a Raspberry Pi, a gateway — can
  push records into a source: while the source runs, the host listens for it on `127.0.0.1` only, at
  `/ingest/<source id>`, on the port in the source's `port` setting (default 47311), and takes a `POST` only with the
  source's bearer token. A push is the `oneview.ingest.v1` envelope (`schema`, `source`, `records`) or a bare JSON array;
  each record goes through the definition's mapping and lands as a delta. The pusher gets `202` with accepted, rejected
  and filtered counts (and up to five reasons), or `400` with why; the host's own refusals are `401` (token), `404`,
  `405`, `413` (size, 1 MiB by default), `421` (Host) and `429` (rate, 600 a minute by default). Records without a time
  get the receipt time and the `fetch-time` flag. Source Health shows where the source listens, the last push, the
  pusher's User-Agent, and what was refused. Changing the port setting moves the listener; a port
  that is busy is tried again until it is free. Guide:
  `docs/connectors/ingest.md`, with curl, PowerShell and a Node-RED flow to import.
  `pnpm connector:test` runs pushed sources through the fixture listener (ADR-013 amendment A1), so both ingest examples are checked like every other; a refused push or a new token shows in Source Health within a second (A3).
- **Readings: a sensor's values over time** (`@worldview/telemetry`, the context panel's
  Readings section; guide in `docs/connectors/telemetry.md`). Selecting a weather station
  or a sensor plots its readings — temperature, humidity, pressure and wind for a
  station; every number a sensor reports, with PM2.5, AQI and the other known keys named
  and given units — one chart per reading on a shared time axis over the last 1 h, 6 h,
  24 h or 7 d. The window ends at the timeline's cursor, so replay moves it and nothing
  after the cursor is shown; pointing at a chart reads every value at that moment, and a
  click, Enter or Space puts the replay cursor there. Limits are shaded (the AQI's 100 and
  150 category edges by default) and the value at the cursor says when it is past one;
  nothing alerts on them. A connector definition names its readings, units, formats and
  limits in a `telemetry` block, validated with the manifest, and those win over the
  defaults. Values come from history through the existing `history.query` request, at
  most one per sixtieth of the window (the last in each), with long gaps shown as breaks
  and at most 2,000 points a series; an empty window says "No readings in this window".
  Two examples, disabled: the latest observation of an NWS station (KPHX) and a
  greenhouse logger's CSV.
- Sources shows which sources are connector definitions: the connector (`rest-json`, `geojson`, …) sits under the source's name, and the open row names the definition file.
- A Definitions section in Sources: the operator's folder, Open folder, Reload without restarting (it says which sources started, restarted or stopped), a switch per file, and the reasons a file was rejected. Demo mode has no folder and shows no section.
- Add source: an https address is fetched once and drafted into a definition, with the validator's verdict and what is still to decide; Save writes it into the folder, disabled. A draft that does not validate cannot be saved.
- A definition's description can no longer make a manifest the host refuses: ` Connector: <name>.` is kept within the manifest's 500 characters (ADR-013 amendment, R5 of phase `telemetry`).

## [0.1.6] — 2026-09-24

The first release with sources as data: a source is a definition file run by a connector,
and ArcGIS layers, OGC services (WFS, OGC API Features, WMS, WMTS), STAC catalogues and
local files (GeoJSON, CSV, GPX, KML, TopoJSON, and more through your own GDAL) can be added
without code — examples for each are in `connectors/examples/`. Versioning moves from release candidates to plain patch numbers (0.1.6,
0.1.7, …) until 0.2.0.

### Added

- **Definitions from the app** (ADR-013/ADR-004 amendment, for phase `source-health-ui`).
  The runtime lists every connector-definition file — accepted ones with their connector,
  refused ones with the reason — reloads the folder while sources run (a removed file's
  source stops, a new one starts disabled, a changed one restarts, the rest are left
  alone), switches a file's source on or off, opens the folder in Explorer, drafts a
  definition from a URL in the main process (the same drafter as `pnpm connector:add`,
  which now lives in `@worldview/connector-runtime`) and saves it into the folder disabled.
  Source Health entries say which connector and file a source came from. The Sources panel
  UI for this is the `source-health-ui` phase.

- **Imagery scenes** as an object type (`imagery-scene`, ADR-002 amendment): one capture by
  a satellite or aircraft — footprint drawn, centre marked, a "Scene" section with the
  collection, platform, capture time, cloud cover, resolution and links to the source page
  and thumbnail; searchable as "imagery" or "scenes"; in the Overview and Space lenses. The
  STAC connector (phase `stac`) produces them.

- **Sources as data** ([ADR-013](docs/adr/ADR-013-connector-architecture.md)). A source
  that publishes JSON, GeoJSON or CSV over HTTPS, or JSON over a WebSocket, is now one
  definition file — where it is, how its records are shaped, how each field becomes part of
  an object — run by a connector written once: `rest-json` (GET or POST, headers, a
  credential the app attaches, page-number, offset, cursor and same-origin next-link
  paging, the viewport as `{south}`/`{west}`/`{north}`/`{east}`), `geojson`, `csv` and
  `websocket-json` (a subscribe frame with the secret, heartbeats, message filters,
  batching, reconnect). Nothing in a definition is executed: paths, a fixed set of
  transforms (units, times, rounding) and filter conditions, and a mapping that cannot
  express something is a transform added with a test, not an expression language. Every
  definition starts with the most conservative data policy — commercial use unknown, no
  redistribution, packs or export, no raw payloads — and only a reviewed one may open any
  of it; endpoints are https to public hosts only. Your own definitions go in
  `%APPDATA%\WorldView\connectors\` and load at startup with their attribution, health
  and credentials like any other source; a file that does not validate is logged with the
  reasons and skipped. Shipped definitions (`connectors/enabled/`) are audited against the
  licence registry like providers.
- `pnpm connector:test <definition>|--all` runs the same fourteen checks on any definition
  from a `<name>.test.json` sidecar (fixtures, expected counts, ids and field values — data,
  not code): validation, parse, empty, malformed, timeout, auth, rate limit, oversized,
  cancellation, mapping error or reconnect, missing fields, attribution, data policy, rate
  policy; `--live` fetches one real sample through the app's own provider host with secrets
  from the environment only. `pnpm connector:add --url` drafts a fail-closed definition
  from one sample (GeoJSON, a JSON array, CSV) and lists what a person still has to decide.
- Example definitions with fixtures: USGS earthquakes as GeoJSON and as CSV, Citi Bike
  GBFS stations, a sample WebSocket vehicle feed.
- Docs: `docs/connectors/` (overview, mapping, each connector, testing),
  `docs/architecture/CONNECTOR-ARCHITECTURE.md`, `CONNECTOR-ECONOMICS.md`,
  `TERRIAJS-HARVEST.md`, `OPENMCT-HARVEST.md`.
- **Parallel phases.** The rest of 0.2.0 is cut into twelve phases — OGC, ArcGIS, STAC,
  local files, MQTT, Home Assistant, Traccar, HTTP ingest, telemetry, the Sources UI,
  provider migration, offline basemaps — each with a brief, a branch, owned paths and a
  slot in the shared files, so they can be built at the same time and merged in a known
  order (`docs/roadmap/PARALLEL-PHASES.md`, `INTEGRATION.md`, `pnpm phase-check`).
- **Telemetry descriptors** (ADR-003/013 amendment): a source — a provider's manifest or a
  connector definition's `telemetry` block — can say which of its readings to plot, with
  names, display units, a fixed format and warning/critical limits. The Readings panel
  (phase `telemetry`) builds on it; the new `@worldview/telemetry` package is its home.
- **A listener on this computer, for sources that push** (ADR-003 amendment): a
  local-process source can open one HTTP listener on 127.0.0.1 and receive POSTs that carry
  its token — the app compares the token and refuses everything else (other addresses, a
  foreign `Host`, other paths and methods, oversized bodies, floods) before the source sees
  a request. It is what phase `ingest` (Node-RED, scripts) builds on; nothing listens unless
  such a source is switched on. The threat model covers it (T16), and the granted folder and
  `ogr2ogr` (T17).
- **A socket credential in the URL** (ADR-003/013 amendment): a WebSocket definition can
  say `"credential": { "name": "…", "as": "query" }` and the app puts the secret in the URL
  it dials (`?token=…`, or the `param` named) instead of the subscribe frame — Traccar's
  socket takes it that way — with the secret in no log, health line or definition.
- **Raster overlays** (ADR-008 amendment): a source can offer tile layers — XYZ, WMS or
  WMTS over https — that the map and the globe draw under the reference layers, with the
  source's attribution; at most 32 per source, no credentials in a URL. The OGC connector
  (phase `ogc`) offers a WMS or WMTS service's layers this way.
- **A folder you name** (ADR-003 amendment): a file source whose manifest declares a
  `grantedFolderSetting` reads from the one folder its setting points at — the runtime
  resolves paths inside it, refuses anything outside, and watches it for changes — instead
  of only its own resource directory. Phase `files` builds on it.
- **MQTT** as a local transport (ADR-003 amendment): a source on this computer or on the
  one host you name can subscribe to topics on an MQTT broker — the app speaks MQTT 3.1.1
  itself, with your broker password from the credential store and never a publish — with
  payload and rate caps and typed refusals. The MQTT connector and the rtl_433, OwnTracks
  and Meshtastic presets (phase `mqtt`) build on it.
- **Which built-in sources could be definitions, with the evidence**
  (`docs/providers/MIGRATION-MATRIX.md`). All sixteen bespoke providers are classified:
  USGS earthquakes can be carried by a definition today; NHC storms, NWS alerts, NASA
  FIRMS, AISStream and the seed airports get part of the way and the matrix names exactly
  what each is missing; adsb.lol, CelesTrak, the public cameras and the local-device kit
  stay code. Nothing the app does changes: every built-in provider stays registered, on or
  off by default as before.
  Three defects in the connector layer turned up on the way: a key in the URL path
  (`credential.as: "path"`) never reached the request, because the REST connector
  percent-encoded the `{TOKEN}` placeholder first; external ids containing `:` (URNs,
  composite ids) were refused by every mapping (both fixed below); and the
  `headingDegrees` transform returns 92.39999999999998 for 92.4 (the refactor pass).
- A USGS earthquakes definition (`connectors/enabled/pending-review/usgs-earthquakes-feed.json`)
  that matches the built-in provider's ids, positions (depth as a negative altitude), times
  and field values on its own fixtures. It waits for review — user-configured, off, and not
  shipped — and the matrix carries the licence-registry record and the four steps to ship
  it, rehearsed. It is not yet a replacement: it lacks the provider's feed-window and
  minimum-magnitude settings and the `aliases` list, is more lenient with malformed rows,
  and could not keep earthquake history indefinitely as the provider does (a reviewed
  definition now can, below).
- Examples of how far a definition gets for NHC storms, AISStream vessels and a fixed-point
  adsb.lol query (`connectors/examples/migrated/`), and a test that compares every
  definition with the built-in normalizer on the same fixtures, field by field
  (`connectors/examples/migrated/migration.test.ts`).

- **Local files as sources** (phase `files`): the `local-file` connector reads a GeoJSON, CSV, GPX, KML or TopoJSON file from a folder the operator grants in the source's Folder setting, looks at its modification time on every poll (30 s by default, never more often than 5 s) and reads and maps it again only when it changed. Records without a time of their own are dated by the file (`file-time`), so an unchanged file yields the same observations on every poll.
- **GPX, KML and TopoJSON readers with no dependency**: a GPX track is one object at its last point with the whole track as its geometry, a route a line, a waypoint a point; KML Placemarks in any Folder with Point, LineString, Polygon (with holes), MultiGeometry, `gx:Track` and `ExtendedData`; TopoJSON arcs decoded, shared and reversed. The XML is read by a tolerant tag scanner that never expands an entity. A NetworkLink is never followed and an address is never geocoded.
- **`gdal-import`**: a shapefile, GeoPackage, File Geodatabase, FlatGeobuf, MapInfo, DXF, SpatiaLite or KMZ is converted to WGS 84 GeoJSON by the operator's own `ogr2ogr` — found on PATH and its version logged, never bundled, installed or downloaded — whenever any file of the dataset changes. Formats that can point elsewhere (VRT, GML) are refused.
- A file source's path stays inside its folder twice over: the connector refuses absolute, drive, UNC, device, `..` and Windows-aliased paths, and the host compares real paths so a link or junction out of the folder is refused.
- `docs/connectors/files.md`, six example definitions with sidecars (`connectors/examples/files/`, under `pnpm connector:test --all`), invented fixtures, and `files.test.ts` (the shared suite on every example; path escapes, mtime polling, size caps, encodings, the readers); the host's side — real links and junctions, UNC paths, a FIFO, and `ogr2ogr` run as a real child process by a stand-in — is tested in the runtime.
- **The contracts a file source needed** (ADR-003 and ADR-013 amendments): a definition keeps its `file` block; the granted folder is resolved by real path (a link or junction out of it is refused, only a regular file is read, the size is checked before a byte is read) and a source that declares its folder setting reads that folder and nothing else; `ogr2ogr` is offered to such sources through the host, with a fixed argument list, no shell, a minimal environment and self-contained input formats only; the shared connector suite runs a file definition in file mode, each fixture served as the file.

- **ArcGIS layers as sources** (`arcgis-feature`, phase `arcgis`). One definition reads one
  FeatureServer or MapServer layer — the way most US and Canadian cities, counties, states,
  utilities and agencies publish live data. Name the layer and, if you like, a `where`
  clause and the fields you want; the connector reads the layer's description first (page
  size, formats, field types, whether it can page), asks for GeoJSON or, from servers older
  than 10.4 or without geoJSON, esriJSON, which it converts — points, lines, polygons with
  their holes and parts in the right order — so the same definition works against either.
  Date fields arrive as ISO 8601 in both. It pages with `resultOffset` while the server says
  `exceededTransferLimit`, stops on a short or repeated page, and says in Source Health when
  a layer holds more than it read. A page too large for the download limit (heavy polygons
  over a wide view) is asked for again in smaller pages, and the smaller size is kept. With `boundsQuery` the viewport becomes the query's
  envelope, split in two across the antimeridian. A token is a credential the app attaches,
  never a value in the file. ArcGIS's "HTTP 200 with an error inside" is reported for what
  it is: an expired or missing token as AUTH, anything else with the server's own message.
  The layer check logs fields the definition names that the layer lacks, dates read with
  the wrong transform, and the layer's copyright text when the attribution leaves it out.
  Three examples (NIFC wildfire incidents and perimeters, NOAA NWS watches and warnings from
  a MapServer layer), disabled, with fixtures and a guide
  ([docs/connectors/arcgis.md](docs/connectors/arcgis.md)).

- OGC connectors (phase `ogc`, [docs/connectors/ogc.md](../../../connectors/ogc.md)): `wfs` (WFS 2.0.0 and 1.1.0 GetFeature as GeoJSON), `ogc-features` (OGC API – Features, Part 1), `wms` (1.3.0 and 1.1.1) and `wmts` (1.0.0, RESTful and KVP), registered in the connector registry.
- A dependency-free, tolerant GetCapabilities reader, linear on hostile input, for WMS, WMTS and WFS: nested WMS layers with the 1.3.0 inheritance rules (CRS and styles added; bounds, attribution, dimensions and scale limits replaced), 1.1.1 `SRS`, `LatLonBoundingBox`, `Extent` and `ScaleHint`, WMTS tile matrix sets, resource URL templates and KVP endpoints, WFS feature types, output formats and paging constraints, and OGC exception documents reported in the service's own words.
- WFS asks for `urn:ogc:def:crs:EPSG::4326` (CRS84 only when a feature type lists it and not EPSG:4326: GeoServer's CRS84 answer for Vienna was 290 m off), decides the axis order from the coordinates against the feature type's WGS 84 bounds (an operator setting can pin it), and records a swap on each observation as `payload.crsNote`. GeoServer and QGIS Server (recorded) and MapServer (probed) answer GeoJSON longitude first whatever the CRS is called, and GeoServer's `crs` member names the latitude-first URN over longitude-first coordinates.
- WFS viewport queries write `BBOX` in the axis order of the CRS they name, or fill `{west}`…`{north}` inside a `cql_filter` (GeoServer refuses both together); paging by `startIndex` runs to `numberMatched`/`totalFeatures` when the answer has one (past pages the server shortened), and otherwise stops at a short page; a repeated page or `maxPages` stops it with a word in Source Health.
- OGC API – Features follows `rel="next"` links on the endpoint's own origin only, adding back definition parameters a link dropped, with `bbox` from the viewport and `datetime`/`limit` passed through.
- WMS and WMTS publish their layer as a `RasterOverlay` through `WorldProvider.overlays()` (the ADR-008 raster overlay contract), reading the capabilities each time the host asks (before the first poll too, and with the settings as they are then), answering with the last good descriptor when a read fails, checking each descriptor against `rasterOverlaySchema` before it leaves, and producing no observations. WMS reads the endpoint URL's own query with `endpoint.query` under the same rules, carries vendor parameters and `TIME` in `parameters`, and reports which view a layer's CRS list rules out (EPSG:3857 for the map; `CRS:84` in 1.3.0 and EPSG:4326 in 1.1.1 for the globe); WMTS publishes the service's own tile template with `{Style}`, `{TileMatrixSet}` and dimensions filled, `tileMatrixLabels` when matrices are not named by zoom, and prefers a matrix set whose name the 2D map recognises. GetMap and GetFeature go to the definition's endpoint, never to URLs the capabilities advertise; the WMTS tile template and an advertised KVP GetTile URL are used only when https on exactly the definition's host, with no user, password, percent-encoding or placeholder in the host.
- Five example definitions with sidecars (Vienna WLAN sites over WFS, Canadian hydrometric stations over OGC API, the North American radar composite and the USGS topographic map over WMS, BKG TopPlusOpen Light over WMTS) and 27 fixtures recorded from GeoServer, MapServer, QGIS Server, ArcGIS Server, pygeoapi and BKG, with their requests and terms.

- **Imagery footprints from STAC** (`stac` connector; guide in `docs/connectors/stac.md`).
  A definition pointed at a STAC API's `/search` shows where and when satellites and
  aircraft imaged the view: one imagery scene per capture at the centre of its bbox, with
  its footprint, capture time, collection, platform, instrument, cloud cover, ground sample
  distance, source page, thumbnail link and asset list — the Scene section of the context
  panel fills in without the definition naming any of it. The search is written once in
  its JSON form; the connector adds the view as `bbox` (a view across 180° is searched as
  two halves), a rolling time window (seven days unless the definition says `P30D` or
  similar, adjustable in Sources as **Time window (days)**, and never longer than scenes
  are kept) and a page size, POSTs it — falling back to GET for servers without POST
  search — and follows `next` links, GET or POST with `body`/`merge`, on the endpoint's own
  origin up to `maxPages`. A definition pointed at a static catalogue (`catalog.json`)
  walks its `child` and `item` links instead, depth first, to a depth cap (**Catalogue
  depth** in Sources) and a document budget, reading each file once and never leaving the
  host. Footprints over 5,000 vertices are thinned so they cannot flood the map, and Source
  Health says when a search stopped with scenes left, a footprint was thinned or dropped,
  or a walk skipped a branch or a host. Imagery itself is not downloaded or drawn, and
  neither, yet, are the footprints: the presentation step draws a geometry only for objects
  without a position.
- Example definitions: Sentinel-2 L2A from Earth Search, and Capella Space's open SAR
  catalogue as a static catalogue — both user-configured and off, with the fail-closed data
  policy.

### Fixed

- Sources stopped, disabled or taken out while they were still starting went on to run and
  poll with nothing able to stop them, and a listener opened during a stop, opened twice at
  once, or closed through its own signal could be left holding its port; the host now
  overtakes a start in flight and refuses or closes such listeners. Two definition reloads
  at once no longer start the same source twice.
- A definition URL (and the Add-source draft) could name `localhost.`, a `.local.` host with
  a trailing dot, a `.internal`/`.lan`/`.home.arpa` name or a single-label host; they are
  refused as not public.

- A definition that pages at a cadence over two minutes could not finish a poll: its request
  budget was an average over the interval, and a poll sends every page within seconds
  against a 60-second limiter (page 6 of 10 refused at a 5-minute cadence). The budget now
  covers one poll's burst twice over, a paged definition carries its own poll budget
  (`pollBudgetMs`; the request timeout had been the whole poll's), and `pnpm connector:test`
  checks both.
- An enabled overlay source on a slow or unreachable service held up the application's
  start by up to its request timeout, and a first capabilities read that failed left no
  overlay until the source was restarted: overlays are now asked for after start without
  waiting, and again after every successful poll.
- A WMTS whose matrix labels are zero-padded (`00`…`18`) was asked for `5/…` where the
  service names `05`: such a set is now reported as undrawable instead of guessed at. A
  provider that knows a matrix set is Web Mercator from the capabilities can say so
  (`webMercator`), whatever the set is named. On the globe, a WMS layer's zoom limits
  appeared one level late (Cesium's geographic tiling starts a level lower than Web
  Mercator's); they are shifted down one level there.
- A WMS or WMTS definition can say where its pictures are (`"extent": "west,south,east,north"`
  in the query, clipped to what the service declares). Services declare the whole world and
  answer opaque tiles outside their coverage — the USGS topographic map painted white over
  every other continent; its example now draws over the contiguous United States only.
- An imagery scene showed as a point only: its footprint is now drawn under the centre mark
  from the regional zooms and whenever the scene is selected.
- The HTTP client's response cache had no eviction, so a source whose URL changes each poll
  (a rolling time window, a query that follows the view) grew it for the life of the
  process; it keeps 256 entries, oldest first.
- A `rest-json` definition with a key in the URL path (`credential.as: "path"`) threw on
  every request: `new URL()` percent-encoded the `{TOKEN}` placeholder and the HTTP client
  looked for the literal one. The placeholder is now kept literal in the path (and only
  there). `param` names a query parameter or header; a path credential always goes where
  `{TOKEN}` is.
- A mapping refused any external id with a `:` in it — every NWS alert (a URN), a NASA
  FIRMS detection, any composite id. Ids are any non-blank string up to 256 characters;
  identity resolution encodes what the object-id grammar cannot carry.
- `connectors/` was in no test root and no type-check include, so a test placed there by
  ownership ran under neither `pnpm test` nor `pnpm typecheck`.
- A reviewed definition may set `"maxRetentionSeconds": null` for no retention cap, as a
  manifest does by leaving the field out; until now every definition was capped (seven
  days unless it named a number), so a definition replacing the USGS provider would have
  pruned earthquake history. An unreviewed file still may not lift the cap.

## [0.1.0-rc.5] — 2026-09-23

Planes that move and planes all over the world, cameras that show video where the agency
publishes it and say plainly where it does not, Taiwan's road cameras, and a release that
can only ever carry its own files.

### Added

- **Your own AIS receiver** (roadmap 0.5: AIS SDR, NMEA devices). Ships decoded by
  AIS-catcher, rtl_ais, a dAISy or a transponder behind a multiplexer are read as NMEA 0183
  over a TCP connection WORLDVIEW opens to it — this computer, or the one host you name, on
  the port you give (10110 by default). Positions (types 1–3, 18, 19) and static reports
  (5, 24) are decoded here, multi-sentence messages assembled, and each ship's name, call
  sign, type and size added to its positions; a ship also heard through AISStream is one
  object. Off by default; nothing listens, and nothing leaves the network.
- The provider SDK can open a TCP line stream for local sources (ADR-003).
- **Aircraft and ships move between reports**, as satellites do between propagations: each
  is drawn where its last reported ground speed and track carry it — at most a minute ahead
  of the report for an aircraft, two for a ship, then held until the next one — instead of
  standing still and jumping every poll (2.5 km a ten-second poll for an airliner, further
  whenever adsb.lol asks us to wait). On the ground, too slow or with no track reported, a
  report is drawn where it is. In 2D the moving markers in view are drawn from a small
  source of their own, so a step costs what moves, not the whole layer — which also lets
  satellites move between polls on the 2D map for the first time.
- **Aircraft all over the world when zoomed out.** adsb.lol answers no more than 250 nm
  around a point; a view wider than that now also asks for the commonest airliner, regional
  and business-jet types worldwide, one type a poll in turn (still one request every ten
  seconds), and keeps each answer until it is refreshed or ten minutes old. Aircraft of
  other types appear within 250 nm of the view centre or when zoomed in, and Sources says
  which.

- **Camera video.** A camera whose agency publishes video now plays it in the panel: live
  MJPEG from Taiwan's provincial-highway and freeway cameras, live HLS from Caltrans and Iowa
  DOT (in the unverified source, off by default), and TfL's ten-second JamCam clips, looped and
  labelled as a clip. A camera that publishes only stills says "Stills only", with how often a
  new picture comes, and fetches each as it is due — there is no "Live" button that showed a
  still.
- **Cameras in Taiwan**: 2,300 provincial-highway cameras from the Highway Bureau (MOTC),
  under Taiwan's Open Government Data License v1.0, each with live video. The Freeway
  Bureau's national-freeway cameras are there too but off by default: their catalogue server
  did not answer from outside Taiwan in testing. A camera that publishes only a stream gets
  its still from the stream's first frame.
- A QLDTraffic key of your own (Credentials) replaces the shared public one, which is limited
  to 100 requests a minute for everyone and often answers "too many requests".

### Fixed

- A camera catalogue that failed — Queensland's, rate-limited on its shared key, most often —
  took every one of its cameras off the map until it next answered, fifteen minutes later at
  best. Its last good list now stays (up to six hours) while the other catalogues answer.
- Zoomed out to the whole globe, the aircraft query went to 0°, 0° — the middle of the
  world's bounds, in the Gulf of Guinea — so there were no aircraft on the map at all. It
  now goes to where the view is centred (ADR-003).
- **rc.4 was published with rc.3's installer, portable zip and SBOM beside its own.** Nothing
  emptied the release output, and the assets were picked with wildcards. `release:package` now
  empties `apps/desktop/release/` and `artifacts/release/` first (and stops if it cannot), and
  the new `pnpm release:assert-version` fails unless the tag, installer, zip, blockmap,
  `latest.yml`, SBOM, SHA256SUMS and verification report are all this version and this
  commit; the build workflow runs it and uploads by exact name.
- A live MJPEG camera went blank when the agency's server closed the stream (Taiwan's does
  every 35 s): the stream is now read frame by frame and reopened with the last frame still
  showing.
- An unhandled "ReadableStream is locked" error was logged every time a camera stream ended.

## [0.1.0-rc.4] — 2026-09-23

Work since rc.3 on the operator's machine: more of the world on the map, a map that
stays smooth with tens of thousands of objects on it, and a set of places where the
interface said one thing and did another.

### Added

- **A local weather station** (roadmap 0.5). A Davis WeatherLink Live on your network is
  read from its documented local API, once a minute: temperature, humidity, dew point,
  "feels like", wind and gusts, sea-level pressure and its 3-hour trend, rain rate, today
  and 24 h, sun and UV — converted to SI with the US figure beside it. Off by default; it
  contacts nothing until you name the device's address and where the station stands (the
  device does not know), and only that address, over HTTP. Indoor readings are not read.
- **A local air-quality sensor** (roadmap 0.5, environmental sensors). A PurpleAir sensor on
  your network is read from its own JSON every two minutes: PM2.5 (ATM outdoors, CF=1
  indoors, as PurpleAir's own AQI uses), PM10, PM1, the device's US EPA AQI with its
  category, and the uncorrected temperature, humidity and pressure. Its two laser channels
  are averaged, and flagged when they disagree by more than 5 µg/m³ and 70 %. Off by
  default; only the address you name is contacted; the network name is not kept.
  **Unhealthy air is an event**: from AQI 101 until it is back to 90 or below, severity
  following the EPA category, so a watch zone around the sensor notifies — and re-notifies
  when the air gets worse. A reading the two lasers disagree on is not acted on.
- **The local-sensor kit** in the provider SDK: one endpoint policy (loopback, or exactly
  the one host the user names), one conservative detection (probe before polling, "… not
  detected at …" with a back-off, no discovery) and one way to read settings, for every
  source on the user's own machine or network. The ADS-B receiver source uses it too, and
  `docs/providers/BUILDING-A-PROVIDER.md` explains how to build one (ADR-003).
- **Public cameras in more of the world.** London (TfL JamCams), Ontario 511, DriveBC,
  the City of Calgary, the Hong Kong Transport Department, Vegagerðin (Iceland) and
  QLDTraffic (Queensland) join Fintraffic and Live Traffic NSW — every one openly
  licensed and on by default. Singapore (LTA via data.gov.sg) is its own source, polled
  every minute because its catalogue is its frame list. Sweden (Trafikverket, CC0, about
  1,500 cameras) runs once the operator enters their own free key. Caltrans, the City of
  Austin, NYC DOT, Iowa DOT and the NZ Transport Agency, whose image licences are not
  confirmed, are a separate source, off by default, kept for a day at most and never
  exported (docs/operator/cameras.md). About 13,600 cameras on the operator's machine.
- **Satellites move continuously** on the globe between polls, along the chord between two
  SGP4 propagations (the second carried as `nextPosition`), only while the timeline is live.
- **Search knows every country, state and province the map names** (the bundled Natural
  Earth label file), and "fly to <place>", "go to", "take me to" resolve the place.
- **Watch zones are drawn on the map**, and areas (alerts, zones) have an edge on the globe.
- **What changed.** A panel in the context rail lists, for the current view, the alerts
  and events that are new, the objects that ended, and the counts and source status that
  moved since you last looked; the `world.changed` command opens it.
- **Borders and place names.** Faint country and state/province borders and their
  names, on the globe and in 2D, from a bundled Natural Earth snapshot with bundled
  glyphs; two switches in Settings.
- **An object's history.** The selection panel draws an aircraft's or ship's altitude
  and speed over its track and replays from any point of it.
- **Satellites in replay** are propagated to the cursor from their stored element sets;
  every active satellite is shown, not a capped subset.
- **Tile cache.** Basemap tiles are kept on disk under a size cap, with zoom-ahead
  prefetch and an opt-in whole-world preload; cached Esri imagery stays usable offline.
  OpenStreetMap tiles are never cached.
- **Offline packs** show their size, coverage and age and can be outlined on the map.
- The Overview's categories are switches nested under it, each saying when its source
  is limited (the aircraft query's radius, for one). An application icon.
- **The feed can be ordered by relevance** — severity, then how recent, then how near the
  view — as well as newest first.
- **Watch zones escalate.** An event that rises in severity inside a zone notifies again
  ("— now Severe"); a zone can have quiet hours, which hold back everything below Severe,
  and its own minimum severity for desktop notifications.
- **The last search can be exported** as CSV or GeoJSON from the command palette, with its
  time window read from history.
- **`pnpm provider:scaffold`** writes a new GeoJSON point-feed provider — manifest,
  normalizer, provider class, synthetic fixtures, contract plan and a licence record —
  that passes the 16-check contract run as generated. The record is the most conservative
  there is (manual review, off by default, nothing redistributed or exported) until a
  person reads the source's terms (docs/providers/BUILDING-A-PROVIDER.md §0).
- **Signed offline packs.** A pack can carry an Ed25519 signature over its manifest
  (`pnpm worldpack keygen`, `build --sign`, `sign`); Settings → Offline packs says who
  signed each pack, lets the operator add publishers — from a publisher's key file, or from
  a pack whose signature verified — and can refuse everything their publishers did not
  sign. A signature that does not match is refused whatever the setting, and an installed
  pack whose manifest is edited afterwards is set aside. There is no built-in publisher
  (docs/OFFLINE-PACKS.md §4a).
- **Alert supersession.** A weather alert that updates or cancels earlier messages (CAP
  `references`) ends them and takes their place: the feed shows each chain once, as its
  latest message, and an alert's detail lists the messages it replaces or was replaced by
  (and an aftershock its mainshock) under "Related events".
- **Tropical cyclones.** A new source, the NOAA National Hurricane Center's active-storm
  file (public domain, on by default): each storm's position, strength, pressure and
  motion every 15 minutes. Each storm is an event titled by its class ("Hurricane … (Category
  3)"), with the track of its advisories, whether it is strengthening or weakening, and a
  severity that rises with it.
- **Fire growth.** A wildfire cluster carries its footprint in km² and a history of its
  size; one that has half again as many detections, or twice the area, as six hours before
  reads "— growing" and is a severity class higher, so a watch zone over it escalates.
- **Event history.** An event's detail lists what it recorded over time — a storm's
  advisory positions and strength, a fire cluster's size — newest first. An offline pack
  says when it was built and until when its publisher stands by it.
- **Place search at country scale.** Offline packs' place indexes are built into SQLite
  (FTS5) by the app when it runs on a Node with `node:sqlite`, and searched there instead of
  held in memory: 100,000 places answer in milliseconds, with the same ranking as before
  (a two-letter prefix in ~16 ms, a longer query in ~5 ms: entries stored most important
  first, prefix indexes on the token table, one statement per search).
- **Pack updates.** `pnpm worldpack update --from --to` makes an update pack that carries
  only the files that changed and takes the rest from the installed pack, checked byte for
  byte; it applies only to the exact pack it was made from. Installing over an installed
  pack refuses an older one, and a different signer's in place of a signed pack
  (docs/OFFLINE-PACKS.md §5b).

- **Performance budgets enforced in CI** (roadmap 1.0): `pnpm perf:budget` measures the
  presentation pass at 10,000 and 50,000 objects and the place index at 100,000 places,
  and the `perf-budget` job fails when a median passes its ceiling in
  `config/perf-budgets.json` — a local-zoom update of 10,000 objects must fit one 60 fps
  frame; the rest are regression ceilings (docs/architecture/RENDERING.md).

### Changed

- Accessibility: every badge colour now reads at WCAG AA (4.5:1) on its tint over every
  surface, and muted text on a hovered row — eleven did not (the reds at 3.8:1, the
  "unknown/disabled" grey at 2.6:1). A test reads tokens.css and holds them there.
- The map draws every object as its own dot, sized from measured frame rate rather than
  a fixed cap, and spreads big updates over frames. World deltas and snapshots cross to
  the page as JSON in parts of about a megabyte; zooming out past the regional band
  fetches the world a page at a time instead of one ~180 ms task.
- 2D and 3D agree on what a zoom level shows, whatever the window size.
- A public camera still is labelled with the time the image host gives it, and its age;
  when the host gives none, the label says it is the fetch time.
- After a 429 a host is not asked again before its Retry-After, and is then paced; a
  repeating warning is written once per ten minutes with a count — per provider, host,
  pack, group or layer, so one camera pack's warning does not hide another's.
- An unchanged object keeps its map feature between presentation passes; long frames in
  Diagnostics say which script, layout or style work ran in them.
- The globe cannot be zoomed out beyond 150,000 km, so it cannot be lost.
- Credentials are scoped per provider: a provider's HTTP client resolves only the keys
  its manifest names. A new credential mode, `xml-body`, fills a key into a POST body's
  placeholder, XML-escaped (ADR-003); optional keys are listed in Sources → Credentials.
- Camera rejections in app.log name the refused id, or where an off-host frame pointed.
- The parts of a big world delta are applied as one change, and satellites reach the page
  without their element sets: the worst frame during a satellite refresh went from ~100 ms
  to ~40 ms. Perf lines carry the engine's own frame time and each long frame's blocking.
- The feed dates a watch for later by when it was issued; alerts already in force at launch
  and sources settling into "needs a key" are not news. The connection badge reads ONLINE.

### Security

- `pnpm audit --audit-level high` passes again (CI's `dependency-audit` job had failed):
  two high advisories in electron-builder's packaging libraries (GHSA-p2f4-r6v6-j797,
  GHSA-7g7r-gx96-252g) came through an old `electron-builder-squirrel-windows@25.1.8` that
  pnpm kept as an auto-installed peer. `apps/desktop` now declares it at `^26.15.3`, in step
  with electron-builder; the 25.x chain (128 packages) is gone. Approved by the operator
  (docs/security/DEPENDENCY-EXCEPTIONS.md).

### Fixed

- The freshness sweep re-classified objects by the type default instead of their provider's
  declared policy: satellites read STALE two minutes after loading.
- "Nearby" ignored altitude: an earthquake's related objects were satellites overhead.
- The context rail's tabs overflowed behind a scrollbar with all panels open.
- Collect gave no feedback and added duplicates; a new watch zone listened for events the
  installation cannot raise.
- Hong Kong's 40 longer-key cameras were refused; NSW images on the catalogue host too.
- Up to ~200 zone-based weather alerts waited off the map for over an hour after a start.
- A readsb receiver on another machine could not be reached: the "Receiver on another
  machine" setting was accepted but the network layer only ever allowed loopback. The one
  host named there is now allowed, over plain HTTP, and probed (ADR-003).
- A pack built with `pnpm worldpack build`'s defaults required app 0.1.0, which every
  0.1.0 release candidate sorts below, so no existing build would install one. The default
  floor is now 0.1.0-rc.1; packs built before this need rebuilding (or `--min-app`).
- With a pack installed, "Honolulu" listed Honolulu twice and its airport three times: the
  pack, the built-in list and the reference labels each know them under their own id. A
  place of the same kind and name within a few kilometres (15 km for a city, 3 km for an
  airport) is now one result — the pack's record where a pack knows it.
- On Windows the SQLite place index was held open, so removing or updating its pack failed
  (`EBUSY`); it is opened for each search and closed after.

- Electron's and esbuild's install scripts were never running. pnpm 10 blocks a
  dependency's install scripts unless the repository names it, and neither was named:
  `pnpm install` finished with a warning, no Electron binary, and therefore no `pnpm dev`
  and no packaging. Declared in `pnpm.onlyBuiltDependencies`.
- `@duckdb/node-api` was declared as `>=1.2.0`, which matches none of its published
  versions — they all carry an `-r.N` prerelease suffix, and a semver range without a
  prerelease never matches one. `pnpm install` failed outright on the optional history
  backend. Pinned to `1.4.5-r.1` (the `lts-v1.4` line).
- `pnpm doctor` is also a pnpm command, so the script of that name was shadowed: the CI
  step that was meant to run WORLDVIEW's environment checks ran pnpm's own diagnostics
  instead, while `continue-on-error: false` made it look enforced. Every invocation is
  now `pnpm run doctor`, and a test fails the build if a script name is shadowed and
  invoked without `run`.
- The basemap and terrain pickers were never connected to the renderer; they are, and a
  mode with no usable basemap says why.
- The aircraft feed throttled itself; NWS let four alerts in five fail on its own rate
  limit and recorded a refusal as a broken zone.
- History wrote the same observation again and again; it deduplicates, cleans up what
  was written, and honours a size cap.
- A feed item or search result off screen is flown to; a live feed item takes its place
  in time order; replay removes live objects with no history at the cursor.
- A source waiting for a key no longer makes the whole app DEGRADED.
- Provider caches live in `provider-cache/`, not inside Chromium's cache.

## [0.1.0-rc.3] — 2026-09-21

An audit for "code that does less than it appears" found eight more gaps; this
closes them. Nothing here is a new feature in the sense of new scope — it is the
scope that was already documented, made to work.

### Added

- **Local cameras work end to end.** Settings → Cameras adds a camera by URL,
  lists what is registered and removes it. Registrations persist in
  `cameras.json` and are restored into their gateway at startup; camera logins go
  to the OS credential store like provider keys. Previously nothing in the
  interface called `camera.register`, a restart left the marker on the map with
  no registration behind it, and credentials were held in memory while the
  operator guide promised otherwise.
- **Provider settings are configurable.** A provider declares what it accepts in
  its manifest and the source panel renders that declaration — USGS feed window
  and magnitude floor, CelesTrak groups, FIRMS satellites and day range, the NWS
  contact and state filter, public-camera packs, the local ADS-B endpoint.
  `sources.settings.get`/`.set` had been implemented and never called.
- **`events.types.list`** reports which event types this build can actually
  raise, resolved against the registered rules and the enabled sources. The
  watch-zone panel renders it instead of a hardcoded list that offered two types
  nothing could produce and omitted `watch-zone-entry`, without which object
  entry alerts never fire.
- **`camera.list` gains a named contract type**, and the live camera view plays
  MJPEG and polled stills, saying plainly that HLS and WebRTC cannot play here.

### Fixed

- Search commands and parsed queries were clickable no-ops; all thirteen
  commands now run, and a query is executed and framed.
- A failed history read was rendered as "this object has no track"; it is now
  reported in Diagnostics with the reason.
- `world.related`'s comment claimed provider-based relation; it is proximity, and
  the panel now labels that list "Nearby".
- `img-src` allows the loopback camera relay, with a test that loopback is
  permitted in no other directive.

## [0.1.0-rc.2] — 2026-09-21

Four gaps closed between the interface and the runtime, and three overstated claims
corrected. No breaking changes to the frozen contracts; two additive ones.

### Added

- **Map-provider registry** (`map.providers.list`) — the runtime serves the basemap and
  terrain catalog resolved against configured credentials, installed world packs and
  connectivity, so an entry the installation cannot use arrives marked unavailable with
  the reason to show. The interface no longer carries a hardcoded catalog of its own.
- **go2rtc sidecar, composed** — RTSP cameras now work when the operator supplies the
  binary (Settings → Cameras, `AppSettings.cameras.go2rtcPath`). The sidecar was written
  and tested but never constructed, so RTSP could not work in any build. Nothing is
  downloaded or spawned until an RTSP camera is actually used; a relative path is
  rejected, and the spawn runs with no shell.
- **NWS zone geometry** — alerts that carry no polygon of their own (most watches and
  advisories) are drawn from the outlines of the zones they name, fetched from
  api.weather.gov and cached for a month, bounded to 20 new zones per poll. An alert is
  admitted only when every one of its zones is resolved, and is labelled
  `zone-geometry` so its shape is never read as one a forecaster drew.
- **`AppSettings.firstRunCompleted`** — first-run state is persisted settings rather
  than renderer storage, which is unavailable under the sandbox and disagreed with the
  settings file after a reset.
- **Documentation guards** — `tools/dev/docs-claims.test.ts` verifies that every test
  the threat model cites exists and that each threat states mitigation, verification and
  residual risk; `tools/dev/product-boundary.test.ts` enforces the shape of
  `PRODUCT-BOUNDARIES.md` in code.

### Changed

- `basemapId` defaults to `natural-earth` (the bundled, zero-credential imagery).
- The presentation benchmark's headline figure now counts the whole in-thread update
  (present _and_ diff) rather than `present` alone. That changes the reported local-zoom
  frame budget from 100k objects to 50k: the number was an overstatement of roughly the
  cost of the diff, not a regression.

### Fixed

- Registering an RTSP camera with no sidecar configured was accepted and could never
  stream; it is now refused with an explanation.
- The threat model cited six tests that did not exist under those names, and three
  threats were missing a stated residual risk.

## [0.1.0-rc.1] — 2026-09-21

First release candidate: a working Windows desktop application, not a scaffold.

### Added

- **World model** — canonical `Observation`, `WorldObject`, `WorldEvent`, provenance,
  deterministic identifiers, per-type freshness policies, a documented confidence model
  and a dependency-free schema validator (`architecture-contract-v1`).
- **Provider SDK and runtime** — manifests with a mandatory data policy, capability-based
  provider context, host allowlists, timeouts, bounded retries, circuit breakers, rate
  limiting, request coalescing, stale-on-error, structured health, and a 16-check
  contract checklist (`pnpm provider:test`) that is the definition of "provider complete".
- **Providers** — USGS earthquakes, CelesTrak satellites, NASA FIRMS fires (key
  required), NWS weather alerts, adsb.lol aircraft, local readsb receiver, AISStream
  vessels (key required, off by default), public CCTV catalogs (Fintraffic, Live Traffic
  NSW), user cameras, and a bundled airport dataset.
- **World state** — batched ingest, deterministic cross-source identity resolution,
  grid spatial index (100k objects, bbox query in single-digit milliseconds), freshness
  sweeps, expiry, per-object tracks.
- **History and timeline** — partitioned Parquet/NDJSON history with policy-aware
  retention and tiered downsampling; LIVE / PAUSED / REPLAY / HISTORICAL modes with
  honest availability boundaries.
- **Rendering** — one rendering contract with Cesium (3D) and MapLibre (2D) adapters,
  level-of-detail from density cells to icons, clustering, label decluttering, trails,
  2D/3D view synchronisation and suspension of the hidden renderer.
- **Interface** — React shell with lenses, search (deterministic grammar, no LLM),
  context panels by object type, source health, world feed, collections, watch zones,
  settings, diagnostics, command palette, first-run flow and a demo mode labelled
  RECORDED DATA.
- **Offline** — `.worldpack` data containers with hardened import (path traversal,
  symlinks, executables, decompression bombs, checksum verification), a builder CLI, a
  local place index, connection-state monitoring, and a network-disabled test group that
  is the basis for every offline claim.
- **Cameras** — gateway with a loopback-only relay, credential stripping into OS-protected
  storage, optional pinned go2rtc sidecar, and no frame analysis of any kind.
- **Security** — context isolation, sandbox, strict CSP, navigation lock, allowlisted and
  schema-validated IPC with no generic execute/read/fetch channel, DPAPI-backed
  credential storage, central redaction, and a threat model with a verifying test per
  mitigation.
- **Release engineering** — fail-closed CI, Windows packaging, CycloneDX SBOM, license
  audit, verification report, doctor, marker report, and a human QA checklist.

### Known limitations

See [docs/releases/KNOWN-LIMITATIONS.md](docs/releases/KNOWN-LIMITATIONS.md). The
headline ones: builds are unsigned (automatic installation stays disabled), offline 3D
terrain is ellipsoid-only, FIRMS and AISStream need keys, and 27 providers/sources
remain conditional or under legal review and are off by default.

### Upstream

Adapted from [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view) at
`0dbde1e3` (MIT). Deliberately not carried over: the Google-3D-first startup path,
non-commercial datasets (TeleGeography cables, Bhote Koshi), Google-derived camera ground
heights, the ALPR layer (privacy boundary), Google News (non-commercial terms), OpenSky
(non-commercial licence), and the voice/director/cockpit subsystems. See
[UPSTREAM.md](UPSTREAM.md).
