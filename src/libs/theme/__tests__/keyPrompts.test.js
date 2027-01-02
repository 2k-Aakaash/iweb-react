import { describe, expect, it } from 'vitest';
import { promptsFor } from '../keyPrompts.js';
import { stageOf } from '../../window/stage.js';

const ids = (stage) => promptsFor(stage).map((p) => p.id);

describe('the stage', () => {
  it('is the newest panel, else the front window, else the desktop', () => {
    const notes = { app: 'notes' };
    expect(stageOf(['apps', 'spotlight'], notes)).toEqual({ stage: 'panel', id: 'spotlight' });
    expect(stageOf([], notes)).toEqual({ stage: 'window', id: 'notes' });
    expect(stageOf([], null)).toEqual({ stage: 'desktop', id: null });
  });
});

describe('key prompts', () => {
  it('name the keys that work there', () => {
    expect(ids({ stage: 'desktop' })).toEqual(['spotlight', 'apps']);
    expect(ids({ stage: 'window', id: 'settings' })).toEqual(['back']);
    expect(ids({ stage: 'window', id: 'music' })).toEqual([]); // Escape doesn't close Music
    expect(ids({ stage: 'panel', id: 'spotlight' })).toEqual(['select', 'open', 'back']);
    expect(ids({ stage: 'panel', id: 'control-center' })).toEqual([]);
  });

  it("use the theme's app names", () => {
    expect(promptsFor({ stage: 'desktop' }, (app) => `my ${app}`)[1].label).toBe('my apps');
  });
});
