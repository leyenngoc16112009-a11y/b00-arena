import {
  BookOpen,
  CalendarDays,
  FlaskConical,
  LibraryBig,
  Swords,
  type LucideIcon,
} from 'lucide-react';
import type { AppModuleId } from './hubData';

export type NavAreaId = 'planner' | 'arena' | 'theory' | 'lab' | 'library';

export interface NavArea {
  id: NavAreaId;
  name: string;
  /** Nhãn ngắn cho thanh dưới và sidebar thu gọn. */
  shortName: string;
  summary: string;
  icon: LucideIcon;
  tabs: { id: AppModuleId; name: string }[];
}

/** 5 khu vực chính. Mọi module trong AppModuleId phải thuộc đúng một khu vực. */
export const NAV_AREAS: NavArea[] = [
  {
    id: 'planner',
    name: 'Study Planner & Hub',
    shortName: 'Hôm nay',
    summary: 'Lịch thi, đếm ngược, lộ trình ngày',
    icon: CalendarDays,
    tabs: [{ id: 'home', name: 'Hôm nay' }],
  },
  {
    id: 'arena',
    name: 'Đấu Trường B00',
    shortName: 'Đấu trường',
    summary: 'Thêm đề, giải đề, ôn lại câu sai',
    icon: Swords,
    tabs: [
      { id: 'arena', name: 'Giải đề & Thêm đề' },
      { id: 'history', name: 'Lịch sử làm bài' },
      { id: 'retest', name: 'Error Log & Retest' },
      { id: 'cases', name: 'Phá án B00' },
    ],
  },
  {
    id: 'theory',
    name: 'Lý Thuyết & Cheat Sheet',
    shortName: 'Lý thuyết',
    summary: 'Công thức, bẫy hay sai, hack nhớ, Feynman',
    icon: BookOpen,
    tabs: [
      { id: 'formulas', name: 'Cheat Sheet Hub' },
      { id: 'feynman', name: 'Feynman' },
      { id: 'anki', name: 'Thẻ Anki' },
    ],
  },
  {
    id: 'lab',
    name: 'Phòng Lab 3D/Sim',
    shortName: 'Phòng Lab',
    summary: 'Mô phỏng Toán, Hóa, Sinh',
    icon: FlaskConical,
    tabs: [{ id: 'simlab', name: 'Mô phỏng' }],
  },
  {
    id: 'library',
    name: 'Thư Viện',
    shortName: 'Thư viện',
    summary: 'PDF, Drive, Micro-Video, khóa XPS',
    icon: LibraryBig,
    tabs: [
      { id: 'drive', name: 'PDF & Drive' },
      { id: 'micro', name: 'Micro-Video' },
      { id: 'xps', name: 'Khóa 2K9 XPS' },
    ],
  },
];

export function getNavArea(tab: AppModuleId): NavArea {
  return NAV_AREAS.find((area) => area.tabs.some((t) => t.id === tab)) ?? NAV_AREAS[0];
}
