// The first-run tour: what each step says and where it points. Pure data and rules, so it is unit-tested.
// `target` is a CSS selector for the thing to highlight; a step whose target is not on screen is shown in the middle instead.

export const TOUR_STEPS = [
  { id: 'welcome', title: 'Welcome to DART', text: 'DART keeps every course, video and workshop moving, and tells each person what to do next. This quick tour shows where things are. It takes about a minute.' },
  { id: 'mywork', target: '.nav a[href="#/my-work"]', title: 'My Work: your day starts here', text: 'Your next task sits at the top. Mark it done, start it, or report a blocker if you are stuck. Anything overdue is flagged so nothing slips.' },
  { id: 'projects', target: '.nav a[href="#/projects"]', title: 'Projects', text: 'Every course and event. Open one to see its milestones, tasks, team and timeline. Anyone can start a new project from a template.' },
  { id: 'portfolio', target: '.nav a[href="#/portfolio"]', title: 'Portfolio', text: 'For managers: how every project is doing at a glance, plus a list of open blockers that need attention.', when: (me) => me.permission === 'admin' || me.permission === 'pm' },
  { id: 'templates', target: '.nav a[href="#/templates"]', title: 'Templates', text: 'Reusable recipes for tasks, modules and whole projects, so you never start from a blank page.' },
  { id: 'people', target: '.nav a[href="#/people"]', title: 'People and chat', text: 'See your team, who is online (the green dot), and chat one to one or in groups. In a chat, use the tag button to link a course, milestone or task. One click opens it.' },
  { id: 'search', target: '[data-action="search.open"]', title: 'Search everything', text: 'Find any course, milestone, task or person. Press the / key anywhere to open it.' },
  { id: 'inbox', target: '.bell', title: 'Notifications and email', text: 'Assignments, blockers and “your turn” alerts land here. You choose whether they also come by email, right away or in one daily recap.' },
  { id: 'calendar', target: '[data-action="calfeed.open"]', title: 'Your tasks in Google Calendar', text: 'Turn on a private link and your tasks appear in Google Calendar, next to the rest of your week.', route: 'my-work' },
  { id: 'task', target: '[data-action="task.new"]', title: 'Add a task of your own', text: 'Jot down anything that is not part of a project. In any task you can attach a file from Google Drive, add notes and set dates.', route: 'my-work' },
  { id: 'avatar', target: '.me-btn', title: 'Make it yours', text: 'Open your account menu (this picture) and choose “Make my avatar” to design a little character of yourself. Your team will see it everywhere.' },
  { id: 'done', title: 'You are all set', text: 'You can replay this tour any time from your account menu, the picture at the top right. Have a good one!' },
];

/** The steps this person should see on this screen: some are for managers only, some only make sense on My Work. */
export function stepsFor(me, routeName) {
  return TOUR_STEPS.filter((s) => (!s.when || s.when(me)) && (!s.route || s.route === routeName));
}

export const tourKey = (userId) => `dart.tour.${userId}`;
