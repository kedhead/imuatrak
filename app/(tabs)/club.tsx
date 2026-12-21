import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type ScrollViewProps,
} from "react-native";
import { Image } from "expo-image";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useClub } from "@/services/clubStore";
import { readCache, writeCache } from "@/services/localCache";
import { getPosts, createPost, deletePost, updatePost, votePoll, getUpcomingEvents, toggleLike, getComments, addComment, uploadPostMedia } from "@/services/clubService";
import { currentUser } from "@/services/auth";
import { useClubUnreadCount, useDmUnreadCount } from "@/services/unread";
import { clubIsPro, isBirthdayToday } from "@/models/club";
import type { ClubPost, ClubEvent, ClubComment, PollOption } from "@/models/club";
import { AnimatedPressable } from "@/ui/AnimatedPressable";
import { LinkifiedText } from "@/ui/LinkifiedText";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { ClubSwitcher } from "@/ui/ClubSwitcher";
import { Gradient } from "@/ui/Gradient";
import { GradientCard } from "@/ui/GradientCard";
import { GradientHeader } from "@/ui/GradientHeader";
import { RsvpBadge } from "@/ui/RsvpBadge";
import { Logo } from "@/ui/Logo";
import { OpenSurveysBanner, useUnansweredSurveys } from "@/ui/OpenSurveysBanner";
import { PayBanner } from "@/ui/PayBanner";
import { ClubActionBar } from "@/ui/ClubActionBar";
import { PollVotersSheet } from "@/ui/PollVoters";
import { usePaySummary } from "@/ui/payments/usePaySummary";
import { canManagePayments } from "@/models/payments";
import { NativeAdCard } from "@/ui/NativeAdCard";
import { ScreenBackground } from "@/ui/ScreenBackground";
import { colors, radii, shadow, spacing, type } from "@/ui/theme";
import { ZoomableImage } from "@/ui/ZoomableImage";
import { ModalKeyboardView } from "@/ui/ModalKeyboardView";

/** Last-known feed for a club, kept on the phone (see services/localCache). */
interface FeedCache {
  posts: ClubPost[];
  events: ClubEvent[];
}

async function loadFeed(clubId: string): Promise<FeedCache> {
  const [p, events] = await Promise.all([getPosts(clubId), getUpcomingEvents(clubId, 3)]);
  // Photo posts share this collection but belong to the gallery, not the
  // updates feed. Filtered here rather than in the query: a Firestore "!="
  // filter also excludes documents missing the field, which would hide
  // every post written before the photo type existed.
  return { posts: p.filter((post) => post.type !== "photo"), events };
}

const SCREEN_W = Dimensions.get("window").width;
const SCREEN_H = Dimensions.get("window").height;


const EVENT_COLORS: Record<string, string> = {
  practice: colors.ocean,
  race: colors.coral,
  social: colors.teal,
};

// Scroll component for the club feed: keeps the focused composer in view
// above the keyboard. Defined once at module level so FlatList doesn't
// remount its scroll view on every render.
const renderKeyboardAwareScroll = (props: ScrollViewProps) => (
  <KeyboardAwareScrollView {...props} bottomOffset={24} />
);

export default function ClubTab() {
  const club = useClub((s) => s.club);
  const loaded = useClub((s) => s.loaded);
  const loadError = useClub((s) => s.loadError);
  const load = useClub((s) => s.load);
  const user = currentUser();

  // Guest mode: the club store never loads without a user, so short-circuit
  // to a sign-in prompt instead of waiting on `loaded`.
  if (!user) return <SignInPromptScreen />;

  if (!loaded) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <ActivityIndicator color={colors.ocean} />
        </View>
      </ScreenBackground>
    );
  }

  // A failed load must offer Retry — falling through to "Find your crew" on a
  // network error would wrongly tell existing members they have no club.
  if (loadError) {
    return (
      <ScreenBackground gradient="ocean">
        <View style={styles.center}>
          <View style={styles.emptyLogo}>
            <Logo size={96} />
          </View>
          <Text style={styles.emptyTitle}>Couldn&apos;t load your club</Text>
          <Text style={styles.emptySubtitle}>{loadError}</Text>
          <View style={styles.emptyActions}>
            <Button title="Retry" gradient="sunrise" glow onPress={() => void load(user.uid)} />
          </View>
        </View>
      </ScreenBackground>
    );
  }

  if (!club) return <NoClubScreen />;
  return <ClubHomeScreen clubId={club.id} clubName={club.name} />;
}

// ── Guest sign-in prompt ──────────────────────────────────────────────────────

function SignInPromptScreen() {
  const router = useRouter();
  return (
    <ScreenBackground gradient="ocean">
      <View style={styles.center}>
        <View style={styles.emptyLogo}>
          <Logo size={96} />
        </View>
        <Text style={styles.emptyTitle}>Clubs need an account</Text>
        <Text style={styles.emptySubtitle}>
          Sign in to join your crew — feed, chat, practice calendar, and boat assignments.
        </Text>
        <View style={styles.emptyActions}>
          <Button title="Sign in" gradient="sunrise" glow onPress={() => router.push("/onboarding")} />
        </View>
      </View>
    </ScreenBackground>
  );
}

// ── No-club empty state ───────────────────────────────────────────────────────

function NoClubScreen() {
  const router = useRouter();
  return (
    <ScreenBackground gradient="ocean">
      <View style={styles.center}>
        <View style={styles.emptyLogo}>
          <Logo size={96} />
        </View>
        <Text style={styles.emptyTitle}>Find your crew</Text>
        <Text style={styles.emptySubtitle}>Create a club or join one with an invite link.</Text>
        <View style={styles.emptyActions}>
          <Button title="Create a club" gradient="sunrise" glow onPress={() => router.push("/club/create")} />
          <Button
            title="Join with invite code"
            variant="outline"
            light
            onPress={() => router.push("/club/join")}
            style={styles.joinBtn}
          />
        </View>
      </View>
    </ScreenBackground>
  );
}

// ── Club home (feed + events) ─────────────────────────────────────────────────

/** Show the "Invite your crew" card until the club has this many members. */
const INVITE_NUDGE_BELOW = 10;

function ClubHomeScreen({ clubId, clubName }: { clubId: string; clubName: string }) {
  const club = useClub((s) => s.club);
  const router = useRouter();
  const role = useClub((s) => s.role);
  const myClubs = useClub((s) => s.myClubs);
  const memberCount = useClub((s) => s.members.length);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const user = currentUser();
  // Small clubs get a nudge to share the invite link: word of mouth from a
  // crew is how most clubs (and paddlers) find the app. Dismissible per club.
  const inviteKey = `inviteNudgeDismissed.${clubId}`;
  const [inviteDismissed, setInviteDismissed] = useState(true);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(inviteKey)
      .then((v) => {
        if (live) setInviteDismissed(v === "1");
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [inviteKey]);
  const dismissInvite = () => {
    setInviteDismissed(true);
    void AsyncStorage.setItem(inviteKey, "1").catch(() => undefined);
  };
  const [posts, setPosts] = useState<ClubPost[]>([]);
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [postText, setPostText] = useState("");
  // Images attached to the post being composed (flyers, notices, photos).
  const [postImages, setPostImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [posting, setPosting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showPollComposer, setShowPollComposer] = useState(false);
  const unread = useClubUnreadCount(clubId, user?.uid, role);
  // DMs are reached through the roster, so the people icon carries their badge.
  const dmUnread = useDmUnreadCount(user?.uid);
  // DMs and group chats now live on the Channels screen, so the 💬 badge
  // counts them too. They used to light the Members icon instead, which is
  // why people missed them.
  const chatUnread = unread + dmUnread;
  const members = useClub((s) => s.members);
  const birthdayNames = members.filter((m) => isBirthdayToday(m.birthday)).map((m) => m.displayName);

  const uid = user?.uid;
  const myUid = uid;
  const myMember = members.find((m) => m.uid === uid);
  const showFeed = (feed: FeedCache) => {
    setPosts(feed.posts);
    setEvents(feed.events);
    if (uid) writeCache<FeedCache>(uid, `feed:${clubId}`, feed);
  };

  useEffect(() => {
    let cancelled = false;
    let fresh = false;
    // Last-known feed first, so the tab isn't blank while the network
    // answers; the fetch below replaces it (and wins if it lands first).
    if (uid) {
      void readCache<FeedCache>(uid, `feed:${clubId}`).then((c) => {
        if (cancelled || fresh || !c) return;
        setPosts(c.posts);
        setEvents(c.events);
      });
    }
    void loadFeed(clubId)
      .then((feed) => {
        if (cancelled) return;
        fresh = true;
        setPosts(feed.posts);
        setEvents(feed.events);
        if (uid) writeCache<FeedCache>(uid, `feed:${clubId}`, feed);
      })
      // Offline with a cached feed on screen is fine; nothing to report.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [clubId, uid]);

  const onPickPostImages = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission needed", "Allow photo library access to attach images.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: 4,
      // Keeps each upload inside the ~7 MB the Cloud Function accepts.
      quality: 0.8,
    });
    if (result.canceled || result.assets.length === 0) return;
    setPostImages((prev) => [...prev, ...result.assets].slice(0, 4));
  };

  const handlePost = async () => {
    const content = postText.trim();
    const images = postImages;
    // An image on its own is a valid post — a flyer often needs no caption.
    if (!content && images.length === 0) return;
    const user = currentUser();
    if (!user) return;
    setPosting(true);
    try {
      const post = await createPost(clubId, user.uid, user.displayName ?? "Member", {
        type: "post",
        content,
      });
      // Upload after the post exists (the function keys media by post id), then
      // attach the URLs to the optimistic copy so the flyer shows immediately.
      const urls: string[] = [];
      for (let i = 0; i < images.length; i++) {
        const asset = images[i]!;
        urls.push(
          await uploadPostMedia(
            clubId,
            post.id,
            asset.uri,
            asset.mimeType ?? "image/jpeg",
            images.length === 1 ? "media" : `media-${i}`,
          ),
        );
      }
      setPosts((prev) => [{ ...post, ...(urls.length ? { mediaUrls: urls } : {}) }, ...prev]);
      setPostText("");
      setPostImages([]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert("Error", msg);
    } finally {
      setPosting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    // finally: a failed pull-to-refresh used to leave the spinner stuck.
    try {
      showFeed(await loadFeed(clubId));
    } catch {
      // Keep what's on screen.
    } finally {
      setRefreshing(false);
    }
  };

  const handleEdited = (postId: string, content: string) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, content, updatedAt: new Date().toISOString() } : p,
      ),
    );
  };

  const handleDelete = (postId: string) => {
    Alert.alert("Delete post", "Are you sure you want to delete this post?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await deletePost(clubId, postId);
            setPosts((prev) => prev.filter((p) => p.id !== postId));
          } catch (e) {
            Alert.alert("Error", e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  };

  const isAdmin = role === "owner" || role === "admin";
  const unansweredSurveys = useUnansweredSurveys(club?.id);
  const pay = usePaySummary(club?.id, myUid, canManagePayments(role, myMember), clubIsPro(club));
  // The club feed is an announcements board, not an open wall: only staff
  // start threads. Everyone can still like, comment and vote in polls.
  const canPost = isAdmin || role === "coach";

  return (
    <ScreenBackground>
      <GradientHeader
        title={clubName}
        subtitle={myClubs.length > 1 ? "Tap to switch clubs" : "Your paddling crew"}
        onTitlePress={() => setSwitcherOpen(true)}
        right={
          <>
            {/* Members lives up here (not in the action bar) to give the bar's
                labeled shortcuts more room. */}
            <Pressable onPress={() => router.push("/club/members")} hitSlop={10} accessibilityLabel="Members">
              <Ionicons name="people" size={24} color={colors.white} />
            </Pressable>
            {isAdmin && (
              <Pressable onPress={() => router.push("/club/admin")} hitSlop={10} accessibilityLabel="Club settings">
                <Ionicons name="settings-sharp" size={22} color={colors.white} />
              </Pressable>
            )}
          </>
        }
      >
        {/* Shortcuts under the name, edge to edge, so a long club name fits.
            Invite moved to the Members screen. */}
        <ClubActionBar
          chatUnread={chatUnread}
          surveysUnanswered={unansweredSurveys.length}
          showStore={clubIsPro(club) || isAdmin}
          showTraining={clubIsPro(club)}
          storeBadge={pay.toConfirm > 0 ? pay.toConfirm : !!pay.unpaidDues}
        />
      </GradientHeader>

      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        // The post composer lives in this list's header. A plain FlatList
        // never scrolls a focused input clear of the keyboard, so whether you
        // could see what you typed depended on how far down the composer sat
        // (birthday banner, survey card, attached photos). The keyboard
        // controller's scroll view scrolls the focused input above it.
        renderScrollComponent={renderKeyboardAwareScroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 120 }}
        ListHeaderComponent={
          <>
            {birthdayNames.length > 0 && (
              <View style={styles.birthdayBanner}>
                <Text style={styles.birthdayText}>
                  🎂 Happy birthday, {birthdayNames.join(", ")}!
                </Text>
              </View>
            )}

            {/* Club identity card */}
            {(club?.logoUrl || club?.websiteUrl) && (
              <View style={styles.identityRow}>
                {club.logoUrl && (
                  <Image source={{ uri: club.logoUrl }} style={styles.clubLogo} cachePolicy="memory-disk" />
                )}
                {club.websiteUrl && (
                  <Pressable
                    style={styles.websiteChip}
                    onPress={() => Linking.openURL(club.websiteUrl!)}
                  >
                    <Ionicons name="globe-outline" size={14} color={colors.ocean} />
                    <Text style={styles.websiteText} numberOfLines={1}>
                      {club.websiteUrl.replace(/^https?:\/\//, "")}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Surveys first: coaches rely on members seeing these. */}
            <OpenSurveysBanner pending={unansweredSurveys} />

            <PayBanner unpaidDues={pay.unpaidDues} toConfirm={pay.toConfirm} />

            {!inviteDismissed && memberCount > 0 && memberCount < INVITE_NUDGE_BELOW && (
              <Pressable
                style={styles.inviteNudge}
                onPress={() => router.push("/club/invite")}
                accessibilityRole="button"
                accessibilityLabel="Invite your crew"
              >
                <Text style={styles.inviteNudgeEmoji}>🛶</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inviteNudgeTitle}>Invite your crew</Text>
                  <Text style={styles.inviteNudgeBody}>
                    Send your club link to teammates. They join in one tap and see the schedule, lineups and chat.
                  </Text>
                </View>
                <Pressable onPress={dismissInvite} hitSlop={12} accessibilityLabel="Dismiss">
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </Pressable>
            )}

            {events.length > 0 && (
              <View style={styles.eventsStrip}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionLabel}>UPCOMING</Text>
                  <Pressable onPress={() => router.push("/club/events" as never)}>
                    <Text style={styles.seeAll}>See all</Text>
                  </Pressable>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: spacing.lg }}>
                  {events.map((e) => (
                    <EventCard key={e.id} event={e} onPress={() => router.push(`/club/event/${e.id}` as never)} />
                  ))}
                </ScrollView>
              </View>
            )}

            {canPost && (
              <View style={styles.composerWrap}>
                <GradientCard padded>
                  {postImages.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.draftThumbs}
                    >
                      {postImages.map((a, i) => (
                        <View key={`${a.uri}-${i}`} style={styles.draftThumbWrap}>
                          <Image source={{ uri: a.uri }} style={styles.draftThumb} />
                          <Pressable
                            style={styles.draftRemove}
                            hitSlop={8}
                            onPress={() =>
                              setPostImages((prev) => prev.filter((_, idx) => idx !== i))
                            }
                          >
                            <Ionicons name="close-circle" size={20} color={colors.white} />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                  <View style={styles.composerRow}>
                    <TextInput
                      style={styles.composerInput}
                      placeholder="Share something with the club…"
                      placeholderTextColor={colors.muted}
                      value={postText}
                      onChangeText={setPostText}
                      multiline
                      maxLength={2000}
                    />
                    <AnimatedPressable
                      onPress={() => void onPickPostImages()}
                      haptic
                      style={styles.pollIconBtn}
                    >
                      <Ionicons name="image-outline" size={20} color={colors.ocean} />
                    </AnimatedPressable>
                    {postText.trim().length > 0 || postImages.length > 0 ? (
                      <AnimatedPressable
                        onPress={() => void handlePost()}
                        disabled={posting}
                        haptic
                        style={[styles.postSendBtn, posting && { opacity: 0.5 }]}
                      >
                        {posting
                          ? <ActivityIndicator size="small" color={colors.white} />
                          : <Ionicons name="send" size={18} color={colors.white} />
                        }
                      </AnimatedPressable>
                    ) : (
                      <AnimatedPressable
                        onPress={() => setShowPollComposer(true)}
                        haptic
                        style={styles.pollIconBtn}
                      >
                        <Ionicons name="bar-chart-outline" size={20} color={colors.ocean} />
                      </AnimatedPressable>
                    )}
                  </View>
                </GradientCard>
              </View>
            )}
            {showPollComposer && (
              <PollComposer
                clubId={clubId}
                onClose={() => setShowPollComposer(false)}
                onCreated={(poll) => {
                  setPosts((prev) => [poll, ...prev]);
                  setShowPollComposer(false);
                }}
              />
            )}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>TEAM UPDATES</Text>
            </View>
          </>
        }
        renderItem={({ item, index }) => (
          <>
            <PostCard
              post={item}
              index={index}
              clubId={clubId}
              currentUserId={user?.uid}
              isAdmin={isAdmin}
              onDelete={handleDelete}
              onEdited={handleEdited}
              onLikeChange={(id, delta, liked) =>
                setPosts((prev) =>
                  prev.map((p) =>
                    p.id === id
                      ? { ...p, likeCount: p.likeCount + delta, likedBy: liked ? [...(p.likedBy ?? []), user!.uid] : (p.likedBy ?? []).filter((u) => u !== user!.uid) }
                      : p,
                  ),
                )
              }
              onCommentAdded={(id) =>
                setPosts((prev) =>
                  prev.map((p) => p.id === id ? { ...p, commentCount: p.commentCount + 1 } : p),
                )
              }
            />
            {/* One native ad, after the third post (or the last, in a shorter
                feed). Members of a club on a paid plan or trial never see it. */}
            {index === Math.min(NATIVE_AD_AFTER, posts.length - 1) && (
              <NativeAdCard placement="club_feed_native" style={styles.postWrap} />
            )}
          </>
        )}
        ListEmptyComponent={
          <Text style={styles.emptyFeed}>No posts yet. Be the first to share something!</Text>
        }
      />
      <ClubSwitcher visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
    </ScreenBackground>
  );
}

// ── Event card (horizontal scroll) ───────────────────────────────────────────

function EventCard({ event, onPress }: { event: ClubEvent; onPress: () => void }) {
  const date = new Date(event.startAt);
  const day = date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const color = EVENT_COLORS[event.type] ?? colors.ocean;
  const myStatus = event.rsvps?.find((r) => r.uid === currentUser()?.uid)?.status;
  return (
    <AnimatedPressable onPress={onPress} style={styles.eventCard}>
      <Badge label={event.type} color={color} />
      <Text style={styles.eventTitle} numberOfLines={2}>{event.title}</Text>
      <View style={styles.eventDateRow}>
        <Ionicons name="calendar-outline" size={13} color={colors.muted} />
        <Text style={styles.eventDate}>{day}</Text>
      </View>
      <View style={{ marginTop: spacing.xs }}>
        <RsvpBadge status={myStatus} />
      </View>
    </AnimatedPressable>
  );
}

// ── Post card ────────────────────────────────────────────────────────────────

function PostCard({
  post,
  index,
  clubId,
  currentUserId,
  isAdmin,
  onDelete,
  onEdited,
  onLikeChange,
  onCommentAdded,
}: {
  post: ClubPost;
  index: number;
  clubId: string;
  currentUserId?: string;
  isAdmin?: boolean;
  onDelete: (id: string) => void;
  onEdited: (id: string, content: string) => void;
  onLikeChange: (id: string, delta: number, liked: boolean) => void;
  onCommentAdded: (id: string) => void;
}) {
  const date = new Date(post.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const edited = !!post.updatedAt && post.updatedAt !== post.createdAt;
  const isPinned = post.type === "announcement";
  const initial = (post.authorName?.[0] ?? "?").toUpperCase();
  const liked = currentUserId ? (post.likedBy ?? []).includes(currentUserId) : false;
  const [liking, setLiking] = useState(false);
  const [showComments, setShowComments] = useState(false);
  // Attached image opened full-screen, so a flyer can actually be read.
  const [photo, setPhoto] = useState<string | null>(null);
  // Only text posts are editable here; polls and photos have their own flows.
  const canEdit = post.type === "post" || post.type === "announcement";
  const isOwnerOrAdmin = currentUserId === post.authorId || !!isAdmin;
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [savingEdit, setSavingEdit] = useState(false);

  const openMenu = () => {
    const options: { text: string; style?: "cancel" | "destructive"; onPress?: () => void }[] = [];
    if (canEdit) {
      options.push({
        text: "Edit",
        onPress: () => {
          setEditText(post.content);
          setEditing(true);
        },
      });
    }
    options.push({ text: "Delete", style: "destructive", onPress: () => onDelete(post.id) });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert("Post", undefined, options);
  };

  const saveEdit = async () => {
    const content = editText.trim();
    if (!content || savingEdit) return;
    setSavingEdit(true);
    try {
      await updatePost(clubId, post.id, content);
      onEdited(post.id, content);
      setEditing(false);
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleLike = async () => {
    if (!currentUserId || liking) return;
    // Show it immediately; the save happens underneath. The heart used to
    // wait on a read and a write before it changed.
    const want = !liked;
    onLikeChange(post.id, want ? 1 : -1, want);
    setLiking(true);
    try {
      await toggleLike(clubId, post.id, currentUserId, want);
    } catch {
      // Didn't save (offline, or the post is gone): put it back.
      onLikeChange(post.id, want ? -1 : 1, !want);
    } finally {
      setLiking(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.delay(index * 60).duration(400)} style={styles.postWrap}>
      <GradientCard>
        {isPinned && (
          <View style={styles.pinnedBadge}>
            <Ionicons name="megaphone" size={13} color={colors.gold} />
            <Text style={styles.pinnedText}>Announcement</Text>
          </View>
        )}
        <View style={styles.postMeta}>
          <View style={styles.avatarRing}>
            <Gradient name="aqua" style={styles.avatarFill}>
              <Text style={styles.avatarText}>{initial}</Text>
            </Gradient>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.postAuthor}>{post.authorName}</Text>
            <Text style={styles.postDate}>{date}{edited ? " · edited" : ""}</Text>
          </View>
          {isOwnerOrAdmin && (
            <Pressable onPress={openMenu} hitSlop={12}>
              <Ionicons name="ellipsis-vertical" size={18} color={colors.muted} />
            </Pressable>
          )}
        </View>
        {post.content.length > 0 && (
          <LinkifiedText
            text={post.content}
            style={styles.postContent}
            linkStyle={styles.postLink}
          />
        )}
        {/* Attached images (flyers, notices). Tap to read one full-screen —
            a flyer cropped to a card is usually unreadable. */}
        {(post.mediaUrls ?? []).map((url) => (
          <Pressable key={url} onPress={() => setPhoto(url)} style={styles.postImageWrap}>
            <Image source={{ uri: url }} style={styles.postImage} contentFit="cover" cachePolicy="memory-disk" recyclingKey={url} transition={120} />
          </Pressable>
        ))}
        {post.type === "poll" && (
          <PollCard post={post} clubId={clubId} currentUserId={currentUserId} />
        )}
        {post.type !== "poll" && (
          <View style={styles.postActions}>
            <AnimatedPressable onPress={handleLike} disabled={!currentUserId || liking} style={styles.likeBtn} haptic>
              <Ionicons name={liked ? "heart" : "heart-outline"} size={18} color={liked ? colors.coral : colors.muted} />
              {post.likeCount > 0 && (
                <Text style={[styles.likeCount, liked && { color: colors.coral }]}>{post.likeCount}</Text>
              )}
            </AnimatedPressable>
            <AnimatedPressable onPress={() => setShowComments(true)} style={styles.likeBtn} haptic>
              <Ionicons name="chatbubble-outline" size={16} color={colors.muted} />
              {post.commentCount > 0 && (
                <Text style={styles.likeCount}>{post.commentCount}</Text>
              )}
            </AnimatedPressable>
          </View>
        )}
      </GradientCard>
      {showComments && (
        <CommentsSheet
          clubId={clubId}
          postId={post.id}
          currentUserId={currentUserId}
          onClose={() => setShowComments(false)}
          onCommentAdded={() => onCommentAdded(post.id)}
        />
      )}
      {!!photo && (
        <Modal visible animationType="fade" onRequestClose={() => setPhoto(null)} statusBarTranslucent>
          <GestureHandlerRootView style={styles.photoBg}>
            <ZoomableImage
              uri={photo}
              width={SCREEN_W}
              height={SCREEN_H}
              onPress={() => setPhoto(null)}
            />
          </GestureHandlerRootView>
          <Pressable style={styles.photoClose} onPress={() => setPhoto(null)} hitSlop={16}>
            <Ionicons name="close" size={28} color={colors.white} />
          </Pressable>
        </Modal>
      )}
      <Modal visible={editing} animationType="slide" transparent onRequestClose={() => setEditing(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setEditing(false)} />
        <ModalKeyboardView style={styles.sheet} extra={spacing.xl}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Edit post</Text>
            <Pressable onPress={() => setEditing(false)} hitSlop={12}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <View style={{ padding: spacing.lg, gap: spacing.md }}>
            <TextInput
              style={styles.editInput}
              value={editText}
              onChangeText={setEditText}
              placeholder="Update your post…"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={2000}
              autoFocus
            />
            <Button
              title={savingEdit ? "Saving…" : "Save changes"}
              gradient="aqua"
              onPress={() => void saveEdit()}
              disabled={savingEdit || !editText.trim()}
            />
          </View>
        </ModalKeyboardView>
      </Modal>
    </Animated.View>
  );
}

// ── Comments sheet ────────────────────────────────────────────────────────────

function CommentsSheet({
  clubId,
  postId,
  currentUserId,
  onClose,
  onCommentAdded,
}: {
  clubId: string;
  postId: string;
  currentUserId?: string;
  onClose: () => void;
  onCommentAdded: () => void;
}) {
  const [comments, setComments] = useState<ClubComment[]>([]);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    void getComments(clubId, postId).then(setComments);
  }, [clubId, postId]);

  const handleSend = async () => {
    const content = text.trim();
    if (!content || !currentUserId || posting) return;
    setPosting(true);
    try {
      const me = currentUser();
      const comment = await addComment(clubId, postId, currentUserId, me?.displayName ?? "Member", content);
      setComments((prev) => [...prev, comment]);
      setText("");
      onCommentAdded();
    } finally {
      setPosting(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose} />
      <ModalKeyboardView style={styles.sheet} extra={spacing.xl}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>Comments</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView style={styles.commentList} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}>
          {comments.length === 0 && (
            <Text style={{ color: colors.muted, textAlign: "center", marginTop: spacing.lg }}>
              No comments yet. Be the first!
            </Text>
          )}
          {comments.map((c) => (
            <View key={c.id} style={styles.commentItem}>
              <Text style={styles.commentAuthor}>{c.authorName}</Text>
              <Text style={styles.commentText}>{c.content}</Text>
            </View>
          ))}
        </ScrollView>
        {currentUserId && (
          <View style={styles.commentComposer}>
            <TextInput
              style={styles.commentInput}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={500}
            />
            <AnimatedPressable
              onPress={handleSend}
              disabled={!text.trim() || posting}
              haptic
              style={[styles.sendBtn, (!text.trim() || posting) && { opacity: 0.4 }]}
            >
              <Ionicons name="send" size={18} color={colors.white} />
            </AnimatedPressable>
          </View>
        )}
      </ModalKeyboardView>
    </Modal>
  );
}

// ── Poll composer modal ───────────────────────────────────────────────────────

function PollComposer({
  clubId,
  onClose,
  onCreated,
}: {
  clubId: string;
  onClose: () => void;
  onCreated: (post: ClubPost) => void;
}) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multipleChoice, setMultipleChoice] = useState(false);
  const [expiryEnabled, setExpiryEnabled] = useState(false);
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = question.trim().length > 0 && options.filter((o) => o.trim()).length >= 2;

  const setOption = (i: number, text: string) => {
    setOptions((prev) => prev.map((o, idx) => (idx === i ? text : o)));
  };

  const addOption = () => {
    if (options.length < 4) setOptions((prev) => [...prev, ""]);
  };

  const removeOption = (i: number) => {
    if (options.length > 2) setOptions((prev) => prev.filter((_, idx) => idx !== i));
  };

  const handleCreate = async () => {
    if (!canSubmit) return;
    const user = currentUser();
    if (!user) return;
    setSubmitting(true);
    try {
      const pollOptions: PollOption[] = options.filter((o) => o.trim()).map((o) => ({ text: o.trim() }));
      const post = await createPost(clubId, user.uid, user.displayName ?? "Member", {
        type: "poll",
        content: question.trim(),
        pollOptions,
        pollMultipleChoice: multipleChoice,
        ...(expiryEnabled && { pollEndsAt: expiryDate.toISOString() }),
      });
      onCreated(post);
    } catch (e) {
      Alert.alert("Error", e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose} />
      <ModalKeyboardView style={styles.sheet} extra={spacing.xl}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>New Poll</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
          <Text style={styles.pollLabel}>Question</Text>
          <TextInput
            style={styles.pollQuestionInput}
            placeholder="Ask the club something…"
            placeholderTextColor={colors.muted}
            value={question}
            onChangeText={setQuestion}
            multiline
            maxLength={200}
            autoFocus
          />

          <Text style={[styles.pollLabel, { marginTop: spacing.sm }]}>Options</Text>
          {options.map((opt, i) => (
            <View key={i} style={styles.pollOptionRow}>
              <TextInput
                style={styles.pollOptionInput}
                placeholder={`Option ${i + 1}`}
                placeholderTextColor={colors.muted}
                value={opt}
                onChangeText={(t) => setOption(i, t)}
                maxLength={80}
              />
              {options.length > 2 && (
                <Pressable onPress={() => removeOption(i)} hitSlop={10} style={styles.pollOptionRemove}>
                  <Ionicons name="close-circle" size={20} color={colors.muted} />
                </Pressable>
              )}
            </View>
          ))}
          {options.length < 4 && (
            <Pressable onPress={addOption} style={styles.addOptionBtn}>
              <Ionicons name="add-circle-outline" size={18} color={colors.ocean} />
              <Text style={styles.addOptionText}>Add option</Text>
            </Pressable>
          )}

          <View style={styles.pollToggleRow}>
            <Text style={styles.pollToggleLabel}>Multiple choice</Text>
            <Switch
              value={multipleChoice}
              onValueChange={setMultipleChoice}
              trackColor={{ true: colors.ocean }}
              thumbColor={colors.white}
            />
          </View>

          <View style={styles.pollToggleRow}>
            <Text style={styles.pollToggleLabel}>Poll expires</Text>
            <Switch
              value={expiryEnabled}
              onValueChange={setExpiryEnabled}
              trackColor={{ true: colors.ocean }}
              thumbColor={colors.white}
            />
          </View>
          {expiryEnabled && (
            <>
              <Pressable onPress={() => setShowDatePicker(true)} style={styles.datePillBtn}>
                <Ionicons name="calendar-outline" size={15} color={colors.ocean} />
                <Text style={styles.datePillText}>
                  {expiryDate.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </Text>
              </Pressable>
              {showDatePicker && (
                <DateTimePicker
                  value={expiryDate}
                  mode="date"
                  minimumDate={new Date()}
                  themeVariant="light"
                  onChange={(_, d) => {
                    setShowDatePicker(false);
                    if (d) setExpiryDate(d);
                  }}
                />
              )}
            </>
          )}

          <AnimatedPressable
            onPress={() => void handleCreate()}
            disabled={!canSubmit || submitting}
            haptic
            style={[styles.postSendBtn, { width: "100%", borderRadius: 12, height: 48, marginTop: spacing.sm }, (!canSubmit || submitting) && { opacity: 0.4 }]}
          >
            {submitting
              ? <ActivityIndicator size="small" color={colors.white} />
              : <Text style={{ color: colors.white, fontWeight: "700", fontSize: 16 }}>Create Poll</Text>
            }
          </AnimatedPressable>
        </ScrollView>
      </ModalKeyboardView>
    </Modal>
  );
}

// ── Poll card (rendered inside PostCard for type === "poll") ──────────────────

function PollCard({
  post,
  clubId,
  currentUserId,
}: {
  post: ClubPost;
  clubId: string;
  currentUserId?: string;
}) {
  const [localVotes, setLocalVotes] = useState<Record<string, string[]>>(post.pollVotes ?? {});
  const [voting, setVoting] = useState(false);
  const [showVoters, setShowVoters] = useState(false);
  // Staff (who post polls) can see who voted for what. Votes are stored by
  // uid already; this just puts names to them.
  const role = useClub((st) => st.role);
  const members = useClub((st) => st.members);
  const isStaff = role === "owner" || role === "admin" || role === "coach";

  const options = post.pollOptions ?? [];
  const multi = post.pollMultipleChoice ?? false;
  const isExpired = post.pollEndsAt ? new Date(post.pollEndsAt) < new Date() : false;
  const canVote = !!currentUserId && !isExpired && !voting;
  const totalVotes = Object.values(localVotes).reduce((sum, arr) => sum + arr.length, 0);

  const handleVote = async (i: number) => {
    if (!canVote || !currentUserId) return;
    const key = String(i);

    // Optimistic update
    const next = Object.fromEntries(Object.entries(localVotes).map(([k, v]) => [k, [...v]]));
    if (multi) {
      const arr = next[key] ?? [];
      const idx = arr.indexOf(currentUserId);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(currentUserId);
      next[key] = arr;
    } else {
      options.forEach((_, j) => {
        const k = String(j);
        next[k] = (next[k] ?? []).filter((u) => u !== currentUserId);
      });
      const arr = next[key] ?? [];
      const idx = arr.indexOf(currentUserId);
      if (idx >= 0) arr.splice(idx, 1); else arr.push(currentUserId);
      next[key] = arr;
    }
    setLocalVotes(next);
    setVoting(true);
    try {
      await votePoll(clubId, post.id, currentUserId, i, localVotes, multi);
    } catch {
      setLocalVotes(post.pollVotes ?? {});
    } finally {
      setVoting(false);
    }
  };

  return (
    <View style={styles.pollWrap}>
      {options.map((opt, i) => {
        const count = (localVotes[String(i)] ?? []).length;
        const pct = totalVotes > 0 ? count / totalVotes : 0;
        const voted = currentUserId ? (localVotes[String(i)] ?? []).includes(currentUserId) : false;
        return (
          <Pressable
            key={i}
            onPress={() => void handleVote(i)}
            disabled={!canVote}
            style={[styles.pollOption, voted && styles.pollOptionVoted]}
          >
            <View style={[styles.pollBar, { width: `${Math.round(pct * 100)}%` as `${number}%` }]} />
            <View style={styles.pollOptionContent}>
              <View style={styles.pollCheckCircle}>
                {voted && <Ionicons name="checkmark" size={12} color={colors.white} />}
              </View>
              <Text style={[styles.pollOptionText, voted && { color: colors.ocean, fontWeight: "700" }]} numberOfLines={2}>
                {opt.text}
              </Text>
              <Text style={styles.pollPct}>{totalVotes > 0 ? `${Math.round(pct * 100)}%` : ""}</Text>
            </View>
          </Pressable>
        );
      })}
      <Text style={styles.pollMeta}>
        {totalVotes} vote{totalVotes !== 1 ? "s" : ""}
        {multi ? " · Multiple choice" : ""}
        {isExpired ? " · Closed" : post.pollEndsAt ? ` · Ends ${new Date(post.pollEndsAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}
      </Text>
      {isStaff && (
        <Pressable onPress={() => setShowVoters(true)} hitSlop={8} style={styles.pollVotersLink}>
          <Ionicons name="people-outline" size={14} color={colors.ocean} />
          <Text style={styles.pollVotersText}>See who voted</Text>
        </Pressable>
      )}
      {isStaff && (
        <PollVotersSheet
          visible={showVoters}
          question={post.content}
          options={options}
          votes={localVotes}
          members={members}
          onClose={() => setShowVoters(false)}
        />
      )}
    </View>
  );
}

// Zero-based index of the post the native ad card follows.
const NATIVE_AD_AFTER = 2;

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: spacing.md, padding: spacing.xl },
  emptyLogo: { marginBottom: spacing.sm },
  emptyTitle: { fontSize: type.size.xxl, fontWeight: type.weight.heavy, color: colors.white },
  emptySubtitle: { fontSize: type.size.md, color: "rgba(255,255,255,0.82)", textAlign: "center" },
  emptyActions: { alignSelf: "stretch", gap: spacing.md, marginTop: spacing.lg },
  joinBtn: { backgroundColor: "rgba(255,255,255,0.12)", borderColor: "rgba(255,255,255,0.5)" },
  identityRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  clubLogo: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.card },
  websiteChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.card, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, flex: 1 },
  websiteText: { fontSize: 13, color: colors.ocean, fontWeight: "600", flex: 1 },
  eventsStrip: { paddingTop: spacing.md },
  inviteNudge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  inviteNudgeEmoji: { fontSize: 26 },
  inviteNudgeTitle: { fontSize: type.size.md, fontWeight: type.weight.heavy, color: colors.ink },
  inviteNudgeBody: { fontSize: type.size.sm, color: colors.muted, marginTop: 2 },
  birthdayBanner: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: "#FFF7E6",
    borderWidth: 1,
    borderColor: "#FCE7B0",
  },
  birthdayText: { fontSize: type.size.md, fontWeight: type.weight.bold, color: "#8A6D1B", textAlign: "center" },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.lg, marginBottom: spacing.sm, marginTop: spacing.sm },
  sectionLabel: { fontSize: type.size.xs, fontWeight: type.weight.heavy, color: colors.muted, letterSpacing: type.spacing.label },
  seeAll: { fontSize: type.size.sm, color: colors.ocean, fontWeight: type.weight.bold },
  eventCard: { width: 168, backgroundColor: colors.white, borderRadius: radii.lg, marginLeft: spacing.lg, padding: spacing.md, gap: spacing.xs, ...shadow.sm },
  eventTitle: { fontSize: type.size.md, fontWeight: type.weight.bold, color: colors.ink, marginTop: spacing.xs },
  eventDateRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  eventDate: { fontSize: type.size.xs, color: colors.muted },
  composerWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  composerRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  draftThumbs: { gap: spacing.sm, paddingBottom: spacing.sm },
  draftThumbWrap: { position: "relative" },
  draftThumb: { width: 72, height: 72, borderRadius: radii.md, backgroundColor: colors.bgSoft },
  draftRemove: {
    position: "absolute",
    top: -6,
    right: -6,
    backgroundColor: colors.ink,
    borderRadius: 10,
  },
  postImageWrap: { marginTop: spacing.sm },
  postImage: { width: "100%", height: 220, borderRadius: radii.md, backgroundColor: colors.bgSoft },
  photoBg: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  photoFull: { width: "100%", height: "100%" },
  photoClose: {
    position: "absolute",
    top: 52,
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  composerInput: { flex: 1, fontSize: type.size.md, color: colors.ink, minHeight: 56 },
  postSendBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.ocean, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  postWrap: { paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  pinnedBadge: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: spacing.sm },
  pinnedText: { fontSize: type.size.xs, fontWeight: type.weight.heavy, color: colors.gold, letterSpacing: 0.5 },
  postMeta: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
  avatarRing: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", ...shadow.sm },
  avatarFill: { flex: 1, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.white, fontWeight: type.weight.heavy, fontSize: type.size.lg },
  postAuthor: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ink },
  postDate: { fontSize: type.size.xs, color: colors.muted },
  postContent: { fontSize: type.size.md, color: colors.inkSoft, lineHeight: 22 },
  postLink: { color: colors.ocean, textDecorationLine: "underline" },
  postActions: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm },
  likeBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4, paddingRight: spacing.sm },
  likeCount: { fontSize: type.size.sm, color: colors.muted, fontWeight: type.weight.bold },
  postComments: { fontSize: type.size.xs, color: colors.muted },
  emptyFeed: { textAlign: "center", color: colors.muted, marginTop: spacing.xl, paddingHorizontal: spacing.xl },
  // Comments modal
  modalOverlay: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: colors.white, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, maxHeight: "80%", paddingBottom: spacing.xl },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.card, alignSelf: "center", marginTop: spacing.sm },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  sheetTitle: { fontSize: type.size.lg, fontWeight: type.weight.bold, color: colors.ink },
  commentList: { flexGrow: 0 },
  commentItem: { backgroundColor: colors.bgSoft, borderRadius: radii.md, padding: spacing.sm },
  commentAuthor: { fontSize: type.size.xs, fontWeight: type.weight.bold, color: colors.ink, marginBottom: 2 },
  commentText: { fontSize: type.size.sm, color: colors.inkSoft, lineHeight: 20 },
  commentComposer: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.card },
  commentInput: { flex: 1, fontSize: type.size.sm, color: colors.ink, backgroundColor: colors.bgSoft, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, maxHeight: 100 },
  editInput: { fontSize: type.size.md, color: colors.ink, backgroundColor: colors.bgSoft, borderRadius: radii.md, padding: spacing.md, minHeight: 120, textAlignVertical: "top" },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.ocean, alignItems: "center", justifyContent: "center" },
  // Poll composer
  pollIconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.bgSoft, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  pollLabel: { fontSize: type.size.xs, fontWeight: type.weight.heavy, color: colors.muted, letterSpacing: type.spacing.label },
  pollQuestionInput: { fontSize: type.size.md, color: colors.ink, backgroundColor: colors.bgSoft, borderRadius: radii.md, padding: spacing.md, minHeight: 64 },
  pollOptionRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  pollOptionInput: { flex: 1, fontSize: type.size.sm, color: colors.ink, backgroundColor: colors.bgSoft, borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
  pollOptionRemove: { padding: 4 },
  addOptionBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  addOptionText: { fontSize: type.size.sm, color: colors.ocean, fontWeight: type.weight.bold },
  pollToggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  pollToggleLabel: { fontSize: type.size.md, color: colors.ink },
  datePillBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: colors.bgSoft, borderRadius: radii.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  datePillText: { fontSize: type.size.sm, color: colors.ocean, fontWeight: type.weight.bold },
  // Poll card
  pollWrap: { marginTop: spacing.sm, gap: spacing.xs },
  pollOption: { borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.card, overflow: "hidden", minHeight: 44 },
  pollOptionVoted: { borderColor: colors.ocean },
  pollBar: { position: "absolute", top: 0, left: 0, bottom: 0, backgroundColor: "rgba(0,115,230,0.08)" },
  pollOptionContent: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 10 },
  pollCheckCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.card, alignItems: "center", justifyContent: "center" },
  pollOptionText: { flex: 1, fontSize: type.size.sm, color: colors.ink },
  pollPct: { fontSize: type.size.xs, color: colors.muted, fontWeight: type.weight.bold, minWidth: 32, textAlign: "right" },
  pollMeta: { fontSize: type.size.xs, color: colors.muted, marginTop: 2 },
  pollVotersLink: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: spacing.xs },
  pollVotersText: { fontSize: type.size.sm, fontWeight: type.weight.bold, color: colors.ocean },
});
