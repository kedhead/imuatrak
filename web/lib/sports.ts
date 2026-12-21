/**
 * Per-sport landing pages (/dragon-boat, /outrigger, /surfski, /sup).
 *
 * People search for their own sport ("dragon boat lineup app", "outrigger
 * canoe tracker"), and one general page ranks weakly for all of them.
 * Copy rule, same as the home page: only list what ships today.
 */
import type { Feature } from "@/components/Landing";

export interface Sport {
  slug: string;
  /** Short name for links: "Dragon boat". */
  label: string;
  /** <title>, ~60 chars, leads with what people search. */
  title: string;
  /** Meta description, ~155 chars. */
  description: string;
  eyebrow: string;
  headline: string;
  accent: string;
  lede: string;
  features: Feature[];
  faqs: { q: string; a: string }[];
}

const shared = {
  gps: { icon: "📍", title: "GPS, pace & splits", body: "Distance, speed, pace and splits with your route on a map. Pace uses moving time, so a rest stop doesn't wreck your average." },
  stroke: { icon: "〽️", title: "Real stroke rate", body: "Stroke rate from your phone's motion sensors, filtered so chop and swell don't count as strokes." },
  hr: { icon: "❤️", title: "Heart rate & zones", body: "Apple Watch app, or a Bluetooth chest strap (Garmin HRM, Polar H9/H10, Wahoo). Live heart rate and time in each zone." },
  gpx: { icon: "🔁", title: "Strava & Garmin via GPX", body: "Export any session as GPX for Strava, Garmin Connect and others, or import a GPX from another watch." },
  calendar: { icon: "📅", title: "Practices & RSVPs", body: "Practices, races and socials with going / maybe / no RSVPs, guest paddlers and reminders. Schedule a whole season at once." },
  chat: { icon: "💬", title: "Club chat & feed", body: "Announcements, polls, channels, photos and push notifications, in the same app as everyone's training." },
  dropIn: { icon: "👋", title: "Drop-in sign-ups", body: "A public page (or an embed for your club website) where visiting paddlers sign up for a practice. No account needed." },
} satisfies Record<string, Feature>;

export const SPORTS: Sport[] = [
  {
    slug: "dragon-boat",
    label: "Dragon boat",
    title: "Dragon boat lineup app & team tracker | ImuaTrak",
    description:
      "Free dragon boat team app: auto-balanced lineups by weight and side, drummer and steer seats, practice RSVPs, team chat, plus GPS and stroke rate tracking.",
    eyebrow: "For dragon boat teams",
    headline: "Balanced dragon boat lineups.",
    accent: "In one tap.",
    lede:
      "ImuaTrak seats your 10s and 20s from who's coming to practice, puts paddlers on their preferred side, and balances the boat left to right and bow to stern. Publish, and every paddler gets their seat by push.",
    features: [
      { icon: "✨", title: "Auto-fill lineups", isNew: true, body: "Up to three balanced options from your RSVPs, each with its left/right and bow/stern difference spelled out. Pick one and tweak." },
      { icon: "📌", title: "Pin your key seats", isNew: true, body: "Pin strokes, engine room or anyone you've placed by hand. Auto-fill works around them. Drummer and steer stay put." },
      { icon: "📣", title: "Draft, then publish", isNew: true, body: "Build the lineup as a draft only coaches can see. Publish, and each paddler gets a push like “you're in seat 4L”." },
      { icon: "⚖️", title: "Private weights", body: "Paddlers enter their own weight. Only they and the coaches can see it, and lineups only ever show totals." },
      shared.calendar,
      shared.chat,
      shared.stroke,
      shared.dropIn,
    ],
    faqs: [
      { q: "Does it support DB10 and DB20?", a: "Yes. Both, with left and right rows plus drummer and steer seats." },
      { q: "Who can see paddlers' weights?", a: "Only the paddler and the team's coaches. Lineup screens only show side and end totals, never a person's weight." },
      { q: "What if not everyone has entered a weight?", a: "Auto-fill counts them at the crew average and tells you how many it estimated." },
      { q: "Is it free?", a: "Yes. Lineups, RSVPs, chat and tracking are free. Paid plans remove ads and add messaging." },
    ],
  },
  {
    slug: "outrigger",
    label: "Outrigger",
    title: "Outrigger canoe tracker & club app (OC1, OC2, OC6, V1) | ImuaTrak",
    description:
      "Free outrigger canoe app for OC1, OC2, OC6 and V1: GPS, stroke rate and heart rate tracking, plus club calendar, RSVPs, crew lineups and chat.",
    eyebrow: "For outrigger paddlers & clubs",
    headline: "Made for va'a.",
    accent: "Not “Kayak (Other)”.",
    lede:
      "Track OC1, OC2, OC6 and V1 sessions with real stroke rate, and run your club's practices, crews and race days in the same app.",
    features: [
      shared.gps,
      shared.stroke,
      shared.hr,
      { icon: "🛶", title: "OC6 crew lineups", body: "Seat your six for every practice and race, so everyone knows their seat before they reach the beach." },
      shared.calendar,
      shared.chat,
      shared.dropIn,
      shared.gpx,
    ],
    faqs: [
      { q: "Which canoes does it support?", a: "OC1, OC2, OC4, OC6 and V1, each with its own defaults." },
      { q: "Does it work without signal?", a: "Yes. Recording needs no connection, and sessions sync when you're back in range." },
      { q: "Can my whole club use it free?", a: "Yes. Calendar, RSVPs, lineups, chat and tracking are free for every member." },
    ],
  },
  {
    slug: "surfski",
    label: "Surfski",
    title: "Surfski GPS tracker with stroke rate | ImuaTrak",
    description:
      "Free surfski tracking app: GPS pace and splits, stroke rate from your phone, heart rate from Apple Watch or a chest strap, and GPX export to Strava.",
    eyebrow: "For surfski paddlers",
    headline: "Every downwinder,",
    accent: "measured.",
    lede:
      "Pace, splits, stroke rate and heart rate for surfski, with the conditions saved alongside so you know which run had the wind behind it.",
    features: [
      shared.gps,
      shared.stroke,
      shared.hr,
      { icon: "🌤️", title: "Conditions saved", body: "Each session keeps the weather with your numbers, so you can compare like with like." },
      { icon: "🏆", title: "PBs & weekly goals", body: "Lifetime totals, personal bests and a weekly distance goal." },
      shared.gpx,
    ],
    faqs: [
      { q: "Do I need a watch?", a: "No. Your phone records GPS and stroke rate on its own. Add an Apple Watch or Bluetooth strap for heart rate." },
      { q: "Can I send sessions to Strava?", a: "Yes, every session exports as GPX, which Strava and Garmin Connect import." },
    ],
  },
  {
    slug: "sup",
    label: "SUP",
    title: "SUP paddle tracker & club app | ImuaTrak",
    description:
      "Free stand up paddle (SUP) tracker: GPS distance, pace, stroke rate and heart rate, plus a club calendar and chat for your paddle group.",
    eyebrow: "For stand up paddlers",
    headline: "Track your SUP sessions.",
    accent: "Paddle with your crew.",
    lede:
      "Distance, pace, stroke rate and heart rate for stand up paddling, plus a calendar, RSVPs and chat when your group paddles together.",
    features: [shared.gps, shared.stroke, shared.hr, shared.calendar, shared.chat, shared.gpx],
    faqs: [
      { q: "Is it free?", a: "Yes. Tracking and club tools are free. Paid plans remove ads and add messaging." },
      { q: "Does it work offline?", a: "Yes. Sessions save on your phone and sync when you're back in range." },
    ],
  },
];

export function sportBySlug(slug: string): Sport {
  const s = SPORTS.find((x) => x.slug === slug);
  if (!s) throw new Error(`Unknown sport ${slug}`);
  return s;
}
