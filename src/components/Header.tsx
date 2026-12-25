'use client';

import Link from 'next/link';
import { useTheme } from 'next-themes';
import { usePathname } from 'next/navigation';
import { PlayCircle } from 'lucide-react';
import { XIcon } from './BrandIcons';
import { useEffect, useState, useRef } from 'react';
import { useFocusMode } from './FocusModeProvider';
import { useHomeLayout } from './HomeLayoutProvider';
import { useHydrated } from '@/lib/client-state';

function MenuSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="nb-menu-row">
      <span>{label}</span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden="true" className="nb-switch" data-on={checked ? 'true' : 'false'}>
        <span className="nb-switch-thumb" />
      </span>
    </label>
  );
}

export default function Header() {
  const { resolvedTheme, setTheme } = useTheme();
  const { isFocusMode, toggleFocusMode } = useFocusMode();
  const { isTimeline, setIsTimeline, isDateInside, setIsDateInside, isCompact, setIsCompact } = useHomeLayout();
  const pathname = usePathname();
  const isHome = pathname === '/';

  const mounted = useHydrated();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const isLight = resolvedTheme === 'light';

  return (
    <header className="w-full relative z-50">
      <div className="nb-wrap nb-top">
        <Link href="/" className="nb-logo">
          <span>はるまとぺーじ</span>
          <span className="nb-logo-sub">非官方紀錄站</span>
        </Link>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className="nb-menu-btn"
            aria-label={isOpen ? '關閉選單' : '開啟選單'}
            aria-expanded={isOpen}
            aria-controls="site-menu-panel"
          >
            選單
          </button>

          {isOpen && (
            <div
              id="site-menu-panel"
              role="region"
              aria-label="網站選單與設定"
              className="nb-menu-panel nb-dark-surface"
            >
              <nav aria-label="站內與外部連結">
                <Link href="/" onClick={() => setIsOpen(false)} className="nb-menu-link">
                  全部集數
                </Link>
                <a
                  href="https://www.youtube.com/playlist?list=PLR2DEPLZ9lvFrj9JFZJtRgCSS1gJb3Dvd"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nb-menu-link"
                >
                  <PlayCircle size={18} aria-hidden="true" className="shrink-0" />
                  <span>YouTube 播放清單</span>
                </a>
                <a
                  href="https://x.com/voradi_official"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nb-menu-link"
                >
                  <XIcon size={16} />
                  <span>官方 X</span>
                </a>
              </nav>

              {mounted && (
                <div className="mt-2">
                  <div className="nb-menu-section">顯示與主題設定</div>
                  <MenuSwitch
                    label="亮色主題"
                    checked={isLight}
                    onChange={() => setTheme(isLight ? 'dark' : 'light')}
                  />
                  {isHome && (
                    <>
                      <MenuSwitch
                        label="時間軸"
                        checked={isTimeline}
                        onChange={() => setIsTimeline(!isTimeline)}
                      />
                      <MenuSwitch
                        label="日期顯示於紙頁外"
                        checked={!isDateInside}
                        onChange={() => setIsDateInside(!isDateInside)}
                      />
                      <MenuSwitch
                        label="顯示最新一回重點"
                        checked={!isCompact}
                        onChange={() => setIsCompact(!isCompact)}
                      />
                    </>
                  )}
                  {!isHome && (
                    <MenuSwitch
                      label="閱讀聚焦"
                      checked={isFocusMode}
                      onChange={toggleFocusMode}
                    />
                  )}
                </div>
              )}

              <p className="nb-menu-note">
                非官方紀錄站，內容整理自『はるまとぺーじ』。
              </p>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
