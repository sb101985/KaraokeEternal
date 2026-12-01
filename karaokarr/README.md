# Karaokarr

Companion service for Baylor Lab Karaoke (runs as the `karaokarr` container on Viper):

- **Song requests** from the Request sheet (`/karaokarr/public/*` is proxied by Glass-Proxy)
- **Gradual fill** of the wanted list (lyric-less MP3s, a manual list, Lidarr artists) from trusted karaoke channels via yt-dlp
- **Library upkeep**: `Karaoke/Artist/Artist - Title [Brand].ext`, one copy per song, clutter removed
- **Artist names** standardized against Lidarr and MusicBrainz

Admin page: `http://viper:8104/`. Built by `/boot/config/plugins/user.scripts/scripts/Baylor Lab Karaoke Update`.
