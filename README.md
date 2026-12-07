# RE-Mind

A mobile app (installable web app) that keeps you on top of school and your day.

- **Daily checklist** that comes back every day, with streaks and an evening check-in that keeps nagging until everything is ticked.
- **My checklist** for things you need to schedule, with a reminder at the date and time you pick.
- **Assignments** with due dates, missing and late tracking, and import from a school calendar (.ics) feed.
- **Grades** per class with a goal, trend, and a flag when you fall below goal.
- **First-run setup** asks your name, goals, reason, obstacles and preferred tone, then uses the answers in reminders, default grade goals and the Report page.
- **Call-outs** when a grade drops, work is not turned in, or late work becomes a pattern. They stay on the Today screen until acknowledged.
- **Report** page: streak, on-time rate, missing work, late log, grades below goal.

## Run it

No build step. The app lives in `public/`. Serve it over HTTP and open it:

```
python3 -m http.server 8000 --directory public
```

## Reminders while the app is closed

A phone only runs the app's code while it is open, so the app uploads its list of upcoming reminders (the next two weeks) to the Worker. A Durable Object per phone (`src/push.js`) wakes at each reminder time and sends it as a Web Push message. Each phone's signing key is created on first use and kept in that object's storage, so there are no secrets to set up. On iPhone this needs iOS 16.4 or later and the app added to the Home Screen.

## School data

In Settings, choose "Connect a school calendar", pick Schoology, Canvas, Google Classroom or Other, and paste the calendar link from your school system. RE-Mind then syncs assignments each time it opens. Any system that can export an .ics file also works through "Import .ics file".

Most school sites block a web page from reading their calendar link directly, so the app falls back to a small relay at `api/feed` (`src/worker.js`). The relay runs when the app is hosted on Cloudflare Workers, which `wrangler.jsonc` sets up: connect the repository in the Cloudflare dashboard and it deploys with `npx wrangler deploy`. On hosts without it (such as GitHub Pages), use the file import.

Calendar links carry assignments and due dates only. For grades, use "Scan a screenshot" on the Grades tab: take a screenshot of your grades page and the app reads the class names and percentages for you to confirm. The reading happens on the device (files in `public/ocr/`), so screenshots are never uploaded. Assignments and grades can also be typed in, one per line, with "Type several".

## Team emails and texts

On the Plan tab, "Paste an email or text" or "Scan a screenshot" reads a team or school message (for example a daily Blast email) and finds the practices, games and events in it, with dates, times and places (`public/events.js`). You check the list, then RE-Mind reminds you before each one (1 hour by default, changeable in Settings). A message saying something is cancelled removes the matching event. Messages are read on the device and never uploaded.

Settings, Email, "Connect Outlook email" signs in to one or more Outlook or Microsoft 365 accounts (Microsoft sign-in with PKCE, read-only `Mail.Read`) and checks new emails whenever the app is open, optionally only from senders such as "blast". Found events are added with reminders automatically (or shown for review first if "Add events without asking" is off). It needs an app registration in Microsoft Entra: put its Application (client) ID in `MS_CLIENT_ID` in `public/app.js`, and add the redirect URIs `https://appp.gmaccook11.workers.dev/` (Single-page application) and `msauth.com.gmaccook11.remind://auth` (Mobile and desktop applications).

## Put it on a phone

Deploy to Cloudflare Workers as above (or host `public/` on any HTTPS static host), open the link, and choose "Add to Home Screen". All data stays on the device.
