import { BookOpen, Dumbbell, Flower2, Heart, Star, Zap } from 'lucide-react'

export const HABIT_CATEGORIES: {
  value: string; label: string; color: string; icon: typeof Star; hint: string
}[] = [
  { value: 'health', label: 'سلامتی', color: '#ef4444', icon: Heart, hint: 'خواب، تغذیه، آب' },
  { value: 'learning', label: 'یادگیری', color: '#4aa8ff', icon: BookOpen, hint: 'مطالعه، زبان، مهارت' },
  { value: 'fitness', label: 'تناسب اندام', color: '#34d399', icon: Dumbbell, hint: 'ورزش، پیاده‌روی' },
  { value: 'mindfulness', label: 'ذهن‌آگاهی', color: '#a78bfa', icon: Flower2, hint: 'مدیتیشن، تنفس' },
  { value: 'productivity', label: 'بهره‌وری', color: '#e6a23c', icon: Zap, hint: 'تمرکز، برنامه‌ریزی' },
  { value: 'custom', label: 'سایر', color: '#9a98a6', icon: Star, hint: 'هر عادت دیگری' },
]