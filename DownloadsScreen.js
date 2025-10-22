import React, { useState, useCallback } from 'react';
import { StyleSheet, Text, View, SectionList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';

import { AppTheme } from './colors';
import * as storage from './storage';
import DownloadManager from './downloader';
import { TrackListItem } from './components/TrackListItem';
import { usePlayer } from './PlayerContext';

// A component to render each item in the download queue
const QueueItem = ({ item }) => {
    let icon = "time-outline";
    let color = AppTheme.colors.text;

    switch (item.status) {
        case 'processing':
            icon = "sync-outline";
            color = AppTheme.colors.primary;
            break;
        case 'failed':
            icon = "alert-circle-outline";
            color = AppTheme.colors.notification;
            break;
        case 'queued':
        default:
            icon = "time-outline";
            color = AppTheme.colors.text;
            break;
    }

    return (
        <View style={styles.queueItemContainer}>
            <Ionicons name={icon} size={24} color={color} style={styles.queueIcon} />
            <View style={styles.queueInfo}>
                <Text style={styles.queueText} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.queueSubtext}>{item.artists?.map(a => a.name).join(', ') || 'Unknown Artist'}</Text>
            </View>
            {item.status === 'processing' && <ActivityIndicator color={AppTheme.colors.primary} />}
        </View>
    );
};


export default function DownloadsScreen({ navigation }) {
    const [queue, setQueue] = useState([]);
    const [downloadedTracks, setDownloadedTracks] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [selectedTracks, setSelectedTracks] = useState(new Set());
    const { playTrack } = usePlayer();

    const loadData = useCallback(async () => {
        setIsLoading(true);
        try {
            const [queueData, downloadedData] = await Promise.all([
                storage.getDownloadQueue(),
                storage.getDownloadedTracks()
            ]);
            setQueue(queueData);
            setDownloadedTracks(Object.values(downloadedData));
        } catch (e) {
            console.error("Failed to load downloads screen data:", e);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [loadData])
    );

    const handleProcessQueue = async () => {
        if (isProcessing || queue.length === 0) return;

        setIsProcessing(true);
        await DownloadManager.processQueue((updatedQueue) => {
            setQueue([...updatedQueue]);
        });
        
        await loadData();
        setIsProcessing(false);
        Toast.show({
            type: 'success',
            text1: 'Queue Processed',
            text2: 'Finished processing the download queue.',
            position: 'bottom',
            visibilityTime: 2000,
        });
    };

    const handleClearQueue = () => {
        Alert.alert(
            "Clear Queue",
            "Are you sure you want to remove all items from the download queue?",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Clear All", style: "destructive",
                    onPress: async () => {
                        await storage.updateDownloadQueue([]);
                        setQueue([]);
                    },
                },
            ]
        );
    };

    const toggleSelectionMode = () => {
        setIsSelectionMode(!isSelectionMode);
        setSelectedTracks(new Set());
    };

    const toggleTrackSelection = (trackId) => {
        const newSelection = new Set(selectedTracks);
        if (newSelection.has(trackId)) {
            newSelection.delete(trackId);
        } else {
            newSelection.add(trackId);
        }
        setSelectedTracks(newSelection);
    };

    const handleDeleteSelected = () => {
        Alert.alert(
            "Delete Songs",
            `Permanently delete ${selectedTracks.size} song(s) from your device?`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete", style: "destructive",
                    onPress: async () => {
                        try {
                            const allTracks = await storage.getDownloadedTracks();
                            const updatedTracks = { ...allTracks };
                            
                            // Remove selected tracks from storage
                            for (const trackId of selectedTracks) {
                                delete updatedTracks[trackId];
                            }
                            
                            await AsyncStorage.setItem('@Musox:trackDatabase', JSON.stringify(updatedTracks));
                            
                            // Update local state
                            setDownloadedTracks(Object.values(updatedTracks));
                            setIsSelectionMode(false);
                            setSelectedTracks(new Set());
                            
                            Toast.show({
                                type: 'success',
                                text1: 'Songs Deleted',
                                text2: `${selectedTracks.size} songs removed from device.`,
                                position: 'bottom',
                                visibilityTime: 2000,
                            });
                        } catch (error) {
                            console.error('Failed to delete tracks:', error);
                            Toast.show({
                                type: 'error',
                                text1: 'Delete Failed',
                                text2: 'Could not delete the selected songs.',
                                position: 'bottom',
                                visibilityTime: 3000,
                            });
                        }
                    },
                },
            ]
        );
    };
    
    const sections = [
        { title: `Download Queue`, data: queue, renderItem: ({ item }) => <QueueItem item={item} /> },
        { title: 'Completed', data: downloadedTracks, renderItem: ({ item }) => <TrackListItem 
            track={item} 
            onPress={() => {
                if (isSelectionMode) {
                    toggleTrackSelection(item.id);
                } else {
                    playTrack(item, downloadedTracks);
                }
            }}
            onLongPress={() => {
                if (!isSelectionMode) {
                    setIsSelectionMode(true);
                    toggleTrackSelection(item.id);
                }
            }}
            isSelectionMode={isSelectionMode}
            isSelected={selectedTracks.has(item.id)}
        /> }
    ].filter(s => s.data.length > 0);

    return (
        <SafeAreaView style={styles.screenContainer}>
            <View style={styles.header}>
                 <Text style={styles.headerTitle}>
                     {isSelectionMode ? `${selectedTracks.size} selected` : 'Downloads'}
                 </Text>
                 <View style={styles.headerActions}>
                     {isSelectionMode ? (
                         <>
                             {selectedTracks.size > 0 && (
                                 <TouchableOpacity onPress={handleDeleteSelected} style={styles.headerButton}>
                                     <Ionicons name="trash-outline" size={24} color={AppTheme.colors.notification} />
                                 </TouchableOpacity>
                             )}
                             <TouchableOpacity onPress={toggleSelectionMode} style={styles.headerButton}>
                                 <Ionicons name="close-circle-outline" size={26} color={AppTheme.colors.text} />
                             </TouchableOpacity>
                         </>
                     ) : (
                         <>
                             <TouchableOpacity 
                                style={[styles.processButton, (isProcessing || queue.length === 0) && styles.disabledButton]}
                                onPress={handleProcessQueue}
                                disabled={isProcessing || queue.length === 0}
                             >
                                {isProcessing ? (
                                    <ActivityIndicator color="#FFF" />
                                ) : (
                                    <>
                                     <Ionicons name="cloud-download-outline" size={20} color="#FFF" />
                                     <Text style={styles.processButtonText}>Process ({queue.length})</Text>
                                    </>
                                )}
                             </TouchableOpacity>
                             <TouchableOpacity onPress={toggleSelectionMode} style={styles.headerButton}>
                                 <Ionicons name="checkmark-circle-outline" size={24} color={AppTheme.colors.primary} />
                             </TouchableOpacity>
                         </>
                     )}
                 </View>
            </View>

            {isLoading ? (
                 <ActivityIndicator size="large" color={AppTheme.colors.primary} style={{ flex: 1 }} />
            ) : (
                <SectionList
                    sections={sections}
                    keyExtractor={(item, index) => item.id + index}
                    renderSectionHeader={({ section: { title, data } }) => (
                       <View style={styles.sectionHeaderContainer}>
                         <Text style={styles.sectionHeader}>{title}</Text>
                         {title.includes('Download Queue') && data.length > 0 && (
                             <TouchableOpacity onPress={handleClearQueue}>
                                 <Text style={styles.clearButtonText}>Clear All</Text>
                             </TouchableOpacity>
                         )}
                       </View>
                    )}
                    ListEmptyComponent={() => (
                        <View style={styles.emptyContainer}>
                            <Ionicons name="download-outline" size={80} color={AppTheme.colors.primary} />
                            <Text style={styles.emptyTitle}>No Downloads</Text>
                            <Text style={styles.emptySubtitle}>Queued and downloaded songs will appear here.</Text>
                        </View>
                    )}
                    contentContainerStyle={{ paddingBottom: 150 }}
                />
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    screenContainer: { flex: 1, backgroundColor: '#000000' },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 20,
        paddingBottom: 10,
        backgroundColor: '#000000',
    },
    headerTitle: { fontSize: 32, fontWeight: 'bold', color: '#FFFFFF' },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    headerButton: { padding: 4 },
    processButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: AppTheme.colors.primary,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 20,
        shadowColor: AppTheme.colors.primary,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
        elevation: 4,
    },
    processButtonText: { color: '#FFFFFF', fontWeight: 'bold', marginLeft: 8, fontSize: 14 },
    disabledButton: { backgroundColor: 'rgba(255,255,255,0.2)', shadowOpacity: 0 },
    sectionHeaderContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 20,
        paddingBottom: 10,
        backgroundColor: '#000000',
    },
    sectionHeader: { 
        fontSize: 22, 
        fontWeight: 'bold', 
        color: '#FFFFFF', 
    },
    clearButtonText: {
        color: AppTheme.colors.primary,
        fontSize: 14,
        fontWeight: '600',
    },
    queueItemContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        backgroundColor: 'rgba(255,255,255,0.08)',
        marginHorizontal: 16,
        borderRadius: 12,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
    },
    queueIcon: { marginRight: 12 },
    queueInfo: { flex: 1 },
    queueText: { color: '#FFFFFF', fontSize: 16, fontWeight: '500' },
    queueSubtext: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 2 },
    emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: '30%' },
    emptyTitle: { fontSize: 24, fontWeight: 'bold', color: '#FFFFFF', marginTop: 20 },
    emptySubtitle: { fontSize: 16, color: 'rgba(255,255,255,0.6)', marginTop: 8, textAlign: 'center', paddingHorizontal: 40 },
});
