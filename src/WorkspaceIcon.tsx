import type {CSSProperties} from 'react';
import {ArrowDownIcon} from '@phosphor-icons/react/ArrowDown';
import {ArrowUpIcon} from '@phosphor-icons/react/ArrowUp';
import {ArrowsOutSimpleIcon} from '@phosphor-icons/react/ArrowsOutSimple';
import {BookOpenIcon} from '@phosphor-icons/react/BookOpen';
import {CalendarBlankIcon} from '@phosphor-icons/react/CalendarBlank';
import {CaretDownIcon} from '@phosphor-icons/react/CaretDown';
import {CaretLeftIcon} from '@phosphor-icons/react/CaretLeft';
import {CaretRightIcon} from '@phosphor-icons/react/CaretRight';
import {CheckIcon} from '@phosphor-icons/react/Check';
import {CirclesFourIcon} from '@phosphor-icons/react/CirclesFour';
import {DotsThreeIcon} from '@phosphor-icons/react/DotsThree';
import {EyeIcon} from '@phosphor-icons/react/Eye';
import {FolderIcon} from '@phosphor-icons/react/Folder';
import {GraphIcon} from '@phosphor-icons/react/Graph';
import {HouseIcon} from '@phosphor-icons/react/House';
import {LinkIcon} from '@phosphor-icons/react/Link';
import {ListIcon} from '@phosphor-icons/react/List';
import {MagnifyingGlassIcon} from '@phosphor-icons/react/MagnifyingGlass';
import {MinusIcon} from '@phosphor-icons/react/Minus';
import {PlusIcon} from '@phosphor-icons/react/Plus';
import {SquaresFourIcon} from '@phosphor-icons/react/SquaresFour';
import {StackSimpleIcon} from '@phosphor-icons/react/StackSimple';
import {XIcon} from '@phosphor-icons/react/X';

const icons={
  board:CirclesFourIcon, relations:GraphIcon, library:StackSimpleIcon, journal:CalendarBlankIcon,
  search:MagnifyingGlassIcon, plus:PlusIcon, minus:MinusIcon, close:XIcon, left:CaretLeftIcon,
  right:CaretRightIcon, down:CaretDownIcon, home:HouseIcon, expand:ArrowsOutSimpleIcon,
  grid:SquaresFourIcon, list:ListIcon, more:DotsThreeIcon, check:CheckIcon, folder:FolderIcon,
  link:LinkIcon, eye:EyeIcon, book:BookOpenIcon, previous:ArrowUpIcon, next:ArrowDownIcon,
} as const;

export type IconName=keyof typeof icons;

export default function WorkspaceIcon({name,size=18,style}:{name:IconName;size?:number;style?:CSSProperties}){
  const Icon=icons[name];
  return <Icon aria-hidden="true" focusable="false" size={size} weight={name==='more'?'bold':'regular'} style={style}/>;
}
