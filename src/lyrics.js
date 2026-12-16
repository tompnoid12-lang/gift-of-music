'use strict';
// Builds personalized lyrics + Suno style tags from the tap-button brief.
// Mirrors the Muse-hosted store: lyrics are written by the server, then sent
// to Suno v6 in custom mode.
//
// The song's theme comes from THIS child's brief: the first interest they
// picked drives the title, the chorus imagery and the closing line. Space /
// galaxy imagery appears only when the child actually picked
// "Space and planets" (that is Bonnie's theme — she is the featured example,
// not the template for every child).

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
};

const NEGATIVE_TAGS = 'country, twang, screaming, heavy metal, explicit, mumbling, lo-fi';

// One theme per interest chip (values mirror INTERESTS in public/app.js).
// titles: noun-phrase cores combined with the templates in TITLE_TEMPLATES.
// chant: the four chorus lines sung after "{name}, {name},".
// sparkle: how the eyes line ends (only the space theme mentions stars).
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
    sparkle: 'sparkling just like stars',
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
    sparkle: 'sparkling when you smile',
  },
  'soccer': {
    titles: ['Soccer Star', 'Golden Goal', 'Big Game Day', 'Soccer Adventure'],
    intro: 'running down the field',
    chant: [
      'kick that ball and score a goal',
      'running fast and playing hard',
      'everybody cheer out loud',
      'you are our soccer star',
    ],
    outro: 'We love you more than every goal tonight',
    sparkle: 'sparkling when you smile',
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
    sparkle: 'sparkling when you smile',
  },
  'drawing': {
    titles: ['Rainbow Colors', 'Colors Everywhere', 'Picture Perfect Day', 'Little Artist Day'],
    intro: 'drawing rainbows bright',
    chant: [
      'drawing rainbows in the air',
      'colors dancing everywhere',
      'every picture tells your story',
      'you make the whole world bright',
    ],
    outro: 'We love you in every color tonight',
    sparkle: 'sparkling when you smile',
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
    sparkle: 'sparkling when you smile',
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
    sparkle: 'sparkling when you smile',
  },
  'music': {
    titles: ['Happy Tune', 'Sing Out Loud Day', 'Music Maker', 'Song in Your Heart'],
    intro: 'singing out a tune',
    chant: [
      'sing a song and clap along',
      'music ringing everywhere',
      'every note is full of joy',
      'you put the song in our hearts',
    ],
    outro: 'We love you like our favorite song tonight',
    sparkle: 'sparkling when you smile',
  },
  'reading': {
    titles: ['Storybook Adventure', 'Once Upon a Time', 'Book of Wonders', 'Story Time Day'],
    intro: 'turning page by page',
    chant: [
      'open up a storybook',
      'off on an adventure you go',
      'dragons, castles, tales to tell',
      'every page a brand-new wonder',
    ],
    outro: 'We love you more with every story tonight',
    sparkle: 'sparkling when you smile',
  },
  'swimming': {
    titles: ['Splash Day', 'Big Splash Adventure', 'Swimming Star', 'Splish Splash Day'],
    intro: 'splashing in the blue',
    chant: [
      'splash splash, in you go',
      'swimming like a little fish',
      'kicking through the water bright',
      'everybody splash along',
    ],
    outro: 'We love you more with every splash tonight',
    sparkle: 'sparkling when you smile',
  },
  'trains': {
    titles: ['Train Ride', 'All Aboard Day', 'Down the Track', 'Little Engineer Day'],
    intro: 'riding down the track',
    chant: [
      'chugga chugga, choo choo choo',
      'clickety-clack along the line',
      'all aboard, the whistle blows',
      'riding trains is your delight',
    ],
    outro: 'We love you down the line and back tonight',
    sparkle: 'sparkling when you smile',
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
    sparkle: 'sparkling when you smile',
  },
};

// No interest picked (or one we have no theme for): a joyful everyday song
// with no space imagery at all.
const FALLBACK_THEME = {
  titles: ['Happy Day', 'Sunshine Day', 'Big Smile Day', 'Wonderful Day'],
  intro: 'laughing through the day',
  chant: [
    'laughing in the sunshine',
    'running through a happy day',
    'everybody sing along',
    'you make everything more fun',
  ],
  outro: 'We love you more and more each day and night',
  sparkle: 'sparkling when you smile',
};

const TITLE_TEMPLATES = [
  (name, core) => `${name}'s ${core}`,
  (name, core) => `${core} for ${name}`,
  (name, core) => `${name} and the ${core}`,
  (name, core) => `${name}'s Big ${core}`,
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

function listText(items, fallback) {
  const arr = (items || []).filter(Boolean);
  if (!arr.length) return fallback;
  if (arr.length === 1) return arr[0];
  return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
}

function buildSong(brief) {
  const name = brief.nickname || brief.childName;
  const fullName = brief.childName || name;
  const age = brief.childAge;
  const hair = (brief.hairColor || '').toLowerCase();
  const eyes = (brief.eyeColor || '').toLowerCase();
  const interests = listText(brief.interests, 'playing and laughing');
  const special = listText(brief.special, 'a heart of gold');
  const extra = (brief.extraDetails || '').trim();
  const styleKey = STYLES[brief.style] ? brief.style : 'pop';
  const theme = themeFor(brief);

  const h = briefHash(JSON.stringify([name, age || '', brief.interests || [], brief.special || [], styleKey]));
  const core = theme.titles[Math.floor(h / TITLE_TEMPLATES.length) % theme.titles.length];
  const title = TITLE_TEMPLATES[h % TITLE_TEMPLATES.length](name, core).replace(/\s+/g, ' ');

  const ageLine = age ? `${name} is ${age} years old today` : `${name} is growing up today`;
  const hairLine = hair ? `With ${hair} hair shining in the morning light` : 'With a smile that shines in the morning light';
  const eyeLine = eyes ? `And ${eyes} eyes ${theme.sparkle}` : `And bright eyes ${theme.sparkle}`;

  const chorus = theme.chant.map((line) => `${name}, ${name}, ${line}`);

  const lines = [
    '[Intro]',
    `${name}, ${name}, shining bright`,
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
    `Everybody knows that ${name} is ${special}`,
    extra ? extra : `${fullName} brings everyone together, heart of home`,
    'Sending all our love across the miles today',
    'In every note of this song, it is here to stay',
    '',
    '[Chorus]',
    ...chorus,
    '',
    '[Outro]',
    `${name}, ${name}, shining bright`,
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

module.exports = { buildSong, STYLES };
