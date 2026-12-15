'use strict';
// Builds personalized lyrics + Suno style tags from the tap-button brief.
// Mirrors the Muse-hosted store: lyrics are written by the server, then sent
// to Suno v6 in custom mode.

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
  const title = `${name}'s Galaxy`.replace(/\s+/g, ' ');

  const ageLine = age ? `${name} is ${age} years old today` : `${name} is growing up today`;
  const hairLine = hair ? `With ${hair} hair shining in the morning light` : 'With a smile that shines in the morning light';
  const eyeLine = eyes ? `And ${eyes} eyes sparkling just like stars` : 'And bright eyes sparkling just like stars';

  const lines = [
    '[Intro]',
    `${name}, ${name}, shining bright`,
    `${name}, ${name}, full of light`,
    '',
    '[Verse 1]',
    ageLine,
    hairLine,
    eyeLine,
    `${name} loves ${interests}`,
    '',
    '[Chorus]',
    `${name}, ${name}, shine across the sky`,
    `${name}, ${name}, flying oh so high`,
    `${name}, ${name}, dancing round the moon`,
    `${name}, ${name}, sing your shining tune`,
    '',
    '[Verse 2]',
    `Everybody knows that ${name} is ${special}`,
    extra ? extra : `${fullName} brings everyone together, heart of home`,
    'Sending all our love across the miles today',
    'In every note of this song, it is here to stay',
    '',
    '[Chorus]',
    `${name}, ${name}, shine across the sky`,
    `${name}, ${name}, flying oh so high`,
    `${name}, ${name}, dancing round the moon`,
    `${name}, ${name}, sing your shining tune`,
    '',
    '[Outro]',
    `${name}, ${name}, shining bright`,
    'We love you to the stars and back tonight',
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
