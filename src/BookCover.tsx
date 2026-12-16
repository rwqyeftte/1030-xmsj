import {craftCover, craftCoverThumb} from './craft-book';
import {localImagePath} from './local-images';

export function BookCover({fullSize=false}: {fullSize?: boolean}) {
  return <span className="craft-jacket">
    <img src={fullSize ? localImagePath(craftCover) : craftCoverThumb}
      alt="《匠韵渲彩》封面" loading={fullSize ? 'eager' : 'lazy'} decoding="async"/>
  </span>;
}
