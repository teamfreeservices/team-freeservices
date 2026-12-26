import {
  Bot,
  Briefcase,
  Calculator,
  Calendar,
  Code,
  Database,
  FileText,
  Globe,
  Image,
  Lightbulb,
  Link,
  MessageSquare,
  Palette,
  PenTool,
  Rocket,
  Settings,
  Sparkles,
  Terminal,
  TrendingUp,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

const icons: Record<string, LucideIcon> = {
  bot: Bot,
  briefcase: Briefcase,
  calculator: Calculator,
  calendar: Calendar,
  chat: MessageSquare,
  code: Code,
  database: Database,
  docs: FileText,
  globe: Globe,
  graph: TrendingUp,
  image: Image,
  link: Link,
  main: Lightbulb,
  palette: Palette,
  pen: PenTool,
  rocket: Rocket,
  settings: Settings,
  sparkles: Sparkles,
  terminal: Terminal,
}

// Default icon key for each built-in category. Unknown categories use "link".
const categoryIconKeys: Record<string, string> = {
  DEV: 'code',
  AI: 'sparkles',
  MATH: 'calculator',
  WORK: 'briefcase',
  OTHER: 'link',
}

export function categoryIconKey(category: string): string {
  return categoryIconKeys[category.toUpperCase()] ?? 'link'
}

export function iconFor(name: string): LucideIcon {
  return icons[name] ?? Wrench
}
