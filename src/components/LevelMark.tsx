import { LEVEL_SYMBOL, type Level } from '../lib/types';

export default function LevelMark({ level, faded }: { level: Level; faded?: boolean }) {
  return <span className={`lv lv-${level}${faded ? ' lv-faded' : ''}`}>{LEVEL_SYMBOL[level]}</span>;
}
