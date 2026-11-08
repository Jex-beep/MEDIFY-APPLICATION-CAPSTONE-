import type { Href } from 'expo-router';
import type { SymbolViewProps } from 'expo-symbols';

export interface NavItem {
  name: string;
  href: Href;
  label: string;
  /** SF Symbol on iOS, Material Symbol on Android and web. */
  icon: SymbolViewProps['name'];
}

export const NAV_ITEMS: readonly NavItem[] = [
  {
    name: 'index',
    href: '/',
    label: 'Today',
    icon: { ios: 'checklist', android: 'checklist', web: 'checklist' },
  },
  {
    name: 'medicines',
    href: '/medicines',
    label: 'Medicines',
    icon: { ios: 'pills', android: 'medication', web: 'medication' },
  },
  {
    name: 'supply',
    href: '/supply',
    label: 'Supply',
    icon: { ios: 'shippingbox', android: 'inventory_2', web: 'inventory_2' },
  },
  {
    name: 'record',
    href: '/record',
    label: 'Record',
    icon: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  },
  {
    name: 'companions',
    href: '/companions',
    label: 'Companions',
    icon: { ios: 'person.2', android: 'group', web: 'group' },
  },
];
