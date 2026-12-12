export const roundedExpressions = Object.freeze([
  'neutral', 'happy', 'sad', 'angry', 'worried', 'surprised', 'confused',
  'scared', 'laughing', 'crying', 'sleeping'
]);
export const roundedHairStyles = Object.freeze(['bald', 'short', 'long', 'curly', 'ponytail', 'bun', 'grey']);

const ageLooks = {
  man: ['adult-man', '#b67e5d', '#305b74', 'short'],
  woman: ['adult-woman', '#ca8c69', '#b85550', 'long'],
  boy: ['boy', '#ba845d', '#356f96', 'short'],
  girl: ['girl', '#cb9874', '#a95e81', 'ponytail'],
  teenager: ['teenager', '#b77e60', '#4d7773', 'curly'],
  'elderly-man': ['elderly-man', '#ba886c', '#616c88', 'grey'],
  'elderly-woman': ['elderly-woman', '#c68f70', '#875b75', 'grey']
};

const roleLooks = {
  student: ['teenager', '#3d718b', 'uniform', 'backpack'],
  teacher: ['adult-woman', '#8270a1', 'jacket', 'book'],
  doctor: ['adult-man', '#f3f0e9', 'coat', 'watch'],
  nurse: ['adult-woman', '#3b978b', 'uniform'],
  engineer: ['adult-man', '#487279', 'jacket', 'helmet'],
  'office-worker': ['adult-woman', '#665774', 'jacket', 'briefcase'],
  'police-officer': ['adult-man', '#36556f', 'uniform', 'police-cap'],
  'traffic-police-officer': ['adult-woman', '#b69a69', 'uniform', 'police-cap'],
  firefighter: ['adult-man', '#b76538', 'coat', 'helmet'],
  driver: ['adult-man', '#597991', 'shirt', 'cap'],
  rider: ['adult-woman', '#825c91', 'jacket', 'helmet'],
  'delivery-person': ['teenager', '#c77845', 'shirt', 'backpack'],
  runner: ['adult-woman', '#b74f61', 'sport'],
  athlete: ['adult-man', '#3f7c81', 'sport'],
  cyclist: ['teenager', '#7864a3', 'sport', 'helmet'],
  'wheelchair-user': ['adult-woman', '#ad6580', 'shirt', 'wheelchair'],
  'person-with-walking-stick': ['elderly-man', '#768464', 'jacket', 'walking-stick']
};

const characterProps = {
  backpack: ['character-backpack', 'back', 9, .85],
  book: ['character-book', 'left-hand', 4, .66],
  watch: ['wrist-watch', 'right-hand', -4, .32],
  helmet: ['helmet', 'head', -3, .87],
  briefcase: ['character-briefcase', 'right-hand', 8, .76],
  'police-cap': ['character-police-cap', 'head', -9, .86],
  cap: ['character-cap', 'head', -9, .86],
  wheelchair: ['character-wheelchair', 'waist', 0, 1.45],
  'walking-stick': ['character-walking-stick', 'right-hand', 11, .93]
};

export const characterAppearancePresets = Object.freeze([...Object.keys(ageLooks), ...Object.keys(roleLooks)]);

export function getCharacterAppearancePreset(name) {
  if (typeof name !== 'string') throw Error('expected a character appearance preset name');
  if (Object.hasOwn(ageLooks, name)) {
    const [preset, skin, clothing, hairStyle] = ageLooks[name];
    return {preset, appearance: {skin, clothing, hairStyle}, attachments: []};
  }
  if (!Object.hasOwn(roleLooks, name)) throw Error('unknown character appearance preset ' + name);
  const [preset, clothing, clothingStyle, prop] = roleLooks[name];
  const [asset, anchor, y, scale] = characterProps[prop] ?? [];
  return {preset, ...(name === 'athlete' || name === 'runner' ? {build: 'athletic'} : {}),
    ...(asset === 'character-wheelchair' && {pose: 'sitting'}),
    appearance: {clothing, clothingStyle, hairStyle: preset === 'elderly-man' ? 'grey' :
      preset === 'adult-woman' ? 'bun' : 'short'},
    attachments: asset ? [{id: prop, asset, anchor, y, scale}] : []};
}
