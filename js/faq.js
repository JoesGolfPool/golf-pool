// The admin FAQ. Plain data: the FAQ tab shows it, and a copy feeds the chat helper later.
// Keep answers short, in plain words, and true to the app; test/faq.test.js checks the facts that
// the code decides (scoring, payouts, button names). No emails, keys or private addresses here.

export const SECTIONS = [
  { id: 'start', title: 'Getting started' },
  { id: 'setup', title: 'Setting up a pool' },
  { id: 'week', title: 'During the week' },
  { id: 'board', title: 'The leaderboard and scoring' },
  { id: 'email', title: 'Emails' },
  { id: 'finish', title: 'Finishing and the season' },
  { id: 'support', title: 'Support and fixes' },
  { id: 'wrong', title: 'Something looks wrong' },
];

export const FAQ = [
  // ---- Getting started
  {
    id: 'first-steps', section: 'start', q: 'What do I do first?',
    a: 'Create the tournament, paste the odds (step 1), add your players (step 2), then send the invitations (step 3). The steps are numbered 1 to 7 on the Steps tab and each one opens when it is ready.\n\nOn a real week, do all of that on Monday or Tuesday so people have time to pick before the lock.',
    tags: ['begin', 'start', 'steps', 'order'],
  },
  {
    id: 'sign-in', section: 'start', q: 'How do I sign in, and why does Google warn me?',
    a: 'Sign in with Google using the address you were set up with. No other address works.\n\nGoogle says the app is not verified. That is expected: continue. Tick the box that lets the app send email. It can only send; it cannot read your mail.',
    tags: ['login', 'google', 'unverified', 'permission'],
  },
  {
    id: 'phone-admin', section: 'start', q: 'Can I use my phone for the admin page?',
    a: 'Use a computer for the admin page. Players can make their picks and see the leaderboard on their phones.',
    tags: ['mobile', 'computer', 'laptop'],
  },
  {
    id: 'owner-admin', section: 'start', q: 'What can the owner do that I cannot?',
    a: 'Only the owner can confirm a build that needs a database or server change (it shows as Needs a step in Support). Everything else on the admin page works the same for both of you.',
    tags: ['owner', 'admin', 'permissions', 'step'],
  },

  // ---- Setting up a pool
  {
    id: 'create-tournament', section: 'setup', q: 'How do I create a tournament?',
    a: 'Choose the tour, then the tournament, and click Create tournament. Stroke-play events only.\n\nIf the tournament has already started, the first tee fills in with a date at least a week away so picks stay open.',
    tags: ['new', 'tour', 'dp world', 'pga', 'create'],
  },
  {
    id: 'first-tee', section: 'setup', q: 'What is the first tee time, and why does it matter?',
    a: 'It sets when picks lock. The app fills it in by itself (7:00 AM Dubai time for the DP World Tour, 7:00 AM Eastern for the others), because ESPN has no real tee times. Correct it if you know the real time, especially in Asia or Australia, and check the lock time shown under it.\n\nYou can change it until picks lock.',
    tags: ['tee', 'lock', 'time', 'deadline'],
  },
  {
    id: 'odds', section: 'setup', q: 'Where do the odds come from, and how do I paste them?',
    a: 'Open the tournament winner page on Oddschecker (https://www.oddschecker.com/golf), select the golfer list from the first name to the last, copy it and paste it into step 1. One golfer per line also works, as Name +400 or Name 30/1.\n\nCheck the first few names, then click Save groups.',
    tags: ['oddschecker', 'paste', 'groups', 'step 1'],
  },
  {
    id: 'groups', section: 'setup', q: 'How are the six groups made?',
    a: 'Group 1 is the five favorites. The middle of the field is split across Groups 2 to 5 (about 17%, 23%, 28% and 32% of it). Group 6 holds the long shots, ranked 120 or worse. Each entrant picks one golfer from each group.',
    tags: ['group', 'favorites', 'long shots', 'split'],
  },
  {
    id: 'scheffler', section: 'setup', q: 'What is the Scheffler rule?',
    a: 'Your choice each week: one Group 1 golfer that nobody may pick. Tick the box under the odds in step 1 and choose the golfer. Set it before invitations go out, because it is fixed once they do.',
    tags: ['banned', 'exclude', 'group 1', 'rule'],
  },
  {
    id: 'add-members', section: 'setup', q: 'How do I add members and keep their names?',
    a: 'In step 2, type one per line or separate with commas. To show a name, write Name <email>, for example Friend Name <friend@example.com>. Then click Add to members.\n\nWith just an address, the name becomes the part before the @. The same address twice keeps the first name.',
    tags: ['players', 'names', 'email', 'format', 'step 2'],
  },
  {
    id: 'check-members', section: 'setup', q: 'Why should I check the member list before sending invitations?',
    a: 'Emails are real: whoever is on the list gets mail. The member list carries over from one tournament to the next and may hold old test names, so look it over before you send.',
    tags: ['old', 'test', 'invite all', 'members'],
  },

  // ---- During the week
  {
    id: 'send-invites', section: 'week', q: 'How do I send the invitations?',
    a: 'In step 3, write an optional message to players (a welcome or house rules), click Preview this email to see it in your own inbox, then click Send Email Invites and confirm. If someone says nothing arrived, ask them to check spam.',
    tags: ['invite', 'send', 'step 3', 'welcome', 'preview'],
  },
  {
    id: 'who-picked', section: 'week', q: 'How do I see who has picked?',
    a: 'Open the Entries tab, or step 4, which shows Waiting for picks with the names still to come. Use Send again in step 4 to nudge them.',
    tags: ['waiting', 'entries', 'reminder', 'step 4'],
  },
  {
    id: 'late-player', section: 'week', q: 'How do I add someone late?',
    a: 'Before the lock, click Add a player, then send from step 3. After the lock nobody can be added.',
    tags: ['add', 'late', 'new player'],
  },
  {
    id: 'change-picks', section: 'week', q: 'Can I change someone else\'s picks?',
    a: 'Yes, until the lock. On the Entries tab click Edit picks next to the player, swap a golfer and click Save and email. They get an email showing what changed.\n\nIf the change saved but the email did not go, their row shows Email the change.',
    tags: ['edit', 'swap', 'change', 'entries'],
  },
  {
    id: 'lock', section: 'week', q: 'When do picks lock, and can I unlock them?',
    a: 'They lock by themselves: Wednesday 11:59 PM Eastern, or an hour before the first tee if that is earlier. You can also click Lock picks early in step 4.\n\nThe lock is final. Nobody can change or add picks afterwards, including you.',
    tags: ['deadline', 'wednesday', 'lock early', 'final'],
  },
  {
    id: 'email-picks', section: 'week', q: 'What does Email picks do?',
    a: 'After the lock, Email picks (step 5) sends everyone the full list of entries and a button to the leaderboard. Everyone then sees who picked whom.',
    tags: ['step 5', 'picks email', 'everyone'],
  },
  {
    id: 'no-email', section: 'week', q: 'A player says they got no email. What now?',
    a: 'Ask them to check spam. Each player\'s link is theirs alone, so do not forward it. Check their address on the member list, then use Send again in step 4. If sending fails for everyone, see Something looks wrong.',
    tags: ['missing', 'spam', 'link', 'resend'],
  },

  // ---- The leaderboard and scoring
  {
    id: 'how-points-work', section: 'board', q: 'How are points scored?',
    a: 'A golfer who made the cut scores rank minus finishing place, plus finishing points. Finishing points: 1st to 10th get 300, 265, 235, 210, 190, 175, 160, 150, 140, 130; 11th to 15th 100; 16th to 20th 75; 21st to 30th 50; 31st to 45th 25; the rest 10. Ties share.\n\nA golfer who missed the cut scores rank, minus one place behind the last golfer who made it, minus 45. A rank 120 golfer gets a flat -45. A golfer who drops out before finishing two rounds counts as a missed cut.',
    tags: ['scoring', 'points', 'finish', 'missed cut', 'rank'],
  },
  {
    id: 'rank', section: 'board', q: 'What is a golfer\'s rank?',
    a: 'How many times longer a golfer\'s odds are than the favorite\'s, up to 120. The favorite is rank 1.',
    tags: ['odds', 'favorite', '120'],
  },
  {
    id: 'how-payouts-work', section: 'board', q: 'How are payouts worked out?',
    a: 'The entry is $10. Paid places are 18% of entries, rounded up, at most 9, weighted 38, 23, 17, 9, 6, 4, 3, 2 and 1.\n\nWith more than 10 entries, last place gets half the entry fee and, from 3rd down, the lowest paid place gets the entry fee. No place gets less than the one below it. Whole dollars, with any difference going to or from 1st. Ties share.',
    tags: ['money', 'prize', 'pay', 'percent', 'places', 'fee'],
  },
  {
    id: 'pay-blank', section: 'board', q: 'Why is there no Pay column before round 4?',
    a: 'Payouts are only final when play ends, so the leaderboard shows them in round 4 only. The R1, R2 and R3 views show standings and points.',
    tags: ['pay', 'round', 'hidden', 'money'],
  },
  {
    id: 'red-names', section: 'board', q: 'What do the colours and names mean on the leaderboard?',
    a: 'A golfer in red missed the cut or dropped out. Their points use the missed cut rule.\n\nA golfer in blue won the tournament. Blue only shows once the event is finished, so nobody is blue while play is on. Boards saved before this was added have no blue.\n\nGolfers show as Lastname, first initial (Scheffler, S.). Hold the name to see the full one.',
    tags: ['red', 'blue', 'winner', 'cut', 'colour', 'color', 'name', 'initial'],
  },
  {
    id: 'best-picks', section: 'board', q: 'What is the Best picks row?',
    a: 'The perfect card: the best-scoring golfer in each group, whether or not anyone picked them. It shows what a flawless entry would have scored, and it is not a real entrant.',
    tags: ['perfect', 'best', 'top row'],
  },
  {
    id: 'rounds', section: 'board', q: 'What do the R1 to R4 buttons do?',
    a: 'They show where things stood after each round. The latest round is the live standing. Only round 4 shows payouts.',
    tags: ['round', 'history', 'standings'],
  },
  {
    id: 'phone-desktop', section: 'board', q: 'What are the Phone and Desktop tabs on the leaderboard?',
    a: 'Phone is a list: tap a name to open that entrant\'s six picks. Desktop is a wide table with every pick and score on one row. Use whichever suits the screen.',
    tags: ['view', 'table', 'list', 'screen'],
  },

  // ---- Emails
  {
    id: 'auto-emails', section: 'email', q: 'What are automatic emails?',
    a: 'An optional card on the Steps tab. Click Allow automatic sending once, then tick the box for each tournament before it starts. Reminders go Tuesday and Wednesday about 5 PM Eastern to anyone who has not picked. Results go about 8 PM Eastern on the last day. A Monday finish or a doubtful score is held and you are emailed.',
    tags: ['reminders', 'timer', 'automatic', 'schedule'],
  },
  {
    id: 'reconnect', section: 'email', q: 'What does Reconnect Google do?',
    a: 'Automatic emails need a long-lived permission to send from the saved Gmail account when nobody is signed in. Reconnect Google stores it again. Use it if Test permission says Google no longer accepts it. Stop and forget permission deletes it and turns automatic emails off.',
    tags: ['permission', 'allow again', 'gmail', 'test permission'],
  },
  {
    id: 'who-emails-come-from', section: 'email', q: 'Whose email address do the emails come from?',
    a: 'Every real email (invitations, the picks email, results, the Season email, edited picks, reminders and the confirmations) comes from the one Gmail account that clicked Allow automatic sending, whoever presses the button. Anyone else who is an admin does not need their own Google sign-in to send.\n\nPreview buttons are the exception: they go from your own Google sign-in, to your own address, so you can see what the emails look like. Until someone allows automatic sending, emails you send by hand come from your own Gmail.',
    tags: ['sender', 'from', 'joe', 'gmail', 'automatic'],
  },
  {
    id: 'sign-in-to-send', section: 'email', q: 'Why do I see Sign in with Google to send?',
    a: 'Google\'s permission to send runs out after a while. Click the button and sign in again, then repeat what you were doing.',
    tags: ['expired', 'send', 'google'],
  },
  {
    id: 'results-email', section: 'email', q: 'When can I send the results email?',
    a: 'Email results (step 6) stays off until the tournament is final. Before you click it, read any warning in step 6, such as a name ESPN does not know or a possible withdrawal. Final standings are saved when you email results or end the pool.',
    tags: ['step 6', 'final', 'results', 'warning'],
  },

  // ---- Finishing and the season
  {
    id: 'end-pool', section: 'finish', q: 'How do I end a pool?',
    a: 'After you email the results, click End pool (step 7). It closes the pool and clears the admin page; the leaderboard stays. End pool and Cancel this pool cannot be undone.',
    tags: ['close', 'cancel', 'step 7', 'finish'],
  },
  {
    id: 'season-past', section: 'finish', q: 'What are the Season and Past tabs?',
    a: 'Season adds up every tournament with saved standings, by player name: fees, winnings and net. A minus means they owe. Past lists the final standings of every finished tournament, newest first; tap one to open it.\n\nThe practice run shows there too, and will be cleared before the first real tournament.',
    tags: ['totals', 'net', 'history', 'owe'],
  },

  {
    id: 'season-email', section: 'finish', q: 'How do I email the season standings?',
    a: 'Open the Season tab and click Send Season Results. Every player in the totals gets their own line (entries, fees, won, net) and the full table, from the Gmail account that allowed automatic sending. Preview this email sends one sample to you first.\n\nNothing is recorded, so it can be sent again; the confirm tells you how many players and tournaments it covers. A minus means the player owes.',
    tags: ['season', 'standings', 'email', 'totals', 'send'],
  },

  {
    id: 'pick-confirmation', section: 'email', q: 'Do entrants get an email when they save their picks?',
    a: 'Yes. Each time an entrant saves their picks on their own page, they get an email with their six picks, the entry fee and when picks lock, from the Gmail account that allowed automatic sending. A change sends a new one.\n\nIt only goes out while automatic sending is allowed (the Automatic emails card, Allow automatic sending). Without it, the entrant still sees their picks saved on screen. Preview the confirmation shows you the email first. Picks you enter or change for someone send their own email instead.',
    tags: ['confirmation', 'email', 'picks', 'save', 'entrant', 'automatic'],
  },

  // ---- Support and fixes
  {
    id: 'report-bug', section: 'support', q: 'How do I report a bug or ask for a change?',
    a: 'Open Support, then Bugs or Enhancements. Type a short title and notes (which page, what you clicked, what you expected, what happened) and click Add bug or Add idea. Give each item a priority: Low, Medium or High.\n\nDo not put names, email addresses or passwords in a report: its words are sent to GitHub and to Claude.',
    tags: ['bug', 'idea', 'enhancement', 'report', 'priority'],
  },
  {
    id: 'build-deploy', section: 'support', q: 'What do Verify and Build and Deploy do?',
    a: 'Verify and Build (a bug) or Build (an enhancement) has Claude write a fix and its test, then checks them. It takes a few minutes: Building, then Ready. Tap the row to see what changed.\n\nDeploy puts a Ready build live. Reload with Ctrl+Shift+R (Windows) or Cmd+Shift+R (Mac), or you may see the old page for up to 10 minutes. The owner gets an email when a build or deploy starts. Only one runs at a time, and avoid Deploy during a tournament unless it is urgent.',
    tags: ['build', 'deploy', 'fix', 'squisher', 'ready'],
  },
  {
    id: 'build-again', section: 'support', q: 'Why does it say Build again?',
    a: 'Either someone changed the same lines of the code since your build started, or a test failed when the build was combined with the latest code. Click Build again. If it fails twice, tell the owner.',
    tags: ['source changed', 'failed', 'retry'],
  },
  {
    id: 'statuses', section: 'support', q: 'What do Ready, Needs info, Needs a step and Failed mean?',
    a: 'Ready: built and tested. Ready, no test means it only changes how something looks, so check it by eye. Ready, tests changed means the build also altered an existing check; leave that one for the owner.\n\nNeeds info: tap the row, read the question, add the answer with Edit notes, then Build again. Needs a step: it needs a database or server change, so leave it for the owner. Failed: tap the row to see why, try Build again once, then tell the owner.',
    tags: ['status', 'needs info', 'failed', 'ready no test'],
  },

  // ---- Something looks wrong
  {
    id: 'monitoring', section: 'wrong', q: 'What do the Monitoring rows mean?',
    a: 'Support, then Monitoring, checks five things: Database, Send function, Timer, Gmail and Scores (ESPN). OK means it answered. Problem means it did not. Click Run again, and if a row stays red open Supabase logs and tell the owner what it says.\n\nGmail shows Problem when the send function is down or Google no longer accepts the stored permission. Try Reconnect Google.',
    tags: ['health', 'problem', 'ok', 'logs', 'check'],
  },
  {
    id: 'error-email', section: 'wrong', q: 'I got an email titled Golf pool: new error. What now?',
    a: 'Something broke for someone using the pages. Open Support, then Alerts, to read it. Dismiss it if it is harmless, or make it a bug. Tell the owner if you are not sure. You get at most three of these emails a day.',
    tags: ['alert', 'error', 'email', 'broke'],
  },
  {
    id: 'empty-board', section: 'wrong', q: 'The leaderboard is empty or the scores look wrong. What do I check?',
    a: 'Scores come from ESPN and are unofficial. Before the first round there are no scores. Check that the right tournament is chosen and that picks have locked. A name ESPN spells differently can show as not in the scores; step 6 warns about those.\n\nIf it still looks wrong, add a bug under Support with what you saw and a screenshot.',
    tags: ['scores', 'espn', 'blank', 'wrong', 'missing'],
  },
];
