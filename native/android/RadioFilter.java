package __TAKT_PACKAGE__;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Pure Java candidate filter for native Auto-Radio queue extension.
 * Enforces duration bounds (60s-15m), non-live streams, deduplication against
 * active queue & recently played history, hard cap on auto-queue size (50),
 * and strict seed-aware language/script/genre blocking (blocks non-relevant
 * foreign languages such as Indian/Bollywood, Arabic, K-Pop, J-Pop, Mandopop,
 * Thai, Vietnamese, Cyrillic, Latin, Afrobeats unless the seed matches them).
 */
public final class RadioFilter {
    public static final long MIN_DURATION_SEC = 60L;
    public static final long MAX_DURATION_SEC = 15L * 60L;
    public static final long STRICT_SEED_MAX_DURATION_SEC = 7L * 60L;
    public static final int MAX_AUTO_QUEUE_SIZE = 50;

    private static final Pattern INDIA_SCRIPT_PATTERN = Pattern.compile("[\\u0900-\\u0dff]");
    private static final Pattern KPOP_PATTERN = Pattern.compile(
        "[\\uac00-\\ud7af]|\\b(k-?pop|bts|blackpink|newjeans|aespa|twice|stray\\s*kids|seventeen|ive|le\\s*sserafim|jungkook|korean)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern JPOP_PATTERN = Pattern.compile(
        "[\\u3040-\\u30ff]|\\b(j-?pop|city\\s*pop|anime|yoasobi|fujii\\s*kaze|vaundy|kenshi\\s*yonezu|radwimps|aimyon|official\\s*hige\\s*dandism)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MANDOPOP_PATTERN = Pattern.compile(
        "[\\u4e00-\\u9fff]|\\b(mandopop|cantopop|c-?pop|jay\\s*chou|jj\\s*lin|eason\\s*chan|eric\\s*chou)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ARABIC_PATTERN = Pattern.compile(
        "[\\u0600-\\u06ff]|\\b(arabic|khaleeji|amr\\s*diab|nancy\\s*ajram|elissa|sherine|habibi|tamer\\s*hosny|saad\\s*lamjarred)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern THAI_PATTERN = Pattern.compile("[\\u0e00-\\u0e7f]|\\b(t-?pop|thai\\s*pop|gmm\\s*grammy)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern VIET_PATTERN = Pattern.compile("[\\u0102\\u0103\\u0110\\u0111\\u01a0\\u01a1\\u01af\\u01b0\\u1ea0-\\u1ef9]|\\b(v-?pop|nhac\\s*tre)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CYRILLIC_PATTERN = Pattern.compile("[\\u0400-\\u04ff]");
    private static final Pattern LATIN_PATTERN = Pattern.compile(
        "\\b(reggaeton|latin\\s*pop|bad\\s*bunny|karol\\s*g|shakira|maluma|j\\s*balvin|feid|peso\\s*pluma|rauw\\s*alejandro|daddy\\s*yankee|ozuna)\\b",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern AFRO_PATTERN = Pattern.compile(
        "\\b(afrobeats|amapiano|burna\\s*boy|wizkid|davido|rema|tems|asake|ayra\\s*starr|ckay|tyla)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern INDIA_LABELS_ARTISTS_STRONG = Pattern.compile(
        "\\b(bollywood|tollywood|kollywood|mollywood|hindi|punjabi|bhojpuri|haryanvi|tamil|telugu|malayalam|kannada|marathi|gujarati|bengali|bhangra|qawwali|ghazal|bhajan|indi-?pop|"
        + "t-?series|zee\\s*music|sony\\s*music\\s*india|sony\\s*music\\s*south|yrf|yash\\s*raj|tips\\s*official|tips\\s*music|saregama|speed\\s*records|desi\\s*music\\s*factory|white\\s*hill\\s*music|aditya\\s*music|lahari\\s*music|think\\s*music\\s*india|junglee\\s*music|eros\\s*now|vyrl\\s*originals|full\\s*video\\s*song|lyrical\\s*video\\s*song|"
        + "arijit\\s*singh|pritam|atif\\s*aslam|neha\\s*kakkar|shreya\\s*ghoshal|a\\.?\\s*r\\.?\\s*rahman|badshah|diljit\\s*dosanjh|ap\\s*dhillon|shubh|karan\\s*aujla|sidhu\\s*moose\\s*wala|anuv\\s*jain|jubin\\s*nautiyal|darshan\\s*raval|armaan\\s*malik|vishal\\s*mishra|sonu\\s*nigam|udit\\s*narayan|alka\\s*yagnik|lata\\s*mangeshkar|kishore\\s*kumar|mohit\\s*chauhan|rahat\\s*fateh\\s*ali\\s*khan|sunidhi\\s*chauhan|b\\s*praak|guru\\s*randhawa|honey\\s*singh|anirudh|sid\\s*sriram|prateek\\s*kuhad|tanishk\\s*bagchi|mithoon|amit\\s*trivedi|stebin\\s*ben|tulsi\\s*kumar|himesh\\s*reshammiya|harrdy\\s*sandhu|jass\\s*manak|talwiinder|hanumankind|ali\\s*sethi|shae\\s*gill|"
        + "kesariya|tum\\s*hi\\s*ho|jo\\s*tum\\s*mere\\s*ho|tera\\s*hone\\s*laga|tera\\s*ban\\s*jaunga|apna\\s*bana\\s*le|raataan\\s*lambiyan|raatan\\s*lambiyan|heeriye|chaleya|satranga|ve\\s*kamleya|pehle\\s*bhi\\s*main|o\\s*maahi|sajni\\s*re|tauba\\s*tauba|husn|pasoori|channa\\s*mereya|gerua|kalank|shayad|hawayein|khairiyat|bekhayali|chaiyya\\s*chaiyya|sadi\\s*gali|patola|dilwale|dilbar|naatu\\s*naatu|oo\\s*antava|ishq|pyaar|pyar|mohabbat|zindagi|khuda|rabba|yaara|humsafar|baarish|khamoshiyan|deewana|deewani|bewafa|saathiya|mahiya|sohniye|aankhein|khwab|alvida|brown\\s*munde|hass\\s*hass|jatt|kudi|raabta|galliyan|samjhawan|kala\\s*chashma|chammak\\s*challo|teri\\s*mitti)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern INDIA_ROMANIZED_TOKENS = Pattern.compile(
        "\\b(tera|tere|teri|mera|mere|meri|tum|tumhe|tumko|tujhe|tujhse|mujhe|mujhse|dil|hain|nahi|nahin|kyun|kya|mein|hum|yaar|jaan|jaana|phir|bhi|kabhi|apna|apne|apni|kuch|abhi|raat|naina|saath|hoon|karna|lagta|laga|gaya|gayi|aaya|aayi|dekha|baatein|dosti|khushi|dard|aansu|rooh|waqt|lamhe|hamesha|sirf|yeh|woh|kaise|kitna|bahut|thoda|chhod|sanam|piya|sajni|maahi)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern INDO_OR_JAWA_PATTERN = Pattern.compile(
        "\\b(indonesia|lagu\\s*indo|pop\\s*indo|dangdut|koplo|campursari|mengkane|jedag\\s*jedug|musik\\s*timur|denny\\s*caknan|happy\\s*asmara|ndarboy|guyon\\s*waton|gilga|rhoma\\s*irama|mansyur\\s*s|evie\\s*tamala|lyodra|bernadya|mahalini|tulus|hindia|nadin\\s*amizah|juicy\\s*luicy|sal\\s*priadi|sheila\\s*on\\s*7|dewa\\s*19|noah|galau|sedih|patah\\s*hati|rindu|terakhir|cinta|hatiku|kekasih|tresno|kangen|rungkad|klebus|bojo|cundamani|mendung\\s*tanpo\\s*udan)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern SPAM_COMPILATION_PATTERN = Pattern.compile(
        "(full\\s*album|nonstop|non[\\s-]*stop|1\\s*jam|2\\s*jam|1\\s*hour|2\\s*hours|jukebox|compilation|kompilasi|megamix|kumpulan\\s*lagu|\\bplaylist\\b|best\\s*(?:of|songs?\\s*of)\\s*20\\d\\d|\\btop\\s*\\d{1,3}\\b)",
        Pattern.CASE_INSENSITIVE
    );

    private static final Set<String> ISOLATED_FOREIGN_BUCKETS = new HashSet<>(
        Arrays.asList("india", "kpop", "jpop", "mandopop", "arabic", "thai", "vietnamese", "cyrillic", "latin", "afrobeats")
    );

    public static final class Candidate {
        public final String videoId;
        public final String title;
        public final String artist;
        public final String artworkUrl;
        public final long durationSec;
        public final boolean isLive;

        public Candidate(
            String videoId,
            String title,
            String artist,
            String artworkUrl,
            long durationSec,
            boolean isLive
        ) {
            this.videoId = videoId;
            this.title = title;
            this.artist = artist;
            this.artworkUrl = artworkUrl;
            this.durationSec = durationSec;
            this.isLive = isLive;
        }
    }

    private RadioFilter() {}

    public static String detectLanguageBucket(String title, String artist) {
        String combined = ((title != null ? title : "") + " " + (artist != null ? artist : "")).trim();
        if (combined.isEmpty()) return "en";

        if (INDIA_SCRIPT_PATTERN.matcher(combined).find()
            || INDIA_LABELS_ARTISTS_STRONG.matcher(combined).find()) {
            return "india";
        }
        Matcher tokMatcher = INDIA_ROMANIZED_TOKENS.matcher(combined);
        Set<String> uniqueHindiTokens = new HashSet<>();
        while (tokMatcher.find()) {
            uniqueHindiTokens.add(tokMatcher.group(1).toLowerCase(Locale.US));
            if (uniqueHindiTokens.size() >= 2) {
                return "india";
            }
        }

        if (KPOP_PATTERN.matcher(combined).find()) return "kpop";
        if (JPOP_PATTERN.matcher(combined).find()) return "jpop";
        if (MANDOPOP_PATTERN.matcher(combined).find()) return "mandopop";
        if (ARABIC_PATTERN.matcher(combined).find()) return "arabic";
        if (THAI_PATTERN.matcher(combined).find()) return "thai";
        if (VIET_PATTERN.matcher(combined).find()) return "vietnamese";
        if (CYRILLIC_PATTERN.matcher(combined).find()) return "cyrillic";
        if (LATIN_PATTERN.matcher(combined).find()) return "latin";
        if (AFRO_PATTERN.matcher(combined).find()) return "afrobeats";
        if (INDO_OR_JAWA_PATTERN.matcher(combined).find()) return "id";
        return "en";
    }

    public static boolean isSeedLanguageCompatible(
        String seedTitle,
        String seedArtist,
        String candTitle,
        String candArtist
    ) {
        String seedBucket = detectLanguageBucket(seedTitle, seedArtist);
        String candBucket = detectLanguageBucket(candTitle, candArtist);
        if (seedBucket.equals(candBucket)) return true;

        // Hard foreign-language blocker: isolated foreign languages NEVER enter unless seed matches them
        if (ISOLATED_FOREIGN_BUCKETS.contains(seedBucket) || ISOLATED_FOREIGN_BUCKETS.contains(candBucket)) {
            return false;
        }
        // Keep English and Indonesian separate
        return false;
    }

    public static List<Candidate> filterCandidates(
        List<Candidate> raw,
        Set<String> existingVideoIds,
        Set<String> recentlyPlayedIds,
        int currentQueueSize,
        int maxQueueSize,
        int maxToAdd
    ) {
        return filterCandidatesInternal(
            null,
            null,
            raw,
            existingVideoIds,
            recentlyPlayedIds,
            currentQueueSize,
            maxQueueSize,
            maxToAdd,
            false
        );
    }

    public static List<Candidate> filterCandidatesForSeed(
        String seedTitle,
        String seedArtist,
        List<Candidate> raw,
        Set<String> existingVideoIds,
        Set<String> recentlyPlayedIds,
        int currentQueueSize,
        int maxQueueSize,
        int maxToAdd
    ) {
        return filterCandidatesInternal(
            seedTitle,
            seedArtist,
            raw,
            existingVideoIds,
            recentlyPlayedIds,
            currentQueueSize,
            maxQueueSize,
            maxToAdd,
            true
        );
    }

    private static List<Candidate> filterCandidatesInternal(
        String seedTitle,
        String seedArtist,
        List<Candidate> raw,
        Set<String> existingVideoIds,
        Set<String> recentlyPlayedIds,
        int currentQueueSize,
        int maxQueueSize,
        int maxToAdd,
        boolean enforceSeedLanguage
    ) {
        List<Candidate> out = new ArrayList<>();
        if (raw == null || raw.isEmpty() || maxToAdd <= 0) {
            return out;
        }
        int effectiveMaxQueue = maxQueueSize > 0 ? maxQueueSize : MAX_AUTO_QUEUE_SIZE;
        int remainingSlots = effectiveMaxQueue - Math.max(0, currentQueueSize);
        if (remainingSlots <= 0) {
            return out;
        }
        int limit = Math.min(maxToAdd, remainingSlots);
        long maxDur = enforceSeedLanguage ? STRICT_SEED_MAX_DURATION_SEC : MAX_DURATION_SEC;

        Set<String> seen = new HashSet<>();
        if (existingVideoIds != null) {
            seen.addAll(existingVideoIds);
        }
        if (recentlyPlayedIds != null) {
            seen.addAll(recentlyPlayedIds);
        }

        for (Candidate c : raw) {
            if (out.size() >= limit) break;
            if (c == null || c.videoId == null) continue;
            String vid = c.videoId.trim();
            if (vid.isEmpty() || seen.contains(vid)) continue;
            if (c.isLive) continue;
            if (c.durationSec < MIN_DURATION_SEC || c.durationSec > maxDur) continue;
            if (enforceSeedLanguage) {
                String combined = ((c.title != null ? c.title : "") + " " + (c.artist != null ? c.artist : ""));
                if (SPAM_COMPILATION_PATTERN.matcher(combined).find()) continue;
                if (!isSeedLanguageCompatible(seedTitle, seedArtist, c.title, c.artist)) continue;
            }

            seen.add(vid);
            out.add(c);
        }
        return out;
    }

    /**
     * Extracts YouTube 11-char videoId from a watch/short/embed URL or raw videoId string.
     */
    public static String extractVideoId(String urlOrId) {
        if (urlOrId == null) return null;
        String trimmed = urlOrId.trim();
        if (trimmed.isEmpty()) return null;
        if (trimmed.matches("^[A-Za-z0-9_-]{11}$")) {
            return trimmed;
        }
        int vIdx = trimmed.indexOf("v=");
        if (vIdx >= 0) {
            String rest = trimmed.substring(vIdx + 2);
            int amp = rest.indexOf('&');
            if (amp >= 0) rest = rest.substring(0, amp);
            int hash = rest.indexOf('#');
            if (hash >= 0) rest = rest.substring(0, hash);
            if (rest.matches("^[A-Za-z0-9_-]{11}$")) return rest;
        }
        int shortIdx = trimmed.indexOf("youtu.be/");
        if (shortIdx >= 0) {
            String rest = trimmed.substring(shortIdx + "youtu.be/".length());
            int q = rest.indexOf('?');
            if (q >= 0) rest = rest.substring(0, q);
            if (rest.matches("^[A-Za-z0-9_-]{11}$")) return rest;
        }
        return null;
    }
}
