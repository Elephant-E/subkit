import type { Target } from '../targets.ts';
import { renderBase64 } from './base64.ts';
import { renderConfig } from './config.ts';
import { renderText } from './text.ts';
import type { Renderer } from './types.ts';

const asRenderer = (r: Renderer<never>): Renderer => r as unknown as Renderer;

export const RENDERERS: Record<Target, Renderer> = {
  base64: renderBase64,
  singbox: asRenderer(renderConfig),
  mihomo: asRenderer(renderConfig),
  surge: asRenderer(renderText),
  loon: asRenderer(renderText),
  quanx: asRenderer(renderText),
  surfboard: asRenderer(renderText),
  quantumult: asRenderer(renderText),
};

export type { RenderInput, RenderOutput, Renderer } from './types.ts';
