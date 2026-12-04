import {useLayoutEffect, useRef, type KeyboardEvent, type ReactNode} from 'react';
import Icon from './WorkspaceIcon';
import './BoardFocusDialog.css';

interface Props {
  title: string;
  boardName: string;
  kind: string;
  wide: boolean;
  quickLook?: boolean;
  quickNote?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export default function BoardFocusDialog({title, boardName, kind, wide, quickLook, quickNote, onClose, children}: Props) {
  const panel = useRef<HTMLElement>(null);
  const pressedBackdrop = useRef(false);

  useLayoutEffect(() => {
    const frame = panel.current;
    const desk = frame?.closest('.knowledge-desk') ?? frame?.closest('.research-board');
    if (!frame || !desk) return;
    const background = Array.from(desk.querySelectorAll<HTMLElement>('.canvas-topbar, .research-board > .workspace, .research-board > .notice, .research-board > .error'));
    const previous = background.map(element => element.inert);
    background.forEach(element => {element.inert = true;});
    const initial = frame.querySelector<HTMLElement>('[data-initial-focus]') ?? frame;
    initial.focus({preventScroll: true});
    return () => {background.forEach((element, index) => {element.inert = previous[index];});};
  }, [quickNote]);

  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || (event.target as Element).closest('[role="dialog"]') !== panel.current) return;
    const toggleLook=quickLook && event.code==='Space' && event.target===panel.current;
    if (event.key === 'Escape' || toggleLook) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const tabbable = Array.from(panel.current.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, summary, [tabindex]'))
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
    if (!tabbable.length) {event.preventDefault(); return;}
    const first = tabbable[0], last = tabbable[tabbable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return <div className="board-focus-backdrop"
    onPointerDown={e => {pressedBackdrop.current = e.target === e.currentTarget && e.button === 0;}}
    onPointerCancel={() => {pressedBackdrop.current = false;}}
    onClick={e => {if (e.target === e.currentTarget && pressedBackdrop.current) onClose(); pressedBackdrop.current = false;}}>
    <section ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} data-testid="context-panel"
      className={'board-focus-dialog' + (quickNote ? ' board-quick-dialog' : wide ? ' board-focus-wide' : '')} onKeyDown={onKey}>
      {!quickNote&&<header className="board-focus-header">
        <div className="board-focus-path"><Icon name="board" size={16}/><span>{boardName}</span><Icon name="right" size={12}/><strong>{kind}</strong></div>
        <button type="button" className="board-focus-back" onClick={onClose} aria-label="返回白板"><Icon name="left" size={15}/>返回白板<kbd aria-hidden="true">Esc</kbd></button>
      </header>}
      <div className="board-focus-body">{children}</div>
    </section>
  </div>;
}
