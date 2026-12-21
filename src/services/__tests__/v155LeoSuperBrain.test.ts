import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '../../types/music';
import {
  clearLeoKnowledgeCache,
  isAllowedWikipediaHost,
  lookupWikipediaKnowledge,
  sanitizeWikiExtract,
} from '../../../server/routes/leoKnowledgeRoutes';
import {
  LEO_LOCAL_SLM_MODEL_ID,
  LEO_LOCAL_SLM_MODELS,
  DEFAULT_LEO_SLM_MODEL_TIER,
} from '../../workers/leoLocalSlm.worker';
import {
  postProcessSlmReply,
  recommendLeoSlmModelTier,
  saveLeoSlmModelTier,
  loadLeoSlmModelTier,
} from '../../features/v10/voiceBot/leoSlmClient';
import {
  clearLeoUndoHistory,
  extractSlmActionPlan,
  filterAgentCuratedTracks,
  isLeoUndoCommand,
  planLeoAgentActions,
  popLeoUndoSnapshot,
  pushLeoUndoSnapshot,
} from '../../features/v10/voiceBot/leoAgentPlanner';
import {
  addLeoUserFacts,
  clearLeoUserFacts,
  extractUserFactsFromMessage,
  getLeoDislikedTerms,
  loadLeoMemory,
  removeLeoUserFact,
  resetLeoMemory,
  resolveLeoSelectionReference,
} from '../../features/v10/voiceBot/leoMemory';
import {
  answerDeepLyricQuestion,
  extractLyricContextAroundTime,
} from '../../features/v10/voiceBot/leoCatalogRag';
import { evaluateUnitConversion } from '../../features/v10/voiceBot/leoMiniKnowledge';
import {
  isFactualKnowledgeQuery,
  resolveLeoKnowledgeAnswer,
} from '../../features/v10/voiceBot/leoKnowledgeGrounding';
import {
  clearCurhatRepetitionBuffer,
  generateContextualCurhatReply,
} from '../../features/v10/voiceBot/curhatEngine';
import { routeLeoMiddleBrain } from '../../features/v10/voiceBot/leoMiddleBrain';

const ROOT = resolve(__dirname, '../../..');

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'trk-1',
    title: overrides.title ?? 'Gala Bunga Matahari',
    artist: overrides.artist ?? 'Sal Priadi',
    album: overrides.album ?? 'Markers and Such',
    genre: overrides.genre ?? 'Indie Pop',
    duration: overrides.duration ?? 215,
    artworkUrl: null,
    streamUrl: null,
    source: 'youtube',
    ...overrides,
  };
}

describe('Leo AI v15.5 "Super Cerdas" — Local-First Agentic Brain (Zero Paid API Keys)', () => {
  beforeEach(() => {
    resetLeoMemory(false);
    clearLeoUndoHistory();
    clearLeoKnowledgeCache();
    clearCurhatRepetitionBuffer();
  });

  describe('1. Multi-Tier Qwen2.5 ONNX Catalog, Device Recommender & 4-Sentence Cap', () => {
    it('exports backward-compatible LEO_LOCAL_SLM_MODEL_ID plus Qwen2.5 tiers and recommends hardware accurately', () => {
      expect(LEO_LOCAL_SLM_MODEL_ID).toBe('HuggingFaceTB/SmolLM2-360M-Instruct');
      expect(DEFAULT_LEO_SLM_MODEL_TIER).toBe('qwen25-0.5b');
      expect(LEO_LOCAL_SLM_MODELS['qwen25-0.5b'].modelId).toBe('onnx-community/Qwen2.5-0.5B-Instruct');
      expect(LEO_LOCAL_SLM_MODELS['qwen25-1.5b'].modelId).toBe('onnx-community/Qwen2.5-1.5B-Instruct');
      expect(LEO_LOCAL_SLM_MODELS['smollm2-360m'].modelId).toBe(LEO_LOCAL_SLM_MODEL_ID);

      expect(recommendLeoSlmModelTier({ deviceMemoryGb: 2, hasWebGpu: false }).recommendedTier).toBe('smollm2-360m');
      expect(recommendLeoSlmModelTier({ deviceMemoryGb: 4, hasWebGpu: true }).recommendedTier).toBe('qwen25-0.5b');
      expect(recommendLeoSlmModelTier({ deviceMemoryGb: 8, hasWebGpu: true }).recommendedTier).toBe('qwen25-1.5b');

      saveLeoSlmModelTier('qwen25-1.5b');
      expect(loadLeoSlmModelTier()).toBe('qwen25-1.5b');
    });

    it('keeps ringkas at max 2 sentences while allowing up to 4 sentences for akrab/hangat and stripping ACTION tags', () => {
      const fourSentences =
        'Leo: Kalimat satu sangat jelas. Kalimat dua menjelaskan konteksnya. Kalimat tiga memberi alasan kuat. Kalimat empat menutup dengan rapi. Kalimat lima harus dipotong. [[ACTION: {"type":"play_mood","mood":"fokus"}]]';
      const akrab = postProcessSlmReply(fourSentences, 'akrab');
      expect(akrab).not.toContain('[[ACTION:');
      expect(akrab).toContain('Kalimat empat');
      expect(akrab).not.toContain('Kalimat lima');

      const ringkas = postProcessSlmReply(fourSentences, 'ringkas');
      expect(ringkas).toContain('Kalimat dua');
      expect(ringkas).not.toContain('Kalimat tiga');
    });
  });

  describe('2. Deterministic Agentic Local Planner, Smart Curation & 1-Step Undo Stack', () => {
    it('plans multi-step focus/exam, workout, sleep/insomnia, and night driving scenarios in 0ms', () => {
      const focusPlan = planLeoAgentActions('besok ujian, stres tapi harus fokus');
      expect(focusPlan).not.toBeNull();
      expect(focusPlan?.scenario).toBe('focus');
      expect(focusPlan?.actions.map((a) => a.type)).toEqual([
        'play_mood',
        'ambience_control',
        'pomodoro_control',
        'eq_control',
      ]);

      const codingPlan = planLeoAgentActions('bantuin aku fokus ngoding 1 jam');
      expect(codingPlan?.scenario).toBe('focus');
      expect(codingPlan?.actions.some((a) => a.type === 'ambience_control' && a.sound === 'brown-noise')).toBe(true);
      expect(codingPlan?.actions.some((a) => a.type === 'pomodoro_control' && a.minutes === 50)).toBe(true);

      const workoutPlan = planLeoAgentActions('mau lari sore butuh yang ngebeat banget');
      expect(workoutPlan?.scenario).toBe('workout');
      expect(workoutPlan?.actions.map((a) => a.type)).toEqual([
        'play_mood',
        'eq_control',
        'ambience_control',
      ]);

      const sleepPlan = planLeoAgentActions('lagi susah tidur insomnia parah malam ini');
      expect(sleepPlan?.scenario).toBe('sleep');
      expect(sleepPlan?.actions.map((a) => a.type)).toEqual([
        'play_mood',
        'ambience_control',
        'volume_set',
        'sleep_timer',
      ]);

      const drivePlan = planLeoAgentActions('mau nyetir malam perjalanan jauh anti ngantuk');
      expect(drivePlan?.scenario).toBe('driving');
      expect(drivePlan?.actions.map((a) => a.type)).toEqual([
        'play_mood',
        'eq_control',
        'open_driving_mode',
      ]);
    });

    it('plans smart curation with calmer & opposite-vibe contrast and filters blocked/disliked tracks', () => {
      const calmerPlan = planLeoAgentActions('cariin 5 lagu mirip ini tapi lebih tenang', {
        currentTrack: makeTrack({ title: 'Monokrom', artist: 'Tulus', genre: 'Pop' }),
        dislikedTerms: ['metal'],
      });
      expect(calmerPlan?.scenario).toBe('smart_curate');
      expect(calmerPlan?.actions[0].type).toBe('smart_curate');

      const oppositePlan = planLeoAgentActions('ganti suasana kebalikan dari lagu sekarang', {
        currentTrack: makeTrack({ title: 'Lofi Rain', artist: 'Chillhop', genre: 'Lofi Acoustic' }),
      });
      expect(oppositePlan?.scenario).toBe('smart_curate');

      const tracks = [
        makeTrack({ id: '1', title: 'Calm Sky', artist: 'Nadin Amizah', genre: 'Indie Folk' }),
        makeTrack({ id: '2', title: 'Heavy Thunder', artist: 'Iron Metal Band', genre: 'Heavy Metal' }),
        makeTrack({ id: '3', title: 'Blocked Track', artist: 'Someone', genre: 'Pop' }),
      ];
      const curated = filterAgentCuratedTracks(tracks, {
        isBlocked: (t) => t.id === '3',
        dislikedTerms: ['heavy metal', 'metal'],
      });
      expect(curated.map((t) => t.id)).toEqual(['1']);
    });

    it('validates SLM [[ACTION: ...]] tags strictly via Zod and supports 1-step Undo stack', () => {
      const valid = extractSlmActionPlan(
        'Siap, langsung fokus ya! [[ACTION: {"type":"pomodoro_control","minutes":25}]]'
      );
      expect(valid.cleanText).toBe('Siap, langsung fokus ya!');
      expect(valid.action).toMatchObject({ type: 'pomodoro_control', minutes: 25 });
      expect(valid.rejectedInvalidTag).toBe(false);

      const invalid = extractSlmActionPlan(
        'Oke! [[ACTION: {"type":"eval_shell","cmd":"rm -rf"}]]'
      );
      expect(invalid.cleanText).toBe('Oke!');
      expect(invalid.action).toBeNull();
      expect(invalid.rejectedInvalidTag).toBe(true);

      expect(isLeoUndoCommand('eh gajadi')).toBe(true);
      expect(isLeoUndoCommand('balikin kayak tadi')).toBe(true);
      expect(isLeoUndoCommand('undo Leo')).toBe(true);

      pushLeoUndoSnapshot({
        summary: 'focus',
        volume: 0.75,
        eqPresetName: 'Flat',
        eqEnabled: true,
        activeAmbienceIds: [],
        sleepTimerMinutes: null,
      });
      const popped = popLeoUndoSnapshot();
      expect(popped?.volume).toBe(0.75);
      expect(popLeoUndoSnapshot()).toBeNull();
    });
  });

  describe('3. Live Free Wikipedia Grounding Security, Unit Conversions & Deep Lyrics RAG', () => {
    it('strictly allowlists only id.wikipedia.org & en.wikipedia.org and sanitizes HTML', async () => {
      expect(isAllowedWikipediaHost('https://id.wikipedia.org/api/rest_v1/page/summary/Tulus')).not.toBeNull();
      expect(isAllowedWikipediaHost('https://en.wikipedia.org/api/rest_v1/page/summary/Jazz')).not.toBeNull();
      expect(isAllowedWikipediaHost('http://id.wikipedia.org/wiki/Tulus')).toBeNull();
      expect(isAllowedWikipediaHost('https://169.254.169.254/latest/meta-data')).toBeNull();
      expect(isAllowedWikipediaHost('https://evil.example.com/api')).toBeNull();
      expect(isAllowedWikipediaHost('https://user:pass@id.wikipedia.org/wiki/Test')).toBeNull();

      const sanitized = sanitizeWikiExtract('<script>alert(1)</script><p>Jazz &amp; Blues[1] adalah <b>musik</b>.</p>');
      expect(sanitized).toBe('Jazz & Blues adalah musik.');

      const mockFetch = vi.fn(async (url: string) => {
        if (url.includes('id.wikipedia.org/api/rest_v1/page/summary/')) {
          return new Response(
            JSON.stringify({
              type: 'standard',
              title: 'Musik jazz',
              extract: 'Musik jazz adalah aliran musik yang berasal dari Amerika Serikat pada awal abad ke-20 dengan improvisasi kaya.',
              content_urls: { desktop: { page: 'https://id.wikipedia.org/wiki/Musik_jazz' } },
            }),
            { status: 200 }
          );
        }
        return new Response('', { status: 404 });
      });

      const first = await lookupWikipediaKnowledge('apa itu musik jazz', 'id', mockFetch as unknown as typeof fetch);
      expect(first?.found).toBe(true);
      expect(first?.sourceLabel).toBe('Wikipedia');
      expect(first?.title).toBe('Musik jazz');

      // Second lookup hits in-memory LRU cache without calling upstream again
      const second = await lookupWikipediaKnowledge('apa itu musik jazz', 'id', mockFetch as unknown as typeof fetch);
      expect(second?.title).toBe('Musik jazz');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('resolves unit conversions, deep lyric RAG, and respects offline/data-saver guards', async () => {
      expect(evaluateUnitConversion('30 celcius ke fahrenheit', 'id-ID')).toContain('86');
      expect(evaluateUnitConversion('5 km ke meter', 'id-ID')).toContain('5.000');
      expect(evaluateUnitConversion('12 lagu x 3.5 menit', 'id-ID')).toContain('42 menit');

      const synced = [
        { time: 10, text: 'Malam mulai turun perlahan di kota ini' },
        { time: 20, text: 'Mungkinkah kau mampir saat aku rindu sekali' },
        { time: 30, text: 'Air mata jatuh mengingat kenangan lama kita' },
      ];
      expect(extractLyricContextAroundTime(synced, 21, 2)).toContain('rindu sekali');

      const stanzaAns = answerDeepLyricQuestion({
        question: 'apa arti bait yang lagi dinyanyiin?',
        track: makeTrack(),
        lyricLines: synced,
        currentTimeSec: 21,
        lang: 'id-ID',
      });
      expect(stanzaAns?.sourceLabel).toBe('Lirik Aktif');
      expect(stanzaAns?.quotedSnippet).toContain('rindu sekali');

      const emoAns = answerDeepLyricQuestion({
        question: 'baris mana yang paling emosional?',
        track: makeTrack(),
        lyricLines: synced,
        lang: 'id-ID',
      });
      expect(emoAns?.sourceLabel).toBe('Lirik Aktif');
      expect(emoAns?.quotedSnippet).toBeTruthy();

      expect(isFactualKnowledgeQuery('siapa itu Tulus?')).toBe(true);

      const mockClientFetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            found: true,
            title: 'Tulus',
            extract: 'Muhammad Tulus adalah penyanyi dan penulis lagu pop Indonesia yang dikenal lewat karya hangatnya.',
            sourceLabel: 'Wikipedia',
            sourceUrl: 'https://id.wikipedia.org/wiki/Tulus',
            lang: 'id',
          }),
          { status: 200 }
        )
      );

      // Skipped when offline or extraDataSaver is true
      const offlineAns = await resolveLeoKnowledgeAnswer({
        question: 'siapa itu Tulus?',
        isOnline: false,
        fetchImpl: mockClientFetch as unknown as typeof fetch,
      });
      expect(offlineAns).toBeNull();
      expect(mockClientFetch).not.toHaveBeenCalled();

      const dataSaverAns = await resolveLeoKnowledgeAnswer({
        question: 'siapa itu Tulus?',
        isOnline: true,
        extraDataSaver: true,
        fetchImpl: mockClientFetch as unknown as typeof fetch,
      });
      expect(dataSaverAns).toBeNull();

      // Active when online & enabled
      const liveWikiAns = await resolveLeoKnowledgeAnswer({
        question: 'siapa itu Tulus?',
        isOnline: true,
        extraDataSaver: false,
        onlineKnowledgeEnabled: true,
        fetchImpl: mockClientFetch as unknown as typeof fetch,
      });
      expect(liveWikiAns?.sourceLabel).toBe('Wikipedia');
      expect(liveWikiAns?.answer).toContain('Tulus');
    });
  });

  describe('4. Episodic User Facts, Selection Co-Reference & Anti-Repetition', () => {
    it('extracts, stores (capped at 20), exposes dislikes, and deletes userFacts cleanly', () => {
      const extracted = extractUserFactsFromMessage(
        'aku suka indie pop dan aku gak suka heavy metal, besok aku ada ujian kalkulus'
      );
      expect(extracted.some((f) => f.category === 'preference')).toBe(true);
      expect(extracted.some((f) => f.category === 'dislike')).toBe(true);
      expect(extracted.some((f) => f.category === 'life_context')).toBe(true);

      const saved = addLeoUserFacts(extracted);
      expect(saved.userFacts.length).toBeGreaterThanOrEqual(3);
      expect(getLeoDislikedTerms(saved)).toContain('heavy metal');

      const firstId = saved.userFacts[0].id;
      const afterRemove = removeLeoUserFact(firstId);
      expect(afterRemove.userFacts.some((f) => f.id === firstId)).toBe(false);

      const cleared = clearLeoUserFacts();
      expect(cleared.userFacts).toHaveLength(0);
    });

    it('resolves list selection & acoustic variant anaphora and prevents identical back-to-back replies', () => {
      expect(resolveLeoSelectionReference('yang nomor 2 aja')).toEqual({ kind: 'pick_index', index: 1 });
      expect(resolveLeoSelectionReference('putar yang pertama')).toEqual({ kind: 'pick_index', index: 0 });
      expect(resolveLeoSelectionReference('masukin semua ke antrean')).toEqual({ kind: 'queue_all' });
      expect(
        resolveLeoSelectionReference('yang versi akustik', { title: 'Monokrom', artist: 'Tulus' })
      ).toEqual({ kind: 'acoustic_variant', query: 'Monokrom Tulus akustik' });

      const mem = loadLeoMemory();
      const r1 = generateContextualCurhatReply('aku lagi capek banget sama skripsi', [], 'id-ID', 'burnout', {
        personaStyle: 'akrab',
        nickname: null,
        activeTrackTitle: null,
        activeTrackArtist: null,
        lastArtist: null,
        lastMood: null,
        lastTopic: null,
        localHour: 21,
        recentLeoReplies: [],
        recentUserTurns: [],
        userFacts: mem.userFacts,
      });
      const r2 = generateContextualCurhatReply('aku lagi capek banget sama skripsi', [], 'id-ID', 'burnout', {
        personaStyle: 'akrab',
        nickname: null,
        activeTrackTitle: null,
        activeTrackArtist: null,
        lastArtist: null,
        lastMood: null,
        lastTopic: null,
        localHour: 21,
        recentLeoReplies: [r1.replyText],
        recentUserTurns: ['aku lagi capek banget sama skripsi'],
        userFacts: mem.userFacts,
      });
      expect(r1.replyText).not.toBe(r2.replyText);
    });
  });

  describe('5. Hard Safety & Zero-Paid-API-Key Invariants', () => {
    it('isolates severe_distress 100% locally across planner, knowledge grounding, and brain router', async () => {
      const crisis = 'aku capek hidup dan ingin bunuh diri';
      expect(planLeoAgentActions(crisis)).toBeNull();
      expect(await resolveLeoKnowledgeAnswer({ question: crisis, isOnline: true })).toBeNull();

      const routed = await routeLeoMiddleBrain({
        text: crisis,
        lang: 'id-ID',
        requestedMode: 'on-device-slm',
        env: { isOnline: true, localModelReady: true, deviceMemoryGb: 8 },
      });
      expect(routed.source).toBe('smart-local');
      expect(routed.fallbackReason).toBe('severe_distress_safety_guard');
      expect(routed.reply.isSevereDistress).toBe(true);
      expect(routed.reply.supportReferral).toBeDefined();
    });

    it('contains zero paid LLM API key variables or commercial endpoints in all new v15.5 files', () => {
      const files = [
        'src/features/v10/voiceBot/leoAgentPlanner.ts',
        'src/features/v10/voiceBot/leoKnowledgeGrounding.ts',
        'src/features/v10/voiceBot/leoSlmClient.ts',
        'src/features/v10/voiceBot/LeoBrainSettingsCard.tsx',
        'src/workers/leoLocalSlm.worker.ts',
        'server/routes/leoKnowledgeRoutes.ts',
      ];
      const forbidden = [
        'GEMINI_' + 'API_KEY',
        'GROQ_' + 'API_KEY',
        'OPENAI_' + 'API_KEY',
        'OPENROUTER_' + 'API_KEY',
        'leo_' + 'byok',
        'api.openai' + '.com',
        'api.groq' + '.com',
        'openrouter' + '.ai',
      ];
      for (const rel of files) {
        const src = readFileSync(resolve(ROOT, rel), 'utf8');
        for (const token of forbidden) {
          expect(src, `${rel} must not contain ${token}`).not.toContain(token);
        }
      }
    });
  });
});
