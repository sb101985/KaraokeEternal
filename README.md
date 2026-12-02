# Baylor Lab Karaoke

A home-party fork of [Karaoke Eternal](https://github.com/bhj/KaraokeEternal), the self-hosted karaoke server whose web app lets everyone find and queue songs from their phone's browser. Baylor Lab Karaoke adds a desktop library app, duets, singer intro cards, background music between singers, mic effects on the player and a companion service called **Singarr**. Singarr handles song requests and looks after the library.

It runs at [karaoke.baylorlab.com](https://karaoke.baylorlab.com) on a home Unraid server.

[![Baylor Lab Karaoke library](docs/assets/images/baylorlab/library.jpg)](docs/assets/images/baylorlab/library.jpg)

## What's new in this fork

### Desktop library app

On a computer, the app becomes a three-pane library:

- **Artists** in a sidebar, each with a picture.
- **Songs** in a sortable table.
- **The queue** docked on the right.
- **A now-playing bar** along the bottom.

You can double-click a song or press <kbd>Enter</kbd> to queue it, star songs with <kbd>S</kbd>, and press <kbd>/</kbd> to search. Right-click a song for everything else, including queueing it as a duet or requesting a different version. The app can be installed like a regular desktop app, and the player opens in its own window.

[![Song menu](docs/assets/images/baylorlab/song-menu.jpg)](docs/assets/images/baylorlab/song-menu.jpg)

### Phone app

The phone app keeps Karaoke Eternal's fast layout and adds the Baylor Lab look. It also has an A–Z artist index, artist pictures, and a **Request a song** sheet for songs that aren't in the library yet.

<p align="center"><img src="docs/assets/images/baylorlab/mobile.jpg" alt="Phone app" width="560"></p>

### Singer picker and duets

When an admin queues a song, they pick who's singing: themselves, someone already signed in, or a name they type. Tick **Sing it as a duet** to pick a second singer. A singer can also add a partner to a song they've already queued. Duets show both names in the queue, on the now-playing bar and on the player.

[![Singer picker](docs/assets/images/baylorlab/duet.jpg)](docs/assets/images/baylorlab/duet.jpg)

### Singer intro cards

Before each song, the player shows a full-screen **Up next** card with the singer's name and a countdown, so they have time to grab the mic. The countdown length is adjustable, and you can click to start the song early. The cards can be turned off in the player options.

[![Player options](docs/assets/images/baylorlab/player-options.jpg)](docs/assets/images/baylorlab/player-options.jpg)

### Background music

When nobody is singing, the player plays music from your library at a lower volume. It fades out when the next singer starts. A music-note button on the now-playing bar opens the panel, where you can:

- turn it on or off
- pick a playlist
- skip a song
- set the volume
- shuffle
- leave out explicit songs

The **Party Mixes** are Plex playlists that Singarr builds from well-known, upbeat songs in your music library. There's a Popular mix plus one for each decade. Your own Plex playlists are listed as well. Songs stream straight from the library and are converted as they play, so no copies are made.

[![Background music](docs/assets/images/baylorlab/background-music.jpg)](docs/assets/images/baylorlab/background-music.jpg)

### Mic effects on the player

This is optional, for a mic plugged straight into the computer running the player. It adds voice EQ, a compressor, reverb and echo. Leave it off when the mics go through a separate mixer or PA.

[![Mic effects](docs/assets/images/baylorlab/mic-effects.jpg)](docs/assets/images/baylorlab/mic-effects.jpg)

### Queue controls

- Admins can drag songs into a new order.
- The queue can follow either **fair rotation** or **as arranged**.
- Admins can clear the queue, clear played songs, or remove one singer's songs. Each of these asks for confirmation first.

### Rooms and QR code sign

All of a room's settings are on one page. **Print a QR code sign** makes a page with the Baylor Lab logo, the QR code and the address, so the code doesn't have to stay on the TV.

[![Rooms](docs/assets/images/baylorlab/rooms.jpg)](docs/assets/images/baylorlab/rooms.jpg)

### Singarr

Singarr is a companion service, built into Settings, that keeps the library growing and tidy:

- **Song requests** from guests. Requests can be reviewed or added automatically.
- **A wanted list** that fills in gradually from trusted karaoke channels. Daily limits keep the downloads gentle.
- **Library upkeep.** Files are kept as `Karaoke/Artist/Artist - Title [Brand]`, with one copy per song. Brand tags and disc codes are stripped from titles.
- **Artist names** matched against Lidarr and MusicBrainz, and artist pictures fetched ahead of time.
- **Background music.** Singarr builds the Party Mix playlists and writes them to Plex. Each mix uses only upbeat songs, judged by tempo and a mood analysis of the music library.

[![Singarr](docs/assets/images/baylorlab/singarr.jpg)](docs/assets/images/baylorlab/singarr.jpg)

### Smaller things

- Library scans are faster: the scanner reads file headers only and reads ahead in parallel.
- When the browser blocks sound, the player asks for a click instead of failing the song.
- The player offers to reload itself, between songs, when a new version is deployed.
- The Settings page has separate sections for Rooms, Users, Library, Player, Providers and Singarr.
- The app has a glass theme with a dark navy background.

## Everything from Karaoke Eternal

- Plays MP3+G (including zipped), MP4 videos, and music-synced WebGL visualizations.
- Pitch shifting and automatic loudness normalization.
- Easy joining with QR codes and guest accounts.
- Multiple rooms and queues, optionally password-protected.
- Fully self-hosted, with no ads or telemetry.

See the [Karaoke Eternal docs](https://www.karaoke-eternal.com/docs/getting-started/) for how the server, app and player fit together.

## Running it

The app builds into a container with the same layout and entrypoint as the standard Karaoke Eternal image:

```sh
docker build -f Dockerfile.baylorlab -t baylorlab-karaoke .
docker run -d -p 8080:8080 -v /path/to/config:/config -v /path/to/media:/media baylorlab-karaoke
```

Singarr is a separate container (`singarr/`). Karaoke Eternal reaches it through `KES_SINGARR_URL` (default `http://127.0.0.1:8104`) and proxies it under `/singarr/`. Everything under `/singarr/public/` is open to guests, and the rest requires an admin session. For background music, Singarr needs read access to your music library. Plex playlists need a Plex server address and token, which you enter in Singarr's settings.

## Credits

Built on [Karaoke Eternal](https://github.com/bhj/KaraokeEternal) by RadRoot LLC. If you're looking for a general-purpose karaoke server, start there. The original project has documentation, a [Discord](https://discord.gg/PgqVtFq) and [providers](https://github.com/bhj/KaraokeEternal-Providers).

Released under the same [ISC license](LICENSE).
