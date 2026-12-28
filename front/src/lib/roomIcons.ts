import type { Component } from 'vue'
import { Baby, Bath, Bed, BedDouble, BookOpen, Briefcase, Car, CookingPot, Dumbbell, Fence, Flame, Flower, Hammer, House, Lamp, LampDesk, Monitor, Music, Package, Shirt, ShowerHead, Sofa, Store, Trees, Tv, Utensils, WashingMachine, Wine, Wrench } from '@lucide/vue'

/** Pictures a room type may have, by the name it keeps in the database. */
export const ROOM_ICONS: Record<string, Component> = {
  'cooking-pot': CookingPot,
  'utensils': Utensils,
  'wine': Wine,
  'shirt': Shirt,
  'sofa': Sofa,
  'tv': Tv,
  'lamp': Lamp,
  'bed': Bed,
  'bed-double': BedDouble,
  'baby': Baby,
  'bath': Bath,
  'shower-head': ShowerHead,
  'washing-machine': WashingMachine,
  'lamp-desk': LampDesk,
  'monitor': Monitor,
  'book-open': BookOpen,
  'briefcase': Briefcase,
  'store': Store,
  'trees': Trees,
  'flower': Flower,
  'fence': Fence,
  'flame': Flame,
  'hammer': Hammer,
  'wrench': Wrench,
  'car': Car,
  'dumbbell': Dumbbell,
  'music': Music,
  'package': Package,
  'house': House,
}

export function roomIcon(name: string): Component {
  return ROOM_ICONS[name] ?? House
}
