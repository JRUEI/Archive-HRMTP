import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="nb-wrap py-6 sm:py-10">
      <section className="nb-sheet nb-sheet-first nb-sheet-full max-w-[780px] min-h-0!">
        <p className="nb-meta-line">
          <span className="nb-ep-badge">404</span>
          <span>找不到這一頁</span>
        </p>

        <h1 className="nb-hero-title">找不到這個頁面</h1>

        <p className="text-[length:var(--fs-body)] leading-relaxed text-[var(--nb-sub)] mb-7">
          您要找的頁面可能已經被移除、網址有誤，或是暫時無法使用。
        </p>

        <div className="nb-go">
          <Link href="/" className="nb-btn">
            返回首頁
          </Link>
        </div>
      </section>
    </div>
  );
}
