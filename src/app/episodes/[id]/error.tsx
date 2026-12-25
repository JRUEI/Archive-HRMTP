'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Episode page failed:', error.digest || 'no error digest');
  }, [error]);

  return (
    <div className="nb-wrap py-6 sm:py-10">
      <section className="nb-sheet nb-sheet-first nb-sheet-full max-w-[780px] min-h-0! border-2 border-[var(--nb-ink)]">
        <p className="nb-meta-line">
          <span className="nb-ep-badge">錯誤</span>
          <span className="text-[var(--nb-danger)]">頁面載入失敗</span>
        </p>

        <h1 className="nb-hero-title">發生了未預期的錯誤</h1>

        <p className="text-[length:var(--fs-body)] leading-relaxed text-[var(--nb-sub)] mb-6">
          頁面暫時無法顯示，請嘗試重新載入。若問題持續發生，請將下方錯誤編號提供給管理者。
        </p>

        {error.digest && (
          <p className="bg-[var(--nb-paper-alt)] border-2 border-[var(--nb-rule)] p-4 mb-6 text-[length:var(--fs-meta)] text-[var(--nb-sub)] break-all font-mono">
            錯誤編號：{error.digest}
          </p>
        )}

        <div className="nb-go">
          <button type="button" onClick={() => reset()} className="nb-btn">
            嘗試重新載入
          </button>
          <Link href="/" className="nb-btn nb-btn-outline">
            返回首頁
          </Link>
        </div>
      </section>
    </div>
  );
}
