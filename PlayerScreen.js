import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  ActivityIndicator,
  Animated,
  PanResponder,
  Platform,
  FlatList,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import * as FileSystem from 'expo-file-system/legacy';
import { BlurView } from 'expo-blur';
import { GestureHandlerRootView, Swipeable } from 'react-native-gesture-handler';
import { Modal } from 'react-native';

import { AppTheme } from './colors';
import { usePlayer, usePlaybackStatus } from './PlayerContext';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const formatTime = (millis) => {
  if (!millis) return '0:00';
  const totalSeconds = Math.floor(millis / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
};

const parseLRC = (lrcContent) => {
  if (!lrcContent) return [];
  const lines = lrcContent.split('\n');
  const lyrics = [];
  const timeRegex = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/;

  lines.forEach(line => {
    const match = line.match(timeRegex);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const milliseconds = parseInt(match[3].padEnd(3, '0'), 10);
      const time = minutes * 60000 + seconds * 1000 + milliseconds;
      const text = line.replace(timeRegex, '').trim();
      if (text) {
        lyrics.push({ time, text });
      }
    }
  });
  return lyrics;
};

// Memoized Queue Item Component for better performance
const QueueItem = memo(({ item, index, isActive, onPress, onRemove, onLongPress, isReordering, isSelected, onSelectToggle }) => {
  const renderSwipeActions = useCallback(() => (
    <TouchableOpacity
      style={styles.swipeDeleteButton}
      onPress={() => {
        Alert.alert(
          'Remove from Queue',
          `Remove this track?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: () => onRemove(item.id) }
          ]
        );
      }}
    >
      <Ionicons name="trash-outline" size={24} color="#FFFFFF" />
    </TouchableOpacity>
  ), [item.id, onRemove]);

  return (
    <Swipeable
      renderRightActions={renderSwipeActions}
      friction={2}
      overshootFriction={8}
      activationDistance={100}
    >
      <View style={[styles.queueItem, isActive && styles.queueItemActive, isReordering && styles.queueItemReordering, isSelected && styles.queueItemSelected]}>
        {isReordering ? (
          <TouchableOpacity
            style={styles.selectionCircle}
            onPress={() => onSelectToggle(index)}
          >
            {isSelected ? (
              <Ionicons name="checkmark-circle" size={24} color={AppTheme.colors.primary} />
            ) : (
              <Ionicons name="ellipse-outline" size={24} color="rgba(255,255,255,0.4)" />
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.dragHandle}
            onLongPress={onLongPress}
          >
            <Ionicons name="reorder-four" size={20} color="rgba(255,255,255,0.6)" />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
          onPress={onPress}
        >
          <Image 
            source={{ uri: item.thumbnailUri || 'https://placehold.co/50x50/1F2F3A/FFFFFF?text=?' }} 
            style={styles.queueItemImage} 
          />
          <View style={styles.queueItemInfo}>
            <Text style={[styles.queueItemTitle, isActive && styles.queueItemTitleActive]} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.queueItemArtist} numberOfLines={1}>
              {item.artists?.join(', ') || 'Unknown Artist'}
            </Text>
          </View>
        </TouchableOpacity>
        {isActive && (
          <Ionicons name="musical-notes" size={20} color={AppTheme.colors.primary} />
        )}
      </View>
    </Swipeable>
  );
});

export default function PlayerScreen({ isVisible, onClose }) {
  const { currentTrack, isPlaying, pauseTrack, resumeTrack, seekTrack, playNextTrack, playPreviousTrack, repeatMode, toggleRepeatMode, queue, queueIndex, clearQueue, cleanPreviousSongs, removeFromQueue, reorderQueue, playTrack } = usePlayer();
  const playbackStatus = usePlaybackStatus();
  
  const [lyrics, setLyrics] = useState([]);
  const [activeLyricIndex, setActiveLyricIndex] = useState(-1);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [lyricsContainerHeight, setLyricsContainerHeight] = useState(0);
  const [showQueue, setShowQueue] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState([]);
  const slideAnimation = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const fadeAnimation = useRef(new Animated.Value(0)).current;
  const queueSlideAnimation = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  // Refs for scrolling logic
  const lyricsScrollViewRef = useRef(null);
  const lyricLayoutsRef = useRef([]);

  const getRepeatIcon = () => {
    switch (repeatMode) {
      case 'one':
        return 'repeat-once';
      case 'all':
        return 'repeat';
      default:
        return 'repeat-outline';
    }
  };
  
  const handleClose = () => {
    if (showQueue) {
      toggleQueue();
      return;
    }
    Animated.parallel([
        Animated.timing(slideAnimation, { toValue: SCREEN_HEIGHT, duration: 300, useNativeDriver: true }),
        Animated.timing(fadeAnimation, { toValue: 0, duration: 300, useNativeDriver: true })
    ]).start(onClose);
  };

  const toggleQueue = () => {
    if (showQueue) {
      Animated.timing(queueSlideAnimation, { toValue: SCREEN_HEIGHT, duration: 300, useNativeDriver: true }).start(() => {
        setShowQueue(false);
      });
    } else {
      setShowQueue(true);
      Animated.timing(queueSlideAnimation, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    }
  };

  const handleClearQueue = () => {
    Alert.alert(
      'Clear Queue',
      'Are you sure you want to clear the entire queue?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: () => { clearQueue(); toggleQueue(); } }
      ]
    );
  };

  const handleQueueItemPress = useCallback((item) => {
    playTrack(item, queue);
  }, [playTrack, queue]);

  const handleQueueItemRemove = useCallback((trackId) => {
    removeFromQueue(trackId);
  }, [removeFromQueue]);

  const handleQueueItemLongPress = useCallback(() => {
    setIsReorderMode(true);
  }, []);

  const toggleItemSelection = useCallback((index) => {
    setSelectedIndices(prev => {
      if (prev.includes(index)) {
        return prev.filter(i => i !== index);
      }
      return [...prev, index];
    });
  }, []);

  const moveSelectedUp = useCallback(() => {
    if (selectedIndices.length !== 1) {
      Alert.alert('Select One Song', 'Please select exactly one song to move.');
      return;
    }
    const index = selectedIndices[0];
    if (index > 0) {
      reorderQueue(index, index - 1);
      setSelectedIndices([index - 1]);
    }
  }, [selectedIndices, reorderQueue]);

  const moveSelectedDown = useCallback(() => {
    if (selectedIndices.length !== 1) {
      Alert.alert('Select One Song', 'Please select exactly one song to move.');
      return;
    }
    const index = selectedIndices[0];
    if (index < queue.length - 1) {
      reorderQueue(index, index + 1);
      setSelectedIndices([index + 1]);
    }
  }, [selectedIndices, queue.length, reorderQueue]);

  const toggleReorderMode = useCallback(() => {
    setIsReorderMode(prev => !prev);
    setSelectedIndices([]);
  }, []);

  // Clean up old songs from queue (keep only current and upcoming)
  const cleanQueue = useCallback(() => {
    if (queueIndex > 0) {
      Alert.alert(
        'Clean Queue',
        `Remove ${queueIndex} played songs from queue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Clean', 
            onPress: () => {
              cleanPreviousSongs();
            }
          }
        ]
      );
    }
  }, [queueIndex, cleanPreviousSongs]);

  useEffect(() => {
    if (isVisible) {
      Animated.parallel([
        Animated.timing(slideAnimation, { toValue: 0, duration: 300, useNativeDriver: true }),
        Animated.timing(fadeAnimation, { toValue: 1, duration: 300, useNativeDriver: true })
      ]).start();
    }
  }, [isVisible]);

  const panResponder = useRef(
    PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 5,
        onPanResponderMove: (_, gestureState) => {
            if (gestureState.dy > 0) {
                slideAnimation.setValue(gestureState.dy);
                fadeAnimation.setValue(1 - (gestureState.dy / SCREEN_HEIGHT));
            }
        },
        onPanResponderRelease: (_, gestureState) => {
            if (gestureState.dy > SCREEN_HEIGHT / 3) {
                handleClose();
            } else {
                Animated.parallel([
                    Animated.spring(slideAnimation, { toValue: 0, useNativeDriver: true }),
                    Animated.spring(fadeAnimation, { toValue: 1, useNativeDriver: true }),
                ]).start();
            }
        },
    })
  ).current;

  const queuePanResponder = useRef(
    PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 5,
        onPanResponderMove: (_, gestureState) => {
            if (gestureState.dy > 0) {
                queueSlideAnimation.setValue(gestureState.dy);
            }
        },
        onPanResponderRelease: (_, gestureState) => {
            if (gestureState.dy > 100) {
                toggleQueue();
            } else {
                Animated.spring(queueSlideAnimation, { toValue: 0, useNativeDriver: true }).start();
            }
        },
    })
  ).current;

  // Effect to load lyrics when the track changes
  useEffect(() => {
    const loadLyrics = async () => {
      setLyrics([]);
      lyricLayoutsRef.current = [];
      setActiveLyricIndex(-1);

      if (currentTrack?.lrcUri) {
        setIsLoadingLyrics(true);
        try {
          const lrcContent = await FileSystem.readAsStringAsync(currentTrack.lrcUri);
          setLyrics(parseLRC(lrcContent));
        } catch (e) { 
          setLyrics([]); 
          console.error("Failed to load or parse lyrics:", e);
        } finally { 
          setIsLoadingLyrics(false); 
        }
      } else { 
        setLyrics([]); 
      }
    };
    loadLyrics();
  }, [currentTrack]);

  // Effect to handle active lyric line and auto-scrolling
  useEffect(() => {
    if (lyrics.length > 0 && playbackStatus?.isLoaded && lyricsContainerHeight > 0) {
      const currentPosition = playbackStatus.positionMillis;
      
      const newIndex = lyrics.findIndex((line, index) => {
        const nextLine = lyrics[index + 1];
        return currentPosition >= line.time && (!nextLine || currentPosition < nextLine.time);
      });

      if (newIndex !== -1 && newIndex !== activeLyricIndex) {
        setActiveLyricIndex(newIndex);
        
        const layout = lyricLayoutsRef.current[newIndex];
        if (lyricsScrollViewRef.current && layout) {
            // New, more accurate calculation for the scroll position.
            // It uses the actual height of the lyrics container.
            const scrollPosition = layout.y - (lyricsContainerHeight / 2) + (layout.height / 2);
            lyricsScrollViewRef.current.scrollTo({ y: Math.max(0, scrollPosition), animated: true });
        }
      }
    }
  }, [playbackStatus, lyrics, activeLyricIndex, lyricsContainerHeight]); // Added lyricsContainerHeight dependency

  if (!currentTrack) return null;

  const imageUri = currentTrack.thumbnailUri || 'https://placehold.co/500x500/1F2F3A/FFFFFF?text=?';

  return (
    <View style={StyleSheet.absoluteFill}>
    <Animated.View style={[styles.container, { transform: [{ translateY: slideAnimation }], opacity: fadeAnimation }]} {...panResponder.panHandlers}>
      <Image source={{ uri: imageUri }} style={styles.artworkBackground} blurRadius={40} />
      <BlurView intensity={100} tint="dark" style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safeArea}>
         <View style={styles.header}>
          <TouchableOpacity onPress={handleClose} style={styles.headerButton}>
            <Ionicons name="chevron-down" size={32} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>{currentTrack.name}</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.mainContent}><Image source={{ uri: imageUri }} style={styles.artwork} /></View>
        <View style={styles.playbackContainer}>
          <Text style={styles.trackTitle}>{currentTrack.name}</Text>
          <Text style={styles.artistName}>{currentTrack.artists?.join(', ')}</Text>
          <View style={styles.sliderContainer}>
            <Text style={styles.timeText}>{formatTime(playbackStatus?.positionMillis)}</Text>
            <Slider 
              style={styles.slider} 
              minimumValue={0} 
              maximumValue={playbackStatus?.durationMillis || 1} 
              value={playbackStatus?.positionMillis || 0} 
              onSlidingComplete={seekTrack} 
              minimumTrackTintColor={AppTheme.colors.primary} 
              maximumTrackTintColor="rgba(255,255,255,0.3)" 
              thumbTintColor="#FFFFFF"
              step={100}
            />
            <Text style={styles.timeText}>{formatTime(playbackStatus?.durationMillis)}</Text>
          </View>
          <View style={styles.compactControlsContainer}>
            <TouchableOpacity onPress={toggleRepeatMode} style={styles.compactControlButton}>
              <Ionicons name={getRepeatIcon()} size={22} color={repeatMode !== 'off' ? AppTheme.colors.primary : 'rgba(255,255,255,0.6)'} />
              {repeatMode === 'one' && <View style={styles.compactBadge}><Text style={styles.compactBadgeText}>1</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity onPress={playPreviousTrack} style={styles.compactControlButton}>
              <Ionicons name="play-skip-back" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.compactPlayButton} onPress={isPlaying ? pauseTrack : resumeTrack}>
              <Ionicons name={isPlaying ? 'pause' : 'play'} size={36} color="#000000" style={{ marginLeft: isPlaying ? 0 : 2 }} />
            </TouchableOpacity>
            <TouchableOpacity onPress={playNextTrack} style={styles.compactControlButton}>
              <Ionicons name="play-skip-forward" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity onPress={toggleQueue} style={styles.compactControlButton}>
              <Ionicons name="list" size={22} color="rgba(255,255,255,0.6)" />
              {queue.length > 0 && <View style={styles.compactBadge}><Text style={styles.compactBadgeText}>{queue.length}</Text></View>}
            </TouchableOpacity>
          </View>
        </View>
        <View 
            style={styles.lyricsSection}
            onLayout={(event) => {
                setLyricsContainerHeight(event.nativeEvent.layout.height);
            }}
        >
          {isLoadingLyrics ? <ActivityIndicator color={AppTheme.colors.primary} /> : lyrics.length > 0 ? (
            <ScrollView 
              ref={lyricsScrollViewRef} 
              showsVerticalScrollIndicator={false} 
              contentContainerStyle={[
                  styles.lyricsContent,
                  { paddingTop: lyricsContainerHeight > 0 ? lyricsContainerHeight / 2 : 0 }
              ]}
            >
              {lyrics.map((line, index) => (
                <Text 
                  key={index} 
                  onLayout={(event) => {
                    lyricLayoutsRef.current[index] = event.nativeEvent.layout;
                  }}
                  style={[
                    styles.lyricText, 
                    index === activeLyricIndex && styles.activeLyricText
                  ]}
                >
                  {line.text}
                </Text>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.lyricsPlaceholder}>
              <Text style={styles.lyricText}>No lyrics available.</Text>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Animated.View>

    <Modal visible={showQueue} transparent animationType="slide" onRequestClose={toggleQueue}>
      <GestureHandlerRootView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View style={[styles.queueModal, { 
          transform: [{ translateY: queueSlideAnimation }],
          opacity: showQueue ? 1 : 1
        }]}>
          <BlurView intensity={95} tint="dark" style={styles.queueBlur}>
            <SafeAreaView style={styles.queueContainer}>
              <View style={styles.queueDragHandle} {...queuePanResponder.panHandlers}>
                <View style={styles.dragHandleBar} />
              </View>
            <View style={styles.queueHeader}>
              <Text style={styles.queueTitle}>{isReorderMode ? `Reorder (${selectedIndices.length} selected)` : `Now Playing (${queue.length})`}</Text>
              <View style={styles.queueHeaderButtons}>
                {isReorderMode ? (
                  <>
                    <TouchableOpacity onPress={moveSelectedUp} style={styles.queueHeaderButton} disabled={selectedIndices.length !== 1}>
                      <Ionicons name="arrow-up" size={22} color={selectedIndices.length === 1 ? "#FFFFFF" : "rgba(255,255,255,0.3)"} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={moveSelectedDown} style={styles.queueHeaderButton} disabled={selectedIndices.length !== 1}>
                      <Ionicons name="arrow-down" size={22} color={selectedIndices.length === 1 ? "#FFFFFF" : "rgba(255,255,255,0.3)"} />
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    {queueIndex > 0 && (
                      <TouchableOpacity onPress={cleanQueue} style={styles.queueHeaderButton}>
                        <Ionicons name="trash-bin-outline" size={22} color="#FFFFFF" />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity onPress={handleClearQueue} style={styles.queueHeaderButton}>
                      <Ionicons name="close-circle-outline" size={22} color="#FFFFFF" />
                    </TouchableOpacity>
                  </>
                )}
                <TouchableOpacity onPress={toggleReorderMode} style={styles.queueHeaderButton}>
                  <Ionicons name={isReorderMode ? "checkmark" : "swap-vertical"} size={22} color={isReorderMode ? AppTheme.colors.primary : "#FFFFFF"} />
                </TouchableOpacity>
                <TouchableOpacity onPress={toggleQueue} style={styles.queueHeaderButton}>
                  <Ionicons name="chevron-down" size={28} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
            <FlatList
              data={queue}
              keyExtractor={(item, index) => `${item.id}-${index}`}
              initialNumToRender={10}
              maxToRenderPerBatch={5}
              windowSize={5}
              removeClippedSubviews={true}
              renderItem={({ item, index }) => (
                <QueueItem
                  item={item}
                  index={index}
                  isActive={index === queueIndex}
                  onPress={isReorderMode ? () => toggleItemSelection(index) : () => handleQueueItemPress(item)}
                  onRemove={handleQueueItemRemove}
                  onLongPress={handleQueueItemLongPress}
                  isReordering={isReorderMode}
                  isSelected={selectedIndices.includes(index)}
                  onSelectToggle={toggleItemSelection}
                />
              )}
              contentContainerStyle={{ paddingBottom: 20 }}
            />
          </SafeAreaView>
        </BlurView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000', zIndex: 100 },
  safeArea: { flex: 1, justifyContent: 'space-between' },
  artworkBackground: { ...StyleSheet.absoluteFillObject, opacity: 0.3 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 15, paddingTop: Platform.OS === 'android' ? 20 : 0 },
  headerButton: { padding: 6 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, color: '#FFFFFF', fontWeight: 'bold' },
  mainContent: { alignItems: 'center', justifyContent: 'center', marginVertical: 20 },
  artwork: { width: SCREEN_WIDTH * 0.8, aspectRatio: 1, borderRadius: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  playbackContainer: { paddingHorizontal: 16, paddingVertical: 12 },
  trackTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold', marginTop: 8, textAlign: 'center' },
  artistName: { color: 'rgba(255,255,255,0.7)', fontSize: 14, marginBottom: 8, textAlign: 'center' },
  sliderContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
  slider: { flex: 1, height: 36 },
  timeText: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '500', minWidth: 32, textAlign: 'center' },
  compactControlsContainer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 8 },
  compactControlButton: { padding: 6, position: 'relative' },
  compactPlayButton: { backgroundColor: '#FFFFFF', width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 5 },
  compactBadge: { position: 'absolute', top: 0, right: 0, backgroundColor: AppTheme.colors.primary, borderRadius: 8, minWidth: 16, height: 16, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3 },
  compactBadgeText: { color: '#FFF', fontSize: 9, fontWeight: 'bold' },
  lyricsSection: { flex: 1, padding: 10 },
  lyricsContent: { paddingBottom: 60 },
  lyricsPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  lyricText: { color: 'rgba(255,255,255,0.5)', fontSize: 18, textAlign: 'center', marginVertical: 8 },
  activeLyricText: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold' },
  queueModal: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 200 },
  queueBlur: { flex: 1, marginTop: SCREEN_HEIGHT * 0.3 },
  queueContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  queueDragHandle: { alignItems: 'center', paddingVertical: 8 },
  dragHandleBar: { width: 40, height: 5, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 3 },
  queueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' },
  queueTitle: { fontSize: 18, fontWeight: 'bold', color: '#FFFFFF' },
  queueHeaderButtons: { flexDirection: 'row', gap: 12 },
  queueHeaderButton: { padding: 4 },
  queueItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)', backgroundColor: 'rgba(0,0,0,0.3)' },
  queueItemActive: { backgroundColor: 'rgba(29,185,84,0.15)' },
  queueItemReordering: { backgroundColor: 'rgba(29,185,84,0.08)', borderLeftWidth: 3, borderLeftColor: AppTheme.colors.primary },
  queueItemSelected: { backgroundColor: 'rgba(29,185,84,0.2)' },
  selectionCircle: { paddingHorizontal: 8, paddingVertical: 4 },
  dragHandle: { paddingHorizontal: 8, paddingVertical: 4 },
  queueItemImage: { width: 44, height: 44, borderRadius: 4, marginHorizontal: 8 },
  queueItemInfo: { flex: 1 },
  queueItemTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '500', marginBottom: 2 },
  queueItemTitleActive: { color: AppTheme.colors.primary },
  queueItemArtist: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  swipeDeleteButton: { backgroundColor: '#FF3B30', justifyContent: 'center', alignItems: 'center', width: 80, paddingHorizontal: 16 },
});