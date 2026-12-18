# Yellowjacket Field Tool Kit

A web app for field service crews. It covers:

- job setup and daily reports;
- field tickets;
- plug and CT milling logs;
- tubing tallies and BHA drawings;
- JSA, observations and comments.

Every workbook is saved on the server. Tickets export to PDF and to Excel in a signature-page layout carrying your company's name and logo.

**Works offline.** Supervisors install it on a laptop, tablet or phone. After the first sign-in it opens with no internet:

- everything they enter is saved on the device;
- it uploads by itself once they're back online, at the hotel, at home or at the yard.

## Three ways to use it

| | How people get it | Offline |
|---|---|---|
| **Website** | Open the Render address in Chrome, Edge or Safari | Yes, once opened on that device |
| **Installed app** | On the site: **Get the app → Install app**. Adds a desktop or home-screen icon and its own window. On iPad/iPhone, use Share → Add to Home Screen in Safari. | Yes |
| **Desktop software** | Download the installer from GitHub Releases (Windows `.exe`, Mac `.dmg`) | Yes |

All three use the same site and the same accounts. Updates reach everyone automatically:

- the website and installed app update the next time they're opened online;
- the desktop software installs new GitHub releases by itself.

## Who can do what

| Role | Sees | Edits workbooks | Deletes workbooks | Manages accounts |
|---|---|---|---|---|
| **FTS** (field tool supervisor) | Workbooks they lead or are on the crew of | Same | No | No |
| **Dispatcher** | All workbooks in their district | No (view and export) | No | Adds and removes FTS accounts in their district |
| **Sales** | All workbooks in their district | No (view and export) | No | Adds and removes FTS and Dispatcher accounts in their district |
| **Manager** | All workbooks in their district | All in their district | In their district | Adds and removes FTS and Dispatcher accounts in their district |
| **Billing** | Approved workbooks in every district | Invoices only | No | No |
| **Admin** | Everything | Everything | Everything | Every account, every district, company settings |

All of these rules are checked on the server, not just hidden in the page.

**Crews (shift work).** Each workbook has a *lead tool hand* plus an optional *crew*: other supervisors (or managers) assigned to it, such as the night supervisor or a relief hand.
- Everyone on the crew can open and edit the workbook, and it is kept on their devices for offline work.
- The lead supervisor, a manager or an admin sets the crew from Job setup, or when creating the workbook. Crew members must be in the workbook's district.
- Saving by a crew member never changes the lead. Removing someone from the crew takes the workbook off their dashboard.

The site starts with one account: **Admin**. Its password is set privately in Render as `ADMIN_PASSWORD` and is never stored in GitHub. Sign-in names are not case-sensitive.

## Finishing a job: finalize, approve, bill

- **Finalize:** when the job is done, anyone on the crew clicks **Finalize**. The workbook locks for the supervisors and appears under **Waiting for your approval** on the district manager's dashboard, with a red count on the Dashboard button.
- **Approve or send back:** the manager (or an admin) reviews it, then either approves it or sends it back with a note.
  - **Approve & send to billing** locks the workbook (read-only) and puts it in the billing queue as a draft invoice. It stays on the dashboard marked *Sent to billing*.
  - **Send back** returns it to the crew, who see the note on their dashboard. They make the fixes and finalize again.
- **Archive:** a workbook goes to the **Archive** by itself once its invoice is finalized.
  - Managers, billing and admins can **Archive** any workbook by hand, or bring one back with **Back to dashboard**. The same button, in the workbook's top bar or on its row, switches it back and forth.
  - Filter the archive by **Year**, then **Month** (by job start date), and optionally by **Customer**.
  - Anyone can open archived workbooks to view or export them, with the same visibility rules as the dashboard.
  - FTS see the workbooks they led or crewed.
  - Dispatchers, sales and managers see their district.
  - Admins see everything.
- **Old workbooks:** managers and admins can change the lead and crew on an archived workbook, or **Reopen** it until it is invoiced. After that only an admin can reopen it, which voids the invoice number.
- **Offline:** a supervisor can finalize with no signal. It reaches the manager as soon as the device is back online.

## Customer sign-off on the field ticket

At the bottom of the **Field ticket** tab:
- **Customer signature:** the customer **draws** (finger, stylus or mouse) or **types** their signature. Add their printed name, title and date, then press **Accept signature**.
  - It prints on the signature line of every ticket page, with the name and "signed electronically" and the time.
  - **Clear signature** removes it so it can be signed again.
- **Customer stamp:** the **Stamp required** switch turns the stamp on or off. When on, a stamp box prints on the ticket above the signature.
  - The stamp has a heading (the customer) and two-column lines: column 1 is the customer's coding or description (AFE, GL code, approver…), column 2 the entry.
  - **Use last … stamp** copies the coding lines from that customer's last stamped ticket. The entries start blank.
- **Finalize:** finalizing warns if the ticket isn't signed or a required stamp has blank entries.

## Asset list: serial number lookup

An admin loads the company asset list (.xlsx) under **Tools → Asset list (serial number lookup)**. Loading a file replaces the whole list.
- After that, typing a serial number fills in the line by itself:
  - **Field ticket, Item #:** description, UOM, minimum and additional amounts, and additional days from the start and stop dates (5-day-minimum items allow 5 days).
  - **Daily report cost line, Serial / part #:** description and price. The first day uses the first-day rate; later days use the additional-day rate.
  - **Adding a tool to the register:** the tool's name.
- Suggestions appear while typing. A note shows the unit and any pricing notes, for example *not priced*.
- Each phone and laptop keeps a copy of the list, so lookups work offline. It refreshes after an admin loads a new list.
- The list lives in the database only. It is not in the code on GitHub.

## Revenue turned in

The dashboard keeps a **live tally of revenue turned in this month, per district**, with a company total. It starts over on the 1st.
- A workbook counts in the month its crew **finalized** it, at its field ticket amount.
- A workbook that is sent back drops out until it is finalized again.
- **Month / Year report:** pull up any past month, or a year by district and month with totals. Click a month to open it. **Download CSV** exports the year report.
- The utilization panel also shows each district's revenue for the month and year to date, under the district total (and a revenue row in the year tally).
- Managers, billing and admins see every district; dispatchers and sales see their own. Supervisors don't see revenue.
- The dashboard's **District** filter applies here too.

### FTS status
In the utilization panel each supervisor's status follows the workbooks automatically: **On a job** while they have an open workbook, **Available** when not. The district's manager or dispatcher (or an admin) can use **Change status** to mark a hand out — PTO, Sick, Training, Days off, or Other (with a note) — from a first day to an optional last day. Time out can be entered ahead of time (shown as upcoming), and once the last day passes the status goes back to automatic. Status does not change days worked; use Edit days for that.

## Alerts: no activity for 24 hours

If nobody on a workbook's crew (lead or crew) has opened or saved an open workbook for **24 hours**, an alert goes to that crew and to the district's **dispatchers and managers**.
- It repeats every 24 hours until someone opens it.
- **In the app:** an **Alerts** button and panel on the dashboard, with **Open workbook** and **Dismiss**. Workbook rows show *No activity 30 h*.
- **Push notifications:** **Turn on notifications on this device** subscribes that phone or computer.
  - Works in Chrome, Edge and Firefox, on Android, and on iPhone once the app is added to the Home Screen.
  - The desktop app shows a system notification while it is open.
- **Timing:** opening counts when it reaches the server. A workbook used offline counts once it syncs.
- **Free Render plan:** the server sleeps after about 15 minutes without visitors and checks for quiet workbooks only while awake. Alerts are dependable on a paid plan, or with an uptime monitor pinging the site.

## Billing

- Approved workbooks arrive on the **Billing** page with a draft invoice copied from the field ticket, priced from the price book.
- Billing reviews the invoice on the workbook's **Invoice** tab and can:
  - change the date, terms, PO and memo;
  - change, add or remove lines.
- **Finalize invoice** gives it the next invoice number and locks it. The workbook shows as *Invoiced*. An **Invoice PDF** is available at any point.
- **Return to manager** (with a note) puts it back in the manager's approval queue.
- **Price book** (Billing page): item codes, prices, additional-day, sale and lost-in-hole prices, and which drawing-library tool each rental item covers.
- Sending invoices to an accounting package is not connected yet.

## Tools

- **Register:** dispatchers, managers and admins add serialized tools on the **Tools** page.
- Every tool has a status: *Available, On job, Inspection, Repair, Sold, Lost in hole* or *Retired*.
- **Check out:** on a workbook's **Tools** tab, the crew checks out tools that are available in their district's yard.
  - A tool on one job cannot be checked out to another. The server enforces this, so it needs an internet connection.
- **Check in:** each tool comes back as **Returned**, **Sold to customer** or **Lost in hole**.
  - Returned tools go to *Inspection*. A dispatcher or manager passes them (Available) or sends them to repair.
  - Sold and lost tools come off the available register.
  - Managers and dispatchers can check tools in after a workbook is finalized; the Tools page links to the workbook.
- **Tool charges:** **Add tool charges to the field ticket** adds:
  - a rental line per tool: first day, plus additional days from check-out to check-in;
  - a sale or lost-in-hole line where that applies.
  - Running it again replaces those lines.
- **History:** every tool keeps every job it went on, the days out and every status change.
- **Finalize reminder:** finalizing warns if tools are still checked out.

## Files on a workbook

Managers, admins and the crew can attach reports, procedures, photos and other files to a workbook (**Files** tab, up to 20 MB each, 150 MB per workbook).
- **In the field:** files are copied onto the crew's devices in the background, so they open with no signal.
- **After approval:** files stay with the workbook, including in the archive.
- **Removing files:** the person who added a file can remove it while the job is open. Managers and admins can remove any file.

## FTS utilization (home page)

For every supervisor the viewer can see, the home page shows:
- **Days worked:** this month's days worked. Each daily report date is credited to the people on the workbook (lead and crew) when that day is first saved, and it stays with them even if the workbook is later reassigned. Job setup shows each person's days on that job.
- **Utilization:** days worked ÷ days so far this month.
- **Status:** **In**, or **Available** if they have no workbook in progress.
- **Current job:** company, lease and well, job type, ticket, start date, day on the job and last report.
- **Running total:** the job's total to date, from the daily cost estimates (or the ticket when there are no daily reports).

Supervisors see their own row. Dispatchers and sales see their district. **Managers and admins see every district**, but a manager corrects days only in their own district.

**By district.** Supervisors are grouped under their home district. Each district has a total row:
- **District utilization** = days worked on that district's workbooks, by anyone ÷ (the district's own hands × days).
- **Borrowed hands:** when a supervisor works a job in another district, those days count for the district they worked in.
  - They show under that district as *Borrowed from …*.
  - Their own row says where the days were worked.
  - Their home district shows the days worked elsewhere.
  - Because of borrowed days, a district's utilization can pass 100%.
- Managers can put a supervisor from another district on their workbook (as lead or crew) to borrow them.

**District filter.** On the dashboard, everyone who can see more than one district (managers, billing, admins) gets a **District** filter. It filters both the workbooks and the FTS utilization (month view and year tally).

**Past months and the year tally.** Utilization is kept for every month and can be pulled up at any time:
- Pick a **Year**, then a **Month**, to see that month's days worked and utilization.
- **Year tally** shows each supervisor's days worked month by month for the year, with year-to-date totals. Click a month to open it.
- It is always worked out from the workbooks and corrections, so a late daily report or a correction updates the history too.

**Correcting days worked.** A district's manager (or an admin) clicks **Edit days** on a supervisor's row.
- A calendar shows the month, with the days credited from workbooks marked by ticket.
- Click a day to switch it between worked and not worked, for example yard work, training or a day reported in error. Pick a reason and save.
- Corrected days are outlined. Click one again to go back to what the workbooks say. Future days can't be changed.
- Corrections change utilization only. They don't change the workbooks or the tickets.

## Saving

Every change saves automatically. **Save now** (or Ctrl+S) forces a save at any time:
- **Online:** it saves and uploads immediately.
- **Offline:** it saves on the device, and the work uploads by itself when there's signal.

## How offline saving works

- **Saving:** every change saves on the device immediately. The chip at the top shows "All uploaded", "Offline · 3 waiting" or "Uploading…". Click it to see what's waiting.
- **New workbooks:** a supervisor can start a workbook with no signal. It uploads once and is never duplicated.
- **Merging:** if a manager edits a workbook while the supervisor works on it offline, the two copies are merged section by section. For example, the manager's ticket change and the supervisor's daily report both survive.
- **Clashes:** only when both changed the *same* section (job setup, ticket, tally, and so on) does the supervisor get asked "Mine or theirs?" for that section.
- **Sign-in:** a device stays signed in for 30 days of no use, and it is renewed every time it connects. Removing an account or resetting its password locks that device out the next time it connects.
- **Signing out:** with work not yet uploaded, the app warns first. That work stays on the device and uploads at the next sign-in.
- **Needs internet:** the Team page, deleting workbooks, and opening a workbook that has never been opened on that device. A supervisor's own workbooks are kept on their device automatically.

## Deploying (GitHub + Render)

1. **GitHub:** this repository.
2. **Render:**
   1. Go to *New → Blueprint* and pick this repository.
   2. Enter `ADMIN_PASSWORD` when asked.
   3. Render creates the web service and the Postgres database from `render.yaml`.
   4. Open the `https://…onrender.com` address and sign in as **Admin**.
3. **Team page:** set the company name, logo, remit-to lines, districts and tax rates. Then add managers, who add their own FTS and dispatcher accounts.

> **Free trial plans:** `render.yaml` uses Render's free plans.
> - The site sleeps after 15 minutes idle, and the first visit after that takes about a minute.
> - **Render deletes a free database after 30 days.**
>
> Before entering real tickets, change both `plan:` lines (`starter` for the web service, `basic-256mb` for the database) or change the plans in Render's dashboard.

### Desktop software (GitHub Actions)

1. `desktop/config.json` holds the site address (`https://field-tool-kit.onrender.com`). If the address changes, edit it there, or add an `APP_URL` repository variable in GitHub.
2. Go to *Actions → Desktop app → Run workflow* and enter a version such as `1.0.0`. GitHub builds the Windows and Mac installers (about 10 minutes) and publishes them under *Releases*.
3. Put the Releases link in Render as `DESKTOP_DOWNLOAD_URL`, for example `https://github.com/OWNER/field-tool-kit/releases/latest`. The site's **Get the app** page then shows a Download button.

For a new desktop version, run the workflow again with a higher number. Installed copies update themselves.

The installers are not code-signed, so you'll see these warnings on first install:
- **Windows:** "Windows protected your PC". Click *More info → Run anyway*.
- **Mac:** right-click the app and choose *Open* the first time.

Removing the warnings needs a code-signing certificate (Windows, about $100–400 a year) or an Apple Developer account ($99 a year).

### Updating the site

Push to GitHub and Render redeploys automatically.

The page is built from `build/src`. After editing there, run `npm run build` to regenerate `public/index.html` and `public/sw.js`, then push.

## Try it on your computer

You need Node.js 18 or newer.

```
npm install
npm run dev      # in-memory database, nothing kept; sign in as Admin / Admin1!
npm test         # ticket math against a 33-line reference ticket + 75 server checks
```

Desktop app against your local server:

```
cd desktop && npm install && FTK_URL=http://localhost:3000 npm start
```

## Security notes

- Passwords are stored only as bcrypt hashes.
- Sign-in uses an httpOnly, secure cookie.
- Sign-in attempts are rate-limited.
- Data saved on a device stays in that browser or app's private storage until it is uploaded. A lost laptop with un-uploaded work loses that work, so upload when you can.
- Back up the database from Render's dashboard. Each workbook can also be downloaded as a `.json` backup, PDF or Excel file.

## Ticket math

For each line:
- **Subtotal** = qty × (minimum amount × min days + add'l amount × add'l days)
- **Total** = subtotal less the line's discount %

For the ticket:
- **Subtotal** is the sum of the line totals.
- **Tax** = the job's tax rate × the totals of lines marked *Tax*.
- **Amount due** = subtotal + tax.

### Tubing tally: pulling out and highlights
**Reverse order for pulling out** flips the joint list so the top joint is first (the first joint becomes the last). In that order the columns read joints pulled, joints left in the hole, tubing pulled and the end of tubing after each pull; press it again to go back to the running-in order. The marker button on each row highlights the whole line, just the length, just the note, or both, in yellow, green or pink (e.g. last joint tallied, last joint in the hole). Remove one highlight from the row's marker, or all of them with **Remove all highlights**. The reversed order and highlights carry through to the PDF and Excel.

### Dispatch log (load-out)
The **Dispatch log** tab sits between Job setup and Daily reports — step 2 of a job, when the tools are loaded out of the shop. It follows the paper *Dispatch Log Sheet / Product Removal Record*:
- **Header**: customer, lease/well, county, state, start date, customer rep and phone, PO/AFE, field, rig, ticket (DT) number, trucking company, workstring, drill collars and casing are the *same fields* as Job setup — edit them in either place. Call and ship date/time, directions, comments, drift ID, tubing, upset/collar OD, washpipe and the three inspectors belong to the log; tubing, drift and the FTS inspector show hints from the tally, BHA and job setup.
- **Tools**: qty, serial, description, ID, OD, GR, FN OD/length, length, inspection initials (1st/2nd/3rd), date checked back in, used yes/no. A serial fills from the asset list (description, OD read from the description), the BHA tab and the tool register; everything can be typed over. Min ID and max OD are worked out (or overridden) and checked against the casing drift ID.
- **Linked**: check the listed tools out to the job in the tool register; tools checked back in fill their date; send tools to a BHA (drawing picked from the description); add tools to a day's cost estimate priced from the asset list; a BHA tool's serial fills its sizes from the dispatch log. Next-step buttons go Job setup → Dispatch log → Daily reports.
- **Dispatchers** can fill in the dispatch log (and its shared header fields) on their district's workbooks; the server ignores any other changes from them.
- PDF (landscape, like the paper form) and an Excel sheet whose shared header cells are formulas to General Info.
