# Store listing refresh (search & conversion)

Paste-ready text to help people find ImuaTrak in the App Store and Google Play.
Everything here is changed in App Store Connect / Play Console. Name, subtitle
and keywords go live with the **next version you submit**; promotional text
can be changed **any time**, no review.

Character counts are checked. The full description lives in
`docs/app-store-submission.md` (one bullet to update, below).

---

## App Store

### App name (30 max) — 24
```
ImuaTrak: Paddle Tracker
```
The name is the strongest search signal. "ImuaTrak" alone tells a searcher
nothing; "Paddle Tracker" ranks for *paddle*, *paddling* and *tracker*.

### Subtitle (30 max) — 28
```
Outrigger & Dragon Boat Club
```
Was `Outrigger tracker & club app`, which never mentions dragon boats.

### Keywords (100 max, commas, no spaces) — 96
```
va'a,oc1,oc2,oc6,v1,dragonboat,surfski,sup,canoe,kayak,stroke,rate,lineup,crew,team,regatta,race
```
Rules: Apple already indexes every word in the name and subtitle (paddle,
tracker, outrigger, dragon, boat, club), so repeating them wastes space.
Singular is enough (Apple matches plurals). Revisit in ~6 weeks: App Store
Connect → Analytics → Sources → App Store Search shows which terms bring
people in.

### Promotional text (170 max) — 168
```
New: ✨ auto-balanced dragon boat lineups. Pick from 3 options balanced by weight and side, publish, and every paddler gets their seat by push. Free for your whole club.
```

### Description: lineup bullets (already updated in `docs/app-store-submission.md`)
Paste the whole description from there. The new lineup bullets:
```
• Boat lineups for OC1 to OC6 and dragon boats. Dragon boats get auto-fill: up to 3 lineups balanced left/right and bow/stern by weight and paddling side. Publish and every paddler gets their seat by push
• Paddlers' weights stay private: only they and their coaches can see them
```

### Screenshots (first 3 are what most people see)
Add a short caption above each screen. Suggested order:
1. **"Balance your dragon boat in one tap"** — the ✨ Auto-fill sheet with 3 options
2. **"Track every paddle"** — a finished session: map, pace, stroke rate
3. **"Run your whole club"** — club feed with the Upcoming events strip
4. **"Everyone knows their seat"** — a published lineup on an event
5. **"Live heart rate on your wrist"** — Apple Watch
6. **"Drop-ins sign up from your website"** — the drop-in page

### Ratings
The app now asks for a rating (Apple's own sheet) after a paddler's 3rd
real paddle (10+ minutes) or after a coach publishes a lineup, at most once
every 120 days. Apple shows it at most 3 times a year. It ships with the next
store build (it needs a native module).

---

## Google Play

### App name (30 max) — 27
```
ImuaTrak: Paddle & Club App
```

### Short description (80 max) — 78
```
Outrigger, dragon boat & surfski tracker with club calendar, lineups and chat.
```

### Full description
Use the App Store description. Google *does* index the full description, so
it's fine that sport names appear several times. Mentioning Android there is
fine on Play.

### Check the release track
`eas.json` submits Android builds to the **alpha** (closed testing) track. If
no build has been promoted to **Production**, the app isn't public on Google
Play, and the website's "Get it on Google Play" button leads nowhere for most
people. Play Console → Release → Production.

---

## Website (done in code)

- Sport pages: imuatrak.app/dragon-boat, /outrigger, /surfski, /sup
- `sitemap.xml` and `robots.txt`
- App details for search results (schema.org `MobileApplication`, plus FAQ
  answers on the sport pages)
- "Made with ImuaTrak" link under every drop-in form, including the embeds on
  club websites

After the site deploys: add imuatrak.app to **Google Search Console**
(search.google.com/search-console), verify it, and submit
`https://imuatrak.app/sitemap.xml`. That gets the new pages indexed in days
instead of weeks.

---

## Free promotion only you can do

- Ask your own club (and clubs you race against) to rate the app. Ratings in
  the first weeks after a listing change matter most.
- Post a short screen recording of ✨ Auto-fill in dragon boat and outrigger
  Facebook groups. Show the result ("balanced to 2 lb"), not the menus.
- QR flyer at regattas linking to imuatrak.app/dragon-boat (or /outrigger).
- Pitch paddling blogs and podcasts: an independent app built by a paddler,
  with auto-balanced dragon boat lineups.
