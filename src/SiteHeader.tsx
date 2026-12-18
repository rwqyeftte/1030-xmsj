import {useEffect, useRef, useState} from 'react';
import {Link} from './ui';
import {workbenchUrl} from './workbench-navigation';

const navigation = [
  ['/', '首页'],
  ['/search', '全站搜索'],
  ['/recommendations', '资源推荐'],
  ['/topics', '活动专题'],
  [workbenchUrl, '研究空间'],
] as const;

export default function SiteHeader({path, compact}: {path: string; compact: boolean}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (!anchor.current) return;
    // Observe the menu's original position; its slot stays in the document flow.
    const observer = new IntersectionObserver(([entry]) => {
      setPinned(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, []);

  return <header className={compact ? 'global-header is-compact' : 'global-header'}>
    <Link className="brand" to="/" aria-label="文献研究中心首页" title="返回首页">
      <span>LITERA<small>文献研究中心</small></span>
    </Link>
    <div className="global-nav-slot">
      <span ref={anchor} className="global-nav-anchor" aria-hidden="true"/>
      <nav className={pinned ? 'is-pinned' : undefined} aria-label="全站导航" data-testid="global-nav">
        {navigation.map(([to, label]) => {
          const active = path === to || (to !== '/' && path.startsWith(to + '/')) ||
            (to === workbenchUrl && path.startsWith('/me/'));
          return <Link key={to} to={to} aria-label={label} className={active ? 'active' : undefined}
            aria-current={active ? 'page' : undefined}>
            {label}
          </Link>;
        })}
      </nav>
    </div>
  </header>;
}
