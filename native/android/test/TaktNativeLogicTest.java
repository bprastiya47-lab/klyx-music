package __TAKT_PACKAGE__;

import java.io.File;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.Test;
import static org.junit.Assert.*;

/**
 * Pure JVM JUnit 4 tests for TAKT native playback error policy,
 * NewPipe exception classification, audio stream selector, and radio filter.
 */
public class TaktNativeLogicTest {

    // Lightweight exception subclasses mirroring NewPipeExtractor class names
    private static class ExtractionException extends Exception {
        ExtractionException(String msg) { super(msg); }
    }
    private static class ParsingException extends ExtractionException {
        ParsingException(String msg) { super(msg); }
    }
    private static class ContentNotAvailableException extends ParsingException {
        ContentNotAvailableException(String msg) { super(msg); }
    }
    private static class GeographicRestrictionException extends ContentNotAvailableException {
        GeographicRestrictionException(String msg) { super(msg); }
    }
    private static class AgeRestrictedContentException extends ContentNotAvailableException {
        AgeRestrictedContentException(String msg) { super(msg); }
    }
    private static class PrivateContentException extends ContentNotAvailableException {
        PrivateContentException(String msg) { super(msg); }
    }
    private static class PaidContentException extends ContentNotAvailableException {
        PaidContentException(String msg) { super(msg); }
    }
    private static class ReCaptchaException extends ExtractionException {
        ReCaptchaException(String msg) { super(msg); }
    }

    @Test
    public void testExceptionClassification() {
        assertEquals(ErrorKind.GEO_BLOCKED,
            ResolveException.classifyThrowable(new GeographicRestrictionException("geo")));
        assertEquals(ErrorKind.AGE_RESTRICTED,
            ResolveException.classifyThrowable(new AgeRestrictedContentException("age")));
        assertEquals(ErrorKind.REMOVED,
            ResolveException.classifyThrowable(new PrivateContentException("private")));
        assertEquals(ErrorKind.REMOVED,
            ResolveException.classifyThrowable(new PaidContentException("paid")));
        assertEquals(ErrorKind.REMOVED,
            ResolveException.classifyThrowable(new ContentNotAvailableException("gone")));
        assertEquals(ErrorKind.HTTP_FORBIDDEN_OR_GONE,
            ResolveException.classifyThrowable(new ReCaptchaException("429")));
        assertEquals(ErrorKind.EXTRACTOR_BROKEN,
            ResolveException.classifyThrowable(new ParsingException("parse")));
        assertEquals(ErrorKind.TIMEOUT,
            ResolveException.classifyThrowable(new SocketTimeoutException("read timed out")));
        assertEquals(ErrorKind.NETWORK,
            ResolveException.classifyThrowable(new UnknownHostException("no dns")));
    }

    @Test
    public void testPlaybackErrorPolicyRetryAndSkip() {
        // 403/410 on takt:// retries up to 2 times, then skips to next
        assertEquals(PlaybackErrorPolicy.Decision.RETRY_SAME,
            PlaybackErrorPolicy.decide(ErrorKind.HTTP_FORBIDDEN_OR_GONE, 0, 0, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.RETRY_SAME,
            PlaybackErrorPolicy.decide(ErrorKind.HTTP_FORBIDDEN_OR_GONE, 1, 0, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.SKIP_NEXT,
            PlaybackErrorPolicy.decide(ErrorKind.HTTP_FORBIDDEN_OR_GONE, 2, 0, true, true, true));

        // Non-retryable REMOVED / GEO_BLOCKED / AGE_RESTRICTED skips immediately
        assertEquals(PlaybackErrorPolicy.Decision.SKIP_NEXT,
            PlaybackErrorPolicy.decide(ErrorKind.REMOVED, 0, 0, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.SKIP_NEXT,
            PlaybackErrorPolicy.decide(ErrorKind.GEO_BLOCKED, 0, 0, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.SKIP_NEXT,
            PlaybackErrorPolicy.decide(ErrorKind.AGE_RESTRICTED, 0, 0, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.SKIP_NEXT,
            PlaybackErrorPolicy.decide(ErrorKind.EXTRACTOR_BROKEN, 0, 0, true, true, true));

        // End of queue with autoRadio=true -> extend then skip
        assertEquals(PlaybackErrorPolicy.Decision.EXTEND_QUEUE_THEN_SKIP,
            PlaybackErrorPolicy.decide(ErrorKind.REMOVED, 0, 0, false, true, true));

        // End of queue with autoRadio=false -> pause & keep session alive
        assertEquals(PlaybackErrorPolicy.Decision.PAUSE_KEEP_SESSION,
            PlaybackErrorPolicy.decide(ErrorKind.REMOVED, 0, 0, false, false, true));

        // 3 consecutive failures -> always PAUSE_KEEP_SESSION
        assertEquals(PlaybackErrorPolicy.Decision.PAUSE_KEEP_SESSION,
            PlaybackErrorPolicy.decide(ErrorKind.HTTP_FORBIDDEN_OR_GONE, 0, 3, true, true, true));
        assertEquals(PlaybackErrorPolicy.Decision.PAUSE_KEEP_SESSION,
            PlaybackErrorPolicy.decide(ErrorKind.REMOVED, 0, 3, true, true, true));

        // Network failure after retries exhausted pauses & keeps session (does not skip whole queue)
        assertEquals(PlaybackErrorPolicy.Decision.PAUSE_KEEP_SESSION,
            PlaybackErrorPolicy.decide(ErrorKind.NETWORK, 2, 0, true, true, true));
    }

    @Test
    public void testAudioStreamSelectorPrefersMp4AndBitrate() {
        List<AudioStreamSelector.Candidate> candidates = Arrays.asList(
            new AudioStreamSelector.Candidate("https://a/1.webm", 160, "audio/webm"),
            new AudioStreamSelector.Candidate("https://a/2.m4a", 64, "audio/mp4"),
            new AudioStreamSelector.Candidate("https://a/3.m4a", 128, "audio/mp4"),
            new AudioStreamSelector.Candidate("https://a/4.m4a", 256, "audio/mp4"),
            new AudioStreamSelector.Candidate("https://a/5.bad", 320, "video/3gpp")
        );

        assertEquals("https://a/3.m4a", AudioStreamSelector.selectBest(candidates, "normal").url);
        assertEquals("https://a/2.m4a", AudioStreamSelector.selectBest(candidates, "low").url);
        assertEquals("https://a/4.m4a", AudioStreamSelector.selectBest(candidates, "high").url);

        // Falls back to audio/webm when no mp4 is available
        List<AudioStreamSelector.Candidate> webmOnly = Collections.singletonList(
            new AudioStreamSelector.Candidate("https://a/1.webm", 128, "audio/webm")
        );
        assertEquals("https://a/1.webm", AudioStreamSelector.selectBest(webmOnly, "normal").url);

        // Expire parsing subtracts 5 minutes safety margin
        long now = 1_700_000_000_000L;
        long expireSec = 1_700_003_600L; // +1 hour
        long computed = AudioStreamSelector.computeExpiresAtMs(
            "https://rr1.googlevideo.com/videoplayback?expire=" + expireSec + "&itag=140",
            now
        );
        assertEquals(expireSec * 1000L - AudioStreamSelector.EXPIRE_SAFETY_MARGIN_MS, computed);
    }

    @Test
    public void testRadioFilterRules() {
        List<RadioFilter.Candidate> raw = Arrays.asList(
            new RadioFilter.Candidate("vidExisting1", "Dup Queue", "A", "", 200, false),
            new RadioFilter.Candidate("vidRecent01", "Dup Recent", "A", "", 200, false),
            new RadioFilter.Candidate("vidLive0001", "Live", "A", "", 200, true),
            new RadioFilter.Candidate("vidShort001", "Too Short", "A", "", 45, false),
            new RadioFilter.Candidate("vidLong0001", "Too Long", "A", "", 1000, false),
            new RadioFilter.Candidate("vidGood0001", "Good 1", "A", "", 180, false),
            new RadioFilter.Candidate("vidGood0001", "Good 1 Dup", "A", "", 180, false),
            new RadioFilter.Candidate("vidGood0002", "Good 2", "B", "", 240, false),
            new RadioFilter.Candidate("vidGood0003", "Good 3", "C", "", 300, false)
        );
        Set<String> existing = new HashSet<>(Collections.singletonList("vidExisting1"));
        Set<String> recent = new HashSet<>(Collections.singletonList("vidRecent01"));

        List<RadioFilter.Candidate> filtered = RadioFilter.filterCandidates(raw, existing, recent, 48, 50, 5);
        // Only 2 slots left before cap 50!
        assertEquals(2, filtered.size());
        assertEquals("vidGood0001", filtered.get(0).videoId);
        assertEquals("vidGood0002", filtered.get(1).videoId);

        assertEquals("dQw4w9WgXcQ", RadioFilter.extractVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5"));
        assertEquals("dQw4w9WgXcQ", RadioFilter.extractVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc"));

        // Seed-aware foreign language blocker: English Holiday seed MUST block Indian/Bollywood/Arabic/K-Pop
        List<RadioFilter.Candidate> mixed = Arrays.asList(
            new RadioFilter.Candidate("vidIndia001", "Kesariya (Full Video Song)", "Arijit Singh - T-Series", "", 260, false),
            new RadioFilter.Candidate("vidIndia002", "Jo Tum Mere Ho", "Anuv Jain", "", 240, false),
            new RadioFilter.Candidate("vidIndia003", "Heeriye", "Zee Music Company", "", 210, false),
            new RadioFilter.Candidate("vidIndia004", "तुम ही हो", "Hindi Romantic", "", 250, false),
            new RadioFilter.Candidate("vidArab0001", "Tamally Maak", "Amr Diab", "", 230, false),
            new RadioFilter.Candidate("vidEnOk0001", "Last Christmas", "Wham!", "", 262, false),
            new RadioFilter.Candidate("vidEnOk0002", "Snowman", "Sia", "", 165, false)
        );
        List<RadioFilter.Candidate> holidayFiltered = RadioFilter.filterCandidatesForSeed(
            "Merry Christmas Please Don't Go",
            "Bleachers",
            mixed,
            Collections.<String>emptySet(),
            Collections.<String>emptySet(),
            1,
            50,
            10
        );
        assertEquals(2, holidayFiltered.size());
        assertEquals("vidEnOk0001", holidayFiltered.get(0).videoId);
        assertEquals("vidEnOk0002", holidayFiltered.get(1).videoId);

        // Conversely, an Indian/Bollywood seed MUST keep Bollywood candidates and reject English/Arabic
        List<RadioFilter.Candidate> bollyFiltered = RadioFilter.filterCandidatesForSeed(
            "Tum Hi Ho",
            "Arijit Singh",
            mixed,
            Collections.<String>emptySet(),
            Collections.<String>emptySet(),
            1,
            50,
            10
        );
        assertEquals(4, bollyFiltered.size());
        assertEquals("vidIndia001", bollyFiltered.get(0).videoId);
    }

    @Test
    public void testUriSecurityValidatorBlocksTraversalHttpAndForeignContent() throws Exception {
        // S7/S11: Cleartext http:// and disallowed hosts must be rejected
        assertFalse(UriSecurityValidator.isAllowedHttpsStreamUrl("http://rr1.googlevideo.com/videoplayback", null));
        assertFalse(UriSecurityValidator.isAllowedHttpsStreamUrl("https://evil.example/audio.mp3", null));
        assertFalse(UriSecurityValidator.isAllowedHttpsStreamUrl("https://127.0.0.1/secret", null));
        assertFalse(UriSecurityValidator.isAllowedHttpsStreamUrl("https://user:pass@api.audius.co/v1/tracks/1/stream", null));
        assertTrue(UriSecurityValidator.isAllowedHttpsStreamUrl("https://rr1---sn-test.googlevideo.com/videoplayback", null));
        assertTrue(UriSecurityValidator.isAllowedHttpsStreamUrl("https://refourx.vercel.app/api/media-proxy?url=x", "refourx.vercel.app"));

        // S7: file:// allowed ONLY inside app private files dir; ../ traversal blocked
        File fakeFilesDir = new File(System.getProperty("java.io.tmpdir"), "takt-sec-test-" + System.nanoTime());
        File offlineDir = new File(fakeFilesDir, "offline");
        assertTrue(offlineDir.mkdirs());
        File validAudio = new File(offlineDir, "track1.audio");
        assertTrue(validAudio.createNewFile());
        try {
            assertTrue(UriSecurityValidator.isSafePrivateFileUri(validAudio.toURI().toString(), fakeFilesDir));
            String traversalUri = fakeFilesDir.toURI().toString() + "offline/../../etc/passwd";
            assertFalse(UriSecurityValidator.isSafePrivateFileUri(traversalUri, fakeFilesDir));
            assertFalse(UriSecurityValidator.isSafePrivateFileUri("file:///data/data/other.app/secret.db", fakeFilesDir));
        } finally {
            //noinspection ResultOfMethodCallIgnored
            validAudio.delete();
            //noinspection ResultOfMethodCallIgnored
            offlineDir.delete();
            //noinspection ResultOfMethodCallIgnored
            fakeFilesDir.delete();
        }

        // S7: content:// allowed ONLY for TAKT's own FileProvider authority
        String ownAuthority = "id.my.ohternyatapedia.takt.fileprovider";
        assertTrue(UriSecurityValidator.isSafeOwnFileProviderUri("content://" + ownAuthority + "/offline/a.audio", ownAuthority));
        assertFalse(UriSecurityValidator.isSafeOwnFileProviderUri("content://com.android.contacts/contacts", ownAuthority));
    }

    @Test
    public void testTaktVaultValidator() {
        assertTrue(TaktVaultValidator.isAllowedProvider("supabase"));
        assertTrue(TaktVaultValidator.isAllowedProvider("google"));
        assertTrue(TaktVaultValidator.isAllowedProvider("spotify"));
        assertTrue(TaktVaultValidator.isAllowedProvider("pkce_pending"));
        assertFalse(TaktVaultValidator.isAllowedProvider(null));
        assertFalse(TaktVaultValidator.isAllowedProvider(""));
        assertFalse(TaktVaultValidator.isAllowedProvider("../evil"));
        assertFalse(TaktVaultValidator.isAllowedProvider("admin"));

        assertTrue(TaktVaultValidator.isValidJsonPayload("{\"accessToken\":\"abc\"}"));
        assertFalse(TaktVaultValidator.isValidJsonPayload(null));
        assertFalse(TaktVaultValidator.isValidJsonPayload(""));
        StringBuilder oversized = new StringBuilder();
        for (int i = 0; i <= TaktVaultValidator.MAX_JSON_LENGTH; i++) {
            oversized.append('a');
        }
        assertFalse(TaktVaultValidator.isValidJsonPayload(oversized.toString()));
    }

    @Test
    public void testTaktBoostMapperAndOriginGuard() {
        assertEquals(100, TaktBoostMapper.clampPercent(50));
        assertEquals(100, TaktBoostMapper.clampPercent(100));
        assertEquals(250, TaktBoostMapper.clampPercent(250));
        assertEquals(400, TaktBoostMapper.clampPercent(600));

        assertEquals(0, TaktBoostMapper.percentToMillibels(100));
        assertEquals(602, TaktBoostMapper.percentToMillibels(200));
        assertEquals(954, TaktBoostMapper.percentToMillibels(300));
        assertEquals(1200, TaktBoostMapper.percentToMillibels(400));
        assertEquals(1200, TaktBoostMapper.percentToMillibels(500));

        assertTrue(TaktBoostMapper.isAllowedCapacitorOrigin("https://localhost"));
        assertTrue(TaktBoostMapper.isAllowedCapacitorOrigin("https://localhost/"));
        assertTrue(TaktBoostMapper.isAllowedCapacitorOrigin("capacitor://localhost"));
        assertFalse(TaktBoostMapper.isAllowedCapacitorOrigin("https://localhost.evil.com"));
        assertFalse(TaktBoostMapper.isAllowedCapacitorOrigin("https://example.com"));
        assertFalse(TaktBoostMapper.isAllowedCapacitorOrigin(null));
    }

    @Test
    public void testOfflineCachePolicyLimitsAndLruEviction() {
        // Safe cache limit clamping & free-space quarter cap
        assertEquals(
            OfflineCachePolicy.MIN_CACHE_LIMIT_BYTES,
            OfflineCachePolicy.computeSafeCacheLimitBytes(1024L, 10L * 1024L * 1024L * 1024L)
        );
        assertEquals(
            OfflineCachePolicy.MAX_CACHE_LIMIT_BYTES,
            OfflineCachePolicy.computeSafeCacheLimitBytes(99L * 1024L * 1024L * 1024L, 100L * 1024L * 1024L * 1024L)
        );
        long free400Mb = 400L * 1024L * 1024L;
        assertEquals(
            100L * 1024L * 1024L,
            OfflineCachePolicy.computeSafeCacheLimitBytes(512L * 1024L * 1024L, free400Mb)
        );

        // LRU eviction: pinned items never evicted; oldest unpinned evicted first until total <= budget
        List<OfflineCachePolicy.CacheEntry> entries = Arrays.asList(
            new OfflineCachePolicy.CacheEntry("pinned_old", 40L, 100L, true),
            new OfflineCachePolicy.CacheEntry("old_a", 30L, 200L, false),
            new OfflineCachePolicy.CacheEntry("mid_b", 35L, 300L, false),
            new OfflineCachePolicy.CacheEntry("new_c", 25L, 400L, false)
        );
        // Total = 130, budget = 70 -> need to free 60 -> evict old_a (30) + mid_b (35) = 65 freed -> remaining 65 <= 70
        List<String> evicted = OfflineCachePolicy.planEviction(entries, 70L);
        assertEquals(2, evicted.size());
        assertEquals("old_a", evicted.get(0));
        assertEquals("mid_b", evicted.get(1));

        // Filename sanitization blocks path traversal and dot-prefix hiding
        assertEquals("abc_123.mp3", OfflineCachePolicy.sanitizeSafeFilename("../abc/123", ".MP3"));
        assertEquals("track.audio", OfflineCachePolicy.sanitizeSafeFilename("...", ""));

        // Incoming ACTION_VIEW / ACTION_SEND audio validation
        assertTrue(OfflineCachePolicy.isAllowedIncomingAudioMime("audio/mpeg"));
        assertTrue(OfflineCachePolicy.isAllowedIncomingAudioMime("audio/flac"));
        assertTrue(OfflineCachePolicy.isAllowedIncomingAudioMime("application/ogg"));
        assertFalse(OfflineCachePolicy.isAllowedIncomingAudioMime("text/html"));
        assertFalse(OfflineCachePolicy.isAllowedIncomingAudioMime("application/vnd.android.package-archive"));
        assertTrue(OfflineCachePolicy.isAllowedIncomingAudioUriScheme("content"));
        assertTrue(OfflineCachePolicy.isAllowedIncomingAudioUriScheme("file"));
        assertFalse(OfflineCachePolicy.isAllowedIncomingAudioUriScheme("javascript"));
        assertFalse(OfflineCachePolicy.isAllowedIncomingAudioUriScheme("http"));
    }
}
