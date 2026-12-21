/**
 * Ask for an App Store / Play Store rating at a good moment, rarely.
 *
 * Store ratings are one of the strongest ranking signals, and happy paddlers
 * rarely go and leave one unprompted. We ask through the OS's own review
 * sheet (Apple caps it at 3 showings a year anyway), only right after
 * something went well, and never more than once every 120 days.
 *
 * expo-store-review is a native module. Binaries built before it was added
 * don't have it, and an OTA can still land on them, so it's loaded lazily and
 * any failure just means "don't ask".
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isGoodMoment, shouldAskForReview, type ReviewMoment, type ReviewState } from "@/models/reviewPrompt";

const KEY = "reviewPrompt.v1";

async function readState(): Promise<ReviewState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ReviewState) : { goodMoments: 0, lastAskedAt: null };
  } catch {
    return { goodMoments: 0, lastAskedAt: null };
  }
}

type StoreReviewModule = { isAvailableAsync(): Promise<boolean>; requestReview(): Promise<void> };

function storeReview(): StoreReviewModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-store-review") as StoreReviewModule;
  } catch {
    return null;
  }
}

/**
 * Note a good moment and, if it's time, show the review sheet after a short
 * pause (so it doesn't pop over the screen the person is just landing on).
 */
export async function noteGoodMoment(moment: ReviewMoment): Promise<void> {
  try {
    if (!isGoodMoment(moment)) return;
    const state = await readState();
    const next: ReviewState = { ...state, goodMoments: state.goodMoments + 1 };
    const ask = shouldAskForReview(next, moment, Date.now());
    if (ask) next.lastAskedAt = new Date().toISOString();
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    if (!ask) return;

    const mod = storeReview();
    if (!mod || !(await mod.isAvailableAsync())) return;
    setTimeout(() => {
      void mod.requestReview().catch(() => undefined);
    }, 2500);
  } catch {
    // Never let a rating prompt break the thing that just went well.
  }
}
