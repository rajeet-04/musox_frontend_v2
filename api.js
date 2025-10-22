/**
 * @file api.js
 * @description Centralized API service for the Musox application.
 * This file manages all communication with the Firebase backend and downloader services.
 */

// ============================================================================
// Configuration
// ============================================================================
const FIREBASE_BASE_URL = 'https://us-central1-musox-v2.cloudfunctions.net';
const CLOUDFLARE_DOWNLOADER_URL = 'https://f85a8dfd-musox-downloader.musox.workers.dev/download';
const FREETOOLSERVER_BASE_URL = 'https://freetoolserver.org';


// ============================================================================
// Helper Functions
// ============================================================================

const handleBackendResponse = async (response) => {
    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API Error ${response.status}: ${errorText}`);
    }
    const json = await response.json();
    if (json.success) return json.data;
    throw new Error(json.error || 'An unknown backend error occurred');
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));


// ============================================================================
// Individual Downloader Implementations
// ============================================================================

// --- Logic for y2meta-uk ---
const tryY2Meta = async (videoId) => {
    console.log('[Download] Starting: y2meta-uk...');
    const getSanityKey = async () => {
      const response = await fetch('https://api.mp3youtube.cc/v2/sanity/key', { 
          method: 'GET', 
          headers: { 
              'Origin': 'https://frame.y2meta-uk.com',
              'Referer': 'https://frame.y2meta-uk.com/',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
              'Accept': '*/*',
              'Accept-Encoding': 'gzip, deflate, br, zstd',
              'Accept-Language': 'en-US,en;q=0.9,bn-IN;q=0.8,bn;q=0.7,nl;q=0.6,en-IN;q=0.5',
              'Cache-Control': 'no-cache',
              'Content-Type': 'application/json',
              'Pragma': 'no-cache',
              'Priority': 'u=1, i',
              'Sec-Ch-Ua': '"Microsoft Edge";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
              'Sec-Ch-Ua-Mobile': '?0',
              'Sec-Ch-Ua-Platform': '"Windows"',
              'Sec-Fetch-Dest': 'empty',
              'Sec-Fetch-Mode': 'cors',
              'Sec-Fetch-Site': 'cross-site'
          } 
      });
      if (!response.ok) throw new Error(`y2meta: Keygen API failed: ${response.status}`);
      const data = await response.json();
      if (!data.key) throw new Error('y2meta: Key not found in response');
      return data.key;
    };

    const startY2MetaConversion = async (vid, key) => {
      const body = new URLSearchParams({ link: `https://youtu.be/${vid}`, format: 'mp3' }).toString();
      const response = await fetch('https://api.mp3youtube.cc/v2/converter', {
          method: 'POST',
          headers: { 
              'key': key, 
              'Content-Type': 'application/x-www-form-urlencoded', 
              'Origin': 'https://frame.y2meta-uk.com',
              'Referer': 'https://frame.y2meta-uk.com/',
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
              'Accept': '*/*',
              'Accept-Encoding': 'gzip, deflate, br, zstd',
              'Accept-Language': 'en-US,en;q=0.9,bn-IN;q=0.8,bn;q=0.7,nl;q=0.6,en-IN;q=0.5',
              'Cache-Control': 'no-cache',
              'Pragma': 'no-cache',
              'Priority': 'u=1, i',
              'Sec-Ch-Ua': '"Microsoft Edge";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
              'Sec-Ch-Ua-Mobile': '?0',
              'Sec-Ch-Ua-Platform': '"Windows"',
              'Sec-Fetch-Dest': 'empty',
              'Sec-Fetch-Mode': 'cors',
              'Sec-Fetch-Site': 'cross-site'
          },
          body
      });
      if (!response.ok) throw new Error(`y2meta: Converter API failed: ${response.status}`);
      const data = await response.json();
      if (data.status !== 'tunnel' || !data.url) throw new Error('y2meta: Conversion did not return a valid download URL.');
      return { downloadUrl: data.url, fileName: data.filename };
    };

    const key = await getSanityKey();
    const conversionInfo = await startY2MetaConversion(videoId, key);
    
    console.log('[Download] Success: y2meta-uk finished.');
    return { 
        source: 'y2meta-uk',
        ...conversionInfo, 
        durationMs: 0, 
        lrcData: '' 
    };
};

// ============================================================================
// Main API Service Abstractions
// ============================================================================

// ... (keep all your other export functions like searchSpotify, processAlbum, etc. here)
export const searchSpotify = (query) => fetch(`${FIREBASE_BASE_URL}/searchByString?q=${encodeURIComponent(query)}`).then(handleBackendResponse);
export const processAlbum = (albumUrl) => fetch(`${FIREBASE_BASE_URL}/processSpotifyAlbum?url=${encodeURIComponent(albumUrl)}`).then(handleBackendResponse);
export const processPlaylist = (playlistUrl) => fetch(`${FIREBASE_BASE_URL}/processSpotifyPlaylist?url=${encodeURIComponent(playlistUrl)}`).then(handleBackendResponse);
export const processTrackBatch = (trackIds) => fetch(`${FIREBASE_BASE_URL}/processBatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track_ids: trackIds })
}).then(handleBackendResponse);
export const getTrackDetails = (trackIds) => fetch(`${FIREBASE_BASE_URL}/getTrackDetails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ track_ids: trackIds })
}).then(handleBackendResponse);
export const getBackendRecommendations = (seedTrackIds) => fetch(`${FIREBASE_BASE_URL}/getBatchRecommendations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seed_track_ids: seedTrackIds })
}).then(handleBackendResponse);
export const getManualVerificationList = (trackId) => fetch(`${FIREBASE_BASE_URL}/getManualVerificationList?trackId=${trackId}`).then(handleBackendResponse);
export const linkYouTubeToSpotify = (trackId, videoId) => fetch(`${FIREBASE_BASE_URL}/linkYouTubeToSpotify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackId, videoId })
}).then(handleBackendResponse);
export const autoLinkYouTubeToSpotify = (videoId, title, artist) => fetch(`${FIREBASE_BASE_URL}/autoLinkYouTubeToSpotify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId, title, artist })
}).then(handleBackendResponse);
export const getLyrics = async (trackName, artistName) => {
    console.log(`[Lyrics] Searching for track: "${trackName}" by ${artistName}`);
    try {
        const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
        const response = await fetch(url);
        if (!response.ok) { throw new Error(`LRCLib API returned status ${response.status}`); }
        const results = await response.json();
        if (!results || results.length === 0) { console.log(`[Lyrics] No results found for "${trackName}"`); return null; }
        const bestMatch = results.find(r => r.syncedLyrics) || results.find(r => r.plainLyrics);
        if (bestMatch?.syncedLyrics) { console.log(`[Lyrics] Found SYNCED lyrics for "${trackName}"`); return bestMatch.syncedLyrics; }
        if (bestMatch?.plainLyrics) { console.warn(`[Lyrics] Found only PLAIN lyrics for "${trackName}".`); return bestMatch.plainLyrics; }
        console.log(`[Lyrics] No usable lyrics found for "${trackName}"`);
        return null;
    } catch (error) {
        console.error(`[Lyrics] Error fetching lyrics for "${trackName}":`, error);
        return null;
    }
};

/**
 * Orchestrates downloading a track using y2meta-uk.
 * @param {string} videoId The YouTube video ID.
 * @returns {Promise<object>} The final download information object.
 */
export const getDownloadInfo = async (videoId) => {
    console.log(`[Download] Starting download for videoId: ${videoId}`);
    
    try {
        const result = await tryY2Meta(videoId);
        console.log(`[Download] Successfully secured download info from ${result.source}`);
        return result; 
    } catch (error) {
        console.warn(`[Download] y2meta-uk failed: ${error.message}. Attempting Fallback Method (Cloudflare worker)...`);
    }

    // If y2meta-uk fails, use the final Cloudflare worker fallback.
    try {
        console.log('[Download] Attempting Fallback Method (Cloudflare worker)...');
        const response = await fetch(CLOUDFLARE_DOWNLOADER_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoId }),
        });
        if (!response.ok) throw new Error('Cloudflare worker service also failed');
        const data = await response.json();
        console.log('[Download] Fallback Method Successful!');
        return data;
    } catch (fallbackError) {
        console.error(`[Download] All methods failed for videoId: ${videoId}. Last error: ${fallbackError.message}`);
        throw new Error('All download methods failed.');
    }
};
