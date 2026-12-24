// Words shared by Winter Wonderland's controls (Control Center's module, the row of
// accessories above the snowman).

export const DRESS = [
  { key: 'eyes', label: 'Coal eyes' },
  { key: 'nose', label: 'Carrot nose' },
  { key: 'mouth', label: 'Pebble mouth' },
  { key: 'arms', label: 'Stick arms' },
  { key: 'scarf', label: 'Scarf' },
  { key: 'hat', label: 'Winter hat' },
];

export const STAGE_TEXT = {
  none: 'Hold on the snowy ground to make a snowball.',
  rolling: 'Roll your snowball through the snow to make it bigger.',
  base: 'That will make a good base. Roll a middle, then lift it on top.',
  middle: 'A little snowman. Put a smaller ball on top to make him taller.',
  complete: 'Your snowman is finished, with coal eyes and a carrot nose.',
};

export const openWinterSettings = () => window.dispatchEvent(new CustomEvent('settings:open', { detail: { tab: 'winter' } }));
