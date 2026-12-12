package __TAKT_PACKAGE__;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * Android Auto MediaLibraryService providing a safe, browsable music tree
 * (Favorit, Playlist, Offline Deck) for Android Auto & MediaBrowser clients.
 */
@OptIn(markerClass = UnstableApi.class)
public class ReFourXMediaLibraryService extends MediaLibraryService {
    private static final String TAG = "ReFourX-Auto";

    public static final String NODE_ROOT = "rfx_root";
    public static final String NODE_FAVORITES = "rfx_favorites";
    public static final String NODE_PLAYLISTS = "rfx_playlists";
    public static final String NODE_OFFLINE = "rfx_offline";

    private ExoPlayer autoPlayer;
    private MediaLibrarySession librarySession;

    private final MediaLibrarySession.Callback libraryCallback = new MediaLibrarySession.Callback() {
        @NonNull
        @Override
        public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @Nullable LibraryParams params
        ) {
            MediaItem rootItem = new MediaItem.Builder()
                .setMediaId(NODE_ROOT)
                .setMediaMetadata(
                    new MediaMetadata.Builder()
                        .setTitle("ReFourX Music")
                        .setIsBrowsable(true)
                        .setIsPlayable(false)
                        .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
                        .build()
                )
                .build();
            return Futures.immediateFuture(LibraryResult.ofItem(rootItem, params));
        }

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @NonNull String parentId,
            int page,
            int pageSize,
            @Nullable LibraryParams params
        ) {
            List<MediaItem> children = new ArrayList<>();
            if (NODE_ROOT.equals(parentId)) {
                children.add(buildFolder(NODE_FAVORITES, "Favorit", "Lagu favorit & terakhir diputar"));
                children.add(buildFolder(NODE_PLAYLISTS, "Playlist", "Antrean & koleksi pilihan"));
                children.add(buildFolder(NODE_OFFLINE, "Offline Deck", "Lagu tersimpan di perangkat"));
            } else if (NODE_OFFLINE.equals(parentId)) {
                children.addAll(loadOfflineItems());
            } else if (NODE_FAVORITES.equals(parentId) || NODE_PLAYLISTS.equals(parentId)) {
                children.addAll(loadSavedQueueItems());
            }
            return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.copyOf(children), params));
        }

        @NonNull
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(
            @NonNull MediaSession mediaSession,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull List<MediaItem> mediaItems
        ) {
            List<MediaItem> resolved = new ArrayList<>();
            for (MediaItem item : mediaItems) {
                if (item.localConfiguration != null) {
                    resolved.add(item);
                    continue;
                }
                if (item.mediaId.startsWith("offline:")) {
                    String fileName = item.mediaId.substring("offline:".length());
                    File f = new File(new File(getFilesDir(), "offline"), fileName);
                    if (f.exists()) {
                        resolved.add(
                            item.buildUpon()
                                .setUri(Uri.fromFile(f))
                                .build()
                        );
                        continue;
                    }
                }
                resolved.add(item);
            }
            return Futures.immediateFuture(resolved);
        }
    };

    private MediaItem buildFolder(String id, String title, String subtitle) {
        return new MediaItem.Builder()
            .setMediaId(id)
            .setMediaMetadata(
                new MediaMetadata.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setIsBrowsable(true)
                    .setIsPlayable(false)
                    .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_PLAYLISTS)
                    .build()
            )
            .build();
    }

    private List<MediaItem> loadSavedQueueItems() {
        List<MediaItem> out = new ArrayList<>();
        try {
            TaktPlaybackStore.SavedState saved = TaktPlaybackStore.restore(this);
            if (saved != null && saved.items != null) {
                int limit = Math.min(saved.items.size(), 40);
                for (int i = 0; i < limit; i++) {
                    MediaItem src = saved.items.get(i);
                    MediaMetadata meta = src.mediaMetadata != null
                        ? src.mediaMetadata.buildUpon().setIsBrowsable(false).setIsPlayable(true).build()
                        : new MediaMetadata.Builder()
                            .setTitle("Track " + (i + 1))
                            .setIsBrowsable(false)
                            .setIsPlayable(true)
                            .build();
                    out.add(src.buildUpon().setMediaMetadata(meta).build());
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed loading saved queue items for Android Auto", t);
        }
        return out;
    }

    private List<MediaItem> loadOfflineItems() {
        List<MediaItem> out = new ArrayList<>();
        try {
            File dir = new File(getFilesDir(), "offline");
            File[] files = dir.exists() ? dir.listFiles() : null;
            if (files == null) return out;
            for (File f : files) {
                if (f == null || !f.isFile() || f.length() <= 0 || f.getName().endsWith(".tmp")) continue;
                String baseName = f.getName().replaceAll("\\.[a-zA-Z0-9]+$", "").replace('_', ' ');
                out.add(
                    new MediaItem.Builder()
                        .setMediaId("offline:" + f.getName())
                        .setUri(Uri.fromFile(f))
                        .setMediaMetadata(
                            new MediaMetadata.Builder()
                                .setTitle(baseName.isEmpty() ? "Offline Track" : baseName)
                                .setArtist("ReFourX Offline")
                                .setIsBrowsable(false)
                                .setIsPlayable(true)
                                .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
                                .build()
                        )
                        .build()
                );
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed scanning offline items for Android Auto", t);
        }
        return out;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();
        autoPlayer = new ExoPlayer.Builder(this)
            .setAudioAttributes(attrs, true)
            .setHandleAudioBecomingNoisy(true)
            .build();
        librarySession = new MediaLibrarySession.Builder(this, autoPlayer, libraryCallback)
            .setId("refourx-auto-library")
            .build();
    }

    @Nullable
    @Override
    public MediaLibrarySession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return librarySession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        if (autoPlayer == null || !autoPlayer.getPlayWhenReady()) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        if (librarySession != null) {
            librarySession.release();
            librarySession = null;
        }
        if (autoPlayer != null) {
            autoPlayer.release();
            autoPlayer = null;
        }
        super.onDestroy();
    }
}
