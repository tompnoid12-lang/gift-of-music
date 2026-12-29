'use strict';
// Builds personalized lyrics + Suno style tags from the tap-button brief.
// Mirrors the Muse-hosted store: lyrics are written by the server, then sent
// to Suno v6 in custom mode.
//
// The song's theme comes from THIS child's brief: the first interest they
// picked drives the title, the chorus imagery and the closing line. Space /
// galaxy imagery appears only when the child actually picked
// "Space and planets" (that is Bonnie's theme — she is the featured example,
// not the template for every child). Bonnie's signature vocabulary
// (sparkling / shining / "to the stars and back") lives ONLY in the space
// theme; every other theme speaks in its own imagery, including the shared
// hair/eyes lines and the opening hook.

const STYLES = {
  pop: {
    label: 'Pop',
    style: "bright upbeat pop, sparkling synths, punchy drums, handclaps, joyful vocal, big singalong chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished radio production, family-friendly",
  },
  rock: {
    label: 'Rock',
    style: "upbeat family rock, electric guitars, driving drums, energetic vocal, big singalong chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished production, family-friendly",
  },
  hip_hop: {
    label: 'Hip Hop',
    style: "playful kid-friendly hip hop, bouncy beat, cheerful rap verses, sung singalong chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished production, family-friendly, clean lyrics",
  },
  punk_pop: {
    label: 'Punk Pop',
    style: "fast fun punk pop, crunchy guitars, speedy drums, playful energetic vocal, big shout-along chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished production, family-friendly",
  },
  folk: {
    label: 'Folk',
    style: "warm acoustic folk, fingerpicked guitar, gentle fiddle, soft harmonies, heartfelt storytelling vocal, big singalong chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished production, family-friendly",
  },
  latin: {
    label: 'Latin',
    style: "warm latin pop, nylon-string guitar, gentle conga and shaker percussion, soft brass accents, joyful dancing vocal, big singalong chorus, children's personalized song, clear warm lead vocal, catchy repeating chorus with the child's name, polished production, family-friendly",
  },
};

const NEGATIVE_TAGS = 'country, twang, screaming, heavy metal, explicit, mumbling, lo-fi';

// One theme per interest chip (values mirror INTERESTS in public/app.js).
// titles: noun-phrase cores combined with the templates in TITLE_TEMPLATES.
// chant: the four chorus lines sung after "{name}, {name},".
// hook: the "{name}, {name}, …" line that opens and closes the song.
// hairLine / hairAlt: the verse-1 hair line, with and without a hair color.
// eyeLine / eyeAlt: the verse-1 eyes line, with and without an eye color.
const THEMES = {
  'space and planets': {
    titles: ['Galaxy', 'Rocket Ride', 'Trip to the Moon', 'Starlight Adventure'],
    intro: 'full of light',
    chant: [
      'shine across the sky',
      'flying oh so high',
      'dancing round the moon',
      'sing your shining tune',
    ],
    outro: 'We love you to the stars and back tonight',
    hook: 'shining bright',
    hairLine: 'With {hair} hair shining in the morning light',
    hairAlt: 'With a smile that shines in the morning light',
    eyeLine: 'And {eyes} eyes sparkling just like stars',
    eyeAlt: 'And bright eyes sparkling just like stars',
  },
  'dinosaurs': {
    titles: ['Dinosaur Roar', 'Dino Adventure', 'T-Rex Parade', 'Dino Land Day'],
    intro: 'stomping through the day',
    chant: [
      'stomp stomp, hear the dinos roar',
      'marching through the dino land',
      'roaring loud and having fun',
      'everybody stomp along',
    ],
    outro: 'Bigger than a T-Rex, our love for you tonight',
    hook: 'stomp stomp, roar roar',
    hairLine: 'With {hair} hair flying as you stomp around',
    hairAlt: 'With a mighty roar and a stomping sound',
    eyeLine: 'And {eyes} eyes wide at every dino roar',
    eyeAlt: 'And wide-open eyes at every dino roar',
  },
  'soccer': {
    titles: ['Soccer Star', 'Golden Goal', 'Game Day', 'Soccer Adventure'],
    intro: 'running down the field',
    chant: [
      'kick that ball and score a goal',
      'running fast and playing hard',
      'everybody cheer out loud',
      'you are our soccer star',
    ],
    outro: 'We love you more than every goal tonight',
    hook: 'kick it, kick it, score',
    hairLine: 'With {hair} hair flying as you chase the ball',
    hairAlt: 'With your head held high as you chase the ball',
    eyeLine: 'And {eyes} eyes locked on the goal',
    eyeAlt: 'And eager eyes locked on the goal',
  },
  'dancing': {
    titles: ['Dance Party', 'Twirl and Spin', 'Dance Floor Star', 'Happy Feet Day'],
    intro: 'twirling round the room',
    chant: [
      'dance dance, twirl and spin',
      'moving to the happy beat',
      'everybody clap along',
      'dancing makes the whole world grin',
    ],
    outro: 'We love you with every dance tonight',
    hook: 'twirl and spin around',
    hairLine: 'With {hair} hair swirling as you twirl around',
    hairAlt: 'With happy feet swirling round and round',
    eyeLine: 'And {eyes} eyes laughing as you spin',
    eyeAlt: 'And laughing eyes as you spin and spin',
  },
  'drawing': {
    titles: ['Rainbow Colors', 'Color Parade', 'Picture Perfect Day', 'Little Artist Day'],
    intro: 'drawing rainbows bright',
    chant: [
      'drawing rainbows in the air',
      'colors dancing everywhere',
      'every picture tells your story',
      'you make the whole world bright',
    ],
    outro: 'We love you in every color tonight',
    hook: 'colors, colors everywhere',
    hairLine: 'With {hair} hair tucked back while you draw',
    hairAlt: 'With a crayon in hand and a page to fill',
    eyeLine: 'And {eyes} eyes dreaming up the colors',
    eyeAlt: 'And dreamy eyes dreaming up the colors',
  },
  'animals': {
    titles: ['Animal Friends', 'Furry Friends Parade', 'Zoo Day Adventure', 'Animal Parade'],
    intro: 'with your animal friends',
    chant: [
      'playing with the puppies and the kittens',
      'every animal loves you so',
      'lions, bears and bunnies too',
      'everybody roar and sing along',
    ],
    outro: 'All the animals are cheering for you tonight',
    hook: 'roar, bark, purr and play',
    hairLine: 'With {hair} hair bouncing as the puppies play',
    hairAlt: 'With gentle hands for every furry friend',
    eyeLine: 'And {eyes} eyes kind to every creature',
    eyeAlt: 'And kind soft eyes for every creature',
  },
  'superheroes': {
    titles: ['Superhero Day', 'Cape and Courage', 'Super Adventure', 'Hero of the Day'],
    intro: 'brave and bold and true',
    chant: [
      'flying off to save the day',
      'brave and strong and kind at heart',
      'everybody cheers for you',
      'you are our superhero',
    ],
    outro: 'We love our superhero more tonight',
    hook: 'up, up and away',
    hairLine: 'With {hair} hair streaming like a cape behind',
    hairAlt: 'With a cape flying out behind you',
    eyeLine: 'And {eyes} eyes watching over everyone',
    eyeAlt: 'And brave eyes watching over everyone',
  },
  'music': {
    titles: ['Happy Tune', 'Sing Out Loud Day', 'Music Maker', 'Heart Song'],
    intro: 'singing out a tune',
    chant: [
      'sing a song and clap along',
      'music ringing everywhere',
      'every note is full of joy',
      'you put the song in our hearts',
    ],
    outro: 'We love you like our favorite song tonight',
    hook: 'sing it, sing it out loud',
    hairLine: 'With {hair} hair bouncing to the beat',
    hairAlt: 'With a song in your step and a beat in your feet',
    eyeLine: 'And {eyes} eyes dancing to the tune',
    eyeAlt: 'And happy eyes dancing to the tune',
  },
  'reading': {
    titles: ['Storybook Adventure', 'Storybook Tale', 'Book of Wonders', 'Story Time Day'],
    intro: 'turning page by page',
    chant: [
      'open up a storybook',
      'off on an adventure you go',
      'dragons, castles, tales to tell',
      'every page a brand-new wonder',
    ],
    outro: 'We love you more with every story tonight',
    hook: 'once upon a time',
    hairLine: 'With {hair} hair bent low over the page',
    hairAlt: 'With your nose in a book and a tale to tell',
    eyeLine: 'And {eyes} eyes racing down the page',
    eyeAlt: 'And eager eyes racing down the page',
  },
  'swimming': {
    titles: ['Splash Day', 'Splash Adventure', 'Swimming Star', 'Splish Splash Day'],
    intro: 'diving in the blue',
    chant: [
      'splash splash, in you go',
      'swimming like a little fish',
      'kicking through the water bright',
      'everybody splash along',
    ],
    outro: 'We love you more with every splash tonight',
    hook: 'splash, splash, splash along',
    hairLine: 'With {hair} hair dripping from the pool so blue',
    hairAlt: 'With a big splashy grin in the blue',
    eyeLine: 'And {eyes} eyes peeking through the spray',
    eyeAlt: 'And happy eyes peeking through the spray',
  },
  'trains': {
    titles: ['Train Ride', 'All Aboard Ride', 'Track Adventure', 'Little Engineer Day'],
    intro: 'riding down the track',
    chant: [
      'chugga chugga, choo choo choo',
      'clickety-clack along the line',
      'all aboard, the whistle blows',
      'riding trains is your delight',
    ],
    outro: 'We love you down the line and back tonight',
    hook: 'choo choo, all aboard',
    hairLine: 'With {hair} hair tousled by the passing wind',
    hairAlt: 'With a wave from the window as we roll along',
    eyeLine: 'And {eyes} eyes watching the world roll by',
    eyeAlt: 'And wide eyes watching the world roll by',
  },
  'cooking': {
    titles: ['Little Chef Day', 'Baking Day', 'Kitchen Dance', 'Sweet Treat Day'],
    intro: 'stirring something sweet',
    chant: [
      'stir it up and bake it sweet',
      'something yummy in the oven',
      'everybody take a taste',
      'you are our little chef',
    ],
    outro: 'We love you, sweet as pie, tonight',
    hook: 'stir it, bake it, taste it',
    hairLine: 'With {hair} hair dusted light with flour',
    hairAlt: 'With flour on your nose and a spoon in hand',
    eyeLine: 'And {eyes} eyes watching the oven door',
    eyeAlt: 'And hungry eyes watching the oven door',
  },
  'video games': {
    titles: ['Pixel Quest', 'Level Up', 'Game World Adventure', 'Pixel Adventure'],
    intro: 'questing through the game',
    chant: [
      'press start and play all day',
      'level up and beat the game',
      'collecting coins and stars',
      'you are our champion player',
    ],
    outro: 'We love you more than every high score tonight',
    hook: 'level up, game on',
    hairLine: 'With {hair} hair and a hero grin',
    hairAlt: 'With a hero grin, ready to play',
    eyeLine: 'And {eyes} eyes on the glowing screen',
    eyeAlt: 'And bright eyes on the glowing screen',
  },
  'pizza': {
    titles: ['Pizza Party', 'Slice of Fun', 'Pizza Day', 'Cheesy Good Day'],
    intro: 'smiling slice to slice',
    chant: [
      'grab a slice and share the fun',
      'cheesy smiles all around',
      'pizza party, here we go',
      'every slice is made with love',
    ],
    outro: 'We love you more than extra cheese tonight',
    hook: 'hot and cheesy',
    hairLine: 'With {hair} hair and a cheesy grin',
    hairAlt: 'With a great big cheesy grin',
    eyeLine: 'And {eyes} eyes on the pizza box',
    eyeAlt: 'And happy eyes on the pizza box',
  },
  'riding bikes': {
    titles: ['Bike Ride Day', 'Two-Wheel Adventure', 'Pedal Power', 'Ride and Shine'],
    intro: 'rolling down the road',
    chant: [
      'pedal pedal, off we go',
      'ring the bell and feel the breeze',
      'two wheels rolling, free and fun',
      'riding till the sun goes down',
    ],
    outro: 'We love you down every road tonight',
    hook: 'pedal on and ride',
    hairLine: 'With {hair} hair blowing in the breeze',
    hairAlt: 'With the wind rushing past your ears',
    eyeLine: 'And {eyes} eyes on the road ahead',
    eyeAlt: 'And bright eyes on the road ahead',
  },
  'school': {
    titles: ['School Day Star', 'Back to School', 'Classroom Star', 'School Adventure'],
    intro: 'learning something new',
    chant: [
      'abc and one two three',
      'raise your hand and shine so bright',
      'learning new things every day',
      'you are our school day star',
    ],
    outro: 'We love you more than every gold star tonight',
    hook: 'raise your hand',
    hairLine: 'With {hair} hair and your backpack on',
    hairAlt: 'With your backpack on and a morning smile',
    eyeLine: 'And {eyes} eyes bright and learning fast',
    eyeAlt: 'And bright eyes, learning fast',
  },
};

// No interest picked (or one we have no theme for): a joyful everyday song
// with no space imagery at all.
const FALLBACK_THEME = {
  titles: ['Happy Day', 'Sunny Day', 'Smile Day', 'Wonderful Day'],
  intro: 'laughing through the day',
  chant: [
    'laughing in the golden sun',
    'running through a happy day',
    'everybody sing along',
    'you make everything more fun',
  ],
  outro: 'We love you more and more each day and night',
  hook: 'happy day, happy day',
  hairLine: 'With {hair} hair bouncing as you run and play',
  hairAlt: 'With a great big smile to start the day',
  eyeLine: 'And {eyes} eyes full of laughter',
  eyeAlt: 'And laughing eyes full of fun',
};

const TITLE_TEMPLATES = [
  (name, core) => `${name}'s ${core}`,
  (name, core) => `${core} for ${name}`,
];

// Stable per-brief hash: the same brief always gets the same title, while
// different children land on different templates/cores — variety across
// customers without a single swapped-in fixed pattern.
function briefHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function themeFor(brief) {
  for (const raw of brief.interests || []) {
    const theme = THEMES[String(raw).trim().toLowerCase()];
    if (theme) return theme;
  }
  return FALLBACK_THEME;
}

// The built-in theme key a brief matches, or null when it would fall back.
// The auto-theme system (src/autothemes.js) only wakes up on a null here.
function matchedThemeKey(brief) {
  for (const raw of brief.interests || []) {
    const key = String(raw).trim().toLowerCase();
    if (THEMES[key]) return key;
  }
  return null;
}

function listText(items, fallback) {
  const arr = (items || []).filter(Boolean);
  if (!arr.length) return fallback;
  if (arr.length === 1) return arr[0];
  return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
}

// The "something special" chips are UI labels, not phrases that can follow
// "is" — pasting them verbatim sang "Leo is Has a big brother". Each chip
// maps to a singable verb phrase so verse 2 reads "Everybody knows {name}
// has a big bright smile, has a little sister and dreams of a puppy."
const SPECIAL_PHRASES = {
  'big bright smile': 'has a big bright smile',
  'heart of the home': 'is the heart of the home',
  'dreams of a puppy': 'dreams of a puppy',
  'loves to laugh': 'loves to laugh',
  'brave and kind': 'is brave and kind',
  'best hug giver': 'gives the best hugs',
  'has a big sister': 'has a big sister',
  'has a big brother': 'has a big brother',
  'has a little sister': 'has a little sister',
  'has a little brother': 'has a little brother',
  // Legacy chip from the example brief, still present in older stored briefs.
  'two little sisters': 'has two little sisters',
};

function specialText(items) {
  const phrases = (items || []).filter(Boolean).map((raw) => {
    const key = String(raw).trim().toLowerCase();
    if (SPECIAL_PHRASES[key]) return SPECIAL_PHRASES[key];
    // Unknown chip: lower-case the first letter so it can still follow the name.
    const s = String(raw).trim();
    return s.charAt(0).toLowerCase() + s.slice(1);
  });
  return listText(phrases, 'has a heart of gold');
}

function buildSong(brief, themeOverride) {
  const name = brief.nickname || brief.childName;
  const fullName = brief.childName || name;
  const age = brief.childAge;
  const hair = (brief.hairColor || '').toLowerCase();
  const eyes = (brief.eyeColor || '').toLowerCase();
  const interests = listText(brief.interests, 'playing and laughing');
  const special = specialText(brief.special);
  const extra = (brief.extraDetails || '').trim();
  const styleKey = STYLES[brief.style] ? brief.style : 'pop';
  const theme = themeOverride || themeFor(brief);

  const h = briefHash(JSON.stringify([name, age || '', brief.interests || [], brief.special || [], styleKey]));
  const core = theme.titles[Math.floor(h / TITLE_TEMPLATES.length) % theme.titles.length];
  const title = TITLE_TEMPLATES[h % TITLE_TEMPLATES.length](name, core).replace(/\s+/g, ' ');

  const ageLine = age ? `${name} is ${age} years old today` : `${name} is growing up today`;
  const hairLine = hair ? theme.hairLine.split('{hair}').join(hair) : theme.hairAlt;
  const eyeLine = eyes ? theme.eyeLine.split('{eyes}').join(eyes) : theme.eyeAlt;

  const chorus = theme.chant.map((line) => `${name}, ${name}, ${line}`);

  const lines = [
    '[Intro]',
    `${name}, ${name}, ${theme.hook}`,
    `${name}, ${name}, ${theme.intro}`,
    '',
    '[Verse 1]',
    ageLine,
    hairLine,
    eyeLine,
    `${name} loves ${interests}`,
    '',
    '[Chorus]',
    ...chorus,
    '',
    '[Verse 2]',
    `Everybody knows ${name} ${special}`,
    extra ? extra : `${fullName} brings everyone together, one and all`,
    'Sending all our love across the miles today',
    'In every note of this song, it is here to stay',
    '',
    '[Chorus]',
    ...chorus,
    '',
    '[Outro]',
    `${name}, ${name}, ${theme.hook}`,
    theme.outro,
  ];

  return {
    title,
    lyrics: lines.join('\n'),
    lines: lines.filter((l) => l && !l.startsWith('[')),
    style: STYLES[styleKey].style,
    negativeTags: NEGATIVE_TAGS,
    vocalGender: brief.gender === 'boy' ? 'm' : 'f',
  };
}

module.exports = { buildSong, STYLES, matchedThemeKey };
