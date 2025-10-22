import * as spotify from './spotify';
import * as api from './api';
import Toast from 'react-native-toast-message';

// Helper to call YouTube Music suggestions API and normalize the response
const YT_MUSIC_SUGGEST_URL = 'https://music.youtube.com/youtubei/v1/music/get_search_suggestions?prettyPrint=false';

async function getYTMusicSuggestions(input) {
  try {
    const body = {
      input,
      context: {
        client: {
          clientName: 'WEB_REMIX',
          // Version can be updated later; using a recent sample from 2025
          clientVersion: '1.20251020.02.00-canary_experiment_1.20251015.03.00',
        },
      },
    };

    const res = await fetch(YT_MUSIC_SUGGEST_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`YT Music suggest failed: ${res.status}`);
    }

    const data = await res.json();

    const out = {
      visitorData: data?.responseContext?.visitorData || null,
      trackingParams: data?.trackingParams || null,
      serviceTrackingParams: data?.responseContext?.serviceTrackingParams || null,
      suggestions: [],
      musicItems: [],
    };

    // suggestions (text + query)
    const suggestionSection = data?.contents?.[0]?.searchSuggestionsSectionRenderer?.contents || [];
    for (const s of suggestionSection) {
      const renderer = s.searchSuggestionRenderer;
      if (!renderer) continue;
      const runs = renderer.suggestion?.runs || [];
      const text = runs.map(r => r.text).join('');
      const query = renderer.navigationEndpoint?.searchEndpoint?.query || text;
      out.suggestions.push({ text, query, trackingParams: renderer.trackingParams });
    }

    // music items (artists/playlists/albums) - second section
    const musicSection = data?.contents?.[1]?.searchSuggestionsSectionRenderer?.contents || [];
    for (const item of musicSection) {
      const m = item.musicResponsiveListItemRenderer;
      if (!m) continue;
      const title = m.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text || '';
      const subtitle = m.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text || '';
      const thumbnails = m.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
      const thumbnail = thumbnails.length ? thumbnails[thumbnails.length - 1].url : null;
      const browseId = m.navigationEndpoint?.browseEndpoint?.browseId || null;
      out.musicItems.push({ title, subtitle, thumbnail, browseId, trackingParams: m.trackingParams });
    }

    return out;
  } catch (e) {
    console.error('getYTMusicSuggestions error', e);
    return null;
  }
}

const parseSpotifyUrl = (query) => {
  try {
    const url = new URL(query);
    if (url.hostname.includes('spotify.com')) {
      const [, type, id] = url.pathname.split('/');
      if (['track', 'album', 'playlist', 'artist'].includes(type) && id) {
        return { type, id };
      }
    }
  } catch (e) {}
  return { type: null, id: null };
};

export const handleSmartSearch = async (query, setSearchResults, setIsLoading) => {
  const { type, id } = parseSpotifyUrl(query);

  if (!query.trim()) return;

  setIsLoading(true);
  setSearchResults(null);

  try {
    if (type && id) {
      if (type === 'track') {
        const track = await spotify.getTrack(id);
        await api.processTrackBatch([id]);
        setSearchResults({ tracks: { items: [track] } });
      } else if (type === 'album') {
        const tracks = await spotify.getAlbum(id);
        await api.processAlbum(query);
        setSearchResults({ tracks: { items: tracks } });
      } else if (type === 'playlist') {
        const tracks = await spotify.getPlaylist(id);
        await api.processPlaylist(query);
        setSearchResults({ tracks: { items: tracks } });
      } else if (type === 'artist') {
        // With the updated spotify.getArtist, this now fetches the complete artist object
        const completeArtistData = await spotify.getArtist(id);
        // The search results expect an 'items' array, so we wrap the single artist object in an array
        setSearchResults({ artists: { items: [completeArtistData] } });
      }
    } else {
      // Use YouTube Music suggestions for live autocomplete starting at 1 character
      const ytm = await getYTMusicSuggestions(query);
      const ytmSuggestions = ytm?.suggestions || [];
      const ytmusicItems = ytm?.musicItems || [];

      // If the query is long enough, also perform a Spotify search and merge results
      if (query.length >= 1) {
        const results = await spotify.search(query);
        // Attach YT suggestions and music items to the spotify results so UI can render both
        setSearchResults({ ...results, ytmSuggestions, ytmusicItems, visitorData: ytm?.visitorData });
      } else {
        // For short queries just show YT suggestions/music items
        setSearchResults({ ytmSuggestions, ytmusicItems, visitorData: ytm?.visitorData });
      }
    }
  } catch (error) {
    console.error('Smart Search failed:', error);
    Toast.show({
      type: 'error',
      text1: 'Search Error',
      text2: 'Failed to process the search. Please try again.',
      position: 'bottom',
      visibilityTime: 3000,
    });
  } finally {
    setIsLoading(false);
  }
};
