// 英語ページの更新履歴（src/components/UpdateHistory.astro で表示）。
// 日本語版LP・トップの「更新履歴」を足したら、ここにも英語で足す（新しいものを上に）。
// 日本語ブログ・あみだくじなど英語版のないものは載せない。
const PRICING = '<a href="/en/pricing.html">paid plans</a>';

const PAID_CHART = (extra) => ({ date: '2026-11-21', isNew: true, text: `Launched ${PRICING} (7-Day Pass, monthly and yearly): export without the watermark and in higher quality. Also added ${extra}, plus “Create data with AI”. You can still create and export everything for free, as before.` });
const TEXT_STYLE = { date: '2026-11-07', isNew: true, text: 'Text is easier to read: choose a shadow strength, text outlines now scale with the font size, labels can be bold, and the “Title & source” settings have their own section.' };
const VIDEO_EXPORT = { date: '2026-10-10', text: 'Added video export: save your animation as an MP4 or WebM file, including from a phone browser.' };
const SAVE_BUTTON = { date: '2026-10-17', text: 'Added a “Save video” button to the timeline, and a save prompt when the preview finishes. If the page is opened inside an in-app browser (such as LINE), you are told up front that saving may not work.' };
const BGM = { date: '2026-11-27', isNew: true, text: 'Added background music: hear it in the preview and export it straight into your MP4 or WebM video. Tracks loop smoothly for longer videos and finish with a clean closing sting.' };
const SAFE_AREA = { date: '2026-12-05', isNew: true, text: 'After loading data, a “What we read” card shows which columns were used, the item count, the period and anything fixed automatically. Added a “Safe area” guide showing where TikTok, YouTube Shorts and Instagram Reels buttons and captions may cover your video (preview only; not exported).' };
const BAR_MOTION = { date: '2026-12-15', isNew: true, text: 'Bar chart race: added “Equal-width digits” so numbers do not jiggle while counting, “Overtaking speed” (a slider for how long bars take to move when ranks swap), and a “Set seconds per period” option for the video length.' };
const BAR_CAPTIONS = { date: '2026-12-17', isNew: true, text: 'Bar chart race: added captions. Show a short note during the periods you choose (for example “Financial crisis” at 2008), in its own space above or below the chart so it never covers it.' };
const RATIO_SIZES = { date: '2026-12-17', isNew: true, text: 'Text sizes now follow the aspect ratio you choose (sizes you set yourself are kept). Fixed the total value overlapping the year.' };
const CANVAS_RATIO = { date: '2026-12-16', isNew: true, text: 'Canvas size is now set by picking an aspect ratio (typing a width and height, and the auto-height option, have been removed). Landscape 16:9 and 4:3 videos now export at a higher resolution (16:9 at 960×540 standard or 1920×1080 HD).' };
const BAR_BLANKS = { date: '2026-12-16', isNew: true, text: 'Bar chart race: choose whether blank periods are hidden or filled from the values around them, and see where any value could not be read as a number.' };
const NEW_EDITOR = { date: '2026-12-10', isNew: true, text: 'Added a new editing screen. Work down the steps on the left (Data, Type, Chart elements, Text, Canvas, Motion, Sound) to build your video. Also added a background image, your own logo, your own music and design fonts (paid), more fonts, loading data from a URL (such as a Google Sheet), uploading images for your items, and a list of saved projects.' };
const GIF_EXPORT = { date: '2026-12-17', isNew: true, text: 'Added GIF export: choose 5, 10 or 15 seconds (up to 10 on phones) and drop the file straight into X, a blog or a note app. Free.' };
const SHARE_LINK = { date: '2026-12-19', isNew: true, text: 'Added share links: copy one link that holds your data and settings, and anyone who opens it sees the same chart. Nothing is stored on a server. Use “Copy share link” under Saved data. Links stay valid for 30 days. Free.' };
const AI_LINK = { date: '2026-12-19', isNew: true, text: 'Added a guide and ready-made scripts that let AI assistants build share links for you: the assistant puts the data and settings into a link, and opening it shows the same chart (you export the video in your own browser). Long links can be handed over as a page with an Open button. AI-made numbers can be wrong, so check the sources before you publish. Free.' };
const VERTICAL_BARS = { date: '2026-12-22', isNew: true, text: 'Bar chart race: added vertical bars (a column race). Choose “Vertical” under Type → Orientation: bars grow from the bottom and swap places left to right as ranks change. Free.' };
const CHART_HISTORY = [
  { date: '2026-07-10', text: 'Added support for a category column, with automatic colors per group and a legend.' },
  { date: '2026-07-01', text: 'You can now switch your data between the bar chart race and the line chart race.' },
  { date: '2026-06-29', text: 'Improved CSV / Excel import, including files with uncommon text encodings.' },
  { date: '2026-06-27', text: 'Added design options for playback, such as background color and grid lines.' },
  { date: '2026-06-25', text: 'Added backups: your work is saved automatically in your browser and can be restored.' },
  { date: '2026-06-24', text: 'Optimized for mobile: faster and easier to use on smartphones.' },
  { date: '2026-06-23', text: 'Added font and size settings.' },
  { date: '2026-06-20', text: 'GraphRace Studio launched.' },
];

export const UPDATES_EN = {
  home: [
    { date: '2026-12-25', isNew: true, text: 'Ranking Derby 2D: Adjusted how the race unfolds. Positions during the race now depend on each horse’s running style and the race length (finishing order is unchanged).' },
    { date: '2026-12-25', isNew: true, text: 'Ranking Derby 2D: Fixed the timeline showing a time longer than the race when dragged to the end.' },
    { ...VERTICAL_BARS },
    { date: '2026-12-21', isNew: true, text: 'Ranking Derby: Event Mode now shows the runners before each race. Winner cards, drum roll and podium are now Event Mode only.' },
    { ...AI_LINK, text: 'Bar, line and pie chart races: ' + AI_LINK.text },
    { ...SHARE_LINK, text: 'Bar, line and pie chart races: ' + SHARE_LINK.text },
    { ...GIF_EXPORT, text: 'Bar, line and pie chart races: ' + GIF_EXPORT.text },
    { ...RATIO_SIZES, text: 'Chart tools: ' + RATIO_SIZES.text },
    { ...BAR_CAPTIONS },
    { ...BAR_BLANKS },
    { ...CANVAS_RATIO },
    { ...BAR_MOTION },
    { date: '2026-12-12', isNew: true, text: 'Ranking Derby: Added a random finishing order and Event Mode to Ranking Derby. Pick the order at random, or run a party or event full screen with Event Mode. Both are part of the new Event Pass (30 days, one-time payment). A free rehearsal with sample names is available.' },
    { date: '2026-12-10', isNew: true, text: 'Bar, line and pie chart races: added a new editing screen. Work down the steps on the left (Data, Type, Chart elements, Text, Canvas, Motion, Sound) to build your video. Also added a background image, your own logo, your own music and design fonts (paid), more fonts, loading data from a URL (such as a Google Sheet), uploading images for your items, and a list of saved projects.' },
    { date: '2026-12-06', isNew: true, text: 'Ranking Derby: added themes to the 2D mode. In the Christmas theme, horses become reindeer and race on a snowy night course.' },
    { date: '2026-12-05', isNew: true, text: 'Bar, line and pie chart races: added a “What we read” card for your data and a “Safe area” guide showing where social app buttons may cover your video.' },
    { date: '2026-11-29', isNew: true, text: 'Home: the examples at the top are now real videos exported from each tool, including a new line chart race example.' },
    { date: '2026-11-28', isNew: true, text: 'Ranking Video: added background music. Choose from eight tracks, all free.' },
    { date: '2026-11-28', isNew: true, text: 'Ranking Derby: added race music, with six tracks each for 2D and 3D (some are free).' },
    { date: '2026-11-27', isNew: true, text: 'Ranking Video: the title card can now be hidden.' },
    { date: '2026-11-27', isNew: true, text: 'Ranking Video: added video export. Save your countdown as an MP4 or WebM file — no screen recording needed. It is free, with no watermark.' },
    { date: '2026-11-27', isNew: true, text: 'Ranking Derby: reorganized the settings panel into clear sections so it is easier to find what you need.' },
    { date: '2026-11-27', isNew: true, text: 'Bar, line and pie chart races: added background music. Export it into your MP4 or WebM video, ending with a clean closing sting.' },
    { date: '2026-11-24', isNew: true, text: 'Bar chart race: you can now adjust how round the corners are (0–100%) on rounded bars. Bars are sorted largest first by default, so your data appears in ranking order right away.' },
    { date: '2026-11-21', isNew: true, text: `Launched ${PRICING} (7-Day Pass, monthly and yearly) for watermark-free, higher-quality exports. Everything can still be created and exported for free. Also added transparent-background export and rounded bars to the chart races, fanfare volume and export quality to Ranking Derby, and “Create data with AI”.` },
    { date: '2026-11-07', isNew: true, text: 'Bar, line and pie chart races: clearer text with a new shadow-strength option and outlines that scale with the font size. The line chart race no longer jumps when the axis maximum is set to “Auto”.' },
    { date: '2026-10-26', text: 'Released the Pie Chart Race maker: pie and donut charts whose shares change over time, saved as MP4 or WebM.' },
    { date: '2026-10-24', text: 'Bar and line chart races: legend settings now live in one “Legend” section, with position, direction and background options.' },
    { date: '2026-10-23', text: 'GraphRace Studio is now available in English.' },
    { date: '2026-10-17', text: 'Ranking Derby: videos can now be saved as MP4, rendered frame by frame so they stay smooth even on slower devices.' },
    { date: '2026-10-10', text: 'Bar and line chart races: export your animation as an MP4 or WebM video, including from a phone browser.' },
    { date: '2026-08-02', text: 'Ranking Derby: added the 3D mode, where horses race on a realistic course. Switch modes with one click and keep your entries and settings.' },
    { date: '2026-07-07', text: 'Released the Ranking Video maker, where ranking cards slide across the screen.' },
    { date: '2026-07-04', text: 'Released the Tournament Bracket animator.' },
    { date: '2026-06-20', text: 'GraphRace Studio launched.' },
  ],
  'bar-chart-race': [
    VERTICAL_BARS,
    { ...AI_LINK },
    { ...SHARE_LINK },
    { ...GIF_EXPORT },
    RATIO_SIZES,
    BAR_CAPTIONS,
    BAR_BLANKS,
    CANVAS_RATIO,
    BAR_MOTION,
    NEW_EDITOR,
    SAFE_AREA,
    BGM,
    { date: '2026-11-24', isNew: true, text: 'You can now adjust how round the corners are (0–100%) on rounded bars. Bars are sorted largest first by default, so your data appears in ranking order right away.' },
    PAID_CHART('transparent-background export (MOV), rounded bars, images to the right of the bars, a total value display'),
    TEXT_STYLE,
    { date: '2026-10-24', text: 'Added a “Legend” section to the settings, gathering the category legend options (position, direction, text, background).' },
    SAVE_BUTTON,
    VIDEO_EXPORT,
    { date: '2026-10-01', text: 'Added video length presets (15, 30, 60 seconds or custom) and playback speeds (1x–8x), and made CSV import more reliable.' },
    ...CHART_HISTORY.filter((e) => e.date !== '2026-06-20'),
    { date: '2026-06-21', text: 'Added layout options for vertical social media videos.' },
    { date: '2026-06-20', text: 'GraphRace Studio launched.' },
  ],
  'line-chart-race': [
    { ...AI_LINK },
    { ...SHARE_LINK },
    { ...GIF_EXPORT },
    RATIO_SIZES,
    CANVAS_RATIO,
    NEW_EDITOR,
    SAFE_AREA,
    BGM,
    PAID_CHART('transparent-background export (MOV), text color for transparent exports, a total value display'),
    { ...TEXT_STYLE, text: TEXT_STYLE.text + ' The line no longer jumps when the axis maximum is set to “Auto”.' },
    { date: '2026-10-24', text: 'Added a “Legend” section to the settings. The category legend now has the same position, direction and background options as the bar chart race.' },
    SAVE_BUTTON,
    VIDEO_EXPORT,
    { date: '2026-09-28', text: 'Choose where names and values appear (line ends, legend, both or hidden), set the legend position, and customize text size and color.' },
    { date: '2026-09-25', text: 'Added video length presets, playback speeds, a legend toggle and Y-axis guide lines.' },
    ...CHART_HISTORY.filter((e) => e.date !== '2026-06-20'),
    { date: '2026-06-22', text: 'Added icons and the latest value at the end of each line.' },
    { date: '2026-06-20', text: 'GraphRace Studio launched.' },
  ],
  'pie-chart-race': [
    { ...AI_LINK },
    { ...SHARE_LINK },
    { ...GIF_EXPORT },
    { ...RATIO_SIZES, text: 'Text sizes now follow the aspect ratio you choose (sizes you set yourself are kept).' },
    CANVAS_RATIO,
    NEW_EDITOR,
    SAFE_AREA,
    BGM,
    PAID_CHART('transparent-background export (MOV), text color for transparent exports'),
    TEXT_STYLE,
    { date: '2026-10-26', isNew: true, text: 'Released the Pie Chart Race maker: switch between pie and donut, group small items into “Other”, fine-tune labels and the legend, and save as MP4 or WebM.' },
  ],
  'horse-race-ranking-maker': [
    { date: '2026-12-25', isNew: true, text: '2D: Adjusted how the race unfolds. Positions during the race now depend on each horse’s running style and the race length (finishing order is unchanged).' },
    { date: '2026-12-25', isNew: true, text: '2D: Fixed the timeline showing a time longer than the race when dragged to the end.' },
    { date: '2026-12-21', isNew: true, text: 'Event Mode now shows the runners before each race. Winner cards, drum roll and podium are now Event Mode only.' },
    { date: '2026-12-19', isNew: true, text: 'Reworked the result reveal in Event Mode: first place is shown large, followed by 2nd and 3rd, then everyone else, and you set how many places are revealed one by one on the Prizes screen. Older setup files still load.' },
    { date: '2026-12-12', isNew: true, text: 'Split Ranking Derby into separate 2D and 3D pages. Each page now shows only the settings it uses: icon images, captions, themes and race length in 2D; courses, running styles, coat colors, race seed, the course map and the field panel in 3D.' },
    { date: '2026-12-12', isNew: true, text: 'Added a random finishing order and Event Mode to Ranking Derby. Pick the order at random, or run a party or event full screen with Event Mode. Both are part of the new Event Pass (30 days, one-time payment). A free rehearsal with sample names is available.' },
    { date: '2026-12-06', isNew: true, text: 'Added themes to the 2D mode. In the Christmas theme, horses become reindeer and race on a snowy night course. Each reindeer wears a scarf in its horse’s color, so you can still tell them apart. Pick a theme from the picture cards; only the look changes, so the race and finishing order stay the same.' },
    { date: '2026-11-28', isNew: true, text: 'Added race music: pick from six tracks each for 2D and 3D. The music plays from the moment the gates open until the winner crosses the line, and you can listen before choosing. You can now also adjust the volume of the crowd and hoofbeats.' },
    { date: '2026-11-27', isNew: true, text: 'Tidied up the settings panel into clear sections: Play & save, Horses, Race, Screen & overlays, Intro & sound, and Results. Every section can be collapsed. The rider icon size now updates as soon as you move the slider.' },
    { date: '2026-11-21', isNew: true, text: `Launched ${PRICING} (7-Day Pass, monthly and yearly): export without the watermark, in 1080p, and with sound. Also added an export quality option, fanfare volume and crown decorations on the race card, and fixed the race title not showing before the start in 3D.` },
    { date: '2026-10-17', text: 'Videos can now be saved as MP4, rendered frame by frame so they stay smooth even on slower devices and play right away on phones.' },
    { date: '2026-08-02', text: 'Added the 3D mode, where horses race on a realistic course. The 2D and 3D versions can be switched with the buttons at the top of the tool.' },
    { date: '2026-07-18', text: 'Released Ranking Derby, a horse-race style ranking video maker.' },
  ],
  'ranking-video': [
    { date: '2026-11-28', isNew: true, text: 'Added background music: choose from eight tracks, listen before you pick, and set the volume. It plays in the preview and is included in your exported video. All tracks are free.' },
    { date: '2026-11-27', isNew: true, text: 'The title card can now be hidden.' },
    { date: '2026-11-27', isNew: true, text: 'Added video export: save your countdown as an MP4 or WebM file with no screen recording. Free, with no watermark.' },
    { date: '2026-11-21', isNew: true, text: `Launched ${PRICING} for other tools. The Ranking Video maker is not affected: every feature stays free, with no watermark.` },
    { date: '2026-07-07', text: 'Released the Ranking Video maker, where ranking cards slide in from the right.' },
  ],
  tournament: [
    { date: '2026-11-21', isNew: true, text: `Launched ${PRICING} for other tools. The Tournament Bracket animator is not affected: every feature stays free, with no watermark.` },
    { date: '2026-08-30', text: 'Added card background colors (white, soft gray, cream, lavender or a custom color).' },
    { date: '2026-08-14', text: 'Added card and image size settings.' },
    { date: '2026-07-04', text: 'Released the Tournament Bracket animator, where winners advance with animation.' },
  ],
};
