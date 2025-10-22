import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Modal } from 'react-native';
import { Buffer } from 'buffer';
import Toast from 'react-native-toast-message';

import { PlayerProvider, usePlayer } from './PlayerContext';
import { DownloadProvider } from './DownloadContext';
import AppLayout from './foot_player';
import MiniPlayer from './MiniPlayer';
import PlayerScreen from './PlayerScreen';
import { AppTheme } from './colors';

// Import detail screens
import AlbumDetailsScreen from './components/AlbumDetailsScreen';
import ArtistDetailsScreen from './components/ArtistDetailsScreen';
import PlaylistDetailsScreen from './components/PlaylistDetailsScreen';

global.Buffer = Buffer;
const Stack = createNativeStackNavigator();

const MusoxTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    ...AppTheme.colors,
  },
};

const AppContent = () => {
    const [isPlayerVisible, setIsPlayerVisible] = useState(false);
    const { currentTrack } = usePlayer();

    return (
        <>
            <NavigationContainer>
                <Stack.Navigator screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="AppLayout" component={AppLayout} />
                    <Stack.Screen 
                        name="AlbumDetails" 
                        component={AlbumDetailsScreen}
                        options={{ animation: 'slide_from_right' }}
                    />
                    <Stack.Screen 
                        name="ArtistDetails" 
                        component={ArtistDetailsScreen}
                        options={{ animation: 'slide_from_right' }}
                    />
                    <Stack.Screen 
                        name="PlaylistDetails" 
                        component={PlaylistDetailsScreen}
                        options={{ animation: 'slide_from_right' }}
                    />
                </Stack.Navigator>
            </NavigationContainer>

            {/* Conditionally render MiniPlayer only if a track is playing and the full player is hidden */}
            {currentTrack && !isPlayerVisible && (
                <MiniPlayer onPlayerPress={() => setIsPlayerVisible(true)} />
            )}

            {isPlayerVisible && (
                <PlayerScreen 
                    isVisible={isPlayerVisible} 
                    onClose={() => setIsPlayerVisible(false)} 
                />
            )}
        </>
    );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <PlayerProvider>
        <DownloadProvider>
          <StatusBar style="light" />
          <AppContent />
          <Toast />
        </DownloadProvider>
      </PlayerProvider>
    </SafeAreaProvider>
  );
}
