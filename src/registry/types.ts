import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

export type ToolCategory =
  | 'vibe-coding'
  | 'mcp-agents'
  | 'data-docs'
  | 'dev-utils'
  | 'frontend-media'
  | 'foundation';

export interface CategoryMeta {
  id: ToolCategory;
  label: string;
  shortLabel: string;
  description: string;
  phase: string;
  icon: LucideIcon;
  accentClass: string;
}

export interface ToolMetadata {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  keywords: string[];
  icon: LucideIcon;
  badge?: string;
  /**
   * Lazy dynamic import loader so heavy tool dependencies (WASM, parsers, editors)
   * are only fetched when the user actually opens this tool.
   */
  component: () => Promise<{ default: ComponentType }>;
}
